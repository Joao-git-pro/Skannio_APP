-- Skannio — novos canais com conexão direta: Shopee (sp), Nuvemshop (nv) e WooCommerce (woo).
-- Só amplia a lista aceita. As conexões que já existem não mudam.
alter table public.conexoes drop constraint conexoes_conector_check;
alter table public.conexoes add constraint conexoes_conector_check check (conector in ('bling', 'tiny', 'ml', 'sp', 'nv', 'woo'));
