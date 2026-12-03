-- Plano e consumo: série para gráficos, franquia de mensagens da Meta e recarga automática.
-- SÓ ACRESCENTA tabelas e funções. Para desfazer:
--   drop function if exists public.consumo_serie();
--   drop function if exists public.meta_registrar(text, text, jsonb, integer);
--   drop function if exists public.recarga_salvar(boolean, integer);
--   drop function if exists public.recarga_reservar(text, uuid, jsonb);
--   drop table if exists public.meta_mensagens, public.meta_alertas, public.ia_recarga_auto;

create table if not exists public.meta_mensagens (
  wa_message_id text primary key,
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  categoria     text not null,
  tipo          text,
  em            timestamptz not null default now()
);
create index if not exists meta_mensagens_tenant_idx on public.meta_mensagens (tenant_id, em);

create table if not exists public.meta_alertas (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  codigo    integer not null,
  em        timestamptz not null default now()
);

create table if not exists public.ia_recarga_auto (
  tenant_id    uuid primary key references public.tenants(id) on delete cascade,
  ativa        boolean not null default false,
  teto         integer not null default 1 check (teto between 1 and 10),  -- pacotes por mês
  aceite_em    timestamptz,
  aceite_por   uuid,
  mes          date,
  tentativas   integer not null default 0,
  tentativa_em timestamptz
);

alter table public.meta_mensagens enable row level security;
alter table public.meta_alertas enable row level security;
alter table public.ia_recarga_auto enable row level security;

-- Aviso de entrega da Meta: guarda a categoria cobrada de cada mensagem e a recusa por pagamento.
-- p_itens: [{id, categoria, tipo}]
create or replace function public.meta_registrar(p_secret text, p_phone_number_id text, p_itens jsonb, p_falha integer default null)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_t uuid;
begin
  perform check_webhook_secret(p_secret);
  select tenant_id into v_t from whatsapp_accounts where phone_number_id = p_phone_number_id limit 1;
  if v_t is null then return; end if;

  insert into meta_mensagens (wa_message_id, tenant_id, categoria, tipo)
  select left(i ->> 'id', 200), v_t, left(i ->> 'categoria', 40), left(i ->> 'tipo', 40)
  from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) i
  where coalesce(i ->> 'id', '') <> '' and coalesce(i ->> 'categoria', '') <> ''
  on conflict (wa_message_id) do nothing;

  if p_falha is not null then
    insert into meta_alertas (tenant_id, codigo) values (v_t, p_falha)
    on conflict (tenant_id) do update set codigo = excluded.codigo, em = now();
  elsif exists (select 1 from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) i where i ->> 'tipo' = 'regular') then
    delete from meta_alertas where tenant_id = v_t;  -- voltou a entregar mensagem paga
  end if;
end $f$;

-- Tudo que a tela "Plano e consumo" precisa, do negócio logado.
create or replace function public.consumo_serie()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare
  v_t uuid := current_tenant_id();
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_mes date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
begin
  if v_t is null then return null; end if;
  return jsonb_build_object(
    'dias', (
      select coalesce(jsonb_agg(jsonb_build_object('d', d.dia, 'n', coalesce(c.n, 0)) order by d.dia), '[]'::jsonb)
      from (select (v_hoje - g)::date as dia from generate_series(0, 30) g) d
      left join (
        select (inicio at time zone 'America/Sao_Paulo')::date as dia, count(*) as n
        from ia_janelas where tenant_id = v_t and inicio > now() - interval '32 days' group by 1
      ) c using (dia)),
    'meses', (
      select coalesce(jsonb_agg(jsonb_build_object('m', ciclo, 'plano', usado_plano, 'extra', usado_extra + usado_folga) order by ciclo), '[]'::jsonb)
      from ia_uso_ciclo where tenant_id = v_t and ciclo >= v_mes - interval '5 months'),
    'meta', (
      select jsonb_build_object(
        'servico', count(*) filter (where categoria = 'service' and coalesce(tipo, '') <> 'free_entry_point'),
        'utilidade', count(*) filter (where categoria = 'utility'),
        'marketing', count(*) filter (where categoria like 'marketing%'),
        'desde', (select min(em) from meta_mensagens where tenant_id = v_t))
      from meta_mensagens where tenant_id = v_t and (em at time zone 'America/Sao_Paulo') >= v_mes),
    'alerta', (select jsonb_build_object('codigo', codigo, 'em', em) from meta_alertas where tenant_id = v_t and em > now() - interval '35 days'),
    'recarga', (
      select jsonb_build_object('ativa', ativa, 'teto', teto, 'tentativas', case when mes = v_mes then tentativas else 0 end)
      from ia_recarga_auto where tenant_id = v_t)
  );
end $f$;

-- Só o dono liga ou desliga a recarga automática; ligar registra o aceite.
create or replace function public.recarga_salvar(p_ativa boolean, p_teto integer)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_t uuid;
begin
  select tenant_id into v_t from users where id = auth.uid() and role = 'dono';
  if v_t is null then raise exception 'not allowed'; end if;
  if p_teto is null or p_teto < 1 or p_teto > 10 then raise exception 'teto invalido'; end if;
  insert into ia_recarga_auto (tenant_id, ativa, teto, aceite_em, aceite_por)
  values (v_t, p_ativa, p_teto, case when p_ativa then now() end, case when p_ativa then auth.uid() end)
  on conflict (tenant_id) do update set ativa = excluded.ativa, teto = excluded.teto,
    aceite_em = coalesce(excluded.aceite_em, ia_recarga_auto.aceite_em),
    aceite_por = coalesce(excluded.aceite_por, ia_recarga_auto.aceite_por);
end $f$;

-- Reserva uma recarga (antes de cobrar): só com as conversas e os créditos acabados, dentro do teto
-- do mês e com no máximo uma tentativa por hora. A trava de linha impede cobrança em dobro.
create or replace function public.recarga_reservar(p_secret text, p_tenant_id uuid, p_limites jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare
  v_mes date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  v_r ia_recarga_auto%rowtype;
  v_limite integer; v_usado integer; v_saldo integer; v_customer text;
begin
  perform check_webhook_secret(p_secret);
  select * into v_r from ia_recarga_auto where tenant_id = p_tenant_id for update;
  if not found or not v_r.ativa then return jsonb_build_object('ok', false); end if;
  if v_r.tentativa_em > now() - interval '1 hour' then return jsonb_build_object('ok', false); end if;
  if v_r.mes = v_mes and v_r.tentativas >= v_r.teto then return jsonb_build_object('ok', false); end if;

  select coalesce(t.limite_conversas_mes, (p_limites ->> t.plano)::integer, (p_limites ->> 'essencial')::integer)
    into v_limite from tenants t where t.id = p_tenant_id;
  select coalesce((select usado_plano from ia_uso_ciclo where tenant_id = p_tenant_id and ciclo = v_mes), 0) into v_usado;
  select coalesce((select saldo from ia_creditos_saldo where tenant_id = p_tenant_id), 0) into v_saldo;
  if v_limite is null or v_usado < v_limite or v_saldo > 0 then return jsonb_build_object('ok', false); end if;

  select stripe_customer_id into v_customer from subscriptions where tenant_id = p_tenant_id and stripe_customer_id is not null limit 1;
  if v_customer is null then return jsonb_build_object('ok', false); end if;

  update ia_recarga_auto set mes = v_mes, tentativa_em = now(),
    tentativas = case when mes = v_mes then tentativas + 1 else 1 end
  where tenant_id = p_tenant_id;
  return jsonb_build_object('ok', true, 'customer', v_customer);
end $f$;

revoke all on function public.meta_registrar(text, text, jsonb, integer) from public;
revoke all on function public.recarga_reservar(text, uuid, jsonb) from public;
revoke all on function public.consumo_serie() from public, anon;
revoke all on function public.recarga_salvar(boolean, integer) from public, anon;
grant execute on function public.meta_registrar(text, text, jsonb, integer) to anon, authenticated;
grant execute on function public.recarga_reservar(text, uuid, jsonb) to anon, authenticated;
grant execute on function public.consumo_serie() to authenticated;
grant execute on function public.recarga_salvar(boolean, integer) to authenticated;
