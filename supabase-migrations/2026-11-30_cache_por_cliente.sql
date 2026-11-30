-- Cache de instruções do robô, escolhido por cliente no painel de admin. Aditivo; todos começam desligados.
create table if not exists public.ia_cache_config (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  modo text not null default 'desligado' check (modo in ('desligado','simulador','ligado')),
  atualizado_em timestamptz not null default now()
);
alter table public.ia_cache_config enable row level security;
revoke all on public.ia_cache_config from anon, authenticated;

-- Lido pelo robô (segredo interno).
create or replace function public.ia_cache_modo(p_secret text, p_tenant_id uuid)
 returns text language plpgsql security definer set search_path to 'public' as $$
begin
  perform check_webhook_secret(p_secret);
  return coalesce((select modo from ia_cache_config where tenant_id = p_tenant_id), 'desligado');
end;
$$;

-- Escolha feita só pelo administrador da plataforma.
create or replace function public.admin_definir_cache(p_tenant uuid, p_modo text)
 returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform admin_exigir();
  insert into ia_cache_config (tenant_id, modo) values (p_tenant, p_modo)
  on conflict (tenant_id) do update set modo = excluded.modo, atualizado_em = now();
end;
$$;

-- Ritmo de uso e consumo por cliente (30 dias), base da análise do painel.
create or replace function public.admin_cache_analise()
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  perform admin_exigir();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id,
      'modo', coalesce(cc.modo, 'desligado'),
      'respostas', coalesce(h.respostas, 0),
      'seguidas', coalesce(h.seguidas, 0),
      'dias_de_uso', coalesce(h.dias, 0),
      'consumo', coalesce(c.linhas, '[]'::jsonb)))
    from tenants t
    left join ia_cache_config cc on cc.tenant_id = t.id
    left join lateral (
      select count(*) respostas,
             count(*) filter (where x.quando - x.anterior <= interval '5 minutes') seguidas,
             greatest(1, ceil(extract(epoch from now() - min(x.quando)) / 86400))::int dias
        from (select m.created_at quando, lag(m.created_at) over (order by m.created_at) anterior
                from messages m join conversations cv on cv.id = m.conversation_id
               where cv.tenant_id = t.id and m.remetente = 'bot' and m.created_at >= now() - interval '30 days') x
    ) h on true
    left join lateral (
      select jsonb_agg(jsonb_build_object('d', y.dia, 'o', y.origem, 'm', y.modelo, 'cc', y.com_cache, 'n', y.n, 'seg', y.seg,
                                          'e', y.e, 's', y.s, 'ce', y.ce, 'cl', y.cl)) linhas
        from (select (z.criado_em at time zone 'America/Sao_Paulo')::date dia, z.origem, z.modelo,
                     (z.cache_escrita + z.cache_leitura) > 0 com_cache,
                     count(*) n, count(*) filter (where z.criado_em - z.anterior <= interval '5 minutes') seg,
                     sum(z.entrada) e, sum(z.saida) s, sum(z.cache_escrita) ce, sum(z.cache_leitura) cl
                from (select i.*, lag(i.criado_em) over (order by i.criado_em) anterior
                        from ia_consumo i
                       where i.tenant_id = t.id and i.origem in ('atendimento','simulador') and i.criado_em >= now() - interval '30 days') z
               group by 1, 2, 3, 4) y
    ) c on true
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_definir_cache(uuid, text) from public, anon;
revoke all on function public.admin_cache_analise() from public, anon;
grant execute on function public.admin_definir_cache(uuid, text) to authenticated;
grant execute on function public.admin_cache_analise() to authenticated;
