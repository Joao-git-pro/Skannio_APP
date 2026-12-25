/* Skannio — service worker: abre sem internet e atualiza em segundo plano */
var VERSAO='skannio-2026-12-25-6';
var ARQUIVOS=[
  './',
  './index.html',
  './css/app.css',
  './css/gestao.css',
  './js/notas.js',
  './js/pix.js',
  './js/gestao.js',
  './js/integracoes.js',
  './js/app.js',
  './dados/ibge.json',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  "./vendor/fonts/atkinson-hyperlegible-mono-latin-400-normal.woff2",
  "./vendor/fonts/atkinson-hyperlegible-mono-latin-600-normal.woff2",
  "./vendor/fonts/atkinson-hyperlegible-next-latin-400-normal.woff2",
  "./vendor/fonts/atkinson-hyperlegible-next-latin-600-normal.woff2",
  "./vendor/fonts/atkinson-hyperlegible-next-latin-800-normal.woff2",
  './vendor/pdfjs/pdf.min.js',
  './vendor/pdfjs/pdf.worker.min.js',
  './vendor/zxing/index.min.js',
  './vendor/supabase/supabase.js'
];
self.addEventListener('install',function(e){
  e.waitUntil(caches.open(VERSAO).then(function(c){return c.addAll(ARQUIVOS);}));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k!==VERSAO;}).map(function(k){return caches.delete(k);}));}).then(function(){return self.clients.claim();}));
});
self.addEventListener('fetch',function(e){
  var r=e.request;if(r.method!=='GET')return;
  var u=new URL(r.url);if(u.origin!==location.origin||/\/(admin|planos|termos|privacidade)(\/|$)/.test(u.pathname))return; /* painel do administrador geral, página de vendas e textos legais sempre vêm da rede */
  e.respondWith(caches.open(VERSAO).then(function(c){
    return c.match(r,{ignoreSearch:true}).then(function(hit){
      var rede=fetch(r).then(function(res){if(res&&res.ok)c.put(r,res.clone());return res;}).catch(function(){return hit||(r.mode==='navigate'?c.match('./index.html'):undefined);});
      return hit||rede;
    });
  }));
});
