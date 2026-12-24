-- Skannio: sincronização por movimentos, perfis da equipe e fotos na nuvem.
-- Só acrescenta: a versão publicada antes desta continua usando public.registros.
-- As tabelas novas ficam em "privado", fora da API. O navegador só fala com as funções
-- abaixo, que conferem de qual loja a pessoa é e o que o perfil dela pode mudar.

alter table public.membros add column nome text check (length(btrim(nome)) between 2 and 40);
alter table public.membros add column login text;
alter table public.membros drop constraint membros_papel_check;
alter table public.membros add constraint membros_papel_check check (papel in ('admin', 'operador', 'escritorio', 'galpao'));
create unique index membros_login on public.membros (loja_id, login);

-- Os perfis novos não leem nem gravam a tabela antiga.
create function privado.usa_registros(l uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.membros m where m.loja_id = l and m.user_id = (select auth.uid()) and m.papel in ('admin', 'operador')) $$;
revoke all on function privado.usa_registros(uuid) from public;
grant execute on function privado.usa_registros(uuid) to authenticated;
alter policy registros_ler on public.registros using ((select privado.usa_registros(loja_id)));
alter policy registros_inserir on public.registros with check ((select privado.usa_registros(loja_id)));
alter policy registros_atualizar on public.registros using ((select privado.usa_registros(loja_id))) with check ((select privado.usa_registros(loja_id)));

create table privado.loja_sinc (
  loja_id uuid primary key references public.lojas (id) on delete cascade,
  codigo text not null unique check (codigo ~ '^[a-z0-9-]{3,30}$'),
  epoca integer not null default 1,   -- muda quando a loja é zerada
  rev bigint not null default 1       -- numera cada mudança, em ordem
);
create table privado.sinc (
  loja_id uuid not null references public.lojas (id) on delete cascade,
  tipo text not null,
  id text not null check (length(id) between 1 and 400),
  dados jsonb not null default '{}',
  rev bigint not null,
  apagado boolean not null default false,
  por uuid,
  em timestamptz not null default now(),
  primary key (loja_id, tipo, id)
);
create unique index sinc_rev on privado.sinc (loja_id, rev);
alter table privado.loja_sinc enable row level security;
alter table privado.sinc enable row level security;
revoke all on privado.loja_sinc, privado.sinc from public, anon, authenticated;

-- Toda loja ganha um código, usado pela equipe para entrar.
create function privado.prepara_loja() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare base text; cod text; n int := 0;
begin
  base := lower(translate(new.nome, 'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇç', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCc'));
  base := btrim(left(btrim(regexp_replace(base, '[^a-z0-9]+', '-', 'g'), '-'), 24), '-');
  if length(base) < 3 then base := btrim('loja-' || base, '-'); end if;
  cod := base;
  while exists (select 1 from privado.loja_sinc where codigo = cod) loop
    n := n + 1; if n > 20 then raise exception 'codigo_indisponivel'; end if;
    cod := base || '-' || (100 + floor(random() * 9900))::int;
  end loop;
  insert into privado.loja_sinc (loja_id, codigo) values (new.id, cod);
  insert into privado.sinc (loja_id, tipo, id, rev, por) values (new.id, 'config', '1', 1, new.criado_por);
  return new;
end $$;
revoke all on function privado.prepara_loja() from public;
create trigger lojas_prepara after insert on public.lojas for each row execute function privado.prepara_loja();

-- Loja ativa da pessoa: a que ela administra, ou a primeira em que entrou.
create function privado.eu() returns table (loja_id uuid, perfil text, nome text, login text)
language sql stable security definer set search_path = ''
as $$
  select m.loja_id, case m.papel when 'operador' then 'galpao' else m.papel end,
    coalesce(m.nome, initcap(split_part(coalesce(m.email, 'Pessoa'), '@', 1))), coalesce(m.login, m.email, '')
  from public.membros m where m.user_id = (select auth.uid())
  order by m.papel = 'admin' desc, m.criado_em, m.loja_id limit 1
$$;
create function privado.minha_loja() returns uuid
language sql stable security definer set search_path = ''
as $$ select loja_id from privado.eu() $$;
revoke all on function privado.eu(), privado.minha_loja() from public;
grant execute on function privado.minha_loja() to authenticated;

-- O que cada perfil recebe. Galpão não vê vendas nem dinheiro; contas são só do administrador.
create function privado.visivel(p_perfil text, p_tipo text) returns boolean
language sql immutable set search_path = ''
as $$ select case p_perfil when 'admin' then true when 'escritorio' then p_tipo not in ('conta', 'caixa', 'lanc')
  else p_tipo not in ('venda', 'conta', 'compra', 'fornecedor', 'cliente', 'orcamento', 'venda_ped', 'caixa', 'lanc') end $$;
revoke all on function privado.visivel(text, text) from public;

create function privado.permitido(p_perfil text, p_tipo text, p_op text, p_id text, p_dados jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare campos text[];
begin
  if p_tipo in ('mov', 'dia', 'log', 'transf') and p_op <> 'novo' then return null; end if;
  if p_tipo = 'venda' and p_op = 'muda' then return null; end if;
  if p_tipo = 'config' and p_op <> 'muda' then return null; end if;
  if p_perfil = 'admin' then return p_dados; end if;
  if p_tipo in ('mov', 'log', 'transf') then return p_dados; end if;
  -- Galpão só mexe na venda que nasce da conferência do pedido.
  if p_tipo = 'venda' then return case when p_perfil = 'escritorio' or p_id like 'E%' then p_dados end; end if;
  if p_perfil = 'escritorio' then
    if p_tipo in ('pedido', 'compra', 'fornecedor') then return p_dados; end if; -- apagar pedido: só antes de imprimir (ver sincroniza)
    if p_op = 'apaga' then return null; end if;
    if p_tipo in ('cliente', 'orcamento', 'venda_ped') then return p_dados; end if;
    if p_tipo = 'conta' and p_op = 'novo' then return p_dados; end if;
    if p_tipo = 'produto' and p_op = 'muda' then campos := array['custo', 'forn']; end if;
    if p_tipo = 'config' then campos := array['loja', 'maps', 'cobertura']; end if;
  elsif p_perfil = 'galpao' then
    if p_op = 'apaga' then return null; end if;
    if p_tipo = 'devolucao' or (p_tipo = 'produto' and p_op = 'novo') then return p_dados; end if;
    if p_tipo = 'pedido' and p_op = 'muda' then campos := array['etapa', 't1', 't2', 'op1', 'op2', 'ec', 'bx', 'bn', 'saida', 'sep', 'seps', 'sepTs', 'sepBy', 'etq', 'etqn', 'eo']; end if;
    if p_tipo = 'config' then campos := array['messages']; end if;
  end if;
  if campos is null then return null; end if;
  return (select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each(p_dados) e(k, v) where k = any (campos));
end $$;
revoke all on function privado.permitido(text, text, text, text, jsonb) from public;

create function public.abrir_loja(p_loja text, p_nome text) returns void
language plpgsql security definer set search_path = ''
as $$
declare u uuid := (select auth.uid()); em text; nova uuid;
begin
  if u is null then raise exception 'sem_login'; end if;
  perform 1 from auth.users where id = u for update;
  select lower(email) into em from auth.users where id = u;
  -- Acesso criado pelo administrador para a equipe não abre loja própria.
  if em like '%@equipe.skannio.invalid' then raise exception 'sem_permissao'; end if;
  if exists (select 1 from public.membros where user_id = u) then raise exception 'ja_tem_loja'; end if;
  if length(btrim(p_loja)) not between 2 and 60 or length(btrim(p_nome)) not between 2 and 40 then raise exception 'nome_invalido'; end if;
  insert into public.lojas (nome, criado_por) values (btrim(p_loja), u) returning id into nova;
  insert into public.membros (loja_id, user_id, email, papel, nome, login) values (nova, u, em, 'admin', btrim(p_nome), coalesce(em, u::text));
end $$;

create function public.minha_conta() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('uid', (select auth.uid()), 'loja', l.id, 'lojaNome', l.nome, 'codigo', s.codigo, 'nome', e.nome, 'login', e.login, 'perfil', e.perfil,
    'vazia', not exists (select 1 from privado.sinc g where g.loja_id = l.id and g.tipo <> 'config'))
  from privado.eu() e join public.lojas l on l.id = e.loja_id join privado.loja_sinc s on s.loja_id = l.id
$$;

create function public.lista_equipe() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.user_id, 'nome', coalesce(o.nome, initcap(split_part(coalesce(o.email, 'Pessoa'), '@', 1))), 'login', coalesce(o.login, o.email, ''),
    'perfil', case o.papel when 'operador' then 'galpao' else o.papel end) order by o.criado_em), '[]')
  from privado.eu() e join public.membros o on o.loja_id = e.loja_id where e.perfil = 'admin'
$$;

-- Recebe as mudanças de um aparelho e devolve o que mudou desde a última vez.
-- p_mud: [{t: tipo, i: id, op: novo | muda | apaga, d: campos}]
create function public.sincroniza(p_epoca integer, p_desde bigint, p_mud jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  u uuid := (select auth.uid()); eu record; pf text; lj privado.loja_sinc; r bigint; r0 bigint;
  m jsonb; t text; i text; op text; d jsonb; atual privado.sinc; tem boolean;
  tipos constant text[] := array['pedido', 'produto', 'venda', 'mov', 'devolucao', 'dia', 'config', 'fornecedor', 'compra', 'conta', 'log',
    'cliente', 'orcamento', 'venda_ped', 'caixa', 'lanc', 'transf'];
  forca jsonb := '[]'; arq text[]; k text; saida jsonb; cursor_ bigint; mais boolean;
begin
  select * into eu from privado.eu();
  if eu.loja_id is null then raise exception 'sem_loja'; end if;
  pf := eu.perfil;
  if jsonb_typeof(p_mud) <> 'array' or jsonb_array_length(p_mud) > 500 then raise exception 'lote_invalido'; end if;

  if jsonb_array_length(p_mud) > 0 then
    -- A trava da loja põe os aparelhos em fila: a numeração sai sempre em ordem.
    select * into lj from privado.loja_sinc where loja_id = eu.loja_id for update;
  else
    select * into lj from privado.loja_sinc where loja_id = eu.loja_id;
  end if;
  if lj.epoca <> p_epoca then return jsonb_build_object('epoca', lj.epoca, 'reset', true); end if;
  r := lj.rev; r0 := r;

  for m in select value from jsonb_array_elements(p_mud) loop
    t := m ->> 't'; i := m ->> 'i'; op := m ->> 'op'; d := coalesce(m -> 'd', '{}');
    forca := forca || jsonb_build_array(jsonb_build_array(t, i));
    if t is null or i is null or op is null or op not in ('novo', 'muda', 'apaga') or t <> all (tipos)
       or length(i) not between 1 and 400 or jsonb_typeof(d) <> 'object' or octet_length(d::text) > 2000000 then continue; end if;
    d := privado.permitido(pf, t, op, i, d);
    if d is null then continue; end if;

    select * into atual from privado.sinc where loja_id = lj.loja_id and tipo = t and id = i;
    tem := found;

    if op = 'novo' then
      -- Só volta o que alguém apagou de propósito. Pedido que saiu num dia fechado não volta.
      if tem and not (atual.apagado and coalesce(atual.dados ->> 'livre', '') = 'true' and t in ('pedido', 'produto', 'devolucao', 'fornecedor', 'compra', 'conta', 'cliente', 'orcamento', 'venda_ped', 'caixa', 'lanc')) then continue; end if;
      if t = 'mov' then
        if pf <> 'admin' then d := d - 'h'; end if;
        if coalesce(d ->> 'qtd', '') !~ '^-?\d{1,7}$' then continue; end if;
        -- O saldo é sempre a soma dos movimentos, feita aqui. "h" marca histórico já somado.
        if coalesce(d ->> 'h', '') <> '1' then
          update privado.sinc set dados = jsonb_set(dados, '{saldo}', to_jsonb((dados ->> 'saldo')::bigint + (d ->> 'qtd')::bigint)), rev = r + 1, por = u, em = now()
            where loja_id = lj.loja_id and tipo = 'produto' and id = d ->> 'sku' and not apagado;
          if found then r := r + 1; end if;
        end if;
      elsif t = 'produto' then
        d := (d - 'si') || jsonb_build_object('saldo', case when pf = 'admin' and d ->> 'si' ~ '^-?\d{1,9}$' then (d ->> 'si')::bigint else 0 end);
      elsif t = 'dia' then
        if pf <> 'admin' or jsonb_typeof(d -> 'orders') is distinct from 'array' then continue; end if;
        -- Dois aparelhos podem fechar o mesmo dia: cada pedido só sai uma vez.
        d := jsonb_set(d, '{orders}', (select coalesce(jsonb_agg(o order by n), '[]') from jsonb_array_elements(d -> 'orders') with ordinality x(o, n)
          where not exists (select 1 from privado.sinc g where g.loja_id = lj.loja_id and g.tipo = 'pedido' and g.id = o ->> 'id' and g.apagado)));
        if jsonb_array_length(d -> 'orders') = 0 then continue; end if;
        select array_agg(o ->> 'id') into arq from (select jsonb_array_elements(d -> 'orders') o
          union all select jsonb_array_elements(case when jsonb_typeof(d -> 'cancelados') = 'array' then d -> 'cancelados' else '[]' end)) x;
        for k in select id from privado.sinc where loja_id = lj.loja_id and tipo = 'pedido' and id = any (arq) and not apagado loop
          r := r + 1;
          update privado.sinc set apagado = true, dados = '{}', rev = r, por = u, em = now() where loja_id = lj.loja_id and tipo = 'pedido' and id = k;
        end loop;
        -- Pedidos fechados antes de chegar aqui também ficam marcados, para não voltarem por outro aparelho.
        for k in select distinct a from unnest(arq) a where a is not null and length(a) between 1 and 400
          and not exists (select 1 from privado.sinc g where g.loja_id = lj.loja_id and g.tipo = 'pedido' and g.id = a) loop
          r := r + 1;
          insert into privado.sinc (loja_id, tipo, id, rev, apagado, por) values (lj.loja_id, 'pedido', k, r, true, u);
        end loop;
      end if;
      r := r + 1;
      insert into privado.sinc (loja_id, tipo, id, dados, rev, por) values (lj.loja_id, t, i, d, r, u)
        on conflict (loja_id, tipo, id) do update set dados = excluded.dados, apagado = false, rev = excluded.rev, por = u, em = now();
    elsif not tem or atual.apagado then
      continue;
    elsif op = 'muda' then
      if t = 'produto' then d := d - 'saldo' - 'si'; end if;
      -- Compra recebida já entrou no estoque: não pode ser cancelada por outro aparelho.
      if t = 'compra' and coalesce(atual.dados ->> 'status', '') = 'recebido' then d := d - 'status' - 'recebido'; end if;
      r := r + 1;
      update privado.sinc set dados = jsonb_strip_nulls(dados || d), rev = r, por = u, em = now() where loja_id = lj.loja_id and tipo = t and id = i;
    else
      if t = 'pedido' and pf <> 'admin' and coalesce(atual.dados ->> 'etapa', '0') <> '0' then continue; end if;
      r := r + 1;
      update privado.sinc set apagado = true, dados = '{"livre": true}', rev = r, por = u, em = now() where loja_id = lj.loja_id and tipo = t and id = i;
    end if;
  end loop;

  if r > r0 then
    update privado.loja_sinc set rev = r where loja_id = lj.loja_id;
    begin
      perform realtime.send(jsonb_build_object('rev', r), 'mudou', 'loja:' || lj.loja_id, true);
    exception when others then null; -- o aviso é só um atalho; os aparelhos também consultam de tempos em tempos
    end;
  end if;

  with pag as (
    select g.tipo, g.id, g.dados, g.apagado, g.rev, sum(octet_length(g.dados::text) + 60) over (order by g.rev) as soma
    from (select * from privado.sinc where loja_id = lj.loja_id and rev > p_desde and rev <= r and privado.visivel(pf, tipo)
        and (tipo not in ('log', 'mov') or em > now() - case tipo when 'log' then interval '35 days' else interval '180 days' end) order by rev limit 1000) g
  ), cabe as (select * from pag where soma <= 1500000 or rev = (select min(rev) from pag))
  select coalesce(jsonb_agg(jsonb_build_object('t', tipo, 'i', id, 'd', dados, 'x', apagado) order by rev), '[]'), max(rev)
    into saida, cursor_ from cabe;
  mais := cursor_ is not null and exists (select 1 from privado.sinc where loja_id = lj.loja_id and rev > cursor_ and rev <= r and privado.visivel(pf, tipo));

  -- Situação oficial de tudo que o aparelho enviou, inclusive o que foi recusado.
  -- Venda e movimento aceitos não precisam voltar.
  saida := saida || (select coalesce(jsonb_agg(jsonb_build_object('t', f.t, 'i', f.i, 'd', coalesce(g.dados, '{}'), 'x', g.id is null or g.apagado)), '[]')
    from (select distinct x ->> 0 t, x ->> 1 i from jsonb_array_elements(forca) x) f
    left join privado.sinc g on g.loja_id = lj.loja_id and g.tipo = f.t and g.id = f.i
    where g.id is null or g.apagado or (f.t not in ('venda', 'mov', 'dia', 'log') and privado.visivel(pf, f.t)));

  return jsonb_build_object('epoca', lj.epoca, 'rev', case when mais then cursor_ else r end, 'mais', mais, 'regs', saida);
end $$;

-- Apaga pedidos, estoque, vendas e devoluções da loja em todos os aparelhos. Os dias fechados ficam.
create function public.zera_loja() returns void
language plpgsql security definer set search_path = ''
as $$
declare lj uuid;
begin
  select loja_id into lj from privado.eu() where perfil = 'admin';
  if lj is null then raise exception 'sem_permissao'; end if;
  update privado.loja_sinc set epoca = epoca + 1, rev = rev + 1 where loja_id = lj;
  delete from privado.sinc where loja_id = lj and tipo not in ('dia', 'config');
  begin perform realtime.send('{}'::jsonb, 'mudou', 'loja:' || lj, true); exception when others then null; end;
end $$;

revoke all on function public.abrir_loja(text, text), public.minha_conta(), public.lista_equipe(), public.sincroniza(integer, bigint, jsonb), public.zera_loja() from public, anon;
grant execute on function public.abrir_loja(text, text), public.minha_conta(), public.lista_equipe(), public.sincroniza(integer, bigint, jsonb), public.zera_loja() to authenticated;

-- Aviso de mudança: só a equipe da loja escuta o canal dela.
create policy "equipe escuta a loja" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) = 'loja:' || (select privado.minha_loja())::text);

-- Fotos das devoluções, em pastas por loja.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('fotos', 'fotos', false, 2097152, array['image/jpeg']);
create policy "equipe ve fotos da loja" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select privado.minha_loja())::text);
create policy "equipe envia fotos da loja" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select privado.minha_loja())::text);

-- Lojas abertas pela versão antiga antes desta migração.
do $$ declare l record; begin
  for l in select * from public.lojas x where not exists (select 1 from privado.loja_sinc s where s.loja_id = x.id) loop
    insert into privado.loja_sinc (loja_id, codigo) values (l.id, 'loja-' || left(replace(l.id::text, '-', ''), 6));
    insert into privado.sinc (loja_id, tipo, id, rev, por) values (l.id, 'config', '1', 1, l.criado_por);
  end loop;
end $$;
