-- Fotos e vídeos que o robô envia (produtos/serviços e apresentação da empresa).
-- Os arquivos ficam no Storage (bucket "midias"); o banco guarda só uma linha pequena por arquivo.
-- Limites por negócio: 50 fotos (até 1 MB; o app comprime antes) e 3 vídeos (até 16 MB, limite do WhatsApp),
-- 100 MB no total. Cada produto/serviço: 1 foto e 1 vídeo. Empresa: até 6 fotos.
-- Reverter: drop function ia_midias(text,uuid); drop table midia_config; drop table midias cascade; drop function midias_validar();
--           drop function midias_cabe_no_limite(); remover as 3 políticas midias_obj_* e o bucket "midias".
begin;

-- Público para o WhatsApp baixar pelo link. Os nomes são aleatórios e não há listagem para quem é de fora.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('midias', 'midias', true, 16777216, array['image/jpeg', 'video/mp4'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.midias (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null default public.current_tenant_id() references public.tenants(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade, -- vazio = apresentação da empresa
  tipo       text not null check (tipo in ('foto', 'video')),
  path       text not null unique,
  legenda    text check (char_length(legenda) <= 200),
  tamanho    integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists midias_tenant_idx on public.midias (tenant_id, product_id);

-- Tamanho, tipo e quantidade são conferidos aqui, a partir do arquivo realmente guardado (não do navegador).
create or replace function public.midias_validar()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  v_tamanho bigint;
  v_mime text;
  v_qtd int;
  v_total bigint;
begin
  perform pg_advisory_xact_lock(hashtext('midias:' || new.tenant_id::text));

  if new.path !~ ('^' || new.tenant_id::text || '/[0-9a-f-]{36}\.(jpg|mp4)$') then
    raise exception 'midia_caminho_invalido';
  end if;

  select (o.metadata->>'size')::bigint, o.metadata->>'mimetype' into v_tamanho, v_mime
  from storage.objects o where o.bucket_id = 'midias' and o.name = new.path;
  if v_tamanho is null then raise exception 'midia_arquivo_ausente'; end if;

  if (new.tipo = 'foto' and (v_mime <> 'image/jpeg' or v_tamanho > 1048576))
     or (new.tipo = 'video' and (v_mime <> 'video/mp4' or v_tamanho > 16777216)) then
    raise exception 'midia_formato_ou_tamanho';
  end if;

  if new.product_id is not null and not exists (
    select 1 from products p where p.id = new.product_id and p.tenant_id = new.tenant_id) then
    raise exception 'midia_item_invalido';
  end if;

  select count(*) into v_qtd from midias m
  where m.tenant_id = new.tenant_id and m.product_id is not distinct from new.product_id and m.tipo = new.tipo;
  if v_qtd >= (case when new.product_id is not null then 1 when new.tipo = 'foto' then 6 else 3 end) then
    raise exception 'midia_limite_item';
  end if;

  select count(*) into v_qtd from midias m where m.tenant_id = new.tenant_id and m.tipo = new.tipo;
  if v_qtd >= (case new.tipo when 'foto' then 50 else 3 end) then raise exception 'midia_limite_quantidade'; end if;

  select coalesce(sum(m.tamanho), 0) into v_total from midias m where m.tenant_id = new.tenant_id;
  if v_total + v_tamanho > 104857600 then raise exception 'midia_limite_total'; end if;

  new.tamanho := v_tamanho;
  return new;
end;
$function$;
revoke all on function public.midias_validar() from public, anon, authenticated;

drop trigger if exists midias_validar_tg on public.midias;
create trigger midias_validar_tg before insert on public.midias
  for each row execute function public.midias_validar();

alter table public.midias enable row level security;
revoke all on public.midias from anon, authenticated;
grant select, insert, delete on public.midias to authenticated;
grant update (legenda) on public.midias to authenticated;

create policy midias_select on public.midias for select to authenticated
  using (tenant_id = (select public.current_tenant_id()));
create policy midias_insert_owner on public.midias for insert to authenticated
  with check (tenant_id = (select public.current_tenant_id()) and (select public.current_app_role()) = 'dono');
create policy midias_update_owner on public.midias for update to authenticated
  using (tenant_id = (select public.current_tenant_id()) and (select public.current_app_role()) = 'dono')
  with check (tenant_id = (select public.current_tenant_id()));
create policy midias_delete_owner on public.midias for delete to authenticated
  using (tenant_id = (select public.current_tenant_id()) and (select public.current_app_role()) = 'dono');

-- Trava também no armazenamento: arquivo solto (sem registro) não pode furar o limite do negócio.
create or replace function public.midias_cabe_no_limite()
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select coalesce(sum((o.metadata->>'size')::bigint), 0) < 104857600
  from storage.objects o
  where o.bucket_id = 'midias' and (storage.foldername(o.name))[1] = public.current_tenant_id()::text;
$function$;
revoke all on function public.midias_cabe_no_limite() from public, anon;
grant execute on function public.midias_cabe_no_limite() to authenticated;

create policy midias_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'midias'
    and (storage.foldername(name))[1] = (select public.current_tenant_id())::text
    and (select public.current_app_role()) = 'dono'
    and public.midias_cabe_no_limite());
create policy midias_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'midias' and (storage.foldername(name))[1] = (select public.current_tenant_id())::text);
create policy midias_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'midias'
    and (storage.foldername(name))[1] = (select public.current_tenant_id())::text
    and (select public.current_app_role()) = 'dono');

-- Quando o robô envia foto/vídeo (o dono liga e desliga na tela). Sem linha = padrão do app.
create table if not exists public.midia_config (
  tenant_id  uuid primary key default public.current_tenant_id() references public.tenants(id) on delete cascade,
  regras     jsonb not null check (jsonb_typeof(regras) = 'object' and pg_column_size(regras) < 2000),
  updated_at timestamptz not null default now()
);
alter table public.midia_config enable row level security;
revoke all on public.midia_config from anon, authenticated;
grant select, insert, update on public.midia_config to authenticated;
create policy midia_config_select on public.midia_config for select to authenticated
  using (tenant_id = (select public.current_tenant_id()));
create policy midia_config_insert on public.midia_config for insert to authenticated
  with check (tenant_id = (select public.current_tenant_id()) and (select public.current_app_role()) = 'dono');
create policy midia_config_update on public.midia_config for update to authenticated
  using (tenant_id = (select public.current_tenant_id()) and (select public.current_app_role()) = 'dono')
  with check (tenant_id = (select public.current_tenant_id()));

-- O robô lê o que pode enviar e as regras (protegido pelo segredo do webhook, como as outras funções ia_*).
create or replace function public.ia_midias(p_secret text, p_tenant_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v jsonb;
begin
  perform check_webhook_secret(p_secret);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'tipo', m.tipo, 'path', m.path, 'legenda', m.legenda,
           'product_id', m.product_id, 'nome', p.nome, 'preco', p.preco)
         order by m.product_id nulls first, m.created_at), '[]'::jsonb) into v
  from midias m
  left join products p on p.id = m.product_id
  where m.tenant_id = p_tenant_id and (m.product_id is null or p.ativo);
  return jsonb_build_object('arquivos', v,
    'regras', (select c.regras from midia_config c where c.tenant_id = p_tenant_id));
end;
$function$;
revoke all on function public.ia_midias(text, uuid) from public;
grant execute on function public.ia_midias(text, uuid) to anon, authenticated;

commit;
