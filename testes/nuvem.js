/* Testes da conta da loja com vários aparelhos. Precisa de um Postgres local.
   Rode com: BANCO=postgres://postgres@localhost:5432/teste npm run test:nuvem (o banco deve estar vazio) */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const RAIZ = path.join(__dirname, '..'), EST = 'skannio.nuvem.estado.v1';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };
let site, srv, browser, erros = [];
const aparelho = async () => {
  const ctx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block' });
  await ctx.addInitScript(u => { window.SKANNIO_NUVEM = u; const si = window.setInterval; window.minuto = []; window.setInterval = (f, t) => t === 60000 ? (window.minuto.push(f), 0) : si(f, t); }, srv.url);
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => erros.push(e.message)); await p.goto(site); return p;
};
const est = (p, k = EST) => p.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
/* Vendas ficam no arquivo grande do navegador; as recentes, no estado. */
const vendas = async p => { await p.waitForTimeout(500); return p.evaluate(() => new Promise(ok => { const r = indexedDB.open('skannio-nuvem'); r.onsuccess = () => { const q = r.result.transaction('vendas').objectStore('vendas').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; })); };
const saldo = async (p, sku) => (await est(p)).products.find(x => x.sku === sku).saldo;
const vai = (p, v, sub) => p.evaluate(([v, sub]) => { const b = document.createElement('button'); b.dataset.act = 'nav'; b.dataset.v = v; document.body.append(b); b.click(); b.remove(); if (sub) document.querySelector(`[data-act=sub][data-id="${sub}"]`).click(); }, [v, sub]);
const sinc = async (...ps) => { for (const p of [...ps, ...ps]) { await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForFunction(() => /^Sincronizado/.test(document.querySelector('#net').lastChild.textContent), null, { timeout: 8000 }); await p.waitForTimeout(150); } };
const bipa = async (p, sel, c) => { await p.fill(sel, c); await p.press(sel, 'Enter'); };
const importa = async (p, csv) => { await vai(p, 'pedidos', 'imp'); await p.fill('#csv', csv); await p.click('[data-act=imp-do]'); await p.click('[data-act=imp-ok]'); };
const etapa = async (p, n) => { await vai(p, 'bip'); await p.click(`[data-act=stage][data-v="${n}"]`); };
const entra = async (p, u, cod, pw) => { await p.fill('#l_user', u); if (cod) await p.fill('#l_cod', cod); await p.fill('#l_pw', pw); await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])'); };
const vende = async (p, ean, n) => { await vai(p, 'vendas', 'b'); for (let i = 0; i < n; i++) await bipa(p, '#vndIn', ean); await p.click('[data-act=cart-do]'); };
const passo = async (nome, f) => { try { await f(); assert.deepEqual(erros, []); console.log('ok   ', nome); } catch (e) { console.log('FALHA', nome, '\n     ', String(e.stack).split('\n').slice(0, 8).join('\n      ')); throw e; } };

(async () => {
  srv = await require('./servidor')(process.env.BANCO);
  const web = http.createServer((q, r) => { let f = path.join(RAIZ, path.normalize(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
  site = `http://localhost:${web.address().port}/`; browser = await chromium.launch();
  let a, b, g, cod, ruim = 0;
  try {
    await passo('leva os dados do aparelho para a conta da loja', async () => {
      a = await aparelho(); await a.click('[data-act=lg][data-v=local]');
      await a.fill('#s_nome', 'Ana'); await a.fill('#s_login', 'ana'); await a.fill('#s_pw', 'segredo1'); await a.fill('#s_pw2', 'segredo1'); await a.click('#l_btn'); await a.waitForSelector('#shell:not([hidden])');
      await vai(a, 'hoje'); await a.click('.banner button'); if (await a.locator('[data-act=empty-do]').count()) await a.click('[data-act=empty-do]');
      for (const [n, s, e] of [['Vaso', 'V1', '7890000000011'], ['Manta', 'M1', '7890000000028']]) { await vai(a, 'est', 'n'); await a.fill('[data-m="np.nome"]', n); await a.fill('[data-m="np.sku"]', s); await a.fill('[data-m="np.ean"]', e); await a.fill('[data-m="np.preco"]', '50'); await a.fill('[data-m="np.custo"]', '20'); await a.click('[data-form=newprod] [type=submit]'); }
      await vai(a, 'est', 's'); await a.click('[data-act=prod][data-id=V1]'); await a.fill('#pc_q', '40'); await a.click('[data-form=conta-est] [type=submit]');
      await importa(a, 'pedido;canal;produto;codigo;coleta;sku;quantidade\nA1;Outro;Vaso;BR111111111111;G1;V1;2');
      await vai(a, 'int', 'n'); await a.click('[data-act=nvconta][data-v=criar]'); await a.fill('#n_loja', 'Casa Teste'); await a.fill('#n_nome', 'Ana Souza'); await a.fill('#n_email', 'ana@teste.com'); await a.fill('#n_pw', 'segredo1'); assert.ok(await a.isChecked('#n_leva')); await a.click('#l_btn'); await a.waitForSelector('#shell:not([hidden])');
      await sinc(a); const s = await est(a); assert.equal(await saldo(a, 'V1'), 40); assert.equal(s.orders.length, 1);
    });
    await passo('administrador cria a equipe e cada um entra com o código', async () => {
      for (const [n, l, pf] of [['Beto', 'beto', 'admin'], ['Galo', 'galo', 'galpao'], ['Edu', 'edu', 'escritorio']]) { await vai(a, 'users', 'n'); await a.fill('#nu_nome', n); await a.fill('#nu_login', l); await a.fill('#nu_pw', 'segredo1'); await a.selectOption('#nu_perfil', pf); await a.click('[data-form=newuser] [type=submit]'); await a.waitForSelector(`td:text-is("${l}")`); }
      cod = await a.textContent('.note .mono'); b = await aparelho(); g = await aparelho(); await entra(b, 'beto', cod, 'segredo1'); await entra(g, 'galo', cod, 'segredo1'); await sinc(b, g);
      assert.equal(await saldo(b, 'V1'), 40); assert.equal((await est(g)).orders[0].id, 'A1'); assert.match(await g.textContent('#view h1'), /Bipagem/);
    });
    await passo('central só libera o canal que o servidor confirma', async () => {
      let vendeu = 2, canc = [], novos = [], recusa = {}; const ras = []; const env = [], cx = {}, cab = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, J = (r, x) => r.fulfill({ status: 200, headers: cab, json: x });
      await a.route('**/rest/v1/conexoes*', r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 200, headers: cab }) : J(r, Object.values(cx)));
      await a.route('**/functions/v1/conectores', r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cab }); const c = r.request().postDataJSON();
        if (c.acao === 'info') return J(r, { app: { sp: true, nv: false, ml: false, bling: false } }); if (c.acao === 'pedidos') return J(r, { linhas: novos.map(n => ({ pedido: n, codigo: 'WOO' + n + '00', produto: 'Vaso', sku: 'V1', qtd: 1, canal: 'Loja própria', coleta: 'PAC', rastreio: '', status: 'pago' })), refs: Object.fromEntries(novos.map(n => [n, 'loja.exemplo|7' + n])), cancelados: canc, espera: [{ pedido: 'W1', sku: 'V1', nome: 'Vaso', qtd: vendeu }] }); if (c.acao === 'rastreio') { ras.push(c.itens); return J(r, { resto: [], feitos: c.itens.map(i => recusa[i.pedido] ? { pedido: i.pedido, st: 'erro', msg: recusa[i.pedido] } : { pedido: i.pedido, st: 'ok' }) }); } if (c.acao === 'estoque') { env.push(c); const resto = env.length === 1 ? ['V1'] : []; return J(r, { prox: null, resto, feitos: c.itens.filter(i => !resto.includes(i.sku)).map(i => ({ sku: i.sku, st: i.sku === 'V1' ? 'ok' : 'nao', refs: i.sku === 'V1' ? ['7'] : [] })) }); }
        if (c.acao === 'desconectar') delete cx[c.conector]; if (c.acao === 'salvar') { assert.deepEqual(Object.keys(c.segredos).sort(), ['consumer_key', 'consumer_secret', 'url']); cx.woo = { conector: 'woo', status: 'conectado', conta: 'loja.exemplo', tem_chaves: true }; } return J(r, { ok: true }); });
      cx.nv = { conector: 'nv', status: 'erro', erro: 'O acesso expirou.', tem_chaves: true }; await vai(a, 'int', 'c'); await a.click('[data-act=ig-f][data-v=dir]'); await a.waitForSelector('.ig:has-text("Shopee")');
      assert.deepEqual((await a.locator('.ig b').allTextContents()).sort(), ['Nuvemshop', 'Shopee', 'Tiny / Olist', 'WooCommerce']); await a.click('.ig:has-text("Shopee")'); assert.ok(await a.isVisible('[data-act=cx-aut][data-id=sp]')); await a.click('[data-act=ig-x]');
      await a.click('.ig:has-text("Nuvemshop")'); await a.click('[data-act=cx-desc]'); await a.click('[data-act=cx-desc-do]'); await a.waitForSelector('text=Falta o cadastro do aplicativo do Skannio na Nuvemshop'); await a.click('[data-act=ig-x]');
      await a.click('.ig:has-text("WooCommerce")'); for (const [k, v] of [['url', 'https://loja.exemplo'], ['consumer_key', 'ck_1'], ['consumer_secret', 'cs_1']]) await a.fill(`[data-cx=woo][data-k=${k}]`, v); await a.click('[data-act=cx-salvar]'); await a.waitForSelector('[data-act=cx-buscar][data-id=woo]');
      /* Envio de estoque: desconta o que o canal vendeu e ainda não chegou, repete o que faltou e só manda sozinho o que mudou. */
      const s0 = (await est(a)).products.find(x => x.sku === 'V1').saldo; assert.equal(await a.locator('[data-cxest]').count(), 0); await a.fill('[data-igr=res]', '1'); await a.press('[data-igr=res]', 'Tab');
      await a.click('[data-act=cx-env]'); assert.equal(env.length, 0); if (process.env.FOTOS) await a.screenshot({ path: process.env.FOTOS + '/envio-confirma.png', fullPage: true }); await a.click('[data-act=cx-env-do]'); await a.waitForSelector('text=Último envio');
      const q = i => i.itens.find(x => x.sku === 'V1'), total = (await est(a)).products.length, res = (await est(a)).orders.filter(o => o.etapa < 2 && o.itens.some(i => i.sku === 'V1')).reduce((n, o) => n + o.itens.filter(i => i.sku === 'V1').reduce((m, i) => m + i.qtd, 0), 0);
      assert.equal(env.length, 2); assert.equal(env[0].itens.length, total); assert.deepEqual(env[1].itens.map(x => x.sku), ['V1']); assert.equal(q(env[0]).qtd, s0 - res - 2 - 1); assert.equal(q(env[0]).preco, undefined);
      await a.setViewportSize({ width: 390, height: 844 }); await a.click('.cxenv summary'); assert.ok(await a.evaluate(() => document.documentElement.scrollWidth) <= 390); if (process.env.FOTOS) { await a.waitForTimeout(3500); await a.locator('.cxenv').screenshot({ path: process.env.FOTOS + '/envio-celular.png' }); } await a.setViewportSize({ width: 1280, height: 720 });
      const minuto = async () => { await a.evaluate(() => window.minuto.forEach(f => f())); await a.waitForTimeout(400); }; await a.check('[data-cxest=woo]'); await minuto(); assert.equal(env.length, 2);
      await a.evaluate(() => { const x = Date.now; Date.now = () => x() + 16 * 60000; }); vendeu = 5; await minuto(); assert.equal(env.length, 3); assert.deepEqual(env[2].itens.map(x => [x.sku, x.qtd, x.refs]), [['V1', s0 - res - 5 - 1, ['7']]]);
      /* Cancelado no canal cai aqui uma vez só; mesmo número com outro produto não cai. */
      await importa(a, 'pedido;canal;codigo;sku;produto;quantidade\n901;Loja própria;ZC000001;V1;Vaso;1\n902;Loja própria;ZC000002;V1;Vaso;1'); canc = [{ pedido: '901', skus: ['v1'] }, { pedido: '902', skus: ['OUTRO'] }]; await vai(a, 'int', 'c'); await a.click('[data-act=cx-buscar]'); await a.waitForSelector('text=1 pedido cancelado no WooCommerce');
      const c9 = async id => !!(await est(a)).orders.find(o => o.id === id).canc; assert.deepEqual([await c9('901'), await c9('902')], [true, false]);
      const tira = v => a.evaluate(([v]) => { const b = document.createElement('button'); b.dataset.act = v; b.dataset.id = '901'; document.body.append(b); b.click(); b.remove(); }, [v]); await tira('ped-reat'); await a.keyboard.press('Escape'); await vai(a, 'int', 'c'); await a.click('[data-act=cx-buscar]'); await a.waitForTimeout(400); assert.equal(await c9('901'), false);
      for (const id of ['901', '902']) await a.evaluate(id => { const b = document.createElement('button'); b.dataset.act = 'ped-canc-do'; b.dataset.id = id; document.body.append(b); b.click(); b.remove(); }, id); await a.keyboard.press('Escape'); await vai(a, 'int', 'c');
      /* Rastreio: só vai o que foi conferido, com a origem que veio da loja; o recusado aparece e volta a tentar; o automático não repete. */
      const bt = (act, d = {}) => a.evaluate(([v, d]) => { const b = document.createElement('button'); b.dataset.act = v; Object.assign(b.dataset, d); document.body.append(b); b.click(); b.remove(); }, [act, d]), foto = async n => { if (process.env.FOTOS) { await a.waitForTimeout(3500); await a.locator('.cxras').screenshot({ path: `${process.env.FOTOS}/rastreio-${n}.png` }); } };
      const volta = async () => { await vai(a, 'int', 'c'); await bt('ig', { id: 'woo' }); }, rastreia = async (id, v) => { await vai(a, 'pedidos', 'l'); await bt('rast-ed', { id }); await a.fill(`[data-rast="${id}"]`, v); await a.press(`[data-rast="${id}"]`, 'Tab'); }, confere = async id => { for (const v of ['1', '2']) { await vai(a, 'bip'); await bt('stage', { v }); await a.fill('#scanIn', 'WOO' + id + '00'); await a.press('#scanIn', 'Enter'); await a.waitForTimeout(250); } };
      canc = []; novos = ['911', '912', '913']; await volta(); await a.click('[data-act=cx-buscar]'); await a.click('[data-act=imp-ok]'); novos = []; assert.equal((await est(a)).orders.find(o => o.id === '911').org, 'woo|loja.exemplo|7911');
      await rastreia('911', 'aa111br'); await rastreia('912', 'AA222BR'); await rastreia('913', 'AA333BR'); await volta(); assert.match(await a.textContent('.cxras'), /Nenhum rastreio esperando/); await confere('911'); await confere('912'); await volta();
      assert.equal(await a.locator('[data-cxras]').count(), 0); await a.click('[data-act=cx-ras]'); assert.equal(ras.length, 0); await foto('confirma'); recusa = { 912: 'O pedido está cancelado ou reembolsado no WooCommerce.' }; await a.click('[data-act=cx-ras-do]'); await a.waitForSelector('.cxras >> text=1 pedido não foi aceito');
      assert.deepEqual(ras, [[{ pedido: '911', ref: 'loja.exemplo|7911', codigo: 'AA111BR' }, { pedido: '912', ref: 'loja.exemplo|7912', codigo: 'AA222BR' }]]); await a.setViewportSize({ width: 390, height: 844 }); assert.ok(await a.evaluate(() => document.documentElement.scrollWidth) <= 390); await foto('celular'); await a.setViewportSize({ width: 1280, height: 720 });
      await vai(a, 'pedidos', 'l'); assert.match(await a.textContent('tr:has([data-id="911"])'), /Enviado à loja/); assert.match(await a.textContent('tr:has([data-id="912"])'), /A loja não recebeu/); assert.doesNotMatch(await a.textContent('tr:has([data-id="913"])'), /Enviado à loja|não recebeu/);
      await volta(); await a.uncheck('[data-cxest=woo]'); await a.check('[data-cxras=woo]'); await minuto(); assert.equal(ras.length, 1); recusa = {}; await a.evaluate(() => { const x = Date.now; Date.now = () => x() + 16 * 60000; }); await minuto(); assert.deepEqual(ras[1].map(i => i.pedido), ['912']);
      await a.evaluate(() => { const x = Date.now; Date.now = () => x() + 16 * 60000; }); await minuto(); assert.equal(ras.length, 2); assert.match(await a.textContent('.cxras'), /2 pedidos em dia/); await sinc(a, b); assert.equal((await est(b)).orders.find(o => o.id === '913').org, 'woo|loja.exemplo|7913');
      for (const id of ['911', '912', '913']) await bt('ped-canc-do', { id }); await bt('go-import', { id: 'csv' }); await a.keyboard.press('Escape'); await vai(a, 'int', 'c'); await bt('ig', { id: 'woo' });
      await a.fill('[data-igr=res]', '0'); await a.press('[data-igr=res]', 'Tab');
      await a.click('[data-act=ig-x]'); await a.click('[data-act=ig-f][data-v=""]'); assert.match(await a.textContent('#iglista'), /^Em uso.*?WooCommerce.*?Conectado/); await a.unroute('**/rest/v1/conexoes*'); await a.unroute('**/functions/v1/conectores');
    });
    await passo('vínculo de produto chega e sai no outro aparelho', async () => {
      const vinc = async () => (await est(b)).products.find(x => x.sku === 'V1').vinc;
      await importa(a, 'pedido;canal;codigo;sku;produto;quantidade\nVC1;Magalu;ZZ000009;AN-9;Vaso do canal;1'); await vai(a, 'int', 'v'); await a.fill('.vcl input', 'V1 · Vaso'); await a.click('[data-act=ig-vc]'); await sinc(a, b); assert.deepEqual(await vinc(), ['AN-9']); assert.equal((await est(b)).orders.find(o => o.id === 'VC1').itens[0].sku, 'V1');
      await vai(a, 'int', 'c'); await a.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'ig'; b.dataset.id = 'sp'; document.body.append(b); b.click(); b.remove(); }); await a.selectOption('[data-igr=canc]', ''); await sinc(a, b); assert.deepEqual((await est(b)).regras, { sp: { nc: true } });
      await vai(b, 'int', 'v'); await b.click('[data-act=ig-vx]'); await sinc(b, a); assert.equal((await est(a)).products.find(x => x.sku === 'V1').vinc, undefined);
      await vai(a, 'pedidos', 'l'); await a.evaluate(() => { for (const x of ['ped-canc', 'ped-canc-do']) { const e = document.createElement('button'); e.dataset.act = x; e.dataset.id = 'VC1'; document.body.append(e); e.click(); e.remove(); } }); await a.click('#painel [data-act=painel-x]'); await sinc(a, b);
    });
    await passo('dois aparelhos vendem o mesmo item e o saldo bate', async () => {
      await vende(a, '7890000000011', 4); await vende(b, '7890000000011', 5); await sinc(a, b, a, g);
      for (const p of [a, b, g]) assert.equal(await saldo(p, 'V1'), 31);
      assert.equal((await vendas(g)).length, 0); assert.equal((await vendas(b)).length, 2);
    });
    await passo('bipagem sem internet sobe quando a conexão volta', async () => {
      await etapa(a, 1); await bipa(a, '#scanIn', 'BR111111111111'); await sinc(a, g);
      await g.context().setOffline(true); await vai(g, 'bip'); await bipa(g, '#scanIn', 'BR111111111111'); assert.equal(await saldo(g, 'V1'), 29); await g.waitForTimeout(500); assert.match(await g.textContent('#net'), /para enviar/);
      assert.equal(await saldo(a, 'V1'), 31); await g.context().setOffline(false); await sinc(g, a, b);
      for (const p of [a, b, g]) { assert.equal(await saldo(p, 'V1'), 29); assert.equal((await est(p)).orders[0].etapa, 2); }
      assert.equal((await vendas(a)).filter(v => v.pedido === 'A1').length, 1);
    });
    await passo('mesmo pedido conferido em dois aparelhos baixa uma vez', async () => {
      await importa(a, 'pedido;canal;produto;codigo;coleta;sku;quantidade\nA2;Outro;Vaso;BR222222222222;G1;V1;3\nA3;Outro;Vaso;BR333333333333;G1;V1;1'); await etapa(a, 1); await bipa(a, '#scanIn', 'BR222222222222'); await bipa(a, '#scanIn', 'BR333333333333'); await sinc(a, b, g);
      await b.context().setOffline(true); await g.context().setOffline(true); await etapa(b, 2); await bipa(b, '#scanIn', 'BR222222222222'); await vai(g, 'bip'); await bipa(g, '#scanIn', 'BR222222222222');
      await b.context().setOffline(false); await g.context().setOffline(false); await sinc(b, g, a, b);
      for (const p of [a, b, g]) assert.equal(await saldo(p, 'V1'), 26); assert.equal((await vendas(a)).filter(v => v.pedido === 'A2').length, 1);
    });
    await passo('desfazer a conferência devolve em todos', async () => {
      await etapa(a, 2); await bipa(a, '#scanIn', 'BR333333333333'); await sinc(a, b); assert.equal(await saldo(b, 'V1'), 25);
      await a.click('[data-act=undo]'); await sinc(a, b, g); for (const p of [a, b, g]) assert.equal(await saldo(p, 'V1'), 26); assert.equal((await vendas(b)).filter(v => v.pedido === 'A3').length, 0);
      await bipa(a, '#scanIn', 'BR333333333333'); await sinc(a, b); assert.equal(await saldo(b, 'V1'), 25);
    });
    await passo('compra recebida nos dois aparelhos entra uma vez', async () => {
      await vai(a, 'compras', 'r'); await a.selectOption('#ff', 'all'); await a.evaluate(() => { const e = document.querySelector('[data-sug=M1]'); e.value = 10; e.dispatchEvent(new Event('change', { bubbles: true })); }); await a.evaluate(() => { const e = document.querySelector('[data-sug=V1]'); e.value = 0; e.dispatchEvent(new Event('change', { bubbles: true })); }); await a.click('[data-act=oc-gen]'); await sinc(a, b);
      for (const p of [a, b]) { await p.context().setOffline(true); await vai(p, 'compras', 'o'); await p.click('[data-act=oc-sel]'); await p.click('[data-act=oc-rec]'); } for (const p of [a, b]) await p.context().setOffline(false);
      await sinc(a, b, a); for (const p of [a, b]) { assert.equal(await saldo(p, 'M1'), 10); assert.equal((await est(p)).contas.length, 1); }
    });
    await passo('escritório não recebe contas e galpão não cadastra venda', async () => {
      const e = await aparelho(); await entra(e, 'edu', cod, 'segredo1'); await sinc(e, g); const s = await est(e); assert.equal(s.contas.length, 0); assert.ok(s.compras.length); assert.ok(s.products.length); assert.equal((await est(g)).compras.length, 0); await e.context().close();
    });
    await passo('foto da devolução aparece no outro aparelho', async () => {
      await vai(g, 'dev'); await bipa(g, '#devIn', 'BR111111111111');
      const jpg = await g.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 40, 40); return c.toDataURL('image/jpeg').split(',')[1]; });
      await g.setInputFiles('input[type=file][accept*=image]', { name: 'f.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') }); await g.waitForTimeout(400); await g.click('[data-form=devreg] [type=submit]'); await sinc(g, a);
      assert.equal(Object.keys(srv.fotos).length, 1); const r = (await est(a)).returns[0]; assert.equal(r.fotos.length, 1); await vai(a, 'dev', 'f'); await a.waitForTimeout(500);
    });
    await passo('os dois fecham o dia e cada pedido sai uma vez', async () => {
      for (const p of [a, b]) await p.context().setOffline(true);
      for (const p of [a, b]) { await vai(p, 'fechar', 'r'); await p.click('[data-act=close-ask]'); await p.click('[data-act=close-do]'); await p.waitForTimeout(600); }
      for (const p of [a, b]) await p.context().setOffline(false); await sinc(a, b, g, a, b); await a.waitForTimeout(600);
      const { rows } = await srv.db.query("select dados from privado.sinc where tipo='dia' and not apagado"); assert.equal(rows.length, 1); assert.equal(rows[0].dados.orders.length, 3);
      for (const p of [a, b, g]) assert.equal((await est(p)).orders.length, 0);
      await b.reload(); await b.waitForSelector('#shell:not([hidden])'); await b.waitForTimeout(600); await vai(b, 'hist'); assert.equal(await b.locator('[data-act=hist-view]').count(), 1);
    });
    await passo('senha trocada e pessoa removida perde o acesso', async () => {
      await vai(b, 'conta'); await b.fill('#mp_old', 'segredo1'); await b.fill('#mp_new', 'novasenha2'); await b.fill('#mp_new2', 'novasenha2'); await b.click('[data-form=mypw] [type=submit]'); await b.waitForSelector('text=Senha alterada');
      await vai(a, 'users', 'e'); await a.waitForSelector('text=galo'); const id = await a.evaluate(() => [...document.querySelectorAll('tr')].find(t => /galo/.test(t.textContent)).querySelector('[data-act=user-del]').getAttribute('data-id'));
      await a.click(`[data-act=user-del][data-id="${id}"]`); await a.click(`[data-act=user-del-do][data-id="${id}"]`); await a.waitForSelector('text=Usuário removido');
      await g.evaluate(() => window.dispatchEvent(new Event('online'))); await g.waitForSelector('#login:not([hidden])'); assert.match(await g.textContent('#l_err'), /removido/);
    });
    await passo('apagar os dados da loja limpa os dois aparelhos', async () => {
      await vai(a, 'int', 'n'); await a.click('details.ajuda summary'); await a.fill('#zeraTxt', 'apagar'); await a.click('[data-act=nvzera]'); await a.waitForTimeout(500); await sinc(a, b); for (const p of [a, b]) { const s = await est(p); assert.equal(s.products.length + s.orders.length + s.contas.length, 0); }
    });
    await passo('sair e entrar de novo com e-mail', async () => { await a.click('[data-act=logout]'); await a.waitForSelector('#login:not([hidden])'); await entra(a, 'ana@teste.com', '', 'segredo1'); await sinc(a); });
  } catch (e) { ruim = 1; if (process.env.FOTO) for (const [n, p] of Object.entries({ a, b, g })) if (p) await p.screenshot({ path: `${process.env.FOTO}/x-${n}.png` }).catch(() => {}); }
  await browser.close(); web.close(); await srv.fecha(); console.log(ruim ? 'Parou na falha' : 'Tudo certo'); process.exit(ruim);
})();
