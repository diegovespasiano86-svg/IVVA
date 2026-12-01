-- Campanhas: filtros ajustáveis por cliente, combinar/excluir públicos, trava de frequência,
-- mais perfis prontos e revisão de destinatários. Vale para TODOS os negócios (funções globais).
-- Aditiva e compatível: campanhas antigas continuam valendo (chaves novas são opcionais).
-- Para desfazer: aplicar 2026-12-02_campanhas_filtros_ROLLBACK.sql.

-- ---------------------------------------------------------------------------
-- 1. Validação do formato da audiência (CHECK)
-- ---------------------------------------------------------------------------
create or replace function public.campaign_ids_ok(j jsonb)
returns boolean language sql immutable set search_path to 'public' as $$
  select coalesce(
    jsonb_typeof(j) = 'array'
    and jsonb_array_length(j) between 1 and 50
    and not exists (
      select 1 from jsonb_array_elements(j) e
       where jsonb_typeof(e) <> 'string'
          or (e #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
    false);
$$;

create or replace function public.campaign_audiencia_valida(a jsonb)
returns boolean
language plpgsql
immutable
set search_path to 'public'
as $$
declare
  k text;
  t text;
begin
  if a is null or jsonb_typeof(a) <> 'object' then return false; end if;

  for k in select jsonb_object_keys(a) loop
    if k not in ('tipo','ids','segmento','dias','aniv','valor_min','servico','combinar',
                 'excluir_listas','excluir_etiquetas','e_listas','e_etiquetas','funil','freq_dias') then
      return false;
    end if;
  end loop;

  t := a->>'tipo';
  if t = 'todos' then
    if a ? 'ids' or a ? 'segmento' then return false; end if;
  elsif t = 'segmento' then
    if a ? 'ids' then return false; end if;
    if coalesce(a->>'segmento', '') not in ('inativos_60d','novos_30d','aniversariantes_mes',
                                            'sem_horario','primeira_visita','valiosos','por_servico') then
      return false;
    end if;
    if a->>'segmento' = 'por_servico' and not (a ? 'servico') then return false; end if;
  elsif t in ('lista','etiqueta') then
    if a ? 'segmento' then return false; end if;
    if not public.campaign_ids_ok(a->'ids') then return false; end if;
  else
    return false;
  end if;

  if a ? 'dias' and not (jsonb_typeof(a->'dias') = 'number' and (a->>'dias') ~ '^[0-9]{1,3}$'
                         and (a->>'dias')::int between 1 and 730) then return false; end if;
  if a ? 'freq_dias' and not (jsonb_typeof(a->'freq_dias') = 'number' and (a->>'freq_dias') ~ '^[0-9]{1,2}$'
                              and (a->>'freq_dias')::int between 0 and 90) then return false; end if;
  if a ? 'aniv' and coalesce(a->>'aniv', '') not in ('mes','proximo_mes','semana') then return false; end if;
  if a ? 'combinar' and coalesce(a->>'combinar', '') not in ('qualquer','todas') then return false; end if;
  if a ? 'valor_min' and not (jsonb_typeof(a->'valor_min') = 'number'
                              and (a->>'valor_min') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$') then return false; end if;
  if a ? 'servico' and not (jsonb_typeof(a->'servico') = 'string'
                            and char_length(btrim(a->>'servico')) between 1 and 80) then return false; end if;
  if a ? 'funil' and not (jsonb_typeof(a->'funil') = 'array' and jsonb_array_length(a->'funil') between 1 and 12
                          and not exists (select 1 from jsonb_array_elements(a->'funil') e
                                           where jsonb_typeof(e) <> 'string'
                                              or char_length(e #>> '{}') not between 1 and 40)) then return false; end if;

  foreach k in array array['excluir_listas','excluir_etiquetas','e_listas','e_etiquetas'] loop
    if a ? k and not public.campaign_ids_ok(a->k) then return false; end if;
  end loop;

  return true;
end;
$$;

revoke all on function public.campaign_ids_ok(jsonb) from public, anon, authenticated;
grant execute on function public.campaign_ids_ok(jsonb) to authenticated, service_role;
revoke all on function public.campaign_audiencia_valida(jsonb) from public, anon, authenticated;
grant execute on function public.campaign_audiencia_valida(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Preparar: resolve o público com os filtros novos
-- ---------------------------------------------------------------------------
create or replace function public.campanha_preparar(p_campaign_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_tenant uuid;
  c        public.campaigns%rowtype;
  v_tipo   text;
  v_seg    text;
  v_ids    uuid[];
  v_dias   int;
  v_aniv   text;
  v_valor  numeric;
  v_serv   text;
  v_todas  boolean;
  v_freq   int;
  v_excl_l uuid[];
  v_excl_e uuid[];
  v_e_l    uuid[];
  v_e_e    uuid[];
  v_funil  text[];
  v_total  int;
  v_sem_aceite int;
  v_invalido   int;
  v_duplicado  int;
  v_recente    int;
  v_status text;
begin
  v_tenant := current_tenant_id();
  if v_tenant is null or not pode('campanhas') then
    raise exception 'not allowed';
  end if;

  select * into c from campaigns
   where id = p_campaign_id and tenant_id = v_tenant
   for update;
  if not found then
    raise exception 'campanha não encontrada';
  end if;
  if c.status not in ('rascunho','agendada') then
    raise exception 'campanha não pode ser preparada no status %', c.status;
  end if;

  v_tipo  := c.audiencia->>'tipo';
  v_seg   := c.audiencia->>'segmento';
  v_dias  := nullif(c.audiencia->>'dias', '')::int;
  v_aniv  := coalesce(c.audiencia->>'aniv', 'mes');
  v_valor := coalesce(nullif(c.audiencia->>'valor_min', '')::numeric, 500);
  v_serv  := nullif(btrim(coalesce(c.audiencia->>'servico', '')), '');
  v_todas := coalesce(c.audiencia->>'combinar', 'qualquer') = 'todas';
  v_freq  := coalesce(nullif(c.audiencia->>'freq_dias', '')::int, 7);

  select coalesce(array_agg(distinct x::uuid), '{}') into v_ids        from jsonb_array_elements_text(c.audiencia->'ids') x;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_excl_l     from jsonb_array_elements_text(c.audiencia->'excluir_listas') x;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_excl_e     from jsonb_array_elements_text(c.audiencia->'excluir_etiquetas') x;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_e_l        from jsonb_array_elements_text(c.audiencia->'e_listas') x;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_e_e        from jsonb_array_elements_text(c.audiencia->'e_etiquetas') x;
  select array_agg(x) into v_funil from jsonb_array_elements_text(c.audiencia->'funil') x;

  -- Toda lista e etiqueta citada precisa ser deste negócio.
  if (select count(*) from contact_lists where tenant_id = v_tenant and id = any(v_excl_l || v_e_l || case when v_tipo = 'lista' then v_ids else '{}' end))
     <> cardinality(array(select distinct u from unnest(v_excl_l || v_e_l || case when v_tipo = 'lista' then v_ids else '{}'::uuid[] end) u)) then
    raise exception 'audiência contém lista inválida';
  end if;
  if (select count(*) from labels where tenant_id = v_tenant and id = any(v_excl_e || v_e_e || case when v_tipo = 'etiqueta' then v_ids else '{}' end))
     <> cardinality(array(select distinct u from unnest(v_excl_e || v_e_e || case when v_tipo = 'etiqueta' then v_ids else '{}'::uuid[] end) u)) then
    raise exception 'audiência contém etiqueta inválida';
  end if;

  delete from campaign_recipients where campaign_id = c.id;

  with alvo as (
    select ct.id, ct.nome, ct.telefone, ct.aceita_mensagem_automatica, ct.created_at
      from contacts ct
     where ct.tenant_id = v_tenant
       -- critério principal
       and (
         v_tipo = 'todos'
         or (v_tipo = 'lista' and (
               case when v_todas
                    then (select count(distinct m.list_id) from contact_list_members m
                           where m.tenant_id = v_tenant and m.contact_id = ct.id and m.list_id = any(v_ids)) = cardinality(v_ids)
                    else exists (select 1 from contact_list_members m
                                  where m.tenant_id = v_tenant and m.contact_id = ct.id and m.list_id = any(v_ids))
               end))
         or (v_tipo = 'etiqueta' and (
               case when v_todas
                    then (select count(distinct cl.label_id) from contact_labels cl
                           where cl.tenant_id = v_tenant and cl.contact_id = ct.id and cl.label_id = any(v_ids)) = cardinality(v_ids)
                    else exists (select 1 from contact_labels cl
                                  where cl.tenant_id = v_tenant and cl.contact_id = ct.id and cl.label_id = any(v_ids))
               end))
         or (v_tipo = 'segmento' and v_seg = 'novos_30d'
               and ct.created_at >= now() - make_interval(days => coalesce(v_dias, 30)))
         or (v_tipo = 'segmento' and v_seg = 'aniversariantes_mes'
               and ct.data_nascimento is not null
               and case v_aniv
                     when 'semana' then to_char(ct.data_nascimento, 'MMDD') in (
                            select to_char((now() at time zone 'America/Sao_Paulo')::date + g, 'MMDD') from generate_series(0, 6) g)
                     when 'proximo_mes' then extract(month from ct.data_nascimento)
                            = extract(month from ((now() at time zone 'America/Sao_Paulo') + interval '1 month'))
                     else extract(month from ct.data_nascimento)
                            = extract(month from (now() at time zone 'America/Sao_Paulo'))
                   end)
         or (v_tipo = 'segmento' and v_seg = 'inativos_60d'
               and (exists (select 1 from appointments a
                             where a.tenant_id = v_tenant and a.contact_id = ct.id and a.status = 'concluido')
                    or exists (select 1 from payments p
                                where p.tenant_id = v_tenant and p.contact_id = ct.id))
               and not exists (select 1 from appointments a
                                where a.tenant_id = v_tenant and a.contact_id = ct.id
                                  and a.status = 'concluido'
                                  and a.data_hora >= now() - make_interval(days => coalesce(v_dias, 60)))
               and not exists (select 1 from payments p
                                where p.tenant_id = v_tenant and p.contact_id = ct.id
                                  and p.created_at >= now() - make_interval(days => coalesce(v_dias, 60)))
               -- quem já tem horário marcado no futuro não é "inativo"
               and not exists (select 1 from appointments a
                                where a.tenant_id = v_tenant and a.contact_id = ct.id
                                  and a.status = 'agendado' and a.data_hora >= now()))
         -- nunca teve horário nem pagamento (pediu informação e não marcou)
         or (v_tipo = 'segmento' and v_seg = 'sem_horario'
               and ct.created_at <= now() - make_interval(days => coalesce(v_dias, 2))
               and not exists (select 1 from appointments a
                                where a.tenant_id = v_tenant and a.contact_id = ct.id and a.status <> 'cancelado')
               and not exists (select 1 from payments p
                                where p.tenant_id = v_tenant and p.contact_id = ct.id))
         -- veio uma vez só e não voltou
         or (v_tipo = 'segmento' and v_seg = 'primeira_visita'
               and (select count(*) from appointments a
                     where a.tenant_id = v_tenant and a.contact_id = ct.id and a.status = 'concluido') = 1
               and not exists (select 1 from appointments a
                                where a.tenant_id = v_tenant and a.contact_id = ct.id and a.status = 'concluido'
                                  and a.data_hora >= now() - make_interval(days => coalesce(v_dias, 30)))
               and not exists (select 1 from appointments a
                                where a.tenant_id = v_tenant and a.contact_id = ct.id
                                  and a.status = 'agendado' and a.data_hora >= now()))
         -- quem mais gastou
         or (v_tipo = 'segmento' and v_seg = 'valiosos'
               and (select coalesce(sum(p.valor_total), 0) from payments p
                     where p.tenant_id = v_tenant and p.contact_id = ct.id) >= v_valor)
         -- quem já fez um serviço específico
         or (v_tipo = 'segmento' and v_seg = 'por_servico' and v_serv is not null
               and exists (select 1 from appointments a
                            where a.tenant_id = v_tenant and a.contact_id = ct.id and a.status = 'concluido'
                              and position(lower(v_serv) in lower(coalesce(a.servico, ''))) > 0))
       )
       -- "e também": precisa estar nestas listas/etiquetas (qualquer uma)
       and (cardinality(v_e_l) = 0 or exists (select 1 from contact_list_members m
                                               where m.tenant_id = v_tenant and m.contact_id = ct.id and m.list_id = any(v_e_l)))
       and (cardinality(v_e_e) = 0 or exists (select 1 from contact_labels cl
                                               where cl.tenant_id = v_tenant and cl.contact_id = ct.id and cl.label_id = any(v_e_e)))
       -- "menos": quem está nestas listas/etiquetas fica de fora
       and (cardinality(v_excl_l) = 0 or not exists (select 1 from contact_list_members m
                                                      where m.tenant_id = v_tenant and m.contact_id = ct.id and m.list_id = any(v_excl_l)))
       and (cardinality(v_excl_e) = 0 or not exists (select 1 from contact_labels cl
                                                      where cl.tenant_id = v_tenant and cl.contact_id = ct.id and cl.label_id = any(v_excl_e)))
       -- etapa do funil (quando escolhida)
       and (v_funil is null or ct.status_funil = any(v_funil))
  ),
  norm as (
    select a.*,
           regexp_replace(coalesce(a.telefone, ''), '\D', '', 'g') as dig
      from alvo a
  ),
  base as (
    select n.*,
           case when length(n.dig) in (10, 11) then '55' || n.dig else n.dig end as tel,
           case
             when not n.aceita_mensagem_automatica then 'sem_aceite'
             when n.dig !~ '^[0-9]{10,13}$'        then 'telefone_invalido'
             -- trava de frequência: já recebeu outra campanha há pouco tempo
             when v_freq > 0 and exists (
                    select 1 from campaign_recipients r
                     where r.tenant_id = v_tenant and r.contact_id = n.id
                       and r.campaign_id <> c.id and r.status = 'enviado'
                       and r.enviado_em >= now() - make_interval(days => v_freq))
                                                    then 'enviada_recentemente'
             else null
           end as motivo
      from norm n
  ),
  classif as (
    select b.*,
           case
             when b.motivo is null
                  and row_number() over (partition by (b.motivo is null), b.tel
                                         order by b.created_at, b.id) > 1
               then 'telefone_duplicado'
             else b.motivo
           end as motivo_final
      from base b
  )
  insert into campaign_recipients (campaign_id, tenant_id, contact_id, nome, telefone, status, erro)
  select c.id, v_tenant, k.id, k.nome,
         case when k.motivo_final = 'telefone_invalido' then coalesce(nullif(k.dig, ''), '-') else k.tel end,
         case when k.motivo_final is null then 'pendente' else 'ignorado' end,
         k.motivo_final
    from classif k;

  select count(*) filter (where status = 'pendente'),
         count(*) filter (where erro = 'sem_aceite'),
         count(*) filter (where erro = 'telefone_invalido'),
         count(*) filter (where erro = 'telefone_duplicado'),
         count(*) filter (where erro = 'enviada_recentemente')
    into v_total, v_sem_aceite, v_invalido, v_duplicado, v_recente
    from campaign_recipients where campaign_id = c.id;

  v_status := case when c.status = 'agendada' and v_total = 0 then 'rascunho' else c.status end;

  -- O público pode ter mudado desde a última confirmação: o dono precisa confirmar de novo.
  update campaigns
     set total = v_total,
         ignorados = v_sem_aceite + v_invalido + v_duplicado + v_recente,
         enviados = 0,
         falhas = 0,
         status = v_status,
         consentimento_confirmado_em = null,
         consentimento_por = null
   where id = c.id;

  return jsonb_build_object(
    'total', v_total,
    'ignorados_sem_aceite', v_sem_aceite,
    'ignorados_telefone_invalido', v_invalido,
    'ignorados_duplicados', v_duplicado,
    'ignorados_recentes', v_recente,
    'status', v_status
  );
end;
$$;

revoke all on function public.campanha_preparar(uuid) from public, anon;
grant execute on function public.campanha_preparar(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Revisão: tirar (ou devolver) um cliente da lista antes de enviar
-- ---------------------------------------------------------------------------
create or replace function public.campanha_ajustar_destinatario(p_campaign_id uuid, p_recipient_id uuid, p_remover boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_tenant uuid;
  c        public.campaigns%rowtype;
  r        public.campaign_recipients%rowtype;
begin
  v_tenant := current_tenant_id();
  if v_tenant is null or not pode('campanhas') then
    raise exception 'not allowed';
  end if;

  select * into c from campaigns where id = p_campaign_id and tenant_id = v_tenant for update;
  if not found then
    raise exception 'campanha não encontrada';
  end if;
  if c.status not in ('rascunho','agendada') then
    raise exception 'só é possível ajustar a lista antes do envio começar';
  end if;

  select * into r from campaign_recipients
   where id = p_recipient_id and campaign_id = c.id and tenant_id = v_tenant for update;
  if not found then
    raise exception 'destinatário não encontrado';
  end if;

  if p_remover then
    if r.status <> 'pendente' then
      raise exception 'este cliente já está fora da lista';
    end if;
    update campaign_recipients set status = 'ignorado', erro = 'removido_pelo_dono' where id = r.id;
    update campaigns set total = greatest(total - 1, 0), ignorados = ignorados + 1 where id = c.id;
  else
    if not (r.status = 'ignorado' and r.erro = 'removido_pelo_dono') then
      raise exception 'só dá para devolver quem foi tirado por você';
    end if;
    update campaign_recipients set status = 'pendente', erro = null where id = r.id;
    update campaigns set total = total + 1, ignorados = greatest(ignorados - 1, 0) where id = c.id;
  end if;

  select total, ignorados into c.total, c.ignorados from campaigns where id = c.id;
  return jsonb_build_object('total', c.total, 'ignorados', c.ignorados);
end;
$$;

revoke all on function public.campanha_ajustar_destinatario(uuid, uuid, boolean) from public, anon;
grant execute on function public.campanha_ajustar_destinatario(uuid, uuid, boolean) to authenticated, service_role;
