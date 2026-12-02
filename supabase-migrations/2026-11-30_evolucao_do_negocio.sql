-- Já aplicada no Supabase em 30/11/2026.
-- Linha do tempo do negócio: marco zero, números do mês e revisões de 6 meses.
create table diagnostico_fotos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  tipo text not null check (tipo in ('marco_zero','mensal','revisao')),
  referencia date not null,
  numeros jsonb not null default '{}'::jsonb,
  observacao text,
  criado_por uuid,
  pela_ivva boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index diagnostico_fotos_zero on diagnostico_fotos(tenant_id) where tipo = 'marco_zero';
create unique index diagnostico_fotos_mes on diagnostico_fotos(tenant_id, tipo, referencia) where tipo <> 'marco_zero';
alter table diagnostico_fotos enable row level security;
revoke all on diagnostico_fotos from anon, authenticated;

create table diagnostico_analises (
  tenant_id uuid not null references tenants(id) on delete cascade,
  referencia date not null,
  analise jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, referencia)
);
alter table diagnostico_analises enable row level security;
revoke all on diagnostico_analises from anon, authenticated;

-- "R$ 12.500,50" -> 12500.50
create or replace function numero_br(p text) returns numeric language plpgsql immutable set search_path to 'public' as $$
declare s text;
begin
  s := regexp_replace(coalesce(p,''), '[^0-9,.]', '', 'g');
  if s = '' then return null; end if;
  if position(',' in s) > 0 then s := replace(replace(s, '.', ''), ',', '.');
  elsif s ~ '^[0-9]{1,3}(\.[0-9]{3})+$' then s := replace(s, '.', ''); end if;
  return s::numeric;
exception when others then return null;
end $$;

-- Ao enviar o diagnóstico, as respostas viram o marco zero.
create or replace function diagnostico_cria_marco_zero() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.enviado_em is null then return new; end if;
  insert into diagnostico_fotos (tenant_id, tipo, referencia, numeros, criado_por)
  values (new.tenant_id, 'marco_zero', (new.enviado_em at time zone 'America/Sao_Paulo')::date,
    jsonb_strip_nulls(jsonb_build_object(
      'faturamento', numero_br(new.respostas->>'faturamento_exato'),
      'ticket', numero_br(new.respostas->>'ticket'),
      'clientes_ativos', numero_br(new.respostas->>'clientes_ativos_exato'),
      'clientes_novos', numero_br(new.respostas->>'novos_mes_exato'),
      'equipe', numero_br(new.respostas->>'equipe_exato'),
      'atendimentos_mes', numero_br(new.respostas->>'mensagens_dia_exato'))),
    new.respondido_por)
  on conflict do nothing;
  return new;
end $$;
create trigger diagnostico_marco_zero after insert or update of enviado_em on diagnosticos for each row execute function diagnostico_cria_marco_zero();
update diagnosticos set enviado_em = enviado_em where enviado_em is not null;

-- Quem pode: o administrador do próprio negócio, ou a equipe da ivva informando o negócio.
create or replace function evolucao_negocio_alvo(p_tenant uuid) returns uuid language plpgsql stable security definer set search_path to 'public' as $$
begin
  if p_tenant is not null and p_tenant is distinct from current_tenant_id() then
    perform admin_exigir();
    return p_tenant;
  end if;
  if current_tenant_id() is null or current_app_role() <> 'dono' then raise exception 'not allowed'; end if;
  return current_tenant_id();
end $$;

create or replace function evolucao_dados(p_tenant uuid default null) returns json language plpgsql stable security definer set search_path to 'public' as $$
declare v uuid := evolucao_negocio_alvo(p_tenant);
  v_mes date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
begin
  return json_build_object(
    'negocio', (select json_build_object('id', t.id, 'nome', t.nome, 'plano', t.plano, 'desde', t.created_at) from tenants t where t.id = v),
    'respostas', (select d.respostas from diagnosticos d where d.tenant_id = v and d.enviado_em is not null),
    'fotos', coalesce((select json_agg(f order by f.referencia, f.created_at) from (
        select id, tipo, referencia, numeros, observacao, pela_ivva, created_at, updated_at from diagnostico_fotos where tenant_id = v) f), '[]'::json),
    'meses', (select json_agg(x order by x.mes) from (
        select to_char(m, 'YYYY-MM') as mes,
          (select count(*) from contacts c where c.tenant_id = v and date_trunc('month', c.created_at at time zone 'America/Sao_Paulo') = m) as contatos,
          (select count(*) from conversations c where c.tenant_id = v and date_trunc('month', c.created_at at time zone 'America/Sao_Paulo') = m) as conversas,
          (select count(*) from messages g join conversations c on c.id = g.conversation_id where c.tenant_id = v and g.remetente = 'bot' and date_trunc('month', g.created_at at time zone 'America/Sao_Paulo') = m) as respostas_ia,
          (select count(*) from appointments a where a.tenant_id = v and a.status <> 'cancelado' and date_trunc('month', a.created_at at time zone 'America/Sao_Paulo') = m) as agendamentos,
          (select coalesce(sum(p.valor_total),0) from payments p where p.tenant_id = v and p.importacao_id is null and date_trunc('month', p.created_at at time zone 'America/Sao_Paulo') = m) as vendas,
          (select count(*) from campaign_recipients r where r.tenant_id = v and r.enviado_em is not null and date_trunc('month', r.enviado_em at time zone 'America/Sao_Paulo') = m)
            + (select count(*) from appointments a where a.tenant_id = v and a.lembrete_enviado_em is not null and date_trunc('month', a.lembrete_enviado_em at time zone 'America/Sao_Paulo') = m)
            + (select count(*) from conversations c where c.tenant_id = v and c.recuperacao_1_enviada_em is not null and date_trunc('month', c.recuperacao_1_enviada_em at time zone 'America/Sao_Paulo') = m) as automacoes,
          (select count(*) from reviews rv where rv.tenant_id = v and date_trunc('month', rv.created_at at time zone 'America/Sao_Paulo') = m) as avaliacoes,
          (select round(avg(rv.nota)::numeric,1) from reviews rv where rv.tenant_id = v and date_trunc('month', rv.created_at at time zone 'America/Sao_Paulo') = m) as nota
        from generate_series(greatest(v_mes - interval '11 months', date_trunc('month', (select created_at from tenants where id = v) at time zone 'America/Sao_Paulo')), v_mes, interval '1 month') m) x),
    'totais', json_build_object(
      'contatos', (select count(*) from contacts where tenant_id = v),
      'leads', (select count(*) from contacts where tenant_id = v and tipo_relacionamento = 'lead'),
      'clientes', (select count(*) from contacts where tenant_id = v and tipo_relacionamento = 'cliente')),
    'analises', coalesce((select json_agg(a order by a.referencia desc) from (select referencia, analise, created_at from diagnostico_analises where tenant_id = v) a where p_tenant is not null), '[]'::json)
  );
end $$;

create or replace function evolucao_salvar(p_tipo text, p_numeros jsonb, p_observacao text default null, p_tenant uuid default null) returns void language plpgsql security definer set search_path to 'public' as $$
declare v uuid := evolucao_negocio_alvo(p_tenant);
  v_ivva boolean := p_tenant is not null and p_tenant is distinct from current_tenant_id();
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ref date; v_num jsonb; z record;
begin
  if p_tipo not in ('marco_zero','mensal','revisao') then raise exception 'tipo invalido'; end if;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_num from jsonb_each(coalesce(p_numeros,'{}'::jsonb))
   where key in ('faturamento','ticket','clientes_ativos','clientes_novos','leads_mes','atendimentos_mes','equipe','investimento_marketing','nota_google','avaliacoes_google','seguidores_instagram')
     and jsonb_typeof(value) = 'number' and (value)::text::numeric between 0 and 1000000000;
  if v_num = '{}'::jsonb then raise exception 'sem numeros'; end if;
  if p_tipo = 'marco_zero' then
    select * into z from diagnostico_fotos where tenant_id = v and tipo = 'marco_zero';
    if z.id is null then
      insert into diagnostico_fotos (tenant_id, tipo, referencia, numeros, observacao, criado_por, pela_ivva) values (v, p_tipo, v_hoje, v_num, left(p_observacao, 600), auth.uid(), v_ivva);
    else
      if not v_ivva and z.created_at < now() - interval '30 days' then raise exception 'marco_zero_fechado'; end if;
      update diagnostico_fotos set numeros = v_num, observacao = left(p_observacao, 600), pela_ivva = v_ivva, updated_at = now() where id = z.id;
    end if;
  else
    v_ref := date_trunc('month', v_hoje)::date;
    insert into diagnostico_fotos (tenant_id, tipo, referencia, numeros, observacao, criado_por, pela_ivva) values (v, p_tipo, v_ref, v_num, left(p_observacao, 600), auth.uid(), v_ivva)
    on conflict (tenant_id, tipo, referencia) where tipo <> 'marco_zero'
    do update set numeros = excluded.numeros, observacao = excluded.observacao, pela_ivva = excluded.pela_ivva, updated_at = now();
  end if;
end $$;

-- Situação para o aviso do topo: sem marco zero ou revisão de 6 meses vencida.
create or replace function evolucao_pendencia() returns text language sql stable security definer set search_path to 'public' as $$
  select case
    when current_app_role() is distinct from 'dono' then null
    when not exists (select 1 from diagnostico_fotos where tenant_id = current_tenant_id() and tipo = 'marco_zero') then 'marco_zero'
    when (select max(referencia) from diagnostico_fotos where tenant_id = current_tenant_id() and tipo in ('marco_zero','revisao'))
         <= (now() at time zone 'America/Sao_Paulo')::date - 180 then 'revisao'
  end
$$;

create or replace function admin_evolucao_lista() returns json language plpgsql stable security definer set search_path to 'public' as $$
begin
  perform admin_exigir();
  return coalesce((select json_agg(x order by x.criado_em desc) from (
    select t.id as tenant_id, t.nome, t.plano, t.created_at as criado_em, u.nome as dono_nome, u.email as dono_email,
      d.enviado_em, d.respostas->>'faturamento' as faixa,
      z.numeros as zero, z.referencia as zero_em,
      a.numeros as atual, a.referencia as atual_em,
      (select max(referencia) + 180 from diagnostico_fotos f where f.tenant_id = t.id and f.tipo in ('marco_zero','revisao')) as proxima,
      (select max(h.created_at) from cliente_historico h where h.tenant_id = t.id and h.texto like 'E-mail do diagnóstico enviado%') as pedido_em
    from tenants t
    left join lateral (select nome, email from users where tenant_id = t.id and role = 'dono' order by created_at limit 1) u on true
    left join diagnosticos d on d.tenant_id = t.id
    left join diagnostico_fotos z on z.tenant_id = t.id and z.tipo = 'marco_zero'
    left join lateral (select numeros, referencia from diagnostico_fotos f where f.tenant_id = t.id and f.tipo <> 'marco_zero' and f.numeros ? 'faturamento' order by referencia desc, updated_at desc limit 1) a on true
  ) x), '[]'::json);
end $$;

create or replace function admin_evolucao_analise(p_tenant uuid, p_analise jsonb) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform admin_exigir();
  insert into diagnostico_analises (tenant_id, referencia, analise) values (p_tenant, date_trunc('month', now() at time zone 'America/Sao_Paulo')::date, p_analise)
  on conflict (tenant_id, referencia) do update set analise = excluded.analise, created_at = now();
end $$;

do $$ declare f text; begin
  foreach f in array array['diagnostico_cria_marco_zero()','evolucao_negocio_alvo(uuid)','evolucao_dados(uuid)','evolucao_salvar(text,jsonb,text,uuid)','evolucao_pendencia()','admin_evolucao_lista()','admin_evolucao_analise(uuid,jsonb)'] loop
    execute 'revoke all on function '||f||' from public, anon';
  end loop;
  revoke all on function diagnostico_cria_marco_zero() from authenticated;
  grant execute on function evolucao_negocio_alvo(uuid), evolucao_dados(uuid), evolucao_salvar(text,jsonb,text,uuid), evolucao_pendencia(), admin_evolucao_lista(), admin_evolucao_analise(uuid,jsonb) to authenticated;
end $$;
