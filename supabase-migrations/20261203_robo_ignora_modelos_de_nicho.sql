-- 03/12: o robô (WhatsApp e chat do site) só usa o que o dono escreveu ou aprovou.
-- Frases do modelo do nicho (knowledge_base.tipo = 'template') ficam fora de ia_consultar_catalogo e robo_publico_contexto.
-- Já aplicado no Supabase. Também desativados os 6 itens do modelo no Catálogo do Espaço Rafaela Azevedo.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.ia_consultar_catalogo'::regproc);
  d := replace(d, 'where k.tenant_id = p_tenant_id' || chr(10) || '        and exists', 'where k.tenant_id = p_tenant_id and k.tipo <> ''template''' || chr(10) || '        and exists');
  d := replace(d, 'from knowledge_base k where k.tenant_id = p_tenant_id order by', 'from knowledge_base k where k.tenant_id = p_tenant_id and k.tipo <> ''template'' order by');
  execute d;
  d := pg_get_functiondef('public.robo_publico_contexto'::regproc);
  d := replace(d, 'from knowledge_base where tenant_id = v_t.id order by', 'from knowledge_base where tenant_id = v_t.id and tipo <> ''template'' order by');
  execute d;
end $$;
