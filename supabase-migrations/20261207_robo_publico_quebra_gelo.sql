-- O chat público do robô passa a receber também a escolha de quebra-gelo do dono (ligado e quantas mensagens).
create or replace function public.robo_publico_contexto(p_codigo text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_t tenants%rowtype;
begin
  select * into v_t from tenants where link_publico_codigo = lower(trim(p_codigo)) and link_publico_ativo;
  if v_t.id is null then return null; end if;
  return jsonb_build_object(
    'negocio', v_t.nome,
    'assistente', coalesce(v_t.identidade_assistente->>'nome_assistente', ''),
    'quebra_gelo', coalesce(v_t.identidade_assistente->'quebra_gelo', '{}'::jsonb),
    'fatos', coalesce((select jsonb_agg(conteudo) from (select conteudo from knowledge_base where tenant_id = v_t.id and tipo <> 'template' order by created_at limit 80) k), '[]'::jsonb)
  );
end; $function$;
