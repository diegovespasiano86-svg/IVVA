-- Fase 1 do MVP aprovado em 03/12/2026. APLICADO em produção em 03/12/2026.
-- SÓ ACRESCENTA tabelas, colunas e funções. Nada existente é alterado ou apagado.
-- Para desfazer:
--   drop function if exists public.negocio_tipo_salvar(text);
--   drop function if exists public.ia_preenchimento_consumir(jsonb, integer);
--   drop table if exists public.cadencia_inscritos, public.cadencias, public.posts_calendario,
--     public.equipe_avisos_ok, public.equipe_avisos, public.fin_contas, public.ia_preenchimentos;
--   alter table public.bot_settings drop column if exists supervisor_config;
--   alter table public.tenants drop column if exists tipo_negocio;

begin;

-- 1) O negócio vende produtos, serviços ou os dois.
alter table public.tenants add column if not exists tipo_negocio text
  check (tipo_negocio is null or tipo_negocio in ('produtos', 'servicos', 'ambos'));

create or replace function public.negocio_tipo_salvar(p_tipo text)
returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if public.current_app_role() <> 'dono' then raise exception 'somente o administrador'; end if;
  if p_tipo not in ('produtos', 'servicos', 'ambos') then raise exception 'tipo invalido'; end if;
  update tenants set tipo_negocio = p_tipo where id = public.current_tenant_id();
end; $f$;
revoke all on function public.negocio_tipo_salvar(text) from public, anon;
grant execute on function public.negocio_tipo_salvar(text) to authenticated;

-- 2) Preenchimentos com IA: cada 5 contam como 1 conversa do plano.
create table if not exists public.ia_preenchimentos (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  ciclo     date not null,
  total     integer not null default 0 check (total >= 0),
  primary key (tenant_id, ciclo)
);
alter table public.ia_preenchimentos enable row level security;

create or replace function public.ia_preenchimento_consumir(p_limites jsonb, p_folga_pct integer)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare
  v_t uuid := public.current_tenant_id();
  v_ciclo date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  v_limite integer; v_total integer; v_saldo integer; v_uso public.ia_uso_ciclo%rowtype;
begin
  if v_t is null then raise exception 'sem negocio'; end if;
  select coalesce(t.limite_conversas_mes, (p_limites ->> t.plano)::integer, (p_limites ->> 'essencial')::integer)
    into v_limite from tenants t where t.id = v_t;

  insert into ia_preenchimentos (tenant_id, ciclo) values (v_t, v_ciclo) on conflict do nothing;
  select total into v_total from ia_preenchimentos where tenant_id = v_t and ciclo = v_ciclo for update;

  -- O 1º de cada bloco de 5 é que desconta a conversa.
  if v_total % 5 = 0 then
    insert into ia_uso_ciclo (tenant_id, ciclo) values (v_t, v_ciclo) on conflict (tenant_id, ciclo) do nothing;
    select * into v_uso from ia_uso_ciclo where tenant_id = v_t and ciclo = v_ciclo for update;
    select coalesce((select saldo from ia_creditos_saldo where tenant_id = v_t), 0) into v_saldo;
    if v_uso.usado_plano < v_limite then
      update ia_uso_ciclo set usado_plano = usado_plano + 1 where tenant_id = v_t and ciclo = v_ciclo;
    elsif v_saldo > 0 then
      update ia_creditos_saldo set saldo = saldo - 1, atualizado_em = now() where tenant_id = v_t;
      update ia_uso_ciclo set usado_extra = usado_extra + 1 where tenant_id = v_t and ciclo = v_ciclo;
    elsif v_uso.usado_folga < ceil(v_limite * p_folga_pct / 100.0) then
      update ia_uso_ciclo set usado_folga = usado_folga + 1 where tenant_id = v_t and ciclo = v_ciclo;
    else
      return jsonb_build_object('permitido', false);
    end if;
  end if;

  update ia_preenchimentos set total = total + 1 where tenant_id = v_t and ciclo = v_ciclo returning total into v_total;
  return jsonb_build_object('permitido', true, 'no_mes', v_total, 'restam_no_bloco', (5 - v_total % 5) % 5);
end; $f$;
revoke all on function public.ia_preenchimento_consumir(jsonb, integer) from public, anon;
grant execute on function public.ia_preenchimento_consumir(jsonb, integer) to authenticated;

-- 3) Supervisor: regras de acompanhamento da equipe.
alter table public.bot_settings add column if not exists supervisor_config jsonb;

-- 4) Financeiro: contas a pagar e a receber lançadas à mão ou por planilha.
create table if not exists public.fin_contas (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null default public.current_tenant_id() references public.tenants(id) on delete cascade,
  tipo       text not null check (tipo in ('pagar', 'receber')),
  descricao  text not null check (char_length(descricao) between 1 and 200),
  categoria  text check (char_length(categoria) <= 60),
  valor      numeric not null check (valor > 0),
  vencimento date not null,
  pago_em    date,
  lote       uuid,
  created_at timestamptz not null default now()
);
create index if not exists fin_contas_idx on public.fin_contas (tenant_id, vencimento);
alter table public.fin_contas enable row level security;
drop policy if exists fin_contas_dono on public.fin_contas;
create policy fin_contas_dono on public.fin_contas for all to authenticated
  using (tenant_id = public.current_tenant_id() and public.current_app_role() = 'dono')
  with check (tenant_id = public.current_tenant_id() and public.current_app_role() = 'dono');

-- 5) Avisos da equipe, com confirmação de leitura.
create table if not exists public.equipe_avisos (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null default public.current_tenant_id() references public.tenants(id) on delete cascade,
  autor      uuid not null default auth.uid(),
  autor_nome text,
  texto      text not null check (char_length(texto) between 1 and 600),
  created_at timestamptz not null default now()
);
create table if not exists public.equipe_avisos_ok (
  aviso_id  uuid not null references public.equipe_avisos(id) on delete cascade,
  tenant_id uuid not null default public.current_tenant_id() references public.tenants(id) on delete cascade,
  user_id   uuid not null default auth.uid(),
  nome      text,
  em        timestamptz not null default now(),
  primary key (aviso_id, user_id)
);
alter table public.equipe_avisos enable row level security;
alter table public.equipe_avisos_ok enable row level security;
drop policy if exists avisos_ler on public.equipe_avisos;
create policy avisos_ler on public.equipe_avisos for select to authenticated using (tenant_id = public.current_tenant_id());
drop policy if exists avisos_criar on public.equipe_avisos;
create policy avisos_criar on public.equipe_avisos for insert to authenticated
  with check (tenant_id = public.current_tenant_id() and autor = auth.uid());
drop policy if exists avisos_apagar on public.equipe_avisos;
create policy avisos_apagar on public.equipe_avisos for delete to authenticated
  using (tenant_id = public.current_tenant_id() and (autor = auth.uid() or public.current_app_role() = 'dono'));
drop policy if exists avisos_ok_ler on public.equipe_avisos_ok;
create policy avisos_ok_ler on public.equipe_avisos_ok for select to authenticated using (tenant_id = public.current_tenant_id());
drop policy if exists avisos_ok_marcar on public.equipe_avisos_ok;
create policy avisos_ok_marcar on public.equipe_avisos_ok for insert to authenticated
  with check (tenant_id = public.current_tenant_id() and user_id = auth.uid()
    and exists (select 1 from public.equipe_avisos a where a.id = aviso_id and a.tenant_id = public.current_tenant_id()));

-- 6) Calendário de posts.
create table if not exists public.posts_calendario (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null default public.current_tenant_id() references public.tenants(id) on delete cascade,
  data       date not null,
  rede       text not null check (rede in ('instagram', 'facebook', 'tiktok', 'status', 'outro')),
  titulo     text not null check (char_length(titulo) between 1 and 160),
  texto      text check (char_length(texto) <= 3000),
  situacao   text not null default 'ideia' check (situacao in ('ideia', 'pronto', 'publicado')),
  created_at timestamptz not null default now()
);
create index if not exists posts_calendario_idx on public.posts_calendario (tenant_id, data);
alter table public.posts_calendario enable row level security;
drop policy if exists posts_dono on public.posts_calendario;
create policy posts_dono on public.posts_calendario for all to authenticated
  using (tenant_id = public.current_tenant_id() and public.current_app_role() = 'dono')
  with check (tenant_id = public.current_tenant_id() and public.current_app_role() = 'dono');

-- 7) Cadências: sequência de contatos; cada passo vira tarefa no CRM (nada é enviado sozinho).
create table if not exists public.cadencias (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null default public.current_tenant_id() references public.tenants(id) on delete cascade,
  nome       text not null check (char_length(nome) between 1 and 80),
  passos     jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.cadencia_inscritos (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null default public.current_tenant_id() references public.tenants(id) on delete cascade,
  cadencia_id uuid not null references public.cadencias(id) on delete cascade,
  contact_id  uuid not null references public.contacts(id) on delete cascade,
  inicio      date not null,
  status      text not null default 'ativa' check (status in ('ativa', 'respondeu', 'encerrada')),
  created_at  timestamptz not null default now()
);
alter table public.cadencias enable row level security;
alter table public.cadencia_inscritos enable row level security;
drop policy if exists cadencias_dono on public.cadencias;
create policy cadencias_dono on public.cadencias for all to authenticated
  using (tenant_id = public.current_tenant_id() and public.current_app_role() = 'dono')
  with check (tenant_id = public.current_tenant_id() and public.current_app_role() = 'dono');
drop policy if exists inscritos_dono on public.cadencia_inscritos;
create policy inscritos_dono on public.cadencia_inscritos for all to authenticated
  using (tenant_id = public.current_tenant_id() and public.current_app_role() = 'dono')
  with check (tenant_id = public.current_tenant_id() and public.current_app_role() = 'dono'
    and exists (select 1 from public.cadencias c where c.id = cadencia_id and c.tenant_id = public.current_tenant_id())
    and exists (select 1 from public.contacts k where k.id = contact_id and k.tenant_id = public.current_tenant_id()));

grant select, insert, update, delete on public.fin_contas, public.posts_calendario, public.cadencias, public.cadencia_inscritos to authenticated;
grant select, insert, delete on public.equipe_avisos to authenticated;
grant select, insert on public.equipe_avisos_ok to authenticated;

revoke all on public.fin_contas, public.posts_calendario, public.cadencias, public.cadencia_inscritos,
  public.equipe_avisos, public.equipe_avisos_ok, public.ia_preenchimentos from anon;

commit;
