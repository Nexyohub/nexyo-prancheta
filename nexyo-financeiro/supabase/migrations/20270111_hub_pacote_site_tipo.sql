-- NÃO APLICADA. Prancheta: o site e a demo regenerados do CADASTRO do lead (site_tipo), a demo revisada pela Prancheta e
-- o pedido órfão que expira pelo daemon. Idempotente: roda duas vezes sem estragar (drop/create das assinaturas que
-- mudam, create or replace no resto, saneamentos que na 2ª passada não acham nada).
-- Quem aplica é o coordenador, com backup das funções (pg_get_functiondef) antes. Vem depois de 20261126 e 20261231
-- (já aplicadas, NÃO são reaplicadas: os corpos daqui partem dos que estão em produção) e é compatível com 20270104
-- (coluna `rascunhos`: o gatilho hub_pacote_rascunhos_acompanham a zera quando `rascunho` vai a null).
-- A coluna crm_leads.site_tipo já existe (nasce em 20260913_crm): não é criada aqui.
--
-- BACKUP ANTES (pg_get_functiondef + grants):
--   hub_pacote_lead(uuid, uuid)
--   hub_pacote_prancheta_ler(uuid)
--   hub_pacote_publico(text)
--   hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text)
--   hub_pacote_prancheta_nao_expira()
--
-- O QUE MUDA
--   hub_pacote_lead                      drop+create: devolve também `site_tipo` (o gerador do site lê o cadastro)
--   hub_pacote_prancheta_ler             drop+create: devolve também `site_tipo` e a `demo` (a demo passa pela Prancheta)
--   hub_pacote_publico                   drop+create: devolve os campos do CADASTRO (nome, segmento, cidade, UF,
--                                        site_url, site_tipo) da linha viva de crm_leads; a leitura pública não confia
--                                        no pacote gravado. Telefone e e-mail continuam fora
--   hub_pacote_prancheta_salvar          drop da de 4 args + create com `p_demo` (5 args, sem sobrecarga ambígua):
--                                        aprovado grava a demo regenerada (sem ela, demo nula) e marca a etapa demo
--                                        com `prancheta_em`
--   hub_pacote_prancheta_nao_expira      replace: pedido em andamento SEM progresso que expira volta a `pendente`
--                                        (rota da Prancheta fora do deploy, 404/HTML); com progresso segue ao humano
--   hub_agente_expirar_orfaos_do_daemon  nova: o daemon (sem org) expira os órfãos de toda org (rotas pendentes/batimento)
--   saneamento                           `pronto` com demo sem `prancheta_em` volta a aguardar a Prancheta;
--                                        `aguardando_prancheta` sem pedido vivo ganha um. Pacote `pronto` sem site
--                                        (etapa `aguardando`) fica como está (decisão do dono, bf189286)

-- ---------- o que os geradores recebem do lead (telefone e e-mail NÃO saem daqui) ----------
drop function if exists public.hub_pacote_lead(uuid, uuid);
create function public.hub_pacote_lead(p_org uuid, p_lead uuid)
returns table (
  id uuid, nome text, segmento text, cidade text, uf text, bio text, site_url text, site_tipo text, instagram text,
  sinais jsonb, fontes jsonb, qualificado boolean)
language sql
stable
set search_path = public
as $$
  select l.id, l.nome, l.segmento, l.cidade, l.uf, l.bio, l.site_url, l.site_tipo, l.instagram, l.sinais, l.fontes,
         public.hub_pacote_qualificado(p_org, l.id)
    from public.crm_leads l
   where l.id = p_lead and l.org_id = p_org;
$$;

-- ---------- o que o daemon lê para o pedido da Prancheta (site e demo) ----------
drop function if exists public.hub_pacote_prancheta_ler(uuid);
create function public.hub_pacote_prancheta_ler(p_pedido uuid)
returns table (pacote_id uuid, lead_nome text, segmento text, cidade text, uf text, site_url text, site_tipo text, sinais jsonb, site jsonb, demo jsonb)
language sql
stable
set search_path = public
as $$
  select p.id, l.nome, l.segmento, l.cidade, l.uf, l.site_url, l.site_tipo, l.sinais, p.site, p.demo
    from public.hub_fila_agente f
    join public.hub_pacotes p on p.org_id = f.org_id and p.id::text = f.contexto->>'pacote_id'
    join public.crm_leads l on l.id = p.lead_id and l.org_id = p.org_id
   where f.id = p_pedido
     and f.status = 'em_andamento'
     and f.papel = 'producao-sites'
     and f.contexto->>'tipo' = 'site_do_pacote'
     and p.status = 'aguardando_prancheta'
     and p.site is not null;
$$;

-- ---------- leitura pública: fatos do cadastro de uma fonte só (o lead vivo, sem cópia congelada no pacote) ----------
-- "Site próprio" é só `site_tipo = 'proprio'`, sem lista de hosts.
drop function if exists public.hub_pacote_publico(text);
create function public.hub_pacote_publico(p_token text)
returns table (status text, lead_nome text, lead_segmento text, lead_cidade text, lead_uf text, lead_site_url text, lead_site_tipo text, demo jsonb, site jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select p.status, l.nome, l.segmento, l.cidade, l.uf, l.site_url, l.site_tipo, p.demo, p.site
    from public.hub_pacotes p
    join public.crm_leads l on l.id = p.lead_id and l.org_id = p.org_id
   where char_length(coalesce(p_token, '')) >= 43
     and p.token = p_token
     and p.status in ('pronto', 'enviado');
$$;

-- ---------- grava o resultado da Prancheta (agora com a demo) ----------
-- `resultado`: ok | pedido_invalido | nao_aguarda. O daemon REGENERA a demo do cadastro e a rota a confere; aprovado
-- grava a demo regenerada (já com o visual do site) no lugar da antiga; aprovado SEM `p_demo` grava `demo = null`.
-- O `p_motivo` é o código fechado da rota (`motivoFechado`), não o texto da IA.
-- A de 4 args sai: com o `default` do 5º, as duas juntas tornariam a chamada de 4 args ambígua.
drop function if exists public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text);
create or replace function public.hub_pacote_prancheta_salvar(p_pedido uuid, p_aprovado boolean, p_site jsonb, p_motivo text default null, p_demo jsonb default null)
returns table (resultado text)
language plpgsql
set search_path = public
as $$
declare
  f public.hub_fila_agente;
  v public.hub_pacotes;
  v_motivo text := left(coalesce(nullif(btrim(p_motivo), ''), case when p_aprovado then 'aprovado nas 4 lentes' else 'reprovado sem motivo' end), 300);
  v_site jsonb;
  v_demo jsonb;
begin
  select * into f from public.hub_fila_agente
   where id = p_pedido and status = 'em_andamento' and papel = 'producao-sites' and contexto->>'tipo' = 'site_do_pacote'
   for update;
  if not found or p_aprovado is null then
    return query select 'pedido_invalido'::text;
    return;
  end if;
  if p_site is not null and jsonb_typeof(p_site) <> 'object' then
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
  v_site := coalesce(p_site, v.site);
  -- aprovado: a demo é exatamente a que a rota conferiu (regenerada do cadastro, com o visual do site); sem ela, nula
  v_demo := case
    when not p_aprovado then v.demo
    when p_demo is not null and jsonb_typeof(p_demo) = 'object' then p_demo
    else null end;
  update public.hub_pacotes p
     set site = v_site,
         demo = v_demo,
         status = case when p_aprovado then 'pronto' else 'revisar_humano' end,
         rascunho = case when p_aprovado then p.rascunho else null end,
         etapas = jsonb_set(
                    case when p_aprovado and v_demo is not null
                         then jsonb_set(p.etapas, array['demo'], coalesce(p.etapas->'demo', '{}'::jsonb) || jsonb_build_object('prancheta_em', now()), true)
                         else p.etapas end,
                    array['site'],
                    coalesce(p.etapas->'site', '{}'::jsonb)
                    || jsonb_build_object('status', case when p_aprovado then 'pronto' else 'falhou' end, 'em', now(), 'prancheta_em', now())
                    || case when p_aprovado then jsonb_build_object('motivo', v_motivo) else jsonb_build_object('erro', v_motivo) end, true),
         erros = case when p_aprovado then p.erros else public.hub_pacote_erros(p.erros, 'site revisão da Prancheta: ' || v_motivo) end
   where p.id = v.id;
  return query select 'ok'::text;
end $$;

-- ---------- pendente da Prancheta não expira; em andamento sem progresso volta à fila ----------
-- (o gatilho hub_fila_prancheta_nao_expira, de 20261231, continua apontando para esta função)
create or replace function public.hub_pacote_prancheta_nao_expira()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'expirada' and old.papel = 'producao-sites' and old.contexto->>'tipo' = 'site_do_pacote' then
    if old.status = 'pendente' then
      return null; -- daemon desligado: a linha fica como estava
    end if;
    if old.status = 'em_andamento' and old.progresso is null then
      -- o daemon pegou e não começou (a rota da Prancheta fora do ar): volta à fila, sem levar o pacote ao humano
      new.status := 'pendente';
      new.iniciado_em := null;
      new.respondido_em := null;
    end if;
  end if;
  return new;
end $$;

-- ---------- órfão expira pelo daemon ----------
-- hub_agente_expirar_orfaos só rodava nas leituras da interface (por org). O daemon não tem org: a rota `pendentes` e o
-- batimento chamam esta, que passa a MESMA função para cada org com pedido em andamento além do teto.
create or replace function public.hub_agente_expirar_orfaos_do_daemon(p_minutos int) returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_n int := 0; v_org uuid;
begin
  for v_org in
    select distinct f.org_id from public.hub_fila_agente f
     where f.status = 'em_andamento'
       and coalesce(f.iniciado_em, f.criado_em) < now() - make_interval(mins => greatest(coalesce(p_minutos, 12), 10))
  loop
    v_n := v_n + public.hub_agente_expirar_orfaos(p_minutos, v_org);
  end loop;
  return v_n;
end $$;

-- ---------- saneamento ----------
-- Pacote `pronto` cujo site não passou pela Prancheta (sem `prancheta_em` no site) ou aprovado antes de a demo passar
-- por ela (com demo e sem `prancheta_em` na etapa demo): volta a aguardá-la, com pedido. Pacote `aguardando_prancheta`
-- sem pedido vivo no fio ganha um. Idempotente: o revisado tem as marcas e o pedido novo está vivo na 2ª passada.
do $$
declare
  r record;
begin
  for r in
    update public.hub_pacotes p
       set status = 'aguardando_prancheta'
     where p.status = 'pronto'
       and p.etapas->'site'->>'status' = 'pronto'
       and (not (p.etapas->'site' ? 'prancheta_em')
            or (jsonb_typeof(p.demo) = 'object' and not coalesce(p.etapas->'demo' ? 'prancheta_em', false)))
    returning p.org_id, p.id, p.lead_id
  loop
    perform public.hub_pacote_prancheta_enfileirar(r.org_id, r.id, r.lead_id);
  end loop;
  for r in
    select p.org_id, p.id, p.lead_id
      from public.hub_pacotes p
     where p.status = 'aguardando_prancheta'
       and not exists (select 1 from public.hub_fila_agente f
                        where f.org_id = p.org_id and f.fio = 'prancheta:' || p.id::text
                          and f.status in ('pendente', 'em_andamento'))
  loop
    perform public.hub_pacote_prancheta_enfileirar(r.org_id, r.id, r.lead_id);
  end loop;
end $$;

-- ---------- grants (os mesmos de produção: só postgres e service_role executam) ----------
revoke all on function public.hub_pacote_lead(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_ler(uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_publico(text) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_nao_expira() from public, anon, authenticated;
revoke all on function public.hub_agente_expirar_orfaos_do_daemon(int) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_pacote_lead(uuid, uuid) to service_role;
    grant execute on function public.hub_pacote_prancheta_ler(uuid) to service_role;
    grant execute on function public.hub_pacote_publico(text) to service_role;
    grant execute on function public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb) to service_role;
    grant execute on function public.hub_pacote_prancheta_nao_expira() to service_role;
    grant execute on function public.hub_agente_expirar_orfaos_do_daemon(int) to service_role;
  end if;
end $$;
