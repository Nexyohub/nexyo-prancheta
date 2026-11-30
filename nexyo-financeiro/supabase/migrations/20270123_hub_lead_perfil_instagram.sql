-- NÃO APLICADA. Quem aplica é o coordenador. Idempotente.
--
-- Perfil do Instagram do lead sem site (coordenação, 25/11; o dono autorizou usar os créditos que já existem, sem compra).
-- O daemon do Mac lê o perfil UMA vez por lead no ScrapeCreators (1 crédito) quando o lead entra no caminho sem site, e grava
-- aqui só as FRASES filtradas por código, cada uma com a fonte (`bio_inteira` ou `legenda` com o post). A resposta bruta é dado
-- de terceiro e não é gravada. A chave mora só no Mac; o banco nunca a vê.
-- Freios, no banco (o daemon não decide sozinho):
--   * uma linha por lead: `ok`, `sem_perfil` ou `falhou` encerram, e o lead nunca é buscado de novo;
--   * no máximo 2 tentativas por lead (1 nova tentativa depois de ERRO gravado, ou de 12 min sem resposta); reserva em voo
--     devolve `em_andamento` (dois pedidos juntos não pagam duas vezes); a 3ª reserva vira `falhou`;
--   * teto duro de 100 reservas por dia (dia de São Paulo), contadas na reserva, antes da chamada;
--   * saldo informado abaixo de 500: não reserva (`saldo_baixo`), e o daemon avisa no pedido.
-- Só a service role (a rota do daemon) chama as funções; RLS ligada e sem política nas duas tabelas.

create table if not exists public.hub_lead_perfil_instagram (
  lead_id uuid primary key references public.crm_leads(id) on delete cascade,
  org_id uuid not null,
  handle text not null,
  status text not null default 'reservado',
  tentativas integer not null default 0,
  creditos integer not null default 0,
  frases jsonb not null default '[]'::jsonb,
  saldo_depois integer,
  erro_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint hub_lead_perfil_instagram_status check (status in ('reservado', 'ok', 'sem_perfil', 'falhou')),
  constraint hub_lead_perfil_instagram_tentativas check (tentativas between 0 and 2),
  constraint hub_lead_perfil_instagram_frases check (jsonb_typeof(frases) = 'array' and jsonb_array_length(frases) <= 40)
);

alter table public.hub_lead_perfil_instagram add column if not exists erro_em timestamptz;

create table if not exists public.hub_perfil_instagram_dia (
  dia date primary key,
  reservados integer not null default 0,
  saldo integer
);

alter table public.hub_lead_perfil_instagram enable row level security;
alter table public.hub_perfil_instagram_dia enable row level security;
revoke all on table public.hub_lead_perfil_instagram from public, anon, authenticated;
revoke all on table public.hub_perfil_instagram_dia from public, anon, authenticated;

-- O lead do pedido: o MESMO filtro de `hub_pacote_sem_site_ler` (pedido em andamento do tipo certo, pacote aguardando).
create or replace function public.hub_lead_perfil_do_pedido(p_pedido uuid)
returns table (lead_id uuid, org_id uuid, handle text)
language sql stable security definer set search_path = public as $$
  select p.lead_id, p.org_id,
         nullif(lower(regexp_replace(btrim(coalesce(p.demo->'links'->>'handle', '')), '^@', '')), '')
    from public.hub_fila_agente f
    join public.hub_pacotes p on p.org_id = f.org_id and p.id::text = f.contexto->>'pacote_id'
   where f.id = p_pedido
     and f.status = 'em_andamento'
     and f.papel = 'producao-sites'
     and f.contexto->>'tipo' = 'pecas_sem_site_do_pacote'
     and p.status = 'aguardando_prancheta'
     and p.demo->>'tipo' = 'pecas_sem_site'
$$;

create or replace function public.hub_lead_perfil_reservar(p_pedido uuid, p_saldo integer)
returns table (decisao text, handle text)
language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
  c_teto_dia constant integer := 100;
  c_saldo_minimo constant integer := 500;
  v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
  v_lead uuid; v_org uuid; v_handle text;
  v_linha public.hub_lead_perfil_instagram;
  v_reservados integer;
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_lead_perfil_reservar: só a service role' using errcode = '42501';
  end if;
  select d.lead_id, d.org_id, d.handle into v_lead, v_org, v_handle from public.hub_lead_perfil_do_pedido(p_pedido) d;
  if v_lead is null then return query select 'nao_aguarda'::text, null::text; return; end if;
  -- uma reserva por vez no banco inteiro: o teto do dia e a linha do lead não correm
  perform pg_advisory_xact_lock(hashtext('hub_lead_perfil_instagram'));
  select * into v_linha from public.hub_lead_perfil_instagram l where l.lead_id = v_lead for update;
  if found and v_linha.status <> 'reservado' then return query select 'ja_tem'::text, v_linha.handle; return; end if;
  if found and v_linha.tentativas >= 2 then
    update public.hub_lead_perfil_instagram set status = 'falhou', atualizado_em = now() where lead_id = v_lead;
    return query select 'ja_tem'::text, v_linha.handle; return;
  end if;
  -- Reserva em voo (outro pedido do mesmo lead buscando agora): a nova tentativa só sai depois de um ERRO gravado, ou depois de
  -- 12 min sem resposta (o daemon caiu). Sem isso, dois pedidos juntos pagariam duas vezes (revisão da Sonnet, M1).
  if found and v_linha.erro_em is null and v_linha.atualizado_em > now() - interval '12 minutes' then
    return query select 'em_andamento'::text, null::text; return;
  end if;
  if v_handle is null or v_handle !~ '^[a-z0-9._]{1,30}$' then return query select 'sem_handle'::text, null::text; return; end if;
  insert into public.hub_perfil_instagram_dia as d (dia, reservados, saldo) values (v_dia, 0, p_saldo)
    on conflict (dia) do update set saldo = coalesce(excluded.saldo, d.saldo)
    returning d.reservados into v_reservados;
  if p_saldo is null or p_saldo < c_saldo_minimo then return query select 'saldo_baixo'::text, null::text; return; end if;
  if v_reservados >= c_teto_dia then return query select 'teto_dia'::text, null::text; return; end if;
  update public.hub_perfil_instagram_dia set reservados = reservados + 1 where dia = v_dia;
  insert into public.hub_lead_perfil_instagram (lead_id, org_id, handle, status, tentativas) values (v_lead, v_org, v_handle, 'reservado', 1)
    on conflict (lead_id) do update set tentativas = public.hub_lead_perfil_instagram.tentativas + 1, erro_em = null, atualizado_em = now();
  return query select 'buscar'::text, v_handle;
end $$;

-- p_status: `ok` (com as frases), `sem_perfil` (privado ou inexistente: encerra) ou `erro` (a chamada falhou: segue reservado
-- para a 1 nova tentativa; depois da 2ª, `falhou`). As frases já vêm conferidas pela rota (`validarFrasesDoPerfil`).
create or replace function public.hub_lead_perfil_gravar(p_pedido uuid, p_status text, p_frases jsonb, p_creditos integer, p_saldo integer)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
  v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
  v_lead uuid;
  v_linha public.hub_lead_perfil_instagram;
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_lead_perfil_gravar: só a service role' using errcode = '42501';
  end if;
  if p_status not in ('ok', 'sem_perfil', 'erro') then return 'pedido_invalido'; end if;
  if p_status = 'ok' and (p_frases is null or jsonb_typeof(p_frases) <> 'array' or jsonb_array_length(p_frases) > 40) then return 'pedido_invalido'; end if;
  select d.lead_id into v_lead from public.hub_lead_perfil_do_pedido(p_pedido) d;
  if v_lead is null then return 'nao_aguarda'; end if;
  select * into v_linha from public.hub_lead_perfil_instagram l where l.lead_id = v_lead for update;
  if not found or v_linha.status <> 'reservado' then return 'nao_reservado'; end if;
  update public.hub_lead_perfil_instagram
     set status = case p_status when 'erro' then (case when v_linha.tentativas >= 2 then 'falhou' else 'reservado' end) else p_status end,
         frases = case when p_status = 'ok' then p_frases else frases end,
         creditos = creditos + greatest(coalesce(p_creditos, 0), 0),
         saldo_depois = coalesce(p_saldo, saldo_depois),
         erro_em = case when p_status = 'erro' then now() else erro_em end,
         atualizado_em = now()
   where lead_id = v_lead;
  if p_saldo is not null then
    insert into public.hub_perfil_instagram_dia as d (dia, saldo) values (v_dia, p_saldo) on conflict (dia) do update set saldo = excluded.saldo;
  end if;
  return 'ok';
end $$;

create or replace function public.hub_lead_perfil_ler(p_pedido uuid)
returns table (status text, frases jsonb)
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_lead_perfil_ler: só a service role' using errcode = '42501';
  end if;
  return query
  select l.status, case when l.status = 'ok' then l.frases else '[]'::jsonb end
    from public.hub_lead_perfil_do_pedido(p_pedido) d
    join public.hub_lead_perfil_instagram l on l.lead_id = d.lead_id;
end $$;

revoke all on function public.hub_lead_perfil_do_pedido(uuid) from public, anon, authenticated;
revoke all on function public.hub_lead_perfil_reservar(uuid, integer) from public, anon, authenticated;
revoke all on function public.hub_lead_perfil_gravar(uuid, text, jsonb, integer, integer) from public, anon, authenticated;
revoke all on function public.hub_lead_perfil_ler(uuid) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update on public.hub_lead_perfil_instagram to service_role;
    grant select, insert, update on public.hub_perfil_instagram_dia to service_role;
    grant execute on function public.hub_lead_perfil_reservar(uuid, integer) to service_role;
    grant execute on function public.hub_lead_perfil_gravar(uuid, text, jsonb, integer, integer) to service_role;
    grant execute on function public.hub_lead_perfil_ler(uuid) to service_role;
  end if;
end $$;
