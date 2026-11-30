-- NÃO APLICADA. Etapa 2 da Prancheta: proposta, demo, site e texto do relatório ESCRITOS pela IA (decisão do dono, 24/11).
-- O Worker deixa de gerar demo e site por código: junta o `material` lido do lead (cadastro, bio, texto do site próprio,
-- achados medidos, concorrentes), grava no pacote e fecha `aguardando_prancheta`. O daemon escreve as quatro peças a
-- partir do material, as travas e as 4 lentes conferem, e o salvar grava tudo de uma vez.
-- Idempotente: `add column if not exists`, drop/create das assinaturas que mudam e create or replace no resto.
-- Quem aplica é o coordenador, com backup das funções (pg_get_functiondef + grants) antes. Vem depois de 20270111
-- (os corpos daqui partem dos que estão em produção, lidos em 24/11 e relidos em 25/11 sem divergência). Numerada 20270116
-- para vir depois da 20270113 (sem site), 20270114 e 20270115 (Helena) da main.
--
-- BACKUP ANTES (pg_get_functiondef + grants):
--   hub_pacote_prancheta_ler(uuid)
--   hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb)
--   hub_pacote_prancheta_nao_expira()
--   hub_pacote_prancheta_pedido_morreu()
--
-- O QUE MUDA
--   hub_pacotes.material                 coluna nova (jsonb): o que foi lido e medido do lead, fonte única do escritor
--   hub_pacote_material_gravar           nova: o Worker grava o material enquanto o pacote está `gerando`
--   hub_pacote_prancheta_ler             drop+create: devolve o `material` e a bio, sem exigir site gravado (o site agora
--                                        nasce na Prancheta)
--   hub_pacote_prancheta_salvar          drop da de 5 args + create com `p_proposta` e `p_relatorio` (7 args):
--                                        aprovado grava site e demo no pacote, e a proposta (título, diagnóstico, escopo)
--                                        e o texto do relatório (`resumo`) nos rascunhos do pacote em crm_propostas e
--                                        crm_relatorios (só se ainda forem rascunho). Reprovado (teto de 3 tentativas
--                                        esgotado no daemon): `revisar_humano` com os motivos.
--                                        P2-3: aprovar SEM `p_demo` não apaga a demo gravada e não marca a etapa demo
--   hub_pacote_prancheta_nao_expira      replace (P2-4): pedido em andamento sem progresso que volta a `pendente` conta
--                                        `voltas` no contexto; na 4ª volta ele expira com o motivo "a Prancheta não
--                                        respondeu" e o pacote vai a `revisar_humano`
--   hub_pacote_prancheta_pedido_morreu   replace: usa o motivo deixado no contexto (`motivo_fim`) quando há

alter table public.hub_pacotes add column if not exists material jsonb;

-- ---------- o Worker grava o material do lead (só durante a geração) ----------
create or replace function public.hub_pacote_material_gravar(p_org uuid, p_id uuid, p_material jsonb)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  if p_material is null or jsonb_typeof(p_material) <> 'object' then
    return false;
  end if;
  update public.hub_pacotes p
     set material = p_material
   where p.org_id = p_org and p.id = p_id and p.status = 'gerando';
  return found;
end $$;

-- ---------- o que o daemon lê para o pedido da Prancheta ----------
drop function if exists public.hub_pacote_prancheta_ler(uuid);
create function public.hub_pacote_prancheta_ler(p_pedido uuid)
returns table (pacote_id uuid, lead_nome text, segmento text, cidade text, uf text, site_url text, site_tipo text, bio text,
               sinais jsonb, material jsonb, site jsonb, demo jsonb)
language sql
stable
set search_path = public
as $$
  select p.id, l.nome, l.segmento, l.cidade, l.uf, l.site_url, l.site_tipo, l.bio, l.sinais, p.material, p.site, p.demo
    from public.hub_fila_agente f
    join public.hub_pacotes p on p.org_id = f.org_id and p.id::text = f.contexto->>'pacote_id'
    join public.crm_leads l on l.id = p.lead_id and l.org_id = p.org_id
   where f.id = p_pedido
     and f.status = 'em_andamento'
     and f.papel = 'producao-sites'
     and f.contexto->>'tipo' = 'site_do_pacote'
     and p.status = 'aguardando_prancheta';
$$;

-- ---------- grava o resultado da Prancheta: as quatro peças escritas ----------
-- `resultado`: ok | pedido_invalido | nao_aguarda. A rota já conferiu o escrito contra o material (esquema e travas).
drop function if exists public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb);
drop function if exists public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb, jsonb, jsonb);
create function public.hub_pacote_prancheta_salvar(
  p_pedido uuid, p_aprovado boolean, p_site jsonb, p_motivo text default null, p_demo jsonb default null,
  p_proposta jsonb default null, p_relatorio jsonb default null)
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
     or (p_relatorio is not null and jsonb_typeof(p_relatorio) <> 'object') then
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
    update public.hub_pacotes p
       set status = 'revisar_humano',
           rascunho = null,
           etapas = jsonb_set(p.etapas, array['site'],
                      coalesce(p.etapas->'site', '{}'::jsonb)
                      || jsonb_build_object('status', 'falhou', 'em', now(), 'prancheta_em', now(), 'erro', v_motivo), true),
           erros = public.hub_pacote_erros(p.erros, 'Prancheta: ' || v_motivo)
     where p.id = v.id;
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

-- ---------- P2-4: pedido sem progresso volta à fila no máximo 3 vezes ----------
-- (o gatilho hub_fila_prancheta_nao_expira, de 20261231, continua apontando para esta função)
create or replace function public.hub_pacote_prancheta_nao_expira()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_voltas int;
begin
  if new.status = 'expirada' and old.papel = 'producao-sites' and old.contexto->>'tipo' = 'site_do_pacote' then
    if old.status = 'pendente' then
      return null; -- daemon desligado: a linha fica como estava
    end if;
    if old.status = 'em_andamento' and old.progresso is null then
      v_voltas := coalesce((old.contexto->>'voltas')::int, 0) + 1;
      if v_voltas > 3 then
        -- 4ª vez que o daemon pega e não começa: expira, e o pacote vai a revisar_humano (hub_pacote_prancheta_pedido_morreu)
        new.contexto := coalesce(new.contexto, '{}'::jsonb) || jsonb_build_object('voltas', v_voltas, 'motivo_fim', 'a Prancheta não respondeu');
        return new;
      end if;
      -- o daemon pegou e não começou (a rota da Prancheta fora do ar): volta à fila, sem levar o pacote ao humano
      new.status := 'pendente';
      new.iniciado_em := null;
      new.respondido_em := null;
      new.contexto := coalesce(new.contexto, '{}'::jsonb) || jsonb_build_object('voltas', v_voltas);
    end if;
  end if;
  return new;
end $$;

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
begin
  if old.status in ('pendente', 'em_andamento') and new.status not in ('pendente', 'em_andamento')
     and new.papel = 'producao-sites' and new.contexto->>'tipo' = 'site_do_pacote'
     and not exists (select 1 from public.hub_fila_agente f
                      where f.org_id = new.org_id and f.fio = new.fio and f.id <> new.id and f.status in ('pendente', 'em_andamento')) then
    update public.hub_pacotes p
       set status = 'revisar_humano',
           rascunho = null,
           etapas = jsonb_set(p.etapas, array['site'],
                      coalesce(p.etapas->'site', '{}'::jsonb) || jsonb_build_object('status', 'falhou', 'em', now(), 'erro', v_motivo), true),
           erros = public.hub_pacote_erros(p.erros, 'site revisão da Prancheta: ' || v_motivo)
     where p.org_id = new.org_id and p.id::text = new.contexto->>'pacote_id' and p.status = 'aguardando_prancheta';
  end if;
  return null;
end $$;

-- ---------- grants (os mesmos de produção: só postgres e service_role executam) ----------
revoke all on function public.hub_pacote_material_gravar(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_ler(uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_nao_expira() from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_pedido_morreu() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_pacote_material_gravar(uuid, uuid, jsonb) to service_role;
    grant execute on function public.hub_pacote_prancheta_ler(uuid) to service_role;
    grant execute on function public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text, jsonb, jsonb, jsonb) to service_role;
    grant execute on function public.hub_pacote_prancheta_nao_expira() to service_role;
    grant execute on function public.hub_pacote_prancheta_pedido_morreu() to service_role;
  end if;
end $$;
