-- O robô enxerga as regras de venda de cada item (opções, pausa, quantidade máxima, só retirada, encomenda, sinal) ao consultar o catálogo.
-- Aplicada no banco como "catalogo_mostra_regras_do_item_ao_robo". Só acrescenta a função regras_publicas e uma chave "regras" na resposta.
create or replace function public.regras_publicas(cv jsonb)
returns jsonb language sql stable as $f$
  select case when cv is null then null else jsonb_strip_nulls(jsonb_build_object(
    'opcoes', cv -> 'opcoes', 'quantidade_maxima', cv -> 'qtd_max', 'so_retirada', cv -> 'so_retirada',
    'sob_encomenda', cv -> 'sob_encomenda', 'sinal', cv -> 'sinal', 'orientacoes', cv -> 'orientacoes',
    'indisponivel_agora', case when nullif(cv ->> 'pausado_ate', '') is not null and (cv ->> 'pausado_ate')::timestamptz > now() then true end)) end
$f$;
-- ia_consultar_catalogo: mesma função de antes, com 'regras', regras_publicas(config_venda) em cada produto devolvido.
-- (Texto completo na migração aplicada no Supabase; para desfazer, recriar a versão anterior sem a coluna config_venda.)
