-- NÃO APLICADA. Quem aplica é o coordenador, com backup das funções (pg_get_functiondef + grants) antes. Idempotente.
-- Vem depois da 20270116 (escrito pela IA). APLICAR ANTES do deploy do Hub que manda `p_notas` (a rota chama com 8 args).
--
-- Regra do dono (25/11, literal): "Nn tem oq falhar, terminou, revisor aprova e envia, acabou, preciso que tudo seja
-- automatico sem interação humana". Substitui o "reprovado → revisar_humano" do pacote COM site:
--   * reprovado nas 3 tentativas do ciclo (travas do código ou revisora): o pacote CONTINUA `aguardando_prancheta`,
--     o motivo e as notas (os motivos por extenso, já sem contato nem preço) entram em `etapas.site.historico`
--     (os 5 últimos ciclos), `etapas.site.ciclo` sobe e um pedido NOVO entra na fila. O próximo ciclo lê o histórico
--     (`hub_pacote_prancheta_ler.historico`) e a IA refaz sabendo o que já foi reprovado. Não desiste, mas não gira
--     quente: o pedido novo espera 2 min no ciclo 2, dobrando a cada ciclo, até o teto de 6 h (IA fora ou cota no fim
--     viram no máximo 4 tentativas por dia por pacote).
--   * erro técnico (pedido que expira, cai ou termina sem gravar; a 4ª volta sem progresso): o mesmo, com o motivo
--     técnico no histórico.
--   * porteiro de riqueza ("material insuficiente…"): não há o que refazer. O pacote vai a `falhou` com
--     `etapas.site.classe = 'sem_material'` (pulado sozinho; só conta no relatório, não vai ao dono, nada é inventado).
-- Nada daqui grava visual ou peça sem aprovação: o aprovado segue o caminho da 20270116, sem mudança.
--
-- BACKUP ANTES (pg_get_functiondef + grants):
--   hub_pacote_prancheta_ler(uuid)
--   hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb, jsonb, jsonb)
--   hub_pacote_prancheta_pedido_morreu()
--   hub_agente_pendentes(int)
--   hub_agente_pendentes_exceto(int, text[])
--
-- O QUE MUDA
--   hub_pacote_prancheta_refazer      nova: histórico + ciclo + pedido novo (sem cancelar o pedido em andamento, que a rota
--                                     ainda responde)
--   hub_pacote_prancheta_ler          drop+create: devolve também `historico` (jsonb, os ciclos anteriores)
--   hub_pacote_prancheta_salvar       drop da de 7 args + create com `p_notas` (8 args); reprovado = refazer ou pulado
--   hub_pacote_prancheta_pedido_morreu replace: o pedido que morre sem gravar refaz, em vez de revisar_humano
--   hub_agente_pendentes / _exceto    replace: só entregam pedido com `criado_em <= now()` (a espera entre ciclos)

-- ---------- refazer: o próximo ciclo da Prancheta, com o histórico ----------
create or replace function public.hub_pacote_prancheta_refazer(p_org uuid, p_pacote uuid, p_motivo text, p_notas jsonb default null)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v public.hub_pacotes;
  v_ciclo int;
  v_notas jsonb := '[]'::jsonb;
  v_hist jsonb;
begin
  select * into v from public.hub_pacotes p
   where p.org_id = p_org and p.id = p_pacote and p.status = 'aguardando_prancheta'
   for update;
  if not found then
    return false;
  end if;
  -- notas: até 12 textos de até 300 caracteres (a rota já tirou contato e preço; aqui só a forma)
  if p_notas is not null and jsonb_typeof(p_notas) = 'array' then
    select coalesce(jsonb_agg(to_jsonb(left(x, 300)) order by i), '[]'::jsonb) into v_notas
      from jsonb_array_elements_text(p_notas) with ordinality as e(x, i)
     where i <= 12 and btrim(x) <> '';
  end if;
  v_ciclo := coalesce((v.etapas->'site'->>'ciclo')::int, 1) + 1;
  -- erro técnico (IA fora, daemon caído) não entra no histórico: ele guarda só as reprovações de verdade, que a IA lê
  v_hist := coalesce(v.etapas->'site'->'historico', '[]'::jsonb)
            || case when coalesce(p_motivo, '') like 'erro técnico%' then '[]'::jsonb else jsonb_build_array(jsonb_build_object('ciclo', v_ciclo - 1, 'em', now(), 'motivo', left(coalesce(p_motivo, ''), 300), 'notas', v_notas)) end;
  -- só os 5 últimos ciclos
  if jsonb_array_length(v_hist) > 5 then
    select jsonb_agg(h order by i) into v_hist
      from jsonb_array_elements(v_hist) with ordinality as e(h, i)
     where i > jsonb_array_length(v_hist) - 5;
  end if;
  update public.hub_pacotes p
     set etapas = jsonb_set(p.etapas, array['site'],
                    coalesce(p.etapas->'site', '{}'::jsonb) - 'erro'
                    || jsonb_build_object('status', 'refazendo', 'em', now(), 'ciclo', v_ciclo, 'motivo', left(coalesce(p_motivo, ''), 300), 'historico', v_hist), true)
   where p.id = v.id;
  -- pedido novo no mesmo fio (o em andamento NÃO é cancelado: a rota ainda o responde)
  if not exists (select 1 from public.hub_fila_agente f
                  where f.org_id = v.org_id and f.fio = 'prancheta:' || v.id::text and f.status = 'pendente') then
    -- sem laço quente (IA fora, cota no fim): o pedido só entra na hora; 2 min no ciclo 2, dobrando, teto de 6 h.
    -- `criado_em` no futuro = a fila (pendentes) não o vê antes e a expiração de "daemon fora" só conta dali.
    insert into public.hub_fila_agente (org_id, fio, papel, lead_id, pergunta, contexto, criado_em)
    values (v.org_id, 'prancheta:' || v.id::text, 'producao-sites', v.lead_id,
            'Refazer o pacote com o histórico das tentativas reprovadas.',
            jsonb_build_object('tipo', 'site_do_pacote', 'pacote_id', v.id::text, 'autor', 'pacote', 'ciclo', v_ciclo),
            now() + least(interval '6 hours', make_interval(mins => 2 * power(2, least(greatest(v_ciclo - 2, 0), 10))::int)));
  end if;
  return true;
end $$;

-- ---------- a fila só entrega o pedido na hora dele (`criado_em <= now()`) ----------
-- Mesmas assinaturas e mesma fila justa por org da 20261121/20270113; só o filtro de hora é novo. Nenhum outro pedido
-- nasce com `criado_em` no futuro, então para as outras filas nada muda.
create or replace function public.hub_agente_pendentes(p_limite int)
returns setof public.hub_fila_agente
language sql
security definer
set search_path = public, extensions
as $$
  select f.* from public.hub_fila_agente f
    join (select id, row_number() over (partition by org_id order by criado_em, id) as rodada
            from public.hub_fila_agente where status = 'pendente' and criado_em <= now()) r on r.id = f.id
   order by r.rodada, f.criado_em, f.id
   limit greatest(1, least(coalesce(p_limite, 5), 50))
$$;

create or replace function public.hub_agente_pendentes_exceto(p_limite int, p_tipos text[])
returns setof public.hub_fila_agente
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_agente_pendentes_exceto: só a service role' using errcode = '42501';
  end if;
  return query
  select f.* from public.hub_fila_agente f
    join (select id, row_number() over (partition by org_id order by criado_em, id) as rodada
            from public.hub_fila_agente
           where status = 'pendente' and criado_em <= now()
             and coalesce(contexto->>'tipo', '') <> all (coalesce(p_tipos, '{}'::text[]))) r on r.id = f.id
   order by r.rodada, f.criado_em, f.id
   limit greatest(1, least(coalesce(p_limite, 5), 50));
end $$;

-- ---------- o que o daemon lê: agora com o histórico dos ciclos ----------
drop function if exists public.hub_pacote_prancheta_ler(uuid);
create function public.hub_pacote_prancheta_ler(p_pedido uuid)
returns table (pacote_id uuid, lead_nome text, segmento text, cidade text, uf text, site_url text, site_tipo text, bio text,
               sinais jsonb, material jsonb, site jsonb, demo jsonb, historico jsonb)
language sql
stable
set search_path = public
as $$
  select p.id, l.nome, l.segmento, l.cidade, l.uf, l.site_url, l.site_tipo, l.bio, l.sinais, p.material, p.site, p.demo,
         coalesce(p.etapas->'site'->'historico', '[]'::jsonb)
    from public.hub_fila_agente f
    join public.hub_pacotes p on p.org_id = f.org_id and p.id::text = f.contexto->>'pacote_id'
    join public.crm_leads l on l.id = p.lead_id and l.org_id = p.org_id
   where f.id = p_pedido
     and f.status = 'em_andamento'
     and f.papel = 'producao-sites'
     and f.contexto->>'tipo' = 'site_do_pacote'
     and p.status = 'aguardando_prancheta';
$$;

-- ---------- grava o resultado: aprovado como na 20270116; reprovado refaz (ou pula, sem material) ----------
drop function if exists public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb, jsonb, jsonb);
drop function if exists public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb, jsonb, jsonb, jsonb);
create function public.hub_pacote_prancheta_salvar(
  p_pedido uuid, p_aprovado boolean, p_site jsonb, p_motivo text default null, p_demo jsonb default null,
  p_proposta jsonb default null, p_relatorio jsonb default null, p_notas jsonb default null)
returns table (resultado text)
language plpgsql
set search_path = public
as $$
declare
  f public.hub_fila_agente;
  v public.hub_pacotes;
  v_motivo text := left(coalesce(nullif(btrim(p_motivo), ''), case when p_aprovado then 'aprovado nas 4 lentes' else 'reprovado sem motivo' end), 300);
  v_demo jsonb;
  v_com_demo boolean := p_demo is not null and jsonb_typeof(p_demo) = 'object';
  v_etapas jsonb;
begin
  select * into f from public.hub_fila_agente
   where id = p_pedido and status = 'em_andamento' and papel = 'producao-sites' and contexto->>'tipo' = 'site_do_pacote'
   for update;
  if not found or p_aprovado is null then
    return query select 'pedido_invalido'::text;
    return;
  end if;
  if (p_site is not null and jsonb_typeof(p_site) <> 'object')
     or (p_proposta is not null and jsonb_typeof(p_proposta) <> 'object')
     or (p_relatorio is not null and jsonb_typeof(p_relatorio) <> 'object')
     or (p_notas is not null and jsonb_typeof(p_notas) <> 'array') then
    return query select 'pedido_invalido'::text;
    return;
  end if;
  select * into v from public.hub_pacotes p
   where p.org_id = f.org_id and p.id::text = f.contexto->>'pacote_id' and p.status = 'aguardando_prancheta'
   for update;
  if not found then
    return query select 'nao_aguarda'::text;
    return;
  end if;
  if p_aprovado and p_site is null then
    return query select 'pedido_invalido'::text;
    return;
  end if;

  if not p_aprovado then
    if v_motivo like 'material insuficiente%' then
      -- porteiro de riqueza: nada a refazer; pulado sozinho, só conta no relatório (classe `sem_material`)
      update public.hub_pacotes p
         set status = 'falhou',
             rascunho = null,
             etapas = jsonb_set(p.etapas, array['site'],
                        coalesce(p.etapas->'site', '{}'::jsonb)
                        || jsonb_build_object('status', 'pulado', 'classe', 'sem_material', 'em', now(), 'prancheta_em', now(), 'erro', v_motivo), true),
             erros = public.hub_pacote_erros(p.erros, 'Prancheta: ' || v_motivo)
       where p.id = v.id;
    else
      perform public.hub_pacote_prancheta_refazer(v.org_id, v.id, v_motivo, p_notas);
    end if;
    return query select 'ok'::text;
    return;
  end if;

  -- P2-3: sem `p_demo` a demo gravada fica, e a etapa demo não ganha a marca da Prancheta (nada é apagado calado)
  v_demo := case when v_com_demo then p_demo else v.demo end;
  v_etapas := jsonb_set(v.etapas, array['site'],
                coalesce(v.etapas->'site', '{}'::jsonb) - 'erro'
                || jsonb_build_object('status', 'pronto', 'em', now(), 'prancheta_em', now(), 'motivo', v_motivo), true);
  if v_com_demo then
    v_etapas := jsonb_set(v_etapas, array['demo'],
                  coalesce(v_etapas->'demo', '{}'::jsonb) - 'motivo'
                  || jsonb_build_object('status', 'pronto', 'em', now(), 'prancheta_em', now()), true);
  end if;

  -- a proposta e o texto do relatório escritos vão para os RASCUNHOS do pacote; publicar continua clique de gente
  if p_proposta is not null and v.proposta_id is not null then
    update public.crm_propostas c
       set doc = c.doc || jsonb_strip_nulls(jsonb_build_object(
                   'titulo', p_proposta->'titulo', 'diagnostico', p_proposta->'diagnostico', 'escopo', p_proposta->'escopo'))
     where c.id = v.proposta_id and c.org_id = v.org_id and c.status = 'rascunho';
    if found then
      v_etapas := jsonb_set(v_etapas, array['proposta'], coalesce(v_etapas->'proposta', '{}'::jsonb) || jsonb_build_object('escrito_em', now()), true);
    end if;
  end if;
  if p_relatorio is not null and v.relatorio_id is not null and jsonb_typeof(p_relatorio->'resumo') = 'string' then
    update public.crm_relatorios r
       set doc = r.doc || jsonb_build_object('resumo', p_relatorio->'resumo')
     where r.id = v.relatorio_id and r.org_id = v.org_id and r.status = 'rascunho';
    if found then
      v_etapas := jsonb_set(v_etapas, array['relatorio'], coalesce(v_etapas->'relatorio', '{}'::jsonb) || jsonb_build_object('escrito_em', now()), true);
    end if;
  end if;

  update public.hub_pacotes p
     set site = p_site,
         demo = v_demo,
         status = 'pronto',
         etapas = v_etapas
   where p.id = v.id;
  return query select 'ok'::text;
end $$;

-- ---------- pedido que morre sem gravar (expirou, caiu, cancelado, respondido sem salvar): refaz, nunca humano ----------
create or replace function public.hub_pacote_prancheta_pedido_morreu()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_motivo text := coalesce(nullif(new.contexto->>'motivo_fim', ''), case new.status
    when 'expirada' then 'a Prancheta parou no meio (o daemon caiu ou passou do tempo)'
    when 'cancelada' then 'o pedido da Prancheta foi cancelado'
    else 'a Prancheta terminou sem gravar o resultado' end);
  v_pacote uuid;
begin
  if old.status in ('pendente', 'em_andamento') and new.status not in ('pendente', 'em_andamento')
     and new.papel = 'producao-sites' and new.contexto->>'tipo' = 'site_do_pacote'
     and not exists (select 1 from public.hub_fila_agente f
                      where f.org_id = new.org_id and f.fio = new.fio and f.id <> new.id and f.status in ('pendente', 'em_andamento')) then
    select p.id into v_pacote from public.hub_pacotes p
     where p.org_id = new.org_id and p.id::text = new.contexto->>'pacote_id' and p.status = 'aguardando_prancheta';
    if found then
      perform public.hub_pacote_prancheta_refazer(new.org_id, v_pacote, 'erro técnico: ' || v_motivo, null);
    end if;
  end if;
  return null;
end $$;

-- ---------- grants (só postgres e service_role executam) ----------
revoke all on function public.hub_pacote_prancheta_refazer(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_ler(uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_pedido_morreu() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_pacote_prancheta_refazer(uuid, uuid, text, jsonb) to service_role;
    grant execute on function public.hub_pacote_prancheta_ler(uuid) to service_role;
    grant execute on function public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb, jsonb, jsonb, jsonb) to service_role;
    grant execute on function public.hub_pacote_prancheta_pedido_morreu() to service_role;
  end if;
end $$;
