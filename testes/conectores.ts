// Testa a função "conectores" com o Supabase e os canais imitados. Rode com: npm run test:conectores
type R = Record<string, any>;
const segredos: R = {}, conex: R = {}, estados: R = {}, chamadas: [string, RequestInit | undefined][] = [];
const env: R = { SUPABASE_URL: "https://sb.exemplo", SUPABASE_SERVICE_ROLE_KEY: "sr", SHOPEE_PARTNER_ID: "123", SHOPEE_PARTNER_KEY: "chave", MAGALU_CLIENT_ID: "mg", MAGALU_CLIENT_SECRET: "mgs", NUVEMSHOP_APP_ID: "9", NUVEMSHOP_CLIENT_SECRET: "x" };
let papel = "admin", trata!: (r: Request) => Promise<Response>, spExp = 14400, wooSt = 200, mgSt = 200, plano: R | null = null;
Deno.env.get = (k: string) => env[k];
(Deno as any).serve = (f: any) => { trata = f; };
(Deno as any).resolveDns = async (h: string, t: string) => t === "A" ? [h.startsWith("interna") ? "10.0.0.8" : "203.0.113.9"] : [];
const J = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
function igual(a: unknown, b: unknown, n = "") { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${n} esperava ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`); }
function bate(a: unknown, r: RegExp) { if (!r.test(String(a))) throw new Error(`${r} não bate com ${a}`); }
const woo = Array.from({ length: 101 }, (_, i) => ({ id: 7000 + i, number: String(i + 1), line_items: [{ name: "Vaso", sku: "V1", quantity: 2 }], shipping_lines: [{ method_title: "PAC" }] }));

// O que cada canal recebeu nas alterações de estoque e preço.
let gravou: R[] = [], mlTags: string[] = [], wooLe = false, comPack = false, wooSt2 = false, semEnvio = false;
// Pedidos das lojas virtuais e o que cada uma guardou do rastreio.
const NV_ENV: R = { "801": [{ id: "f1", status: "PACKED", shipping: { type: "ship" } }], "802": [{ id: "f2", status: "PACKED" }, { id: "f3", status: "PACKED" }], "803": [{ id: "f4", status: "UNPACKED", shipping: { type: "pickup" } }], "804": [{ id: "f5", status: "PACKED" }], "805": [{ id: "f6", status: "PACKED", ruim: true }] };
const WOO_PED: R = { "7001": { status: "processing", notas: [] }, "7002": { status: "refunded", notas: [] }, "7003": { status: "completed", notas: [{ note: "<p>Código de rastreio: AA1BR</p>" }] } };
const variacao = (id: number, sku: string, q: number) => ({ id, available_quantity: q, price: 50, attributes: [{ id: "SELLER_SKU", value_name: sku }] });
const ANUNCIOS: R = { MLB1: { status: "active", available_quantity: 9, price: 50, variations: [] }, MLB2: { status: "active", shipping: { logistic_type: "fulfillment" }, variations: [] }, MLB3: { status: "active", variations: [variacao(31, "v1", 9), variacao(32, "OUTRO", 4)] }, MLB4: { status: "active", variations: [variacao(41, "", 1), variacao(42, "", 1)] }, MLB5: { status: "active", available_quantity: 5, price: 50, variations: [] }, MLB6: { status: "closed" } };
const BUSCA: R = { V1: ["MLB1", "MLB3", "MLB6"], F1: ["MLB2"], S1: ["MLB4"], IGUAL: ["MLB5"] };

globalThis.fetch = (async (e: any, o?: RequestInit) => {
  const url = typeof e === "string" ? e : e.url ?? String(e), u = new URL(url); chamadas.push([url, o]);
  const b = o?.body ? (() => { try { return JSON.parse(String(o.body)); } catch { return {}; } })() : {}, p = u.pathname;
  if (u.host === "sb.exemplo") {
    if (p === "/auth/v1/user") return J({ id: "u1", email: "a@b.c" });
    if (p.endsWith("cx_segredo_ler")) return J(segredos[b.p_loja + b.p_conector] ?? {});
    if (p.endsWith("cx_segredo_gravar")) { segredos[b.p_loja + b.p_conector] = b.p_segredos; return J(null); }
    if (p.endsWith("cx_estado_criar")) { estados[b.p_estado] = { loja_id: b.p_loja, conector: b.p_conector }; return J(null); }
    if (p.endsWith("cx_estado_usar")) { const x = estados[b.p_estado]; delete estados[b.p_estado]; return J(x ?? null); }
    if (p.endsWith("loja_limites")) return plano ? J(plano) : J({ code: "PGRST202", message: "não existe" }, 404);
    if (p.endsWith("/membros")) return J([{ papel }]);
    if (p.endsWith("/conexoes")) { if (o?.method === "POST") { const x = Array.isArray(b) ? b[0] : b; conex[x.conector] = { ...conex[x.conector], ...x }; return J(null, 201); } return J(Object.values(conex).filter((x) => [...u.searchParams].every(([k, v]) => v.startsWith("eq.") ? k === "loja_id" || String(x[k]) === v.slice(3) : !v.startsWith("neq.") || String(x[k]) !== v.slice(4)))); }
  }
  if (u.host === "api.mercadolibre.com") {
    const q = u.searchParams, m = p.match(/^\/items\/(\w+)$/);
    if (p === "/users/7") return J({ tags: mlTags });
    if (p === "/users/7/items/search") return J({ results: (q.get("seller_sku") && BUSCA[q.get("seller_sku")!]) || [] });
    if (m && o?.method === "PUT") { gravou.push({ id: m[1], ...b }); return m[1] === "MLB9" ? J({ message: "bloqueado" }, 400) : J({}); }
    if (m) { igual(q.get("include_attributes"), "all"); return J(ANUNCIOS[m[1]] ?? { status: "active", available_quantity: 0, variations: [] }); }
    if (p === "/orders/search" && q.get("order.status") === "cancelled") return J({ results: [{ id: "K1" }, { id: "K2", pack_id: "P2" }, { id: "K3", pack_id: "P3" }, { id: "K9" }] });
    if (p === "/orders/search" && comPack) return J({ results: [{ id: "K4", pack_id: "P3" }] });
    if (p === "/orders/search") return J({ results: [["1", "pending"], ["2", "shipped"], ["3", "ready_to_ship"]].map(([id]) => ({ id, shipping: { id: "9" + id }, order_items: [{ quantity: 2, item: { title: "Vaso", seller_sku: "V1" } }] })) });
    const e = p.match(/^\/shipments\/9(\d)$/); if (e) return J({ status: ["", "pending", "shipped", "ready_to_ship"][+e[1]], logistic: { type: "drop_off" } });
  }
  if (u.host === "openplatform.shopee.com.br") {
    const q = u.searchParams, k = await crypto.subtle.importKey("raw", new TextEncoder().encode("chave"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const m = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("123" + p + q.get("timestamp") + (q.get("access_token") ?? "") + (q.get("shop_id") ?? "")));
    if (q.get("sign") !== [...new Uint8Array(m)].map((x) => x.toString(16).padStart(2, "0")).join("")) return J({ error: "error_sign", message: "Wrong sign." }, 403);
    if (p.endsWith("/auth/token/get")) return J({ access_token: "t1", refresh_token: "r1", expire_in: spExp });
    if (p.endsWith("/access_token/get")) { igual([b.refresh_token, b.shop_id, b.partner_id], ["r1", 77, 123], "renovação"); return J({ access_token: "t2", refresh_token: "r2", expire_in: 14400 }); }
    if (p.endsWith("get_item_list")) return J({ error: "", response: q.get("offset") === "0" ? { item: [{ item_id: 10 }, { item_id: 11 }], has_next_page: true, next_offset: 50 } : { item: [{ item_id: 12 }], has_next_page: false } });
    if (p.endsWith("get_item_base_info")) return J({ error: "", response: { item_list: q.get("item_id_list")!.split(",").map((i) => ({ item_id: +i, item_sku: i === "11" ? "" : "v1", has_model: i === "11" })) } });
    if (p.endsWith("get_model_list")) return J({ error: "", response: { model: [{ model_id: 111, model_sku: "A1" }, { model_id: 112, model_sku: "A2" }] } });
    if (p.endsWith("update_stock") || p.endsWith("update_price")) { gravou.push({ em: p.split("_").pop(), ...b }); const ruim = p.endsWith("update_stock") && b.item_id === 11 ? [{ model_id: 112, failed_reason: "em promoção" }] : []; return J({ error: "", response: { failure_list: ruim } }); }
    if (p.endsWith("get_shop_info")) return J({ shop_name: "Casa SP" });
    if (p.endsWith("get_order_list")) {
      if (Number(q.get("time_to")) - Number(q.get("time_from")) > 15 * 86400) return J({ error: "error_param" });
      if (q.get("order_status") === "CANCELLED") return J({ error: "", response: { more: false, order_list: [{ order_sn: "SC" }, { order_sn: "SX" }] } });
      if (q.get("order_status") === "READY_TO_SHIP") return J({ error: "", response: { more: false, order_list: [{ order_sn: "S9" }] } });
      return J({ error: "", response: q.get("cursor") ? { more: false, order_list: [{ order_sn: "S3" }, { order_sn: "S4" }] } : { more: true, next_cursor: "c", order_list: [{ order_sn: "S1" }, { order_sn: "S2" }] } });
    }
    if (p.endsWith("get_order_detail")) return J({ error: "", response: { order_list: q.get("order_sn_list")!.split(",").map((sn) => ({ order_sn: sn, shipping_carrier: "Shopee Xpress", fulfillment_flag: sn === "S3" ? "fulfilled_by_shopee" : "fulfilled_by_local_seller", item_list: [{ item_name: "Vaso", model_name: "Azul", item_sku: "V", model_sku: "V-AZ", model_quantity_purchased: 2 }] })) } });
    if (p.endsWith("get_tracking_number")) return J({ error: "", response: { tracking_number: q.get("order_sn") === "S4" ? "" : "BR" + q.get("order_sn") } });
  }
  if (u.host === "id.magalu.com") {
    const json = /json/.test(new Headers(o?.headers).get("content-type")!), c: R = json ? b : Object.fromEntries(new URLSearchParams(String(o?.body)));
    igual([json, c.client_id, c.client_secret], [c.grant_type === "authorization_code", "mg", "mgs"]); if (json) bate(c.redirect_uri, /conectores\/callback$/); else igual(c.refresh_token, "g-r1");
    return J({ access_token: json ? "g1" : "g2", refresh_token: json ? "g-r1" : "g-r2", expires_in: json ? 1 : 7200 });
  }
  if (u.host === "api.magalu.com") {
    const q = u.searchParams, seller = { id: "1", name: "Casa MG" }, off = Number(q.get("_offset")); if (mgSt !== 200) return J({}, mgSt);
    const pf = p.match(/portfolios\/(\w+)\/(.+)$/);
    if (pf && o?.method === "PATCH") { gravou.push({ em: pf[1], sku: pf[2], ...b }); return J({ trace_id: "x" }, 202); }
    if (pf) return pf[2] === "V1" ? J({ results: [{ quantity: 9, type: "AVAILABLE" }, { quantity: 1, type: "RESERVED" }] }) : J({}, 404);
    if (q.get("_limit") === "1") return J({ results: [{ seller }] });
    igual(new Headers(o?.headers).get("authorization"), "Bearer g2"); const pac = (code: string, id = "magalu-entregas") => ({ code, seller, shipping: { provider: { id, name: "Magalu Entregas" } }, items: [{ quantity: 2, info: { sku: "V1", name: "Vaso" } }, { quantity: 1, info: { sku: "M1", name: "Manta" } }] });
    if (q.get("status") === "cancelled") return J({ meta: { links: {} }, results: [pac("GC")] });
    if (q.get("status") === "approved") return J({ meta: { links: {} }, results: [pac("G9")] });
    return J(off ? { meta: { links: {} }, results: [pac("G3", "fulfillment"), pac("G4")] } : { meta: { links: { next: "x" } }, results: [pac("G1"), pac("G2")] });
  }
  if (p === "/apps/authorize/token") { igual(b.grant_type, "authorization_code"); return J({ access_token: "n1", token_type: "bearer", user_id: 55 }); }
  if (u.host === "api.nuvemshop.com.br") {
    const h = new Headers(o?.headers); if (!h.get("user-agent") || h.get("authorization") !== "Bearer n1") return J({}, 400);
    if (p.endsWith("/store")) return J({ name: { pt: "Loja NV" } });
    if (p.endsWith("/stock-price")) { igual(o?.method, "PATCH"); gravou.push(b); return J(b.map((x: R) => ({ id: x.id, variants: x.variants.map((v: R) => ({ id: v.id, success: v.id !== 22, message: "sem depósito" })) }))); }
    if (p.includes("/products/sku/")) return p.endsWith("/V1") ? J({ id: 1, variants: [{ id: 21, sku: "V1" }, { id: 22, sku: "V2" }] }) : p.endsWith("/V2") ? J({ id: 1, variants: [{ id: 21, sku: "V1" }, { id: 22, sku: "V2" }] }) : J({}, 404);
    const env = p.match(/\/orders\/(\d+)(?:\/fulfillment-orders(?:\/(\w+))?)?$/);
    if (env) {
      const l = NV_ENV[env[1]], x = l?.find((y: R) => y.id === env[2]); if (semEnvio) return J({}, 403); if (!l) return J({}, 404);
      if (o?.method === "PATCH") { if (x.ruim) return J({ description: "Transição inválida" }, 400); igual(Object.keys(b.tracking_info), ["code", "url", "notify_customer"]); gravou.push({ em: env[2], ...b }); Object.assign(x, b); return J(x); }
      return J(p.endsWith("fulfillment-orders") ? l : { id: +env[1], status: env[1] === "804" ? "cancelled" : "open" });
    }
    if (u.searchParams.get("status") === "cancelled") return J([{ number: 500, products: [{ sku: "M1" }] }]);
    if (u.searchParams.get("page") === "2") return J({ code: 404 }, 404);
    return J(Array.from({ length: 50 }, (_, i) => ({ id: 800 + i, number: 100 + i, shipping_status: i ? "unpacked" : "shipped", shipping_tracking_number: i === 1 ? "AA1BR" : null, shipping_option: "SEDEX", products: [{ name: "Manta", sku: "M1", quantity: "1" }] })));
  }
  if (u.host === "loja.com.br") {
    if (wooSt !== 200) return new Response("", { status: wooSt, headers: { location: "http://10.0.0.1/" } });
    igual(new Headers(o?.headers).get("authorization"), "Basic " + btoa("ck:cs")); 
    const wp = p.match(/\/orders\/(\d+)(\/notes)?$/);
    if (wp) {
      const x = WOO_PED[wp[1]]; if (!x) return J({ code: "woocommerce_rest_shop_order_invalid_id" }, 404);
      if (o?.method !== "POST") return J(wp[2] ? x.notas : { id: +wp[1], status: x.status }); if (wooLe) return J({}, 401);
      gravou.push({ em: p.split("/v3")[1], ...b }); if (wp[2]) x.notas.push(b); else { if (wooSt2) return J({}, 500); x.status = b.status; } return J({ id: 1 }, 201);
    }
    if (o?.method === "POST") { if (wooLe) return J({ code: "woocommerce_rest_cannot_batch" }, 401); gravou.push({ em: p.split("/v3")[1], ...b }); return J({ update: b.update.map((x: R) => x.id === 63 ? { id: 63, error: { message: "inválido" } } : { id: x.id }) }); }
    if (u.searchParams.get("status") === "cancelled") { if (wooSt2) return J({}, 500); return J([{ number: "900", line_items: [{ sku: "V1" }] }]); }
    if (p.endsWith("/products")) { igual(u.searchParams.get("sku"), "V1,AN 9,A1,X"); return J([{ id: 60, sku: "v1", type: "simple" }, { id: 61, sku: "AN 9", type: "variation", parent_id: 5 }, { id: 63, sku: "A1", type: "simple" }]); }
    const n = Number(u.searchParams.get("per_page")), pg = Number(u.searchParams.get("page") ?? 1); return J(woo.slice((pg - 1) * n, pg * n));
  }
  throw new Error("chamada inesperada: " + url);
}) as typeof fetch;

await import("../supabase/functions/conectores/index.ts");
const chama = async (corpo: R) => { const r = await trata(new Request("https://sb.exemplo/functions/v1/conectores", { method: "POST", headers: { Authorization: "Bearer j", "Content-Type": "application/json" }, body: JSON.stringify({ loja: "L1", ...corpo }) })); return { st: r.status, j: await r.json() }; };
const volta = async (q: string) => new URL((await trata(new Request("https://sb.exemplo/functions/v1/conectores/callback?" + q))).headers.get("location")!).searchParams;
const conecta = async (c: string, extra = "") => { const { j } = await chama({ acao: "autorizar", conector: c }); const e = Object.keys(estados).pop(); return { url: j.url as string, q: await volta(`code=abc&state=${e}${extra}`) }; };

const casos: [string, () => Promise<void>][] = [
  ["mostra só os canais liberados", async () => igual((await chama({ acao: "info" })).j.app, { bling: false, ml: false, sp: true, mg: true, nv: true })],
  ["Shopee autoriza, renova o acesso e traz os pacotes prontos", async () => {
    spExp = 1; const c = await conecta("sp", "&shop_id=77"); bate(c.url, /^https:\/\/open\.shopee\.com\.br\/auth\?partner_id=123.*state=/); igual([c.q.get("cx"), conex.sp.conta], ["ok", "Casa SP"]);
    const { j } = await chama({ acao: "pedidos", conector: "sp", conhecidos: ["S2"] });
    igual(j.linhas, [{ pedido: "S1", codigo: "BRS1", produto: "Vaso Azul", sku: "V-AZ", qtd: 2, canal: "Shopee", coleta: "Shopee Xpress", rastreio: "BRS1", status: "pronto para enviar" }]);
    igual([j.pulados, j.full, j.fora], [1, 1, 2]); igual(segredos.L1sp.refresh_token, "r2"); bate(JSON.stringify(j), /^(?!.*(t2|r2)).*$/);
  }],
  ["Shopee sem a loja na volta não conecta", async () => { igual((await conecta("sp")).q.get("cx"), "erro"); }],
  ["Magalu autoriza, renova o acesso e traz só o que tem nota", async () => {
    const c = await conecta("mg"), q = new URL(c.url).searchParams; igual([q.get("choose_tenants"), q.get("scope")], ["true", "open:order-order-seller:read open:order-delivery-seller:read open:portfolio-stocks-seller:read open:portfolio-stocks-seller:write open:portfolio-prices-seller:write"]); igual([c.q.get("cx"), conex.mg.conta], ["ok", "Casa MG"]);
    const { j } = await chama({ acao: "pedidos", conector: "mg", conhecidos: ["G2"] });
    igual(j.linhas.map((l: R) => [l.pedido, l.codigo, l.sku, l.qtd, l.canal]), [["G1", "G1", "V1", 2, "Magalu"], ["G1", "G1", "M1", 1, "Magalu"], ["G4", "G4", "V1", 2, "Magalu"], ["G4", "G4", "M1", 1, "Magalu"]]); igual([j.pulados, j.full, j.fora, j.restantes, segredos.L1mg.refresh_token], [1, 1, 1, 0, "g-r2"]);
    mgSt = 403; const f = await conecta("mg"); igual(f.q.get("cx"), "erro"); bate(f.q.get("cxm"), /conta de empresa/); mgSt = 200; await chama({ acao: "desconectar", conector: "mg" });
  }],
  ["Nuvemshop autoriza e ignora o que já saiu", async () => {
    const c = await conecta("nv"); bate(c.url, /nuvemshop\.com\.br\/apps\/9\/authorize\?state=/); igual(conex.nv.conta, "Loja NV");
    const { j } = await chama({ acao: "pedidos", conector: "nv", conhecidos: [], limite: 10 }); igual([j.linhas.length, j.fora, j.restantes, j.linhas[0].codigo, j.linhas[1].codigo, j.linhas[0].qtd], [10, 1, 39, "AA1BR", "102", 1]);
  }],
  ["WooCommerce testa a chave ao salvar e lê todas as páginas", async () => {
    igual((await chama({ acao: "salvar", conector: "woo", segredos: { url: "loja.com.br/", consumer_key: "ck", consumer_secret: "cs" } })).j.completo, true); igual([conex.woo.status, conex.woo.conta], ["conectado", "loja.com.br"]);
    const { j } = await chama({ acao: "pedidos", conector: "woo", conhecidos: ["1"], limite: 150 }); igual([j.linhas.length, j.pulados, j.linhas[0].coleta], [100, 1, "PAC"]);
    wooSt = 302; bate((await chama({ acao: "pedidos", conector: "woo" })).j.erro, /redireciona/); wooSt = 401; bate((await chama({ acao: "pedidos", conector: "woo" })).j.erro, /recusou as chaves/); wooSt = 200;
  }],
  ["Mercado Livre recebe o estoque sem mexer no Full nem apagar variações", async () => {
    segredos.L1ml = { access_token: "m1", ml_user: 7, expira: Date.now() + 1e7 }; const env = (itens: R[], extra = {}) => chama({ acao: "estoque", conector: "ml", itens, ...extra }), st = (j: R) => j.feitos.map((x: R) => [x.sku, x.st, x.refs]);
    gravou = []; let { j } = await env([{ sku: "V1", qtd: 3, preco: 60 }, { sku: "F1", qtd: 3 }, { sku: "S1", qtd: 3 }, { sku: "IGUAL", qtd: 5 }, { sku: "NADA", qtd: 1 }, { sku: "RUIM", qtd: -1 }]);
    igual(st(j), [["V1", "ok", ["MLB1", "MLB3"]], ["F1", "full", ["MLB2"]], ["S1", "erro", ["MLB4"]], ["IGUAL", "ok", ["MLB5"]], ["NADA", "nao", []]]); bate(j.feitos[0].msg, /vale para todas as variações/); bate(j.feitos[2].msg, /sem SKU/);
    igual(gravou, [{ id: "MLB1", available_quantity: 3, price: 60 }, { id: "MLB3", variations: [{ id: 31, available_quantity: 3 }, { id: 32 }] }]);
    const n = chamadas.length; ({ j } = await env([{ sku: "Z", qtd: 2, refs: ["MLB9"] }])); igual(st(j), [["Z", "erro", ["MLB9"]]]); bate(j.feitos[0].msg, /bloqueado/); if (chamadas.slice(n).some(([c]) => /search/.test(c))) throw new Error("procurou de novo");
    mlTags = ["warehouse_management"]; bate((await env([{ sku: "V1", qtd: 1 }])).j.erro, /vários depósitos/); mlTags = [];
    ({ j } = await chama({ acao: "pedidos", conector: "ml", conhecidos: [] })); igual([j.linhas.map((l: R) => l.pedido), j.espera], [["3"], [{ pedido: "1", sku: "V1", nome: "Vaso", qtd: 2 }]]);
  }],
  ["Shopee procura o SKU em todas as páginas e junta as variações do anúncio", async () => {
    gravou = []; let { j } = await chama({ acao: "estoque", conector: "sp", itens: [{ sku: "V1", qtd: 4, preco: 10 }, { sku: "A1", qtd: 2 }, { sku: "B", codigos: ["A2"], qtd: 1 }, { sku: "NADA", qtd: 1 }] });
    igual(j.feitos.map((x: R) => [x.sku, x.st, x.refs]), [["V1", "ok", ["10:0", "12:0"]], ["A1", "ok", ["11:111"]], ["B", "erro", ["11:112"]], ["NADA", "nao", []]]); igual(j.prox, null); bate(j.feitos[2].msg, /promoção/);
    igual(gravou[0], { em: "stock", item_id: 10, stock_list: [{ model_id: 0, seller_stock: [{ stock: 4 }] }] }); igual(gravou[1], { em: "price", item_id: 10, price_list: [{ model_id: 0, original_price: 10 }] }); igual(gravou[2].stock_list.length, 2);
    const n = chamadas.length; ({ j } = await chama({ acao: "estoque", conector: "sp", itens: [{ sku: "V1", qtd: 4, refs: ["12:0"] }] })); igual(j.feitos[0].st, "ok"); if (chamadas.slice(n).some(([c]) => /get_item/.test(c))) throw new Error("procurou de novo");
    ({ j } = await chama({ acao: "pedidos", conector: "sp", conhecidos: [] })); igual(j.espera.map((x: R) => [x.pedido, x.sku, x.qtd]), [["S9", "V-AZ", 2], ["S4", "V-AZ", 2]]);
  }],
  ["Magalu, Nuvemshop e WooCommerce recebem estoque e preço", async () => {
    await conecta("mg"); gravou = []; let { j } = await chama({ acao: "estoque", conector: "mg", itens: [{ sku: "V1", qtd: 3, preco: 19.9 }, { sku: "N", qtd: 1 }] }); igual(j.feitos.map((x: R) => x.st), ["ok", "nao"]);
    igual(gravou, [{ em: "stocks", sku: "V1", quantity: 3, type: "AVAILABLE" }, { em: "prices", sku: "V1", currency: "BRL", normalizer: 100, price: 1990 }]); await chama({ acao: "desconectar", conector: "mg" });
    gravou = []; ({ j } = await chama({ acao: "estoque", conector: "nv", itens: [{ sku: "V1", qtd: 3, preco: 9 }, { sku: "V2", qtd: 1 }, { sku: "N", qtd: 1 }] })); igual(j.feitos.map((x: R) => [x.st, x.refs]), [["ok", ["1:21"]], ["erro", ["1:22"]], ["nao", []]]); bate(j.feitos[1].msg, /sem depósito/);
    igual(gravou, [[{ id: 1, variants: [{ id: 21, price: 9, inventory_levels: [{ stock: 3 }] }, { id: 22, inventory_levels: [{ stock: 1 }] }] }]]);
    const it = [{ sku: "V1", codigos: ["AN 9"], qtd: 3, preco: 9 }, { sku: "A1", qtd: 0 }, { sku: "X", qtd: 1 }]; gravou = []; ({ j } = await chama({ acao: "estoque", conector: "woo", itens: it })); igual(j.feitos.map((x: R) => x.st), ["ok", "erro", "nao"]);
    igual(gravou.map((g) => [g.em, g.update.length]), [["/products/batch", 2], ["/products/5/variations/batch", 1]]); igual(gravou[1].update[0], { id: 61, manage_stock: true, stock_quantity: 3, regular_price: "9.00" });
    wooLe = true; bate((await chama({ acao: "estoque", conector: "woo", itens: it })).j.erro, /leitura e escrita/); wooLe = false;
  }],
  ["Nuvemshop recebe o rastreio uma vez só, com o envio marcado e o comprador avisado", async () => {
    const { refs } = (await chama({ acao: "pedidos", conector: "nv", conhecidos: [], limite: 2 })).j; igual(refs, { "101": "55|801", "102": "55|802" });
    const e = async (l: string[][]) => (await chama({ acao: "rastreio", conector: "nv", itens: l.map(([pedido, ref, codigo]) => ({ pedido, ref, codigo })) })).j; gravou = [];
    const itens = [["101", refs["101"], "bb2br"], ["102", refs["102"], "CC3BR"], ["103", "55|803", "CC3BR"], ["104", "55|804", "CC3BR"], ["105", "55|805", "CC3BR"], ["106", "55|899", "CC3BR"], ["107", "56|801", "CC3BR"], ["108", "55|801", "a b"]], j = await e(itens);
    igual(j.feitos.map((x: R) => x.st), ["ok", ...Array(7).fill("erro")]); [/mais de um envio/, /não tem entrega/, /cancelado/, /Transição inválida/, /não existe mais/, /outra loja/, /só letras/].forEach((q, i) => bate(j.feitos[i + 1].msg, q));
    igual(gravou, [{ em: "f1", status: "DISPATCHED", tracking_info: { code: "BB2BR", url: null, notify_customer: true } }]);
    await e(itens.slice(0, 1)); igual(gravou.length, 1); await e([["101", refs["101"], "DD4BR"]]); igual(gravou[1], { em: "f1", tracking_info: { code: "DD4BR", url: null, notify_customer: true } });
    semEnvio = true; bate((await e(itens)).erro, /não liberou a alteração de envios/); semEnvio = false;
  }],
  ["WooCommerce recebe o rastreio como nota ao comprador e conclui o pedido", async () => {
    const { refs } = (await chama({ acao: "pedidos", conector: "woo", conhecidos: [], limite: 2 })).j; igual(refs, { "1": "loja.com.br|7000", "2": "loja.com.br|7001" });
    const e = async (l: string[][]) => (await chama({ acao: "rastreio", conector: "woo", itens: l.map(([pedido, id, codigo]) => ({ pedido, ref: "loja.com.br|" + id, codigo })) })).j; gravou = [];
    wooSt2 = true; bate((await e([["2", "7001", "BB2BR"]])).feitos[0].msg, /erro 500/); wooSt2 = false; igual(gravou.length, 2); // a nota foi, a situação não
    const j = await e([["2", "7001", "BB2BR"], ["3", "7002", "BB2BR"], ["4", "7003", "AA1BR"], ["5", "7999", "BB2BR"]]);
    igual(j.feitos.map((x: R) => x.st), ["ok", "erro", "ok", "erro"]); bate(j.feitos[1].msg, /reembolsado/); bate(j.feitos[3].msg, /não existe mais/);
    igual(gravou.map((g) => g.em), ["/orders/7001/notes", "/orders/7001", "/orders/7001"]); igual([gravou[0].customer_note, gravou[2].status], [true, "completed"]); bate(gravou[0].note, /BB2BR$/);
    wooLe = true; bate((await e([["4", "7003", "ZZ9BR"]])).erro, /leitura e escrita/); wooLe = false;
    papel = "galpao"; igual((await chama({ acao: "rastreio", conector: "woo", itens: [] })).st, 403); papel = "admin"; bate((await chama({ acao: "rastreio", conector: "ml", itens: [{}] })).j.erro, /não funciona com Mercado Livre/);
    plano = { estado: "parada" }; igual((await chama({ acao: "rastreio", conector: "woo", itens: [] })).st, 403); plano = null;
  }],
  ["traz os cancelados que o Skannio já tem, sem derrubar pacote que ainda vale", async () => {
    const c = async (conector: string, conhecidos: string[]) => (await chama({ acao: "pedidos", conector, conhecidos })).j.cancelados; await conecta("mg");
    comPack = true; igual(await c("ml", ["K1", "P2", "P3"]), [{ pedido: "K1", skus: [] }, { pedido: "P2", skus: [] }]); comPack = false;
    igual(await c("sp", ["SC"]), [{ pedido: "SC", skus: [] }]); igual(await c("mg", ["GC"]), [{ pedido: "GC", skus: [] }]); await chama({ acao: "desconectar", conector: "mg" });
    igual(await c("nv", ["500"]), [{ pedido: "500", skus: ["M1"] }]); igual(await c("woo", ["900"]), [{ pedido: "900", skus: ["V1"] }]); igual(await c("woo", []), []);
    wooSt2 = true; igual(await c("woo", ["900"]), []); wooSt2 = false;
  }],
  ["envio de estoque respeita o acesso e o plano", async () => {
    const e = async (conector: string) => (await chama({ acao: "estoque", conector, itens: [{ sku: "V1", qtd: 1 }] })).j.erro;
    papel = "galpao"; bate(await e("woo"), /não permite/); papel = "admin"; bate(await e("tiny"), /não funciona com Tiny/); plano = { estado: "parada" }; bate(await e("woo"), /parada/); plano = null; bate((await chama({ acao: "estoque", conector: "woo", itens: [] })).j.erro, /Nenhum produto/);
  }],
  ["WooCommerce recusa endereço interno", async () => {
    for (const url of ["http://loja.com.br", "https://127.0.0.1", "https://[::1]", "https://localhost", "https://2130706433", "https://loja.com.br:8080", "https://a:b@loja.com.br", "https://db.internal", "https://interna.com.br"]) {
      const n = chamadas.length, r = await chama({ acao: "salvar", conector: "woo", segredos: { url, consumer_key: "ck", consumer_secret: "cs" } }); if (r.st === 200) throw new Error("aceitou " + url);
      if (chamadas.slice(n).some(([c]) => !c.startsWith("https://sb.exemplo"))) throw new Error("chamou " + url);
    }
  }],
  ["só o administrador conecta e link usado não vale de novo", async () => {
    papel = "galpao"; for (const acao of ["autorizar", "salvar", "desconectar"]) igual((await chama({ acao, conector: "sp" })).st, 403); papel = "admin"; igual((await volta("code=a&state=velho")).get("cx"), "erro");
    igual((await chama({ acao: "pedidos", conector: "xx" })).st, 400); bate((await chama({ acao: "autorizar", conector: "ml" })).j.erro, /ainda não está liberada/);
  }],
  ["o plano da loja limita os canais e desconectar fica livre", async () => {
    const tenta = async (acao: string, conector = "sp") => (await chama({ acao, conector })).j.erro;
    plano = { estado: "parada", modulos: ["integracoes"], max_canais: null }; bate(await tenta("pedidos"), /parada/); igual(await tenta("desconectar", "nv"), undefined);
    plano = { estado: "ativa", modulos: [], max_canais: null }; bate(await tenta("autorizar"), /não inclui/);
    plano = { estado: "ativa", modulos: ["integracoes"], max_canais: 2 }; bate(await tenta("autorizar", "nv"), /2 canais conectados/); igual(await tenta("pedidos"), undefined);
    plano.max_canais = 3; const { j } = await chama({ acao: "autorizar", conector: "nv" }); bate(j.url, /state=/); plano.max_canais = 2; bate((await volta("code=a&state=" + Object.keys(estados).pop())).get("cxm"), /2 canais conectados/); plano = null;
  }],
];
let ruim = 0;
for (const [n, f] of casos) try { await f(); console.log("ok   ", n); } catch (e) { ruim++; console.log("FALHA", n, "\n     ", (e as Error).message); }
console.log(ruim ? `${ruim} falha(s)` : "Tudo certo"); Deno.exit(ruim ? 1 : 0);
