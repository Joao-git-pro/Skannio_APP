// Painel do administrador geral: cria o login de um cliente, gera o link de acesso e apaga um cliente.
// Quem decide se a pessoa é administrador geral é o banco, com a sessão de quem chamou.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responde = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
const erro = (msg: string, status = 400) => responde({ erro: msg }, status);
const APP = Deno.env.get("SKANNIO_APP_URL") ?? "https://skannio.vercel.app";
const PT: Record<string, string> = {
  ja_tem_loja: "Esse e-mail já tem uma loja no Skannio.",
  nome_invalido: "Confira o nome da loja e o nome do responsável.",
  teste_sem_data: "Informe até quando vai o teste.",
  login_invalido: "Esse e-mail não pode ser usado.",
  cancele_antes: "Marque o cliente como cancelado antes de apagar.",
  nome_nao_confere: "O nome digitado não confere com o da loja.",
};
const traduz = (m: string) => PT[Object.keys(PT).find((k) => m.includes(k)) ?? ""] ?? "Não foi possível concluir. Tente de novo.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!, semSessao = { auth: { persistSession: false, autoRefreshToken: false } };
    const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, semSessao);
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) return erro("Entre de novo na sua conta.", 401);
    const dele = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: "Bearer " + token } }, ...semSessao });
    const { data: dono } = await dele.rpc("sou_dono");
    if (dono !== true) return erro("Só o administrador geral usa este painel.", 403);

    // O link leva um código de uso único no trecho depois do "#", que não chega a nenhum servidor.
    // Quem confirma é a pessoa, ao criar a senha: a prévia do WhatsApp não gasta o link.
    const linkPara = async (email: string) => {
      let tipo: "invite" | "recovery" = "invite";
      let r = await sb.auth.admin.generateLink({ type: "invite", email });
      if (r.error) { tipo = "recovery"; r = await sb.auth.admin.generateLink({ type: "recovery", email }); }
      if (r.error) throw r.error;
      return { user: r.data.user, novo: tipo === "invite", link: `${APP}/#convite=${r.data.properties.hashed_token}&t=${tipo}` };
    };

    const b = await req.json();
    if (b.acao === "criar") {
      const email = String(b.email ?? "").trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) return erro("Informe um e-mail válido.");
      const l = await linkPara(email);
      const { data: loja, error } = await dele.rpc("adm_cria_cliente", { p_user: l.user.id, p_loja: String(b.loja ?? ""), p_nome: String(b.nome ?? ""), p_plano: String(b.plano ?? ""), p_situacao: String(b.situacao ?? ""), p_ate: b.ate || null });
      if (error) {
        if (l.novo) await sb.auth.admin.deleteUser(l.user.id); // não deixa login solto
        return erro(traduz(error.message));
      }
      return responde({ ok: true, loja, link: l.link });
    }

    if (b.acao === "link") {
      const { data: email, error } = await dele.rpc("adm_link", { p_loja: String(b.loja ?? "") });
      if (error || !email) return erro("Cliente não encontrado.", 404);
      return responde({ ok: true, link: (await linkPara(email)).link });
    }

    if (b.acao === "apagar") {
      const loja = String(b.loja ?? "");
      const { data: orfaos, error } = await dele.rpc("adm_apaga_cliente", { p_loja: loja, p_confirma: String(b.confirma ?? "") });
      if (error) return erro(traduz(error.message));
      let falhas = 0;
      for (;;) {
        const { data: fotos, error: e1 } = await sb.storage.from("fotos").list(loja, { limit: 500 });
        if (e1) falhas++;
        if (e1 || !fotos?.length) break;
        const { error: e2 } = await sb.storage.from("fotos").remove(fotos.map((f) => `${loja}/${f.name}`));
        if (e2) { falhas++; break; }
      }
      for (const id of (orfaos ?? []) as string[]) if ((await sb.auth.admin.deleteUser(id)).error) falhas++;
      return responde({ ok: true, falhas });
    }
    return erro("Ação desconhecida.");
  } catch (e) {
    console.error(e);
    return erro("Erro no servidor. Tente de novo.", 500);
  }
});
