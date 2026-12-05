-- Implantação em 4 etapas (Boas-vindas): o que não tem lugar próprio no banco, o horário único e quem recebe os avisos.

-- 1) Marcas da implantação que não existem em outra tabela:
--    testou_em (usou o "Testar como cliente"), avisos_em (combinou os avisos), avisos_quem ('todos' | 'dono').
alter table public.tenants add column if not exists implantacao jsonb not null default '{}'::jsonb;

-- Negócio que já tinha um horário próprio do robô diferente do horário do negócio mantém o dele
-- (ligado só para quem precisa; o padrão é seguir o horário único).
alter table public.bot_settings add column if not exists atende_horario_proprio boolean not null default false;
-- Quem já usava o robô com horário (hoje só o Espaço Évora) continua exatamente como configurou.
update public.bot_settings set atende_horario_proprio = true where atende_modo in ('dentro', 'fora');

-- 2) Horário único: quando o robô atende "só no horário" ou "só fora do horário", o horário é o do negócio
--    (tenants.horarios_semana, dia a dia, 1 = segunda ... 7 = domingo). Sem ele, vale o horário antigo do robô.
create or replace function public.robo_regra_horario(p_secret text, p_conversation_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $f$
declare c record; b record; v_semana jsonb; v_dia jsonb; v_agora timestamp; v_hora time; v_dentro boolean; v_pode boolean; v_aviso text;
begin
  perform check_webhook_secret(p_secret);
  select * into c from conversations where id = p_conversation_id;
  if not found then return jsonb_build_object('atende', true); end if;
  select * into b from bot_settings where tenant_id = c.tenant_id;
  if not found then return jsonb_build_object('atende', true); end if;
  v_agora := now() at time zone 'America/Sao_Paulo';
  v_hora := v_agora::time;
  select horarios_semana into v_semana from tenants where id = c.tenant_id;
  if not coalesce(b.atende_horario_proprio, false) and v_semana is not null and jsonb_typeof(v_semana) = 'object' and v_semana <> '{}'::jsonb then
    -- Postgres: 0 = domingo; no horário do negócio domingo é 7.
    v_dia := v_semana -> (case when extract(dow from v_agora)::int = 0 then 7 else extract(dow from v_agora)::int end)::text;
    v_dentro := v_dia is not null
      and v_hora >= (v_dia ->> 'abre')::time
      and v_hora < (v_dia ->> 'fecha')::time;
  else
    v_dentro := extract(dow from v_agora)::int = any (b.atende_dias)
      and case when b.atende_de < b.atende_ate then v_hora >= b.atende_de and v_hora < b.atende_ate
               else v_hora >= b.atende_de or v_hora < b.atende_ate end;
  end if;
  v_pode := b.atende_modo = 'sempre' or (b.atende_modo = 'dentro' and v_dentro) or (b.atende_modo = 'fora' and not v_dentro);
  if not v_pode then
    if c.status = 'bot' then
      update conversations set status = 'humano', handoff_motivo = 'Fora do horário do robô', handoff_em = now() where id = c.id;
      v_aviso := nullif(btrim(coalesce(b.atende_aviso, '')), '');
      if v_aviso is not null and not exists (select 1 from messages where conversation_id = c.id and remetente = 'bot' and conteudo = v_aviso and created_at > now() - interval '12 hours') then
        insert into messages (conversation_id, remetente, conteudo) values (c.id, 'bot', v_aviso);
      else
        v_aviso := null;
      end if;
    end if;
    return jsonb_build_object('atende', false, 'aviso', v_aviso);
  end if;
  if c.status = 'humano' and c.handoff_motivo = 'Fora do horário do robô'
     and (c.humano_ultima_em is null or c.humano_ultima_em < c.handoff_em)
     and not coalesce(b.bot_pausado, false)
     and exists (select 1 from contacts ct where ct.id = c.contact_id and coalesce(ct.robo_modo, 'atende') = 'atende'
                 and (ct.robo_silenciado_ate is null or ct.robo_silenciado_ate <= now())) then
    update conversations set status = 'bot', handoff_motivo = null, handoff_em = null where id = c.id;
    return jsonb_build_object('atende', true, 'voltou', true);
  end if;
  return jsonb_build_object('atende', true);
end;
$f$;

-- 3) Quem recebe os avisos no celular: todos da equipe (padrão) ou só quem é dono.
create or replace function public.push_destinos(p_secret text, p_tenant uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v_quem text;
begin
  perform check_webhook_secret(p_secret);
  select coalesce(implantacao ->> 'avisos_quem', 'todos') into v_quem from tenants where id = p_tenant;
  return coalesce((
    select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from push_subscriptions s
      left join users u on u.id = s.user_id
     where s.tenant_id = p_tenant
       and (v_quem <> 'dono' or u.role = 'dono')
  ), '[]'::jsonb);
end; $f$;

-- 4) O dono grava as marcas da implantação (só as chaves conhecidas, nada além).
create or replace function public.implantacao_marcar(p_chave text, p_valor text default null)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_tenant uuid := current_tenant_id();
begin
  if v_tenant is null or current_app_role() <> 'dono' then raise exception 'not allowed'; end if;
  if p_chave = 'testou_em' or p_chave = 'avisos_em' then
    update tenants set implantacao = implantacao || jsonb_build_object(p_chave, now()) where id = v_tenant;
  elsif p_chave = 'avisos_quem' and p_valor in ('todos', 'dono') then
    update tenants set implantacao = implantacao || jsonb_build_object('avisos_quem', p_valor) where id = v_tenant;
  else
    raise exception 'chave inválida';
  end if;
end; $f$;
revoke all on function public.implantacao_marcar(text, text) from public, anon;
grant execute on function public.implantacao_marcar(text, text) to authenticated;

-- 5) Quantos aparelhos da equipe recebem aviso (a tabela não é lida direto pelo app).
create or replace function public.implantacao_aparelhos()
returns integer language sql stable security definer set search_path to 'public' as $f$
  select count(*)::int from push_subscriptions where tenant_id = current_tenant_id();
$f$;
revoke all on function public.implantacao_aparelhos() from public, anon;
grant execute on function public.implantacao_aparelhos() to authenticated;

-- 6) Pausar/retomar o robô pela pílula do topo (o mesmo que o comando pelo WhatsApp do dono faz).
create or replace function public.robo_pausar(p_pausar boolean)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_tenant uuid := current_tenant_id();
begin
  if v_tenant is null or current_app_role() <> 'dono' then raise exception 'not allowed'; end if;
  update bot_settings set bot_pausado = p_pausar where tenant_id = v_tenant;
  if p_pausar then
    update conversations set status = 'humano', handoff_motivo = 'Bot pausado manualmente pelo dono'
     where tenant_id = v_tenant and status = 'bot';
  end if;
end; $f$;
revoke all on function public.robo_pausar(boolean) from public, anon;
grant execute on function public.robo_pausar(boolean) to authenticated;
