/* Testes da central de integrações, com a nuvem imitada. Rode com: npm run test:integracoes */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const RAIZ = path.join(__dirname, '..'), MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }, F = process.env.FOTOS;
const vai = p => p.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'nav'; b.dataset.v = 'int'; document.body.append(b); b.click(); b.remove(); });
const vendas = (p, id) => p.evaluate(async id => { for (const { name } of await indexedDB.databases()) { const l = await new Promise(ok => { const r = indexedDB.open(name); r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains('vendas')) return ok(null); const q = d.transaction('vendas').objectStore('vendas').getAll(); q.onsuccess = () => { d.close(); ok(q.result); }; }; }); if (l) return l.filter(v => v.pedido === id).map(v => v.qtd); } }, id);
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(RAIZ, path.normalize(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
  const base = `http://localhost:${srv.address().port}/`, browser = await chromium.launch(); let ruim = 0;
  const caso = async (nome, viewport, f) => {
    const ctx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block', viewport }), p = await ctx.newPage(), erros = []; p.setDefaultTimeout(8000); p.on('pageerror', e => erros.push(e.message));
    try {
      await p.goto(base); await p.click('[data-act=lg][data-v=local]'); for (const [k, v] of [['nome', 'Ana'], ['login', 'ana'], ['pw', 'segredo1'], ['pw2', 'segredo1']]) await p.fill('#s_' + k, v); await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])'); await vai(p);
      await f(p); assert.deepEqual(erros, []); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= viewport.width, 'largura'); console.log('ok   ', nome);
    } catch (e) { ruim++; console.log('FALHA', nome, String(e.stack).split('\n').slice(0, 6).join('\n'), erros); } await ctx.close();
  };
  const foto = (p, n) => F ? p.waitForTimeout(350).then(() => p.screenshot({ path: `${F}/int-${n}.png` })) : null;
  for (const [n, v] of [['computador', { width: 1366, height: 900 }], ['celular', { width: 390, height: 844 }]]) await caso('catálogo, busca e página do canal no ' + n, v, async p => {
    await foto(p, 'lista-' + n); assert.ok(await p.locator('.ig').count() >= 45);
    /* Sem o servidor confirmar, só o que não depende de cadastro do Skannio aparece como conexão direta. */
    await p.click('[data-act=ig-f][data-v=dir]'); assert.deepEqual(await p.locator('.ig b').allTextContents(), ['WooCommerce', 'Tiny / Olist']); await p.click('[data-act=ig-f][data-v=""]');
    await p.fill('#igq', 'casas bahia'); assert.equal(await p.locator('.ig').count(), 1); assert.equal(await p.evaluate(() => document.activeElement.id), 'igq'); await p.click('.ig'); assert.match(await p.textContent('#view'), /Em preparação\. Falta a homologação/); await foto(p, 'casas-' + n);
    await p.check('[data-act=interest]'); await p.click('[data-act=go-import]'); assert.equal(await p.inputValue('#impSrc'), 'cb');
    await p.fill('#csv', 'pedido;codigo;produto;quantidade\nCB1;XYZ123456;Vaso;1'); await p.click('[data-act=imp-do]'); await p.click('[data-act=impm-ok]'); await p.click('[data-act=imp-ok]'); const o = await p.evaluate(() => JSON.parse(localStorage.getItem('expedicao.web.v1')).orders.find(x => x.id === 'CB1')); assert.equal(o.canal, 'Casas Bahia');
    await vai(p); await p.click('[data-act=ig-x]'); await p.fill('#igq', ''); assert.match(await p.textContent('#iglista'), /Em uso.*Casas Bahia/s);
    await p.fill('#igq', 'nada disso'); assert.match(await p.textContent('#iglista'), /Outra planilha/);
  });
  await caso('integrações à vista no menu de um computador comum', { width: 1366, height: 700 }, async p => { const c = await p.locator('#shell [data-act=nav][data-v=int]').first().boundingBox(); assert.ok(c.y + c.height < 700, 'escondida: ' + c.y); });
  await caso('vincula o código do canal e acerta estoque, desfazer e próxima importação', { width: 390, height: 844 }, async p => {
    const est = () => p.evaluate(() => JSON.parse(localStorage.getItem('expedicao.web.v1'))), clica = (a, d = {}) => p.evaluate(([a, d]) => { const b = document.createElement('button'); b.dataset.act = a; Object.assign(b.dataset, d); document.body.append(b); b.click(); b.remove(); }, [a, d]);
    const importa = async t => { await p.click('[data-act=ig][data-id=csv]').catch(() => {}); await clica('go-import', { id: 'csv' }); await p.fill('#csv', t); await p.click('[data-act=imp-do]'); await p.click('[data-act=imp-ok]'); };
    const p0 = (await est()).products.find(x => !x.kit && x.saldo > 20), sku = p0.sku;
    await importa('pedido;canal;codigo;sku;produto;quantidade\nZ1;Magalu;ZZ000001;AN-9;Vaso "lindo";2\nZ2;Magalu;ZZ000002;AN-9;Vaso lindo;1\nZ3;Shopee;ZZ000003;;Sem código nenhum;1');
    for (const v of ['1', '2']) { await clica('nav', { v: 'bip' }); await clica('stage', { v }); await p.fill('#scanIn', 'ZZ000001'); await p.press('#scanIn', 'Enter'); await p.waitForTimeout(250); }
    let s = await est(); assert.equal(s.orders.find(o => o.id === 'Z1').etapa, 2); assert.equal(s.products.find(x => x.sku === sku).saldo, p0.saldo);
    await clica('nav', { v: 'hoje' }); await p.click('.aten [data-v=int][data-s=v]'); assert.equal(await p.locator('[data-act=ig-vc]').count(), 2); await foto(p, 'vinculos');
    await p.click('[data-act=ig-vc][data-id="AN-9"]'); assert.equal((await est()).products.find(x => x.sku === sku).vinc, undefined);
    await p.fill('.vcl li:has([data-id="AN-9"]) input', sku + ' · ' + p0.nome); await p.click('[data-act=ig-vc][data-id="AN-9"]'); await p.waitForTimeout(500); s = await est();
    assert.deepEqual(s.products.find(x => x.sku === sku).vinc, ['AN-9']); assert.equal(s.products.find(x => x.sku === sku).saldo, p0.saldo - 2); assert.equal(s.orders.find(o => o.id === 'Z2').itens[0].sku, sku); assert.deepEqual(await vendas(p, 'Z1'), [2]);
    await clica('ped-volta', { id: 'Z1' }); await p.waitForTimeout(500); assert.equal((await est()).products.find(x => x.sku === sku).saldo, p0.saldo); assert.deepEqual(await vendas(p, 'Z1'), []); await clica('painel-x');
    await importa('pedido;canal;codigo;sku;produto;quantidade\nZ4;Magalu;ZZ000004;an-9;Outro nome;1'); await p.waitForTimeout(500); assert.equal((await est()).orders.find(o => o.id === 'Z4').itens[0].sku, sku);
    await clica('nav', { v: 'int' }); await clica('sub', { view: 'int', id: 'v' }); await foto(p, 'vinculados'); await p.click('[data-act=ig-vx]'); await p.waitForTimeout(500); s = await est(); assert.equal(s.products.find(x => x.sku === sku).vinc, undefined); assert.equal(s.orders.find(o => o.id === 'Z4').itens[0].sku, sku);
  });
  await caso('regras do canal: cancelado cai aqui, situação escolhida entra e planilha de estoque desconta a reserva', { width: 390, height: 844 }, async p => {
    const est = () => p.evaluate(() => JSON.parse(localStorage.getItem('expedicao.web.v1'))), clica = (a, d = {}) => p.evaluate(([a, d]) => { const b = document.createElement('button'); b.dataset.act = a; Object.assign(b.dataset, d); document.body.append(b); b.click(); b.remove(); }, [a, d]);
    const confere = async l => { await clica('go-import', { id: 'mg' }); await p.fill('#csv', 'Número do pedido;Código de rastreio;Produto;SKU;Quantidade;Status\n' + l); await p.click('[data-act=imp-do]'); await p.click('[data-act=impm-ok]'); }, abre = async () => { await vai(p); await clica('ig', { id: 'mg' }); };
    const ped = async id => (await est()).orders.find(o => o.id === id), p0 = (await est()).products.find(x => !x.kit && x.saldo > 20), sku = p0.sku, saldo = async () => (await est()).products.find(x => x.sku === sku).saldo;
    await confere(`M1;RR000001;x;${sku};2;Aprovado\nM2;RR000002;x;${sku};1;Aprovado\nM3;RR000003;x;${sku};1;Aguardando pagamento\nM4;RR000004;x;${sku};1;Aprovado\nM4;RR000004;y;OUTRO;1;Aprovado`);
    assert.match(await p.textContent('#view'), /1 sem pagamento/); await p.click('[data-act=imp-ok]'); assert.equal(await ped('M3'), undefined);
    for (const v of ['1', '2']) { await clica('nav', { v: 'bip' }); await clica('stage', { v }); await p.fill('#scanIn', 'RR000001'); await p.press('#scanIn', 'Enter'); await p.waitForTimeout(250); }
    assert.equal(await saldo(), p0.saldo - 2);
    /* Desligada, a regra deixa o pedido como está. Ligada, cancela e devolve o estoque do que já tinha sido conferido. */
    const canc = `M1;RR000001;x;${sku};2;Cancelado\nM2;RR000002;x;${sku};1;Cancelado pelo comprador\nM4;RR000004;x;${sku};1;Aprovado\nM4;RR000004;y;OUTRO;1;Cancelado`;
    await abre(); await foto(p, 'regras'); await p.selectOption('[data-igr=canc]', ''); await confere(canc); assert.ok(await p.isDisabled('[data-act=imp-ok]')); await clica('imp-cancel');
    await abre(); await p.selectOption('[data-igr=canc]', '1'); assert.deepEqual((await est()).regras, {}); await confere(canc); assert.match(await p.textContent('#view'), /pedido M1: já conferido, separe o pacote/); assert.match(await p.textContent('#view'), /M4: só uma parte foi cancelada/); await foto(p, 'cancelar');
    assert.equal(await p.textContent('[data-act=imp-ok]'), 'Cancelar 2 pedidos'); await p.click('[data-act=imp-ok]'); await p.waitForTimeout(500);
    assert.ok((await ped('M1')).canc && (await ped('M2')).canc && !(await ped('M4')).canc); assert.equal(await saldo(), p0.saldo); assert.deepEqual(await vendas(p, 'M1'), []);
    await abre(); await p.selectOption('[data-igr="ent:sem pagamento"]', '1'); await confere(`M3;RR000003;x;${sku};1;Aguardando pagamento`); await p.click('[data-act=imp-ok]'); assert.ok(await ped('M3'));
    await abre(); const baixa = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=ig-est]')]); const l = fs.readFileSync(await d.path(), 'utf8').replace(/^\ufeff/, '').split('\r\n').map(x => x.split(';')); assert.deepEqual(l[0], ['sku', 'produto', 'ean', 'estoque', 'preco']); return +l.find(x => x[0] === sku)[3]; };
    const antes = await baixa(); await p.fill('[data-igr=res]', '3'); await p.press('[data-igr=res]', 'Tab'); assert.equal(await baixa(), antes - 3); assert.ok(antes <= p0.saldo - 2);
  });
  await browser.close(); srv.close(); console.log(ruim ? ruim + ' falha(s)' : 'Tudo certo'); process.exit(ruim ? 1 : 0);
})();
