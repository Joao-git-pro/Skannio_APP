-- Skannio: venda do sistema. Planos, situação da assinatura, limites, acessos por pessoa e
-- painel do administrador geral. Instalar depois do 003 (e do 004, se ele existir).
--
-- Regras que este arquivo garante no banco, não só na tela:
--   * plano, preço e situação ficam em "privado": o cliente não lê a tabela nem consegue alterar;
--   * o que o plano não inclui não é gravado, mesmo por quem mexer no aplicativo;
--   * assinatura parada não grava nada, mas continua lendo, para o cliente levar os dados dele;
--   * o administrador geral vê cadastro e números de uso, nunca pedidos, clientes ou vendas da loja.

-- ---------- Quem é administrador geral ----------
create table privado.donos (
  user_id uuid primary key references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);

-- ---------- Planos e assinaturas ----------
create function privado.modulos_validos(m text[]) returns boolean
language sql immutable set search_path = ''
as $$ select m <@ array['devolucoes', 'vendas', 'compras', 'catalogo', 'financeiro', 'relatorios', 'integracoes'] and array_position(m, null) is null $$;

create table privado.planos (
  id text primary key check (id ~ '^[a-z0-9-]{2,30}$'),
  nome text not null check (length(btrim(nome)) between 2 and 40),
  resumo text not null default '' check (length(resumo) <= 200),
  preco integer check (preco >= 0),              -- em centavos por mês; vazio = ainda não definido
  modulos text[] not null default '{}' check (privado.modulos_validos(modulos)),
  max_usuarios integer check (max_usuarios > 0), -- vazio = sem limite
  max_canais integer check (max_canais >= 0),    -- vazio = sem limite
  ordem integer not null default 0,
  ativo boolean not null default true            -- plano fora de venda continua valendo para quem já tem
);
-- Nomes, limites e divisão são um ponto de partida. Tudo se muda no painel.
insert into privado.planos (id, nome, resumo, modulos, max_usuarios, max_canais, ordem) values
  ('essencial', 'Essencial', 'Expedição com bipagem, etiquetas, gaiolas e estoque.', '{devolucoes}', 3, 0, 1),
  ('profissional', 'Profissional', 'Expedição, vendas, compras, kits e integrações.', '{devolucoes,vendas,compras,catalogo,integracoes}', 10, 3, 2),
  ('completo', 'Completo', 'Tudo, com financeiro e relatórios.', '{devolucoes,vendas,compras,catalogo,financeiro,relatorios,integracoes}', null, null, 3);

create table privado.plataforma (
  id boolean primary key default true check (id),
  cadastro_aberto boolean not null default true, -- qualquer pessoa pode abrir uma loja em teste
  teste_dias integer not null default 14 check (teste_dias between 1 and 90),
  teste_plano text not null default 'completo' references privado.planos (id),
  carencia_dias integer not null default 7 check (carencia_dias between 0 and 60),
  suporte text not null default '' check (length(suporte) <= 200),
  termos_versao text check (length(termos_versao) between 1 and 40), -- vazio = ainda não pede aceite
  termos_url text check (termos_url ~ '^https://'),
  privacidade_url text check (privacidade_url ~ '^https://'),
  check (termos_versao is null or (termos_url is not null and privacidade_url is not null))
);
insert into privado.plataforma default values;

create table privado.assinaturas (
  loja_id uuid primary key references public.lojas (id) on delete cascade,
  plano text not null references privado.planos (id),
  situacao text not null default 'teste' check (situacao in ('teste', 'ativa', 'suspensa', 'cancelada')),
  teste_ate date,
  pago_ate date,                                 -- vazio = sem vencimento
  modulos text[] check (privado.modulos_validos(modulos)), -- vazio = os do plano
  max_usuarios integer check (max_usuarios > 0),
  max_canais integer check (max_canais >= 0),
  preco integer check (preco >= 0),
  obs text not null default '' check (length(obs) <= 2000),
  encerrar_em timestamptz,                       -- o cliente pediu para encerrar
  criado_em timestamptz not null default now()
);

-- O registro do pagamento e a auditoria sobrevivem à loja apagada.
create table privado.pagamentos (
  id bigint generated always as identity primary key,
  loja_id uuid references public.lojas (id) on delete set null,
  loja_nome text not null,
  valor integer not null check (valor >= 0),
  forma text not null default '' check (length(forma) <= 40),
  pago_em date not null,
  ate date not null,
  em timestamptz not null default now(),
  por uuid
);
create index pagamentos_loja on privado.pagamentos (loja_id);
create table privado.auditoria (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  por uuid,
  loja_id uuid references public.lojas (id) on delete set null,
  loja_nome text,
  acao text not null,
  detalhe jsonb not null default '{}'
);
create index auditoria_loja on privado.auditoria (loja_id, id desc);
create table privado.aceites (
  user_id uuid not null,
  loja_id uuid references public.lojas (id) on delete set null,
  versao text not null,
  ip text,
  em timestamptz not null default now(),
  primary key (user_id, versao)
);
create index aceites_loja on privado.aceites (loja_id);
-- Registro de acesso (data, hora e IP), guardado por seis meses: art. 15 do Marco Civil da Internet.
create table privado.acessos (
  id bigint generated always as identity primary key,
  loja_id uuid references public.lojas (id) on delete set null,
  user_id uuid not null,
  quem text,
  ip text,
  em timestamptz not null default now()
);
create index acessos_loja on privado.acessos (loja_id, em desc);
create index acessos_pessoa on privado.acessos (user_id, em desc);
create index acessos_em on privado.acessos (em);

alter table privado.donos enable row level security;
alter table privado.planos enable row level security;
alter table privado.plataforma enable row level security;
alter table privado.assinaturas enable row level security;
alter table privado.pagamentos enable row level security;
alter table privado.auditoria enable row level security;
alter table privado.aceites enable row level security;
alter table privado.acessos enable row level security;
revoke all on privado.donos, privado.planos, privado.plataforma, privado.assinaturas, privado.pagamentos,
  privado.auditoria, privado.aceites, privado.acessos from public, anon, authenticated;

-- Lojas que já existem seguem no plano completo, sem vencimento.
insert into privado.assinaturas (loja_id, plano, situacao) select id, 'completo', 'ativa' from public.lojas;

-- Toda loja nova nasce em teste, venha de onde vier.
create function privado.assina_loja() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into privado.assinaturas (loja_id, plano, situacao, teste_ate)
    select new.id, c.teste_plano, 'teste', (now() at time zone 'America/Sao_Paulo')::date + c.teste_dias from privado.plataforma c;
  return new;
end $$;
create trigger lojas_assina after insert on public.lojas for each row execute function privado.assina_loja();

-- ---------- Situação e limites ----------
create function privado.estado(l uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select case
      when a.situacao in ('suspensa', 'cancelada') then 'parada'
      when a.situacao = 'teste' then case when a.teste_ate >= h.hoje then 'teste' else 'parada' end
      when a.pago_ate is null or a.pago_ate >= h.hoje then 'ativa'
      when a.pago_ate + c.carencia_dias >= h.hoje then 'atrasada'
      else 'parada' end
    from privado.assinaturas a, privado.plataforma c, (select (now() at time zone 'America/Sao_Paulo')::date hoje) h
    where a.loja_id = l), 'parada')
$$;
create function privado.modulos_da(l uuid) returns text[]
language sql stable security definer set search_path = ''
as $$ select coalesce((select coalesce(a.modulos, p.modulos) from privado.assinaturas a join privado.planos p on p.id = a.plano where a.loja_id = l), '{}') $$;

-- O limite de pessoas vale para qualquer caminho que crie um membro.
create function privado.limita_equipe() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare maximo integer;
begin
  perform 1 from privado.assinaturas where loja_id = new.loja_id for update; -- em fila, para dois cadastros juntos não passarem
  select coalesce(a.max_usuarios, p.max_usuarios) into maximo from privado.assinaturas a join privado.planos p on p.id = a.plano where a.loja_id = new.loja_id;
  if maximo is not null and (select count(*) from public.membros where loja_id = new.loja_id) >= maximo then raise exception 'limite_usuarios'; end if;
  return new;
end $$;
create trigger membros_limite before insert on public.membros for each row execute function privado.limita_equipe();

-- Para as funções do servidor (equipe, conectores).
create function public.loja_limites(p_loja uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('estado', privado.estado(a.loja_id), 'modulos', to_jsonb(privado.modulos_da(a.loja_id)),
    'max_usuarios', coalesce(a.max_usuarios, p.max_usuarios), 'max_canais', coalesce(a.max_canais, p.max_canais), 'dono', l.criado_por)
  from privado.assinaturas a join privado.planos p on p.id = a.plano join public.lojas l on l.id = a.loja_id where a.loja_id = p_loja
$$;

-- ---------- Portas antigas ----------
-- O aplicativo só usa as funções. Escrever direto nas tabelas deixaria alguém fugir do plano
-- ou mudar o próprio acesso, então essas portas se fecham.
revoke insert, update, delete, truncate on public.lojas, public.membros, public.convites, public.registros from anon, authenticated;
revoke execute on function public.criar_loja(text), public.aceitar_convites() from authenticated;

-- ---------- Acessos por pessoa ----------
-- Vazio = o padrão do perfil. Preenchido = exatamente estes módulos, além da expedição.
alter table public.membros add column acessos text[] check (privado.modulos_validos(acessos));

-- Quem não é administrador e tem acessos próprios leva a lista junto do perfil: 'escritorio+vendas,financeiro'.
-- Assim visivel() e permitido() decidem com os dois, sem mudar a sincronização.
create or replace function privado.eu() returns table (loja_id uuid, perfil text, nome text, login text)
language sql stable security definer set search_path = ''
as $$
  select m.loja_id, case m.papel when 'operador' then 'galpao' else m.papel end
      || case when m.papel <> 'admin' and m.acessos is not null then '+' || array_to_string(m.acessos, ',') else '' end,
    coalesce(m.nome, initcap(split_part(coalesce(m.email, 'Pessoa'), '@', 1))), coalesce(m.login, m.email, '')
  from public.membros m where m.user_id = (select auth.uid())
  order by m.papel = 'admin' desc, m.criado_em, m.loja_id limit 1
$$;

create function privado.acessos_de(p_perfil text) returns text[]
language sql immutable set search_path = ''
as $$
  select case when p_perfil like '%+%' then string_to_array(split_part(p_perfil, '+', 2), ',')
    when p_perfil = 'escritorio' then array['vendas', 'compras'] when p_perfil = 'galpao' then array['devolucoes'] else '{}' end
$$;

-- Módulo que cobre cada registro. Vazio = faz parte da expedição, que todo plano tem.
-- A venda que nasce da conferência do pacote (id E...) é da expedição.
create function privado.modulo_de(p_tipo text, p_id text) returns text
language sql immutable set search_path = ''
as $$
  select case when p_tipo = 'devolucao' then 'devolucoes'
    when p_tipo in ('cliente', 'orcamento', 'venda_ped') or (p_tipo = 'venda' and p_id not like 'E%') then 'vendas'
    when p_tipo in ('compra', 'fornecedor') then 'compras'
    when p_tipo in ('conta', 'caixa', 'lanc') then 'financeiro' end
$$;

create or replace function privado.visivel(p_perfil text, p_tipo text) returns boolean
language sql immutable set search_path = ''
as $$
  select case when p_perfil = 'admin' then true
    when p_tipo = 'venda' then privado.acessos_de(p_perfil) && array['vendas', 'relatorios']
    when p_tipo = 'devolucao' then p_perfil not like '%+%' or 'devolucoes' = any (privado.acessos_de(p_perfil))
    when privado.modulo_de(p_tipo, '') is not null then privado.modulo_de(p_tipo, '') = any (privado.acessos_de(p_perfil))
    else true end
$$;

create or replace function privado.permitido(p_perfil text, p_tipo text, p_op text, p_id text, p_dados jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare campos text[]; pf text := split_part(p_perfil, '+', 1); ac text[] := privado.acessos_de(p_perfil); md text := privado.modulo_de(p_tipo, p_id);
begin
  if p_tipo in ('mov', 'dia', 'log', 'transf') and p_op <> 'novo' then return null; end if;
  if p_tipo = 'venda' and p_op = 'muda' then return null; end if;
  if p_tipo = 'config' and p_op <> 'muda' then return null; end if;
  if pf = 'admin' then return p_dados; end if;
  if p_tipo in ('mov', 'log', 'transf') then return p_dados; end if;
  if md is not null then
    -- Receber uma compra cria a conta a pagar, mesmo para quem não vê o financeiro.
    if p_tipo = 'conta' and p_op = 'novo' and 'compras' = any (ac) then return p_dados; end if;
    if not md = any (ac) then return null; end if;
    -- Só o administrador apaga. Compra, fornecedor e venda do balcão têm o próprio desfazer.
    if p_op = 'apaga' and p_tipo not in ('compra', 'fornecedor', 'venda') then return null; end if;
    return p_dados;
  end if;
  if p_tipo = 'venda' then return p_dados; end if;
  if pf = 'escritorio' then
    if p_tipo = 'pedido' then return p_dados; end if; -- apagar pedido: só antes de imprimir (ver sincroniza)
    if p_op = 'apaga' then return null; end if;
    if p_tipo = 'produto' and p_op = 'muda' then
      if 'compras' = any (ac) then campos := array['custo', 'forn']; end if;
      if 'catalogo' = any (ac) then campos := campos || array['preco', 'pc', 'kit', 'pai']; end if;
    end if;
    if p_tipo = 'config' then campos := array['loja', 'maps', 'cobertura']; end if;
  elsif pf = 'galpao' then
    if p_op = 'apaga' then return null; end if;
    if p_tipo = 'produto' and p_op = 'novo' then return p_dados; end if;
    if p_tipo = 'pedido' and p_op = 'muda' then campos := array['etapa', 't1', 't2', 'op1', 'op2', 'ec', 'bx', 'bn', 'saida', 'sep', 'seps', 'sepTs', 'sepBy', 'etq', 'etqn', 'eo']; end if;
    if p_tipo = 'config' then campos := array['messages']; end if;
  end if;
  if campos is null then return null; end if;
  return (select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each(p_dados) e(k, v) where k = any (campos));
end $$;

-- ---------- Sincronização com o plano ----------
-- A sincronização de sempre vira a base. A pública confere a assinatura antes de chamar.
alter function public.sincroniza(integer, bigint, jsonb) rename to sincroniza_base;
alter function public.sincroniza_base(integer, bigint, jsonb) set schema privado;
revoke all on function privado.sincroniza_base(integer, bigint, jsonb) from public, anon, authenticated;

create function privado.marca_acesso(l uuid, p_perfil text) returns text
language sql stable security definer set search_path = ''
as $$ select md5(privado.estado(l) || p_perfil || array_to_string(privado.modulos_da(l), ',')) $$;

create function public.sincroniza(p_epoca integer, p_desde bigint, p_mud jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare eu record; est text; mods text[]; m jsonb; t text; passa jsonb := '[]'; fora jsonb := '[]'; r jsonb;
begin
  select * into eu from privado.eu();
  if eu.loja_id is null then raise exception 'sem_loja'; end if;
  if jsonb_typeof(p_mud) is distinct from 'array' or jsonb_array_length(p_mud) > 500 then raise exception 'lote_invalido'; end if;
  est := privado.estado(eu.loja_id);
  -- Parada: nada é gravado e o aparelho guarda o que tem para enviar. A leitura continua.
  if est = 'parada' and jsonb_array_length(p_mud) > 0 then return jsonb_build_object('parada', true, 'acesso', privado.marca_acesso(eu.loja_id, eu.perfil)); end if;
  mods := privado.modulos_da(eu.loja_id);
  for m in select value from jsonb_array_elements(p_mud) loop
    t := privado.modulo_de(m ->> 't', m ->> 'i');
    if t is not null and not t = any (mods) then fora := fora || jsonb_build_array(m); continue; end if;
    if m ->> 't' = 'produto' and not 'catalogo' = any (mods) and jsonb_typeof(m -> 'd') = 'object' then
      m := jsonb_set(m, '{d}', (m -> 'd') - 'kit' - 'pai' - 'pc');
    end if;
    passa := passa || jsonb_build_array(m);
  end loop;
  r := privado.sincroniza_base(p_epoca, p_desde, passa);
  -- O que o plano não inclui volta com a situação oficial, para o aparelho desfazer.
  if jsonb_array_length(fora) > 0 and r ? 'regs' then
    r := jsonb_set(r, '{regs}', (r -> 'regs') || (select coalesce(jsonb_agg(jsonb_build_object('t', f.t, 'i', f.i, 'd', coalesce(g.dados, '{}'), 'x', g.id is null or g.apagado)), '[]')
      from (select distinct x ->> 't' t, x ->> 'i' i from jsonb_array_elements(fora) x) f
      left join privado.sinc g on g.loja_id = eu.loja_id and g.tipo = f.t and g.id = f.i
      where g.id is null or g.apagado or privado.visivel(eu.perfil, f.t)));
  end if;
  return r || jsonb_build_object('acesso', privado.marca_acesso(eu.loja_id, eu.perfil));
end $$;

-- Fotos novas só com a assinatura em dia e com devoluções no plano. Ver as antigas continua livre.
create function privado.pode_foto() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select privado.estado(e.loja_id) <> 'parada' and 'devolucoes' = any (privado.modulos_da(e.loja_id)) from privado.eu() e), false) $$;
alter policy "equipe envia fotos da loja" on storage.objects
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select privado.minha_loja())::text and (select privado.pode_foto()));

-- ---------- Conta do cliente ----------
create function privado.meu_ip() returns text
language sql stable set search_path = ''
as $$ select left(btrim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1)), 60) $$;

create or replace function public.abrir_loja(p_loja text, p_nome text) returns void
language plpgsql security definer set search_path = ''
as $$
declare u uuid := (select auth.uid()); em text; nova uuid;
begin
  if u is null then raise exception 'sem_login'; end if;
  perform 1 from auth.users where id = u for update;
  select lower(email) into em from auth.users where id = u;
  -- Acesso criado pelo administrador para a equipe não abre loja própria.
  if em like '%@equipe.skannio.invalid' then raise exception 'sem_permissao'; end if;
  -- Quem já abriu uma loja não ganha outro período de teste.
  if exists (select 1 from public.membros where user_id = u) or exists (select 1 from public.lojas where criado_por = u) then raise exception 'ja_tem_loja'; end if;
  if not (select cadastro_aberto from privado.plataforma) then raise exception 'cadastro_fechado'; end if;
  if length(btrim(p_loja)) not between 2 and 60 or length(btrim(p_nome)) not between 2 and 40 then raise exception 'nome_invalido'; end if;
  insert into public.lojas (nome, criado_por) values (btrim(p_loja), u) returning id into nova;
  insert into public.membros (loja_id, user_id, email, papel, nome, login) values (nova, u, em, 'admin', btrim(p_nome), coalesce(em, u::text));
end $$;

drop function public.minha_conta();
create function public.minha_conta() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare u uuid := (select auth.uid()); eu record; r jsonb;
begin
  select * into eu from privado.eu();
  if eu.loja_id is null then return null; end if;
  if not exists (select 1 from privado.acessos where user_id = u and em > now() - interval '1 hour' and ip is not distinct from privado.meu_ip()) then
    insert into privado.acessos (loja_id, user_id, quem, ip) values (eu.loja_id, u, eu.login, privado.meu_ip());
    delete from privado.acessos where em < now() - interval '190 days';
  end if;
  select jsonb_build_object('uid', u, 'loja', l.id, 'lojaNome', l.nome, 'codigo', s.codigo, 'nome', eu.nome, 'login', eu.login, 'perfil', split_part(eu.perfil, '+', 1),
    'vazia', not exists (select 1 from privado.sinc g where g.loja_id = l.id and g.tipo <> 'config'),
    'acesso', privado.marca_acesso(l.id, eu.perfil), 'estado', privado.estado(l.id), 'modulos', to_jsonb(privado.modulos_da(l.id)),
    'acessos', case when eu.perfil like '%+%' then to_jsonb(array_remove(privado.acessos_de(eu.perfil), '')) end,
    'dono', l.criado_por = u, 'suporte', c.suporte,
    'termos', case when c.termos_versao is not null and l.criado_por = u and not exists (select 1 from privado.aceites x where x.user_id = u and x.versao = c.termos_versao)
      then jsonb_build_object('versao', c.termos_versao, 'termos', c.termos_url, 'privacidade', c.privacidade_url) end)
    || case when eu.perfil = 'admin' then jsonb_build_object('plano', p.nome, 'vence', case when a.situacao = 'teste' then a.teste_ate when a.situacao = 'ativa' then a.pago_ate end,
      'max_usuarios', coalesce(a.max_usuarios, p.max_usuarios), 'usuarios', (select count(*) from public.membros m where m.loja_id = l.id),
      'max_canais', coalesce(a.max_canais, p.max_canais), 'encerrar', a.encerrar_em) else '{}' end
    into r
  from public.lojas l join privado.loja_sinc s on s.loja_id = l.id join privado.assinaturas a on a.loja_id = l.id join privado.planos p on p.id = a.plano, privado.plataforma c
  where l.id = eu.loja_id;
  return r;
end $$;

create or replace function public.lista_equipe() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.user_id, 'nome', coalesce(o.nome, initcap(split_part(coalesce(o.email, 'Pessoa'), '@', 1))), 'login', coalesce(o.login, o.email, ''),
    'perfil', case o.papel when 'operador' then 'galpao' else o.papel end, 'acessos', to_jsonb(o.acessos), 'dono', l.criado_por = o.user_id) order by o.criado_em), '[]')
  from privado.eu() e join public.membros o on o.loja_id = e.loja_id join public.lojas l on l.id = o.loja_id where e.perfil = 'admin'
$$;

-- O administrador da loja muda o perfil e os acessos de alguém da equipe dele.
create function public.muda_acesso(p_id uuid, p_perfil text, p_acessos text[] default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare l uuid;
begin
  select loja_id into l from privado.eu() where perfil = 'admin';
  if l is null then raise exception 'sem_permissao'; end if;
  if privado.estado(l) = 'parada' then raise exception 'assinatura_parada'; end if;
  if p_perfil not in ('admin', 'escritorio', 'galpao') or not privado.modulos_validos(coalesce(p_acessos, '{}')) then raise exception 'acesso_invalido'; end if;
  if p_id = (select auth.uid()) or exists (select 1 from public.lojas where id = l and criado_por = p_id) then raise exception 'conta_principal'; end if;
  update public.membros set papel = p_perfil, acessos = case when p_perfil = 'admin' then null else p_acessos end where loja_id = l and user_id = p_id;
  if not found then raise exception 'pessoa_nao_encontrada'; end if;
  insert into privado.auditoria (por, loja_id, loja_nome, acao, detalhe)
    select (select auth.uid()), l, nome, 'acesso_equipe', jsonb_build_object('pessoa', p_id, 'perfil', p_perfil, 'acessos', p_acessos) from public.lojas where id = l;
end $$;

create function public.aceita_termos(p_versao text) returns void
language plpgsql security definer set search_path = ''
as $$
declare l uuid;
begin
  select loja_id into l from privado.eu();
  if l is null then raise exception 'sem_loja'; end if;
  if not exists (select 1 from privado.plataforma where termos_versao = p_versao) then raise exception 'versao_invalida'; end if;
  insert into privado.aceites (user_id, loja_id, versao, ip) values ((select auth.uid()), l, p_versao, privado.meu_ip()) on conflict do nothing;
end $$;

-- Encerrar é tão simples quanto abrir. Só marca o pedido; os dados continuam até o administrador geral apagar.
create function public.pede_encerramento(p_quer boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare l record;
begin
  select x.id, x.nome into l from privado.eu() e join public.lojas x on x.id = e.loja_id where e.perfil = 'admin' and x.criado_por = (select auth.uid());
  if l.id is null then raise exception 'sem_permissao'; end if;
  update privado.assinaturas set encerrar_em = case when p_quer then coalesce(encerrar_em, now()) end where loja_id = l.id;
  insert into privado.auditoria (por, loja_id, loja_nome, acao) values ((select auth.uid()), l.id, l.nome, case when p_quer then 'pediu_encerramento' else 'desistiu_encerramento' end);
end $$;

-- ---------- Painel do administrador geral ----------
create function public.sou_dono() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from privado.donos where user_id = (select auth.uid())) $$;
create function privado.so_dono() returns void
language plpgsql stable security definer set search_path = ''
as $$ begin if not public.sou_dono() then raise exception 'so_administrador_geral'; end if; end $$;

create function public.adm_inicio() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform privado.so_dono();
  return jsonb_build_object(
    'config', (select to_jsonb(c) - 'id' from privado.plataforma c),
    'planos', (select jsonb_agg(to_jsonb(p) || jsonb_build_object('clientes', (select count(*) from privado.assinaturas a where a.plano = p.id)) order by p.ordem, p.nome) from privado.planos p),
    'clientes', (select coalesce(jsonb_agg(to_jsonb(a) - 'loja_id' || jsonb_build_object('id', l.id, 'nome', l.nome, 'codigo', s.codigo, 'desde', l.criado_em, 'estado', privado.estado(l.id),
        'email', (select u.email from auth.users u where u.id = l.criado_por),
        'responsavel', (select m.nome from public.membros m where m.loja_id = l.id and m.user_id = l.criado_por),
        'usuarios', (select count(*) from public.membros m where m.loja_id = l.id),
        'canais', (select count(*) from public.conexoes c where c.loja_id = l.id and c.tem_chaves),
        'pacotes30', (select count(*) from privado.sinc g where g.loja_id = l.id and g.tipo = 'pedido' and g.em > now() - interval '30 days' and not g.dados ? 'livre'),
        'visto', (select max(x.em) from privado.acessos x where x.loja_id = l.id)) order by l.criado_em desc), '[]')
      from public.lojas l join privado.assinaturas a on a.loja_id = l.id join privado.loja_sinc s on s.loja_id = l.id));
end $$;

create function public.adm_cliente(p_loja uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform privado.so_dono();
  return jsonb_build_object(
    'equipe', (select coalesce(jsonb_agg(jsonb_build_object('nome', m.nome, 'login', coalesce(m.login, m.email), 'perfil', m.papel,
        'visto', (select max(x.em) from privado.acessos x where x.user_id = m.user_id and x.loja_id = p_loja)) order by m.criado_em), '[]') from public.membros m where m.loja_id = p_loja),
    'pagamentos', (select coalesce(jsonb_agg(to_jsonb(g) - 'por' order by g.id desc), '[]') from (select * from privado.pagamentos where loja_id = p_loja order by id desc limit 24) g),
    'aceite', (select jsonb_build_object('versao', x.versao, 'em', x.em) from privado.aceites x where x.loja_id = p_loja order by x.em desc limit 1),
    'auditoria', (select coalesce(jsonb_agg(jsonb_build_object('em', h.em, 'acao', h.acao, 'detalhe', h.detalhe) order by h.id desc), '[]') from (select * from privado.auditoria where loja_id = p_loja order by id desc limit 30) h));
end $$;

create function public.adm_salva_cliente(p_loja uuid, p jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare a privado.assinaturas;
begin
  perform privado.so_dono();
  select * into a from privado.assinaturas where loja_id = p_loja for update;
  if not found then raise exception 'cliente_nao_encontrado'; end if;
  if p ? 'plano' then a.plano := p ->> 'plano'; end if;
  if p ? 'situacao' then a.situacao := p ->> 'situacao'; end if;
  if p ? 'teste_ate' then a.teste_ate := nullif(p ->> 'teste_ate', '')::date; end if;
  if p ? 'pago_ate' then a.pago_ate := nullif(p ->> 'pago_ate', '')::date; end if;
  if p ? 'modulos' then a.modulos := case when jsonb_typeof(p -> 'modulos') = 'array' then array(select jsonb_array_elements_text(p -> 'modulos')) end; end if;
  if p ? 'max_usuarios' then a.max_usuarios := (p ->> 'max_usuarios')::integer; end if;
  if p ? 'max_canais' then a.max_canais := (p ->> 'max_canais')::integer; end if;
  if p ? 'preco' then a.preco := (p ->> 'preco')::integer; end if;
  if p ? 'obs' then a.obs := coalesce(p ->> 'obs', ''); end if;
  if a.situacao = 'teste' and a.teste_ate is null then raise exception 'teste_sem_data'; end if;
  update privado.assinaturas set plano = a.plano, situacao = a.situacao, teste_ate = a.teste_ate, pago_ate = a.pago_ate, modulos = a.modulos,
    max_usuarios = a.max_usuarios, max_canais = a.max_canais, preco = a.preco, obs = a.obs where loja_id = p_loja;
  insert into privado.auditoria (por, loja_id, loja_nome, acao, detalhe) select (select auth.uid()), p_loja, nome, 'mudou_assinatura', p - 'obs' from public.lojas where id = p_loja;
end $$;

create function public.adm_pagamento(p_loja uuid, p_valor integer, p_pago_em date, p_ate date, p_forma text default '') returns void
language plpgsql security definer set search_path = ''
as $$
declare n text;
begin
  perform privado.so_dono();
  select nome into n from public.lojas where id = p_loja;
  if n is null then raise exception 'cliente_nao_encontrado'; end if;
  if p_ate < p_pago_em then raise exception 'data_invalida'; end if;
  insert into privado.pagamentos (loja_id, loja_nome, valor, forma, pago_em, ate, por) values (p_loja, n, p_valor, btrim(p_forma), p_pago_em, p_ate, (select auth.uid()));
  update privado.assinaturas set situacao = 'ativa', pago_ate = p_ate where loja_id = p_loja;
  insert into privado.auditoria (por, loja_id, loja_nome, acao, detalhe) values ((select auth.uid()), p_loja, n, 'registrou_pagamento', jsonb_build_object('valor', p_valor, 'ate', p_ate));
end $$;

create function public.adm_salva_plano(p jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform privado.so_dono();
  insert into privado.planos (id, nome, resumo, preco, modulos, max_usuarios, max_canais, ordem, ativo)
  values (p ->> 'id', btrim(p ->> 'nome'), coalesce(p ->> 'resumo', ''), (p ->> 'preco')::integer, array(select jsonb_array_elements_text(p -> 'modulos')),
    (p ->> 'max_usuarios')::integer, (p ->> 'max_canais')::integer, coalesce((p ->> 'ordem')::integer, 99), coalesce((p ->> 'ativo')::boolean, true))
  on conflict (id) do update set nome = excluded.nome, resumo = excluded.resumo, preco = excluded.preco, modulos = excluded.modulos,
    max_usuarios = excluded.max_usuarios, max_canais = excluded.max_canais, ordem = excluded.ordem, ativo = excluded.ativo;
  insert into privado.auditoria (por, acao, detalhe) values ((select auth.uid()), 'salvou_plano', p);
end $$;

create function public.adm_salva_config(p jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform privado.so_dono();
  update privado.plataforma set cadastro_aberto = (p ->> 'cadastro_aberto')::boolean, teste_dias = (p ->> 'teste_dias')::integer, teste_plano = p ->> 'teste_plano',
    carencia_dias = (p ->> 'carencia_dias')::integer, suporte = coalesce(btrim(p ->> 'suporte'), ''), termos_versao = nullif(btrim(p ->> 'termos_versao'), ''),
    termos_url = nullif(btrim(p ->> 'termos_url'), ''), privacidade_url = nullif(btrim(p ->> 'privacidade_url'), '');
  insert into privado.auditoria (por, acao, detalhe) values ((select auth.uid()), 'salvou_ajustes', p);
end $$;

-- Cria a loja de um cliente para um login que a função "plataforma" acabou de criar.
create function public.adm_cria_cliente(p_user uuid, p_loja text, p_nome text, p_plano text, p_situacao text, p_ate date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare em text; nova uuid;
begin
  perform privado.so_dono();
  perform 1 from auth.users where id = p_user for update;
  select lower(email) into em from auth.users where id = p_user;
  if em is null or em like '%@equipe.skannio.invalid' then raise exception 'login_invalido'; end if;
  if exists (select 1 from public.membros where user_id = p_user) or exists (select 1 from public.lojas where criado_por = p_user) then raise exception 'ja_tem_loja'; end if;
  if length(btrim(p_loja)) not between 2 and 60 or length(btrim(p_nome)) not between 2 and 40 then raise exception 'nome_invalido'; end if;
  if p_situacao not in ('teste', 'ativa') or (p_situacao = 'teste' and p_ate is null) then raise exception 'teste_sem_data'; end if;
  insert into public.lojas (nome, criado_por) values (btrim(p_loja), p_user) returning id into nova;
  update privado.assinaturas set plano = p_plano, situacao = p_situacao, teste_ate = case when p_situacao = 'teste' then p_ate end, pago_ate = case when p_situacao = 'ativa' then p_ate end where loja_id = nova;
  insert into public.membros (loja_id, user_id, email, papel, nome, login) values (nova, p_user, em, 'admin', btrim(p_nome), em);
  insert into privado.auditoria (por, loja_id, loja_nome, acao, detalhe) values ((select auth.uid()), nova, btrim(p_loja), 'criou_cliente', jsonb_build_object('plano', p_plano, 'situacao', p_situacao, 'ate', p_ate));
  return nova;
end $$;

-- E-mail do titular, para gerar um novo link de acesso. Fica na auditoria, porque o link permite entrar na conta.
create function public.adm_link(p_loja uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare e text;
begin
  perform privado.so_dono();
  select u.email into e from public.lojas l join auth.users u on u.id = l.criado_por where l.id = p_loja;
  if e is null then raise exception 'cliente_nao_encontrado'; end if;
  insert into privado.auditoria (por, loja_id, loja_nome, acao) select (select auth.uid()), id, nome, 'gerou_link' from public.lojas where id = p_loja;
  return e;
end $$;

-- Apaga a loja e tudo que é dela. Só depois de cancelada, e com o nome digitado. Devolve os logins que ficaram sem loja.
create function public.adm_apaga_cliente(p_loja uuid, p_confirma text) returns uuid[]
language plpgsql security definer set search_path = ''
as $$
declare n text; pessoas uuid[];
begin
  perform privado.so_dono();
  select l.nome into n from public.lojas l join privado.assinaturas a on a.loja_id = l.id where l.id = p_loja and a.situacao = 'cancelada';
  if n is null then raise exception 'cancele_antes'; end if;
  if lower(btrim(p_confirma)) <> lower(btrim(n)) then raise exception 'nome_nao_confere'; end if;
  select array_agg(user_id) into pessoas from public.membros where loja_id = p_loja;
  insert into privado.auditoria (por, loja_nome, acao) values ((select auth.uid()), n, 'apagou_cliente');
  update privado.auditoria set detalhe = '{}' where loja_id = p_loja and acao = 'acesso_equipe';
  delete from public.lojas where id = p_loja;
  return array(select x from unnest(pessoas) x where not exists (select 1 from public.membros m where m.user_id = x)
    and not exists (select 1 from public.lojas l where l.criado_por = x) and not exists (select 1 from privado.donos d where d.user_id = x));
end $$;

-- ---------- Quem pode chamar o quê ----------
revoke all on function privado.modulos_validos(text[]), privado.assina_loja(), privado.estado(uuid), privado.modulos_da(uuid), privado.limita_equipe(),
  privado.acessos_de(text), privado.modulo_de(text, text), privado.marca_acesso(uuid, text), privado.pode_foto(), privado.meu_ip(), privado.so_dono() from public, anon, authenticated;
grant execute on function privado.pode_foto() to authenticated;
revoke all on function public.loja_limites(uuid) from public, anon, authenticated;
grant execute on function public.loja_limites(uuid) to service_role;
revoke all on function public.sincroniza(integer, bigint, jsonb), public.minha_conta(), public.muda_acesso(uuid, text, text[]), public.aceita_termos(text), public.pede_encerramento(boolean),
  public.sou_dono(), public.adm_inicio(), public.adm_cliente(uuid), public.adm_salva_cliente(uuid, jsonb), public.adm_pagamento(uuid, integer, date, date, text), public.adm_salva_plano(jsonb),
  public.adm_salva_config(jsonb), public.adm_cria_cliente(uuid, text, text, text, text, date), public.adm_apaga_cliente(uuid, text), public.adm_link(uuid) from public, anon;
grant execute on function public.sincroniza(integer, bigint, jsonb), public.minha_conta(), public.muda_acesso(uuid, text, text[]), public.aceita_termos(text), public.pede_encerramento(boolean),
  public.sou_dono(), public.adm_inicio(), public.adm_cliente(uuid), public.adm_salva_cliente(uuid, jsonb), public.adm_pagamento(uuid, integer, date, date, text), public.adm_salva_plano(jsonb),
  public.adm_salva_config(jsonb), public.adm_cria_cliente(uuid, text, text, text, text, date), public.adm_apaga_cliente(uuid, text), public.adm_link(uuid) to authenticated;
