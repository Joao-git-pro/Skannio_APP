// Skannio — função "conectores": guarda as chaves das APIs e busca pedidos no Bling, no Tiny, no Mercado Livre, na Shopee, na Magalu, na Nuvemshop e no WooCommerce.
// Quando a loja pede, também envia estoque e preço para o Mercado Livre, a Shopee, a Magalu, a Nuvemshop e o WooCommerce.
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
const CONECTORES = ["bling", "tiny", "ml", "sp", "mg", "nv", "woo"] as const;
type Conector = typeof CONECTORES[number];
const NOMES: Record<Conector, string> = { bling: "Bling", tiny: "Tiny", ml: "Mercado Livre", sp: "Shopee", mg: "Magalu", nv: "Nuvemshop", woo: "WooCommerce" };
// Nestes, a loja cola a chave dela. Nos outros, ela autoriza no site do canal.
const COM_CHAVE: Conector[] = ["tiny", "woo"];
type Linha = { pedido: string; codigo: string; produto: string; sku: string; qtd: number; canal: string; coleta: string; rastreio: string; status: string };
// Vendido no canal, mas ainda não pronto para expedir. O app desconta do estoque que oferece.
type Espera = { pedido: string; sku: string; nome: string; qtd: number };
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
const APP_ENV: Record<string, [string, string]> = { bling: ["BLING_CLIENT_ID", "BLING_CLIENT_SECRET"], ml: ["ML_CLIENT_ID", "ML_CLIENT_SECRET"], sp: ["SHOPEE_PARTNER_ID", "SHOPEE_PARTNER_KEY"], mg: ["MAGALU_CLIENT_ID", "MAGALU_CLIENT_SECRET"], nv: ["NUVEMSHOP_APP_ID", "NUVEMSHOP_CLIENT_SECRET"] };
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
/* Shopee: cada chamada leva uma assinatura feita com a chave do aplicativo. */
const SP_API = "https://openplatform.shopee.com.br";
async function spUrl(caminho: string, extra: Record<string, string> = {}, token = "", loja = "") {
  const ap = app("sp", {}), ts = String(Math.floor(Date.now() / 1000)), enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(ap.secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const m = await crypto.subtle.sign("HMAC", k, enc.encode(ap.id + "/api/v2" + caminho + ts + token + loja));
  const sign = [...new Uint8Array(m)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${SP_API}/api/v2${caminho}?` + new URLSearchParams({ partner_id: ap.id, timestamp: ts, sign, ...(token ? { access_token: token, shop_id: loja } : {}), ...extra });
}
async function spToken(caminho: string, corpo: Record<string, unknown>) {
  const r = await fetch(await spUrl(caminho), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...corpo, partner_id: Number(app("sp", {}).id) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Falha("A Shopee recusou a autorização: " + (j?.message || j?.error || r.status));
  return { access_token: j.access_token, refresh_token: j.refresh_token, expira: Date.now() + (Number(j.expire_in) || 14400) * 1000 };
}
/* Magalu: o código é trocado com JSON e a renovação vai como formulário, como pede a documentação do ID Magalu. */
const MG_ESCOPOS = "open:order-order-seller:read open:order-delivery-seller:read open:portfolio-stocks-seller:read open:portfolio-stocks-seller:write open:portfolio-prices-seller:write";
async function mgToken(form: Record<string, string>) {
  const ap = app("mg", {}), corpo = { ...form, client_id: ap.id, client_secret: ap.secret }, renova = form.grant_type === "refresh_token";
  const r = await fetch("https://id.magalu.com/oauth/token", { method: "POST", headers: { "Content-Type": renova ? "application/x-www-form-urlencoded" : "application/json", Accept: "application/json" }, body: renova ? new URLSearchParams(corpo) : JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Falha("A Magalu recusou a autorização: " + (j?.error_description || j?.error || r.status));
  return { access_token: j.access_token, refresh_token: j.refresh_token ?? form.refresh_token, expira: Date.now() + (Number(j.expires_in) || 7200) * 1000 };
}
async function nvToken(code: string) {
  const ap = app("nv", {});
  const r = await fetch("https://www.tiendanube.com/apps/authorize/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_id: ap.id, client_secret: ap.secret, grant_type: "authorization_code", code }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token || !j.user_id) throw new Falha("A Nuvemshop recusou a autorização: " + (j?.error_description || j?.error || r.status));
  return { access_token: j.access_token, nv_loja: txt(j.user_id) };
}
async function tokenValido(loja: string, c: Conector, s: Segredos): Promise<string> {
  if (!s.access_token) throw new Falha("Falta autorizar a conta. Toque em Autorizar.");
  if (Number(s.expira) > Date.now() + 60000) return txt(s.access_token);
  if (!s.refresh_token) throw new Falha("A autorização venceu. Toque em Autorizar de novo.");
  const novo = c === "bling"
    ? await blingToken({ grant_type: "refresh_token", refresh_token: txt(s.refresh_token) }, s)
    : c === "sp"
    ? await spToken("/auth/access_token/get", { refresh_token: txt(s.refresh_token), shop_id: Number(s.sp_loja) })
    : c === "mg"
    ? await mgToken({ grant_type: "refresh_token", refresh_token: txt(s.refresh_token) })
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
  const linhas: Linha[] = [], espera: Espera[] = [];
  const aguarda = (os: any[]) => { for (const o of os) for (const it of o.order_items ?? []) espera.push({ pedido: txt(o.pack_id || o.id), sku: txt(it?.item?.seller_sku), nome: txt(it?.item?.title), qtd: Number(it?.quantity) || 1 }); };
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
      if (!sh) { aguarda(porEnvio.get(sid)!); return; }
      const tipo = txt(sh?.logistic?.type || sh?.logistic_type);
      if (tipo === "fulfillment") { full++; return; }
      if (txt(sh.status) !== "ready_to_ship") { fora++; if (/^(pending|handling)$/.test(txt(sh.status))) aguarda(porEnvio.get(sid)!); return; }
      const os = porEnvio.get(sid)!;
      const ped = txt(os[0].pack_id || os[0].id);
      for (const o of os) for (const it of o.order_items ?? []) {
        linhas.push({ pedido: ped, codigo: sid, produto: txt(it?.item?.title), sku: txt(it?.item?.seller_sku), qtd: Number(it?.quantity) || 1, canal: "Mercado Livre", coleta: ML_COLETA[tipo] || tipo, rastreio: txt(sh.tracking_number), status: "pronto para enviar" });
      }
    });
  }
  return { linhas, pulados, restantes, full, fora, semEnvio, espera };
}

/* ---------------- Shopee ---------------- */
async function spGet(tk: string, loja: string, caminho: string, extra: Record<string, string> = {}) {
  for (let t = 0; t < 3; t++) {
    const r = await fetch(await spUrl(caminho, extra, tk, loja));
    const j = await r.json().catch(() => ({}));
    if (r.status === 429 || /too_many|rate_limit/i.test(txt(j?.error))) { await dormir(1500); continue; }
    if (!r.ok || j?.error) throw new Falha("Shopee: " + (j?.message || j?.error || ("erro " + r.status)));
    return j?.response ?? {};
  }
  throw new Falha("Shopee: muitas consultas seguidas. Tente de novo em um minuto.");
}
async function spPedidos(loja: string, s: Segredos, op: Record<string, unknown>, conhecidos: Set<string>, limite: number) {
  const tk = await tokenValido(loja, "sp", s), shop = txt(s.sp_loja);
  const ate = Math.floor(Date.now() / 1000), de = ate - Math.min(Number(op.dias) || 15, 15) * 86400 + 60; // a Shopee aceita no máximo 15 dias
  const ids: string[] = [], semPacote: string[] = [], espera: Espera[] = [];
  let pulados = 0, full = 0, fora = 0;
  // PROCESSED é o pedido com envio já organizado: só ele tem código de rastreio para bipar.
  for (const st of ["PROCESSED", "READY_TO_SHIP"]) {
    for (let cursor = "", p = 0; p < 10; p++) {
      const j = await spGet(tk, shop, "/order/get_order_list", { time_range_field: "create_time", time_from: String(de), time_to: String(ate), page_size: "100", order_status: st, ...(cursor ? { cursor } : {}) });
      for (const o of j.order_list ?? []) {
        if (conhecidos.has(txt(o.order_sn))) pulados++;
        else if (st === "READY_TO_SHIP") { fora++; semPacote.push(txt(o.order_sn)); }
        else ids.push(txt(o.order_sn));
      }
      if (!j.more || !j.next_cursor) break;
      cursor = txt(j.next_cursor);
    }
  }
  const linhas: Linha[] = [], agora = ids.slice(0, limite);
  const aguarda = (o: any) => { for (const it of o.item_list ?? []) espera.push({ pedido: txt(o.order_sn), sku: txt(it.model_sku) || txt(it.item_sku), nome: txt(it.item_name), qtd: Number(it.model_quantity_purchased) || 1 }); };
  for (let i = 0; i < semPacote.length; i += 50) {
    const j = await spGet(tk, shop, "/order/get_order_detail", { order_sn_list: semPacote.slice(i, i + 50).join(","), response_optional_fields: "item_list,fulfillment_flag" });
    for (const o of j.order_list ?? []) if (txt(o.fulfillment_flag) !== "fulfilled_by_shopee") aguarda(o);
  }
  for (let i = 0; i < agora.length; i += 50) {
    const j = await spGet(tk, shop, "/order/get_order_detail", { order_sn_list: agora.slice(i, i + 50).join(","), response_optional_fields: "item_list,shipping_carrier,fulfillment_flag" });
    for (const o of j.order_list ?? []) {
      if (txt(o.fulfillment_flag) === "fulfilled_by_shopee") { full++; continue; }
      const sn = txt(o.order_sn), rast = txt((await spGet(tk, shop, "/logistics/get_tracking_number", { order_sn: sn })).tracking_number);
      if (!rast) { fora++; aguarda(o); continue; }
      for (const it of o.item_list ?? []) {
        linhas.push({ pedido: sn, codigo: rast, produto: [txt(it.item_name), txt(it.model_name)].filter(Boolean).join(" "), sku: txt(it.model_sku) || txt(it.item_sku), qtd: Number(it.model_quantity_purchased) || 1, canal: "Shopee", coleta: txt(o.shipping_carrier), rastreio: rast, status: "pronto para enviar" });
      }
      await dormir(120);
    }
  }
  return { linhas, pulados, restantes: ids.length - agora.length, full, fora, espera };
}

/* ---------------- Magalu ---------------- */
async function mgGet(tk: string, caminho: string) {
  for (let t = 0; t < 3; t++) {
    const r = await fetch("https://api.magalu.com/seller/v1" + caminho, { headers: { Authorization: "Bearer " + tk, Accept: "application/json" } });
    if (r.status === 429) { await dormir(1500); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Falha("Magalu: " + (r.status === 401 ? "a autorização foi cancelada. Conecte de novo." : r.status === 403 ? "a conta não liberou a leitura de pedidos. Conecte com a conta de empresa da loja." : txt(j?.message) || "erro " + r.status));
    return j;
  }
  throw new Falha("Magalu: muitas consultas seguidas. Tente de novo em um minuto.");
}
async function mgPedidos(loja: string, s: Segredos, op: Record<string, unknown>, conhecidos: Set<string>, limite: number) {
  const tk = await tokenValido(loja, "mg", s), desde = encodeURIComponent(hojeMenos(Number(op.dias) || 15).toISOString());
  const linhas: Linha[] = [], espera: Espera[] = [];
  let pulados = 0, full = 0, fora = 0, feitos = 0, restantes = 0;
  // A etiqueta só sai depois da nota: "invoiced" é o que está pronto para bipar, "approved" ainda espera a nota.
  for (const st of ["invoiced", "approved"]) {
    for (let off = 0, p = 0; p < 20; p++) {
      const j = await mgGet(tk, `/deliveries?status=${st}&purchased_at__gte=${desde}&_sort=purchased_at:desc&_limit=50&_offset=${off}`);
      const d = Array.isArray(j?.results) ? j.results : [];
      for (const e of d) {
        // Um pedido pode sair em várias entregas, e cada entrega é um pacote.
        const ped = txt(e.code) || txt(e.id);
        if (conhecidos.has(ped)) { pulados++; continue; }
        if (/fulfillment/i.test(JSON.stringify(e?.shipping?.provider ?? ""))) { full++; continue; }
        if (st === "approved") { fora++; for (const it of e.items ?? []) espera.push({ pedido: ped, sku: txt(it?.info?.sku), nome: txt(it?.info?.name), qtd: Number(it?.quantity) || 1 }); continue; }
        if (feitos >= limite) { restantes++; continue; }
        feitos++;
        for (const it of e.items ?? []) linhas.push({ pedido: ped, codigo: ped, produto: txt(it?.info?.name), sku: txt(it?.info?.sku), qtd: Number(it?.quantity) || 1, canal: "Magalu", coleta: txt(e?.shipping?.provider?.name), rastreio: "", status: "pronto para enviar" });
      }
      off += d.length;
      if (!d.length || !j?.meta?.links?.next) break;
    }
  }
  return { linhas, pulados, restantes, full, fora, espera };
}

/* ---------------- Nuvemshop ---------------- */
async function nvGet(s: Segredos, caminho: string) {
  for (let t = 0; t < 3; t++) {
    const r = await fetch(`https://api.nuvemshop.com.br/2025-03/${encodeURIComponent(txt(s.nv_loja))}${caminho}`, { headers: { Authorization: "Bearer " + txt(s.access_token), Authentication: "bearer " + txt(s.access_token), "User-Agent": `Skannio (${APP_URL})`, Accept: "application/json" } });
    if (r.status === 429) { await dormir(1500); continue; }
    if (r.status === 404) return null; // página depois da última
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Falha("Nuvemshop: " + (r.status === 401 ? "a autorização foi cancelada. Conecte de novo." : j?.description || j?.message || ("erro " + r.status)));
    return j;
  }
  throw new Falha("Nuvemshop: muitas consultas seguidas. Tente de novo em um minuto.");
}
async function nvPedidos(s: Segredos, op: Record<string, unknown>, conhecidos: Set<string>, limite: number) {
  if (!s.access_token) throw new Falha("Falta autorizar a conta da Nuvemshop.");
  const linhas: Linha[] = [], desde = encodeURIComponent(hojeMenos(Number(op.dias) || 15).toISOString());
  const refs: Record<string, string> = {};
  let pulados = 0, fora = 0, feitos = 0, restantes = 0;
  for (let p = 1; p <= 10; p++) {
    const d = await nvGet(s, `/orders?status=open&payment_status=paid&created_at_min=${desde}&per_page=50&page=${p}`);
    if (!Array.isArray(d)) break;
    for (const o of d) {
      const num = txt(o.number);
      if (conhecidos.has(num)) { pulados++; continue; }
      if (/^(shipped|fulfilled|delivered)$/i.test(txt(o.shipping_status))) { fora++; continue; }
      if (feitos >= limite) { restantes++; continue; }
      feitos++;
      refs[num] = `${txt(s.nv_loja)}|${txt(o.id)}`;
      const rast = txt(o.shipping_tracking_number), envio = typeof o.shipping_option === "string" ? txt(o.shipping_option) : txt(o.shipping_option?.name);
      for (const it of o.products ?? []) linhas.push({ pedido: num, codigo: rast || num, produto: txt(it.name), sku: txt(it.sku), qtd: Number(it.quantity) || 1, canal: "Loja própria", coleta: envio, rastreio: rast, status: "pago" });
    }
    if (d.length < 50) break;
  }
  return { linhas, pulados, restantes, fora, refs };
}

/* ---------------- WooCommerce ---------------- */
// O endereço vem do lojista: só vale site público com https, nunca um endereço da rede interna.
function wooBase(v: string) {
  let u: URL;
  try { u = new URL(/^[a-z]+:\/\//i.test(v) ? v : "https://" + v); } catch { throw new Falha("Confira o endereço da loja."); }
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (u.protocol !== "https:" || u.port || u.username || u.password) throw new Falha("Use o endereço da loja com https, sem porta.");
  if (!/\.[a-z][a-z0-9-]+$/.test(h) || /(^|\.)(localhost|local|internal|lan|home|test|invalid)$/.test(h)) throw new Falha("Use o endereço público da loja, como https://minhaloja.com.br.");
  return u.origin + u.pathname.replace(/\/+$/, "");
}
const interno = (ip: string) => /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(ip) || /^(::|fc|fd|fe[89ab])/i.test(ip);
async function wooChama(s: Segredos, caminho: string, corpo?: unknown): Promise<any> {
  const base = wooBase(txt(s.url));
  for (const tipo of ["A", "AAAA"] as const) {
    const ips = await Deno.resolveDns(new URL(base).hostname, tipo).catch(() => [] as string[]);
    if (ips.some(interno)) throw new Falha("Use o endereço público da loja.");
  }
  const r = await fetch(`${base}/wp-json/wc/v3${caminho}`, { method: corpo ? "POST" : "GET", body: corpo ? JSON.stringify(corpo) : undefined, redirect: "manual", signal: AbortSignal.timeout(20000), headers: { Authorization: basic(txt(s.consumer_key), txt(s.consumer_secret)), Accept: "application/json", ...(corpo ? { "Content-Type": "application/json" } : {}) } })
    .catch(() => { throw new Falha("WooCommerce: não consegui abrir o site da loja. Confira o endereço."); });
  if (r.status >= 300 && r.status < 400) throw new Falha("WooCommerce: o site redireciona para outro endereço. Use o endereço final da loja, com ou sem www.");
  if (corpo && (r.status === 401 || r.status === 403)) throw new SemAcesso("WooCommerce: a chave só permite leitura. Gere uma com permissão de leitura e escrita e troque em Alterar chaves.");
  if (r.status === 401 || r.status === 403) throw new Falha("WooCommerce: a loja recusou as chaves. Gere uma chave com permissão de leitura.");
  const j = await r.json().catch(() => null);
  if (r.status === 404 && /_invalid_id$/.test(txt(j?.code))) throw new Falha("WooCommerce: a loja não achou esse registro.", 404);
  if (r.status === 404) throw new Falha("WooCommerce: não achei a API nesse endereço. Confira se o WooCommerce está ativo.");
  if (!r.ok || !j) throw new Falha("WooCommerce: a loja respondeu com erro " + r.status + ".");
  return j;
}
async function wooGet(s: Segredos, caminho: string) {
  const j = await wooChama(s, caminho);
  if (!Array.isArray(j)) throw new Falha("WooCommerce: a loja não devolveu uma lista. Confira o endereço.");
  return j as any[];
}
async function wooPedidos(s: Segredos, op: Record<string, unknown>, conhecidos: Set<string>, limite: number) {
  if (!s.consumer_key) throw new Falha("Faltam as chaves do WooCommerce.");
  const linhas: Linha[] = [], desde = encodeURIComponent(hojeMenos(Number(op.dias) || 15).toISOString());
  const refs: Record<string, string> = {}, casa = new URL(wooBase(txt(s.url))).hostname;
  let pulados = 0, feitos = 0, restantes = 0;
  for (let p = 1; p <= 5; p++) {
    const d = await wooGet(s, `/orders?status=processing&after=${desde}&dates_are_gmt=true&per_page=100&page=${p}`);
    for (const o of d) {
      const num = txt(o.number) || txt(o.id);
      if (conhecidos.has(num)) { pulados++; continue; }
      if (feitos >= limite) { restantes++; continue; }
      feitos++;
      refs[num] = `${casa}|${txt(o.id)}`;
      for (const it of o.line_items ?? []) linhas.push({ pedido: num, codigo: num, produto: txt(it.name), sku: txt(it.sku), qtd: Number(it.quantity) || 1, canal: "Loja própria", coleta: txt(o.shipping_lines?.[0]?.method_title), rastreio: "", status: "pago" });
    }
    if (d.length < 100) break;
  }
  return { linhas, pulados, restantes, refs };
}

async function buscar(loja: string, c: Conector, conhecidos: Set<string>, limite: number) {
  const s = await lerSegredos(loja, c);
  const op = await lerOpcoes(loja, c);
  if (c === "bling") return await blingPedidos(loja, s, op, conhecidos, limite);
  if (c === "tiny") return await tinyPedidos(s, op, conhecidos, limite);
  if (c === "sp") return await spPedidos(loja, s, op, conhecidos, limite);
  if (c === "mg") return await mgPedidos(loja, s, op, conhecidos, limite);
  if (c === "nv") return await nvPedidos(s, op, conhecidos, limite);
  if (c === "woo") return await wooPedidos(s, op, conhecidos, limite);
  return await mlPedidos(loja, s, op, conhecidos, limite);
}

/* ---------------- Cancelados no canal ---------------- */
// Só interessa o que o Skannio já tem. skus ajuda o app a não confundir pedidos de lojas diferentes com o mesmo número.
type Cancelado = { pedido: string; skus: string[] };
async function cancelados(loja: string, c: Conector, dias: number, conhecidos: Set<string>): Promise<Cancelado[]> {
  if (!conhecidos.size || c === "bling" || c === "tiny") return [];
  const s = await lerSegredos(loja, c), desde = encodeURIComponent(hojeMenos(dias).toISOString()), l: Cancelado[] = [];
  const poe = (pedido: string, skus: unknown[] = []) => { if (conhecidos.has(pedido) && !l.some((x) => x.pedido === pedido)) l.push({ pedido, skus: skus.map(txt).filter(Boolean) }); };
  if (c === "ml") {
    const tk = await tokenValido(loja, "ml", s), le = async (st: string) => {
      const os: any[] = [];
      for (let off = 0; off < 400; off += 50) { const d = (await mlGet(tk, `/orders/search?seller=${txt(s.ml_user)}&order.status=${st}&order.date_created.from=${desde}&sort=date_desc&limit=50&offset=${off}`))?.results ?? []; os.push(...d); if (d.length < 50) break; }
      return os;
    };
    const fora = (await le("cancelled")).filter((o) => conhecidos.has(txt(o.pack_id || o.id)));
    // Um pacote junta várias compras: se alguma continua valendo, ele não foi cancelado.
    const vivos = fora.some((o) => o.pack_id) ? new Set((await le("paid")).map((o) => txt(o.pack_id || o.id))) : new Set<string>();
    for (const o of fora) { const id = txt(o.pack_id || o.id); if (!vivos.has(id)) poe(id); }
  } else if (c === "sp") {
    const tk = await tokenValido(loja, "sp", s), ate = Math.floor(Date.now() / 1000), de = ate - Math.min(dias, 15) * 86400 + 60;
    for (let cursor = "", p = 0; p < 10; p++) {
      const j = await spGet(tk, txt(s.sp_loja), "/order/get_order_list", { time_range_field: "create_time", time_from: String(de), time_to: String(ate), page_size: "100", order_status: "CANCELLED", ...(cursor ? { cursor } : {}) });
      for (const o of j.order_list ?? []) poe(txt(o.order_sn));
      if (!j.more || !j.next_cursor) break;
      cursor = txt(j.next_cursor);
    }
  } else if (c === "mg") {
    const tk = await tokenValido(loja, "mg", s);
    for (let off = 0, p = 0; p < 10; p++) {
      const j = await mgGet(tk, `/deliveries?status=cancelled&purchased_at__gte=${desde}&_sort=purchased_at:desc&_limit=50&_offset=${off}`), d = j?.results ?? [];
      for (const e of d) poe(txt(e.code) || txt(e.id));
      off += d.length;
      if (!d.length || !j?.meta?.links?.next) break;
    }
  } else {
    for (let p = 1; p <= 5; p++) {
      const d = c === "nv" ? await nvGet(s, `/orders?status=cancelled&created_at_min=${desde}&per_page=50&page=${p}`) : await wooGet(s, `/orders?status=cancelled&after=${desde}&dates_are_gmt=true&per_page=50&page=${p}`);
      if (!Array.isArray(d)) break;
      for (const o of d) poe(txt(o.number) || txt(o.id), (o.products ?? o.line_items ?? []).map((i: any) => i.sku));
      if (d.length < 50) break;
    }
  }
  return l;
}

/* ---------------- Estoque e preço para o canal ---------------- */
// Só roda quando a loja pede. Acha o anúncio pelo código do produto e troca o número de lá pelo do Skannio.
// refs é o endereço do anúncio no canal: o app guarda e manda de volta, para não procurar de novo.
type Envio = { sku: string; codigos: string[]; qtd: number; preco: number; refs: string[] };
type Feito = { sku: string; st: "ok" | "nao" | "full" | "erro"; msg?: string; refs: string[] };
class SemAcesso extends Falha {}
const codigo = (v: unknown) => txt(v).toUpperCase();
const temCodigo = (i: Envio, ...v: unknown[]) => v.some((x) => txt(x) && i.codigos.some((c) => codigo(c) === codigo(x)));
const PESO = { nao: 0, full: 1, ok: 2, erro: 3 };
function junta(l: Feito[], n: Feito) {
  const a = l.find((x) => x.sku === n.sku);
  if (!a) { l.push(n); return; }
  if (PESO[n.st] > PESO[a.st]) a.st = n.st;
  if (n.msg && !(a.msg ?? "").includes(n.msg)) a.msg = [a.msg, n.msg].filter(Boolean).join(" ");
  a.refs = [...new Set([...a.refs, ...n.refs])];
}
// Uma chamada que pode gravar. Quem chama decide o que fazer com cada erro.
async function api(url: string, metodo: string, cab: Record<string, string>, corpo?: unknown) {
  for (let t = 0; t < 3; t++) {
    const r = await fetch(url, { method: metodo, headers: { Accept: "application/json", ...(corpo === undefined ? {} : { "Content-Type": "application/json" }), ...cab }, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(20000) });
    if (r.status === 429) { await r.body?.cancel(); await dormir(1500); continue; }
    return { st: r.status, ok: r.ok, j: await r.json().catch(() => ({})) as any };
  }
  throw new Falha("Muitas alterações seguidas. O canal pediu para esperar um minuto.");
}
// Cuida de um produto por vez até acabar o tempo. O que sobrar volta em "resto" e o app pede de novo.
async function umPorUm(itens: Envio[], fim: number, f: (i: Envio) => Promise<Feito>) {
  const feitos: Feito[] = [], resto: string[] = [];
  for (const i of itens) {
    if (Date.now() > fim) { resto.push(i.sku); continue; }
    try { junta(feitos, await f(i)); } catch (e) {
      if (e instanceof SemAcesso) throw e;
      junta(feitos, { sku: i.sku, st: "erro", msg: e instanceof Error ? e.message : String(e), refs: i.refs });
    }
  }
  return { feitos, resto };
}

async function mlEstoque(loja: string, s: Segredos, itens: Envio[], fim: number) {
  const tk = await tokenValido(loja, "ml", s), uid = txt(s.ml_user), base = "https://api.mercadolibre.com", cab = { Authorization: "Bearer " + tk };
  if (!uid) throw new Falha("Falta autorizar a conta do Mercado Livre.");
  const eu = await mlGet(tk, `/users/${uid}`);
  if ((eu?.tags ?? []).includes("warehouse_management")) throw new Falha("Esta conta divide o estoque entre vários depósitos no Mercado Livre. O envio do Skannio ainda não funciona com ela.");
  return await umPorUm(itens, fim, async (i) => {
    let ids = i.refs;
    if (!ids.length) {
      const achou = new Set<string>();
      for (const c of i.codigos) for (const campo of ["seller_sku", "sku"]) {
        const l = (await mlGet(tk, `/users/${uid}/items/search?${campo}=${encodeURIComponent(c)}`))?.results ?? [];
        l.forEach((x: unknown) => achou.add(txt(x)));
        if (l.length) break;
      }
      ids = [...achou];
    }
    const r: Feito[] = [{ sku: i.sku, st: "nao", refs: [] }];
    for (const id of ids) {
      const a = await mlGet(tk, `/items/${encodeURIComponent(id)}?include_attributes=all`);
      if (txt(a?.status) === "closed") continue;
      if (txt(a?.shipping?.logistic_type) === "fulfillment") { junta(r, { sku: i.sku, st: "full", refs: [id] }); continue; }
      const vars: any[] = a?.variations ?? [], skuDe = (v: any) => (v?.attributes ?? []).find((x: any) => x?.id === "SELLER_SKU")?.value_name;
      let corpo: Record<string, unknown> | null = null, msg: string | undefined;
      if (vars.length) {
        const meus = vars.filter((v) => temCodigo(i, skuDe(v), v?.seller_custom_field));
        if (!meus.length && vars.length === 1) meus.push(vars[0]);
        if (!meus.length) { junta(r, { sku: i.sku, st: "erro", msg: `O anúncio ${id} tem variações sem SKU. Preencha o SKU de cada uma.`, refs: [id] }); continue; }
        // O preço é um só para todas as variações: só muda quando este produto é o anúncio inteiro.
        const preco = i.preco > 0 && meus.length === vars.length;
        if (i.preco > 0 && !preco) msg = `O preço do anúncio ${id} vale para todas as variações: mude por lá.`;
        // Todas as variações vão no pedido, porque o Mercado Livre apaga as que faltarem.
        if (meus.some((v) => v.available_quantity !== i.qtd || (preco && v.price !== i.preco))) corpo = { variations: vars.map((v) => meus.includes(v) ? { id: v.id, available_quantity: i.qtd, ...(preco ? { price: i.preco } : {}) } : { id: v.id }) };
      } else if (a?.available_quantity !== i.qtd || (i.preco > 0 && a?.price !== i.preco)) corpo = { available_quantity: i.qtd, ...(i.preco > 0 ? { price: i.preco } : {}) };
      if (corpo) {
        const x = await api(`${base}/items/${encodeURIComponent(id)}`, "PUT", cab, corpo);
        if (x.st === 401 || x.st === 403) throw new SemAcesso("Mercado Livre: a conta não liberou a alteração de anúncios. Conecte de novo.");
        if (!x.ok) { junta(r, { sku: i.sku, st: "erro", msg: `Anúncio ${id}: ${txt(x.j?.cause?.[0]?.message) || txt(x.j?.message) || "erro " + x.st}`, refs: [id] }); continue; }
      }
      junta(r, { sku: i.sku, st: "ok", msg, refs: [id] });
    }
    return r[0];
  });
}

async function spPost(tk: string, shop: string, caminho: string, corpo: unknown) {
  const x = await api(await spUrl(caminho, {}, tk, shop), "POST", {}, corpo);
  if (/permission|error_auth/i.test(txt(x.j?.error))) throw new SemAcesso("Shopee: a conta não liberou a alteração de produtos. Conecte de novo.");
  const falhas: any[] = x.j?.response?.failure_list ?? [];
  if ((!x.ok || x.j?.error) && !falhas.length) throw new Falha("Shopee: " + (txt(x.j?.message) || txt(x.j?.error) || "erro " + x.st));
  return falhas;
}
async function spEstoque(loja: string, s: Segredos, itens: Envio[], fim: number, cursor: number) {
  const tk = await tokenValido(loja, "sp", s), shop = txt(s.sp_loja), feitos: Feito[] = [], resto: string[] = [];
  const grava = async (porItem: Map<string, [string, Envio][]>) => {
    for (const [item, ms] of porItem) {
      if (Date.now() > fim + 20000) { ms.forEach(([, i]) => resto.push(i.sku)); continue; }
      const ref = (m: string) => [`${item}:${m}`];
      try {
        const f = await spPost(tk, shop, "/product/update_stock", { item_id: Number(item), stock_list: ms.map(([m, i]) => ({ model_id: Number(m), seller_stock: [{ stock: i.qtd }] })) });
        const cp = ms.filter(([, i]) => i.preco > 0), fp = cp.length ? await spPost(tk, shop, "/product/update_price", { item_id: Number(item), price_list: cp.map(([m, i]) => ({ model_id: Number(m), original_price: i.preco })) }) : [];
        for (const [m, i] of ms) {
          const ruim = [...f, ...fp].find((x) => txt(x?.model_id || 0) === m);
          junta(feitos, { sku: i.sku, st: ruim ? "erro" : "ok", msg: ruim ? "Shopee: " + txt(ruim.failed_reason) : undefined, refs: ref(m) });
        }
      } catch (e) {
        if (e instanceof SemAcesso) throw e;
        for (const [m, i] of ms) junta(feitos, { sku: i.sku, st: "erro", msg: e instanceof Error ? e.message : String(e), refs: ref(m) });
      }
    }
  };
  const poe = (mapa: Map<string, [string, Envio][]>, item: string, m: string, i: Envio) => { const l = mapa.get(item) ?? []; if (!l.some(([x]) => x === m)) l.push([m, i]); mapa.set(item, l); };
  const direto = new Map<string, [string, Envio][]>();
  for (const i of itens) for (const r of i.refs) { const [a, m] = r.split(":"); if (/^\d+$/.test(a) && /^\d+$/.test(m ?? "")) poe(direto, a, m, i); }
  await grava(direto);
  // A Shopee não procura pelo SKU da variação: é preciso passar pelos anúncios, uma página por vez.
  const busca = itens.filter((i) => !i.refs.length);
  const donos = new Map<string, Envio[]>();
  for (const i of busca) for (const c of new Set(i.codigos.map(codigo))) donos.set(c, [...(donos.get(c) ?? []), i]);
  let prox: number | null = busca.length ? cursor : null;
  while (prox != null && Date.now() < fim) {
    const l = await spGet(tk, shop, "/product/get_item_list", { offset: String(prox), page_size: "50", item_status: "NORMAL" });
    const ids = (l.item ?? []).map((x: any) => txt(x.item_id)), achou = new Map<string, [string, Envio][]>();
    if (ids.length) {
      const b = (await spGet(tk, shop, "/product/get_item_base_info", { item_id_list: ids.join(",") })).item_list ?? [], comVar = b.filter((x: any) => x.has_model);
      for (const x of b) if (!x.has_model) for (const i of donos.get(codigo(x.item_sku)) ?? []) poe(achou, txt(x.item_id), "0", i);
      for (let k = 0; k < comVar.length; k += 5) {
        const ms = await Promise.all(comVar.slice(k, k + 5).map((x: any) => spGet(tk, shop, "/product/get_model_list", { item_id: txt(x.item_id) })));
        ms.forEach((r, n) => { for (const m of r.model ?? []) for (const i of donos.get(codigo(m.model_sku)) ?? []) poe(achou, txt(comVar[k + n].item_id), txt(m.model_id), i); });
      }
    }
    await grava(achou);
    prox = l.has_next_page && Number(l.next_offset) > prox ? Number(l.next_offset) : null;
  }
  for (const i of busca) if (!resto.includes(i.sku)) junta(feitos, { sku: i.sku, st: "nao", refs: [] });
  return { feitos, resto, prox };
}

async function mgEstoque(loja: string, s: Segredos, itens: Envio[], fim: number) {
  const tk = await tokenValido(loja, "mg", s), base = "https://api.magalu.com/seller/v1/portfolios", cab = { Authorization: "Bearer " + tk };
  const chama = async (met: string, caminho: string, corpo?: unknown) => {
    const x = await api(base + caminho, met, cab, corpo);
    if (x.st === 401 || x.st === 403) throw new SemAcesso("Magalu: a conta não liberou a alteração de estoque e preço. Conecte de novo.");
    if (x.st === 404) return null;
    if (!x.ok) throw new Falha("Magalu: " + (txt(x.j?.message) || (typeof x.j?.detail === "string" ? x.j.detail : txt(x.j?.detail?.[0]?.msg)) || "erro " + x.st));
    return x.j;
  };
  return await umPorUm(itens, fim, async (i) => {
    const r: Feito[] = [{ sku: i.sku, st: "nao", refs: [] }];
    for (const c of i.refs.length ? i.refs : i.codigos.filter((x) => x.length <= 32)) {
      const cam = encodeURIComponent(c), at = await chama("GET", "/stocks/" + cam);
      const l = (at?.results ?? []).filter((x: any) => txt(x?.type) !== "RESERVED");
      if (!l.length) continue;
      if (l.some((x: any) => txt(x?.branch?.id)) && new Set(l.map((x: any) => txt(x?.branch?.id))).size > 1) { junta(r, { sku: i.sku, st: "erro", msg: "Magalu: o estoque deste produto é dividido entre vários centros. Ajuste por lá.", refs: [c] }); continue; }
      if (l.some((x: any) => Number(x?.quantity) !== i.qtd)) await chama("PATCH", "/stocks/" + cam, { quantity: i.qtd, type: "AVAILABLE" });
      if (i.preco > 0) await chama("PATCH", "/prices/" + cam, { currency: "BRL", normalizer: 100, price: Math.round(i.preco * 100) });
      junta(r, { sku: i.sku, st: "ok", refs: [c] });
    }
    return r[0];
  });
}

async function nvEstoque(s: Segredos, itens: Envio[], fim: number) {
  if (!s.access_token) throw new Falha("Falta autorizar a conta da Nuvemshop.");
  const alvos: { prod: string; vari: string; i: Envio }[] = [];
  const { feitos, resto } = await umPorUm(itens, fim, async (i) => {
    let refs = i.refs;
    if (!refs.length) for (const c of i.codigos) {
      const p = await nvGet(s, "/products/sku/" + encodeURIComponent(c));
      for (const v of p?.variants ?? []) if (temCodigo(i, v.sku)) refs = [...refs, `${p.id}:${v.id}`];
    }
    refs = [...new Set(refs)];
    refs.forEach((r) => { const [prod, vari] = r.split(":"); alvos.push({ prod, vari, i }); });
    return { sku: i.sku, st: refs.length ? "ok" : "nao", refs };
  });
  for (let k = 0; k < alvos.length; k += 50) {
    const lote = alvos.slice(k, k + 50), porProd = new Map<string, any[]>();
    for (const a of lote) porProd.set(a.prod, [...(porProd.get(a.prod) ?? []), { id: Number(a.vari), ...(a.i.preco > 0 ? { price: a.i.preco } : {}), inventory_levels: [{ stock: a.i.qtd }] }]);
    const x = await api(`https://api.nuvemshop.com.br/2025-03/${encodeURIComponent(txt(s.nv_loja))}/products/stock-price`, "PATCH", { Authorization: "Bearer " + txt(s.access_token), Authentication: "bearer " + txt(s.access_token), "User-Agent": `Skannio (${APP_URL})` }, [...porProd].map(([id, variants]) => ({ id: Number(id), variants })));
    if (x.st === 401 || x.st === 403) throw new SemAcesso("Nuvemshop: a conta não liberou a alteração de produtos. Conecte de novo.");
    const vs = (Array.isArray(x.j) ? x.j : []).flatMap((p: any) => p?.variants ?? []);
    for (const a of lote) {
      const v = vs.find((y: any) => txt(y?.id) === a.vari);
      if (!x.ok || v?.success === false) junta(feitos, { sku: a.i.sku, st: "erro", msg: "Nuvemshop: " + (txt(v?.message) || txt(x.j?.description) || txt(x.j?.message) || "não aceitou a alteração"), refs: [] });
    }
  }
  return { feitos, resto };
}

async function wooEstoque(s: Segredos, itens: Envio[], fim: number) {
  if (!s.consumer_key) throw new Falha("Faltam as chaves do WooCommerce.");
  const feitos: Feito[] = [], resto: string[] = [];
  for (let k = 0; k < itens.length; k += 20) {
    const lote = itens.slice(k, k + 20);
    if (Date.now() > fim) { resto.push(...lote.map((i) => i.sku)); continue; }
    const cods = [...new Set(lote.flatMap((i) => i.codigos))].filter((c) => !c.includes(","));
    const achados = cods.length ? await wooGet(s, `/products?per_page=100&sku=${encodeURIComponent(cods.join(","))}`) : [];
    const grupos = new Map<string, any[]>(), dono = new Map<string, Envio>();
    for (const i of lote) {
      junta(feitos, { sku: i.sku, st: "nao", refs: [] });
      for (const p of achados.filter((x) => temCodigo(i, x.sku) && txt(x.type) !== "variable" && !dono.has(txt(x.id)))) {
        const cam = txt(p.type) === "variation" ? `/products/${p.parent_id}/variations/batch` : "/products/batch";
        dono.set(txt(p.id), i);
        grupos.set(cam, [...(grupos.get(cam) ?? []), { id: p.id, manage_stock: true, stock_quantity: i.qtd, ...(i.preco > 0 ? { regular_price: i.preco.toFixed(2) } : {}) }]);
      }
    }
    for (const [cam, update] of grupos) {
      let volta: any[] = [], ruim = "";
      try { const j = await wooChama(s, cam, { update }); volta = j?.update ?? []; } catch (e) { if (e instanceof SemAcesso) throw e; ruim = e instanceof Error ? e.message : String(e); }
      for (const x of update) {
        const e = ruim || txt(volta.find((v) => txt(v?.id) === txt(x.id))?.error?.message);
        junta(feitos, { sku: dono.get(txt(x.id))!.sku, st: e ? "erro" : "ok", msg: e ? (ruim ? e : "WooCommerce: " + e) : undefined, refs: [txt(x.id)] });
      }
    }
  }
  return { feitos, resto };
}

const COM_ESTOQUE: Conector[] = ["ml", "sp", "mg", "nv", "woo"];
// A Shopee recebe a lista inteira de uma vez, porque cada busca passa por todos os anúncios.
async function enviarEstoque(loja: string, c: Conector, lista: unknown, cursor: number) {
  const itens = (Array.isArray(lista) ? lista : []).slice(0, c === "sp" ? 2000 : 60).map((x: any): Envio => ({
    sku: txt(x?.sku), codigos: [...new Set([x?.sku, ...(Array.isArray(x?.codigos) ? x.codigos : [])].map(txt).filter(Boolean))].slice(0, 20) as string[],
    qtd: Math.floor(Number(x?.qtd)), preco: Math.max(0, Math.round((Number(x?.preco) || 0) * 100) / 100), refs: (Array.isArray(x?.refs) ? x.refs : []).map(txt).filter(Boolean).slice(0, 50),
  })).filter((i) => i.sku && Number.isFinite(i.qtd) && i.qtd >= 0 && i.qtd <= 99999);
  if (!itens.length) throw new Falha("Nenhum produto para enviar.");
  const s = await lerSegredos(loja, c), fim = Date.now() + 40000;
  if (c === "ml") return await mlEstoque(loja, s, itens, fim);
  if (c === "sp") return await spEstoque(loja, s, itens, fim, cursor);
  if (c === "mg") return await mgEstoque(loja, s, itens, fim);
  if (c === "nv") return await nvEstoque(s, itens, fim);
  return await wooEstoque(s, itens, fim);
}

/* ---------------- Rastreio de volta para a loja ---------------- */
// ref é "loja|id do pedido", dado por nós na importação. A loja vai junto porque o id sozinho pode existir em outra.
// Antes de gravar, confere o que já está lá: repetir o envio não avisa o comprador duas vezes.
type Rastreio = { pedido: string; id: string; codigo: string };
const COM_RASTREIO: Conector[] = ["nv", "woo"];
async function nvApi(s: Segredos, caminho: string, metodo = "GET", corpo?: unknown) {
  const x = await api(`https://api.nuvemshop.com.br/2025-03/${encodeURIComponent(txt(s.nv_loja))}${caminho}`, metodo, { Authorization: "Bearer " + txt(s.access_token), Authentication: "bearer " + txt(s.access_token), "User-Agent": `Skannio (${APP_URL})` }, corpo);
  if (x.st === 401 || x.st === 403) throw new SemAcesso("Nuvemshop: a conta não liberou a alteração de envios. Conecte de novo.");
  if (x.st === 404) throw new Falha("O pedido não existe mais na Nuvemshop.");
  if (!x.ok) throw new Falha("Nuvemshop: " + (txt(x.j?.description) || txt(x.j?.message) || "não aceitou o rastreio (erro " + x.st + ")") + ".");
  return x.j;
}
async function nvRastreio(s: Segredos, r: Rastreio) {
  const cam = "/orders/" + encodeURIComponent(r.id), o = await nvApi(s, cam);
  if (txt(o?.status) === "cancelled") throw new Falha("O pedido está cancelado na Nuvemshop.");
  const l = await nvApi(s, cam + "/fulfillment-orders"), envios = Array.isArray(l) ? l : [];
  if (!envios.length) throw new Falha("A Nuvemshop não mostrou o envio desse pedido.");
  if (envios.length > 1) throw new Falha("O pedido sai em mais de um envio. Informe o rastreio no painel da Nuvemshop.");
  const e = envios[0], foi = /^(DISPATCHED|DELIVERED)$/i.test(txt(e.status));
  if (foi && codigo(e.tracking_info?.code) === r.codigo) return;
  if (/^(pickup|non-shippable)$/i.test(txt(e.shipping?.type))) throw new Falha("Na Nuvemshop, esse pedido não tem entrega com rastreio.");
  await nvApi(s, `${cam}/fulfillment-orders/${encodeURIComponent(txt(e.id))}`, "PATCH", { ...(foi ? {} : { status: "DISPATCHED" }), tracking_info: { code: r.codigo, url: null, notify_customer: true } });
}
async function wooRastreio(s: Segredos, r: Rastreio) {
  const cam = "/orders/" + encodeURIComponent(r.id);
  const o = await wooChama(s, cam).catch((e) => { throw e instanceof Falha && e.codigo === 404 ? new Falha("O pedido não existe mais no WooCommerce.") : e; });
  if (/^(cancelled|refunded|failed|trash)$/.test(txt(o.status))) throw new Falha("O pedido está cancelado ou reembolsado no WooCommerce.");
  const notas = await wooGet(s, cam + "/notes?type=customer");
  if (!notas.some((n) => codigo(n?.note).split(/[^A-Z0-9-]+/).includes(r.codigo))) await wooChama(s, cam + "/notes", { note: `Seu pedido foi enviado. Código de rastreio: ${r.codigo}`, customer_note: true });
  if (/^(processing|on-hold)$/.test(txt(o.status))) await wooChama(s, cam, { status: "completed" });
}
async function enviarRastreio(loja: string, c: Conector, lista: unknown) {
  const s = await lerSegredos(loja, c), fim = Date.now() + 40000;
  if (c === "nv" ? !s.access_token : !s.consumer_key) throw new Falha("Conecte a conta " + NOMES[c] + " antes de enviar.");
  const minha = c === "nv" ? txt(s.nv_loja) : new URL(wooBase(txt(s.url))).hostname;
  const feitos: { pedido: string; st: "ok" | "erro"; msg?: string }[] = [], resto: string[] = [];
  const itens = (Array.isArray(lista) ? lista : []).slice(0, 60);
  if (!itens.length) throw new Falha("Nenhum rastreio para enviar.");
  for (const x of itens) {
    const pedido = txt(x?.pedido), [casa, id] = txt(x?.ref).split("|"), cod = codigo(x?.codigo);
    if (Date.now() > fim) { resto.push(pedido); continue; }
    try {
      if (casa !== minha || !/^\d+$/.test(id ?? "")) throw new Falha("O pedido veio de outra loja, diferente da que está conectada agora.");
      if (!/^[A-Z0-9-]{5,40}$/.test(cod)) throw new Falha("Confira o código de rastreio: use só letras, números e hífen.");
      await (c === "nv" ? nvRastreio : wooRastreio)(s, { pedido, id, codigo: cod });
      feitos.push({ pedido, st: "ok" });
    } catch (e) {
      // Sem permissão, os próximos também falhariam. O que já foi continua valendo na resposta.
      if (e instanceof SemAcesso) { if (!feitos.length) throw e; feitos.push({ pedido, st: "erro", msg: e.message }); break; }
      feitos.push({ pedido, st: "erro", msg: e instanceof Error ? e.message : String(e) });
    }
  }
  return { feitos, resto };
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
    await conferePlano(loja, c, true);
    const s = await lerSegredos(loja, c);
    let conta = "";
    if (c === "bling") {
      Object.assign(s, await blingToken({ grant_type: "authorization_code", code }, s));
      try { const j = await blingGet(txt(s.access_token), "/empresas/me/dados-basicos"); conta = txt(j?.data?.nome); } catch { conta = ""; }
    } else if (c === "sp") {
      const shop = u.searchParams.get("shop_id") ?? "";
      if (!/^\d+$/.test(shop)) throw new Falha("A Shopee não informou a loja. Autorize com a conta principal da loja.");
      Object.assign(s, await spToken("/auth/token/get", { code, shop_id: Number(shop) }), { sp_loja: shop });
      try { const j = await fetch(await spUrl("/shop/get_shop_info", {}, txt(s.access_token), shop)).then((r) => r.json()); conta = txt(j?.shop_name); } catch { conta = ""; }
    } else if (c === "mg") {
      Object.assign(s, await mgToken({ grant_type: "authorization_code", code, redirect_uri: CALLBACK }));
      // Uma leitura de teste: se a pessoa entrou com a conta pessoal, a Magalu recusa aqui e não na primeira busca.
      conta = txt((await mgGet(txt(s.access_token), "/deliveries?_limit=1"))?.results?.[0]?.seller?.name);
    } else if (c === "nv") {
      Object.assign(s, await nvToken(code));
      try { const j = await nvGet(s, "/store"); conta = txt(j?.name?.pt ?? Object.values(j?.name ?? {})[0]); } catch { conta = ""; }
    } else {
      Object.assign(s, await mlToken({ grant_type: "authorization_code", code, redirect_uri: CALLBACK }, s));
      try { const j = await mlGet(txt(s.access_token), "/users/me"); conta = txt(j?.nickname); } catch { conta = ""; }
    }
    await gravarSegredos(loja, c, s);
    await marcar(loja, c, { status: "conectado", erro: null, conta: conta || null, tem_chaves: true });
    return pagina(NOMES[c] + " conectado", (conta ? `Conta ${conta}. ` : "") + "Toque em Buscar pedidos.", true, c);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await marcar(loja, c, { status: "erro", erro: msg }).catch(() => {});
    return pagina("Não foi possível conectar", msg, false, c);
  }
}

/* ---------------- Plano da loja ---------------- */
// loja_limites vem com os planos por cliente. Enquanto ela não existir no banco, tudo fica liberado.
async function conferePlano(loja: string, c: Conector, canalNovo: boolean) {
  const { data: p, error } = await adm.rpc("loja_limites", { p_loja: loja });
  if (error) { if (error.code === "PGRST202") return; throw new Falha("Não consegui conferir o plano da loja. Tente de novo.", 500); }
  if (!p) return;
  if (p.estado === "parada") throw new Falha("A assinatura da loja está parada. Regularize para voltar a usar as integrações.", 403);
  if (Array.isArray(p.modulos) && !p.modulos.includes("integracoes")) throw new Falha("O plano da loja não inclui integrações.", 403);
  if (!canalNovo || p.max_canais == null) return;
  const { data: l, error: e } = await adm.from("conexoes").select("conector").eq("loja_id", loja).eq("tem_chaves", true).neq("conector", c);
  if (e) throw new Falha("Não consegui conferir o plano da loja. Tente de novo.", 500);
  if ((l ?? []).length >= Number(p.max_canais)) throw new Falha(`O plano da loja permite ${p.max_canais} ${Number(p.max_canais) === 1 ? "canal conectado" : "canais conectados"}. Desconecte um ou mude de plano.`, 403);
}

/* ---------------- Ações do app ---------------- */
const CHAVES: Record<Conector, string[]> = { bling: ["client_id", "client_secret"], tiny: ["token"], ml: ["client_id", "client_secret"], sp: [], mg: [], nv: [], woo: ["url", "consumer_key", "consumer_secret"] };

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
    if (acao === "info") return json({ app: Object.fromEntries(Object.keys(APP_ENV).map((k) => [k, temApp(k)])), callback: CALLBACK });
    if (!CONECTORES.includes(c)) throw new Falha("Conector desconhecido.");
    const { data: mb } = await adm.from("membros").select("papel").eq("loja_id", loja).eq("user_id", user.id).maybeSingle();
    if (!mb) throw new Falha("Você não faz parte desta loja.", 403);
    const admin = mb.papel === "admin";
    const soAdmin = () => { if (!admin) throw new Falha("Só o administrador da loja pode mudar conexões.", 403); };

    if (["salvar", "autorizar"].includes(acao)) soAdmin();
    if (["salvar", "autorizar", "pedidos", "estoque", "rastreio"].includes(acao)) await conferePlano(loja, c, acao === "salvar" || acao === "autorizar");

    if (acao === "salvar") {
      if (!CHAVES[c].length) throw new Falha("Este canal não usa chaves: toque em Conectar.");
      const s = await lerSegredos(loja, c);
      const novos = (corpo.segredos ?? {}) as Record<string, unknown>;
      let mudouChave = false;
      for (const k of CHAVES[c]) { const v = k === "url" && txt(novos[k]) ? wooBase(txt(novos[k])) : txt(novos[k]); if (v) { if (v !== txt(s[k])) mudouChave = true; s[k] = v; } }
      if (mudouChave && !COM_CHAVE.includes(c)) { delete s.access_token; delete s.refresh_token; delete s.expira; delete s.ml_user; }
      await gravarSegredos(loja, c, s);
      const completo = CHAVES[c].every((k) => txt(s[k]));
      const base = (corpo.opcoes && typeof corpo.opcoes === "object") ? { ...(await lerOpcoes(loja, c)), ...corpo.opcoes } : await lerOpcoes(loja, c);
      const opcoes = !COM_CHAVE.includes(c) && completo ? { ...base, proprio: true } : base;
      await marcar(loja, c, { opcoes, tem_chaves: completo, ...(mudouChave ? { status: "pendente", conta: null, erro: null } : {}) });
      if (COM_CHAVE.includes(c) && completo) {
        try {
          if (c === "tiny") await tinyPost(txt(s.token), "pedidos.pesquisa.php", { dataInicial: br(hojeMenos(2)) });
          else await wooGet(s, "/orders?per_page=1");
          await marcar(loja, c, { status: "conectado", erro: null, ...(c === "woo" ? { conta: new URL(txt(s.url)).hostname } : {}) });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          await marcar(loja, c, { status: "erro", erro: msg });
          throw new Falha(msg);
        }
      }
      return json({ ok: true, completo });
    }
    if (acao === "autorizar") {
      const s = await lerSegredos(loja, c);
      if (COM_CHAVE.includes(c)) throw new Falha("Aqui basta salvar as chaves.");
      const ap = app(c, s);
      if (!ap.id || !ap.secret) throw new Falha("A conexão direta com " + NOMES[c] + " ainda não está liberada no Skannio. Enquanto isso, importe a planilha.");
      const estado = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      const { error } = await adm.rpc("cx_estado_criar", { p_estado: estado, p_loja: loja, p_conector: c, p_user: user.id, p_voltar: APP_URL });
      if (error) throw new Falha("Não consegui iniciar a autorização: " + error.message, 500);
      const { data: ex } = await adm.from("conexoes").select("status").eq("loja_id", loja).eq("conector", c).maybeSingle();
      if (!ex) await marcar(loja, c, { status: "pendente", tem_chaves: false });
      const url = c === "bling"
        ? `https://www.bling.com.br/Api/v3/oauth/authorize?response_type=code&client_id=${encodeURIComponent(ap.id)}&state=${estado}`
        : c === "sp"
        ? "https://open.shopee.com.br/auth?" + new URLSearchParams({ partner_id: ap.id, auth_type: "seller", redirect_uri: CALLBACK, response_type: "code", state: estado })
        : c === "mg"
        ? "https://id.magalu.com/login?" + new URLSearchParams({ client_id: ap.id, redirect_uri: CALLBACK, scope: MG_ESCOPOS, response_type: "code", choose_tenants: "true", state: estado })
        : c === "nv"
        ? `https://www.nuvemshop.com.br/apps/${encodeURIComponent(ap.id)}/authorize?state=${estado}`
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
        // Se a leitura dos cancelados falhar, os pedidos novos entram do mesmo jeito.
        const canc = await cancelados(loja, c, Number((await lerOpcoes(loja, c)).dias) || 15, conhecidos).catch((e) => { console.warn("cancelados", c, e instanceof Error ? e.message : e); return []; });
        await marcar(loja, c, { status: "conectado", erro: null, ultima_sync: new Date().toISOString() });
        return json({ ok: true, ...r, cancelados: canc });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await marcar(loja, c, { status: "erro", erro: msg }).catch(() => {});
        throw e;
      }
    }
    if (acao === "estoque") {
      if (mb.papel === "galpao") throw new Falha("Seu acesso não permite enviar estoque ao canal.", 403);
      if (!COM_ESTOQUE.includes(c)) throw new Falha("O envio de estoque não funciona com " + NOMES[c] + ".");
      const r = await enviarEstoque(loja, c, corpo.itens, Math.max(0, Math.floor(Number(corpo.cursor) || 0)));
      return json({ ok: true, prox: null, ...r });
    }
    if (acao === "rastreio") {
      if (mb.papel === "galpao") throw new Falha("Seu acesso não permite enviar rastreio à loja.", 403);
      if (!COM_RASTREIO.includes(c)) throw new Falha("O envio de rastreio não funciona com " + NOMES[c] + ".");
      return json({ ok: true, ...(await enviarRastreio(loja, c, corpo.itens)) });
    }
    throw new Falha("Ação desconhecida.");
  } catch (e) {
    const f = e instanceof Falha ? e : new Falha(e instanceof Error ? e.message : String(e), 500);
    return json({ erro: f.message }, f.codigo);
  }
});
