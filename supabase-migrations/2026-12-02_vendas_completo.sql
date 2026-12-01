-- Vendas completo: regras por item do Catálogo (opções, pausar, quantidade máxima, aprovação, só retirada, encomenda, sinal),
-- pedido com desconto/cupom/encomenda/troco e escalonamento. SÓ ACRESCENTA colunas e redefine ia_pedido_criar (nova versão com 3 parâmetros a mais).
-- Para desfazer: drop das colunas novas e voltar ia_pedido_criar para a versão de 2026-12-01.

alter table public.products add column if not exists config_venda jsonb;
alter table public.pedidos add column if not exists para_quando timestamptz;
alter table public.pedidos add column if not exists desconto numeric not null default 0;
alter table public.pedidos add column if not exists cupom text;
alter table public.pedidos add column if not exists escalado_em timestamptz;
alter table public.pedidos add column if not exists atraso_avisado_em timestamptz;
alter table public.pedidos add column if not exists origem text;

drop function if exists public.ia_pedido_criar(text, uuid, uuid, uuid, text, jsonb, text, text, text, text, text, numeric);

-- p_itens: [{nome, quantidade, observacao?, opcoes?: [{grupo, escolha}], preco_fora_catalogo?}]
create or replace function public.ia_pedido_criar(
  p_secret text, p_tenant uuid, p_contact uuid, p_conversation uuid, p_tipo text, p_itens jsonb, p_descricao text,
  p_observacao text, p_entrega text, p_endereco text, p_pagamento text, p_taxa numeric default 0,
  p_para timestamptz default null, p_cupom text default null, p_origem text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare
  v_cfg jsonb; v_modo text; v_item jsonb; v_prod products%rowtype; v_norm text; v_qtd int; v_preco numeric; v_extra numeric;
  v_itens jsonb := '[]'::jsonb; v_total numeric := 0; v_num int; v_id uuid; v_status text; v_exige boolean;
  v_esgotado jsonb := '[]'::jsonb; v_fora boolean; v_cv jsonb; v_grupo jsonb; v_esc jsonb; v_op jsonb; v_achou boolean;
  v_obs text; v_ops_txt text; v_desconto numeric := 0; v_carga int; v_cap int; v_min numeric; v_cup jsonb; v_pct numeric;
  v_aprov_item boolean := false; v_gratis numeric; v_taxa numeric := coalesce(p_taxa, 0); v_so_enc boolean := false;
  v_ant int;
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
      v_extra := 0; v_ops_txt := null;
      if v_fora then
        v_preco := coalesce((v_item ->> 'preco_fora_catalogo')::numeric, 0);
        if v_preco <= 0 or v_preco > 100000 then
          return jsonb_build_object('ok', false, 'erro', 'item_nao_encontrado', 'item', v_item ->> 'nome');
        end if;
      else
        v_preco := coalesce(v_prod.preco, 0);
        if v_preco <= 0 then return jsonb_build_object('ok', false, 'erro', 'item_sem_preco', 'item', v_prod.nome); end if;
        v_cv := coalesce(v_prod.config_venda, '{}'::jsonb);
        -- Regras do item
        if nullif(v_cv ->> 'pausado_ate', '') is not null and (v_cv ->> 'pausado_ate')::timestamptz > now() then
          return jsonb_build_object('ok', false, 'erro', 'item_pausado', 'item', v_prod.nome);
        end if;
        if nullif(v_cv ->> 'qtd_max', '') is not null and v_qtd > (v_cv ->> 'qtd_max')::int then
          return jsonb_build_object('ok', false, 'erro', 'quantidade_maxima', 'item', v_prod.nome, 'maximo', (v_cv ->> 'qtd_max')::int);
        end if;
        if coalesce((v_cv ->> 'so_retirada')::boolean, false) and p_entrega = 'entrega' then
          return jsonb_build_object('ok', false, 'erro', 'item_so_retirada', 'item', v_prod.nome);
        end if;
        if coalesce((v_cv ->> 'exige_aprovacao')::boolean, false) then v_aprov_item := true; end if;
        if coalesce((v_cv ->> 'sob_encomenda')::boolean, false) then v_so_enc := true; end if;
        -- Opções (tamanho, sabor, adicionais)
        if jsonb_typeof(v_cv -> 'opcoes') = 'array' then
          for v_grupo in select * from jsonb_array_elements(v_cv -> 'opcoes') loop
            v_achou := false;
            if jsonb_typeof(v_item -> 'opcoes') = 'array' then
              for v_op in select * from jsonb_array_elements(v_item -> 'opcoes') loop
                if translate(lower(coalesce(v_op ->> 'grupo', '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
                   = translate(lower(coalesce(v_grupo ->> 'nome', '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') then
                  select e into v_esc from jsonb_array_elements(coalesce(v_grupo -> 'escolhas', '[]'::jsonb)) e
                   where translate(lower(e ->> 'nome'), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
                       = translate(lower(coalesce(v_op ->> 'escolha', '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') limit 1;
                  if v_esc is null then
                    return jsonb_build_object('ok', false, 'erro', 'opcao_invalida', 'item', v_prod.nome, 'grupo', v_grupo ->> 'nome', 'escolha', v_op ->> 'escolha');
                  end if;
                  v_achou := true;
                  v_extra := v_extra + coalesce((v_esc ->> 'preco')::numeric, 0);
                  v_ops_txt := concat_ws('; ', v_ops_txt, (v_grupo ->> 'nome') || ': ' || (v_esc ->> 'nome'));
                end if;
              end loop;
            end if;
            if not v_achou and coalesce((v_grupo ->> 'obrigatorio')::boolean, false) then
              return jsonb_build_object('ok', false, 'erro', 'opcao_obrigatoria', 'item', v_prod.nome, 'grupo', v_grupo ->> 'nome',
                                        'escolhas', (select jsonb_agg(e ->> 'nome') from jsonb_array_elements(coalesce(v_grupo -> 'escolhas', '[]'::jsonb)) e));
            end if;
          end loop;
        end if;
        if v_prod.controla_estoque and v_prod.estoque_atual < v_qtd then
          v_esgotado := v_esgotado || jsonb_build_object('item', v_prod.nome, 'disponivel', greatest(v_prod.estoque_atual, 0));
          continue;
        end if;
      end if;
      v_obs := nullif(concat_ws(' | ', v_ops_txt, nullif(trim(coalesce(v_item ->> 'observacao', '')), '')), '');
      v_itens := v_itens || jsonb_build_object('product_id', v_prod.id, 'nome', case when v_fora then trim(v_item ->> 'nome') else v_prod.nome end,
                   'qtd', v_qtd, 'preco_unit', v_preco + v_extra, 'obs', v_obs, 'fora_catalogo', v_fora);
      v_total := v_total + v_qtd * (v_preco + v_extra);
    end loop;
    if jsonb_array_length(v_esgotado) > 0 then return jsonb_build_object('ok', false, 'erro', 'item_esgotado', 'itens', v_esgotado); end if;
    if jsonb_array_length(v_itens) = 0 then return jsonb_build_object('ok', false, 'erro', 'pedido_sem_itens'); end if;

    -- Encomenda: item sob encomenda ou pedido para outro horário exigem a antecedência do negócio
    v_ant := coalesce(nullif(v_cfg #>> '{encomenda,antecedencia_horas}', '')::int, 0);
    if v_so_enc and p_para is null then return jsonb_build_object('ok', false, 'erro', 'precisa_data_encomenda', 'antecedencia_horas', v_ant); end if;
    if p_para is not null and p_para < now() + make_interval(hours => v_ant) then
      return jsonb_build_object('ok', false, 'erro', 'encomenda_antecedencia', 'antecedencia_horas', v_ant);
    end if;

    -- Pedido mínimo e frete grátis
    v_min := case when p_entrega = 'entrega' and nullif(v_cfg ->> 'pedido_minimo_entrega', '') is not null and (v_cfg ->> 'pedido_minimo_entrega')::numeric > 0
                  then (v_cfg ->> 'pedido_minimo_entrega')::numeric else coalesce(nullif(v_cfg ->> 'pedido_minimo', '')::numeric, 0) end;
    if v_min > 0 and v_total < v_min then return jsonb_build_object('ok', false, 'erro', 'abaixo_do_minimo', 'minimo', v_min, 'total', v_total); end if;
    v_gratis := coalesce(nullif(v_cfg ->> 'frete_gratis_acima', '')::numeric, 0);
    if v_gratis > 0 and v_total >= v_gratis then v_taxa := 0; end if;

    -- Cupom e desconto no Pix (somam, mas nunca passam de 100% dos itens)
    if nullif(trim(coalesce(p_cupom, '')), '') is not null then
      select c into v_cup from jsonb_array_elements(coalesce(v_cfg -> 'cupons', '[]'::jsonb)) c
       where lower(c ->> 'codigo') = lower(trim(p_cupom)) limit 1;
      if v_cup is null then return jsonb_build_object('ok', false, 'erro', 'cupom_invalido'); end if;
      v_pct := coalesce((v_cup ->> 'pct')::numeric, 0);
      v_desconto := v_desconto + round(v_total * v_pct / 100, 2);
    end if;
    if p_pagamento in ('pix_loja', 'online') and coalesce(nullif(v_cfg ->> 'desconto_pix_pct', '')::numeric, 0) > 0 then
      v_desconto := v_desconto + round(v_total * (v_cfg ->> 'desconto_pix_pct')::numeric / 100, 2);
    end if;
    v_desconto := least(v_desconto, v_total);

    if v_taxa > 0 and p_entrega = 'entrega' then
      v_itens := v_itens || jsonb_build_object('product_id', null, 'nome', 'Taxa de entrega', 'qtd', 1, 'preco_unit', v_taxa, 'fora_catalogo', true, 'taxa', true);
      v_total := v_total + v_taxa;
    end if;

    -- Capacidade: acima do limite o pedido entra, mas o robô avisa que o prazo aumentou
    v_cap := coalesce(nullif(v_cfg ->> 'capacidade_max', '')::int, 0);
    select count(*) into v_carga from pedidos where tenant_id = p_tenant and status in ('novo', 'em_preparo');
  end if;

  v_exige := (v_modo = 'ok') or p_tipo = 'orcamento' or v_aprov_item;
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
                       pagamento, pagamento_status, status, exige_aprovacao, aprovado_em, prazo_min, para_quando, desconto, cupom, origem)
  values (p_tenant, v_num, p_contact, p_conversation, p_tipo, v_itens, left(p_descricao, 1000), left(p_observacao, 500), round(v_total - v_desconto, 2),
          case when p_entrega in ('retirada', 'entrega') then p_entrega end, left(p_endereco, 300), p_pagamento,
          case when p_pagamento = 'na_entrega' then 'a_receber' else 'pendente' end,
          v_status, v_exige, case when v_status = 'em_preparo' then now() end,
          case when v_status = 'em_preparo' then nullif((v_cfg ->> 'tempo_preparo_min'), '')::int end,
          p_para, v_desconto, nullif(trim(coalesce(p_cupom, '')), ''), left(p_origem, 40))
  returning id into v_id;

  if v_status = 'em_preparo' then perform pedido_funil_venda(p_tenant, p_contact, v_num); end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'numero', v_num, 'valor', round(v_total - v_desconto, 2), 'desconto', v_desconto,
                            'status', v_status, 'itens', v_itens, 'exige_aprovacao', v_exige,
                            'sobrecarga', (v_cap > 0 and v_carga >= v_cap), 'carga', v_carga);
end; $f$;

-- Pedidos parados esperando a equipe (para o escalonamento do cron de 5 minutos) e pedidos atrasados.
create or replace function public.pedidos_parados(p_secret text)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
begin
  perform check_webhook_secret(p_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'tenant_id', p.tenant_id, 'numero', p.numero, 'status', p.status, 'minutos', floor(extract(epoch from (now() - p.criado_em)) / 60),
                                        'minutos_preparo', case when p.aprovado_em is not null then floor(extract(epoch from (now() - p.aprovado_em)) / 60) end,
                                        'prazo_min', p.prazo_min, 'escalado', p.escalado_em is not null, 'atraso_avisado', p.atraso_avisado_em is not null,
                                        'config', bs.vendas_config))
      from pedidos p join bot_settings bs on bs.tenant_id = p.tenant_id
     where p.status in ('novo', 'em_preparo') and p.criado_em > now() - interval '2 days' and bs.vendas_config is not null), '[]'::jsonb);
end; $f$;

create or replace function public.pedido_marcar(p_secret text, p_pedido uuid, p_campo text)
returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  perform check_webhook_secret(p_secret);
  if p_campo = 'escalado' then update pedidos set escalado_em = now() where id = p_pedido;
  elsif p_campo = 'atraso' then update pedidos set atraso_avisado_em = now() where id = p_pedido; end if;
end; $f$;

-- Pausa rápida de pedidos ("cozinha lotada"): o dono escolhe quanto tempo; a equipe liga e desliga na fila de Pedidos.
create or replace function public.vendas_pausar(p_minutos integer)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null then return jsonb_build_object('ok', false); end if;
  update bot_settings set vendas_config = jsonb_set(coalesce(vendas_config, '{}'::jsonb), '{pausa_ate}',
         case when p_minutos > 0 then to_jsonb(to_char(now() + make_interval(mins => least(p_minutos, 1440)), 'YYYY-MM-DD"T"HH24:MI:SSOF')) else 'null'::jsonb end)
   where tenant_id = v_t and vendas_config is not null;
  return jsonb_build_object('ok', true);
end; $f$;
grant execute on function public.vendas_pausar(integer) to authenticated;
