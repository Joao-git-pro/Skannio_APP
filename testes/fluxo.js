/* Testes do Skannio no navegador. Rode com: npm test */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const RAIZ = path.join(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const KEY = 'expedicao.web.v1';
let base, browser;
const casos = [];
const caso = (nome, f, opts) => casos.push([nome, f, opts]);

async function abre(opts = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block', ...opts });
  const p = await ctx.newPage();
  p.erros = [];
  p.on('pageerror', e => { if (e.name !== 'SaveError') p.erros.push(e.message); });
  await p.goto(base); await p.click('[data-act=lg][data-v=local]');
  await p.fill('#s_nome', 'Ana Teste'); await p.fill('#s_login', 'ana');
  await p.fill('#s_pw', 'segredo1'); await p.fill('#s_pw2', 'segredo1');
  await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])');
  return p;
}
const estado = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const arquivo = (p, store) => p.evaluate(s => new Promise((ok, no) => {
  const r = indexedDB.open('bipou-fotos');
  r.onerror = no; r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; };
}), store);
/* Navega por data-act sem depender do menu visível (computador ou celular). */
const vai = (p, v, sub) => p.evaluate(([v, sub]) => {
  const b = document.createElement('button'); b.dataset.act = 'nav'; b.dataset.v = v; document.body.append(b); b.click(); b.remove();
  if (sub) document.querySelector(`[data-act=sub][data-id="${sub}"]`).click();
}, [v, sub]);
const importa = async (p, csv) => { await vai(p, 'pedidos', 'imp'); await p.fill('#csv', csv); await p.click('[data-act=imp-do]'); };
const confirma = p => p.click('[data-act=imp-ok]');
const bipa = async (p, sel, c) => { await p.fill(sel, c); await p.press(sel, 'Enter'); };
const etapa = async (p, n) => { await vai(p, 'bip'); await p.click(`[data-act=stage][data-v="${n}"]`); };
const saldo = (s, sku) => s.products.find(x => x.sku === sku).saldo;

caso('pedido com vários produtos fica inteiro', async p => {
  await importa(p, 'pedido;canal;produto;codigo;coleta;sku;quantidade\nX1;Shopee;Vaso;BR111111111111;;DC-001;2\nX1;Shopee;Manta;BR111111111111;;DC-003;1');
  await confirma(p);
  const o = (await estado(p)).orders.filter(o => o.id === 'X1');
  assert.equal(o.length, 1); assert.deepEqual(o[0].itens.map(i => [i.sku, i.qtd]), [['DC-001', 2], ['DC-003', 1]]);
});
caso('planilha com aspas, colunas trocadas e volumes', async p => {
  await importa(p, 'Rastreio,Pedido,Descrição\nBR222222222222,X2,"Kit, 2 vasos"\nBR333333333333,X2,Tapete');
  await confirma(p);
  const o = (await estado(p)).orders.filter(o => /^X2/.test(o.id));
  assert.deepEqual(o.map(x => [x.id, x.codigo, x.produto]), [['X2', 'BR222222222222', 'Kit, 2 vasos'], ['X2/2', 'BR333333333333', 'Tapete']]);
});
caso('arquivo do Excel em windows-1252', async p => {
  await vai(p, 'pedidos', 'imp');
  await p.setInputFiles('#csvFile', { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('pedido;produto;codigo\nX3;Cer\u00e2mica;BR444444444444', 'latin1') });
  await p.waitForSelector('[data-act=imp-ok]');
  assert.match(await p.textContent('#view'), /Cerâmica/);
});
caso('preço brasileiro', async p => {
  for (const [i, [txt, v]] of [['1.234,56', 1234.56], ['89,90', 89.9], ['89.90', 89.9], ['1.500', 1500], ['R$ 1.000,00', 1000], ['1,234.56', 1234.56]].entries()) {
    await vai(p, 'est', 'n');
    await p.fill('[data-m="np.nome"]', 'Item ' + i); await p.fill('[data-m="np.sku"]', 'T-' + i); await p.fill('[data-m="np.ean"]', '99900000000' + i); await p.fill('[data-m="np.preco"]', txt);
    await p.click('[data-form=newprod] [type=submit]');
    assert.equal((await estado(p)).products.find(x => x.sku === 'T-' + i).preco, v, txt);
  }
  await vai(p, 'est', 'n');
  await p.fill('[data-m="np.nome"]', 'Ruim'); await p.fill('[data-m="np.sku"]', 'T-9'); await p.fill('[data-m="np.ean"]', '999000000009'); await p.fill('[data-m="np.preco"]', '12abc');
  await p.click('[data-form=newprod] [type=submit]');
  assert.ok(!(await estado(p)).products.some(x => x.sku === 'T-9'));
});
caso('leitor com foco fora do campo e com Tab no fim', async p => {
  await importa(p, 'pedido;canal;produto;codigo;coleta\nT1;Outro;Vaso;BR111111111111;G1\nT2;Outro;Vaso;BR222222222222;G1'); await confirma(p); await etapa(p, 1);
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.type('BR111111111111'); await p.keyboard.press('Enter');
  await p.keyboard.type('BR222222222222'); await p.keyboard.press('Tab');
  const s = await estado(p); for (const id of ['T1', 'T2']) assert.equal(s.orders.find(o => o.id === id).etapa, 1);
});
caso('link de e-mail vencido explica o que fazer', async p => {
  await p.click('[data-act=logout]'); await p.goto('about:blank'); await p.goto(base + '#error=access_denied&error_code=otp_expired');
  await p.waitForSelector('#l_err:not([hidden])'); assert.match(await p.textContent('#l_err'), /venceu/); assert.match(await p.textContent('#lcard h1'), /Recuperar senha/);
});
caso('conferir baixa o estoque e desfazer devolve', async p => {
  await importa(p, 'pedido;canal;produto;codigo;coleta;sku;quantidade\nX1;Shopee;Vaso;BR111111111111;;DC-001;2'); await confirma(p);
  const a = await estado(p), s0 = saldo(a, 'DC-001');
  await etapa(p, 1); await bipa(p, '#scanIn', 'BR111111111111');
  assert.equal(saldo(await estado(p), 'DC-001'), s0);
  await etapa(p, 2); await bipa(p, '#scanIn', 'BR111111111111');
  let s = await estado(p); assert.equal(saldo(s, 'DC-001'), s0 - 2);
  await p.waitForTimeout(700);
  assert.equal((await arquivo(p, 'vendas')).filter(v => v.pedido === 'X1').length, 1);
  await p.click('[data-act=undo]');
  s = await estado(p); assert.equal(saldo(s, 'DC-001'), s0); assert.equal(s.orders.find(o => o.id === 'X1').etapa, 1);
  await p.waitForTimeout(700);
  assert.equal((await arquivo(p, 'vendas')).filter(v => v.pedido === 'X1').length, 0);
});
caso('QR Code com dados em volta do rastreio', async p => {
  await importa(p, 'pedido;produto;codigo\nX1;Vaso;41234567890'); await confirma(p);
  await etapa(p, 1); await bipa(p, '#scanIn', '{"id":"41234567890","t":"lm"}');
  assert.equal((await estado(p)).orders.find(o => o.id === 'X1').etapa, 1);
  await bipa(p, '#scanIn', '49999999999'); assert.match(await p.textContent('#res'), /Não encontrado/);
});
caso('venda de balcão sem saldo é barrada', async p => {
  await vai(p, 'vendas', 'b');
  await p.click('[data-act=sound]'); const z = (await estado(p)).products.find(x => x.saldo === 0);
  await bipa(p, '#vndIn', z.ean); await p.click('[data-act=cart-do]');
  assert.equal(saldo(await estado(p), z.sku), 0); assert.match(await p.textContent('#res2'), /Sem saldo/);
  await p.click('[data-act=cart-force]'); assert.equal(saldo(await estado(p), z.sku), -1);
});
caso('devolução repetida é barrada', async p => {
  await p.click('[data-act=sound]'); const s = await estado(p), o = s.orders[13], sku = s.products.find(x => x.nome === o.produto).sku, n = s.returns.length;
  for (let i = 0; i < 2; i++) { await vai(p, 'dev'); await bipa(p, '#devIn', o.codigo); await p.click('[data-form=devreg] [type=submit]'); }
  const d = await estado(p); assert.equal(d.returns.length, n + 1); assert.equal(saldo(d, sku), saldo(s, sku) + 1);
});
caso('armazenamento cheio avisa e desfaz', async p => {
  await p.click('[data-act=sound]');
  await p.evaluate(() => { let n = 1 << 20, i = 0; while (n > 8) { try { localStorage.setItem('lixo' + i++, 'x'.repeat(n)); } catch (e) { n >>= 1; } } });
  const n = (await estado(p)).orders.length;
  await importa(p, Array.from({ length: 300 }, (_, i) => `Q${i};Mercado Livre;Quadro;${49000000000 + i};ML Coleta`).join('\n')); await confirma(p);
  assert.equal((await estado(p)).orders.length, n);
  assert.doesNotMatch(await p.textContent('#toast'), /importados/);
  assert.match(await p.textContent('#view'), /não está salvando/i);
});
caso('18 mil pedidos de dias fechados cabem e continuam na busca', async p => {
  await p.click('[data-act=sound]');
  await p.waitForTimeout(700);
  await p.evaluate(k => { const s = JSON.parse(localStorage[k]); s.history = Array.from({ length: 60 }, (_, d) => ({ id: 1700000000000 + d, date: '2026-10-01', closedAt: 1700000000000 + d, pendentes: 0, orders: Array.from({ length: 300 }, (_, i) => ({ id: `H${d}-${i}`, canal: 'Shopee', produto: 'Quadro', codigo: 'BR' + (1e11 + d * 1e4 + i), coleta: 'Shopee Xpress', etapa: 2, t1: 1, t2: 1 })) })); localStorage[k] = JSON.stringify(s); }, KEY);
  await p.reload(); await p.waitForSelector('#shell:not([hidden])'); await p.waitForTimeout(1500);
  assert.equal((await estado(p)).history.length, 0); assert.equal((await arquivo(p, 'hist')).length, 60);
  await p.reload(); await p.waitForSelector('#shell:not([hidden])'); await p.waitForTimeout(800);
  await vai(p, 'hist'); await p.fill('#hq', 'H59-299'); assert.match(await p.textContent('#view'), /1 resultado/);
  await importa(p, 'H59-299;Shopee;Quadro;BR999999999999;'); assert.match(await p.textContent('#view'), /já enviado/);
});

caso('cancelar pedido barra o pacote e reativar libera', async p => {
  await importa(p, 'X1;Shopee;Vaso;BR111111111111;'); await confirma(p);
  await p.fill('#q', 'X1'); await p.click('[data-act=ped][data-id=X1]'); await p.click('[data-act=ped-canc]'); await p.click('[data-act=ped-canc-do]'); await p.click('[data-act=painel-x]');
  await etapa(p, 1); await bipa(p, '#scanIn', 'BR111111111111'); assert.match(await p.textContent('#res'), /Cancelado/);
  assert.equal((await estado(p)).orders.find(o => o.id === 'X1').etapa, 0);
});
caso('conferência item a item', async p => {
  await importa(p, 'pedido;produto;codigo;sku;quantidade\nX1;Vaso;BR111111111111;DC-001;2'); await confirma(p);
  const s = await estado(p), ean = k => s.products.find(x => x.sku === k).ean, et = async () => (await estado(p)).orders.find(o => o.id === 'X1').etapa;
  await etapa(p, 1); await p.check('[data-act=confitens]'); await bipa(p, '#scanIn', 'BR111111111111');
  await etapa(p, 2); await bipa(p, '#scanIn', 'BR111111111111'); assert.equal(await et(), 1);
  await bipa(p, '#scanIn', ean('DC-002')); assert.match(await p.textContent('#res'), /Produto errado/);
  await bipa(p, '#scanIn', ean('DC-001')); assert.equal(await et(), 1);
  await bipa(p, '#scanIn', ean('DC-001')); assert.equal(await et(), 2); assert.match(await p.textContent('#res'), /Conferido/);
});
caso('contagem e edição de produto', async p => {
  await p.click('[data-act=sound]');
  await vai(p, 'est', 's'); await p.click('[data-act=prod][data-id=DC-001]'); await p.fill('#pc_q', '33'); await p.click('[data-form=conta-est] [type=submit]');
  assert.equal(saldo(await estado(p), 'DC-001'), 33);
  await p.click('[data-act=prod][data-id=DC-001]'); await p.fill('#pe_preco', '1.099,90'); await p.click('[data-form=edit-prod] [type=submit]');
  const x = (await estado(p)).products.find(x => x.sku === 'DC-001'); assert.equal(x.preco, 1099.9); assert.ok(x.custo > 0 && x.custo < 90);
});
caso('assinatura, fechamento e cópia de segurança', async p => {
  await vai(p, 'fechar', 'rom'); await p.click('[data-act=as]'); await p.fill('#as_n', 'Carlos'); await p.waitForFunction(() => !document.querySelector('dialog[open]').getAnimations().length);
  const c = await p.locator('#as_c').boundingBox(); await p.mouse.move(c.x + 20, c.y + 40); await p.mouse.down(); for (let i = 0; i < 8; i++) await p.mouse.move(c.x + 30 + i * 20, c.y + 40 + (i % 2) * 30); await p.mouse.up();
  await p.click('[data-form=assina] [type=submit]'); assert.match(await p.textContent('#view'), /Carlos/);
  await vai(p, 'fechar', 'r'); await p.click('[data-act=close-ask]'); await p.click('[data-act=close-do]'); await p.waitForTimeout(700);
  await vai(p, 'int', 'd'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=bk-down]')]); const arq = await d.path();
  const antes = (await estado(p)).orders.length;
  await p.click('[data-act=empty-ask]'); await p.click('[data-act=empty-do]'); assert.equal((await estado(p)).orders.length, 0);
  await vai(p, 'int', 'd'); await p.setInputFiles('#bkFile', arq); await p.click('[data-act=bk-ok]'); await p.waitForTimeout(700);
  assert.equal((await estado(p)).orders.length, antes); assert.ok((await arquivo(p, 'vendas')).length > 50);
  await p.reload(); await p.waitForTimeout(700); await vai(p, 'hist'); await p.click('[data-act=hist-view]'); assert.match(await p.textContent('#view'), /Carlos/);
});
caso('cópia adulterada não injeta código', async p => {
  await vai(p, 'int', 'd'); const x = '"><img src=x onerror="window.furou=1">';
  await p.setInputFiles('#bkFile', { name: 'm.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'skannio', dados: { orders: [{ id: x, canal: x, produto: x, codigo: x, coleta: x, etapa: x }], products: [{ sku: x, nome: x, ean: x, saldo: x, minimo: x }], sales: [{ id: x, canal: x, ts: Date.now(), qtd: x, valor: 1 }], returns: [{ id: x, motivo: x, status: x, condicao: x, destino: x, fotos: [x] }], history: [{ id: 5, date: x, closedAt: 1, orders: [], ass: { [x]: { nome: x, img: x } } }], cortes: { [x]: x }, interest: { [x]: 1 }, messages: [x] } })) });
  await p.click('[data-act=bk-ok]'); await p.waitForTimeout(300);
  for (const [v, s] of [['hoje'], ['bip'], ['gaiolas'], ['pedidos', 'l'], ['etq'], ['fechar', 'rom'], ['hist'], ['dev', 'f'], ['dev', 'a'], ['est', 's'], ['vendas', 'r'], ['vendas', 'l']]) await vai(p, v, s);
  await p.waitForTimeout(200); assert.equal(await p.evaluate(() => window.furou), undefined);
});
for (const [nome, viewport] of [['celular', { width: 390, height: 844 }], ['computador', { width: 1366, height: 768 }]]) caso('nenhuma tela estoura a largura no ' + nome, async p => {
  for (const [v, ss] of Object.entries({ hoje: [], painel: [], compras: ['r', 'o', 'f'], fin: ['r', 'c', 't'], bip: [], gaiolas: ['g', 'sep', 'r'], pedidos: ['l', 'imp'], etq: ['of', 'in', 'au', 'fo'], fechar: ['r', 'rom'], hist: [], dev: ['r', 'f', 'a'], est: ['e', 's', 'm', 'n'], vendas: ['r', 'b', 'l'], int: ['c', 'n', 'p', 'd'], users: ['e', 'n'], conta: [] })) for (const s of ss.length ? ss : [undefined]) {
    await vai(p, v, s); const w = await p.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= viewport.width, `${v}:${s} ${w}px`);
  }
}, { viewport });
caso('painel de TV cabe na tela', async p => {
  await vai(p, 'gaiolas', 'g'); for (const i of await p.$$('[data-corte]')) await i.fill('23:59');
  for (const n of [5, 8]) { 
    if (n === 8) { await importa(p, ['A', 'B', 'C'].map((g, i) => `Z${i};Outro;Item;ZZ00000000${i};Transportadora ${g}`).join('\n')); await confirma(p); }
    await p.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'tv'; document.body.append(b); b.click(); b.remove(); });
    const f = await p.evaluate(() => { const g = document.querySelector('.tv-grid').getBoundingClientRect(), m = document.querySelector('#tvMsg').getBoundingClientRect(); const t = Math.max(...[...document.querySelectorAll('.tv-tile')].map(x => x.getBoundingClientRect().bottom)); return [t, m.top, m.bottom, innerHeight]; }); if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}/tv${n}.png` });
    assert.ok(f[0] <= f[1] && f[2] <= f[3] + 1, n + ' gaiolas: ' + f); await p.keyboard.press('Escape');
  }
}, { viewport: { width: 1280, height: 720 } });
caso('astronauta decola ao entrar e não prende a tela', async p => {
  const entra = async () => { await p.click('[data-act=logout]'); await p.fill('#l_user', 'ana'); await p.fill('#l_pw', 'segredo1'); await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])'); };
  await p.evaluate(() => document.querySelector('[data-act=logout]').click());
  /* A cabeça passa da altura da esteira de propósito: nada pode cortá-la, e cada caixa tem o seu bipe. */
  assert.equal(await p.evaluate(() => { const e = document.querySelector('.esteira'); return getComputedStyle(e).overflowY + getComputedStyle(e.firstChild).overflowY; }), 'visiblevisible');
  assert.equal(await p.locator('.esteira .visto').count(), 9); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await p.fill('#l_user', 'ana'); await p.fill('#l_pw', 'segredo1'); await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])');
  await entra(); assert.equal(await p.locator('.voo svg.astro').count() > 0, true); assert.equal(await p.isHidden('#login'), true);
  assert.equal(await p.locator('.voo #l_pw').count(), 0);
  await p.waitForSelector('.voo', { state: 'detached', timeout: 4000 });
  await entra(); await p.click('#nav [data-v=bip]'); assert.equal(await p.locator('.voo').count(), 0); assert.match(await p.textContent('#view h1'), /Bipagem/);
  await p.emulateMedia({ reducedMotion: 'reduce' }); await entra(); assert.equal(await p.locator('.voo').count(), 0);
});
caso('listas curtas, abas à vista e contas no Hoje', async p => {
  await vai(p, 'hoje'); assert.match(await p.textContent('.aten'), /conta a pagar vencida, R\$/); assert.equal(await p.locator('.guia').count(), 0);
  await p.click('.aten [data-v=fin]'); assert.match(await p.textContent('#view h1'), /Financeiro/); assert.equal(await p.evaluate(() => document.querySelectorAll('#ftbody tr').length), 1);
  await p.setViewportSize({ width: 390, height: 844 }); await vai(p, 'est', 's'); await p.waitForTimeout(100);
  assert.ok(await p.evaluate(() => document.querySelector('#ftbody tr').offsetHeight) < 210); assert.equal(await p.textContent('#ftbody tr:first-child [data-c=nome]'), 'Vaso de cerâmica 25 cm');
  await vai(p, 'est', 'n'); assert.ok(await p.evaluate(() => { const b = document.querySelector('.subtabs [aria-selected=true]').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; }));
});
caso('loja nova vê os primeiros passos até terminar ou esconder', async p => {
  await p.evaluate(() => { for (const a of ['empty-ask-top', 'empty-do']) { const b = document.createElement('button'); b.dataset.act = a; document.body.append(b); b.click(); b.remove(); } });
  await vai(p, 'hoje'); assert.match(await p.textContent('#view h1'), /Comece por aqui/); assert.equal(await p.locator('.passos li').count(), 4);
  await importa(p, 'pedido;canal;produto;codigo;coleta\nX1;Outro;Vaso;BR111111111111;G9'); await confirma(p); await vai(p, 'hoje');
  assert.match(await p.textContent('.guia'), /2 de 4/); assert.equal(await p.locator('.passos .ok').count(), 2);
  await p.click('[data-act=guia-x]'); assert.equal(await p.locator('.guia').count(), 0);
});
caso('painel de TV anuncia a gaiola completa', async p => {
  const falta = (await p.evaluate(() => { for (const k of Object.keys(localStorage)) { try { const j = JSON.parse(localStorage[k]); if (j.orders) return j.orders.filter(o => o.coleta === 'Correios' && o.etapa < 2).map(o => [o.codigo, o.etapa]); } catch (e) {} } }));
  await etapa(p, 1); for (const [c, e] of falta) if (!e) await bipa(p, '#scanIn', c);
  await etapa(p, 2);
  await p.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'tv'; document.body.append(b); b.click(); b.remove(); });
  const antes = await p.textContent('#tvTot .n b'); assert.equal(await p.locator('.tv-msg.festa').count(), 0);
  for (const [c] of falta) await p.evaluate(c => { const i = document.querySelector('#scanIn'); i.value = c; i.form.requestSubmit(); }, c);
  assert.equal(+await p.textContent('#tvTot .n b'), +antes + falta.length);
  assert.match(await p.textContent('.tv-msg.festa'), /Correios: gaiola completa/);
  assert.match(await p.textContent('.tv-tile[data-g="Correios"]'), /Pronta/);
  assert.equal(await p.textContent('#tvCx .cx .et b'), falta[falta.length - 1][0].slice(-6));
});
caso('perfis só abrem o que podem', async p => {
  await vai(p, 'users', 'n'); await p.fill('#nu_nome', 'Galo'); await p.fill('#nu_login', 'galo'); await p.fill('#nu_pw', 'segredo1'); await p.selectOption('#nu_perfil', 'galpao'); await p.click('[data-form=newuser] [type=submit]'); await p.waitForSelector('text=galo');
  await p.click('[data-act=logout]'); await p.fill('#l_user', 'galo'); await p.fill('#l_pw', 'segredo1'); await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])');
  assert.match(await p.textContent('#view h1'), /Bipagem/); await vai(p, 'vendas'); assert.match(await p.textContent('#view h1'), /Bipagem/);
});

caso('separação conta cada produto do pedido', async p => {
  await importa(p, 'pedido;canal;produto;codigo;coleta;sku;quantidade\nX1;Outro;Vaso;BR111111111111;G9;DC-001;2\nX1;Outro;Manta;BR111111111111;G9;DC-003;1'); await confirma(p);
  const ean = Object.fromEntries((await estado(p)).products.map(x => [x.sku, x.ean]));
  await vai(p, 'gaiolas', 'sep'); await p.selectOption('#sepG', 'G9');
  for (const k of ['DC-003', 'DC-003', 'DC-001', 'DC-001']) await bipa(p, '#sepIn', ean[k]);
  let o = (await estado(p)).orders.find(o => o.id === 'X1'); assert.equal(o.sep, 3); assert.deepEqual(o.seps, { 'DC-001': 2, 'DC-003': 1 });
  await p.click('[data-act=sep-undo]'); o = (await estado(p)).orders.find(o => o.id === 'X1'); assert.equal(o.seps['DC-001'], 1);
});
caso('registrar coleta não baixa o estoque de novo', async p => {
  await importa(p, 'pedido;canal;produto;codigo;coleta;sku;quantidade\nX1;Outro;Vaso;BR111111111111;G9;DC-001;2'); await confirma(p);
  await etapa(p, 1); await bipa(p, '#scanIn', 'BR111111111111'); await etapa(p, 2); await bipa(p, '#scanIn', 'BR111111111111');
  const s = saldo(await estado(p), 'DC-001');
  await vai(p, 'gaiolas', 'g'); await p.click('[data-act=col-ask][data-g=G9]'); await p.click('[data-act=col-do][data-g=G9]');
  const d = await estado(p); assert.equal(saldo(d, 'DC-001'), s); assert.ok(d.orders.find(o => o.id === 'X1').saida.em);
});
caso('compra recebida entra no estoque e vira conta uma vez só', async p => {
  await vai(p, 'compras', 'f'); await p.fill('[data-m="fo.nome"]', 'Fornecedor X'); await p.click('[data-form=gforn] [type=submit]');
  await vai(p, 'compras', 'r'); await p.selectOption('#ff', 'all');
  for (const k of (await estado(p)).products.map(x => x.sku)) await p.evaluate(k => { const e = document.querySelector(`[data-sug="${k}"]`); e.value = k === 'DC-001' ? 5 : 0; e.dispatchEvent(new Event('change', { bubbles: true })); }, k);
  await p.click('[data-act=oc-gen]'); const a = await estado(p), oc = a.compras.find(c => c.itens.some(i => i.sku === 'DC-001' && i.qtd === 5) && c.status === 'aberto');
  await vai(p, 'compras', 'o'); await p.click(`[data-act=oc-sel][data-id="${oc.id}"]`); await p.click(`[data-act=oc-rec][data-id="${oc.id}"]`);
  const d = await estado(p); assert.equal(saldo(d, 'DC-001'), saldo(a, 'DC-001') + 5); assert.equal(d.contas.length, a.contas.length + 1); assert.equal(d.compras.find(c => c.id === oc.id).status, 'recebido');
});
caso('conta parcelada, paga e excluída', async p => {
  await p.click('[data-act=sound]'); await vai(p, 'fin', 'c'); const n = (await estado(p)).contas.length;
  await p.selectOption('[data-m="ct.forma"]', 'p'); await p.fill('[data-m="ct.desc"]', 'Aluguel teste'); await p.fill('[data-m="ct.valor"]', '1.000,00'); await p.fill('[data-m="ct.vezes"]', '3'); await p.click('[data-form=gconta] [type=submit]');
  const c = (await estado(p)).contas.filter(c => /Aluguel teste/.test(c.desc)); assert.equal(c.length, 3); assert.equal(Math.round(c.reduce((a, x) => a + x.valor, 0) * 100), 100000);
  await p.click(`[data-act=ct-pay][data-id="${c[0].id}"]`); await p.click('[data-act=ct-pay-do]'); assert.ok((await estado(p)).contas.find(x => x.id === c[0].id).pago);
  await p.click(`[data-act=ct-del][data-id="${c[1].id}"]`); await p.click('[data-act=ct-del-do]'); assert.equal((await estado(p)).contas.length, n + 2);
});
caso('código repetido em dois pedidos deixa escolher', async p => {
  await p.click('[data-act=sound]');
  await p.evaluate(k => { const s = JSON.parse(localStorage[k]); s.orders.unshift(...['Y1', 'Y2'].map(id => ({ id, canal: 'Outro', produto: 'Vaso', codigo: 'BR777777777777', coleta: 'G9', etapa: 0, t1: 0, t2: 0 }))); localStorage[k] = JSON.stringify(s); }, KEY);
  await p.reload(); await p.waitForSelector('#shell:not([hidden])'); await etapa(p, 1); await bipa(p, '#scanIn', 'BR777777777777');
  await p.locator('[data-act=scan-pick]').nth(1).click();
  const o = (await estado(p)).orders.filter(o => /^Y/.test(o.id)); assert.equal(o.filter(x => x.etapa === 1).length, 1);
});
caso('planilha de ERP com vários produtos e carrinho', async p => {
  await vai(p, 'pedidos', 'imp'); await p.selectOption('#impSrc', 'bling');
  await p.fill('#csv', 'Número do pedido,Marketplace,Código do produto,Descrição do produto,Quantidade,Código de rastreio,Situação\n901,Shopee,DC-001,Vaso,2,BR900000000001,Em aberto\n901,Shopee,DC-003,Manta,1,BR900000000001,Em aberto\n902,Shopee,DC-001,Vaso,1,BR900000000001,Em aberto\n903,Shopee,DC-001,Vaso,x,BR900000000003,Em aberto\n904,Shopee,DC-001,Vaso,1,BR900000000004,Cancelado');
  await p.click('[data-act=imp-do]'); await p.click('[data-act=impm-ok]'); assert.match(await p.textContent('#view'), /quantidade "x" inválida/); await confirma(p);
  const o = (await estado(p)).orders.filter(o => /^90\d$/.test(o.id)); assert.equal(o.length, 1); assert.equal(o[0].vendas, '901, 902'); assert.deepEqual(o[0].itens.map(i => [i.sku, i.qtd]), [['DC-001', 3], ['DC-003', 1]]);
});

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(RAIZ, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/\/$/, '/index.html'));
    if (!f.startsWith(RAIZ) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f));
  }).listen(0);
  base = `http://localhost:${srv.address().port}/`;
  browser = await chromium.launch();
  let ruins = 0; const fila = casos.filter(([nome]) => !process.argv[2] || nome.includes(process.argv[2]));
  const roda = async () => {
    for (let c; (c = fila.shift());) {
      const [nome, f, opts] = c; let p;
      try { p = await abre(opts); p.setDefaultTimeout(10000); await f(p); assert.deepEqual(p.erros, []); console.log('ok   ', nome); }
      catch (e) { ruins++; console.log('FALHA', nome, '\n     ', String(e.message).split('\n').slice(0, 6).join('\n      ')); }
      if (p) await p.context().close();
    }
  };
  await Promise.all([roda(), roda(), roda()]);
  await browser.close(); srv.close();
  console.log(ruins ? `${ruins} falha(s)` : 'Tudo certo'); process.exit(ruins ? 1 : 0);
})();
