-- Link para o cliente agendar sozinho (aprovado no MVP, 03/12/2026).
-- Só acrescenta duas funções. Usa o mesmo link público do chat (tenants.link_publico_codigo / link_publico_ativo)
-- e as mesmas regras do robô: ia_criar_agendamento (expediente, antecedência, conflito, Google Agenda).
-- As duas exigem o segredo interno do servidor: o navegador nunca chama direto.
-- Reverter: drop function public.agenda_publica_contexto(text, text); drop function public.agenda_publica_marcar(text, text, text, text, uuid, uuid, timestamptz);

create or replace function public.agenda_publica_contexto(p_secret text, p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_t tenants%rowtype;
begin
  perform check_webhook_secret(p_secret);
  select * into v_t from tenants where link_publico_codigo = lower(trim(p_codigo)) and link_publico_ativo;
  if v_t.id is null then return null; end if;
  return jsonb_build_object(
    'tenant_id', v_t.id,
    'negocio', v_t.nome,
    'ocultar_profissional', coalesce(v_t.agenda_ocultar_profissional, false),
    'servicos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'preco', p.preco, 'duracao', coalesce(p.duracao_minutos, 30)) order by p.nome)
        from products p where p.tenant_id = v_t.id and p.tipo = 'servico' and p.ativo), '[]'::jsonb),
    'profissionais', case when coalesce(v_t.agenda_ocultar_profissional, false) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome) order by f.nome)
        from professionals f where f.tenant_id = v_t.id), '[]'::jsonb) end
  );
end $function$;

create or replace function public.agenda_publica_marcar(
  p_secret text, p_codigo text, p_nome text, p_telefone text,
  p_servico_id uuid, p_professional_id uuid, p_data_hora timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_t tenants%rowtype;
  v_serv record;
  v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_alt text;
  v_nome text := left(btrim(coalesce(p_nome, '')), 120);
  v_contato uuid;
  v_r jsonb;
begin
  perform check_webhook_secret(p_secret);
  select * into v_t from tenants where link_publico_codigo = lower(trim(p_codigo)) and link_publico_ativo;
  if v_t.id is null then return jsonb_build_object('erro', 'link_desligado'); end if;

  select id, nome, coalesce(duracao_minutos, 30) as dur into v_serv
    from products where id = p_servico_id and tenant_id = v_t.id and tipo = 'servico' and ativo;
  if v_serv.id is null then return jsonb_build_object('erro', 'servico_invalido'); end if;

  if length(v_nome) < 2 then return jsonb_build_object('erro', 'nome_invalido'); end if;
  if length(v_tel) in (10, 11) then v_tel := '55' || v_tel; end if;
  if length(v_tel) not in (12, 13) or left(v_tel, 2) <> '55' then return jsonb_build_object('erro', 'telefone_invalido'); end if;
  -- o mesmo celular com e sem o nono dígito
  v_alt := case when length(v_tel) = 13 then left(v_tel, 4) || right(v_tel, 8) else left(v_tel, 4) || '9' || right(v_tel, 8) end;

  -- proteção contra abuso: no máximo 20 marcações pelo link por hora no negócio
  if (select count(*) from appointments where tenant_id = v_t.id and origem = 'link' and created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('erro', 'limite');
  end if;

  select id into v_contato from contacts where tenant_id = v_t.id and telefone in (v_tel, v_alt) order by created_at limit 1;
  -- e no máximo 3 por pessoa por dia
  if v_contato is not null and (select count(*) from appointments where contact_id = v_contato and origem = 'link' and created_at > now() - interval '1 day') >= 3 then
    return jsonb_build_object('erro', 'limite_cliente');
  end if;
  if v_contato is null then
    insert into contacts (tenant_id, nome, telefone, como_conheceu)
    values (v_t.id, v_nome, v_tel, 'Link de agendamento')
    returning id into v_contato;
  end if;

  v_r := public.ia_criar_agendamento(p_secret, v_t.id, v_contato, p_professional_id, v_serv.nome, p_data_hora, v_serv.dur);
  if (v_r ->> 'ok')::boolean is true then
    update appointments set origem = 'link' where id = (v_r ->> 'appointment_id')::uuid;
    insert into contact_notes (tenant_id, contact_id, tipo, conteudo)
    values (v_t.id, v_contato, 'nota', 'ivva: marcou ' || v_serv.nome || ' pelo link de agendamento.');
  end if;
  return v_r;
end $function$;
