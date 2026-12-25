-- Planos, limites, acessos e isolamento entre clientes. Rodar num banco vazio, depois de base.sql e das migrações.
\set ON_ERROR_STOP 1
create function ck(b boolean, n text) returns void language plpgsql as $$ begin if b is not true then raise exception 'FALHA %', n; end if; raise notice 'ok %', n; end $$;
-- roda um comando e exige um erro com esse texto
create function nega(q text, e text, n text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then perform public.ck(sqlerrm ~ e, n || ' (' || sqlerrm || ')'); return; end;
  raise exception 'FALHA % (passou)', n; end $$;
create function s(m text, r bigint default 0, e int default 1) returns jsonb language sql as $$ select public.sincroniza(e, r, m::jsonb) $$;
create function reg(r jsonb, t text, i text) returns jsonb language sql as $$ select x from jsonb_array_elements(r -> 'regs') x where x ->> 't' = t and x ->> 'i' = i order by 1 limit 1 $$;
create function eu(n text) returns void language sql as $$ select set_config('t.uid', '00000000-0000-0000-0000-00000000000' || n, false) $$;
insert into auth.users(id, email) select ('00000000-0000-0000-0000-00000000000' || x)::uuid, case when x in ('c','d') then x || '.loja@equipe.skannio.invalid' else x || '@x.com' end from unnest(array['a','b','c','d','e','f']) x;
insert into privado.donos(user_id) values ('00000000-0000-0000-0000-00000000000f');
create table ids(n text, id uuid); grant all on ids to authenticated;

set role authenticated;
select eu('a'); select abrir_loja('Loja A', 'Ana'); insert into ids select 'a', (minha_conta() ->> 'loja')::uuid;
select eu('b'); select abrir_loja('Loja B', 'Beto'); insert into ids select 'b', (minha_conta() ->> 'loja')::uuid;
select ck(minha_conta() ->> 'estado' = 'teste' and (minha_conta() ->> 'vence')::date = (now() at time zone 'America/Sao_Paulo')::date + 14 and minha_conta() ->> 'plano' = 'Completo', 'loja nova nasce em teste de 14 dias');

-- Cliente não chega no painel nem nas tabelas
select nega('select adm_inicio()', 'so_administrador_geral', 'cliente nao abre o painel');
select nega(format('select adm_salva_cliente(%L, ''{"plano":"completo"}'')', (select id from ids where n = 'b')), 'so_administrador_geral', 'cliente nao muda o plano');
select nega(format('select adm_cliente(%L)', (select id from ids where n = 'a')), 'so_administrador_geral', 'cliente nao ve ficha');
select nega(format('select adm_pagamento(%L, 1, current_date, current_date)', (select id from ids where n = 'b')), 'so_administrador_geral', 'cliente nao registra pagamento');
select nega(format('select adm_apaga_cliente(%L, ''Loja A'')', (select id from ids where n = 'a')), 'so_administrador_geral', 'cliente nao apaga outro');
select nega('select adm_salva_plano(''{}'')', 'so_administrador_geral', 'cliente nao mexe em plano');
select nega('select adm_salva_config(''{}'')', 'so_administrador_geral', 'cliente nao mexe nos ajustes');
select nega('select adm_cria_cliente(null, ''x'', ''x'', ''x'', ''ativa'', null)', 'so_administrador_geral', 'cliente nao cria cliente');
select nega('select * from privado.assinaturas', 'permission denied', 'assinaturas fechadas');
select nega('insert into privado.donos values (auth.uid())', 'permission denied', 'ninguem se promove');
select nega(format('select loja_limites(%L)', (select id from ids where n = 'a')), 'permission denied', 'limites so para o servidor');
select nega('select privado.sincroniza_base(1, 0, ''[]'')', 'permission denied', 'base da sincronizacao fechada');

-- Portas antigas
select nega('update public.lojas set nome = ''x''', 'permission denied', 'nao edita lojas direto');
select nega('delete from public.lojas', 'permission denied', 'nao apaga loja direto');
select nega('insert into public.convites(loja_id, email) select id, ''z@z.com'' from ids where n = ''b''', 'permission denied', 'convite antigo fechado');
select nega('update public.membros set acessos = null', 'permission denied', 'nao edita membros direto');
select nega('insert into public.registros(loja_id, colecao, chave) select id, ''x'', ''x'' from ids where n = ''b''', 'permission denied', 'registros antigos fechados');
select nega('select criar_loja(''x'')', 'permission denied', 'criar_loja fechada');
select nega('select abrir_loja(''Outra'', ''Beto'')', 'ja_tem_loja', 'sem segundo teste');

-- Isolamento
select eu('a'); select s('[{"t":"cliente","i":"C1","op":"novo","d":{"id":"C1","nome":"Segredo de A"}},{"t":"produto","i":"P","op":"novo","d":{"sku":"P","si":10}},{"t":"caixa","i":"X1","op":"novo","d":{"id":"X1"}}]') is not null;
select eu('b'); select ck(s('[]')::text !~ 'Segredo' , 'B nao le A');
select s('[{"t":"cliente","i":"C1","op":"muda","d":{"nome":"invadido"}},{"t":"cliente","i":"C1","op":"apaga"},{"t":"mov","i":"M","op":"novo","d":{"sku":"P","qtd":-9}}]') is not null;
select ck((select count(*) from public.lojas) = 1 and (select count(*) from public.membros) = 1, 'B so ve a propria loja e equipe');
select eu('a'); select ck(reg(s('[]'), 'cliente', 'C1') -> 'd' ->> 'nome' = 'Segredo de A' and (reg(s('[]'), 'produto', 'P') -> 'd' ->> 'saldo')::int = 10, 'A segue intacta');

-- Plano sem o módulo não grava
select eu('f'); select adm_salva_cliente((select id from ids where n = 'a'), '{"plano":"essencial","situacao":"ativa"}');
select eu('a');
select ck((select (x -> 'x')::bool from (select reg(s('[{"t":"cliente","i":"C2","op":"novo","d":{"id":"C2"}}]', 9999), 'cliente', 'C2') x) q), 'plano sem vendas recusa cliente novo');
select ck(reg(s('[{"t":"cliente","i":"C1","op":"muda","d":{"nome":"mudou"}}]', 9999), 'cliente', 'C1') -> 'd' ->> 'nome' = 'Segredo de A', 'recusa mudanca e devolve o original');
select ck((reg(s('[{"t":"venda","i":"V1","op":"novo","d":{"id":"V1"}}]', 9999), 'venda', 'V1') ->> 'x')::bool, 'recusa venda de balcao');
select ck(reg(s('[{"t":"venda","i":"E1-0-0","op":"novo","d":{"id":"E1-0-0"}}]'), 'venda', 'E1-0-0') ->> 'x' = 'false', 'venda da expedicao passa');
select ck(not (reg(s('[{"t":"produto","i":"K","op":"novo","d":{"sku":"K","kit":[{"sku":"P","qtd":1}],"pc":{"Shopee":9}}}]'), 'produto', 'K') -> 'd') ?| array['kit','pc'], 'plano sem catalogo tira kit e preco por canal');
select ck(reg(s('[]'), 'cliente', 'C1') is not null, 'dado antigo continua legivel para exportar');
select eu('f'); select adm_salva_cliente((select id from ids where n = 'a'), '{"modulos":["vendas"]}');
select eu('a'); select ck(reg(s('[{"t":"cliente","i":"C2","op":"novo","d":{"id":"C2"}}]'), 'cliente', 'C2') ->> 'x' = 'false', 'modulo avulso libera');
select ck(minha_conta() -> 'modulos' = '["vendas"]', 'conta mostra os modulos');
select eu('f'); select adm_salva_cliente((select id from ids where n = 'a'), '{"modulos":null}');

-- Limite de pessoas (essencial: 3). A primeira entra pelo papel que a função `equipe` usa.
reset role; grant select on ids to service_role; set role service_role;
insert into membros(loja_id, user_id, papel, nome, login) select id, '00000000-0000-0000-0000-00000000000c', 'escritorio', 'Caio', 'caio' from ids where n = 'a';
reset role;
insert into membros(loja_id, user_id, papel, nome, login) select id, '00000000-0000-0000-0000-00000000000d', 'galpao', 'Dani', 'dani' from ids where n = 'a';
select nega('insert into membros(loja_id, user_id, papel) select id, ''00000000-0000-0000-0000-00000000000e'', ''galpao'' from ids where n = ''a''', 'limite_usuarios', 'quarta pessoa barrada');
select ck((loja_limites((select id from ids where n = 'a')) ->> 'max_usuarios')::int = 3, 'limites para as funcoes');

-- Acessos por pessoa
set role authenticated; select eu('f'); select adm_salva_cliente((select id from ids where n = 'a'), '{"plano":"completo"}');
select eu('c'); select ck(reg(s('[]'), 'caixa', 'X1') is null and reg(s('[]'), 'cliente', 'C1') is not null, 'escritorio padrao: ve clientes, nao ve caixa');
select nega('select muda_acesso(auth.uid(), ''admin'')', 'sem_permissao', 'funcionario nao se promove');
select eu('b'); select nega('select muda_acesso(''00000000-0000-0000-0000-00000000000c'', ''galpao'')', 'pessoa_nao_encontrada', 'B nao muda equipe de A');
select eu('a'); select nega('select muda_acesso(auth.uid(), ''galpao'')', 'conta_principal', 'dono nao se rebaixa');
select muda_acesso('00000000-0000-0000-0000-00000000000c', 'escritorio', '{financeiro}');
select eu('c'); select ck(reg(s('[]'), 'caixa', 'X1') is not null and reg(s('[]'), 'cliente', 'C1') is null, 'com acesso proprio: ve caixa, nao ve clientes');
select ck((reg(s('[{"t":"cliente","i":"C9","op":"novo","d":{"id":"C9"}}]', 9999), 'cliente', 'C9') ->> 'x')::bool, 'sem acesso a vendas nao grava cliente');
select ck(minha_conta() ->> 'perfil' = 'escritorio' and minha_conta() -> 'acessos' = '["financeiro"]' and not minha_conta() ? 'plano', 'conta do funcionario');
select eu('a'); select muda_acesso('00000000-0000-0000-0000-00000000000c', 'escritorio', '{}');
select eu('c'); select ck(minha_conta() -> 'acessos' = '[]' and reg(s('[]'), 'caixa', 'X1') is null, 'acesso vazio: so expedicao');

-- Vencimento
select eu('f'); select adm_salva_cliente((select id from ids where n = 'a'), jsonb_build_object('pago_ate', current_date - 3));
select eu('a'); select ck(minha_conta() ->> 'estado' = 'atrasada' and not s('[{"t":"cliente","i":"C3","op":"novo","d":{"id":"C3"}}]') ? 'parada', 'atraso dentro da carencia grava');
select eu('f'); select adm_salva_cliente((select id from ids where n = 'a'), jsonb_build_object('pago_ate', current_date - 30));
select eu('a'); select ck((s('[{"t":"cliente","i":"C4","op":"novo","d":{"id":"C4"}}]') ->> 'parada')::bool, 'parada nao grava');
select ck(reg(s('[]'), 'cliente', 'C1') is not null and reg(s('[]'), 'cliente', 'C4') is null and not privado.pode_foto(), 'parada ainda le, sem foto nova');
select nega('select muda_acesso(''00000000-0000-0000-0000-00000000000c'', ''galpao'')', 'assinatura_parada', 'parada nao mexe na equipe');
select eu('f'); select adm_pagamento((select id from ids where n = 'a'), 9900, current_date, current_date + 30, 'Pix');
select eu('a'); select ck(minha_conta() ->> 'estado' = 'ativa' and reg(s('[{"t":"cliente","i":"C4","op":"novo","d":{"id":"C4"}}]'), 'cliente', 'C4') ->> 'x' = 'false', 'pagou, voltou');

-- Painel não mostra dados da loja
select eu('f'); select ck(jsonb_array_length(adm_inicio() -> 'clientes') = 2 and adm_inicio()::text !~ 'Segredo' and adm_cliente((select id from ids where n = 'a'))::text !~ 'Segredo', 'painel ve cadastro e uso, nao os dados');
select ck(minha_conta() is null and s is null, 'administrador geral sem loja nao le loja') from (select null::text s) z;
select nega('select s(''[]'')', 'sem_loja', 'administrador geral nao sincroniza loja alheia');

-- Termos
select eu('a'); select ck(minha_conta() -> 'termos' = 'null', 'sem versao publicada nao pede aceite');
select eu('f'); select adm_salva_config((adm_inicio() -> 'config') || '{"termos_versao":"1","termos_url":"https://x.com/t","privacidade_url":"https://x.com/p"}');
select eu('a'); select ck(minha_conta() -> 'termos' ->> 'versao' = '1', 'pede aceite'); select aceita_termos('1'); select ck(minha_conta() -> 'termos' = 'null', 'aceite registrado');

-- Cadastro fechado, cliente criado pelo painel, encerramento
select eu('f'); select adm_salva_config((adm_inicio() -> 'config') || '{"cadastro_aberto":false}');
select eu('e'); select nega('select abrir_loja(''Loja E'', ''Eva'')', 'cadastro_fechado', 'cadastro fechado');
select eu('f'); select ck(adm_cria_cliente('00000000-0000-0000-0000-00000000000e', 'Loja E', 'Eva', 'profissional', 'ativa', null) is not null, 'painel cria cliente');
select eu('e'); select ck(minha_conta() ->> 'plano' = 'Profissional' and minha_conta() ->> 'perfil' = 'admin', 'cliente criado entra'); insert into ids select 'e', (minha_conta() ->> 'loja')::uuid;
select eu('c'); select nega('select pede_encerramento(true)', 'sem_permissao', 'so o titular encerra');
select eu('e'); select pede_encerramento(true); select ck(minha_conta() ->> 'encerrar' is not null, 'pedido de encerramento');
select eu('f'); select nega(format('select adm_apaga_cliente(%L, ''Loja E'')', (select id from ids where n = 'e')), 'cancele_antes', 'apagar exige cancelar');
select adm_salva_cliente((select id from ids where n = 'e'), '{"situacao":"cancelada"}');
select nega(format('select adm_apaga_cliente(%L, ''Loja'')', (select id from ids where n = 'e')), 'nome_nao_confere', 'apagar exige o nome');
select ck(adm_apaga_cliente((select id from ids where n = 'e'), 'loja e') = array['00000000-0000-0000-0000-00000000000e'::uuid], 'apaga e devolve os logins');
reset role; select ck((select count(*) from privado.auditoria where acao = 'apagou_cliente') = 1 and (select count(*) from privado.acessos where user_id::text like '%e') > 0 and not exists (select 1 from privado.sinc where loja_id = (select id from ids where n = 'e')), 'auditoria e registro de acesso ficam');
set role anon; select nega('select minha_conta()', 'permission denied', 'sem login nao entra'); select nega('select adm_inicio()', 'permission denied', 'sem login nao ve painel');
