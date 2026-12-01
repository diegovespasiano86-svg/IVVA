-- Avisos no celular (Web Push) para a equipe: cada aparelho que ativa os avisos fica guardado aqui.
-- Para desfazer: drop das funções push_*; drop table public.push_subscriptions;
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  user_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  criado_em timestamptz not null default now()
);
create index if not exists push_subscriptions_tenant_idx on public.push_subscriptions (tenant_id);
alter table public.push_subscriptions enable row level security; -- sem políticas: só as funções abaixo

create or replace function public.push_salvar(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or auth.uid() is null then raise exception 'sem acesso'; end if;
  if length(p_endpoint) > 1000 or p_endpoint !~ '^https://' then raise exception 'endereço inválido'; end if;
  insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (v_t, auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set tenant_id = v_t, user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth;
end; $f$;

create or replace function public.push_remover(p_endpoint text)
returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
end; $f$;

create or replace function public.push_destinos(p_secret text, p_tenant uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  perform check_webhook_secret(p_secret);
  return coalesce((select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)) from push_subscriptions where tenant_id = p_tenant), '[]'::jsonb);
end; $f$;

create or replace function public.push_remover_srv(p_secret text, p_endpoint text)
returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  perform check_webhook_secret(p_secret);
  delete from push_subscriptions where endpoint = p_endpoint;
end; $f$;

revoke all on function public.push_salvar(text, text, text), public.push_remover(text), public.push_destinos(text, uuid), public.push_remover_srv(text, text) from public, anon, authenticated;
grant execute on function public.push_salvar(text, text, text), public.push_remover(text) to authenticated;
grant execute on function public.push_destinos(text, uuid), public.push_remover_srv(text, text) to anon, authenticated;
