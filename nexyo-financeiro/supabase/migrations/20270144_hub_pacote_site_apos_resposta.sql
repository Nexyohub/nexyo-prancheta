-- NÃO APLICADA. Quem aplica é o coordenador, com backup antes. Idempotente. Vem depois da 20270124, 20270125, 20270127 e de todas até a 20270142.
--
-- Site depois da resposta (dono, 25/11: a primeira mensagem sai só com o link do relatório; "o site demo enviamos depois
-- de termos resposta"). A assinatura Claude é o único orçamento e a Prancheta leva de 10 a 25 min de IA por pacote:
-- ela só trabalha para quem respondeu.
--
-- O QUE MUDA (nenhuma função hub_pacote_prancheta_* nem hub_pacote_sem_site_* é redefinida)
--   hub_pacote_lead_respondeu             nova: mensagem de entrada ou etapa `respondeu`.
--   hub_pacote_fechar_apos_resposta       nova: o Worker fecha o pacote `pronto` SÓ com relatório. Site, demo e proposta
--                                         ficam `apos_resposta` (a peça do lead sem site é a demo; o site dele segue
--                                         dispensado). O ciclo do piloto não leva peça que não está `pronto`. Lead que
--                                         já respondeu (durante a geração ou antes de um refazer): enfileira na hora.
--   hub_pacote_apos_resposta_mandar       nova, interna (sem grant): a passagem do pacote travado à Prancheta.
--   hub_pacote_apos_resposta_enfileirar   nova: o lead respondeu → o pacote `pronto` com peça `apos_resposta` vai a
--                                         `aguardando_prancheta` com o pedido do daemon, na mesma transação (com site:
--                                         `hub_pacote_prancheta_enfileirar`; sem site: o mesmo pedido `sem-site:` da 20270120).
--   gatilhos de resposta                  mensagem de ENTRADA na caixa (qualquer canal) e etapa do lead que passa a
--                                         `respondeu` (botão "Lead respondeu" ou à mão). Falha vira aviso: nunca derruba a
--                                         mensagem do lead nem a troca de etapa.
--   saída da fila (uma vez, aqui)         pacote `aguardando_prancheta` de lead que NÃO respondeu volta a `pronto` com as
--                                         peças ainda não escritas em `apos_resposta` e o motivo na etapa; o pedido vivo
--                                         é cancelado com `motivo_fim`. Nada é apagado. O pacote é mudado ANTES do pedido:
--                                         os gatilhos `pedido_morreu` (0124, 0125) só refazem pacote `aguardando_prancheta`.
--
-- "Respondeu" = mensagem de entrada em conversa do lead OU etapa `respondeu` (o mesmo que pausa o piloto, 20270104).

create or replace function public.hub_pacote_lead_respondeu(p_org uuid, p_lead uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.crm_leads l where l.org_id = p_org and l.id = p_lead and l.stage_key = 'respondeu')
      or exists (select 1 from public.mensagens m join public.conversas c on c.id = m.conversa_id
                  where c.org_id = p_org and c.contato_id = p_lead and m.direcao = 'entrada')
$$;

-- ---------- a passagem à Prancheta (interna: quem chama já travou o pacote) ----------
-- Pacote `gerando` (lead que respondeu durante a geração) ou `pronto` com peça `apos_resposta` → `aguardando_prancheta` com
-- o pedido do daemon. Só a peça `apos_resposta` muda de status: a proposta volta a `pronto` (o contêiner existe; a Prancheta
-- escreve o texto dela e não mexe no status), site e demo a `aguardando`. Sem site: o mesmo pedido e a mesma demo de
-- `hub_pacote_sem_site_enfileirar` (20270120); com site: `hub_pacote_prancheta_enfileirar`.
create or replace function public.hub_pacote_apos_resposta_mandar(p_org uuid, p_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  v public.hub_pacotes;
  v_etapas jsonb;
  v_peca text;
begin
  select * into v from public.hub_pacotes p where p.id = p_id and p.org_id = p_org;
  v_etapas := v.etapas;
  foreach v_peca in array array['site', 'demo', 'proposta'] loop
    if v_etapas->v_peca->>'status' = 'apos_resposta' then
      v_etapas := jsonb_set(v_etapas, array[v_peca], ((v_etapas->v_peca) - 'motivo')
                    || jsonb_build_object('status', case when v_peca = 'proposta' then 'pronto' else 'aguardando' end, 'em', now()), true);
    end if;
  end loop;
  if v.demo->>'tipo' = 'pecas_sem_site' then
    if not exists (select 1 from public.hub_fila_agente f
                    where f.org_id = p_org and f.fio = 'sem-site:' || v.id::text and f.status = 'pendente') then
      insert into public.hub_fila_agente (org_id, fio, papel, lead_id, pergunta, contexto)
      values (p_org, 'sem-site:' || v.id::text, 'producao-sites', v.lead_id,
              'Direção de design e revisão em 6 lentes das páginas /presenca e /links do lead sem site.',
              jsonb_build_object('tipo', 'pecas_sem_site_do_pacote', 'pacote_id', v.id::text, 'autor', 'pacote'));
    end if;
    v_etapas := jsonb_set(v_etapas, array['demo'], (coalesce(v_etapas->'demo', '{}'::jsonb) - 'gastas' - 'erro')
                  || jsonb_build_object('tipo', 'pecas_sem_site', 'status', 'aguardando'), true);
    update public.hub_pacotes p set status = 'aguardando_prancheta', etapas = v_etapas where p.id = v.id;
  else
    update public.hub_pacotes p set status = 'aguardando_prancheta', etapas = v_etapas where p.id = v.id;
    perform public.hub_pacote_prancheta_enfileirar(p_org, v.id, v.lead_id);
  end if;
end $$;

-- ---------- o Worker fecha pronto, sem a Prancheta ----------
create or replace function public.hub_pacote_fechar_apos_resposta(p_org uuid, p_id uuid)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v public.hub_pacotes;
  v_etapas jsonb;
  v_peca text;
begin
  select * into v from public.hub_pacotes p where p.id = p_id and p.org_id = p_org and p.status = 'gerando' for update;
  if not found then
    return false;
  end if;
  -- o lead que respondeu durante a geração (ou antes de um refazer) não espera outra resposta: a Prancheta entra já
  if public.hub_pacote_lead_respondeu(p_org, v.lead_id) then
    perform public.hub_pacote_apos_resposta_mandar(p_org, v.id);
    return true;
  end if;
  v_etapas := v.etapas;
  foreach v_peca in array case when v.demo->>'tipo' = 'pecas_sem_site' then array['demo', 'proposta'] else array['site', 'demo', 'proposta'] end loop
    if coalesce(v_etapas->v_peca->>'status', '') in ('pronto', 'aguardando', 'pendente') then
      v_etapas := jsonb_set(v_etapas, array[v_peca],
                    (coalesce(v_etapas->v_peca, '{}'::jsonb) - 'erro')
                    || jsonb_build_object('status', 'apos_resposta', 'em', now(), 'motivo', 'site depois da resposta'), true);
    end if;
  end loop;
  update public.hub_pacotes p set status = 'pronto', etapas = v_etapas where p.id = v.id;
  return true;
end $$;

-- ---------- o lead respondeu: a Prancheta entra ----------
create or replace function public.hub_pacote_apos_resposta_enfileirar(p_org uuid, p_lead uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_n integer := 0;
begin
  for v_id in
    select p.id from public.hub_pacotes p
     where p.org_id = p_org and p.lead_id = p_lead and p.status = 'pronto'
       and (p.etapas->'site'->>'status' = 'apos_resposta' or p.etapas->'demo'->>'status' = 'apos_resposta')
     order by p.criado_em
       for update
  loop
    perform public.hub_pacote_apos_resposta_mandar(p_org, v_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function public.hub_pacote_apos_resposta_da_mensagem() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_lead uuid;
begin
  if new.direcao = 'entrada' then
    begin
      select contato_id into v_lead from public.conversas where id = new.conversa_id and org_id = new.org_id;
      if v_lead is not null then perform public.hub_pacote_apos_resposta_enfileirar(new.org_id, v_lead); end if;
    exception when others then
      raise warning 'hub_pacote_apos_resposta_da_mensagem: Prancheta não enfileirada (%)', sqlerrm;
    end;
  end if;
  return new;
end $$;
drop trigger if exists mensagens_pacote_apos_resposta on public.mensagens;
create trigger mensagens_pacote_apos_resposta after insert on public.mensagens
  for each row execute function public.hub_pacote_apos_resposta_da_mensagem();

create or replace function public.hub_pacote_apos_resposta_da_etapa() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.stage_key = 'respondeu' and old.stage_key is distinct from 'respondeu' then
    begin
      perform public.hub_pacote_apos_resposta_enfileirar(new.org_id, new.id);
    exception when others then
      raise warning 'hub_pacote_apos_resposta_da_etapa: Prancheta não enfileirada (%)', sqlerrm;
    end;
  end if;
  return new;
end $$;
drop trigger if exists crm_leads_pacote_apos_resposta on public.crm_leads;
create trigger crm_leads_pacote_apos_resposta after update of stage_key on public.crm_leads
  for each row execute function public.hub_pacote_apos_resposta_da_etapa();

-- ---------- saída da fila de quem não respondeu (uma vez; idempotente) ----------
do $$
declare
  r record;
  v_etapas jsonb;
  v_peca text;
  v_motivo text := 'site depois da resposta: saiu da fila da Prancheta porque o lead ainda não respondeu';
begin
  for r in
    select p.* from public.hub_pacotes p
     where p.status = 'aguardando_prancheta' and not public.hub_pacote_lead_respondeu(p.org_id, p.lead_id)
       for update
  loop
    v_etapas := r.etapas;
    foreach v_peca in array case when r.demo->>'tipo' = 'pecas_sem_site' then array['demo', 'proposta'] else array['site', 'demo', 'proposta'] end loop
      if coalesce(v_etapas->v_peca->>'status', '') not in ('pronto', 'falhou', 'pulado') or v_peca = 'proposta' then
        v_etapas := jsonb_set(v_etapas, array[v_peca],
                      coalesce(v_etapas->v_peca, '{}'::jsonb) || jsonb_build_object('status', 'apos_resposta', 'em', now(), 'motivo', v_motivo), true);
      end if;
    end loop;
    update public.hub_pacotes p set status = 'pronto', etapas = v_etapas where p.id = r.id;
    update public.hub_fila_agente f
       set status = 'cancelada', respondido_em = now(), contexto = f.contexto || jsonb_build_object('motivo_fim', v_motivo)
     where f.org_id = r.org_id and f.status in ('pendente', 'em_andamento') and f.papel = 'producao-sites'
       and f.fio in ('prancheta:' || r.id::text, 'sem-site:' || r.id::text);
  end loop;
end $$;

-- ---------- grants (só postgres e service_role executam) ----------
revoke all on function public.hub_pacote_lead_respondeu(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_apos_resposta_mandar(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_fechar_apos_resposta(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_apos_resposta_enfileirar(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_apos_resposta_da_mensagem() from public, anon, authenticated;
revoke all on function public.hub_pacote_apos_resposta_da_etapa() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_pacote_lead_respondeu(uuid, uuid) to service_role;
    grant execute on function public.hub_pacote_fechar_apos_resposta(uuid, uuid) to service_role;
    grant execute on function public.hub_pacote_apos_resposta_enfileirar(uuid, uuid) to service_role;
  end if;
end $$;
