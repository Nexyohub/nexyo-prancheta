-- NÃO APLICADA. Quem aplica é o coordenador, com backup de hub_piloto_ao_vivo. Idempotente. Depois da 20270122 e da 20270123.
--
-- Pacote sem site 100% automático (25/11, dono: "Nn tem oq falhar, terminou, revisor aprova e envia, acabou, preciso que tudo
-- seja automatico sem interação humana"). NENHUM pacote sem site vai mais a `revisar_humano`:
--   * `refazer` (a IA esgotou as 3 tentativas do ciclo, erro técnico, trava, revisora que reprovou, rota que recusou, pedido
--     que expirou ou terminou sem gravar): o pacote VOLTA À FILA na mesma transação (`aguardando_prancheta` + um pedido novo
--     `pendente`), com as 3 tentativas zeradas e o HISTÓRICO dos motivos (os 5 últimos) em `etapas.demo.historico`, que o
--     daemon passa à IA já na 1ª tentativa do ciclo seguinte (`hub_pacote_sem_site_historico`).
--   * sem material (o enriquecimento pelo perfil já rodou e não há o que citar: motivo "material insuficiente…"): o lead é
--     PULADO sozinho. O pacote vai a `falhou` com `etapas.demo.classe = 'sem_material'` e só conta no relatório.
--   * teto de segurança: 5 ciclos sem aprovar e o lead é pulado como `esgotado` (falhou + classe), para o laço nunca girar
--     para sempre na assinatura. Também só conta no relatório.
--   * pedido CANCELADO por alguém: o lead é pulado como `cancelado` (cancelar é o jeito de parar o laço à mão).
--   * perfil do Instagram ainda não lido (motivo "aguardando o perfil do Instagram: …": teto do dia, saldo, chave, busca em voo):
--     NÃO gasta ciclo (conta em `esperas_perfil`); na 3ª espera o lead é pulado como `perfil_pendente` (só no relatório).
--   * o `refazer` FECHA o pedido que o gravou (respondida, com o motivo) na mesma transação: ele não volta à fila nem grava de
--     novo, e o índice único parcial garante UM pedido pendente sem site por pacote (revisão da Sonnet do 4aa0793b, M2 e M4).
-- `aprovado` segue igual (`pronto`). A classe vai ao painel ao vivo por `hub_pacote_sem_site_classe` (só o código, nunca texto).

create unique index if not exists hub_fila_sem_site_um_pendente_uidx on public.hub_fila_agente (org_id, fio)
  where status = 'pendente' and contexto->>'tipo' = 'pecas_sem_site_do_pacote';

create or replace function public.hub_pacote_sem_site_reciclar(p_org uuid, p_pacote uuid, p_motivo text, p_tentativas integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c_ciclos_max constant integer := 5;
  c_historico_max constant integer := 5;
  c_esperas_max constant integer := 3;
  v_espera boolean := left(coalesce(p_motivo, ''), 34) = 'aguardando o perfil do Instagram: ';
  v_esperas integer;
  v public.hub_pacotes;
  v_motivo text := left(coalesce(nullif(btrim(p_motivo), ''), 'reprovado sem motivo'), 300);
  v_rodadas integer;
  v_hist jsonb;
  v_classe text;
begin
  select * into v from public.hub_pacotes p where p.id = p_pacote and p.org_id = p_org for update;
  if not found or v.status <> 'aguardando_prancheta' or v.demo->>'tipo' is distinct from 'pecas_sem_site' then
    return 'nao_aguarda';
  end if;
  -- esperar o perfil não é tentativa de IA: não gasta ciclo, conta à parte
  v_rodadas := coalesce(nullif(v.etapas->'demo'->>'rodadas', '')::integer, 0) + case when v_espera then 0 else 1 end;
  v_esperas := coalesce(nullif(v.etapas->'demo'->>'esperas_perfil', '')::integer, 0) + case when v_espera then 1 else 0 end;
  v_hist := coalesce(v.etapas->'demo'->'historico', '[]'::jsonb);
  if jsonb_typeof(v_hist) <> 'array' then v_hist := '[]'::jsonb; end if;
  v_hist := v_hist || jsonb_build_array(v_motivo);
  select coalesce(jsonb_agg(e order by n), '[]'::jsonb) into v_hist
    from jsonb_array_elements(v_hist) with ordinality as t(e, n)
   where n > jsonb_array_length(v_hist) - c_historico_max;
  v_classe := case
    when v_motivo like 'material insuficiente%' or v_motivo like 'magra:%' or v_motivo like 'a bio não tem frase citável%' then 'sem_material'
    when v_motivo like 'cancelado:%' then 'cancelado'
    when v_espera and v_esperas >= c_esperas_max then 'perfil_pendente'
    when v_rodadas >= c_ciclos_max then 'esgotado'
  end;
  if v_classe is not null then
    update public.hub_pacotes p
       set status = 'falhou',
           rascunho = null,
           etapas = jsonb_set(p.etapas, array['demo'],
                      coalesce(p.etapas->'demo', '{}'::jsonb) - 'motivo' - 'gastas'
                      || jsonb_build_object('status', 'falhou', 'tipo', 'pecas_sem_site', 'tentativas', p_tentativas, 'rodadas', v_rodadas,
                                            'esperas_perfil', v_esperas, 'em', now(), 'erro', case when v_classe = 'esgotado' then left('esgotado: ' || v_motivo, 300) else v_motivo end,
                                            'classe', v_classe, 'historico', v_hist), true),
           erros = public.hub_pacote_erros(p.erros, 'páginas sem site: ' || v_motivo)
     where p.id = v.id;
    return v_classe;
  end if;
  update public.hub_pacotes p
     set etapas = jsonb_set(p.etapas, array['demo'],
                    coalesce(p.etapas->'demo', '{}'::jsonb) - 'motivo' - 'gastas' - 'erro' - 'classe'
                    || jsonb_build_object('status', 'aguardando', 'tipo', 'pecas_sem_site', 'tentativas', p_tentativas, 'rodadas', v_rodadas,
                                          'esperas_perfil', v_esperas, 'em', now(), 'historico', v_hist), true),
         erros = public.hub_pacote_erros(p.erros, 'páginas sem site: ' || v_motivo)
   where p.id = v.id;
  insert into public.hub_fila_agente (org_id, fio, papel, lead_id, pergunta, contexto)
  values (p_org, 'sem-site:' || p_pacote::text, 'producao-sites', v.lead_id,
          'Direção de design e revisão em 6 lentes das páginas /presenca e /links do lead sem site (novo ciclo automático).',
          jsonb_build_object('tipo', 'pecas_sem_site_do_pacote', 'pacote_id', p_pacote::text, 'autor', 'pacote'))
  on conflict (org_id, fio) where status = 'pendente' and contexto->>'tipo' = 'pecas_sem_site_do_pacote' do nothing;
  return 'reenfileirado';
end $$;

-- O salvar: `aprovado` igual à 20270113; `refazer` deixa de ir a `revisar_humano` e passa por `hub_pacote_sem_site_reciclar`.
create or replace function public.hub_pacote_sem_site_salvar(p_pedido uuid, p_estado text, p_pecas jsonb, p_motivo text, p_tentativas integer)
returns table (resultado text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
  f public.hub_fila_agente;
  v public.hub_pacotes;
  v_motivo text := left(coalesce(nullif(btrim(p_motivo), ''), case when p_estado = 'aprovado' then 'aprovado nas 6 lentes' else 'reprovado sem motivo' end), 300);
  v_rodadas integer;
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_pacote_sem_site_salvar: só a service role' using errcode = '42501';
  end if;
  if p_estado is null or p_estado not in ('aprovado', 'refazer') or p_tentativas is null or p_tentativas not between 1 and 3 then
    return query select 'pedido_invalido'::text;
    return;
  end if;
  -- ORDEM GLOBAL DE TRAVAS: PEDIDO e depois PACOTE (a do gatilho de expiração e a de `enfileirar`).
  select * into f from public.hub_fila_agente
   where id = p_pedido and status = 'em_andamento' and papel = 'producao-sites' and contexto->>'tipo' = 'pecas_sem_site_do_pacote'
   for update;
  if not found then
    return query select 'pedido_invalido'::text;
    return;
  end if;
  select * into v from public.hub_pacotes p
   where p.org_id = f.org_id and p.id::text = f.contexto->>'pacote_id'
   for update;
  if not found or v.status <> 'aguardando_prancheta' or v.demo->>'tipo' is distinct from 'pecas_sem_site' then
    return query select 'nao_aguarda'::text;
    return;
  end if;
  if p_estado = 'aprovado'
     and (p_pecas is null
          or coalesce(jsonb_typeof(p_pecas), '') <> 'object'
          or coalesce(p_pecas->>'tipo', '') <> 'pecas_sem_site'
          or coalesce(p_pecas->'direcao'->>'origem', '') <> 'prancheta') then
    return query select 'pedido_invalido'::text;
    return;
  end if;
  if p_estado = 'aprovado' then
    v_rodadas := coalesce(nullif(v.etapas->'demo'->>'rodadas', '')::integer, 0) + 1;
    update public.hub_pacotes p
       set demo = p_pecas,
           status = 'pronto',
           etapas = jsonb_set(p.etapas, array['demo'],
                      coalesce(p.etapas->'demo', '{}'::jsonb) - 'erro' - 'gastas' - 'classe'
                      || jsonb_build_object('status', 'pronto', 'tipo', 'pecas_sem_site', 'tentativas', p_tentativas, 'rodadas', v_rodadas, 'em', now(), 'motivo', v_motivo), true)
     where p.id = v.id;
    return query select 'ok'::text;
    return;
  end if;
  perform public.hub_pacote_sem_site_reciclar(v.org_id, v.id, v_motivo, p_tentativas);
  -- FECHA o pedido que gravou (o ciclo novo já tem o seu): não volta à fila, não grava de novo nem gasta o ciclo novo. O gatilho
  -- `pedido_morreu` vê o pedido novo vivo (ou o pacote já fora de aguardando) e não faz nada. A resposta do daemon depois dá 409.
  update public.hub_fila_agente
     set status = 'respondida', respondido_em = now(),
         resposta = left('Páginas do lead sem site reprovadas neste ciclo; o Hub abriu o próximo ciclo sozinho. Motivo: ' || v_motivo, 2000)
   where id = f.id;
  return query select 'ok'::text;
end $$;

-- O pedido que morreu (expirou ou terminou sem gravar) também volta à fila; cancelado à mão pula o lead.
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
      when 'cancelada' then 'cancelado: o pedido da direção de design foi cancelado'
      else 'a direção de design terminou sem gravar o resultado' end;
    perform public.hub_pacote_sem_site_reciclar(new.org_id, (new.contexto->>'pacote_id')::uuid, v_motivo, greatest(1, least(3, coalesce(v_gastas, 1))));
  end if;
  return null;
end $$;

-- O histórico dos motivos do pacote do pedido (os 5 últimos), para a IA refazer já sabendo o que reprovou antes.
create or replace function public.hub_pacote_sem_site_historico(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
  v jsonb;
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_pacote_sem_site_historico: só a service role' using errcode = '42501';
  end if;
  select p.etapas->'demo'->'historico' into v
    from public.hub_fila_agente f
    join public.hub_pacotes p on p.org_id = f.org_id and p.id::text = f.contexto->>'pacote_id'
   where f.id = p_pedido and f.status = 'em_andamento' and f.papel = 'producao-sites'
     and f.contexto->>'tipo' = 'pecas_sem_site_do_pacote' and p.status = 'aguardando_prancheta' and p.demo->>'tipo' = 'pecas_sem_site';
  return case when jsonb_typeof(v) = 'array' then v else '[]'::jsonb end;
end $$;

-- A classe do painel: a gravada pelo reciclar (sem_material, esgotado, cancelado) ou, nos pacotes de antes, pelo motivo.
create or replace function public.hub_pacote_sem_site_classe(p_etapas jsonb)
returns text language sql immutable set search_path to 'public' as $$
  select case
    when p_etapas->'demo'->>'tipo' = 'pecas_sem_site' and p_etapas->'demo'->>'status' = 'falhou' then
      case
        when p_etapas->'demo'->>'classe' in ('sem_material', 'esgotado', 'cancelado', 'perfil_pendente') then p_etapas->'demo'->>'classe'
        when p_etapas->'demo'->>'erro' like 'material insuficiente%'
          or p_etapas->'demo'->>'erro' like 'magra:%'
          or p_etapas->'demo'->>'erro' like 'a bio não tem frase citável%' then 'sem_material'
      end
  end
$$;

revoke all on function public.hub_pacote_sem_site_reciclar(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_salvar(uuid, text, jsonb, text, integer) from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_pedido_morreu() from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_historico(uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_classe(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_pacote_sem_site_salvar(uuid, text, jsonb, text, integer) to service_role;
    grant execute on function public.hub_pacote_sem_site_historico(uuid) to service_role;
    grant execute on function public.hub_pacote_sem_site_classe(jsonb) to service_role;
  end if;
end $$;
