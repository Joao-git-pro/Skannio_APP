-- Página de vendas (/planos/): mostra só o que está à venda. Preço vazio fica de fora até ser definido no painel.
create function public.planos_publicos() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'cadastro', c.cadastro_aberto, 'dias', c.teste_dias, 'suporte', c.suporte,
    'plano_teste', (select t.nome from privado.planos t where t.id = c.teste_plano),
    'planos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'resumo', p.resumo, 'preco', p.preco,
        'modulos', to_jsonb(p.modulos), 'max_usuarios', p.max_usuarios, 'max_canais', p.max_canais) order by p.ordem, p.nome)
      from privado.planos p where p.ativo), '[]'::jsonb))
  from privado.plataforma c
$$;
revoke all on function public.planos_publicos() from public;
grant execute on function public.planos_publicos() to anon, authenticated;
