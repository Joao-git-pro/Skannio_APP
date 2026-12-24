# Skannio

Expedição, estoque, compras e financeiro para quem vende em marketplace. Roda no navegador e pode ser instalado no celular como app.

## Estrutura

```
index.html              telas (marcação)
css/app.css             estilos
js/app.js               lógica do app
manifest.webmanifest    dados do app instalável
sw.js                   service worker (abre sem internet)
icons/                  ícones do app
vendor/                 fontes, leitor de PDF (pdf.js 3.11.174) e leitor de código (ZXing 0.21.0)
```

## Rodar

Precisa ser servido por HTTP para o modo app e o offline funcionarem:

```
python -m http.server 8080
```

Abra `http://localhost:8080`. Aberto direto pelo arquivo (`file://`) funciona, mas sem instalação nem offline.

## Publicar

Qualquer hospedagem estática serve (Vercel, Netlify, GitHub Pages). A câmera do celular só funciona em HTTPS.

Ao publicar mudanças, troque o valor de `VERSAO` no `sw.js` para os aparelhos baixarem a nova versão.

## Dados

Os dados ficam no aparelho (localStorage e IndexedDB). Baixe o backup em Integrações → Dados do aparelho.

## Nuvem (Supabase)

Projeto `skannio` (São Paulo) na organização **Skannio** do Supabase. O banco está em `supabase/migrations/001_inicial.sql`: lojas, membros, convites e registros, com RLS (cada um só vê a loja de que é membro) e tempo real.

No app: **Integrações → Nuvem**. Ativar, criar conta com e-mail e senha, criar a loja (os dados do aparelho sobem) ou escolher uma loja em que foi convidado (os dados da loja descem). O dono convida a equipe pelo e-mail. Cada pedido, produto, venda, devolução, movimentação, fornecedor, compra e conta é um registro; só o que mudou é enviado. Sem internet o app guarda e envia quando a conexão volta.

Limite desta versão: quando dois aparelhos mudam o mesmo registro ao mesmo tempo (ex.: saldo de um produto), vale a última gravação.

## Conexão direta por API (Bling, Tiny, Mercado Livre)

- `supabase/migrations/002_conexoes.sql`: tabela `conexoes` (estado visível ao app) e `privado.conexoes_segredos` (chaves, só a função lê).
- `supabase/functions/conectores`: guarda as chaves, faz o OAuth (Bling e Mercado Livre), renova os tokens e devolve os pedidos no formato do Skannio.
- Publicar a função com `verify_jwt` desligado (o retorno do OAuth chega sem login; a função confere o login nas outras chamadas).
- Aplicativo do Skannio (um só, para todas as lojas): secrets da função `BLING_CLIENT_ID`, `BLING_CLIENT_SECRET`, `ML_CLIENT_ID`, `ML_CLIENT_SECRET`. Com eles, o lojista só toca em "Conectar com o Bling" e entra com o login dele. Uma loja ainda pode usar um aplicativo próprio.
- Link de retorno para cadastrar nos aplicativos do Bling e do Mercado Livre: `https://muxmijnmvuixvdtrvnia.supabase.co/functions/v1/conectores/callback`.
