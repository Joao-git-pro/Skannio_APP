-- Skannio — conexão direta com a Magalu (mg). Só amplia a lista aceita; independe da 005.
alter table public.conexoes drop constraint conexoes_conector_check;
alter table public.conexoes add constraint conexoes_conector_check check (conector in ('bling', 'tiny', 'ml', 'sp', 'mg', 'nv', 'woo'));
