-- APLICADA 05/12/2026. O login "Suporte ivva" (somente leitura) não entra como dono nem como usuário nas listas do admin
-- (admin_tenants_overview mostrava o cliente duas vezes; admin_painel contava +1 usuário e o último acesso).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.admin_tenants_overview()'::regprocedure);
  d := replace(d, 'left join users u on u.tenant_id = t.id and u.role = ''dono''', 'left join users u on u.tenant_id = t.id and u.role = ''dono'' and not u.somente_leitura');
  execute d;
  d := pg_get_functiondef('public.admin_painel'::regproc);
  d := replace(d, 'from users u join auth.users a on a.id = u.id where u.tenant_id = t.id)', 'from users u join auth.users a on a.id = u.id where u.tenant_id = t.id and not u.somente_leitura)');
  d := replace(d, '(select count(*) from users u where u.tenant_id = t.id)', '(select count(*) from users u where u.tenant_id = t.id and not u.somente_leitura)');
  execute d;
end $$;
