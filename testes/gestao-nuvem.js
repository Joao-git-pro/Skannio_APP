/* Gestão comercial com dois aparelhos na conta da loja. Precisa de um Postgres local vazio, como o nuvem.js:
   BANCO=postgres://postgres@localhost:5432/teste npm run test:gestao-nuvem */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const RAIZ = path.join(__dirname, '..'), EST = 'skannio.nuvem.estado.v1', MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const est = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), EST);
const vai = (p, v, sub) => p.evaluate(([v, sub]) => { const b = document.createElement('button'); b.dataset.act = 'nav'; b.dataset.v = v; document.body.append(b); b.click(); b.remove(); if (sub) document.querySelector(`[data-act=sub][data-id="${sub}"]`).click(); }, [v, sub]);
const sinc = async (...ps) => { for (const p of [...ps, ...ps]) { await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForFunction(() => /^Sincronizado/.test(document.querySelector('#net').lastChild.textContent)); await p.waitForTimeout(150); } };
const saldo = async (p, k) => (await est(p)).products.find(x => x.sku === k).saldo;
const pedido = async (p, nome) => { await vai(p, 'pv'); await p.click('[data-act=x-novo][data-v=ped]'); await p.fill('#xitem', 'V1'); await p.press('#xitem', 'Enter'); await p.fill('[data-m="pvE.nome"]', nome); await p.click('[data-act=x-pv-ok][data-v=aprovado]'); };
(async () => {
  const srv = await require('./servidor')(process.env.BANCO), browser = await chromium.launch(), erros = [];
  const web = http.createServer((q, r) => { let f = path.join(RAIZ, path.normalize(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
  const aparelho = async () => { const c = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block' }); await c.addInitScript(u => { window.SKANNIO_NUVEM = u; }, srv.url); const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => erros.push(e.message)); await p.goto(`http://localhost:${web.address().port}/`); return p; };
  const entra = async (p, u, cod) => { await p.fill('#l_user', u); await p.fill('#l_cod', cod); await p.fill('#l_pw', 'segredo1'); await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])'); };
  let ruim = 0; const passo = async (n, f) => { await f(); assert.deepEqual(erros, []); console.log('ok   ', n); };
  try {
    const a = await aparelho(); let b, g;
    await passo('cadastros feitos no aparelho sobem com a conta', async () => {
      await a.click('[data-act=lg][data-v=local]'); for (const [k, v] of [['nome', 'Ana'], ['login', 'ana'], ['pw', 'segredo1'], ['pw2', 'segredo1']]) await a.fill('#s_' + k, v); await a.click('#l_btn'); await a.waitForSelector('#shell:not([hidden])');
      await a.click('.banner button'); if (await a.locator('[data-act=empty-do]').count()) await a.click('[data-act=empty-do]');
      await vai(a, 'est', 'n'); for (const [k, v] of [['nome', 'Vaso'], ['sku', 'V1'], ['ean', '7890000000011'], ['preco', '50'], ['custo', '20']]) await a.fill(`[data-m="np.${k}"]`, v); await a.click('[data-form=newprod] [type=submit]');
      await vai(a, 'est', 's'); await a.click('[data-act=prod][data-id=V1]'); await a.fill('#pc_q', '20'); await a.click('[data-form=conta-est] [type=submit]'); await a.waitForTimeout(300); if (await a.isVisible('[data-act=painel-x]')) await a.click('[data-act=painel-x]');
      await vai(a, 'cat', 'k'); for (const [k, v] of [['nome', 'Par de vasos'], ['sku', 'K1'], ['preco', '90']]) await a.fill(`[data-m="kit.${k}"]`, v); await a.fill('#xk_q', '2'); await a.click('[data-form=x-kit-i] [type=submit]'); await a.click('[data-act=x-kit-ok]');
      await vai(a, 'int', 'n'); await a.click('[data-act=nvconta][data-v=criar]'); for (const [k, v] of [['loja', 'Casa'], ['nome', 'Ana'], ['email', 'ana@teste.com'], ['pw', 'segredo1']]) await a.fill('#n_' + k, v); await a.click('#l_btn'); await a.waitForSelector('#shell:not([hidden])');
      for (const [n, pf] of [['beto', 'admin'], ['galo', 'galpao']]) { await vai(a, 'users', 'n'); await a.fill('#nu_nome', n); await a.fill('#nu_login', n); await a.fill('#nu_pw', 'segredo1'); await a.selectOption('#nu_perfil', pf); await a.click('[data-form=newuser] [type=submit]'); await a.waitForSelector(`td:text-is("${n}")`); }
      const cod = await a.textContent('.note .mono'); b = await aparelho(); g = await aparelho(); await entra(b, 'beto', cod); await entra(g, 'galo', cod); await sinc(a, b, g);
      assert.equal(await saldo(b, 'V1'), 20); assert.equal(await saldo(b, 'K1'), 10); assert.equal((await est(b)).products.find(p => p.sku === 'K1').kit[0].qtd, 2);
    });
    await passo('mesmo número feito sem internet não mistura pacotes', async () => {
      for (const p of [a, b]) await p.context().setOffline(true);
      for (const [p, n] of [[a, 'Lia'], [b, 'Rui']]) { await pedido(p, n); await p.click('[data-act=x-pv-exp]'); await p.click('[data-act=painel-x]'); }
      for (const p of [a, b]) await p.context().setOffline(false); await sinc(a, b, a, g);
      for (const p of [a, b]) { const s = await est(p); assert.equal(s.pvendas.length, 2); assert.equal(s.orders.length, 2); assert.equal(s.clientes.length, 2); }
      const s = await est(g); assert.equal(s.orders.length, 2); assert.equal(s.pvendas.length + s.clientes.length, 0);
    });
    await passo('venda do kit, contas, caixa e depósito chegam ao outro aparelho', async () => {
      await vai(a, 'caixa'); await a.fill('[data-m="ncx.nome"]', 'Banco'); await a.click('[data-form=x-cx] [type=submit]'); await vai(a, 'est', 'd'); await a.fill('#xdep', 'Loja'); await a.press('#xdep', 'Enter'); await a.fill('[data-m="tr.qtd"]', '4'); await a.click('[data-form=x-transf] [type=submit]');
      await vai(a, 'pv'); await a.click('[data-act=x-novo][data-v=ped]'); await a.fill('#xitem', 'K1'); await a.press('#xitem', 'Enter'); await a.click('[data-act=x-pv-ok][data-v=aprovado]'); await a.click('[data-act=x-pv-ct]'); await a.click('[data-act=x-pv-dir]'); await a.waitForTimeout(700);
      await sinc(a, b, g); const s = await est(b); assert.equal(await saldo(b, 'V1'), 18); assert.equal(await saldo(g, 'V1'), 18); assert.equal(await saldo(b, 'K1'), 9); assert.equal(s.contas.length, 1); assert.equal(s.caixas.length, 1); assert.equal(s.transf.length, 1); assert.equal(s.deps[0].nome, 'Loja');
    });
    await passo('cancelar no outro aparelho devolve em todos', async () => {
      const o = (await est(b)).pvendas.find(x => x.dir); await vai(b, 'pv'); await b.click(`[data-act=x-pv][data-id="${o.id}"]`); await b.click('[data-act=x-pv-can]'); await b.click('[data-act=x-pv-can]'); await b.waitForTimeout(700); await sinc(b, a, g);
      for (const p of [a, b, g]) assert.equal(await saldo(p, 'V1'), 20); const s = await est(a); assert.equal(s.contas.length, 0); assert.equal(s.pvendas.find(x => x.id === o.id).st, 'cancelado');
    });
    await passo('dados da nota fiscal chegam ao outro aparelho e ninguém os apaga', async () => {
      await vai(a, 'pv', 'n'); await a.click('[data-act=x-nf-ex]'); await vai(a, 'est', 's'); await a.click('[data-act=prod][data-id=V1]'); await a.fill('[name=ncm]', '69111010'); await a.click('[data-form=edit-prod] [type=submit]');
      await vai(a, 'cli'); await a.click('[data-act=x-cli]:not([data-id=""])'); await a.fill('[name=bairro]', 'Centro'); await a.fill('[name=nro]', '10'); await a.click('[data-form=x-cli] [type=submit]');
      await vai(a, 'pv', 'p'); await a.click(`[data-act=x-pv][data-id="${(await est(a)).pvendas.find(x => x.st === 'aprovado').id}"]`); await a.click('[data-act=x-pix]'); await a.fill('[name=chave]', 'ana@teste.com'); await a.selectOption('[name=tipo]', 'email'); await a.fill('[name=nome]', 'Ana'); await a.fill('[name=cidade]', 'Curitiba'); await a.click('[data-form=x-pix] [type=submit]'); await a.click('[data-act=painel-x]');
      await sinc(a, b, g); await vai(b, 'est', 's'); await b.click('[data-act=prod][data-id=V1]'); await b.fill('#pe_preco', '55'); await b.click('[data-form=edit-prod] [type=submit]'); await sinc(b, g, a);
      for (const p of [a, b]) { const s = await est(p); assert.equal(s.fis.doc, '11222333000181'); assert.equal(s.fis.ex, 1); assert.equal(s.pix.chave, 'ana@teste.com'); const v = s.products.find(x => x.sku === 'V1'); assert.equal(v.fis.ncm, '69111010'); assert.equal(v.preco, 55); assert.ok(s.clientes.some(c => c.bairro === 'Centro' && c.nro === '10')); }
    });
    await passo('aparelho que ignorou os tipos novos busca tudo de novo uma vez', async () => {
      await b.evaluate(k => new Promise(ok => { const s = JSON.parse(localStorage.getItem(k)); s.pvendas = []; s.clientes = []; const r = indexedDB.open('skannio-nuvem'); r.onsuccess = () => { const t = r.result.transaction('sync', 'readwrite'), o = t.objectStore('sync'); o.getAllKeys().onsuccess = e => e.target.result.filter(x => /^(venda_ped|cliente)\|/.test(x)).forEach(x => o.delete(x)); o.get('#').onsuccess = e => { const v = e.target.result; delete v.v.tipos; o.put(v); }; t.oncomplete = () => { r.result.close(); window.addEventListener('pagehide', () => localStorage.setItem(k, JSON.stringify(s))); ok(); }; }; }), EST);
      await b.reload(); await b.waitForSelector('#shell:not([hidden])'); await sinc(b); const s = await est(b); assert.equal(s.pvendas.length, 3); assert.equal(s.clientes.length, 2); assert.equal(await saldo(b, 'V1'), 20);
    });
  } catch (e) { ruim = 1; console.log('FALHA', String(e.stack).split('\n').slice(0, 9).join('\n'), erros); }
  await browser.close(); web.close(); await srv.fecha(); console.log(ruim ? 'Parou na falha' : 'Tudo certo'); process.exit(ruim);
})();
