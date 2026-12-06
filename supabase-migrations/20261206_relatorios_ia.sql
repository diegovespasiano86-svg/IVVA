-- Relatórios com a Ivva (MVP): relatórios salvos por negócio, fixados no Início e enviados por e-mail.
-- Só ADICIONA: nenhuma tabela ou função existente é alterada.

create table if not exists public.relatorios_salvos (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  titulo      text not null check (char_length(titulo) between 1 and 80),
  spec        jsonb not null,
  painel      boolean not null default false,
  envio       text check (envio in ('diario', 'semanal', 'mensal')),
  envio_para  text,
  ultimo_envio timestamptz,
  criado_por  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists relatorios_salvos_tenant_idx on public.relatorios_salvos (tenant_id, created_at desc);
alter table public.relatorios_salvos enable row level security;

drop policy if exists relsalvos_select on public.relatorios_salvos;
drop policy if exists relsalvos_insert on public.relatorios_salvos;
drop policy if exists relsalvos_update on public.relatorios_salvos;
drop policy if exists relsalvos_delete on public.relatorios_salvos;
create policy relsalvos_select on public.relatorios_salvos for select to authenticated using (tenant_id = (select public.current_tenant_id()));
create policy relsalvos_insert on public.relatorios_salvos for insert to authenticated with check (tenant_id = (select public.current_tenant_id()));
create policy relsalvos_update on public.relatorios_salvos for update to authenticated
  using (tenant_id = (select public.current_tenant_id())) with check (tenant_id = (select public.current_tenant_id()));
create policy relsalvos_delete on public.relatorios_salvos for delete to authenticated using (tenant_id = (select public.current_tenant_id()));

-- Envio agendado (cron diário): lista o que está na hora de enviar.
create or replace function public.relatorios_agendados_vencidos(p_secret text)
returns table (id uuid, tenant_id uuid, titulo text, spec jsonb, envio text, envio_para text, negocio text)
language plpgsql security definer set search_path to 'public' as $f$
begin
  perform check_webhook_secret(p_secret);
  return query
    select r.id, r.tenant_id, r.titulo, r.spec, r.envio, r.envio_para, t.nome::text
    from relatorios_salvos r join tenants t on t.id = r.tenant_id
    where r.envio is not null and r.envio_para is not null
      and (r.ultimo_envio is null
           or (r.envio = 'diario'  and r.ultimo_envio < now() - interval '20 hours')
           or (r.envio = 'semanal' and r.ultimo_envio < now() - interval '6 days 20 hours')
           or (r.envio = 'mensal'  and r.ultimo_envio < now() - interval '27 days'))
    limit 100;
end; $f$;

create or replace function public.relatorio_marcar_enviado(p_secret text, p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  perform check_webhook_secret(p_secret);
  update relatorios_salvos set ultimo_envio = now() where id = p_id;
end; $f$;

-- Linhas de uma fonte para o envio agendado (mesmas colunas da exportação). Máx. 5.000 linhas.
create or replace function public.relatorio_cron_linhas(p_secret text, p_tenant uuid, p_fonte text, p_desde timestamptz)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare v jsonb;
begin
  perform check_webhook_secret(p_secret);
  if p_fonte = 'clientes' then
    select coalesce(jsonb_agg(l), '[]'::jsonb) into v from (
      select jsonb_build_array(to_char(c.created_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), coalesce(c.nome,''), coalesce(c.telefone,''),
        coalesce(c.email,''), coalesce(c.instagram,''), coalesce(fs.label, c.status_funil::text, ''), coalesce(c.como_conheceu,''), coalesce(c.tipo_relacionamento::text,''),
        case when c.aceita_mensagem_automatica = false then 'Não' else 'Sim' end) as l
      from contacts c left join funnel_stages fs on fs.tenant_id = c.tenant_id and fs.key = c.status_funil::text
      where c.tenant_id = p_tenant and c.created_at >= p_desde order by c.created_at desc limit 5000) x;
  elsif p_fonte = 'conversas' then
    select coalesce(jsonb_agg(l), '[]'::jsonb) into v from (
      select jsonb_build_array(to_char(cv.created_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), coalesce(ct.nome,''), coalesce(ct.telefone,''),
        case cv.status::text when 'bot' then 'Com o robô' when 'humano' then 'Com atendente' when 'encerrada' then 'Encerrada' else cv.status::text end,
        coalesce(cv.handoff_motivo,'')) as l
      from conversations cv left join contacts ct on ct.id = cv.contact_id
      where cv.tenant_id = p_tenant and cv.created_at >= p_desde order by cv.created_at desc limit 5000) x;
  elsif p_fonte = 'agendamentos' then
    select coalesce(jsonb_agg(l), '[]'::jsonb) into v from (
      select jsonb_build_array(to_char(a.data_hora at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), coalesce(ct.nome,''), coalesce(ct.telefone,''),
        coalesce(a.servico,''), coalesce(pr.nome,''),
        case a.status::text when 'agendado' then 'Agendado' when 'concluido' then 'Concluído' when 'cancelado' then 'Cancelado' else a.status::text end,
        case when a.origem::text = 'ia' then 'Robô (IA)' else 'Manual' end, a.duracao_minutos) as l
      from appointments a left join contacts ct on ct.id = a.contact_id left join professionals pr on pr.id = a.professional_id
      where a.tenant_id = p_tenant and a.created_at >= p_desde order by a.data_hora desc limit 5000) x;
  elsif p_fonte = 'pagamentos' then
    select coalesce(jsonb_agg(l), '[]'::jsonb) into v from (
      select jsonb_build_array(to_char(p.created_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), coalesce(ct.nome,''), coalesce(pr.nome,''),
        coalesce(p.forma_pagamento::text,''), coalesce(p.valor_total,0), coalesce(p.desconto,0), coalesce(p.comissao_calculada,0), coalesce(p.sinal_pago,0)) as l
      from payments p left join contacts ct on ct.id = p.contact_id left join professionals pr on pr.id = p.professional_id
      where p.tenant_id = p_tenant and p.created_at >= p_desde order by p.created_at desc limit 5000) x;
  else
    v := '[]'::jsonb;
  end if;
  return v;
end; $f$;

revoke all on function public.relatorios_agendados_vencidos(text) from public;
revoke all on function public.relatorio_marcar_enviado(text, uuid) from public;
revoke all on function public.relatorio_cron_linhas(text, uuid, text, timestamptz) from public;
grant execute on function public.relatorios_agendados_vencidos(text) to anon, authenticated;
grant execute on function public.relatorio_marcar_enviado(text, uuid) to anon, authenticated;
grant execute on function public.relatorio_cron_linhas(text, uuid, text, timestamptz) to anon, authenticated;
