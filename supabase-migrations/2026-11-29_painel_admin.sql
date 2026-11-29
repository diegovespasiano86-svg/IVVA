-- Painel gerencial do admin da ivva (/admin/painel). Aditivo.
-- Só administrador da plataforma: toda função começa em admin_exigir().

-- Separa cliente de conta interna ou de teste, para não distorcer os números.
create table if not exists public.admin_conta_tipo (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  tipo text not null check (tipo in ('cliente','interna','teste','conferir'))
);
alter table public.admin_conta_tipo enable row level security;
revoke all on public.admin_conta_tipo from anon, authenticated;

create or replace function public.admin_definir_tipo(p_tenant uuid, p_tipo text)
 returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform admin_exigir();
  insert into admin_conta_tipo (tenant_id, tipo) values (p_tenant, p_tipo)
  on conflict (tenant_id) do update set tipo = excluded.tipo;
end;
$$;

create or replace function public.admin_painel()
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  inicio_mes timestamptz;
begin
  perform admin_exigir();
  inicio_mes := date_trunc('month', hoje::timestamp) at time zone 'America/Sao_Paulo';
  return jsonb_build_object(
    'gerado_em', now(),
    'banco_bytes', pg_database_size(current_database()),
    'consumo_desde', (select min(criado_em) from ia_consumo),
    'empresas', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', t.id, 'nome', t.nome, 'plano', t.plano, 'segmento', t.segmento, 'criado_em', t.created_at,
          'tipo', coalesce(ct.tipo, 'cliente'),
          'assinatura', (select s.status from subscriptions s where s.tenant_id = t.id order by s.created_at desc limit 1),
          'teste_fim', (select max(g.fim) from testes_gratis g where g.tenant_id = t.id),
          'dono', d.nome, 'email', d.email,
          'telefone', coalesce(
            (select g.telefone from testes_gratis g where g.tenant_id = t.id and g.telefone is not null limit 1),
            (select l.telefone from leads_cadastro l where lower(l.email) = lower(d.email) and l.telefone is not null order by l.created_at desc limit 1),
            (select v.telefone from lista_vip v where lower(v.email) = lower(d.email) and v.telefone is not null order by v.created_at desc limit 1)),
          'ultimo_acesso', (
            select max(greatest(a.last_sign_in_at,
                     (select max(se.refreshed_at) at time zone 'UTC' from auth.sessions se where se.user_id = a.id)))
              from users u join auth.users a on a.id = u.id where u.tenant_id = t.id),
          'usuarios', (select count(*) from users u where u.tenant_id = t.id),
          'profissionais', (select count(*) from professionals p where p.tenant_id = t.id),
          'whatsapp', exists (select 1 from whatsapp_accounts w where w.tenant_id = t.id and w.status = 'ativo'),
          'robo_pausado', coalesce((select b.bot_pausado from bot_settings b where b.tenant_id = t.id), false),
          'horarios', t.horarios_semana is not null
        )
        -- em dois blocos: cada jsonb_build_object aceita no máximo 50 chaves
        || jsonb_build_object(
          'base', (select count(*) from knowledge_base k where k.tenant_id = t.id),
          'regras', case when jsonb_typeof(t.identidade_assistente -> 'regras') = 'array'
                         then jsonb_array_length(t.identidade_assistente -> 'regras') else 0 end,
          'produtos', (select count(*) from products p where p.tenant_id = t.id),
          'midias', (select count(*) from midias m where m.tenant_id = t.id),
          'campanhas', (select count(*) from campaigns c where c.tenant_id = t.id),
          'contatos', (select count(*) from contacts c where c.tenant_id = t.id),
          'conversas', (select count(*) from conversations c where c.tenant_id = t.id),
          'pediu_humano', (select count(*) from conversations c where c.tenant_id = t.id and c.handoff_motivo is not null and c.handoff_motivo not ilike 'Administrador %' and c.handoff_motivo not ilike 'Atendimento só humano%'),
          'assumido_celular', (select count(*) from conversations c where c.tenant_id = t.id and c.handoff_motivo ilike 'Administrador %'),
          'testes', (select coalesce(sum(i.qtd), 0) from ia_uso_diario i where i.tenant_id = t.id and i.tipo = 'simulador'),
          'conversas_mes', (select coalesce(sum(i.usado_plano + i.usado_extra + i.usado_folga), 0) from ia_uso_ciclo i
                             where i.tenant_id = t.id and i.ciclo >= date_trunc('month', hoje::timestamp)::date),
          'limite_mes', t.limite_conversas_mes,
          'agendamentos', (select count(*) from appointments a where a.tenant_id = t.id),
          'agendamentos_ia', (select count(*) from appointments a where a.tenant_id = t.id and a.origem = 'ia'),
          'vendas', coalesce((select jsonb_object_agg(v.f, v.x) from (
              select coalesce(p.forma_pagamento, 'outra') f, jsonb_build_object('n', count(*), 'v', coalesce(sum(p.valor_total), 0)) x
                from payments p where p.tenant_id = t.id group by 1) v), '{}'::jsonb),
          'cobrancas', (select count(*) from cobrancas c where c.tenant_id = t.id),
          'cobrancas_pagas', (select count(*) from cobrancas c where c.tenant_id = t.id and c.paga_em is not null),
          'asaas', exists (select 1 from asaas_contas x where x.tenant_id = t.id),
          'mercadopago', exists (select 1 from mercadopago_contas x where x.tenant_id = t.id),
          'pix_chave', coalesce(t.pix_chave, '') <> '',
          'google', exists (select 1 from google_agenda_conexoes g where g.tenant_id = t.id and g.ativo),
          'chamados', (select count(*) from help_requests h where h.tenant_id = t.id and h.status = 'aberto'),
          'diagnostico', (select case when g.relatorio_em is not null then 'pronto' when g.relatorio_erro is not null then 'falhou'
                                      when g.enviado_em is not null then 'aguardando' else 'incompleto' end
                            from diagnosticos g where g.tenant_id = t.id limit 1),
          'dias', coalesce((
            select jsonb_agg(jsonb_build_object('d', x.dia, 'c', x.c, 'r', x.r, 'h', x.h) order by x.dia) from (
              select (m.created_at at time zone 'America/Sao_Paulo')::date dia,
                     count(*) filter (where m.remetente = 'contato') c,
                     count(*) filter (where m.remetente = 'bot') r,
                     count(*) filter (where m.remetente = 'humano') h
                from messages m join conversations cv on cv.id = m.conversation_id
               where cv.tenant_id = t.id and m.created_at >= now() - interval '30 days'
               group by 1) x), '[]'::jsonb),
          'consumo', coalesce((
            select jsonb_agg(jsonb_build_object('d', x.dia, 'o', x.origem, 'm', x.modelo, 'n', x.n, 'e', x.e, 's', x.s, 'ce', x.ce, 'cl', x.cl)) from (
              select (i.criado_em at time zone 'America/Sao_Paulo')::date dia, i.origem, i.modelo, count(*) n,
                     sum(i.entrada) e, sum(i.saida) s, sum(i.cache_escrita) ce, sum(i.cache_leitura) cl
                from ia_consumo i
               where i.tenant_id = t.id and i.criado_em >= inicio_mes
               group by 1, 2, 3) x), '[]'::jsonb)
        ) order by t.created_at)
      from tenants t
      left join admin_conta_tipo ct on ct.tenant_id = t.id
      left join lateral (select u.nome, u.email from users u where u.tenant_id = t.id and u.role = 'dono' order by u.created_at limit 1) d on true
    ), '[]'::jsonb),
    'consumo_sem_cliente', coalesce((
      select jsonb_agg(jsonb_build_object('o', x.origem, 'm', x.modelo, 'n', x.n, 'e', x.e, 's', x.s, 'ce', x.ce, 'cl', x.cl)) from (
        select i.origem, i.modelo, count(*) n, sum(i.entrada) e, sum(i.saida) s, sum(i.cache_escrita) ce, sum(i.cache_leitura) cl
          from ia_consumo i
         where i.tenant_id is null and i.criado_em >= inicio_mes
         group by 1, 2) x), '[]'::jsonb),
    'leads', coalesce((
      select jsonb_agg(jsonb_build_object(
          'nome', v.nome, 'email', v.email, 'telefone', v.telefone, 'segmento', v.segmento, 'criado_em', v.created_at,
          'convite_em', v.acesso_enviado_em, 'campanha', v.campanha,
          'tenant_id', (select u.tenant_id from users u where lower(u.email) = lower(v.email) limit 1),
          'admin', exists (select 1 from users u where lower(u.email) = lower(v.email) and u.is_platform_admin)
        ) order by v.created_at desc)
        from lista_vip v), '[]'::jsonb),
    'cadastros_parados', coalesce((
      select jsonb_agg(to_jsonb(x)) from (
        select l.nome, l.email, l.telefone, l.nome_negocio, l.plano, l.status, l.updated_at
          from leads_cadastro l
         where l.status in ('cadastro_iniciado', 'pagamento_aberto')
           and not exists (select 1 from users u where lower(u.email) = lower(l.email))
         order by l.updated_at desc limit 50) x), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_painel() from public, anon;
revoke all on function public.admin_definir_tipo(uuid, text) from public, anon;
grant execute on function public.admin_painel() to authenticated;
grant execute on function public.admin_definir_tipo(uuid, text) to authenticated;

-- Classificação inicial (pode ser trocada na própria tela).
insert into public.admin_conta_tipo (tenant_id, tipo)
select id, case when nome in ('ivva', 'DECIFRANDOIA') then 'interna'
                when nome = 'julio 2 - empresa' then 'teste'
                else 'conferir' end
  from public.tenants where nome in ('ivva', 'DECIFRANDOIA', 'julio 2 - empresa', 'Salão da Barbara')
on conflict (tenant_id) do nothing;
