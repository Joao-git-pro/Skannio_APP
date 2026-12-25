// Cria, troca a senha e remove pessoas da equipe. Só o administrador da loja usa.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responde = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
const erro = (msg: string, status = 400) => responde({ erro: msg }, status);
const MODULOS = ["devolucoes", "vendas", "compras", "catalogo", "financeiro", "relatorios", "integracoes"];
const DOMINIO = "@equipe.skannio.invalid";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) return erro("Entre de novo na sua conta.", 401);
    // A conta é lida com a sessão de quem chamou: vale a mesma loja que o app mostra.
    const dele = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: "Bearer " + token } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: eu } = await dele.rpc("minha_conta");
    if (!eu || eu.perfil !== "admin") return erro("Só o administrador pode mudar a equipe.", 403);

    // Limites do plano. O banco também confere: aqui é para responder com clareza.
    const { data: lim } = await sb.rpc("loja_limites", { p_loja: eu.loja });
    const parada = lim?.estado === "parada";

    const b = await req.json();
    const senhaOk = typeof b.senha === "string" && b.senha.length >= 8 && /[a-zA-Z]/.test(b.senha) && /\d/.test(b.senha) && b.senha.length <= 72;

    if (b.acao === "criar") {
      const nome = String(b.nome ?? "").trim(), login = String(b.login ?? "").trim().toLowerCase();
      if (nome.length < 2 || nome.length > 40) return erro("Informe o nome.");
      if (!/^[a-z0-9._-]{3,24}$/.test(login)) return erro("Usuário: 3 a 24 caracteres, só letras minúsculas, números, ponto, hífen ou sublinhado.");
      if (!senhaOk) return erro("A senha precisa de 8 caracteres ou mais, com letras e números.");
      if (!["admin", "escritorio", "galpao"].includes(b.perfil)) return erro("Perfil inválido.");
      const acessos = b.perfil !== "admin" && Array.isArray(b.acessos) ? b.acessos.filter((x: unknown) => MODULOS.includes(String(x))) : null;
      if (parada) return erro("A assinatura está parada. Regularize para adicionar pessoas.", 403);
      const { count } = await sb.from("membros").select("user_id", { count: "exact", head: true }).eq("loja_id", eu.loja);
      const maximo = Math.min(lim?.max_usuarios ?? 200, 200);
      const cheio = `Seu plano permite ${maximo} ${maximo === 1 ? "pessoa" : "pessoas"}. Remova alguém ou mude de plano.`;
      if ((count ?? 0) >= maximo) return erro(cheio);
      const { data, error } = await sb.auth.admin.createUser({ email: `${login}.${eu.codigo}${DOMINIO}`, password: b.senha, email_confirm: true });
      if (error) return erro(error.code === "email_exists" ? "Já existe um usuário com esse nome de acesso." : "Não foi possível criar o usuário: " + error.message);
      const { error: e2 } = await sb.from("membros").insert({ user_id: data.user.id, loja_id: eu.loja, nome, login, papel: b.perfil, acessos });
      if (e2) { await sb.auth.admin.deleteUser(data.user.id); return erro(/limite_usuarios/.test(e2.message) ? cheio : "Não foi possível criar o usuário."); }
      return responde({ ok: true });
    }

    const { data: alvo } = await sb.from("membros").select("user_id").eq("user_id", String(b.id ?? "")).eq("loja_id", eu.loja).maybeSingle();
    if (!alvo) return erro("Essa pessoa não está na sua equipe.", 404);
    // Quem entrou com o próprio e-mail cuida da própria senha e da própria conta.
    const { data: dono } = await sb.auth.admin.getUserById(alvo.user_id);
    const daEquipe = (dono?.user?.email ?? "").endsWith(DOMINIO);
    if (b.acao === "senha") {
      if (!daEquipe) return erro("Essa pessoa entra com o próprio e-mail. Peça para usar Esqueci a senha.");
      if (!senhaOk) return erro("A senha precisa de 8 caracteres ou mais, com letras e números.");
      const { error } = await sb.auth.admin.updateUserById(alvo.user_id, { password: b.senha });
      return error ? erro("Não foi possível trocar a senha.") : responde({ ok: true });
    }
    if (b.acao === "remover") {
      if (alvo.user_id === user.id) return erro("Você não pode remover a própria conta.");
      if (alvo.user_id === lim?.dono) return erro("O titular da conta não pode ser removido.");
      const { error } = daEquipe ? await sb.auth.admin.deleteUser(alvo.user_id)
        : await sb.from("membros").delete().eq("user_id", alvo.user_id).eq("loja_id", eu.loja);
      return error ? erro("Não foi possível remover.") : responde({ ok: true });
    }
    return erro("Ação desconhecida.");
  } catch (e) {
    console.error(e);
    return erro("Erro no servidor. Tente de novo.", 500);
  }
});
