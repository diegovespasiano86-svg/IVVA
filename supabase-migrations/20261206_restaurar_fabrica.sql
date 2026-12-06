-- Restaurar de fábrica: o dono escolhe o que apagar e recomeçar do zero.
-- Só afeta o negócio de quem chama (dono). Nunca toca em clientes, conversas, vendas, assinatura, equipe ou conexão do WhatsApp.
create or replace function public.restaurar_fabrica(p_itens text[])
returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare
  v_tenant uuid; v_role text; v_out jsonb := '{}'::jsonb; n int; cols text;
  validos text[] := array['base','robo','catalogo','midias','relatorios','implantacao'];
begin
  select u.tenant_id, u.role::text into v_tenant, v_role from users u where u.id = auth.uid();
  if v_tenant is null or v_role <> 'dono' then raise exception 'Só o dono do negócio pode restaurar de fábrica.'; end if;
  if p_itens is null or cardinality(p_itens) = 0 then raise exception 'Escolha o que restaurar.'; end if;
  if exists (select 1 from unnest(p_itens) x where x <> all (validos)) then raise exception 'Opção inválida.'; end if;

  if 'base' = any (p_itens) then
    delete from knowledge_base_sugestoes where tenant_id = v_tenant;
    delete from knowledge_files where tenant_id = v_tenant;
    delete from knowledge_base where tenant_id = v_tenant; get diagnostics n = row_count;
    v_out := v_out || jsonb_build_object('base', n);
  end if;

  if 'robo' = any (p_itens) then
    -- volta cada configuração ao padrão, menos o que protege o acesso (PIN do admin) e o estado ligado/pausado
    select string_agg(format('%I = default', column_name), ', ') into cols
      from information_schema.columns
      where table_schema = 'public' and table_name = 'bot_settings'
        and column_name not in ('tenant_id','updated_at','bot_pausado') and column_name not like 'admin\_%'
        and not (is_nullable = 'NO' and column_default is null);
    if cols is not null then execute format('update bot_settings set %s, updated_at = now() where tenant_id = $1', cols) using v_tenant; end if;
    update tenants set identidade_assistente = '{}'::jsonb where id = v_tenant;
    v_out := v_out || jsonb_build_object('robo', 1);
  end if;

  if 'catalogo' = any (p_itens) then
    delete from stock_movements where tenant_id = v_tenant;
    delete from product_consumos where tenant_id = v_tenant;
    delete from products where tenant_id = v_tenant; get diagnostics n = row_count;
    v_out := v_out || jsonb_build_object('catalogo', n);
  end if;

  if 'midias' = any (p_itens) then
    delete from midias where tenant_id = v_tenant; get diagnostics n = row_count;
    v_out := v_out || jsonb_build_object('midias', n);
  end if;

  if 'relatorios' = any (p_itens) then
    delete from relatorios_salvos where tenant_id = v_tenant; get diagnostics n = row_count;
    v_out := v_out || jsonb_build_object('relatorios', n);
  end if;

  if 'implantacao' = any (p_itens) then
    update tenants set implantacao = '{}'::jsonb where id = v_tenant;
    v_out := v_out || jsonb_build_object('implantacao', 1);
  end if;
  return v_out;
end; $f$;

revoke all on function public.restaurar_fabrica(text[]) from public, anon;
grant execute on function public.restaurar_fabrica(text[]) to authenticated;
