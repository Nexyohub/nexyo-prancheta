-- O site do pacote passa pela Prancheta no daemon do Mac (pedido do dono, 24/11: "o site deve usar IA").
-- Idempotente (drop/add constraint, create or replace). NÃO APLICADA: quem aplica é o coordenador, com backup.
-- Depende de 20261126 (hub_pacotes), 20261121 (hub_fila_agente) e 20261222 (check de papel com 'aurora').
--
-- O orquestrador (Worker ou VPS) continua gerando a base determinística do site. Pacote que fecharia `pronto` COM site
-- pronto fecha `aguardando_prancheta`, e NA MESMA TRANSAÇÃO entra na fila do Hub um pedido do papel `producao-sites`
-- (contexto {tipo: site_do_pacote, pacote_id}). O daemon do Mac lê o pedido (`hub_pacote_prancheta_ler`), escolhe as
-- referências, estuda os concorrentes, pede a direção à IA, revisa em 4 lentes e grava (`hub_pacote_prancheta_salvar`):
--   aprovado         -> `pronto`, com o site da direção nova;
--   reprovou 2 vezes -> `revisar_humano`: a etapa do site fica `falhou` com o motivo (o "refazer" do quadro serve).
-- Daemon desligado: o pacote fica `aguardando_prancheta`. Não tem página pública (`hub_pacote_publico` só abre pronto e
-- enviado), não entra no piloto nem em "Pronto para abordar" (todos exigem `pronto`): nada é aprovado sem a IA.
--
-- INVARIANTE (achados do Codex sobre 2510161e, 24/11): todo pacote `aguardando_prancheta` tem um pedido vivo (pendente
-- ou em andamento) no fio `prancheta:<pacote>`, ou sai para `revisar_humano`, de onde o "refazer" reabre.
--   * daemon desligado: o pedido PENDENTE da Prancheta não expira (o gatilho barra a expiração); o pacote só espera;
--   * pedido que morre sem gravar (órfão expirado, cancelado, respondido depois de um erro do Hub no salvar): o gatilho
--     leva o pacote a `revisar_humano`, com a etapa site `falhou`;
--   * refazer com o pedido antigo ainda em andamento: o fechamento cria um pedido novo e cancela o antigo (que não
--     grava nem responde mais); pedido só pendente é reaproveitado (ninguém o leu ainda);
--   * pacote `pronto` de antes da Prancheta (site sem a marca `prancheta_em`): volta a `aguardando_prancheta` com pedido.

alter table public.hub_pacotes drop constraint if exists hub_pacotes_status_check;
alter table public.hub_pacotes add constraint hub_pacotes_status_check
  check (status in ('gerando','pronto','falhou','enviado','aguardando_prancheta','revisar_humano'));

-- A Prancheta passa a receber pedido pela fila (antes só rodava fora dela, em agentes/prancheta-direcao.mjs).
alter table public.hub_fila_agente drop constraint if exists hub_fila_agente_papel_check;
alter table public.hub_fila_agente add constraint hub_fila_agente_papel_check
  check (papel in ('prospector','qualificador','redator','atendente','geral','aurora','producao-sites'));

-- Enfileira o pedido da Prancheta do pacote. Pendente do mesmo pacote é reaproveitado (o daemon ainda vai ler o site
-- atual); em andamento é de uma geração anterior: o novo entra ANTES e o antigo é cancelado (o salvar e o responder só
-- valem para pedido em andamento, então o antigo não grava por cima nem fecha o pedido da geração nova).
create or replace function public.hub_pacote_prancheta_enfileirar(p_org uuid, p_id uuid, p_lead uuid)
returns void
language plpgsql
set search_path = public
as $$
begin
  if exists (select 1 from public.hub_fila_agente f
              where f.org_id = p_org and f.fio = 'prancheta:' || p_id::text and f.status = 'pendente') then
    return;
  end if;
  insert into public.hub_fila_agente (org_id, fio, papel, lead_id, pergunta, contexto)
  values (p_org, 'prancheta:' || p_id::text, 'producao-sites', p_lead,
          'Direção visual e revisão em 4 lentes do site proposto do pacote.',
          jsonb_build_object('tipo', 'site_do_pacote', 'pacote_id', p_id::text, 'autor', 'pacote'));
  update public.hub_fila_agente f set status = 'cancelada', respondido_em = now()
   where f.org_id = p_org and f.fio = 'prancheta:' || p_id::text and f.status = 'em_andamento';
end $$;

-- Fecha a geração. Novo destino `aguardando_prancheta`: guarda o rascunho (o pacote só não está aprovado ainda) e
-- enfileira o pedido da Prancheta na mesma transação (`hub_pacote_prancheta_enfileirar`).
create or replace function public.hub_pacote_fechar(p_org uuid, p_id uuid, p_status text, p_rascunho text default null, p_erro text default null)
returns setof public.hub_pacotes
language plpgsql
set search_path = public
as $$
declare
  v public.hub_pacotes;
begin
  if p_status not in ('gerando', 'pronto', 'falhou', 'aguardando_prancheta') then
    raise exception 'hub_pacote_fechar: a geração não grava o status % (enviar é ação humana)', p_status;
  end if;
  update public.hub_pacotes p
     set status = p_status,
         rascunho = case when p_status in ('pronto', 'aguardando_prancheta') then p_rascunho else null end,
         erros = public.hub_pacote_erros(p.erros, p_erro)
   where p.id = p_id and p.org_id = p_org and p.status <> 'enviado'
  returning p.* into v;
  if not found then return; end if;
  if p_status = 'aguardando_prancheta' then
    perform public.hub_pacote_prancheta_enfileirar(p_org, p_id, v.lead_id);
  end if;
  return next v;
end $$;

-- O que o daemon lê para o pedido: só com o pedido em andamento, do papel e do tipo certos, e o pacote aguardando.
-- Telefone e e-mail do lead NÃO saem daqui (o site nunca os leva; a revisão trata qualquer contato como de terceiro).
create or replace function public.hub_pacote_prancheta_ler(p_pedido uuid)
returns table (pacote_id uuid, lead_nome text, segmento text, cidade text, uf text, site_url text, sinais jsonb, site jsonb)
language sql
stable
set search_path = public
as $$
  select p.id, l.nome, l.segmento, l.cidade, l.uf, l.site_url, l.sinais, p.site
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

-- Grava o resultado da Prancheta. `resultado`: ok | pedido_invalido | nao_aguarda (pacote já saiu de aguardando).
create or replace function public.hub_pacote_prancheta_salvar(p_pedido uuid, p_aprovado boolean, p_site jsonb, p_motivo text default null)
returns table (resultado text)
language plpgsql
set search_path = public
as $$
declare
  f public.hub_fila_agente;
  v public.hub_pacotes;
  v_motivo text := left(coalesce(nullif(btrim(p_motivo), ''), case when p_aprovado then 'aprovado nas 4 lentes' else 'reprovado sem motivo' end), 300);
  v_site jsonb;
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
  update public.hub_pacotes p
     set site = v_site,
         status = case when p_aprovado then 'pronto' else 'revisar_humano' end,
         rascunho = case when p_aprovado then p.rascunho else null end,
         etapas = jsonb_set(p.etapas, array['site'],
                    coalesce(p.etapas->'site', '{}'::jsonb)
                    || jsonb_build_object('status', case when p_aprovado then 'pronto' else 'falhou' end, 'em', now(), 'prancheta_em', now())
                    || case when p_aprovado then jsonb_build_object('motivo', v_motivo) else jsonb_build_object('erro', v_motivo) end, true),
         erros = case when p_aprovado then p.erros else public.hub_pacote_erros(p.erros, 'site revisão da Prancheta: ' || v_motivo) end
   where p.id = v.id;
  return query select 'ok'::text;
end $$;

-- O pedido da Prancheta e o pacote andam juntos (gatilhos em hub_fila_agente).
-- ANTES: pendente da Prancheta não expira. O daemon desligado só atrasa; o pacote espera o Mac voltar (achado 1).
create or replace function public.hub_pacote_prancheta_nao_expira()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'pendente' and new.status = 'expirada'
     and old.papel = 'producao-sites' and old.contexto->>'tipo' = 'site_do_pacote' then
    return null; -- a linha fica como estava
  end if;
  return new;
end $$;

-- DEPOIS: pedido da Prancheta que deixa de estar vivo (expirou órfão, cancelado, respondido) com o pacote ainda
-- aguardando e sem outro pedido vivo no fio: o pacote vai a `revisar_humano`, como numa reprovação (achados 1 e 3).
create or replace function public.hub_pacote_prancheta_pedido_morreu()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_motivo text := case new.status
    when 'expirada' then 'a Prancheta parou no meio (o daemon caiu ou passou do tempo)'
    when 'cancelada' then 'o pedido da Prancheta foi cancelado'
    else 'a Prancheta terminou sem gravar o resultado' end;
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

drop trigger if exists hub_fila_prancheta_nao_expira on public.hub_fila_agente;
create trigger hub_fila_prancheta_nao_expira before update of status on public.hub_fila_agente
  for each row execute function public.hub_pacote_prancheta_nao_expira();
drop trigger if exists hub_fila_prancheta_pedido_morreu on public.hub_fila_agente;
create trigger hub_fila_prancheta_pedido_morreu after update of status on public.hub_fila_agente
  for each row execute function public.hub_pacote_prancheta_pedido_morreu();

-- Pacote `pronto` com site gerado antes da Prancheta (sem a marca `prancheta_em` que o salvar grava): não passou pela
-- revisão de 4 lentes, então volta a aguardá-la, com pedido (achado 2). Idempotente: o revisado tem a marca, e o que já
-- voltou não está mais `pronto`. Pacote sem site (etapa `aguardando`) não depende da Prancheta e fica como está.
do $$
declare
  r record;
begin
  for r in
    update public.hub_pacotes p
       set status = 'aguardando_prancheta'
     where p.status = 'pronto'
       and p.etapas->'site'->>'status' = 'pronto'
       and not (p.etapas->'site' ? 'prancheta_em')
    returning p.org_id, p.id, p.lead_id
  loop
    perform public.hub_pacote_prancheta_enfileirar(r.org_id, r.id, r.lead_id);
  end loop;
  -- Pacote já `aguardando_prancheta` sem pedido vivo (pendente ou em andamento) no fio, por exemplo porque o pedido
  -- expirou antes desta migração: sem consumidor ele ficaria parado e o Refazer devolveria `nao_refazivel`. Ganha um
  -- pedido pelo mesmo caminho do fechamento. Idempotente: na segunda passada o pedido novo está vivo.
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

revoke all on function public.hub_pacote_prancheta_enfileirar(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_nao_expira() from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_pedido_morreu() from public, anon, authenticated;
revoke all on function public.hub_pacote_fechar(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_ler(uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_pacote_fechar(uuid, uuid, text, text, text) to service_role;
    grant execute on function public.hub_pacote_prancheta_ler(uuid) to service_role;
    grant execute on function public.hub_pacote_prancheta_salvar(uuid, boolean, jsonb, text) to service_role;
  end if;
end $$;
