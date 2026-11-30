-- Piloto ao vivo, rodada 6: o PROGRESSO de cada lead (pedido do dono, 24/11: "quero ver no hub o progresso de cada lead").
-- NÃO APLICADA: quem aplica é a coordenação, com backup de `hub_piloto_ao_vivo` (pg_get_functiondef) antes.
-- Idempotente (create or replace), mesma assinatura e mesmas grants da 20261230, que não é tocada. SÓ ACRESCENTA campos:
-- nenhum campo existente muda de nome, de tipo ou de valor. Depende de 20261231 (Prancheta), 20270102 (envio_ligado) e
-- 20270103 (entregue/lido em canais_fila). Nada de telefone, e-mail, preço ou texto do lead sai daqui.
--
-- Campos novos, por lead:
--   prancheta, prancheta_em  o pedido VIVO da Prancheta (fio 'prancheta:<pacote>', status pendente ou em_andamento) e quando nasceu
--   site_erro                a CLASSE do erro do site (robots | tempo_esgotado | indisponivel | outro), nunca o texto do erro
--   revisao_motivo           o CÓDIGO do 1º motivo da última revisão (lista fechada, como site_erro), nunca o texto: a régua grava a URL
--                            da mensagem e a revisora de IA escreve texto livre. Códigos: mensagem_vazia | dado_pessoal_na_mensagem |
--                            cita_preco | link_fora_do_hub | dado_pessoal_na_peca | proposta_com_valor | sem_motivo | outro
--   canais                   um item por canal: canal, tipo, estado, enviado_em, entregue_em, lido_em, respondeu
--                            (WhatsApp: entregue/lido de canais_fila via hub_piloto_contatos.fila_item_id; e-mail: só o que já há)
-- Campo novo no topo: envio_ligado (false = "só prepara, não envia").

create or replace function public.hub_piloto_ao_vivo(
  p_org uuid,
  p_desde timestamptz default '2026-11-23 00:00:00-03',
  p_limite int default 300,
  p_agora timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_cfg public.hub_piloto_config%rowtype;
  v_inst uuid := public.hub_piloto_instancia(p_org);
  v_dia date := public.hub_ponte_dia_sp(p_agora);
  v_leads jsonb;
  v_topo jsonb;
  v_enviados int;
begin
  if not public.canais_chamador_e_servico() then
    raise exception 'piloto: só o servidor (service role)' using errcode = '42501';
  end if;
  select * into v_cfg from public.hub_piloto_config where org_id = p_org;

  with esc as (
    -- os leads da tela, já cortados no limite: tudo abaixo só olha estes
    select l.id, l.org_id, l.nome, l.segmento, l.cidade, l.uf, l.stage_key, l.created_at, l.telefone, l.site_url, l.instagram,
           l.prospeccao_confiavel, l.whatsapp_verificado_em, (l.whatsapp_optout or l.email_optout) as optout_lead,
           pl.etapa, pl.situacao, pl.motivo, pl.atualizado_em as piloto_em, pl.falhas,
           coalesce(pl.atualizado_em, l.created_at) as ordem
      from public.crm_leads l
      left join public.hub_piloto_leads pl on pl.org_id = l.org_id and pl.lead_id = l.id
     where l.org_id = p_org
       and l.created_at >= p_desde
       and (l.origem = 'busca' or pl.lead_id is not null)
       and not public.hub_piloto_em_backlog(l.tags)
       and not coalesce(l.tags, '{}'::text[]) @> array['standby']::text[]
     order by coalesce(pl.atualizado_em, l.created_at) desc
     limit greatest(1, least(coalesce(p_limite, 300), 500))
  ),
  -- todos os contatos dos leads da tela, dos dois lados (WhatsApp e demais canais), lidos UMA vez pelos índices (org, lead)
  c as (
    select k.lead_id, 'whatsapp'::text as canal, k.tipo, k.estado, k.motivo, k.criado_em, k.enviado_em, k.optout_em, k.liberar_em,
           f.entregue_em, f.lido_em
      from public.hub_piloto_contatos k
      left join public.canais_fila f on f.id = k.fila_item_id and f.org_id = k.org_id
     where k.org_id = p_org and k.lead_id in (select id from esc)
    union all
    select k.lead_id, k.canal, k.tipo, k.estado, k.motivo, k.criado_em, k.enviado_em, null::timestamptz, k.liberar_em,
           null::timestamptz, null::timestamptz
      from public.hub_piloto_contatos_canal k where k.org_id = p_org and k.lead_id in (select id from esc)
  ),
  -- um item por canal e lead, pré-agregado UMA vez: o CTE `c` não tem índice, então a subconsulta correlacionada por lead
  -- varreria os contatos de todos os leads (quadrático). Aqui o `c` é lido uma vez e o join é por lead_id.
  canais_por_lead as (
    select z.lead_id, jsonb_agg(jsonb_build_object(
             'canal', z.canal, 'tipo', z.tipo, 'estado', z.estado, 'enviado_em', z.enviado_em,
             'entregue_em', z.entregue_em, 'lido_em', z.lido_em,
             'respondeu', (z.enviado_em is not null and exists (
                select 1 from public.conversas cv join public.mensagens m on m.conversa_id = cv.id
                 where cv.org_id = p_org and cv.contato_id = z.lead_id and cv.canal = z.canal
                   and m.direcao = 'entrada' and m.criado_em > z.enviado_em))) order by z.canal) as itens
      from (
        select distinct on (c2.lead_id, c2.canal) c2.lead_id, c2.canal, c2.tipo, c2.estado, c2.enviado_em, c2.entregue_em, c2.lido_em
          from c c2 order by c2.lead_id, c2.canal, (c2.tipo = 'primeiro') desc, c2.criado_em desc) z
     group by z.lead_id
  ),
  ult as (
    select distinct on (lead_id) lead_id, canal, tipo, estado, motivo, criado_em, enviado_em
      from c order by lead_id, criado_em desc
  ),
  agr as (
    -- o que vale para o lead inteiro, não só para o contato mais recente: o PRIMEIRO envio e o opt-out de qualquer contato
    select lead_id, min(enviado_em) as primeiro_envio, min(criado_em) as primeiro_contato, bool_or(optout_em is not null) as optout_contato,
           max(liberar_em) filter (where estado in ('agendado', 'enfileirado')) as agendado_para
      from c group by lead_id
  ),
  conv as (
    select distinct on (cv.contato_id) cv.contato_id, cv.id
      from public.conversas cv where cv.org_id = p_org and cv.contato_id in (select id from esc)
     order by cv.contato_id, cv.ultima_msg_em desc nulls last
  )
  select coalesce(jsonb_agg(to_jsonb(x) order by x.ordem desc), '[]'::jsonb) into v_leads
  from (
    select
      e.id as lead_id, e.nome, e.segmento, e.cidade, e.uf, e.stage_key, e.created_at as captado_em, e.ordem,
      (public.hub_ponte_telefone(e.telefone) is not null) as tem_celular,
      (coalesce(e.site_url, '') <> '') as tem_site,
      (coalesce(e.instagram, '') <> '') as tem_rede,
      e.prospeccao_confiavel,
      -- conferência do WhatsApp: ok | sem | conferindo | null (ninguém pediu ainda)
      case
        when ve.existe is false then 'sem'
        when ve.existe is true or e.whatsapp_verificado_em is not null then 'ok'
        when ve.lead_id is not null then 'conferindo'
      end as whatsapp,
      tr.decisao as triagem, tr.em as triagem_em,
      coalesce(ve.respondido_em, e.whatsapp_verificado_em) as verificacao_em, ve.pedido_em as verificacao_pedido_em,
      e.etapa, e.situacao, e.motivo, e.piloto_em, coalesce(e.falhas, 0) as falhas,
      pk.id as pacote_id, pk.status as pacote_status, pk.token as pacote_token, pk.atualizado_em as pacote_em, pk.criado_em as pacote_criado_em,
      pk.relatorio_id, pk.proposta_id,
      jsonb_build_object(
        'relatorio', pk.etapas->'relatorio'->>'status', 'proposta', pk.etapas->'proposta'->>'status',
        'demo', pk.etapas->'demo'->>'status', 'site', pk.etapas->'site'->>'status',
        'site_motivo', left(pk.etapas->'site'->>'motivo', 160)) as pecas,
      jsonb_build_object(
        'relatorio', pk.etapas->'relatorio'->>'em', 'proposta', pk.etapas->'proposta'->>'em',
        'demo', pk.etapas->'demo'->>'em', 'site', pk.etapas->'site'->>'em') as pecas_em,
      rl.token as relatorio_token, (rl.status = 'publicado') as relatorio_publicado, rl.publicado_em as relatorio_em, rl.criado_em as relatorio_criado_em,
      pr.status as proposta_status, pr.criado_em as proposta_criada_em,
      rv.aprovado as revisao_aprovada, rv.criado_em as revisao_em,
      u.canal as contato_canal, u.tipo as contato_tipo, u.estado as contato_estado, u.motivo as contato_motivo,
      u.criado_em as contato_criado_em, u.enviado_em as contato_enviado_em,
      a.primeiro_envio as primeiro_envio_em, a.primeiro_contato as primeiro_contato_em, a.agendado_para,
      (e.optout_lead or coalesce(a.optout_contato, false)) as optout,
      (a.primeiro_envio is not null and exists (
         select 1 from public.conversas cv join public.mensagens m on m.conversa_id = cv.id
          where cv.org_id = p_org and cv.contato_id = e.id and m.direcao = 'entrada' and m.criado_em > a.primeiro_envio)) as respondeu,
      (select min(m.criado_em) from public.conversas cv join public.mensagens m on m.conversa_id = cv.id
        where a.primeiro_envio is not null and cv.org_id = p_org and cv.contato_id = e.id and m.direcao = 'entrada' and m.criado_em > a.primeiro_envio) as resposta_em,
      cn.id as conversa_id,
      -- rodada 6: o progresso
      pf.status as prancheta, pf.criado_em as prancheta_em,
      -- só a classe do erro: o texto do erro pode ter endereço do lead, então nunca sai
      case
        when nullif(pk.etapas->'site'->>'erro', '') is null then null
        when pk.etapas->'site'->>'erro' ~* 'robots' then 'robots'
        when pk.etapas->'site'->>'erro' ~* '(timeout|tempo|esgot|demor)' then 'tempo_esgotado'
        when pk.etapas->'site'->>'erro' ~* '(5[0-9]{2}|dns|indispon|fora do ar)' then 'indisponivel'
        else 'outro'
      end as site_erro,
      -- só o código do motivo (mesmos casamentos de `motivoDaRevisao` no TS); o texto do motivo pode ter URL ou telefone e nunca sai
      case
        when rv.criado_em is null then null
        when nullif(btrim(rv.motivos->>0), '') is null then 'sem_motivo'
        when lower(btrim(rv.motivos->>0)) = 'mensagem vazia' then 'mensagem_vazia'
        when lower(btrim(rv.motivos->>0)) = 'mensagem com telefone ou e-mail' then 'dado_pessoal_na_mensagem'
        when lower(btrim(rv.motivos->>0)) = 'mensagem cita preço' then 'cita_preco'
        when lower(btrim(rv.motivos->>0)) ~ '^link fora do hub(:|$)' then 'link_fora_do_hub'
        when lower(btrim(rv.motivos->>0)) ~ '^(relatório|site|demonstração|proposta) com telefone ou e-mail$' then 'dado_pessoal_na_peca'
        when lower(btrim(rv.motivos->>0)) = 'proposta com valor preenchido' then 'proposta_com_valor'
        when lower(btrim(rv.motivos->>0)) = 'reprovado sem motivo' then 'sem_motivo'
        else 'outro'
      end as revisao_motivo,
      coalesce(cpl.itens, '[]'::jsonb) as canais
    from esc e
    left join public.hub_piloto_verificacoes ve on ve.org_id = e.org_id and ve.lead_id = e.id
    left join lateral (
      select ev.dados->>'decisao' as decisao, ev.created_at as em from public.crm_events ev
       where ev.org_id = e.org_id and ev.lead_id = e.id and ev.tipo = 'triagem_prospeccao'
         and not exists (select 1 from public.crm_events d where d.tipo = 'triagem_desfeita' and d.dados->>'desfaz' = ev.id::text)
       order by ev.created_at desc, ev.id desc limit 1) tr on true
    left join lateral (
      select * from public.hub_pacotes p where p.org_id = e.org_id and p.lead_id = e.id
       order by (p.status = 'enviado'), p.criado_em desc limit 1) pk on true
    left join public.crm_relatorios rl on rl.id = pk.relatorio_id and rl.org_id = e.org_id
    left join public.crm_propostas pr on pr.id = pk.proposta_id and pr.org_id = e.org_id
    left join lateral (
      select r.aprovado, r.criado_em, r.motivos from public.hub_piloto_revisoes r
       where r.org_id = e.org_id and r.lead_id = e.id order by r.criado_em desc limit 1) rv on true
    left join lateral (
      select fa.status, fa.criado_em from public.hub_fila_agente fa
       where fa.org_id = e.org_id and pk.id is not null and fa.fio = 'prancheta:' || pk.id::text and fa.status in ('pendente', 'em_andamento')
       order by fa.criado_em desc limit 1) pf on true
    left join ult u on u.lead_id = e.id
    left join canais_por_lead cpl on cpl.lead_id = e.id
    left join agr a on a.lead_id = e.id
    left join conv cn on cn.contato_id = e.id
  ) x;

  select count(*) into v_enviados from (
    select k.enviado_em from public.hub_piloto_contatos k where k.org_id = p_org and k.estado = 'enviado' and k.enviado_em >= p_agora - interval '2 days'
    union all
    select k.enviado_em from public.hub_piloto_contatos_canal k where k.org_id = p_org and k.estado = 'enviado' and k.enviado_em >= p_agora - interval '2 days'
  ) z where public.hub_ponte_dia_sp(z.enviado_em) = v_dia;

  v_topo := jsonb_build_object(
    'agora', p_agora,
    'ligado', coalesce(v_cfg.ligado, false),
    'envio_ligado', coalesce(v_cfg.envio_ligado, true),
    'pausado', coalesce(v_cfg.pausado, false),
    'pausa_motivo', v_cfg.pausa_motivo,
    'teto_hoje', public.hub_piloto_teto_hoje(p_org, p_agora, v_inst),
    'vagas_hoje', public.hub_piloto_vagas_hoje(p_org, p_agora, v_inst),
    'enviados_hoje', v_enviados,
    'proximo_envio_em', v_cfg.proximo_envio_em,
    'ciclo_em', v_cfg.ciclo_em,
    'ponte_vista_em', v_cfg.ponte_vista_em,
    'janela_aberta', public.hub_ponte_janela_aberta(p_agora));

  return jsonb_build_object('topo', v_topo, 'leads', v_leads);
end $$;

revoke all on function public.hub_piloto_ao_vivo(uuid, timestamptz, int, timestamptz) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_piloto_ao_vivo(uuid, timestamptz, int, timestamptz) to service_role;
  end if;
end $$;
