-- Nome do funil escolhido pelo dono (vazio = nome padrão "Funil de clientes"). Só adiciona uma coluna.
alter table public.tenants add column if not exists funil_nome text check (funil_nome is null or char_length(funil_nome) between 1 and 60);

-- O app só atualiza colunas liberadas (grant por coluna).
grant update (funil_nome) on public.tenants to authenticated;
