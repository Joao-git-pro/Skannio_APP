-- Skannio — conexões diretas por API (Bling, Tiny, Mercado Livre)
-- As chaves ficam em privado.conexoes_segredos: só a função "conectores" (service role) lê e grava.
-- O app vê apenas o estado da conexão em public.conexoes.

create table public.conexoes (
  loja_id uuid not null references public.lojas(id) on delete cascade,
  conector text not null check (conector in ('bling','tiny','ml')),
  status text not null default 'pendente' check (status in ('pendente','conectado','erro')),
  conta text,
  opcoes jsonb not null default '{}'::jsonb,
  tem_chaves boolean not null default false,
  ultima_sync timestamptz,
  erro text,
  atualizado_em timestamptz not null default now(),
  primary key (loja_id, conector)
);

alter table public.conexoes enable row level security;
create policy conexoes_ler on public.conexoes for select to authenticated
  using (privado.eh_membro(loja_id));
-- sem insert/update/delete pelo app: só a função grava
revoke insert, update, delete on public.conexoes from anon, authenticated;
revoke all on public.conexoes from anon;

create table privado.conexoes_segredos (
  loja_id uuid not null references public.lojas(id) on delete cascade,
  conector text not null,
  segredos jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (loja_id, conector)
);
revoke all on privado.conexoes_segredos from public, anon, authenticated;

create table privado.oauth_estados (
  estado text primary key,
  loja_id uuid not null references public.lojas(id) on delete cascade,
  conector text not null,
  user_id uuid not null,
  voltar text,
  criado_em timestamptz not null default now()
);
revoke all on privado.oauth_estados from public, anon, authenticated;

-- Acesso da função (service role) às tabelas privadas, via RPC.
-- O schema privado não fica exposto na API; estas funções só podem ser chamadas pela service role.
create or replace function public.cx_segredo_ler(p_loja uuid, p_conector text)
returns jsonb language sql security definer set search_path = '' as $$
  select coalesce((select segredos from privado.conexoes_segredos where loja_id = p_loja and conector = p_conector), '{}'::jsonb)
$$;
create or replace function public.cx_segredo_gravar(p_loja uuid, p_conector text, p_segredos jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into privado.conexoes_segredos (loja_id, conector, segredos, atualizado_em)
  values (p_loja, p_conector, p_segredos, now())
  on conflict (loja_id, conector) do update set segredos = excluded.segredos, atualizado_em = now()
$$;
create or replace function public.cx_segredo_apagar(p_loja uuid, p_conector text)
returns void language sql security definer set search_path = '' as $$
  delete from privado.conexoes_segredos where loja_id = p_loja and conector = p_conector
$$;
create or replace function public.cx_estado_criar(p_estado text, p_loja uuid, p_conector text, p_user uuid, p_voltar text)
returns void language sql security definer set search_path = '' as $$
  delete from privado.oauth_estados where criado_em < now() - interval '1 hour';
  insert into privado.oauth_estados (estado, loja_id, conector, user_id, voltar) values (p_estado, p_loja, p_conector, p_user, p_voltar)
$$;
create or replace function public.cx_estado_usar(p_estado text)
returns jsonb language sql security definer set search_path = '' as $$
  delete from privado.oauth_estados where estado = p_estado and criado_em > now() - interval '30 minutes'
  returning jsonb_build_object('loja_id', loja_id, 'conector', conector, 'user_id', user_id, 'voltar', voltar)
$$;
revoke execute on function public.cx_segredo_ler(uuid,text), public.cx_segredo_gravar(uuid,text,jsonb), public.cx_segredo_apagar(uuid,text),
  public.cx_estado_criar(text,uuid,text,uuid,text), public.cx_estado_usar(text) from public, anon, authenticated;
grant execute on function public.cx_segredo_ler(uuid,text), public.cx_segredo_gravar(uuid,text,jsonb), public.cx_segredo_apagar(uuid,text),
  public.cx_estado_criar(text,uuid,text,uuid,text), public.cx_estado_usar(text) to service_role;
