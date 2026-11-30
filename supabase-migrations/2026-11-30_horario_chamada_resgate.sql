-- Regras do robô, entrega 3: quando atende, quando chama a equipe, resgate e encerramento.
alter table public.bot_settings
  add column if not exists atende_modo text not null default 'sempre' check (atende_modo in ('sempre', 'fora', 'dentro')),
  add column if not exists atende_de time not null default '09:00',
  add column if not exists atende_ate time not null default '19:00',
  add column if not exists atende_dias integer[] not null default '{1,2,3,4,5}',
  add column if not exists atende_aviso text,
  add column if not exists chama_reclama boolean not null default true,
  add column if not exists chama_desconto boolean not null default true,
  add column if not exists chama_naosabe boolean not null default true,
  add column if not exists chama_palavras text,
  add column if not exists nunca_voltar_reclamacao boolean not null default true,
  add column if not exists resgate_escopo text not null default 'proposta' check (resgate_escopo in ('proposta', 'qualquer')),
  add column if not exists resgate_toques integer not null default 2 check (resgate_toques in (1, 2)),
  add column if not exists resgate_segundo_horas integer not null default 20 check (resgate_segundo_horas between 2 and 23),
  add column if not exists resgate_de integer not null default 8 check (resgate_de between 0 and 23),
  add column if not exists resgate_ate integer not null default 20 check (resgate_ate between 1 and 24),
  add column if not exists resgate_texto text,
  add column if not exists enc_ativo boolean not null default true,
  add column if not exists enc_perguntar_min integer not null default 60 check (enc_perguntar_min between 15 and 1200),
  add column if not exists enc_aviso_horas integer not null default 21 check (enc_aviso_horas between 12 and 23);
alter table public.conversations add column if not exists reclamacao boolean not null default false;

-- Chamada a cada mensagem do cliente: o robô está no horário dele?
create or replace function public.robo_regra_horario(p_secret text, p_conversation_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $f$
declare c record; b record; v_agora timestamp; v_hora time; v_dentro boolean; v_pode boolean; v_aviso text;
begin
  perform check_webhook_secret(p_secret);
  select * into c from conversations where id = p_conversation_id;
  if not found then return jsonb_build_object('atende', true); end if;
  select * into b from bot_settings where tenant_id = c.tenant_id;
  if not found then return jsonb_build_object('atende', true); end if;

  v_agora := now() at time zone 'America/Sao_Paulo';
  v_hora := v_agora::time;
  v_dentro := extract(dow from v_agora)::int = any (b.atende_dias)
    and case when b.atende_de < b.atende_ate then v_hora >= b.atende_de and v_hora < b.atende_ate
             else v_hora >= b.atende_de or v_hora < b.atende_ate end;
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

create or replace function public.robo_regra_retorno(p_secret text, p_conversation_id uuid)
returns boolean language plpgsql security definer set search_path to 'public'
as $f$
declare v_ok boolean;
begin
  perform check_webhook_secret(p_secret);
  update conversations c
     set status = 'bot', handoff_motivo = null, handoff_em = null
    from bot_settings bs, contacts ct
   where c.id = p_conversation_id
     and c.status = 'humano'
     and bs.tenant_id = c.tenant_id
     and ct.id = c.contact_id
     and bs.volta_modo = 'tempo'
     and not (c.reclamacao and bs.nunca_voltar_reclamacao)
     and not coalesce(bs.bot_pausado, false)
     and coalesce(ct.robo_modo, 'atende') = 'atende'
     and (ct.robo_silenciado_ate is null or ct.robo_silenciado_ate <= now())
     and c.humano_ultima_em is not null
     and c.humano_ultima_em >= coalesce(c.handoff_em, c.humano_ultima_em) - interval '2 minutes'
     and c.humano_ultima_em <= now() - make_interval(mins => bs.volta_minutos)
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$f$;

create or replace function public.ia_regras_chamada(p_secret text, p_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $f$
begin
  perform check_webhook_secret(p_secret);
  return (select jsonb_build_object('reclama', chama_reclama, 'desconto', chama_desconto, 'naosabe', chama_naosabe, 'palavras', chama_palavras)
            from bot_settings where tenant_id = p_tenant_id);
end;
$f$;

create or replace function public.ia_marcar_reclamacao(p_secret text, p_conversation_id uuid)
returns void language plpgsql security definer set search_path to 'public'
as $f$
begin
  perform check_webhook_secret(p_secret);
  update conversations set reclamacao = true where id = p_conversation_id;
end;
$f$;

-- Resgate: quem sumiu e ainda está dentro da janela de 24 h do WhatsApp. Chamado a cada 5 minutos.
create or replace function public.robo_resgate_pendentes(p_secret text)
returns jsonb language plpgsql security definer set search_path to 'public'
as $f$
declare r record; v_res jsonb;
begin
  perform check_webhook_secret(p_secret);

  -- Proposta que morreu: vira tarefa para a equipe (só as recentes; antigas são apenas limpas).
  for r in
    select c.* from conversations c
     where c.proposta_pendente_em is not null and c.recuperacao_1_enviada_em is not null
       and not exists (select 1 from messages m where m.conversation_id = c.id and m.remetente = 'contato' and m.created_at > now() - interval '24 hours')
  loop
    if r.proposta_pendente_em > now() - interval '3 days' then
      insert into outreach_tasks (tenant_id, contact_id, motivo, mensagem_enviada, status)
      values (r.tenant_id, r.contact_id, 'prazo_vencido',
              'Conversa esfriou: propôs "' || coalesce(r.proposta_pendente_resumo, 'um horário') || '" e não confirmou depois da retomada.', 'sem_resposta');
    end if;
    update conversations set proposta_pendente_em = null, proposta_pendente_resumo = null,
           recuperacao_1_enviada_em = null, recuperacao_2_enviada_em = null where id = r.id;
  end loop;

  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_res from (
    select c.id as conversation_id, c.tenant_id, ct.nome as contact_nome, ct.telefone as contact_telefone,
           c.proposta_pendente_resumo as proposta, bs.resgate_texto as texto_dono,
           case when c.recuperacao_1_enviada_em is null then 1 else 2 end as toque,
           wa.phone_number_id, wa.access_token
      from conversations c
      join bot_settings bs on bs.tenant_id = c.tenant_id
      join contacts ct on ct.id = c.contact_id
      join whatsapp_accounts_decrypted wa on wa.tenant_id = c.tenant_id
      cross join lateral (select max(created_at) as em from messages m where m.conversation_id = c.id and m.remetente = 'contato') cli
      cross join lateral (select remetente, created_at from messages m where m.conversation_id = c.id order by created_at desc limit 1) ult
     where c.status = 'bot'
       and bs.recuperar_conversa_ativo
       and not coalesce(bs.bot_pausado, false)
       and coalesce(ct.aceita_mensagem_automatica, true)
       and coalesce(ct.robo_modo, 'atende') = 'atende'
       and c.encerramento_perguntado_em is null
       and c.recuperacao_2_enviada_em is null
       and cli.em > now() - interval '23 hours 30 minutes'
       and ult.remetente = 'bot'
       and extract(hour from now() at time zone 'America/Sao_Paulo') >= bs.resgate_de
       and extract(hour from now() at time zone 'America/Sao_Paulo') < bs.resgate_ate
       and (bs.resgate_escopo = 'qualquer' or c.proposta_pendente_em is not null)
       and (
         (c.recuperacao_1_enviada_em is null
           and (case when bs.resgate_escopo = 'qualquer' then ult.created_at else c.proposta_pendente_em end)
               <= now() - make_interval(mins => greatest(coalesce(bs.recuperar_conversa_primeiro_toque_min, 45), 5)))
         or (c.recuperacao_1_enviada_em is not null and bs.resgate_toques = 2
           and c.recuperacao_1_enviada_em > cli.em
           and c.recuperacao_1_enviada_em <= now() - interval '1 hour'
           and cli.em <= now() - make_interval(hours => bs.resgate_segundo_horas))
       )
     order by cli.em
     limit 20
  ) x;
  return v_res;
end;
$f$;

create or replace function public.robo_resgate_registrar(p_secret text, p_conversation_id uuid, p_toque integer, p_texto text default null)
returns void language plpgsql security definer set search_path to 'public'
as $f$
begin
  perform check_webhook_secret(p_secret);
  update conversations set
    recuperacao_1_enviada_em = case when p_toque = 1 then now() else recuperacao_1_enviada_em end,
    recuperacao_2_enviada_em = case when p_toque = 2 then now() else recuperacao_2_enviada_em end
  where id = p_conversation_id;
  if nullif(p_texto, '') is not null then
    insert into messages (conversation_id, remetente, conteudo) values (p_conversation_id, 'bot', p_texto);
  end if;
end;
$f$;

create or replace function public.robo_encerramento_config(p_secret text)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $f$
begin
  perform check_webhook_secret(p_secret);
  return (select coalesce(jsonb_object_agg(tenant_id, jsonb_build_object('ativo', enc_ativo, 'perguntar', enc_perguntar_min, 'aviso', enc_aviso_horas)), '{}'::jsonb) from bot_settings);
end;
$f$;

revoke all on function public.robo_regra_horario(text, uuid), public.ia_regras_chamada(text, uuid), public.ia_marcar_reclamacao(text, uuid), public.robo_resgate_pendentes(text), public.robo_resgate_registrar(text, uuid, integer, text), public.robo_encerramento_config(text) from public, anon, authenticated;
grant execute on function public.robo_regra_horario(text, uuid), public.ia_regras_chamada(text, uuid), public.ia_marcar_reclamacao(text, uuid), public.robo_resgate_pendentes(text), public.robo_resgate_registrar(text, uuid, integer, text), public.robo_encerramento_config(text) to anon;
