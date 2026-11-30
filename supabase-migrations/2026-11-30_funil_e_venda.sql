-- Regras do robô, entrega 2: o dono define como o cartão anda no funil e se o robô vende.
-- funil_regras null = comportamento anterior (1ª mensagem -> 2ª coluna; agendamento -> última).
alter table public.bot_settings
  add column if not exists funil_regras jsonb,
  add column if not exists venda_modo text not null default 'ok' check (venda_modo in ('ok', 'auto', 'nao'));
alter table public.contacts add column if not exists venda_confirmar_em timestamptz;

create or replace function public.ia_funil_config(p_secret text, p_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $f$
begin
  perform check_webhook_secret(p_secret);
  return (select jsonb_build_object('venda_modo', venda_modo, 'regras', funil_regras)
            from bot_settings where tenant_id = p_tenant_id and funil_regras is not null);
end;
$f$;

-- Move o cartão conforme o evento. Só anda para frente; "desistiu" vale de qualquer coluna, menos a de venda.
create or replace function public.funil_aplicar(p_tenant_id uuid, p_contact_id uuid, p_evento text, p_motivo text)
returns text language plpgsql security definer set search_path to 'public'
as $f$
declare v_regras jsonb; v_modo text; v_chave text; v_alvo record; v_atual int; v_atual_chave text; v_confirmar boolean := false;
begin
  select funil_regras, venda_modo into v_regras, v_modo from bot_settings where tenant_id = p_tenant_id;
  if v_regras is null then return null; end if;

  select coalesce(fs.posicao, -1), c.status_funil into v_atual, v_atual_chave
    from contacts c left join funnel_stages fs on fs.tenant_id = c.tenant_id and fs.key = c.status_funil
   where c.id = p_contact_id and c.tenant_id = p_tenant_id;
  if not found then return null; end if;

  v_chave := v_regras->>p_evento;
  if p_evento = 'comprou' then
    if v_modo = 'auto' then v_chave := v_regras->>'venda';
    elsif v_modo = 'ok' and v_atual_chave is distinct from v_regras->>'venda' then v_confirmar := true;
    end if;
  end if;

  if v_confirmar then
    update contacts set venda_confirmar_em = now() where id = p_contact_id;
    insert into contact_notes (tenant_id, contact_id, tipo, conteudo)
    values (p_tenant_id, p_contact_id, 'nota', left('Robô: confirmar a venda. ' || coalesce(p_motivo, ''), 500));
  end if;

  select key, posicao, label into v_alvo from funnel_stages where tenant_id = p_tenant_id and key = v_chave;
  if v_alvo.key is null or v_alvo.key = v_atual_chave then return null; end if;
  if p_evento = 'desistiu' then
    if v_atual_chave = v_regras->>'venda' then return null; end if;
  elsif coalesce(v_atual, -1) >= v_alvo.posicao then
    return null;
  end if;

  update contacts set status_funil = v_alvo.key where id = p_contact_id;
  insert into contact_notes (tenant_id, contact_id, tipo, conteudo)
  values (p_tenant_id, p_contact_id, 'nota',
          left('Funil: movido para "' || v_alvo.label || '" pelo robô' || coalesce('. ' || nullif(btrim(p_motivo), ''), ''), 500));
  return v_alvo.key;
end;
$f$;

create or replace function public.ia_funil_evento(p_secret text, p_tenant_id uuid, p_contact_id uuid, p_evento text, p_motivo text default null)
returns text language plpgsql security definer set search_path to 'public'
as $f$
begin
  perform check_webhook_secret(p_secret);
  if p_evento not in ('preco', 'proposta', 'comprou', 'desistiu') then return null; end if;
  return funil_aplicar(p_tenant_id, p_contact_id, p_evento, p_motivo);
end;
$f$;

create or replace function public.ia_avancar_funil(p_secret text, p_tenant_id uuid, p_contact_id uuid, p_alvo text)
returns text language plpgsql security definer set search_path to 'public'
as $f$
declare v_atual_pos int; v_alvo record;
begin
  perform check_webhook_secret(p_secret);

  if exists (select 1 from bot_settings where tenant_id = p_tenant_id and funil_regras is not null) then
    return funil_aplicar(p_tenant_id, p_contact_id, case p_alvo when 'contato' then 'primeira' when 'agendado' then 'horario' end, null);
  end if;

  if p_alvo = 'contato' then
    select key, posicao, label into v_alvo from funnel_stages where tenant_id = p_tenant_id order by posicao offset 1 limit 1;
  elsif p_alvo = 'agendado' then
    select key, posicao, label into v_alvo from funnel_stages where tenant_id = p_tenant_id order by posicao desc limit 1;
  else
    return null;
  end if;
  if v_alvo.key is null then return null; end if;

  select coalesce(fs.posicao, -1) into v_atual_pos
    from contacts c left join funnel_stages fs on fs.tenant_id = c.tenant_id and fs.key = c.status_funil
   where c.id = p_contact_id and c.tenant_id = p_tenant_id;
  if not found then return null; end if;
  if coalesce(v_atual_pos, -1) >= v_alvo.posicao then return null; end if;

  update contacts set status_funil = v_alvo.key where id = p_contact_id and tenant_id = p_tenant_id;
  insert into contact_notes (tenant_id, contact_id, tipo, conteudo)
  values (p_tenant_id, p_contact_id, 'nota', 'Funil: movido para "' || v_alvo.label || '" pelo robô');
  return v_alvo.key;
end;
$f$;

-- O dono confirma (ou recusa) a venda no cartão do CRM.
create or replace function public.crm_confirmar_venda(p_contact_id uuid, p_ok boolean)
returns void language plpgsql security definer set search_path to 'public'
as $f$
declare v_t uuid := current_tenant_id(); v_alvo record;
begin
  if v_t is null or current_app_role() is distinct from 'dono' then raise exception 'sem permissao'; end if;
  update contacts set venda_confirmar_em = null where id = p_contact_id and tenant_id = v_t and venda_confirmar_em is not null;
  if not found then return; end if;
  v_alvo := null;
  select fs.key, fs.label into v_alvo from bot_settings bs
    join funnel_stages fs on fs.tenant_id = bs.tenant_id and fs.key = bs.funil_regras->>'venda'
   where bs.tenant_id = v_t and p_ok;
  if p_ok and v_alvo.key is not null then update contacts set status_funil = v_alvo.key where id = p_contact_id; end if;
  insert into contact_notes (tenant_id, contact_id, autor_id, tipo, conteudo)
  values (v_t, p_contact_id, auth.uid(), 'mudanca_estagio',
          case when p_ok then 'Venda confirmada' || coalesce(' e movida para "' || v_alvo.label || '"', '') else 'Venda não confirmada' end);
end;
$f$;

revoke all on function public.funil_aplicar(uuid, uuid, text, text), public.ia_funil_config(text, uuid), public.ia_funil_evento(text, uuid, uuid, text, text), public.crm_confirmar_venda(uuid, boolean) from public, anon, authenticated;
grant execute on function public.ia_funil_config(text, uuid), public.ia_funil_evento(text, uuid, uuid, text, text) to anon;
grant execute on function public.crm_confirmar_venda(uuid, boolean) to authenticated;
