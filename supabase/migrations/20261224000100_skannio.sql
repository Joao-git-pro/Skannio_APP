-- Skannio: contas de loja e sincronização entre aparelhos.
-- O navegador nunca lê nem grava as tabelas direto: tudo passa pelas funções abaixo,
-- que conferem de qual loja a pessoa é e o que o perfil dela pode mudar.

create schema if not exists private;

create table public.lojas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 2 and 60),
  codigo text not null unique check (codigo ~ '^[a-z0-9-]{3,30}$'),
  epoca integer not null default 1,   -- muda quando a loja é zerada
  rev bigint not null default 0,      -- numera cada mudança, em ordem
  criado timestamptz not null default now()
);

create table public.membros (
  user_id uuid primary key references auth.users (id) on delete cascade,
  loja_id uuid not null references public.lojas (id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 2 and 40),
  login text not null,
  perfil text not null check (perfil in ('admin', 'escritorio', 'galpao')),
  criado timestamptz not null default now(),
  unique (loja_id, login)
);

create table public.registros (
  loja_id uuid not null references public.lojas (id) on delete cascade,
  tipo text not null check (tipo in ('pedido', 'produto', 'venda', 'mov', 'devolucao', 'dia', 'config')),
  id text not null check (length(id) between 1 and 400),
  dados jsonb not null default '{}',
  rev bigint not null,
  apagado boolean not null default false,
  por uuid,
  em timestamptz not null default now(),
  primary key (loja_id, tipo, id)
);
create unique index registros_rev on public.registros (loja_id, rev);

alter table public.lojas enable row level security;
alter table public.membros enable row level security;
alter table public.registros enable row level security;
revoke all on public.lojas, public.membros, public.registros from anon, authenticated;

create function private.minha_loja() returns uuid
language sql stable security definer set search_path = ''
as $$ select loja_id from public.membros where user_id = (select auth.uid()) $$;
revoke all on function private.minha_loja() from public;
grant usage on schema private to authenticated;
grant execute on function private.minha_loja() to authenticated;

-- Quem pode fazer o quê. Devolve só os campos que o perfil pode mudar; null recusa a mudança.
create function private.permitido(p_perfil text, p_tipo text, p_op text, p_dados jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare campos text[];
begin
  if p_tipo in ('mov', 'dia') and p_op <> 'novo' then return null; end if;
  if p_tipo = 'venda' and p_op = 'muda' then return null; end if;
  if p_tipo = 'config' and p_op <> 'muda' then return null; end if;
  if p_perfil = 'admin' then return p_dados; end if;
  if p_tipo in ('mov', 'venda') then return p_dados; end if;
  if p_op = 'apaga' then return null; end if;
  if p_perfil = 'escritorio' then
    if p_tipo = 'pedido' then return p_dados; end if;
    if p_tipo = 'config' then campos := array['loja']; end if;
  elsif p_perfil = 'galpao' then
    if p_tipo = 'devolucao' or (p_tipo = 'produto' and p_op = 'novo') then return p_dados; end if;
    if p_tipo = 'pedido' and p_op = 'muda' then campos := array['etapa', 't1', 't2', 'op1', 'op2', 'ec', 'bx', 'bn']; end if;
    if p_tipo = 'config' then campos := array['messages']; end if;
  end if;
  if campos is null then return null; end if;
  return (select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each(p_dados) e(k, v) where k = any (campos));
end $$;

create function public.criar_loja(p_loja text, p_nome text) returns void
language plpgsql security definer set search_path = ''
as $$
declare u uuid := (select auth.uid()); base text; cod text; nova uuid; n int := 0;
begin
  if u is null then raise exception 'sem_login'; end if;
  if exists (select 1 from public.membros where user_id = u) then raise exception 'ja_tem_loja'; end if;
  base := lower(translate(btrim(p_loja), 'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇç', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCc'));
  base := left(btrim(regexp_replace(base, '[^a-z0-9]+', '-', 'g'), '-'), 24);
  if length(base) < 3 then base := 'loja-' || base; end if;
  base := btrim(base, '-');
  cod := base;
  while exists (select 1 from public.lojas where codigo = cod) loop
    n := n + 1; if n > 20 then raise exception 'codigo_indisponivel'; end if;
    cod := base || '-' || (100 + floor(random() * 900))::int;
  end loop;
  insert into public.lojas (nome, codigo, rev) values (btrim(p_loja), cod, 1) returning id into nova;
  insert into public.membros (user_id, loja_id, nome, login, perfil)
    values (u, nova, btrim(p_nome), coalesce((select email from auth.users where id = u), u::text), 'admin');
  insert into public.registros (loja_id, tipo, id, dados, rev, por) values (nova, 'config', '1', '{}', 1, u);
end $$;

create function public.minha_conta() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('uid', m.user_id, 'loja', l.id, 'lojaNome', l.nome, 'codigo', l.codigo, 'nome', m.nome, 'login', m.login, 'perfil', m.perfil)
  from public.membros m join public.lojas l on l.id = m.loja_id where m.user_id = (select auth.uid())
$$;

create function public.lista_equipe() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.user_id, 'nome', o.nome, 'login', o.login, 'perfil', o.perfil) order by o.criado), '[]')
  from public.membros m join public.membros o on o.loja_id = m.loja_id
  where m.user_id = (select auth.uid()) and m.perfil = 'admin'
$$;

-- Recebe as mudanças de um aparelho e devolve o que mudou desde a última vez.
-- p_mud: [{t: tipo, i: id, op: novo | muda | apaga, d: campos}]
create function public.sincroniza(p_epoca integer, p_desde bigint, p_mud jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  u uuid := (select auth.uid()); eu public.membros; lj public.lojas; r bigint; r0 bigint;
  m jsonb; t text; i text; op text; d jsonb; atual public.registros; tem boolean;
  forca jsonb := '[]'; arq text[]; k text; saida jsonb; cursor_ bigint; mais boolean;
begin
  select * into eu from public.membros where user_id = u;
  if not found then raise exception 'sem_loja'; end if;
  if jsonb_typeof(p_mud) <> 'array' or jsonb_array_length(p_mud) > 500 then raise exception 'lote_invalido'; end if;

  if jsonb_array_length(p_mud) > 0 then
    -- A trava da loja põe os aparelhos em fila: a numeração sai sempre em ordem.
    select * into lj from public.lojas where id = eu.loja_id for update;
  else
    select * into lj from public.lojas where id = eu.loja_id;
  end if;
  if lj.epoca <> p_epoca then return jsonb_build_object('epoca', lj.epoca, 'reset', true); end if;
  r := lj.rev; r0 := r;

  for m in select value from jsonb_array_elements(p_mud) loop
    t := m ->> 't'; i := m ->> 'i'; op := m ->> 'op'; d := coalesce(m -> 'd', '{}');
    forca := forca || jsonb_build_array(jsonb_build_array(t, i));
    if t is null or i is null or op is null or op not in ('novo', 'muda', 'apaga') or t not in ('pedido', 'produto', 'venda', 'mov', 'devolucao', 'dia', 'config')
       or length(i) not between 1 and 400 or jsonb_typeof(d) <> 'object' or octet_length(d::text) > 2000000 then continue; end if;
    d := private.permitido(eu.perfil, t, op, d);
    if d is null then continue; end if;

    select * into atual from public.registros where loja_id = lj.id and tipo = t and id = i;
    tem := found;

    if op = 'novo' then
      if tem then continue; end if;
      if t = 'mov' then
        if eu.perfil <> 'admin' then d := d - 'h'; end if;
        if coalesce(d ->> 'qtd', '') !~ '^-?\d{1,7}$' then continue; end if;
        -- O saldo é sempre a soma dos movimentos, feita aqui. "h" marca histórico já somado.
        if coalesce(d ->> 'h', '') <> '1' then
          update public.registros set dados = jsonb_set(dados, '{saldo}', to_jsonb((dados ->> 'saldo')::bigint + (d ->> 'qtd')::bigint)), rev = r + 1, por = u, em = now()
            where loja_id = lj.id and tipo = 'produto' and id = d ->> 'sku' and not apagado;
          if found then r := r + 1; end if;
        end if;
      elsif t = 'produto' then
        d := (d - 'si') || jsonb_build_object('saldo', case when eu.perfil = 'admin' and d ->> 'si' ~ '^-?\d{1,9}$' then (d ->> 'si')::bigint else 0 end);
      elsif t = 'dia' then
        if eu.perfil <> 'admin' or jsonb_typeof(d -> 'orders') is distinct from 'array' then continue; end if;
        -- Dois aparelhos podem fechar o mesmo dia: cada pedido só sai uma vez.
        d := jsonb_set(d, '{orders}', (select coalesce(jsonb_agg(o order by n), '[]') from jsonb_array_elements(d -> 'orders') with ordinality x(o, n)
          where not exists (select 1 from public.registros g where g.loja_id = lj.id and g.tipo = 'pedido' and g.id = o ->> 'id' and g.apagado)));
        if jsonb_array_length(d -> 'orders') = 0 then continue; end if;
        select array_agg(o ->> 'id') into arq from (select jsonb_array_elements(d -> 'orders') o
          union all select jsonb_array_elements(case when jsonb_typeof(d -> 'cancelados') = 'array' then d -> 'cancelados' else '[]' end)) x;
        for k in select id from public.registros where loja_id = lj.id and tipo = 'pedido' and id = any (arq) and not apagado loop
          r := r + 1;
          update public.registros set apagado = true, dados = '{}', rev = r, por = u, em = now() where loja_id = lj.id and tipo = 'pedido' and id = k;
        end loop;
        -- Pedidos fechados antes de chegar aqui também ficam marcados, para não voltarem por outro aparelho.
        for k in select distinct a from unnest(arq) a where a is not null and length(a) between 1 and 400
          and not exists (select 1 from public.registros g where g.loja_id = lj.id and g.tipo = 'pedido' and g.id = a) loop
          r := r + 1;
          insert into public.registros (loja_id, tipo, id, rev, apagado, por) values (lj.id, 'pedido', k, r, true, u);
        end loop;
      end if;
      r := r + 1;
      insert into public.registros (loja_id, tipo, id, dados, rev, por) values (lj.id, t, i, d, r, u);
    elsif not tem or atual.apagado then
      continue;
    elsif op = 'muda' then
      if t = 'produto' then d := d - 'saldo' - 'si'; end if;
      r := r + 1;
      update public.registros set dados = dados || d, rev = r, por = u, em = now() where loja_id = lj.id and tipo = t and id = i;
    else
      r := r + 1;
      update public.registros set apagado = true, dados = '{}', rev = r, por = u, em = now() where loja_id = lj.id and tipo = t and id = i;
    end if;
  end loop;

  if r > r0 then
    update public.lojas set rev = r where id = lj.id;
    begin
      perform realtime.send(jsonb_build_object('rev', r), 'mudou', 'loja:' || lj.id, true);
    exception when others then null; -- o aviso é só um atalho; os aparelhos também consultam de tempos em tempos
    end;
  end if;

  with pag as (
    select g.tipo, g.id, g.dados, g.apagado, g.rev, sum(octet_length(g.dados::text) + 60) over (order by g.rev) as soma
    from (select * from public.registros where loja_id = lj.id and rev > p_desde and rev <= r order by rev limit 1000) g
  ), cabe as (select * from pag where soma <= 1500000 or rev = (select min(rev) from pag))
  select coalesce(jsonb_agg(jsonb_build_object('t', tipo, 'i', id, 'd', dados, 'x', apagado) order by rev) filter (where eu.perfil <> 'galpao' or tipo <> 'venda'), '[]'), max(rev)
    into saida, cursor_ from cabe;
  mais := cursor_ is not null and exists (select 1 from public.registros where loja_id = lj.id and rev > cursor_ and rev <= r);

  -- Situação oficial de tudo que o aparelho enviou, inclusive o que foi recusado.
  -- Venda e movimento aceitos não precisam voltar.
  saida := saida || (select coalesce(jsonb_agg(jsonb_build_object('t', f.t, 'i', f.i, 'd', coalesce(g.dados, '{}'), 'x', g.id is null or g.apagado)), '[]')
    from (select distinct x ->> 0 t, x ->> 1 i from jsonb_array_elements(forca) x) f
    left join public.registros g on g.loja_id = lj.id and g.tipo = f.t and g.id = f.i
    where g.id is null or g.apagado or f.t not in ('venda', 'mov', 'dia'));

  return jsonb_build_object('epoca', lj.epoca, 'rev', case when mais then cursor_ else r end, 'mais', mais, 'regs', saida);
end $$;

-- Apaga pedidos, estoque, vendas e devoluções da loja em todos os aparelhos. Os dias fechados ficam.
create function public.zera_loja() returns void
language plpgsql security definer set search_path = ''
as $$
declare lj uuid;
begin
  select loja_id into lj from public.membros where user_id = (select auth.uid()) and perfil = 'admin';
  if lj is null then raise exception 'sem_permissao'; end if;
  update public.lojas set epoca = epoca + 1 where id = lj;
  delete from public.registros where loja_id = lj and tipo not in ('dia', 'config');
  begin perform realtime.send('{}'::jsonb, 'mudou', 'loja:' || lj, true); exception when others then null; end;
end $$;

revoke all on function public.criar_loja(text, text), public.minha_conta(), public.lista_equipe(), public.sincroniza(integer, bigint, jsonb), public.zera_loja() from public, anon;
grant execute on function public.criar_loja(text, text), public.minha_conta(), public.lista_equipe(), public.sincroniza(integer, bigint, jsonb), public.zera_loja() to authenticated;
revoke all on function private.permitido(text, text, text, jsonb) from public;

-- Aviso de mudança: só a equipe da loja escuta o canal dela.
create policy "equipe escuta a loja" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) = 'loja:' || (select private.minha_loja())::text);

-- Fotos das devoluções, em pastas por loja.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('fotos', 'fotos', false, 2097152, array['image/jpeg']);
create policy "equipe ve fotos da loja" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select private.minha_loja())::text);
create policy "equipe envia fotos da loja" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select private.minha_loja())::text);
