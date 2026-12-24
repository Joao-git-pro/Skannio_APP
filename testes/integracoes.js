/* Testes da central de integrações, com a nuvem imitada. Rode com: npm run test:integracoes */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const RAIZ = path.join(__dirname, '..'), MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }, F = process.env.FOTOS;
const vai = p => p.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'nav'; b.dataset.v = 'int'; document.body.append(b); b.click(); b.remove(); });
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
  await browser.close(); srv.close(); console.log(ruim ? ruim + ' falha(s)' : 'Tudo certo'); process.exit(ruim ? 1 : 0);
})();
