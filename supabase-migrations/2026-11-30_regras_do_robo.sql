-- Regras do robô, entrega 1: retorno ao robô depois do atendimento humano e dados que ele coleta.
alter table public.bot_settings
  add column if not exists volta_modo text not null default 'manual' check (volta_modo in ('manual', 'tempo')),
  add column if not exists volta_minutos integer not null default 30 check (volta_minutos between 1 and 43200),
  add column if not exists coletar_nome boolean not null default true,
  add column if not exists coletar_origem boolean not null default true;

-- "Perguntar e-mail" e "Perguntar Instagram" não tinham efeito: passam a valer, começando desligadas
-- para ninguém ver o robô perguntar coisas novas sem ter escolhido.
alter table public.bot_settings alter column pedir_email_primeiro_contato set default false;
alter table public.bot_settings alter column pedir_instagram_primeiro_contato set default false;
update public.bot_settings set pedir_email_primeiro_contato = false, pedir_instagram_primeiro_contato = false;

-- Cliente escreveu numa conversa com humano: devolve ao robô se a regra do dono permitir.
create or replace function public.robo_regra_retorno(p_secret text, p_conversation_id uuid)
returns boolean
language plpgsql security definer set search_path to 'public'
as $f$
declare v_ok boolean;
begin
  perform check_webhook_secret(p_secret);
  update conversations c
     set status = 'bot', handoff_motivo = null, handoff_em = null
    from bot_settings bs, contacts ct
   where c.id = p_conversation_id
     and c.status = 'humano'
     and bs.tenant_id = c.tenant_id
     and ct.id = c.contact_id
     and bs.volta_modo = 'tempo'
     and not coalesce(bs.bot_pausado, false)
     and coalesce(ct.robo_modo, 'atende') = 'atende'
     and (ct.robo_silenciado_ate is null or ct.robo_silenciado_ate <= now())
     -- só depois que uma pessoa realmente atendeu este chamado
     and c.humano_ultima_em is not null
     and c.humano_ultima_em >= coalesce(c.handoff_em, c.humano_ultima_em) - interval '2 minutes'
     and c.humano_ultima_em <= now() - make_interval(mins => bs.volta_minutos)
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$f$;

-- A equipe (não só o dono) vê a regra na Caixa de atendimento.
create or replace function public.robo_regra_retorno_ver()
returns jsonb
language sql stable security definer set search_path to 'public'
as $f$
  select jsonb_build_object('modo', volta_modo, 'minutos', volta_minutos)
    from bot_settings where tenant_id = current_tenant_id();
$f$;

create or replace function public.ia_regras_cadastro(p_secret text, p_tenant_id uuid, p_contact_id uuid)
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $f$
begin
  perform check_webhook_secret(p_secret);
  return jsonb_build_object(
    'nome', coalesce((select coletar_nome from bot_settings where tenant_id = p_tenant_id), true),
    'origem', coalesce((select coletar_origem from bot_settings where tenant_id = p_tenant_id), true),
    'email', coalesce((select pedir_email_primeiro_contato from bot_settings where tenant_id = p_tenant_id), false),
    'instagram', coalesce((select pedir_instagram_primeiro_contato from bot_settings where tenant_id = p_tenant_id), false),
    'tem_instagram', exists (select 1 from contacts where id = p_contact_id and tenant_id = p_tenant_id and nullif(btrim(coalesce(instagram, '')), '') is not null)
  );
end;
$f$;

create or replace function public.ia_definir_instagram(p_secret text, p_contact_id uuid, p_tenant_id uuid, p_instagram text)
returns void
language plpgsql security definer set search_path to 'public'
as $f$
begin
  perform check_webhook_secret(p_secret);
  if nullif(btrim(coalesce(p_instagram, ''), ' @'), '') is null then return; end if;
  if not coalesce((select pedir_instagram_primeiro_contato from bot_settings where tenant_id = p_tenant_id), false) then return; end if;
  update contacts set instagram = left(btrim(p_instagram, ' @'), 80)
   where id = p_contact_id and tenant_id = p_tenant_id and nullif(btrim(coalesce(instagram, '')), '') is null;
end;
$f$;

revoke all on function public.robo_regra_retorno(text, uuid), public.ia_regras_cadastro(text, uuid, uuid), public.ia_definir_instagram(text, uuid, uuid, text), public.robo_regra_retorno_ver() from public, anon, authenticated;
grant execute on function public.robo_regra_retorno(text, uuid), public.ia_regras_cadastro(text, uuid, uuid), public.ia_definir_instagram(text, uuid, uuid, text) to anon;
grant execute on function public.robo_regra_retorno_ver() to authenticated;
