-- Piloto: abordar o lead em TODOS os canais que ele tem (regra do dono, 24/11, literal: "lead que tiver
-- whatsapp/email/instagram/linkedin e etc... deve abordá-lo em TODOS").
-- Idempotente: roda duas vezes sem estragar. NÃO APLICADA: provada em PGlite (`lib/piloto/todos-os-canais.banco.test.ts`);
-- quem aplica é o coordenador, com backup das funções (pg_get_functiondef) antes. Vem depois de 20261227, 20261230,
-- 20261231 e 20270101-03 (troca corpos de lá: as trocas por âncora param com ERRO se o corpo mudou por outro caminho).
-- Só preparar (20270102) continua valendo: os corpos substituídos inteiros (hub_piloto_agendar, hub_piloto_agendar_canal)
-- partem dos vigentes e mantêm a trava `envio_desligado`; os novos (seguimento por canal, canal seguinte, fila assistida,
-- "marquei como enviado") têm a mesma trava; a lista de eventos mantém `funil_parado`. hub_ponte_puxar,
-- hub_piloto_pode_sair e hub_piloto_email_reservar não são substituídos (o e-mail só ganha uma troca por âncora que
-- preserva a chamada a hub_piloto_pode_sair).
--
-- CADÊNCIA (constantes em `lib/piloto/cadencia.ts`): WhatsApp → e-mail → Instagram → LinkedIn, cada canal 3 h depois do
-- anterior, empurrado para a janela que já existe (`hub_auto_proxima_abertura_ponte`: seg–sex 9h–19h no fuso da org e no
-- de SP). O primeiro contato do lead sai como antes (hub_piloto_pendentes / hub_piloto_pendentes_canais); os canais
-- seguintes e os seguimentos de e-mail, Instagram e LinkedIn vêm de `hub_piloto_pendentes_proximos_canais`: um item por
-- lead por rodada, só quando o horário dele está a no máximo um intervalo (a revisão de 24 h fica fresca).
-- Instagram e LinkedIn continuam NUNCA automáticos: agendados para o futuro ficam `agendado` e entram na fila de envio
-- assistido (`aguardando_manual`) no horário deles; o seguimento dessas redes também é assistido.
-- PAUSA: mensagem de entrada do lead (qualquer canal), etapa além de `contatado` (inclui `respondeu` marcado à mão) e o
-- botão "Lead respondeu" da fila assistida cancelam o que está agendado ou esperando, em todos os canais, com evento.
-- Opt-out de WhatsApp OU de e-mail para todos os canais (ruling conservador, LGPD).
--
-- O QUE MUDA
--   hub_piloto_contatos_canal          índice: um contato vivo por (lead, canal, tipo), não mais por (lead, tipo)
--   hub_piloto_eventos                 tipo novo `canais_pausados` (dados: motivo, quantos, quais canais; sem contato)
--   hub_piloto_agendar                 sem a trava "e-mail ou DM vivos barram o WhatsApp"; pausa; mesmo minuto
--   hub_piloto_agendar_canal           canal seguinte de lead já em abordagem; opt-out de qualquer canal; IG/LI futuro
--   hub_piloto_reservar (âncoras)      opt-out de e-mail; lead em abordagem multicanal não é "já contatado"; pausa
--   hub_piloto_email_reservar (âncora) idem
--   hub_piloto_pendentes (âncoras)     opt-out de e-mail fora; seguimento do WhatsApp não sai com o lead pausado
--   hub_piloto_fila_manual             põe na fila o IG/LI que chegou no horário; lead pausado fora; leva o `tipo`
--   hub_piloto_marcar_enviado_manual   segundo canal de lead já contatado vale; pausado cancela
--   novas                              hub_piloto_lead_pausado, hub_piloto_em_abordagem, hub_piloto_pausar_lead,
--                                      hub_piloto_pendentes_proximos_canais, hub_piloto_agendar_seguimento_canal,
--                                      hub_piloto_lead_respondeu, gatilhos de pausa em crm_leads e mensagens
--   hub_pacotes                        coluna `rascunhos` (texto por canal) + hub_pacote_rascunhos_gravar;
--                                      hub_pacotes_revisoes: abordável sem telefone (≥ 1 canal), devolve os canais
--   hub_piloto_revisoes                coluna `canal` (whatsapp/email/dm) em toda revisão; revisao_gravar e
--                                      vereditos_do_lead (âncoras) gravam e devolvem o canal; variante cortada mantém `.dm`
-- Ordem real: o canal seguinte só sai depois de o anterior SAIR, 3 h contadas da saída. `contatado_em` anterior ao
-- primeiro envio do piloto é contato de gente e derruba o automático (`ja_contatado`).
-- Travas intactas: teto (cada canal conta), janela, opt-out, backlog-330, origem de prospecção, revisão do MESMO texto.

-- ---------- troca por âncora (a mesma régua de 20261230) ----------
create or replace function public.hub_piloto_trocar_no_corpo_32(p_fn regprocedure, p_antes text, p_depois text)
returns void language plpgsql set search_path to 'public' as $f$
declare v text := pg_get_functiondef(p_fn);
begin
  if position(p_antes in v) > 0 then
    execute replace(v, p_antes, p_depois);
  elsif position(p_depois in v) = 0 then
    raise exception 'migração 20270104: âncora não encontrada em % (o corpo mudou; reveja antes de aplicar)', p_fn;
  end if;
end $f$;

-- ---------- um contato vivo por (lead, canal, tipo) ----------
drop index if exists public.hub_piloto_contatos_canal_lead_uidx;
create unique index if not exists hub_piloto_contatos_canal_lead_canal_uidx
  on public.hub_piloto_contatos_canal(org_id, lead_id, canal, tipo) where estado <> 'cancelado';
create index if not exists hub_piloto_contatos_canal_lead_idx on public.hub_piloto_contatos_canal(org_id, lead_id);

-- ---------- evento novo ----------
alter table public.hub_piloto_eventos drop constraint if exists hub_piloto_eventos_tipo_check;
alter table public.hub_piloto_eventos add constraint hub_piloto_eventos_tipo_check check (tipo in (
  'ligado', 'desligado', 'pausa_auto', 'pausa_manual', 'retomado', 'capta', 'qualificou', 'config',
  'piloto_enviado', 'aquecido', 'ciclo_cortado', 'revisao_aprovada', 'revisao_reprovada', 'revisao_fora', 'devolvido',
  'descartado_dono', 'manual_enviado', 'funil_parado', 'canais_pausados'));

-- ---------- o lead parou a abordagem? ----------
-- Respondeu em qualquer canal (mensagem de entrada em conversa dele), saiu de `novo`/`contatado` (respondeu, perdido,
-- fechado... inclusive à mão) ou pediu para não ser contatado em QUALQUER canal.
create or replace function public.hub_piloto_lead_pausado(p_org uuid, p_lead uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.crm_leads l where l.org_id = p_org and l.id = p_lead
                  and (l.stage_key not in ('novo', 'contatado') or l.whatsapp_optout or coalesce(l.email_optout, false)))
      or exists (select 1 from public.mensagens m join public.conversas c on c.id = m.conversa_id
                  where c.org_id = p_org and c.contato_id = p_lead and m.direcao = 'entrada')
$$;

-- O piloto já abordou o lead por outro canal E o `contatado_em` do lead é desse envio. Só conta contato que SAIU
-- (WhatsApp enfileirado na ponte ou enviado, e-mail saindo ou enviado, falho depois de sair): um agendado não explica o
-- `contatado_em` de outro canal. E `contatado_em` anterior ao primeiro envio do piloto é contato de gente (o botão
-- wa.me grava `contatado_em` e nunca o reescreve): aí o lead NÃO está em abordagem do piloto e o automático cai com
-- `ja_contatado`. Folga de 1 minuto: o gatilho da ponte e o desfecho do piloto carimbam o mesmo envio com relógios
-- (now() e clock_timestamp()) da mesma transação. `p_exceto`: não conta o próprio canal.
create or replace function public.hub_piloto_em_abordagem(p_org uuid, p_lead uuid, p_exceto text default null) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  with saidos as (
    select 'whatsapp'::text as canal, coalesce(c.enviado_em, c.enfileirado_em) as saiu_em
      from public.hub_piloto_contatos c
     where c.org_id = p_org and c.lead_id = p_lead and c.tipo = 'primeiro' and c.estado in ('enfileirado', 'enviado', 'falhou')
       and coalesce(c.enviado_em, c.enfileirado_em) is not null
    union all
    select k.canal, coalesce(k.enviado_em, k.enfileirado_em)
      from public.hub_piloto_contatos_canal k
     where k.org_id = p_org and k.lead_id = p_lead and k.tipo = 'primeiro' and k.estado in ('enviando', 'enviado', 'falhou')
       and coalesce(k.enviado_em, k.enfileirado_em) is not null)
  select exists (select 1 from saidos where canal is distinct from p_exceto)
     and coalesce((select l.contatado_em from public.crm_leads l where l.id = p_lead and l.org_id = p_org)
                    >= (select min(saiu_em) from saidos) - interval '1 minute', true)
$$;

-- Outro contato do lead (qualquer canal, qualquer tipo, não cancelado) marcado para o mesmo minuto.
create or replace function public.hub_piloto_mesmo_minuto(p_org uuid, p_lead uuid, p_liberar timestamptz, p_canal text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select (p_canal <> 'whatsapp' and exists (
            select 1 from public.hub_piloto_contatos c where c.org_id = p_org and c.lead_id = p_lead and c.estado <> 'cancelado'
               and abs(extract(epoch from c.liberar_em - p_liberar)) < 60))
      or exists (select 1 from public.hub_piloto_contatos_canal k where k.org_id = p_org and k.lead_id = p_lead and k.estado <> 'cancelado'
                    and k.canal <> p_canal and abs(extract(epoch from k.liberar_em - p_liberar)) < 60)
$$;

-- ---------- o envio do piloto por outro canal não é "histórico" do número ----------
-- `hub_piloto_registrar_saida` (20261230) grava na conversa do lead o e-mail e a DM que o piloto mandou. Com todos os
-- canais, isso fazia o número do lead parecer já contatado (o WhatsApp do lead que recebeu o e-mail nunca saía) e o
-- seguimento do WhatsApp cair em `conversa_andou` pela saída do e-mail. Saída do piloto (autor nulo) numa conversa que não
-- é de WhatsApp não conta; entrada (o lead escreveu) e saída humana continuam contando, em qualquer canal.
create or replace function public.hub_piloto_mensagem_conta(p_direcao text, p_autor uuid, p_canal text) returns boolean
language sql immutable set search_path = public as $$
  select not (p_direcao = 'saida' and p_autor is null and coalesce(p_canal, 'whatsapp') <> 'whatsapp')
$$;

create or replace function public.hub_piloto_numero_tem_historico(p_org uuid, p_para text, p_ignorar uuid default null)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (
      select 1 from public.canais_fila f
       where f.org_id = p_org and public.hub_piloto_chave(f.para) = p_para and f.id is distinct from p_ignorar
         -- item que a pausa derrubou antes de sair não é contato (rodada 5)
         and not (f.estado = 'falhou' and f.erro = 'piloto_pausado'))
    or exists (
      select 1 from public.mensagens m
        join public.conversas c on c.id = m.conversa_id
        join public.crm_leads l on l.id = c.contato_id and l.org_id = c.org_id
       where c.org_id = p_org and public.hub_piloto_chave(l.telefone) = p_para
         and public.hub_piloto_mensagem_conta(m.direcao, m.autor_id, c.canal))
$$;

create or replace function public.hub_piloto_numero_conversou(p_org uuid, p_para text, p_desde timestamptz)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (
    select 1 from public.mensagens m
      join public.conversas c on c.id = m.conversa_id
      join public.crm_leads l on l.id = c.contato_id and l.org_id = c.org_id
     where c.org_id = p_org and public.hub_piloto_chave(l.telefone) = p_para and m.criado_em > p_desde
       and public.hub_piloto_mensagem_conta(m.direcao, m.autor_id, c.canal))
$$;

-- ---------- pausar todos os canais do lead ----------
-- Cancela o que ainda não saiu: e-mail agendado, DM agendada ou na fila assistida, WhatsApp agendado ou ainda pendente
-- na fila da ponte. O que está saindo (`enviando`, item retirado pela ponte) não se desfaz. Grava UM evento com o motivo
-- e os canais, sem telefone nem e-mail. Uso interno (gatilhos e o botão "Lead respondeu").
create or replace function public.hub_piloto_pausar_lead(p_org uuid, p_lead uuid, p_motivo text, p_agora timestamptz,
  p_autor uuid default null) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare v_n int := 0; v_w int := 0; v_canais text[];
begin
  with c as (
    update public.hub_piloto_contatos_canal set estado = 'cancelado', motivo = p_motivo, atualizado_em = p_agora
     where org_id = p_org and lead_id = p_lead and estado in ('agendado', 'aguardando_manual')
    returning canal)
  select count(*), array_agg(distinct canal) into v_n, v_canais from c;
  perform public.hub_piloto_derrubar_pendentes(p_org, p_lead, p_motivo, p_agora);
  with w as (
    update public.hub_piloto_contatos set estado = 'cancelado', motivo = p_motivo, resolvido_em = p_agora, atualizado_em = p_agora
     where org_id = p_org and lead_id = p_lead
       and (estado = 'agendado' or (estado = 'falhou' and motivo = p_motivo and enviado_em is null))
    returning 1)
  select count(*) into v_w from w;
  if v_n + v_w > 0 then
    insert into public.hub_piloto_eventos (org_id, tipo, autor, lead_id, dados, criado_em)
    values (p_org, 'canais_pausados', p_autor, p_lead, jsonb_build_object('motivo', p_motivo, 'cancelados', v_n + v_w,
      'canais', to_jsonb(coalesce(v_canais, '{}'::text[]) || case when v_w > 0 then array['whatsapp'] else '{}'::text[] end)), p_agora);
  end if;
  return v_n + v_w;
end $$;

-- Opt-out em qualquer canal e saída de `novo`/`contatado` (respondeu, perdido...) param todos os canais.
create or replace function public.hub_piloto_pausa_do_lead() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if (new.whatsapp_optout and not coalesce(old.whatsapp_optout, false))
     or (coalesce(new.email_optout, false) and not coalesce(old.email_optout, false)) then
    perform public.hub_piloto_pausar_lead(new.org_id, new.id, 'nao_contatar', clock_timestamp());
  elsif new.stage_key is distinct from old.stage_key and new.stage_key not in ('novo', 'contatado') then
    perform public.hub_piloto_pausar_lead(new.org_id, new.id,
      case when new.stage_key = 'respondeu' then 'lead_respondeu' else 'fora_de_etapa' end, clock_timestamp());
  end if;
  return new;
end $$;
drop trigger if exists crm_leads_piloto_todos_os_canais on public.crm_leads;
create trigger crm_leads_piloto_todos_os_canais after update of whatsapp_optout, email_optout, stage_key on public.crm_leads
  for each row execute function public.hub_piloto_pausa_do_lead();

-- Mensagem de entrada (o lead escreveu, por qualquer canal que grava na caixa): para todos os canais dele.
create or replace function public.hub_piloto_resposta_recebida() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_lead uuid;
begin
  if new.direcao = 'entrada' then
    -- como os irmãos de 20261230: a pausa falhar vira aviso, nunca derruba a mensagem que o lead mandou
    begin
      select contato_id into v_lead from public.conversas where id = new.conversa_id and org_id = new.org_id;
      if v_lead is not null then perform public.hub_piloto_pausar_lead(new.org_id, v_lead, 'lead_respondeu', clock_timestamp()); end if;
    exception when others then
      raise warning 'hub_piloto_resposta_recebida: pausa não aplicada (%)', sqlerrm;
    end;
  end if;
  return new;
end $$;
drop trigger if exists mensagens_piloto_resposta on public.mensagens;
create trigger mensagens_piloto_resposta after insert on public.mensagens
  for each row execute function public.hub_piloto_resposta_recebida();

-- ---------- "Lead respondeu" (fila de envio assistido) ----------
-- Quem viu a resposta no Instagram ou no LinkedIn marca. Dono e administrador. Para tudo do lead e leva a etapa a
-- `respondeu` (só de `novo`/`contatado`: etapa mais adiante já é do time).
create or replace function public.hub_piloto_lead_respondeu(p_org uuid, p_contato uuid, p_autor uuid, p_agora timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_lead uuid; v_n int;
begin
  if not public.canais_chamador_e_servico() then
    raise exception 'piloto: só o servidor (service role)' using errcode = '42501';
  end if;
  if p_autor is null or coalesce(public.hub_ponte_papel_do_autor(p_org, p_autor), '') not in ('dono', 'admin') then
    return jsonb_build_object('ok', false, 'motivo', 'sem_permissao');
  end if;
  select lead_id into v_lead from public.hub_piloto_contatos_canal where id = p_contato and org_id = p_org;
  if v_lead is null then return jsonb_build_object('ok', false, 'motivo', 'fora_da_fila'); end if;
  perform 1 from public.crm_leads where id = v_lead and org_id = p_org for update;
  v_n := public.hub_piloto_pausar_lead(p_org, v_lead, 'lead_respondeu', p_agora, p_autor);
  update public.crm_leads set stage_key = 'respondeu', updated_at = clock_timestamp()
   where id = v_lead and org_id = p_org and stage_key in ('novo', 'contatado');
  return jsonb_build_object('ok', true, 'cancelados', v_n);
end $$;

-- ---------- agendar pelo WhatsApp ----------
-- hub_piloto_agendar (versão de 20261227) sem a trava "uma abordagem por lead em qualquer canal": e-mail ou DM vivos não
-- barram mais o WhatsApp, que entra como mais um canal. Opt-out de e-mail também barra; lead pausado não recebe; nunca
-- no mesmo minuto de outro canal do lead.
create or replace function public.hub_piloto_agendar(p_org uuid, p_instancia uuid, p_lead uuid, p_pacote uuid, p_tipo text,
  p_texto text, p_variante text, p_liberar_em timestamptz, p_agora timestamptz default now(), p_similaridade numeric default 0,
  p_conferir boolean default false)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_cfg public.hub_piloto_config%rowtype; v_lead record; v_para text; v_primeiro record; v_id uuid; v_bloqueio text; v_multi boolean;
  v_texto text := nullif(btrim(coalesce(p_texto, ''), E' \t\r\n'), ''); v_sim numeric := coalesce(p_similaridade, 0);
  v_liberar timestamptz := coalesce(p_liberar_em, p_agora);
begin
  -- o texto é aparado como o md5 da revisão (`hub_piloto_revisao_valida`), senão o mesmo texto não casaria
  if not public.canais_chamador_e_servico() then
    raise exception 'piloto: só o servidor (service role)' using errcode = '42501';
  end if;
  perform 1 from public.canais_instancias where id = p_instancia and org_id = p_org and provedor = 'ponte' for update;
  if not found then return jsonb_build_object('agendado', false, 'motivo', 'instancia_invalida'); end if;
  select * into v_cfg from public.hub_piloto_config where org_id = p_org;
  if not found or not v_cfg.ligado then return jsonb_build_object('agendado', false, 'motivo', 'desligado'); end if;
  if not v_cfg.envio_ligado then return jsonb_build_object('agendado', false, 'motivo', 'envio_desligado'); end if;
  if v_cfg.pausado then return jsonb_build_object('agendado', false, 'motivo', 'pausado'); end if;
  if p_tipo is null or p_tipo not in ('primeiro', 'seguimento') then return jsonb_build_object('agendado', false, 'motivo', 'tipo_invalido'); end if;
  if v_texto is null then return jsonb_build_object('agendado', false, 'motivo', 'texto_vazio'); end if;
  if p_variante is not null and length(p_variante) not between 1 and 200 then return jsonb_build_object('agendado', false, 'motivo', 'variante_invalida'); end if;
  if v_sim < 0 or v_sim > 1 then return jsonb_build_object('agendado', false, 'motivo', 'similaridade_invalida'); end if;
  if v_sim >= 0.6 then return jsonb_build_object('agendado', false, 'motivo', 'texto_parecido'); end if;

  select id, telefone, whatsapp_optout, coalesce(email_optout, false) as email_optout, stage_key, contatado_em,
         prospeccao_confiavel, whatsapp_verificado_em into v_lead
    from public.crm_leads where id = p_lead and org_id = p_org for update;
  if not found then return jsonb_build_object('agendado', false, 'motivo', 'lead_inexistente'); end if;
  delete from public.hub_piloto_contatos
   where org_id = p_org and lead_id = p_lead and tipo = p_tipo
     and public.hub_piloto_contato_morto(org_id, lead_id, estado, motivo, criado_em);
  if public.hub_piloto_vagas_hoje(p_org, p_agora, p_instancia) <= 0 then
    return jsonb_build_object('agendado', false, 'motivo', 'teto_do_dia');
  end if;
  -- 24/11: opt-out em qualquer canal para todos os canais
  if v_lead.whatsapp_optout or v_lead.email_optout then return jsonb_build_object('agendado', false, 'motivo', 'nao_contatar'); end if;
  v_para := public.hub_ponte_telefone(v_lead.telefone);
  if v_para is null then return jsonb_build_object('agendado', false, 'motivo', 'lead_sem_telefone'); end if;
  perform pg_advisory_xact_lock(hashtext(p_org::text || v_para));
  v_bloqueio := public.hub_piloto_numero_bloqueio(p_org, v_para, p_lead, p_tipo);
  if v_bloqueio is not null then return jsonb_build_object('agendado', false, 'motivo', v_bloqueio); end if;

  if p_tipo = 'primeiro' then
    -- outro canal já começou a abordagem: o lead já está `contatado`, e isso não barra o WhatsApp (todos os canais)
    v_multi := public.hub_piloto_em_abordagem(p_org, p_lead, 'whatsapp');
    if v_multi and public.hub_piloto_lead_pausado(p_org, p_lead) then return jsonb_build_object('agendado', false, 'motivo', 'lead_respondeu'); end if;
    if v_lead.contatado_em is not null and not v_multi then return jsonb_build_object('agendado', false, 'motivo', 'ja_contatado'); end if;
    if not public.hub_piloto_origem_ok(v_lead.prospeccao_confiavel) then return jsonb_build_object('agendado', false, 'motivo', 'origem_fora'); end if;
    if v_lead.stage_key <> 'novo' and not (v_multi and v_lead.stage_key = 'contatado') then return jsonb_build_object('agendado', false, 'motivo', 'fora_de_novo'); end if;
    if not public.hub_piloto_qualificado(p_org, p_lead) then return jsonb_build_object('agendado', false, 'motivo', 'nao_qualificado'); end if;
    if v_lead.whatsapp_verificado_em is null then return jsonb_build_object('agendado', false, 'motivo', 'whatsapp_nao_confirmado'); end if;
    if exists (select 1 from public.hub_piloto_contatos where org_id = p_org and lead_id = p_lead and tipo = 'primeiro') then
      return jsonb_build_object('agendado', false, 'motivo', 'ja_agendado');
    end if;
    if exists (select 1 from public.hub_piloto_contatos where org_id = p_org and para = v_para and tipo = 'primeiro')
       or public.hub_piloto_numero_tem_historico(p_org, v_para) then
      return jsonb_build_object('agendado', false, 'motivo', 'numero_ja_contatado');
    end if;
  else
    select * into v_primeiro from public.hub_piloto_contatos where org_id = p_org and lead_id = p_lead and tipo = 'primeiro';
    if not found or v_primeiro.estado <> 'enviado' then return jsonb_build_object('agendado', false, 'motivo', 'sem_primeiro_enviado'); end if;
    if v_lead.stage_key in ('perdido', 'fechado', 'backlog') then return jsonb_build_object('agendado', false, 'motivo', 'etapa_sem_seguimento'); end if;
    if public.hub_piloto_lead_pausado(p_org, p_lead) then return jsonb_build_object('agendado', false, 'motivo', 'lead_respondeu'); end if;
    if public.hub_piloto_numero_conversou(p_org, v_para, v_primeiro.enviado_em)
       or exists (select 1 from public.canais_fila f
                   where f.org_id = p_org and public.hub_piloto_chave(f.para) = v_para and f.id is distinct from v_primeiro.fila_item_id
                     and f.criado_em > v_primeiro.enviado_em and not (f.estado = 'falhou' and f.erro = 'piloto_pausado')) then
      return jsonb_build_object('agendado', false, 'motivo', 'conversa_andou');
    end if;
  end if;
  if public.hub_piloto_mesmo_minuto(p_org, p_lead, v_liberar, 'whatsapp') then
    return jsonb_build_object('agendado', false, 'motivo', 'mesmo_minuto');
  end if;

  if coalesce(p_conferir, false) then return jsonb_build_object('agendado', false, 'motivo', 'conferido'); end if;

  insert into public.hub_piloto_contatos (org_id, lead_id, tipo, pacote_id, instancia_id, para, texto, variante, similaridade,
    liberar_em, criado_em, atualizado_em)
  values (p_org, p_lead, p_tipo, p_pacote, p_instancia, v_para, v_texto, p_variante, v_sim, v_liberar, p_agora, p_agora)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then return jsonb_build_object('agendado', false, 'motivo', 'ja_agendado'); end if;
  return jsonb_build_object('agendado', true, 'contato_id', v_id);
end $$;

-- ---------- agendar pelos outros canais (primeiro contato) ----------
-- hub_piloto_agendar_canal (versão de 20261227 + 20261230): o canal seguinte de um lead que o piloto já está abordando
-- passa (ele está `contatado` de propósito); a trava é por (lead, canal). Lead sem nenhum contato ainda segue as regras
-- de antes: nunca contatado, em `novo`, e quem tem o WhatsApp confirmado começa pelo WhatsApp. Instagram e LinkedIn
-- marcados para o futuro esperam `agendado` e entram na fila assistida no horário (`hub_piloto_fila_manual`).
create or replace function public.hub_piloto_agendar_canal(p_org uuid, p_lead uuid, p_pacote uuid, p_canal text,
  p_assunto text, p_texto text, p_variante text, p_para text, p_dominio_remetente text, p_liberar_em timestamptz,
  p_agora timestamptz default now(), p_similaridade numeric default 0, p_conferir boolean default false)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_cfg public.hub_piloto_config%rowtype; v_lead record; v_para text; v_id uuid; v_multi boolean;
  v_texto text := nullif(btrim(coalesce(p_texto, ''), E' \t\r\n'), '');
  v_assunto text := nullif(btrim(coalesce(p_assunto, '')), '');
  v_sim numeric := coalesce(p_similaridade, 0);
  v_liberar timestamptz := coalesce(p_liberar_em, p_agora);
begin
  if not public.canais_chamador_e_servico() then
    raise exception 'piloto: só o servidor (service role)' using errcode = '42501';
  end if;
  select * into v_cfg from public.hub_piloto_config where org_id = p_org for update;
  if not found or not v_cfg.ligado then return jsonb_build_object('agendado', false, 'motivo', 'desligado'); end if;
  if not v_cfg.envio_ligado then return jsonb_build_object('agendado', false, 'motivo', 'envio_desligado'); end if;
  if v_cfg.pausado then return jsonb_build_object('agendado', false, 'motivo', 'pausado'); end if;
  if p_canal is null or p_canal not in ('email', 'instagram', 'linkedin') then return jsonb_build_object('agendado', false, 'motivo', 'canal_invalido'); end if;
  if v_texto is null then return jsonb_build_object('agendado', false, 'motivo', 'texto_vazio'); end if;
  if p_canal = 'email' and (v_assunto is null or length(v_assunto) > 120) then return jsonb_build_object('agendado', false, 'motivo', 'assunto_invalido'); end if;
  if p_variante is not null and length(p_variante) not between 1 and 200 then return jsonb_build_object('agendado', false, 'motivo', 'variante_invalida'); end if;
  if v_sim < 0 or v_sim > 1 then return jsonb_build_object('agendado', false, 'motivo', 'similaridade_invalida'); end if;
  if v_sim >= 0.6 then return jsonb_build_object('agendado', false, 'motivo', 'texto_parecido'); end if;
  if p_canal = 'email' then
    if not v_cfg.email_ligado then return jsonb_build_object('agendado', false, 'motivo', 'email_desligado'); end if;
    if p_dominio_remetente is null or not (lower(btrim(p_dominio_remetente)) = any (
         select lower(btrim(d)) from unnest(v_cfg.email_dominios_verificados) d)) then
      return jsonb_build_object('agendado', false, 'motivo', 'dominio_nao_verificado');
    end if;
  end if;

  select id, telefone, email, whatsapp_optout, coalesce(email_optout, false) as email_optout, stage_key, contatado_em,
         prospeccao_confiavel, tags, whatsapp_verificado_em
    into v_lead from public.crm_leads where id = p_lead and org_id = p_org for update;
  if not found then return jsonb_build_object('agendado', false, 'motivo', 'lead_inexistente'); end if;
  if public.hub_piloto_em_backlog(v_lead.tags) then return jsonb_build_object('agendado', false, 'motivo', 'backlog'); end if;
  if not public.hub_piloto_origem_ok(v_lead.prospeccao_confiavel) then return jsonb_build_object('agendado', false, 'motivo', 'origem_fora'); end if;
  -- 24/11: opt-out em qualquer canal para todos os canais (ruling conservador)
  if v_lead.whatsapp_optout or v_lead.email_optout then return jsonb_build_object('agendado', false, 'motivo', 'nao_contatar'); end if;
  v_multi := public.hub_piloto_em_abordagem(p_org, p_lead, p_canal);
  if v_multi then
    if public.hub_piloto_lead_pausado(p_org, p_lead) then return jsonb_build_object('agendado', false, 'motivo', 'lead_respondeu'); end if;
  else
    if v_lead.contatado_em is not null then return jsonb_build_object('agendado', false, 'motivo', 'ja_contatado'); end if;
    if v_lead.stage_key <> 'novo' then return jsonb_build_object('agendado', false, 'motivo', 'fora_de_novo'); end if;
    -- quem tem o WhatsApp confirmado começa pelo WhatsApp (ordem do dono); os outros canais vêm depois dele
    if v_lead.whatsapp_verificado_em is not null then return jsonb_build_object('agendado', false, 'motivo', 'tem_celular'); end if;
  end if;
  if not public.hub_piloto_qualificado(p_org, p_lead) then return jsonb_build_object('agendado', false, 'motivo', 'nao_qualificado'); end if;

  if p_canal = 'email' then
    v_para := lower(btrim(coalesce(v_lead.email, '')));
    if not public.hub_piloto_email_valido(v_para) then return jsonb_build_object('agendado', false, 'motivo', 'lead_sem_email'); end if;
  else
    v_para := btrim(coalesce(p_para, ''));
    if (p_canal = 'instagram' and v_para !~ '^https://www\.instagram\.com/[A-Za-z0-9._]{1,30}/$')
       or (p_canal = 'linkedin' and v_para !~ '^https://www\.linkedin\.com/company/[A-Za-z0-9._%-]{1,100}$') then
      return jsonb_build_object('agendado', false, 'motivo', 'perfil_invalido');
    end if;
  end if;

  if not public.hub_piloto_revisao_valida(p_org, p_lead, 'primeiro', public.hub_piloto_texto_do_canal(p_canal, v_assunto, v_texto), p_agora) then
    return jsonb_build_object('agendado', false, 'motivo', 'sem_revisao');
  end if;
  perform pg_advisory_xact_lock(hashtext(p_org::text || p_canal || v_para));
  if exists (select 1 from public.hub_piloto_contatos_canal where org_id = p_org and lead_id = p_lead and canal = p_canal
               and tipo = 'primeiro' and estado <> 'cancelado') then
    return jsonb_build_object('agendado', false, 'motivo', 'ja_agendado');
  end if;
  if exists (select 1 from public.hub_piloto_contatos_canal where org_id = p_org and canal = p_canal and para = v_para
               and tipo = 'primeiro' and estado <> 'cancelado') then
    return jsonb_build_object('agendado', false, 'motivo', 'destino_ja_contatado');
  end if;
  if public.hub_piloto_mesmo_minuto(p_org, p_lead, v_liberar, p_canal) then
    return jsonb_build_object('agendado', false, 'motivo', 'mesmo_minuto');
  end if;
  if public.hub_piloto_vagas_hoje(p_org, p_agora) <= 0 then return jsonb_build_object('agendado', false, 'motivo', 'teto_do_dia'); end if;

  if coalesce(p_conferir, false) then return jsonb_build_object('agendado', false, 'motivo', 'conferido'); end if;

  insert into public.hub_piloto_contatos_canal (org_id, lead_id, tipo, canal, pacote_id, para, assunto, texto, variante,
    similaridade, estado, liberar_em, criado_em, atualizado_em)
  values (p_org, p_lead, 'primeiro', p_canal, p_pacote, v_para, case when p_canal = 'email' then v_assunto end, v_texto,
          p_variante, v_sim,
          case when p_canal = 'email' or v_liberar > p_agora then 'agendado' else 'aguardando_manual' end,
          v_liberar, p_agora, p_agora)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then return jsonb_build_object('agendado', false, 'motivo', 'ja_agendado'); end if;
  if not v_multi then
    perform public.hub_piloto_marcar(p_org, jsonb_build_array(jsonb_build_object('lead', p_lead, 'etapa', 'mensagem', 'situacao', 'andando',
      'motivo', case when p_canal = 'email' then 'e-mail agendado' else 'na fila de envio manual (' || p_canal || ')' end)), p_agora);
  end if;
  return jsonb_build_object('agendado', true, 'contato_id', v_id, 'canal', p_canal);
end $$;

-- ---------- seguimento pelos outros canais ----------
-- Depois de `follow_up_dias` dias úteis contados do envio DAQUELE canal, um seguimento por canal, para o mesmo destino
-- do primeiro. As mesmas travas: chave, pausa, revisão do MESMO texto (tipo `seguimento`), teto, opt-out, backlog,
-- origem, lead que respondeu, e e-mail só ligado e com o domínio verificado.
create or replace function public.hub_piloto_agendar_seguimento_canal(p_org uuid, p_lead uuid, p_pacote uuid, p_canal text,
  p_assunto text, p_texto text, p_variante text, p_dominio_remetente text, p_liberar_em timestamptz,
  p_agora timestamptz default now(), p_similaridade numeric default 0, p_conferir boolean default false)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_cfg public.hub_piloto_config%rowtype; v_lead record; v_primeiro record; v_id uuid; v_fuso text; v_uteis int;
  v_texto text := nullif(btrim(coalesce(p_texto, ''), E' \t\r\n'), '');
  v_assunto text := nullif(btrim(coalesce(p_assunto, '')), '');
  v_sim numeric := coalesce(p_similaridade, 0);
  v_liberar timestamptz := coalesce(p_liberar_em, p_agora);
begin
  if not public.canais_chamador_e_servico() then
    raise exception 'piloto: só o servidor (service role)' using errcode = '42501';
  end if;
  select * into v_cfg from public.hub_piloto_config where org_id = p_org for update;
  if not found or not v_cfg.ligado then return jsonb_build_object('agendado', false, 'motivo', 'desligado'); end if;
  if not v_cfg.envio_ligado then return jsonb_build_object('agendado', false, 'motivo', 'envio_desligado'); end if;
  if v_cfg.pausado then return jsonb_build_object('agendado', false, 'motivo', 'pausado'); end if;
  if v_cfg.follow_up_dias <= 0 then return jsonb_build_object('agendado', false, 'motivo', 'seguimento_desligado'); end if;
  if p_canal is null or p_canal not in ('email', 'instagram', 'linkedin') then return jsonb_build_object('agendado', false, 'motivo', 'canal_invalido'); end if;
  if v_texto is null then return jsonb_build_object('agendado', false, 'motivo', 'texto_vazio'); end if;
  if p_canal = 'email' and (v_assunto is null or length(v_assunto) > 120) then return jsonb_build_object('agendado', false, 'motivo', 'assunto_invalido'); end if;
  if p_variante is not null and length(p_variante) not between 1 and 200 then return jsonb_build_object('agendado', false, 'motivo', 'variante_invalida'); end if;
  if v_sim < 0 or v_sim > 1 then return jsonb_build_object('agendado', false, 'motivo', 'similaridade_invalida'); end if;
  if v_sim >= 0.6 then return jsonb_build_object('agendado', false, 'motivo', 'texto_parecido'); end if;
  if p_canal = 'email' then
    if not v_cfg.email_ligado then return jsonb_build_object('agendado', false, 'motivo', 'email_desligado'); end if;
    if p_dominio_remetente is null or not (lower(btrim(p_dominio_remetente)) = any (
         select lower(btrim(d)) from unnest(v_cfg.email_dominios_verificados) d)) then
      return jsonb_build_object('agendado', false, 'motivo', 'dominio_nao_verificado');
    end if;
  end if;

  select id, email, whatsapp_optout, coalesce(email_optout, false) as email_optout, prospeccao_confiavel, tags
    into v_lead from public.crm_leads where id = p_lead and org_id = p_org for update;
  if not found then return jsonb_build_object('agendado', false, 'motivo', 'lead_inexistente'); end if;
  if public.hub_piloto_em_backlog(v_lead.tags) then return jsonb_build_object('agendado', false, 'motivo', 'backlog'); end if;
  if not public.hub_piloto_origem_ok(v_lead.prospeccao_confiavel) then return jsonb_build_object('agendado', false, 'motivo', 'origem_fora'); end if;
  if v_lead.whatsapp_optout or v_lead.email_optout then return jsonb_build_object('agendado', false, 'motivo', 'nao_contatar'); end if;
  if public.hub_piloto_lead_pausado(p_org, p_lead) then return jsonb_build_object('agendado', false, 'motivo', 'lead_respondeu'); end if;
  select * into v_primeiro from public.hub_piloto_contatos_canal
   where org_id = p_org and lead_id = p_lead and canal = p_canal and tipo = 'primeiro' and estado = 'enviado' and enviado_em is not null;
  if not found then return jsonb_build_object('agendado', false, 'motivo', 'sem_primeiro_enviado'); end if;
  if p_canal = 'email' and lower(btrim(coalesce(v_lead.email, ''))) is distinct from v_primeiro.para then
    return jsonb_build_object('agendado', false, 'motivo', 'cadastro_mudou');
  end if;
  select coalesce(fuso, 'America/Sao_Paulo') into v_fuso from public.orgs where id = p_org;
  select count(*) into v_uteis from generate_series((v_primeiro.enviado_em at time zone coalesce(v_fuso, 'America/Sao_Paulo'))::date + 1,
         (p_agora at time zone coalesce(v_fuso, 'America/Sao_Paulo'))::date, interval '1 day') d where extract(isodow from d) < 6;
  if v_uteis < v_cfg.follow_up_dias then return jsonb_build_object('agendado', false, 'motivo', 'cedo'); end if;

  if not public.hub_piloto_revisao_valida(p_org, p_lead, 'seguimento', public.hub_piloto_texto_do_canal(p_canal, v_assunto, v_texto), p_agora) then
    return jsonb_build_object('agendado', false, 'motivo', 'sem_revisao');
  end if;
  perform pg_advisory_xact_lock(hashtext(p_org::text || p_canal || v_primeiro.para));
  if exists (select 1 from public.hub_piloto_contatos_canal where org_id = p_org and lead_id = p_lead and canal = p_canal
               and tipo = 'seguimento' and estado <> 'cancelado') then
    return jsonb_build_object('agendado', false, 'motivo', 'ja_agendado');
  end if;
  if public.hub_piloto_mesmo_minuto(p_org, p_lead, v_liberar, p_canal) then
    return jsonb_build_object('agendado', false, 'motivo', 'mesmo_minuto');
  end if;
  if public.hub_piloto_vagas_hoje(p_org, p_agora) <= 0 then return jsonb_build_object('agendado', false, 'motivo', 'teto_do_dia'); end if;

  if coalesce(p_conferir, false) then return jsonb_build_object('agendado', false, 'motivo', 'conferido'); end if;

  insert into public.hub_piloto_contatos_canal (org_id, lead_id, tipo, canal, pacote_id, para, assunto, texto, variante,
    similaridade, estado, liberar_em, criado_em, atualizado_em)
  values (p_org, p_lead, 'seguimento', p_canal, coalesce(p_pacote, v_primeiro.pacote_id), v_primeiro.para,
          case when p_canal = 'email' then v_assunto end, v_texto, p_variante, v_sim,
          case when p_canal = 'email' or v_liberar > p_agora then 'agendado' else 'aguardando_manual' end,
          v_liberar, p_agora, p_agora)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then return jsonb_build_object('agendado', false, 'motivo', 'ja_agendado'); end if;
  return jsonb_build_object('agendado', true, 'contato_id', v_id, 'canal', p_canal);
end $$;

-- ---------- o que falta: o canal seguinte e os seguimentos dos outros canais ----------
-- Leads que o piloto já está abordando (primeiro contato em algum canal), sem pausa, fora do backlog-330, de origem de
-- prospecção e fora da fila do dono. Para cada um, UM item: o próximo canal da ordem que o lead tem e ainda não recebeu
-- (WhatsApp confirmado, e-mail utilizável com o e-mail ligado, perfil do Instagram, página do LinkedIn); sem canal
-- faltando, o seguimento vencido de e-mail, Instagram ou LinkedIn. ORDEM REAL: o canal seguinte só é oferecido depois
-- de TODOS os anteriores do mesmo tipo terem saído (WhatsApp enfileirado na ponte ou enviado, e-mail saindo ou enviado,
-- DM na fila assistida ou já no horário dela, falho, ou texto recusado), e o horário é 3 h (`p_intervalo_h`) depois da
-- SAÍDA real do último (envio, senão enfileiramento, senão o horário da fila assistida), empurrado para a janela. Assim
-- o WhatsApp que a janela atrasou para segunda não deixa o e-mail sair antes dele nem junto. Só sai o item cujo horário
-- está a no máximo um intervalo de agora. Lead com `contatado_em` de gente (anterior ao envio do piloto) fica de fora.
-- Destino já usado por outro lead não é oferecido (seria recusa a cada rodada). Telefone e e-mail não saem daqui.
create or replace function public.hub_piloto_pendentes_proximos_canais(p_org uuid, p_agora timestamptz default now(),
  p_limite int default 5, p_dominio_remetente text default null, p_intervalo_h int default 3)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_cfg public.hub_piloto_config%rowtype; v_fuso text; v_hoje date; v_lim int := greatest(1, least(coalesce(p_limite, 5), 20));
  v_vagas int; v_email_ok boolean; v_int interval := make_interval(hours => greatest(1, least(coalesce(p_intervalo_h, 3), 24)));
  v_itens jsonb;
begin
  if not public.canais_chamador_e_servico() then
    raise exception 'piloto: só o servidor (service role)' using errcode = '42501';
  end if;
  select * into v_cfg from public.hub_piloto_config where org_id = p_org;
  -- só preparar (20270102): com o envio desligado nada saiu, então não há canal seguinte nem seguimento a oferecer
  if not found or not v_cfg.envio_ligado then
    return jsonb_build_object('itens', '[]'::jsonb, 'vagas', 0, 'email_ligado', coalesce(v_cfg.email_ligado, false), 'email_dominios', '[]'::jsonb);
  end if;
  select coalesce(fuso, 'America/Sao_Paulo') into v_fuso from public.orgs where id = p_org;
  v_fuso := coalesce(v_fuso, 'America/Sao_Paulo');
  v_hoje := (p_agora at time zone v_fuso)::date;
  v_vagas := public.hub_piloto_vagas_hoje(p_org, p_agora);
  v_email_ok := v_cfg.email_ligado and p_dominio_remetente is not null and lower(btrim(p_dominio_remetente)) = any (
                  select lower(btrim(d)) from unnest(v_cfg.email_dominios_verificados) d);

  with cand as (
    select lead_id from public.hub_piloto_contatos
     where org_id = p_org and tipo = 'primeiro' and estado in ('agendado', 'enfileirado', 'enviado', 'falhou')
    union
    select lead_id from public.hub_piloto_contatos_canal
     where org_id = p_org and tipo = 'primeiro' and estado in ('agendado', 'enviando', 'aguardando_manual', 'enviado', 'falhou')
  ), base as (
    select l.id as lead_id, l.nome, l.segmento, l.cidade, l.sinais, l.instagram, l.site_url,
           public.hub_piloto_email_valido(l.email) as tem_email,
           lower(btrim(coalesce(l.email, ''))) as email_chave,
           public.hub_ponte_telefone(l.telefone) as tel,
           l.whatsapp_verificado_em is not null and not public.hub_piloto_sem_whatsapp(p_org, l.id) as wa_ok,
           public.hub_piloto_perfil_instagram(l.instagram, l.site_url) as perfil_ig,
           public.hub_piloto_perfil_linkedin(l.site_url) as perfil_li
      from cand join public.crm_leads l on l.id = cand.lead_id and l.org_id = p_org
     where not public.hub_piloto_lead_pausado(p_org, l.id)
       and not public.hub_piloto_em_backlog(l.tags)
       and public.hub_piloto_origem_ok(l.prospeccao_confiavel)
       and not exists (select 1 from public.hub_piloto_leads pl where pl.org_id = p_org and pl.lead_id = l.id and pl.situacao in ('fila_do_dono', 'descartado'))
       and (l.contatado_em is null or public.hub_piloto_em_abordagem(p_org, l.id, null))
  ), vivos as (
    -- `saiu`: já não está esperando a vez; `saiu_em`: quando saiu de fato (nulo no texto recusado, que nunca saiu)
    select c.lead_id, 'whatsapp'::text as canal, c.tipo, c.estado, c.liberar_em, c.enviado_em, null::text as assunto, null::text as perfil, c.texto,
           c.estado <> 'agendado' as saiu,
           case when c.estado <> 'cancelado' then coalesce(c.enviado_em, c.enfileirado_em, c.liberar_em) end as saiu_em
      from public.hub_piloto_contatos c join base b on b.lead_id = c.lead_id
     where c.org_id = p_org and (c.estado <> 'cancelado' or c.motivo like 'texto_recusado:%')
    union all
    select k.lead_id, k.canal, k.tipo, k.estado, k.liberar_em, k.enviado_em, k.assunto,
           case when k.canal <> 'email' then k.para end, k.texto,
           k.estado <> 'agendado' or (k.canal in ('instagram', 'linkedin') and k.liberar_em <= p_agora),
           case when k.estado <> 'cancelado' then coalesce(k.enviado_em, k.enfileirado_em, k.liberar_em) end
      from public.hub_piloto_contatos_canal k join base b on b.lead_id = k.lead_id
     -- o canal cujo texto foi recusado (`hub_piloto_descartar_canal`) conta como feito: não volta a cada rodada
     where k.org_id = p_org and (k.estado <> 'cancelado' or k.motivo like 'texto_recusado:%')
  ), faltam as (
    select b.lead_id, x.ordem, x.canal, 'primeiro'::text as tipo, x.perfil, null::text as assunto_anterior,
           (select max(v.saiu_em) from vivos v where v.lead_id = b.lead_id and v.tipo = 'primeiro') as ultimo
      from base b
      cross join lateral (values
        (1, 'whatsapp', null::text,
           b.wa_ok and b.tel is not null
           and not exists (select 1 from public.hub_piloto_contatos w where w.org_id = p_org and w.lead_id = b.lead_id and w.tipo = 'primeiro'
                             and not public.hub_piloto_contato_morto(p_org, w.lead_id, w.estado, w.motivo, w.criado_em))
           and not exists (select 1 from public.hub_piloto_contatos w where w.org_id = p_org and w.para = b.tel and w.tipo = 'primeiro')
           and public.hub_piloto_numero_bloqueio(p_org, b.tel, b.lead_id, 'primeiro') is null
           and not public.hub_piloto_numero_tem_historico(p_org, b.tel)),
        (2, 'email', null::text,
           v_email_ok and b.tem_email
           and not exists (select 1 from vivos v where v.lead_id = b.lead_id and v.canal = 'email' and v.tipo = 'primeiro')
           and not exists (select 1 from public.hub_piloto_contatos_canal k where k.org_id = p_org and k.canal = 'email'
                             and k.para = b.email_chave and k.tipo = 'primeiro' and k.estado <> 'cancelado')),
        (3, 'instagram', b.perfil_ig,
           b.perfil_ig is not null
           and not exists (select 1 from vivos v where v.lead_id = b.lead_id and v.canal = 'instagram' and v.tipo = 'primeiro')
           and not exists (select 1 from public.hub_piloto_contatos_canal k where k.org_id = p_org and k.canal = 'instagram'
                             and k.para = b.perfil_ig and k.tipo = 'primeiro' and k.estado <> 'cancelado')),
        (4, 'linkedin', b.perfil_li,
           b.perfil_li is not null
           and not exists (select 1 from vivos v where v.lead_id = b.lead_id and v.canal = 'linkedin' and v.tipo = 'primeiro')
           and not exists (select 1 from public.hub_piloto_contatos_canal k where k.org_id = p_org and k.canal = 'linkedin'
                             and k.para = b.perfil_li and k.tipo = 'primeiro' and k.estado <> 'cancelado'))
      ) x(ordem, canal, perfil, falta)
     where x.falta
       -- o anterior ainda espera a vez dele: o seguinte também espera
       and not exists (select 1 from vivos v where v.lead_id = b.lead_id and v.tipo = 'primeiro' and not v.saiu)
  ), seguimentos as (
    select b.lead_id, 10 + case p.canal when 'email' then 2 when 'instagram' then 3 else 4 end as ordem, p.canal,
           'seguimento'::text as tipo, p.perfil, p.assunto as assunto_anterior,
           (select max(v.saiu_em) from vivos v where v.lead_id = b.lead_id and v.tipo = 'seguimento') as ultimo
      from base b join vivos p on p.lead_id = b.lead_id and p.tipo = 'primeiro' and p.estado = 'enviado' and p.enviado_em is not null
                               and p.canal <> 'whatsapp'
     where v_cfg.follow_up_dias > 0
       and (p.canal <> 'email' or (v_email_ok and b.tem_email))
       and not exists (select 1 from vivos s where s.lead_id = b.lead_id and s.canal = p.canal and s.tipo = 'seguimento')
       and not exists (select 1 from vivos s where s.lead_id = b.lead_id and s.tipo = 'seguimento' and not s.saiu)
       and (select count(*) from generate_series((p.enviado_em at time zone v_fuso)::date + 1, v_hoje, interval '1 day') d
             where extract(isodow from d) < 6) >= v_cfg.follow_up_dias
  ), itens as (
    select distinct on (t.lead_id) t.*, h.liberar_em
      from (select * from faltam union all select * from seguimentos) t
      cross join lateral (select coalesce(
               public.hub_auto_proxima_abertura_ponte(greatest(coalesce(t.ultimo + v_int, p_agora), p_agora), v_fuso),
               public.hub_auto_proxima_abertura(greatest(coalesce(t.ultimo + v_int, p_agora), p_agora), v_fuso)) as liberar_em) h
     where h.liberar_em <= p_agora + v_int
     order by t.lead_id, t.ordem
  )
  select coalesce(jsonb_agg(to_jsonb(y) - 'ordem' order by y.ordem, y.liberar_em, y.lead_id), '[]'::jsonb) into v_itens from (
    select i.lead_id, i.canal, i.tipo, i.liberar_em, i.perfil, i.assunto_anterior, i.liberar_em as ordem,
           p.id as pacote_id, p.token, p.etapas, p.relatorio_id, b.nome, b.segmento, b.cidade, b.sinais, b.instagram, b.site_url,
           b.tem_email,
           public.hub_piloto_vereditos_do_lead(p_org, i.lead_id, p_agora) as vereditos,
           (select pl.relatorio_token from public.hub_piloto_leads pl where pl.org_id = p_org and pl.lead_id = i.lead_id) as relatorio_token,
           exists (select 1 from public.crm_relatorios rr where rr.id = p.relatorio_id and rr.org_id = p_org and rr.status = 'publicado') as relatorio_publicado,
           -- os textos que o piloto já mandou (ou vai mandar) a ESTE lead: a régua de semelhança não os conta contra ele
           (select coalesce(jsonb_agg(v.texto), '[]'::jsonb) from vivos v where v.lead_id = i.lead_id and v.texto <> '') as textos_do_lead
      from itens i join base b on b.lead_id = i.lead_id
      join lateral (select pk.* from public.hub_pacotes pk where pk.org_id = p_org and pk.lead_id = i.lead_id
                     order by (pk.status = 'pronto') desc, pk.atualizado_em desc limit 1) p on true
     order by i.liberar_em, i.lead_id limit least(v_lim, v_vagas)) y;
  return jsonb_build_object('itens', v_itens, 'vagas', v_vagas, 'email_ligado', v_cfg.email_ligado,
                            'email_dominios', to_jsonb(v_cfg.email_dominios_verificados));
end $$;

-- ---------- texto do canal seguinte recusado ----------
-- O texto composto para o canal seguinte (ou para o seguimento dele) não passou na régua (DM longa, preço, parecido...):
-- o canal fica registrado como `cancelado` com `texto_recusado:<motivo>` e sai da cadência, sem ir ao dono (os outros
-- canais do lead seguem). Sem destino nem texto: nada de dado pessoal na linha. O WhatsApp como canal seguinte (lead
-- que recebeu o e-mail antes de o WhatsApp ser confirmado) também: só o primeiro contato, na tabela do WhatsApp, com a
-- instância da ponte da org (a coluna exige uma) e o destino `descartado:<lead>` no lugar do número.
create or replace function public.hub_piloto_descartar_canal(p_org uuid, p_lead uuid, p_pacote uuid, p_canal text, p_tipo text,
  p_motivo text, p_agora timestamptz default now())
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_inst uuid;
begin
  if not public.canais_chamador_e_servico() then
    raise exception 'piloto: só o servidor (service role)' using errcode = '42501';
  end if;
  if p_canal not in ('whatsapp', 'email', 'instagram', 'linkedin') or p_tipo not in ('primeiro', 'seguimento') then return false; end if;
  if not exists (select 1 from public.crm_leads where id = p_lead and org_id = p_org) then return false; end if;
  if p_canal = 'whatsapp' then
    if p_tipo <> 'primeiro' then return false; end if;
    select id into v_inst from public.canais_instancias where org_id = p_org and provedor = 'ponte' order by id limit 1;
    if v_inst is null then return false; end if;
    insert into public.hub_piloto_contatos (org_id, lead_id, tipo, pacote_id, instancia_id, para, texto, estado, motivo, liberar_em,
      resolvido_em, criado_em, atualizado_em)
    values (p_org, p_lead, 'primeiro', p_pacote, v_inst, 'descartado:' || p_lead::text, '', 'cancelado',
            left('texto_recusado:' || coalesce(p_motivo, 'recusado'), 80), p_agora, p_agora, p_agora, p_agora)
    on conflict do nothing
    returning id into v_id;
    return v_id is not null;
  end if;
  if exists (select 1 from public.hub_piloto_contatos_canal where org_id = p_org and lead_id = p_lead and canal = p_canal and tipo = p_tipo
               and (estado <> 'cancelado' or motivo like 'texto_recusado:%')) then
    return false;
  end if;
  insert into public.hub_piloto_contatos_canal (org_id, lead_id, tipo, canal, pacote_id, para, assunto, texto, estado, motivo,
    liberar_em, criado_em, atualizado_em)
  values (p_org, p_lead, p_tipo, p_canal, p_pacote, 'descartado:' || p_lead::text, case when p_canal = 'email' then '' end, '',
          'cancelado', left('texto_recusado:' || coalesce(p_motivo, 'recusado'), 80), p_agora, p_agora, p_agora)
  returning id into v_id;
  return v_id is not null;
end $$;

-- ---------- fila de envio assistido (Instagram e LinkedIn) ----------
-- hub_piloto_fila_manual (versão de 20261227): a DM marcada para o futuro entra na fila no horário dela; o lead pausado
-- (respondeu, opt-out em qualquer canal, fora de `novo`/`contatado`) sai; o lead já contatado por outro canal fica
-- (é o canal seguinte). Leva o `tipo` (primeiro contato ou seguimento). Sem telefone nem e-mail.
create or replace function public.hub_piloto_fila_manual(p_org uuid, p_limite int default 30, p_agora timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_cfg public.hub_piloto_config%rowtype; v_itens jsonb; v_cheio boolean;
begin
  if not public.canais_chamador_e_servico() then
    raise exception 'piloto: só o servidor (service role)' using errcode = '42501';
  end if;
  select * into v_cfg from public.hub_piloto_config where org_id = p_org;
  -- só preparar (20270102): com o envio desligado a fila assistida não entrega nada (nem promove o agendado)
  if not coalesce(v_cfg.envio_ligado, true) then
    return jsonb_build_object('itens', '[]'::jsonb, 'email_ligado', coalesce(v_cfg.email_ligado, false),
                              'email_dominios', to_jsonb(coalesce(v_cfg.email_dominios_verificados, '{}'::text[])), 'envio_desligado', true);
  end if;
  update public.hub_piloto_contatos_canal k set estado = 'aguardando_manual', atualizado_em = p_agora
   where k.org_id = p_org and k.canal in ('instagram', 'linkedin') and k.estado = 'agendado' and k.liberar_em <= p_agora
     and not public.hub_piloto_lead_pausado(p_org, k.lead_id);
  v_cheio := public.hub_piloto_vagas_hoje(p_org, p_agora) <= 0;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.liberar_em, x.criado_em, x.id), '[]'::jsonb) into v_itens from (
    select c.id, c.lead_id, l.nome, c.canal, c.tipo, c.para as perfil, c.texto, c.criado_em, c.liberar_em,
           case when v_cheio and public.hub_ponte_dia_sp(c.criado_em) <> public.hub_ponte_dia_sp(p_agora) then 'teto_do_dia' end as bloqueio
      from public.hub_piloto_contatos_canal c join public.crm_leads l on l.id = c.lead_id and l.org_id = c.org_id
     where c.org_id = p_org and c.estado = 'aguardando_manual'
       and not public.hub_piloto_lead_pausado(p_org, c.lead_id) and not public.hub_piloto_em_backlog(l.tags)
       -- contatado fora do piloto (por gente, por outro caminho) não entra; contatado pelo próprio piloto, sim
       and (l.contatado_em is null or c.tipo = 'seguimento' or public.hub_piloto_em_abordagem(p_org, c.lead_id, c.canal))
     order by c.liberar_em, c.criado_em, c.id limit greatest(1, least(coalesce(p_limite, 30), 100))) x;
  return jsonb_build_object('itens', v_itens, 'email_ligado', coalesce(v_cfg.email_ligado, false),
                            'email_dominios', to_jsonb(coalesce(v_cfg.email_dominios_verificados, '{}'::text[])));
end $$;

-- "Marquei como enviado" (versão de 20261227): o canal seguinte de um lead já contatado vale; lead pausado cancela.
create or replace function public.hub_piloto_marcar_enviado_manual(p_org uuid, p_contato uuid, p_autor uuid, p_agora timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_c record; v_lead record; v_cancela text;
begin
  if not public.canais_chamador_e_servico() then
    raise exception 'piloto: só o servidor (service role)' using errcode = '42501';
  end if;
  if p_autor is null or coalesce(public.hub_ponte_papel_do_autor(p_org, p_autor), '') not in ('dono', 'admin') then
    return jsonb_build_object('ok', false, 'motivo', 'sem_permissao');
  end if;
  select * into v_c from public.hub_piloto_contatos_canal where id = p_contato and org_id = p_org for update;
  if not found or v_c.canal not in ('instagram', 'linkedin') then return jsonb_build_object('ok', false, 'motivo', 'fora_da_fila'); end if;
  if v_c.estado = 'enviado' then return jsonb_build_object('ok', true, 'ja', true); end if;
  -- só preparar (20270102): nada sai, nem pela mão
  if exists (select 1 from public.hub_piloto_config c where c.org_id = p_org and not c.envio_ligado) then
    return jsonb_build_object('ok', false, 'motivo', 'envio_desligado');
  end if;
  if v_c.estado <> 'aguardando_manual' then return jsonb_build_object('ok', false, 'motivo', 'fora_da_fila'); end if;
  select whatsapp_optout, coalesce(email_optout, false) as email_optout, tags, contatado_em into v_lead
    from public.crm_leads where id = v_c.lead_id and org_id = p_org for update;
  if not found or v_lead.whatsapp_optout or v_lead.email_optout or public.hub_piloto_em_backlog(v_lead.tags) then v_cancela := 'nao_contatar';
  elsif public.hub_piloto_lead_pausado(p_org, v_c.lead_id) then v_cancela := 'lead_respondeu';
  elsif v_c.tipo = 'primeiro' and v_lead.contatado_em is not null and not public.hub_piloto_em_abordagem(p_org, v_c.lead_id, v_c.canal) then
    v_cancela := 'ja_contatado';
  end if;
  if v_cancela is not null then
    update public.hub_piloto_contatos_canal set estado = 'cancelado', motivo = v_cancela, atualizado_em = p_agora where id = v_c.id;
    return jsonb_build_object('ok', false, 'motivo', v_cancela);
  end if;
  perform pg_advisory_xact_lock(hashtext(p_org::text || 'teto'));
  if public.hub_ponte_dia_sp(v_c.criado_em) <> public.hub_ponte_dia_sp(p_agora) and public.hub_piloto_vagas_hoje(p_org, p_agora) <= 0 then
    return jsonb_build_object('ok', false, 'motivo', 'teto_do_dia');
  end if;
  update public.hub_piloto_contatos_canal
     set estado = 'enviado', enfileirado_em = p_agora, enviado_em = p_agora, enviado_por = p_autor, atualizado_em = p_agora
   where id = v_c.id;
  update public.crm_leads l
     set stage_key = case when l.stage_key = 'novo' then 'contatado' else l.stage_key end,
         contatado_em = coalesce(l.contatado_em, p_agora), updated_at = clock_timestamp()
   where l.id = v_c.lead_id and l.org_id = p_org;
  insert into public.hub_piloto_eventos (org_id, tipo, autor, lead_id, dados, criado_em)
  values (p_org, 'manual_enviado', p_autor, v_c.lead_id, jsonb_build_object('tipo', v_c.tipo, 'canal', v_c.canal, 'contato_id', v_c.id), p_agora);
  perform public.hub_piloto_marcar(p_org, jsonb_build_array(jsonb_build_object('lead', v_c.lead_id, 'etapa', 'atendimento',
    'situacao', 'andando', 'motivo', 'DM enviada à mão (' || v_c.canal || ')')), p_agora);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- trocas por âncora no que já existe ----------
-- reservar do WhatsApp: opt-out de e-mail também para; lead pausado não recebe; o WhatsApp de um lead já abordado por
-- outro canal não é "já contatado".
select public.hub_piloto_trocar_no_corpo_32('public.hub_piloto_reservar(uuid, uuid, timestamp with time zone, integer)'::regprocedure,
  $a$    elsif v_lead.whatsapp_optout then v_cancela := 'nao_contatar';$a$,
  $b$    elsif v_lead.whatsapp_optout or exists (select 1 from public.crm_leads o where o.id = v_c.lead_id and coalesce(o.email_optout, false)) then v_cancela := 'nao_contatar';$b$);
select public.hub_piloto_trocar_no_corpo_32('public.hub_piloto_reservar(uuid, uuid, timestamp with time zone, integer)'::regprocedure,
  $a$      if v_lead.contatado_em is not null or v_lead.stage_key <> 'novo' then v_cancela := 'ja_contatado';$a$,
  $b$      if public.hub_piloto_lead_pausado(p_org, v_c.lead_id) and public.hub_piloto_em_abordagem(p_org, v_c.lead_id, 'whatsapp') then v_cancela := 'lead_respondeu';
      elsif (v_lead.contatado_em is not null or v_lead.stage_key <> 'novo') and not public.hub_piloto_em_abordagem(p_org, v_c.lead_id, 'whatsapp') then v_cancela := 'ja_contatado';$b$);
select public.hub_piloto_trocar_no_corpo_32('public.hub_piloto_reservar(uuid, uuid, timestamp with time zone, integer)'::regprocedure,
  $a$      if v_lead.stage_key in ('perdido', 'fechado', 'backlog') then v_cancela := 'etapa_sem_seguimento';$a$,
  $b$      if public.hub_piloto_lead_pausado(p_org, v_c.lead_id) and v_lead.stage_key not in ('perdido', 'fechado', 'backlog') then v_cancela := 'lead_respondeu';
      elsif v_lead.stage_key in ('perdido', 'fechado', 'backlog') then v_cancela := 'etapa_sem_seguimento';$b$);

-- reservar do e-mail: o lead já contatado por outro canal recebe o e-mail; o pausado não
select public.hub_piloto_trocar_no_corpo_32('public.hub_piloto_email_reservar(uuid, text, timestamp with time zone, integer)'::regprocedure,
  $a$    elsif v_lead.contatado_em is not null or v_lead.stage_key <> 'novo' then v_cancela := 'ja_contatado';$a$,
  $b$    elsif public.hub_piloto_lead_pausado(p_org, v_c.lead_id) then v_cancela := 'lead_respondeu';
    elsif (v_lead.contatado_em is not null or v_lead.stage_key <> 'novo') and not public.hub_piloto_em_abordagem(p_org, v_c.lead_id, 'email')
          and v_c.tipo = 'primeiro' then v_cancela := 'ja_contatado';$b$);

-- pendentes do WhatsApp: opt-out de e-mail fora (sem pacote e prontos); seguimento só de lead não pausado
select public.hub_piloto_trocar_no_corpo_32('public.hub_piloto_pendentes(uuid, timestamp with time zone, integer)'::regprocedure,
  $a$not l.whatsapp_optout and not public.hub_piloto_em_backlog(l.tags)$a$,
  $b$not l.whatsapp_optout and not coalesce(l.email_optout, false) and not public.hub_piloto_em_backlog(l.tags)$b$);
select public.hub_piloto_trocar_no_corpo_32('public.hub_piloto_pendentes(uuid, timestamp with time zone, integer)'::regprocedure,
  $a$and not l.whatsapp_optout and l.stage_key not in ('perdido', 'fechado', 'backlog')$a$,
  $b$and not l.whatsapp_optout and not public.hub_piloto_lead_pausado(p_org, c.lead_id) and l.stage_key not in ('perdido', 'fechado', 'backlog')$b$);

-- ---------- o canal do texto revisado ----------
-- A família do texto (WhatsApp, e-mail ou DM) decidia o reuso, o disjuntor da revisora e o "pronto para abordar", e saía
-- da variante, que `hub_piloto_revisao_gravar` corta em 40 caracteres: o `.dm` do fim se perdia e a DM aprovada virava
-- texto de WhatsApp. E a reprovação não guardava nem texto nem variante: ficava sem família. Agora o canal é gravado à
-- parte em TODA revisão (aprovada ou não), e a variante cortada mantém o `.dm`.
alter table public.hub_piloto_revisoes add column if not exists canal text;
alter table public.hub_piloto_revisoes drop constraint if exists hub_piloto_revisoes_canal_check;
alter table public.hub_piloto_revisoes add constraint hub_piloto_revisoes_canal_check check (canal is null or canal in ('whatsapp', 'email', 'dm'));

-- a mesma regra de `familiaDoTexto` (lib/piloto/cadencia.ts): e-mail traz "Assunto: ", DM tem a variante `.dm`
create or replace function public.hub_piloto_canal_do_texto(p_texto text, p_variante text) returns text
language sql immutable set search_path = public as $$
  select case when ltrim(coalesce(p_texto, ''), E' \t\r\n') like 'Assunto: %' then 'email'
              when coalesce(p_variante, '') like '%.dm' then 'dm' else 'whatsapp' end
$$;
-- linhas antigas: o que dá para saber (reprovada antiga, sem texto nem variante, fica WhatsApp)
update public.hub_piloto_revisoes set canal = public.hub_piloto_canal_do_texto(texto, variante) where canal is null;

select public.hub_piloto_trocar_no_corpo_32('public.hub_piloto_revisao_gravar(uuid, uuid, uuid, uuid, text, text, boolean, text, text, jsonb, timestamp with time zone, text)'::regprocedure,
  $a$                                          texto, variante)$a$,
  $b$                                          texto, variante, canal)$b$);
select public.hub_piloto_trocar_no_corpo_32('public.hub_piloto_revisao_gravar(uuid, uuid, uuid, uuid, text, text, boolean, text, text, jsonb, timestamp with time zone, text)'::regprocedure,
  $a$case when p_aprovado then left(p_variante, 40) end);$a$,
  $b$case when p_aprovado then case when p_variante like '%.dm' and length(p_variante) > 40 then left(p_variante, 37) || '.dm' else left(p_variante, 40) end end,
          public.hub_piloto_canal_do_texto(p_texto, p_variante));$b$);
select public.hub_piloto_trocar_no_corpo_32('public.hub_piloto_vereditos_do_lead(uuid, uuid, timestamp with time zone)'::regprocedure,
  $a$jsonb_build_object('texto', r.texto, 'variante', r.variante)$a$,
  $b$jsonb_build_object('texto', r.texto, 'variante', r.variante, 'canal', r.canal)$b$);

drop function public.hub_piloto_trocar_no_corpo_32(regprocedure, text, text);

-- ---------- pacote: o rascunho por canal ----------
-- `rascunhos` = {whatsapp: texto, email: {assunto, corpo}, instagram: texto, linkedin: texto}, montado no TS
-- (`montarRascunhos` em lib/pacotes/orquestrador.ts) com a MESMA oferta e os MESMOS links. Vive e morre com o `rascunho`:
-- pacote reaberto ou falho fica sem os dois.
alter table public.hub_pacotes add column if not exists rascunhos jsonb;
alter table public.hub_pacotes drop constraint if exists hub_pacotes_rascunhos_check;
alter table public.hub_pacotes add constraint hub_pacotes_rascunhos_check check (rascunhos is null or jsonb_typeof(rascunhos) = 'object');

create or replace function public.hub_pacote_rascunhos_acompanham() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.rascunho is null then new.rascunhos := null;
  -- rascunho novo sem os textos por canal novos: os antigos seriam de outra mensagem
  elsif tg_op = 'UPDATE' and new.rascunho is distinct from old.rascunho and new.rascunhos is not distinct from old.rascunhos then
    new.rascunhos := null;
  end if;
  return new;
end $$;
drop trigger if exists hub_pacotes_rascunhos_acompanham on public.hub_pacotes;
create trigger hub_pacotes_rascunhos_acompanham before insert or update of rascunho, rascunhos on public.hub_pacotes
  for each row execute function public.hub_pacote_rascunhos_acompanham();

create or replace function public.hub_pacote_rascunhos_gravar(p_org uuid, p_id uuid, p_rascunhos jsonb)
returns boolean language plpgsql set search_path = public as $$
begin
  if p_rascunhos is null or jsonb_typeof(p_rascunhos) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_rascunhos) k where k not in ('whatsapp', 'email', 'instagram', 'linkedin')) then
    raise exception 'hub_pacote_rascunhos_gravar: formato inválido';
  end if;
  update public.hub_pacotes set rascunhos = p_rascunhos
   where id = p_id and org_id = p_org and status in ('pronto', 'aguardando_prancheta') and rascunho is not null;
  return found;
end $$;

-- ---------- pronto para abordar: sem exigir telefone ----------
-- hub_pacotes_revisoes (versão de 20261231): abordável com ≥ 1 canal (celular desbloqueado, e-mail utilizável, perfil do
-- Instagram, página do LinkedIn); devolve QUAIS canais (só os nomes), de que canal é o texto aprovado e os rascunhos por
-- canal. Pacote sem revisão também volta (os rascunhos aparecem no sheet); `abordavel` exige a última revisão aprovada
-- DO CANAL QUE ABRE A CADÊNCIA do lead (WhatsApp, senão e-mail, senão DM): reprovar o e-mail ou a DM não tira do pronto
-- quem tem o WhatsApp aprovado. Lead bloqueado (backlog, standby, opt-out de qualquer canal) não tem canal nem
-- rascunho: opt-out em um canal vale para todos. Telefone e e-mail não saem daqui.
drop function if exists public.hub_pacotes_revisoes(uuid);
create function public.hub_pacotes_revisoes(p_org uuid)
returns table (pacote_id uuid, lead_id uuid, aprovado boolean, texto text, revisado_em timestamptz, abordavel boolean,
               canal_do_texto text, canais text[], rascunhos jsonb)
language sql
stable
set search_path = public
as $$
  select p.id, p.lead_id, r.aprovado,
         case when r.aprovado then r.texto end,
         r.criado_em,
         (coalesce(r.aprovado, false)
           and coalesce(btrim(r.texto), '') <> ''
           and not public.hub_piloto_em_backlog(l.tags)
           and not coalesce(l.tags, '{}'::text[]) @> array['standby']::text[]
           and not coalesce(l.whatsapp_optout, false)
           and not coalesce(l.email_optout, false)
           and l.contatado_em is null
           and l.stage_key = 'novo'
           and cardinality(k.canais) > 0
           and not exists (select 1 from public.hub_piloto_contatos c
                            where c.org_id = p.org_id and c.lead_id = p.lead_id and c.tipo = 'primeiro' and c.estado = 'enviado')
           and not exists (select 1 from public.hub_piloto_contatos_canal c
                            where c.org_id = p.org_id and c.lead_id = p.lead_id and c.tipo = 'primeiro' and c.estado = 'enviado')
           and not exists (select 1 from public.hub_piloto_leads pl
                            where pl.org_id = p.org_id and pl.lead_id = p.lead_id and pl.situacao = 'descartado')),
         case when r.texto is not null then r.canal end,
         k.canais,
         case when not k.bloqueado then p.rascunhos end
    from public.hub_pacotes p
    join public.crm_leads l on l.id = p.lead_id and l.org_id = p.org_id
    cross join lateral (select public.hub_piloto_em_backlog(l.tags)
                               or coalesce(l.tags, '{}'::text[]) @> array['standby']::text[]
                               or coalesce(l.whatsapp_optout, false) or coalesce(l.email_optout, false) as bloqueado) bl
    cross join lateral (select bl.bloqueado, case when bl.bloqueado then '{}'::text[] else array_remove(array[
             case when public.hub_piloto_chave(l.telefone) is not null
                   and public.hub_piloto_numero_bloqueio(p.org_id, public.hub_piloto_chave(l.telefone), l.id, 'primeiro') is null then 'whatsapp' end,
             case when public.hub_piloto_email_valido(l.email) then 'email' end,
             case when public.hub_piloto_perfil_instagram(l.instagram, l.site_url) is not null then 'instagram' end,
             case when public.hub_piloto_perfil_linkedin(l.site_url) is not null then 'linkedin' end], null) end as canais) k
    left join lateral (
      select rv.aprovado, rv.texto, rv.canal, rv.criado_em from public.hub_piloto_revisoes rv
       where rv.org_id = p.org_id and rv.lead_id = p.lead_id and rv.tipo = 'primeiro'
         and coalesce(rv.canal, 'whatsapp') = case when 'whatsapp' = any (k.canais) then 'whatsapp'
                                                   when 'email' = any (k.canais) then 'email'
                                                   when cardinality(k.canais) > 0 then 'dm' else 'whatsapp' end
       order by rv.criado_em desc limit 1) r on true
   where p.org_id = p_org
     and p.status <> 'enviado';
$$;

-- ---------- quem executa ----------
do $$
declare f text;
begin
  foreach f in array array[
    'public.hub_piloto_mensagem_conta(text, uuid, text)',
    'public.hub_piloto_canal_do_texto(text, text)',
    'public.hub_piloto_lead_pausado(uuid, uuid)',
    'public.hub_piloto_em_abordagem(uuid, uuid, text)',
    'public.hub_piloto_mesmo_minuto(uuid, uuid, timestamptz, text)',
    'public.hub_piloto_pausar_lead(uuid, uuid, text, timestamptz, uuid)',
    'public.hub_piloto_pausa_do_lead()',
    'public.hub_piloto_resposta_recebida()',
    'public.hub_piloto_lead_respondeu(uuid, uuid, uuid, timestamptz)',
    'public.hub_piloto_agendar(uuid, uuid, uuid, uuid, text, text, text, timestamptz, timestamptz, numeric, boolean)',
    'public.hub_piloto_agendar_canal(uuid, uuid, uuid, text, text, text, text, text, text, timestamptz, timestamptz, numeric, boolean)',
    'public.hub_piloto_agendar_seguimento_canal(uuid, uuid, uuid, text, text, text, text, text, timestamptz, timestamptz, numeric, boolean)',
    'public.hub_piloto_pendentes_proximos_canais(uuid, timestamptz, int, text, int)',
    'public.hub_piloto_fila_manual(uuid, int, timestamptz)',
    'public.hub_piloto_descartar_canal(uuid, uuid, uuid, text, text, text, timestamptz)',
    'public.hub_piloto_marcar_enviado_manual(uuid, uuid, uuid, timestamptz)',
    'public.hub_pacote_rascunhos_acompanham()',
    'public.hub_pacote_rascunhos_gravar(uuid, uuid, jsonb)',
    'public.hub_pacotes_revisoes(uuid)'
  ]
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;
