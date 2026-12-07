-- Jeito do robô (Regras do robô): os envios automáticos (pós-venda) leem a escolha do dono.
create or replace function public.ia_estilo_tenant(p_secret text, p_tenant_id uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  perform check_webhook_secret(p_secret);
  return coalesce((select identidade_assistente->'estilo' from tenants where id = p_tenant_id), '{}'::jsonb);
end;
$function$;
revoke all on function public.ia_estilo_tenant(text, uuid) from public;
grant execute on function public.ia_estilo_tenant(text, uuid) to anon, authenticated;
