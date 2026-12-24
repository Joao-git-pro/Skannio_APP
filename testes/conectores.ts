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
const woo = Array.from({ length: 101 }, (_, i) => ({ number: String(i + 1), line_items: [{ name: "Vaso", sku: "V1", quantity: 2 }], shipping_lines: [{ method_title: "PAC" }] }));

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
  if (u.host === "openplatform.shopee.com.br") {
    const q = u.searchParams, k = await crypto.subtle.importKey("raw", new TextEncoder().encode("chave"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const m = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("123" + p + q.get("timestamp") + (q.get("access_token") ?? "") + (q.get("shop_id") ?? "")));
    if (q.get("sign") !== [...new Uint8Array(m)].map((x) => x.toString(16).padStart(2, "0")).join("")) return J({ error: "error_sign", message: "Wrong sign." }, 403);
    if (p.endsWith("/auth/token/get")) return J({ access_token: "t1", refresh_token: "r1", expire_in: spExp });
    if (p.endsWith("/access_token/get")) { igual([b.refresh_token, b.shop_id, b.partner_id], ["r1", 77, 123], "renovação"); return J({ access_token: "t2", refresh_token: "r2", expire_in: 14400 }); }
    if (p.endsWith("get_shop_info")) return J({ shop_name: "Casa SP" });
    if (p.endsWith("get_order_list")) {
      if (Number(q.get("time_to")) - Number(q.get("time_from")) > 15 * 86400) return J({ error: "error_param" });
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
    if (q.get("_limit") === "1") return J({ results: [{ seller }] });
    igual(new Headers(o?.headers).get("authorization"), "Bearer g2"); const pac = (code: string, id = "magalu-entregas") => ({ code, seller, shipping: { provider: { id, name: "Magalu Entregas" } }, items: [{ quantity: 2, info: { sku: "V1", name: "Vaso" } }, { quantity: 1, info: { sku: "M1", name: "Manta" } }] });
    if (q.get("status") === "approved") return J({ meta: { links: {} }, results: [pac("G9")] });
    return J(off ? { meta: { links: {} }, results: [pac("G3", "fulfillment"), pac("G4")] } : { meta: { links: { next: "x" } }, results: [pac("G1"), pac("G2")] });
  }
  if (p === "/apps/authorize/token") { igual(b.grant_type, "authorization_code"); return J({ access_token: "n1", token_type: "bearer", user_id: 55 }); }
  if (u.host === "api.nuvemshop.com.br") {
    const h = new Headers(o?.headers); if (!h.get("user-agent") || h.get("authorization") !== "Bearer n1") return J({}, 400);
    if (p.endsWith("/store")) return J({ name: { pt: "Loja NV" } });
    if (u.searchParams.get("page") === "2") return J({ code: 404 }, 404);
    return J(Array.from({ length: 50 }, (_, i) => ({ number: 100 + i, shipping_status: i ? "unpacked" : "shipped", shipping_tracking_number: i === 1 ? "AA1BR" : null, shipping_option: "SEDEX", products: [{ name: "Manta", sku: "M1", quantity: "1" }] })));
  }
  if (u.host === "loja.com.br") {
    if (wooSt !== 200) return new Response("", { status: wooSt, headers: { location: "http://10.0.0.1/" } });
    igual(new Headers(o?.headers).get("authorization"), "Basic " + btoa("ck:cs")); const n = Number(u.searchParams.get("per_page")), pg = Number(u.searchParams.get("page") ?? 1); return J(woo.slice((pg - 1) * n, pg * n));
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
    const c = await conecta("mg"), q = new URL(c.url).searchParams; igual([q.get("choose_tenants"), q.get("scope")], ["true", "open:order-order-seller:read open:order-delivery-seller:read"]); igual([c.q.get("cx"), conex.mg.conta], ["ok", "Casa MG"]);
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
