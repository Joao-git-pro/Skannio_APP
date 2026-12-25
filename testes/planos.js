/* Testes da venda do sistema: painel do administrador geral, convite, planos, vencimento e acessos. Precisa de um Postgres local vazio.
   Rode com: BANCO=postgres://postgres@localhost:5432/teste npm run test:planos   (FOTOS=pasta guarda imagens das telas) */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const RAIZ = path.join(__dirname, '..'), MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
let site, srv, browser; const erros = [];
const aparelho = async (caminho = '', op = {}) => {
  const ctx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block', viewport: { width: 1360, height: 900 }, ...op });
  await ctx.addInitScript(u => { window.SKANNIO_NUVEM = u; }, srv.url);
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => erros.push(e.message)); await p.goto(site + caminho); return p;
};
const foto = async (p, n) => { if (process.env.FOTOS) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(process.env.FOTOS, n + '.png'), fullPage: true }); } };
const vai = (p, v, sub) => p.evaluate(([v, sub]) => { const b = document.createElement('button'); b.dataset.act = 'nav'; b.dataset.v = v; document.body.append(b); b.click(); b.remove(); if (sub) document.querySelector(`[data-act=sub][data-id="${sub}"]`).click(); }, [v, sub]);
const sinc = async p => { await p.evaluate(() => { document.activeElement.blur(); window.dispatchEvent(new Event('online')); }); await p.waitForTimeout(900); };
const entra = async (p, u, cod, pw) => { await p.fill('#l_user', u); if (cod) await p.fill('#l_cod', cod); await p.fill('#l_pw', pw); await p.click('#l_btn'); await p.waitForSelector('#shell:not([hidden])'); await sinc(p); };
const menu = p => p.$$eval('#nav button[data-act=nav]', l => l.map(b => b.dataset.v));
const aviso = (p, t) => p.waitForFunction(t => !document.querySelector('#aviso').hidden && document.querySelector('#aviso').textContent.includes(t), t);
const passo = async (nome, f) => { try { await f(); assert.deepEqual(erros, []); console.log('ok   ', nome); } catch (e) { console.log('FALHA', nome, '\n     ', String(e.stack).split('\n').slice(0, 8).join('\n      ')); throw e; } };

(async () => {
  srv = await require('./servidor')(process.env.BANCO);
  const web = http.createServer((q, r) => { let f = path.join(RAIZ, path.normalize(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
  site = `http://localhost:${web.address().port}/`; browser = await chromium.launch();
  const chefe = await srv.novo('chefe@teste.com', 'segredo1'); await srv.db.query('insert into privado.donos(user_id) values($1)', [chefe.id]);
  let adm, cli, func, link, cod, ruim = 0;
  try {
    await passo('administrador geral entra pelo app e cai no painel', async () => {
      adm = await aparelho(); await adm.fill('#l_user', 'chefe@teste.com'); await adm.fill('#l_pw', 'segredo1'); await adm.click('#l_btn');
      await adm.waitForURL('**/admin/'); await adm.waitForSelector('text=Nenhum cliente ainda');
    });
    await passo('cria cliente com plano e recebe o link', async () => {
      await adm.click('[data-a=novo]'); await adm.fill('#n_loja', 'Casa Lima'); await adm.fill('#n_nome', 'Lia Lima'); await adm.fill('#n_email', 'lia@teste.com'); await adm.selectOption('#n_plano', 'essencial'); await adm.selectOption('#n_sit', 'ativa');
      await foto(adm, 'novo-cliente'); await adm.click('[type=submit]'); link = await adm.inputValue('#lk'); assert.match(link, /#convite=/);
    });
    await passo('cliente abre o link, cria a senha e vê só o plano dele', async () => {
      cli = await aparelho(link.slice(1)); await cli.waitForSelector('text=Crie sua senha'); await foto(cli, 'convite'); assert.doesNotMatch(cli.url(), /convite/);
      await cli.fill('#n_pw', 'segredo2'); await cli.click('#l_btn'); await cli.waitForSelector('#shell:not([hidden])'); await sinc(cli);
      const m = await menu(cli); for (const v of ['pv', 'cli', 'compras', 'fin', 'caixa', 'rel', 'cat']) assert.ok(!m.includes(v), v); for (const v of ['bip', 'est', 'dev', 'users']) assert.ok(m.includes(v), v);
      const outro = await aparelho(link.slice(1)); await outro.fill('#n_pw', 'segredo2'); await outro.click('#l_btn'); await outro.waitForSelector('#l_err:not([hidden])'); assert.match(await outro.textContent('#l_err'), /já foi usado/); await outro.context().close();
    });
    await passo('conta de cliente não abre o painel', async () => {
      await cli.goto(site + 'admin/'); await cli.waitForSelector('text=Esta conta não abre a administração'); await cli.goto(site); await cli.waitForSelector('#shell:not([hidden])'); await sinc(cli);
    });
    await passo('limite de pessoas do plano aparece ao criar a quarta', async () => {
      const cria = async (n, l, pf) => { await vai(cli, 'users', 'n'); await cli.fill('#nu_nome', n); await cli.fill('#nu_login', l); await cli.fill('#nu_pw', 'segredo3'); await cli.selectOption('#nu_perfil', pf); await cli.click('[data-form=newuser] [type=submit]'); };
      await cria('Edu', 'edu', 'escritorio'); await cli.waitForSelector('td:text-is("edu")'); cod = await cli.textContent('.note .mono'); await cria('Gil', 'gil', 'galpao'); await cli.waitForSelector('td:text-is("gil")');
      await cria('Zeca', 'zeca', 'galpao'); await cli.waitForSelector('#nu_err:not([hidden])'); assert.match(await cli.textContent('#nu_err'), /Seu plano permite 3 pessoas/);
    });
    await passo('trocar o plano no painel abre as telas no cliente', async () => {
      await adm.selectOption('#a_plano', 'completo'); assert.ok(await adm.isChecked('[data-f=ass] [data-mod=financeiro]')); await adm.click('[data-f=ass] [type=submit]'); await aviso(adm, 'Assinatura salva');
      await sinc(cli); const m = await menu(cli); for (const v of ['pv', 'fin', 'rel', 'cat']) assert.ok(m.includes(v), v);
    });
    await passo('cliente dá o financeiro ao escritório e tira as vendas', async () => {
      func = await aparelho(); await entra(func, 'edu', cod, 'segredo3'); assert.ok((await menu(func)).includes('pv')); assert.ok(!(await menu(func)).includes('fin'));
      await vai(cli, 'users', 'e'); await cli.click('tr:has(td:text-is("edu")) [data-act=user-ac]'); await cli.uncheck('[data-ac=vendas]'); await cli.check('[data-ac=financeiro]'); await foto(cli, 'acesso-equipe'); await cli.click('[data-form=useracc] [type=submit]'); await cli.waitForSelector('td:text-is("edu")'); await foto(cli, 'equipe');
      await sinc(func); await sinc(func); const m = await menu(func); assert.ok(m.includes('fin') && !m.includes('pv') && !m.includes('vendas'), m.join());
      assert.equal(await cli.locator('tr:has-text("titular da conta")').count() + await cli.locator('tr:has-text("você")').count(), 1);
    });
    await passo('suspender para o uso, guarda o que falta enviar e volta ao reativar', async () => {
      await adm.selectOption('#a_sit', 'suspensa'); await adm.click('[data-f=ass] [type=submit]'); await aviso(adm, 'Assinatura salva');
      await vai(cli, 'est', 'n'); await cli.fill('[data-m="np.nome"]', 'Vaso'); await cli.fill('[data-m="np.sku"]', 'V1'); await cli.fill('[data-m="np.ean"]', '7890000000011'); await cli.fill('[data-m="np.preco"]', '50'); await cli.fill('[data-m="np.custo"]', '20'); await cli.click('[data-form=newprod] [type=submit]');
      await sinc(cli); await cli.waitForSelector('text=A assinatura desta loja está parada'); assert.deepEqual(await menu(cli), []); assert.match(await cli.textContent('#net'), /1 para enviar/); await foto(cli, 'parada');
      const [d] = await Promise.all([cli.waitForEvent('download'), cli.click('[data-act=nv-exp]')]); assert.equal(JSON.parse(fs.readFileSync(await d.path())).loja, 'Casa Lima');
      assert.equal((await srv.db.query("select count(*)::int n from privado.sinc where tipo='produto'")).rows[0].n, 0);
      await adm.fill('#p_valor', '99,90'); await adm.click('[data-f=pago] [type=submit]'); await aviso(adm, 'Pagamento registrado'); await foto(adm, 'ficha');
      await cli.click('[data-act=nv-rele]'); await sinc(cli); await sinc(cli); assert.ok((await menu(cli)).includes('est')); assert.equal((await srv.db.query("select count(*)::int n from privado.sinc where tipo='produto'")).rows[0].n, 1);
      await vai(cli, 'conta'); await foto(cli, 'conta');
    });
    await passo('termos publicados pedem aceite só do titular', async () => {
      await adm.click('[data-v=ajustes]'); await adm.fill('#c_tv', '1'); await adm.click('[data-f=ajustes] [type=submit]'); await adm.waitForSelector('.err:not([hidden])');
      await adm.fill('#c_tu', 'https://skannio.vercel.app/termos'); await adm.fill('#c_pu', 'https://skannio.vercel.app/privacidade'); await foto(adm, 'ajustes'); await adm.click('[data-f=ajustes] [type=submit]'); await aviso(adm, 'Ajustes salvos');
      await cli.reload(); await cli.waitForSelector('text=Leia e aceite para continuar'); await func.reload(); await sinc(func); assert.ok((await menu(func)).includes('bip'));
      await cli.click('[data-act=nv-aceita]'); await cli.waitForFunction(() => document.querySelectorAll('#nav button').length > 5);
    });
    await passo('preço do plano entra na previsão', async () => {
      await adm.click('[data-v=planos]'); await adm.fill('[data-id=completo] #pl_p', '149,90'); await adm.click('[data-id=completo] [type=submit]'); await aviso(adm, 'Plano salvo'); await foto(adm, 'planos');
      await adm.click('[data-v=clientes]'); await adm.waitForFunction(() => /149,90/.test((document.querySelector('.nums') || {}).textContent)); await foto(adm, 'clientes');
    });
    await passo('página de vendas mostra os planos do painel e abre o cadastro', async () => {
      const v = await aparelho('planos/'); await v.waitForSelector('text=149,90'); assert.equal(await v.locator('.pl').count(), 3); assert.equal(await v.locator('text=Preço em definição').count(), 2);
      const r = []; for (let n = 0; n < 5; n++) { await v.click('#bipar'); r.push((await v.getAttribute('#dres', 'class')).slice(5)); if (n < 4) await v.click('#bipar'); } assert.deepEqual(r, ['ok', 'bad', 'ok', 'warn', 'bad']);
      for (const [w, h] of [[1360, 900], [768, 1024], [360, 740]]) { await v.setViewportSize({ width: w, height: h }); assert.ok(await v.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(w)); await foto(v, 'venda-' + w); }
      await v.click('.abre [data-teste]'); await v.waitForSelector('text=Crie a conta da loja'); await v.goto(site + 'planos/');
      await srv.db.query('update privado.plataforma set cadastro_aberto = false'); await v.reload(); await v.waitForSelector('text=149,90'); assert.equal(await v.locator('a[href="/#criar"]').count(), 0); await srv.db.query('update privado.plataforma set cadastro_aberto = true');
      await v.context().close();
    });
    await passo('link de confirmação do cadastro já abre a loja nova', async () => {
      if (!srv.sessao) return;
      const x = srv.sessao(await srv.novo('nina@teste.com', 'segredo1', { loja: 'Loja da Nina', nome: 'Nina' }));
      const p = await aparelho(`#access_token=${x.access_token}&refresh_token=${x.refresh_token}&expires_in=3600&expires_at=${x.expires_at}&token_type=bearer&type=signup`);
      await p.waitForSelector('#shell:not([hidden])'); assert.match(await p.textContent('#sidefoot'), /Loja da Nina/); assert.doesNotMatch(p.url(), /access_token/); await p.context().close();
      await srv.db.query("delete from public.lojas where nome = 'Loja da Nina'"); await srv.db.query("delete from auth.users where email = 'nina@teste.com'");
    });
    await passo('no celular nada passa da largura', async () => {
      const cel = await aparelho('admin/', { viewport: { width: 390, height: 844 }, hasTouch: true }); await cel.fill('#em', 'chefe@teste.com'); await cel.fill('#pw', 'segredo1'); await cel.click('[type=submit]'); await cel.waitForSelector('.nums');
      const larg = async n => { assert.ok(await cel.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n); await foto(cel, 'cel-' + n); };
      await larg('clientes'); await cel.click('.lnk'); await cel.waitForSelector('text=Equipe ('); await larg('ficha'); await cel.click('[data-v=planos]'); await cel.waitForSelector('.planos'); await larg('planos'); await cel.click('[data-v=ajustes]'); await cel.waitForSelector('#c_td'); await larg("ajustes"); for (const x of ["termos", "privacidade"]) { await cel.goto(site + x + "/"); await cel.waitForSelector("h1"); await larg(x); } await cel.context().close();
      await cli.setViewportSize({ width: 390, height: 844 }); await vai(cli, 'conta'); assert.ok(await cli.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await foto(cli, 'cel-conta');
    });
    await passo('encerrar: cliente pede, painel cancela e apaga', async () => {
      await cli.click('.ajuda summary'); await cli.click('[data-act=nv-enc]'); await cli.waitForSelector('text=Você pediu para encerrar');
      await adm.click('[data-v=clientes]'); await adm.waitForSelector('text=Pediu para encerrar'); await adm.click('.lnk'); await adm.waitForSelector('text=Equipe ('); await adm.selectOption('#a_sit', 'cancelada'); await adm.click('[data-f=ass] [type=submit]'); await adm.waitForSelector('#x_nome'); await adm.waitForSelector('text=Equipe (');
      await adm.fill('#x_nome', 'outra'); await adm.click('[data-f=apaga] [type=submit]'); await adm.waitForSelector('[data-f=apaga] .err:not([hidden])');
      await adm.fill('#x_nome', 'Casa Lima'); await adm.click('[data-f=apaga] [type=submit]'); await adm.waitForSelector('text=Nenhum cliente ainda');
      assert.equal((await srv.db.query('select count(*)::int n from auth.users')).rows[0].n, 1); assert.equal((await srv.db.query('select count(*)::int n from privado.pagamentos')).rows[0].n, 1);
    });
  } catch (e) { ruim = 1; }
  await browser.close(); web.close(); await srv.fecha(); process.exit(ruim);
})();
