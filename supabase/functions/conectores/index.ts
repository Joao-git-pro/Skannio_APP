// Skannio — função "conectores": guarda as chaves das APIs e busca pedidos no Bling, no Tiny e no Mercado Livre.
// As chaves nunca voltam para o navegador. O app só recebe a lista de pedidos já no formato do Skannio.
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
function chaveServidor(): string {
  const legado = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legado) return legado;
  try { const m = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return String(m.default ?? Object.values(m)[0] ?? ""); } catch { return ""; }
}
const SB_SR = chaveServidor();
const APP_URL = Deno.env.get("SKANNIO_APP_URL") ?? "https://skannio.vercel.app";
const CALLBACK = `${SB_URL}/functions/v1/conectores/callback`;
const adm = createClient(SB_URL, SB_SR, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const CONECTORES = ["bling", "tiny", "ml"] as const;
type Conector = typeof CONECTORES[number];
type Linha = { pedido: string; codigo: string; produto: string; sku: string; qtd: number; canal: string; coleta: string; rastreio: string; status: string };
type Segredos = Record<string, unknown>;

class Falha extends Error { constructor(msg: string, public codigo = 400) { super(msg); } }

function json(dados: unknown, status = 200) {
  return new Response(JSON.stringify(dados), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hojeMenos = (dias: number) => new Date(Date.now() - dias * 864e5);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const br = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
const txt = (v: unknown) => (v == null ? "" : String(v)).trim();

async function lerSegredos(loja: string, c: Conector): Promise<Segredos> {
  const { data, error } = await adm.rpc("cx_segredo_ler", { p_loja: loja, p_conector: c });
  if (error) throw new Falha("Não consegui ler a conexão: " + error.message, 500);
  return (data ?? {}) as Segredos;
}
async function gravarSegredos(loja: string, c: Conector, s: Segredos) {
  const { error } = await adm.rpc("cx_segredo_gravar", { p_loja: loja, p_conector: c, p_segredos: s });
  if (error) throw new Falha("Não consegui salvar a conexão: " + error.message, 500);
}
async function marcar(loja: string, c: Conector, campos: Record<string, unknown>) {
  const { error } = await adm.from("conexoes").upsert({ loja_id: loja, conector: c, atualizado_em: new Date().toISOString(), ...campos }, { onConflict: "loja_id,conector" });
  if (error) throw new Falha("Não consegui atualizar a conexão: " + error.message, 500);
}
async function lerOpcoes(loja: string, c: Conector): Promise<Record<string, unknown>> {
  const { data } = await adm.from("conexoes").select("opcoes").eq("loja_id", loja).eq("conector", c).maybeSingle();
  return (data?.opcoes ?? {}) as Record<string, unknown>;
}

/* ---------------- Tokens OAuth ---------------- */
function basic(id: string, secret: string) { return "Basic " + btoa(`${id}:${secret}`); }
// Aplicativo do próprio Skannio (secrets da função). Uma loja pode usar um aplicativo próprio, se salvar as chaves.
const APP_ENV: Record<string, [string, string]> = { bling: ["BLING_CLIENT_ID", "BLING_CLIENT_SECRET"], ml: ["ML_CLIENT_ID", "ML_CLIENT_SECRET"] };
function app(c: string, s: Segredos) {
  const id = txt(s.client_id) || txt(Deno.env.get(APP_ENV[c]?.[0] ?? "")), secret = txt(s.client_id) ? txt(s.client_secret) : txt(Deno.env.get(APP_ENV[c]?.[1] ?? ""));
  return { id, secret };
}
const temApp = (c: string) => !!(Deno.env.get(APP_ENV[c]?.[0] ?? "") && Deno.env.get(APP_ENV[c]?.[1] ?? ""));

async function blingToken(form: Record<string, string>, s: Segredos) {
  const r = await fetch("https://www.bling.com.br/Api/v3/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "1.0", "enable-jwt": "1", Authorization: basic(app("bling", s).id, app("bling", s).secret) },
    body: new URLSearchParams(form),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Falha("O Bling recusou a autorização: " + (j?.error?.description || j?.error_description || j?.error?.message || r.status));
  return { access_token: j.access_token, refresh_token: j.refresh_token, expira: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
}
async function mlToken(form: Record<string, string>, s: Segredos) {
  const r = await fetch("https://api.mercadolibre.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ ...form, client_id: app("ml", s).id, client_secret: app("ml", s).secret }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Falha("O Mercado Livre recusou a autorização: " + (j?.message || j?.error || r.status));
  return { access_token: j.access_token, refresh_token: j.refresh_token, expira: Date.now() + (Number(j.expires_in) || 21600) * 1000, ml_user: j.user_id };
}
async function tokenValido(loja: string, c: Conector, s: Segredos): Promise<string> {
  if (!s.access_token) throw new Falha("Falta autorizar a conta. Toque em Autorizar.");
  if (Number(s.expira) > Date.now() + 60000) return txt(s.access_token);
  if (!s.refresh_token) throw new Falha("A autorização venceu. Toque em Autorizar de novo.");
  const novo = c === "bling"
    ? await blingToken({ grant_type: "refresh_token", refresh_token: txt(s.refresh_token) }, s)
    : await mlToken({ grant_type: "refresh_token", refresh_token: txt(s.refresh_token) }, s);
  Object.assign(s, novo);
  await gravarSegredos(loja, c, s);
  return novo.access_token;
}

/* ---------------- Bling ---------------- */
async function blingGet(tk: string, caminho: string) {
  for (let t = 0; t < 3; t++) {
    const r = await fetch("https://api.bling.com.br/Api/v3" + caminho, { headers: { Authorization: "Bearer " + tk, Accept: "application/json", "enable-jwt": "1" } });
    if (r.status === 429) { await dormir(1200); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Falha("Bling: " + (j?.error?.description || j?.error?.message || ("erro " + r.status)));
    return j;
  }
  throw new Falha("Bling: muitas consultas seguidas. Tente de novo em um minuto.");
}
async function blingPedidos(loja: string, s: Segredos, op: Record<string, unknown>, conhecidos: Set<string>, limite: number) {
  const tk = await tokenValido(loja, "bling", s);
  const sit = txt(op.situacoes || "6,15").split(/[^\d]+/).filter(Boolean);
  const mapaLojas = (op.lojas ?? {}) as Record<string, string>;
  const qs = (p: number) => `/pedidos/vendas?pagina=${p}&limite=100&dataInicial=${iso(hojeMenos(Number(op.dias) || 15))}` + sit.map((x) => `&idsSituacoes[]=${x}`).join("");
  const lista: any[] = [];
  for (let p = 1; p <= 5; p++) {
    const j = await blingGet(tk, qs(p));
    const d = Array.isArray(j?.data) ? j.data : [];
    lista.push(...d);
    if (d.length < 100) break;
    await dormir(400);
  }
  const linhas: Linha[] = [];
  let pulados = 0, feitos = 0;
  for (const p of lista) {
    const num = txt(p.numeroLoja) || txt(p.numero);
    if (conhecidos.has(num) || conhecidos.has(txt(p.numero))) { pulados++; continue; }
    if (feitos >= limite) continue;
    feitos++;
    await dormir(380); // o Bling aceita 3 consultas por segundo
    const d = (await blingGet(tk, `/pedidos/vendas/${p.id}`))?.data ?? {};
    const vols = d?.transporte?.volumes ?? [];
    const rast = txt(vols.find((v: any) => v?.codigoRastreamento)?.codigoRastreamento);
    const canal = mapaLojas[txt(d?.loja?.id)] || "";
    const coleta = txt(vols[0]?.servico) || txt(d?.transporte?.contato?.nome);
    for (const it of d?.itens ?? []) {
      linhas.push({ pedido: num, codigo: rast || num, produto: txt(it.descricao), sku: txt(it.codigo), qtd: Number(it.quantidade) || 1, canal, coleta, rastreio: rast, status: txt(d?.situacao?.valor) });
    }
  }
  return { linhas, pulados, restantes: Math.max(0, lista.length - pulados - feitos) };
}

/* ---------------- Tiny (API v2, token) ---------------- */
async function tinyPost(token: string, servico: string, extra: Record<string, string>) {
  const r = await fetch(`https://api.tiny.com.br/api2/${servico}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token, formato: "json", ...extra }),
  });
  const j = await r.json().catch(() => ({}));
  const ret = j?.retorno ?? {};
  if (ret.status === "Erro") {
    const e = ret.erros?.[0]?.erro ?? "erro desconhecido";
    if (Number(ret.codigo_erro) === 20 || /nenhum registro|nao retornou registros|não retornou registros/i.test(String(e))) return null;
    if (Number(ret.codigo_erro) === 6 || /bloqueada|excedido/i.test(String(e))) throw new Falha("Tiny: limite de consultas da API atingido. Tente de novo em um minuto.");
    throw new Falha("Tiny: " + e);
  }
  if (!r.ok) throw new Falha("Tiny: erro " + r.status);
  return ret;
}
async function tinyPedidos(s: Segredos, op: Record<string, unknown>, conhecidos: Set<string>, limite: number) {
  const token = txt(s.token);
  if (!token) throw new Falha("Falta o token da API do Tiny.");
  const sits = (Array.isArray(op.situacoes) ? op.situacoes : ["aprovado", "preparando_envio", "faturado"]) as string[];
  const lista: any[] = [];
  for (const sit of sits) {
    for (let p = 1; p <= 3; p++) {
      const ret = await tinyPost(token, "pedidos.pesquisa.php", { situacao: sit, dataInicial: br(hojeMenos(Number(op.dias) || 15)), pagina: String(p) });
      if (!ret) break;
      lista.push(...(ret.pedidos ?? []).map((x: any) => x.pedido));
      if (p >= Number(ret.numero_paginas || 1)) break;
    }
  }
  const linhas: Linha[] = [];
  let pulados = 0, feitos = 0;
  for (const p of lista) {
    const num = txt(p.numero_ecommerce) || txt(p.numero);
    if (conhecidos.has(num) || conhecidos.has(txt(p.numero))) { pulados++; continue; }
    if (feitos >= limite) continue;
    feitos++;
    await dormir(600);
    const ret = await tinyPost(token, "pedido.obter.php", { id: txt(p.id) });
    const d = ret?.pedido ?? {};
    const rast = txt(d.codigo_rastreamento);
    for (const w of d.itens ?? []) {
      const it = w.item ?? w;
      linhas.push({ pedido: num, codigo: rast || num, produto: txt(it.descricao), sku: txt(it.codigo), qtd: Number(it.quantidade) || 1, canal: txt(d?.ecommerce?.nomeEcommerce), coleta: txt(d.forma_envio), rastreio: rast, status: txt(d.situacao) });
    }
  }
  return { linhas, pulados, restantes: Math.max(0, lista.length - pulados - feitos) };
}

/* ---------------- Mercado Livre ---------------- */
async function mlGet(tk: string, caminho: string, novo = false) {
  for (let t = 0; t < 3; t++) {
    const h: Record<string, string> = { Authorization: "Bearer " + tk, Accept: "application/json" };
    if (novo) h["x-format-new"] = "true";
    const r = await fetch("https://api.mercadolibre.com" + caminho, { headers: h });
    if (r.status === 429) { await dormir(1500); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Falha("Mercado Livre: " + (j?.message || j?.error || ("erro " + r.status)));
    return j;
  }
  throw new Falha("Mercado Livre: muitas consultas seguidas. Tente de novo em um minuto.");
}
const ML_COLETA: Record<string, string> = { self_service: "ML Flex", cross_docking: "ML Coleta", drop_off: "ML Agência", xd_drop_off: "ML Agência" };
async function mlPedidos(loja: string, s: Segredos, op: Record<string, unknown>, conhecidos: Set<string>, limite: number) {
  const tk = await tokenValido(loja, "ml", s);
  const uid = txt(s.ml_user);
  if (!uid) throw new Falha("Falta autorizar a conta do Mercado Livre.");
  const desde = hojeMenos(Number(op.dias) || 15).toISOString();
  const ordens: any[] = [];
  for (let off = 0; off < 400; off += 50) {
    const j = await mlGet(tk, `/orders/search?seller=${uid}&order.status=paid&order.date_created.from=${encodeURIComponent(desde)}&sort=date_desc&limit=50&offset=${off}`);
    const r = j?.results ?? [];
    ordens.push(...r);
    if (r.length < 50) break;
  }
  const porEnvio = new Map<string, any[]>();
  let semEnvio = 0;
  for (const o of ordens) {
    const sid = txt(o?.shipping?.id);
    if (!sid) { semEnvio++; continue; }
    if (!porEnvio.has(sid)) porEnvio.set(sid, []);
    porEnvio.get(sid)!.push(o);
  }
  const linhas: Linha[] = [];
  let pulados = 0, full = 0, fora = 0, feitos = 0, restantes = 0;
  const ids = [...porEnvio.keys()];
  for (let i = 0; i < ids.length; i += 5) {
    const lote = ids.slice(i, i + 5).filter((sid) => {
      const os = porEnvio.get(sid)!;
      if (conhecidos.has(sid) || os.some((o) => conhecidos.has(txt(o.pack_id || o.id)) || conhecidos.has(txt(o.id)))) { pulados++; return false; }
      if (feitos >= limite) { restantes++; return false; }
      feitos++;
      return true;
    });
    const envios = await Promise.all(lote.map((sid) => mlGet(tk, `/shipments/${sid}`, true).catch(() => null)));
    lote.forEach((sid, k) => {
      const sh = envios[k];
      if (!sh) return;
      const tipo = txt(sh?.logistic?.type || sh?.logistic_type);
      if (tipo === "fulfillment") { full++; return; }
      if (txt(sh.status) !== "ready_to_ship") { fora++; return; }
      const os = porEnvio.get(sid)!;
      const ped = txt(os[0].pack_id || os[0].id);
      for (const o of os) for (const it of o.order_items ?? []) {
        linhas.push({ pedido: ped, codigo: sid, produto: txt(it?.item?.title), sku: txt(it?.item?.seller_sku), qtd: Number(it?.quantity) || 1, canal: "Mercado Livre", coleta: ML_COLETA[tipo] || tipo, rastreio: txt(sh.tracking_number), status: "pronto para enviar" });
      }
    });
  }
  return { linhas, pulados, restantes, full, fora, semEnvio };
}

async function buscar(loja: string, c: Conector, conhecidos: Set<string>, limite: number) {
  const s = await lerSegredos(loja, c);
  const op = await lerOpcoes(loja, c);
  if (c === "bling") return await blingPedidos(loja, s, op, conhecidos, limite);
  if (c === "tiny") return await tinyPedidos(s, op, conhecidos, limite);
  return await mlPedidos(loja, s, op, conhecidos, limite);
}

/* ---------------- Callback OAuth ---------------- */
// O domínio das funções não exibe HTML: o retorno volta para o app, que mostra o resultado.
function pagina(titulo: string, texto: string, ok: boolean, c = "") {
  const q = new URLSearchParams({ cx: ok ? "ok" : "erro", cxc: c, cxt: titulo, cxm: texto });
  return new Response(null, { status: 302, headers: { Location: `${APP_URL}/?${q.toString()}` } });
}
async function callback(u: URL) {
  const code = u.searchParams.get("code") ?? "", estado = u.searchParams.get("state") ?? "";
  if (!code || !estado) return pagina("Autorização cancelada", "O sistema não devolveu a autorização. Tente de novo pelo Skannio.", false);
  const { data: est } = await adm.rpc("cx_estado_usar", { p_estado: estado });
  if (!est) return pagina("Link vencido", "Este link de autorização venceu ou já foi usado. Volte ao Skannio e toque em Autorizar de novo.", false);
  const loja = est.loja_id as string, c = est.conector as Conector;
  try {
    const s = await lerSegredos(loja, c);
    let conta = "";
    if (c === "bling") {
      Object.assign(s, await blingToken({ grant_type: "authorization_code", code }, s));
      try { const j = await blingGet(txt(s.access_token), "/empresas/me/dados-basicos"); conta = txt(j?.data?.nome); } catch { conta = ""; }
    } else {
      Object.assign(s, await mlToken({ grant_type: "authorization_code", code, redirect_uri: CALLBACK }, s));
      try { const j = await mlGet(txt(s.access_token), "/users/me"); conta = txt(j?.nickname); } catch { conta = ""; }
    }
    await gravarSegredos(loja, c, s);
    await marcar(loja, c, { status: "conectado", erro: null, conta: conta || null, tem_chaves: true });
    return pagina(c === "bling" ? "Bling conectado" : "Mercado Livre conectado", (conta ? `Conta ${conta}. ` : "") + "Toque em Buscar pedidos.", true, c);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await marcar(loja, c, { status: "erro", erro: msg }).catch(() => {});
    return pagina("Não foi possível conectar", msg, false, c);
  }
}

/* ---------------- Ações do app ---------------- */
const CHAVES: Record<Conector, string[]> = { bling: ["client_id", "client_secret"], tiny: ["token"], ml: ["client_id", "client_secret"] };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const u = new URL(req.url);
  if (req.method === "GET" && u.pathname.endsWith("/callback")) return await callback(u);
  if (req.method !== "POST") return json({ erro: "Método não aceito." }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: ud, error: ue } = await adm.auth.getUser(jwt);
    if (ue || !ud?.user) throw new Falha("Entre na sua conta da nuvem de novo.", 401);
    const user = ud.user;
    const corpo = await req.json().catch(() => ({}));
    const acao = txt(corpo.acao), loja = txt(corpo.loja), c = txt(corpo.conector) as Conector;
    if (acao === "info") return json({ app: { bling: temApp("bling"), ml: temApp("ml") }, callback: CALLBACK });
    if (!CONECTORES.includes(c)) throw new Falha("Conector desconhecido.");
    const { data: mb } = await adm.from("membros").select("papel").eq("loja_id", loja).eq("user_id", user.id).maybeSingle();
    if (!mb) throw new Falha("Você não faz parte desta loja.", 403);
    const admin = mb.papel === "admin";
    const soAdmin = () => { if (!admin) throw new Falha("Só o administrador da loja pode mudar conexões.", 403); };

    if (acao === "salvar") {
      soAdmin();
      const s = await lerSegredos(loja, c);
      const novos = (corpo.segredos ?? {}) as Record<string, unknown>;
      let mudouChave = false;
      for (const k of CHAVES[c]) { const v = txt(novos[k]); if (v) { if (v !== txt(s[k])) mudouChave = true; s[k] = v; } }
      if (mudouChave && c !== "tiny") { delete s.access_token; delete s.refresh_token; delete s.expira; delete s.ml_user; }
      await gravarSegredos(loja, c, s);
      const completo = CHAVES[c].every((k) => txt(s[k]));
      const base = (corpo.opcoes && typeof corpo.opcoes === "object") ? { ...(await lerOpcoes(loja, c)), ...corpo.opcoes } : await lerOpcoes(loja, c);
      const opcoes = c !== "tiny" && completo ? { ...base, proprio: true } : base;
      await marcar(loja, c, { opcoes, tem_chaves: completo, ...(mudouChave ? { status: "pendente", conta: null, erro: null } : {}) });
      if (c === "tiny" && completo) {
        try {
          await tinyPost(txt(s.token), "pedidos.pesquisa.php", { dataInicial: br(hojeMenos(2)) });
          await marcar(loja, c, { status: "conectado", erro: null });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          await marcar(loja, c, { status: "erro", erro: msg });
          throw new Falha(msg);
        }
      }
      return json({ ok: true, completo });
    }
    if (acao === "autorizar") {
      soAdmin();
      const s = await lerSegredos(loja, c);
      if (c === "tiny") throw new Falha("O Tiny usa token: basta salvar.");
      const ap = app(c, s);
      if (!ap.id || !ap.secret) throw new Falha("O aplicativo do Skannio para o " + (c === "bling" ? "Bling" : "Mercado Livre") + " ainda não foi configurado. Use um aplicativo próprio ou fale com o suporte.");
      const estado = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      const { error } = await adm.rpc("cx_estado_criar", { p_estado: estado, p_loja: loja, p_conector: c, p_user: user.id, p_voltar: APP_URL });
      if (error) throw new Falha("Não consegui iniciar a autorização: " + error.message, 500);
      const { data: ex } = await adm.from("conexoes").select("status").eq("loja_id", loja).eq("conector", c).maybeSingle();
      if (!ex) await marcar(loja, c, { status: "pendente", tem_chaves: false });
      const url = c === "bling"
        ? `https://www.bling.com.br/Api/v3/oauth/authorize?response_type=code&client_id=${encodeURIComponent(ap.id)}&state=${estado}`
        : `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${encodeURIComponent(ap.id)}&redirect_uri=${encodeURIComponent(CALLBACK)}&state=${estado}`;
      return json({ url, callback: CALLBACK });
    }
    if (acao === "desconectar") {
      soAdmin();
      await adm.rpc("cx_segredo_apagar", { p_loja: loja, p_conector: c });
      await marcar(loja, c, { status: "pendente", conta: null, erro: null, tem_chaves: false, opcoes: {} });
      return json({ ok: true });
    }
    if (acao === "pedidos") {
      const conhecidos = new Set<string>((Array.isArray(corpo.conhecidos) ? corpo.conhecidos : []).slice(0, 5000).map((x: unknown) => txt(x)));
      const limite = Math.min(Math.max(Number(corpo.limite) || 60, 1), 150);
      try {
        const r = await buscar(loja, c, conhecidos, limite);
        await marcar(loja, c, { status: "conectado", erro: null, ultima_sync: new Date().toISOString() });
        return json({ ok: true, ...r });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await marcar(loja, c, { status: "erro", erro: msg }).catch(() => {});
        throw e;
      }
    }
    throw new Falha("Ação desconhecida.");
  } catch (e) {
    const f = e instanceof Falha ? e : new Falha(e instanceof Error ? e.message : String(e), 500);
    return json({ erro: f.message }, f.codigo);
  }
});
