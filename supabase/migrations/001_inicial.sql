-- Skannio — estrutura inicial da nuvem (lojas, membros, convites, registros)

create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated;

create table public.lojas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  criado_por uuid not null default auth.uid() references auth.users(id) on delete restrict,
  criado_em timestamptz not null default now()
);

create table public.membros (
  loja_id uuid not null references public.lojas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  papel text not null default 'operador' check (papel in ('admin','operador')),
  criado_em timestamptz not null default now(),
  primary key (loja_id, user_id)
);
create index membros_user_idx on public.membros(user_id);

create table public.convites (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and position('@' in email) > 1),
  papel text not null default 'operador' check (papel in ('admin','operador')),
  criado_por uuid default auth.uid() references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  unique (loja_id, email)
);
create index convites_email_idx on public.convites(email);

create table public.registros (
  loja_id uuid not null references public.lojas(id) on delete cascade,
  colecao text not null check (length(colecao) between 1 and 40),
  chave text not null check (length(chave) between 1 and 200),
  dados jsonb not null default '{}'::jsonb,
  excluido boolean not null default false,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid() references auth.users(id) on delete set null,
  primary key (loja_id, colecao, chave)
);
create index registros_sync_idx on public.registros(loja_id, atualizado_em);
alter table public.registros replica identity full;

-- carimbo de atualização
create or replace function privado.carimbar()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  return new;
end $$;
create trigger registros_carimbo before insert or update on public.registros
  for each row execute function privado.carimbar();

-- helpers de permissão (fora da API pública)
create or replace function privado.eh_membro(l uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membros m where m.loja_id = l and m.user_id = auth.uid());
$$;
create or replace function privado.eh_admin(l uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membros m where m.loja_id = l and m.user_id = auth.uid() and m.papel = 'admin');
$$;
revoke all on function privado.eh_membro(uuid), privado.eh_admin(uuid), privado.carimbar() from public, anon;
grant execute on function privado.eh_membro(uuid), privado.eh_admin(uuid) to authenticated;

-- RPCs
create or replace function public.criar_loja(p_nome text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  insert into public.lojas(nome, criado_por) values (trim(p_nome), auth.uid()) returning id into v;
  insert into public.membros(loja_id, user_id, email, papel)
    values (v, auth.uid(), lower(auth.jwt() ->> 'email'), 'admin');
  return v;
end $$;

create or replace function public.aceitar_convites()
returns integer language plpgsql security definer set search_path = '' as $$
declare e text := lower(auth.jwt() ->> 'email'); n integer;
begin
  if auth.uid() is null or e is null then return 0; end if;
  insert into public.membros(loja_id, user_id, email, papel)
    select c.loja_id, auth.uid(), e, c.papel from public.convites c where c.email = e
    on conflict (loja_id, user_id) do nothing;
  get diagnostics n = row_count;
  delete from public.convites c where c.email = e;
  return n;
end $$;
revoke all on function public.criar_loja(text), public.aceitar_convites() from public, anon;
grant execute on function public.criar_loja(text), public.aceitar_convites() to authenticated;

-- RLS
alter table public.lojas enable row level security;
alter table public.membros enable row level security;
alter table public.convites enable row level security;
alter table public.registros enable row level security;

create policy lojas_ler on public.lojas for select to authenticated
  using ((select privado.eh_membro(id)));
create policy lojas_editar on public.lojas for update to authenticated
  using ((select privado.eh_admin(id))) with check ((select privado.eh_admin(id)));
create policy lojas_apagar on public.lojas for delete to authenticated
  using ((select privado.eh_admin(id)));

create policy membros_ler on public.membros for select to authenticated
  using ((select privado.eh_membro(loja_id)));
create policy membros_editar on public.membros for update to authenticated
  using ((select privado.eh_admin(loja_id))) with check ((select privado.eh_admin(loja_id)));
create policy membros_remover on public.membros for delete to authenticated
  using ((select privado.eh_admin(loja_id)) or user_id = (select auth.uid()));

create policy convites_ler on public.convites for select to authenticated
  using ((select privado.eh_admin(loja_id)));
create policy convites_criar on public.convites for insert to authenticated
  with check ((select privado.eh_admin(loja_id)));
create policy convites_apagar on public.convites for delete to authenticated
  using ((select privado.eh_admin(loja_id)));

create policy registros_ler on public.registros for select to authenticated
  using ((select privado.eh_membro(loja_id)));
create policy registros_inserir on public.registros for insert to authenticated
  with check ((select privado.eh_membro(loja_id)));
create policy registros_atualizar on public.registros for update to authenticated
  using ((select privado.eh_membro(loja_id))) with check ((select privado.eh_membro(loja_id)));

revoke all on public.lojas, public.membros, public.convites, public.registros from anon;

-- tempo real
alter publication supabase_realtime add table public.registros;
