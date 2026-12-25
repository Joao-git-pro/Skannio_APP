/* Testes da gestão comercial. Rode com: npm run test:gestao */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const RAIZ = path.join(__dirname, '..'), KEY = 'expedicao.web.v1';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
let base, browser; const casos = [], caso = (n, f, o) => casos.push([n, f, o]);
async function abre(opts = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block', ...opts }), p = await ctx.newPage();
  p.erros = []; p.on('pageerror', e => p.erros.push(e.message));
  await p.goto(base); await p.click('[data-act=lg][data-v=local]');
  for (const [k, v] of [['#s_nome', 'Ana Teste'], ['#s_login', 'ana'], ['#s_pw', 'segredo1'], ['#s_pw2', 'segredo1']]) await p.fill(k, v);
  await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])'); p.setDefaultTimeout(8000); await p.evaluate(() => document.querySelector('[data-act=sound]').click()); return p;
}
const estado = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const vai = (p, v, sub) => p.evaluate(([v, sub]) => { const b = document.createElement('button'); b.dataset.act = 'nav'; b.dataset.v = v; document.body.append(b); b.click(); b.remove(); if (sub) document.querySelector(`[data-act=sub][data-id="${sub}"]`).click(); }, [v, sub]);
const saldo = (s, k) => s.products.find(x => x.sku === k).saldo;
const bipa = async (p, c) => { await p.fill('#scanIn', c); await p.press('#scanIn', 'Enter'); };
const item = async (p, k) => { await p.fill('#xitem', k); await p.press('#xitem', 'Enter'); };
async function pedido(p, itens, { nome = 'Maria Souza', desc = '', parc = '1' } = {}) {
  await vai(p, 'pv'); await p.click('[data-act=x-novo][data-v=ped]'); for (const k of itens) await item(p, k);
  await p.fill('[data-m="pvE.nome"]', nome); await p.fill('[data-m="pvE.desc"]', desc); await p.fill('[data-m="pvE.parc"]', parc); await p.click('[data-act=x-pv-ok][data-v=aprovado]');
  return (await estado(p)).pvendas[0];
}
const soma = l => Math.round(l.reduce((a, x) => a + x, 0) * 100) / 100;

caso('pedido passa pela expedição, baixa estoque e vende com desconto', async p => {
  const a = await estado(p), o = await pedido(p, ['DC-001', 'DC-001', 'DC-002', 'DC-004'], { desc: '10,01' });
  assert.equal(o.st, 'aprovado'); assert.equal((await estado(p)).clientes[0].nome, 'Maria Souza'); assert.equal(o.itens[0].qtd, 2);
  await vai(p, 'est', 's'); await p.click('[data-act=prod][data-id=DC-001]'); await p.click('[data-act=painel-x]');
  await vai(p, 'pv'); await p.click(`[data-act=x-pv][data-id="${o.id}"]`); await p.click('[data-act=x-pv-exp]'); await p.click('[data-act=painel-x]');
  assert.equal(saldo(await estado(p), 'DC-001'), saldo(a, 'DC-001'));
  for (const n of [1, 2]) { await vai(p, 'bip'); await p.click(`[data-act=stage][data-v="${n}"]`); await bipa(p, o.num); }
  const s = await estado(p), v = s.sales.filter(x => x.pedido === o.num), sub = soma(o.itens.map(i => i.qtd * i.preco));
  assert.equal(saldo(s, 'DC-001'), saldo(a, 'DC-001') - 2); assert.equal(soma(v.map(x => x.valor)), soma([sub, -10.01]));
  await vai(p, 'pv'); assert.match(await p.textContent('#xlista'), /Atendido/);
});
caso('entrega direta, contas em parcelas e cancelamento devolvem tudo', async p => {
  const a = await estado(p), o = await pedido(p, ['DC-001', 'DC-002'], { parc: '3' });
  await p.click('[data-act=x-pv-ct]'); await p.click('[data-act=x-pv-dir]');
  let s = await estado(p); const c = s.contas.filter(x => x.ref === o.id);
  assert.equal(c.length, 3); assert.equal(soma(c.map(x => x.valor)), soma(o.itens.map(i => i.preco))); assert.equal(saldo(s, 'DC-001'), saldo(a, 'DC-001') - 1);
  await p.waitForTimeout(700); await p.click('[data-act=x-pv-can]'); await p.click('[data-act=x-pv-can]'); await p.waitForTimeout(700);
  s = await estado(p); assert.equal(s.pvendas[0].st, 'cancelado'); assert.equal(saldo(s, 'DC-001'), saldo(a, 'DC-001')); assert.equal(s.contas.length, a.contas.length);
  await p.reload(); await p.waitForTimeout(900); await vai(p, 'vendas', 'l'); await p.fill('#fq', o.num); assert.match(await p.textContent('#fcnt'), /^0 /);
});
caso('entrega sem saldo pede confirmação', async p => {
  const o = await pedido(p, ['DC-007']); await p.click('[data-act=x-pv-dir]');
  assert.equal((await estado(p)).pvendas[0].st, 'aprovado'); assert.match(await p.textContent('#painel'), /Sem saldo/);
  await p.click('[data-act=x-pv-dir]'); assert.equal(saldo(await estado(p), 'DC-007'), -1);
});
caso('orçamento vira pedido uma vez só', async p => {
  await vai(p, 'pv', 'o'); await p.click('[data-act=x-novo][data-v=orc]'); await item(p, 'DC-003'); await p.click('[data-act=x-pv-ok]'); assert.match(await p.textContent('#xp_err'), /cliente/);
  await p.fill('[data-m="pvE.nome"]', 'João'); await p.click('[data-act=x-pv-ok]'); await p.click('[data-act=x-orc]');
  assert.match(decodeURIComponent(await p.getAttribute('[data-act=x-orc-env]', 'href')), /ORC-1001/); await p.click('[data-act=x-orc-ped]');
  const s = await estado(p); assert.equal(s.pvendas.length, 1); assert.equal(s.orcs[0].st, 'aprovado'); assert.equal(s.pvendas[0].itens[0].sku, 'DC-003');
});
/* Nota fiscal: o simulador do PlugNotas é imitado aqui; nada sai para a internet. */
async function simulador(p, resumo = [{ status: 'CONCLUIDO' }], recusa) {
  const env = []; let n = 0;
  await p.route('https://api.sandbox.plugnotas.com.br/**', async r => {
    const q = r.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
    if (resumo === 'fora') return r.abort();
    if (q.method() === 'POST') { env.push(q.postDataJSON()[0]); return r.fulfill(recusa ? { status: 400, headers: h, json: recusa } : { status: 200, headers: h, json: { documents: [{ id: 'abc123' }], protocol: 'x' } }); }
    await r.fulfill({ status: 200, headers: h, json: [resumo[Math.min(n++, resumo.length - 1)]] });
  });
  return env;
}
async function cadastroFiscal(p, uf = ['Curitiba', 'PR'], ie = '') {
  await vai(p, 'pv', 'n'); await p.click('[data-act=x-nf-ex]');
  await vai(p, 'pv', 'p'); await p.click('[data-act=x-pv]'); assert.match(await p.textContent('.nfp'), /Maria Souza[\s\S]*CPF ou CNPJ, rua, número, bairro, cidade, UF e CEP/);
  assert.equal(await p.locator('[data-act=x-nf-emi]').count(), 0);
  await p.click('[data-act=x-nf-cli]');
  for (const [k, v] of [['doc', '529.982.247-25'], ['end', 'Rua das Flores'], ['nro', '10'], ['bairro', 'Centro'], ['cidade', uf[0]], ['uf', uf[1].toLowerCase()], ['cep', '80010-000'], ['ie', ie]]) await p.fill(`#painel [name=${k}]`, v);
  await p.click('[data-form=x-cli] [type=submit]'); await p.waitForSelector('[data-nota]');
}
async function fiscal(p, campos) {
  await p.click('[data-act=x-nf-prod]'); for (const [k, v] of Object.entries(campos)) { const c = p.locator(`#painel [name=${k}]`); await (await c.evaluate(e => e.tagName) === 'SELECT' ? c.selectOption(v) : c.fill(v)); }
  await p.click('[data-form=edit-prod] [type=submit]');
}
caso('nota: aponta o que falta, volta ao pedido e testa com dados inventados', async p => {
  const env = await simulador(p, [{ status: 'PROCESSANDO' }, { status: 'CONCLUIDO' }]), o = await pedido(p, ['DC-001', 'DC-001', 'DC-002'], { desc: '10,01', parc: '2' });
  await p.click('[data-act=painel-x]'); await cadastroFiscal(p);
  await fiscal(p, { ncm: '123' }); assert.match(await p.textContent('#pe_err'), /8 dígitos/); await p.click('[data-act=painel-x]');
  await p.click('[data-act=x-pv]'); await fiscal(p, { ncm: '6911.10.10' }); await p.waitForSelector('[data-nota]'); await fiscal(p, { ncm: '63049200', st: '1', cest: '2003800', fab: '' });
  await p.click('[data-act=x-nf-emi]'); await p.waitForSelector('[data-nota] .s2');
  const s = await estado(p), nf = s.pvendas[0].nf, n = env[0], txt = JSON.stringify(n);
  assert.equal(nf.st, 'ok'); assert.equal(nf.sim, 1); assert.equal(env.length, 1);
  assert.doesNotMatch(txt, /Maria|52998224725|Flores|11222333000181|Exemplo|Skannio/i); for (const i of o.itens) assert.ok(!txt.includes(i.nome));
  assert.deepEqual(n.itens.map(i => [i.cfop, i.tributos.icms.cst, i.cest]), [['6108', '102', undefined], ['6404', '500', '2003800']]);
  const tot = soma(o.itens.map(i => i.qtd * i.preco)) - 10.01; assert.equal(soma(n.itens.map(i => i.valor - (i.valorDesconto || 0))), soma([tot]));
  assert.equal(n.pagamentos[0].meio, '17'); assert.equal(n.pagamentos[0].valor, soma([tot])); assert.equal(soma(n.cobranca.parcelas.map(x => x.valor)), soma([tot])); assert.match(n.cobranca.parcelas[0].dataVencimento, /^\d{4}-\d\d-\d\d$/);
  await p.click('[data-act=painel-x]'); await vai(p, 'pv', 'n'); assert.match(await p.textContent('#xlista'), /Teste aceito/);
});
caso('nota: CFOP dentro do estado, para empresa de fora e frete rateado', async p => {
  const env = await simulador(p); await pedido(p, ['DC-001']); await p.click('[data-act=painel-x]'); await cadastroFiscal(p, ['sao paulo', 'SP']); await fiscal(p, { ncm: '69111010', fab: '1' });
  await p.click('[data-act=x-nf-emi]'); await p.waitForSelector('[data-nota] .s2'); assert.equal(env[0].itens[0].cfop, '5101');
  await p.evaluate(() => 0); await p.click('[data-act=x-cli]'); await p.fill('#painel [name=cidade]', 'Curitiba'); await p.fill('#painel [name=uf]', 'PR'); await p.fill('#painel [name=ie]', '123.45'); await p.click('[data-form=x-cli] [type=submit]');
  await p.click('[data-act=x-pv]'); await p.click('[data-act=x-pv-ed]'); await item(p, 'DC-002'); await p.fill('[data-m="pvE.frete"]', '10,01'); await p.click('[data-act=x-pv-ok][data-v=aprovado]'); await fiscal(p, { ncm: '69111010' });
  assert.match(await p.textContent('[data-nota]'), /pedido mudou depois do teste/); await p.click('[data-act=x-nf-emi]'); await p.waitForFunction(() => !/Testando|mudou/.test(document.querySelector('[data-nota]').textContent));
  assert.deepEqual(env[1].itens.map(i => i.cfop), ['6101', '6102']); assert.equal(soma(env[1].itens.map(i => i.valorFrete)), 10.01); assert.equal(env[1].consumidorFinal, false); assert.equal(env[1].transporte.modalidadeFrete, '0');
});
caso('nota: cidade errada, recusa e simulador fora do ar', async p => {
  await simulador(p, [{ status: 'REJEITADO', mensagem: 'NCM inexistente' }]); await pedido(p, ['DC-001']); await p.click('[data-act=painel-x]'); await cadastroFiscal(p, ['Curitibaa', 'PR']); await fiscal(p, { ncm: '69111010' });
  await p.waitForFunction(() => /Curitibaa não existe em PR/.test(document.querySelector('.nfp').textContent)); await p.click('[data-act=x-nf-cli]'); await p.fill('#painel [name=cidade]', 'Curitiba'); await p.click('[data-form=x-cli] [type=submit]');
  await p.click('[data-act=x-nf-emi]'); await p.waitForSelector('[data-nota] .zero'); assert.match(await p.textContent('[data-nota]'), /NCM inexistente/);
  await p.unroute('https://api.sandbox.plugnotas.com.br/**'); await simulador(p, [], { error: { message: 'Falha', data: { fields: { 'documento[0].itens[0].ncm': 'Preenchimento obrigatório' } } } });
  await p.click('[data-act=x-nf-emi]'); await p.waitForFunction(() => /itens\[0\]\.ncm: Preenchimento/.test(document.querySelector('[data-nota]').textContent));
  await p.unroute('https://api.sandbox.plugnotas.com.br/**'); await simulador(p, 'fora'); await p.click('[data-act=x-nf-emi]'); await p.waitForSelector('[data-nota] .alert'); assert.match(await p.textContent('[data-nota] .alert'), /não respondeu/);
  await p.evaluate(() => { window.print = () => { window.folha = document.querySelector('#printArea').textContent; }; }); await p.click('[data-act=x-nf-ver]'); assert.match(await p.evaluate(() => window.folha), /SEM VALOR FISCAL[\s\S]*Maria Souza[\s\S]*6108/);
});
caso('nota: dados da empresa são conferidos e guardados', async p => {
  await vai(p, 'pv', 'n'); await p.click('[data-act=x-nf-emp]'); await p.fill('[name=doc]', '11.222.333/0001-80'); await p.click('[data-form=x-nf-emp] [type=submit]'); assert.match(await p.textContent('#nf_err'), /não é válido/);
  await p.fill('[name=doc]', '11.222.333/0001-81'); await p.fill('[name=nome]', 'Loja Teste'); await p.selectOption('[name=crt]', '4'); await p.click('[data-form=x-nf-emp] [type=submit]');
  const f = (await estado(p)).fis; assert.equal(f.crt, 4); assert.equal(f.doc, '11222333000181'); assert.match(await p.textContent('.nfc'), /Falta: rua, número/); assert.doesNotMatch(await p.textContent('.nfc'), /Falta:[^.]*inscrição/);
});
caso('CPF e CNPJ, inclusive com letras', async p => {
  await vai(p, 'cli'); await p.click('[data-act=x-cli][data-id=""]'); await p.fill('[name=nome]', 'Empresa');
  await p.fill('[name=doc]', '111.111.111-11'); await p.click('[data-form=x-cli] [type=submit]'); assert.match(await p.textContent('#xc_err'), /não é válido/);
  await p.fill('[name=doc]', '12.ABC.345/01DE-35'); await p.click('[data-form=x-cli] [type=submit]'); assert.equal((await estado(p)).clientes[0].doc, '12ABC34501DE35');
  for (const [i, d] of ['529.982.247-25', '11.222.333/0001-81'].entries()) { await p.click('[data-act=x-cli][data-id=""]'); await p.fill('[name=nome]', 'C' + i); await p.fill('[name=doc]', d); await p.click('[data-form=x-cli] [type=submit]'); }
  assert.equal((await estado(p)).clientes.length, 3);
});
caso('kit baixa os componentes no balcão e na expedição', async p => {
  await vai(p, 'cat', 'k'); await p.fill('[data-m="kit.nome"]', 'Kit sala'); await p.fill('[data-m="kit.sku"]', 'KIT-1'); await p.fill('[data-m="kit.preco"]', '199,90');
  for (const [k, q] of [['DC-001', '2'], ['DC-002', '1']]) { await p.selectOption('#xk_p', k); await p.fill('#xk_q', q); await p.click('[data-form=x-kit-i] [type=submit]'); }
  await p.click('[data-act=x-kit-ok]'); const a = await estado(p); assert.equal(saldo(a, 'KIT-1'), Math.min(Math.floor(saldo(a, 'DC-001') / 2), saldo(a, 'DC-002')));
  const o = await pedido(p, ['KIT-1']); await p.click('[data-act=x-pv-dir]'); let s = await estado(p);
  assert.equal(saldo(s, 'DC-001'), saldo(a, 'DC-001') - 2); assert.equal(saldo(s, 'DC-002'), saldo(a, 'DC-002') - 1); assert.ok(!s.movs.some(m => m.sku === 'KIT-1'));
  await p.click('[data-act=x-pv-can]'); await p.click('[data-act=x-pv-can]'); s = await estado(p); assert.equal(saldo(s, 'DC-001'), saldo(a, 'DC-001')); assert.equal(saldo(s, 'KIT-1'), saldo(a, 'KIT-1'));
});
caso('balcão cobra o preço do canal mostrado e soma o kit com o componente avulso', async p => {
  await vai(p, 'cat', 'k'); await p.fill('[data-m="kit.nome"]', 'Kit sala'); await p.fill('[data-m="kit.sku"]', 'KIT-1'); await p.fill('[data-m="kit.preco"]', '100');
  await p.selectOption('#xk_p', 'DC-001'); await p.fill('#xk_q', '2'); await p.click('[data-form=x-kit-i] [type=submit]'); await p.click('[data-act=x-kit-ok]');
  await vai(p, 'cat', 'p'); await p.selectOption('#xprecs', 'DC-002'); await p.fill('[data-xpc="Shopee"][data-sku="DC-002"]', '777,10'); await p.press('[data-xpc="Shopee"][data-sku="DC-002"]', 'Tab');
  await vai(p, 'vendas', 'b'); const bv = async c => { await p.fill('#vndIn', c); await p.press('#vndIn', 'Enter'); };
  await p.selectOption('[data-m="cartm.canal"]', 'Loja própria'); await bv('DC-002'); assert.doesNotMatch(await p.textContent('aside .total'), /777,10/);
  await p.selectOption('[data-m="cartm.canal"]', 'Shopee'); assert.match(await p.textContent('aside .total'), /777,10/);
  await p.click('[data-act=cart-do]'); let s = await estado(p); assert.equal(s.sales[0].valor, 777.1);
  const n = saldo(s, 'DC-001'), baixas = s.movs.length, k = Math.floor(n / 2);
  for (let i = 0; i < k; i++) await bv('KIT-1'); for (let i = 0; i <= n - 2 * k; i++) await bv('DC-001'); await p.click('[data-act=cart-do]');
  assert.match(await p.textContent('#view'), /Venda não registrada/); s = await estado(p); assert.equal(saldo(s, 'DC-001'), n); assert.equal(s.movs.length, baixas);
});
caso('devolução vale o que foi vendido e o que volta à prateleira sai do custo', async p => {
  await vai(p, 'cat', 'p'); await p.selectOption('#xprecs', 'DC-002'); await p.fill('[data-xpc="Shopee"][data-sku="DC-002"]', '777,10'); await p.press('[data-xpc="Shopee"][data-sku="DC-002"]', 'Tab');
  await vai(p, 'pedidos', 'imp'); await p.fill('#csv', 'pedido;canal;produto;codigo;coleta;sku;quantidade\nS1;Shopee;Manta;BR111111111111;;DC-002;2'); await p.click('[data-act=imp-do]'); await p.click('[data-act=imp-ok]');
  for (const n of [1, 2]) { await vai(p, 'bip'); await p.click(`[data-act=stage][data-v="${n}"]`); await bipa(p, 'BR111111111111'); }
  await vai(p, 'dev', 'r'); await p.fill('#devIn', 'S1'); await p.press('#devIn', 'Enter'); await p.click('[data-form=devreg] [type=submit]');
  assert.equal((await estado(p)).returns[0].valor, 777.1);
  await vai(p, 'fin', 'r'); const dre = await p.textContent('.dre'); assert.match(dre, /Custo do que voltou ao estoque/);
});
caso('pacote cancelado em Pacotes avisa no pedido de venda', async p => {
  await pedido(p, ['DC-001']); await p.click('[data-act=x-pv-exp]'); await p.click('[data-act=x-pv-pac]'); await p.click('[data-act=ped-canc]'); await p.click('[data-act=ped-canc-do]');
  await vai(p, 'pv'); await p.click('[data-act=x-pv]'); const t = await p.textContent('#painel'); assert.match(t, /foi cancelado em Pacotes/); assert.doesNotMatch(t, /baixa quando o galpão/);
});
caso('variações criam uma combinação por produto', async p => {
  await vai(p, 'cat', 'v'); for (const [k, v] of [['nome', 'Capa'], ['sku', 'cp'], ['a', 'Azul, Verde, azul'], ['b', '45 cm, 50 cm'], ['preco', '50']]) await p.fill(`[data-m="vr.${k}"]`, v);
  await p.click('[data-act=x-var-ok]'); assert.deepEqual((await estado(p)).products.filter(x => x.pai).map(x => x.sku), ['CP-AZUL-45CM', 'CP-AZUL-50CM', 'CP-VERD-45CM', 'CP-VERD-50CM']);
});
caso('preço ideal entrega a margem pedida e vale na venda', async p => {
  await vai(p, 'cat', 'p'); for (const [k, v] of [['mg', '25'], ['imp', '4'], ['emb', '2']]) { await p.fill(`[data-xprec=${k}]`, v); await p.press(`[data-xprec=${k}]`, 'Tab'); }
  await p.selectOption('#xprecs', 'DC-001'); await p.click('[data-act=x-pc][data-c=Shopee]');
  const x = (await estado(p)).products.find(x => x.sku === 'DC-001'), v = x.pc.Shopee, s = await estado(p), t = s.taxas.Shopee, sobra = v - x.custo - 2 - v * t.pct / 100 - t.fixo - v * .04;
  assert.ok(Math.abs(sobra / v - .25) < .001);
  await vai(p, 'vendas', 'b'); await p.selectOption('[data-m="cartm.canal"]', 'Shopee'); await p.fill('#vndIn', x.ean); await p.press('#vndIn', 'Enter'); await p.click('[data-act=cart-do]'); await p.waitForTimeout(100);
  assert.match(await p.textContent('#res2'), new RegExp(v.toLocaleString('pt-BR', { minimumFractionDigits: 2 }).replace('.', '\\.')));
});
caso('depósitos dividem o saldo sem mudar o total', async p => {
  await vai(p, 'est', 'd'); await p.fill('#xdep', 'Garagem'); await p.press('#xdep', 'Enter'); const a = await estado(p), t = saldo(a, 'DC-001');
  await p.selectOption('[data-m="tr.sku"]', 'DC-001'); await p.fill('[data-m="tr.qtd"]', String(t + 1)); await p.click('[data-form=x-transf] [type=submit]'); assert.equal((await estado(p)).transf.length, 0);
  await p.fill('[data-m="tr.qtd"]', '3'); await p.click('[data-form=x-transf] [type=submit]'); assert.equal(saldo(await estado(p), 'DC-001'), t);
  assert.match((await p.textContent('#view .tbl-wrap tbody tr')).replace(/\s/g, ''), new RegExp(`${t}${t - 3}3$`));
});
caso('extrato do banco concilia, dá baixa e não repete', async p => {
  await vai(p, 'caixa'); await p.fill('[data-m="ncx.nome"]', 'Banco'); await p.fill('[data-m="ncx.ini"]', '1.000,00'); await p.click('[data-form=x-cx] [type=submit]');
  const a = await estado(p), al = a.contas.find(c => c.desc === 'Aluguel do galpão'), d = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace(/-/g, '');
  const ofx = Buffer.from(`OFXHEADER:100\n<OFX><BANKTRANLIST>\n<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>${d(al.venc)}120000[-3:BRT]\n<TRNAMT>-1800.00\n<FITID>1\n<MEMO>PIX ALUGUEL\n</STMTTRN>\n<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>${d(Date.now())}</DTPOSTED><TRNAMT>-12,50</TRNAMT><FITID>1</FITID><MEMO>TARIFA</MEMO></STMTTRN></BANKTRANLIST></OFX>`);
  await vai(p, 'caixa', 'o'); const carrega = () => p.setInputFiles('#xofx', { name: 'e.ofx', mimeType: 'text/plain', buffer: ofx }); await carrega();
  await p.click('[data-act=x-ofx-todos]'); let s = await estado(p); assert.ok(s.contas.find(c => c.id === al.id).pago);
  await p.click('[data-act=x-ofx-1]'); s = await estado(p); assert.equal(s.contas.length, a.contas.length + 1);
  await p.click('[data-act=x-ofx-x]'); await carrega(); await p.waitForSelector('.tile'); assert.equal(await p.locator('[data-act=x-ofx-1]').count(), 0);
  await vai(p, 'caixa', 's'); assert.match((await p.textContent('.cols')).replace(/\s/g, ' '), /-R\$ 812,50/);
});
caso('Pix: código no padrão do Banco Central, QR Code que se lê e chave conferida', async p => {
  /* Exemplo do manual do Banco Central, com o CRC publicado lá. */
  assert.equal(await p.evaluate(() => window.SkannioPix({ esc: x => x }, {}).codigo({ chave: '123e4567-e12b-12d1-a456-426655440000', nome: 'Fulano de Tal', cidade: 'BRASILIA' })), '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D');
  const o = await pedido(p, ['DC-001'], { nome: 'Zoé' }); await p.click('[data-act=x-pix]'); const grava = () => p.click('[data-form=x-pix] [type=submit]');
  await p.fill('[name=chave]', '529.982.247-24'); await grava(); assert.match(await p.textContent('#pix_err'), /CPF não é válido/);
  await p.selectOption('[name=tipo]', 'cel'); await p.fill('[name=chave]', '(41) 99888-7766'); await grava(); assert.match(await p.textContent('#pix_err'), /nome/);
  await p.fill('[name=nome]', 'José da Conceição & Filhos Ltda'); await p.fill('[name=cidade]', 'São José dos Pinhais'); await grava();
  await p.waitForSelector('#pixq svg'); const t = await p.inputValue('#pixt'), v = o.itens[0].preco.toFixed(2); assert.deepEqual((await estado(p)).pix, { tipo: 'cel', chave: '+5541998887766', nome: 'Jose da Conceicao Filho', cidade: 'Sao Jose dos Pi' });
  assert.ok(t.includes('0114+5541998887766')); assert.ok(t.includes(`54${String(v.length).padStart(2, '0')}${v}5802BR`)); assert.match(t, /PV1001/); assert.doesNotMatch(t, /[^\x20-\x7e]/);
  assert.ok(decodeURIComponent(await p.getAttribute('#painel a[href*="wa.me"]', 'href')).endsWith(t));
  const lido = await p.evaluate(async () => { const s = document.querySelector('#pixq svg').outerHTML.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="' + 8 * +document.querySelector('#pixq svg').getAttribute('viewBox').split(' ')[2] + '" height="' + 8 * +document.querySelector('#pixq svg').getAttribute('viewBox').split(' ')[2] + '" '), i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(s); await i.decode(); const c = document.createElement('canvas'); c.width = c.height = i.width; c.getContext('2d').drawImage(i, 0, 0); const px = c.getContext('2d').getImageData(0, 0, c.width, c.width).data;
    const Z = window.ZXing; return new Z.QRCodeReader().decode(new Z.BinaryBitmap(new Z.GlobalHistogramBinarizer(new Z.RGBLuminanceSource(Uint8ClampedArray.from({ length: c.width * c.width }, (_, k) => px[4 * k]), c.width, c.width))), new Map([[Z.DecodeHintType.PURE_BARCODE, true]])).getText(); }); assert.equal(lido, t);
});
caso('Pix: cada parcela tem código próprio e o extrato acha o par certo', async p => {
  await vai(p, 'caixa'); await p.fill('[data-m="ncx.nome"]', 'Banco'); await p.click('[data-form=x-cx] [type=submit]');
  await pedido(p, ['DC-001']); await p.click('[data-act=x-pv-ct]'); await p.click('[data-act=painel-x]'); const o = await pedido(p, ['DC-001', 'DC-001'], { parc: '2' }); await p.click('[data-act=x-pv-ct]');
  await p.click('[data-act=x-pix]'); await p.fill('[name=chave]', '52998224725'); await p.fill('[name=nome]', 'Ana'); await p.fill('[name=cidade]', 'Curitiba'); await p.click('[data-form=x-pix] [type=submit]');
  const um = await p.inputValue('#pixt'); await p.selectOption('[data-pixsel]', { index: 1 }); const dois = await p.inputValue('#pixt'); assert.notEqual(um, dois); const tx = dois.match(/6[0-9]{3}05(\d\d)(PV1002\w+P2)6304/)[2]; await p.click('[data-act=painel-x]');
  const v = o.itens[0].preco.toFixed(2), d = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace(/-/g, ''), l = (id, m) => `<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>${d}</DTPOSTED><TRNAMT>${v}</TRNAMT><FITID>${id}</FITID><MEMO>${m}</MEMO></STMTTRN>`;
  await vai(p, 'caixa', 'o'); await p.setInputFiles('#xofx', { name: 'e.ofx', mimeType: 'text/plain', buffer: Buffer.from(`<OFX><BANKTRANLIST>${l('1', 'PIX RECEBIDO')}${l('2', 'PIX RECEBIDO ' + tx)}</BANKTRANLIST></OFX>`) });
  await p.click('[data-act=x-ofx-todos]'); const c = (await estado(p)).contas.filter(x => x.ref === o.id), b = c.find(x => /2\/2/.test(x.desc)); assert.match(b.pagos[0].fit, /^2\//);
  await vai(p, 'pv', 'p'); await p.click(`[data-act=x-pv][data-id="${o.id}"]`); assert.match(await p.textContent('#painel'), /Recebida/);
});
caso('cópia de segurança leva tudo e não injeta código', async p => {
  await pedido(p, ['DC-001'], { nome: '<img src=x onerror="window.furou=1">' }); await p.click('[data-act=painel-x]'); const a = await estado(p);
  await vai(p, 'int', 'd'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=bk-down]')]); const arq = await d.path();
  await p.click('[data-act=empty-ask]'); await p.click('[data-act=empty-do]'); assert.equal((await estado(p)).pvendas.length, 0);
  await vai(p, 'int', 'd'); await p.setInputFiles('#bkFile', arq); await p.click('[data-act=bk-ok]'); await p.waitForTimeout(500);
  assert.deepEqual((await estado(p)).pvendas, a.pvendas); assert.deepEqual((await estado(p)).clientes, a.clientes);
  for (const [v, s] of [['pv'], ['cli'], ['rel', 'c'], ['pedidos', 'l']]) await vai(p, v, s); await p.click('[data-act=x-busca]').catch(() => {}); await p.waitForTimeout(150); assert.equal(await p.evaluate(() => window.furou), undefined);
});
caso('busca geral acha pedido, produto e tela', async p => {
  const o = await pedido(p, ['DC-001']); await p.click('[data-act=painel-x]'); await p.keyboard.press('Control+k'); await p.fill('#xbusca', 'maria'); assert.match(await p.textContent('#xres'), new RegExp(o.num));
  await p.fill('#xbusca', 'ceramica'); assert.match(await p.textContent('#xres'), /DC-001/); await p.fill('#xbusca', 'relat'); await p.click('#xres [data-act=nav]'); assert.match(await p.textContent('#view h1'), /Relatórios/);
});
caso('escritório não abre caixa nem relatórios', async p => {
  await vai(p, 'users', 'n'); for (const [k, v] of [['nome', 'Bia'], ['login', 'bia'], ['pw', 'segredo1']]) await p.fill('#nu_' + k, v); await p.selectOption('#nu_perfil', 'escritorio'); await p.click('[data-form=newuser] [type=submit]'); await p.waitForTimeout(500);
  await p.click('[data-act=logout]'); await p.fill('#l_user', 'bia'); await p.fill('#l_pw', 'segredo1'); await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])');
  for (const v of ['caixa', 'rel', 'cat']) { await vai(p, v); assert.doesNotMatch(await p.textContent('#view h1'), /Caixas|Relatórios|Kits/); } await vai(p, 'pv'); assert.match(await p.textContent('#view h1'), /Pedidos de venda/);
});
for (const [nome, viewport] of [['celular', { width: 390, height: 844 }], ['computador', { width: 1366, height: 768 }]]) caso('telas novas cabem no ' + nome, async p => {
  await vai(p, 'est', 'd'); await p.fill('#xdep', 'Garagem'); await p.press('#xdep', 'Enter'); await vai(p, 'caixa'); await p.fill('[data-m="ncx.nome"]', 'Banco'); await p.click('[data-form=x-cx] [type=submit]');
  await pedido(p, ['DC-001', 'DC-002']); if (process.env.FOTOS) await p.waitForTimeout(400), await p.screenshot({ path: `${process.env.FOTOS}/painel-${nome}.png` }); await p.click('[data-act=painel-x]');
  for (const [v, ss] of Object.entries({ pv: ['p', 'o', 'n'], cli: [null], cat: ['p', 'k', 'v'], est: ['d'], caixa: ['s', 'e', 'o'], rel: ['m', 'p', 'c', 'f'] })) for (const s of ss) {
    await vai(p, v, s); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= viewport.width, `${v}:${s}`);
    if (process.env.FOTOS) { await p.waitForTimeout(450); await p.screenshot({ path: `${process.env.FOTOS}/${v}-${s}-${nome}.png` }); }
  }
  await vai(p, 'pv'); await p.click('[data-act=x-novo][data-v=ped]'); await item(p, 'DC-001'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= viewport.width, 'editor');
  if (process.env.FOTOS) { await p.waitForTimeout(450); await p.screenshot({ path: `${process.env.FOTOS}/editor-${nome}.png` }); }
}, { viewport });

(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(RAIZ, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/\/$/, '/index.html')); if (!f.startsWith(RAIZ) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
  base = `http://localhost:${srv.address().port}/`; browser = await chromium.launch(); let ruins = 0; const fila = casos.filter(([n]) => !process.argv[2] || n.includes(process.argv[2]));
  const roda = async () => { for (let c; (c = fila.shift());) { let p; try { p = await abre(c[2]); await c[1](p); assert.deepEqual(p.erros, []); console.log('ok   ', c[0]); } catch (e) { ruins++; console.log('FALHA', c[0], '\n     ', String(e.stack).split('\n').slice(0, 9).join('\n      '), p ? p.erros : ''); } if (p) await p.context().close(); } };
  await Promise.all([roda(), roda(), roda()]); await browser.close(); srv.close(); console.log(ruins ? `${ruins} falha(s)` : 'Tudo certo'); process.exit(ruins ? 1 : 0);
})();
