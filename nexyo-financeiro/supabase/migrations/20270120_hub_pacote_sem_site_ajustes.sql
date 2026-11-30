-- NÃO APLICADA. Vem DEPOIS da 20270113 e da 20270114 (Helena), sem interseção de funções com a 0114. Idempotente (create or replace).
--
-- Corrige, a partir das definições da 20270113 (que não é editada), dois detalhes do fluxo do lead sem site:
--   * `hub_pacote_sem_site_enfileirar`: ao reaproveitar o pedido PENDENTE do pacote, zera `contexto.reaberturas` (uma reabertura de
--     rodada anterior não pode encurtar a rodada nova). Resto idêntico (advisory lock, ordem PEDIDO e depois PACOTE).
--   * `hub_pacote_sem_site_pedido_morreu`: o motivo da expiração diz quantas tentativas de IA foram gastas; "nenhuma" só quando
--     `gastas` = 0. O gatilho já existe (20270113) e continua apontando para esta função.

create or replace function public.hub_pacote_sem_site_enfileirar(p_org uuid, p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
  v public.hub_pacotes;
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_pacote_sem_site_enfileirar: só a service role' using errcode = '42501';
  end if;
  -- leitura SEM trava, só para saber se há o que enfileirar (e o lead do pedido)
  select * into v from public.hub_pacotes p
   where p.id = p_id and p.org_id = p_org and p.status <> 'enviado' and p.demo->>'tipo' = 'pecas_sem_site';
  if not found then
    return false;
  end if;
  -- 0) UM enfileirador por pacote de cada vez (trava de transação, solta no commit): duas chamadas concorrentes não criam dois
  --    pedidos pendentes. A segunda espera aqui e, ao entrar, o `not exists` abaixo já enxerga o pedido da primeira (READ COMMITTED
  --    reconsulta). Não quebra a ordem global PEDIDO e depois PACOTE: só `enfileirar` toma esta trava, e a toma antes de qualquer
  --    linha, então nenhuma outra função espera por ela segurando pedido ou pacote.
  perform pg_advisory_xact_lock(hashtext('sem-site:' || p_id::text));
  -- 1) PEDIDO primeiro (ordem global: pedido e depois pacote). Pendente do mesmo pacote é reaproveitado; senão o novo é inserido
  --    (INSERT: nada a travar) e o em andamento de uma geração anterior é cancelado (aí sim trava o pedido antigo; o gatilho
  --    `pedido_morreu` vê o pedido novo vivo e não mexe no pacote).
  if not exists (select 1 from public.hub_fila_agente f
                  where f.org_id = p_org and f.fio = 'sem-site:' || p_id::text and f.status = 'pendente') then
    insert into public.hub_fila_agente (org_id, fio, papel, lead_id, pergunta, contexto)
    values (p_org, 'sem-site:' || p_id::text, 'producao-sites', v.lead_id,
            'Direção de design e revisão em 6 lentes das páginas /presenca e /links do lead sem site.',
            jsonb_build_object('tipo', 'pecas_sem_site_do_pacote', 'pacote_id', p_id::text, 'autor', 'pacote'));
    update public.hub_fila_agente f set status = 'cancelada', respondido_em = now()
     where f.org_id = p_org and f.fio = 'sem-site:' || p_id::text and f.status = 'em_andamento';
  else
    -- pendente reaproveitado: a rodada nova começa com as 3 aberturas inteiras (reabertura de uma rodada anterior não conta)
    update public.hub_fila_agente f set contexto = f.contexto - 'reaberturas'
     where f.org_id = p_org and f.fio = 'sem-site:' || p_id::text and f.status = 'pendente' and f.contexto ? 'reaberturas';
  end if;
  -- 2) PACOTE depois, travado e conferido de novo (pode ter sido enviado entre a leitura e agora: aí tudo desfaz)
  select * into v from public.hub_pacotes p
   where p.id = p_id and p.org_id = p_org and p.status <> 'enviado' and p.demo->>'tipo' = 'pecas_sem_site'
   for update;
  if not found then
    raise exception 'hub_pacote_sem_site_enfileirar: o pacote mudou durante o enfileiramento' using errcode = '40001';
  end if;
  update public.hub_pacotes p
     set status = 'aguardando_prancheta',
         etapas = jsonb_set(p.etapas, array['demo'], (coalesce(p.etapas->'demo', '{}'::jsonb) - 'gastas' - 'erro') || jsonb_build_object('tipo', 'pecas_sem_site', 'status', 'aguardando'), true)
   where p.id = v.id;
  return true;
end $$;

create or replace function public.hub_pacote_sem_site_pedido_morreu()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_gastas integer := 0;
  v_motivo text;
begin
  if old.status in ('pendente', 'em_andamento') and new.status not in ('pendente', 'em_andamento')
     and new.papel = 'producao-sites' and new.contexto->>'tipo' = 'pecas_sem_site_do_pacote'
     and not exists (select 1 from public.hub_fila_agente f
                      where f.org_id = new.org_id and f.fio = new.fio and f.id <> new.id and f.status in ('pendente', 'em_andamento')) then
    -- só aqui (pedido sem site que deixou de estar vivo) o pacote é consultado, pela chave primária
    if new.status = 'expirada' then
      select coalesce(nullif(p.etapas->'demo'->>'gastas', '')::integer, 0) into v_gastas from public.hub_pacotes p
       where p.id = (new.contexto->>'pacote_id')::uuid and p.org_id = new.org_id;
      v_gastas := coalesce(v_gastas, 0);
    end if;
    v_motivo := case new.status
      when 'expirada' then case
        when v_gastas >= 3 then 'a direção de design gastou as 3 tentativas de IA sem gravar o resultado (o daemon caiu ou passou do tempo)'
        when v_gastas = 0 then 'daemon não registrou tentativa: o pedido foi reaberto 3 vezes e nenhuma tentativa de IA foi registrada'
        else 'o pedido foi reaberto 3 vezes sem gravar o resultado (' || v_gastas || ' de 3 tentativas de IA gastas)' end
      when 'cancelada' then 'o pedido da direção de design foi cancelado'
      else 'a direção de design terminou sem gravar o resultado' end;
    update public.hub_pacotes p
       set status = 'revisar_humano',
           rascunho = null,
           etapas = jsonb_set(p.etapas, array['demo'],
                      coalesce(p.etapas->'demo', '{}'::jsonb) || jsonb_build_object('status', 'falhou', 'tipo', 'pecas_sem_site', 'em', now(), 'erro', v_motivo), true),
           erros = public.hub_pacote_erros(p.erros, 'páginas sem site: ' || v_motivo)
     where p.org_id = new.org_id and p.id = (new.contexto->>'pacote_id')::uuid and p.status = 'aguardando_prancheta' and p.demo->>'tipo' = 'pecas_sem_site';
  end if;
  return null;
end $$;

revoke all on function public.hub_pacote_sem_site_enfileirar(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_pedido_morreu() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_pacote_sem_site_enfileirar(uuid, uuid) to service_role;
  end if;
end $$;
