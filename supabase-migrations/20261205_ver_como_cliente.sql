-- APLICADA 05/12/2026 (junto com a Edge Function ver-como e o commit 12f4d38).
-- "Ver como cliente" (painel admin): o admin da plataforma abre a conta de um cliente e vê
-- exatamente as telas dele, SEM conseguir gravar nada.
--
-- Como funciona:
--  * Cada cliente ganha, no primeiro uso, um login escondido "Suporte ivva" (users.somente_leitura = true,
--    papel dono). Quem cria é a Edge Function "ver-como", que só atende admin da plataforma e devolve um
--    link de entrada de uso único. O app troca a sessão do admin por essa e, ao sair, devolve a do admin.
--  * Login somente leitura: toda requisição à API do banco roda em transação READ ONLY
--    (pgrst.db_pre_request), o Storage recusa enviar/apagar e o app recusa POST (middleware).
--  * Ele não aparece na equipe do cliente e ninguém consegue alterá-lo pelo app.
--  * Cada entrada fica em ver_como_log.
--
-- (Primeira tentativa, trocando o negócio do próprio admin, foi descartada: chaves estrangeiras
--  compostas (id, tenant_id) em campanhas etc. não deixam o usuário mudar de negócio.)
--
-- Reverter: alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';
--   recriar users_select / users_manage_owner / guarda_admin_plataforma e as 8 políticas de storage
--   sem "somente_leitura"; apagar os usuários somente_leitura (auth e public) e a coluna.

alter table public.users add column if not exists somente_leitura boolean not null default false;

-- Pelo app ninguém liga/desliga esse campo (nem admin de plataforma, nem dono): só a Edge Function.
create or replace function public.guarda_admin_plataforma()
returns trigger language plpgsql set search_path to 'public' as $function$
begin
  if current_user in ('authenticated','anon')
     and ((tg_op = 'INSERT' and coalesce(new.is_platform_admin, false))
       or (tg_op = 'UPDATE' and new.is_platform_admin is distinct from old.is_platform_admin)) then
    raise exception 'campo_protegido: is_platform_admin';
  end if;
  if current_user in ('authenticated','anon')
     and ((tg_op = 'INSERT' and new.somente_leitura)
       or (tg_op = 'UPDATE' and new.somente_leitura is distinct from old.somente_leitura)) then
    raise exception 'campo_protegido: somente_leitura';
  end if;
  return new;
end $function$;

create table if not exists public.ver_como_log (
  id         bigserial primary key,
  admin_id   uuid not null,
  tenant_id  uuid not null,
  criado_em  timestamptz not null default now()
);
alter table public.ver_como_log enable row level security;
drop policy if exists ver_como_log_select on public.ver_como_log;
create policy ver_como_log_select on public.ver_como_log for select to authenticated
  using (exists (select 1 from public.users u where u.id = auth.uid() and u.is_platform_admin));

-- O login atual é o "Suporte ivva" somente leitura?
create or replace function public.somente_leitura()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select somente_leitura from users where id = auth.uid()), false);
$$;
grant execute on function public.somente_leitura() to authenticated, anon;

-- Roda antes de cada requisição da API do banco. SEM "set search_path" de propósito:
-- um SET na função desfaria o "set transaction read only" ao sair dela.
create or replace function public.ver_como_pre_request()
returns void language plpgsql as $$
begin
  if public.somente_leitura() then
    set transaction read only;
  end if;
end $$;
grant execute on function public.ver_como_pre_request() to authenticated, anon;

-- Id do login de suporte de um cliente no auth (para a Edge Function, que usa a chave de serviço).
create or replace function public.ver_como_auth_id(p_email text)
returns uuid language sql stable security definer set search_path to 'public' as $$
  select id from auth.users where lower(email) = lower(p_email);
$$;
revoke all on function public.ver_como_auth_id(text) from public, anon, authenticated;
grant execute on function public.ver_como_auth_id(text) to service_role;

-- Equipe: o suporte não aparece para o cliente e o dono do cliente não consegue mexer nele.
drop policy if exists users_select on public.users;
create policy users_select on public.users for select to public
  using (tenant_id = (select public.current_tenant_id()) and (id = auth.uid() or not somente_leitura));
drop policy if exists users_manage_owner on public.users;
create policy users_manage_owner on public.users for all to public
  using (tenant_id = (select public.current_tenant_id()) and (select public.current_app_role()) = 'dono' and not somente_leitura);

-- Storage: o somente leitura não envia nem apaga arquivo (o Storage não passa pelo pre_request).
alter policy atendimento_obj_insert on storage.objects with check ((bucket_id = 'atendimento') and ((storage.foldername(name))[1] = ((select public.current_tenant_id()))::text) and public.atendimento_cabe_no_limite() and not public.somente_leitura());
alter policy estudio_obj_tenant_insert on storage.objects with check ((bucket_id = 'estudio') and ((storage.foldername(name))[1] = (public.current_tenant_id())::text) and ((storage.foldername(name))[3] = 'enviados') and not public.somente_leitura());
alter policy kb_files_tenant_delete on storage.objects using ((bucket_id = 'base-conhecimento') and ((storage.foldername(name))[1] = (public.current_tenant_id())::text) and public.pode('robo') and not public.somente_leitura());
alter policy kb_files_tenant_insert on storage.objects with check ((bucket_id = 'base-conhecimento') and ((storage.foldername(name))[1] = (public.current_tenant_id())::text) and public.pode('robo') and not public.somente_leitura());
alter policy midias_obj_delete on storage.objects using ((bucket_id = 'midias') and ((storage.foldername(name))[1] = ((select public.current_tenant_id()))::text) and ((select public.current_app_role()) = 'dono') and not public.somente_leitura());
alter policy midias_obj_equipe_del on storage.objects using ((bucket_id = 'midias') and ((storage.foldername(name))[1] = (public.current_tenant_id())::text) and (public.pode('robo') or public.pode('produtos')) and not public.somente_leitura());
alter policy midias_obj_equipe_ins on storage.objects with check ((bucket_id = 'midias') and ((storage.foldername(name))[1] = (public.current_tenant_id())::text) and (public.pode('robo') or public.pode('produtos')) and public.midias_cabe_no_limite() and not public.somente_leitura());
alter policy midias_obj_insert on storage.objects with check ((bucket_id = 'midias') and ((storage.foldername(name))[1] = ((select public.current_tenant_id()))::text) and ((select public.current_app_role()) = 'dono') and public.midias_cabe_no_limite() and not public.somente_leitura());

-- Liga o "somente leitura" na API do banco.
alter role authenticator set pgrst.db_pre_request to 'public.ver_como_pre_request';
notify pgrst, 'reload config';
