-- Anexos enviados pela equipe na Caixa de atendimento (foto, vídeo e documento).
-- O arquivo fica num bucket PRIVADO ("atendimento"); a mensagem guarda só o caminho e o nome.
-- Limites: 16 MB por arquivo e 200 MB por negócio.
-- Reverter: alter table messages drop column anexo; drop policy atendimento_obj_insert on storage.objects;
--           drop policy atendimento_obj_select on storage.objects; drop function atendimento_cabe_no_limite();
--           e apagar o bucket "atendimento".
begin;

alter table public.messages add column if not exists anexo jsonb
  check (anexo is null or (jsonb_typeof(anexo) = 'object' and pg_column_size(anexo) < 2000));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('atendimento', 'atendimento', false, 16777216, array[
  'image/jpeg', 'image/png', 'video/mp4', 'application/pdf', 'text/plain',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.atendimento_cabe_no_limite()
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select coalesce(sum((o.metadata->>'size')::bigint), 0) < 209715200
  from storage.objects o
  where o.bucket_id = 'atendimento' and (storage.foldername(o.name))[1] = public.current_tenant_id()::text;
$function$;
revoke all on function public.atendimento_cabe_no_limite() from public, anon;
grant execute on function public.atendimento_cabe_no_limite() to authenticated;

-- Quem atende (dono ou profissional) envia e vê só os arquivos do próprio negócio. Ninguém de fora lista.
drop policy if exists atendimento_obj_insert on storage.objects;
create policy atendimento_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'atendimento'
    and (storage.foldername(name))[1] = (select public.current_tenant_id())::text
    and public.atendimento_cabe_no_limite());
drop policy if exists atendimento_obj_select on storage.objects;
create policy atendimento_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'atendimento' and (storage.foldername(name))[1] = (select public.current_tenant_id())::text);

commit;
