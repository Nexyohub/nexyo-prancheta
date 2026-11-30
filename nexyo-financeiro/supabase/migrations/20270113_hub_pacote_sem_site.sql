-- NÃO APLICADA. Quem aplica é o coordenador, com backup. Idempotente (create or replace, drop trigger if exists).
--
-- Direção de design por IA para o lead SEM SITE (páginas /presenca e /links), no daemon do Mac, com caminho PRÓPRIO: não
-- altera nenhuma função da Prancheta do site (20261231_hub_pacotes_prancheta.sql, 20270111) nem o fechamento do pacote.
-- Parte das definições de PRODUÇÃO lidas em 24/11 por pg_get_functiondef (hub_pacote_prancheta_ler/_salvar/_enfileirar,
-- hub_pacote_etapa, hub_pacote_fechar, hub_pacote_lead), das colunas de hub_pacotes e hub_fila_agente e dos checks de status
-- (`hub_pacotes_status_check`: gerando, pronto, falhou, enviado, aguardando_prancheta, revisar_humano) e de papel
-- (`hub_fila_agente_papel_check` já aceita 'producao-sites'). A 20270112 já está no banco; esta vem depois dela.
--
-- O QUE FAZ
--   * Pacote cuja coluna `demo` guarda as peças do lead sem site (`demo->>'tipo' = 'pecas_sem_site'`) NÃO fecha `pronto` sem
--     direção: o orquestrador o leva a `aguardando_prancheta` por `hub_pacote_sem_site_enfileirar`, que na mesma transação
--     cria um pedido do papel `producao-sites` com contexto {tipo: pecas_sem_site_do_pacote}. (`hub_pacote_fechar` NÃO serve
--     aqui: com `aguardando_prancheta` ele enfileira o pedido do SITE, que este pacote não tem.)
--   * O orquestrador lê os contatos do cadastro (`hub_pacote_sem_site_contatos`, service_role) para montar as peças.
--   * O daemon lê (`hub_pacote_sem_site_ler`): nome, segmento, bio, faixa, as peças e a tentativa. Sem telefone nem e-mail.
--   * O daemon grava (`hub_pacote_sem_site_salvar`): `aprovado` grava as peças COM a direção e fecha `pronto`; `refazer`
--     grava só o motivo e deixa o pacote em `revisar_humano` (o "refazer" do quadro reabre). NUNCA grava visual sem aprovação.
--   * O pedido e o pacote andam juntos (gatilhos): pedido pendente não expira com o daemon desligado, e pedido que morre sem
--     gravar leva o pacote a `revisar_humano`.
--
-- ORDEM GLOBAL DE TRAVAS: PEDIDO e depois PACOTE. É a ordem do gatilho de expiração/cancelamento (`hub_pacote_sem_site_pedido_morreu`
-- roda quando o pedido é atualizado e então atualiza o pacote), então `salvar` e `enfileirar` seguem a mesma. Em `enfileirar` o
-- pedido novo é um INSERT (não há trava pré-existente) e o cancelamento do antigo vem antes de travar o pacote. A leitura não trava.
--
-- As três funções são `security definer` com search_path fixo, têm guarda de service_role no corpo (claim `role` diferente de
-- service_role é recusado; conexão direta do dono do banco, sem claim, passa) e grant só para service_role.

-- ---------------------------------------------------------------------------------------------------------------------
-- Enfileira o pedido da direção do pacote sem site e o põe em `aguardando_prancheta` (mesma transação).
-- Pendente do mesmo pacote é reaproveitado; em andamento é de uma geração anterior: o novo entra antes e o antigo é cancelado.
-- Devolve false se o pacote não existe, já foi enviado ou não guarda peças sem site (nada é enfileirado).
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

-- ---------------------------------------------------------------------------------------------------------------------
-- O que o daemon lê: só com o pedido em andamento, do papel e do tipo certos, e o pacote aguardando.
-- `tentativa` = 1 + as rodadas de direção já gravadas neste pacote (etapas.demo.rodadas): a 1ª vez é 1.
-- Telefone, e-mail e o resto do lead NÃO saem daqui, e a bio sai LIMPA (sem dígito, @ nem endereço; ¦ no lugar). A bio vai só para a IA e para a revisão; nunca para a página.
create or replace function public.hub_pacote_sem_site_ler(p_pedido uuid)
returns table (pacote_id uuid, lead_nome text, segmento text, bio text, faixa text, demo jsonb, tentativa integer)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_pacote_sem_site_ler: só a service role' using errcode = '42501';
  end if;
  return query
  select p.id, l.nome, l.segmento,
         -- a bio sai LIMPA: NFKC, sem caracteres de formato, e cada token com dígito, @, cara de URL/domínio ou sem letra vira ¦
         -- (nada de máscara por regex de telefone). A MESMA regra existe em TS (`bioLimpa`, rota e runner); um teste compara as duas.
         case when l.bio is null then null else coalesce((
           select string_agg(case when t ~ '[0-9٠-٩۰-۹०-९০-৯]' or t ~ '@' or t ~* '(https?:|www\.)' or t ~ '[[:alnum:]]\.[[:alnum:]]' or t !~ '[[:alpha:]]' then '¦' else t end, ' ')
             from regexp_split_to_table(btrim(regexp_replace(normalize(l.bio, nfkc), E'[\\u00AD\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\uFEFF]', '', 'g')), '\s+') as t where t <> ''), '') end as bio,
         p.demo->'presenca'->'faixa'->>'rotulo', p.demo,
         coalesce(nullif(p.etapas->'demo'->>'rodadas', '')::integer, 0) + 1
    from public.hub_fila_agente f
    join public.hub_pacotes p on p.org_id = f.org_id and p.id::text = f.contexto->>'pacote_id'
    join public.crm_leads l on l.id = p.lead_id and l.org_id = p.org_id
   where f.id = p_pedido
     and f.status = 'em_andamento'
     and f.papel = 'producao-sites'
     and f.contexto->>'tipo' = 'pecas_sem_site_do_pacote'
     and p.status = 'aguardando_prancheta'
     and p.demo->>'tipo' = 'pecas_sem_site';
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Grava o resultado. `resultado`: ok | pedido_invalido | nao_aguarda (pacote já saiu de aguardando).
--   aprovado: p_pecas (com `direcao.origem = 'prancheta'`) vira a coluna `demo`; o pacote vai a `pronto`.
--   refazer:  p_pecas é IGNORADO (nunca grava visual); guarda o motivo e leva o pacote a `revisar_humano`.
-- p_tentativas: 1 a 3 (o teto do laço do daemon, `MAX_TENTATIVAS`).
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
  -- ORDEM GLOBAL DE TRAVAS: PEDIDO e depois PACOTE (a do gatilho de expiração e a de `enfileirar`). Idempotente: repetir o
  -- salvar do mesmo pedido já gravado devolve `pedido_invalido` ou `nao_aguarda`, nunca grava duas vezes; o daemon, num erro
  -- de deadlock (40P01), repete só a gravação, sem queimar tentativa.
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
  -- `aprovado` exige as peças COMPLETAS: tipo e direção `prancheta`. coalesce/is distinct from: um NULL nunca escapa do IF.
  if p_estado = 'aprovado'
     and (p_pecas is null
          or coalesce(jsonb_typeof(p_pecas), '') <> 'object'
          or coalesce(p_pecas->>'tipo', '') <> 'pecas_sem_site'
          or coalesce(p_pecas->'direcao'->>'origem', '') <> 'prancheta') then
    return query select 'pedido_invalido'::text;
    return;
  end if;
  v_rodadas := coalesce(nullif(v.etapas->'demo'->>'rodadas', '')::integer, 0) + 1;
  if p_estado = 'aprovado' then
    update public.hub_pacotes p
       set demo = p_pecas,
           status = 'pronto',
           etapas = jsonb_set(p.etapas, array['demo'],
                      coalesce(p.etapas->'demo', '{}'::jsonb) - 'erro' - 'gastas'
                      || jsonb_build_object('status', 'pronto', 'tipo', 'pecas_sem_site', 'tentativas', p_tentativas, 'rodadas', v_rodadas, 'em', now(), 'motivo', v_motivo), true)
     where p.id = v.id;
  else
    update public.hub_pacotes p
       set status = 'revisar_humano',
           rascunho = null,
           etapas = jsonb_set(p.etapas, array['demo'],
                      coalesce(p.etapas->'demo', '{}'::jsonb) - 'motivo' - 'gastas'
                      || jsonb_build_object('status', 'falhou', 'tipo', 'pecas_sem_site', 'tentativas', p_tentativas, 'rodadas', v_rodadas, 'em', now(), 'erro', v_motivo), true),
           erros = public.hub_pacote_erros(p.erros, 'páginas sem site: ' || v_motivo)
     where p.id = v.id;
  end if;
  return query select 'ok'::text;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- O CONTADOR DE TENTATIVAS DE IA mora no banco (`etapas.demo.gastas`, no pacote), não no daemon. O daemon chama `tentar` ANTES
-- de cada tentativa (cada uma gasta até 2 chamadas de IA); se não conseguir registrar, não chama a IA. Assim um processo que
-- cai depois da chamada deixa a tentativa contada, e o gatilho abaixo devolve o pedido à fila só enquanto `gastas` < 3.
-- `resultado`: ok (gastas já incrementado) | teto (já são 3; nada é incrementado) | pedido_invalido | nao_aguarda.
-- Ordem global de travas: PEDIDO e depois PACOTE.
create or replace function public.hub_pacote_sem_site_tentar(p_pedido uuid)
returns table (resultado text, gastas integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
  f public.hub_fila_agente;
  v public.hub_pacotes;
  v_gastas integer;
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_pacote_sem_site_tentar: só a service role' using errcode = '42501';
  end if;
  select * into f from public.hub_fila_agente
   where id = p_pedido and status = 'em_andamento' and papel = 'producao-sites' and contexto->>'tipo' = 'pecas_sem_site_do_pacote'
   for update;
  if not found then
    return query select 'pedido_invalido'::text, 0;
    return;
  end if;
  select * into v from public.hub_pacotes p
   where p.org_id = f.org_id and p.id::text = f.contexto->>'pacote_id'
   for update;
  if not found or v.status <> 'aguardando_prancheta' or v.demo->>'tipo' is distinct from 'pecas_sem_site' then
    return query select 'nao_aguarda'::text, 0;
    return;
  end if;
  v_gastas := coalesce(nullif(v.etapas->'demo'->>'gastas', '')::integer, 0);
  if v_gastas >= 3 then
    return query select 'teto'::text, v_gastas;
    return;
  end if;
  v_gastas := v_gastas + 1;
  update public.hub_pacotes p
     set etapas = jsonb_set(p.etapas, array['demo'], coalesce(p.etapas->'demo', '{}'::jsonb) || jsonb_build_object('gastas', v_gastas), true)
   where p.id = v.id;
  return query select 'ok'::text, v_gastas;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Pendentes SEM os tipos dados: a mesma fila justa por org de `hub_agente_pendentes`, mas o filtro de tipo entra na consulta,
-- ANTES do limite. O daemon que ainda não tem a rota `sem-site` pede os pendentes sem o tipo `pecas_sem_site_do_pacote` e
-- por isso um monte de pedidos desse tipo, parados, nunca ocupa a janela e esconde os pedidos de outros tipos.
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
           where status = 'pendente' and coalesce(contexto->>'tipo', '') <> all (coalesce(p_tipos, '{}'::text[]))) r on r.id = f.id
   order by r.rodada, f.criado_em, f.id
   limit greatest(1, least(coalesce(p_limite, 5), 50));
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- O que `hub_pacote_lead` não traz e as peças precisam: seguidores (viram faixa), telefone e e-mail (viram só booleano no
-- orquestrador; nunca são gravados nem chegam à página, ao daemon ou à IA). Só service_role.
create or replace function public.hub_pacote_sem_site_contatos(p_org uuid, p_lead uuid)
returns table (seguidores integer, telefone text, email text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '');
begin
  if v_role not in ('', 'service_role') then
    raise exception 'hub_pacote_sem_site_contatos: só a service role' using errcode = '42501';
  end if;
  return query select l.seguidores, l.telefone, l.email from public.crm_leads l where l.id = p_lead and l.org_id = p_org;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- O pedido e o pacote andam juntos (gatilhos em hub_fila_agente), como na Prancheta do site, só para o tipo novo.
-- ANTES: pedido pendente não expira (o daemon desligado só atrasa; o pacote espera o Mac voltar). Em andamento que expira
-- (daemon caiu no meio) volta à fila enquanto o contador de tentativas do pacote (`etapas.demo.gastas`, incrementado pelo
-- daemon ANTES de cada chamada de IA) for menor que 3; com 3 tentativas gastas expira de verdade e o gatilho abaixo leva o
-- pacote a `revisar_humano` com o motivo. Nenhum pedido órfão gira para sempre nem chama a IA uma 4ª vez.
create or replace function public.hub_pacote_sem_site_nao_expira()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'expirada' and old.papel = 'producao-sites' and old.contexto->>'tipo' = 'pecas_sem_site_do_pacote' then
    if old.status = 'pendente' then
      return null;
    end if;
    -- Volta à fila só com tentativas de IA sobrando (`gastas` < 3) E com menos de 3 aberturas do pedido (`contexto.reaberturas`):
    -- um daemon que morre antes do 1º `tentar` (gastas = 0) não faz o pedido girar para sempre; na 3ª expiração vai ao humano.
    if old.status = 'em_andamento'
       and coalesce((select nullif(p.etapas->'demo'->>'gastas', '')::integer from public.hub_pacotes p
                      where p.org_id = old.org_id and p.id::text = old.contexto->>'pacote_id'), 0) < 3
       and coalesce(nullif(old.contexto->>'reaberturas', '')::integer, 0) + 1 < 3 then
      new.status := 'pendente';
      new.iniciado_em := null;
      new.respondido_em := null;
      new.contexto := jsonb_set(old.contexto, '{reaberturas}', to_jsonb(coalesce(nullif(old.contexto->>'reaberturas', '')::integer, 0) + 1), true);
    end if;
  end if;
  return new;
end $$;

-- DEPOIS: pedido que deixa de estar vivo (expirou órfão, cancelado, respondido sem gravar) com o pacote ainda aguardando e
-- sem outro pedido vivo no fio: o pacote vai a `revisar_humano` (o "refazer" do quadro reabre). Nunca vira `pronto`.
create or replace function public.hub_pacote_sem_site_pedido_morreu()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_motivo text := case new.status
    when 'expirada' then case when coalesce((select nullif(p.etapas->'demo'->>'gastas', '')::integer from public.hub_pacotes p
                                               where p.org_id = new.org_id and p.id::text = new.contexto->>'pacote_id'), 0) >= 3
      then 'a direção de design gastou as 3 tentativas de IA sem gravar o resultado (o daemon caiu ou passou do tempo)'
      else 'daemon não registrou tentativa: o pedido foi reaberto 3 vezes e nenhuma tentativa de IA foi registrada' end
    when 'cancelada' then 'o pedido da direção de design foi cancelado'
    else 'a direção de design terminou sem gravar o resultado' end;
begin
  if old.status in ('pendente', 'em_andamento') and new.status not in ('pendente', 'em_andamento')
     and new.papel = 'producao-sites' and new.contexto->>'tipo' = 'pecas_sem_site_do_pacote'
     and not exists (select 1 from public.hub_fila_agente f
                      where f.org_id = new.org_id and f.fio = new.fio and f.id <> new.id and f.status in ('pendente', 'em_andamento')) then
    update public.hub_pacotes p
       set status = 'revisar_humano',
           rascunho = null,
           etapas = jsonb_set(p.etapas, array['demo'],
                      coalesce(p.etapas->'demo', '{}'::jsonb) || jsonb_build_object('status', 'falhou', 'tipo', 'pecas_sem_site', 'em', now(), 'erro', v_motivo), true),
           erros = public.hub_pacote_erros(p.erros, 'páginas sem site: ' || v_motivo)
     where p.org_id = new.org_id and p.id::text = new.contexto->>'pacote_id' and p.status = 'aguardando_prancheta' and p.demo->>'tipo' = 'pecas_sem_site';
  end if;
  return null;
end $$;

drop trigger if exists hub_fila_sem_site_nao_expira on public.hub_fila_agente;
create trigger hub_fila_sem_site_nao_expira before update of status on public.hub_fila_agente
  for each row execute function public.hub_pacote_sem_site_nao_expira();
drop trigger if exists hub_fila_sem_site_pedido_morreu on public.hub_fila_agente;
create trigger hub_fila_sem_site_pedido_morreu after update of status on public.hub_fila_agente
  for each row execute function public.hub_pacote_sem_site_pedido_morreu();

-- ---------------------------------------------------------------------------------------------------------------------
-- Painel ao vivo: DE ONDE veio o `revisar_humano`. Três caminhos mandam o pacote para lá (a mensagem da Helena, as páginas sem
-- site e o site da Prancheta) e o painel os distingue pela etapa: `pecas.mensagem` (status da etapa `mensagem`) e
-- `pecas.demo_tipo` (tipo da etapa `demo`). Só estado e tipo, nunca texto de erro. Troca por âncora no corpo de
-- `hub_piloto_ao_vivo` (como a 20270112); idempotente (se o corpo já traz as chaves, não faz nada).
create or replace function public.hub_piloto_trocar_no_corpo_0113(p_fn regprocedure, p_antes text, p_depois text)
returns void language plpgsql set search_path to 'public' as $f$
declare v text := pg_get_functiondef(p_fn);
begin
  if position(p_depois in v) > 0 then
    return;
  elsif position(p_antes in v) > 0 then
    execute replace(v, p_antes, p_depois);
  else
    raise exception 'migração 20270113: âncora não encontrada em % (o corpo mudou; reveja antes de aplicar)', p_fn;
  end if;
end $f$;

select public.hub_piloto_trocar_no_corpo_0113(
  'public.hub_piloto_ao_vivo(uuid, timestamp with time zone, integer, timestamp with time zone)'::regprocedure,
  $a$        'site_motivo', left(pk.etapas->'site'->>'motivo', 160)) as pecas,$a$,
  $b$        'site_motivo', left(pk.etapas->'site'->>'motivo', 160),
        'mensagem', pk.etapas->'mensagem'->>'status', 'demo_tipo', pk.etapas->'demo'->>'tipo') as pecas,$b$);

drop function public.hub_piloto_trocar_no_corpo_0113(regprocedure, text, text);

-- ---------------------------------------------------------------------------------------------------------------------
revoke all on function public.hub_pacote_sem_site_enfileirar(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_ler(uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_contatos(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_salvar(uuid, text, jsonb, text, integer) from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_tentar(uuid) from public, anon, authenticated;
revoke all on function public.hub_agente_pendentes_exceto(int, text[]) from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_nao_expira() from public, anon, authenticated;
revoke all on function public.hub_pacote_sem_site_pedido_morreu() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_pacote_sem_site_enfileirar(uuid, uuid) to service_role;
    grant execute on function public.hub_pacote_sem_site_ler(uuid) to service_role;
    grant execute on function public.hub_pacote_sem_site_contatos(uuid, uuid) to service_role;
    grant execute on function public.hub_pacote_sem_site_salvar(uuid, text, jsonb, text, integer) to service_role;
    grant execute on function public.hub_pacote_sem_site_tentar(uuid) to service_role;
    grant execute on function public.hub_agente_pendentes_exceto(int, text[]) to service_role;
  end if;
end $$;
