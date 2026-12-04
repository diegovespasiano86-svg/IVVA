-- 03/12: uma resposta só quando o cliente manda várias mensagens seguidas. Já aplicado no Supabase.
create or replace function public.ia_chegou_mensagem_nova(p_secret text, p_conversation_id uuid, p_wa_message_id text)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_minha timestamptz;
begin
  perform check_webhook_secret(p_secret);
  if p_wa_message_id is null then
    return false;
  end if;
  select created_at into v_minha from messages
   where conversation_id = p_conversation_id and wa_message_id = p_wa_message_id
   order by created_at desc limit 1;
  if v_minha is null then
    return false;
  end if;
  return exists (
    select 1 from messages
     where conversation_id = p_conversation_id
       and remetente = 'contato'
       and created_at > v_minha
       and coalesce(wa_message_id, '') <> p_wa_message_id
  );
end;
$$;
revoke all on function public.ia_chegou_mensagem_nova(text, uuid, text) from public;
grant execute on function public.ia_chegou_mensagem_nova(text, uuid, text) to anon, authenticated;
