-- NÃO APLICADA. Quem aplica é o coordenador, com backup da função antes (pg_get_functiondef). Idempotente (create or replace).
-- Vem DEPOIS da 20270113 (que não é editada) e da 20270120 (que não toca nesta função).
--
-- `hub_pacote_sem_site_ler`: a bio limpa separa PEDAÇO REMOVIDO de SEPARADOR (25/11). Antes, tudo virava '¦' (número, @,
-- endereço, emoji, '|', '•'), e a regra das frases citáveis jogava fora a unidade inteira entre dois emojis. Agora:
--   * quebra de linha (\r, \n, U+0085, U+1680, U+2028, U+2029) e emoji (mesmo colado à palavra) viram ' | ';
--   * token '¦' continua '¦' (aplicar duas vezes dá o mesmo resultado);
--   * token com qualquer caractere fora de letra latina e pontuação comum (dígito de qualquer escrita, @, símbolo, formato,
--     marca, outra escrita), com cara de URL ou de domínio (letra.letra, ou .letra no começo:
--     o TLD solto), ou só reticências (corte do scraper) vira '¦';
--   * token sem letra ('|', '•', '-', '/'...) vira '|'; '&' sozinho fica (liga "SP & RJ", não separa);
--   * o resto fica. Separadores seguidos ('| | |') viram um só.
-- As classes são faixas EXPLÍCITAS de código (nada de [[:alpha:]] nem [[:alnum:]]: dependem da collation e não batem com o JS).
-- Mesma assinatura, mesmo corpo fora da expressão da bio. A MESMA regra está em TS (`bioLimpa`); o teste do banco compara as duas.
-- Grants: só service_role (revoke de public, anon e authenticated).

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
         -- a bio sai LIMPA (20270121, separador): ver o cabeçalho. A MESMA regra existe em TS (`bioLimpa`); um teste compara as duas.
         case when l.bio is null then null else coalesce(regexp_replace((
           select string_agg(case
                    when t = '¦' then '¦'
                    when t ~ '[^A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ.,;:!?''"(){}\[\]–—/&+%*#_’‘“”«»¿¡~|•·-]' or t ~* '(https?:|www\.)'
                      or t ~ '(^|[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ])\.[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ]' or t ~ '^(\.{2,}|…)+$' then '¦'
                    when t !~ '[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ]' and t <> '&' then '|'
                    else t end, ' ' order by n)
             from regexp_split_to_table(btrim(
                    regexp_replace(
                      regexp_replace(
                        regexp_replace(normalize(l.bio, nfkc), E'[\\u00AD\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\uFEFF]', '', 'g'),
                        E'[\\r\\n\\u0085\\u1680\\u2028\\u2029]', ' | ', 'g'),
                      E'[\\u2190-\\u21FF\\u2300-\\u23FF\\u2460-\\u24FF\\u25A0-\\u27BF\\u2900-\\u297F\\u2B00-\\u2BFF\\u3030\\u303D\\u3297\\u3299\\uFE0F\\U0001F000-\\U0001FAFF]', ' | ', 'g')),
                  '\s+') with ordinality as x(t, n) where t <> ''), '\|( \|)+', '|', 'g'), '') end as bio,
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

revoke all on function public.hub_pacote_sem_site_ler(uuid) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hub_pacote_sem_site_ler(uuid) to service_role;
  end if;
end $$;
