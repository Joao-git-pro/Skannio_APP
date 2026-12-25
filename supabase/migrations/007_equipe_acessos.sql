-- A função `equipe` grava em public.membros como service_role, e a checagem dos acessos (005) roda com essa permissão.
grant execute on function privado.modulos_validos(text[]) to service_role;
