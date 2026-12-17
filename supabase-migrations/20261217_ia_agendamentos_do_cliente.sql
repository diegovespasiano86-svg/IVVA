-- O robô só recebe o texto da conversa: sem isto ele não sabe o que já marcou e chega a negar
-- um agendamento gravado. Devolve os próximos horários do cliente.
create or replace function public.ia_agendamentos_do_cliente(p_secret text, p_tenant_id uuid, p_contact_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  perform check_webhook_secret(p_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', a.id,
             'data_hora', a.data_hora,
             'duracao_minutos', a.duracao_minutos,
             'profissional', case when t.agenda_ocultar_profissional then null else p.nome end
           ) order by a.data_hora)
      from appointments a
      join tenants t on t.id = a.tenant_id
      left join professionals p on p.id = a.professional_id
     where a.tenant_id = p_tenant_id
       and a.contact_id = p_contact_id
       and a.data_hora > now()
       and a.status::text not in ('cancelado', 'concluido', 'faltou', 'no_show')
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.ia_agendamentos_do_cliente(text, uuid, uuid) from public;
grant execute on function public.ia_agendamentos_do_cliente(text, uuid, uuid) to anon, authenticated;
