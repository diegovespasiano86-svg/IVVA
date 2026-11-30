-- Cada produto ou serviço passa a aceitar até 3 fotos (antes 1). Vídeo continua 1 por item.
-- Reverter: voltar o trecho para "when new.product_id is not null then 1".
do $do$
declare
  d text := pg_get_functiondef('public.midias_validar()'::regprocedure);
  n text;
begin
  n := replace(d,
    'when new.product_id is not null then 1 when',
    'when new.product_id is not null then (case when new.tipo = ''foto'' then 3 else 1 end) when');
  if n = d then raise exception 'trecho nao encontrado em midias_validar'; end if;
  execute n;
end $do$;
