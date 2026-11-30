-- Análises de atendimento do painel de admin: quando os clientes chamam e em quanto tempo são respondidos. Só leitura.
create or replace function public.admin_atendimento()
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  perform admin_exigir();
  return coalesce((
    with m as (
      select cv.tenant_id, x.conversation_id, x.remetente, x.created_at,
             lag(x.remetente) over (partition by x.conversation_id order by x.created_at) anterior
        from messages x join conversations cv on cv.id = x.conversation_id
       where x.created_at >= now() - interval '30 days'
    ),
    horas as (
      select tenant_id, extract(dow from created_at at time zone 'America/Sao_Paulo')::int s,
             extract(hour from created_at at time zone 'America/Sao_Paulo')::int h, count(*) n
        from m where remetente = 'contato' group by 1, 2, 3
    ),
    -- Uma "espera" começa na primeira mensagem do cliente depois de uma resposta (ou no início da conversa).
    esperas as (
      select e.tenant_id, e.created_at, r.remetente quem, extract(epoch from r.created_at - e.created_at) / 60 minutos
        from m e
        left join lateral (
          select x.remetente, x.created_at from messages x
           where x.conversation_id = e.conversation_id and x.remetente <> 'contato'
             and x.created_at > e.created_at and x.created_at <= e.created_at + interval '24 hours'
           order by x.created_at limit 1) r on true
       where e.remetente = 'contato' and e.anterior is distinct from 'contato'
    )
    select jsonb_agg(jsonb_build_object(
      'id', t.id,
      'horas', coalesce((select jsonb_agg(jsonb_build_object('s', h.s, 'h', h.h, 'n', h.n)) from horas h where h.tenant_id = t.id), '[]'::jsonb),
      'respostas', coalesce((select jsonb_agg(jsonb_build_object('q', y.quem, 'n', y.n, 'min', y.mediana)) from (
          select quem, count(*) n, round((percentile_cont(0.5) within group (order by minutos))::numeric, 2) mediana
            from esperas where tenant_id = t.id and quem is not null group by quem) y), '[]'::jsonb),
      'sem_resposta', (select count(*) from esperas where tenant_id = t.id and quem is null and created_at <= now() - interval '24 hours')))
      from tenants t
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_atendimento() from public, anon;
grant execute on function public.admin_atendimento() to authenticated;
