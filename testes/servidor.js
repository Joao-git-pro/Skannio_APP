/* Imita o Supabase para os testes: login, RPC, equipe e fotos sobre um Postgres local com as migrações do projeto. */
const http = require('http'), crypto = require('crypto'), { Pool } = require('pg');
module.exports = async banco => {
  const db = new Pool({ connectionString: banco, max: 6 }), users = {}, fotos = {}, sess = {}, convites = {};
  const convida = u => { const h = crypto.randomBytes(12).toString('hex'); convites[h] = u; return `/#convite=${h}&t=${u.pw ? 'recovery' : 'invite'}`; };
  const jwt = u => ['{"alg":"HS256","typ":"JWT"}', JSON.stringify({ sub: u.id, email: u.email, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })].map(x => Buffer.from(x).toString('base64url')).join('.') + '.x';
  const pub = u => ({ id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', user_metadata: u.meta || {}, app_metadata: {}, identities: [{}], created_at: '2026-01-01' });
  const sessao = u => { const r = crypto.randomUUID(); sess[r] = u; return { access_token: jwt(u), refresh_token: r, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: pub(u) }; };
  const novo = async (email, pw, meta) => { const u = users[email] = { id: crypto.randomUUID(), email, pw, meta }; await db.query('insert into auth.users(id,email) values($1,$2)', [u.id, email]); return u; };
  const como = async (uid, sql, args) => {
    const c = await db.connect();
    try { await c.query('begin'); await c.query(uid ? 'set local role authenticated' : 'set local role anon'); await c.query("select set_config('t.uid',$1,true)", [uid || '']); const r = await c.query(sql, args); await c.query('commit'); return r.rows[0].v; }
    catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  };
  const srv = http.createServer(async (q, r) => {
    r.setHeader('access-control-allow-origin', '*'); r.setHeader('access-control-allow-headers', q.headers['access-control-request-headers'] || '*'); r.setHeader('access-control-allow-methods', '*');
    if (q.method === 'OPTIONS') return r.end();
    const bs = []; for await (const b of q) bs.push(b);
    const cru = Buffer.concat(bs), u = new URL(q.url, 'http://x'), fim = (o, s = 200) => { r.statusCode = s; r.setHeader('content-type', 'application/json'); r.end(o === undefined ? '' : JSON.stringify(o)); };
    let corpo = {}; try { corpo = JSON.parse(cru); } catch (e) { /* corpo binário */ }
    let uid = null; try { uid = JSON.parse(Buffer.from((q.headers.authorization || '').split('.')[1], 'base64url')).sub; } catch (e) { /* sem sessão */ }
    const eu = Object.values(users).find(x => x.id === uid);
    try {
      if (u.pathname === '/auth/v1/signup') return users[corpo.email] ? fim({ code: 'user_already_exists', message: 'User already registered' }, 422) : fim(sessao(await novo(corpo.email, corpo.password, corpo.data)));
      if (u.pathname === '/auth/v1/token') {
        const x = u.searchParams.get('grant_type') === 'password' ? users[corpo.email] : sess[corpo.refresh_token];
        return x && (corpo.refresh_token || x.pw === corpo.password) ? fim(sessao(x)) : fim({ code: 'invalid_credentials', message: 'Invalid login credentials' }, 400);
      }
      if (u.pathname === '/auth/v1/logout') return fim(undefined, 204);
      if (u.pathname === '/auth/v1/recover') return fim({});
      if (u.pathname === '/auth/v1/verify') { const x = convites[corpo.token_hash]; delete convites[corpo.token_hash]; return x ? fim(sessao(x)) : fim({ code: 'otp_expired', message: 'Token has expired or is invalid' }, 403); }
      if (u.pathname === '/rest/v1/rpc/planos_publicos') return fim(await como(null, 'select public.planos_publicos() v'));
      if (!eu) return fim({ message: 'sem_login' }, 401);
      if (u.pathname === '/auth/v1/user') { if (q.method === 'PUT' && corpo.password) eu.pw = corpo.password; return fim(pub(eu)); }
      const rpc = u.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
      if (rpc) { const k = Object.keys(corpo); return fim(await como(uid, `select to_jsonb(public.${rpc[1]}(${k.map((n, i) => `${n} => $${i + 1}`).join(',')})) v`, k.map(n => corpo[n] && typeof corpo[n] === 'object' && n !== 'p_acessos' ? JSON.stringify(corpo[n]) : corpo[n]))); }
      if (u.pathname.startsWith('/rest/v1/')) return fim([]);
      if (u.pathname === '/functions/v1/equipe') {
        const c = await como(uid, 'select public.minha_conta() v'); if (!c || c.perfil !== 'admin') return fim({ erro: 'Só o administrador pode mudar a equipe.' }, 403);
        if (corpo.acao === 'criar') { const x = await novo(`${corpo.login}.${c.codigo}@equipe.skannio.invalid`, corpo.senha); 
          try { await db.query('insert into public.membros(loja_id,user_id,nome,login,papel,acessos) values($1,$2,$3,$4,$5,$6)', [c.loja, x.id, corpo.nome, corpo.login, corpo.perfil, corpo.acessos || null]); }
          catch (e) { delete users[x.email]; await db.query('delete from auth.users where id=$1', [x.id]); return fim({ erro: /limite_usuarios/.test(e.message) ? 'Seu plano permite 3 pessoas. Remova alguém ou mude de plano.' : e.message }, 400); }
        }
        const alvo = Object.values(users).find(x => x.id === corpo.id);
        if (corpo.acao === 'senha') alvo.pw = corpo.senha;
        if (corpo.acao === 'remover') { await db.query('delete from auth.users where id=$1', [corpo.id]); delete users[alvo.email]; }
        return fim({ ok: true });
      }
      if (u.pathname === '/functions/v1/plataforma') {
        if (!await como(uid, 'select to_jsonb(public.sou_dono()) v')) return fim({ erro: 'Só o administrador geral usa este painel.' }, 403);
        if (corpo.acao === 'criar') { const x = users[corpo.email] || await novo(corpo.email); const loja = await como(uid, 'select to_jsonb(public.adm_cria_cliente($1,$2,$3,$4,$5,$6)) v', [x.id, corpo.loja, corpo.nome, corpo.plano, corpo.situacao, corpo.ate]); return fim({ ok: true, loja, link: convida(x) }); }
        if (corpo.acao === 'link') return fim({ ok: true, link: convida(users[await como(uid, 'select to_jsonb(public.adm_link($1)) v', [corpo.loja])]) });
        if (corpo.acao === 'apagar') { const l = await como(uid, 'select to_jsonb(public.adm_apaga_cliente($1,$2)) v', [corpo.loja, corpo.confirma]); for (const id of l) { await db.query('delete from auth.users where id=$1', [id]); for (const e in users) if (users[e].id === id) delete users[e]; } return fim({ ok: true, falhas: 0 }); }
      }
      const f = u.pathname.match(/^\/storage\/v1\/object\/(?:authenticated\/)?fotos\/(.+)$/);
      if (f && q.method === 'POST') { fotos[f[1]] = cru; return fim({ Key: f[1] }); }
      if (f && fotos[f[1]]) { const m = fotos[f[1]], i = m.indexOf(Buffer.from([0xff, 0xd8])); r.setHeader('content-type', 'image/jpeg'); return r.end(i > 0 ? m.subarray(i) : m); }
      fim({ message: 'não achei' }, 404);
    } catch (e) { fim({ message: e.message }, 400); }
  }).listen(0);
  return { url: `http://localhost:${srv.address().port}`, db, fotos, novo, sessao, fecha: async () => { srv.closeAllConnections(); srv.close(); await db.end(); } };
};
