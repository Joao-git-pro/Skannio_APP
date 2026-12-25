/* Skannio — app */
(function(){
'use strict';
var KEY='expedicao.web.v1',DBN='bipou-fotos',UKEY='expedicao.users.v1',SKEY='expedicao.sessao.v1';
function $(s){return document.querySelector(s);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function todayISO(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function fmtTs(ts){return new Date(ts).toLocaleDateString('pt-BR');}
function fmtDate(iso){var p=String(iso).split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:iso;}
function fmtTime(ts){return new Date(ts).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});}

/* ---------- Contas e senhas ---------- */
var PERFIS={admin:'Administrador',escritorio:'Escritório',galpao:'Galpão'};
var PERM={admin:['hoje','painel','pv','vendas','cli','bip','gaiolas','pedidos','etq','fechar','hist','dev','est','cat','compras','fin','caixa','rel','int','users','conta'],escritorio:['hoje','painel','pv','vendas','cli','bip','pedidos','etq','compras','conta'],galpao:['bip','gaiolas','dev','est','conta']};
var memSess=null,users=[],me=null,fails=0,lockUntil=0;
function loadUsers(){try{var t=localStorage.getItem(UKEY);if(t){var a=JSON.parse(t);if(Array.isArray(a))return a;}}catch(e){}return [];}
function saveUsers(){try{localStorage.setItem(UKEY,JSON.stringify(users));}catch(e){toast('ERRO AO SALVAR os usuários. Tente de novo.');}}
function sessGet(){try{return sessionStorage.getItem(SKEY)||memSess;}catch(e){return memSess;}}
function sessSet(v){memSess=v;try{if(v)sessionStorage.setItem(SKEY,v);else sessionStorage.removeItem(SKEY);}catch(e){}}
function b64e(u8){var s='';for(var i=0;i<u8.length;i++)s+=String.fromCharCode(u8[i]);return btoa(s);}
function b64d(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u;}
function newSalt(){var u=new Uint8Array(16);crypto.getRandomValues(u);return b64e(u);}
function hashPw(pw,salt){
  var enc=new TextEncoder();
  return crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveBits']).then(function(k){
    return crypto.subtle.deriveBits({name:'PBKDF2',salt:b64d(salt),iterations:120000,hash:'SHA-256'},k,256);
  }).then(function(bits){return b64e(new Uint8Array(bits));});
}
function makeUser(nome,login,pw,perfil){
  var salt=newSalt();
  return hashPw(pw,salt).then(function(h){return {id:'u'+Date.now().toString(36)+Math.floor(Math.random()*1e4).toString(36),nome:nome,login:login,perfil:perfil,salt:salt,hash:h,criado:Date.now()};});
}
function validLogin(l){return /^[a-z0-9._-]{3,24}$/.test(l);}
function initials(n){var p=String(n).trim().split(/\s+/);return ((p[0]||'?')[0]+(p.length>1?p[p.length-1][0]:'')).toUpperCase();}
/* Módulos: o que o plano da loja inclui e o que cada pessoa usa. O servidor confere tudo de novo; aqui só escolhe as telas. */
var MOD_NOME={vendas:'Vendas e clientes',devolucoes:'Devoluções',compras:'Compras',financeiro:'Financeiro e caixas',relatorios:'Relatórios',catalogo:'Kits e preço por canal',integracoes:'Integrações por API'};
var MOD_DE={pv:'vendas',vendas:'vendas',cli:'vendas',dev:'devolucoes',compras:'compras',fin:'financeiro',caixa:'financeiro',rel:'relatorios',cat:'catalogo'};
var MOD_PADRAO={escritorio:['vendas','compras'],galpao:['devolucoes']},MOD_PESSOA=['vendas','devolucoes','compras','financeiro','relatorios'];
function noPlano(m){return !NV||!NV.modulos||NV.modulos.indexOf(m)>=0;}
function parada(){return !!NV&&(NV.estado==='parada'||!!NV.termos);}
function allowed(v){
  if(!me)return false;
  if(parada())return v==='conta';
  var m=MOD_DE[v];if(m&&!noPlano(m))return false;
  if(m&&NV&&NV.acessos&&me.perfil!=='admin')return NV.acessos.indexOf(m)>=0;
  return PERM[me.perfil].indexOf(v)>=0;
}
function stage(){return me&&me.perfil==='escritorio'?1:me&&me.perfil==='galpao'?2:S.stage;}

/* ---------- Canais, estado ---------- */
var RULES=[
  {re:/^BR\d{12}/,canal:'Shopee',desc:'BR + 12 dígitos'},
  {re:/^TBA\d+/,canal:'Amazon',desc:'TBA + dígitos'},
  {re:/^[A-Z]{2}\d{9}BR$/,canal:'Loja própria',desc:'Rastreio dos Correios (2 letras + 9 dígitos + BR)'},
  {re:/^\d{11}$/,canal:'Mercado Livre',desc:'11 dígitos'}
];
function detect(code){for(var i=0;i<RULES.length;i++){if(RULES[i].re.test(code))return RULES[i].canal;}return '';}
var COLETA_PADRAO={'Mercado Livre':'ML Coleta','Shopee':'Shopee Xpress','Amazon':'Amazon DBA','Loja própria':'Correios'};
var CANAIS=['Mercado Livre','Shopee','Amazon','Loja própria'];
var MOTIVOS=['Arrependimento','Produto diferente do anúncio','Avariado no transporte','Defeito','Item faltando','Envio trocado','Atraso na entrega','Outro'];
var CONDS=[['novo','Novo, lacrado'],['avariado','Avariado'],['defeito','Com defeito'],['incompleto','Incompleto']];
var DESTS=[['estoque','Voltar ao estoque'],['descarte','Descartar'],['fornecedor','Enviar ao fornecedor'],['analise','Em análise']];
var MOVT=[['entrada','Entrada'],['venda','Venda'],['devolucao','Devolução'],['ajuste','Ajuste']];
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function seed(){
  var r=mulberry(7),now=Date.now();
  function pick(a){return a[Math.floor(r()*a.length)];}
  function dg(n){var s='';for(var i=0;i<n;i++)s+=Math.floor(r()*10);return s;}
  var prods=['Vaso de cerâmica 25 cm','Quadro decorativo 40x60','Manta de tricô cinza','Almofada de linho 45x45','Vela aromática lavanda','Cesto organizador G','Espelho redondo 50 cm','Porta-retrato de madeira','Bandeja de bambu','Tapete de juta 120 cm'];
  var mix=[['Mercado Livre',.42],['Shopee',.30],['Amazon',.16],['Loja própria',.12]];
  var orders=[];
  for(var i=0;i<48;i++){
    var x=r(),acc=0,canal='Loja própria';
    for(var k=0;k<mix.length;k++){acc+=mix[k][1];if(x<acc){canal=mix[k][0];break;}}
    var code=canal==='Mercado Livre'?'4'+dg(10):canal==='Shopee'?'BR'+dg(12):canal==='Amazon'?'TBA'+dg(12):pick(['PB','NL','QS'])+dg(9)+'BR';
    var coleta=canal==='Mercado Livre'?(r()<.4?'ML Flex':'ML Coleta'):COLETA_PADRAO[canal];
    var etapa=i<14?2:i<30?1:0;
    orders.push({id:'P'+(5000+i),canal:canal,produto:pick(prods),codigo:code,coleta:coleta,etapa:etapa,t1:etapa>=1?now-(60-i)*60000:0,t2:etapa===2?now-(40-i)*60000:0});
  }
  orders[41].codigo=orders[40].codigo;orders[41].canal=orders[40].canal;orders[41].coleta=orders[40].coleta;
  var precos=[89.9,149.9,119.9,69.9,39.9,79.9,179.9,54.9,64.9,229.9];
  var products=prods.map(function(n,i){return {sku:'DC-'+String(i+1).padStart(3,'0'),nome:n,ean:'789'+dg(10),preco:precos[i],custo:Math.round(precos[i]*(0.38+r()*.12)*100)/100,minimo:6+Math.floor(r()*6),saldo:8+Math.floor(r()*40)};});
  products[2].saldo=3;products[6].saldo=0;
  var sales=[],movs=[],cnt=0,base=new Date();base.setHours(0,0,0,0);
  for(var d=13;d>=0;d--){
    var n=d===0?3:4+Math.floor(r()*6);
    for(var j=0;j<n;j++){
      var xx=r(),ac2=0,cn='Loja própria';
      for(var kk=0;kk<mix.length;kk++){ac2+=mix[kk][1];if(xx<ac2){cn=mix[kk][0];break;}}
      var pp=pick(products),q=1+(r()<.25?1:0);
      var ts=d===0?now-Math.floor(r()*6*3600000):base.getTime()-d*86400000+(8+r()*9)*3600000;
      sales.push({id:'V'+(1000+cnt),ts:ts,canal:cn,sku:pp.sku,produto:pp.nome,qtd:q,valor:Math.round(pp.preco*q*100)/100,pedido:'P'+(4000+cnt),op:'Exemplo'});cnt++;
    }
  }
  sales.sort(function(a,b){return b.ts-a.ts;});
  sales.slice(0,8).forEach(function(s){movs.push({ts:s.ts,tipo:'venda',sku:s.sku,qtd:-s.qtd,ref:s.pedido,op:'Exemplo'});});
  [0,3,5].forEach(function(i,k){movs.push({ts:now-(k+1)*86400000*1.5,tipo:'entrada',sku:products[i].sku,qtd:20,ref:'NF 1234'+k,op:'Exemplo'});});
  movs.sort(function(a,b){return b.ts-a.ts;});
  var cds=['novo','avariado','defeito','novo','incompleto','avariado'],dts=['estoque','descarte','fornecedor','estoque','analise','analise'];
  var returns=[0,1,2,3,4,5].map(function(i){
    var o=orders[i*3],p=products.filter(function(x){return x.nome===o.produto;})[0];
    return {id:'D'+(7100+i),ts:now-(i+1)*86400000*.7,pedido:o.id,codigo:o.codigo,canal:o.canal,sku:p.sku,produto:o.produto,motivo:MOTIVOS[[0,2,3,1,4,5][i]],condicao:cds[i],destino:dts[i],obs:'',valor:p.preco,status:dts[i]==='analise'?'Em análise':'Concluída',op:'Exemplo'};
  });
  return {orders:orders,products:products,sales:sales,returns:returns,movs:movs,scans:[],history:[],stage:1,sound:true,sample:true,interest:{},
    messages:['Coleta do Mercado Livre às 15h: gaiolas prontas até 14h30','Confira o produto antes de lacrar o pacote','Shopee Xpress passa às 16h30']};
}
var LOAD_BAD='';
function load(){var t=null;try{t=localStorage.getItem(KEY);}catch(e){return null;}if(!t)return null;
  try{var o=JSON.parse(t);if(o&&Array.isArray(o.orders))return o;}catch(e){}
  LOAD_BAD=KEY+'.corrompido.'+Date.now();try{localStorage.setItem(LOAD_BAD,t);}catch(e){LOAD_BAD='';}
  return null;}
/* Gravação: se o navegador recusar, volta ao último estado gravado, avisa e interrompe a ação.
   Assim nenhuma tela diz "salvo" sem ter salvado. */
function SaveError(){this.name='SaveError';this.message='Não foi possível salvar';}
function textoEstado(){
  var c={};Object.keys(S).forEach(function(k){c[k]=S[k];});
  c.history=S.history.filter(function(h){return !ARQ.hist[h.id];});
  c.sales=S.sales.filter(function(v){return !ARQ.vendas[v.id];});
  return JSON.stringify(c);
}
function save(){
  try{localStorage.setItem(KEY,textoEstado());}
  catch(e){
    var old=S,o=load();
    if(o){S=arruma(o);gNorm();S.history=S.history.concat(old.history.filter(function(h){return ARQ.hist[h.id];}));S.sales=S.sales.concat(old.sales.filter(function(v){return ARQ.vendas[v.id];}));}
    else S=arruma(seed());
    ui.semEspaco=true;
    var r={tone:'bad',title:'Não salvou',big:'A última ação foi desfeita',lines:['O armazenamento deste navegador está cheio ou bloqueado.','Baixe uma cópia de segurança antes de continuar.']};
    ui.res=r;ui.res2=r;fb('bad');render();
    throw new SaveError();
  }
  ui.semEspaco=false;
  arqAgenda();nvAgenda();
}
window.addEventListener('error',function(e){if(e.error&&e.error.name==='SaveError')e.preventDefault();});
window.addEventListener('unhandledrejection',function(e){if(e.reason&&e.reason.name==='SaveError')e.preventDefault();});

/* Dias fechados e vendas vão para o IndexedDB, que tem muito mais espaço.
   Primeiro gravam no estado normal; só saem dele depois que o arquivo confirma. */
var ARQ={hist:{},vendas:{}},arqT=null;
function arqAgenda(){if(!arqT)arqT=setTimeout(function(){arqT=null;arqFlush();},400);}
function arqPut(store,list){
  return fotoDB().then(function(db){return new Promise(function(res,rej){var tx=db.transaction(store,'readwrite'),st=tx.objectStore(store);list.forEach(function(x){st.put(x);});tx.oncomplete=res;tx.onerror=tx.onabort=function(){rej(tx.error);};});});
}
function arqAll(store){
  return fotoDB().then(function(db){return new Promise(function(res,rej){var rq=db.transaction(store).objectStore(store).getAll();rq.onsuccess=function(){res(rq.result||[]);};rq.onerror=function(){rej(rq.error);};});});
}
function arqDel(store,id){delete ARQ[store][id];fotoDB().then(function(db){db.transaction(store,'readwrite').objectStore(store).delete(id);}).catch(function(){});}
function arqClear(store){ARQ[store]={};return fotoDB().then(function(db){return new Promise(function(res,rej){var tx=db.transaction(store,'readwrite');tx.objectStore(store).clear();tx.oncomplete=res;tx.onerror=function(){rej(tx.error);};});});}
function arqFlush(){
  var h=S.history.filter(function(x){return !ARQ.hist[x.id];}),v=S.sales.filter(function(x){return !ARQ.vendas[x.id];});
  if(!h.length&&!v.length)return Promise.resolve();
  return arqPut('hist',h).then(function(){return arqPut('vendas',v);}).then(function(){
    /* Uma venda desfeita enquanto o arquivo gravava não pode voltar. */
    h.forEach(function(x){ARQ.hist[x.id]=1;});
    v.forEach(function(x){if(S.sales.some(function(y){return y.id===x.id;}))ARQ.vendas[x.id]=1;else arqDel('vendas',x.id);});
    localStorage.setItem(KEY,textoEstado());
  }).catch(function(){});
}
function porData(a,b){return (b.ts||b.closedAt)-(a.ts||a.closedAt);}
function arqLoad(){
  return Promise.all([arqAll('hist'),arqAll('vendas')]).then(function(r){
    function junta(local,arq,mark){var m={};local.forEach(function(x){if(!mark[x.id])m[x.id]=1;});var fora=local.filter(function(x){return !mark[x.id];});arq.forEach(function(x){if(!m[x.id]){mark[x.id]=1;fora.push(x);}});return fora.sort(porData);}
    ARQ.hist={};ARQ.vendas={};
    var bruto=load()||S;
    S.history=junta(bruto.history||[],r[0],ARQ.hist);S.sales=junta(bruto.sales||[],r[1],ARQ.vendas);
    arqAgenda();
  }).catch(function(){});
}
/* Coleções da gestão: clientes, orçamentos, pedidos de venda, caixas, transferências de dinheiro e de estoque. */
var GCOLS=['clientes','orcs','pvendas','caixas','lancs','transf'];
function arruma(o){
  ['orders','products','sales','returns','movs','scans','history','messages','audit','del','fup'].concat(GCOLS,['deps']).forEach(function(k){if(!Array.isArray(o[k]))o[k]=[];});
  ['interest','cortes','ass','regras'].forEach(function(k){if(!o[k]||typeof o[k]!=='object')o[k]={};});
  o.movs.forEach(function(m){if(!m.id)m.id='M'+rid();});o.audit.forEach(function(m){if(!m.id)m.id='L'+rid();});
  return o;
}
var S=load()||seed();
if(LOAD_BAD){S.sample=true;S._corrupt=LOAD_BAD;}
if(!S.products){var sd0=seed(),ex0=S.sample!==false;S.products=ex0?sd0.products:[];S.sales=ex0?sd0.sales:[];S.returns=ex0?sd0.returns:[];S.movs=ex0?sd0.movs:[];}
arruma(S);
var ui={eq:'',ef:'new',esel:{},view:'bip',sub:{},res:null,q:'',st:'',histSel:null,confirm:null,userAct:null,tvIdx:0,tvOpen:false,lastClosed:null};
function newDev(){return {motivo:MOTIVOS[0],condicao:'novo',destino:'estoque',canal:'Mercado Livre',pedido:'',codigo:'',sku:'',livre:'',obs:''};}
function freshModels(){ui.eq='';ui.ef='new';ui.esel={};ui.oq='';ui.of='pro';ui.osel={};ui.ent=[];ui.entm={doc:''};ui.entUnknown='';ui.cart=[];ui.cartm={canal:'Loja própria',pedido:''};ui.dev=newDev();ui.devFotos=[];ui.np={};ui.res2=null;ui.fq='';ui.ff='';gFresh();}
freshModels();

function counts(){var l=ativos(),t=l.length,i=0,c=0;l.forEach(function(o){if(o.etapa>=1)i++;if(o.etapa===2)c++;});return {t:t,imp:i,conf:c,falta:t-c};}
function groups(){
  var m={},out=[];
  ativos().forEach(function(o){var g=m[o.coleta];if(!g){g=m[o.coleta]={coleta:o.coleta,canais:{},total:0,imp:0,conf:0,list:[]};out.push(g);}g.canais[o.canal]=1;g.total++;if(o.etapa>=1)g.imp++;if(o.etapa===2)g.conf++;g.list.push(o);});
  return out.sort(function(a,b){return b.total-a.total;});
}
function pct(a,b){return b?Math.round(a/b*100):0;}
function meter(list,cls){
  var n=list.length;if(!n)return '';
  var e=list.map(function(o){return o.etapa;}).sort(function(a,b){return b-a;}),max=140,out='',conf=e.filter(function(x){return x===2;}).length;
  if(n<=max)out=e.map(function(x){return '<i class="e'+x+'"></i>';}).join('');
  else for(var b=0;b<max;b++){var x=e[Math.floor((b+.5)*n/max)];out+='<i class="e'+x+'"></i>';}
  return '<div class="meter '+(cls||'')+'" role="img" aria-label="'+conf+' de '+n+' pedidos conferidos">'+out+'</div>';
}
function bar(a,b){return '<div class="bar2" role="img" aria-label="'+pct(a,b)+'% concluído"><i style="width:'+pct(a,b)+'%"></i></div>';}

function brl(n){return Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});}
/* Aceita 1.234,56 / 1234,56 / 89.90 / 1.500 (milhar) / R$ 10. O último separador decide o decimal quando há os dois. */
function num(s){
  var t=String(s==null?'':s).replace(/R\$|\s/g,''),v=t.lastIndexOf(','),p=t.lastIndexOf('.');
  if(v>=0&&p>=0)t=v>p?t.replace(/\./g,'').replace(',','.'):t.replace(/,/g,'');
  else if(v>=0)t=t.replace(',','.');
  else if(/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t))t=t.replace(/\./g,'');
  return /^-?\d+(\.\d+)?$/.test(t)?Number(t):NaN;
}
function prodBySku(s){return S.products.filter(function(p){return p.sku===s;})[0];}
/* Código ou nome que o canal usa para um produto do cadastro. Fica guardado no produto, em vinc. */
function vincK(v){return String(v||'').toUpperCase().replace(/[;\r\n"]/g,' ').replace(/\s+/g,' ').trim().slice(0,120);}
function prodVinc(sku,nome){var k=vincK(sku)||vincK(nome);return k?S.products.filter(function(p){return p.vinc&&p.vinc.indexOf(k)>=0;})[0]:undefined;}
function prodCanal(sku,nome){return (sku&&prodBySku(sku))||prodVinc(sku,nome)||prodByName(nome);}
function prodByName(n){return S.products.filter(function(p){return p.nome===n;})[0];}
function prodByCode(c){c=String(c).trim().toUpperCase();if(!c)return;var e=S.products.filter(function(p){return String(p.ean).toUpperCase()===c;});if(e.length)return e[0];return S.products.filter(function(p){return p.sku.toUpperCase()===c;})[0];}
/* O QR Code pode trazer o rastreio no meio de outros dados. Só aceita se sobrar um único código conhecido. */
function achaCodigo(raw,list){
  var c=String(raw||'').trim().toUpperCase(),known={},hit={};
  list.forEach(function(o){known[normC(o.codigo)]=o.codigo;known[normC(o.id)]=o.codigo;});
  if(known[normC(c)])return known[normC(c)];
  (c.match(/[A-Z0-9][A-Z0-9.\-]{5,}/g)||[]).forEach(function(t){var k=known[normC(t)];if(k)hit[k]=1;});
  var ks=Object.keys(hit);
  return ks.length===1?ks[0]:c;
}
function todosPedidos(){var all=S.orders.slice();S.history.forEach(function(h){all=all.concat(h.orders);});return all;}
function findOrder(c){var all=todosPedidos();c=achaCodigo(c,all);return all.filter(function(o){return o.codigo===c||String(o.id).toUpperCase()===c;})[0];}
function orderById(id){return S.orders.filter(function(o){return o.id===id;})[0]||todosPedidos().filter(function(o){return o.id===id;})[0];}
function ativos(){return S.orders.filter(function(o){return !o.canc;});}
/* Pedidos antigos não têm lista de itens: vira um item só. */
function itens(o){if(o.itens&&o.itens.length)return o.itens;var p=(o.sku&&prodBySku(o.sku))||prodByName(o.produto),q=Math.round(Number(o.qtd));return [{sku:p?p.sku:'',nome:p?p.nome:o.produto,qtd:q>0?q:1}];}
function resumoItens(l){return l.map(function(i){return (i.qtd>1?i.qtd+'× ':'')+i.nome;}).join(' + ');}
function itemProd(i){return (i.sku&&prodBySku(i.sku))||prodByName(i.nome);}
/* extra: itens vendidos nos canais que ainda não viraram pedido aqui. */
function reservas(extra){var m={};(extra||[]).forEach(soma);ativos().forEach(function(o){if(o.etapa<2&&!o.saida)itens(o).forEach(soma);});S.pvendas.forEach(function(o){if(o.st==='aprovado'&&!o.exp)o.itens.forEach(soma);});return m;
  function soma(i){var p=itemProd(i);if(!p)return;m[p.sku]=(m[p.sku]||0)+i.qtd;if(p.kit)p.kit.forEach(function(c){m[c.sku]=(m[c.sku]||0)+c.qtd*i.qtd;});}}
/* Toda mudança de etapa passa por aqui: entrar na etapa 2 baixa o estoque e registra a venda; sair dela desfaz. */
function setEtapa(o,n){
  var now=Date.now(),op=me?me.nome:'',neg=[];
  if(o.baixa)o.bx=1;
  if(n===2&&!o.bx){
    itens(o).forEach(function(i,k){
      var p=itemProd(i);if(!p)return;
      mov('venda',p.sku,-i.qtd,o.id,'E'+o.id+'-'+k+'-'+(o.bn||0));if(p.saldo<0)neg.push(p.nome);
      S.sales.unshift({id:'E'+o.id+'-'+k+'-'+(o.bn||0),ts:now,canal:o.canal,sku:p.sku,produto:p.nome,qtd:i.qtd,valor:i.vt!=null?i.vt:Math.round(precoDe(p,o.canal)*i.qtd*100)/100,custo:p.custo,pedido:o.id,op:op});
    });
    o.bx=1;
  }else if(n<2&&o.bx&&!o.baixa){
    itens(o).forEach(function(i,k){var p=itemProd(i);if(p)mov('ajuste',p.sku,i.qtd,'Desfeito '+o.id,'U'+o.id+'-'+k+'-'+(o.bn||0));});
    S.sales=S.sales.filter(function(v){var mine=v.pedido===o.id&&v.id.indexOf('E'+o.id+'-')===0;if(mine){arqDel('vendas',v.id);nvDel('venda',v.id);}return !mine;});
    o.bx=0;o.bn=(o.bn||0)+1;
  }
  if(n>=1&&o.etapa<1){o.t1=now;o.op1=op;}
  if(n===2){o.t2=now;o.op2=op;}else{o.t2=0;o.op2='';o.ec=0;}
  if(n<1){o.t1=0;o.op1='';}
  if(n<2)delete o.saida;
  o.etapa=n;
  return neg;
}
function cancPedido(o,mudo){if(o.etapa===2)setEtapa(o,1);o.canc=Date.now();o.cancBy=me.nome;if(!mudo)auditLog(o.codigo,'cancelado',o.etapa,o.id);}
/* Identificador que não se repete entre aparelhos. */
function rid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
/* Kit não tem estoque próprio: o que entra ou sai dele mexe nos componentes. */
function mov(tipo,sku,qtd,ref,id){
  var k=prodBySku(sku);if(!k||!k.kit){mov1(tipo,sku,qtd,ref,id);return;}
  k.kit.forEach(function(c,i){mov1(tipo,c.sku,qtd*c.qtd,ref,id?id+'.'+i:'');});kitSaldos();
}
function kitSaldos(){S.products.forEach(function(p){if(p.kit)p.saldo=p.kit.length?Math.min.apply(null,p.kit.map(function(c){var x=prodBySku(c.sku);return x?Math.floor(x.saldo/c.qtd):0;})):0;});}
/* Preço do canal, quando o produto tem um; senão, o preço geral. */
function precoDe(p,canal){var v=p.pc&&p.pc[canal];return v>0?v:p.preco;}
function mov1(tipo,sku,qtd,ref,id){S.movs.unshift({id:id||'M'+rid(),ts:Date.now(),tipo:tipo,sku:sku,qtd:qtd,ref:ref||'',op:me?me.nome:''});S.movs=S.movs.filter(function(m,i){return i<2000||(NV&&!m._s);});var p=prodBySku(sku);if(p)p.saldo+=qtd;kitSaldos();}

/* ---------- Som, aviso, cópia ---------- */
var ac=null;
function beep(kind){
  if(!S.sound)return;
  try{
    ac=ac||new (window.AudioContext||window.webkitAudioContext)();
    if(ac.state==='suspended')ac.resume();
    var seq=kind==='ok'?[[1040,.09,'sine'],[1320,.09,'sine']]:kind==='warn'?[[520,.13,'square'],[520,.13,'square']]:[[150,.4,'sawtooth']];
    var t=ac.currentTime;
    seq.forEach(function(s){var o=ac.createOscillator(),g=ac.createGain();o.type=s[2];o.frequency.value=s[0];g.gain.value=.12;o.connect(g);g.connect(ac.destination);o.start(t);o.stop(t+s[1]);t+=s[1]+.05;});
  }catch(e){}
}
function flash(kind){var f=$('#flash');f.className='flash '+kind;void f.offsetWidth;f.className='flash '+kind+' go';}
var toastT=null;
function toast(msg){var t=$('#toast');var ja=!t.hidden;if(t._f){t._f.onfinish=null;t._f.cancel();t._f=null;}t.textContent=msg;t.hidden=false;if(!ja)anima(t,[{transform:'translate(-50%,14px)',opacity:0},{transform:'translate(-50%,0)',opacity:1}],200);
  clearTimeout(toastT);toastT=setTimeout(function(){var f=anima(t,[{transform:'translate(-50%,0)',opacity:1},{transform:'translate(-50%,8px)',opacity:0}],140);if(f){t._f=f;f.onfinish=function(){t._f=null;t.hidden=true;};}else t.hidden=true;},2600);}
function copy(text){
  function fb(){var ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy');}catch(e){}document.body.removeChild(ta);toast(ok?'Copiado':'Não foi possível copiar. Selecione o texto e copie.');}
  try{navigator.clipboard.writeText(text).then(function(){toast('Copiado');},fb);}catch(e){fb();}
}

/* ---------- Bipagem ---------- */
function scan(raw,ok2,pick){
  if(!String(raw||'').trim())return;
  if(ui.chk){confItem(raw);return;}
  var code=achaCodigo(raw,S.orders);
  var st=stage(),op=me?me.nome:'',now=Date.now(),res,kind,undo=null;
  var matches=S.orders.filter(function(o){return o.codigo===code;});
  if(!matches.length)matches=S.orders.filter(function(o){return o.rastreio&&o.rastreio===code;});
  if(!matches.length)matches=S.orders.filter(function(o){return String(o.id).toUpperCase()===code;});
  if(!matches.length){
    var c=detect(code);kind='bad';
    res={tone:'bad',title:'Não encontrado',big:'Esse pacote não está nos pedidos de hoje',lines:[c?'O código tem o formato de '+c+'.':'O código não tem formato de nenhum canal.','Separe o pacote e avise o responsável.']};
    if(ELX[normC(code)])res.lines.unshift('Existe uma etiqueta importada com esse código, mas o pedido não está na lista de hoje.');
  }else if(matches.every(function(o){return o.canc;})){
    kind='bad';res={tone:'bad',title:'Cancelado',big:'Não envie este pacote',lines:['Pedido '+matches[0].id+': '+matches[0].produto,'O pedido foi cancelado às '+fmtTime(matches[0].canc).slice(0,5)+'. Separe e avise o escritório.']};
  }else{
    matches=matches.filter(function(o){return !o.canc;});
    var cands=matches.filter(function(o){return o.etapa===st-1;}),target=pick?cands.filter(function(o){return o.id===pick;})[0]:cands[0];
    if(!pick&&cands.length>1){
      res={tone:'warn',title:'Código repetido',big:'Qual pedido é este pacote?',lines:['O código '+code+' está em '+cands.length+' pedidos nesta etapa. Escolha pelo produto:'],choices:cands.map(function(o){return {id:o.id,code:code,t:o.id+' — '+o.produto+' ('+o.coleta+')'};})};
      S.scans.unshift({ts:now,code:code,res:'warn',stage:st,op:op,pedido:''});S.scans=S.scans.slice(0,60);auditLog(code,'escolher',st,'');
      ui.res=res;save();beep('warn');flash('warn');updateBip();return;
    }
    if(target&&st===2&&S.confItens&&!ok2&&podeConferir(target)){abreConf(target);return;}
    if(target){
      var neg=setEtapa(target,st);undo={id:target.id,de:st-1,para:st};
      var idx=matches.indexOf(target)+1;kind='ok';
      res=st===1
        ?{tone:'ok',title:'Impresso',big:'Pode seguir para o galpão',lines:['Pedido '+target.id+': '+target.produto,target.canal+', vai para a gaiola '+target.coleta+'.']}
        :{tone:'ok',title:'Conferido',big:'Gaiola '+target.coleta,lines:['Pedido '+target.id+': '+target.produto,'Canal '+target.canal+'.']};
      if(neg.length)res.lines.push('Saldo negativo no sistema: '+neg.join(', ')+'. Faça uma contagem.');
      if(matches.length>1)res.lines.push('Esse código aparece em '+matches.length+' pedidos. Este é o '+idx+'º.');
      if(st===2){if(target.eo&&target.eo.st==='impressa'){res.lines.push('Etiqueta de envio conferida: é a do pedido certo.');}else if(S.eoUsed){res.lines.push('Atenção: a etiqueta de envio deste pedido não foi impressa pelo Skannio.');}}
    }else if(st===2&&matches.every(function(o){return o.etapa===0;})){
      kind='warn';res={tone:'warn',title:'Não impresso',big:'Volte para a etapa 1',lines:['Pedido '+matches[0].id+': '+matches[0].produto,'A etiqueta desse pedido ainda não foi bipada na impressão.']};
    }else{
      var m=matches.filter(function(o){return o.etapa>=st;})[0]||matches[0];
      kind='warn';res={tone:'warn',title:'Já bipado',big:'Pacote repetido',lines:['Pedido '+m.id+': '+m.produto,'Bipado às '+fmtTime(st===1?m.t1:m.t2)+', gaiola '+m.coleta+'.']};
    }
  }
  S.scans.unshift({ts:now,code:code,res:kind,stage:st,op:op,pedido:matches[0]?matches[0].id:''});
  S.scans=S.scans.slice(0,60);auditLog(code,kind,st,matches[0]?(target||matches[0]).id:'');
  if(kind==='ok'&&st===2&&target&&S.autoPrint&&S.autoPrint.conf)confFila(target.id);
  save();ui.res=res;if(undo)ui.undo=undo;beep(kind);flash(kind);updateBip();renderTV();
}
function desfaz(){
  var u=ui.undo,o=u&&S.orders.filter(function(x){return x.id===u.id;})[0];ui.undo=null;
  if(!o||o.canc||o.etapa!==u.para){toast('Essa bipagem já mudou e não pode ser desfeita.');updateBip();return;}
  setEtapa(o,u.de);auditLog(o.codigo,'desfeito',u.para,o.id);
  S.scans.unshift({ts:Date.now(),code:o.codigo,res:'undo',stage:u.para,op:me.nome,pedido:o.id});S.scans=S.scans.slice(0,60);
  save();ui.res={tone:'warn',title:'Desfeito',big:'Pedido '+o.id+' voltou para '+stLabel(o.etapa),lines:[o.produto]};
  updateBip();renderTV();focusScan();
}
/* Conferência item a item: depois da etiqueta, cada produto do pedido é bipado antes de liberar o pacote. */
function podeConferir(o){return itens(o).every(function(i){return !!itemProd(i);});}
function abreConf(o){
  var f={};itens(o).forEach(function(i){var k=itemProd(i).sku;f[k]=(f[k]||0)+i.qtd;});
  ui.chk={id:o.id,codigo:o.codigo,falta:f};beep('ok');mostraConf('Bipe os produtos','warn');
}
function mostraConf(t,tone){
  var c=ui.chk,ks=Object.keys(c.falta).filter(function(k){return c.falta[k]>0;});
  ui.res={tone:tone,title:t,big:'Pedido '+c.id,lines:ks.map(function(k){return 'Falta '+c.falta[k]+'× '+prodBySku(k).nome;})};
  updateBip();
}
function confItem(raw){
  var c=ui.chk,p=prodByCode(raw);
  if(!p||!c.falta[p.sku]){fb('bad');mostraConf(p?(c.falta[p.sku]===0?'Item a mais':'Produto errado'):'Código desconhecido','bad');return;}
  c.falta[p.sku]--;
  if(Object.keys(c.falta).some(function(k){return c.falta[k]>0;})){fb('ok');mostraConf('Certo, continue','warn');return;}
  ui.chk=null;scan(c.codigo,true,c.id);
}
function statsHTML(){
  var c=counts();
  if(!c.t)return '<div class="day"><p class="big">Nenhum pedido hoje.</p><p class="hint">Importe a planilha do dia em Pedidos.</p></div>';
  return '<div class="day"><p class="big"><b>'+c.conf+'</b>de '+c.t+' conferidos</p>'+meter(ativos())
   +'<dl class="leg"><div><dt><i class="sw e2"></i>Conferidos</dt><dd>'+c.conf+'</dd></div><div><dt><i class="sw e1"></i>Só impressos</dt><dd>'+(c.imp-c.conf)+'</dd></div><div><dt><i class="sw"></i>Pendentes</dt><dd>'+(c.t-c.imp)+'</dd></div></dl></div>';
}
function recentHTML(){
  if(!S.scans.length)return '<li><span></span><span class="hint">Nenhuma bipagem ainda.</span><span></span></li>';
  var lbl={ok:'Ok',warn:'Alerta',bad:'Erro',undo:'Desfeita'};
  return S.scans.slice(0,8).map(function(s){
    return '<li><span class="tm">'+fmtTime(s.ts).slice(0,5)+'</span><span style="min-width:0;overflow-wrap:anywhere"><span class="mono">'+esc(s.code)+'</span><br><span class="hint">'+(s.pedido?esc(s.pedido)+', ':'')+'etapa '+s.stage+', '+esc(String(s.op).split(' ')[0])+'</span></span><span class="tag '+s.res+'">'+lbl[s.res]+'</span></li>';
  }).join('');
}
function renderRes(){
  var el=$('#res');if(!el)return;
  var r=ui.res;
  if(!r){
    el.className='res idle';
    el.innerHTML=rmHTML('idle')+'<div class="t">Pronto para bipar</div><div>'+(stage()===1?'Bipe cada etiqueta assim que ela sair da impressora.':'Bipe o pacote fechado e coloque na gaiola que aparecer aqui.')+'</div>';
    return;
  }
  el.className='res '+r.tone;movRes(el,r);
  el.innerHTML=rmHTML(r.tone)+'<div class="t">'+esc(r.title)+'</div><div class="big">'+esc(r.big)+'</div>'+r.lines.map(function(l){return '<div>'+esc(l)+'</div>';}).join('')
   +(r.choices?'<div class="acts choices">'+r.choices.map(function(c){return '<button class="btn" data-act="scan-pick" data-id="'+esc(c.id)+'" data-code="'+esc(c.code)+'">'+esc(c.t)+'</button>';}).join('')+'</div>':'');
}
function updateBip(){var s=$('#stats');if(!s)return;var foto=movFoto(s);
  $('#bipacts').innerHTML=(ui.chk?'<button class="btn" data-act="chk-x">Parar conferência do pedido '+esc(ui.chk.id)+'</button>':'')+(ui.undo?'<button class="btn" data-act="undo">Desfazer última bipagem ('+esc(ui.undo.id)+')</button>':'');
  s.innerHTML=statsHTML();$('#recent').innerHTML=recentHTML();renderRes();movMuda(s,foto);}
function focusScan(){var i=$('[data-scan]');if(i)i.focus();}

/* ---------- Mascote ---------- */
/* Astronauta original: capacete branco, visor preto com olhos de código de barras, leitor na mão. expr: normal | happy | bad | warn | sleepy. mode: full | head. box=false tira a caixa e estende o feixe (tela de login). */
function astro(expr,mode,box){
  expr=expr||'normal';mode=mode||'full';
  var I='#000000',L='#CCFF00',W='#FFFFFF',SH='#D9DAD3',DK='#1C1C1A',full=mode==='full';
  function limb(d,w){return '<path d="'+d+'" fill="none" stroke="'+I+'" stroke-width="'+(w+10)+'" stroke-linecap="round"/><path d="'+d+'" fill="none" stroke="'+W+'" stroke-width="'+w+'" stroke-linecap="round"/>';}
  var lw='fill="none" stroke="'+L+'" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"';
  var eyes,mouth;
  if(expr==='happy'){eyes='<path d="M89 90Q98 68 107 90M133 90Q142 68 151 90" '+lw+'/>';mouth='<path d="M108 98Q120 110 132 98" fill="none" stroke="'+L+'" stroke-width="4" stroke-linecap="round"/>';}
  else if(expr==='bad'){eyes='<path d="M91 72L105 90M105 72L91 90M135 72L149 90M149 72L135 90" '+lw+'/>';mouth='<path d="M109 104H131" fill="none" stroke="'+L+'" stroke-width="4" stroke-linecap="round"/>';}
  else if(expr==='warn'){eyes='<circle cx="98" cy="80" r="10" fill="'+L+'"/><circle cx="142" cy="80" r="10" fill="'+L+'"/><circle cx="100" cy="80" r="3.5" fill="'+I+'"/><circle cx="144" cy="80" r="3.5" fill="'+I+'"/>';mouth='<path d="M107 104Q113.5 98 120 104T133 104" fill="none" stroke="'+L+'" stroke-width="4" stroke-linecap="round"/>';}
  else if(expr==='sleepy'){eyes='<path d="M89 84H107M133 84H151" '+lw+'/>';mouth='<path d="M114 101Q120 105 126 101" fill="none" stroke="'+L+'" stroke-width="4" stroke-linecap="round"/>';}
  else{eyes='<g class="blink"><rect x="92" y="68" width="13" height="26" rx="6.5" fill="'+L+'"/><rect x="135" y="68" width="13" height="26" rx="6.5" fill="'+L+'"/></g>';mouth='<path d="M110 102Q120 108 130 102" fill="none" stroke="'+L+'" stroke-width="3.5" stroke-linecap="round"/>';}
  var helmet=
    '<rect x="50" y="68" width="18" height="38" rx="8" fill="'+L+'" stroke="'+I+'" stroke-width="4"/><rect x="172" y="68" width="18" height="38" rx="8" fill="'+L+'" stroke="'+I+'" stroke-width="4"/>'
   +'<path d="M120 30V14" stroke="'+I+'" stroke-width="5" stroke-linecap="round"/><circle cx="120" cy="11" r="7" fill="'+L+'" stroke="'+I+'" stroke-width="4"/>'
   +'<rect x="60" y="28" width="120" height="112" rx="52" fill="'+W+'" stroke="'+I+'" stroke-width="5"/>'
   +'<path d="M158 44Q177 82 160 128Q179 124 176 84Q174 56 158 44Z" fill="'+SH+'"/>'
   +'<path d="M96 34v8M100.5 34v8M106 34v8M112 34v8M128 34v8M133.5 34v8M138 34v8M143 34v8" stroke="'+I+'" stroke-width="2" stroke-linecap="round"/><path d="M103 34v8M131 34v8" stroke="'+I+'" stroke-width="3.5" stroke-linecap="round"/>'
   +'<rect x="72" y="46" width="96" height="68" rx="32" fill="'+I+'"/>'
   +'<path d="M84 62L110 56L94 80L84 84Z" fill="#fff" opacity=".16"/>'
   +eyes+mouth;
  if(mode==='head')return '<svg class="astro" viewBox="44 2 152 142" role="img" aria-label="Mascote astronauta" xmlns="http://www.w3.org/2000/svg">'+helmet+'</svg>';
  if(mode==='voa'){
    /* Em voo: pernas soltas para trás, um braço recolhido e o leitor à frente. O bico do leitor fica em VOA_BICO. */
    var LV='#4A4A45';
    return '<svg class="astro voa" viewBox="0 0 312 300" role="img" aria-label="Mascote astronauta voando com o leitor" xmlns="http://www.w3.org/2000/svg"><g transform="rotate(16 120 150)">'
     +'<g class="jato"><path d="M46 206H80Q84 236 63 282Q42 236 46 206Z" fill="'+L+'"/><path d="M54 206H72Q74 224 63 250Q52 224 54 206Z" fill="#fff"/></g>'
     +'<rect x="40" y="124" width="46" height="84" rx="14" fill="'+L+'" stroke="'+I+'" stroke-width="5"/><path d="M52 144h22M52 158h22M52 172h22" stroke="'+I+'" stroke-width="4" stroke-linecap="round"/>'
     +'<g class="perna">'+limb('M110 212Q112 240 92 256',26)+'<g transform="rotate(48 86 262)"><rect x="68" y="253" width="36" height="22" rx="9" fill="'+LV+'" stroke="'+I+'" stroke-width="4"/><rect x="68" y="261" width="36" height="5" fill="'+L+'"/></g></g>'
     +'<g class="perna b">'+limb('M138 212Q146 238 134 262',26)+'<g transform="rotate(30 130 270)"><rect x="112" y="261" width="36" height="22" rx="9" fill="'+LV+'" stroke="'+I+'" stroke-width="4"/><rect x="112" y="269" width="36" height="5" fill="'+L+'"/></g></g>'
     +'<rect x="76" y="116" width="88" height="106" rx="32" fill="'+W+'" stroke="'+I+'" stroke-width="5"/>'
     +'<path d="M150 124Q161 168 150 214L158 214Q171 168 156 124Z" fill="'+SH+'"/>'
     +'<rect x="94" y="140" width="52" height="44" rx="9" fill="'+I+'"/>'
     +'<path d="M101 148v20M106 148v20M111 148v20M117 148v20M122 148v20M128 148v20M134 148v20M139 148v20" stroke="'+L+'" stroke-width="2" stroke-linecap="round"/><path d="M103.5 148v20M114 148v20M125 148v20M136.5 148v20" stroke="'+L+'" stroke-width="3.2" stroke-linecap="round"/>'
     +'<circle cx="104" cy="177" r="2.6" fill="'+L+'"/><circle cx="114" cy="177" r="2.6" fill="'+L+'" opacity=".45"/>'
     +'<rect x="84" y="196" width="72" height="12" rx="3" fill="'+L+'" stroke="'+I+'" stroke-width="4"/>'
     +'<rect x="90" y="120" width="60" height="16" rx="8" fill="'+L+'" stroke="'+I+'" stroke-width="4"/>'
     +limb('M88 146Q62 158 54 186',24)+'<circle cx="53" cy="192" r="13" fill="'+LV+'" stroke="'+I+'" stroke-width="4"/>'
     +limb('M156 146Q184 164 206 156',24)
     +'<g transform="rotate(14 206 152)"><rect x="194" y="134" width="46" height="28" rx="8" fill="'+LV+'" stroke="'+I+'" stroke-width="3"/><rect x="200" y="140" width="20" height="8" rx="3" fill="'+L+'"/><rect x="235" y="138" width="9" height="20" rx="3" fill="'+L+'" stroke="'+I+'" stroke-width="2"/><circle cx="208" cy="163" r="13" fill="'+LV+'" stroke="'+I+'" stroke-width="4"/></g>'
     +helmet.replace('<circle cx="120" cy="11"','<path d="M120 28V16" stroke="'+W+'" stroke-width="3"/><circle cx="120" cy="11"').replace('<path d="M120 30V14" stroke="'+I+'" stroke-width="5"','<path d="M120 30V14" stroke="'+I+'" stroke-width="9"')+'</g></svg>';
  }
  var tail='';
  if(box==='none'){tail='';}
  else if(box!==false){
    var bars='';[[281,2],[285,3],[290,1.6],[294,2.6],[299,1.6]].forEach(function(b){bars+='<rect x="'+b[0]+'" y="180" width="'+b[1]+'" height="12" fill="'+I+'"/>';});
    tail='<path d="M241 172L276 152V194Z" fill="'+L+'" opacity=".45"/>'
     +'<rect x="276" y="150" width="30" height="48" rx="3" fill="'+W+'" stroke="'+I+'" stroke-width="4"/><rect x="276" y="162" width="30" height="7" fill="'+L+'" stroke="'+I+'" stroke-width="2"/><rect x="279" y="176" width="24" height="18" fill="#fff"/>'+bars;
  }else{
    tail='<path d="M241 172L312 142V202Z" fill="'+L+'" opacity=".5"/><path d="M241 172H312" stroke="'+I+'" stroke-width="2"/>';
  }
  return '<svg class="astro" viewBox="0 0 312 290" role="img" aria-label="Mascote astronauta lendo um código de barras" xmlns="http://www.w3.org/2000/svg">'
   +'<g class="fl">'
   +'<rect x="40" y="124" width="46" height="84" rx="14" fill="'+L+'" stroke="'+I+'" stroke-width="5"/><path d="M52 144h22M52 158h22M52 172h22" stroke="'+I+'" stroke-width="4" stroke-linecap="round"/>'
   +limb('M106 214L98 254',26)+limb('M138 214L148 250',26)
   +'<rect x="80" y="248" width="36" height="22" rx="9" fill="'+I+'"/><rect x="80" y="256" width="36" height="5" fill="'+L+'"/>'
   +'<rect x="131" y="244" width="36" height="22" rx="9" fill="'+I+'" transform="rotate(14 149 255)"/><rect x="131" y="252" width="36" height="5" fill="'+L+'" transform="rotate(14 149 255)"/>'
   +'<rect x="76" y="116" width="88" height="106" rx="32" fill="'+W+'" stroke="'+I+'" stroke-width="5"/>'
   +'<path d="M150 124Q161 168 150 214L158 214Q171 168 156 124Z" fill="'+SH+'"/>'
   +'<rect x="94" y="140" width="52" height="44" rx="9" fill="'+I+'"/>'
   +'<path d="M101 148v20M106 148v20M111 148v20M117 148v20M122 148v20M128 148v20M134 148v20M139 148v20" stroke="'+L+'" stroke-width="2" stroke-linecap="round"/><path d="M103.5 148v20M114 148v20M125 148v20M136.5 148v20" stroke="'+L+'" stroke-width="3.2" stroke-linecap="round"/>'
   +'<circle cx="104" cy="177" r="2.6" fill="'+L+'"/><circle cx="114" cy="177" r="2.6" fill="'+L+'" opacity=".45"/>'
   +'<rect x="84" y="196" width="72" height="12" rx="3" fill="'+L+'" stroke="'+I+'" stroke-width="4"/>'
   +'<rect x="90" y="120" width="60" height="16" rx="8" fill="'+L+'" stroke="'+I+'" stroke-width="4"/>'
   +limb('M86 144Q54 150 48 118',24)+'<circle cx="47" cy="111" r="14" fill="'+I+'"/>'
   +limb('M158 144Q190 140 201 176',24)
   +'<rect x="190" y="158" width="46" height="28" rx="8" fill="'+DK+'" stroke="'+I+'" stroke-width="3"/><rect x="196" y="164" width="20" height="8" rx="3" fill="'+L+'"/>'
   +'<rect x="231" y="162" width="9" height="20" rx="3" fill="'+L+'" stroke="'+I+'" stroke-width="2"/>'
   +'<circle cx="205" cy="186" r="13.5" fill="'+I+'"/>'
   +helmet
   +'</g>'+tail+'</svg>';
}
function vazio(msg){return '<div class="card"><div class="void">'+astro('sleepy','head')+'<p>'+msg+'</p></div></div>';}
var RM={ok:'happy',bad:'bad',warn:'warn'};
function rmHTML(tone){return '<span class="rm" aria-hidden="true">'+astro(RM[tone]||'normal','head')+'</span>';}

/* ---------- Telas ---------- */
var ICON={
  pv:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  cli:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17c.4-1.8 1.8-2.8 3.5-2.8s3.1 1 3.5 2.8M15 10h3M15 14h3"/>',
  cat:'<path d="M12 3l4 2.3v4.5L12 12 8 9.8V5.3z"/><path d="M7.5 12l4 2.3v4.5l-4 2.2-4-2.2v-4.5zM16.5 12l4 2.3v4.5l-4 2.2-4-2.2v-4.5z"/>',
  caixa:'<path d="M3 9l9-5 9 5M4 20h16M6 10v7M10 10v7M14 10v7M18 10v7"/>',
  rel:'<path d="M4 4v16h16"/><path d="M8 15l3-4 3 2 5-7"/>',
  hoje:'<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  mais:'<path d="M4 7h16M4 12h16M4 17h16"/>',
  conta:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  painel:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  compras:'<path d="M3 4h2.5l2.2 11h10.8l2-8H7"/><circle cx="9.5" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
  fin:'<path d="M12 3v18M16.5 7.5c-.8-1.4-2.5-2.3-4.5-2.3-2.6 0-4.5 1.4-4.5 3.4 0 4.6 9.3 2.4 9.3 7 0 2-2 3.5-4.8 3.5-2.2 0-4-1-4.8-2.6"/>',
  dev:'<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  est:'<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/>',
  vendas:'<path d="M5 20v-6M11 20V6M17 20v-10M3 20h18"/>',
  bip:'<path d="M4 5v14M7 5v14M11 5v14M14 5v14M18 5v14M20.5 5v14"/>',
  gaiolas:'<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
  etq:'<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><path d="M7.5 7.5h.01"/>',
  pedidos:'<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  fechar:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12.5l3 3L16.5 9"/>',
  hist:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  int:'<path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0V7zM12 16v5"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20c0-2.6-1.6-4.6-4-5.5"/>'
};
var NAV=[['Início',[['hoje','Hoje'],['painel','Painel'],['int','Integrações']]],['Vendas',[['pv','Pedidos de venda'],['vendas','Vendas e balcão'],['cli','Clientes']]],['Expedição',[['bip','Bipagem'],['pedidos','Pacotes'],['etq','Etiquetas'],['gaiolas','Gaiolas'],['fechar','Fechamento'],['hist','Histórico'],['dev','Devoluções']]],['Produtos',[['est','Estoque'],['cat','Kits e preços'],['compras','Compras']]],['Dinheiro',[['fin','Financeiro'],['caixa','Caixas e bancos'],['rel','Relatórios']]],['Sistema',[['users','Usuários']]]];
function head(t,d,right){return '<div class="ph"><h1 class="disp">'+t+'</h1>'+(right||'')+'</div>';}
function subs(view,items){
  var cur=ui.sub[view]||items[0][0];
  return '<div class="subtabs" role="tablist">'+items.map(function(i){return '<button role="tab" aria-selected="'+(cur===i[0])+'" data-act="sub" data-view="'+view+'" data-id="'+i[0]+'">'+i[1]+'</button>';}).join('')+'</div>';
}
function cur(view,def){return ui.sub[view]||def;}

/* Horário limite: minutos que faltam para a coleta de hoje. */
function corte(c){var h=S.cortes[c];if(!/^\d{2}:\d{2}$/.test(h||''))return null;var p=h.split(':'),d=new Date();return Math.floor((new Date(d.getFullYear(),d.getMonth(),d.getDate(),+p[0],+p[1])-d)/60000);}
function txtCorte(m){if(m==null)return '';if(m<0)return 'passou do horário';return 'faltam '+(m>=60?Math.floor(m/60)+' h ':'')+(m%60)+' min';}
function clsCorte(m,falta){return !falta||m==null?'':m<0?'zero':m<=60?'low':'';}
function atrasados(){var h=startOfDay(Date.now());return ativos().filter(function(o){return o.etapa<2&&o.ti&&o.ti<h;});}
/* Primeiros passos: ficam no Hoje até a loja estar pronta ou a pessoa esconder neste aparelho. */
var guiaK='skannio.guia',guiaPediu=false;
function passos(){
  return [{ok:S.products.length,t:'Cadastre os produtos',d:'Com código de barras, preço e saldo. Assim a conferência baixa o estoque sozinha.',b:'Cadastrar produto',v:'est',s:'n'},
    {ok:Object.keys(S.connLog||{}).some(function(k){return k!=='csv';}),t:'Ligue seus canais de venda',d:'Mercado Livre, Shopee, Magalu, loja virtual ou seu ERP.',b:'Ver integrações',v:'int',s:'c'},
    {ok:S.orders.length||S.history.length,t:'Importe os pedidos do dia',d:'Cole ou carregue a planilha do seu ERP.',b:'Importar pedidos',v:'pedidos',s:'imp',p:1},
    {ok:users.length>1,t:'Crie os acessos da equipe',d:'Escritório imprime, galpão confere.',b:'Adicionar pessoa',v:'users',s:'n',eq:1}].filter(function(x){return allowed(x.v)&&(!x.eq||me.perfil==='admin');});
}
function passosHTML(){
  return '<ol class="passos">'+passos().map(function(x){return '<li'+(x.ok?' class="ok"':'')+'><div><h2>'+x.t+(x.ok?' <span class="st s2">Feito</span>':'')+'</h2>'+(x.ok?'':'<p class="hint">'+x.d+'</p>')+'</div>'+(x.ok?'':'<button class="btn'+(x.p?' pri':'')+'" data-act="ir" data-v="'+x.v+'" data-s="'+x.s+'">'+x.b+'</button>')+'</li>';}).join('')+'</ol>';
}
function guiaHTML(){
  var off=false;try{off=!!localStorage.getItem(guiaK);}catch(e){}
  if(S.sample||off||me.perfil!=='admin')return '';
  if(NV&&!equipe){if(!guiaPediu){guiaPediu=true;equipeCarrega();}return '';}
  var l=passos(),n=l.filter(function(x){return x.ok;}).length;if(n===l.length)return '';
  return '<section class="guia" aria-label="Primeiros passos"><div class="guia-t"><h2 class="ct">Primeiros passos: '+n+' de '+l.length+'</h2><button class="lk" data-act="guia-x">Esconder</button></div>'+passosHTML()+'</section>';
}
function viewHoje(){
  var c=counts(),gs=groups().map(function(g){g.m=corte(g.coleta);return g;}).sort(function(a,b){
    function k(g){return (g.conf===g.total?1e6:0)+(g.m==null?1e5:g.m);}return k(a)-k(b);});
  if(!S.orders.length&&!S.products.length&&!S.history.length)
    return head('Comece por aqui')+passosHTML(true);
  var av=[],at=atrasados().length,ef=eoFalta().length,an=S.returns.filter(function(r){return r.status==='Em análise';}).length,low=S.products.filter(function(p){return !p.kit&&p.saldo<=p.minimo;}).length,ca=ativos().filter(function(o){return o.etapa===1;}).length;
  function add(n,t,cls,v,s,f){if(n&&allowed(v))av.push('<li><button data-act="ir" data-v="'+v+'" data-s="'+(s||'')+'" data-f="'+(f||'')+'"><b class="'+cls+'">'+n+'</b><span>'+t+'</span><i aria-hidden="true">›</i></button></li>');}
  add(at,at===1?'pedido de outro dia ainda não saiu':'pedidos de outros dias ainda não saíram','zero','pedidos','l','atr');
  add(ef,ef===1?'etiqueta de envio impressa sem conferência':'etiquetas de envio impressas sem conferência','low','fechar','r');
  add(ca,ca===1?'pacote impresso esperando o galpão':'pacotes impressos esperando o galpão','','pedidos','l','1');
  var se=(S.cxSep||[]).filter(function(i){var o=orderById(i);return o&&o.canc;}).length;add(se,se===1?'pacote conferido foi cancelado no canal: separe antes da coleta':'pacotes conferidos foram cancelados no canal: separe antes da coleta','zero','pedidos','l','x');
  add(c.t-c.imp,c.t-c.imp===1?'pedido sem etiqueta impressa':'pedidos sem etiqueta impressa','','etq','of');
  var pe=S.pvendas.filter(function(o){return o.st==='aprovado'&&!o.exp;}).length;add(pe,pe===1?'pedido de venda aprovado para enviar':'pedidos de venda aprovados para enviar','','pv','p','aprovado');
  add(an,an===1?'devolução espera uma decisão':'devoluções esperam uma decisão','','dev','f','Em análise');
  var amanha=startOfDay(Date.now())+DAY,cv=S.contas.filter(contaAtrasada),pv=cv.filter(function(c){return c.tipo==='pagar';}),rv=cv.length-pv.length,ch=S.contas.filter(function(c){return !c.pago&&c.tipo==='pagar'&&!contaAtrasada(c)&&c.venc<amanha;});
  function soma(l){return brl(l.reduce(function(a,c){return a+ctRest(c);},0));}
  add(pv.length,(pv.length===1?'conta a pagar vencida, ':'contas a pagar vencidas, ')+soma(pv),'zero','fin','c','vencidas');
  add(ch.length,(ch.length===1?'conta vence hoje, ':'contas vencem hoje, ')+soma(ch),'low','fin','c','abertas');
  add(rv,rv===1?'recebimento em atraso':'recebimentos em atraso','low','fin','c','vencidas');
  add(low,low===1?'produto no estoque mínimo':'produtos no estoque mínimo','low','est','s','low');
  var sv=allowed('int')?IG.semVinculo().length:0;add(sv,sv===1?'produto dos canais sem vínculo com o estoque':'produtos dos canais sem vínculo com o estoque','low','int','v');
  var dBk=S.bk?Math.floor((Date.now()-S.bk)/864e5):null;
  if(!S.sample&&me.perfil==='admin'&&(dBk==null||dBk>=7))av.push('<li><button data-act="ir" data-v="int" data-s="d"><b class="low">!</b><span>'+(dBk==null?'Nenhuma cópia de segurança baixada':'Última cópia de segurança há '+dBk+' dias')+'</span><i aria-hidden="true">›</i></button></li>');
  var px=gs.filter(function(g){return g.conf<g.total&&g.m!=null;})[0],h=salesSince(1),ini=startOfDay(Date.now()),on=S.sales.filter(function(s){return s.ts>=ini-864e5&&s.ts<ini;});
  return head('Hoje','',c.falta?'<button class="btn pri" data-act="nav" data-v="bip">Continuar bipagem</button>':'')
   +guiaHTML()+'<div class="hj"><section class="card lbl"><div class="cell"><p class="falta">'+(c.t?(c.falta?'<b>'+c.falta+'</b> '+(c.falta===1?'pacote falta':'pacotes faltam')+' conferir':'<span class="mk">Tudo conferido</span>'):'Nenhum pedido hoje')+'</p>'
   +(px?(px.m<0?'<p>A coleta <b>'+esc(px.coleta)+'</b> era às '+esc(S.cortes[px.coleta])+' e ainda '+(px.total-px.conf===1?'falta 1 pacote':'faltam '+(px.total-px.conf)+' pacotes')+'.</p>':'<p>Próxima coleta: <b>'+esc(px.coleta)+'</b> às '+esc(S.cortes[px.coleta])+', '+txtCorte(px.m)+'.</p>'):c.t?'<p class="hint">'+c.conf+' de '+c.t+' conferidos.</p>':'<p class="hint">Importe a planilha para começar o dia.</p>')+meter(ativos())+'</div>'
   +gs.map(function(g){var f=g.total-g.conf;return '<div class="cell colh"><div><b>'+esc(g.coleta)+'</b><span class="hint">'+(S.cortes[g.coleta]?'Coleta às '+esc(S.cortes[g.coleta]):me.perfil==='admin'?'<button class="lk" data-act="ir" data-v="gaiolas" data-s="g" aria-label="Definir horário da coleta '+esc(g.coleta)+'">Definir horário</button>':'Sem horário definido')+'</span></div>'+bar(g.conf,g.total)+'<span class="nn"><b>'+g.conf+'</b> de '+g.total+'</span>'+(f&&g.m!=null?'<span class="st '+clsCorte(g.m,f)+'">'+txtCorte(g.m)+'</span>':f?'<span class="st">Faltam '+f+'</span>':'<span class="st s2">Pronta</span>')+'</div>';}).join('')
   +(c.t?'':'<div class="cell"><button class="btn pri" data-act="ir" data-v="pedidos" data-s="imp" style="justify-self:start">Importar pedidos</button></div>')+'</section>'
   +'<div class="col"><section class="card"><h2 class="ct">Precisa de atenção</h2>'+(av.length?'<ul class="aten">'+av.join('')+'</ul>':'<p class="hint">Nada pendente agora.</p>')+'</section>'
   +(allowed('vendas')?'<section class="card"><h2 class="ct">Vendas de hoje</h2><p class="total">'+brl(sumV(h))+'</p><p class="hint">'+h.length+(h.length===1?' venda':' vendas')+'. Ontem, o dia todo: '+brl(sumV(on))+'.</p></section>':'')+'</div></div>';
}
/* ---------- Painel lateral ---------- */
function abrePainel(t,html){var p=$('#painel');p.innerHTML='<div class="ptop"><h2 id="painelT">'+t+'</h2><button class="btn sm" data-act="painel-x">Fechar</button></div><div class="pbody">'+html+'</div>';if(!p.open)p.showModal();p.scrollTop=0;}
function fechaPainel(){var p=$('#painel');if(p&&p.open)p.close();}
function painelMais(){
  abrePainel('Menu','<div class="mais">'+NAV.map(function(g){var l=g[1].filter(function(i){return allowed(i[0]);});return l.length?'<h3>'+g[0]+'</h3>'+l.map(function(i){return '<button data-act="nav" data-v="'+i[0]+'"'+(ui.view===i[0]?' aria-current="page"':'')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+ICON[i[0]]+'</svg>'+i[1]+'</button>';}).join(''):'';}).join('')
   +'<h3>Você</h3><button data-act="nav" data-v="conta"><svg viewBox="0 0 24 24" aria-hidden="true">'+ICON.conta+'</svg>Minha conta</button></div><div class="acts" style="margin-top:14px">'+(me.perfil!=='escritorio'&&!parada()?'<button class="btn" data-act="tv">Painel de TV</button>':'')+'<button class="btn" data-act="sound">'+(S.sound?'Desligar som':'Ligar som')+'</button><button class="btn" data-act="logout">Sair</button></div>');
}
function painelPedido(id){
  var o=orderById(id);if(!o)return;
  var aberto=S.orders.indexOf(o)>=0,ed=aberto&&me.perfil!=='galpao',L=[];
  function ev(ts,t,q){if(ts)L.push({ts:ts,t:t,q:q});}
  ev(o.ti,'Importado');ev(o.etq,'Etiqueta interna impressa');if(o.eo&&o.eo.st==='impressa')ev(o.eo.ts,'Etiqueta de envio impressa'+(o.eo.n>1?' ('+o.eo.n+'×)':''),o.eo.by);
  if(o.sepTs)ev(o.sepTs,'Separação ('+Math.min(o.sep||0,oQtd(o))+' de '+oQtd(o)+')',o.sepBy);if(o.saida)ev(o.saida.em,'Coletado',o.saida.por);
  ev(o.t1,'Etapa 1, impressão',o.op1);ev(o.t2,'Etapa 2, conferido',o.op2);ev(o.canc,'Cancelado',o.cancBy);
  var h=S.history.filter(function(x){return x.orders.indexOf(o)>=0;})[0];if(h)ev(h.closedAt,'Saiu no romaneio de '+fmtDate(h.date),h.operador);
  var dv=S.returns.filter(function(r){return r.pedido===o.id;});dv.forEach(function(r){ev(r.ts,'Devolução: '+r.motivo,r.op);});
  L.sort(function(a,b){return a.ts-b.ts;});
  abrePainel('Pedido '+esc(o.id),'<p>'+(o.canc?'<span class="st zero">Cancelado</span>':'<span class="st s'+o.etapa+'">'+stLabel(o.etapa)+'</span>')+' '+esc(o.canal)+', gaiola '+esc(o.coleta)+'</p><p class="mono cod">'+esc(o.codigo)+'</p>'+(o.rastreio?'<p>Rastreio <span class="mono">'+esc(o.rastreio)+'</span> '+cxRasSelo(o)+'</p>':'')+(o.vendas?'<p class="hint">Junta as vendas '+esc(o.vendas)+'.</p>':'')
   +'<h3>Produtos</h3><ul class="pitens">'+itens(o).map(function(i){return '<li><b>'+i.qtd+'×</b><span>'+esc(i.nome)+(i.sku?'<br><span class="hint mono">'+esc(i.sku)+'</span>':'')+'</span></li>';}).join('')+'</ul>'
   +'<h3>Linha do tempo</h3>'+(L.length?'<ol class="linha">'+L.map(function(e){return '<li><span class="hint">'+fmtDT(e.ts)+'</span><span>'+esc(e.t)+(e.q?'<br><span class="hint">'+esc(e.q)+'</span>':'')+'</span></li>';}).join('')+'</ol>':'<p class="hint">Nenhum registro ainda.</p>')
   +dv.filter(function(r){return r.fotos&&r.fotos.length;}).map(function(r){return '<button class="btn sm" data-act="foto-ver" data-id="'+esc(r.id)+'">Fotos da devolução ('+r.fotos.length+')</button>';}).join('')
   +(ed?'<div class="acts pacts">'+(o.canc?'<button class="btn" data-act="ped-reat" data-id="'+esc(o.id)+'">Reativar pedido</button>':(o.etapa?'<button class="btn" data-act="ped-volta" data-id="'+esc(o.id)+'">Voltar para '+stLabel(o.etapa-1)+'</button>':'')+(ui.confirm==='canc'?'<span>Cancelar este pedido?'+(o.etapa===2?' O estoque volta.':'')+'</span><button class="btn bad" data-act="ped-canc-do" data-id="'+esc(o.id)+'">Cancelar pedido</button>':'<button class="btn" data-act="ped-canc" data-id="'+esc(o.id)+'">Cancelar pedido</button>'))+'</div>':''));
}
function painelProduto(sku){
  var p=prodBySku(sku);if(!p)return;
  var adm=me.perfil==='admin';
  function f(n,id,v,x){return '<label class="field"><span>'+n+'</span><input id="'+id+'" type="text" value="'+esc(v)+'" '+(x||'')+'></label>';}
  function m(v){return Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});}
  abrePainel(esc(p.nome),'<p class="mono hint">'+esc(p.sku)+'</p>'+(p.kit?'<p>Kit com '+p.kit.map(function(c){var x=prodBySku(c.sku);return c.qtd+'× '+esc(x?x.nome:c.sku);}).join(', ')+'. Dá para montar '+p.saldo+' com o estoque atual.</p>':'<form data-form="conta-est" data-id="'+esc(p.sku)+'"><h3>Contagem</h3><p class="hint">Saldo no sistema: '+p.saldo+'. Digite o que você contou.</p>'+f('Quantidade contada','pc_q','','inputmode="numeric"')+f('Motivo (opcional)','pc_m','','maxlength="40"')+'<div id="pc_err" class="err" hidden></div><button class="btn'+(adm?'':' pri')+'" type="submit">Ajustar saldo</button></form>')
   +(adm?'<form data-form="edit-prod" data-id="'+esc(p.sku)+'"><h3>Cadastro</h3>'+f('Nome','pe_nome',p.nome,'maxlength="80"')+f('Código de barras (EAN)','pe_ean',p.ean,'inputmode="numeric" maxlength="14"')+f('Preço de venda (R$)','pe_preco',m(p.preco),'inputmode="decimal"')+f('Custo (R$)','pe_custo',m(p.custo),'inputmode="decimal"')+f('Estoque mínimo','pe_min',p.minimo,'inputmode="numeric"')+GS.nota.camposProd(p)+'<div id="pe_err" class="err" hidden></div><button class="btn pri" type="submit">Salvar cadastro</button></form>':''));
}
function viewBip(){
  var st=stage(),locked=me.perfil!=='admin';
  var seg='<div class="seg" role="group" aria-label="Etapa da expedição">'
   +'<button data-act="stage" data-v="1" class="'+(st===1?'on':'')+'" aria-pressed="'+(st===1)+'"'+(locked&&st!==1?' disabled':'')+'><b>Etapa 1</b><span>Impressão no escritório</span></button>'
   +'<button data-act="stage" data-v="2" class="'+(st===2?'on':'')+'" aria-pressed="'+(st===2)+'"'+(locked&&st!==2?' disabled':'')+'><b>Etapa 2</b><span>Conferência no galpão</span></button></div>';
  return head('Bipagem','','<div class="acts">'+'<button class="btn" data-act="foco" aria-pressed="'+!!S.foco+'">'+(S.foco?'Sair da tela cheia':'Tela cheia')+'</button></div>')
   +'<div class="bip"><div class="col"><section class="card lbl"><div class="cell">'+seg
   +(locked?'<p class="hint">Seu perfil bipa só a etapa '+st+'.</p>':'')
   +'<form id="scanForm" autocomplete="off" class="scan"><label class="field"><span>Código do pacote</span><input id="scanIn" data-scan type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Bipe a etiqueta"></label></form></div>'
   +'<div id="res" class="res idle" aria-live="assertive"></div></section>'
   +'<div class="acts" id="bipacts"></div>'
   +(me.perfil==='admin'?'<label class="interest"><input type="checkbox" data-act="confitens"'+(S.confItens?' checked':'')+'> Bipar também cada produto na etapa 2</label>':'')
   +(S.sample?'<div class="try">Testar sem leitor: <button class="btn sm" data-act="sim-next">Próximo pedido</button><button class="btn sm" data-act="sim-bad">Código errado</button></div>':'')+'</div>'
   +'<aside class="card"><div id="stats"></div><h3 class="sub" style="margin-top:8px">Últimas bipagens</h3><ol class="recent" id="recent"></ol></aside></div>';
}
function viewGaiolas(){
  var s=cur('gaiolas','g'),gs=groups(),body;
  if(s==='g'){
    body=gs.length?'<div class="grid">'+gs.map(function(g){
      var pend=g.list.filter(function(o){return o.etapa<2;});
      return '<article class="card"><div><h3 class="disp">'+esc(g.coleta)+'</h3><p class="canais">'+Object.keys(g.canais).map(esc).join(', ')+'</p></div>'
       +'<p class="cnt"><b>'+g.conf+'</b>de '+g.total+'</p>'+meter(g.list)
       +(me.perfil==='admin'?'<label class="hcorte"><span>Coleta às</span><input type="time" data-corte="'+esc(g.coleta)+'" value="'+esc(S.cortes[g.coleta]||'')+'"></label>':S.cortes[g.coleta]?'<p>Coleta às '+esc(S.cortes[g.coleta])+'</p>':'')
       +'<p class="hint">'+(pend.length?'Faltam '+pend.length+' para fechar.':g.list.every(function(o){return o.saida;})?'<span class="mk">Saiu com a coleta.</span>':'<span class="mk">Completa.</span> Pronta para a coleta.')+'</p>'+colInfo(g.list)+colBtn(g.coleta,g.list)+(pend.filter(function(o){return !o.saida;}).length?'<div class="acts"><button class="btn sm" data-act="lote-g" data-g="'+esc(g.coleta)+'">Imprimir etiquetas da gaiola ('+pend.length+')</button></div>':'')
       +(pend.length?'<details><summary>Ver os '+pend.length+' que faltam</summary><ul class="pl">'+pend.slice(0,15).map(function(o){return '<li><b>'+esc(o.id)+'</b> <span class="mono">'+esc(o.codigo)+'</span> <span class="hint">'+(o.etapa?'impresso':'sem etiqueta')+'</span></li>';}).join('')+(pend.length>15?'<li class="hint">e mais '+(pend.length-15)+'</li>':'')+'</ul></details>':'')
       +'</article>';
    }).join('')+'</div>':vazio('Sem pedidos no dia. Importe uma planilha na aba Pedidos.');
  }else if(s==='sep'){body=sepBody();
  }else{
    body='<div class="card formcard"><h3 class="disp">Recados do painel de TV</h3><p class="hint">Aparecem um de cada vez no rodapé do painel.</p>'
     +'<form class="addrow" id="msgForm"><input id="msgIn" type="text" placeholder="Ex.: Coleta Shopee às 16h30" aria-label="Novo recado"><button class="btn pri" type="submit">Adicionar</button></form>'
     +'<div class="msgs" style="margin-top:0">'+(S.messages.length?S.messages.map(function(m,i){return '<div class="m"><span>'+esc(m)+'</span><button class="btn sm" data-act="msg-del" data-i="'+i+'">Remover</button></div>';}).join(''):'<p class="hint">Sem recados. O painel mostra só a contagem.</p>')+'</div></div>';
  }
  return head('Gaiolas','Uma gaiola por marketplace ou coleta, com a contagem em tempo real.','')+subs('gaiolas',[['g','Gaiolas'],['sep','Separação'],['r','Recados da TV']])+body;
}
function stLabel(e){return e===2?'Conferido':e===1?'Impresso':'Pendente';}
function cntPed(n){var l=ui.lim||150;return n+(n===1?' pedido':' pedidos')+(n>l?' (mostrando '+l+')':'');}
function rowsHTML(){
  var q=ui.q.trim().toLowerCase();
  var ini=startOfDay(Date.now()),list=S.orders.filter(function(o){return (ui.st==='x'?!!o.canc:!o.canc)&&(!ui.st||ui.st==='x'||(ui.st==='atr'?o.etapa<2&&o.ti&&o.ti<ini:String(o.etapa)===ui.st))&&(!q||(o.id+' '+o.codigo+' '+o.produto+' '+o.canal+' '+o.coleta+' '+(o.rastreio||'')+' '+(o.vendas||'')).toLowerCase().indexOf(q)>=0);});
  var k=ui.ord||'';if(k)list.sort(function(a,b){var x=k==='etapa'?a.etapa-b.etapa:String(a[k]).localeCompare(String(b[k]),'pt-BR',{numeric:true});return x;});
  var total=list.length;list=list.slice(0,ui.lim||150);
  var html=list.map(function(o){return '<tr><td><button class="lk mono" data-act="ped" data-id="'+esc(o.id)+'">'+esc(o.id)+'</button></td><td>'+esc(o.canal)+'</td><td>'+esc(o.produto)+'</td><td class="m">'+esc(o.codigo)+'</td><td>'+esc(o.coleta)+'</td><td>'+rastCell(o)+'</td><td>'+(o.canc?'<span class="st zero">Cancelado</span>':'<span class="st s'+o.etapa+'">'+(o.saida?'Coletado':stLabel(o.etapa))+'</span>'+oSepTag(o))+'</td></tr>';}).join('');
  return {html:html||'<tr><td colspan="7" class="empty">Nenhum pedido encontrado.</td></tr>',total:total};
}
var MODELO='pedido;canal;produto;codigo;coleta;qtd;rastreio;sku\nP9001;Shopee;Vaso de cerâmica 25 cm;BR123456789012;Shopee Xpress;2;;DC-001\nP9001;Shopee;Manta de tricô cinza;BR123456789012;Shopee Xpress;1;;DC-003\nP9002;Mercado Livre;Quadro decorativo 40x60;41234567890;ML Flex;2;;\nP9003;Amazon;Manta de tricô cinza;TBA123456789012;Amazon DBA;1;BR987654321BR;';
function viewPedidos(){
  var s=cur('pedidos','l'),body;
  if(s==='l'){
    var r=rowsHTML();
    body='<div class="tools"><input id="q" type="search" placeholder="Buscar por pedido, código, produto ou gaiola" value="'+esc(ui.q)+'" aria-label="Buscar pedidos"><select id="stf" aria-label="Filtrar por status"><option value="">Todos os status</option><option value="0"'+(ui.st==='0'?' selected':'')+'>Pendente</option><option value="1"'+(ui.st==='1'?' selected':'')+'>Impresso</option><option value="2"'+(ui.st==='2'?' selected':'')+'>Conferido</option><option value="atr"'+(ui.st==='atr'?' selected':'')+'>De outros dias</option><option value="x"'+(ui.st==='x'?' selected':'')+'>Cancelado</option></select><select id="ord" aria-label="Ordenar">'+opts([['','Ordem de chegada'],['etapa','Pendentes primeiro'],['coleta','Por gaiola'],['canal','Por canal'],['id','Por número']],ui.ord||'')+'</select></div>'
     +'<p class="hint" id="cnt" style="margin-bottom:8px">'+cntPed(r.total)+'</p>'
     +'<div class="tbl-wrap peds"><table><thead><tr><th>Pedido</th><th>Canal</th><th>Produto</th><th>Código</th><th>Gaiola</th><th>Rastreio</th><th>Status</th></tr></thead><tbody id="tbody">'+r.html+'</tbody></table></div>'+(r.total>(ui.lim||150)?'<button class="btn" data-act="ped-mais" style="margin-top:12px">Mostrar mais 150</button>':'');
  }else{
    body='<div class="card formcard"><h3 class="disp">Importar de planilha</h3>'
     +'<label class="field" style="max-width:360px"><span>De onde vem a planilha</span><select id="impSrc">'+opts(Object.keys(IMP_ORIG).map(function(k){return [k,IMP_ORIG[k].nome];}),ui.impSrc||'csv')+'</select></label>'
     +'<p class="hint">Carregue a planilha exportada do seu ERP ou marketplace (Excel .xlsx ou CSV), ou cole as linhas. Se a planilha tiver cabeçalho, o app reconhece as colunas sozinho. Pedido com vários produtos ocupa uma linha por produto. Sem cabeçalho, use a ordem pedido, canal, produto, código, coleta, quantidade, rastreio e SKU.</p>'
     +'<textarea class="csv" id="csv" aria-label="Pedidos em CSV" placeholder="pedido;canal;produto;codigo;coleta">'+esc(ui.impText||'')+'</textarea>'
     +'<div class="acts"><button class="btn pri" data-act="imp-do">Conferir antes de importar</button><button class="btn" data-act="imp-model">Usar modelo</button><label class="btn" for="csvFile" style="cursor:pointer">Carregar arquivo (.xlsx ou .csv)</label><input id="csvFile" type="file" accept=".csv,.txt,.tsv,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></div></div>'+impMapHTML()+impPrevHTML()+impUndoHTML();
  }
  return head('Pacotes','Cada linha é um pacote. O app só aceita bipar o que está nesta lista.')+subs('pedidos',[['l','Lista'],['imp','Importar']])+body;
}
/* Planilha: respeita aspas e quebras de linha dentro delas. */
function csvLinhas(t,sep){
  var out=[],row=[],c='',q=false,i,ch;
  for(i=0;i<t.length;i++){
    ch=t.charAt(i);
    if(q){if(ch==='"'){if(t.charAt(i+1)==='"'){c+='"';i++;}else q=false;}else c+=ch;}
    else if(ch==='"'&&!c.trim()){q=true;c='';}
    else if(ch===sep){row.push(c.trim());c='';}
    else if(ch==='\n'){row.push(c.trim());out.push(row);row=[];c='';}
    else if(ch!=='\r')c+=ch;
  }
  row.push(c.trim());out.push(row);
  return out.filter(function(r){return r.some(Boolean);});
}
function groupByColeta(orders){var m={},keys=[];orders.forEach(function(o){if(!m[o.coleta]){m[o.coleta]=[];keys.push(o.coleta);}m[o.coleta].push(o);});return {m:m,keys:keys};}
var ROM_CSS='.rp{font:11pt/1.35 "Atkinson Hyperlegible Next",Arial,sans-serif;color:#000}.rp section{break-after:page}.rp section:last-child{break-after:auto}.rp h1{font-size:20pt;margin:0}.rp p{margin:2mm 0 5mm}.rp table{width:100%;min-width:0;border-collapse:collapse;font-size:10pt}.rp th,.rp td{border:0;border-bottom:.2mm solid #777;padding:1.6mm 1mm;text-align:left;color:#000}.rp thead{display:table-header-group}.rp tr{break-inside:avoid}.rp .ass{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8mm;margin-top:16mm;break-inside:avoid}.rp .ass div{border-top:.3mm solid #000;padding-top:1.5mm;position:relative}.rp .ass img{position:absolute;bottom:100%;left:0;height:15mm;max-width:100%}';
function romPrint(date,orders,ass){
  var g=groupByColeta(orders);
  $('#printArea').innerHTML='<style>'+ROM_CSS+'</style><div class="rp">'+g.keys.map(function(k){var a=(ass||{})[k];return '<section><h1>'+esc(k)+'</h1><p>Romaneio de '+fmtDate(date)+(S.loja?', '+esc(S.loja):'')+'. <b>'+g.m[k].length+(g.m[k].length===1?' pacote':' pacotes')+'</b></p><table><thead><tr><th>#</th><th>Pedido</th><th>Código</th><th>Produtos</th><th>Rastreio</th></tr></thead><tbody>'+g.m[k].map(function(o,i){return '<tr><td>'+(i+1)+'</td><td>'+esc(o.id)+'</td><td>'+esc(o.codigo)+'</td><td>'+esc(o.produto)+'</td><td>'+esc(o.rastreio||'')+'</td></tr>';}).join('')+'</tbody></table><div class="ass"><div>Motorista'+(a?': '+esc(a.nome):'')+'</div><div>'+(a?'<img src="'+esc(a.img)+'" alt="">':'')+'Assinatura</div><div>Hora da coleta'+(a?': '+fmtDT(a.ts):'')+'</div></div></section>';}).join('')+'</div>';
  $('#pageStyle').textContent='@page{size:A4;margin:14mm}';
  document.body.classList.add('prt-on');
  setTimeout(function(){try{window.print();}catch(e){document.body.classList.remove('prt-on');toast('A impressão está bloqueada neste navegador.');}},60);
}
function painelAss(col){
  var n=ativos().filter(function(o){return o.etapa===2&&o.coleta===col;}).length;
  abrePainel('Assinar '+esc(col),'<p>'+n+(n===1?' pacote conferido':' pacotes conferidos')+' nesta coleta.</p><form data-form="assina" data-id="'+esc(col)+'"><label class="field"><span>Nome do motorista</span><input id="as_n" type="text" maxlength="60" autocomplete="off"></label><div class="field"><span>Assinatura</span><canvas id="as_c" class="ascv" width="640" height="240" aria-label="Área para assinar com o dedo ou mouse"></canvas></div><div id="as_err" class="err" hidden></div><div class="acts"><button class="btn pri" type="submit">Salvar assinatura</button><button class="btn" type="button" data-act="as-limpa">Limpar</button></div></form>');
  var c=$('#as_c'),x=c.getContext('2d'),on=false;x.lineWidth=4;x.lineCap='round';x.lineJoin='round';x.strokeStyle='#000';ui.asn=0;
  function pt(e){var r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height];}
  c.onpointerdown=function(e){on=true;c.setPointerCapture(e.pointerId);var p=pt(e);x.beginPath();x.moveTo(p[0],p[1]);};
  c.onpointermove=function(e){if(!on)return;var p=pt(e);x.lineTo(p[0],p[1]);x.stroke();ui.asn++;};
  c.onpointerup=c.onpointercancel=function(){on=false;};
}
function romaneioHTML(date,orders,ass,assinar){
  if(!orders.length)return vazio('Nenhum pacote conferido ainda. O romaneio aparece aqui conforme você bipa na etapa 2.');
  var g=groupByColeta(orders);
  return g.keys.map(function(k){
    return '<article class="rom"><header><h4>'+esc(k)+'</h4><span>'+pacotes(g.m[k].length)+' em '+fmtDate(date)+'</span></header>'
     +'<div class="tbl-wrap"><table><thead><tr><th>Pedido</th><th>Código</th><th>Produto</th><th>Canal</th><th>Rastreio</th></tr></thead><tbody>'
     +g.m[k].map(function(o){return '<tr><td class="m">'+esc(o.id)+'</td><td class="m">'+esc(o.codigo)+'</td><td>'+esc(o.produto)+'</td><td>'+esc(o.canal)+'</td><td class="m">'+esc(o.rastreio||'')+'</td></tr>';}).join('')
     +'</tbody></table></div>'+colInfo(g.m[k])+(assinar?colBtn(k,g.m[k]):'')+signHTML((ass||{})[k],k,g.m[k].length,assinar)+'</article>';
  }).join('');
}
function signHTML(a,k,n,assinar){
  if(a)return '<div class="sign ok"><span><b>'+esc(a.nome)+'</b><br>Motorista</span><span><img src="'+esc(a.img)+'" alt="Assinatura de '+esc(a.nome)+'"><br>Assinatura</span><span><b>'+fmtDT(a.ts)+'</b><br>Hora da coleta</span></div>'+(assinar&&a.n!==n?'<div class="alert" style="margin:0 16px 14px">Assinado com '+a.n+' pacotes, agora são '+n+'. <button class="btn sm" data-act="as" data-id="'+esc(k)+'">Assinar de novo</button></div>':'');
  return assinar?'<div class="cellb"><button class="btn" data-act="as" data-id="'+esc(k)+'">Colher assinatura do motorista</button></div>':'<p class="hint cellb">Sem assinatura digital.</p>';
}
function romaneioText(date,orders){
  var g=groupByColeta(orders),out=['Romaneio de '+fmtDate(date)];
  g.keys.forEach(function(k){out.push('');out.push(k+' ('+g.m[k].length+' pacotes)');g.m[k].forEach(function(o){out.push(o.id+'\t'+o.codigo+'\t'+o.produto+(o.rastreio?'\tRastreio '+o.rastreio:''));});});
  return out.join('\n');
}
function viewFechar(){
  var s=cur('fechar','r'),c=counts(),done=ativos().filter(function(o){return o.etapa===2;}),body;
  var last=ui.lastClosed?S.history.filter(function(h){return h.id===ui.lastClosed;})[0]:null;
  if(s==='r'){
    body=(last?'<div class="okbox"><b>Dia fechado.</b> '+last.orders.length+' pacotes arquivados no histórico.'+(last.pendentes?' '+last.pendentes+' pedidos não conferidos seguem na fila.':'')+'</div>':'')
     +'<div class="cols"><div class="tile"><span class="sub">Pedidos</span><span class="n">'+c.t+'</span></div><div class="tile"><span class="sub">Conferidos</span><span class="n">'+c.conf+'</span></div><div class="tile"><span class="sub">Ainda faltam</span><span class="n">'+c.falta+'</span></div><div class="tile"><span class="sub">Gaiolas</span><span class="n">'+groups().length+'</span></div></div>'
     +'<h3 class="sec">Vendas do dia</h3>'+hojeHTML()
     +(c.falta&&c.t?'<div class="alert">'+c.falta+' pedidos não foram conferidos. Eles ficam na fila do próximo dia e não entram no romaneio.</div>':'')
     +(eoFalta().length?'<div class="alert">'+eoFalta().length+(eoFalta().length===1?' pedido tem':' pedidos têm')+' etiqueta de envio impressa e não foi conferido no galpão: '+esc(eoFalta().slice(0,12).map(function(o){return o.id;}).join(', '))+(eoFalta().length>12?' e mais '+(eoFalta().length-12):'')+'.</div>':'')
     +(ui.confirm==='close'
       ?'<div class="confirm"><span>Fechar o dia com <b>'+done.length+'</b> pacotes conferidos?</span><button class="btn pri" data-act="close-do">Confirmar fechamento</button><button class="btn" data-act="close-cancel">Cancelar</button></div>'
       :'<div class="acts"><button class="btn pri" data-act="close-ask"'+(done.length?'':' disabled')+'>Fechar o dia</button></div>');
  }else{
    body='<div class="acts" style="margin-bottom:14px"><button class="btn" data-act="copy-rom" data-key="today"'+(done.length?'':' disabled')+'>Copiar romaneio</button><button class="btn pri" data-act="rom-print" data-key="today"'+(done.length?'':' disabled')+'>Imprimir ou salvar PDF</button></div>'+romaneioHTML(todayISO(),done,S.ass,true);
  }
  return head('Fechamento do dia','Gera o romaneio por coleta para o motorista assinar e arquiva o dia no histórico.')+subs('fechar',[['r','Resumo'],['rom','Romaneio de hoje']])+body;
}
function viewHist(){
  var q=ui.q.trim().toLowerCase();
  var list=S.history.map(function(h){return '<div class="h'+(ui.histSel===h.id?' sel':'')+'"><span><b>'+fmtDate(h.date)+'</b><span class="d">'+h.orders.length+' pacotes'+(h.pendentes?', '+h.pendentes+' ficaram pendentes':'')+(h.orders.filter(function(o){return o.saida;}).length?', '+h.orders.filter(function(o){return o.saida;}).length+' coletados':'')+(h.autoLog&&h.autoLog.length?', '+h.autoLog.filter(function(x){return x.st==='ok';}).length+(h.autoLog.filter(function(x){return x.st==='ok';}).length===1?' impressão automática':' impressões automáticas'):'')+'. Fechado às '+fmtTime(h.closedAt).slice(0,5)+'.</span></span><button class="btn sm" data-act="hist-view" data-id="'+h.id+'">Ver romaneio</button></div>';}).join('');
  var found='';
  if(q){
    var hits=[];S.history.forEach(function(h){h.orders.forEach(function(o){if((o.id+' '+o.codigo).toLowerCase().indexOf(q)>=0)hits.push({h:h,o:o});});});
    found='<h3 class="sec">'+hits.length+(hits.length===1?' resultado':' resultados')+'</h3>'+(hits.length?'<div class="tbl-wrap"><table><thead><tr><th>Dia</th><th>Pedido</th><th>Código</th><th>Gaiola</th><th>Conferido às</th></tr></thead><tbody>'+hits.slice(0,100).map(function(x){return '<tr><td>'+fmtDate(x.h.date)+'</td><td><button class="lk mono" data-act="ped" data-id="'+esc(x.o.id)+'">'+esc(x.o.id)+'</button></td><td class="m">'+esc(x.o.codigo)+'</td><td>'+esc(x.o.coleta)+'</td><td class="m">'+(x.o.t2?fmtTime(x.o.t2):'')+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="empty">Nada encontrado nos dias fechados.</p>');
  }
  var sel=ui.histSel?S.history.filter(function(h){return h.id===ui.histSel;})[0]:null;
  return head('Histórico','',(S.audit&&S.audit.length?'<button class="btn" data-act="audit-csv">Exportar log de bipagens ('+S.audit.length+')</button>':''))
   +'<div class="tools"><input id="hq" type="search" placeholder="Buscar pedido ou código nos dias fechados" value="'+esc(ui.q)+'" aria-label="Buscar no histórico"></div>'
   +'<div class="hist">'+(list||vazio('Nenhum dia fechado ainda. Feche o dia na aba Fechamento para criar o primeiro registro.'))+'</div>'
   +found
   +(sel?'<h3 class="sec">Romaneio de '+fmtDate(sel.date)+'</h3><div class="acts" style="margin-bottom:12px"><button class="btn" data-act="copy-rom" data-key="'+sel.id+'">Copiar romaneio</button><button class="btn pri" data-act="rom-print" data-key="'+sel.id+'">Imprimir ou salvar PDF</button></div>'+romaneioHTML(sel.date,sel.orders,sel.ass):'');
}
function viewInt(){
  var s=cur('int','c'),body='';
  if(s==='n')body=NV?'<div class="card formcard"><h2 class="disp ct">'+esc(NV.lojaNome)+'</h2><p>Código da loja: <b class="mono">'+esc(NV.codigo)+'</b></p><p class="hint">Os dados ficam no servidor e aparecem em todos os aparelhos. Sem internet, a bipagem continua e sobe depois.</p><div class="acts"><button class="btn pri" data-act="nvsinc">Sincronizar agora</button><button class="btn" data-act="nav" data-v="users">Ver equipe</button></div>'
     +'<details class="ajuda"><summary>Apagar os dados da loja</summary><p>Apaga pedidos, produtos, vendas, devoluções, compras e contas em todos os aparelhos, sem volta. Os dias fechados ficam. Baixe uma cópia antes.</p><label class="field" style="margin:10px 0"><span>Digite APAGAR para confirmar</span><input id="zeraTxt" type="text" autocomplete="off"></label><button class="btn bad" data-act="nvzera">Apagar dados da loja</button></details></div>'
    :'<div class="card formcard"><h2 class="disp ct">Use em vários aparelhos</h2><p>Com a conta da loja, o que um aparelho bipa ou cadastra aparece nos outros em segundos, e cada pessoa entra com o próprio usuário. Sem internet, a bipagem continua e sobe depois.</p><p class="hint">Você pode levar os dados deste aparelho para a conta.</p>'+(sb?'<div class="acts"><button class="btn pri" data-act="nvconta" data-v="criar">Criar conta da loja</button><button class="btn" data-act="nvconta" data-v="entrar">Já tenho conta</button></div>':'<div class="alert">A biblioteca da nuvem não carregou. Recarregue a página com internet.</div>')+'</div>';
  else if(s==='c'){body=IG.view();
  }else if(s==='v'){body=IG.vinculos();
  }else if(s==='p'){
    body='<p class="hint" style="margin-bottom:12px">O app reconhece o canal pelo formato do código bipado.</p><div class="tbl-wrap"><table style="min-width:420px"><thead><tr><th>Canal</th><th>Padrão do código</th></tr></thead><tbody>'+RULES.map(function(r){return '<tr><td>'+esc(r.canal)+'</td><td class="m">'+esc(r.desc)+'</td></tr>';}).join('')+'</tbody></table></div>';
  }else{
    body=(NV?'':'<div class="card formcard"><h3 class="disp">Dados deste aparelho</h3><p class="hint">Os dados de exemplo ajudam a testar. Para usar de verdade, comece vazio, cadastre os produtos e importe sua planilha de pedidos.</p>'
     +(ui.confirm==='reset'||ui.confirm==='empty'
       ?'<div class="confirm"><span>'+(ui.confirm==='reset'?'Trocar todos os dados atuais (pedidos, estoque, vendas e devoluções) pelos exemplos?':'Apagar pedidos, produtos, vendas, devoluções, movimentações, fornecedores, compras e contas deste aparelho? Os dias fechados no histórico ficam.')+'</span><button class="btn bad" data-act="'+(ui.confirm==='reset'?'reset-do':'empty-do')+'">Confirmar</button><button class="btn" data-act="close-cancel">Cancelar</button></div>'
       :'<div class="acts"><button class="btn" data-act="reset-ask">Restaurar dados de exemplo</button><button class="btn" data-act="empty-ask">Começar vazio</button></div>')+'</div>')
     +'<div class="card formcard" style="margin-top:14px"><h2 class="disp ct">Cópia de segurança</h2><p>'+(S.bk?'Última cópia baixada em '+fmtDT(S.bk)+'.':'Nenhuma cópia baixada ainda.')+' '+(NV?'Guarde uma cópia toda semana.':'Limpar os dados do navegador apaga tudo, então guarde uma cópia toda semana.')+'</p><p class="hint">Leva pedidos, estoque, vendas, devoluções, compras, contas e histórico. Não leva fotos, etiquetas importadas nem senhas. O arquivo tem dados da loja: guarde em lugar seguro.</p>'
     +(ui.bkNovo?'<div class="confirm"><span>Trocar os dados atuais pela cópia? Ela tem '+ui.bkNovo.orders.length+' pedidos na lista, '+ui.bkNovo.history.length+' dias fechados e '+ui.bkNovo.products.length+' produtos.</span><button class="btn bad" data-act="bk-ok">Restaurar</button><button class="btn" data-act="bk-x">Cancelar</button></div>'
       :'<div class="acts"><button class="btn pri" data-act="bk-down">Baixar cópia</button>'+(NV?'':'<label class="btn" for="bkFile" style="cursor:pointer">Restaurar cópia</label>')+'<input id="bkFile" type="file" accept=".json,application/json" hidden></div>')+'</div>';
  }
  return head('Integrações','Ligue os canais onde você vende. Os pedidos entram em Pacotes, prontos para bipar.')+subs('int',[['c','Canais'],['v','Produtos'+(IG.semVinculo().length?' ('+IG.semVinculo().length+')':'')],['n','Conta da loja'],['p','Padrões de código'],['d',NV?'Cópia de segurança':'Dados do aparelho']])+body;
}
function bkBaixa(){
  var d={app:'skannio',v:1,em:Date.now(),dados:S};
  eoSave('skannio-copia-'+todayISO()+'.json',JSON.stringify(d),'application/json').then(function(){S.bk=Date.now();save();render();toast('Cópia de segurança baixada.');}).catch(function(e){if(e&&e.name==='SaveError')return;toast('Não foi possível baixar a cópia.');});
}
/* A cópia vem de um arquivo: só entram os campos conhecidos, com o tipo certo. */
var LIMPA=(function(){
  function t(v){return String(v==null?'':v).slice(0,400);}function n(v){v=Number(v);return isFinite(v)?v:0;}
  function idn(v){return t(v).replace(/[^\w.\-\/ ]/g,'');}
  function l(v,f){return Array.isArray(v)?v.filter(function(x){return x&&typeof x==='object';}).map(f):[];}
  function img(v){v=String(v||'');return /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(v)?v:'';}
  function ass(a){var o={};Object.keys(a||{}).sort().forEach(function(k){var x=a[k]||{};o[t(k)]={nome:t(x.nome),img:img(x.img),ts:n(x.ts),n:n(x.n)};});return o;}
  function cortes(a){var c={};Object.keys(a||{}).sort().forEach(function(k){if(/^\d{2}:\d{2}$/.test(a[k]))c[t(k)]=a[k];});return c;}
  function msgs(m){return (Array.isArray(m)?m:[]).map(t);}
  function ped(o){var r={id:t(o.id),canal:t(o.canal),produto:t(o.produto),codigo:t(o.codigo),coleta:t(o.coleta),etapa:Math.min(2,Math.max(0,Math.round(n(o.etapa))))};
    ['t1','t2','ti','etq','etqn','ec','canc','bx','bn','sep','sepTs','qtd'].forEach(function(k){if(o[k])r[k]=n(o[k]);});['op1','op2','cancBy','sepBy','rastreio','sku','vendas','org'].forEach(function(k){if(o[k])r[k]=t(o[k]);});
    if(Array.isArray(o.itens))r.itens=l(o.itens,function(i){var x={sku:t(i.sku),nome:t(i.nome),qtd:Math.max(1,Math.round(n(i.qtd)))};if(i.vt!=null)x.vt=n(i.vt);return x;});
    if(o.baixa)r.baixa=true;if(o.seps&&typeof o.seps==='object'){r.seps={};Object.keys(o.seps).sort().forEach(function(k){if(o.seps[k])r.seps[t(k)]=n(o.seps[k]);});}
    if(o.saida&&typeof o.saida==='object')r.saida={por:t(o.saida.por),em:n(o.saida.em),destino:t(o.saida.destino)};
    if(o.eo&&typeof o.eo==='object')r.eo={st:o.eo.st==='impressa'?'impressa':'falhou',n:n(o.eo.n),ts:n(o.eo.ts),by:t(o.eo.by),src:t(o.eo.src),code:t(o.eo.code),err:t(o.eo.err),fmt:t(o.eo.fmt)};
    return r;}
  function venda(st){return function(o){var r={id:idn(o.id),num:idn(o.num),ts:n(o.ts),cli:idn(o.cli),nome:t(o.nome),canal:t(o.canal),st:st.indexOf(o.st)>=0?o.st:st[0],desc:n(o.desc),frete:n(o.frete),obs:t(o.obs),forma:t(o.forma),parc:Math.min(48,Math.max(1,Math.round(n(o.parc))||1)),dias:Math.max(0,Math.round(n(o.dias))),op:t(o.op),
      itens:l(o.itens,function(i){return {sku:t(i.sku),nome:t(i.nome),qtd:Math.max(1,Math.round(n(i.qtd))),preco:n(i.preco)};})};
    ['orc','ped','exp'].forEach(function(k){if(o[k])r[k]=idn(o[k]);});['val','fim','dir','ctas','bn'].forEach(function(k){if(o[k])r[k]=n(o[k]);});if(o.nf&&typeof o.nf==='object'&&/^(ok|proc|erro)$/.test(o.nf.st)){r.nf={st:o.nf.st,ts:n(o.nf.ts),v:n(o.nf.v)};['id','by','msg'].forEach(function(k){if(o.nf[k])r.nf[k]=t(o.nf[k]);});if(o.nf.sim)r.nf.sim=1;}return r;};}
  function so(x,ks){var r={},tem=0;ks.forEach(function(k){if(x&&x[k]){r[k]=typeof x[k]==='number'?n(x[k]):t(x[k]);tem=1;}});return tem?r:null;}
  return {t:t,n:n,l:l,cortes:cortes,msgs:msgs,ass:ass,pedido:ped,
    cliente:function(c){var r={id:idn(c.id),nome:t(c.nome),ts:n(c.ts)};['doc','tel','email','end','nro','compl','bairro','ie','cidade','uf','cep','obs'].forEach(function(k){if(c[k])r[k]=t(c[k]);});return r;},
    orcamento:venda(['aberto','enviado','aprovado','recusado']),venda_ped:venda(['aberto','aprovado','atendido','cancelado']),
    caixa:function(c){return {id:idn(c.id),nome:t(c.nome),tipo:idn(c.tipo),ini:n(c.ini),ts:n(c.ts)};},
    lanc:function(x){var r={id:idn(x.id),ts:n(x.ts),de:idn(x.de),para:idn(x.para),v:n(x.v),op:t(x.op)};['fd','fp'].forEach(function(k){if(x[k])r[k]=t(x[k]);});return r;},
    transf:function(x){return {id:idn(x.id),ts:n(x.ts),sku:t(x.sku),qtd:Math.max(1,Math.round(n(x.qtd))),de:idn(x.de),para:idn(x.para),op:t(x.op)};},
    produto:function(p){var r={sku:idn(p.sku),nome:t(p.nome),ean:t(p.ean),preco:n(p.preco),custo:n(p.custo),minimo:n(p.minimo),forn:idn(p.forn),saldo:n(p.saldo)};
      if(p.pai)r.pai=idn(p.pai);if(Array.isArray(p.kit)&&p.kit.length)r.kit=l(p.kit,function(c){return {sku:idn(c.sku),qtd:Math.max(1,Math.round(n(c.qtd)))};});
      if(p.pc&&typeof p.pc==='object'){var pc={},tem=0;Object.keys(p.pc).sort().forEach(function(k){if(n(p.pc[k])>0){pc[t(k)]=n(p.pc[k]);tem=1;}});if(tem)r.pc=pc;}if(Array.isArray(p.vinc)){var vc=p.vinc.map(vincK).filter(Boolean);if(vc.length)r.vinc=vc;}var fs=so(p.fis,['ncm','cest','orig','un','fab','st']);if(fs)r.fis=fs;return r;},
    venda:function(v){var r={id:idn(v.id),ts:n(v.ts),canal:t(v.canal),sku:t(v.sku),produto:t(v.produto),qtd:n(v.qtd),valor:n(v.valor),pedido:t(v.pedido),op:t(v.op)};if(v.custo!=null)r.custo=n(v.custo);return r;},
    devolucao:function(r){return {id:idn(r.id),ts:n(r.ts),pedido:t(r.pedido),codigo:t(r.codigo),canal:t(r.canal),sku:t(r.sku),produto:t(r.produto),motivo:t(r.motivo),condicao:idn(r.condicao),destino:idn(r.destino),obs:t(r.obs),valor:n(r.valor),status:r.status==='Em análise'?'Em análise':'Concluída',fotos:(Array.isArray(r.fotos)?r.fotos:[]).map(idn),op:t(r.op)};},
    mov:function(m){var r={id:idn(m.id),ts:n(m.ts),tipo:idn(m.tipo),sku:t(m.sku),qtd:n(m.qtd),ref:t(m.ref),op:t(m.op)};if(m.h)r.h=1;return r;},
    dia:function(h){return {id:n(h.id),date:t(h.date).replace(/[^\d\-]/g,''),closedAt:n(h.closedAt),orders:l(h.orders,ped),cancelados:l(h.cancelados,ped),ass:ass(h.ass),pendentes:n(h.pendentes),scans:n(h.scans),operador:t(h.operador),autoLog:l(h.autoLog,function(x){return {ts:n(x.ts),n:n(x.n),gaiolas:msgs(x.gaiolas),st:idn(x.st)};})};},
    fornecedor:function(f){return {id:idn(f.id),nome:t(f.nome),contato:t(f.contato),prazo:n(f.prazo),pagto:n(f.pagto)};},
    compra:function(c){var r={id:idn(c.id),ts:n(c.ts),forn:idn(c.forn),itens:l(c.itens,function(i){return {sku:t(i.sku),qtd:n(i.qtd),custo:n(i.custo)};}),status:['recebido','cancelado'].indexOf(c.status)>=0?c.status:'aberto',prev:n(c.prev),op:t(c.op)};if(c.recebido)r.recebido=n(c.recebido);return r;},
    conta:function(c){var r={id:idn(c.id),tipo:c.tipo==='receber'?'receber':'pagar',desc:t(c.desc),cat:t(c.cat),valor:n(c.valor),venc:n(c.venc),pago:n(c.pago)};['grp','forma','linha','ref'].forEach(function(k){if(c[k])r[k]=idn(c[k]);});
      if(Array.isArray(c.pagos))r.pagos=l(c.pagos,function(x){var y={v:n(x.v),ts:n(x.ts),op:t(x.op)};if(x.cx)y.cx=idn(x.cx);if(x.fit)y.fit=t(x.fit);return y;});if(c.bol&&typeof c.bol==='object')r.bol={nome:t(c.bol.nome),tipo:/^(application\/pdf|image\/(png|jpeg|webp|gif))$/.test(c.bol.tipo)?c.bol.tipo:'application/pdf',tam:n(c.bol.tam)};return r;},
    log:function(x){return {id:idn(x.id),ts:n(x.ts),code:t(x.code),res:idn(x.res),stage:n(x.stage),pedido:t(x.pedido),op:t(x.op)};},
    config:function(d){var tx={},mp={};Object.keys(d.taxas||{}).sort().forEach(function(k){var x=d.taxas[k]||{};tx[t(k)]={pct:n(x.pct),fixo:n(x.fixo)};});
      Object.keys(d.maps||{}).sort().forEach(function(k){var o={};Object.keys(d.maps[k]||{}).sort().forEach(function(c){o[idn(c)]=t(d.maps[k][c]);});mp[idn(k)]=o;});
      var rg={};Object.keys(d.regras||{}).sort().forEach(function(k){var x=d.regras[k]||{},y={};if(x.nc)y.nc=true;if(Array.isArray(x.ent)&&x.ent.length)y.ent=l(x.ent,t);if(n(x.res)>0)y.res=Math.min(9999,Math.round(n(x.res)));if(Object.keys(y).length)rg[idn(k)]=y;});
      var fs=so(d.fis,['doc','nome','ie','crt','end','nro','compl','bairro','cidade','uf','cep','csosn','ex']);
      var px=so(d.pix,['tipo','chave','nome','cidade']);
      return Object.assign(fs?{fis:fs}:{},px?{pix:px}:{},{taxas:tx,maps:mp,regras:rg,cobertura:Math.min(180,Math.max(1,Math.round(n(d.cobertura))||30)),messages:msgs(d.messages),cortes:cortes(d.cortes),loja:t(d.loja),meta:n(d.meta),confItens:!!d.confItens,ass:ass(d.ass),deps:l(d.deps,function(x){return {id:idn(x.id),nome:t(x.nome)};}),prec:(function(x){x=x||{};return {imp:n(x.imp),emb:n(x.emb),ads:n(x.ads),mg:x.mg==null?20:n(x.mg)};})(d.prec)});}};
})();
function bkLimpa(d){
  var L=LIMPA,it={},cl={},c=L.config(d);
  Object.keys(d.interest||{}).forEach(function(k){it[L.t(k)]=!!d.interest[k];});
  Object.keys(d.connLog||{}).forEach(function(k){var x=d.connLog[k]||{};cl[L.t(k)]={ts:L.n(x.ts),n:L.n(x.n)};});
  var o={orders:L.l(d.orders,L.pedido),products:L.l(d.products,L.produto),sales:L.l(d.sales,L.venda),returns:L.l(d.returns,L.devolucao),movs:L.l(d.movs,L.mov),history:L.l(d.history,L.dia),audit:L.l(d.audit,L.log),
    fornecedores:L.l(d.fornecedores,L.fornecedor),compras:L.l(d.compras,L.compra),contas:L.l(d.contas,L.conta),connLog:cl,
    clientes:L.l(d.clientes,L.cliente),orcs:L.l(d.orcs,L.orcamento),pvendas:L.l(d.pvendas,L.venda_ped),caixas:L.l(d.caixas,L.caixa),lancs:L.l(d.lancs,L.lanc),transf:L.l(d.transf,L.transf),
    scans:[],stage:d.stage===2?2:1,sound:d.sound!==false,sample:!!d.sample,eoUsed:!!d.eoUsed,interest:it};
  if(!Object.keys(c.taxas).length)delete c.taxas;
  Object.keys(c).forEach(function(k){o[k]=c[k];});
  return arruma(o);
}
function bkLer(f){
  readTxt(f).then(function(x){var d=JSON.parse(x);if(!d||d.app!=='skannio'||!d.dados||!Array.isArray(d.dados.orders))throw 0;ui.bkNovo=bkLimpa(d.dados);render();}).catch(function(){toast('Esse arquivo não é uma cópia do Skannio.');});
}
function bkRestaura(){
  var n=ui.bkNovo;if(!n)return;
  /* Grava o arquivo novo antes e só apaga o antigo depois que tudo foi salvo. */
  var velhos={hist:Object.keys(ARQ.hist),vendas:Object.keys(ARQ.vendas)},novo={hist:{},vendas:{}};
  arqPut('hist',n.history).then(function(){return arqPut('vendas',n.sales);}).then(function(){
    n.history.forEach(function(h){novo.hist[h.id]=1;});n.sales.forEach(function(v){novo.vendas[v.id]=1;});
  },function(){}).then(function(){
    n.bk=Date.now();ARQ=novo;S=n;gNorm();ui.bkNovo=null;ui.undo=null;ui.chk=null;ui.res=null;save();
    velhos.hist.forEach(function(k){if(!novo.hist[k])arqDel('hist',Number(k));});velhos.vendas.forEach(function(k){if(!novo.vendas[k])arqDel('vendas',k);});
    render();toast('Cópia restaurada.');
  });
}
/* ---------- Nuvem ----------
   Cada aparelho continua gravando nele mesmo primeiro e envia as mudanças quando há internet.
   SH guarda como cada registro estava na última conversa com o servidor: a diferença é o que falta enviar. */
var NV_URL='https://muxmijnmvuixvdtrvnia.supabase.co',NV_KEY='sb_publishable_PT6P1GGBpoZTS9C8agGOWg_8aOMDFPz',NVK='skannio.nuvem.v1',NV_ESTADO='skannio.nuvem.estado.v1',DOM='equipe.skannio.invalid';
var sb=null,NV=null,SH={},shOk=false,nvT=null,nvOn=false,nvDeNovo=false,nvLider=false,nvErro='',nvFalhas=0,nvCanal=null,nvVivo=false,nvSolta=null,equipe=null;
/* Mude ao criar um tipo: a versão antiga pulou esses registros, então o aparelho busca tudo de novo uma vez. */
var NV_TIPOS=6;
var TIPOS={produto:['products','sku'],pedido:['orders','id'],devolucao:['returns','id'],venda:['sales','id'],mov:['movs','id'],dia:['history','id'],fornecedor:['fornecedores','id'],compra:['compras','id'],conta:['contas','id'],log:['audit','id'],
  cliente:['clientes','id'],orcamento:['orcs','id'],venda_ped:['pvendas','id'],caixa:['caixas','id'],lanc:['lancs','id'],transf:['transf','id']};
/* Link de e-mail vencido ou já usado volta com o erro no endereço; lê antes de a biblioteca limpar. */
var LINK_ERRO=/[#&]error_code=/.test(location.hash);
/* Volta do e-mail de confirmação do cadastro: a sessão já vem pronta no link. */
var LINK_CAD=/[#&]access_token=/.test(location.hash)&&/[#&]type=signup(&|$)/.test(location.hash);
if(window.supabase){
  if(/^(localhost|127\.0\.0\.1)$/.test(location.hostname)&&window.SKANNIO_NUVEM){NV_URL=window.SKANNIO_NUVEM;}
  try{sb=window.supabase.createClient(NV_URL,NV_KEY,{auth:{storageKey:'skannio.sessao.nuvem'}});}catch(e){sb=null;}
}
var FIXO={venda:1,mov:1,dia:1,log:1,transf:1};
function vazio0(){return arruma({stage:1,sound:true,sample:false,fornecedores:[],compras:[],contas:[]});}
/* Exclusão sempre explícita: sumir da lista deste aparelho nunca apaga nada no servidor. */
function nvDel(t,i){if(NV)S.del.push({t:t,i:String(i)});}
function nvCli(){return sb?Promise.resolve(sb):Promise.reject(new Error('A biblioteca da nuvem não carregou.'));}
function nvErr(e){var m=String(e&&e.message||'');return e&&e.pt?e.pt:/fetch|network|load failed/i.test(m)?'Sem conexão com o servidor. Verifique a internet.':m||'Não foi possível concluir.';}
function nvCfg(){try{NV?localStorage.setItem(NVK,JSON.stringify(NV)):localStorage.removeItem(NVK);}catch(e){}}
function usaModo(nuvem,estado){
  KEY=nuvem?NV_ESTADO:'expedicao.web.v1';DBN=nuvem?'skannio-nuvem':'bipou-fotos';
  if(idb){idb.close();idb=null;}clearTimeout(arqT);arqT=null;
  ARQ={hist:{},vendas:{}};ELB=[];ELX={};elbReady=false;fotoCache={};SH={};shOk=false;
  S=estado||arruma(load()||(nuvem?vazio0():seed()));gNorm();
}
function shPut(muda,tira){
  return fotoDB().then(function(db){return new Promise(function(res,rej){var tx=db.transaction('sync','readwrite'),st=tx.objectStore('sync');Object.keys(muda).forEach(function(k){st.put({id:k,v:muda[k]});});tira.forEach(function(k){st.delete(k);});st.put({id:'#',v:{rev:NV.rev,epoca:NV.epoca,uid:NV.uid,tipos:NV_TIPOS}});tx.oncomplete=res;tx.onerror=tx.onabort=function(){rej(tx.error);};});});
}
function shLoad(){
  SH={};
  return arqAll('sync').then(function(l){
    var c=null;l.forEach(function(x){if(x.id==='#')c=x.v;else SH[x.id]=x.v;});
    /* Sem o estado ou sem a marca, busca tudo de novo em vez de adivinhar o que mudou. */
    if(!c||c.uid!==NV.uid||!localStorage.getItem(NV_ESTADO)){SH={};NV.rev=0;}else{NV.rev=c.tipos===NV_TIPOS?c.rev:0;NV.epoca=c.epoca;}
    if(NV.leva){delete NV.leva;SH['config|1']=JSON.stringify(LIMPA.config({}));}
    shOk=true;
  });
}
function campos(a,b){var d={},n=0;Object.keys(b).concat(Object.keys(a)).forEach(function(k){if(k==='saldo'||k in d)return;if(JSON.stringify(a[k])!==JSON.stringify(b[k])){d[k]=b[k]===undefined?null:b[k];n++;}});return n?d:null;}
function mudancas(){
  var out=[],del={};
  S.del.forEach(function(x){del[x.t+'|'+x.i]=1;out.push({t:x.t,i:x.i,op:'apaga'});});
  ['produto','fornecedor','dia','pedido','venda','mov','devolucao','compra','conta','cliente','orcamento','venda_ped','caixa','lanc','transf','log'].forEach(function(t){
    var k=TIPOS[t][1],lim=LIMPA[t],fixo=FIXO[t];
    S[TIPOS[t][0]].forEach(function(o){
      if(fixo){if(!o._s)out.push({t:t,i:String(o[k]),op:'novo',d:lim(o),o:o});return;}
      var c=lim(o),i=String(o[k]),a=del[t+'|'+i]?null:SH[t+'|'+i];
      if(!a){if(t==='produto'&&o.si!=null)c.si=o.si;out.push({t:t,i:i,op:'novo',d:c});return;}
      var d=campos(JSON.parse(a),c);if(d)out.push({t:t,i:i,op:'muda',d:d,c:c});
    });
  });
  if(SH['config|1']){var cc=LIMPA.config(S),cd=campos(JSON.parse(SH['config|1']),cc);if(cd)out.push({t:'config',i:'1',op:'muda',d:cd,c:cc});}
  return out;
}
function lote(l){var n=0,out=[];for(var i=0;i<l.length&&out.length<300;i++){n+=JSON.stringify(l[i].d||'').length;if(out.length&&n>900000)break;out.push(l[i]);}return out;}
function pendentes(){return NV&&shOk?mudancas().length+S.fup.length:0;}
function saldos(){
  var soma={};S.movs.forEach(function(m){if(!m._s&&!m.h)soma[m.sku]=(soma[m.sku]||0)+m.qtd;});
  S.products.forEach(function(p){var a=SH['produto|'+p.sku];if(a)p.saldo=JSON.parse(a).saldo+(soma[p.sku]||0);});kitSaldos();
}
/* Junta o que veio do servidor com o que ainda não foi enviado daqui. */
function aplica(r,env){
  var muda={},tira=[],novas=[],dias=[],del={},foi={};
  S.del.forEach(function(x){del[x.t+'|'+x.i]=1;});
  env.forEach(function(m){
    if(m.op==='novo')foi[m.t+'|'+m.i]=1;
    if(m.op==='apaga'){delete SH[m.t+'|'+m.i];tira.push(m.t+'|'+m.i);S.del=S.del.filter(function(x){return !(x.t===m.t&&x.i===m.i);});return;}
    if(m.o){m.o._s=1;if(m.t==='venda')delete ARQ.vendas[m.i];if(m.t==='dia')delete ARQ.hist[m.i];return;}
    var c=m.c||m.d;delete c.si;SH[m.t+'|'+m.i]=muda[m.t+'|'+m.i]=JSON.stringify(c);
  });
  r.regs.forEach(function(g){
    var key=g.t+'|'+g.i,cfg=TIPOS[g.t],d,cur;
    if(g.t==='config'){
      if(g.x)return;d=LIMPA.config(g.d);cur=SH[key]?campos(JSON.parse(SH[key]),LIMPA.config(S)):null;
      SH[key]=muda[key]=JSON.stringify(d);if(cur)Object.keys(cur).forEach(function(k){d[k]=cur[k];});
      Object.keys(d).forEach(function(k){S[k]=d[k];});return;
    }
    if(!cfg)return;
    var ls=S[cfg[0]],pos=-1;for(var i=0;i<ls.length;i++)if(String(ls[i][cfg[1]])===g.i){pos=i;break;}
    if(g.x){
      /* Recriado aqui depois de apagado e ainda não enviado: fica. */
      if(pos>=0&&!SH[key]&&!FIXO[g.t]&&!foi[key])return;
      if(pos>=0)ls.splice(pos,1);if(SH[key]){delete SH[key];delete muda[key];tira.push(key);}
      if(g.t==='venda')arqDel('vendas',g.i);if(g.t==='dia')arqDel('hist',Number(g.i));return;
    }
    d=LIMPA[g.t](g.d);if(String(d[cfg[1]])!==g.i)return;
    if(FIXO[g.t]){
      if(del[key])return;d._s=1;
      if(pos>=0)ls[pos]=d;else ls.push(d);
      if(g.t==='venda')novas.push(d);if(g.t==='dia')dias.push(d);return;
    }
    var antes=SH[key];SH[key]=muda[key]=JSON.stringify(d);
    if(pos<0){if(!antes)ls.push(d);return;}
    var pend=antes?campos(JSON.parse(antes),LIMPA[g.t](ls[pos])):null,o=ls[pos];
    Object.keys(o).forEach(function(k){delete o[k];});Object.keys(d).forEach(function(k){o[k]=d[k];});
    if(pend)Object.keys(pend).forEach(function(k){if(pend[k]===null)delete o[k];else o[k]=pend[k];});
  });
  gNorm();S.audit.sort(porData);S.sales.sort(porData);S.movs.sort(porData);S.returns.sort(porData);S.history.sort(porData);
  S.movs=S.movs.filter(function(m,i){return i<2000||!m._s;});
  saldos();
  NV.rev=r.rev;NV.epoca=r.epoca;
  /* O histórico vai direto para o arquivo grande, para não ocupar o armazenamento comum. */
  return Promise.all([arqPut('vendas',novas).then(function(){novas.forEach(function(v){ARQ.vendas[v.id]=1;});}),arqPut('hist',dias).then(function(){dias.forEach(function(h){ARQ.hist[h.id]=1;});})]).catch(function(){}).then(function(){
    nvQuieto=true;try{save();}finally{nvQuieto=false;}
    return shPut(muda,tira.filter(function(k){return !(k in muda);}));
  });
}
var nvQuieto=false,nvPronto=false; /* nvPronto: a primeira conversa com o servidor terminou */
function nvAgenda(ms){if(!NV||nvQuieto)return;nvPinta();clearTimeout(nvT);nvT=setTimeout(sincroniza,ms||300);}
function nvPinta(){
  var el=$('#net');if(!el)return;
  if(!NV){net();return;}
  var on=navigator.onLine!==false&&!nvErro,n=pendentes();
  el.className='pill'+(on?'':' off');
  el.lastChild.textContent=(on?(n?'Enviando '+n:nvPronto?'Sincronizado':'Carregando a loja'):(navigator.onLine===false?'Sem internet':nvErro))+(!on&&n?', '+n+' para enviar':'');
}
function nvMostra(){
  renderTV();if(!me)return;
  if(ui.view==='bip'){updateBip();return;}
  var a=document.activeElement,busy=/INPUT|TEXTAREA|SELECT/.test((a||{}).tagName||'')&&!(a.hasAttribute('data-scan')&&!a.value);
  if(['hoje','painel','compras','fin','gaiolas','pedidos','fechar','hist','dev','est','vendas','etq','pv','cli','cat','caixa','rel'].indexOf(ui.view)<0||ui.pvE||ui.ofx||ui.confirm||busy||$('#painel').open||(ui.view==='dev'&&(ui.dev.pedido||ui.devFotos.length))||ui.impPrev||ui.impMap||ui.rastEd||ui.ctPay||ui.cxEd||cam||ui.pAsk||(ui.view==='etq'&&Object.keys(ui.osel).length))return;
  var y=window.scrollY;render();window.scrollTo(0,y);
}
function sincroniza(){
  if(!NV||!sb||!shOk||!nvLider)return Promise.resolve();
  if(nvOn){nvDeNovo=true;return Promise.resolve();}
  nvOn=true;nvDeNovo=false;if(nvRefaz){nvRefaz=false;if(!pendentes())NV.epoca=-1;NV.rev=0;}var dono=NV,voltas=0,mexeu=false;
  function volta(){
    var ms=mudancas(),l=lote(ms);
    return sb.rpc('sincroniza',{p_epoca:NV.epoca||0,p_desde:NV.rev||0,p_mud:l.map(function(m){return {t:m.t,i:m.i,op:m.op,d:m.d||{}};})}).then(function(x){
      if(NV!==dono)return;
      if(x.error)throw x.error;
      var r=x.data;
      if(r.acesso&&r.acesso!==NV.acesso){NV.acesso=r.acesso;nvRele(dono);}
      /* Assinatura parada: o servidor não gravou nada. O que está neste aparelho espera aqui. */
      if(r.parada){var pe=new Error('parada');pe.pt='Assinatura parada';throw pe;}
      if(r.reset){
        var conf=NV.epoca;NV.epoca=r.epoca;NV.rev=0;mexeu=true;
        if(!conf)return volta();
        ['orders','products','sales','returns','movs','history','del','fup','scans','audit','fornecedores','compras','contas'].concat(GCOLS).forEach(function(k){S[k]=[];});SH={};ui.undo=null;ui.chk=null;
        return Promise.all(['sync','hist','vendas'].map(function(st){return st==='sync'?fotoDB().then(function(db){db.transaction('sync','readwrite').objectStore('sync').clear();}):arqClear(st);})).then(function(){nvQuieto=true;try{save();}finally{nvQuieto=false;}return volta();});
      }
      if(r.regs.length)mexeu=true;
      return Promise.resolve(aplica(r,l)).then(function(){if(NV===dono&&(l.length<ms.length||r.mais)&&++voltas<400)return volta();});
    });
  }
  return volta().then(function(){return NV===dono?enviaFotos():null;}).then(function(){nvErro='';nvFalhas=0;if(NV===dono)nvPronto=true;},function(e){
    if(NV!==dono)return;
    if(e&&/sem_loja|sem_login/.test(e.message||'')){nvSai('Seu acesso a esta loja foi removido.');return;}
    nvErro=e&&e.pt?e.pt:/fetch|network|load failed/i.test((e&&e.message)||'')||!e?'Sem conexão':'Não sincronizou';nvFalhas++;if(window.console)console.warn('Skannio sync',e&&e.message);
  }).then(function(){
    nvOn=false;if(NV!==dono||!NV)return;nvPinta();if(mexeu)nvMostra();
    clearTimeout(nvT);nvT=setTimeout(sincroniza,nvErro?Math.min(60000,3000*Math.pow(2,nvFalhas)):(nvDeNovo||mudancas().length)?300:nvVivo?60000:10000);
  });
}
function enviaFotos(){
  var usadas={};S.returns.forEach(function(r){(r.fotos||[]).forEach(function(f){usadas[f]=1;});});
  var id=S.fup.filter(function(f){return usadas[f];})[0];if(!id)return Promise.resolve();
  function tira(){S.fup=S.fup.filter(function(f){return f!==id;});nvQuieto=true;try{save();}finally{nvQuieto=false;}return enviaFotos();}
  return fotoGet(id).then(function(u){
    if(!u)return tira();
    var b=b64d(u.split(',')[1]);
    return sb.storage.from('fotos').upload(NV.loja+'/'+id+'.jpg',new Blob([b],{type:'image/jpeg'}),{contentType:'image/jpeg'}).then(function(x){if(x.error&&!/exists|duplicate/i.test(x.error.message||''))throw x.error;return tira();});
  });
}
function nvLiga(){
  nvPronto=false;
  /* Só uma aba conversa com o servidor; as outras recebem as mudanças por ela. */
  var dono=NV;
  function comeca(){if(NV!==dono)return Promise.resolve();return shLoad().then(function(){if(NV!==dono)return;nvLider=true;nvAgenda(1);nvEscuta();return new Promise(function(ok){nvSolta=ok;});}).catch(function(){nvErro='Não sincronizou';nvPinta();});}
  if(navigator.locks)navigator.locks.request('skannio-sinc',comeca);else comeca();
  nvRele(dono);
}
/* Confere na conta o plano, a situação e os acessos. Se os acessos desta pessoa mudaram, baixa os dados de novo. */
function nvRele(dono){
  return sb.rpc('minha_conta').then(function(x){
    if(NV!==dono||x.error)return;
    if(!x.data){nvSai('Seu acesso a esta loja foi removido.');return;}
    nvConta(x.data);
  });
}
var NV_CONTA=['nome','login','perfil','lojaNome','codigo','acesso','estado','modulos','acessos','dono','suporte','termos','plano','vence','max_usuarios','usuarios','max_canais','encerrar'];
var nvRefaz=false;
function nvConta(c){
  var tela=function(){return JSON.stringify(NV_CONTA.map(function(k){return NV[k];}));},pes=function(){return NV.perfil+'|'+(NV.acessos||'-');},a=tela(),p=pes(),parou=parada();
  NV_CONTA.forEach(function(k){NV[k]=c[k];});
  if(p!==pes()){nvRefaz=true;nvAgenda(50);}
  if(parou&&!parada()){nvErro='';nvFalhas=0;nvAgenda(50);}
  nvCfg();
  if(me&&a!==tela()&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'')||me&&(parou!==parada()||p!==pes()||me.perfil!==NV.perfil)){me=nvEu();if(parada())closeTV();render();}
}
/* Baixa do servidor tudo que a loja guardou, mesmo com a assinatura parada. */
function nvExporta(){
  var tudo={},ep=NV.epoca>0?NV.epoca:1;
  function pag(desde){
    return sb.rpc('sincroniza',{p_epoca:ep,p_desde:desde,p_mud:[]}).then(ok_).then(function(r){
      if(r.reset){ep=r.epoca;tudo={};return pag(0);}
      r.regs.forEach(function(g){if(!g.x)(tudo[g.t]=tudo[g.t]||{})[g.i]=g.d;});
      if(r.mais)return pag(r.rev);
    });
  }
  toast('Preparando o arquivo…');
  pag(0).then(function(){return eoSave('skannio-dados-'+NV.codigo+'-'+todayISO()+'.json',JSON.stringify({app:'skannio',loja:NV.lojaNome,em:new Date().toISOString(),registros:tudo},null,1),'application/json');}).then(function(){toast('Dados da loja baixados.');}).catch(function(e){if(e&&e.name==='SaveError')return;toast('Não foi possível baixar. Verifique a internet.');});
}
function nvEscuta(){
  sb.realtime.setAuth().then(function(){
    if(!NV)return;
    nvCanal=sb.channel('loja:'+NV.loja,{config:{private:true}}).on('broadcast',{event:'mudou'},function(){nvAgenda(50);}).subscribe(function(st){nvVivo=st==='SUBSCRIBED';});
  }).catch(function(){});
}
function nvEu(){return {id:NV.uid,nome:NV.nome,login:NV.login,perfil:NV.perfil};}
function nvEntra(conta,dados){
  var velho=null;try{velho=JSON.parse(localStorage.getItem(NVK));}catch(e){}
  var mesmo=velho&&velho.uid===conta.uid&&velho.loja===conta.loja;
  NV={uid:conta.uid,loja:conta.loja,lojaNome:conta.lojaNome,codigo:conta.codigo,nome:conta.nome,login:conta.login,perfil:conta.perfil,epoca:mesmo?velho.epoca:0,rev:mesmo?velho.rev:0};
  NV_CONTA.forEach(function(k){NV[k]=conta[k];});
  try{localStorage.setItem('skannio.codigo',conta.codigo);}catch(e){}
  usaModo(true);
  /* Outra pessoa neste aparelho: começa limpo e baixa só o que o perfil dela pode ver. */
  var pronto=mesmo?arqLoad():Promise.all([arqClear('hist'),arqClear('vendas'),fotoDB().then(function(db){db.transaction('sync','readwrite').objectStore('sync').clear();})]).catch(function(){}).then(function(){S=vazio0();if(dados)return nvLeva(dados);});
  return pronto.then(function(){nvCfg();save();enterApp(nvEu());nvLiga();});
}
/* Leva os dados deste navegador para a loja nova. O saldo atual sobe pronto; os movimentos antigos entram só como histórico. */
function nvLeva(d){
  var n=bkLimpa(d);n.sample=false;n.products.forEach(function(p){p.si=p.saldo;});n.movs.forEach(function(m){m.h=1;});
  S=n;S.fup=[];n.returns.forEach(function(r){S.fup=S.fup.concat(r.fotos||[]);});
  return arqPut('hist',n.history).then(function(){return arqPut('vendas',n.sales);}).then(function(){n.history.forEach(function(h){ARQ.hist[h.id]=1;});n.sales.forEach(function(v){ARQ.vendas[v.id]=1;});}).catch(function(){}).then(function(){
    return arqPut('fotos',d.fotosArq||[]).catch(function(){});
  }).then(function(){NV.leva=1;});
}
/* Só existe algo a levar quando os dados deste aparelho são reais, não o exemplo. */
function dadosLocais(){
  if(KEY!=='expedicao.web.v1'||S.sample!==false||!(S.orders.length||S.products.length||S.history.length||S.sales.length))return Promise.resolve(null);
  return arqLoad().then(function(){return arqAll('fotos').catch(function(){return [];});}).then(function(f){var c={};Object.keys(S).forEach(function(k){c[k]=S[k];});c.fotosArq=f;return c;});
}
function nvSai(msg){
  if(nvCanal){sb.removeChannel(nvCanal);nvCanal=null;}nvVivo=false;nvLider=false;if(nvSolta){nvSolta();nvSolta=null;}
  clearTimeout(nvT);NV=null;nvOn=false;nvErro='';equipe=null;users=loadUsers();nvCfg();sb.auth.signOut({scope:'local'});
  usaModo(false);arqLoad();ui.lg='entrar';logout();if(msg)showErr('#l_err',msg);
}
function equipeChama(corpo){
  return sb.functions.invoke('equipe',{body:corpo}).then(function(x){
    if(!x.error)return;
    var c=x.error.context;if(c&&c.json)return c.json().then(function(j){throw new Error(j.erro||'Não foi possível concluir.');});
    throw new Error('Sem conexão com o servidor.');
  });
}
function equipeCarrega(){return sb.rpc('lista_equipe').then(function(x){if(!NV)return;if(x.error){toast('Não consegui carregar a equipe. Verifique a internet.');return;}equipe=x.data;users=equipe;if((ui.view==='users'&&cur('users','e')==='e')||(ui.view==='hoje'&&!$('#painel').open))render();});}
window.addEventListener('online',function(){nvFalhas=0;nvErro='';nvAgenda(1);});
window.addEventListener('offline',function(){nvPinta();});
document.addEventListener('visibilitychange',function(){if(!document.hidden)nvAgenda(1);});

function viewUsers(){
  var s=cur('users','e'),body;
  if(NV&&!equipe&&s==='e'){equipeCarrega();return head('Usuários')+subs('users',[['e','Equipe'],['n','Adicionar usuário']])+'<p class="hint">Carregando a equipe…</p>';}
  if(s==='e'&&ui.userAct&&ui.userAct.mode==='ac'&&NV){
    var pa=users.filter(function(u){return u.id===ui.userAct.id;})[0]||{};
    body='<form class="card formcard" data-form="useracc" data-id="'+esc(pa.id)+'"><h2 class="disp ct">Acesso de '+esc(pa.nome)+'</h2><label class="field" style="max-width:320px"><span>Perfil</span><select id="nu_perfil">'+perfilOpts(pa.perfil)+'</select></label><div id="nu_ac">'+acessoHTML(pa.perfil,pa.acessos)+'</div><div id="nu_err" class="err" hidden></div><div class="acts"><button class="btn pri" type="submit">Salvar acesso</button><button class="btn" type="button" data-act="user-cancel">Cancelar</button></div></form>';
  }else if(s==='e'){
    body=(NV?'<div class="note"><b>Código da loja: <span class="mono">'+esc(NV.codigo)+'</span></b><br>A equipe entra com o usuário, este código e a senha, em qualquer aparelho.'+(NV.max_usuarios?'<br>Seu plano permite '+NV.max_usuarios+(NV.max_usuarios===1?' pessoa':' pessoas')+'. Em uso: '+users.length+'.':'')+'</div>':'')+'<div class="tbl-wrap"><table><thead><tr><th>Nome</th><th>Usuário</th><th>Perfil</th><th>Ações</th></tr></thead><tbody>'+users.map(function(u){
      var act=ui.userAct&&ui.userAct.id===u.id?ui.userAct.mode:'';
      var cell;
      if(act==='pw')cell='<form class="addrow" data-form="userpw" data-id="'+u.id+'" style="flex-wrap:nowrap"><input id="npw" type="password" autocomplete="new-password" placeholder="Nova senha (mín. 8, com letras e números)" aria-label="Nova senha"><button class="btn sm pri" type="submit">Salvar</button><button class="btn sm" type="button" data-act="user-cancel">Cancelar</button></form>';
      else if(act==='del')cell='<span class="acts"><span>Remover '+esc(u.nome)+'?</span><button class="btn sm bad" data-act="user-del-do" data-id="'+u.id+'">Remover</button><button class="btn sm" data-act="user-cancel">Cancelar</button></span>';
      else cell='<span class="acts">'+(NV&&u.id!==me.id&&!u.dono?'<button class="btn sm" data-act="user-ac" data-id="'+u.id+'">Acesso</button>':'')+(NV&&String(u.login).indexOf('@')>0?'':'<button class="btn sm" data-act="user-pw" data-id="'+u.id+'">Trocar senha</button>')+(u.id!==me.id&&u.dono?'<span class="hint">titular da conta</span>':u.id!==me.id?'<button class="btn sm" data-act="user-del" data-id="'+u.id+'">Remover</button>':'<span class="hint">você</span>')+'</span>';
      return '<tr><td>'+esc(u.nome)+'</td><td class="m">'+esc(u.login)+'</td><td><span class="role '+(u.perfil==='admin'?'admin':'')+'">'+PERFIS[u.perfil]+'</span>'+(NV&&u.acessos?'<br><small class="hint">'+(u.acessos.filter(noPlano).map(function(m){return MOD_NOME[m];}).join(', ')||'Só expedição')+'</small>':'')+'</td><td>'+cell+'</td></tr>';
    }).join('')+'</tbody></table></div>'
    +'<div class="note" style="margin-top:16px"><b>O que cada perfil faz.</b> Administrador: tudo, inclusive fechar o dia e gerenciar usuários. Escritório: etapa 1 (impressão), pedidos e vendas. Galpão: etapa 2 (conferência), gaiolas, devoluções e estoque.</div>';
  }else{
    body='<form class="card formcard" data-form="newuser"><h3 class="disp">Novo usuário</h3><div class="form2">'
     +'<label class="field"><span>Nome</span><input id="nu_nome" type="text" autocomplete="off" maxlength="40"></label>'
     +'<label class="field"><span>Usuário (para entrar)</span><input id="nu_login" type="text" autocomplete="off" autocapitalize="none" maxlength="24" placeholder="ex.: marina"></label>'
     +'<label class="field"><span>Senha inicial (mín. 8, com letras e números)</span><input id="nu_pw" type="password" autocomplete="new-password"></label>'
     +'<label class="field"><span>Perfil</span><select id="nu_perfil">'+perfilOpts('escritorio')+'</select></label></div>'
     +(NV?'<div id="nu_ac">'+acessoHTML('escritorio',null)+'</div>':'')
     +'<div id="nu_err" class="err" hidden></div><div class="acts"><button class="btn pri" type="submit">Criar usuário</button></div></form>';
  }
  return head('Usuários','Quem pode entrar no app e o que cada pessoa vê.')+subs('users',[['e','Equipe'],['n','Adicionar usuário']])+body;
}
function perfilOpts(v){return [['escritorio','Escritório'],['galpao','Galpão'],['admin','Administrador']].map(function(o){return '<option value="'+o[0]+'"'+(o[0]===v?' selected':'')+'>'+o[1]+'</option>';}).join('');}
/* Escolha do que a pessoa usa, além da expedição. Só aparece o que o plano inclui. */
function acessoHTML(perfil,ac){
  if(perfil==='admin')return '<p class="hint">O administrador usa tudo que o plano inclui e cuida da equipe.</p>';
  var l=ac||MOD_PADRAO[perfil];
  return '<fieldset class="acfs"><legend>O que essa pessoa usa</legend><p class="hint">A expedição já vem com o perfil: '+(perfil==='galpao'?'conferência, gaiolas e estoque.':'impressão, pedidos e etiquetas.')+'</p>'+MOD_PESSOA.filter(noPlano).map(function(m){return '<label class="interest"><input type="checkbox" data-ac="'+m+'"'+(l.indexOf(m)>=0?' checked':'')+'> '+MOD_NOME[m]+'</label>';}).join('')+'</fieldset>';
}
/* Igual ao padrão do perfil vira vazio, para acompanhar o perfil e o plano. */
function acessoLe(perfil){
  if(perfil==='admin'||!NV)return null;
  var l=[].map.call(document.querySelectorAll('#nu_ac [data-ac]:checked'),function(i){return i.getAttribute('data-ac');}).sort(),p=MOD_PADRAO[perfil].filter(noPlano).sort();
  return l.join()===p.join()?null:l;
}
function fmtDia(iso){return iso?fmtDate(String(iso).slice(0,10)):'';}
function falaCom(){return NV&&NV.suporte?' Fale com '+esc(NV.suporte)+'.':' Fale com quem vendeu o Skannio a você.';}
/* Aviso no alto das telas, só para o administrador da loja. */
function avisoPlano(){
  if(!NV||me.perfil!=='admin'||parada()||ui.view==='conta')return '';
  var t='',d=NV.vence?Math.round((Date.parse(NV.vence+'T12:00')-Date.parse(todayISO()+'T12:00'))/DAY):null;
  if(NV.estado==='atrasada')t='<b>A mensalidade venceu em '+fmtDia(NV.vence)+'.</b> O Skannio continua funcionando por alguns dias.'+falaCom();
  else if(NV.estado==='teste'&&d!=null&&d<=5)t='<b>'+(d<=0?'Seu teste termina hoje.':'Seu teste termina em '+d+(d===1?' dia.':' dias.'))+'</b> Escolha um plano para continuar.'+falaCom();
  return t?'<div class="banner"><span>'+t+'</span><button class="btn sm" data-act="nav" data-v="conta">Ver meu plano</button></div>':'';
}
function planoHTML(){
  if(!NV||!NV.estado)return '';
  if(NV.estado==='parada')return '<section class="card formcard" style="margin-bottom:16px"><h2 class="disp ct">A assinatura desta loja está parada</h2><p>Nenhum dado foi apagado. O que foi feito neste aparelho e ainda não subiu fica guardado aqui até a assinatura voltar.</p><p class="hint">'+(me.perfil==='admin'?'Quer voltar a usar?'+falaCom():'Avise o administrador da loja.')+'</p><div class="acts"><button class="btn pri" data-act="nv-rele">Já regularizei, conferir</button>'+(me.perfil==='admin'?'<button class="btn" data-act="nv-exp">Baixar os dados da loja</button>':'')+'</div></section>';
  if(NV.termos)return '<section class="card formcard" style="margin-bottom:16px"><h2 class="disp ct">Leia e aceite para continuar</h2><p>Os termos valem para a loja toda. Só você, titular da conta, precisa aceitar.</p><p><a href="'+esc(NV.termos.termos)+'" target="_blank" rel="noopener">Termos de uso</a><br><a href="'+esc(NV.termos.privacidade)+'" target="_blank" rel="noopener">Política de privacidade</a></p><div class="acts"><button class="btn pri" data-act="nv-aceita">Li e aceito</button></div></section>';
  if(me.perfil!=='admin')return '';
  return '<section class="card formcard" style="margin-bottom:16px"><h2 class="disp ct">Plano '+esc(NV.plano)+'</h2><p>'+({teste:'Em teste até '+fmtDia(NV.vence)+'.',atrasada:'<b>Venceu em '+fmtDia(NV.vence)+'.</b>',ativa:NV.vence?'Em dia até '+fmtDia(NV.vence)+'.':'Ativo.'}[NV.estado]||'')+' '+NV.usuarios+(NV.max_usuarios?' de '+NV.max_usuarios:'')+(NV.usuarios===1&&!NV.max_usuarios?' pessoa':' pessoas')+' na equipe.</p>'
   +'<ul class="pl modl"><li>Expedição, etiquetas e estoque</li>'+Object.keys(MOD_NOME).map(function(m){return '<li'+(noPlano(m)?'>':' class="nao">')+MOD_NOME[m]+(noPlano(m)?'':' (não incluído)')+'</li>';}).join('')+'</ul>'
   +'<p class="hint">Quer mudar de plano?'+falaCom()+'</p><div class="acts"><button class="btn" data-act="nv-exp">Baixar os dados da loja</button></div>'
   +(NV.dono?(NV.encerrar?'<div class="confirm"><span>Você pediu para encerrar a conta em '+fmtTs(Date.parse(NV.encerrar))+'. Baixe os dados antes que eles sejam apagados.</span><button class="btn" data-act="nv-enc" data-v="0">Desistir do encerramento</button></div>'
     :'<details class="ajuda"><summary>Encerrar a conta</summary><p>Seu pedido chega a quem administra o Skannio, que cancela a assinatura e apaga os dados da loja. Baixe os dados antes.</p><button class="btn bad" data-act="nv-enc" data-v="1">Pedir encerramento</button></details>'):'')+'</section>';
}
function viewConta(){
  return head('Minha conta','Dados de acesso de quem está logado.')+planoHTML()
   +'<form class="card formcard" data-form="mypw"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div class="user"><span class="av" style="margin:0 0 0 0">'+esc(initials(me.nome))+'</span><span><b>'+esc(me.nome)+'</b><small>'+PERFIS[me.perfil]+', usuário '+esc(me.login)+'</small></span></div></div>'
   +'<h3 class="disp" style="margin-top:6px">Alterar senha</h3><div class="form2">'
   +'<label class="field"><span>Senha atual</span><input id="mp_old" type="password" autocomplete="current-password"></label>'
   +'<label class="field"><span>Nova senha (mín. 8, com letras e números)</span><input id="mp_new" type="password" autocomplete="new-password"></label>'
   +'<label class="field"><span>Repita a nova senha</span><input id="mp_new2" type="password" autocomplete="new-password"></label></div>'
   +'<div id="mp_err" class="err" hidden></div><div class="acts"><button class="btn pri" type="submit">Salvar senha</button><button class="btn" type="button" data-act="logout">Sair do app</button></div></form>';
}
/* ---------- Estoque, vendas e devoluções ---------- */
/* ---------- Etiquetas ---------- */
/* Código 128 (conjunto B): start 104, dados, dígito verificador, stop. Cada item é a largura alternada barra/espaço. */
var C128=['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
function c128(txt){
  txt=String(txt||'');var v=[104],sum=104,i;
  for(i=0;i<txt.length;i++){var c=txt.charCodeAt(i)-32;if(c<0||c>94)c=0;v.push(c);sum+=c*(i+1);}
  v.push(sum%103);v.push(106);
  var x=10,d='';
  v.forEach(function(k){var pt=C128[k];for(var j=0;j<pt.length;j++){var w=+pt.charAt(j);if(j%2===0)d+='M'+x+' 0h'+w+'v1h-'+w+'z';x+=w;}});
  return '<svg viewBox="0 0 '+(x+10)+' 1" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Código de barras '+esc(txt)+'"><path fill="#000" d="'+d+'"/></svg>';
}
var ETQ_CSS=
 '.lab,.lab *{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}'
+'.lab{width:100mm;height:var(--lh,150mm);padding:5mm;display:flex;flex-direction:column;gap:3.5mm;background:#fff;color:#000;font-family:"Atkinson Hyperlegible Next",Arial,Helvetica,sans-serif;overflow:hidden;border:.35mm solid #000;border-radius:3mm}'
+'.lab .lt{background:#000;color:#fff;padding:3.5mm 4mm;border-radius:2mm}'
+'.lab .lt b{display:block;font-size:11mm;line-height:1;font-weight:800;letter-spacing:-.02em;overflow-wrap:anywhere}'
+'.lab .lt span{display:block;font-size:4.6mm;margin-top:1.5mm}'
+'.lab .lbc svg{display:block;width:100%;height:40mm}'
+'.lab .lbc p{font:600 5.6mm/1.1 "Atkinson Hyperlegible Mono",Menlo,Consolas,monospace;margin:1.5mm 0 0;text-align:center;letter-spacing:.04em}'
+'.lab .lp{border-top:.5mm solid #000;padding-top:3mm}'
+'.lab .lp b{display:block;font-size:9mm;font-weight:800;line-height:1}'
+'.lab .lp p{font-size:6mm;line-height:1.2;margin:2mm 0 0;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}'
+'.lab footer{margin-top:auto;font-size:3mm;line-height:1.25;display:flex;justify-content:space-between;gap:3mm;border-top:.25mm solid #000;padding-top:2mm}'
+'.etqdoc.term .lab{border:0;border-radius:0;break-after:page;page-break-after:always}'
+'.etqdoc.term .lab:last-child{break-after:auto;page-break-after:auto}'
+'.etqdoc.a4 .sheet{width:210mm;height:297mm;display:grid;grid-template-columns:105mm 105mm;grid-template-rows:148.5mm 148.5mm;break-after:page;page-break-after:always;overflow:hidden}'
+'.etqdoc.a4 .sheet:last-child{break-after:auto;page-break-after:auto}'
+'.etqdoc.a4 .cell{display:grid;place-items:center;border:.2mm dashed #999}'
+'.etqdoc.a4 .lab{--lh:145mm}';
function etqLabel(o,loja){
  var d=new Date();
  return '<section class="lab"><div class="lt"><b>'+esc(o.coleta)+'</b><span>'+esc(o.canal)+'</span></div>'
   +'<div class="lbc">'+c128(o.codigo)+'<p>'+esc(o.codigo)+'</p></div>'
   +'<div class="lp"><b>Pedido '+esc(o.id)+'</b><p>'+esc(o.produto)+'</p></div>'
   +'<footer><span>'+esc(loja||'Skannio')+'<br>'+d.toLocaleDateString('pt-BR')+' '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+'</span><span style="text-align:right">Etiqueta interna.<br>Não substitui a etiqueta de envio.</span></footer></section>';
}
function etqDoc(list,fmt,loja){
  var labs=list.map(function(o){return etqLabel(o,loja);});
  if(fmt==='a4'){
    var sheets='';
    for(var i=0;i<labs.length;i+=4)sheets+='<div class="sheet">'+labs.slice(i,i+4).map(function(l){return '<div class="cell">'+l+'</div>';}).join('')+'</div>';
    return '<div class="etqdoc a4">'+sheets+'</div>';
  }
  return '<div class="etqdoc term">'+labs.join('')+'</div>';
}
function etqPageRule(fmt){return fmt==='a4'?'@page{size:A4;margin:0}':'@page{size:100mm 150mm;margin:0}';}
(function(){var st=document.createElement('style');st.id='etqCss';st.textContent=ETQ_CSS;document.head.appendChild(st);})();
function etqList(){
  var q=(ui.eq||'').toLowerCase();
  return ativos().filter(function(o){return (ui.ef==='all'||!o.etq)&&(!q||(o.id+' '+o.codigo+' '+o.produto+' '+o.canal+' '+o.coleta).toLowerCase().indexOf(q)>=0);});
}
function etqSelected(){return ativos().filter(function(o){return ui.esel[o.id];}).sort(function(a,b){return a.coleta<b.coleta?-1:a.coleta>b.coleta?1:(a.id<b.id?-1:1);});}
function etqRowsHTML(){
  var list=etqList();
  return {total:list.length,html:list.slice(0,150).map(function(o){
    return '<tr><td><input type="checkbox" data-etq="'+esc(o.id)+'"'+(ui.esel[o.id]?' checked':'')+' aria-label="Selecionar o pedido '+esc(o.id)+'"></td><td class="m">'+esc(o.id)+'</td><td>'+esc(o.canal)+'</td><td>'+esc(o.produto)+'</td><td>'+esc(o.coleta)+'</td><td>'+(o.etq?'<span class="st s1">Impressa '+fmtDT(o.etq)+'</span>':'<span class="st">Sem etiqueta</span>')+'</td></tr>';
  }).join('')||'<tr><td colspan="6" class="empty">'+(ui.ef==='all'?'Nenhum pedido encontrado.':'Todos os pedidos já têm etiqueta impressa. Mude o filtro para ver todos.')+'</td></tr>'};
}
function etqPrevHTML(){
  var sel=etqSelected(),o=sel[0]||etqList()[0];
  if(!o)return '<p class="hint">Importe os pedidos do dia para ver a etiqueta.</p>';
  return '<div class="prev">'+etqLabel(o,S.loja)+'</div><p class="hint">Prévia do pedido '+esc(o.id)+'.</p>';
}
function etqRefresh(rows){
  var n=etqSelected().length;
  if(rows){var r=etqRowsHTML();$('#etbody').innerHTML=r.html;}
  var c=$('#ecnt');if(c)c.textContent=n+(n===1?' marcada':' marcadas')+' de '+etqList().length+' na lista';
  var pv=$('#eprev');if(pv)pv.innerHTML=etqPrevHTML();
  var b=$('#eprint');if(b){b.textContent=n?'Imprimir '+n+(n===1?' etiqueta':' etiquetas'):'Imprimir';b.disabled=!n;}
  var f=$('#efile');if(f)f.disabled=!n;
}
function etqInBody(){
  var r=etqRowsHTML(),fmt=S.efmt||'term';
  return '<div class="note"><b>Etiqueta interna do pedido.</b> Leva o código que a bipagem lê, o canal e a gaiola, e serve para qualquer marketplace. Ela não substitui a etiqueta de envio: para essa, use a aba Etiquetas de envio.</div>'
   +'<div class="etqg"><section class="col">'
   +'<div class="tools"><input id="eq" type="search" placeholder="Buscar por pedido, código, produto ou gaiola" value="'+esc(ui.eq)+'" aria-label="Buscar pedidos"><select id="ef" aria-label="Filtrar"><option value="new"'+(ui.ef==='new'?' selected':'')+'>Sem etiqueta impressa</option><option value="all"'+(ui.ef==='all'?' selected':'')+'>Todos os pedidos</option></select></div>'
   +'<div class="acts"><button class="btn sm" data-act="etq-all">Marcar todas</button><button class="btn sm" data-act="etq-none">Desmarcar</button><span class="hint" id="ecnt"></span></div>'
   +'<div class="tbl-wrap"><table style="min-width:600px"><thead><tr><th></th><th>Pedido</th><th>Canal</th><th>Produto</th><th>Gaiola</th><th>Etiqueta</th></tr></thead><tbody id="etbody">'+r.html+'</tbody></table></div></section>'
   +'<aside class="card"><h3 class="disp">Impressão</h3>'
   +'<label class="field"><span>Formato</span><select id="efmt"><option value="term"'+(fmt==='term'?' selected':'')+'>Térmica 10 x 15 cm</option><option value="a4"'+(fmt==='a4'?' selected':'')+'>Folha A4, 4 por página</option></select></label>'
   +'<label class="field"><span>Nome da loja na etiqueta</span><input id="eloja" type="text" maxlength="40" value="'+esc(S.loja||'')+'" placeholder="Opcional"></label>'
   +'<div id="eprev"></div>'
   +'<div class="acts"><button class="btn pri" id="eprint" data-act="etq-print">Imprimir</button><button class="btn" id="efile" data-act="etq-file">Baixar arquivo</button></div>'
   +'<p class="hint">Se a janela de impressão não abrir aqui, baixe o arquivo e imprima por ele.</p></aside></div>';
}
function etqMark(ids){var now=Date.now();S.orders.forEach(function(o){if(ids.indexOf(o.id)>=0){o.etq=now;o.etqn=(o.etqn||0)+1;}});ui.esel={};save();}
function etqPrint(){
  var list=etqSelected();if(!list.length){toast('Marque ao menos um pedido.');return;}
  var fmt=S.efmt||'term';
  $('#printArea').innerHTML=etqDoc(list,fmt,S.loja);
  $('#pageStyle').textContent=etqPageRule(fmt);
  ui.printIds=list.map(function(o){return o.id;});
  document.body.classList.add('prt-on');
  try{window.print();}catch(x){document.body.classList.remove('prt-on');$('#printArea').innerHTML='';toast('A impressão está bloqueada aqui. Use Baixar arquivo.');}
}
window.addEventListener('afterprint',function(){
  if(!document.body.classList.contains('prt-on'))return;
  document.body.classList.remove('prt-on');$('#printArea').innerHTML='';
  if(ui.apIds){apPerguntar();return;}
  if(ui.eoIds&&ui.eoIds.length){printAsk({k:'eo',ids:ui.eoIds,re:ui.eoRe,fmt:ui.eoFmt});ui.eoIds=null;return;}
  if(ui.printIds&&ui.printIds.length){printAsk({k:'etq',ids:ui.printIds});ui.printIds=null;}
});
function etqFile(){
  var list=etqSelected();if(!list.length){toast('Marque ao menos um pedido.');return;}
  var fmt=S.efmt||'term',ids=list.map(function(o){return o.id;});
  var doc='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Etiquetas</title><style>'+ETQ_CSS+etqPageRule(fmt)+'html,body{margin:0;background:#fff}@media screen{body{padding:10mm;background:#ddd}.etqdoc .lab{margin:0 auto 8mm}}</style></head><body>'+etqDoc(list,fmt,S.loja)+'<script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script></body></html>';
  var done=function(){etqMark(ids);toast('Arquivo salvo. Abra e imprima.');if(ui.view==='etq')render();};
  if(window.claude&&window.claude.use){
    window.claude.use('downloads').then(function(d){
      if(!d){toast('Este ambiente não permite baixar arquivos.');return;}
      return d.save({filename:'etiquetas-skannio.html',data:doc}).then(done);
    }).catch(function(err){if(err&&err.code==='declined')return;toast('Não foi possível baixar o arquivo.');});
  }else{
    try{var u=URL.createObjectURL(new Blob([doc],{type:'text/html'})),a=document.createElement('a');a.href=u;a.download='etiquetas-skannio.html';document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(function(){URL.revokeObjectURL(u);},2000);done();}catch(x){toast('Não foi possível baixar o arquivo.');}
  }
}

/* ---------- Etiquetas oficiais: importação de PDF/ZPL, pareamento, impressão e conferência ---------- */
/* Portado do módulo de etiquetas (fontes, fila, conferência). Roda no navegador: as etiquetas ficam só neste aparelho (IndexedDB) e nada é enviado. */
var ELB=[],ELX={},elbReady=false;
function normC(c){return String(c==null?'':c).toUpperCase().replace(/[\s.\-]/g,'');}
var CODE_RE=[/\b[A-Z]{2}\d{9}[A-Z]{2}\b/g,/\bBR\d{12,14}[A-Z]?\b/g,/\bTBA\d{9,}\b/g,/\b\d{11}\b/g,/\b\d{14,16}\b/g,/\b(?=[A-Z0-9]*\d)[A-Z0-9]{8,24}\b/g];
function extractCodes(text){
  var t=String(text).toUpperCase().replace(/\s+/g,' '),seen={},out=[];
  CODE_RE.forEach(function(re){(t.match(re)||[]).forEach(function(c){if(!seen[c]&&out.length<80){seen[c]=1;out.push(c);}});});
  return out;
}
function elbIndex(){ELX={};ELB.forEach(function(e){e.codes.forEach(function(c){(ELX[c]=ELX[c]||[]).push(e);});});}
function elbLoad(){
  if(elbReady)return Promise.resolve();
  return fotoDB().then(function(db){return new Promise(function(res){
    var rq=db.transaction('etiquetas').objectStore('etiquetas').getAll();
    rq.onsuccess=function(){ELB=rq.result||[];elbIndex();elbReady=true;res();};
    rq.onerror=function(){elbReady=true;res();};
  });}).catch(function(){elbReady=true;});
}
function elbPut(list){
  return fotoDB().then(function(db){return new Promise(function(res,rej){var tx=db.transaction('etiquetas','readwrite'),st=tx.objectStore('etiquetas');list.forEach(function(x){st.put(x);});tx.oncomplete=res;tx.onerror=function(){rej(tx.error);};});}).catch(function(){});
}
function elbDel(ids){
  return fotoDB().then(function(db){return new Promise(function(res){var tx=db.transaction('etiquetas','readwrite'),st=tx.objectStore('etiquetas');if(ids==='all')st.clear();else ids.forEach(function(i){st.delete(i);});tx.oncomplete=res;tx.onerror=res;});}).catch(function(){});
}
/* Fontes em ordem de prioridade. O app pede "etiqueta do pedido X"; cada fonte sabe buscar. Uma fonte nova entra nesta lista. */
var ESRC=[
  {id:'arq',nome:'Arquivo (PDF/ZPL)',on:true,get:function(o){var ids=[normC(o.codigo),normC(o.id)],i,h;for(i=0;i<ids.length;i++){h=ELX[ids[i]];if(h&&h.length)return {e:h[0],code:ids[i],amb:h.length>1};}return null;}}
];
function eoResolve(o){
  var tried=[],i,s,r;
  for(i=0;i<ESRC.length;i++){
    s=ESRC[i];if(!s.on)continue;
    try{r=s.get(o);}catch(x){tried.push({s:s.nome,r:'erro: '+x.message});continue;}
    if(r)return {m:r,src:s.nome,tried:tried};
    tried.push({s:s.nome,r:'não encontrada'});
  }
  return {m:null,tried:tried};
}
/* Situação de cada pedido: pro (pronta), imp (impressa), fal (falhou), sem (sem etiqueta). */
function eoStatus(o){
  var r=eoResolve(o),eo=o.eo;
  if(eo&&eo.st==='impressa')return {k:'imp',r:r,eo:eo};
  if(!r.m)return {k:'sem',r:r,eo:eo};
  if(eo&&eo.st==='falhou')return {k:'fal',r:r,eo:eo};
  return {k:'pro',r:r,eo:eo};
}
function eoCounts(){
  var l=ativos(),c={t:l.length,pro:0,imp:0,fal:0,sem:0};
  l.forEach(function(o){c[eoStatus(o).k]++;});
  return c;
}
function eoList(){
  var q=(ui.oq||'').toLowerCase(),f=ui.of;
  return ativos().map(function(o){return {o:o,s:eoStatus(o)};}).filter(function(x){
    var k=x.s.k;
    if(f==='pro'&&k!=='pro'&&k!=='fal')return false;
    if(f==='imp'&&k!=='imp')return false;
    if(f==='sem'&&k!=='sem')return false;
    return !q||(x.o.id+' '+x.o.codigo+' '+x.o.produto+' '+x.o.canal+' '+x.o.coleta).toLowerCase().indexOf(q)>=0;
  });
}
function eoSelected(){
  return ativos().filter(function(o){return ui.osel[o.id];}).map(function(o){return {o:o,s:eoStatus(o)};})
    .filter(function(x){return x.s.k==='pro'||x.s.k==='fal';})
    .sort(function(a,b){return a.o.coleta<b.o.coleta?-1:a.o.coleta>b.o.coleta?1:(a.o.id<b.o.id?-1:1);});
}
function eoSplit(sel){
  var out={pdf:[],zpl:[]};
  sel.forEach(function(x){var m=x.s.r.m;if(!m)return;(m.e.fmt==='zpl'?out.zpl:out.pdf).push({o:x.o,m:m});});
  return out;
}
var EO_ST={pro:['s1','Pronta'],imp:['s2','Impressa'],fal:['zero','Falhou'],sem:['low','Sem etiqueta']};
function eoRowsHTML(){
  var list=eoList();
  return {total:list.length,html:list.slice(0,150).map(function(x){
    var o=x.o,s=x.s,m=s.r.m,k=s.k,can=(k==='pro'||k==='fal'),cell='',stx;
    if(m){cell='<span class="chip">'+(m.e.fmt==='zpl'?'ZPL':'PDF')+'</span> '+esc(m.e.file)+(m.e.fmt==='pdf'?', pág. '+(m.e.page+1):'');if(m.amb)cell+='<span class="eotried">Esse código aparece em mais de uma etiqueta. Usei a primeira.</span>';}
    else{cell='<span class="eotried">Tentado: '+(s.r.tried.length?s.r.tried.map(function(t){return esc(t.s)+' ('+esc(t.r)+')';}).join(', '):'nenhuma fonte ativa')+'</span>';}
    stx='<span class="st '+EO_ST[k][0]+'">'+EO_ST[k][1]+(k==='imp'&&s.eo.n>1?' '+s.eo.n+'×':'')+'</span>';
    if(k==='imp')stx+='<span class="eotried">'+esc(String(s.eo.by||'').split(' ')[0])+', '+fmtDT(s.eo.ts)+'</span>';
    if(k==='fal')stx+='<span class="eotried">'+esc(s.eo.err||'Erro ao imprimir')+'</span>';
    return '<tr><td><input type="checkbox" data-eo="'+esc(o.id)+'"'+(ui.osel[o.id]&&can?' checked':'')+(can?'':' disabled')+' aria-label="Selecionar o pedido '+esc(o.id)+'"></td><td><span class="m">'+esc(o.id)+'</span><span class="eotried">'+esc(o.canal)+'</span></td><td>'+esc(o.coleta)+'</td><td>'+cell+'</td><td>'+stx+'</td><td>'+(k==='imp'?'<button class="btn sm" data-act="eo-re" data-id="'+esc(o.id)+'">Reimprimir</button>':'')+'</td></tr>';
  }).join('')||'<tr><td colspan="6" class="empty">Nenhum pedido nesta lista.</td></tr>'};
}
function eoSumHTML(){
  var s=ui.eoSum;if(!s)return '';
  var t=s.labels+' etiquetas indexadas de '+s.files+(s.files===1?' arquivo':' arquivos')+'.';
  if(s.nocode)t+=' '+s.nocode+' sem código reconhecido, ignoradas.';
  return '<div class="'+(s.errors.length?'alert':'okbox')+'"><b>'+t+'</b>'+(s.errors.length?'<br>'+s.errors.map(function(e){return esc(e.file)+': '+esc(e.error);}).join('<br>'):'')+'</div>';
}
function eoRefresh(rows){
  if(!$('#eobody'))return;
  if(rows)$('#eobody').innerHTML=eoRowsHTML().html;
  var sp=eoSplit(eoSelected()),n=sp.pdf.length+sp.zpl.length,c=$('#eocnt');
  if(c)c.textContent=n+(n===1?' marcada':' marcadas')+' de '+eoList().length+' na lista';
  var a=$('#eopdf');if(a){a.textContent=sp.pdf.length?'Imprimir '+sp.pdf.length+' PDF':'Imprimir PDF';a.disabled=!sp.pdf.length;}
  var z=$('#eozpl');if(z){z.textContent=sp.zpl.length?'Baixar '+sp.zpl.length+' ZPL':'Baixar ZPL';z.disabled=!sp.zpl.length;}
}
function eoBody(){
  if(!elbReady){elbLoad().then(function(){if(ui.view==='etq'&&cur('etq','of')==='of')render();});return '<p class="hint">Carregando as etiquetas guardadas neste aparelho…</p>';}
  var c=eoCounts(),r=eoRowsHTML(),fmt=S.eofmt||'term',busy=ui.eoBusy;
  var pend=ativos().filter(function(o){return eoStatus(o).k==='sem';});
  var tem=ELB.length>0||c.imp>0;
  return '<section class="passo"><h2><span>1</span>Importar</h2>'
   +'<div class="drop" id="eodrop"><div><b>'+(tem?'Importar mais etiquetas':'Traga as etiquetas do marketplace')+'</b></div><span class="hint">Arraste para cá ou escolha PDF, ZPL ou TXT baixados do Mercado Livre, da Shopee ou do ERP.</span>'
   +'<div class="acts"><label class="btn pri" for="eofile">Escolher arquivos</label><input id="eofile" type="file" multiple accept=".pdf,.zpl,.txt,application/pdf,text/plain" hidden>'
   +(S.sample?'<button class="btn" data-act="eo-sample">Usar etiquetas de exemplo</button>':'')
   +(ELB.length?(ui.confirm==='eo-clear'?'<span class="confirm" style="margin:0"><span>Remover as '+ELB.length+' etiquetas importadas? Vai ser preciso importar os arquivos de novo.</span><button class="btn bad" data-act="eo-clear-do">Remover</button><button class="btn" data-act="close-cancel">Cancelar</button></span>':'<button class="btn" data-act="eo-clear">Remover etiquetas importadas</button>'):'')+'</div>'
   +'<span class="hint" id="eobusy" role="status">'+(busy?esc(busy):(ELB.length?ELB.length+' etiquetas guardadas neste aparelho.':''))+'</span></div>'
   +eoSumHTML()
   +'<details class="ajuda"><summary>Como funciona</summary><p>O Skannio lê o código de cada etiqueta, casa com o pedido e imprime na ordem das gaiolas. No PDF, cada página é uma etiqueta. No ZPL, cada bloco ^XA…^XZ. As etiquetas ficam só neste aparelho.</p></details></section>'
   +(!tem?'':'<section class="passo"><h2><span>2</span>Revisar</h2>'
   +'<div class="cols"><div class="tile"><span class="sub">Prontas para imprimir</span><span class="n">'+(c.pro+c.fal)+'</span></div><div class="tile"><span class="sub">Impressas</span><span class="n">'+c.imp+'</span></div><div class="tile"><span class="sub">Sem etiqueta</span><span class="n">'+c.sem+'</span></div></div>'
   +(c.fal?'<div class="alert">'+c.fal+(c.fal===1?' pedido falhou':' pedidos falharam')+' na impressão e não '+(c.fal===1?'conta como impresso':'contam como impressos')+'. Marque e imprima de novo.</div>':'')
   +(c.sem?'<div class="alert">'+c.sem+(c.sem===1?' pedido ainda está':' pedidos ainda estão')+' sem etiqueta: '+esc(pend.slice(0,6).map(function(o){return o.id;}).join(', '))+(pend.length>6?' e mais '+(pend.length-6):'')+'. Baixe o arquivo que falta e importe no passo 1.</div>':'')
   +'<div class="tools"><input id="eoq" type="search" placeholder="Buscar por pedido, código, produto ou gaiola" value="'+esc(ui.oq)+'" aria-label="Buscar pedidos"><select id="eof" aria-label="Filtrar">'+opts([['pro','A imprimir'],['imp','Impressas'],['sem','Sem etiqueta'],['all','Todos os pedidos']],ui.of)+'</select></div>'
   +'<div class="acts" style="margin-bottom:10px"><button class="btn sm" data-act="eo-all">Marcar todas</button><button class="btn sm" data-act="eo-none">Desmarcar</button><span class="hint" id="eocnt"></span></div>'
   +'<div class="tbl-wrap"><table style="min-width:640px"><thead><tr><th></th><th>Pedido</th><th>Gaiola</th><th>Etiqueta</th><th>Situação</th><th></th></tr></thead><tbody id="eobody">'+r.html+'</tbody></table></div></section>'
   +'<section class="passo impr"><h2><span>3</span>Imprimir</h2><div class="card">'
   +'<label class="field"><span>Formato do PDF</span><select id="eofmt">'+opts([['term','Térmica 10 x 15 cm'],['a4','Folha A4, 4 por página'],['a4f','Folha A4, 1 por página']],fmt)+'</select></label>'
   +'<div class="acts"><button class="btn pri" id="eopdf" data-act="eo-pdf">Imprimir PDF</button><button class="btn" id="eozpl" data-act="eo-zpl">Baixar ZPL</button></div>'
   +'<p class="hint">O ZPL baixa como .txt para o utilitário da impressora térmica. Para repetir uma etiqueta já impressa, use Reimprimir na lista.</p></div></section>');
}
function eoAjuda(){
  return '<div class="card" style="max-width:80ch"><h2 class="ct">De onde vem a etiqueta</h2><p>Baixe as etiquetas de envio no painel do canal ou do seu ERP e importe o arquivo em Etiquetas de envio. O Skannio lê o código de cada uma e liga ao pedido certo.</p></div>'
   +'<div class="card" style="max-width:80ch;margin-top:14px"><h2 class="ct">Antes da primeira impressão</h2><p><b>PDF.</b> Sai na térmica ou na A4, pela janela de impressão do navegador. Imprima uma e veja se o leitor lê.</p><p><b>ZPL.</b> É baixado como arquivo, para você enviar pelo programa da impressora.</p><p><b>PDF que é só imagem.</b> O Skannio tenta ler o código pela imagem. Se não achar, a etiqueta fica fora da lista.</p><p><b>Dados do comprador.</b> As etiquetas ficam só neste aparelho.</p></div>';
}
function viewEtq(){
  var s=cur('etq','of');
  return head('Etiquetas')+(apCfg().bloq&&s!=='au'?'<div class="alert">'+AP_BLOQ+'</div>':'')+subs('etq',[['of','Etiquetas de envio'],['in','Etiqueta interna'],['au','Impressão automática'+(apCfg().on?' ligada':'')],['fo','Ajuda']])+(s==='of'?eoBody():s==='in'?etqInBody():s==='au'?apCard():eoAjuda());
}
/* Importação */
var PDFJS_V='3.11.174';
function pdfjsLoad(){
  if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);
  return new Promise(function(res,rej){
    var bases=['vendor/pdfjs/','https://cdnjs.cloudflare.com/ajax/libs/pdf.js/'+PDFJS_V+'/'];
    (function tryB(i){
      if(i>=bases.length){rej(new Error('Não consegui carregar o leitor de PDF. Verifique a conexão.'));return;}
      var s=document.createElement('script'),base=bases[i];s.src=base+'pdf.min.js';
      s.onload=function(){try{window.pdfjsLib.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.js';res(window.pdfjsLib);}catch(e){rej(e);}};
      s.onerror=function(){s.remove();tryB(i+1);};
      document.head.appendChild(s);
    })(0);
  });
}
function bcRead(canvas){
  if(!window.BarcodeDetector)return zxCanvas(canvas);
  try{return new window.BarcodeDetector().detect(canvas).then(function(r){return r.map(function(x){return String(x.rawValue||'');});}).catch(function(){return [];});}catch(e){return Promise.resolve([]);}
}
function eoUid(){return 'L'+Date.now().toString(36)+Math.floor(Math.random()*1e6).toString(36);}
function readBuf(f){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(r.result);};r.onerror=function(){rej(new Error('Não consegui ler o arquivo.'));};r.readAsArrayBuffer(f);});}
function readTxt(f){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(String(r.result||''));};r.onerror=function(){rej(new Error('Não consegui ler o arquivo.'));};r.readAsText(f);});}
function eoPdfFile(f,sum,out){
  return readBuf(f).then(function(buf){return pdfjsLoad().then(function(lib){return lib.getDocument({data:new Uint8Array(buf)}).promise;});}).then(function(doc){
    var n=doc.numPages,i=1;
    function next(){
      if(i>n)return Promise.resolve();
      var pn=i++;
      ui.eoBusy=f.name+': página '+pn+' de '+n;var b=$('#eobusy');if(b)b.textContent=ui.eoBusy;
      return doc.getPage(pn).then(function(page){
        return page.getTextContent().then(function(tc){
          var codes=extractCodes(tc.items.map(function(it){return it.str;}).join(' '));
          var v1=page.getViewport({scale:1}),sc=Math.max(1,Math.min(4,1500/Math.max(v1.width,v1.height))),vp=page.getViewport({scale:sc});
          var cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
          return page.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise.then(function(){
            return (codes.length?Promise.resolve([]):bcRead(cv)).then(function(extra){
              extra.forEach(function(c){c=normC(c);if(c&&codes.indexOf(c)<0)codes.push(c);});
              if(!codes.length){sum.nocode++;return;}
              out.push({id:eoUid(),fmt:'pdf',file:f.name,page:pn-1,codes:codes,img:cv.toDataURL('image/png'),ts:Date.now()});
              sum.labels++;
            });
          });
        });
      }).then(next);
    }
    sum.files++;
    return next();
  });
}
function eoZplFile(f,sum,out){
  return readTxt(f).then(function(text){
    var blocks=text.match(/\^XA[\s\S]*?\^XZ/gi)||[];
    if(!blocks.length)throw new Error('Não encontrei etiquetas ZPL (^XA…^XZ) nesse arquivo.');
    sum.files++;
    blocks.forEach(function(bl,i){
      var fields=(bl.match(/\^FD[^\^]*\^FS/g)||[]).map(function(x){return x.slice(3,-3);}).join(' ');
      var codes=extractCodes(fields);
      if(!codes.length){sum.nocode++;return;}
      out.push({id:eoUid(),fmt:'zpl',file:f.name,page:i,codes:codes,zpl:bl,ts:Date.now()});
      sum.labels++;
    });
  });
}
function eoImport(files){
  var list=Array.prototype.slice.call(files||[]);if(!list.length)return;
  var sum={files:0,labels:0,nocode:0,errors:[]},out=[],names={};
  list.forEach(function(f){names[f.name]=1;});
  ui.eoBusy='Lendo arquivos…';var b=$('#eobusy');if(b)b.textContent=ui.eoBusy;
  var chain=elbLoad();
  list.forEach(function(f){
    chain=chain.then(function(){
      var ext=(f.name.split('.').pop()||'').toLowerCase();
      if(ext==='pdf')return eoPdfFile(f,sum,out);
      if(ext==='zpl'||ext==='txt')return eoZplFile(f,sum,out);
      throw new Error('Formato não aceito. Use PDF, ZPL ou TXT.');
    }).catch(function(err){sum.errors.push({file:f.name,error:err&&err.message?err.message:'Erro ao ler.'});});
  });
  chain.then(function(){
    var okN={};out.forEach(function(n){okN[n.file]=1;});
    var drop=ELB.filter(function(e){return okN[e.file];}).map(function(e){return e.id;});
    ELB=ELB.filter(function(e){return !okN[e.file];});
    return elbDel(drop).then(function(){return elbPut(out);});
  }).then(function(){
    ELB=ELB.concat(out);elbIndex();
    if(out.length)S.eoUsed=true;
    ui.eoSum=sum;ui.eoBusy='';save();
    if(sum.labels)toast(sum.labels+(sum.labels===1?' etiqueta importada.':' etiquetas importadas.'));
    if(ui.view==='etq')render();
  });
}
function eoSample(){
  var out=[],file='exemplo.zpl';
  S.orders.forEach(function(o,i){
    if(i%5===4)return;
    var z='^XA^CI28^FO30,30^A0N,70,70^FD'+o.coleta+'^FS^FO30,120^BCN,150,Y,N,N^FD'+o.codigo+'^FS^FO30,320^A0N,34,34^FD'+o.produto+'^FS^FO30,370^A0N,26,26^FDExemplo Skannio^FS^XZ';
    out.push({id:eoUid(),fmt:'zpl',file:file,page:out.length,codes:extractCodes(o.codigo),zpl:z,ts:Date.now()});
  });
  var drop=ELB.filter(function(e){return e.file===file;}).map(function(e){return e.id;});
  ELB=ELB.filter(function(e){return e.file!==file;});
  elbDel(drop).then(function(){return elbPut(out);}).then(function(){
    ELB=ELB.concat(out);elbIndex();S.eoUsed=true;ui.eoSum={files:1,labels:out.length,nocode:0,errors:[]};save();if(ui.view==='etq')render();
  });
}
/* Impressão e registro */
function eoMark(ids,re,fmt){
  var now=Date.now(),op=me?me.nome:'';
  S.orders.forEach(function(o){
    if(ids.indexOf(o.id)<0)return;
    var s=eoResolve(o),prev=o.eo||{};
    o.eo={st:'impressa',n:(prev.n||0)+1,ts:now,by:op,src:s.m?s.src:(prev.src||''),code:s.m?s.m.code:'',amb:!!(s.m&&s.m.amb),fmt:fmt||'',re:!!re};
  });
  S.eoUsed=true;ui.osel={};save();
}
function eoFail(ids,msg){
  var now=Date.now(),op=me?me.nome:'';
  S.orders.forEach(function(o){if(ids.indexOf(o.id)>=0){var p=o.eo||{};o.eo={st:'falhou',n:p.n||0,ts:now,by:op,err:msg};}});
  save();if(ui.view==='etq')render();
}
function eoPageRule(fmt){return fmt==='term'?'@page{size:100mm 150mm;margin:0}':'@page{size:A4;margin:0}';}
function eoDoc(imgs,fmt){
  var labs=imgs.map(function(u){return '<section class="ol"><img src="'+u+'" alt=""></section>';});
  if(fmt==='a4'){
    var sheets='',i;
    for(i=0;i<labs.length;i+=4)sheets+='<div class="sheet">'+labs.slice(i,i+4).map(function(l){return '<div class="cell">'+l+'</div>';}).join('')+'</div>';
    return '<div class="etqdoc a4 eo">'+sheets+'</div>';
  }
  if(fmt==='a4f')return '<div class="etqdoc a4f eo">'+labs.join('')+'</div>';
  return '<div class="etqdoc term eo">'+labs.join('')+'</div>';
}
function eoPrintPdf(items,re){
  if(!items.length){toast('Marque ao menos um pedido com etiqueta em PDF.');return;}
  var fmt=S.eofmt||'term',ids=items.map(function(x){return x.o.id;});
  $('#printArea').innerHTML=eoDoc(items.map(function(x){return x.m.e.img;}),fmt);
  $('#pageStyle').textContent=eoPageRule(fmt);
  ui.eoIds=ids;ui.eoRe=!!re;ui.eoFmt=fmt;
  document.body.classList.add('prt-on');
  try{window.print();}catch(x){document.body.classList.remove('prt-on');$('#printArea').innerHTML='';ui.eoIds=null;eoFail(ids,'Impressão bloqueada neste ambiente');toast('A impressão está bloqueada aqui. Tente de novo ou use o app de computador.');}
}
function eoSave(name,data,type){
  if(window.claude&&window.claude.use){
    return window.claude.use('downloads').then(function(d){
      if(!d)throw {code:'unavailable'};
      return d.save({filename:name,data:data});
    });
  }
  return new Promise(function(res,rej){
    try{var u=URL.createObjectURL(new Blob([data],{type:type||'text/plain'})),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(function(){URL.revokeObjectURL(u);},2000);res();}catch(x){rej({code:'unavailable'});}
  });
}
function eoDownloadZpl(items,re){
  if(!items.length){toast('Marque ao menos um pedido com etiqueta em ZPL.');return;}
  var ids=items.map(function(x){return x.o.id;}),data=items.map(function(x){return x.m.e.zpl;}).join('\n');
  eoSave('etiquetas-zpl-skannio.txt',data,'text/plain').then(function(){
    eoMark(ids,re,'zpl');toast('Arquivo ZPL salvo. Envie para a impressora térmica.');if(ui.view==='etq')render();
  }).catch(function(err){
    if(err&&err.code==='declined')return;
    eoFail(ids,'Não foi possível salvar o arquivo');toast('Não foi possível baixar o arquivo.');
  });
}
function eoReprint(id){
  var o=S.orders.filter(function(x){return x.id===id;})[0];if(!o)return;
  var s=eoStatus(o);if(!s.r.m){toast('A etiqueta desse pedido não está mais nas importadas.');return;}
  var it=[{o:o,m:s.r.m}];
  if(s.r.m.e.fmt==='zpl')eoDownloadZpl(it,true);else eoPrintPdf(it,true);
}
/* Conferência no galpão: pedidos com etiqueta oficial impressa que ainda não foram bipados. */
function eoFalta(){return ativos().filter(function(o){return o.eo&&o.eo.st==='impressa'&&o.etapa!==2;});}

var SUBDEF={est:'e',vendas:'r',dev:'r',compras:'r',fin:'r'};
function subOf(v){return ui.sub[v]||SUBDEF[v];}
function lbl(list,v){for(var i=0;i<list.length;i++){if(list[i][0]===v)return list[i][1];}return v;}
function fmtDT(ts){var d=new Date(ts);return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});}
function mval(o,k){return esc((ui[o]&&ui[o][k])||'');}
function opts(list,sel){return list.map(function(x){var v=Array.isArray(x)?x[0]:x,l=Array.isArray(x)?x[1]:x;return '<option value="'+esc(v)+'"'+(String(sel)===String(v)?' selected':'')+'>'+esc(l)+'</option>';}).join('');}
function fb(kind){beep(kind);flash(kind);}
function paint(el,r,idle){
  if(!el)return;
  if(!r){el.className='res idle';el.innerHTML=rmHTML('idle')+'<div class="t">Pronto para bipar</div><div>'+esc(idle)+'</div>';return;}
  el.className='res '+r.tone;movRes(el,r);
  el.innerHTML=rmHTML(r.tone)+'<div class="t">'+esc(r.title)+'</div><div class="big">'+esc(r.big)+'</div>'+r.lines.map(function(l){return '<div>'+esc(l)+'</div>';}).join('');
}
var IDLE2={'est:i':'Bipe cada unidade que está na prateleira. Ao final, ajuste só o que deu diferença.','est:e':'Bipe cada produto que está chegando. Cada bipe soma 1 unidade na entrada.','vendas:b':'Bipe cada produto vendido no balcão. O estoque baixa quando você finalizar.','dev:r':'Bipe o rastreio da etiqueta de devolução ou o número do pedido.'};
function paintRes2(){paint($('#res2'),ui.res2,IDLE2[ui.view+':'+subOf(ui.view)]||'');}
function toolbar(ph,filter){return '<div class="tools"><input id="fq" type="search" placeholder="'+esc(ph)+'" value="'+esc(ui.fq)+'" aria-label="Buscar">'+(filter?'<select id="ff" aria-label="Filtrar">'+opts(filter,ui.ff)+'</select>':'')+'</div>';}
function tableShell(heads,r){return '<div class="acts" style="justify-content:space-between;margin-bottom:8px"><p class="hint" id="fcnt">'+r.total+' registros'+(r.total>200?' (mostrando 200)':'')+'</p><button class="btn sm" data-act="tbl-csv">Exportar CSV</button></div><div class="tbl-wrap"><table><thead><tr>'+heads.map(function(h){return '<th>'+h+'</th>';}).join('')+'</tr></thead><tbody id="ftbody">'+r.html+'</tbody></table></div>';}
function noRows(n){return '<tr><td colspan="'+n+'" class="empty">Nada por aqui ainda.</td></tr>';}
function match(q,s){return !q||s.toLowerCase().indexOf(q)>=0;}
function rowsSaldo(){
  var rs=reservas(),q=(ui.fq||'').toLowerCase(),list=S.products.filter(function(p){return match(q,p.sku+' '+p.nome+' '+p.ean)&&(!ui.ff||p.saldo<=p.minimo);});
  return {total:list.length,html:list.slice(0,LIM).map(function(p){var c=p.saldo<=0?'zero':p.saldo<=p.minimo?'low':'s2',t=p.saldo<=0?'Zerado':p.saldo<=p.minimo?'Baixo':'OK';return '<tr><td class="m">'+esc(p.sku)+'</td><td>'+esc(p.nome)+'</td><td class="m">'+esc(p.ean)+'</td><td class="m"><b>'+p.saldo+'</b></td><td class="m">'+(rs[p.sku]||0)+'</td><td class="m"><b class="'+(p.saldo-(rs[p.sku]||0)<0?'neg':'')+'">'+(p.saldo-(rs[p.sku]||0))+'</b></td><td class="m">'+p.minimo+'</td><td><span class="st '+c+'">'+t+'</span></td><td><button class="btn sm" data-act="prod" data-id="'+esc(p.sku)+'">'+(me.perfil==='admin'?'Editar ou contar':'Contar')+'</button></td></tr>';}).join('')||noRows(9)};
}
function rowsMov(){
  var q=(ui.fq||'').toLowerCase(),list=S.movs.filter(function(m){var p=prodBySku(m.sku);return (!ui.ff||m.tipo===ui.ff)&&match(q,m.sku+' '+(p?p.nome:'')+' '+m.ref);});
  return {total:list.length,html:list.slice(0,LIM).map(function(m){var p=prodBySku(m.sku);return '<tr><td class="m">'+fmtDT(m.ts)+'</td><td>'+lbl(MOVT,m.tipo)+'</td><td class="m">'+esc(m.sku)+'</td><td>'+esc(p?p.nome:'')+'</td><td class="m"><b>'+(m.qtd>0?'+':'')+m.qtd+'</b></td><td>'+esc(m.ref)+'</td><td>'+esc(String(m.op).split(' ')[0])+'</td></tr>';}).join('')||noRows(7)};
}
function vRange(){var a=ui.vd1?new Date(ui.vd1+'T00:00:00').getTime():0,b=ui.vd2?new Date(ui.vd2+'T00:00:00').getTime()+864e5:Infinity;return [a,b];}
function vendasFilt(){var q=(ui.fq||'').toLowerCase(),r=vRange();return S.sales.filter(function(s){return s.ts>=r[0]&&s.ts<r[1]&&(!ui.ff||s.canal===ui.ff)&&match(q,s.id+' '+s.pedido+' '+s.produto+' '+s.sku);});}
function vSumHTML(){var l=vendasFilt(),r=resumo(l);return 'No filtro: <b>'+brl(r.fat)+'</b> em '+r.n+' vendas, '+r.un+' unidades. Lucro estimado: <b>'+brl(r.lucro)+'</b> ('+pctf(r.mg)+').';}
function rowsVendas(){
  var list=vendasFilt();
  return {total:list.length,html:list.slice(0,LIM).map(function(s){return '<tr><td class="m">'+fmtDT(s.ts)+'</td><td class="m">'+esc(s.pedido||s.id)+'</td><td>'+esc(s.canal)+'</td><td>'+esc(s.produto)+'</td><td class="m">'+s.qtd+'</td><td class="m"><b>'+brl(s.valor)+'</b></td></tr>';}).join('')||noRows(6)};
}
function rowsFila(){
  var q=(ui.fq||'').toLowerCase(),list=S.returns.filter(function(r){return (!ui.ff||r.status===ui.ff)&&match(q,r.id+' '+r.pedido+' '+r.produto+' '+r.motivo+' '+r.codigo);});
  return {total:list.length,html:list.slice(0,LIM).map(function(r){
    var act=r.status==='Em análise'?'<span class="acts"><button class="btn sm" data-act="dev-fin" data-id="'+r.id+'" data-d="estoque">Ao estoque</button><button class="btn sm" data-act="dev-fin" data-id="'+r.id+'" data-d="descarte">Descartar</button><button class="btn sm" data-act="dev-fin" data-id="'+r.id+'" data-d="fornecedor">Fornecedor</button></span>':'<span class="hint">—</span>';
    return '<tr><td class="m">'+fmtDT(r.ts)+'</td><td class="m">'+esc(r.pedido||r.id)+'</td><td>'+esc(r.produto)+'</td><td>'+esc(r.motivo)+'</td><td>'+esc(lbl(CONDS,r.condicao))+'</td><td>'+esc(lbl(DESTS,r.destino))+'</td><td><span class="st '+(r.status==='Concluída'?'s2':'s1')+'">'+r.status+'</span></td><td>'+(r.fotos&&r.fotos.length?'<button class="btn sm" data-act="foto-ver" data-id="'+r.id+'">Ver ('+r.fotos.length+')</button>':'<span class="hint">—</span>')+'</td><td>'+act+'</td></tr>';
  }).join('')||noRows(9)};
}
function rowsFor(){var k=ui.view+':'+subOf(ui.view);return {'est:s':rowsSaldo,'est:m':rowsMov,'vendas:l':rowsVendas,'dev:f':rowsFila,'fin:c':rowsContas}[k];}
function refreshRows(){var f=rowsFor();if(!f)return;var r=f();var vs=$('#vsum');if(vs)vs.innerHTML=vSumHTML();$('#ftbody').innerHTML=r.html;$('#fcnt').textContent=r.total+' registros'+(r.total>200?' (mostrando 200)':'');}

/* Estoque */
function entScan(raw){
  var code=String(raw||'').trim();if(!code)return;
  var p=prodByCode(code);
  if(!p){ui.entUnknown=code;ui.res2={tone:'bad',title:'Não cadastrado',big:'Produto desconhecido',lines:['O código '+code+' não está no cadastro.','Cadastre o produto e bipe de novo.']};fb('bad');render();return;}
  var l=ui.ent.filter(function(x){return x.sku===p.sku;})[0];
  if(l)l.qtd++;else{l={sku:p.sku,qtd:1};ui.ent.push(l);}
  ui.entUnknown='';
  ui.res2={tone:'ok',title:'+1 na entrada',big:p.nome,lines:['SKU '+p.sku+'. Saldo atual: '+p.saldo+'.',l.qtd+(l.qtd===1?' unidade':' unidades')+' nesta entrada.']};
  fb('ok');render();
}
function entDo(){
  if(!ui.ent.length)return;
  var doc=(ui.entm.doc||'').trim()||'Entrada manual',n=0;
  ui.ent.forEach(function(l){mov('entrada',l.sku,l.qtd,doc);n+=l.qtd;});
  save();ui.ent=[];ui.entm={doc:''};ui.entUnknown='';
  ui.res2={tone:'ok',title:'Entrada lançada',big:n+' unidades no estoque',lines:['O saldo novo já aparece em Saldo.']};
  render();toast('Entrada lançada: '+n+' unidades');
}
function viewEst(){
  var s=subOf('est'),body='';
  if(s==='e'){
    var total=ui.ent.reduce(function(a,l){return a+l.qtd;},0);
    var rows=ui.ent.map(function(l,i){var p=prodBySku(l.sku);return '<tr><td class="m">'+esc(l.sku)+'</td><td>'+esc(p?p.nome:l.sku)+'</td><td><input class="qty" type="number" min="1" step="1" value="'+l.qtd+'" data-act="entqty" data-i="'+i+'" aria-label="Quantidade de '+esc(l.sku)+'"></td><td><button class="btn sm" data-act="ent-del" data-i="'+i+'">Remover</button></td></tr>';}).join('');
    body='<div class="bip"><div class="col"><section class="card lbl"><div class="cell"><form id="entForm" class="scan" autocomplete="off"><label class="field"><span>Código de barras do produto</span><input id="entIn" data-scan type="text" autocomplete="off" spellcheck="false" placeholder="Bipe cada unidade que chegou"></label></form>'
     +(ui.entUnknown?'<div class="acts"><button class="btn sm pri" data-act="go-newprod">Cadastrar o código '+esc(ui.entUnknown)+'</button></div>':'')+'</div>'
     +'<div id="res2" class="res idle" aria-live="assertive"></div></section>'
     +(S.sample?'<div class="try">Testar sem leitor: <button class="btn sm" data-act="ent-sim">Produto de exemplo</button></div>':'')+'</div>'
     +'<aside class="card"><h3 class="disp">Itens desta entrada</h3>'
     +(rows?'<div class="tbl-wrap"><table style="min-width:420px"><thead><tr><th>SKU</th><th>Produto</th><th>Qtd</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="hint">Cada bipe soma 1 unidade aqui.</p>')
     +'<label class="field"><span>Nota fiscal ou fornecedor <span class="hint">(opcional)</span></span><input type="text" data-m="entm.doc" value="'+mval('entm','doc')+'" maxlength="60"></label>'
     +'<div class="acts"><button class="btn pri" data-act="ent-do"'+(rows?'':' disabled')+'>Lançar entrada ('+total+' un.)</button><button class="btn" data-act="ent-clear"'+(rows?'':' disabled')+'>Limpar</button></div></aside></div>';
  }else if(s==='s'){
    var un=0,val=0,low=0;S.products.forEach(function(p){if(p.kit)return;un+=p.saldo;val+=p.saldo*p.custo;if(p.saldo<=p.minimo)low++;});
    body='<div class="cols"><div class="tile"><span class="sub">Produtos</span><span class="n">'+S.products.length+'</span></div><div class="tile"><span class="sub">Unidades</span><span class="n">'+un+'</span></div><div class="tile"><span class="sub">Valor a custo</span><span class="n sm">'+brl(val)+'</span></div><div class="tile"><span class="sub">Abaixo do mínimo</span><span class="n">'+low+'</span></div></div>'
     +toolbar('Buscar por SKU, produto ou código',[['','Todos os produtos'],['low','Só abaixo do mínimo']])+tableShell(['SKU','Produto','Código (EAN)','Saldo','Reservado','Disponível','Mínimo','Situação',''],rowsSaldo());
  }else if(s==='m'){
    body=toolbar('Buscar por SKU, produto ou referência',[['','Todos os tipos']].concat(MOVT))+tableShell(['Data','Tipo','SKU','Produto','Qtd','Referência','Usuário'],rowsMov());
  }else if(s==='d'){body=GS.deps();
  }else if(s==='i'){body=invBody();
  }else if(s==='a'){body=abcBody();
  }else if(s==='c'){body=cadBody();
  }else{
    body='<form class="card formcard" data-form="newprod"><h3 class="disp">Novo produto</h3><div class="form3">'
     +'<label class="field"><span>Nome</span><input type="text" data-m="np.nome" value="'+mval('np','nome')+'" maxlength="80"></label>'
     +'<label class="field"><span>SKU</span><input type="text" data-m="np.sku" value="'+mval('np','sku')+'" maxlength="20" placeholder="ex.: DC-011"></label>'
     +'<label class="field"><span>Código de barras (EAN)</span><input type="text" inputmode="numeric" data-m="np.ean" value="'+mval('np','ean')+'" maxlength="14"></label>'
     +'<label class="field"><span>Preço de venda (R$)</span><input type="text" inputmode="decimal" data-m="np.preco" value="'+mval('np','preco')+'"></label>'
     +'<label class="field"><span>Custo (R$)</span><input type="text" inputmode="decimal" data-m="np.custo" value="'+mval('np','custo')+'"></label>'
     +'<label class="field"><span>Estoque mínimo</span><input type="text" inputmode="numeric" data-m="np.minimo" value="'+mval('np','minimo')+'"></label>'
     +'<label class="field"><span>Saldo inicial</span><input type="text" inputmode="numeric" data-m="np.saldo" value="'+mval('np','saldo')+'"></label></div>'
     +'<div id="np_err" class="err" hidden></div><div class="acts"><button class="btn pri" type="submit">Cadastrar produto</button></div></form>';
  }
  return head('Estoque','Entrada por bipe, saldo por produto e histórico de movimentações.')+subs('est',[['e','Entrada por bipe'],['s','Saldo'],['d','Depósitos'],['i','Inventário'],['a','Curva ABC'],['m','Movimentações'],['c','Preços e custos'],['n','Novo produto']])+body;
}
function doNewProd(){
  var n=ui.np,nome=(n.nome||'').trim(),sku=(n.sku||'').trim().toUpperCase(),ean=(n.ean||'').trim(),preco=num(n.preco),custo=n.custo?num(n.custo):0,min=n.minimo?num(n.minimo):0,saldo=n.saldo?num(n.saldo):0;
  if(nome.length<2){showErr('#np_err','Informe o nome do produto.');return;}
  if(!/^[A-Z0-9._-]{2,20}$/.test(sku)){showErr('#np_err','SKU: 2 a 20 caracteres, só letras, números, ponto, hífen ou sublinhado.');return;}
  if(!/^\d{8,14}$/.test(ean)){showErr('#np_err','O código de barras tem de 8 a 14 dígitos.');return;}
  if(!(preco>0)){showErr('#np_err','Informe o preço de venda.');return;}
  if(isNaN(custo)||custo<0||isNaN(min)||min<0||isNaN(saldo)||saldo<0){showErr('#np_err','Custo, mínimo e saldo devem ser números positivos.');return;}
  if(prodBySku(sku)){showErr('#np_err','Já existe um produto com esse SKU.');return;}
  if(prodByCode(ean)){showErr('#np_err','Esse código de barras já está cadastrado.');return;}
  var p={sku:sku,nome:nome,ean:ean,preco:preco,custo:custo,minimo:Math.round(min),saldo:0};
  S.products.push(p);
  if(saldo>0)mov('entrada',sku,Math.round(saldo),'Saldo inicial');
  save();ui.np={};ui.entUnknown='';ui.sub.est='s';render();toast('Produto cadastrado');
}

/* Vendas */
function startOfDay(d){var x=new Date(d);x.setHours(0,0,0,0);return x.getTime();}
function dayKey(d){var x=new Date(d);return x.getFullYear()+'-'+(x.getMonth()+1)+'-'+x.getDate();}
function salesSince(days){var from=startOfDay(Date.now())-(days-1)*864e5;return S.sales.filter(function(s){return s.ts>=from;});}
function sumV(list){return list.reduce(function(a,s){return a+s.valor;},0);}
function niceStep(v){var p=Math.pow(10,Math.floor(Math.log(v)/Math.LN10)),n=v/p;return (n<=1?1:n<=2?2:n<=5?5:10)*p;}
function kfmt(v){return v>=1000?(v/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' mil':String(v);}
function chartDias(N){
  var base=new Date();base.setHours(0,0,0,0);var days=[],m={};
  for(var i=N-1;i>=0;i--){var d=new Date(base);d.setDate(d.getDate()-i);var o={k:dayKey(d),dd:N>14?d.getDate()+'/'+(d.getMonth()+1):d.getDate(),t:0,n:fmtDT(d).slice(0,5)};days.push(o);m[o.k]=o;}
  S.sales.forEach(function(s){var o=m[dayKey(s.ts)];if(o)o.t+=s.valor;});
  var max=0;days.forEach(function(o){if(o.t>max)max=o.t;});
  if(!max)return '<p class="empty">Sem vendas neste período.</p>';
  var step=niceStep(max/3),n=Math.ceil(max/step),top=n*step,peq=window.innerWidth<=640,W=peq?380:900,H=peq?230:260,L=peq?48:58,R=8,T=26,B=28,pw=W-L-R,ph=H-T-B,bw=pw/N,cada=Math.ceil(N/(peq?7:14)),g='',bars='';
  for(var k=0;k<=n;k++){var v=k*step,y=T+ph-(v/top)*ph;g+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y+'" y2="'+y+'" style="stroke:var(--line)"/><text x="'+(L-8)+'" y="'+(y+4)+'" text-anchor="end">'+kfmt(v)+'</text>';}
  days.forEach(function(o,i){var h=(o.t/top)*ph,x=L+i*bw+bw*.19,w=bw*.62,y=T+ph-h,td=i===N-1;bars+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+Math.max(h,1)+'" rx="2" style="fill:'+(td?'var(--lime)':'var(--line2)')+(td?';stroke:var(--edge);stroke-width:1.5':'')+'"><title>'+o.n+': '+brl(o.t)+'</title></rect>'+((N-1-i)%cada===0?'<text x="'+(x+w/2)+'" y="'+(H-10)+'" text-anchor="middle">'+o.dd+'</text>':'');});
  /* O valor de hoje fica acima das barras vizinhas para não encostar nelas. */
  var viz=Math.max.apply(null,days.slice(-Math.ceil(80/bw)-1).map(function(o){return o.t;}));
  if(days[N-1].t>0)bars+='<text x="'+(W-R)+'" y="'+Math.max(12,T+ph-(viz/top)*ph-8)+'" text-anchor="end" style="fill:var(--ink);font-weight:600">Hoje '+brl(days[N-1].t)+'</text>';
  return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Faturamento por dia nos últimos '+N+' dias">'+g+bars+'</svg>';
}
function countBy(list,fn){var m={};list.forEach(function(x){var k=fn(x);m[k]=(m[k]||0)+1;});return Object.keys(m).map(function(k){return [k,m[k]];}).sort(function(a,b){return b[1]-a[1];});}
function barsHTML(pairs,fmt){
  if(!pairs.length)return '<p class="hint">Sem dados ainda.</p>';
  var max=pairs[0][1];
  return '<div class="hb">'+pairs.map(function(p){return '<div class="r"><span>'+esc(p[0])+'</span><div class="bar2"><i style="width:'+Math.max(2,Math.round(p[1]/max*100))+'%"></i></div><b>'+(fmt?fmt(p[1]):p[1])+'</b></div>';}).join('')+'</div>';
}
function cartScan(raw){
  var code=String(raw||'').trim();if(!code)return;
  var p=prodByCode(code);
  if(!p){ui.res2={tone:'bad',title:'Não cadastrado',big:'Produto desconhecido',lines:['O código '+code+' não está no cadastro de Estoque.']};fb('bad');render();return;}
  var l=ui.cart.filter(function(x){return x.sku===p.sku;})[0];
  if(l)l.qtd++;else ui.cart.push({sku:p.sku,qtd:1});
  var q=(l?l.qtd:1),low=p.saldo<q;
  ui.res2={tone:low?'warn':'ok',title:low?'Saldo baixo':'No carrinho',big:p.nome,lines:[brl(precoDe(p,ui.cartm.canal))+'. Saldo: '+p.saldo+(low?', menos do que tem no carrinho.':'.')]};
  fb(low?'warn':'ok');render();
}
/* Soma o que os itens tiram de cada produto, abrindo os kits: o componente vendido também avulso conta duas vezes. */
function semSaldo(l){
  var usa={};l.forEach(function(i){var p=prodBySku(i.sku);if(p)(p.kit||[{sku:p.sku,qtd:1}]).forEach(function(c){usa[c.sku]=(usa[c.sku]||0)+c.qtd*i.qtd;});});
  return Object.keys(usa).map(prodBySku).filter(function(p){return p&&p.saldo<usa[p.sku];}).map(function(p){return p.nome+' (saldo '+p.saldo+')';});
}
function cartDo(force){
  if(!ui.cart.length)return;
  var sem=semSaldo(ui.cart);
  if(sem.length&&!(force&&me.perfil==='admin')){
    ui.confirm=me.perfil==='admin'?'semsaldo':null;
    ui.res2={tone:'bad',title:'Sem saldo',big:'Venda não registrada',lines:[sem.join(', '),me.perfil==='admin'?'Confira o produto ou confirme a venda mesmo assim.':'Só o administrador pode vender sem saldo.']};
    fb('bad');render();return;
  }
  var ts=Date.now(),ped=(ui.cartm.pedido||'').trim(),tot=0;
  ui.cart.forEach(function(l,i){var p=prodBySku(l.sku);if(!p)return;var v=Math.round(precoDe(p,ui.cartm.canal)*l.qtd*100)/100;tot+=v;S.sales.unshift({id:'V'+rid()+i,ts:ts,canal:ui.cartm.canal,sku:p.sku,produto:p.nome,qtd:l.qtd,valor:v,custo:p.custo,pedido:ped,op:me.nome});mov('venda',p.sku,-l.qtd,ped||'Balcão');});
  save();ui.cart=[];ui.cartm.pedido='';ui.confirm=null;
  ui.res2={tone:sem.length?'warn':'ok',title:'Venda registrada',big:brl(tot),lines:sem.length?['Saldo insuficiente em: '+sem.join(', ')+'. Confira o estoque.']:['Estoque atualizado.']};
  render();
}
function viewVendas(){
  var s=subOf('vendas'),body='';
  if(s==='r'){
    var N=ui.per||14,hoje0=startOfDay(Date.now()),ini=startOfDay(new Date(new Date(hoje0).setDate(new Date(hoje0).getDate()-N+1))),dur=Date.now()-ini,iniA=startOfDay(new Date(new Date(ini).setDate(new Date(ini).getDate()-N)));
    var m=S.sales.filter(function(x){return x.ts>=ini;}),a=S.sales.filter(function(x){return x.ts>=iniA&&x.ts<=iniA+dur;}),h=salesSince(1);
    var tem=S.sales.some(function(x){return x.ts<ini;});
    function vr(x,y){if(!tem||!y)return 'Sem período anterior para comparar';var p=Math.round((x/y-1)*100);return (p>0?'+':'')+p+'% contra os '+N+' dias anteriores';}
    var cst=saleCusto;
    var tk=m.length?sumV(m)/m.length:0,tka=a.length?sumV(a)/a.length:0,luc=sumV(m)-m.reduce(function(t,x){return t+cst(x);},0);
    var cn={};m.forEach(function(x){var c=cn[x.canal]=cn[x.canal]||{v:0,l:0};c.v+=x.valor;c.l+=x.valor-cst(x);});
    var canais=Object.keys(cn).sort(function(p,q){return cn[q].v-cn[p].v;});
    var tp={};m.forEach(function(x){tp[x.produto]=(tp[x.produto]||0)+x.qtd;});
    var top=Object.keys(tp).map(function(k){return [k,tp[k]];}).sort(function(p,q){return q[1]-p[1];}).slice(0,5);
    var d1=new Date();d1.setDate(1);var mes=sumV(S.sales.filter(function(x){return x.ts>=startOfDay(d1);}));
    body='<div class="tools"><select id="per" aria-label="Período" style="flex:none">'+opts([[7,'Últimos 7 dias'],[14,'Últimos 14 dias'],[30,'Últimos 30 dias'],[90,'Últimos 90 dias']],N)+'</select></div>'
     +'<div class="cols"><div class="tile"><span class="sub">Faturamento</span><span class="n sm">'+brl(sumV(m))+'</span><span class="x">'+vr(sumV(m),sumV(a))+'</span></div><div class="tile"><span class="sub">Vendas</span><span class="n sm">'+m.length+'</span><span class="x">'+vr(m.length,a.length)+'</span></div><div class="tile"><span class="sub">Ticket médio</span><span class="n sm">'+brl(tk)+'</span><span class="x">'+vr(tk,tka)+'</span></div><div class="tile"><span class="sub">Lucro bruto estimado</span><span class="n sm">'+brl(luc)+'</span><span class="x">Preço menos custo, sem taxas e frete</span></div></div>'
     +'<div class="card"><h2 class="disp ct">Faturamento por dia</h2>'+chartDias(N)+'</div>'
     +'<div class="two"><div class="card"><h2 class="disp ct">Por canal</h2>'+(canais.length?'<table class="mini"><thead><tr><th>Canal</th><th>Faturamento</th><th>Margem</th></tr></thead><tbody>'+canais.map(function(k){var c=cn[k];return '<tr><td>'+esc(k)+bar(c.v,cn[canais[0]].v)+'</td><td class="m">'+brl(c.v)+'</td><td class="m">'+pct(c.l,c.v)+'%</td></tr>';}).join('')+'</tbody></table>':'<p class="hint">Sem dados ainda.</p>')+'</div><div class="card"><h2 class="disp ct">Mais vendidos, em unidades</h2>'+barsHTML(top)+'</div>'
     +'<div class="card"><h2 class="disp ct">Meta do mês</h2><p class="total">'+brl(mes)+'</p>'+(S.meta?bar(Math.min(mes,S.meta),S.meta)+'<p class="hint">'+pct(mes,S.meta)+'% de '+brl(S.meta)+'. '+(mes<S.meta?'Faltam '+brl(S.meta-mes)+'.':'Meta batida.')+'</p>':'<p class="hint">Defina uma meta para acompanhar o mês.</p>')+(me.perfil==='admin'?'<label class="field"><span>Meta (R$)</span><input id="meta" type="text" inputmode="decimal" value="'+(S.meta?S.meta.toLocaleString('pt-BR'):'')+'"></label>':'')+'</div></div>';
  }else if(s==='b'){
    var tot=0,rows=ui.cart.map(function(l,i){var p=prodBySku(l.sku);var v=p?Math.round(precoDe(p,ui.cartm.canal)*l.qtd*100)/100:0;tot+=v;return '<tr><td>'+esc(p?p.nome:l.sku)+'</td><td><span class="acts" style="flex-wrap:nowrap"><button class="btn sm" data-act="cart-q" data-i="'+i+'" data-d="-1" aria-label="Menos um">−</button><b class="mono">'+l.qtd+'</b><button class="btn sm" data-act="cart-q" data-i="'+i+'" data-d="1" aria-label="Mais um">+</button></span></td><td class="m">'+brl(v)+'</td><td><button class="btn sm" data-act="cart-del" data-i="'+i+'">Remover</button></td></tr>';}).join('');
    body='<div class="bip"><div class="col"><section class="card lbl"><div class="cell"><form id="vndForm" class="scan" autocomplete="off"><label class="field"><span>Código de barras do produto vendido</span><input id="vndIn" data-scan type="text" autocomplete="off" spellcheck="false" placeholder="Bipe cada produto"></label></form></div>'
     +'<div id="res2" class="res idle" aria-live="assertive"></div></section>'+(S.sample?'<div class="try">Testar sem leitor: <button class="btn sm" data-act="cart-sim">Produto de exemplo</button></div>':'')+'</div>'
     +'<aside class="card"><h3 class="disp">Carrinho</h3>'
     +(rows?'<div class="tbl-wrap"><table style="min-width:440px"><thead><tr><th>Produto</th><th>Qtd</th><th>Valor</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="hint">Vazio. Bipe o primeiro produto.</p>')
     +'<div class="total">'+brl(tot)+'</div>'
     +'<label class="field"><span>Canal da venda</span><select data-m="cartm.canal">'+opts(CANAIS,ui.cartm.canal)+'</select></label>'
     +'<label class="field"><span>Número do pedido <span class="hint">(opcional)</span></span><input type="text" data-m="cartm.pedido" value="'+mval('cartm','pedido')+'" maxlength="30"></label>'
     +'<div class="acts"><button class="btn pri" data-act="cart-do"'+(rows?'':' disabled')+'>Finalizar venda</button>'+(ui.confirm==='semsaldo'&&rows?'<button class="btn bad" data-act="cart-force">Vender sem saldo</button>':'')+'<button class="btn" data-act="cart-clear"'+(rows?'':' disabled')+'>Limpar</button></div></aside></div>';
  }else{
    body=toolbar('Buscar por pedido ou produto',[['','Todos os canais']].concat(CANAIS))
     +'<div class="tools" style="margin-top:-6px"><label class="field"><span>De</span><input type="date" id="vd1" value="'+esc(ui.vd1||'')+'"></label><label class="field"><span>Até</span><input type="date" id="vd2" value="'+esc(ui.vd2||'')+'"></label><div class="acts" style="align-self:end"><button class="btn sm" data-act="vd-mes" data-v="0">Este mês</button><button class="btn sm" data-act="vd-mes" data-v="1">Mês passado</button><button class="btn sm" data-act="vd-mes" data-v="-1">Tudo</button></div></div>'
     +'<p class="hint" id="vsum" style="margin-bottom:10px">'+vSumHTML()+'</p>'+tableShell(['Data','Pedido','Canal','Produto','Qtd','Valor'],rowsVendas());
  }
  return head('Vendas e balcão','Faturamento por dia e por canal, venda de balcão por bipe e lista de vendas.')+subs('vendas',[['r','Resumo'],['b','Venda por bipe'],['l','Vendas']])+body;
}

/* Devoluções */
var fotoCache={},memF={},idb=null;
function fotoDB(){
  return new Promise(function(res,rej){
    if(idb)return res(idb);var nomeDB=DBN;
    try{var rq=indexedDB.open(DBN,4);rq.onupgradeneeded=function(){var d=rq.result;if(!d.objectStoreNames.contains('fotos'))d.createObjectStore('fotos',{keyPath:'id'});if(!d.objectStoreNames.contains('etiquetas'))d.createObjectStore('etiquetas',{keyPath:'id'});if(!d.objectStoreNames.contains('hist'))d.createObjectStore('hist',{keyPath:'id'});if(!d.objectStoreNames.contains('vendas'))d.createObjectStore('vendas',{keyPath:'id'});if(!d.objectStoreNames.contains('sync'))d.createObjectStore('sync',{keyPath:'id'});};rq.onblocked=function(){toast('Feche as outras abas do Skannio para concluir a atualização.');};rq.onsuccess=function(){var b=rq.result;b.onversionchange=function(){b.close();if(idb===b)idb=null;};if(nomeDB===DBN)idb=b;res(b);};rq.onerror=function(){rej(rq.error);};}catch(e){rej(e);}
  });
}
function fotoPut(id,url){
  fotoCache[id]=url;if(NV&&id.indexOf('bol:')!==0)S.fup.push(id);
  return fotoDB().then(function(db){return new Promise(function(res,rej){var tx=db.transaction('fotos','readwrite');tx.objectStore('fotos').put({id:id,url:url});tx.oncomplete=res;tx.onerror=function(){rej(tx.error);};});}).catch(function(){memF[id]=url;});
}
function fotoLocal(id){
  if(fotoCache[id])return Promise.resolve(fotoCache[id]);
  return fotoDB().then(function(db){return new Promise(function(res){var rq=db.transaction('fotos').objectStore('fotos').get(id);rq.onsuccess=function(){var u=rq.result?rq.result.url:(memF[id]||'');if(u)fotoCache[id]=u;res(u);};rq.onerror=function(){res(memF[id]||'');};});}).catch(function(){return memF[id]||'';});
}
function fotoGet(id){
  return fotoLocal(id).then(function(u){
    if(u||!NV||id.indexOf('bol:')===0)return u;
    return sb.storage.from('fotos').download(NV.loja+'/'+id+'.jpg').then(function(x){
      if(x.error||!x.data)return '';
      return new Promise(function(res){var r=new FileReader();r.onload=function(){var v=String(r.result);if(!/^data:image\/jpeg;base64,/.test(v)){res('');return;}fotoCache[id]=v;arqPut('fotos',[{id:id,url:v}]).catch(function(){});res(v);};r.onerror=function(){res('');};r.readAsDataURL(x.data);});
    }).catch(function(){return '';});
  });
}
function fotoDelId(id){S.fup=S.fup.filter(function(f){return f!==id;});delete fotoCache[id];delete memF[id];fotoDB().then(function(db){db.transaction('fotos','readwrite').objectStore('fotos').delete(id);}).catch(function(){});}
function shrink(file){
  return new Promise(function(res,rej){
    var u=URL.createObjectURL(file),im=new Image();
    im.onload=function(){var s=Math.min(1,900/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*s));c.height=Math.max(1,Math.round(im.height*s));c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL('image/jpeg',0.72));};
    im.onerror=function(){URL.revokeObjectURL(u);rej(new Error('img'));};
    im.src=u;
  });
}
function addFotos(files){
  var room=4-ui.devFotos.length,list=Array.prototype.slice.call(files).slice(0,Math.max(room,0));
  if(!list.length){toast('Limite de 4 fotos por devolução.');return;}
  Promise.all(list.map(function(f){return shrink(f).then(function(url){var id='F'+Date.now().toString(36)+Math.floor(Math.random()*1e5).toString(36);return fotoPut(id,url).then(function(){return id;});});}))
    .then(function(ids){ids.forEach(function(i){ui.devFotos.push(i);});render();})
    .catch(function(){toast('Não foi possível ler essa imagem. Tente outra foto.');});
}
function openFotos(retId){
  var r=S.returns.filter(function(x){return x.id===retId;})[0];
  if(!r||!(r.fotos||[]).length)return;
  Promise.all(r.fotos.map(fotoGet)).then(function(urls){
    var m=$('#fotoModal');
    m.innerHTML='<div class="mbox"><div class="mh"><h3 class="disp">Fotos da devolução '+esc(r.pedido||r.id)+'</h3><button class="btn sm" data-act="foto-close">Fechar</button></div><p class="hint">'+esc(r.produto)+'. '+esc(r.motivo)+'. Recebida em '+fmtDT(r.ts)+'.</p><div class="thumbs big">'+urls.map(function(u){return u?'<img src="'+esc(u)+'" alt="Foto da devolução">':'<p class="empty">Foto indisponível neste aparelho.</p>';}).join('')+'</div></div>';
    m.hidden=false;
  });
}
function devScan(raw){
  var code=String(raw||'').trim().toUpperCase();if(!code)return;
  var o=findOrder(code);
  if(o){
    var it=itens(o)[0],p=itemProd(it),hist=S.orders.indexOf(o)<0,tone='ok',title='Pedido encontrado',lines=[o.produto,o.canal+', gaiola '+o.coleta+'.'];
    ui.dev.pedido=o.id;ui.dev.codigo=o.codigo;ui.dev.canal=o.canal;ui.dev.sku=p?p.sku:'';ui.dev.livre=p?'':it.nome;
    if(!hist&&o.etapa<2){tone='warn';title='Pedido não conferido';lines.push('Esse pedido não passou pela conferência no galpão.');}
    else if(hist)lines.push('Pedido de um dia já fechado.');
    ui.res2={tone:tone,title:title,big:o.id,lines:lines};fb(tone);
  }else{
    ui.dev.codigo=code;
    ui.res2={tone:'warn',title:'Pedido não encontrado',big:'Preencha à mão',lines:['O código '+code+' não está nos pedidos de hoje nem no histórico.']};fb('warn');
  }
  render();
}
/* Quantas unidades daquele produto o pedido tinha contra quantas já voltaram. */
function devRepetida(d,pr){
  var ped=(d.pedido||'').trim();if(!ped)return '';
  var nome=(pr?pr.nome:(d.livre||'')).trim().toLowerCase();
  var ja=S.returns.filter(function(r){return r.pedido.toUpperCase()===ped.toUpperCase()&&(pr?r.sku===pr.sku:r.produto.toLowerCase()===nome);}).length;
  if(!ja)return '';
  var o=findOrder(ped);if(!o)return 'confirma';
  var tem=itens(o).filter(function(i){var p=itemProd(i);return pr?p&&p.sku===pr.sku:i.nome.toLowerCase()===nome;}).reduce(function(a,i){return a+i.qtd;},0);
  return tem?(ja>=tem?'bloqueia':''):'confirma';
}
/* A unidade devolvida vale o que foi cobrado por ela. Sem a venda (o galpão não recebe as vendas), usa o pedido e, por fim, a tabela do canal. */
function devValor(pedido,p,canal){
  var v=S.sales.filter(function(s){return s.pedido===pedido&&s.sku===p.sku;})[0];if(v)return Math.round(v.valor/v.qtd*100)/100;
  var o=pedido?orderById(pedido):null,i=o&&itens(o).filter(function(x){return x.vt!=null&&itemProd(x)===p;})[0];
  return i?Math.round(i.vt/i.qtd*100)/100:precoDe(p,canal);
}
function devFin(id,dest){
  var r=S.returns.filter(function(x){return x.id===id;})[0];if(!r||r.status!=='Em análise')return;
  r.destino=dest;r.status='Concluída';
  if(dest==='estoque'&&r.sku)mov('devolucao',r.sku,1,r.id);
  save();render();toast('Devolução concluída: '+lbl(DESTS,dest));
}
function chips(t,m,list,sel){return '<fieldset class="ops"><legend>'+t+'</legend>'+list.map(function(x){var v=Array.isArray(x)?x[0]:x,l=Array.isArray(x)?x[1]:x;return '<label><input type="radio" name="'+m+'" data-m="'+m+'" value="'+esc(v)+'"'+(String(v)===String(sel)?' checked':'')+'><span>'+esc(l)+'</span></label>';}).join('')+'</fieldset>';}
function viewDev(){
  var s=subOf('dev'),body='';
  if(s==='r'){
    var d=ui.dev,ped=d.pedido?findOrder(d.pedido):null;
    body='<div class="bip"><div class="col"><section class="card lbl"><div class="cell"><form id="devForm" class="scan" autocomplete="off"><label class="field"><span>Rastreio da devolução ou número do pedido</span><input id="devIn" data-scan type="text" autocomplete="off" spellcheck="false" placeholder="Bipe a etiqueta do pacote"></label></form></div>'
     +'<div id="res2" class="res idle" aria-live="assertive"></div></section>'+(S.sample?'<div class="try">Testar sem leitor: <button class="btn sm" data-act="dev-sim">Devolução de exemplo</button></div>':'')+'</div>'
     +'<form class="card" data-form="devreg"><h2 class="disp ct">'+(d.pedido?'Pedido '+esc(d.pedido):'Registrar recebimento')+'</h2>'
     +(ped&&itens(ped).length>1?chips('Qual produto voltou?','dev.sku',itens(ped).map(function(i){var p=itemProd(i);return [p?p.sku:'',i.nome];}),d.sku):ped?'<p>'+esc(itens(ped)[0].nome)+'</p>':'')
     +'<div class="field"><span>Fotos do produto (até 4)</span><div class="thumbs">'+ui.devFotos.map(function(id,i){return '<div class="th"><img src="'+esc(fotoCache[id]||'')+'" alt="Foto '+(i+1)+' da devolução"><button type="button" class="btn sm" data-act="foto-del" data-i="'+i+'">Remover</button></div>';}).join('')+'</div><div class="acts"><label class="btn" for="devFoto" style="cursor:pointer">Tirar foto ou anexar</label><input id="devFoto" type="file" accept="image/*" capture="environment" multiple hidden></div></div>'
     +chips('Por que voltou?','dev.motivo',MOTIVOS,d.motivo)+chips('Como o produto está?','dev.condicao',CONDS,d.condicao)+chips('Para onde vai?','dev.destino',DESTS,d.destino)
     +'<details class="ajuda"'+(ped?'':' open')+'><summary>'+(ped?'Corrigir dados ou anotar':'Dados do pedido')+'</summary><div class="form3">'
     +'<label class="field"><span>Pedido</span><input type="text" data-m="dev.pedido" value="'+mval('dev','pedido')+'" maxlength="30"></label>'
     +'<label class="field"><span>Canal</span><select data-m="dev.canal">'+opts(CANAIS.indexOf(d.canal)<0?CANAIS.concat([d.canal]):CANAIS,d.canal)+'</select></label>'
     +'<label class="field"><span>Produto</span><select data-m="dev.sku">'+opts([['','Outro produto']].concat(S.products.map(function(p){return [p.sku,p.nome];})),d.sku)+'</select></label>'
     +(d.sku?'':'<label class="field"><span>Descreva o produto</span><input type="text" data-m="dev.livre" value="'+mval('dev','livre')+'" maxlength="80"></label>')
     +'<label class="field"><span>Observação (opcional)</span><input type="text" data-m="dev.obs" value="'+mval('dev','obs')+'" maxlength="120"></label></div></details>'
     +'<div class="acts"><button class="btn pri" type="submit">'+(ui.confirm==='devrep'?'Registrar mesmo assim':'Registrar devolução')+'</button></div></form></div>';
  }else if(s==='f'){
    body=toolbar('Buscar por pedido, produto ou motivo',[['','Todos os status'],['Em análise','Em análise'],['Concluída','Concluída']])+tableShell(['Data','Pedido','Produto','Motivo','Condição','Destino','Status','Fotos','Ações'],rowsFila());
  }else{
    var R=S.returns,an=R.filter(function(r){return r.status==='Em análise';}).length,est=R.filter(function(r){return r.destino==='estoque';}).length,val=R.reduce(function(a,r){return a+(r.valor||0);},0),troc=R.filter(function(r){return r.motivo==='Envio trocado';}).length;
    body='<div class="cols"><div class="tile"><span class="sub">Devoluções</span><span class="n">'+R.length+'</span></div><div class="tile"><span class="sub">Em análise</span><span class="n">'+an+'</span></div><div class="tile"><span class="sub">Voltaram ao estoque</span><span class="n">'+pct(est,R.length)+'%</span></div><div class="tile"><span class="sub">Valor devolvido</span><span class="n sm">'+brl(val)+'</span></div></div>'
     +(troc?'<div class="note"><b>'+(troc===1?'1 devolução foi':troc+' devoluções foram')+' por envio trocado.</b> É o erro que a conferência da etapa 2 pega. Veja se esses pedidos passaram por ela.</div>':'')
     +'<div class="two" style="margin-top:0"><div class="card"><h3 class="disp">Motivos</h3>'+barsHTML(countBy(R,function(r){return r.motivo;}))+'</div><div class="card"><h3 class="disp">Por canal</h3>'+barsHTML(countBy(R,function(r){return r.canal;}))+'</div><div class="card"><h3 class="disp">Condição do produto</h3>'+barsHTML(countBy(R,function(r){return lbl(CONDS,r.condicao);}))+'</div></div>';
  }
  return head('Devoluções','Receba o pacote devolvido, decida o destino e veja por que os clientes devolvem.')+subs('dev',[['r','Receber'],['f','Fila'],['a','Análise']])+body;
}
var AFTER={etq:function(){var s=cur('etq','of');if(s==='in')etqRefresh(false);else if(s==='of')eoRefresh(false);},hoje:function(){},bip:function(){updateBip();focusScan();},dev:function(){paintRes2();focusScan();},est:function(){paintRes2();focusScan();},vendas:function(){paintRes2();focusScan();},gaiolas:function(){if(cur('gaiolas','g')==='sep'){paint($('#sepRes'),ui.sepRes,'Bipe cada unidade do produto que você separou. O app marca no primeiro pedido que ainda precisa dele.');var n=$('#sepIn');if(n)n.focus();}}};

var TABS={admin:['hoje','bip','pedidos','dev'],escritorio:['hoje','bip','pedidos','etq'],galpao:['bip','gaiolas','dev','est']};
/* ---------- Movimento ----------
   Curto e só com transform e opacity. Nada aqui atrasa a leitura: o campo do leitor já está pronto antes de a animação terminar. */
var calmo=window.matchMedia?matchMedia('(prefers-reduced-motion:reduce)'):{matches:true},SAI='cubic-bezier(.23,1,.32,1)',telaAnt='';
function anima(el,q,ms,o){if(el&&el.animate&&!calmo.matches&&!document.hidden){o=o||{};o.duration=ms;o.easing=o.easing||SAI;return el.animate(q,o);}}
/* Guarda barras e números antes de redesenhar, para mover só o que mudou. */
function movFoto(raiz){
  if(!raiz||calmo.matches)return null;
  return {b:[].map.call(raiz.querySelectorAll('.bar2 i'),function(e){return e.style.width;}),m:[].map.call(raiz.querySelectorAll('.meter'),function(e){return e.querySelectorAll('.e2').length;}),n:[].map.call(raiz.querySelectorAll(NUMS),function(e){return e.textContent;})};
}
var NUMS='.day .big b,.leg dd,.falta b,.nn b,.tile .n,.tot .n,.card .n,.tv-total .n b,.tv-tile .n b,.tv-cont b';
function movMuda(raiz,f){
  if(!raiz||!f)return;
  var b=raiz.querySelectorAll('.bar2 i'),m=raiz.querySelectorAll('.meter'),n=raiz.querySelectorAll(NUMS);
  if(b.length===f.b.length)[].forEach.call(b,function(e,i){var de=parseFloat(f.b[i])||0,ate=parseFloat(e.style.width)||0;if(de!==ate&&ate){e.style.transformOrigin='left';anima(e,[{transform:'scaleX('+de/ate+')'},{transform:'none'}],320);}});
  if(m.length===f.m.length)[].forEach.call(m,function(e,i){var c=e.querySelectorAll('.e2');[].slice.call(c,Math.max(f.m[i],c.length-12)).forEach(function(x,k){anima(x,[{transform:'scaleY(.25)'},{transform:'none'}],260,{delay:k*20,fill:'backwards'});});});
  if(n.length===f.n.length)[].forEach.call(n,function(e,i){if(e.textContent===f.n[i])return;if(getComputedStyle(e).display==='inline')e.style.display='inline-block';anima(e,[{transform:'translateY(.28em)',opacity:.2},{transform:'none',opacity:1}],220);});
}
/* O aviso certo cresce e é cruzado pelo feixe do leitor; o errado treme. A diferença se percebe mesmo sem ler. */
function movRes(el,r){
  if(r._mov)return;r._mov=1;
  setTimeout(function(){
    if(r.tone==='ok'){
      anima(el.querySelector('.t'),[{transform:'scale(.9)',opacity:.4},{transform:'none',opacity:1}],180);
      anima(el,[{transform:'translateX(0)',opacity:.9},{transform:'translateX('+el.offsetWidth+'px)',opacity:0}],320,{pseudoElement:'::after'});
    }
    else anima(el,[{transform:'none'},{transform:'translateX(-9px)'},{transform:'translateX(7px)'},{transform:'translateX(-4px)'},{transform:'none'}],240,{easing:'ease-out'});
  },0);
}
/* Entrada de tela. lado: 0 vem de baixo; 1 e -1 vêm do lado da aba escolhida. */
function movEntra(raiz,lado){
  if(calmo.matches)return;
  var de=lado?'translateX('+lado*12+'px)':'translateY(10px)';
  [].filter.call(raiz.children,function(e){return !e.matches('.banner,.subtabs,.alert')&&!(lado&&e.matches('.ph'));}).slice(0,6).forEach(function(e,i){anima(e,[{transform:de,opacity:0},{transform:'none',opacity:1}],240,{delay:i*35,fill:'backwards'});});
  [].slice.call(raiz.querySelectorAll('.bar2 i'),0,40).forEach(function(e,i){e.style.transformOrigin='left';anima(e,[{transform:'scaleX(0)'},{transform:'none'}],420,{delay:60+i*20,fill:'backwards'});});
  /* Linhas de tabelas e listas chegam em cascata; as barras de pedidos e os gráficos crescem. */
  [].slice.call(raiz.querySelectorAll('tbody tr,.recent li'),0,12).forEach(function(e,i){anima(e,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],220,{delay:70+i*22,fill:'backwards'});});
  [].forEach.call(raiz.querySelectorAll('.day .meter'),function(e){anima(e,[{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0 0 0)'}],520,{delay:80,fill:'backwards',easing:'cubic-bezier(.77,0,.175,1)'});});
  [].slice.call(raiz.querySelectorAll('.chart rect'),0,92).forEach(function(e,i,l){anima(e,[{transform:'scaleY(0)'},{transform:'none'}],380,{delay:80+i*Math.min(14,260/l.length),fill:'backwards'});});
}
/* O marca-texto é passado sobre o item do menu, e o traço da aba corre da anterior para a atual. */
function movMarca(e){if(e)anima(e,[{transform:'rotate(-1.2deg) scaleX(0)'},{transform:'rotate(-1.2deg) scaleX(1)'}],260,{pseudoElement:'::before'});}
/* Abas que não cabem na tela: a escolhida fica à vista e a borda esmaecida mostra que há mais. */
function abaVista(){
  var t=$('#view .subtabs'),b=t&&t.querySelector('[aria-selected="true"]');if(!b||t.scrollWidth<=t.clientWidth)return;
  t.scrollLeft=b.offsetLeft-t.offsetLeft-(t.clientWidth-b.offsetWidth)/2;abaBorda(t);
}
function abaBorda(t){t.classList.toggle('mais-e',t.scrollLeft>4);t.classList.toggle('mais-d',t.scrollLeft+t.clientWidth<t.scrollWidth-4);}
document.addEventListener('scroll',function(e){if(e.target.classList&&e.target.classList.contains('subtabs'))abaBorda(e.target);},true);
function abaPos(){var b=$('#view .subtabs [aria-selected="true"]');return b?{x:b.offsetLeft,w:b.offsetWidth,i:[].indexOf.call(b.parentNode.children,b)}:null;}
function movAba(a){
  var b=$('#view .subtabs [aria-selected="true"]'),n=abaPos();if(!a||!n||a.i===n.i)return 0;
  anima(b,[{transform:'translateX('+(a.x-n.x)+'px) scaleX('+a.w/n.w+')'},{transform:'none'}],260,{pseudoElement:'::after',easing:'cubic-bezier(.77,0,.175,1)'});
  return n.i>a.i?1:-1;
}
/* Grupos do menu que a pessoa recolheu neste aparelho. */
var navF={};try{navF=JSON.parse(localStorage.getItem('skannio.menu'))||{};}catch(e){}
function render(){
  if(!me)return;
  var tela=ui.view+'|'+(ui.sub[ui.view]||''),mesma=tela===telaAnt,foto=mesma?movFoto($('#view')):null,mesmoMenu=telaAnt.split('|')[0]===ui.view,aba=!mesma&&mesmoMenu?abaPos():null;telaAnt=tela;
  $('#tabbar').hidden=false;
  if(!allowed(ui.view))ui.view=allowed('bip')?'bip':'conta';
  $('#nav').innerHTML=NAV.map(function(g){
    var items=g[1].filter(function(i){return allowed(i[0]);});
    if(!items.length)return '';
    var fe=navF[g[0]];
    return '<h6><button data-act="nav-g" data-v="'+g[0]+'" aria-expanded="'+!fe+'">'+g[0]+'<i aria-hidden="true"></i></button></h6>'+items.map(function(i){var on=ui.view===i[0];if(fe&&!on)return '';return '<button data-act="nav" data-v="'+i[0]+'"'+(on?' aria-current="page"':'')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+ICON[i[0]]+'</svg><span'+(on?' class="mk"':'')+'>'+i[1]+'</span></button>';}).join('');
  }).join('');
  var fn={hoje:viewHoje,painel:viewPainel,compras:viewCompras,fin:viewFin,bip:viewBip,gaiolas:viewGaiolas,pedidos:viewPedidos,etq:viewEtq,fechar:viewFechar,hist:viewHist,dev:viewDev,est:viewEst,vendas:viewVendas,int:viewInt,users:viewUsers,conta:viewConta,pv:GS.pv,cli:GS.cli,cat:GS.cat,caixa:GS.caixa,rel:GS.rel}[ui.view];
  $('#view').innerHTML=(S._corrupt?'<div class="banner"><span><b>Os dados salvos estavam corrompidos.</b> Nada foi apagado: guardei uma cópia. Baixe a cópia e restaure uma cópia de segurança em Integrações.</span><button class="btn sm" data-act="load-bak">Baixar cópia</button></div>':'')+(ui.semEspaco?'<div class="alert" role="alert">O Skannio não está salvando: o armazenamento deste navegador está cheio ou bloqueado. A última ação foi desfeita. <button class="btn sm" data-act="bk-down">Baixar cópia de segurança</button></div>':'')+(!NV&&S.sample&&ui.view!=='conta'?'<div class="banner ex'+(ui.view==='hoje'?'':' fora')+'"><span>Você está vendo dados de exemplo.</span>'+(me.perfil==='admin'?'<button class="btn sm" data-act="empty-ask-top">Apagar e começar do zero</button>':'')+'</div>':'')+avisoPlano()+fn();
  if(AFTER[ui.view])AFTER[ui.view]();
  abaVista();camButtons();
  if(mesma)movMuda($('#view'),foto);else movEntra($('#view'),movAba(aba));
  $('#sidefoot').textContent=NV?NV.lojaNome+'. Os dados ficam na conta da loja.':'Os dados ficam salvos neste aparelho.';nvPinta();
  $('#sndBtn').textContent=S.sound?'Som ligado':'Som desligado';
  $('#sndBtn').setAttribute('aria-pressed',String(S.sound));
  $('#tvBtn').hidden=parada()||!(me.perfil==='admin'||me.perfil==='galpao');
  $('#userChip').innerHTML='<button data-act="nav" data-v="conta" aria-label="Minha conta"><span class="av">'+esc(initials(me.nome))+'</span><span><b>'+esc(me.nome)+'</b><small>'+PERFIS[me.perfil]+'</small></span></button><button class="btn sm sair" data-act="logout" style="margin-left:6px">Sair</button>';
  var tb=TABS[me.perfil].filter(allowed),to={};NAV.forEach(function(g){g[1].forEach(function(i){to[i[0]]=i[1];});});
  $('#tabbar').innerHTML=tb.map(function(v){return '<button data-act="nav" data-v="'+v+'"'+(ui.view===v?' aria-current="page"':'')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+ICON[v]+'</svg><span>'+to[v]+'</span></button>';}).join('')
   +'<button data-act="mais"'+(tb.indexOf(ui.view)<0?' aria-current="page"':'')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+ICON.mais+'</svg><span>Mais</span></button>';
  if(!mesmoMenu){movMarca($('#nav .mk'));anima($('#tabbar [aria-current] svg'),[{transform:'translateY(5px) scale(.9)'},{transform:'none'}],240);}
  document.body.classList.toggle('foco',!!S.foco&&ui.view==='bip');
  document.body.classList.toggle('noBip',ui.view==='bip');
  document.body.classList.toggle('galpao',me.perfil==='galpao');
  $('#barDate').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long'});
}

/* ---------- Painel de TV ----------
   Cada parte só é redesenhada quando muda, para a esteira e o robô não recomeçarem a cada volta do relógio. */
var tvMem={},tvFestaT=null,tvAlegreT=null;
function tvPoe(id,html){var e=$(id);if(tvMem[id]===html&&e.firstChild)return false;var f=movFoto(e);tvMem[id]=html;e.innerHTML=html;movMuda(e,f);return true;}
function pacotes(n){return n===1?'1 pacote':n+' pacotes';}
function tvTempo(m){var a=m<0?Math.max(1,-m-1):m;return a>=60?Math.floor(a/60)+'h'+('0'+a%60).slice(-2):a+' min';}
/* O código de barras do dia: cada barra é um pedido, e o marca-texto cobre os conferidos. */
function tvBarras(){
  var e=ativos().map(function(o){return o.etapa;}).sort(function(a,b){return b-a;}),n=e.length,max=120,t=0,f=0,h='';
  if(n>max)e=Array.apply(null,Array(max)).map(function(_,i){return e[Math.floor((i+.5)*n/max)];});
  e.forEach(function(x,i){var w=[2,1,3,1,2,1,1,3][i%8];t+=w;if(x===2)f+=w;h+='<i class="e'+x+'" style="flex-grow:'+w+'"></i>';});
  return {h:h,p:t?f/t:0};
}
function tvGrupos(){
  return groups().map(function(g){g.falta=g.total-g.conf;g.m=corte(g.coleta);g.foi=!g.falta&&g.list.every(function(o){return o.saida;});return g;}).sort(function(a,b){
    function k(g){return g.foi?3e6:!g.falta?2e6:g.m==null?1e6:g.m;}return k(a)-k(b)||b.total-a.total;});
}
function tvProxima(g,c){
  var x=g.filter(function(y){return y.falta;})[0];
  if(!c.t)return {t:'',e:'sleepy',h:'<span>Agora</span><b>Sem pedidos</b><p>Os pedidos do dia aparecem aqui assim que forem importados.</p>'};
  if(!x)return {t:'ok',e:'happy',h:'<span>Agora</span><b>Tudo conferido</b><p>'+(g.every(function(y){return y.foi;})?'Todas as coletas já saíram.':'As gaiolas estão prontas para a coleta.')+'</p>'};
  if(x.m==null)return {t:'',e:'normal',h:'<span>Maior fila</span><b>'+esc(x.coleta)+'</b><strong>'+x.falta+'</strong><p>'+(x.falta===1?'pacote para conferir.':'pacotes para conferir.')+'</p>'};
  var z=x.m<0;
  return {t:clsCorte(x.m,1),e:z||x.m<=60?'warn':'normal',h:'<span>'+(z?'Coleta atrasada':'Próxima coleta, às '+esc(S.cortes[x.coleta]))+'</span><b>'+esc(x.coleta)+'</b><strong>'+tvTempo(x.m)+'</strong><p>'+(z?'Era às '+esc(S.cortes[x.coleta])+'. ':'')+(x.falta===1?'Falta 1 pacote.':'Faltam '+x.falta+' pacotes.')+'</p>'};
}
function tvTile(x){
  var est=x.foi?'Coletada':!x.falta?'Pronta':'';
  return '<div class="tv-tile'+(x.foi?' foi':!x.falta?' feita':'')+'" data-g="'+esc(x.coleta)+'"><b>'+esc(x.coleta)+'</b>'
   +(est?'<div class="n selo">'+est+'</div>':'<div class="n"><b>'+x.conf+'</b><small> de '+x.total+'</small></div>')+meter(x.list)
   +'<span>'+(est?pacotes(x.total)+(x.foi?'':' na gaiola'):x.falta===1?'Falta 1':'Faltam '+x.falta)+(x.falta&&x.m!=null?'<em class="tvc '+clsCorte(x.m,1)+'">'+esc(S.cortes[x.coleta])+'</em>':'')+'</span></div>';
}
function tvCaixa(o,i){
  return '<div class="cx c'+i%4+'" data-o="'+esc(o.id)+'"><div class="et"><b>'+esc(String(o.codigo||o.id).slice(-6))+'</b><i></i></div><small>'+esc(o.coleta)+'</small></div>';
}
function renderTV(){
  var tv=$('#tv');if(tv.hidden)return;
  var c=counts(),g=tvGrupos(),b=tvBarras(),x=expCont(),abre=!tvMem.on;
  var antes={};[].forEach.call(tv.querySelectorAll('.tv-tile'),function(e){antes[e.dataset.g]=e.className;});
  tvPoe('#tvTot','<div class="n"><b>'+c.conf+'</b><small> de '+c.t+' conferidos</small></div><p>'+(!c.t?'Nenhum pedido hoje.':c.falta?'Faltam <b>'+pacotes(c.falta)+'</b>':'Tudo conferido.')+'</p>');
  tvPoe('#tvBars',b.h);$('#tvBars').setAttribute('aria-label',c.conf+' de '+c.t+' pedidos conferidos');
  $('#tvHl').style.transform='scaleX('+b.p+')';$('#tvFx').style.transform='translateX('+b.p*100+'%)';$('#tvFx').hidden=!c.falta||!c.conf;
  tvPoe('#tvCont',[['A imprimir',x.ai],['Impressos hoje',x.imp],['Bipados hoje',x.bip],['Coletados hoje',x.col]].map(function(k){return '<div><span>'+k[0]+'</span><b>'+k[1]+'</b></div>';}).join(''));
  var px=tvProxima(g,c);if(tvPoe('#tvProx',px.h)||$('#tvProx').className!=='tv-prox '+px.t)$('#tvProx').className='tv-prox '+px.t;
  var vis=g.length>12?g.slice(0,11):g,n=vis.length+(g.length>12?1:0),gr=$('#tvGrid');
  gr.style.setProperty('--n',n>6?Math.max(4,Math.ceil(n/2)):n||1);$('#tvBody').classList.toggle('duas',n>6);
  tvPoe('#tvGrid',vis.map(tvTile).join('')+(g.length>12?'<div class="tv-tile mais"><div class="n"><b>+'+(g.length-11)+'</b></div><span>outras coletas</span></div>':''));
  tvEsteira();
  if(!abre)[].forEach.call(gr.children,function(e){var a=antes[e.dataset.g];if(a&&a!==e.className&&/feita/.test(e.className))tvCelebra(e);});
  if(tvFestaT==null)tvMsg(S.messages.length?S.messages[ui.tvIdx%S.messages.length]:'Bipe todo pacote antes de sair.',false);
  tvRobo(px.e);
  $('#tvDate').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long'});
  tvMem.on=1;
}
function tvMsg(t,festa){
  var e=$('#tvMsg'),m=e.lastChild;if(m&&m.textContent===t&&e.classList.contains('festa')===festa)return;
  e.classList.toggle('festa',festa);e.innerHTML='<b>'+(festa?'Pronta':'Aviso')+'</b><span></span>';e.lastChild.textContent=t;
  if(m)anima(e.lastChild,[{transform:'translateY(60%)',opacity:0},{transform:'none',opacity:1}],360);
}
/* O robô lê os pacotes da esteira: fica contente por um instante a cada conferência. */
function tvRobo(expr){
  if(tvAlegreT)return;
  if(tvMem.ex===expr&&$('#tvRobo').firstChild)return;
  tvMem.ex=expr;$('#tvRobo').innerHTML=astro(expr,'full','none');
}
function tvEsteira(){
  var l=ativos().filter(function(o){return o.etapa===2;}).sort(function(a,b){return (b.t2||0)-(a.t2||0);}).slice(0,12),e=$('#tvCx'),ids=l.map(function(o){return o.id;}).join('|');
  if(tvMem.cx===ids)return;
  var ant=tvMem.cx==null?null:tvMem.cx.split('|'),novas=0;
  if(ant)while(novas<l.length&&ant.indexOf(l[novas].id)<0)novas++;
  tvMem.cx=ids;
  e.innerHTML=l.length?l.map(function(o){return tvCaixa(o,parseInt(String(o.id).replace(/\D/g,'')||0,10));}).join(''):'<p>Os pacotes conferidos passam por aqui.</p>';
  if(!novas||!l.length)return;
  var k=e.children[novas]||null,dx=k?k.offsetLeft-e.children[0].offsetLeft:e.children[0].offsetWidth+40;
  [].forEach.call(e.children,function(x,i){anima(x,[{transform:'translateX('+-dx+'px)',opacity:i<novas?0:1},{opacity:1,offset:.25},{transform:'none',opacity:1}],700,{easing:'cubic-bezier(.77,0,.175,1)'});});
  anima($('#tvFeixe'),[{opacity:.35},{opacity:1},{opacity:.35}],700);
  tvAlegreT=null;tvRobo('happy');tvAlegreT=setTimeout(function(){tvAlegreT=null;renderTV();},2200);
}
/* Gaiola completa: o ladrilho recebe o carimbo e a faixa de avisos dá a notícia. */
function tvCelebra(e){
  anima(e,[{clipPath:'inset(0 100% 0 0 round 12px)'},{clipPath:'inset(0 0 0 0 round 12px)'}],600,{easing:'cubic-bezier(.77,0,.175,1)'});
  anima(e.querySelector('.selo'),[{transform:'scale(1.5) rotate(-6deg)',opacity:0},{transform:'none',opacity:1}],320,{delay:420,fill:'backwards'});
  clearTimeout(tvFestaT);tvMsg(e.dataset.g+': gaiola completa. Pode chamar a coleta.',true);
  tvFestaT=setTimeout(function(){tvFestaT=null;renderTV();},9000);
}
var tvClockT=null,tvMsgT=null,tvParaT=null;
function tvMexeu(){var t=$('#tv');t.classList.remove('parado');clearTimeout(tvParaT);if(ui.tvOpen)tvParaT=setTimeout(function(){t.classList.add('parado');},4000);}
function openTV(){
  if(!me||parada()||!(me.perfil==='admin'||me.perfil==='galpao'))return;
  fechaPainel();ui.tvOpen=true;$('#tv').hidden=false;tvMem={};$('#tvHead').innerHTML=astro('normal','head');renderTV();
  function tick(){
    var h=new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),e=$('#tvClock');
    if(e.dataset.h===h)return;e.dataset.h=h;
    var a=e.children,n=h.split('');if(a.length!==n.length){e.innerHTML=n.map(function(d){return '<span>'+d+'</span>';}).join('');return;}
    n.forEach(function(d,i){if(a[i].textContent!==d){a[i].textContent=d;anima(a[i],[{transform:'translateY(-40%)',opacity:0},{transform:'none',opacity:1}],320);}});
  }
  tick();clearInterval(tvClockT);tvClockT=setInterval(tick,1000);
  clearInterval(tvMsgT);tvMsgT=setInterval(function(){ui.tvIdx++;renderTV();},7000);
  tvMexeu();
  /* Entrada: a etiqueta é impressa, as gaiolas sobem em sequência e a esteira traz os últimos pacotes. */
  anima($('.tv-et'),[{clipPath:'inset(0 0 100% 0 round 12px)'},{clipPath:'inset(0 0 0 0 round 12px)'}],600,{easing:'cubic-bezier(.77,0,.175,1)'});
  anima($('#tvHl'),[{transform:'scaleX(0)'},{transform:$('#tvHl').style.transform}],900,{delay:350,fill:'backwards',easing:'cubic-bezier(.77,0,.175,1)'});
  [$('#tvProx')].concat([].slice.call($('#tvGrid').children)).forEach(function(e,i){anima(e,[{transform:'translateY(24px)',opacity:0},{transform:'none',opacity:1}],420,{delay:160+i*50,fill:'backwards'});});
  anima($('#tvCx'),[{transform:'translateX(-30%)',opacity:0},{transform:'none',opacity:1}],1100,{delay:250,fill:'backwards'});
}
function closeTV(){
  ui.tvOpen=false;$('#tv').hidden=true;[tvClockT,tvMsgT].forEach(clearInterval);[tvParaT,tvFestaT,tvAlegreT].forEach(clearTimeout);tvFestaT=tvAlegreT=null;
  try{if(document.fullscreenElement)document.exitFullscreen();}catch(e){}
}

/* ---------- Login ---------- */
function showErr(id,msg){var e=$(id);if(!e)return;e.textContent=msg;e.hidden=!msg;}
/* Esteira do login: o astronauta paira atrás das caixas e bipa cada uma; ao cruzar o feixe (x=BX) a etiqueta fica lime e sobe um visto.
   Duas camadas iguais e sincronizadas, cortadas uma de cada lado do feixe. */
var VOA_BICO=[238,192],VOA_VISOR=[139.3,82.7];
function esteiraSVG(){
  var E=.77,TX=316,TY=92,AX=TX-VOA_BICO[0]*E,AY=TY-VOA_BICO[1]*E,BX=480,P=1200,H=236,CICLO=15;
  var boxes=[[10,96,70],[150,70,50],[262,124,98],[432,84,62],[560,62,46],[668,112,84],[832,90,68],[972,72,54],[1084,98,78]];
  function layer(on){
    var g='';
    for(var rep=0;rep<3;rep++)boxes.forEach(function(b,i){
      var x=b[0]+rep*P,w=b[1],h=b[2],y=H-h,lw=Math.round(Math.min(44,w*.46)),lh=Math.round(Math.min(28,h*.42)),lx=Math.round(x+w/2-lw/2+(i%2?7:-7)),ly=Math.round(y+h*.4);
      g+='<rect class="bx" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="3"/>'
       +'<path class="sm" d="M'+(x+2)+' '+(y+12)+'H'+(x+w-2)+'"/>'
       +'<rect class="tp" x="'+(x+w/2-6)+'" y="'+(y+1.5)+'" width="12" height="'+Math.round(h*.3)+'"/>'
       +'<rect class="lb'+(on?' on':'')+'" x="'+lx+'" y="'+ly+'" width="'+lw+'" height="'+lh+'" rx="2"/>';
      for(var k=0;k<6;k++)g+='<path class="br" d="M'+(lx+5+k*(lw-10)/5).toFixed(1)+' '+(ly+5)+'V'+(ly+lh-5)+'" stroke-width="'+(k%3===1?2.6:1.3)+'"/>';
    });
    return g;
  }
  var rol='',legs='';
  for(var r=24;r<2400;r+=48)rol+='<circle class="rol" cx="'+r+'" cy="262" r="10"/>';
  for(var l=60;l<2400;l+=300)legs+='<rect class="leg" x="'+l+'" y="272" width="8" height="27"/>';
  var ast=astro('normal','voa').replace('<svg class="astro voa"','<svg class="astro voa" x="'+AX+'" y="'+AY+'" width="'+312*E+'" height="'+300*E+'"');
  /* Cada bipe dura um instante do ciclo da esteira: o atraso negativo o acerta com a hora em que a etiqueta cruza o feixe. */
  var luz='',ok='';
  boxes.forEach(function(b,i){
    var cx=b[0]+b[1]/2+(i%2?7:-7),t=((BX-cx+P)%P)/P*CICLO,d=' style="animation-delay:'+(t-CICLO).toFixed(2)+'s"',y=H-b[2]-24;
    luz+='<path class="bipe"'+d+' d="M'+TX+' '+TY+'L'+BX+' 126V'+H+'Z"/>';
    ok+='<g class="visto"'+d+'><circle cx="'+BX+'" cy="'+y+'" r="16"/><path d="M'+(BX-7)+' '+y+'l5 6 9 -11"/></g>';
  });
  return '<svg viewBox="0 0 2400 300" preserveAspectRatio="xMinYMax slice" xmlns="http://www.w3.org/2000/svg">'
   +'<defs><clipPath id="cpA"><rect x="-10" y="0" width="'+(BX+10)+'" height="300"/></clipPath><clipPath id="cpB"><rect x="'+BX+'" y="0" width="2400" height="300"/></clipPath></defs>'
   +'<path class="floor" d="M0 299H2400"/>'+legs+rol
   +'<rect class="belt" x="0" y="'+H+'" width="2400" height="16"/><path class="dash" d="M0 '+(H+8)+'H2400"/>'
   +'<g class="chega"><path class="vento" d="M'+(AX-70)+' '+(AY+92)+'h54M'+(AX-104)+' '+(AY+134)+'h72M'+(AX-60)+' '+(AY+172)+'h40"/><g class="paira" style="transform-origin:'+TX+'px '+TY+'px">'+ast+'</g></g>'
   +'<g clip-path="url(#cpA)"><g class="run">'+layer(false)+'</g></g>'
   +'<g clip-path="url(#cpB)"><g class="run">'+layer(true)+'</g></g>'
   +'<g class="mira"><g class="feixe" style="transform-origin:'+BX+'px '+TY+'px"><path class="beam" d="M'+TX+' '+TY+'L'+BX+' 126V'+H+'Z"/>'+luz+'</g><path class="scanl" d="M'+BX+' 126V'+H+'"/></g>'+ok
   +'</svg>';
}
function paintMascot(){
  var e=$('#esteira'),b=$('#mk2');
  if(e&&!e.firstChild)e.innerHTML=esteiraSVG();
  if(b&&!b.firstChild)b.innerHTML=astro('normal','head');
}
function showLogin(){
  if(vooFim)vooFim();closeTV();me=null;
  paintMascot();
  $('#shell').hidden=true;$('#tabbar').hidden=true;fechaPainel();document.body.classList.remove('foco');$('#login').hidden=false;
  if(!sb||(ui.lg==null&&users.length))ui.lg='local';
  if(ui.lg==null)ui.lg='entrar';
  if(ui.lg==='local'&&!users.length)ui.lg='localNovo';
  if(ui.lg==='localNovo'&&users.length)ui.lg='local';
  var cod='';try{cod=localStorage.getItem('skannio.codigo')||'';}catch(e){}
  function c(r,id,tipo,x){return '<label class="field"><span>'+r+'</span><input id="'+id+'" type="'+tipo+'" '+(x||'')+'></label>';}
  function b(t){return '<div id="l_err" class="err" role="alert" hidden></div><button class="btn pri" type="submit" id="l_btn" style="padding:13px">'+t+'</button></form>';}
  function vai(l,t){return '<button class="lk" type="button" data-act="lg" data-v="'+l+'">'+t+'</button>';}
  var pwc='<label class="field"><span>Senha</span><span class="pw"><input id="l_pw" type="password" autocomplete="current-password"><button class="btn" type="button" data-act="showpw">Mostrar</button></span></label>';
  var T={
    entrar:'<h1 class="disp">Entrar</h1><form data-form="nvlogin" novalidate>'+c('E-mail ou usuário','l_user','text','autocomplete="username" autocapitalize="none" spellcheck="false"')
      +'<div id="l_codw">'+c('Código da loja','l_cod','text','autocapitalize="none" spellcheck="false" autocomplete="off" maxlength="30" value="'+esc(cod)+'"')+'<p class="hint" style="margin-top:4px">Só para quem entra com usuário. O administrador vê o código em Usuários.</p></div>'+pwc+b('Entrar')
      +'<div class="lks">'+vai('criar','Criar conta da loja')+vai('esqueci','Esqueci a senha')+vai('local','Usar só neste aparelho')+'</div>',
    criar:'<div><h1 class="disp">Crie a conta da loja</h1><p class="hint" style="margin-top:6px">Você será o administrador. Depois adiciona a equipe.</p></div><form data-form="nvcriar" novalidate>'+c('Nome da loja','n_loja','text','autocomplete="organization" maxlength="60"')+c('Seu nome','n_nome','text','autocomplete="name" maxlength="40"')+c('E-mail','n_email','email','autocomplete="email" autocapitalize="none"')+c('Senha','n_pw','password','autocomplete="new-password"')+'<p class="hint" style="margin-top:-6px">Use 8 caracteres ou mais, com letras e números.</p>'+levaHTML()+b('Criar conta')+'<div class="lks">'+vai('entrar','Já tenho conta')+vai('local','Usar só neste aparelho')+'</div>',
    loja:'<div><h1 class="disp">Falta criar a loja</h1><p class="hint" style="margin-top:6px">Sua conta está pronta. Dê um nome à loja para começar.</p></div><form data-form="nvloja" novalidate>'+c('Nome da loja','n_loja','text','maxlength="60"')+c('Seu nome','n_nome','text','maxlength="40"')+levaHTML()+b('Começar')+'<div class="lks">'+vai('entrar','Entrar com outra conta')+'</div>',
    esqueci:'<div><h1 class="disp">Recuperar senha</h1><p class="hint" style="margin-top:6px">Para a conta do administrador, com e-mail. Quem entra com usuário pede a troca ao administrador.</p></div><form data-form="nvesqueci" novalidate>'+c('E-mail','n_email','email','autocomplete="email" autocapitalize="none"')+b('Enviar link')+'<div class="lks">'+vai('entrar','Voltar')+'</div>',
    convite:'<div><h1 class="disp">Crie sua senha</h1><p class="hint" style="margin-top:6px">Com ela você entra no Skannio com o seu e-mail, em qualquer aparelho.</p></div><form data-form="nvconvite" novalidate>'+c('Senha','n_pw','password','autocomplete="new-password"')+'<p class="hint" style="margin-top:-6px">Use 8 caracteres ou mais, com letras e números.</p>'+b('Salvar e entrar')+'<div class="lks">'+vai('entrar','Já tenho senha')+'</div>',
    nova:'<h1 class="disp">Nova senha</h1><form data-form="nvnova" novalidate>'+c('Nova senha','n_pw','password','autocomplete="new-password"')+'<p class="hint" style="margin-top:-6px">Use 8 caracteres ou mais, com letras e números.</p>'+b('Salvar e entrar'),
    localNovo:'<div><h1 class="disp">Crie o administrador</h1><p class="hint" style="margin-top:6px">Este modo guarda tudo só neste navegador e serve para testar. Para usar em mais de um aparelho, crie a conta da loja.</p></div><form id="setupForm" data-form="setup" novalidate>'+c('Seu nome','s_nome','text','autocomplete="name" maxlength="40"')+c('Usuário (para entrar)','s_login','text','autocomplete="username" autocapitalize="none" maxlength="24" placeholder="ex.: joao"')
      +'<div class="pw2">'+c('Senha','s_pw','password','autocomplete="new-password" aria-describedby="pwh"')+c('Repita a senha','s_pw2','password','autocomplete="new-password"')+'</div><p class="hint" id="pwh" style="margin-top:-6px">Use 8 caracteres ou mais, com letras e números.</p>'+b('Criar e entrar')+(sb?'<div class="lks">'+vai('criar','Criar conta da loja')+vai('entrar','Entrar na conta da loja')+'</div>':''),
    local:'<h1 class="disp">Entrar</h1><form id="loginForm" data-form="login" novalidate>'+c('Usuário','l_user','text','autocomplete="username" autocapitalize="none" spellcheck="false"')+pwc+b('Entrar')+(sb?'<div class="lks">'+vai('criar','Criar conta da loja')+vai('entrar','Entrar na conta da loja')+'</div>':'')
  };
  $('#lcard').innerHTML=T[ui.lg];anima($('#lcard'),[{transform:'translateY(6px)',opacity:0},{transform:'none',opacity:1}],200);
  $('#lnote').textContent={entrar:'Os mesmos dados em todos os aparelhos da loja.',criar:'Os mesmos dados em todos os aparelhos da loja.',local:'Os dados ficam salvos só neste navegador.',localNovo:'Os dados ficam salvos só neste navegador.'}[ui.lg]||'Sua loja, em qualquer aparelho.';
  if(ui.lg==='loja'&&ui.meta0){$('#n_loja').value=ui.meta0.loja||'';$('#n_nome').value=ui.meta0.nome||'';}
  codVis();
  var f=$('#lcard input');if(f)f.focus();
}
function levaHTML(){return KEY==='expedicao.web.v1'&&S.sample===false&&(S.orders.length||S.products.length||S.history.length||S.sales.length)?'<label class="interest"><input type="checkbox" id="n_leva" checked> Levar os dados deste aparelho para a conta</label>':'';}
function codVis(){var w=$('#l_codw'),u=$('#l_user');if(w)w.hidden=!u.value.trim()||u.value.indexOf('@')>=0;}
function nvMsg(e){
  var m=(e&&(e.code||'')+' '+(e.message||''))||'';
  if(/invalid_credentials|invalid login/i.test(m))return 'E-mail, usuário ou senha incorretos.';
  if(/email_not_confirmed/i.test(m))return 'Confirme seu e-mail pelo link que enviamos e entre de novo.';
  if(/user_already|already registered/i.test(m))return 'Já existe uma conta com esse e-mail. Use Já tenho conta.';
  if(/rate_limit|429/i.test(m))return 'Muitas tentativas. Aguarde alguns minutos.';
  if(/weak_password/i.test(m))return 'Escolha uma senha mais difícil.';
  if(/not_authorized|email_address_invalid|validate email/i.test(m))return 'Não conseguimos enviar mensagem para esse e-mail. Confira o endereço ou use outro.';
  if(/cadastro_fechado/.test(m))return 'O cadastro está aberto só para convidados. Fale com quem vende o Skannio.';
  if(/ja_tem_loja/.test(m))return 'Esta conta já teve uma loja. Fale com quem vende o Skannio.';
  if(/fetch|network|load failed/i.test(m))return 'Sem conexão com o servidor. Verifique a internet.';
  return 'Não foi possível concluir. Tente de novo.';
}
function nvEnvia(p){var b=$('#l_btn');if(b)b.disabled=true;p.catch(function(e){if(e&&e.name==='SaveError')return;if(window.console)console.warn('Skannio acesso',e&&(e.code||''),e&&e.message);showErr('#l_err',e&&e.pt?e.pt:nvMsg(e));}).then(function(){var b=$('#l_btn');if(b)b.disabled=false;});}
function ptErr(t){var e=new Error(t);e.pt=t;return e;}
function ok_(x){if(x.error)throw x.error;return x.data;}
/* Depois do login: abre a loja da pessoa, ou cria a primeira. */
function nvAbre(user,cria){
  return sb.rpc('minha_conta').then(ok_).then(function(c){
    /* Loja ainda sem nada: leva os dados reais que já estão neste aparelho. */
    if(c)return c.vazia&&c.perfil==='admin'?dadosLocais().then(function(d){return nvEntra(c,d);}):nvEntra(c);
    var m=(user&&user.user_metadata)||{};
    /* Administrador geral sem loja própria vai para o painel dele. */
    if(!cria)return sb.rpc('sou_dono').then(function(x){if(x.data===true){location.href='admin/';return;}ui.meta0=m;ui.lg='loja';showLogin();});
    return (cria.leva?dadosLocais():Promise.resolve(null)).then(function(d){
      return sb.rpc('abrir_loja',{p_loja:cria.loja,p_nome:cria.nome}).then(ok_).then(function(){return sb.rpc('minha_conta');}).then(ok_).then(function(c2){return nvEntra(c2,d);});
    });
  });
}
function nvForm(kind){
  function v(id){var e=$('#'+id);return e?e.value.trim():'';}
  function leva(){var e=$('#n_leva');return !!(e&&e.checked);}
  var pw=($('#n_pw')||$('#l_pw')||{}).value||'';
  if(kind==='nvlogin'){
    var u=v('l_user').toLowerCase(),em=u;
    if(!u||!pw){showErr('#l_err','Informe quem você é e a senha.');return;}
    if(u.indexOf('@')<0){var cd=v('l_cod').toLowerCase();if(!cd){showErr('#l_err','Informe o código da loja.');return;}em=u+'.'+cd+'@'+DOM;}
    nvEnvia(sb.auth.signInWithPassword({email:em,password:pw}).then(ok_).then(function(d){return nvAbre(d.user);}));return;
  }
  if(kind==='nvesqueci'){
    if(!/@/.test(v('n_email'))){showErr('#l_err','Informe o e-mail.');return;}
    nvEnvia(sb.auth.resetPasswordForEmail(v('n_email'),{redirectTo:location.origin+location.pathname}).then(ok_).then(function(){ui.lg='entrar';showLogin();toast('Se houver uma conta com esse e-mail, o link chega em instantes.');}));return;
  }
  if(kind==='nvconvite'){
    if(!pwOk(pw)){showErr('#l_err',PW_MSG);return;}
    /* O código só é gasto aqui, uma vez. Se a senha falhar depois, a sessão já existe e basta tentar de novo. */
    nvEnvia((ui.conv.ok?Promise.resolve():sb.auth.verifyOtp({token_hash:ui.conv.h,type:ui.conv.t}).then(function(x){if(x.error)throw /fetch|network/i.test(x.error.message||'')?x.error:ptErr('Este link venceu ou já foi usado. Peça um novo a quem enviou.');ui.conv.ok=1;}))
      .then(function(){return sb.auth.updateUser({password:pw}).then(ok_);}).then(function(d){ui.conv=null;ui.lg='entrar';return nvAbre(d.user);}));return;
  }
  if(kind==='nvnova'){
    if(!pwOk(pw)){showErr('#l_err',PW_MSG);return;}
    nvEnvia(sb.auth.updateUser({password:pw}).then(ok_).then(function(d){ui.lg='entrar';return nvAbre(d.user);}));return;
  }
  var loja=v('n_loja'),nome=v('n_nome');
  if(loja.length<2){showErr('#l_err','Informe o nome da loja.');return;}
  if(nome.length<2){showErr('#l_err','Informe seu nome.');return;}
  if(kind==='nvloja'){nvEnvia(nvAbre(null,{loja:loja,nome:nome,leva:leva()}));return;}
  if(!/^\S+@\S+\.\S+$/.test(v('n_email'))){showErr('#l_err','Informe um e-mail válido.');return;}
  if(!pwOk(pw)){showErr('#l_err',PW_MSG);return;}
  var lv=leva();
  nvEnvia(sb.auth.signUp({email:v('n_email'),password:pw,options:{data:{loja:loja,nome:nome},emailRedirectTo:location.origin+location.pathname}}).then(ok_).then(function(d){
    if(d.session)return nvAbre(d.user,{loja:loja,nome:nome,leva:lv});
    if(d.user&&d.user.identities&&!d.user.identities.length)throw ptErr('Já existe uma conta com esse e-mail. Use Já tenho conta.');
    ui.lg='entrar';showLogin();$('#l_user').value=v0;codVis();toast('Enviamos um link para o seu e-mail. Abra o link para entrar.');
  }));
  var v0=v('n_email');
}
function enterApp(u){
  me=u;if(!NV)sessSet(u.id);
  paintMascot();var saida=voo();$('#login').hidden=true;$('#shell').hidden=false;
  ui.view=allowed('hoje')&&location.hash!=='#bip'?'hoje':'bip';ui.sub={};ui.undo=null;ui.chk=null;ui.impPrev=null;ui.impMap=null;ui.impText='';ui.confirm=null;ui.userAct=null;ui.q='';ui.st='';ui.res=null;freshModels();
  render();
  if(location.hash==='#tv')openTV();
  if(saida)saida();
}
/* Decolagem: ao entrar, o astronauta larga a esteira, sobe e vem na direção de quem olha até o visor cobrir a tela;
   os olhos se fecham numa linha e o visor se abre no aplicativo.
   Voa uma cópia da tela. A de verdade já saiu, então o aplicativo responde desde o começo, e qualquer toque ou tecla encerra o voo.
   O aplicativo não se move por baixo: se ele mudasse de tamanho, o primeiro clique erraria o alvo. */
var vooFim=null;
function voo(){
  if(vooFim)vooFim();
  var l=$('#login'),a=l.querySelector('svg.astro');
  if(l.hidden||!a||calmo.matches||document.hidden||!l.animate||location.hash==='#tv')return null;
  var m=a.getScreenCTM(),R={left:m.e,top:m.f,width:312*m.a,height:300*m.d},W=window.innerWidth,H=window.innerHeight,topo=window.scrollY,tempos=l.getAnimations({subtree:true}).map(function(x){return x.currentTime;});
  var v=document.createElement('div'),c=l.cloneNode(true);
  v.className='voo';v.setAttribute('aria-hidden','true');v.inert=true;
  [c].concat([].slice.call(c.querySelectorAll('[id]:not(svg *)'))).forEach(function(e){e.removeAttribute('id');});
  [].forEach.call(c.querySelectorAll('input[type=password]'),function(e){e.value=e.value.replace(/[^]/g,'x');});
  c.querySelector('svg.astro').style.visibility='hidden';[].forEach.call(c.querySelectorAll('.mira,.visto,.vento'),function(e){e.style.visibility='hidden';});
  /* O celular pode estar rolado ou com o teclado aberto: o astronauta parte sempre de dentro da tela. */
  var y=Math.max(0,Math.min(R.top,H-R.height*1.1)),px=VOA_VISOR[0]/312,py=VOA_VISOR[1]/300,G=3,ox=R.left+R.width*px,oy=y+R.height*py,fumo='',raios='';
  for(var i=0;i<7;i++)fumo+='<i style="--x:'+[-150,-105,-60,0,55,100,145][i]+'%;--s:'+[1.1,1.5,1.2,1.7,1.3,1.6,1][i]+'"></i>';
  for(i=0;i<14;i++)raios+='<i style="transform:rotate('+(i*25.7+[0,9,-7][i%3]).toFixed(1)+'deg)"><b></b></i>';
  v.innerHTML='<div class="voo-t"></div><div class="voo-r">'+raios+'</div><div class="voo-f" style="left:'+(R.left+R.width*.12)+'px;top:'+(y+R.height*.86)+'px;width:'+R.width*.2+'px">'+fumo+'</div>'
   /* Desenhado em tamanho triplo e reduzido, para não borrar quando chega perto. */
   +'<div class="voo-a" style="left:'+(ox-R.width*G*px)+'px;top:'+(oy-R.height*G*py)+'px;width:'+R.width*G+'px;height:'+R.height*G+'px;transform-origin:'+px*100+'% '+py*100+'%;transform:scale('+1/G+')">'+astro('normal','voa')+'</div>'
   +'<div class="voo-p"></div><div class="voo-p b"></div>';
  v.firstChild.appendChild(c);
  document.body.insertBefore(v,document.body.firstChild);
  v.firstChild.scrollTop=topo;
  c.getAnimations({subtree:true}).forEach(function(x,i){if(tempos[i]!=null)x.currentTime=tempos[i];});
  return function(){
    window.scrollTo(0,0);
    var SOBE=1300,ast=v.querySelector('.voo-a'),dx=W/2-ox,dy=H/2-oy,un=R.width/312,S=1,q=[],n=36;
    /* Até onde crescer: o visor é um retângulo de 96 por 68 com cantos de 32, e tem de cobrir a tela inteira. */
    while(Math.hypot(Math.max(0,W/2/(un*S)-16),Math.max(0,H/2/(un*S)-2))>30)S*=1.04;
    function an(e,q,ms,d,ea){return e.animate(q,{duration:ms,delay:d||0,easing:ea||SAI,fill:'both'});}
    function suave(x){x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);}
    for(var k=0;k<=n;k++){
      var f=k/n,recua=Math.sin(Math.PI*Math.min(1,f/.26)),u=Math.max(0,(f-.16)/.84),sobe=1-Math.pow(1-suave(u/.8),1.6);
      q.push({offset:f,transform:'translate('+(dx*suave(u/.86)-R.width*.1*recua).toFixed(1)+'px,'+(dy*sobe+R.height*.09*recua-H*.07*Math.sin(Math.PI*suave(u/.86))).toFixed(1)+'px) rotate('+(-9*recua+10*Math.sin(Math.PI*suave(u/.6))-16*suave((u-.3)/.45)).toFixed(2)+'deg) scale('+(Math.exp(Math.log(S)*Math.pow(u,2.5))*(1-.07*recua)/G).toFixed(4)+')'});
    }
    an(ast,q,SOBE,0,'linear');
    /* O sorriso e o reflexo do visor somem antes, para sobrar só a linha dos olhos. */
    [].forEach.call(ast.querySelectorAll('.blink~path,[opacity=".16"]'),function(e){an(e,[{opacity:e.getAttribute('opacity')||1},{opacity:0}],120,SOBE-200,'linear');});
    an(ast.querySelector('.blink'),[{transform:'none'},{transform:'scaleY(.04)'}],170,SOBE-170,'ease-out');
    [].forEach.call(v.querySelectorAll('.voo-f i'),function(e){an(e,[{transform:'scale(.3)',opacity:0},{opacity:1,offset:.2},{transform:'translateX(var(--x)) scale(var(--s))',opacity:0}],800,180);});
    [].forEach.call(v.querySelectorAll('.voo-r b'),function(e,i){an(e,[{transform:'translateX(12vmax) scaleX(.1)',opacity:0},{opacity:.9,offset:.4},{transform:'translateX(75vmax) scaleX(1)',opacity:0}],520,620+i%4*70,'cubic-bezier(.5,0,.8,.6)');});
    an(v.querySelector('.voo-t>*'),[{transform:'none',opacity:1},{transform:'scale(.9)',opacity:0}],620,300,'cubic-bezier(.4,0,.6,1)');
    /* Com o visor cobrindo tudo, as duas metades pretas assumem o lugar dele e se abrem. */
    [ast,v.querySelector('.voo-t')].forEach(function(e){an(e,[{opacity:1},{opacity:0}],1,SOBE+20,'step-end');});
    var fim;[].forEach.call(v.querySelectorAll('.voo-p'),function(e,i){
      an(e,[{opacity:0},{opacity:1}],1,SOBE,'step-end');
      fim=an(e,[{transform:'none'},{transform:'translateY('+(i?101:-101)+'%)'}],520,SOBE+60,'cubic-bezier(.7,0,.2,1)');
    });
    vooFim=function(){
      vooFim=null;v.remove();
      ['pointerdown','keydown'].forEach(function(k){document.removeEventListener(k,corta,true);});
    };
    var corta=function(){if(vooFim)vooFim();};
    ['pointerdown','keydown'].forEach(function(k){document.addEventListener(k,corta,true);});
    fim.onfinish=corta;
  };
}
function doLogin(){
  var now=Date.now();
  if(now<lockUntil){showErr('#l_err','Muitas tentativas. Aguarde '+Math.ceil((lockUntil-now)/1000)+' segundos.');return;}
  var l=$('#l_user').value.trim().toLowerCase(),pw=$('#l_pw').value;
  if(!l||!pw){showErr('#l_err','Informe usuário ou e-mail e a senha.');return;}
  var ehMail=l.indexOf('@')>0;
  $('#l_btn').disabled=true;
  var u=users.filter(function(x){return ehMail?x.email===l:x.login===l;})[0];
  if(ehMail&&!u){$('#l_btn').disabled=false;showErr('#l_err','Esse e-mail não está neste aparelho. Use Entrar na conta da loja.');return;}
  var p=u?hashPw(pw,u.salt):hashPw(pw,newSalt()).then(function(){return null;});
  p.then(function(h){
    $('#l_btn').disabled=false;
    if(u&&h===u.hash){fails=0;enterApp(u);return;}
    fails++;
    if(fails>=5){lockUntil=Date.now()+30000;fails=0;showErr('#l_err','Muitas tentativas. Aguarde 30 segundos.');}
    else showErr('#l_err','Usuário ou senha incorretos.');
    $('#l_pw').value='';$('#l_pw').focus();
  }).catch(function(){$('#l_btn').disabled=false;showErr('#l_err','Este navegador não permite criar o acesso seguro. Abra o link em outro navegador.');});
}
function doSetup(){
  var nome=$('#s_nome').value.trim(),l=$('#s_login').value.trim().toLowerCase(),pw=$('#s_pw').value,pw2=$('#s_pw2').value;
  if(nome.length<2){showErr('#l_err','Informe seu nome.');return;}
  if(!validLogin(l)){showErr('#l_err','Usuário: 3 a 24 caracteres, só letras minúsculas, números, ponto, hífen ou sublinhado.');return;}
  if(!pwOk(pw)){showErr('#l_err',PW_MSG);return;}
  if(pw!==pw2){showErr('#l_err','As senhas não conferem.');return;}
  $('#l_btn').disabled=true;
  makeUser(nome,l,pw,'admin').then(function(u){users=[u];saveUsers();enterApp(u);}).catch(function(){$('#l_btn').disabled=false;showErr('#l_err','Este navegador não permite criar o acesso seguro. Abra o link em outro navegador.');});
}
function logout(){if(NV){nvPedeSaida();return;}sessSet(null);ui.res=null;showLogin();}

/* ---------- Gestão: painel, compras, financeiro, inventário, curva ABC ---------- */
var DAY=864e5;
function gSeed(products){
  var forn=[
    {id:'F1',nome:'Cerâmica Vale Verde',contato:'(32) 99811-2040',prazo:7,pagto:28},
    {id:'F2',nome:'Têxtil Serra Azul',contato:'(31) 98450-1177',prazo:10,pagto:30},
    {id:'F3',nome:'Madeiras Belisário',contato:'(32) 99130-5566',prazo:5,pagto:14}
  ];
  var map=['F1','F1','F2','F2','F3','F3','F1','F3','F3','F2'];
  products.forEach(function(p,i){p.forn=map[i%map.length];});
  var now=Date.now(),t0=startOfDay(now);
  var compras=[
    {id:'OC-1001',ts:now-3*DAY,forn:'F2',itens:[{sku:products[2].sku,qtd:24,custo:products[2].custo}],status:'aberto',prev:t0+4*DAY,op:'Exemplo'},
    {id:'OC-1000',ts:now-9*DAY,forn:'F1',itens:[{sku:products[6].sku,qtd:10,custo:products[6].custo}],status:'aberto',prev:t0-2*DAY,op:'Exemplo'}
  ];
  var contas=[
    {id:'C1',tipo:'pagar',desc:'Aluguel do galpão',cat:'Aluguel',valor:1800,venc:t0+5*DAY,pago:0},
    {id:'C2',tipo:'pagar',desc:'Energia elétrica',cat:'Contas de consumo',valor:412.37,venc:t0-1*DAY,pago:0},
    {id:'C3',tipo:'pagar',desc:'Embalagens e fita',cat:'Embalagem',valor:286.9,venc:t0+12*DAY,pago:0},
    {id:'C4',tipo:'pagar',desc:'Internet',cat:'Contas de consumo',valor:119.9,venc:t0-6*DAY,pago:t0-6*DAY},
    {id:'C5',tipo:'receber',desc:'Repasse Mercado Livre',cat:'Repasse marketplace',valor:2380.5,venc:t0+3*DAY,pago:0},
    {id:'C6',tipo:'receber',desc:'Repasse Shopee',cat:'Repasse marketplace',valor:1490.2,venc:t0+8*DAY,pago:0}
  ];
  return {fornecedores:forn,compras:compras,contas:contas};
}
var TAXA_PADRAO={'Mercado Livre':{pct:16,fixo:6},'Shopee':{pct:20,fixo:4},'Amazon':{pct:15,fixo:0},'Loja própria':{pct:4.99,fixo:0}};
function gNorm(){
  if(!S.fornecedores){
    if(S.sample!==false&&S.products.length){var g=gSeed(S.products);S.fornecedores=g.fornecedores;S.compras=g.compras;S.contas=g.contas;}
    else{S.fornecedores=[];S.compras=[];S.contas=[];}
  }
  S.compras=S.compras||[];S.contas=S.contas||[];
  if(!S.taxas){S.taxas={};CANAIS.forEach(function(c){S.taxas[c]={pct:TAXA_PADRAO[c].pct,fixo:TAXA_PADRAO[c].fixo};});}
  S.cobertura=S.cobertura||30;
}
gNorm();
function gFresh(){ui.fo={};ui.ct={tipo:'pagar',cat:'Despesa operacional'};ui.inv={};ui.invRes=null;ui.sug={};ui.gp=ui.gp||30;ui.fm=ui.fm||0;ui.cf=ui.cf||'abertas';ui.ocSel=null;}

function gid(p){return p+Date.now().toString(36).toUpperCase().slice(-5)+Math.floor(Math.random()*36).toString(36).toUpperCase();}
function fornById(id){return S.fornecedores.filter(function(f){return f.id===id;})[0];}
function fornNome(id){var f=fornById(id);return f?f.nome:'Sem fornecedor';}
function saleCusto(s){var p=prodBySku(s.sku);return (s.custo!=null?s.custo:(p?p.custo:0))*s.qtd;}
function saleTaxa(s){var t=S.taxas[s.canal]||{pct:0,fixo:0};return s.valor*(Number(t.pct)||0)/100+(Number(t.fixo)||0);}
function salesRange(from,to){return S.sales.filter(function(s){return s.ts>=from&&s.ts<to;});}
function resumo(list){
  var r={fat:0,custo:0,taxa:0,n:list.length,un:0};
  list.forEach(function(s){r.fat+=s.valor;r.custo+=saleCusto(s);r.taxa+=saleTaxa(s);r.un+=s.qtd;});
  r.lucro=r.fat-r.custo-r.taxa;r.mg=r.fat?r.lucro/r.fat*100:0;r.tk=r.n?r.fat/r.n:0;return r;
}
function pctf(v){return (Math.round(v*10)/10).toLocaleString('pt-BR')+'%';}
function delta(a,b){
  if(!b)return '<span class="x">sem período anterior</span>';
  var d=(a-b)/Math.abs(b)*100,up=d>=0;
  return '<span class="dl '+(up?'up':'dn')+'">'+(up?'▲ ':'▼ ')+pctf(Math.abs(d))+'</span><span class="x"> vs período anterior</span>';
}
function aCaminho(sku){var n=0;S.compras.forEach(function(c){if(c.status==='aberto')c.itens.forEach(function(i){if(i.sku===sku)n+=i.qtd;});});return n;}
function mediaDia(sku,dias){dias=dias||30;var from=startOfDay(Date.now())-(dias-1)*DAY,q=0;var em={};S.products.forEach(function(p){if(p.kit)p.kit.forEach(function(c){if(c.sku===sku)em[p.sku]=(em[p.sku]||0)+c.qtd;});});S.sales.forEach(function(s){if(s.ts<from)return;if(s.sku===sku)q+=s.qtd;else if(em[s.sku])q+=s.qtd*em[s.sku];});return q/dias;}
function sugestao(p){if(p.kit)return 0;var m=mediaDia(p.sku),alvo=Math.ceil(m*S.cobertura)+(p.minimo||0);return Math.max(0,alvo-p.saldo-aCaminho(p.sku));}
function cobDias(p){var m=mediaDia(p.sku);return m>0?Math.floor(p.saldo/m):null;}
function contaAtrasada(c){return !c.pago&&c.venc<startOfDay(Date.now());}
function csvCell(v){v=v==null?'':String(v);return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
function csvDown(nome,heads,rows){
  var t='﻿'+[heads].concat(rows).map(function(r){return r.map(csvCell).join(';');}).join('\r\n');
  eoSave(nome+'.csv',t,'text/csv;charset=utf-8').catch(function(){});
}
function n2(v){return (Math.round(v*100)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});}

/* Painel */
function abc(dias){
  var from=startOfDay(Date.now())-(dias-1)*DAY,m={};
  S.products.forEach(function(p){m[p.sku]={p:p,fat:0,un:0,lucro:0};});
  S.sales.forEach(function(s){if(s.ts<from||!m[s.sku])return;var x=m[s.sku];x.fat+=s.valor;x.un+=s.qtd;x.lucro+=s.valor-saleCusto(s)-saleTaxa(s);});
  var list=Object.keys(m).map(function(k){return m[k];}).sort(function(a,b){return b.fat-a.fat;});
  var tot=list.reduce(function(a,x){return a+x.fat;},0),acc=0;
  list.forEach(function(x){acc+=x.fat;x.acum=tot?acc/tot*100:0;x.cl=!x.fat?'—':x.acum<=80.0001||x===list[0]?'A':x.acum<=95.0001?'B':'C';});
  return list;
}
function alertas(){
  var a=[],t0=startOfDay(Date.now());
  var zer=S.products.filter(function(p){return !p.kit&&p.saldo<=0;}),low=S.products.filter(function(p){return !p.kit&&p.saldo>0&&p.saldo<=p.minimo;});
  var sug=S.products.filter(function(p){return sugestao(p)>0;});
  var venc=S.contas.filter(contaAtrasada),hoje=S.contas.filter(function(c){return !c.pago&&c.tipo==='pagar'&&c.venc>=t0&&c.venc<t0+3*DAY;});
  var atr=S.compras.filter(function(c){return c.status==='aberto'&&c.prev<t0;});
  var dev=S.returns.filter(function(r){return r.status==='Em análise';});
  var pend=ativos().filter(function(o){return o.etapa<2;});
  if(zer.length)a.push({k:'bad',t:zer.length+(zer.length===1?' produto zerado':' produtos zerados'),d:zer.slice(0,3).map(function(p){return p.nome;}).join(', ')+(zer.length>3?'…':''),go:'compras',sub:'r',b:'Ver reposição'});
  if(venc.length)a.push({k:'bad',t:venc.length+(venc.length===1?' conta vencida':' contas vencidas'),d:brl(venc.reduce(function(s,c){return s+ctRest(c);},0))+' em aberto',go:'fin',sub:'c',b:'Ver contas',cf:'vencidas'});
  if(atr.length)a.push({k:'warn',t:atr.length+(atr.length===1?' compra atrasada':' compras atrasadas'),d:atr.map(function(c){return c.id+' ('+fornNome(c.forn)+')';}).join(', '),go:'compras',sub:'o',b:'Ver ordens'});
  if(low.length)a.push({k:'warn',t:low.length+' abaixo do mínimo',d:low.slice(0,3).map(function(p){return p.nome+' ('+p.saldo+')';}).join(', ')+(low.length>3?'…':''),go:'est',sub:'s',b:'Ver saldo'});
  if(hoje.length)a.push({k:'warn',t:hoje.length+' a pagar em até 3 dias',d:brl(hoje.reduce(function(s,c){return s+ctRest(c);},0)),go:'fin',sub:'c',b:'Ver contas',cf:'abertas'});
  if(sug.length)a.push({k:'info',t:'Comprar '+sug.length+(sug.length===1?' produto':' produtos'),d:'Sugestão para '+S.cobertura+' dias de estoque',go:'compras',sub:'r',b:'Gerar compra'});
  if(dev.length)a.push({k:'info',t:dev.length+(dev.length===1?' devolução em análise':' devoluções em análise'),d:'Defina o destino de cada uma',go:'dev',sub:'f',b:'Ver fila'});
  if(pend.length)a.push({k:'info',t:pend.length+' pacotes sem conferência',d:'Expedição de hoje',go:'bip',b:'Bipar'});
  return a;
}
function viewPainel(){
  var d=ui.gp,to=Date.now()+1,from=startOfDay(Date.now())-(d-1)*DAY,r=resumo(salesRange(from,to)),r0=resumo(salesRange(from-d*DAY,from));
  var estV=0,estP=0;S.products.forEach(function(p){if(p.saldo>0&&!p.kit){estV+=p.saldo*p.custo;estP+=p.saldo*p.preco;}});
  var t0=startOfDay(Date.now()),pag7=0,rec7=0;
  S.contas.forEach(function(c){if(!c.pago&&c.venc<t0+7*DAY){if(c.tipo==='pagar')pag7+=ctRest(c);else rec7+=ctRest(c);}});
  var per='<div class="per" role="group" aria-label="Período">'+[[7,'7 dias'],[30,'30 dias'],[90,'90 dias']].map(function(x){return '<button data-act="g-per" data-v="'+x[0]+'" aria-pressed="'+(d===x[0])+'"'+(d===x[0]?' class="on"':'')+'>'+x[1]+'</button>';}).join('')+'</div>';
  var al=alertas();
  var alH=al.length?'<div class="alerts">'+al.map(function(x){return '<article class="al '+x.k+'"><div><b>'+esc(x.t)+'</b><p>'+esc(x.d)+'</p></div><button class="btn sm" data-act="g-go" data-v="'+x.go+'" data-s="'+(x.sub||'')+'" data-cf="'+(x.cf||'')+'">'+x.b+'</button></article>';}).join('')+'</div>'
    :'<div class="card"><div class="void">'+astro('happy','head')+'<p>Tudo em dia. Nenhum alerta agora.</p></div></div>';
  var cr=CANAIS.map(function(c){var x=resumo(salesRange(from,to).filter(function(s){return s.canal===c;}));x.c=c;return x;}).filter(function(x){return x.n;}).sort(function(a,b){return b.lucro-a.lucro;});
  var crH='<div class="tbl-wrap"><table style="min-width:560px"><thead><tr><th>Canal</th><th>Faturamento</th><th>Taxas</th><th>Custo</th><th>Lucro</th><th>Margem</th></tr></thead><tbody>'
    +(cr.map(function(x){return '<tr><td>'+esc(x.c)+'</td><td class="m">'+brl(x.fat)+'</td><td class="m">'+brl(x.taxa)+'</td><td class="m">'+brl(x.custo)+'</td><td class="m"><b>'+brl(x.lucro)+'</b></td><td><span class="st '+(x.mg<10?'zero':x.mg<20?'low':'s2')+'">'+pctf(x.mg)+'</span></td></tr>';}).join('')||noRows(6))+'</tbody></table></div>';
  var top=abc(d).filter(function(x){return x.fat;}).sort(function(a,b){return b.lucro-a.lucro;}).slice(0,6).map(function(x){return [x.p.nome,Math.round(x.lucro)];}).filter(function(x){return x[1]>0;});
  return head('Painel de gestão','Como o negócio está agora: vendas, lucro, estoque, caixa e o que pede ação.',per)
   +'<h3 class="sec">Hoje</h3>'+hojeHTML()+'<h3 class="sec">Expedição de hoje</h3>'+expTiles()+'<h3 class="sec">Período</h3>'
   +'<div class="cols"><div class="tile"><span class="sub">Faturamento</span><span class="n sm">'+brl(r.fat)+'</span>'+delta(r.fat,r0.fat)+'</div>'
   +'<div class="tile"><span class="sub">Lucro após custo e taxas</span><span class="n sm">'+brl(r.lucro)+'</span>'+delta(r.lucro,r0.lucro)+'</div>'
   +'<div class="tile"><span class="sub">Margem líquida</span><span class="n sm">'+pctf(r.mg)+'</span><span class="x">'+r.n+' vendas, '+r.un+' unidades</span></div>'
   +'<div class="tile"><span class="sub">Ticket médio</span><span class="n sm">'+brl(r.tk)+'</span>'+delta(r.tk,r0.tk)+'</div></div>'
   +'<div class="cols"><div class="tile"><span class="sub">Estoque a custo</span><span class="n sm">'+brl(estV)+'</span><span class="x">'+brl(estP)+' a preço de venda</span></div>'
   +'<div class="tile"><span class="sub">A pagar em 7 dias</span><span class="n sm">'+brl(pag7)+'</span><span class="x">inclui vencidas</span></div>'
   +'<div class="tile"><span class="sub">A receber em 7 dias</span><span class="n sm">'+brl(rec7)+'</span></div>'
   +'<div class="tile"><span class="sub">Saldo previsto 7 dias</span><span class="n sm'+(rec7-pag7<0?' neg':'')+'">'+brl(rec7-pag7)+'</span></div></div>'
   +'<h3 class="sec">Pede ação</h3>'+alH
   +'<div class="card" style="margin-top:14px"><h3 class="disp">Lucro por canal</h3>'+crH+'<p class="hint">Taxas de cada canal em Financeiro, aba Taxas.</p></div>'
   +'<div class="two"><div class="card"><h3 class="disp">Produtos que mais dão lucro</h3>'+barsHTML(top,function(v){return brl(v);})+'</div><div class="card"><h3 class="disp">Faturamento nos últimos 14 dias</h3>'+chartDias()+'</div></div>';
}

/* Estoque: inventário, curva ABC, cadastro */
function invScan(raw){
  var code=String(raw||'').trim();if(!code)return;
  var p=prodByCode(code);
  if(!p){ui.res2={tone:'bad',title:'Não cadastrado',big:'Produto desconhecido',lines:['O código '+code+' não está no cadastro.']};fb('bad');render();return;}
  if(p.kit){ui.res2={tone:'warn',title:'Isto é um kit',big:p.nome,lines:['Conte os componentes, porque o kit não tem estoque próprio.']};fb('warn');render();return;}
  ui.inv[p.sku]=(ui.inv[p.sku]||0)+1;
  ui.res2={tone:'ok',title:'Contado',big:p.nome,lines:[ui.inv[p.sku]+' contados. O sistema diz '+p.saldo+'.']};
  fb('ok');render();
}
function invBody(){
  var skus=Object.keys(ui.inv),div=0;
  var rows=skus.map(function(k){var p=prodBySku(k),c=ui.inv[k],df=c-(p?p.saldo:0);if(df)div++;
    return '<tr><td class="m">'+esc(k)+'</td><td>'+esc(p?p.nome:k)+'</td><td class="m">'+(p?p.saldo:0)+'</td><td><input class="qty" type="number" min="0" step="1" value="'+c+'" data-act="invqty" data-k="'+esc(k)+'" aria-label="Contagem de '+esc(k)+'"></td><td class="m"><b class="'+(df<0?'neg':'')+'">'+(df>0?'+':'')+df+'</b></td></tr>';}).join('');
  return '<div class="bip"><div class="col"><section class="card lbl"><div class="cell"><form id="invForm" class="scan" autocomplete="off"><label class="field"><span>Código de barras do produto</span><input id="invIn" data-scan type="text" autocomplete="off" spellcheck="false" placeholder="Bipe cada unidade da prateleira"></label></form></div>'
   +'<div id="res2" class="res idle" aria-live="assertive"></div></section><div class="try">Testar sem leitor: <button class="btn sm" data-act="inv-sim">Produto de exemplo</button></div></div>'
   +'<aside class="card"><h3 class="disp">Contagem</h3>'
   +(rows?'<div class="tbl-wrap"><table style="min-width:440px"><thead><tr><th>SKU</th><th>Produto</th><th>Sistema</th><th>Contado</th><th>Diferença</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="hint">Bipe tudo o que está na prateleira. Só os produtos contados são ajustados.</p>')
   +(ui.confirm==='inv'?'<div class="confirm"><span>Ajustar '+div+(div===1?' produto':' produtos')+' para o valor contado?</span><button class="btn pri" data-act="inv-do">Confirmar ajuste</button><button class="btn" data-act="close-cancel">Cancelar</button></div>'
     :'<div class="acts"><button class="btn pri" data-act="inv-ask"'+(div?'':' disabled')+'>Ajustar estoque ('+div+')</button><button class="btn" data-act="inv-clear"'+(rows?'':' disabled')+'>Limpar</button></div>')+'</aside></div>';
}
function invDo(){
  var n=0;Object.keys(ui.inv).forEach(function(k){var p=prodBySku(k);if(!p)return;var df=ui.inv[k]-p.saldo;if(df){mov('ajuste',k,df,'Inventário '+fmtDate(todayISO()));n++;}});
  ui.inv={};ui.confirm=null;ui.res2={tone:'ok',title:'Inventário lançado',big:n+(n===1?' produto ajustado':' produtos ajustados'),lines:['As diferenças estão em Movimentações, tipo Ajuste.']};
  save();render();toast('Inventário lançado');
}
function abcBody(){
  var l=abc(90),cnt={A:0,B:0,C:0,'—':0};l.forEach(function(x){cnt[x.cl]++;});
  var parado=l.filter(function(x){return !x.fat&&x.p.saldo>0&&!x.p.kit;}),pv=parado.reduce(function(a,x){return a+x.p.saldo*x.p.custo;},0);
  return '<div class="cols"><div class="tile"><span class="sub">Classe A</span><span class="n">'+cnt.A+'</span><span class="x">80% do faturamento</span></div><div class="tile"><span class="sub">Classe B</span><span class="n">'+cnt.B+'</span><span class="x">próximos 15%</span></div><div class="tile"><span class="sub">Classe C</span><span class="n">'+cnt.C+'</span><span class="x">últimos 5%</span></div><div class="tile"><span class="sub">Parados em 90 dias</span><span class="n">'+parado.length+'</span><span class="x">'+brl(pv)+' a custo</span></div></div>'
   +'<div class="acts" style="margin-bottom:10px"><button class="btn sm" data-act="abc-csv">Exportar CSV</button><span class="hint">Base: vendas dos últimos 90 dias.</span></div>'
   +'<div class="tbl-wrap"><table><thead><tr><th>Classe</th><th>SKU</th><th>Produto</th><th>Faturamento</th><th>% acum.</th><th>Lucro</th><th>Venda/dia</th><th>Saldo</th><th>Cobertura</th></tr></thead><tbody>'
   +(l.map(function(x){var cb=cobDias(x.p);return '<tr><td><span class="st '+(x.cl==='A'?'s2':x.cl==='B'?'s1':'')+'">'+x.cl+'</span></td><td class="m">'+esc(x.p.sku)+'</td><td>'+esc(x.p.nome)+'</td><td class="m">'+brl(x.fat)+'</td><td class="m">'+pctf(x.acum)+'</td><td class="m">'+brl(x.lucro)+'</td><td class="m">'+n2(mediaDia(x.p.sku,90))+'</td><td class="m">'+x.p.saldo+'</td><td>'+(cb==null?'<span class="hint">sem giro</span>':'<span class="st '+(cb<7?'zero':cb<15?'low':'s2')+'">'+cb+' dias</span>')+'</td></tr>';}).join('')||noRows(9))+'</tbody></table></div>';
}
function cadBody(){
  var fo=[['','Sem fornecedor']].concat(S.fornecedores.map(function(f){return [f.id,f.nome];}));
  return '<p class="hint" style="margin-bottom:10px">Altere direto na tabela. Salva sozinho ao sair do campo.</p><div class="tbl-wrap"><table style="min-width:880px"><thead><tr><th>SKU</th><th>Produto</th><th>Preço</th><th>Custo</th><th>Margem bruta</th><th>Mínimo</th><th>Fornecedor</th></tr></thead><tbody>'
   +(S.products.map(function(p){var mg=p.preco?(p.preco-p.custo)/p.preco*100:0;
     return '<tr><td class="m">'+esc(p.sku)+'</td><td><input class="inp cin" data-pe="'+esc(p.sku)+'" data-f="nome" value="'+esc(p.nome)+'" maxlength="80" aria-label="Nome"></td>'
      +'<td><input class="qty" inputmode="decimal" data-pe="'+esc(p.sku)+'" data-f="preco" value="'+n2(p.preco)+'" aria-label="Preço"></td>'
      +'<td><input class="qty" inputmode="decimal" data-pe="'+esc(p.sku)+'" data-f="custo" value="'+n2(p.custo)+'" aria-label="Custo"></td>'
      +'<td><span class="st '+(mg<30?'zero':mg<45?'low':'s2')+'">'+pctf(mg)+'</span></td>'
      +'<td><input class="qty" type="number" min="0" step="1" data-pe="'+esc(p.sku)+'" data-f="minimo" value="'+p.minimo+'" aria-label="Mínimo"></td>'
      +'<td><select class="inp" data-pe="'+esc(p.sku)+'" data-f="forn" aria-label="Fornecedor">'+opts(fo,p.forn||'')+'</select></td></tr>';}).join('')||noRows(7))+'</tbody></table></div>';
}
function prodEdit(t){
  var p=prodBySku(t.getAttribute('data-pe')),f=t.getAttribute('data-f');if(!p)return;
  if(f==='nome'){var v=t.value.trim();if(v.length<2){toast('Nome muito curto.');t.value=p.nome;return;}p.nome=v;}
  else if(f==='forn')p.forn=t.value;
  else{var n=num(t.value);if(isNaN(n)||n<0){toast('Valor inválido.');render();return;}p[f]=f==='minimo'?Math.round(n):Math.round(n*100)/100;}
  save();if(f==='preco'||f==='custo')render();else toast('Salvo');
}

/* Compras */
function viewCompras(){
  var s=cur('compras','r'),body='';
  if(s==='r'){
    var list=S.products.map(function(p){return {p:p,s:ui.sug[p.sku]!=null?ui.sug[p.sku]:sugestao(p)};}).filter(function(x){return ui.ff==='all'||x.s>0;});
    var tot=0,n=0;
    var rows=list.map(function(x){var p=x.p,m=mediaDia(p.sku),cb=cobDias(p);tot+=x.s*p.custo;if(x.s>0)n++;
      return '<tr><td class="m">'+esc(p.sku)+'</td><td>'+esc(p.nome)+'</td><td>'+esc(fornNome(p.forn))+'</td><td class="m"><b class="'+(p.saldo<=0?'neg':'')+'">'+p.saldo+'</b></td><td class="m">'+aCaminho(p.sku)+'</td><td class="m">'+n2(m)+'</td><td>'+(cb==null?'<span class="hint">sem giro</span>':cb+' dias')+'</td><td><input class="qty" type="number" min="0" step="1" value="'+x.s+'" data-sug="'+esc(p.sku)+'" aria-label="Comprar de '+esc(p.sku)+'"></td><td class="m">'+brl(x.s*p.custo)+'</td></tr>';}).join('');
    body='<div class="card formcard" style="margin-bottom:16px"><div class="form3"><label class="field"><span>Quero estoque para quantos dias?</span><input type="number" min="1" max="180" step="1" id="gcob" value="'+S.cobertura+'"></label><label class="field"><span>Mostrar</span><select id="ff">'+opts([['','Só o que precisa comprar'],['all','Todos os produtos']],ui.ff)+'</select></label></div>'
     +'<p class="hint">Sugestão = venda média dos últimos 30 dias × dias desejados + estoque mínimo − saldo − o que já está a caminho.</p></div>'
     +'<div class="tbl-wrap"><table style="min-width:900px"><thead><tr><th>SKU</th><th>Produto</th><th>Fornecedor</th><th>Saldo</th><th>A caminho</th><th>Venda/dia</th><th>Dura</th><th>Comprar</th><th>Custo</th></tr></thead><tbody>'+(rows||noRows(9))+'</tbody></table></div>'
     +'<div class="acts" style="margin-top:14px"><span class="total">'+brl(tot)+'</span><button class="btn pri" data-act="oc-gen"'+(n?'':' disabled')+'>Gerar ordens de compra ('+n+(n===1?' item':' itens')+')</button><button class="btn" data-act="sug-reset">Recalcular</button><button class="btn" data-act="sug-csv">Exportar CSV</button></div>';
  }else if(s==='o'){
    var t0=startOfDay(Date.now());
    var oc=S.compras.slice().sort(function(a,b){return (a.status==='aberto'?0:1)-(b.status==='aberto'?0:1)||b.ts-a.ts;});
    body=oc.length?'<div class="tbl-wrap"><table style="min-width:860px"><thead><tr><th>Ordem</th><th>Fornecedor</th><th>Emitida</th><th>Previsão</th><th>Itens</th><th>Total</th><th>Situação</th><th></th></tr></thead><tbody>'
     +oc.map(function(c){var tt=c.itens.reduce(function(a,i){return a+i.qtd*i.custo;},0),un=c.itens.reduce(function(a,i){return a+i.qtd;},0),late=c.status==='aberto'&&c.prev<t0;
       var st=c.status==='recebido'?'<span class="st s2">Recebida</span>':c.status==='cancelado'?'<span class="st">Cancelada</span>':late?'<span class="st zero">Atrasada</span>':'<span class="st s1">A caminho</span>';
       var ac='<button class="btn sm" data-act="oc-print" data-id="'+c.id+'">Imprimir</button>'+(c.status==='aberto'?(ui.ocSel===c.id?'<button class="btn sm pri" data-act="oc-rec" data-id="'+c.id+'">Confirmar recebimento</button><button class="btn sm" data-act="oc-x" data-id="'+c.id+'">Cancelar ordem</button><button class="btn sm" data-act="close-cancel">Voltar</button>':'<button class="btn sm" data-act="oc-sel" data-id="'+c.id+'">Receber…</button>'):'');
       return '<tr><td class="m"><b>'+esc(c.id)+'</b></td><td>'+esc(fornNome(c.forn))+'</td><td class="m">'+fmtDT(c.ts)+'</td><td class="m">'+fmtTs(c.prev)+'</td><td class="m">'+c.itens.length+' ('+un+' un.)</td><td class="m">'+brl(tt)+'</td><td>'+st+'</td><td><span class="acts" style="flex-wrap:nowrap">'+ac+'</span></td></tr>';}).join('')+'</tbody></table></div>'
     +'<p class="hint" style="margin-top:10px">Ao receber, o estoque entra, o custo do produto é atualizado e a conta a pagar é criada com o prazo do fornecedor.</p>'
     :vazio('Nenhuma ordem de compra ainda. Gere em Reposição.');
  }else{
    var rows2=S.fornecedores.map(function(f){var np=S.products.filter(function(p){return p.forn===f.id;}).length;return '<tr><td><b>'+esc(f.nome)+'</b></td><td>'+esc(f.contato||'—')+'</td><td class="m">'+f.prazo+' dias</td><td class="m">'+f.pagto+' dias</td><td class="m">'+np+'</td><td><button class="btn sm" data-act="forn-del" data-id="'+f.id+'"'+(np?' disabled title="Tire os produtos deste fornecedor antes"':'')+'>Remover</button></td></tr>';}).join('');
    body='<div class="tbl-wrap" style="margin-bottom:18px"><table style="min-width:640px"><thead><tr><th>Fornecedor</th><th>Contato</th><th>Entrega</th><th>Pagamento</th><th>Produtos</th><th></th></tr></thead><tbody>'+(rows2||noRows(6))+'</tbody></table></div>'
     +'<form class="card formcard" data-form="gforn"><h3 class="disp">Novo fornecedor</h3><div class="form3">'
     +'<label class="field"><span>Nome</span><input type="text" data-m="fo.nome" value="'+mval('fo','nome')+'" maxlength="60"></label>'
     +'<label class="field"><span>Contato <span class="hint">(telefone ou e-mail)</span></span><input type="text" data-m="fo.contato" value="'+mval('fo','contato')+'" maxlength="60"></label>'
     +'<label class="field"><span>Prazo de entrega (dias)</span><input type="text" inputmode="numeric" data-m="fo.prazo" value="'+mval('fo','prazo')+'" placeholder="7"></label>'
     +'<label class="field"><span>Prazo de pagamento (dias)</span><input type="text" inputmode="numeric" data-m="fo.pagto" value="'+mval('fo','pagto')+'" placeholder="28"></label></div>'
     +'<div class="acts"><button class="btn pri" type="submit">Cadastrar fornecedor</button></div></form>';
  }
  return head('Compras','Quanto comprar, de quem, e o que já está a caminho.')+subs('compras',[['r','Reposição'],['o','Ordens de compra'],['f','Fornecedores']])+body;
}
function ocGen(){
  var g={},t0=startOfDay(Date.now()),ids=[];
  S.products.forEach(function(p){var q=ui.sug[p.sku]!=null?ui.sug[p.sku]:sugestao(p);if(q>0){var k=p.forn||'';(g[k]=g[k]||[]).push({sku:p.sku,qtd:q,custo:p.custo});}});
  var seq=S.compras.reduce(function(m,c){var n=parseInt(String(c.id).replace(/^\D+/,''),10);return n>m?n:m;},1000);
  Object.keys(g).forEach(function(k){var f=fornById(k);seq++;var id='OC-'+seq+(NV?'-'+Math.random().toString(36).replace(/[^a-z]/g,'').slice(0,3).toUpperCase():'');ids.push(id);S.compras.unshift({id:id,ts:Date.now(),forn:k,itens:g[k],status:'aberto',prev:t0+(f?f.prazo:7)*DAY,op:me.nome});});
  ui.sug={};save();ui.sub.compras='o';render();toast(ids.length+(ids.length===1?' ordem criada: ':' ordens criadas: ')+ids.join(', '));
}
function ocRec(id){
  var c=S.compras.filter(function(x){return x.id===id;})[0];if(!c||c.status!=='aberto')return;
  var f=fornById(c.forn),tt=0;
  c.itens.forEach(function(i,k){var p=prodBySku(i.sku);if(p){if(p.saldo>0&&i.custo!==p.custo)p.custo=Math.round(((p.saldo*p.custo)+(i.qtd*i.custo))/(p.saldo+i.qtd)*100)/100;else p.custo=i.custo;}mov('entrada',i.sku,i.qtd,c.id,'R'+c.id+'-'+k);tt+=i.qtd*i.custo;});
  c.status='recebido';c.recebido=Date.now();ui.ocSel=null;
  S.contas.unshift({id:'CR'+c.id,tipo:'pagar',desc:'Compra '+c.id+' — '+fornNome(c.forn),cat:'Mercadoria',valor:Math.round(tt*100)/100,venc:startOfDay(Date.now())+(f?f.pagto:0)*DAY,pago:0,ref:c.id});
  save();render();toast(c.id+' recebida. Estoque e contas atualizados.');
}
function ocPrint(id){
  var c=S.compras.filter(function(x){return x.id===id;})[0];if(!c)return;
  var f=fornById(c.forn),tt=0;
  var rows=c.itens.map(function(i,k){var p=prodBySku(i.sku),v=i.qtd*i.custo;tt+=v;return '<tr><td>'+(k+1)+'</td><td class="m">'+esc(i.sku)+'</td><td>'+esc(p?p.nome:i.sku)+'</td><td class="r">'+i.qtd+'</td><td class="r">'+brl(i.custo)+'</td><td class="r">'+brl(v)+'</td></tr>';}).join('');
  $('#printArea').innerHTML='<div class="ocdoc"><div class="oh"><div><b class="wm">'+esc(S.loja||'Skannio')+'</b><p>Ordem de compra</p></div><div class="r"><b class="m">'+esc(c.id)+'</b><p>Emitida em '+fmtDT(c.ts)+'</p><p>Entrega prevista: '+fmtTs(c.prev)+'</p></div></div>'
   +'<div class="ob"><div><span>Fornecedor</span><b>'+esc(f?f.nome:'Sem fornecedor')+'</b>'+(f&&f.contato?'<p>'+esc(f.contato)+'</p>':'')+'</div><div><span>Pagamento</span><b>'+(f?f.pagto+' dias após o recebimento':'A combinar')+'</b></div><div><span>Emitida por</span><b>'+esc(c.op||'')+'</b></div></div>'
   +'<table><thead><tr><th>#</th><th>SKU</th><th>Produto</th><th class="r">Qtd</th><th class="r">Custo un.</th><th class="r">Total</th></tr></thead><tbody>'+rows+'</tbody><tfoot><tr><td colspan="5" class="r">Total da ordem</td><td class="r"><b>'+brl(tt)+'</b></td></tr></tfoot></table>'
   +'<div class="sig"><div>Conferido por</div><div>Recebido em ___/___/______</div></div></div>';
  $('#pageStyle').textContent='@page{size:A4;margin:14mm}';
  ui.gTitle=document.title;document.title='Ordem de compra '+c.id+' - '+(f?f.nome:'sem fornecedor');
  document.body.classList.add('prt-on');
  try{window.print();}catch(x){document.body.classList.remove('prt-on');$('#printArea').innerHTML='';document.title=ui.gTitle;ui.gTitle=null;toast('A impressão está bloqueada aqui.');}
}
window.addEventListener('afterprint',function(){if(ui.gTitle){document.title=ui.gTitle;ui.gTitle=null;}});

/* Financeiro */
var CATS_P=['Mercadoria','Aluguel','Contas de consumo','Embalagem','Frete','Salários','Impostos','Marketing','Despesa operacional','Outros'];
var CATS_R=['Repasse marketplace','Venda à vista','Outras receitas'];
function mesRange(off){var d=new Date();d.setDate(1);d.setHours(0,0,0,0);d.setMonth(d.getMonth()-off);var a=d.getTime();d.setMonth(d.getMonth()+1);return [a,d.getTime()];}
function viewFin(){
  var s=cur('fin','r'),body='',t0=startOfDay(Date.now());
  if(s==='r'){
    var mr=mesRange(ui.fm),r=resumo(salesRange(mr[0],mr[1]));
    var dv=S.returns.filter(function(x){return x.ts>=mr[0]&&x.ts<mr[1];}).reduce(function(a,x){return a+(x.valor||0);},0);
    var desp={},dt=0;S.contas.forEach(function(c){if(c.tipo==='pagar'&&c.cat!=='Mercadoria'){var pv=ctPgEntre(c,mr[0],mr[1]);if(pv){desp[c.cat]=(desp[c.cat]||0)+pv;dt+=pv;}}});
    var outras=S.contas.filter(function(c){return c.tipo==='receber'&&c.cat==='Outras receitas';}).reduce(function(a,c){return a+ctPgEntre(c,mr[0],mr[1]);},0);
    /* O que voltou para a prateleira não é custo: vai ser vendido de novo. */
    var volta=S.returns.reduce(function(a,x){var p=x.ts>=mr[0]&&x.ts<mr[1]&&x.destino==='estoque'&&x.sku?prodBySku(x.sku):null;return a+(p?p.custo:0);},0);
    var lb=r.fat-dv-r.taxa-r.custo+volta,res=lb-dt+outras;
    var mn=new Date(mr[0]).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
    function ln(t,v,cls){return '<tr class="'+(cls||'')+'"><td>'+t+'</td><td class="m r">'+brl(v)+'</td><td class="m r">'+(r.fat?pctf(v/r.fat*100):'—')+'</td></tr>';}
    var dre='<div class="tbl-wrap fixa"><table class="dre" style="min-width:460px"><thead><tr><th>Resultado de '+esc(mn)+'</th><th class="r">Valor</th><th class="r">% da receita</th></tr></thead><tbody>'
      +ln('Receita de vendas',r.fat,'tt')+ln('(−) Devoluções',-dv)+ln('(−) Taxas e comissões dos canais',-r.taxa)+ln('(−) Custo das mercadorias vendidas',-r.custo)+(volta?ln('(+) Custo do que voltou ao estoque',volta):'')+ln('= Lucro bruto',lb,'tt')
      +Object.keys(desp).sort(function(a,b){return desp[b]-desp[a];}).map(function(k){return ln('(−) '+esc(k),-desp[k]);}).join('')
      +(outras?ln('(+) Outras receitas',outras):'')+ln('= Resultado do mês',res,'tt '+(res<0?'neg':'pos'))+'</tbody></table></div>';
    var fx=[0,0,0,0],fl=['Vencidas','Próximos 7 dias','8 a 15 dias','16 a 30 dias'];
    var fxr=[0,0,0,0];
    S.contas.forEach(function(c){if(c.pago)return;var d=(c.venc-t0)/DAY,i=d<0?0:d<7?1:d<15?2:d<30?3:-1;if(i<0)return;if(c.tipo==='pagar')fx[i]+=ctRest(c);else fxr[i]+=ctRest(c);});
    var fluxo='<div class="tbl-wrap"><table style="min-width:460px"><thead><tr><th>Quando</th><th class="r">Entra</th><th class="r">Sai</th><th class="r">Saldo</th></tr></thead><tbody>'
      +fl.map(function(l,i){var sd=fxr[i]-fx[i];return '<tr><td>'+l+'</td><td class="m r">'+brl(fxr[i])+'</td><td class="m r">'+brl(fx[i])+'</td><td class="m r"><b class="'+(sd<0?'neg':'')+'">'+brl(sd)+'</b></td></tr>';}).join('')+'</tbody></table></div>';
    body='<div class="acts" style="margin-bottom:14px"><select id="gfm" class="inp" style="width:auto" aria-label="Mês">'+opts([[0,'Este mês'],[1,'Mês passado'],[2,'Há 2 meses'],[3,'Há 3 meses']],ui.fm)+'</select><button class="btn" data-act="dre-print">Imprimir resultado</button></div>'
     +'<div class="cols"><div class="tile"><span class="sub">Receita</span><span class="n sm">'+brl(r.fat)+'</span></div><div class="tile"><span class="sub">Lucro bruto</span><span class="n sm">'+brl(lb)+'</span></div><div class="tile"><span class="sub">Despesas pagas</span><span class="n sm">'+brl(dt)+'</span></div><div class="tile"><span class="sub">Resultado</span><span class="n sm'+(res<0?' neg':'')+'">'+brl(res)+'</span></div></div>'
     +'<div class="two" style="margin-top:0"><div class="card"><h3 class="disp">Demonstrativo</h3>'+dre+'<p class="hint">Compras de mercadoria entram como custo quando o produto é vendido, não quando a conta é paga.</p></div><div class="card"><h3 class="disp">Fluxo de caixa, próximos 30 dias</h3>'+fluxo+'</div></div>';
  }else if(s==='c'){
    var cats=ui.ct.tipo==='receber'?CATS_R:CATS_P;
    body=toolbar('Buscar por descrição ou categoria',[['abertas','Em aberto'],['vencidas','Vencidas'],['pagar','A pagar'],['receber','A receber'],['pagas','Pagas e recebidas'],['todas','Todas']])+tableShell(['Vencimento','Tipo','Descrição','Categoria','Valor','Situação',''],rowsContas())
     
     +'<form class="card formcard" data-form="gconta" style="margin-top:18px"><h3 class="disp">Nova conta</h3><div class="form3">'
     +'<label class="field"><span>Tipo</span><select data-m="ct.tipo">'+opts([['pagar','A pagar'],['receber','A receber']],ui.ct.tipo)+'</select></label>'
     +'<label class="field"><span>Descrição</span><input type="text" data-m="ct.desc" value="'+mval('ct','desc')+'" maxlength="80"></label>'
     +'<label class="field"><span>Categoria</span><select data-m="ct.cat">'+opts(cats,ui.ct.cat)+'</select></label>'
     +'<label class="field"><span>Valor (R$)</span><input type="text" inputmode="decimal" data-m="ct.valor" value="'+mval('ct','valor')+'"></label>'
     +'<label class="field"><span>Vencimento</span><input type="date" data-m="ct.venc" value="'+esc(ui.ct.venc||todayISO())+'"></label>'
     +'<label class="field"><span>Forma</span><select data-m="ct.forma">'+opts([['u','Única'],['p','Parcelada (divide o valor)'],['r','Recorrente todo mês (repete o valor)']],ui.ct.forma||'u')+'</select></label>'
     +'<label class="field"><span>Vezes <span class="hint">(parcelas ou meses)</span></span><input type="text" inputmode="numeric" data-m="ct.vezes" value="'+mval('ct','vezes')+'" placeholder="Ex.: 3"></label>'
     +'<label class="field"><span>Linha digitável do boleto <span class="hint">(opcional)</span></span><input type="text" inputmode="numeric" data-m="ct.linha" value="'+mval('ct','linha')+'" maxlength="60"></label></div>'
     +'<div class="acts"><button class="btn pri" type="submit">Lançar conta</button></div></form>';
  }else{
    body='<p class="hint" style="margin-bottom:12px">Quanto cada canal cobra por venda. Entra no lucro do Painel e no Resultado.</p><div class="tbl-wrap"><table style="min-width:480px"><thead><tr><th>Canal</th><th>Comissão (%)</th><th>Tarifa fixa por venda (R$)</th></tr></thead><tbody>'
     +CANAIS.map(function(c){var t=S.taxas[c]||{pct:0,fixo:0};return '<tr><td>'+esc(c)+'</td><td><input class="qty" inputmode="decimal" aria-label="Comissão de '+esc(c)+'" data-tx="'+esc(c)+'" data-f="pct" value="'+n2(t.pct)+'"></td><td><input class="qty" inputmode="decimal" aria-label="Tarifa fixa de '+esc(c)+'" data-tx="'+esc(c)+'" data-f="fixo" value="'+n2(t.fixo)+'"></td></tr>';}).join('')+'</tbody></table></div>'
     +'<p class="hint" style="margin-top:10px">Valores iniciais são aproximados. Confira no painel de cada marketplace, porque mudam por categoria e tipo de anúncio.</p>';
  }
  return head('Financeiro','Resultado do mês, contas a pagar e a receber, e o custo de cada canal.')+subs('fin',[['r','Resultado'],['c','Contas'],['t','Taxas']])+body;
}
function contasFilt(){
  var q=(ui.fq||'').toLowerCase(),f=ui.ff||'abertas';
  return S.contas.filter(function(c){
    var ok=f==='todas'||(f==='abertas'&&!c.pago)||(f==='vencidas'&&contaAtrasada(c))||(f==='pagas'&&c.pago)||((f==='pagar'||f==='receber')&&!c.pago&&c.tipo===f);
    return ok&&match(q,c.desc+' '+c.cat);
  }).sort(function(a,b){return a.venc-b.venc;});
}
function rowsContas(){
  var list=contasFilt();
  return {total:list.length,html:list.slice(0,LIM).map(function(c){
    var pg=ctPg(c),rest=ctRest(c);
    var st=c.pago?'<span class="st s2">'+(c.tipo==='pagar'?'Paga':'Recebida')+' '+fmtTs(c.pago)+'</span>':(contaAtrasada(c)?'<span class="st zero">Vencida</span>':'<span class="st s1">Em aberto</span>')+(pg>0?' <span class="st low">Parcial: '+brl(pg)+' de '+brl(c.valor)+'</span>':'');
    var ac=ui.ctPay&&ui.ctPay.id===c.id?'<input class="qty" style="width:96px" inputmode="decimal" data-m="ctPay.v" value="'+esc(ui.ctPay.v)+'" aria-label="Valor da baixa"><input class="inp" style="width:auto" type="date" data-m="ctPay.d" value="'+esc(ui.ctPay.d)+'" aria-label="Data da baixa">'+(S.caixas.length&&me.perfil==='admin'?'<select class="inp" style="width:auto" data-m="ctPay.cx" aria-label="Caixa ou banco">'+opts([['','Sem caixa']].concat(S.caixas.map(function(x){return [x.id,x.nome];})),ui.ctPay.cx||'')+'</select>':'')+'<button class="btn sm pri" data-act="ct-pay-do">Confirmar</button><button class="btn sm" data-act="ct-pay-x">Cancelar</button>'
      :(rest>0?'<button class="btn sm pri" data-act="ct-pay" data-id="'+c.id+'">'+(c.tipo==='pagar'?'Pagar':'Receber')+'</button>':'')+(pg>0?'<button class="btn sm" data-act="ct-undo" data-id="'+c.id+'">Desfazer</button>':'');
    ac+=(c.linha?'<button class="btn sm" data-act="ct-linha" data-id="'+c.id+'" title="'+esc(c.linha)+'">Copiar linha</button>':'')+(c.bol?'<button class="btn sm" data-act="bol-ver" data-id="'+c.id+'">Ver boleto</button>':'<label class="btn sm" style="cursor:pointer">Anexar boleto<input type="file" accept="application/pdf,image/*" data-bol="'+c.id+'" hidden></label>');
    ac+=ui.confirm==='ct:'+c.id?'<button class="btn sm bad" data-act="ct-del-do" data-id="'+c.id+'">Excluir mesmo</button>':'<button class="btn sm" data-act="ct-del" data-id="'+c.id+'">Excluir</button>';
    return '<tr><td class="m">'+fmtTs(c.venc)+'</td><td>'+(c.tipo==='pagar'?'Pagar':'Receber')+'</td><td>'+esc(c.desc)+'</td><td>'+esc(c.cat)+'</td><td class="m"><b class="'+(c.tipo==='pagar'?'neg':'')+'">'+(c.tipo==='pagar'?'− ':'+ ')+brl(c.valor)+'</b>'+(ctPg(c)>0&&!c.pago?'<br><span class="hint">falta '+brl(ctRest(c))+'</span>':'')+'</td><td>'+st+'</td><td><span class="acts" style="flex-wrap:nowrap">'+ac+'</span></td></tr>';
  }).join('')||noRows(7)};
}
function contaAdd(){
  var c=ui.ct,desc=(c.desc||'').trim(),v=num(c.valor),venc=c.venc||todayISO(),fo=c.forma||'u',n=fo==='u'?1:Math.round(Number(String(c.vezes||'').replace(/\D/g,'')));
  if(desc.length<2){toast('Informe a descrição.');return;}
  if(isNaN(v)||v<=0){toast('Informe um valor maior que zero.');return;}
  if(fo!=='u'&&!(n>=2&&n<=120)){toast('Informe de 2 a 120 vezes.');return;}
  var p=venc.split('-'),y=Number(p[0]),m=Number(p[1])-1,dd=Number(p[2]),grp=n>1?gid('G'):'',cents=Math.round(v*100),base=fo==='p'?Math.floor(cents/n):cents,linha=String(c.linha||'').replace(/\D/g,''),cat=c.cat||(c.tipo==='pagar'?CATS_P[8]:CATS_R[0]);
  if(fo==='p'&&base<1){toast('Valor pequeno demais para tantas parcelas.');return;}
  for(var i=0;i<n;i++){
    var last=new Date(y,m+i+1,0).getDate(),d=new Date(y,m+i,Math.min(dd,last)),val=fo==='p'&&i===n-1?cents-base*(n-1):base;
    S.contas.push({id:gid('C')+i,tipo:c.tipo,desc:desc+(n>1?' ('+(i+1)+'/'+n+')':''),cat:cat,valor:val/100,venc:d.getTime(),pago:0,grp:grp,forma:fo,linha:i===0?linha:''});
  }
  ui.ct={tipo:c.tipo,cat:c.cat};save();render();toast(n>1?n+(fo==='p'?' parcelas lançadas':' meses lançados'):'Conta lançada');
}
function drePrint(){
  var t=$('.dre');if(!t)return;
  var mr=mesRange(ui.fm),mn=new Date(mr[0]).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  $('#printArea').innerHTML='<div class="ocdoc"><div class="oh"><div><b class="wm">'+esc(S.loja||'Skannio')+'</b><p>Resultado do mês</p></div><div class="r"><b>'+esc(mn)+'</b><p>Gerado em '+fmtDT(Date.now())+'</p></div></div>'+t.outerHTML+'</div>';
  $('#pageStyle').textContent='@page{size:A4;margin:14mm}';
  ui.gTitle=document.title;document.title='Resultado do mes '+new Date(mr[0]).toISOString().slice(0,7);
  document.body.classList.add('prt-on');
  try{window.print();}catch(x){document.body.classList.remove('prt-on');$('#printArea').innerHTML='';document.title=ui.gTitle;ui.gTitle=null;}
}

/* Backup */
/* Eventos da gestão */
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-act]');if(!b||!me||b.tagName==='INPUT')return;
  var a=b.getAttribute('data-act'),id=b.getAttribute('data-id');
  if(a==='vd-mes'){var o=Number(b.getAttribute('data-v'));if(o<0){ui.vd1='';ui.vd2='';}else{var mr=mesRange(o);ui.vd1=new Date(mr[0]).toISOString().slice(0,10);var e2=new Date(mr[1]-864e5);ui.vd2=e2.getFullYear()+'-'+String(e2.getMonth()+1).padStart(2,'0')+'-'+String(e2.getDate()).padStart(2,'0');var s1=new Date(mr[0]);ui.vd1=s1.getFullYear()+'-'+String(s1.getMonth()+1).padStart(2,'0')+'-01';}render();return;}
  if(a==='g-per'){ui.gp=Number(b.getAttribute('data-v'));render();return;}
  if(a==='g-go'){var v=b.getAttribute('data-v'),sb=b.getAttribute('data-s'),cf=b.getAttribute('data-cf');if(!allowed(v)){toast('Seu perfil não acessa essa tela.');return;}ui.view=v;if(sb)ui.sub[v]=sb;ui.confirm=null;ui.res2=null;ui.fq='';ui.ff=cf||'';render();return;}
  if(a==='inv-sim'){if(!S.products.length){toast('Cadastre produtos primeiro.');return;}invScan(S.products[Math.floor(Math.random()*S.products.length)].ean);return;}
  if(a==='inv-ask'){ui.confirm='inv';render();return;}
  if(a==='inv-do'){invDo();return;}
  if(a==='inv-clear'){ui.inv={};ui.res2=null;ui.confirm=null;render();return;}
  if(a==='abc-csv'){csvDown('Curva ABC '+todayISO(),['Classe','SKU','Produto','Faturamento 90d','% acumulado','Lucro 90d','Unidades 90d','Saldo'],abc(90).map(function(x){return [x.cl,x.p.sku,x.p.nome,n2(x.fat),n2(x.acum),n2(x.lucro),x.un,x.p.saldo];}));return;}
  if(a==='sug-reset'){ui.sug={};render();return;}
  if(a==='sug-csv'){csvDown('Sugestao de compra '+todayISO(),['SKU','Produto','Fornecedor','Saldo','A caminho','Venda por dia','Comprar','Custo unitario','Total'],S.products.map(function(p){var q=ui.sug[p.sku]!=null?ui.sug[p.sku]:sugestao(p);return [p.sku,p.nome,fornNome(p.forn),p.saldo,aCaminho(p.sku),n2(mediaDia(p.sku)),q,n2(p.custo),n2(q*p.custo)];}).filter(function(r){return r[6]>0;}));return;}
  if(a==='oc-gen'){ocGen();return;}
  if(a==='oc-sel'){ui.ocSel=id;render();return;}
  if(a==='oc-rec'){ocRec(id);return;}
  if(a==='oc-x'){var c=S.compras.filter(function(x){return x.id===id;})[0];if(c){c.status='cancelado';ui.ocSel=null;save();render();toast(id+' cancelada');}return;}
  if(a==='oc-print'){ocPrint(id);return;}
  if(a==='close-cancel'&&ui.ocSel){ui.ocSel=null;render();return;}
  if(a==='forn-del'){S.fornecedores=S.fornecedores.filter(function(f){return f.id!==id;});nvDel('fornecedor',id);save();render();toast('Fornecedor removido');return;}
  if(a==='ct-pay'){var c2=ctById(id);if(c2){ui.ctPay={id:id,v:n2(ctRest(c2)),d:todayISO(),cx:(S.caixas[0]||{}).id||''};render();}return;}
  if(a==='ct-pay-do'){ctPagar();return;}
  if(a==='ct-pay-x'){ui.ctPay=null;render();return;}
  if(a==='ct-undo'){var c3=ctById(id);if(c3)ctDesfazer(c3);return;}
  if(a==='ct-linha'){var c4=ctById(id);if(c4)copiar(c4.linha,'Linha digitável copiada.');return;}
  if(a==='bol-ver'){bolVer(id);return;}
  if(a==='ct-del'){ui.confirm='ct:'+id;refreshRows();return;}
  if(a==='ct-del-do'){var cd=ctById(id);if(cd&&cd.bol)fotoDelId('bol:'+id);S.contas=S.contas.filter(function(x){return x.id!==id;});nvDel('conta',id);ui.confirm=null;save();render();toast('Conta excluída');return;}
  if(a==='ct-csv'){csvDown('Contas '+todayISO(),['Vencimento','Tipo','Descricao','Categoria','Valor','Pago','Falta','Situacao','Linha digitavel'],contasFilt().map(function(c){return [fmtTs(c.venc),c.tipo,c.desc,c.cat,n2(c.valor),n2(ctPg(c)),n2(ctRest(c)),c.pago?'quitada':ctPg(c)>0?'parcial':contaAtrasada(c)?'vencida':'aberta',c.linha||''];}));return;}
  if(a==='dre-print'){drePrint();return;}
});
document.addEventListener('change',function(e){
  var t=e.target;if(!me||!t.getAttribute)return;
  if(t.getAttribute('data-pe')){prodEdit(t);return;}
  if(t.getAttribute('data-tx')){var c=t.getAttribute('data-tx'),f=t.getAttribute('data-f'),n=num(t.value);if(isNaN(n)||n<0){toast('Valor inválido.');render();return;}S.taxas[c]=S.taxas[c]||{pct:0,fixo:0};S.taxas[c][f]=n;save();toast('Taxa salva');return;}
  if(t.getAttribute('data-sug')){ui.sug[t.getAttribute('data-sug')]=Math.max(0,Math.round(Number(t.value))||0);render();return;}
  if(t.getAttribute('data-act')==='invqty'){var k=t.getAttribute('data-k');ui.inv[k]=Math.max(0,Math.round(Number(t.value))||0);render();return;}
  if(t.id==='gcob'){var v=Math.round(Number(t.value));if(v>=1&&v<=180){S.cobertura=v;ui.sug={};save();render();}return;}
  if(t.id==='vd1'||t.id==='vd2'){ui[t.id]=t.value;refreshRows();return;}
  if(t.id==='gfm'){ui.fm=Number(t.value);render();return;}
  if(t.getAttribute('data-m')==='ct.tipo'){ui.ct.cat=t.value==='receber'?CATS_R[0]:CATS_P[8];render();return;}
  if(t.id==='ff'&&ui.view==='compras'){ui.ff=t.value;render();return;}
});
document.addEventListener('submit',function(e){
  var f=e.target;if(!me)return;
  if(f.id==='invForm'){var i=f.querySelector('input'),v=i.value;i.value='';invScan(v);return;}
  var k=f.getAttribute('data-form');
  if(k==='gforn'){
    var o=ui.fo,nome=(o.nome||'').trim();
    if(nome.length<2){toast('Informe o nome do fornecedor.');return;}
    var pr=o.prazo?num(o.prazo):7,pg=o.pagto?num(o.pagto):28;
    if(isNaN(pr)||isNaN(pg)||pr<0||pg<0){toast('Prazos precisam ser números de dias.');return;}
    S.fornecedores.push({id:gid('F'),nome:nome,contato:(o.contato||'').trim(),prazo:Math.round(pr),pagto:Math.round(pg)});
    ui.fo={};save();render();toast('Fornecedor cadastrado');return;
  }
  if(k==='gconta'){contaAdd();return;}
});

/* ---------- Melhorias (revisão do Muse) ---------- */
var LIM=200;
function pwOk(pw){return pw.length>=8&&/[A-Za-zÀ-ÿ]/.test(pw)&&/\d/.test(pw);}
var PW_MSG='A senha precisa de 8 caracteres ou mais, com letras e números.';
/* Log permanente de bipagens */
function auditLog(code,res,st,ped){S.audit=S.audit||[];S.audit.unshift({id:'L'+rid(),ts:Date.now(),code:code,res:res,stage:st,pedido:ped||'',op:me?me.nome:''});if(S.audit.length>3000)S.audit=S.audit.filter(function(x,i){return i<3000||(NV&&!x._s);});}
/* Exportar a tabela atual inteira */
function tblCsv(){
  var f=rowsFor();if(!f)return;LIM=1e9;var r;try{r=f();}finally{LIM=200;}
  var tb=document.createElement('tbody');tb.innerHTML=r.html;
  var heads=[].map.call(document.querySelectorAll('.tbl-wrap thead th'),function(th){return th.textContent;});
  var rows=[].map.call(tb.querySelectorAll('tr'),function(tr){return [].map.call(tr.children,function(td){var c=td.cloneNode(true);[].forEach.call(c.querySelectorAll('button,input,select'),function(x){x.remove();});return c.textContent.trim();});}).filter(function(x){return x.length>1;});
  var keep=heads.map(function(h,i){return h.trim()||rows.some(function(r){return r[i];})?i:-1;}).filter(function(i){return i>=0&&heads[i].trim();});
  var nm={'est:s':'Saldo de estoque','est:m':'Movimentacoes de estoque','vendas:l':'Vendas','dev:f':'Devolucoes','fin:c':'Contas'}[ui.view+':'+subOf(ui.view)]||'Relatorio';
  csvDown(nm+' '+todayISO(),keep.map(function(i){return heads[i];}),rows.map(function(r){return keep.map(function(i){return r[i]||'';});}));
}
/* Prévia da importação */
function splitCSV(l,sep){return csvLinhas(l,sep)[0]||[];}
function normColeta(c,canal){
  c=String(c||'').replace(/\s+/g,' ').trim();if(!c)return COLETA_PADRAO[canal]||canal;
  var known=[];Object.keys(COLETA_PADRAO).forEach(function(k){known.push(COLETA_PADRAO[k]);});known.push('ML Flex');
  S.orders.forEach(function(o){known.push(o.coleta);});S.history.forEach(function(h){h.orders.forEach(function(o){known.push(o.coleta);});});
  var k=c.toLowerCase();for(var i=0;i<known.length;i++){if(String(known[i]).toLowerCase()===k)return known[i];}return c;
}
/* Junta as linhas do mesmo pedido num pacote só, com a lista de produtos. Rastreio diferente vira outro volume. */
var PREV_COLS={pedido:0,canal:1,produto:2,codigo:3,coleta:4,qtd:5,rastreio:6,sku:7,vendas:8};
function previewCSV(t){
  t=String(t||'').replace(/^\ufeff/,'');if(!t.trim())return {err:'Cole ao menos uma linha de pedido.'};
  var rows=csvLinhas(t,impSep(t.trim().split('\n')[0].replace(/"[^"]*"/g,''))),ix=PREV_COLS,cab=0;
  if(/pedido/i.test(rows[0][0]||'')){
    cab=1;ix={};var h=rows.shift().map(impNorm);
    Object.keys(PREV_COLS).forEach(function(k){var i=h.indexOf(k);if(i<0&&k==='qtd')i=h.indexOf('quantidade');if(i>=0)ix[k]=i;});
  }
  var ok=[],prob=[],warn=[],have={},env={},novo={},semCad={},n=0;
  S.orders.forEach(function(o){have[o.id]=1;String(o.vendas||'').split(', ').forEach(function(v){if(v)have[v]=1;});});
  S.history.forEach(function(x){x.orders.concat(x.cancelados||[]).forEach(function(o){env[o.id]=1;});});
  rows.forEach(function(r,i){
    function g(k){return ix[k]==null?'':String(r[ix[k]]||'').trim();}
    n++;var ln=i+1+cab,id=g('pedido'),code=g('codigo').toUpperCase().replace(/\s/g,''),nome=g('produto')||'Sem descrição',sku=g('sku').toUpperCase(),qt=g('qtd');
    /* Planilha sem cabeçalho com SKU antes da quantidade */
    if(!cab&&qt&&isNaN(num(qt))&&!sku){sku=qt.toUpperCase();qt=g('rastreio');r=r.slice();r[ix.rastreio]='';}
    var q=qt?num(qt):1;
    if(!id){prob.push([ln,'sem número de pedido']);return;}
    if(!code){prob.push([ln,'pedido '+id+' sem código']);return;}
    if(!(q>=1)||q!==Math.round(q)){prob.push([ln,'quantidade "'+qt+'" inválida no pedido '+id]);return;}
    if(env[id]){prob.push([ln,'pedido '+id+' já enviado em outro dia']);return;}
    if(have[id]){prob.push([ln,'pedido '+id+' já existe']);return;}
    var p=prodCanal(sku,nome),it={sku:p?p.sku:sku,nome:p?p.nome:nome,qtd:q},vols=novo[id]=novo[id]||[];
    if(!p&&!semCad[nome]){semCad[nome]=1;warn.push([ln,'produto "'+nome+'" não está no cadastro: não baixa estoque nem entra na separação. Depois de importar, vincule em Integrações, Produtos']);}
    var o=vols.filter(function(x){return x.codigo===code;})[0];
    if(o){
      var igual=o.itens.filter(function(x){return x.nome===it.nome&&x.sku===it.sku;})[0];
      if(igual){igual.qtd+=q;warn.push([ln,'produto repetido no pedido '+id+'. Somei a quantidade']);}else o.itens.push(it);
      return;
    }
    var det=detect(code),canal=g('canal')||det||'Outro',nid=id;
    if(!det)warn.push([ln,'código '+code+' não tem formato de nenhum canal']);
    else if(g('canal')&&det!==canal)warn.push([ln,'código parece '+det+', mas a linha diz '+canal]);
    if(vols.length){nid=id+'/'+(vols.length+1);while(have[nid])nid+='B';warn.push([ln,'pedido '+id+' tem mais de um rastreio. Criei o volume '+nid]);}
    o={id:nid,canal:canal,itens:[it],codigo:code,coleta:normColeta(g('coleta'),canal),etapa:0,t1:0,t2:0,ti:Date.now()};
    var rs=g('rastreio').toUpperCase().replace(/\s/g,'');if(rs&&rs!==code)o.rastreio=rs;if(g('vendas'))o.vendas=g('vendas');
    vols.push(o);ok.push(o);
  });
  ok.forEach(function(o){o.produto=resumoItens(o.itens);});
  return {ok:ok,prob:prob,warn:warn,n:n};
}
function impPrevHTML(){
  var r=ui.impPrev;if(!r)return '';var cn=r.canc||[];
  function li(a){return a.slice(0,30).map(function(x){return '<li>'+(x[0]?'Linha '+x[0]+': ':'')+esc(x[1])+'</li>';}).join('')+(a.length>30?'<li>e mais '+(a.length-30)+'</li>':'');}
  return '<div class="card formcard" style="margin-top:14px"><h3 class="disp">Prévia</h3><p><b>'+r.ok.length+'</b> '+(r.ok.length===1?'pedido pronto':'pedidos prontos')+' para entrar'+(r.prob.length?', <b>'+r.prob.length+'</b> '+(r.prob.length===1?'aviso do que fica':'avisos do que fica')+' de fora':'')+(r.warn.length?', <b>'+r.warn.length+'</b> com alerta':'')+'.</p>'
   +(cn.length?'<details open><summary>Serão cancelados aqui, porque o canal cancelou</summary><ul class="pl">'+li(cn.map(function(i){var o=orderById(i);return [0,'pedido '+i+(o&&o.etapa?': já '+(o.etapa===2?'conferido, separe o pacote':'bipado, separe o pacote'):'')];}))+'</ul></details>':'')
   +(r.prob.length?'<details open><summary>Ficam de fora</summary><ul class="pl">'+li(r.prob)+'</ul></details>':'')
   +(r.warn.length?'<details><summary>Entram com alerta</summary><ul class="pl">'+li(r.warn)+'</ul></details>':'')
   +'<div class="acts"><button class="btn pri" data-act="imp-ok"'+(r.ok.length||cn.length?'':' disabled')+'>'+(r.ok.length||!cn.length?'Importar '+r.ok.length+(r.ok.length===1?' pedido':' pedidos'):'')+(cn.length?(r.ok.length?' e cancelar ':'Cancelar ')+cn.length+(r.ok.length?'':cn.length===1?' pedido':' pedidos'):'')+'</button>'+(r.map?'<button class="btn" data-act="impm-ver">Rever colunas</button>':'')+'<button class="btn" data-act="imp-cancel">'+(cn.length?'Voltar sem mudar':'Cancelar')+'</button></div></div>';
}
function impUndoHTML(){
  var li=S.lastImport;if(!li)return '';
  var left=S.orders.filter(function(o){return li.ids.indexOf(o.id)>=0&&o.etapa===0;}).length;
  if(!left)return '';
  return '<div class="banner" style="margin-top:14px"><span>Última importação: '+li.ids.length+' pedidos às '+fmtTime(li.ts).slice(0,5)+'. '+left+' ainda sem bipe.</span><button class="btn sm" data-act="imp-undo">Desfazer (remove os '+left+' não bipados)</button></div>';
}
/* Confirmar se a impressão saiu */
function printAsk(p){ui.pAsk=p;var el=$('#pAsk');if(!el){el=document.createElement('div');el.id='pAsk';el.className='pask';el.setAttribute('role','dialog');document.body.appendChild(el);}
  el.innerHTML='<span>A impressão de <b>'+p.ids.length+(p.ids.length===1?' etiqueta':' etiquetas')+'</b> saiu certa?</span><button class="btn pri" data-act="pa-yes">Sim, marcar como impressas</button><button class="btn" data-act="pa-no">Não saiu</button>';el.hidden=false;}
function printAnswer(ok){
  var p=ui.pAsk;ui.pAsk=null;$('#pAsk').hidden=true;if(!p)return;
  if(p.k==='auto'){apResposta(p,ok);return;}
  if(!ok){if(p.k==='eo')eoFail(p.ids,'Impressão não confirmada');toast('Nada foi marcado. Imprima de novo quando quiser.');if(ui.view==='etq')render();return;}
  if(p.k==='eo')eoMark(p.ids,p.re,p.fmt);else etqMark(p.ids);
  toast('Marcadas como impressas.');if(ui.view==='etq')render();
}

/* ---------- Impressão automática, coleta e contadores ---------- */
var AP_BLOQ='Impressão automática bloqueada pelo navegador — deixe a aba do Skannio aberta na tela da expedição.';
function hhmm(ts){return fmtTime(ts).slice(0,5);}
function apCfg(){var c=S.autoPrint;if(!c||typeof c!=='object')c=S.autoPrint={on:false,minutos:30,ultimaVez:0};if(!(c.minutos>=1))c.minutos=30;return c;}
function apNext(){var c=apCfg();return (c.ultimaVez||Date.now())+c.minutos*60000;}
function apFila(){
  return S.orders.filter(function(o){return o.etapa===0&&!o.canc&&!o.saida&&!(o.eo&&o.eo.st==='impressa')&&!o.etq;})
   .sort(function(a,b){return a.coleta<b.coleta?-1:a.coleta>b.coleta?1:(a.id<b.id?-1:1);});
}
function apMontar(){
  var r={pdf:[],inn:[],zpl:0,html:'',g:[]};
  apFila().forEach(function(o){
    var x=eoResolve(o),e=x.m&&x.m.e;
    if(e&&e.fmt==='zpl'){r.zpl++;return;}
    if(e&&e.img){r.pdf.push(o.id);r.html+=eoDoc([e.img],'term');}
    else{r.inn.push(o.id);r.html+=etqDoc([o],'term',S.loja);}
    if(r.g.indexOf(o.coleta)<0)r.g.push(o.coleta);
  });
  return r;
}
function apLog(n,g,st){
  S.autoLog=S.autoLog||[];var l=S.autoLog[0];
  if(st==='bloqueada'&&l&&l.st==='bloqueada'&&l.ts>=startOfDay(Date.now()))return;
  S.autoLog.unshift({ts:Date.now(),n:n,gaiolas:g||[],st:st});if(S.autoLog.length>300)S.autoLog.length=300;
}
function apBloqueou(n,g){var c=apCfg();c.bloq=true;apLog(n,g,'bloqueada');save();toast(AP_BLOQ);if(ui.view==='etq')render();}
function apRodar(manual){
  var c=apCfg();c.ultimaVez=Date.now();
  if(ui.pAsk||ui.apIds||document.body.classList.contains('prt-on')){save();if(manual)toast('Responda antes a confirmação da impressão anterior.');return;}
  if(!manual&&document.hidden){var fh=apFila(),gh=[];fh.forEach(function(o){if(gh.indexOf(o.coleta)<0)gh.push(o.coleta);});if(fh.length)apBloqueou(fh.length,gh);else save();return;}
  elbLoad().then(function(){
    var m=apMontar(),ids=m.pdf.concat(m.inn);
    if(!ids.length){save();if(manual)toast(m.zpl?m.zpl+' pedido(s) só têm etiqueta ZPL: imprima em Etiquetas de envio.':'Nada para imprimir agora.');if(ui.view==='etq')render();return;}
    $('#printArea').innerHTML=m.html;$('#pageStyle').textContent='@page{size:100mm 150mm;margin:0}';
    ui.apIds={pdf:m.pdf,inn:m.inn,g:m.g,t:Date.now(),k:'auto'};ui.gTitle=document.title;document.title='Etiquetas automaticas '+todayISO()+' '+hhmm(Date.now()).replace(':','h')+' - '+ids.length+' pedidos';
    document.body.classList.add('prt-on');
    try{window.print();}catch(x){document.body.classList.remove('prt-on');$('#printArea').innerHTML='';ui.apIds=null;document.title=ui.gTitle||document.title;ui.gTitle=null;apBloqueou(ids.length,m.g);}
  });
}
function apPerguntar(){var p=ui.apIds;ui.apIds=null;if(!p)return;var u={};p.pdf.concat(p.inn).forEach(function(i){u[i]=1;});printAsk({k:'auto',src:p.k||'auto',ids:Object.keys(u),pdf:p.pdf,inn:p.inn,g:p.g});}
function apResposta(p,ok){
  if(ok){if(p.pdf.length){var re=p.pdf.filter(function(i){var o=S.orders.filter(function(x){return x.id===i;})[0];return o&&o.eo&&o.eo.st==='impressa';});if(re.length)eoMark(re,true,'term');var nv=p.pdf.filter(function(i){return re.indexOf(i)<0;});if(nv.length)eoMark(nv,false,'term');}if(p.inn.length)etqMark(p.inn);if(p.src==='auto')apCfg().bloq=false;}
  if(p.src==='auto')apLog(p.ids.length,p.g,ok?'ok':'cancelada');save();setTimeout(confProx,300);
  toast(ok?'Marcadas como impressas.':'Nada foi marcado. Os pedidos seguem na fila.');
  if(ui.view==='etq'||ui.view==='painel')render();renderTV();
}
function apTick(){
  if(!me)return;
  if(ui.apIds&&!ui.pAsk&&Date.now()-ui.apIds.t>120000){document.body.classList.remove('prt-on');$('#printArea').innerHTML='';apPerguntar();return;}
  confProx();
  var c=S.autoPrint;if(!c||!c.on)return;
  if(Date.now()>=apNext())apRodar(false);
  var el=$('#apNext');if(el)el.textContent=hhmm(apNext());
}
setInterval(apTick,15000);
document.addEventListener('change',function(e){
  var t=e.target,k=t&&t.getAttribute&&t.getAttribute('data-ap');if(!k||!me)return;var c=apCfg();
  if(k==='on'){c.on=t.checked;if(c.on){c.ultimaVez=Date.now();c.bloq=false;}save();render();toast(c.on?'Impressão automática ligada.':'Impressão automática desligada.');return;}
  if(k==='min'){var v=parseInt(String(t.value).replace(/\D/g,''),10);if(!(v>=1&&v<=720)){toast('Use de 1 a 720 minutos.');t.value=c.minutos;return;}c.minutos=v;save();render();}
});
function apCard(){
  var c=apCfg(),f=apFila().length,t0=startOfDay(Date.now());
  var log=(S.autoLog||[]).filter(function(x){return x.ts>=t0;});
  var st={ok:'impressas',cancelada:'não confirmada, seguem na fila',bloqueada:'bloqueada pelo navegador'};
  return '<div class="card formcard apc"><div class="aph"><h3 class="disp">Impressão automática</h3><label class="apsw"><input type="checkbox" data-ap="on"'+(c.on?' checked':'')+'> '+(c.on?'Ligada':'Desligada')+'</label></div>'
   +'<p class="hint">Imprime as etiquetas dos pedidos ainda não impressos, gaiola por gaiola: a de envio quando houver PDF importado, senão a interna. Deixe esta aba aberta.</p>'
   +'<div class="addrow"><label class="apmin">A cada <input type="number" inputmode="numeric" min="1" max="720" step="1" data-ap="min" value="'+c.minutos+'" aria-label="Intervalo em minutos"> min</label><button class="btn" data-act="ap-now">Imprimir agora</button></div>'
   +'<label class="apsw" style="margin:4px 0 8px"><input type="checkbox" data-ap="conf"'+(c.conf?' checked':'')+'> Ao conferir no galpão, imprimir a etiqueta interna do pedido</label>'
   +'<p><b>'+f+'</b> a imprimir.'+(c.on?' Próxima às <b id="apNext">'+hhmm(apNext())+'</b>.':'')+'</p>'
   +(c.bloq?'<div class="alert">'+AP_BLOQ+'</div>':'')
   +'<details'+(log.length?' open':'')+'><summary>Impressões automáticas de hoje ('+log.length+')</summary>'
   +(log.length?'<ul class="pl">'+log.map(function(x){return '<li><b>'+hhmm(x.ts)+'</b> '+x.n+(x.n===1?' etiqueta':' etiquetas')+(x.gaiolas.length?' · '+esc(x.gaiolas.join(', ')):'')+' <span class="hint">'+st[x.st]+'</span></li>';}).join('')+'</ul>':'<p class="hint">Nenhuma ainda.</p>')
   +'</details></div>';
}
/* Coleta */
function colPend(list){return list.filter(function(o){return o.etapa===2&&!o.saida&&!o.canc;});}
function colInfo(list){
  var u=null,n=0;list.forEach(function(o){if(o.saida){n++;if(!u||o.saida.em>u.em)u=o.saida;}});
  return u?'<p class="hint colinf">Coletada por <b>'+esc(u.por)+'</b> às '+hhmm(u.em)+' · '+n+(n===1?' pacote saiu':' pacotes saíram')+'</p>':'';
}
function colBtn(g,list){
  var p=colPend(list).length;if(!p)return '';
  if(ui.confirm==='col:'+g)return '<div class="confirm"><span>Registrar coleta da gaiola <b>'+esc(g)+'</b>: '+p+(p===1?' pacote':' pacotes')+', destino '+esc(g)+'?</span><button class="btn pri" data-act="col-do" data-g="'+esc(g)+'">Confirmar coleta</button><button class="btn" data-act="col-cancel">Cancelar</button></div>';
  return '<div class="acts"><button class="btn" data-act="col-ask" data-g="'+esc(g)+'">Registrar coleta ('+p+')</button></div>';
}
function colRegistrar(g){
  var now=Date.now(),n=0;
  S.orders.forEach(function(o){if(o.coleta===g&&o.etapa===2&&!o.saida&&!o.canc){o.saida={por:me?me.nome:'',em:now,destino:g};n++;}});
  ui.confirm=null;save();render();renderTV();toast(n?'Coleta registrada: '+n+(n===1?' pacote':' pacotes')+' de '+g+'.':'Nada para registrar.');
}
/* Contadores do dia */
function expCont(){
  var t0=startOfDay(Date.now()),c={ai:apFila().length,imp:0,bip:0,col:0};
  S.orders.forEach(function(o){if((o.eo&&o.eo.st==='impressa'&&o.eo.ts>=t0)||(o.etq&&o.etq>=t0))c.imp++;if(o.saida&&o.saida.em>=t0)c.col++;});
  (S.audit||[]).some(function(x){if(x.ts<t0)return true;if(x.res==='ok')c.bip++;return false;});
  return c;
}
function expTiles(){var c=expCont();return '<div class="cols"><div class="tile"><span class="sub">A imprimir</span><span class="n">'+c.ai+'</span></div><div class="tile"><span class="sub">Impressos hoje</span><span class="n">'+c.imp+'</span></div><div class="tile"><span class="sub">Bipados hoje</span><span class="n">'+c.bip+'</span></div><div class="tile"><span class="sub">Coletados hoje</span><span class="n">'+c.col+'</span></div></div>';}

/* ---------- Separação, lote por gaiola, rastreio, reserva e painel do dia ---------- */
function oQtd(o){return itens(o).reduce(function(a,i){return a+i.qtd;},0);}
function oSepTag(o){var q=oQtd(o),s=Math.min(o.sep||0,q);if(!s)return '';return s>=q?' <span class="st s2">Separado</span>':' <span class="st low">Separação '+s+'/'+q+'</span>';}
function sepItem(o,i){var p=itemProd(i);return Math.min((o.seps||{})[p?p.sku:'']||0,i.qtd);}
function porGaiola(a,b){return a.coleta<b.coleta?-1:a.coleta>b.coleta?1:(a.id<b.id?-1:1);}
function sepScope(){var g=ui.sepG||'';return S.orders.filter(function(o){return o.etapa<2&&!o.saida&&!o.canc&&(!g||o.coleta===g);}).sort(porGaiola);}
function pickList(){
  var m={},out=[];
  sepScope().forEach(function(o){itens(o).forEach(function(i){
    var p=itemProd(i),k=p?p.sku:'~'+i.nome,x=m[k];
    if(!x){x=m[k]={nome:p?p.nome:i.nome,sku:p?p.sku:'',ean:p?p.ean:'',saldo:p?p.saldo:null,ped:0,sep:0,n:0};out.push(x);}
    x.ped+=i.qtd;x.sep+=sepItem(o,i);x.n++;
  });});
  return out.sort(function(a,b){return (b.ped-b.sep)-(a.ped-a.sep)||a.nome.localeCompare(b.nome);});
}
function sepScan(raw){
  var code=String(raw||'').trim();if(!code)return;
  var p=prodByCode(code)||prodBySku(code.toUpperCase());
  if(!p){ui.sepRes={tone:'bad',title:'Não cadastrado',big:'Produto desconhecido',lines:['O código '+code+' não está no cadastro de produtos.']};fb('bad');render();return;}
  var o=sepScope().filter(function(x){return itens(x).some(function(i){var q=itemProd(i);return q&&q.sku===p.sku&&sepItem(x,i)<i.qtd;});})[0];
  if(!o){ui.sepRes={tone:'warn',title:'Nada a separar',big:p.nome,lines:['Nenhum pedido'+(ui.sepG?' da gaiola '+ui.sepG:'')+' ainda precisa deste produto.']};fb('warn');render();return;}
  o.seps=o.seps||{};o.seps[p.sku]=(o.seps[p.sku]||0)+1;o.sep=(o.sep||0)+1;o.sepTs=Date.now();o.sepBy=me?me.nome:'';ui.sepLast=o.id;ui.sepSku=p.sku;auditLog(code,'separado',0,o.id);
  var q=oQtd(o),pr=o.sep>=q;
  ui.sepRes={tone:'ok',title:pr?'Pedido pronto':'Separação parcial',big:'Pedido '+o.id,lines:[p.nome+': '+o.sep+' de '+q+'.','Gaiola '+o.coleta+'.'+(pr?'':' Falta '+(q-o.sep)+'.')]};
  save();fb('ok');render();
}
function sepUndo(){
  var o=S.orders.filter(function(x){return x.id===ui.sepLast;})[0];ui.sepLast=null;
  if(!o||!o.sep){render();return;}
  o.sep--;if(o.seps&&o.seps[ui.sepSku])o.seps[ui.sepSku]--;ui.sepRes={tone:'warn',title:'Separação desfeita',big:'Pedido '+o.id,lines:[o.sep+' de '+oQtd(o)+' separados agora.']};save();render();
}
function sepBody(){
  var gs=groups().map(function(g){return [g.coleta,g.coleta];}),pl=pickList(),tp=0,ts=0,ords=sepScope();
  pl.forEach(function(x){tp+=x.ped;ts+=x.sep;});
  var rows=pl.map(function(x){var f=x.ped-x.sep;return '<tr><td>'+esc(x.nome)+(x.n>1?' <span class="hint">('+x.n+' pedidos)</span>':'')+'</td><td class="m">'+esc(x.sku||'—')+'</td><td class="m"><b>'+x.ped+'</b></td><td class="m">'+x.sep+'</td><td>'+(f?'<b>'+f+'</b>':'<span class="st s2">Pronto</span>')+'</td><td class="m">'+(x.saldo==null?'<span class="hint">sem cadastro</span>':x.saldo)+'</td></tr>';}).join('');
  var po=ords.slice(0,60).map(function(o){var s=Math.min(o.sep||0,oQtd(o)),q=oQtd(o);return '<li><b>'+esc(o.id)+'</b> '+esc(o.produto)+' <span class="hint">'+esc(o.coleta)+'</span> '+(s>=q?'<span class="st s2">Pronto</span>':s?'<span class="st low">Parcial '+s+'/'+q+'</span>':'<span class="st s0">'+q+' a separar</span>')+'</li>';}).join('');
  return '<div class="acts" style="margin-bottom:12px"><select id="sepG" class="inp" style="width:auto" aria-label="Gaiola">'+opts([['','Todas as gaiolas']].concat(gs),ui.sepG||'')+'</select><button class="btn" data-act="pick-print"'+(pl.length?'':' disabled')+'>Imprimir lista de separação</button></div>'
   +'<div class="cols"><div class="tile"><span class="sub">Itens a separar</span><span class="n">'+tp+'</span></div><div class="tile"><span class="sub">Já separados</span><span class="n">'+ts+'</span></div><div class="tile"><span class="sub">Pedidos</span><span class="n">'+ords.length+'</span></div><div class="tile"><span class="sub">Produtos diferentes</span><span class="n">'+pl.length+'</span></div></div>'
   +'<div class="bip"><div class="col"><section class="card lbl"><div class="cell"><form id="sepForm" class="scan" autocomplete="off"><label class="field"><span>Código do produto</span><input id="sepIn" data-scan type="text" autocomplete="off" spellcheck="false" placeholder="Bipe cada unidade separada"></label></form></div><div id="sepRes" class="res idle" aria-live="assertive"></div>'
   +(ui.sepLast?'<div class="acts"><button class="btn sm" data-act="sep-undo">Desfazer esta separação</button></div>':'')+'</section></div>'
   +'<aside class="card"><h3 class="disp">Pedidos</h3>'+(po?'<ul class="pl">'+po+(ords.length>60?'<li class="hint">e mais '+(ords.length-60)+'</li>':'')+'</ul>':'<p class="hint">Nenhum pedido pendente.</p>')+'</aside></div>'
   +'<h3 class="sec">Lista de separação</h3><div class="tbl-wrap"><table style="min-width:560px"><thead><tr><th>Produto</th><th>SKU</th><th>Pedido</th><th>Separado</th><th>Falta</th><th>Em estoque</th></tr></thead><tbody>'+(rows||noRows(6))+'</tbody></table></div>'
   +'<p class="hint" style="margin-top:8px">Separar não muda a etapa do pedido: a impressão e a conferência continuam pelo bipe da etiqueta.</p>';
}
function pickPrint(){
  var pl=pickList();if(!pl.length){toast('Nada para separar.');return;}
  var g=ui.sepG||'todas as gaiolas';
  $('#printArea').innerHTML='<div class="romdoc"><h2>Lista de separação — '+esc(g)+' — '+fmtDate(todayISO())+'</h2><table><thead><tr><th>Produto</th><th>SKU</th><th>EAN</th><th>Qtd</th><th>Separado</th><th>Ok</th></tr></thead><tbody>'
   +pl.map(function(x){return '<tr><td>'+esc(x.nome)+'</td><td>'+esc(x.sku)+'</td><td>'+esc(x.ean||'')+'</td><td><b>'+x.ped+'</b></td><td>'+x.sep+'</td><td>☐</td></tr>';}).join('')+'</tbody></table></div>';
  $('#pageStyle').textContent='@page{size:A4;margin:10mm}';
  ui.gTitle=document.title;document.title='Lista de separacao '+todayISO()+' - '+(ui.sepG||'todas');
  document.body.classList.add('prt-on');
  try{window.print();}catch(x){document.body.classList.remove('prt-on');$('#printArea').innerHTML='';document.title=ui.gTitle;ui.gTitle=null;toast('A impressão está bloqueada aqui.');}
}
/* Impressão em lote: documento único, oficial + interna juntas */
function loteMontar(list,ambas){
  var r={pdf:[],inn:[],zpl:0,html:'',g:[]};
  list.forEach(function(o){
    var x=eoResolve(o),e=x.m&&x.m.e;
    if(e&&e.img){r.pdf.push(o.id);r.html+=eoDoc([e.img],'term');}
    else if(e&&e.fmt==='zpl')r.zpl++;
    if(ambas||!(e&&e.img)){r.inn.push(o.id);r.html+=etqDoc([o],'term',S.loja);}
    if(r.g.indexOf(o.coleta)<0)r.g.push(o.coleta);
  });
  return r;
}
function prOcupado(){return !!(ui.pAsk||ui.apIds||document.body.classList.contains('prt-on'));}
function loteImprimir(list,k,titulo){
  if(prOcupado()){toast('Responda antes a confirmação da impressão anterior.');return false;}
  return elbLoad().then(function(){
    var m=loteMontar(list,k!=='conf');
    if(!m.pdf.length&&!m.inn.length){toast('Nada para imprimir.');return;}
    $('#printArea').innerHTML=m.html;$('#pageStyle').textContent='@page{size:100mm 150mm;margin:0}';
    ui.apIds={pdf:m.pdf,inn:m.inn,g:m.g,t:Date.now(),k:k};
    ui.gTitle=document.title;document.title=titulo;
    document.body.classList.add('prt-on');
    try{window.print();}catch(x){document.body.classList.remove('prt-on');$('#printArea').innerHTML='';ui.apIds=null;document.title=ui.gTitle;ui.gTitle=null;toast('A impressão está bloqueada aqui. Nada foi marcado.');}
  });
}
function loteGaiola(g){
  var list=S.orders.filter(function(o){return o.coleta===g&&o.etapa<2&&!o.saida&&!o.canc;}).sort(porGaiola);
  if(!list.length){toast('Nenhum pedido pendente nesta gaiola.');return;}
  loteImprimir(list,'lote','Etiquetas gaiola '+g+' - '+list.length+' pedidos');
}
/* Impressão ao conferir */
function confFila(id){ui.confQ=ui.confQ||[];if(ui.confQ.indexOf(id)<0)ui.confQ.push(id);setTimeout(confProx,50);}
function confProx(){
  if(!ui.confQ||!ui.confQ.length||prOcupado())return;
  var ids=ui.confQ;ui.confQ=[];
  var list=S.orders.filter(function(o){return ids.indexOf(o.id)>=0;}).sort(porGaiola);
  if(list.length)loteImprimir(list,'conf','Etiqueta conferida pedido '+list.map(function(o){return o.id;}).join(' '));
}
/* Rastreio */
function rastCell(o){
  if(ui.rastEd===o.id)return '<input class="inp" style="min-width:150px" data-rast="'+esc(o.id)+'" value="'+esc(o.rastreio||'')+'" maxlength="40" placeholder="Código de rastreio" aria-label="Rastreio do pedido '+esc(o.id)+'">';
  return (o.rastreio?'<span class="mono">'+esc(o.rastreio)+'</span> <button class="btn sm" data-act="rast-copy" data-id="'+esc(o.id)+'">Copiar</button> ':'')+'<button class="btn sm" data-act="rast-ed" data-id="'+esc(o.id)+'">'+(o.rastreio?'Editar':'Adicionar')+'</button>'+cxRasSelo(o);
}
function copiar(t,msg){
  function ok(){toast(msg||'Copiado.');}
  try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(ok,function(){fallback();});return;}}catch(x){}
  fallback();
  function fallback(){var a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();try{document.execCommand('copy');ok();}catch(x){toast(t);}a.remove();}
}
/* Painel do dia */
function hojeHTML(){
  var t0=startOfDay(Date.now()),r=resumo(salesRange(t0,Date.now()+1)),top={},op={};
  salesRange(t0,Date.now()+1).forEach(function(s){top[s.produto]=(top[s.produto]||0)+s.qtd;var k=s.op||'—';op[k]=op[k]||{v:0,n:0,b:0};op[k].v+=s.valor;op[k].n++;});
  (S.audit||[]).some(function(x){if(x.ts<t0)return true;if(x.res==='ok'){var k=x.op||'—';op[k]=op[k]||{v:0,n:0,b:0};op[k].b++;}return false;});
  var tp=Object.keys(top).sort(function(a,b){return top[b]-top[a];}).slice(0,5).map(function(k){return [k,top[k]];});
  var ops=Object.keys(op).sort(function(a,b){return op[b].v-op[a].v||op[b].b-op[a].b;});
  return '<div class="cols"><div class="tile"><span class="sub">Faturamento hoje</span><span class="n sm">'+brl(r.fat)+'</span></div><div class="tile"><span class="sub">Vendas hoje</span><span class="n sm">'+r.n+'</span><span class="x">'+r.un+' unidades</span></div><div class="tile"><span class="sub">Ticket médio hoje</span><span class="n sm">'+brl(r.tk)+'</span></div><div class="tile"><span class="sub">Lucro hoje</span><span class="n sm">'+brl(r.lucro)+'</span></div></div>'
   +'<div class="two" style="margin-top:0"><div class="card"><h3 class="disp">Mais saída hoje</h3>'+(tp.length?barsHTML(tp,function(v){return v+' un.';}):'<p class="hint">Nenhuma venda hoje.</p>')+'</div>'
   +'<div class="card"><h3 class="disp">Por operador hoje</h3>'+(ops.length?'<div class="tbl-wrap fixa"><table><thead><tr><th>Operador</th><th>Vendas</th><th>Valor</th><th>Bipagens</th></tr></thead><tbody>'+ops.map(function(k){var x=op[k];return '<tr><td>'+esc(k)+'</td><td class="m">'+x.n+'</td><td class="m">'+brl(x.v)+'</td><td class="m">'+x.b+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="hint">Ninguém vendeu nem bipou hoje.</p>')+'</div></div>';
}
/* ---------- Contas: parcelas, recorrência, baixa parcial e boleto ---------- */
function ctPg(c){if(c.pagos&&c.pagos.length)return Math.round(c.pagos.reduce(function(a,x){return a+x.v;},0)*100)/100;return c.pago?c.valor:0;}
function ctRest(c){return Math.max(0,Math.round((c.valor-ctPg(c))*100)/100);}
function ctPgEntre(c,a,b){if(c.pagos&&c.pagos.length)return c.pagos.reduce(function(s,x){return s+(x.ts>=a&&x.ts<b?x.v:0);},0);return c.pago&&c.pago>=a&&c.pago<b?c.valor:0;}
function ctById(id){return S.contas.filter(function(x){return x.id===id;})[0];}
function ctPagar(){
  var p=ui.ctPay||{},c=ctById(p.id);if(!c)return;
  var v=num(p.v),rest=ctRest(c);
  if(isNaN(v)||v<=0){toast('Informe um valor maior que zero.');return;}
  if(v>rest+0.004){toast('O valor passa do que falta: '+brl(rest)+'.');return;}
  var d=(p.d||todayISO()).split('-'),ts=new Date(Number(d[0]),Number(d[1])-1,Number(d[2]),12).getTime();
  if(isNaN(ts)){toast('Data inválida.');return;}
  if(!c.pagos)c.pagos=c.pago?[{v:c.valor,ts:c.pago,op:''}]:[];
  c.pagos.push(p.cx?{v:Math.round(v*100)/100,ts:ts,op:me?me.nome:'',cx:p.cx}:{v:Math.round(v*100)/100,ts:ts,op:me?me.nome:''});
  c.pago=ctRest(c)<=0.004?ts:0;ui.ctPay=null;save();render();
  toast(c.pago?(c.tipo==='pagar'?'Conta paga.':'Conta recebida.'):'Baixa parcial lançada. Falta '+brl(ctRest(c))+'.');
}
function ctDesfazer(c){
  if(c.pagos&&c.pagos.length){c.pagos.pop();c.pago=c.pagos.length&&ctRest(c)<=0.004?c.pagos[c.pagos.length-1].ts:0;}else c.pago=0;
  save();render();toast('Última baixa desfeita.');
}
function bolAnexar(id,file){
  var c=ctById(id);if(!c||!file)return;
  if(file.size>6e6){toast('Arquivo grande demais (máximo 6 MB).');return;}
  if(!/pdf|image/.test(file.type)){toast('Use PDF ou imagem.');return;}
  var fr=new FileReader();
  fr.onload=function(){fotoPut('bol:'+id,fr.result);c.bol={nome:file.name,tipo:file.type,tam:file.size};save();render();toast('Boleto anexado.');};
  fr.onerror=function(){toast('Não consegui ler o arquivo.');};
  fr.readAsDataURL(file);
}
function bolVer(id){
  var c=ctById(id);if(!c||!c.bol)return;
  fotoGet('bol:'+id).then(function(u){
    if(!u){toast('O arquivo do boleto está só no aparelho onde foi anexado.');return;}
    var b64=u.split(',')[1]||'',bin=atob(b64),arr=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
    var bl=new Blob([arr],{type:c.bol.tipo||'application/pdf'}),a=document.createElement('a');a.href=URL.createObjectURL(bl);
    a.download='Boleto '+c.desc.replace(/\((\d+)\/(\d+)\)/,'parcela $1 de $2').replace(/[^\w\sÀ-ú\-]/g,'').replace(/\s+/g,' ').trim()+' venc '+new Date(c.venc).toLocaleDateString('pt-BR').replace(/\//g,'-')+(c.bol.tipo==='application/pdf'?'.pdf':'.'+(c.bol.tipo.split('/')[1]||'img'));
    document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1500);
  });
}
document.addEventListener('submit',function(e){
  var f=e.target;if(!me)return;
  if(f.id==='sepForm'){e.preventDefault();var i=$('#sepIn'),v=i.value;i.value='';sepScan(v);setTimeout(function(){var n=$('#sepIn');if(n)n.focus();},0);}
});
document.addEventListener('change',function(e){
  var t=e.target;if(!me||!t.getAttribute)return;
  if(t.id==='sepG'){ui.sepG=t.value;ui.sepRes=null;render();return;}
  if(t.getAttribute('data-rast')){var o=S.orders.filter(function(x){return x.id===t.getAttribute('data-rast');})[0];if(o){o.rastreio=t.value.trim().toUpperCase().replace(/\s/g,'');ui.rastEd=null;save();render();toast(o.rastreio?'Rastreio salvo.':'Rastreio removido.');}return;}
  if(t.getAttribute('data-bol')&&t.files&&t.files[0]){bolAnexar(t.getAttribute('data-bol'),t.files[0]);t.value='';return;}
  if(t.getAttribute('data-ap')==='conf'){apCfg().conf=t.checked;save();render();toast(t.checked?'Vai imprimir a etiqueta interna de cada pedido conferido.':'Impressão ao conferir desligada.');}
});
document.addEventListener('keydown',function(e){var t=e.target;if(e.key==='Enter'&&t&&t.getAttribute&&t.getAttribute('data-rast')){e.preventDefault();t.blur();}if(e.key==='Escape'&&ui.rastEd){ui.rastEd=null;render();}});

/* ---------- Conectores por planilha: reconhece as colunas de cada sistema ---------- */
var IMP_CAMPOS=[['pedido','Número do pedido',1],['codigo','Código bipado (etiqueta)',1],['produto','Produto',0],['sku','SKU do produto',0],['qtd','Quantidade',0],['canal','Canal / marketplace',0],['coleta','Coleta / gaiola',0],['rastreio','Código de rastreio',0],['status','Status do pedido',0]];
var IMP_SIN={
  pedido:['n de venda','numero de venda','numero do pedido','n do pedido','no do pedido','id do pedido','pedido','order id','order_id','order number','order sn','numero da venda','n da venda','venda','numero'],
  codigo:['codigo da etiqueta','etiqueta','codigo de barras','id do envio','shipment id','numero do envio','tracking number','codigo de rastreamento','codigo de rastreio','numero de rastreamento','numero de rastreio','rastreamento','rastreio','codigo'],
  produto:['descricao do produto','nome do produto','titulo do anuncio','produto','descricao','product name','item name','titulo','item'],
  sku:['codigo do produto','codigo sku','sku','sku do produto','seller sku','referencia'],
  qtd:['quantidade','qtd','qtde','quantity','unidades','qty'],
  canal:['canal de venda','marketplace','loja virtual','canal','loja','origem','plataforma'],
  coleta:['forma de entrega','tipo de entrega','opcao de envio','forma de envio','metodo de envio','transportadora','logistica','servico de envio','coleta','gaiola','shipping option','envio por'],
  rastreio:['codigo de rastreamento','codigo de rastreio','numero de rastreamento','numero de rastreio','rastreamento','rastreio','tracking number','tracking code','objeto'],
  status:['status do pedido','situacao do pedido','status da venda','estado do pedido','status','situacao','estado','order status']
};
/* Preferência do código bipado por origem: ML imprime o ID do envio na etiqueta; Shopee, Amazon e Correios, o rastreio. */
var IMP_COD={ml:['id do envio','numero do envio','n do envio','shipment id','codigo da etiqueta','etiqueta']};
var IMP_ORIG={csv:{nome:'Planilha padrão do Skannio'},bling:{nome:'Bling'},tiny:{nome:'Tiny / Olist'},omie:{nome:'Omie'},ml:{nome:'Mercado Livre',canal:'Mercado Livre'},sp:{nome:'Shopee',canal:'Shopee'},am:{nome:'Amazon',canal:'Amazon'},mg:{nome:'Magalu',canal:'Magalu'},tt:{nome:'TikTok Shop',canal:'TikTok Shop'},sh:{nome:'Shein',canal:'Shein'},nv:{nome:'Nuvemshop',canal:'Loja própria'},out:{nome:'Outro sistema'}};
function impNorm(t){return String(t||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[º°ª#.:]/g,' ').replace(/[_\-\/]/g,' ').replace(/\s+/g,' ').trim();}
function impSep(l){var c={';':0,',':0,'\t':0};for(var i=0;i<l.length;i++)if(c[l[i]]!=null)c[l[i]]++;return c['\t']>c[';']&&c['\t']>c[',']?'\t':c[';']>=c[',']&&c[';']?';':',';}
function impLer(t){
  t=String(t||'').replace(/^\ufeff/,'');if(!t.trim())return null;
  var sep=impSep(t.split('\n').slice(0,20).join('\n').replace(/"[^"]*"/g,'')),lines=csvLinhas(t,sep),hi=0,best=-1;
  if(!lines.length)return null;
  for(var i=0;i<Math.min(lines.length,20);i++){
    var cs=lines[i].map(impNorm).filter(Boolean),sc=0;
    if(cs.length<3)continue;
    cs.forEach(function(c){Object.keys(IMP_SIN).some(function(k){if(IMP_SIN[k].some(function(w){return c===w||(w.length>=5&&c.indexOf(w)>=0);})){sc++;return true;}return false;});});
    if(sc>best){best=sc;hi=i;}
    if(sc>=3)break;
  }
  if(best<2)hi=0;
  var head=lines[hi];
  return {sep:sep,head:head,rows:lines.slice(hi+1),cab:best>=2&&head.map(impNorm).some(function(c){return IMP_SIN.pedido.some(function(w){return c===w||(w.length>=5&&c.indexOf(w)>=0);});})};
}
function impPadrao(head){var h=head.map(impNorm);return h[0]==='pedido'&&h[3]==='codigo';}
function impAuto(head,src){
  var hn=head.map(impNorm),m={},usado={},salvo=(S.maps||{})[src]||{};
  IMP_CAMPOS.forEach(function(f){var k=f[0];if(salvo[k]!=null){var ix=head.indexOf(salvo[k]);if(ix>=0){m[k]=ix;usado[ix]=1;}}});
  IMP_CAMPOS.forEach(function(f){
    var k=f[0];if(m[k]!=null)return;
    var sin=k==='codigo'&&IMP_COD[src]?IMP_COD[src].concat(IMP_SIN[k]):IMP_SIN[k],best=-1,bs=0;
    hn.forEach(function(h,i){if(usado[i]&&k!=='rastreio')return;sin.forEach(function(w,wi){var sc=h===w?100-wi:(h.indexOf(w)>=0?50-wi:0);if(sc>bs){bs=sc;best=i;}});});
    if(best>=0){m[k]=best;if(k!=='rastreio')usado[best]=1;}
  });
  if(m.codigo==null&&m.rastreio!=null)m.codigo=m.rastreio;
  return m;
}
function impCanal(v,src){
  var n=impNorm(v);
  if(/mercado|meli|\bml\b/.test(n))return 'Mercado Livre';if(/shopee/.test(n))return 'Shopee';if(/amazon/.test(n))return 'Amazon';
  if(/magalu|magazine/.test(n))return 'Magalu';if(/tiktok/.test(n))return 'TikTok Shop';if(/shein/.test(n))return 'Shein';
  if(/nuvem|site|loja propria|propria/.test(n))return 'Loja própria';
  return (IMP_ORIG[src]||{}).canal||(v?String(v).trim():'');
}
var IMP_FORA=[[/cancel/,'cancelado'],[/devolv|reembols|return|refund/,'devolvido'],[/nao pago|aguardando pagamento|pendente de pagamento|unpaid|pagamento pendente/,'sem pagamento'],[/entregue|concluid|finalizad|delivered|completed/,'já entregue'],[/\benviad[oa]s?\b|\bshipped\b|em transito|a caminho/,'já enviado']];
var IMP_FULL=/\bfull\b|fulfillment|\bfba\b|armazem|centro de distribuicao|mercado envios full/;
function impColeta(v,canal){
  var n=impNorm(v);if(!n)return '';
  if(canal==='Mercado Livre'){if(/flex/.test(n))return 'ML Flex';if(/agencia|ponto|drop/.test(n))return 'ML Agência';if(/coleta|mercado envios|correios|padrao|normal/.test(n))return 'ML Coleta';}
  if(canal==='Shopee'){if(/xpress|coleta/.test(n))return 'Shopee Xpress';if(/agencia|entrega direta|drop|ponto/.test(n))return 'Shopee Agência';}
  if(canal==='Amazon'){if(/dba|amazon/.test(n))return 'Amazon DBA';}
  return String(v).trim();
}
function regraDe(src){return (S.regras||{})[src]||{};}
/* Pedidos que o canal cancelou e que ainda estão aqui. O pacote com várias vendas só cai quando todas foram canceladas. */
function impCancelar(c,src){
  var canal=(IMP_ORIG[src]||{}).canal,l=[],av=[];
  ativos().forEach(function(o){
    if(canal&&o.canal!==canal)return;
    var vs=o.vendas?String(o.vendas).split(', '):[c.canc[o.id]?o.id:o.id.replace(/\/\d+B*$/,'')],k=vs.filter(function(v){return c.canc[v];});
    if(!k.length)return;
    if(k.length<vs.length||vs.some(function(v){return c.vivo[v];}))av.push([0,'pedido '+o.id+': só uma parte foi cancelada no canal. Confira antes de enviar']);
    else if(o.saida)av.push([0,'pedido '+o.id+' foi cancelado no canal, mas já saiu na coleta']);
    else l.push(o.id);
  });
  return {ids:l,av:av};
}
function impConverter(d){
  d=d||ui.impMap;var m=d.m,src=d.src,pac={},ordem=[],multi=0,junt=0,fora={},full=0,semCod=0,rg=regraDe(d.src),canc={},vivo={};
  function cel(r,k){return m[k]==null||m[k]===''?'':String(r[m[k]]==null?'':r[m[k]]).trim();}
  d.rows.forEach(function(r){
    var id=cel(r,'pedido');if(!id)return;
    var stt=impNorm(cel(r,'status'));
    if(stt){for(var i=0;i<IMP_FORA.length;i++){if(IMP_FORA[i][0].test(stt)){if(i&&(rg.ent||[]).indexOf(IMP_FORA[i][1])>=0)break;if(!i)canc[id]=1;fora[IMP_FORA[i][1]]=(fora[IMP_FORA[i][1]]||0)+1;if(i)vivo[id]=1;return;}}}
    vivo[id]=1;
    var envio=cel(r,'coleta');if(IMP_FULL.test(impNorm(envio))){full++;return;}
    var sku=cel(r,'sku').toUpperCase(),p=(sku&&prodBySku(sku))||prodVinc(sku,cel(r,'produto')),prod=p?p.nome:(cel(r,'produto')||sku||'Sem descrição'),qs=cel(r,'qtd'),q=qs?num(qs):1,cod=cel(r,'codigo').toUpperCase().replace(/\s/g,'').replace(/\.0+$/,'');
    if(!(q>=1)||q!==Math.round(q))q=qs; /* a prévia recusa a linha e mostra o valor */
    if(!cod)semCod++;
    var canal=impCanal(cel(r,'canal'),src)||detect(cod),key=cod||('#'+id),x=pac[key];
    if(!x){x=pac[key]={ids:[],canal:canal,cod:cod,coleta:impColeta(envio,canal),rast:cel(r,'rastreio').toUpperCase().replace(/\s/g,''),itens:{},sku:{}};ordem.push(key);}
    if(x.ids.indexOf(id)<0)x.ids.push(id);
    x.itens[prod]=x.itens[prod]==null?q:x.itens[prod]+q;x.sku[prod]=p?p.sku:sku;
  });
  var out=['pedido;canal;produto;codigo;coleta;qtd;rastreio;sku;vendas'];
  function lim(v){return String(v==null?'':v).replace(/[;\r\n"]/g,' ');}
  ordem.forEach(function(k){
    var x=pac[k],ks=Object.keys(x.itens);if(ks.length>1)multi++;if(x.ids.length>1)junt++;
    ks.forEach(function(prod){out.push([x.ids[0],x.canal,prod,x.cod,x.coleta,x.itens[prod],x.rast,x.sku[prod],x.ids.length>1?x.ids.join(', '):''].map(lim).join(';'));});
  });
  return {txt:out.join('\n'),multi:multi,junt:junt,fora:fora,full:full,semCod:semCod,canc:rg.nc?{}:canc,vivo:vivo};
}

function impMapHTML(){
  var d=ui.impMap;if(!d)return '';
  var op=[['','— não tem —']].concat(d.head.map(function(h,i){return [String(i),h||('Coluna '+(i+1))];}));
  var ex=d.rows.slice(0,3);
  return '<div class="card formcard" style="margin-top:14px"><h3 class="disp">Colunas da planilha'+(d.src&&IMP_ORIG[d.src]?' do '+esc(IMP_ORIG[d.src].nome):'')+'</h3>'
   +'<p class="hint">O app achou '+d.rows.length+' linhas e reconheceu as colunas abaixo. Corrija o que estiver errado. A escolha fica salva para a próxima importação desta origem.</p>'
   +'<div class="form3">'+IMP_CAMPOS.map(function(f){var v=d.m[f[0]];return '<label class="field"><span>'+f[1]+(f[2]?' *':'')+'</span><select data-impm="'+f[0]+'">'+opts(op,v==null?'':String(v))+'</select>'+(v!=null&&ex[0]?'<small class="hint">Ex.: '+esc(String(ex[0][v]||'').slice(0,40))+'</small>':'')+'</label>';}).join('')+'</div>'
   +'<p class="hint">Linhas do mesmo pedido viram um pacote só. Com SKU cadastrado, o pedido reserva estoque e entra na separação.</p>'
   +'<div class="acts"><button class="btn pri" data-act="impm-ok">Aplicar e conferir</button><button class="btn" data-act="impm-x">Cancelar</button></div></div>';
}
function impConferir(){
  var t=$('#csv')?$('#csv').value:'';ui.impText=t;var src=ui.impSrc||'csv',d=impLer(t);
  if(!d){toast('Cole ou carregue a planilha de pedidos.');return;}
  var temCab=d.cab||src!=='csv'&&d.head.some(function(h){return /[a-zA-ZÀ-ú]{3,}/.test(h)&&!/^[A-Z]{2}\d{6,}/.test(h);});
  if(temCab&&!impPadrao(d.head)){ui.impPrev=null;ui.impMap={src:src,head:d.head,rows:d.rows,m:impAuto(d.head,src)};
    /* Planilha própria com pedido e código reconhecidos vai direto para a prévia. */
    if(src==='csv'&&ui.impMap.m.pedido!=null&&ui.impMap.m.codigo!=null)impAplicar();else render();return;}
  var r=previewCSV(t);if(r.err){toast(r.err);return;}ui.impMap=null;ui.impPrev=r;render();
}
function impAplicar(){
  var d=ui.impMap;if(!d)return;
  if(d.m.pedido==null||d.m.codigo==null){toast('Escolha as colunas do número do pedido e do código bipado.');return;}
  if(!d.api){S.maps=S.maps||{};var mm={};Object.keys(d.m).forEach(function(k){if(d.m[k]!=null)mm[k]=d.head[d.m[k]];});S.maps[d.src]=mm;save();}
  var c=impConverter(),r=previewCSV(c.txt);if(r.err){toast(r.err);return;}
  if(c.multi)r.warn.unshift([0,c.multi+(c.multi===1?' pacote tem':' pacotes têm')+' mais de um produto: entram como um pacote só']);
  if(c.junt)r.warn.unshift([0,c.junt+(c.junt===1?' pacote junta':' pacotes juntam')+' mais de uma venda com a mesma etiqueta (carrinho)']);
  var fk=Object.keys(c.fora);if(fk.length)r.prob.unshift([0,'ignoradas pelo status: '+fk.map(function(k){return c.fora[k]+' '+k;}).join(', ')]);
  if(c.full)r.prob.unshift([0,c.full+(c.full===1?' venda é':' vendas são')+' do Full/FBA: quem envia é o marketplace, não entra na expedição']);
  if(d.extra)d.extra.forEach(function(x){r.prob.push(x);});
  if(d.resta)r.warn.unshift([0,'faltam '+d.resta+' pedidos: busque de novo para trazer o restante']);
  var cc=impCancelar(c,d.src);r.canc=cc.ids;r.warn=cc.av.concat(r.warn);
  cxOrigem(d,r.ok);r.src=d.src;r.map=d.api?null:d;ui.impMap=null;ui.impPrev=r;render();
}
function zipLer(buf){
  var dv=new DataView(buf.buffer,buf.byteOffset,buf.byteLength),e=-1,i;
  for(i=buf.length-22;i>=Math.max(0,buf.length-65600);i--){if(dv.getUint32(i,true)===0x06054b50){e=i;break;}}
  if(e<0)throw new Error('zip');
  var n=dv.getUint16(e+10,true),off=dv.getUint32(e+16,true),fs={},td=new TextDecoder();
  for(var k=0;k<n;k++){
    if(dv.getUint32(off,true)!==0x02014b50)break;
    var met=dv.getUint16(off+10,true),csz=dv.getUint32(off+20,true),nl=dv.getUint16(off+28,true),el=dv.getUint16(off+30,true),cl=dv.getUint16(off+32,true),lo=dv.getUint32(off+42,true);
    var nome=td.decode(buf.subarray(off+46,off+46+nl)),st=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true);
    fs[nome]={m:met,d:buf.subarray(st,st+csz)};off+=46+nl+el+cl;
  }
  return fs;
}
function zipTexto(f){
  if(!f)return Promise.resolve('');
  if(f.m===0)return Promise.resolve(new TextDecoder().decode(f.d));
  if(typeof DecompressionStream==='undefined')return Promise.reject(new Error('Este navegador não abre .xlsx. Salve a planilha como CSV.'));
  return new Response(new Blob([f.d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}
function xlsxParaTexto(buf){
  var fs=zipLer(buf),nomes=Object.keys(fs),xml=function(t){return new DOMParser().parseFromString(t,'application/xml');};
  return Promise.all([zipTexto(fs['xl/workbook.xml']),zipTexto(fs['xl/_rels/workbook.xml.rels']),zipTexto(fs['xl/sharedStrings.xml'])]).then(function(a){
    var alvo='';
    try{var sh=xml(a[0]).getElementsByTagName('sheet')[0],rid=sh&&(sh.getAttribute('r:id')||sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'));
      [].forEach.call(xml(a[1]).getElementsByTagName('Relationship'),function(r){if(r.getAttribute('Id')===rid)alvo=r.getAttribute('Target');});}catch(x){}
    if(alvo){alvo=alvo.replace(/^\//,'');if(alvo.indexOf('xl/')!==0)alvo='xl/'+alvo;}
    if(!fs[alvo])alvo=nomes.filter(function(n){return /^xl\/worksheets\/sheet\d*\.xml$/.test(n);}).sort()[0];
    var ss=a[2]?[].map.call(xml(a[2]).getElementsByTagName('si'),function(si){return [].map.call(si.getElementsByTagName('t'),function(t){return t.textContent;}).join('');}):[];
    return zipTexto(fs[alvo]).then(function(t){
      var linhas=[];
      [].forEach.call(xml(t).getElementsByTagName('row'),function(row){
        var vals=[];
        [].forEach.call(row.getElementsByTagName('c'),function(c){
          var ref=c.getAttribute('r')||'',col=0,mm=ref.match(/^[A-Z]+/);
          if(mm)for(var i=0;i<mm[0].length;i++)col=col*26+(mm[0].charCodeAt(i)-64);
          col=col?col-1:vals.length;
          var tp=c.getAttribute('t'),v=c.getElementsByTagName('v')[0],val='';
          if(tp==='s')val=v?(ss[Number(v.textContent)]||''):'';
          else if(tp==='inlineStr'){val=[].map.call(c.getElementsByTagName('t'),function(x){return x.textContent;}).join('');}
          else if(v){val=v.textContent;if(/e[+-]?\d+$/i.test(val)&&!isNaN(Number(val)))val=Number(val).toLocaleString('fullwide',{useGrouping:false,maximumFractionDigits:0});}
          while(vals.length<col)vals.push('');vals[col]=val;
        });
        linhas.push(vals.map(function(x){x=String(x);return /[;"\n\r]/.test(x)?'"'+x.replace(/"/g,'""').replace(/[\r\n]+/g,' ')+'"':x;}).join(';'));
      });
      return linhas.join('\n');
    });
  });
}
function impArquivo(file){
  var fr=new FileReader();
  fr.onload=function(){
    var buf=new Uint8Array(fr.result),t;
    function pronto(t){ui.impText=t;var el=$('#csv');if(el)el.value=t;if(!el){toast('Arquivo carregado: '+file.name+'. Abra Pedidos, Importar.');return;}impConferir();}
    if(buf[0]===0x50&&buf[1]===0x4B){
      try{xlsxParaTexto(buf).then(pronto,function(x){toast(x&&x.message&&x.message.indexOf('navegador')>=0?x.message:'Não consegui ler esta planilha Excel. Salve como CSV e tente de novo.');});}catch(x){toast('Não consegui ler esta planilha Excel. Salve como CSV e tente de novo.');}
      return;
    }
    if(/\.xls$/i.test(file.name)){toast('Arquivo .xls antigo: abra no Excel e salve como .xlsx ou CSV.');return;}
    try{t=new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch(x){t=new TextDecoder('windows-1252').decode(buf);}
    pronto(t);
  };
  fr.onerror=function(){toast('Não consegui ler o arquivo.');};
  fr.readAsArrayBuffer(file);
}
function connInfo(id){var l=(S.connLog||{})[id];return l?'<p class="hint">Última importação: '+fmtTs(l.ts)+' às '+hhmm(l.ts)+', '+l.n+(l.n===1?' pedido':' pedidos')+'.</p>':'';}
document.addEventListener('change',function(e){
  var t=e.target;if(!me||!t.getAttribute)return;
  var k=t.getAttribute('data-impm');if(k&&ui.impMap){ui.impMap.m[k]=t.value===''?null:Number(t.value);render();return;}
  if(t.id==='impSrc'){ui.impSrc=t.value;ui.impText=$('#csv')?$('#csv').value:ui.impText;return;}
});
/* Câmera: BarcodeDetector no Chrome/Android, ZXing no iPhone */
var ZX_URL='https://cdn.jsdelivr.net/npm/@zxing/library@0.21.0/umd/index.min.js',zxP=null,cam=null;
function zxLoad(){if(window.ZXing)return Promise.resolve(window.ZXing);if(zxP)return zxP;zxP=new Promise(function(res,rej){var urls=['vendor/zxing/index.min.js',ZX_URL];(function tryU(i){if(i>=urls.length){zxP=null;rej(new Error('Sem internet para carregar o leitor da câmera.'));return;}var s=document.createElement('script');s.src=urls[i];s.onload=function(){window.ZXing?res(window.ZXing):tryU(i+1);};s.onerror=function(){s.remove();tryU(i+1);};document.head.appendChild(s);})(0);});return zxP;}
function zxCanvas(canvas){
  return zxLoad().then(function(Z){
    var hints=new Map();hints.set(Z.DecodeHintType.TRY_HARDER,true);
    var rd=new Z.MultiFormatReader();rd.setHints(hints);
    try{var r=rd.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas))));return r?[String(r.getText())]:[];}catch(e){return [];}
  }).catch(function(){return [];});
}
function camButtons(){
  [].forEach.call(document.querySelectorAll('form.scan'),function(f){
    if(f.querySelector('.camb')||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return;
    var b=document.createElement('button');b.type='button';b.className='btn camb';b.setAttribute('data-act','cam-open');b.textContent='Ler com a câmera';f.appendChild(b);
  });
}
function camOpen(form){
  camClose();
  var m=document.createElement('div');m.className='cam';m.id='camBox';
  m.innerHTML='<div class="cam-in"><video playsinline muted></video><i class="cam-aim"></i><p id="camMsg">Aponte para o código de barras</p><div class="acts"><button class="btn pri" data-act="cam-close">Fechar câmera</button></div></div>';
  document.body.appendChild(m);
  var v=m.querySelector('video'),last='',lastT=0;
  cam={form:form,box:m,stream:null,timer:0,zx:null};
  function hit(code){code=String(code||'').trim();if(!code)return;var t=Date.now();if(code===last&&t-lastT<2500){lastT=t;return;}/* parada na frente da câmera conta uma vez só */last=code;lastT=t;
    var i=form.querySelector('input');i.value=code;try{form.requestSubmit();}catch(x){form.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
    var mm=$('#camMsg');if(mm)mm.textContent='Lido: '+code+'. Pode ler o próximo.';}
  var useBD=!!window.BarcodeDetector;
  if(useBD){
    navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false}).then(function(s){
      if(!cam){s.getTracks().forEach(function(t){t.stop();});return;}
      cam.stream=s;v.srcObject=s;v.play();var bd=new window.BarcodeDetector();
      cam.timer=setInterval(function(){if(v.readyState<2)return;bd.detect(v).then(function(r){if(r&&r[0])hit(r[0].rawValue);}).catch(function(){});},220);
    }).catch(camErr);
  }else{
    zxLoad().then(function(Z){
      if(!cam)return;var rd=new Z.BrowserMultiFormatReader();cam.zx=rd;
      return rd.decodeFromConstraints({video:{facingMode:'environment'},audio:false},v,function(r){if(r)hit(r.getText());});
    }).catch(camErr);
  }
}
function camErr(e){var mm=$('#camMsg');if(mm)mm.textContent=(e&&e.name==='NotAllowedError')?'Permissão da câmera negada. Libere nas configurações do navegador.':(e&&e.message&&e.message.indexOf('internet')>=0?e.message:'Não consegui abrir a câmera neste aparelho.');}
function camClose(){if(!cam)return;try{clearInterval(cam.timer);}catch(x){}try{if(cam.stream)cam.stream.getTracks().forEach(function(t){t.stop();});}catch(x){}try{if(cam.zx)cam.zx.reset();}catch(x){}if(cam.box)cam.box.remove();var f=cam.form;cam=null;var i=f&&f.querySelector&&f.querySelector('input');if(i&&document.body.contains(i))i.focus();}

document.addEventListener('click',function(e){
  var b=e.target.closest('[data-act]');if(!b||!me||b.tagName==='INPUT')return;
  var a=b.getAttribute('data-act'),id=b.getAttribute('data-id');
  if(a==='scan-pick'){scan(b.getAttribute('data-code'),false,id);focusScan();return;}
  if(a==='tbl-csv'){tblCsv();return;}
  if(a==='imp-ok'){var r=ui.impPrev;if(!r)return;S.orders=S.orders.concat(r.ok);S.connLog=S.connLog||{};S.connLog[r.src||ui.impSrc||'csv']={ts:Date.now(),n:r.ok.length};ui.impText='';var nc=0;(r.canc||[]).forEach(function(i){var o=orderById(i);if(!o||o.canc||o.saida)return;cancPedido(o);nc++;});if(r.ok.length)S.lastImport={ts:Date.now(),ids:r.ok.map(function(o){return o.id;})};ui.impPrev=null;save();ui.sub.pedidos='l';render();renderTV();toast(r.ok.length+(r.ok.length===1?' pedido importado':' pedidos importados')+(nc?' e '+nc+(nc===1?' cancelado':' cancelados'):''));return;}
  if(a==='imp-cancel'){ui.impPrev=null;render();return;}
  if(a==='imp-undo'){var li=S.lastImport;if(!li)return;var n0=S.orders.length;S.orders=S.orders.filter(function(o){var tira=li.ids.indexOf(o.id)>=0&&o.etapa===0;if(tira)nvDel('pedido',o.id);return !tira;});var rem=n0-S.orders.length;S.lastImport=null;save();render();toast(rem+' pedidos removidos');return;}
  if(a==='pa-yes'){printAnswer(true);return;}
  if(a==='ap-now'){apRodar(true);return;}
  if(a==='lote-g'){loteGaiola(b.getAttribute('data-g'));return;}
  if(a==='pick-print'){pickPrint();return;}
  if(a==='sep-undo'){sepUndo();return;}
  if(a==='rast-ed'){ui.rastEd=id;render();var ri=document.querySelector('[data-rast]');if(ri)ri.focus();return;}
  if(a==='rast-copy'){var ro=S.orders.filter(function(x){return x.id===id;})[0];if(ro&&ro.rastreio)copiar(ro.rastreio,'Rastreio copiado.');return;}
  if(a==='col-ask'){ui.confirm='col:'+b.getAttribute('data-g');render();return;}
  if(a==='col-cancel'){ui.confirm=null;render();return;}
  if(a==='col-do'){colRegistrar(b.getAttribute('data-g'));return;}
  if(a==='pa-no'){printAnswer(false);return;}
  if(a==='audit-csv'){csvDown('Log de bipagens '+todayISO(),['Data','Hora','Codigo','Pedido','Etapa','Resultado','Usuario'],(S.audit||[]).map(function(x){var d=new Date(x.ts);return [d.toLocaleDateString('pt-BR'),d.toLocaleTimeString('pt-BR'),x.code,x.pedido,x.stage,x.res,x.op];}));return;}
  if(a==='cam-open'){camOpen(b.closest('form'));return;}
  if(a==='cam-close'){camClose();return;}
  if(a==='load-bak'){try{var raw=localStorage.getItem(S._corrupt);if(raw)eoSave('Dados corrompidos Skannio '+todayISO()+'.txt',raw,'text/plain');}catch(x){}return;}
});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&cam)camClose();});

function nvPedeSaida(){
  sincroniza().then(function(){var n=pendentes();if(!n){nvSai();return;}
    abrePainel('Sair agora?','<p>'+n+(n===1?' mudança ainda não foi enviada':' mudanças ainda não foram enviadas')+'. Se outra pessoa entrar neste aparelho, '+(n===1?'ela se perde':'elas se perdem')+'.</p><div class="acts"><button class="btn pri" data-act="painel-x">Continuar aqui</button><button class="btn bad" data-act="nvsai">Sair mesmo assim</button></div>');});
}
/* ---------- Eventos ---------- */
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-act]');if(!b||b.tagName==='INPUT')return;
  var a=b.getAttribute('data-act'),v=b.getAttribute('data-v');
  if(a==='lg'){ui.lg=v;showLogin();return;}
  if(a==='showpw'){var i=$('#l_pw');i.type=i.type==='password'?'text':'password';b.textContent=i.type==='password'?'Mostrar':'Ocultar';return;}
  if(!me)return;
  if(a==='nvsai'){nvSai();return;}
  if(a==='nvsinc'){nvErro='';nvAgenda(1);toast('Sincronizando');return;}
  if(a==='nvzera'&&NV&&me.perfil==='admin'){if($('#zeraTxt').value.trim().toUpperCase()!=='APAGAR'){toast('Digite APAGAR para confirmar.');return;}sb.rpc('zera_loja').then(function(x){if(x.error){toast('Não foi possível apagar. Verifique a internet.');return;}ui.confirm=null;fechaPainel();nvAgenda(1);toast('Dados da loja apagados.');});return;}
  if(a==='nvconta'){sessSet(null);ui.lg=v;showLogin();return;}
  if(a==='logout'){logout();return;}
  if(a==='painel-x'){fechaPainel();return;}
  if(a==='mais'){painelMais();return;}
  if(a==='nav-g'){if(navF[v])delete navF[v];else navF[v]=1;try{localStorage.setItem('skannio.menu',JSON.stringify(navF));}catch(x){}render();return;}
  if(a==='guia-x'){try{localStorage.setItem(guiaK,'1');}catch(e){}render();return;}
  if(a==='ir'){if(!allowed(v))return;if(v==='fin'&&b.getAttribute('data-f'))ui.cf=b.getAttribute('data-f');fechaPainel();ui.view=v;ui.confirm=null;ui.q='';ui.fq='';ui.res2=null;ui.sub[v]=b.getAttribute('data-s')||undefined;ui.st=v==='pedidos'?b.getAttribute('data-f'):'';ui.ff=v!=='pedidos'?b.getAttribute('data-f'):'';render();window.scrollTo(0,0);return;}
  if(a==='undo'){desfaz();return;}
  if(a==='chk-x'){ui.chk=null;ui.res=null;updateBip();focusScan();return;}
  if(a==='foco'){S.foco=!S.foco;save();render();return;}
  if(a==='ped'){ui.confirm=null;painelPedido(b.getAttribute('data-id'));return;}
  if(a==='ped-mais'){ui.lim=(ui.lim||150)+150;render();return;}
  if(/^ped-(volta|canc|canc-do|reat)$/.test(a)&&me.perfil!=='galpao'){
    var pid=b.getAttribute('data-id'),po=S.orders.filter(function(x){return x.id===pid;})[0];if(!po)return;
    if(a==='ped-canc'){ui.confirm='canc';painelPedido(pid);return;}
    if(a==='ped-volta')setEtapa(po,po.etapa-1);
    else if(a==='ped-canc-do')cancPedido(po,1);
    else{po.canc=0;po.cancBy='';}
    auditLog(po.codigo,a==='ped-volta'?'voltou':a==='ped-canc-do'?'cancelado':'reativado',po.etapa,po.id);ui.confirm=null;ui.undo=null;save();render();renderTV();painelPedido(pid);return;
  }
  if(a==='prod'){painelProduto(b.getAttribute('data-id'));return;}
  if(a==='cart-force'){cartDo(true);return;}
  if(a==='as'){painelAss(b.getAttribute('data-id'));return;}
  if(a==='as-limpa'){var ac2=$('#as_c');ac2.getContext('2d').clearRect(0,0,ac2.width,ac2.height);ui.asn=0;return;}
  if(a==='rom-print'){var rk=b.getAttribute('data-key');if(rk==='today')romPrint(todayISO(),ativos().filter(function(o){return o.etapa===2;}),S.ass);else{var rh=S.history.filter(function(x){return String(x.id)===rk;})[0];if(rh)romPrint(rh.date,rh.orders,rh.ass);}return;}
  if(a==='bk-down'){bkBaixa();return;}
  if(a==='bk-x'){ui.bkNovo=null;render();return;}
  if(a==='bk-ok'&&me.perfil==='admin'){bkRestaura();return;}
  if(a==='nav'){if(cam)camClose();if(allowed(v)){fechaPainel();window.scrollTo(0,0);ui.lim=0;ui.view=v;ui.confirm=null;ui.userAct=null;ui.q='';ui.st='';ui.res2=null;ui.fq='';ui.ff='';render();}return;}
  if(a==='sub'){ui.sub[b.getAttribute('data-view')]=b.getAttribute('data-id');ui.confirm=null;ui.userAct=null;ui.res2=null;ui.fq='';ui.ff='';render();return;}
  if(a==='stage'){if(me.perfil==='admin'){S.stage=Number(v);ui.res=null;save();render();}return;}
  if(a==='sound'){S.sound=!S.sound;save();render();fechaPainel();return;}
  if(a==='etq-all'){etqList().forEach(function(o){ui.esel[o.id]=true;});$('#etbody').innerHTML=etqRowsHTML().html;etqRefresh(false);return;}
  if(a==='etq-none'){ui.esel={};$('#etbody').innerHTML=etqRowsHTML().html;etqRefresh(false);return;}
  if(a==='etq-print'){etqPrint();return;}
  if(a==='etq-file'){etqFile();return;}
  if(a==='eo-all'){eoList().forEach(function(x){if(x.s.k==='pro'||x.s.k==='fal')ui.osel[x.o.id]=true;});eoRefresh(true);return;}
  if(a==='eo-none'){ui.osel={};eoRefresh(true);return;}
  if(a==='eo-pdf'){eoPrintPdf(eoSplit(eoSelected()).pdf,false);return;}
  if(a==='eo-zpl'){eoDownloadZpl(eoSplit(eoSelected()).zpl,false);return;}
  if(a==='eo-re'){eoReprint(b.getAttribute('data-id'));return;}
  if(a==='eo-sample'){eoSample();return;}
  if(a==='eo-clear'){ui.confirm='eo-clear';render();return;}
  if(a==='eo-clear-do'){ui.confirm=null;ELB=[];elbIndex();elbDel('all').then(function(){ui.eoSum=null;toast('Etiquetas importadas removidas.');if(ui.view==='etq')render();});return;}
  if(a==='tv'){openTV();return;}
  if(a==='tv-close'){closeTV();return;}
  if(a==='tv-full'){try{document.documentElement.requestFullscreen().catch(function(){});}catch(x){}return;}
  if(a==='sim-next'){
    var o=ativos().filter(function(x){return x.etapa===stage()-1;})[0];
    if(o)scan(o.codigo);else{ui.res={tone:'warn',title:'Sem pedidos nesta etapa',big:'Nada a bipar',lines:['Importe novos pedidos ou use a outra etapa.']};renderRes();}
    focusScan();return;
  }
  if(a==='sim-bad'){scan('0000000000X');focusScan();return;}
  if(a==='msg-del'){S.messages.splice(Number(b.getAttribute('data-i')),1);save();render();return;}
  if(a==='imp-model'){$('#csv').value=MODELO;return;}
  if(a==='imp-do'){impConferir();return;}
  if(a==='impm-ok'){impAplicar();return;}
  if(a==='impm-ver'){ui.impMap=ui.impPrev.map;ui.impPrev=null;render();return;}
  if(a==='impm-x'){ui.impMap=null;render();return;}
  if(a==='close-ask'){ui.confirm='close';render();return;}
  if(a==='close-cancel'){ui.confirm=null;render();return;}
  if(a==='close-do'){
    var done=ativos().filter(function(o){return o.etapa===2;}),rest=ativos().filter(function(o){return o.etapa<2;});
    var h={id:Date.now(),date:todayISO(),closedAt:Date.now(),orders:done,cancelados:S.orders.filter(function(o){return o.canc;}),ass:S.ass,pendentes:rest.length,scans:S.scans.length,operador:me.nome,autoLog:S.autoLog||[]};S.autoLog=[];if(S.autoPrint)S.autoPrint.bloq=false;
    S.history.unshift(h);S.orders=rest;S.scans=[];S.ass={};save();ui.res=null;ui.confirm=null;ui.lastClosed=h.id;ui.undo=null;render();renderTV();return;
  }
  if(a==='copy-rom'){
    var key=b.getAttribute('data-key');
    if(key==='today')copy(romaneioText(todayISO(),ativos().filter(function(o){return o.etapa===2;})));
    else{var h2=S.history.filter(function(x){return String(x.id)===key;})[0];if(h2)copy(romaneioText(h2.date,h2.orders));}
    return;
  }
  if(a==='hist-view'){ui.histSel=Number(b.getAttribute('data-id'));render();return;}
  var cid=b.getAttribute('data-id');
  if(a==='cx-salvar'){cxSalvar(cid);return;}
  if(a==='cx-con'){cxConectar(cid);return;}
  if(a==='cx-op'){var so=document.querySelector('[data-cxo=situacoes]'),lo=document.querySelector('[data-cxo=lojas]'),oo={situacoes:so?so.value.replace(/[^\d,]/g,''):'6,15',lojas:{}};if(lo)lo.value.split(/\n/).forEach(function(l){var p=l.split('=');if(p.length>=2&&p[0].trim())oo.lojas[p[0].replace(/\D/g,'')]=p.slice(1).join('=').trim();});cxChamar({acao:'salvar',conector:'bling',segredos:{},opcoes:oo}).then(function(){toast('Opções salvas.');cx.carregado=false;cxCarregar();},function(e){toast(e.message);});return;}
  if(a==='cx-aut'){cxAutorizar(cid);return;}
  if(a==='cx-buscar'){cxBuscar(cid,false);return;}
  if(a==='cx-env'){ui.confirm='cxe:'+cid;render();return;}
  if(a==='cx-env-x'){ui.confirm=null;render();return;}
  if(a==='cx-env-do'){ui.confirm=null;cxEnviar(cid,false);return;}
  if(a==='cx-ras'){ui.confirm='cxr:'+cid;render();return;}
  if(a==='cx-ras-do'){ui.confirm=null;cxRastreio(cid,false);return;}
  if(a==='cx-ed'){ui.cxEd=cid;render();return;}
  if(a==='cx-ed-x'){ui.cxEd='-'+cid;render();return;}
  if(a==='cx-cb'){copiar(CX_CB,'Link de retorno copiado.');return;}
  if(a==='cx-desc'){ui.confirm='cx:'+cid;render();return;}
  if(a==='cx-desc-do'){ui.confirm=null;cxChamar({acao:'desconectar',conector:cid}).then(function(){toast('Conexão removida. As chaves foram apagadas da nuvem.');['cxAuto','cxEst','cxPre','cxEnv','cxEsp','cxRas','cxRasAuto'].forEach(function(k){if(S[k])delete S[k][cid];});save();cx.carregado=false;cxCarregar();},function(e){toast(e.message);});render();return;}
  if(a==='go-etq'){ui.view='etq';ui.sub.etq='of';render();return;}
  if(a==='map-reset'){if(S.maps)delete S.maps[b.getAttribute('data-id')];save();render();toast('Colunas esquecidas. Na próxima importação o app reconhece de novo.');return;}
  if(a==='go-import'){ui.view='pedidos';ui.sub.pedidos='imp';var gi=b.getAttribute('data-id');if(gi&&IMP_ORIG[gi])ui.impSrc=gi;ui.impMap=null;ui.impPrev=null;render();return;}
  if(a==='reset-ask'||a==='empty-ask'){ui.confirm=a==='reset-ask'?'reset':'empty';render();return;}
  if(a==='empty-ask-top'){ui.view='int';ui.sub.int='d';ui.confirm='empty';render();return;}
  if(a==='reset-do'){arqClear('vendas').catch(function(){});var s=seed();ui.undo=null;ui.chk=null;S.orders=s.orders;S.products=s.products;S.sales=s.sales;S.returns=s.returns;S.movs=s.movs;S.scans=[];S.sample=true;S.fornecedores=null;GCOLS.concat(['deps']).forEach(function(k){S[k]=[];});gNorm();ui.res=null;ui.confirm=null;freshModels();save();render();renderTV();return;}
  if(a==='empty-do'){arqClear('vendas').catch(function(){});ui.undo=null;ui.chk=null;S.ass={};S.orders=[];S.products=[];S.sales=[];S.returns=[];S.movs=[];S.scans=[];S.fornecedores=[];S.compras=[];S.contas=[];GCOLS.concat(['deps']).forEach(function(k){S[k]=[];});S.sample=false;ui.res=null;ui.confirm=null;freshModels();save();render();renderTV();return;}
  if(a==='ent-sim'){if(!S.products.length){toast('Cadastre produtos primeiro.');return;}entScan(S.products[Math.floor(Math.random()*S.products.length)].ean);return;}
  if(a==='ent-del'){ui.ent.splice(Number(b.getAttribute('data-i')),1);render();return;}
  if(a==='ent-clear'){ui.ent=[];ui.res2=null;render();return;}
  if(a==='ent-do'){entDo();return;}
  if(a==='go-newprod'){ui.np={ean:ui.entUnknown};ui.sub.est='n';ui.res2=null;render();return;}
  if(a==='cart-sim'){if(!S.products.length){toast('Cadastre produtos primeiro.');return;}cartScan(S.products[Math.floor(Math.random()*S.products.length)].ean);return;}
  if(a==='cart-q'){var ci=Number(b.getAttribute('data-i')),cl=ui.cart[ci];if(cl){cl.qtd+=Number(b.getAttribute('data-d'));if(cl.qtd<1)ui.cart.splice(ci,1);}render();return;}
  if(a==='cart-del'){ui.cart.splice(Number(b.getAttribute('data-i')),1);render();return;}
  if(a==='cart-clear'){ui.cart=[];ui.res2=null;render();return;}
  if(a==='cart-do'){cartDo();return;}
  if(a==='dev-sim'){
    var pool=S.orders.filter(function(x){return x.etapa===2;});S.history.forEach(function(h){pool=pool.concat(h.orders);});
    if(!pool.length){toast('Nenhum pedido enviado para simular.');return;}
    devScan(pool[Math.floor(Math.random()*pool.length)].codigo);return;
  }
  if(a==='foto-del'){var fi=Number(b.getAttribute('data-i')),fid=ui.devFotos[fi];if(fid){fotoDelId(fid);ui.devFotos.splice(fi,1);render();}return;}
  if(a==='foto-ver'){fechaPainel();openFotos(b.getAttribute('data-id'));return;}
  if(a==='foto-close'){$('#fotoModal').hidden=true;return;}
  if(a==='dev-fin'){devFin(b.getAttribute('data-id'),b.getAttribute('data-d'));return;}
  if(a==='nv-rele'&&NV){nvRele(NV).then(function(){if(NV&&NV.estado==='parada')toast('A assinatura ainda está parada.');});return;}
  if(me.perfil!=='admin')return;
  if(a==='nv-exp'&&NV){nvExporta();return;}
  if(a==='nv-aceita'&&NV&&NV.termos){b.disabled=true;sb.rpc('aceita_termos',{p_versao:NV.termos.versao}).then(function(x){if(x.error){b.disabled=false;toast('Não foi possível registrar. Verifique a internet.');return;}b.blur();return nvRele(NV);});return;}
  if(a==='nv-enc'&&NV){var quer=b.getAttribute('data-v')==='1';b.disabled=true;sb.rpc('pede_encerramento',{p_quer:quer}).then(function(x){if(x.error){b.disabled=false;toast('Não foi possível concluir. Verifique a internet.');return;}toast(quer?'Pedido de encerramento enviado.':'A conta continua ativa.');b.blur();return nvRele(NV);});return;}
  if(a==='user-ac'){ui.userAct={id:b.getAttribute('data-id'),mode:'ac'};render();return;}
  if(a==='user-pw'){ui.userAct={id:b.getAttribute('data-id'),mode:'pw'};render();var n=$('#npw');if(n)n.focus();return;}
  if(a==='user-del'){ui.userAct={id:b.getAttribute('data-id'),mode:'del'};render();return;}
  if(a==='user-cancel'){ui.userAct=null;render();return;}
  if(a==='user-del-do'){
    var id=b.getAttribute('data-id'),u=users.filter(function(x){return x.id===id;})[0];
    if(!u||u.id===me.id)return;
    if(NV){equipeChama({acao:'remover',id:id}).then(function(){ui.userAct=null;toast('Usuário removido');return equipeCarrega();}).catch(function(e){toast(e.message);});return;}
    users=users.filter(function(x){return x.id!==id;});saveUsers();ui.userAct=null;render();toast('Usuário removido');return;
  }
});
document.addEventListener('change',function(e){if(e.target.id==='nu_perfil'&&$('#nu_ac'))$('#nu_ac').innerHTML=acessoHTML(e.target.value,null);});
function setModel(t){
  var m=t.getAttribute&&t.getAttribute('data-m');if(!m)return false;
  var p=m.split('.');if(ui[p[0]])ui[p[0]][p[1]]=t.value;return m;
}
document.addEventListener('change',function(e){
  var t=e.target;
  if(t.getAttribute&&t.getAttribute('data-etq')){var k=t.getAttribute('data-etq');if(t.checked)ui.esel[k]=true;else delete ui.esel[k];etqRefresh(false);return;}
  if(t.id==='ef'&&ui.view==='etq'){ui.ef=t.value;etqRefresh(true);return;}
  if(t.getAttribute&&t.getAttribute('data-eo')){var ko=t.getAttribute('data-eo');if(t.checked)ui.osel[ko]=true;else delete ui.osel[ko];eoRefresh(false);return;}
  if(t.id==='eof'){ui.of=t.value;eoRefresh(true);return;}
  if(t.id==='eofmt'){S.eofmt=t.value;save();return;}
  if(t.id==='eofile'){var fl=t.files;eoImport(fl);setTimeout(function(){try{t.value='';}catch(x){}},0);return;}
  if(t.id==='efmt'){S.efmt=t.value;save();etqRefresh(false);return;}
  var mm=setModel(t);
  if(mm==='dev.condicao'){ui.dev.destino={novo:'estoque',avariado:'descarte',defeito:'fornecedor',incompleto:'analise'}[t.value]||'analise';render();return;}
  if(mm==='dev.sku'||mm==='cartm.canal'){render();return;}
  if(mm)return;
  if(t.id==='ff'){ui.ff=t.value;refreshRows();return;}
  if(t.id==='devFoto'){if(t.files&&t.files.length)addFotos(t.files);return;}
  if(t.getAttribute&&t.getAttribute('data-act')==='entqty'){var li=ui.ent[Number(t.getAttribute('data-i'))];if(li){li.qtd=Math.max(1,Math.round(Number(t.value))||1);render();}return;}
  if(t.id==='ord'){ui.ord=t.value;render();return;}
  if(t.getAttribute&&t.getAttribute('data-corte')){S.cortes[t.getAttribute('data-corte')]=t.value;save();return;}
  if(t.getAttribute&&t.getAttribute('data-act')==='confitens'){S.confItens=t.checked;ui.chk=null;save();return;}
  if(t.id==='per'){ui.per=Number(t.value);render();return;}
  if(t.id==='meta'){var mt=num(t.value);S.meta=mt>0?mt:0;save();render();return;}
  if(t.id==='bkFile'){if(t.files[0])bkLer(t.files[0]);return;}
  if(t.id==='stf'){ui.st=t.value;var r=rowsHTML();$('#tbody').innerHTML=r.html;$('#cnt').textContent=cntPed(r.total);return;}
  if(t.getAttribute&&t.getAttribute('data-act')==='interest'){S.interest[t.getAttribute('data-id')]=t.checked;save();return;}
  if(t.id==='csvFile'&&t.files&&t.files[0]){impArquivo(t.files[0]);t.value='';}
});
document.addEventListener('input',function(e){
  var t=e.target;
  if(t.id==='l_user')codVis();
  if(t.id==='eq'){ui.eq=t.value;etqRefresh(true);return;}
  if(t.id==='eoq'){ui.oq=t.value;eoRefresh(true);return;}
  if(t.id==='eloja'){S.loja=t.value;save();var pv=$('#eprev');if(pv)pv.innerHTML=etqPrevHTML();return;}
  if(setModel(t))return;
  if(t.id==='fq'){ui.fq=t.value;refreshRows();return;}
  if(t.id==='q'){ui.q=t.value;var r=rowsHTML();$('#tbody').innerHTML=r.html;$('#cnt').textContent=cntPed(r.total);}
  if(t.id==='hq'){ui.q=t.value;var pos=t.selectionStart;render();var n=$('#hq');if(n){n.focus();try{n.setSelectionRange(pos,pos);}catch(x){}}}
});
document.addEventListener('dragover',function(e){var d=e.target.closest&&e.target.closest('#eodrop');if(d){e.preventDefault();d.classList.add('on');}});
document.addEventListener('dragleave',function(e){var d=e.target.closest&&e.target.closest('#eodrop');if(d)d.classList.remove('on');});
document.addEventListener('drop',function(e){var d=e.target.closest&&e.target.closest('#eodrop');if(d){e.preventDefault();d.classList.remove('on');if(e.dataTransfer&&e.dataTransfer.files.length)eoImport(e.dataTransfer.files);}});
document.addEventListener('submit',function(e){
  e.preventDefault();
  var f=e.target,kind=f.getAttribute('data-form'),id=f.id;
  if(kind==='login'){doLogin();return;}
  if(kind==='setup'){doSetup();return;}
  if(/^nv/.test(kind||'')){nvForm(kind);return;}
  if(!me)return;
  if(id==='scanForm'){var i=$('#scanIn');var v=i.value;i.value='';scan(v);focusScan();return;}
  if(id==='entForm'||id==='vndForm'||id==='devForm'){
    var i2=f.querySelector('input'),v2=i2.value;i2.value='';
    if(id==='entForm')entScan(v2);else if(id==='vndForm')cartScan(v2);else devScan(v2);
    return;
  }
  if(kind==='newprod'){doNewProd();return;}
  if(kind==='conta-est'||kind==='edit-prod'){
    var ep=prodBySku(f.getAttribute('data-id'));if(!ep)return;
    if(kind==='conta-est'){
      var cq=num($('#pc_q').value);if(!(cq>=0)||cq!==Math.round(cq)){showErr('#pc_err','Digite a quantidade contada, em número inteiro.');return;}
      if(cq===ep.saldo){fechaPainel();toast('O saldo já estava certo.');return;}
      mov('ajuste',ep.sku,cq-ep.saldo,$('#pc_m').value.trim()||'Contagem');save();fechaPainel();render();toast('Saldo ajustado para '+cq+'.');return;
    }
    if(me.perfil!=='admin')return;
    var en=$('#pe_nome').value.trim(),ee=$('#pe_ean').value.trim(),e1=num($('#pe_preco').value),e2=num($('#pe_custo').value),e3=num($('#pe_min').value),dono=prodByCode(ee);
    if(en.length<2){showErr('#pe_err','Informe o nome do produto.');return;}
    if((ee||ep.ean)&&!/^\d{8,14}$/.test(ee)){showErr('#pe_err','O código de barras tem de 8 a 14 dígitos.');return;}
    if(dono&&dono!==ep){showErr('#pe_err','Esse código de barras já é de '+dono.nome+'.');return;}
    if(!(e1>0)||!(e2>=0)||!(e3>=0)){showErr('#pe_err','Confira preço, custo e mínimo.');return;}
    var en2=GS.nota.leProd(f,ep);if(en2){showErr('#pe_err',en2);return;}
    /* Pedidos antigos guardam só o nome: fixa o SKU antes de renomear. */
    S.orders.forEach(function(o){if(!o.itens)o.itens=itens(o);});
    ep.nome=en;ep.ean=ee;ep.preco=e1;ep.custo=e2;ep.minimo=Math.round(e3);save();render();GS.nota.volta('Cadastro salvo.',f);return;
  }
  if(kind==='assina'){
    var an=$('#as_n').value.trim();if(an.length<2){showErr('#as_err','Informe o nome do motorista.');return;}
    if(!(ui.asn>3)){showErr('#as_err','Falta a assinatura.');return;}
    var ak=f.getAttribute('data-id');S.ass[ak]={nome:an,img:$('#as_c').toDataURL('image/png'),ts:Date.now(),n:ativos().filter(function(o){return o.etapa===2&&o.coleta===ak;}).length};
    save();fechaPainel();render();toast('Assinatura salva.');return;
  }
  if(kind==='devreg'){
    var d=ui.dev,pr=d.sku?prodBySku(d.sku):null;
    if(!(d.pedido||'').trim()&&!pr&&!(d.livre||'').trim()){toast('Informe o pedido ou o produto.');return;}
    var rep=devRepetida(d,pr);
    if(rep==='bloqueia'){ui.res2={tone:'bad',title:'Já registrada',big:'Pedido '+d.pedido.trim(),lines:['Todas as unidades deste produto já voltaram.','Veja o registro na aba Fila.']};fb('bad');render();return;}
    if(rep==='confirma'&&ui.confirm!=='devrep'){ui.confirm='devrep';ui.res2={tone:'warn',title:'Pode ser repetida',big:'Pedido '+d.pedido.trim(),lines:['Já existe uma devolução deste pedido e produto.','Se for outra unidade, registre de novo para confirmar.']};fb('warn');render();return;}
    ui.confirm=null;
    var rt={id:'D'+Date.now().toString(36).toUpperCase()+Math.floor(Math.random()*1296).toString(36).toUpperCase(),ts:Date.now(),pedido:(d.pedido||'').trim(),codigo:d.codigo||'',canal:d.canal,sku:pr?pr.sku:'',produto:pr?pr.nome:((d.livre||'').trim()||'Produto não cadastrado'),motivo:d.motivo,condicao:d.condicao,destino:d.destino,obs:(d.obs||'').trim(),valor:pr?devValor((d.pedido||'').trim(),pr,d.canal):0,status:d.destino==='analise'?'Em análise':'Concluída',fotos:ui.devFotos.slice(),op:me.nome};
    S.returns.unshift(rt);
    if(rt.destino==='estoque'&&rt.sku)mov('devolucao',rt.sku,1,rt.id);
    save();ui.dev=newDev();ui.devFotos=[];
    ui.res2={tone:'ok',title:'Devolução registrada',big:rt.produto,lines:[lbl(DESTS,rt.destino)+(rt.destino==='estoque'&&rt.sku?'. Saldo +1.':'.')]};
    fb('ok');render();return;
  }
  if(id==='msgForm'){var m=$('#msgIn').value.trim();if(m){S.messages.push(m);save();render();renderTV();}return;}
  if(kind==='newuser'&&me.perfil==='admin'){
    var nome=$('#nu_nome').value.trim(),l=$('#nu_login').value.trim().toLowerCase(),pw=$('#nu_pw').value,pf=$('#nu_perfil').value;
    if(nome.length<2){showErr('#nu_err','Informe o nome.');return;}
    if(!validLogin(l)){showErr('#nu_err','Usuário: 3 a 24 caracteres, só letras minúsculas, números, ponto, hífen ou sublinhado.');return;}
    if(users.some(function(u){return u.login===l;})){showErr('#nu_err','Já existe um usuário com esse nome de acesso.');return;}
    if(!pwOk(pw)){showErr('#nu_err',PW_MSG);return;}
    if(NV){equipeChama({acao:'criar',nome:nome,login:l,senha:pw,perfil:pf,acessos:acessoLe(pf)}).then(function(){ui.sub.users='e';equipe=null;render();toast('Usuário '+l+' criado');}).catch(function(e){showErr('#nu_err',e.message);});return;}
    makeUser(nome,l,pw,pf).then(function(u){users.push(u);saveUsers();ui.sub.users='e';render();toast('Usuário '+l+' criado');});
    return;
  }
  if(kind==='useracc'&&NV&&me.perfil==='admin'){
    var np0=$('#nu_perfil').value;
    sb.rpc('muda_acesso',{p_id:f.getAttribute('data-id'),p_perfil:np0,p_acessos:acessoLe(np0)}).then(function(x){if(x.error){showErr('#nu_err',/conta_principal/.test(x.error.message)?'O acesso do titular não muda.':'Não foi possível salvar. Verifique a internet.');return;}ui.userAct=null;equipe=null;render();toast('Acesso atualizado');});return;
  }
  if(kind==='userpw'&&me.perfil==='admin'){
    var uid=f.getAttribute('data-id'),np=$('#npw').value,uu=users.filter(function(x){return x.id===uid;})[0];
    if(!uu)return;
    if(!pwOk(np)){toast(PW_MSG);return;}
    if(NV){equipeChama({acao:'senha',id:uid,senha:np}).then(function(){ui.userAct=null;render();toast('Senha de '+uu.nome+' alterada');}).catch(function(e){toast(e.message);});return;}
    var salt=newSalt();hashPw(np,salt).then(function(h){uu.salt=salt;uu.hash=h;saveUsers();ui.userAct=null;render();toast('Senha de '+uu.nome+' alterada');});
    return;
  }
  if(kind==='mypw'){
    var old=$('#mp_old').value,n1=$('#mp_new').value,n2=$('#mp_new2').value;
    if(!pwOk(n1)){showErr('#mp_err',PW_MSG);return;}
    if(n1!==n2){showErr('#mp_err','As senhas novas não conferem.');return;}
    if(NV){
      sb.auth.getUser().then(ok_).then(function(d){return sb.auth.signInWithPassword({email:d.user.email,password:old});}).then(function(x){if(x.error)throw ptErr(/invalid/i.test(x.error.message)?'A senha atual está incorreta.':nvMsg(x.error));return sb.auth.updateUser({password:n1}).then(ok_);}).then(function(){render();toast('Senha alterada');}).catch(function(e){showErr('#mp_err',e.pt||nvMsg(e));});return;
    }
    hashPw(old,me.salt).then(function(h){
      if(h!==me.hash){showErr('#mp_err','A senha atual está incorreta.');return;}
      var salt=newSalt();
      return hashPw(n1,salt).then(function(h2){me.salt=salt;me.hash=h2;saveUsers();render();toast('Senha alterada');});
    });
  }
});
['pointermove','pointerdown','keydown'].forEach(function(t){document.addEventListener(t,function(){if(ui.tvOpen)tvMexeu();},{passive:true});});
document.addEventListener('keydown',function(e){
  /* Alguns leitores terminam com Tab em vez de Enter. */
  if(e.key==='Tab'&&!e.shiftKey&&e.target.hasAttribute&&e.target.hasAttribute('data-scan')&&e.target.value.trim()&&e.target.form){e.preventDefault();e.target.form.requestSubmit();return;}
  if(e.key==='Escape'&&!$('#fotoModal').hidden){$('#fotoModal').hidden=true;return;}
  if(e.key==='Escape'&&ui.tvOpen){closeTV();return;}
  if(me&&!ui.tvOpen&&!$('#painel').open&&e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    var tg=e.target&&e.target.tagName;
    if(tg!=='INPUT'&&tg!=='TEXTAREA'&&tg!=='SELECT')focusScan();
  }
});
window.addEventListener('storage',function(e){
  if(e.key===UKEY&&!NV){
    users=loadUsers();
    if(me){var still=users.filter(function(u){return u.id===me.id;})[0];if(!still){logout();return;}me=still;}
    else if($('#login')&&!$('#login').hidden){showLogin();}
    return;
  }
  if(e.key!==KEY||!e.newValue||!me)return;
  try{var velho=S;S=arruma(JSON.parse(e.newValue));gNorm();S.history=S.history.concat(velho.history.filter(function(h){return !S.history.some(function(x){return x.id===h.id;});}));S.sales=S.sales.concat(velho.sales.filter(function(v){return !S.sales.some(function(x){return x.id===v.id;});}));}catch(x){return;}
  arqLoad();if(NV)nvAgenda();
  renderTV();
  var busy=/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'');
  if(ui.view==='bip')updateBip();else if(['hoje','painel','compras','fin','gaiolas','fechar','int','dev','est','vendas'].indexOf(ui.view)>=0&&!ui.confirm&&!busy)render();
});
function net(){if(NV){nvPinta();return;}var on=navigator.onLine!==false;var el=$('#net');el.className='pill'+(on?'':' off');el.lastChild.textContent=on?'Online':'Sem internet, salvando neste aparelho';}
window.addEventListener('online',net);window.addEventListener('offline',net);
window.addEventListener('hashchange',function(){if(me&&location.hash==='#tv')openTV();});

/* No celular cada linha de tabela vira um cartão curto: o nome em cima, a situação ao lado e o resto em colunas com o título da coluna. */
var CT_NOME=['Produto','Descrição','Ordem','Número','Cliente','Nome','Pedido','Fornecedor','Canal','Categoria','Operador'],CT_SIT=/^(Situação|Status|Margem|Classe|Perfil)$/;
new MutationObserver(function(){
  document.querySelectorAll('#view .tbl-wrap table').forEach(function(t){var peds=t.parentNode.classList.contains('peds');
    var h=[].map.call(t.querySelectorAll('thead th'),function(x){return x.textContent;}),nome=-1,sit=-1;
    CT_NOME.some(function(n){nome=h.indexOf(n);return nome>=0;});if(nome<0)nome=h[0]?0:1;h.forEach(function(x,i){if(sit<0&&i!==nome&&CT_SIT.test(x))sit=i;});
    t.querySelectorAll('tbody tr').forEach(function(r){[].forEach.call(r.cells,function(c,i){
      if(c.colSpan!==1||c.dataset.l!=null)return;c.dataset.l=h[i]||'';if(peds)return;
      var tx=c.textContent.trim(),ctl=c.querySelector('button,input,select,a,img');
      c.dataset.c=i===nome?'nome':i===sit?'sit':!ctl&&/^[—–-]?$/.test(tx)?'nada':c.querySelector('input[type=checkbox]')?'marca':c.querySelector('button')?'acoes':tx.length>(/^[\d\W]+$/.test(tx)||c.matches('.m,.mono')?12:15)||c.querySelector('select')?'largo':'';
    });if(sit>=0&&!peds)r.dataset.sit='';});
  });
}).observe($('#view'),{childList:true,subtree:true});
setInterval(function(){if(me&&ui.view==='hoje'&&!$('#painel').open)render();},60000);
$('#painel').addEventListener('click',function(e){if(e.target===this)fechaPainel();});

/* ---------- Conexão direta por API via função "conectores" na nuvem ---------- */
var CX={
  bling:{nome:'Bling',oauth:true,campos:[['client_id','Client ID'],['client_secret','Client Secret']],ajuda:'No Bling, crie um aplicativo em Central de extensões › Área do integrador, com o escopo de pedidos de venda. Copie o Client ID e o Client Secret para cá e use o link de retorno abaixo.'},
  tiny:{nome:'Tiny / Olist',oauth:false,campos:[['token','Token da API']],ajuda:'No Tiny, gere o token em Configurações › E-commerce › Integrações › API (Token da API) e cole aqui.'},
  ml:{est:true,nome:'Mercado Livre',oauth:true,campos:[['client_id','App ID (Client ID)'],['client_secret','Chave secreta (Client Secret)']],ajuda:'Crie um aplicativo em developers.mercadolivre.com.br com o link de retorno abaixo e permissão de leitura e escrita. Copie o App ID e a chave secreta para cá.'},
  sp:{est:true,nome:'Shopee',oauth:true,campos:[]},
  mg:{est:true,nome:'Magalu',oauth:true,campos:[]},
  nv:{est:true,ras:'enviado',nome:'Nuvemshop',oauth:true,campos:[]},
  woo:{est:true,ras:'concluído',nome:'WooCommerce',oauth:false,campos:[['url','Endereço da loja'],['consumer_key','Chave do consumidor (ck_)'],['consumer_secret','Segredo do consumidor (cs_)']],ajuda:'No WordPress da loja, abra WooCommerce › Configurações › Avançado › API REST e crie uma chave com permissão de leitura e escrita. A escrita só é usada se você enviar o estoque ou o rastreio. Copie os dois códigos para cá.'}
};
var CX_CB=NV_URL+'/functions/v1/conectores/callback';
var cx={st:{},carregado:false,busy:'',carregando:false};
function cxPronto(){return !!NV;}
function cxCarregar(){
  if(!cxPronto()||cx.carregando)return;cx.carregando=true;if(!cx.app)cxInfo();
  nvCli().then(function(c){return c.from('conexoes').select('conector,status,conta,opcoes,tem_chaves,ultima_sync,erro').eq('loja_id',NV.loja);})
   .then(function(r){cx.carregando=false;if(r&&!r.error){cx.st={};(r.data||[]).forEach(function(x){cx.st[x.conector]=x;});cx.carregado=true;cxTela();}},function(){cx.carregando=false;});
}
function cxChamar(corpo){
  return nvCli().then(function(c){return c.functions.invoke('conectores',{body:Object.assign({loja:NV.loja},corpo)});}).then(function(r){
    if(r.error){var ctx=r.error.context;
      if(ctx&&typeof ctx.json==='function')return ctx.json().then(function(j){throw new Error(j&&j.erro||'A nuvem não respondeu.');},function(e){throw new Error(e&&e.message&&e.message!=='Unexpected end of JSON input'?e.message:'A função de conexões ainda não está ativa na nuvem.');});
      throw new Error(/Failed to send|fetch/i.test(r.error.message||'')?'Sem internet ou a função de conexões ainda não está ativa na nuvem.':r.error.message);}
    if(r.data&&r.data.erro)throw new Error(r.data.erro);return r.data;
  });
}
function cxConhecidos(){
  var k={},t0=Date.now()-20*DAY;
  S.orders.forEach(function(o){k[o.id]=1;k[o.codigo]=1;if(o.vendas)String(o.vendas).split(', ').forEach(function(v){k[v]=1;});});
  (S.history||[]).forEach(function(h){if(h.closedAt>=t0)h.orders.forEach(function(o){k[o.id]=1;k[o.codigo]=1;});});
  return Object.keys(k).slice(0,5000);
}
/* Cancelados que o canal avisou. Quem reativou um pedido à mão não o vê cair de novo. */
function cxCancela(id,r){
  var c={canc:{},vivo:{}},n=0,sep=0,ja=S.cxJa||{},vivos={};
  if(regraDe(id).nc||!me||me.perfil==='galpao'||!(r.cancelados||[]).length)return 0;
  r.cancelados.forEach(function(x){
    var o=orderById(x.pedido);
    /* Lojas virtuais numeram parecido (1001, 1002): só vale se os produtos também baterem. */
    if(o&&o.canal==='Loja própria'&&!(x.skus||[]).some(function(s){var p=prodCanal(s,'');return itens(o).some(function(i){return vincK(i.sku)===vincK(s)||(p&&i.sku===p.sku);});}))return;
    if(!ja[x.pedido])c.canc[x.pedido]=1;
  });
  impCancelar(c,id).ids.forEach(function(i){var o=orderById(i);if(o.etapa===2){sep++;S.cxSep=(S.cxSep||[]).concat(i);}cancPedido(o);ja[i]=1;n++;});
  S.orders.forEach(function(o){vivos[o.id]=1;});Object.keys(ja).forEach(function(i){if(!vivos[i])delete ja[i];});S.cxJa=ja;
  if(n){save();renderTV();toast(n+(n===1?' pedido cancelado':' pedidos cancelados')+' no '+CX[id].nome+'.'+(sep?' '+sep+(sep===1?' pacote já conferido precisa ser separado.':' pacotes já conferidos precisam ser separados.'):''));if(ui.view!=='int'&&!$('#painel').open&&/^(pedidos|hoje|gaiolas|painel)$/.test(ui.view))render();}
  return n;
}
function cxDados(id,r){
  var head=['pedido','codigo','produto','sku','qtd','canal','coleta','rastreio','status'];
  return {src:id,api:true,head:head,rows:(r.linhas||[]).map(function(l){return head.map(function(h){return l[h]==null?'':String(l[h]);});}),m:{pedido:0,codigo:1,produto:2,sku:3,qtd:4,canal:5,coleta:6,rastreio:7,status:8},refs:r.refs||{},
    extra:[].concat(r.full?[[0,r.full+(r.full===1?' envio é':' envios são')+' do Full: quem envia é o Mercado Livre']]:[],r.fora?[[0,r.fora+(r.fora===1?' venda já saiu ou não está pronta':' vendas já saíram ou não estão prontas')+' para envio']]:[],r.pulados?[[0,r.pulados+(r.pulados===1?' pedido já estava':' pedidos já estavam')+' no Skannio']]:[]),
    resta:r.restantes||0};
}
function cxBuscar(id,auto){
  /* Depois de trazer os pedidos, o estoque do canal já pode ser acertado. */
  function segue(r){if(cxEnviaSozinho(id))cxEnviar(id,true,r);}
  if(cx.busy)return;if(!auto)ui.cxAviso=null;cx.busy=id;if(!auto)render();
  cxChamar({acao:'pedidos',conector:id,conhecidos:cxConhecidos(),limite:auto?40:80}).then(function(r){
    cx.busy='';cxEspera(id,r);var nc=cxCancela(id,r),d=cxDados(id,r);
    if(!d.rows.length){if(auto)segue(r);if(!auto&&!nc)toast('Nenhum pedido novo no '+CX[id].nome+'.'+(r.pulados?' '+r.pulados+' já estavam aqui.':''));cxCarregar();if(!auto)render();return;}
    if(auto){
      var c=impConverter(d),pv=previewCSV(c.txt);if(pv.err||!pv.ok.length){cxCarregar();segue(r);return;}
      cxOrigem(d,pv.ok);S.orders=S.orders.concat(pv.ok);S.connLog=S.connLog||{};S.connLog[id]={ts:Date.now(),n:pv.ok.length};save();renderTV();if(ui.view==='pedidos'||ui.view==='gaiolas'||ui.view==='painel')render();
      toast(pv.ok.length+(pv.ok.length===1?' pedido novo':' pedidos novos')+' do '+CX[id].nome+'.'+(pv.prob.length?' Alguns ficaram de fora: importe à mão para ver.':''));cxCarregar();segue(r);return;
    }
    ui.impMap=d;ui.view='pedidos';ui.sub.pedidos='imp';ui.impSrc=id;impAplicar();cxCarregar();
  },function(e){cx.busy='';if(!auto){toast(e.message);render();}cxCarregar();});
}
/* ---------- Envio de estoque e preço para o canal ---------- */
/* Guarda o que o canal já vendeu e ainda não virou pedido aqui, para não oferecer de novo. */
function cxEspera(id,r){
  var l=(r.espera||[]).concat(r.linhas||[]).map(function(x){return {p:String(x.pedido||''),sku:x.sku||'',nome:x.nome||x.produto||'',qtd:Number(x.qtd)||1};});
  S.cxEsp=S.cxEsp||{};S.cxEsp[id]={ts:Date.now(),l:l.slice(0,2000)};
}
function cxEsperando(){
  var k={},l=[];cxConhecidos().forEach(function(x){k[x]=1;});
  Object.keys(S.cxEsp||{}).forEach(function(id){var e=S.cxEsp[id];if(Date.now()-e.ts<DAY)e.l.forEach(function(i){if(!k[i.p])l.push(i);});});
  return l;
}
/* Sem a loja sincronizada o saldo daqui pode estar velho: melhor não mandar nada. */
function cxEnviaSozinho(id){return !!(S.cxEst&&S.cxEst[id]&&nvPronto&&!nvErro&&me&&me.perfil!=='galpao');}
var CX_PESO={nao:0,full:1,ok:2,erro:3};
function cxEnviar(id,auto,ped){
  if(cx.busy)return;
  if(S.sample){if(!auto)toast('Estes são dados de exemplo. Apague os exemplos antes de enviar.');return;}
  var ant=(S.cxEnv||{})[id]||{},env={ts:Date.now(),dia:ant.dia||0,q:ant.q||{},refs:ant.refs||{},st:ant.st||{},erro:''},tudo=!auto||Date.now()-env.dia>DAY,feitos={},qtds={},voltas=0;
  if(!auto){env.refs={};env.st={};env.q={};}
  cx.busy=id;cx.envia={id:id,n:0,de:0};if(!auto)render();
  (ped?Promise.resolve(ped):cxChamar({acao:'pedidos',conector:id,conhecidos:cxConhecidos(),limite:150})).then(function(r){
    if(r.restantes)throw new Error('Há muitos pedidos novos no '+CX[id].nome+'. Busque os pedidos antes de enviar o estoque.');
    if(!ped){cxEspera(id,r);cxCancela(id,r);}
    var itens=IG.linhasEstoque(id).map(function(x){
      var i={sku:x.p.sku,codigos:x.p.vinc||[],qtd:x.q};if((S.cxPre||{})[id]&&x.preco>0)i.preco=x.preco;
      qtds[i.sku]=i.qtd+'|'+(i.preco||'');if((env.refs[i.sku]||[]).length)i.refs=env.refs[i.sku];return i;
    }).filter(function(i){var st=(env.st[i.sku]||[])[0];return tudo||st==='erro'||(env.q[i.sku]!==qtds[i.sku]&&st!=='nao'&&st!=='full');});
    cx.envia.de=itens.length;
    var fila=[],lote=id==='sp'?1000:40;
    for(var k=0;k<itens.length;k+=lote)fila.push({l:itens.slice(k,k+lote),c:0});
    return (function anda(){
      var f=fila.shift();if(!f)return;if(++voltas>400)throw new Error('O envio demorou demais. Tente de novo.');
      cxTela();
      return cxChamar({acao:'estoque',conector:id,itens:f.l,cursor:f.c}).then(function(r){
        (r.feitos||[]).forEach(function(x){
          var a=feitos[x.sku];if(!a){feitos[x.sku]=x;return;}
          if(CX_PESO[x.st]>CX_PESO[a.st])a.st=x.st;if(x.msg&&(a.msg||'').indexOf(x.msg)<0)a.msg=(a.msg?a.msg+' ':'')+x.msg;
          (x.refs||[]).forEach(function(q){if(a.refs.indexOf(q)<0)a.refs.push(q);});
        });
        var falta={};(r.resto||[]).forEach(function(s){falta[s]=1;});
        var re=f.l.filter(function(i){return falta[i.sku];});if(re.length)fila.push({l:re,c:0});
        if(r.prox!=null)fila.unshift({l:f.l.filter(function(i){return !i.refs;}),c:r.prox});
        cx.envia.n=Object.keys(feitos).length;return anda();
      });
    })();
  }).then(function(){if(tudo)env.dia=Date.now();fecha('');},function(e){fecha(e.message);});
  function fecha(erro){
    cx.busy='';cx.envia=null;env.erro=erro;env.ts=Date.now();if(!me||!cx.st[id])return;
    var vivos={};S.products.forEach(function(p){vivos[p.sku]=1;});
    Object.keys(feitos).forEach(function(s){var x=feitos[s];env.st[s]=x.msg?[x.st,String(x.msg).slice(0,200)]:[x.st];env.refs[s]=x.refs||[];if(x.st==='ok')env.q[s]=qtds[s];else delete env.q[s];});
    ['q','refs','st'].forEach(function(k){Object.keys(env[k]).forEach(function(s){if(!vivos[s])delete env[k][s];});});
    S.cxEnv=S.cxEnv||{};S.cxEnv[id]=env;save();
    var n=Object.keys(feitos).filter(function(s){return feitos[s].st==='ok';}).length;
    if(!auto){toast(erro||(n+(n===1?' produto atualizado':' produtos atualizados')+' no '+CX[id].nome+'.'));render();}else cxTela();
  }
}
function cxEnvCard(id){
  var st=cx.st[id];if(!NV||!CX[id]||!CX[id].est||!st||st.status!=='conectado'||me.perfil==='galpao')return '';
  var nome=esc(CX[id].nome),env=(S.cxEnv||{})[id],h='',e=cx.envia&&cx.envia.id===id?cx.envia:null,l=IG.linhasEstoque(id),z=l.filter(function(x){return !x.q;}).length;
  if(env){
    var g={ok:[],erro:[],nao:[],full:[]};Object.keys(env.st).sort().forEach(function(s){if(g[env.st[s][0]])g[env.st[s][0]].push(s);});
    var nomeDe=function(s){var p=prodBySku(s);return '<li><b>'+esc(p?p.nome:s)+'</b> <span class="mono">'+esc(s)+'</span>'+(env.st[s][1]?'<br>'+esc(env.st[s][1]):'')+'</li>';};
    var det=function(k,um,varios){return g[k].length?'<details class="ajuda"><summary>'+g[k].length+' '+(g[k].length===1?um:varios)+'</summary><ul>'+g[k].slice(0,100).map(nomeDe).join('')+(g[k].length>100?'<li>e mais '+(g[k].length-100)+'</li>':'')+'</ul></details>':'';};
    h+='<p class="hint">Último envio: '+fmtTs(env.ts)+' às '+hhmm(env.ts)+'. '+g.ok.length+(g.ok.length===1?' produto em dia':' produtos em dia')+' no canal.</p>'+(env.erro?'<p class="hint err-t">'+esc(env.erro)+'</p>':'')
     +det('erro','produto não atualizou','produtos não atualizaram')+det('nao','produto sem anúncio com esse SKU','produtos sem anúncio com esse SKU')+det('full','produto no Full: o canal cuida do estoque','produtos no Full: o canal cuida do estoque');
  }
  if(ui.confirm==='cxe:'+id&&!cx.busy)h+='<div class="alert"><b>Trocar o estoque no '+nome+'?</b> '+l.length+(l.length===1?' produto passa':' produtos passam')+' a ter lá o número do Skannio.'+(z?' '+z+(z===1?' vai com zero e para':' vão com zero e param')+' de vender.':'')+'<div class="acts"><button class="btn pri" data-act="cx-env-do" data-id="'+id+'">Enviar agora</button><button class="btn" data-act="cx-env-x">Cancelar</button></div></div>';
  else h+='<div class="acts"><button class="btn pri" data-act="cx-env" data-id="'+id+'"'+(cx.busy?' disabled':'')+'>'+(e?(e.de?'Enviando '+e.n+' de '+e.de:'Conferindo os pedidos'):'Enviar para o canal')+'</button></div>';
  h+='<label class="interest"><input type="checkbox" data-cxpre="'+id+'"'+((S.cxPre||{})[id]?' checked':'')+'> Enviar também o preço, só dos produtos com preço próprio para este canal</label>';
  /* O automático só aparece depois que a pessoa viu um envio dar certo. */
  if(env&&env.dia)h+='<label class="interest"><input type="checkbox" data-cxest="'+id+'"'+((S.cxEst||{})[id]?' checked':'')+'> Enviar sozinho o que mudar, a cada 15 min neste aparelho</label>';
  return '<div class="cxenv">'+h+'</div>';
}
/* ---------- Rastreio de volta para a loja virtual ---------- */
/* O campo org guarda de qual loja e de qual pedido de lá o pacote veio. O servidor confere os dois antes de gravar. */
function cxOrigem(d,l){if(d.api&&CX[d.src]&&CX[d.src].ras)l.forEach(function(o){if(d.refs[o.id])o.org=d.src+'|'+d.refs[o.id];});}
/* Só o que já passou pela conferência: o comprador é avisado de que o pedido foi enviado. */
function cxRasLista(id){
  var t0=Date.now()-20*DAY,l=S.orders.filter(function(o){return o.etapa===2;});
  S.history.forEach(function(h){if(h.closedAt>=t0)l=l.concat(h.orders);});
  return l.filter(function(o){return !o.canc&&o.rastreio&&o.org&&o.org.indexOf(id+'|')===0;});
}
function cxRasDe(id,o){var x=((S.cxRas||{})[id]||{st:{}}).st[o.id];return x&&x[1]===o.rastreio?x:null;}
function cxRasFila(id,auto){return cxRasLista(id).filter(function(o){var x=cxRasDe(id,o);return !x||(x[0]!=='ok'&&!(auto&&x[3]>=4));});}
function cxRasSozinho(id){return !!(S.cxRasAuto&&S.cxRasAuto[id]&&nvPronto&&!nvErro&&me&&me.perfil!=='galpao');}
function cxRasSelo(o){
  var id=String(o.org||'').split('|')[0],x=o.rastreio&&CX[id]&&cxRasDe(id,o);if(!x)return '';
  return ' <span class="hint'+(x[0]==='ok'?'':' err-t')+'">'+(x[0]==='ok'?'Enviado à loja':'A loja não recebeu')+'</span>';
}
function cxRastreio(id,auto){
  if(cx.busy)return;
  if(S.sample){if(!auto)toast('Estes são dados de exemplo. Apague os exemplos antes de enviar.');return;}
  var fila=cxRasFila(id,auto).map(function(o){return {pedido:o.id,ref:o.org.slice(id.length+1),codigo:o.rastreio};}),de=fila.length,st={},voltas=0,certos=0;
  if(!de)return;
  cx.busy=id;cx.ras={id:id,n:0,de:de};if(!auto)render();
  (function anda(){
    if(!fila.length)return Promise.resolve();if(++voltas>100)throw new Error('O envio demorou demais. Tente de novo.');
    var l=fila.splice(0,15);cxTela();
    return cxChamar({acao:'rastreio',conector:id,itens:l}).then(function(r){
      var por={},foi=0;l.forEach(function(i){por[i.pedido]=i;});
      (r.feitos||[]).forEach(function(x){var i=por[x.pedido];if(!i)return;delete por[x.pedido];foi++;if(x.st==='ok')certos++;st[x.pedido]=[x.st==='ok'?'ok':'erro',i.codigo,String(x.msg||'').slice(0,200)];});
      cx.ras.n+=foi;var falta=l.filter(function(i){return por[i.pedido];});
      /* Se a loja parou no meio, não insiste nesta vez. */
      if(falta.length&&(!foi||!(r.resto||[]).length))throw new Error('A loja parou de responder. Faltam '+(falta.length+fila.length)+' para enviar.');
      fila=falta.concat(fila);return anda();
    });
  })().then(function(){fecha('');},function(e){fecha(e.message);});
  function fecha(erro){
    cx.busy='';cx.ras=null;if(!me||!cx.st[id])return;
    var ant=(S.cxRas||{})[id]||{st:{}},novo={ts:Date.now(),erro:erro,foi:ant.foi||certos>0,st:{}};
    cxRasLista(id).forEach(function(o){var a=ant.st[o.id],x=st[o.id];if(x){if(x[0]!=='ok')x[3]=(a&&a[1]===x[1]?a[3]||0:0)+1;novo.st[o.id]=x;}else if(a)novo.st[o.id]=a;});
    S.cxRas=S.cxRas||{};S.cxRas[id]=novo;save();
    if(!auto){toast(certos?certos+(certos===1?' rastreio enviado':' rastreios enviados')+' ao '+CX[id].nome+'.':erro||'Nenhum rastreio foi aceito. Veja o motivo de cada pedido.');render();}else cxTela();
  }
}
function cxRasCard(id){
  var d=CX[id],st=cx.st[id];if(!NV||!d||!d.ras||!st||st.status!=='conectado'||me.perfil==='galpao')return '';
  var env=(S.cxRas||{})[id],l=cxRasLista(id),f=cxRasFila(id),e=cx.ras&&cx.ras.id===id?cx.ras:null,ok=l.length-f.length,ruins=f.filter(function(o){return cxRasDe(id,o);}),nome=esc(d.nome),
    sem=S.orders.filter(function(o){return !o.canc&&o.etapa===2&&!o.rastreio&&o.org&&o.org.indexOf(id+'|')===0;}).length;
  var h='<h2 class="ct">Rastreio para a loja</h2><p>Devolve o código de rastreio aos pedidos que vieram do '+nome+', marca cada um como '+d.ras+' e pede para a loja avisar o comprador. Entram só os pedidos já conferidos.</p>';
  if(env)h+='<p class="hint">Último envio: '+fmtTs(env.ts)+' às '+hhmm(env.ts)+'. '+ok+(ok===1?' pedido em dia':' pedidos em dia')+' na loja.</p>'+(env.erro?'<p class="hint err-t">'+esc(env.erro)+'</p>':'');
  if(ruins.length)h+='<details class="ajuda" open><summary>'+ruins.length+(ruins.length===1?' pedido não foi aceito':' pedidos não foram aceitos')+'</summary><ul>'+ruins.slice(0,100).map(function(o){return '<li><b>Pedido '+esc(o.id)+'</b> <span class="mono">'+esc(o.rastreio)+'</span><br>'+esc(cxRasDe(id,o)[2])+'</li>';}).join('')+(ruins.length>100?'<li>e mais '+(ruins.length-100)+'</li>':'')+'</ul></details>';
  if(sem)h+='<p class="hint">'+sem+(sem===1?' pedido conferido ainda está':' pedidos conferidos ainda estão')+' sem código. <button class="lk" data-act="nav" data-v="pedidos">Preencher em Pedidos</button></p>';
  if(ui.confirm==='cxr:'+id&&!cx.busy)h+='<div class="alert"><b>Enviar '+f.length+(f.length===1?' rastreio':' rastreios')+' ao '+nome+'?</b> '+(f.length===1?'O comprador é avisado':'Os compradores são avisados')+' e isso não dá para desfazer.<div class="acts"><button class="btn pri" data-act="cx-ras-do" data-id="'+id+'">Enviar agora</button><button class="btn" data-act="cx-env-x">Cancelar</button></div></div>';
  else if(f.length||e)h+='<div class="acts"><button class="btn pri" data-act="cx-ras" data-id="'+id+'"'+(cx.busy?' disabled':'')+'>'+(e?'Enviando '+e.n+' de '+e.de:'Enviar '+f.length+(f.length===1?' rastreio':' rastreios'))+'</button></div>';
  else h+='<p class="hint">Nenhum rastreio esperando envio.</p>';
  /* Como no estoque, o automático só aparece depois de um envio que deu certo. */
  if(env&&env.foi)h+='<label class="interest"><input type="checkbox" data-cxras="'+id+'"'+((S.cxRasAuto||{})[id]?' checked':'')+'> Enviar sozinho os próximos, a cada 15 min neste aparelho</label>';
  return '<section class="card cxras">'+h+'</section>';
}
function cxCard(id,proprio){
  var d=CX[id];if(!d)return '';
  var tit='<div class="top"><b>Conexão direta</b>';
  if(!NV)return '<div class="cxbox">'+tit+'</div><p class="hint">Liga a sua conta '+esc(d.nome)+' ao Skannio e os pedidos entram sozinhos. Precisa da conta da loja no Skannio.</p><button class="btn sm" data-act="sub" data-view="int" data-id="n">Criar a conta da loja</button></div>';
  if(!cx.carregado){cxCarregar();return '<div class="cxbox">'+tit+'</div><p class="hint">Carregando…</p></div>';}
  var st=cx.st[id]||{status:'pendente'},adm=me&&me.perfil==='admin',op=st.opcoes||{},con=st.status==='conectado';
  var facil=d.oauth&&cx.app&&cx.app[id]&&!op.proprio;
  var ed=adm&&d.campos.length&&(ui.cxEd===id||(!facil&&!st.tem_chaves&&(proprio||!d.oauth)&&ui.cxEd!=='-'+id));
  var chip=con?'<span class="stp on">Conectado'+(st.conta?': '+esc(st.conta):'')+'</span>':st.status==='erro'?'<span class="stp err">Com erro</span>':'<span class="stp">Não conectado</span>';
  var h='<div class="cxbox">'+tit+chip+'</div>';
  if(st.status==='erro'&&st.erro)h+='<p class="hint err-t">'+esc(st.erro)+'</p>';
  if(st.ultima_sync)h+='<p class="hint">Última busca: '+fmtTs(Date.parse(st.ultima_sync))+' às '+hhmm(Date.parse(st.ultima_sync))+'.</p>';
  var sair=ui.confirm==='cx:'+id?'<button class="btn sm bad" data-act="cx-desc-do" data-id="'+id+'">Desconectar mesmo</button>':'<button class="btn sm" data-act="cx-desc" data-id="'+id+'">Desconectar</button>';
  if(ed){
    h+='<p class="hint">'+esc(d.ajuda)+'</p>'+(d.oauth?'<div class="cxcbw"><span class="hint">Link de retorno</span><code class="mono cxcb">'+esc(CX_CB)+'</code><button class="btn sm" data-act="cx-cb">Copiar link</button></div>':'')
     +d.campos.map(function(f){return '<label class="field"><span>'+f[1]+'</span><input type="'+(f[0]==='url'?'url':'password')+'" autocomplete="off" data-cx="'+id+'" data-k="'+f[0]+'" placeholder="'+(st.tem_chaves&&!d.oauth?'Salvo. Deixe em branco para manter':'')+'"></label>';}).join('')
     +'<div class="acts"><button class="btn sm pri" data-act="cx-salvar" data-id="'+id+'"'+(cx.busy?' disabled':'')+'>'+(d.oauth?'Salvar':'Salvar e testar')+'</button>'+(st.tem_chaves||facil?'<button class="btn sm" data-act="cx-ed-x" data-id="'+id+'">Fechar</button>':'')+'</div>';
  }else if(!con&&!st.tem_chaves&&!adm){
    h+='<p class="hint">Peça ao administrador da loja para conectar.</p>';
  }else if(!con&&d.oauth&&adm){
    h+=(facil?'<p class="hint">Abre a página '+esc(d.nome)+': entre com o login da loja e toque em Autorizar. O Skannio lê os pedidos e só muda estoque, preço'+(d.ras?' e rastreio':'')+' lá se você mandar.</p>':'')
     +'<div class="acts"><button class="btn sm pri" data-act="cx-aut" data-id="'+id+'"'+(cx.busy?' disabled':'')+'>Conectar '+esc(d.nome)+'</button>'
     +(d.campos.length?'<button class="btn sm" data-act="cx-ed" data-id="'+id+'">'+(facil?'Usar aplicativo próprio':'Alterar chaves')+'</button>':'')+(st.tem_chaves?sair:'')+'</div>';
  }
  if(con||(!d.oauth&&st.tem_chaves&&!ed)){
    h+='<div class="acts">'
     +'<button class="btn sm pri" data-act="cx-buscar" data-id="'+id+'"'+(cx.busy?' disabled':'')+'>'+(cx.busy===id?'Buscando…':'Buscar pedidos agora')+'</button>'
     +(adm&&!d.oauth?'<button class="btn sm" data-act="cx-ed" data-id="'+id+'">Alterar chaves</button>':'')
     +(adm?sair:'')
     +'</div>';
    if(con)h+='<label class="interest"><input type="checkbox" data-cxauto="'+id+'"'+(S.cxAuto&&S.cxAuto[id]?' checked':'')+'> Buscar sozinho a cada 15 min neste aparelho</label>';
  }
  if(id==='bling'&&con&&adm)h+='<details><summary class="hint">Opções do Bling</summary><label class="field"><span>Situações a buscar <span class="hint">(IDs, separados por vírgula)</span></span><input data-cxo="situacoes" value="'+esc(op.situacoes||'6,15')+'"></label><label class="field"><span>Lojas do Bling <span class="hint">(uma por linha: id da loja = canal)</span></span><textarea class="csv" style="min-height:70px" data-cxo="lojas" placeholder="203456789=Mercado Livre">'+esc(Object.keys(op.lojas||{}).map(function(k){return k+'='+op.lojas[k];}).join('\n'))+'</textarea></label><button class="btn sm" data-act="cx-op" data-id="bling">Salvar opções</button></details>';
  return h+'</div>';
}
function cxConectar(id){
  var oauth=CX[id].oauth,w=oauth?window.open('about:blank','_blank'):null;
  cx.busy=id;render();
  Promise.resolve().then(function(){cx.carregado=false;return cxInfo();}).then(function(){
    cx.busy='';
    if(!oauth||!(cx.app&&cx.app[id])){if(w&&!w.closed)w.close();ui.cxEd=id;cxCarregar();render();return;}
    return cxAutorizar(id,w);
  }).catch(function(e){cx.busy='';if(w&&!w.closed)w.close();toast(nvErr(e));render();});
}
function cxSalvar(id){
  ui.cxAviso=null;
  var seg={},op={};
  [].forEach.call(document.querySelectorAll('[data-cx="'+id+'"]'),function(i){if(i.value.trim())seg[i.getAttribute('data-k')]=i.value.trim();});
  if(id==='bling'){var si=document.querySelector('[data-cxo=situacoes]'),lj=document.querySelector('[data-cxo=lojas]');op.situacoes=si?si.value.replace(/[^\d,]/g,''):'6,15';op.lojas={};
    if(lj)lj.value.split(/\n/).forEach(function(l){var p=l.split('=');if(p.length>=2&&p[0].trim())op.lojas[p[0].replace(/\D/g,'')]=p.slice(1).join('=').trim();});}
  var st=cx.st[id]||{};if(id==='bling'&&!document.querySelector('[data-cxo=situacoes]'))op=undefined;
  if(!st.tem_chaves&&CX[id].campos.some(function(f){return !seg[f[0]];})){toast('Preencha '+CX[id].campos.map(function(f){return f[1];}).join(' e ')+'.');return;}
  cx.busy=id;render();
  cxChamar({acao:'salvar',conector:id,segredos:seg,opcoes:id==='bling'?op:undefined}).then(function(r){
    cx.busy='';ui.cxEd='-'+id;toast(!CX[id].oauth?CX[id].nome+' conectado.':'Chaves salvas. Agora toque em Conectar com o '+CX[id].nome+'.');cx.carregado=false;cxCarregar();render();
  },function(e){cx.busy='';toast(e.message);cx.carregado=false;cxCarregar();render();});
}
function cxAutorizar(id,w){
  w=w||window.open('about:blank','_blank');
  return cxChamar({acao:'autorizar',conector:id}).then(function(r){
    if(w&&!w.closed)w.location.href=r.url;else window.location.href=r.url;
    toast('Entre com o seu login do '+CX[id].nome+' na janela que abriu e autorize.');cx.carregado=false;cxCarregar();
  },function(e){if(w&&!w.closed)w.close();toast(e.message);});
}
/* Só atualiza a tela sozinho se ninguém estiver digitando nela. */
function cxTela(){var f=document.activeElement;if(ui.view==='int'&&!(f&&$('#view').contains(f)&&f.type!=='checkbox'&&/^(INPUT|TEXTAREA)$/.test(f.tagName)))render();}
function cxInfo(){
  if(cx.app)return Promise.resolve(cx.app);
  return cxChamar({acao:'info'}).then(function(r){cx.app=r.app||{};cxTela();return cx.app;},function(){cx.app={};return cx.app;});
}
window.addEventListener('message',function(e){if(e.data&&e.data.skannio==='conexao'){cx.carregado=false;cxCarregar();if(e.data.info){ui.cxAviso=e.data.info;toast(e.data.info.t+'. '+e.data.info.m);if(ui.view==='int')render();}}});
(function(){
  var q;try{q=new URLSearchParams(location.search);}catch(x){return;}
  if(!q.get('cx'))return;
  var info={ok:q.get('cx')==='ok',t:q.get('cxt')||'',m:q.get('cxm')||''};
  try{history.replaceState(null,'',location.pathname);}catch(x){}
  if(window.opener){try{window.opener.postMessage({skannio:'conexao',info:info},'*');}catch(x){}setTimeout(function(){try{window.close();}catch(x){}},400);}
  ui.cxAviso=info;ui.view='int';ui.sub.int='c';ui.ig=q.get('cxc')||'';
  setTimeout(function(){if(me)toast(info.t+'. '+info.m);},1500);
})();
window.addEventListener('focus',function(){if(ui.view==='int'&&cxPronto()){cx.carregado=false;cxCarregar();}});
/* Um canal por vez: o próximo entra na volta seguinte. */
setInterval(function(){
  if(!me||!cxPronto()||document.hidden||cx.busy)return;
  var ids=Object.keys(CX).filter(function(id){return (S.cxAuto&&S.cxAuto[id])||cxEnviaSozinho(id)||cxRasSozinho(id);});if(!ids.length)return;
  if(!cx.carregado){cxCarregar();return;}
  S.cxUlt=S.cxUlt||{};
  var ra=ids.filter(function(x){return cx.st[x]&&cx.st[x].status==='conectado'&&cxRasSozinho(x)&&Date.now()-(((S.cxRas||{})[x]||{}).ts||0)>=15*60000&&cxRasFila(x,true).length;})[0];
  if(ra){cxRastreio(ra,true);return;}
  ids=ids.filter(function(x){return (S.cxAuto&&S.cxAuto[x])||cxEnviaSozinho(x);});
  var id=ids.filter(function(x){return cx.st[x]&&cx.st[x].status==='conectado'&&Date.now()-(S.cxUlt[x]||0)>=15*60000;}).sort(function(x,y){return (S.cxUlt[x]||0)-(S.cxUlt[y]||0);})[0];
  if(!id)return;S.cxUlt[id]=Date.now();
  if(S.cxAuto&&S.cxAuto[id])cxBuscar(id,true);else cxEnviar(id,true);
},60000);
document.addEventListener('change',function(e){var t=e.target;if(!me||!t.getAttribute)return;var pr=t.getAttribute('data-cxpre'),en=t.getAttribute('data-cxest'),ra=t.getAttribute('data-cxras');
  if(ra){S.cxRasAuto=S.cxRasAuto||{};S.cxRasAuto[ra]=t.checked;save();toast(t.checked?'O rastreio vai sozinho para o '+CX[ra].nome+' enquanto o app estiver aberto.':'Envio automático desligado.');return;}
  if(pr){S.cxPre=S.cxPre||{};S.cxPre[pr]=t.checked;save();return;}
  if(en){S.cxEst=S.cxEst||{};S.cxEst[en]=t.checked;save();toast(t.checked?'O estoque vai sozinho para o '+CX[en].nome+' enquanto o app estiver aberto.':'Envio automático desligado.');return;}
  var k=t.getAttribute('data-cxauto');if(k){S.cxAuto=S.cxAuto||{};S.cxAuto[k]=t.checked;S.cxUlt=S.cxUlt||{};S.cxUlt[k]=t.checked?0:Date.now();save();toast(t.checked?'Vai buscar pedidos do '+CX[k].nome+' a cada 15 min enquanto o app estiver aberto.':'Busca automática desligada.');}});

/* ---------- Central de integrações (js/integracoes.js) ---------- */
var IG=window.SkannioIntegracoes({get S(){return S;},get me(){return me;},get nuvem(){return !!NV;},ui:ui,$:$,esc:esc,fmtTs:fmtTs,vazio:vazio,render:render,allowed:allowed,CX:CX,cx:cx,cxCard:cxCard,cxEnvCard:cxEnvCard,cxRasCard:cxRasCard,cxEsperando:cxEsperando,cxCarregar:cxCarregar,connInfo:connInfo,itens:itens,itemProd:itemProd,ativos:ativos,resumoItens:resumoItens,prodBySku:prodBySku,vincK:vincK,mov:mov,precoDe:precoDe,reservas:reservas,csvDown:csvDown,n2:n2,todayISO:todayISO,SITS:IMP_FORA.slice(1).map(function(x){return x[1];}),save:save,toast:toast});
IG.LISTA.forEach(function(c){if(c.g!=='log'&&!IMP_ORIG[c.id])IMP_ORIG[c.id]=c.canal?{nome:c.nome,canal:c.canal}:{nome:c.nome};});

/* ---------- Gestão comercial (js/gestao.js) ---------- */
var GS=window.SkannioGestao({
  get S(){return S;},get me(){return me;},get nuvem(){return !!NV;},ui:ui,$:$,esc:esc,brl:brl,n2:n2,num:num,pctf:pctf,fmtTs:fmtTs,fmtDT:fmtDT,todayISO:todayISO,startOfDay:startOfDay,rid:rid,
  CANAIS:CANAIS,COLETA:COLETA_PADRAO,CATS_P:CATS_P,CATS_R:CATS_R,head:head,subs:subs,cur:cur,opts:opts,vazio:vazio,noRows:noRows,barsHTML:barsHTML,abrePainel:abrePainel,fechaPainel:fechaPainel,
  prodBySku:prodBySku,prodByCode:prodByCode,precoDe:precoDe,mov:mov,semSaldo:semSaldo,kitSaldos:kitSaldos,reservas:reservas,orderById:orderById,resumoItens:resumoItens,saleCusto:saleCusto,saleTaxa:saleTaxa,salesRange:salesRange,ctRest:ctRest,ctPg:ctPg,ctById:ctById,
  save:save,render:render,toast:toast,allowed:allowed,csvDown:csvDown,readTxt:readTxt,copiar:copiar,zxLoad:zxLoad,nvDel:nvDel,arqDelVenda:function(id){arqDel('vendas',id);},NAV:NAV,ICON:ICON,painelPedido:painelPedido,painelProduto:painelProduto,auditLog:auditLog
});
/* ---------- Início ---------- */
net();
users=loadUsers();
if(sb)sb.auth.onAuthStateChange(function(ev){if(ev==='PASSWORD_RECOVERY'&&!ui.conv)setTimeout(function(){if(NV)nvSai0();ui.lg='nova';showLogin();},0);});
function nvSai0(){clearTimeout(nvT);NV=null;nvLider=false;if(nvSolta){nvSolta();nvSolta=null;}usaModo(false);}
function inicio(){
var nv0=null;try{nv0=JSON.parse(localStorage.getItem(NVK));}catch(e){}
if(sb&&nv0&&nv0.uid){
  NV=nv0;usaModo(true);arqLoad().then(function(){if(NV){if(me&&['hoje','hist','vendas'].indexOf(ui.view)>=0)render();nvLiga();}});
  /* Entra com o que está guardado, mesmo sem internet. O servidor confere a sessão em cada conversa. */
  enterApp(nvEu());return;
}
arqLoad().then(function(){if(me&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||''))render();else if(me&&['hoje','hist','vendas'].indexOf(ui.view)>=0)render();});
var sid=sessGet(),su=sid?users.filter(function(u){return u.id===sid;})[0]:null;
if(su)enterApp(su);else showLogin();
}
inicio();
/* Botão de teste da página de vendas (/planos/): abre direto o cadastro da loja. */
if(location.hash==='#criar'&&sb){history.replaceState(null,'',location.pathname);if(!me){ui.lg='criar';showLogin();}}
/* Link enviado ao cliente novo: #convite=<código>&t=invite|recovery */
(function(){
  var m=/^#convite=([\w-]+)&t=(invite|recovery)$/.exec(location.hash);if(!m||!sb)return;
  history.replaceState(null,'',location.pathname);
  if(NV)nvSai0();ui.conv={h:m[1],t:m[2]};ui.lg='convite';showLogin();
})();
if(LINK_CAD&&sb&&!me)nvEnvia(sb.auth.getSession().then(ok_).then(function(d){
  if(!d.session)return;var m=d.session.user.user_metadata||{};history.replaceState(null,'',location.pathname);
  return nvAbre(d.session.user,m.loja&&m.nome?{loja:m.loja,nome:m.nome,leva:false}:null).then(function(){if(me)toast('E-mail confirmado. Sua loja está pronta.');});
}));
if(LINK_ERRO){history.replaceState(null,'',location.pathname);if(!me){ui.lg='esqueci';showLogin();showErr('#l_err','Este link venceu ou já foi usado. Peça um novo.');}}

/* ---------- App instalável (PWA) ---------- */
if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol)){
  window.addEventListener('load',function(){navigator.serviceWorker.register('sw.js').then(function(reg){
    reg.addEventListener('updatefound',function(){var w=reg.installing;if(!w)return;w.addEventListener('statechange',function(){if(w.state==='installed'&&navigator.serviceWorker.controller)toast('Nova versão do Skannio pronta. Feche e abra o app para usar.');});});
  }).catch(function(){});});
}
})();
