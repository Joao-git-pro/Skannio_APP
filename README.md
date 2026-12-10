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
