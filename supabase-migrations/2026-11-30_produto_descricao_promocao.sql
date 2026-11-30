-- Descrição e promoção/recado no produto; o robô passa a recebê-las ao consultar o catálogo.
-- Aplicar ANTES de publicar o código (as telas leem as colunas novas).
-- A tabela products já tem grant por tabela para authenticated; a RLS existente continua valendo.
-- Reverter: tirar os campos da função e "alter table products drop column descricao, drop column promocao".
alter table public.products
  add column if not exists descricao text check (char_length(descricao) <= 500),
  add column if not exists promocao text check (char_length(promocao) <= 200);

do $do$
declare
  d text := pg_get_functiondef('public.ia_consultar_catalogo(text,uuid,text)'::regprocedure);
  n text;
begin
  n := replace(d, '''preco'', y.preco,', '''preco'', y.preco, ''descricao'', y.descricao, ''promocao'', y.promocao,');
  n := replace(n, 'select p.nome, p.categoria, p.preco,', 'select p.nome, p.categoria, p.preco, p.descricao, p.promocao,');
  if (length(n) - length(replace(n, 'y.descricao', ''))) / length('y.descricao') <> 2
     or (length(n) - length(replace(n, 'p.descricao', ''))) / length('p.descricao') <> 2 then
    raise exception 'ia_consultar_catalogo mudou: revisar a migration';
  end if;
  execute n;
end $do$;
