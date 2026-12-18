-- Bloqueio de período na agenda (férias, recesso, folga, curso) de um profissional ou do negócio todo.
-- O bloqueio entra no cálculo de horários livres, então vale para o robô, o link público de agendamento e o remarcar.
-- O robô recebe só o que o dono liberou para o cliente (motivo_interno nunca sai do banco para o robô).
-- Reverter: restaurar as 3 funções anteriores (ver 2026-11-26_trava_expediente_prazo_sem_profissional.sql e 2026-11-17_horario_por_dia.sql);
--           drop function agenda_bloqueada, ia_ausencias_proximas; drop table agenda_bloqueios.

create table if not exists public.agenda_bloqueios (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  professional_id uuid references public.professionals(id) on delete cascade, -- null = o negócio todo
  tipo text not null default 'outro' check (tipo in ('ferias', 'recesso', 'folga', 'curso', 'outro')),
  inicio timestamptz not null,
  fim timestamptz not null, -- exclusivo: dia inteiro termina à 0h do dia seguinte ao último dia
  dia_inteiro boolean not null default true,
  motivo_interno text check (motivo_interno is null or char_length(motivo_interno) <= 300),
  informar_motivo boolean not null default false,
  mensagem_cliente text check (mensagem_cliente is null or char_length(mensagem_cliente) <= 200),
  criado_por uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (fim > inicio)
);
create index if not exists agenda_bloqueios_tenant_idx on public.agenda_bloqueios (tenant_id, fim);
create index if not exists agenda_bloqueios_prof_idx on public.agenda_bloqueios (professional_id, inicio, fim);

alter table public.agenda_bloqueios enable row level security;

create policy agenda_bloqueios_select on public.agenda_bloqueios for select
  using (tenant_id = current_tenant_id());
create policy agenda_bloqueios_insert on public.agenda_bloqueios for insert
  with check (tenant_id = current_tenant_id());
create policy agenda_bloqueios_update on public.agenda_bloqueios for update
  using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());
create policy agenda_bloqueios_delete on public.agenda_bloqueios for delete
  using (tenant_id = current_tenant_id());
-- Quem pode bloquear o quê (dono, equipe, profissional só o próprio) é conferido na ação do servidor.

-- Existe bloqueio cobrindo [p_inicio, p_inicio + duração) para esse profissional (ou para o negócio todo)?
-- Devolve o erro pronto para o robô, ou null quando está livre.
create or replace function public.agenda_bloqueada(p_tenant_id uuid, p_professional_id uuid, p_inicio timestamptz, p_duracao integer)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $fn$
declare b record; v_nome text; v_ultimo date; v_texto text;
begin
  select * into b from agenda_bloqueios x
   where x.tenant_id = p_tenant_id
     and (x.professional_id is null or x.professional_id = p_professional_id)
     and x.inicio < p_inicio + make_interval(mins => coalesce(p_duracao, 30))
     and x.fim > p_inicio
   order by x.inicio limit 1;
  if not found then return null; end if;
  select nome into v_nome from professionals where id = p_professional_id;
  v_ultimo := ((b.fim - interval '1 second') at time zone 'America/Sao_Paulo')::date;
  v_texto := case when b.dia_inteiro
    then 'de ' || to_char((b.inicio at time zone 'America/Sao_Paulo')::date, 'DD/MM') || ' a ' || to_char(v_ultimo, 'DD/MM')
    else 'em ' || to_char(b.inicio at time zone 'America/Sao_Paulo', 'DD/MM') || ', das ' || to_char(b.inicio at time zone 'America/Sao_Paulo', 'HH24:MI') || ' às ' || to_char(b.fim at time zone 'America/Sao_Paulo', 'HH24:MI') end;
  return jsonb_build_object(
    'erro', 'profissional_ausente',
    'periodo', v_texto,
    'profissional', case when b.professional_id is null then null else v_nome end,
    'negocio_todo', b.professional_id is null,
    'motivo_para_cliente', case when b.informar_motivo then nullif(b.mensagem_cliente, '') else null end,
    'aviso_para_voce',
      'Nada foi marcado: ' || case when b.professional_id is null then 'o negócio' else coalesce(v_nome, 'o profissional') end ||
      ' não atende ' || v_texto || '. Explique isso ao cliente com gentileza' ||
      case when b.informar_motivo and nullif(b.mensagem_cliente, '') is not null then ' (pode dizer o motivo: ' || b.mensagem_cliente || ')' else ' (NÃO invente nem cite motivo)' end ||
      ' e consulte a disponibilidade para oferecer o primeiro horário depois da volta ou outro profissional.');
end
$fn$;
revoke all on function public.agenda_bloqueada(uuid, uuid, timestamptz, integer) from public, anon, authenticated;

-- Ausências que o robô precisa saber (em andamento ou nos próximos 120 dias), sem o motivo interno.
create or replace function public.ia_ausencias_proximas(p_tenant_id uuid, p_professional_id uuid default null)
returns jsonb language sql stable security definer set search_path to 'public'
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object(
      'profissional', case when b.professional_id is null then null else p.nome end,
      'negocio_todo', b.professional_id is null,
      'periodo', case when b.dia_inteiro
        then 'de ' || to_char((b.inicio at time zone 'America/Sao_Paulo')::date, 'DD/MM') || ' a ' || to_char(((b.fim - interval '1 second') at time zone 'America/Sao_Paulo')::date, 'DD/MM')
        else 'em ' || to_char(b.inicio at time zone 'America/Sao_Paulo', 'DD/MM') || ', das ' || to_char(b.inicio at time zone 'America/Sao_Paulo', 'HH24:MI') || ' às ' || to_char(b.fim at time zone 'America/Sao_Paulo', 'HH24:MI') end,
      'volta_a_atender_em', case when b.dia_inteiro then to_char(b.fim at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') else to_char(b.fim at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI') end,
      'motivo_para_cliente', case when b.informar_motivo then nullif(b.mensagem_cliente, '') else null end
    ) order by b.inicio), '[]'::jsonb)
  from agenda_bloqueios b
  left join professionals p on p.id = b.professional_id
  where b.tenant_id = p_tenant_id
    and b.fim > now() and b.inicio < now() + interval '120 days'
    and (p_professional_id is null or b.professional_id is null or b.professional_id = p_professional_id);
$fn$;
revoke all on function public.ia_ausencias_proximas(uuid, uuid) from public, anon, authenticated;

do $mig$
declare d text; n text;
begin
  -- consultar: horário dentro de bloqueio não é oferecido; devolve também as ausências para o robô explicar
  d := pg_get_functiondef('public.ia_consultar_disponibilidade'::regproc);
  n := replace(d, 'into v_conflito;', 'into v_conflito;
          if not v_conflito then v_conflito := public.agenda_bloqueada(p_tenant_id, v_prof.id, v_cursor, p_duracao_minutos) is not null; end if;');
  n := replace(n, '''slots'', v_slots, ', '''ausencias'', public.ia_ausencias_proximas(p_tenant_id, p_professional_id), ''slots'', v_slots, ');
  if position('agenda_bloqueada' in n) = 0 or position('ia_ausencias_proximas' in n) = 0 then
    raise exception 'ia_consultar_disponibilidade: trecho não encontrado';
  end if;
  execute n;

  -- marcar
  d := pg_get_functiondef('public.ia_criar_agendamento'::regproc);
  n := replace(d, 'if public.ia_bloqueio_agenda(p_tenant_id, p_data_hora, p_duracao_minutos) is not null then',
    'if public.agenda_bloqueada(p_tenant_id, p_professional_id, p_data_hora, p_duracao_minutos) is not null then
    return public.agenda_bloqueada(p_tenant_id, p_professional_id, p_data_hora, p_duracao_minutos);
  end if;

  if public.ia_bloqueio_agenda(p_tenant_id, p_data_hora, p_duracao_minutos) is not null then');
  if position('agenda_bloqueada' in n) = 0 then raise exception 'ia_criar_agendamento: trecho não encontrado'; end if;
  execute n;

  -- remarcar
  d := pg_get_functiondef('public.ia_remarcar_ou_cancelar_agendamento'::regproc);
  n := replace(d, 'if public.ia_bloqueio_agenda(p_tenant_id, p_nova_data_hora, v_agendamento.duracao_minutos) is not null then',
    'if public.agenda_bloqueada(p_tenant_id, v_agendamento.professional_id, p_nova_data_hora, v_agendamento.duracao_minutos) is not null then
    return public.agenda_bloqueada(p_tenant_id, v_agendamento.professional_id, p_nova_data_hora, v_agendamento.duracao_minutos);
  end if;

  if public.ia_bloqueio_agenda(p_tenant_id, p_nova_data_hora, v_agendamento.duracao_minutos) is not null then');
  if position('agenda_bloqueada' in n) = 0 then raise exception 'ia_remarcar_ou_cancelar_agendamento: trecho não encontrado'; end if;
  execute n;
end
$mig$;
