-- Pedidos e orçamentos pelo WhatsApp, com aprovação da equipe. SÓ ACRESCENTA (tabela, colunas e funções novas),
-- e redefine cobranca_paga para também dar andamento ao pedido ligado à cobrança.
-- Para desfazer: drop das funções pedido_*/ia_pedido_*/ia_vendas_config; drop table public.pedidos;
--   alter table public.bot_settings drop column vendas_config; (e voltar cobranca_paga à versão de 2026-10-20)

alter table public.bot_settings add column if not exists vendas_config jsonb;

create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  numero integer not null,
  contact_id uuid references public.contacts(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  tipo text not null default 'pedido' check (tipo in ('pedido', 'orcamento')),
  itens jsonb not null default '[]'::jsonb,
  descricao text,
  observacao text,
  valor numeric not null default 0,
  entrega_tipo text check (entrega_tipo in ('retirada', 'entrega')),
  endereco text,
  pagamento text not null default 'a_combinar' check (pagamento in ('online', 'pix_loja', 'na_entrega', 'a_combinar')),
  pagamento_status text not null default 'pendente' check (pagamento_status in ('pendente', 'pago', 'a_receber', 'estornado')),
  status text not null default 'novo' check (status in ('aguardando_pagamento', 'novo', 'aguardando_cliente', 'em_preparo', 'pronto', 'entregue', 'recusado', 'cancelado')),
  exige_aprovacao boolean not null default true,
  aprovado_em timestamptz,
  aprovado_por uuid,
  prazo_min integer,
  motivo_recusa text,
  reembolso_pendente boolean not null default false,
  cobranca_id uuid,
  payment_id uuid,
  assumido_por uuid,
  assumido_nome text,
  venda_sem_registro text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (tenant_id, numero)
);
create index if not exists pedidos_tenant_status_idx on public.pedidos (tenant_id, status, criado_em desc);
create index if not exists pedidos_cobranca_idx on public.pedidos (cobranca_id) where cobranca_id is not null;
alter table public.pedidos enable row level security;
drop policy if exists pedidos_leitura on public.pedidos;
create policy pedidos_leitura on public.pedidos for select to authenticated using (tenant_id = public.current_tenant_id());
grant select on public.pedidos to authenticated;

-- Quando o pedido paga ou é aprovado, o cartão do cliente vai para a coluna de venda (se o dono ligou as regras do funil).
create or replace function public.pedido_funil_venda(p_tenant uuid, p_contact uuid, p_numero integer)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_chave text; v_alvo record; v_atual int;
begin
  if p_contact is null then return; end if;
  select funil_regras->>'venda' into v_chave from bot_settings where tenant_id = p_tenant and funil_regras is not null;
  if v_chave is null then return; end if;
  select key, posicao, label into v_alvo from funnel_stages where tenant_id = p_tenant and key = v_chave;
  if v_alvo.key is null then return; end if;
  select coalesce(fs.posicao, -1) into v_atual from contacts c
    left join funnel_stages fs on fs.tenant_id = c.tenant_id and fs.key = c.status_funil
   where c.id = p_contact and c.tenant_id = p_tenant;
  if not found then return; end if;
  update contacts set venda_confirmar_em = null where id = p_contact and venda_confirmar_em is not null;
  if coalesce(v_atual, -1) >= v_alvo.posicao then return; end if;
  update contacts set status_funil = v_alvo.key where id = p_contact;
  insert into contact_notes (tenant_id, contact_id, tipo, conteudo)
  values (p_tenant, p_contact, 'nota', left('Funil: movido para "' || v_alvo.label || '" pelo pedido #' || p_numero, 500));
end; $f$;

-- Configuração de vendas lida pelo robô (e pelas ações da equipe).
create or replace function public.ia_vendas_config(p_secret text, p_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  perform check_webhook_secret(p_secret);
  return (select jsonb_build_object(
            'config', bs.vendas_config,
            'venda_modo', bs.venda_modo,
            'asaas', exists (select 1 from asaas_contas a where a.tenant_id = p_tenant_id),
            'pix', (select case when t.pix_chave is not null and t.pix_beneficiario is not null and t.pix_cidade is not null
                                then jsonb_build_object('chave', t.pix_chave, 'beneficiario', t.pix_beneficiario, 'cidade', t.pix_cidade) end
                      from tenants t where t.id = p_tenant_id))
            from bot_settings bs where bs.tenant_id = p_tenant_id and bs.vendas_config is not null);
end; $f$;

-- O robô registra o pedido. Os preços e o estoque vêm SEMPRE do catálogo (nunca do que a IA diz).
-- p_itens: [{nome, quantidade, observacao?, preco_fora_catalogo?}]
create or replace function public.ia_pedido_criar(
  p_secret text, p_tenant uuid, p_contact uuid, p_conversation uuid, p_tipo text, p_itens jsonb, p_descricao text,
  p_observacao text, p_entrega text, p_endereco text, p_pagamento text, p_taxa numeric default 0)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare
  v_cfg jsonb; v_modo text; v_item jsonb; v_prod products%rowtype; v_norm text; v_qtd int; v_preco numeric;
  v_itens jsonb := '[]'::jsonb; v_total numeric := 0; v_num int; v_id uuid; v_status text; v_exige boolean;
  v_esgotado jsonb := '[]'::jsonb; v_fora boolean;
begin
  perform check_webhook_secret(p_secret);
  select vendas_config, venda_modo into v_cfg, v_modo from bot_settings where tenant_id = p_tenant;
  if v_cfg is null then return jsonb_build_object('ok', false, 'erro', 'vendas_desligadas'); end if;
  if p_tipo not in ('pedido', 'orcamento') then return jsonb_build_object('ok', false, 'erro', 'tipo_invalido'); end if;
  if p_pagamento not in ('online', 'pix_loja', 'na_entrega', 'a_combinar') then p_pagamento := 'a_combinar'; end if;

  if p_tipo = 'pedido' then
    if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 or jsonb_array_length(p_itens) > 40 then
      return jsonb_build_object('ok', false, 'erro', 'pedido_sem_itens');
    end if;
    for v_item in select * from jsonb_array_elements(p_itens) loop
      v_qtd := greatest(1, least(999, coalesce((v_item ->> 'quantidade')::int, 1)));
      v_norm := translate(lower(trim(coalesce(v_item ->> 'nome', ''))), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc');
      if v_norm = '' then continue; end if;
      v_prod := null;
      select * into v_prod from products
       where tenant_id = p_tenant and ativo and tipo = 'venda'
         and translate(lower(nome), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') = v_norm
       limit 1;
      if v_prod.id is null then
        select * into v_prod from products
         where tenant_id = p_tenant and ativo and tipo = 'venda'
           and translate(lower(nome), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') like '%' || v_norm || '%'
         order by length(nome) limit 1;
      end if;
      v_fora := v_prod.id is null;
      if v_fora then
        v_preco := coalesce((v_item ->> 'preco_fora_catalogo')::numeric, 0);
        if v_preco <= 0 or v_preco > 100000 then
          return jsonb_build_object('ok', false, 'erro', 'item_nao_encontrado', 'item', v_item ->> 'nome');
        end if;
      else
        v_preco := coalesce(v_prod.preco, 0);
        if v_preco <= 0 then return jsonb_build_object('ok', false, 'erro', 'item_sem_preco', 'item', v_prod.nome); end if;
        if v_prod.controla_estoque and v_prod.estoque_atual < v_qtd then
          v_esgotado := v_esgotado || jsonb_build_object('item', v_prod.nome, 'disponivel', greatest(v_prod.estoque_atual, 0));
          continue;
        end if;
      end if;
      v_itens := v_itens || jsonb_build_object('product_id', v_prod.id, 'nome', case when v_fora then trim(v_item ->> 'nome') else v_prod.nome end,
                   'qtd', v_qtd, 'preco_unit', v_preco, 'obs', nullif(trim(coalesce(v_item ->> 'observacao', '')), ''), 'fora_catalogo', v_fora);
      v_total := v_total + v_qtd * v_preco;
    end loop;
    if jsonb_array_length(v_esgotado) > 0 then return jsonb_build_object('ok', false, 'erro', 'item_esgotado', 'itens', v_esgotado); end if;
    if jsonb_array_length(v_itens) = 0 then return jsonb_build_object('ok', false, 'erro', 'pedido_sem_itens'); end if;
    if coalesce(p_taxa, 0) > 0 and p_entrega = 'entrega' then
      v_itens := v_itens || jsonb_build_object('product_id', null, 'nome', 'Taxa de entrega', 'qtd', 1, 'preco_unit', p_taxa, 'fora_catalogo', true, 'taxa', true);
      v_total := v_total + p_taxa;
    end if;
  end if;

  v_exige := (v_modo = 'ok') or p_tipo = 'orcamento';
  v_status := case
    when p_tipo = 'orcamento' then 'novo'
    when p_pagamento = 'online' and (v_cfg ->> 'aprovar_quando') is distinct from 'antes' then 'aguardando_pagamento'
    when v_exige then 'novo'
    when p_pagamento = 'online' then 'aguardando_pagamento'
    else 'em_preparo'
  end;

  perform pg_advisory_xact_lock(hashtext(p_tenant::text));
  select coalesce(max(numero), 0) + 1 into v_num from pedidos where tenant_id = p_tenant;
  insert into pedidos (tenant_id, numero, contact_id, conversation_id, tipo, itens, descricao, observacao, valor, entrega_tipo, endereco,
                       pagamento, pagamento_status, status, exige_aprovacao, aprovado_em, prazo_min)
  values (p_tenant, v_num, p_contact, p_conversation, p_tipo, v_itens, left(p_descricao, 1000), left(p_observacao, 500), round(v_total, 2),
          case when p_entrega in ('retirada', 'entrega') then p_entrega end, left(p_endereco, 300), p_pagamento,
          case when p_pagamento = 'na_entrega' then 'a_receber' else 'pendente' end,
          v_status, v_exige, case when v_status = 'em_preparo' then now() end,
          case when v_status = 'em_preparo' then nullif((v_cfg ->> 'tempo_preparo_min'), '')::int end)
  returning id into v_id;

  if v_status = 'em_preparo' then perform pedido_funil_venda(p_tenant, p_contact, v_num); end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'numero', v_num, 'valor', round(v_total, 2), 'status', v_status,
                            'itens', v_itens, 'exige_aprovacao', v_exige);
end; $f$;

create or replace function public.ia_pedido_cobranca(p_secret text, p_pedido uuid, p_cobranca uuid)
returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  perform check_webhook_secret(p_secret);
  update pedidos set cobranca_id = p_cobranca, atualizado_em = now() where id = p_pedido;
end; $f$;

-- Lê o pedido e tudo o que o servidor precisa para avisar o cliente pelo WhatsApp (só com o segredo interno).
create or replace function public.pedido_envio_dados(p_secret text, p_pedido uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare p pedidos%rowtype;
begin
  perform check_webhook_secret(p_secret);
  select * into p from pedidos where id = p_pedido;
  if p.id is null then return null; end if;
  return (select jsonb_build_object(
            'pedido', to_jsonb(p),
            'telefone', c.telefone, 'nome', c.nome,
            'phone_number_id', w.phone_number_id, 'access_token', w.access_token,
            'config', bs.vendas_config, 'tenant_nome', t.nome,
            'pix', case when t.pix_chave is not null and t.pix_beneficiario is not null and t.pix_cidade is not null
                        then jsonb_build_object('chave', t.pix_chave, 'beneficiario', t.pix_beneficiario, 'cidade', t.pix_cidade) end)
            from tenants t
            left join contacts c on c.id = p.contact_id
            left join whatsapp_accounts_decrypted w on w.tenant_id = p.tenant_id
            left join bot_settings bs on bs.tenant_id = p.tenant_id
           where t.id = p.tenant_id);
end; $f$;

-- Registra no histórico da conversa o aviso automático que o sistema mandou ao cliente.
create or replace function public.pedido_registrar_aviso(p_secret text, p_pedido uuid, p_texto text, p_wa_id text default null)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_conv uuid;
begin
  perform check_webhook_secret(p_secret);
  select conversation_id into v_conv from pedidos where id = p_pedido;
  if v_conv is not null then
    insert into messages (conversation_id, remetente, conteudo, wa_message_id) values (v_conv, 'bot', left(p_texto, 4000), p_wa_id);
  end if;
end; $f$;

-- Ações da equipe sobre o pedido. Vale para qualquer pessoa do negócio (dono ou usuário).
create or replace function public.pedido_acao(p_id uuid, p_acao text, p_dado jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare
  v_t uuid := current_tenant_id(); p pedidos%rowtype; v_nome text; v_prazo int; v_pid uuid; v_itens jsonb; v_forma text;
  v_valor numeric; v_dono boolean := coalesce(current_app_role() = 'dono', false);
begin
  if v_t is null then return jsonb_build_object('ok', false, 'erro', 'sem_acesso'); end if;
  select * into p from pedidos where id = p_id and tenant_id = v_t for update;
  if p.id is null then return jsonb_build_object('ok', false, 'erro', 'pedido_nao_encontrado'); end if;
  select nome into v_nome from users where id = auth.uid();

  if p_acao = 'assumir' then
    update pedidos set assumido_por = auth.uid(), assumido_nome = v_nome, atualizado_em = now() where id = p.id;
    return jsonb_build_object('ok', true);
  end if;

  if p_acao = 'aprovar' then
    if p.status <> 'novo' then return jsonb_build_object('ok', false, 'erro', 'ja_tratado', 'status', p.status); end if;
    v_prazo := greatest(1, least(1440, coalesce((p_dado ->> 'prazo_min')::int, 30)));
    if (p_dado ->> 'aguardar_pagamento')::boolean is true and p.pagamento_status <> 'pago' then
      update pedidos set status = 'aguardando_pagamento', aprovado_em = now(), aprovado_por = auth.uid(), prazo_min = v_prazo, atualizado_em = now() where id = p.id;
      return jsonb_build_object('ok', true, 'status', 'aguardando_pagamento', 'prazo_min', v_prazo);
    end if;
    update pedidos set status = 'em_preparo', aprovado_em = now(), aprovado_por = auth.uid(), prazo_min = v_prazo, atualizado_em = now() where id = p.id;
    perform pedido_funil_venda(p.tenant_id, p.contact_id, p.numero);
    return jsonb_build_object('ok', true, 'status', 'em_preparo', 'prazo_min', v_prazo);
  end if;

  if p_acao = 'recusar' then
    if p.status in ('entregue', 'recusado', 'cancelado') then return jsonb_build_object('ok', false, 'erro', 'ja_tratado', 'status', p.status); end if;
    if p.pagamento_status = 'pago' and p.payment_id is not null and v_dono then
      begin perform pagamento_estornar(p.payment_id); exception when others then null; end;
    end if;
    update pedidos set status = 'recusado', motivo_recusa = left(coalesce(p_dado ->> 'motivo', ''), 300),
           reembolso_pendente = (p.pagamento_status = 'pago'),
           pagamento_status = case when p.pagamento_status = 'pago' then 'estornado' else p.pagamento_status end,
           atualizado_em = now() where id = p.id;
    return jsonb_build_object('ok', true, 'status', 'recusado', 'reembolso', p.pagamento_status = 'pago', 'valor', p.valor);
  end if;

  if p_acao = 'pronto' then
    if p.status not in ('em_preparo', 'pronto') then return jsonb_build_object('ok', false, 'erro', 'ja_tratado', 'status', p.status); end if;
    update pedidos set status = 'pronto', atualizado_em = now() where id = p.id;
    return jsonb_build_object('ok', true, 'status', 'pronto');
  end if;

  if p_acao = 'entregue' then
    if p.status not in ('em_preparo', 'pronto') then return jsonb_build_object('ok', false, 'erro', 'ja_tratado', 'status', p.status); end if;
    update pedidos set status = 'entregue', atualizado_em = now() where id = p.id;
    return jsonb_build_object('ok', true, 'status', 'entregue');
  end if;

  if p_acao = 'cancelar' then
    if p.status in ('entregue', 'recusado', 'cancelado') then return jsonb_build_object('ok', false, 'erro', 'ja_tratado', 'status', p.status); end if;
    update pedidos set status = 'cancelado', motivo_recusa = left(coalesce(p_dado ->> 'motivo', ''), 300),
           reembolso_pendente = (p.pagamento_status = 'pago'), atualizado_em = now() where id = p.id;
    return jsonb_build_object('ok', true, 'status', 'cancelado');
  end if;

  if p_acao = 'recebi' then
    if p.pagamento_status = 'pago' then return jsonb_build_object('ok', true, 'repetido', true); end if;
    v_forma := case when (p_dado ->> 'forma') in ('pix', 'credito', 'debito', 'dinheiro') then p_dado ->> 'forma' else 'pix' end;
    select coalesce(jsonb_agg(jsonb_build_object('product_id', i ->> 'product_id', 'nome', i ->> 'nome', 'qtd', coalesce((i ->> 'qtd')::int, 1),
             'preco_unit', (i ->> 'preco_unit')::numeric)), '[]'::jsonb) into v_itens from jsonb_array_elements(p.itens) i;
    begin
      v_pid := pagamento_registrar(p.contact_id, null, null, v_itens, v_forma, 0);
      update pedidos set pagamento_status = 'pago', payment_id = v_pid, venda_sem_registro = null, atualizado_em = now() where id = p.id;
    exception when others then
      -- Sem estoque ou item sem cadastro: o recebimento fica anotado e a venda é lançada à mão no Checkout.
      update pedidos set pagamento_status = 'pago', venda_sem_registro = left(sqlerrm, 200), atualizado_em = now() where id = p.id;
    end;
    return jsonb_build_object('ok', true);
  end if;

  if p_acao = 'enviar_orcamento' then
    if p.tipo <> 'orcamento' or p.status not in ('novo', 'aguardando_cliente') then return jsonb_build_object('ok', false, 'erro', 'ja_tratado', 'status', p.status); end if;
    v_valor := round(coalesce((p_dado ->> 'valor')::numeric, 0), 2);
    if v_valor <= 0 or v_valor > 1000000 then return jsonb_build_object('ok', false, 'erro', 'valor_invalido'); end if;
    update pedidos set valor = v_valor, status = 'aguardando_cliente', atualizado_em = now() where id = p.id;
    return jsonb_build_object('ok', true, 'status', 'aguardando_cliente', 'valor', v_valor);
  end if;

  if p_acao = 'cliente_aprovou' then
    if p.status <> 'aguardando_cliente' then return jsonb_build_object('ok', false, 'erro', 'ja_tratado', 'status', p.status); end if;
    update pedidos set status = 'em_preparo', aprovado_em = now(), aprovado_por = auth.uid(), atualizado_em = now() where id = p.id;
    perform pedido_funil_venda(p.tenant_id, p.contact_id, p.numero);
    return jsonb_build_object('ok', true, 'status', 'em_preparo');
  end if;

  return jsonb_build_object('ok', false, 'erro', 'acao_desconhecida');
end; $f$;

-- Pagamento confirmado: mesma regra de antes (venda, estoque, relatórios) + dá andamento ao pedido ligado à cobrança.
create or replace function public.cobranca_paga(p_secret text, p_asaas_id text, p_forma text)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare c cobrancas%rowtype; v_dono uuid; v_pid uuid; v_itens jsonb; v_ped pedidos%rowtype; v_novo text; v_res jsonb;
begin
  perform check_webhook_secret(p_secret);
  select * into c from cobrancas where asaas_id = p_asaas_id for update;
  if c.id is null then return jsonb_build_object('ok', false, 'motivo', 'cobranca_desconhecida'); end if;
  if c.status in ('paga', 'paga_sem_registro') then return jsonb_build_object('ok', true, 'repetido', true); end if;
  select id into v_dono from users where tenant_id = c.tenant_id and role = 'dono' order by created_at limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('product_id', i ->> 'product_id', 'nome', i ->> 'nome', 'qtd', coalesce((i ->> 'qtd')::int, 1), 'preco_unit', (i ->> 'preco_unit')::numeric)), '[]'::jsonb)
    into v_itens from jsonb_array_elements(c.itens) i;
  begin
    perform set_config('request.jwt.claim.sub', v_dono::text, true);
    v_pid := pagamento_registrar(c.contact_id, c.professional_id, c.appointment_id, v_itens,
      case when p_forma in ('credito', 'debito', 'pix') then p_forma else 'pix' end, c.desconto);
    update cobrancas set status = 'paga', payment_id = v_pid, paga_em = now() where id = c.id;
    v_res := jsonb_build_object('ok', true, 'payment_id', v_pid);
  exception when others then
    update cobrancas set status = 'paga_sem_registro', erro = left(sqlerrm, 300), paga_em = now() where id = c.id;
    v_res := jsonb_build_object('ok', true, 'sem_registro', true, 'erro', left(sqlerrm, 300));
  end;

  -- Pedido ligado a esta cobrança: pago. Se a equipe ainda precisa aprovar, ele sobe para "Para aprovar".
  select * into v_ped from pedidos where cobranca_id = c.id for update;
  if v_ped.id is not null then
    v_novo := case
      when v_ped.status in ('aguardando_pagamento') and v_ped.exige_aprovacao and v_ped.aprovado_em is null then 'novo'
      when v_ped.status in ('aguardando_pagamento') then 'em_preparo'
      else v_ped.status end;
    update pedidos set pagamento_status = 'pago', payment_id = v_pid, status = v_novo,
           reembolso_pendente = reembolso_pendente or v_ped.status in ('recusado', 'cancelado'),
           venda_sem_registro = case when (v_res ->> 'sem_registro') = 'true' then v_res ->> 'erro' end,
           aprovado_em = case when v_novo = 'em_preparo' and aprovado_em is null then now() else aprovado_em end,
           atualizado_em = now() where id = v_ped.id;
    if v_novo = 'em_preparo' then perform pedido_funil_venda(v_ped.tenant_id, v_ped.contact_id, v_ped.numero); end if;
    v_res := v_res || jsonb_build_object('pedido_id', v_ped.id, 'pedido_status', v_novo);
  end if;
  return v_res;
end; $f$;

revoke all on function public.pedido_funil_venda(uuid, uuid, integer), public.ia_vendas_config(text, uuid),
  public.ia_pedido_criar(text, uuid, uuid, uuid, text, jsonb, text, text, text, text, text, numeric),
  public.ia_pedido_cobranca(text, uuid, uuid), public.pedido_envio_dados(text, uuid), public.pedido_registrar_aviso(text, uuid, text, text),
  public.pedido_acao(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.ia_vendas_config(text, uuid), public.ia_pedido_criar(text, uuid, uuid, uuid, text, jsonb, text, text, text, text, text, numeric),
  public.ia_pedido_cobranca(text, uuid, uuid), public.pedido_envio_dados(text, uuid), public.pedido_registrar_aviso(text, uuid, text, text) to anon, authenticated;
grant execute on function public.pedido_acao(uuid, text, jsonb) to authenticated;
grant execute on function public.cobranca_paga(text, text, text) to anon, authenticated;
