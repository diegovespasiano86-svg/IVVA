-- Consumo de IA por chamada (base do custo por cliente). Aditivo.
-- tenant_id vazio = uso sem cliente (demonstração do site).
create table if not exists public.ia_consumo (
  id bigint generated always as identity primary key,
  tenant_id uuid references public.tenants(id) on delete cascade,
  origem text not null,
  modelo text not null,
  entrada integer not null default 0,
  saida integer not null default 0,
  cache_escrita integer not null default 0,
  cache_leitura integer not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists ia_consumo_tenant_data on public.ia_consumo (tenant_id, criado_em);
-- Sem política de acesso: grava só pela função abaixo; a leitura do admin virá por função própria.
alter table public.ia_consumo enable row level security;
revoke all on public.ia_consumo from anon, authenticated;

create or replace function public.ia_registrar_consumo(
  p_secret text, p_tenant_id uuid, p_origem text, p_modelo text,
  p_entrada integer, p_saida integer, p_cache_escrita integer, p_cache_leitura integer)
 returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform check_webhook_secret(p_secret);
  insert into ia_consumo (tenant_id, origem, modelo, entrada, saida, cache_escrita, cache_leitura)
  values (p_tenant_id, left(p_origem, 30), left(p_modelo, 60), p_entrada, p_saida, p_cache_escrita, p_cache_leitura);
end;
$$;
