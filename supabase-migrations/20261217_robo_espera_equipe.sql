-- O robô chamou a equipe e ninguém respondeu: ele segue tirando dúvidas (17/12/2026).
-- Só leitura. A conversa continua "humano" (em "Precisam de você"); quando alguém da equipe
-- responde ou assume, volta a valer a regra de retorno de sempre.
create or replace function public.robo_espera_equipe(p_secret text, p_conversation_id uuid)
returns boolean language plpgsql security definer set search_path to 'public'
as $f$
begin
  perform check_webhook_secret(p_secret);
  return exists (
    select 1
      from conversations c
      join bot_settings bs on bs.tenant_id = c.tenant_id
      join contacts ct on ct.id = c.contact_id
     where c.id = p_conversation_id
       and c.status = 'humano'
       and c.handoff_em is not null
       and bs.volta_modo = 'tempo'
       and not coalesce(bs.bot_pausado, false)
       and not (coalesce(c.reclamacao, false) and coalesce(bs.nunca_voltar_reclamacao, false))
       and coalesce(ct.robo_modo, 'atende') = 'atende'
       and (ct.robo_silenciado_ate is null or ct.robo_silenciado_ate <= now())
       -- ninguém da equipe entrou neste chamado (assumir e responder gravam humano_ultima_em)
       and (c.humano_ultima_em is null or c.humano_ultima_em < c.handoff_em - interval '2 minutes')
  );
end;
$f$;

revoke all on function public.robo_espera_equipe(text, uuid) from public, authenticated;
grant execute on function public.robo_espera_equipe(text, uuid) to anon;
