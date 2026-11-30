-- O dono escolhe a partir de quantos áudios o robô responde por voz e como contar.
-- Padrões iguais ao comportamento anterior (2 áudios seguidos).
alter table public.bot_settings
  add column if not exists audio_minimo smallint not null default 2 check (audio_minimo between 1 and 3),
  add column if not exists audio_contagem text not null default 'seguidas' check (audio_contagem in ('seguidas', 'somadas'));

alter table public.conversations
  add column if not exists total_audio integer not null default 0;

create or replace function public.avaliar_resposta_por_audio(p_secret text, p_conversation_id uuid, p_tenant_id uuid, p_foi_audio boolean)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_seguidos int;
  v_somados int;
  v_plano text;
  v_habilitado boolean;
  v_minimo int;
  v_contagem text;
begin
  perform check_webhook_secret(p_secret);

  update conversations
  set streak_audio = case when p_foi_audio then streak_audio + 1 else 0 end,
      total_audio = total_audio + case when p_foi_audio then 1 else 0 end
  where id = p_conversation_id
  returning streak_audio, total_audio into v_seguidos, v_somados;

  select t.plano, coalesce(bs.responder_audio_ativo, false), coalesce(bs.audio_minimo, 2), coalesce(bs.audio_contagem, 'seguidas')
  into v_plano, v_habilitado, v_minimo, v_contagem
  from tenants t
  left join bot_settings bs on bs.tenant_id = t.id
  where t.id = p_tenant_id;

  -- Cliente escreveu, robô escreve: áudio só responde áudio.
  return coalesce(p_foi_audio, false)
    and coalesce(v_habilitado, false)
    and v_plano in ('profissional', 'completo')
    and coalesce(case when v_contagem = 'somadas' then v_somados else v_seguidos end, 0) >= v_minimo;
end;
$function$;
