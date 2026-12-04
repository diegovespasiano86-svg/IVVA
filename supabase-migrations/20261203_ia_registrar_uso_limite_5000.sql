-- 03/12: a leitura da base de conhecimento em lotes conta um uso por lote (limite 2000/dia).
-- O teto antigo (1000) fazia a função recusar e o app mostrar "limite atingido".
-- Depois, por decisão do Vespa: organizar_informacoes NÃO tem limite (só conta o uso). Já aplicado no Supabase.
CREATE OR REPLACE FUNCTION public.ia_registrar_uso(p_tipo text, p_limite integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_t uuid := current_tenant_id();
  v_q int;
  v_limite int;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if v_t is null or p_tipo is null or p_tipo !~ '^[a-z_]{1,30}$' or p_limite is null or p_limite < 1 then
    return false;
  end if;
  if p_tipo = 'organizar_informacoes' then
    insert into ia_uso_diario (tenant_id, dia, tipo, qtd)
    values (v_t, v_hoje, p_tipo, 1)
    on conflict (tenant_id, dia, tipo) do update set qtd = ia_uso_diario.qtd + 1;
    return true;
  end if;
  if p_limite > 5000 then
    return false;
  end if;
  select coalesce((select e.limite from ia_limite_excecao e
                    where e.tenant_id = v_t and e.tipo = p_tipo
                      and (e.valido_ate is null or e.valido_ate >= v_hoje)), p_limite) into v_limite;
  insert into ia_uso_diario (tenant_id, dia, tipo, qtd)
  values (v_t, v_hoje, p_tipo, 1)
  on conflict (tenant_id, dia, tipo)
  do update set qtd = ia_uso_diario.qtd + 1 where ia_uso_diario.qtd < v_limite
  returning qtd into v_q;
  return v_q is not null;
end;
$function$;
