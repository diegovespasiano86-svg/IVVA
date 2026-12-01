-- Desfaz 2026-12-02_campanhas_filtros.sql (volta validação e preparar ao formato antigo).
-- Campanhas que já usem chaves novas na audiência devem ser apagadas/cancelas antes (o CHECK antigo as recusaria).
drop function if exists public.campanha_ajustar_destinatario(uuid, uuid, boolean);

create or replace function public.campaign_audiencia_valida(a jsonb)
returns boolean language sql immutable set search_path to 'public' as $$
  select coalesce(
    case
      when a is null or jsonb_typeof(a) <> 'object' then false
      when not (select coalesce(bool_and(k in ('tipo','ids','segmento')), false) from jsonb_object_keys(a) k) then false
      when (a->>'tipo') = 'todos' then not (a ? 'ids') and not (a ? 'segmento')
      when (a->>'tipo') = 'segmento' then
        not (a ? 'ids') and coalesce((a->>'segmento') in ('inativos_60d','novos_30d','aniversariantes_mes'), false)
      when (a->>'tipo') in ('lista','etiqueta') then
        case
          when a ? 'segmento' then false
          when jsonb_typeof(a->'ids') is distinct from 'array' then false
          when jsonb_array_length(a->'ids') not between 1 and 50 then false
          else not exists (select 1 from jsonb_array_elements(a->'ids') e
             where jsonb_typeof(e) <> 'string'
                or (e #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
        end
      else false
    end, false);
$$;

create or replace function public.campanha_preparar(p_campaign_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare
  v_tenant uuid; c public.campaigns%rowtype; v_tipo text; v_seg text; v_ids uuid[];
  v_total int; v_sem_aceite int; v_invalido int; v_duplicado int; v_status text;
begin
  v_tenant := current_tenant_id();
  if v_tenant is null or not pode('campanhas') then raise exception 'not allowed'; end if;
  select * into c from campaigns where id = p_campaign_id and tenant_id = v_tenant for update;
  if not found then raise exception 'campanha não encontrada'; end if;
  if c.status not in ('rascunho','agendada') then raise exception 'campanha não pode ser preparada no status %', c.status; end if;
  v_tipo := c.audiencia->>'tipo'; v_seg := c.audiencia->>'segmento';
  if v_tipo in ('lista','etiqueta') then
    select array_agg(distinct x::uuid) into v_ids from jsonb_array_elements_text(c.audiencia->'ids') x;
    if v_tipo = 'lista' and (select count(*) from contact_lists where tenant_id = v_tenant and id = any(v_ids)) <> cardinality(v_ids) then
      raise exception 'audiência contém lista inválida'; end if;
    if v_tipo = 'etiqueta' and (select count(*) from labels where tenant_id = v_tenant and id = any(v_ids)) <> cardinality(v_ids) then
      raise exception 'audiência contém etiqueta inválida'; end if;
  end if;
  delete from campaign_recipients where campaign_id = c.id;
  with alvo as (
    select ct.id, ct.nome, ct.telefone, ct.aceita_mensagem_automatica, ct.created_at from contacts ct
     where ct.tenant_id = v_tenant and (
         v_tipo = 'todos'
         or (v_tipo = 'lista' and exists (select 1 from contact_list_members m where m.tenant_id = v_tenant and m.contact_id = ct.id and m.list_id = any(v_ids)))
         or (v_tipo = 'etiqueta' and exists (select 1 from contact_labels cl where cl.tenant_id = v_tenant and cl.contact_id = ct.id and cl.label_id = any(v_ids)))
         or (v_tipo = 'segmento' and v_seg = 'novos_30d' and ct.created_at >= now() - interval '30 days')
         or (v_tipo = 'segmento' and v_seg = 'aniversariantes_mes' and ct.data_nascimento is not null
               and extract(month from ct.data_nascimento) = extract(month from (now() at time zone 'America/Sao_Paulo')))
         or (v_tipo = 'segmento' and v_seg = 'inativos_60d'
               and (exists (select 1 from appointments a where a.tenant_id = v_tenant and a.contact_id = ct.id and a.status = 'concluido')
                    or exists (select 1 from payments p where p.tenant_id = v_tenant and p.contact_id = ct.id))
               and not exists (select 1 from appointments a where a.tenant_id = v_tenant and a.contact_id = ct.id and a.status = 'concluido' and a.data_hora >= now() - interval '60 days')
               and not exists (select 1 from payments p where p.tenant_id = v_tenant and p.contact_id = ct.id and p.created_at >= now() - interval '60 days')
               and not exists (select 1 from appointments a where a.tenant_id = v_tenant and a.contact_id = ct.id and a.status = 'agendado' and a.data_hora >= now()))
     )
  ),
  norm as (select a.*, regexp_replace(coalesce(a.telefone, ''), '\D', '', 'g') as dig from alvo a),
  base as (
    select n.*, case when length(n.dig) in (10, 11) then '55' || n.dig else n.dig end as tel,
           case when not n.aceita_mensagem_automatica then 'sem_aceite' when n.dig !~ '^[0-9]{10,13}$' then 'telefone_invalido' else null end as motivo
      from norm n),
  classif as (
    select b.*, case when b.motivo is null and row_number() over (partition by (b.motivo is null), b.tel order by b.created_at, b.id) > 1
                     then 'telefone_duplicado' else b.motivo end as motivo_final from base b)
  insert into campaign_recipients (campaign_id, tenant_id, contact_id, nome, telefone, status, erro)
  select c.id, v_tenant, k.id, k.nome,
         case when k.motivo_final = 'telefone_invalido' then coalesce(nullif(k.dig, ''), '-') else k.tel end,
         case when k.motivo_final is null then 'pendente' else 'ignorado' end, k.motivo_final from classif k;
  select count(*) filter (where status = 'pendente'), count(*) filter (where erro = 'sem_aceite'),
         count(*) filter (where erro = 'telefone_invalido'), count(*) filter (where erro = 'telefone_duplicado')
    into v_total, v_sem_aceite, v_invalido, v_duplicado from campaign_recipients where campaign_id = c.id;
  v_status := case when c.status = 'agendada' and v_total = 0 then 'rascunho' else c.status end;
  update campaigns set total = v_total, ignorados = v_sem_aceite + v_invalido + v_duplicado, enviados = 0, falhas = 0,
         status = v_status, consentimento_confirmado_em = null, consentimento_por = null where id = c.id;
  return jsonb_build_object('total', v_total, 'ignorados_sem_aceite', v_sem_aceite, 'ignorados_telefone_invalido', v_invalido,
                            'ignorados_duplicados', v_duplicado, 'status', v_status);
end;
$fn$;
