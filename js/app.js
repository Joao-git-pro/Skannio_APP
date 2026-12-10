/* Skannio — app */
(function(){
'use strict';
var KEY='expedicao.web.v1',UKEY='expedicao.users.v1',SKEY='expedicao.sessao.v1';
function $(s){return document.querySelector(s);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function todayISO(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function fmtTs(ts){return new Date(ts).toLocaleDateString('pt-BR');}
function fmtDate(iso){var p=String(iso).split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:iso;}
function fmtTime(ts){return new Date(ts).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});}

/* ---------- Contas e senhas ---------- */
var PERFIS={admin:'Administrador',escritorio:'Escritório',galpao:'Galpão'};
var PERM={admin:['painel','compras','fin','bip','gaiolas','pedidos','etq','fechar','hist','dev','est','vendas','int','users','conta'],escritorio:['painel','compras','bip','pedidos','etq','vendas','conta'],galpao:['bip','gaiolas','dev','est','conta']};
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
function allowed(v){return me&&PERM[me.perfil].indexOf(v)>=0;}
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
var saveFail=0;
function save(){try{localStorage.setItem(KEY,JSON.stringify(S));nvAgendar();if(saveFail){saveFail=0;toast('Dados salvos de novo.');}}catch(e){saveFail++;toast('ERRO AO SALVAR: '+(e&&e.name==='QuotaExceededError'?'o armazenamento do navegador encheu':'o navegador recusou')+'. Baixe um backup agora em Integrações.');}}
var S=load()||seed();
if(LOAD_BAD){S.sample=true;S._corrupt=LOAD_BAD;}
S.interest=S.interest||{};S.history=S.history||[];S.scans=S.scans||[];S.messages=S.messages||[];
if(!S.products){var sd0=seed(),ex0=S.sample!==false;S.products=ex0?sd0.products:[];S.sales=ex0?sd0.sales:[];S.returns=ex0?sd0.returns:[];S.movs=ex0?sd0.movs:[];}
S.sales=S.sales||[];S.returns=S.returns||[];S.movs=S.movs||[];
var ui={eq:'',ef:'new',esel:{},view:'bip',sub:{},res:null,q:'',st:'',histSel:null,confirm:null,userAct:null,tvIdx:0,tvOpen:false,lastClosed:null};
function newDev(){return {motivo:MOTIVOS[0],condicao:'novo',destino:'estoque',canal:'Mercado Livre',pedido:'',codigo:'',sku:'',livre:'',obs:''};}
function freshModels(){ui.eq='';ui.ef='new';ui.esel={};ui.oq='';ui.of='pro';ui.osel={};ui.ent=[];ui.entm={doc:''};ui.entUnknown='';ui.cart=[];ui.cartm={canal:'Loja própria',pedido:''};ui.dev=newDev();ui.devFotos=[];ui.np={};ui.res2=null;ui.fq='';ui.ff='';gFresh();}
freshModels();

function counts(){var t=S.orders.length,i=0,c=0;S.orders.forEach(function(o){if(o.etapa>=1)i++;if(o.etapa===2)c++;});return {t:t,imp:i,conf:c,falta:t-c};}
function groups(){
  var m={},out=[];
  S.orders.forEach(function(o){var g=m[o.coleta];if(!g){g=m[o.coleta]={coleta:o.coleta,canais:{},total:0,imp:0,conf:0,list:[]};out.push(g);}g.canais[o.canal]=1;g.total++;if(o.etapa>=1)g.imp++;if(o.etapa===2)g.conf++;g.list.push(o);});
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
function num(s){var t=String(s==null?'':s).replace(/[R$\s]/g,'');if(!t)return NaN;
  if(t.indexOf(',')>=0)t=t.replace(/\./g,'').replace(',','.');
  else if((t.match(/\./g)||[]).length>1||/^-?\d{1,3}\.\d{3}$/.test(t))t=t.replace(/\./g,'');
  if(!/^-?\d*\.?\d+$/.test(t))return NaN;var v=parseFloat(t);return isNaN(v)?NaN:v;}
function prodBySku(s){return S.products.filter(function(p){return p.sku===s;})[0];}
function prodByName(n){return S.products.filter(function(p){return p.nome===n;})[0];}
function prodByCode(c){c=String(c).trim().toUpperCase();var e=S.products.filter(function(p){return String(p.ean).toUpperCase()===c;});if(e.length)return e[0];return S.products.filter(function(p){return p.sku.toUpperCase()===c;})[0];}
function findOrder(c){c=String(c).trim().toUpperCase();var all=S.orders.slice();S.history.forEach(function(h){all=all.concat(h.orders);});return all.filter(function(o){return o.codigo===c||String(o.id).toUpperCase()===c;})[0];}
function mov(tipo,sku,qtd,ref){S.movs.unshift({ts:Date.now(),tipo:tipo,sku:sku,qtd:qtd,ref:ref||'',op:me?me.nome:''});S.movs=S.movs.slice(0,400);var p=prodBySku(sku);if(p)p.saldo+=qtd;}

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
function toast(msg){var t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true;},2600);}
function copy(text){
  function fb(){var ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy');}catch(e){}document.body.removeChild(ta);toast(ok?'Copiado':'Não foi possível copiar. Selecione o texto e copie.');}
  try{navigator.clipboard.writeText(text).then(function(){toast('Copiado');},fb);}catch(e){fb();}
}

/* ---------- Bipagem ---------- */
function scan(raw,pick){
  var code=String(raw||'').trim().toUpperCase();
  if(!code)return;
  var st=stage(),op=me?me.nome:'',now=Date.now(),res,kind;
  var matches=S.orders.filter(function(o){return o.codigo===code;});
  if(!matches.length)matches=S.orders.filter(function(o){return o.rastreio&&o.rastreio===code;});
  if(!matches.length)matches=S.orders.filter(function(o){return String(o.id).toUpperCase()===code;});
  if(!matches.length){
    var c=detect(code);kind='bad';
    res={tone:'bad',title:'Não encontrado',big:'Esse pacote não está nos pedidos de hoje',lines:[c?'O código tem o formato de '+c+'.':'O código não tem formato de nenhum canal.','Separe o pacote e avise o responsável.']};
    if(ELX[normC(code)])res.lines.unshift('Existe uma etiqueta importada com esse código, mas o pedido não está na lista de hoje.');
  }else{
    var cands=matches.filter(function(o){return o.etapa===st-1;}),target=pick?cands.filter(function(o){return o.id===pick;})[0]:cands[0];
    if(!pick&&cands.length>1){
      res={tone:'warn',title:'Código repetido',big:'Qual pedido é este pacote?',lines:['O código '+code+' está em '+cands.length+' pedidos nesta etapa. Escolha pelo produto:'],choices:cands.map(function(o){return {id:o.id,code:code,t:o.id+' — '+o.produto+' ('+o.coleta+')'};})};
      S.scans.unshift({ts:now,code:code,res:'warn',stage:st,op:op,pedido:''});S.scans=S.scans.slice(0,60);auditLog(code,'escolher',st,'');
      ui.res=res;save();beep('warn');flash('warn');updateBip();return;
    }
    if(target){
      S.lastScan={id:target.id,antes:target.etapa,depois:st,t1:target.t1,t2:target.t2};
      target.etapa=st;if(st===1){target.t1=now;}else{target.t2=now;}
      var idx=matches.indexOf(target)+1;kind='ok';
      res=st===1
        ?{tone:'ok',title:'Impresso',big:'Pode seguir para o galpão',lines:['Pedido '+target.id+': '+target.produto,target.canal+', vai para a gaiola '+target.coleta+'.']}
        :{tone:'ok',title:'Conferido',big:'Gaiola '+target.coleta,lines:['Pedido '+target.id+': '+target.produto,'Canal '+target.canal+'.']};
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
  if(kind==='ok')res.undo=true;
  if(kind==='ok'&&st===2&&target&&S.autoPrint&&S.autoPrint.conf)confFila(target.id);
  ui.res=res;save();beep(kind);flash(kind);updateBip();renderTV();
}
function statsHTML(){
  var c=counts();
  if(!c.t)return '<div class="day"><p class="big">Nenhum pedido hoje.</p><p class="hint">Importe a planilha do dia em Pedidos.</p></div>';
  return '<div class="day"><p class="big"><b>'+c.conf+'</b>de '+c.t+' conferidos</p>'+meter(S.orders)
   +'<dl class="leg"><div><dt><i class="sw e2"></i>Conferidos</dt><dd>'+c.conf+'</dd></div><div><dt><i class="sw e1"></i>Só impressos</dt><dd>'+(c.imp-c.conf)+'</dd></div><div><dt><i class="sw"></i>Pendentes</dt><dd>'+(c.t-c.imp)+'</dd></div></dl></div>';
}
function recentHTML(){
  if(!S.scans.length)return '<li><span></span><span class="hint">Nenhuma bipagem ainda.</span><span></span></li>';
  var lbl={ok:'Ok',warn:'Alerta',bad:'Erro'};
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
  el.className='res '+r.tone;
  el.innerHTML=rmHTML(r.tone)+'<div class="t">'+esc(r.title)+'</div><div class="big">'+esc(r.big)+'</div>'+r.lines.map(function(l){return '<div>'+esc(l)+'</div>';}).join('')
   +(r.choices?'<div class="acts choices">'+r.choices.map(function(c){return '<button class="btn" data-act="scan-pick" data-id="'+esc(c.id)+'" data-code="'+esc(c.code)+'">'+esc(c.t)+'</button>';}).join('')+'</div>':'')
   +(r.undo&&S.lastScan?'<div class="acts"><button class="btn sm" data-act="scan-undo">Desfazer este bipe</button></div>':'');
}
function updateBip(){var s=$('#stats');if(!s)return;s.innerHTML=statsHTML();$('#recent').innerHTML=recentHTML();renderRes();}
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
  if(!full)return '<svg class="astro" viewBox="44 2 152 142" role="img" aria-label="Mascote astronauta" xmlns="http://www.w3.org/2000/svg">'+helmet+'</svg>';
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
var NAV=[['Gestão',[['painel','Painel'],['compras','Compras'],['fin','Financeiro']]],['Expedição',[['bip','Bipagem'],['gaiolas','Gaiolas'],['pedidos','Pedidos'],['etq','Etiquetas'],['fechar','Fechamento'],['hist','Histórico']]],['Pós-venda',[['dev','Devoluções']]],['Estoque e vendas',[['est','Estoque'],['vendas','Vendas']]],['Sistema',[['int','Integrações'],['users','Usuários']]]];
function head(t,d,right){return '<div class="ph"><h1 class="disp">'+t+'</h1>'+(right||'')+'</div>';}
function subs(view,items){
  var cur=ui.sub[view]||items[0][0];
  return '<div class="subtabs" role="tablist">'+items.map(function(i){return '<button role="tab" aria-selected="'+(cur===i[0])+'" data-act="sub" data-view="'+view+'" data-id="'+i[0]+'">'+i[1]+'</button>';}).join('')+'</div>';
}
function cur(view,def){return ui.sub[view]||def;}

function viewBip(){
  var st=stage(),locked=me.perfil!=='admin';
  var seg='<div class="seg" role="group" aria-label="Etapa da expedição">'
   +'<button data-act="stage" data-v="1" class="'+(st===1?'on':'')+'" aria-pressed="'+(st===1)+'"'+(locked&&st!==1?' disabled':'')+'><b>Etapa 1</b><span>Impressão no escritório</span></button>'
   +'<button data-act="stage" data-v="2" class="'+(st===2?'on':'')+'" aria-pressed="'+(st===2)+'"'+(locked&&st!==2?' disabled':'')+'><b>Etapa 2</b><span>Conferência no galpão</span></button></div>';
  return head('Bipagem')
   +'<div class="bip"><div class="col"><section class="card lbl"><div class="cell">'+seg
   +(locked?'<p class="hint">Seu perfil bipa só a etapa '+st+'.</p>':'')
   +'<form id="scanForm" autocomplete="off" class="scan"><label class="field"><span>Código do pacote</span><input id="scanIn" data-scan type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Bipe a etiqueta"></label></form></div>'
   +'<div id="res" class="res idle" aria-live="assertive"></div></section>'
   +'<p class="hint" style="margin-top:6px">Pode bipar direto: o campo pega o foco sozinho. Esc sai do Painel de TV.</p><div class="try">Testar sem leitor: <button class="btn sm" data-act="sim-next">Próximo pedido</button><button class="btn sm" data-act="sim-bad">Código errado</button></div></div>'
   +'<aside class="card"><div id="stats"></div><h3 class="sub" style="margin-top:8px">Últimas bipagens</h3><ol class="recent" id="recent"></ol></aside></div>';
}
function viewGaiolas(){
  var s=cur('gaiolas','g'),gs=groups(),body;
  if(s==='g'){
    body=gs.length?'<div class="grid">'+gs.map(function(g){
      var pend=g.list.filter(function(o){return o.etapa<2;});
      return '<article class="card"><div><h3 class="disp">'+esc(g.coleta)+'</h3><p class="canais">'+Object.keys(g.canais).map(esc).join(', ')+'</p></div>'
       +'<p class="cnt"><b>'+g.conf+'</b>de '+g.total+'</p>'+meter(g.list)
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
  return head('Gaiolas','Uma gaiola por marketplace ou coleta, com a contagem em tempo real.',me&&me.perfil==='admin'?'<label class="apsw" title="Na coleta, tira do estoque os produtos do pedido. Pedido já lançado como venda não baixa de novo."><input type="checkbox" data-colbaixa'+(S.colBaixa?' checked':'')+'> Baixar estoque na coleta</label>':'')+subs('gaiolas',[['g','Gaiolas'],['sep','Separação'],['r','Recados da TV']])+body;
}
function stLabel(e){return e===2?'Conferido':e===1?'Impresso':'Pendente';}
function rowsHTML(){
  var q=ui.q.trim().toLowerCase();
  var list=S.orders.filter(function(o){return (!ui.st||String(o.etapa)===ui.st)&&(!q||(o.id+' '+o.codigo+' '+o.produto+' '+o.canal+' '+o.coleta+' '+(o.rastreio||'')).toLowerCase().indexOf(q)>=0);});
  var total=list.length;list=list.slice(0,150);
  var html=list.map(function(o){return '<tr><td class="m">'+esc(o.id)+'</td><td>'+esc(o.canal)+'</td><td>'+esc(o.produto)+(oQtd(o)>1?' <b>×'+oQtd(o)+'</b>':'')+'</td><td class="m">'+esc(o.codigo)+'</td><td>'+esc(o.coleta)+'</td><td>'+rastCell(o)+'</td><td><span class="st s'+o.etapa+'">'+(o.saida?'Coletado':stLabel(o.etapa))+'</span>'+oSepTag(o)+(me&&me.perfil==='admin'&&o.etapa>0?' <button class="btn sm" data-act="ped-back" data-id="'+esc(o.id)+'" title="Desfaz o último bipe deste pedido">Voltar etapa</button>':'')+(me&&me.perfil==='admin'&&o.etapa<2&&!o.saida?(ui.confirm==='pc:'+o.id?' <button class="btn sm bad" data-act="ped-cancel-do" data-id="'+esc(o.id)+'">Cancelar mesmo</button>':' <button class="btn sm" data-act="ped-cancel" data-id="'+esc(o.id)+'">Cancelar pedido</button>'):'')+'</td></tr>';}).join('');
  return {html:html||'<tr><td colspan="7" class="empty">Nenhum pedido encontrado.</td></tr>',total:total};
}
var MODELO='pedido;canal;produto;codigo;coleta;qtd;rastreio\nP9001;Shopee;Vaso de cerâmica 25 cm;BR123456789012;Shopee Xpress;1;\nP9002;Mercado Livre;Quadro decorativo 40x60;41234567890;ML Flex;2;\nP9003;Amazon;Manta de tricô cinza;TBA123456789012;Amazon DBA;1;BR987654321BR';
function viewPedidos(){
  var s=cur('pedidos','l'),body;
  if(s==='l'){
    var r=rowsHTML();
    body='<div class="tools"><input id="q" type="search" placeholder="Buscar por pedido, código, produto ou gaiola" value="'+esc(ui.q)+'" aria-label="Buscar pedidos"><select id="stf" aria-label="Filtrar por status"><option value="">Todos os status</option><option value="0"'+(ui.st==='0'?' selected':'')+'>Pendente</option><option value="1"'+(ui.st==='1'?' selected':'')+'>Impresso</option><option value="2"'+(ui.st==='2'?' selected':'')+'>Conferido</option></select></div>'
     +'<p class="hint" id="cnt" style="margin-bottom:8px">'+r.total+' pedidos'+(r.total>150?' (mostrando 150)':'')+'</p>'
     +'<div class="tbl-wrap"><table><thead><tr><th>Pedido</th><th>Canal</th><th>Produto</th><th>Código</th><th>Gaiola</th><th>Rastreio</th><th>Status</th></tr></thead><tbody id="tbody">'+r.html+'</tbody></table></div>';
  }else{
    body='<div class="card formcard"><h3 class="disp">Importar de planilha</h3>'
     +'<label class="field" style="max-width:360px"><span>De onde vem a planilha</span><select id="impSrc">'+opts(Object.keys(IMP_ORIG).map(function(k){return [k,IMP_ORIG[k].nome];}),ui.impSrc||'csv')+'</select></label>'
     +'<p class="hint">Carregue a planilha exportada do seu ERP ou marketplace (Excel .xlsx ou CSV), ou cole as linhas. Se a planilha tiver cabeçalho, o app reconhece as colunas sozinho. Sem cabeçalho, use a ordem pedido, canal, produto, código, coleta, quantidade e rastreio.</p>'
     +'<textarea class="csv" id="csv" aria-label="Pedidos em CSV" placeholder="pedido;canal;produto;codigo;coleta">'+esc(ui.impText||'')+'</textarea>'
     +'<div class="acts"><button class="btn pri" data-act="imp-do">Conferir antes de importar</button><button class="btn" data-act="imp-model">Usar modelo</button><label class="btn" for="csvFile" style="cursor:pointer">Carregar arquivo (.xlsx ou .csv)</label><input id="csvFile" type="file" accept=".csv,.txt,.tsv,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></div></div>'+impMapHTML()+impPrevHTML()+impUndoHTML();
  }
  return head('Pedidos do dia','Cada linha é um pacote. O app só aceita bipar o que está nesta lista.')+subs('pedidos',[['l','Lista'],['imp','Importar']])+body;
}
function parseCSV(t){
  var lines=t.split(/\r?\n/).map(function(l){return l.trim();}).filter(Boolean);
  if(!lines.length)return {err:'Cole ao menos uma linha de pedido.'};
  var sep=lines[0].indexOf(';')>=0?';':',';
  if(/pedido/i.test(lines[0]))lines.shift();
  var ok=[],skip=0,have={};S.orders.forEach(function(o){have[o.id]=1;});
  lines.forEach(function(l){
    var p=l.split(sep).map(function(s){return s.trim();});
    var code=(p[3]||'').toUpperCase();
    if(!p[0]||!code||have[p[0]]){skip++;return;}
    var canal=p[1]||detect(code)||'Outro';
    ok.push({id:p[0],canal:canal,produto:p[2]||'Sem descrição',codigo:code,coleta:p[4]||COLETA_PADRAO[canal]||canal,etapa:0,t1:0,t2:0});
    have[p[0]]=1;
  });
  return {ok:ok,skip:skip};
}
function groupByColeta(orders){var m={},keys=[];orders.forEach(function(o){if(!m[o.coleta]){m[o.coleta]=[];keys.push(o.coleta);}m[o.coleta].push(o);});return {m:m,keys:keys};}
function romaneioHTML(date,orders,live){
  if(!orders.length)return vazio('Nenhum pacote conferido ainda. O romaneio aparece aqui conforme você bipa na etapa 2.');
  var g=groupByColeta(orders);
  return g.keys.map(function(k){
    return '<article class="rom"><header><h4>'+esc(k)+'</h4><span>'+g.m[k].length+' pacotes em '+fmtDate(date)+'</span></header>'
     +'<div class="tbl-wrap"><table><thead><tr><th>Pedido</th><th>Código</th><th>Produto</th><th>Canal</th><th>Rastreio</th></tr></thead><tbody>'
     +g.m[k].map(function(o){return '<tr><td class="m">'+esc(o.id)+'</td><td class="m">'+esc(o.codigo)+'</td><td>'+esc(o.produto)+(oQtd(o)>1?' ×'+oQtd(o):'')+'</td><td>'+esc(o.canal)+'</td><td class="m">'+esc(o.rastreio||'—')+'</td></tr>';}).join('')
     +'</tbody></table></div>'+colInfo(g.m[k])+(live?colBtn(k,g.m[k]):'')+'<div class="sign"><span>Motorista</span><span>Assinatura</span><span>Hora da coleta</span></div></article>';
  }).join('');
}
function romaneioText(date,orders){
  var g=groupByColeta(orders),out=['Romaneio de '+fmtDate(date)];
  g.keys.forEach(function(k){out.push('');out.push(k+' ('+g.m[k].length+' pacotes)');g.m[k].forEach(function(o){out.push(o.id+'\t'+o.codigo+'\t'+o.produto+(oQtd(o)>1?' x'+oQtd(o):'')+(o.rastreio?'\tRastreio '+o.rastreio:''));});});
  return out.join('\n');
}
function viewFechar(){
  var s=cur('fechar','r'),c=counts(),done=S.orders.filter(function(o){return o.etapa===2;}),body;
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
    body='<div class="acts" style="margin-bottom:14px"><button class="btn pri" data-act="rom-print" data-key="today"'+(done.length?'':' disabled')+'>Imprimir romaneio</button><button class="btn" data-act="copy-rom" data-key="today"'+(done.length?'':' disabled')+'>Copiar romaneio</button></div>'+romaneioHTML(todayISO(),done,true);
  }
  return head('Fechamento do dia','Gera o romaneio por coleta para o motorista assinar e arquiva o dia no histórico.')+subs('fechar',[['r','Resumo'],['rom','Romaneio de hoje']])+body;
}
function viewHist(){
  var q=ui.q.trim().toLowerCase();
  var list=S.history.map(function(h){return '<div class="h'+(ui.histSel===h.id?' sel':'')+'"><span><b>'+fmtDate(h.date)+'</b><span class="d">'+h.orders.length+' pacotes'+(h.pendentes?', '+h.pendentes+' ficaram pendentes':'')+(h.orders.filter(function(o){return o.saida;}).length?', '+h.orders.filter(function(o){return o.saida;}).length+' coletados':'')+(h.autoLog&&h.autoLog.length?', '+h.autoLog.filter(function(x){return x.st==='ok';}).length+(h.autoLog.filter(function(x){return x.st==='ok';}).length===1?' impressão automática':' impressões automáticas'):'')+'. Fechado às '+fmtTime(h.closedAt).slice(0,5)+'.</span></span><button class="btn sm" data-act="hist-view" data-id="'+h.id+'">Ver romaneio</button></div>';}).join('');
  var found='';
  if(q){
    var hits=[];S.history.forEach(function(h){h.orders.forEach(function(o){if((o.id+' '+o.codigo).toLowerCase().indexOf(q)>=0)hits.push({h:h,o:o});});});
    found='<h3 class="sec">'+hits.length+(hits.length===1?' resultado':' resultados')+'</h3>'+(hits.length?'<div class="tbl-wrap"><table><thead><tr><th>Dia</th><th>Pedido</th><th>Código</th><th>Gaiola</th><th>Conferido às</th></tr></thead><tbody>'+hits.slice(0,100).map(function(x){return '<tr><td>'+fmtDate(x.h.date)+'</td><td class="m">'+esc(x.o.id)+'</td><td class="m">'+esc(x.o.codigo)+'</td><td>'+esc(x.o.coleta)+'</td><td class="m">'+(x.o.t2?fmtTime(x.o.t2):'')+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="empty">Nada encontrado nos dias fechados.</p>');
  }
  var sel=ui.histSel?S.history.filter(function(h){return h.id===ui.histSel;})[0]:null;
  return head('Histórico','',(S.audit&&S.audit.length?'<button class="btn" data-act="audit-csv">Exportar log de bipagens ('+S.audit.length+')</button>':''))
   +'<div class="tools"><input id="hq" type="search" placeholder="Buscar pedido ou código nos dias fechados" value="'+esc(ui.q)+'" aria-label="Buscar no histórico"></div>'
   +'<div class="hist">'+(list||vazio('Nenhum dia fechado ainda. Feche o dia na aba Fechamento para criar o primeiro registro.'))+'</div>'
   +found
   +(sel?'<h3 class="sec">Romaneio de '+fmtDate(sel.date)+'</h3><div class="acts" style="margin-bottom:12px"><button class="btn pri" data-act="rom-print" data-key="'+sel.id+'">Imprimir romaneio</button><button class="btn" data-act="copy-rom" data-key="'+sel.id+'">Copiar romaneio</button></div>'+romaneioHTML(sel.date,sel.orders):'');
}
var CONN=[
  {g:'Entrada de pedidos',id:'csv',nome:'Planilha CSV / Excel',st:'Ativo',on:true,d:'Cole as linhas ou carregue um arquivo. Funciona com qualquer ERP que exporte planilha.'},
  {g:'ERPs',id:'bling',nome:'Bling',st:'v1.0',d:'API oficial com autorização OAuth: o lojista autoriza uma vez e a chave fica no servidor.'},
  {g:'ERPs',id:'tiny',nome:'Tiny / Olist',st:'v1.1',d:'Segundo ERP mais pedido nas conversas com lojistas. A confirmar nas entrevistas.'},
  {g:'ERPs',id:'omie',nome:'Omie',st:'Avaliar',d:'Importação por planilha hoje. Integração direta depende da demanda.'},
  {g:'Marketplaces e lojas',id:'ml',nome:'Mercado Livre',st:'v2.0',det:true,d:'Hoje o canal é reconhecido pelo código. A API direta exige credenciamento como parceiro.'},
  {g:'Marketplaces e lojas',id:'sp',nome:'Shopee',st:'v2.0',det:true,d:'Hoje o canal é reconhecido pelo código. A API direta exige credenciamento como parceiro.'},
  {g:'Marketplaces e lojas',id:'am',nome:'Amazon',st:'v2.0',det:true,d:'Hoje o canal é reconhecido pelo código. Integração direta depois do credenciamento.'},
  {g:'Marketplaces e lojas',id:'mg',nome:'Magalu',st:'Avaliar',d:'Entra por planilha. Integração direta conforme a demanda.'},
  {g:'Marketplaces e lojas',id:'tt',nome:'TikTok Shop',st:'Avaliar',d:'Entra por planilha. Integração direta conforme a demanda.'},
  {g:'Marketplaces e lojas',id:'sh',nome:'Shein',st:'Avaliar',d:'Entra por planilha. Integração direta conforme a demanda.'},
  {g:'Marketplaces e lojas',id:'nv',nome:'Nuvemshop (loja própria)',st:'Avaliar',d:'Entra por planilha ou rastreio dos Correios. Integração direta conforme a demanda.'}
];
function viewInt(){
  var s=cur('int','c'),body='';
  if(s==='n')body=nvView();
  else if(s==='c'){
    body=(ui.cxAviso?'<div class="alert'+(ui.cxAviso.ok?' ok':'')+'"><b>'+esc(ui.cxAviso.t)+'.</b> '+esc(ui.cxAviso.m)+'</div>':'')+'<div class="note"><b>Situação desta versão.</b> Todo sistema que exporta planilha já funciona: escolha a origem, carregue o CSV e o app reconhece as colunas. Bling, Tiny e Mercado Livre também conectam direto por API: o app busca os pedidos sozinho, e as chaves ficam guardadas na nuvem, nunca neste aparelho. Nos outros, marque "Quero a conexão direta" para orientar o que vem depois.</div>';
    ['Entrada de pedidos','ERPs','Marketplaces e lojas'].forEach(function(gn){
      body+='<h3 class="sub sec">'+gn+'</h3><div class="grid">'+CONN.filter(function(c){return c.g===gn;}).map(function(c){
        return '<article class="card cn"><div class="top"><h3 class="disp">'+esc(c.nome)+'</h3><span class="stp on">Planilha: ativo</span></div>'
         +(c.on?'<p>'+esc(c.d)+'</p>':'<p>Exporte os pedidos do '+esc(c.nome)+' em Excel (.xlsx) ou CSV e carregue aqui. O app reconhece as colunas'+(c.g==='Marketplaces e lojas'?', ignora canceladas e Full, e manda cada pacote para a gaiola certa':'')+'.</p>'+(CX[c.id]?'':'<p class="hint">Conexão direta por API: '+esc(c.d)+'</p>')+'')
         +(c.det?'<span class="chip" style="justify-self:start">Detecção por código ativa</span>':'')
         +connInfo(c.id)
         +'<div class="acts"><button class="btn sm pri" data-act="go-import" data-id="'+c.id+'">Importar planilha</button>'+(c.g==='Marketplaces e lojas'?'<button class="btn sm" data-act="go-etq">Importar etiquetas</button>':'')+(S.maps&&S.maps[c.id]?'<button class="btn sm" data-act="map-reset" data-id="'+c.id+'">Esquecer colunas</button>':'')+'</div>'
         +(CX[c.id]?cxCard(c.id):'')
         +(c.on||CX[c.id]?'':'<label class="interest"><input type="checkbox" data-act="interest" data-id="'+c.id+'"'+(S.interest[c.id]?' checked':'')+'> Quero a conexão direta ('+esc(c.st)+')</label>')
         +'</article>';
      }).join('')+'</div>';
    });
  }else if(s==='p'){
    body='<p class="hint" style="margin-bottom:12px">O app reconhece o canal pelo formato do código bipado.</p><div class="tbl-wrap"><table style="min-width:420px"><thead><tr><th>Canal</th><th>Padrão do código</th></tr></thead><tbody>'+RULES.map(function(r){return '<tr><td>'+esc(r.canal)+'</td><td class="m">'+esc(r.desc)+'</td></tr>';}).join('')+'</tbody></table></div>';
  }else{
    body='<div class="card formcard"><h3 class="disp">Dados deste aparelho</h3><p class="hint">Os dados de exemplo ajudam a testar. Para usar de verdade, comece vazio, cadastre os produtos e importe sua planilha de pedidos.</p>'
     +(ui.confirm==='reset'||ui.confirm==='empty'
       ?'<div class="confirm"><span>'+(ui.confirm==='reset'?'Trocar todos os dados atuais (pedidos, estoque, vendas e devoluções) pelos exemplos?':'Apagar pedidos, produtos, vendas, devoluções, movimentações, fornecedores, compras e contas deste aparelho? Os dias fechados no histórico ficam.')+'</span><button class="btn bad" data-act="'+(ui.confirm==='reset'?'reset-do':'empty-do')+'">Confirmar</button><button class="btn" data-act="close-cancel">Cancelar</button></div>'
       :'<div class="acts"><button class="btn" data-act="reset-ask">Restaurar dados de exemplo</button><button class="btn" data-act="empty-ask">Começar vazio</button></div>')+'</div>'
     +'<div class="card formcard" style="margin-top:14px"><h3 class="disp">Backup</h3><p class="hint">Os dados ficam só neste aparelho. Baixe um backup toda semana e guarde no Drive. Restaurar troca tudo o que está aqui pelo arquivo.</p><div class="acts"><button class="btn pri" data-act="bk-down">Baixar backup</button><label class="btn" for="bkFile" style="cursor:pointer">Restaurar backup</label><input type="file" id="bkFile" accept=".json,application/json" hidden></div></div>';
  }
  return head('Integrações','Todo conector entrega o mesmo formato de pedido ao app. Por isso novos ERPs e marketplaces entram sem mudar a bipagem.')+subs('int',[['c','Conectores'],['n','Nuvem'],['p','Padrões de código'],['d','Dados do aparelho']])+body;
}
function viewUsers(){
  var s=cur('users','e'),body;
  if(s==='e'){
    body='<div class="tbl-wrap"><table><thead><tr><th>Nome</th><th>Usuário</th><th>Perfil</th><th>Ações</th></tr></thead><tbody>'+users.map(function(u){
      var act=ui.userAct&&ui.userAct.id===u.id?ui.userAct.mode:'';
      var cell;
      if(act==='pw')cell='<form class="addrow" data-form="userpw" data-id="'+u.id+'" style="flex-wrap:nowrap"><input id="npw" type="password" autocomplete="new-password" placeholder="Nova senha (mín. 8, com letras e números)" aria-label="Nova senha"><button class="btn sm pri" type="submit">Salvar</button><button class="btn sm" type="button" data-act="user-cancel">Cancelar</button></form>';
      else if(act==='del')cell='<span class="acts"><span>Remover '+esc(u.nome)+'?</span><button class="btn sm bad" data-act="user-del-do" data-id="'+u.id+'">Remover</button><button class="btn sm" data-act="user-cancel">Cancelar</button></span>';
      else cell='<span class="acts"><button class="btn sm" data-act="user-pw" data-id="'+u.id+'">Trocar senha</button>'+(u.id!==me.id?'<button class="btn sm" data-act="user-del" data-id="'+u.id+'">Remover</button>':'<span class="hint">você</span>')+'</span>';
      return '<tr><td>'+esc(u.nome)+'</td><td class="m">'+esc(u.login)+'</td><td><span class="role '+(u.perfil==='admin'?'admin':'')+'">'+PERFIS[u.perfil]+'</span></td><td>'+cell+'</td></tr>';
    }).join('')+'</tbody></table></div>'
    +'<div class="note" style="margin-top:16px"><b>O que cada perfil faz.</b> Administrador: tudo, inclusive fechar o dia e gerenciar usuários. Escritório: etapa 1 (impressão), pedidos e vendas. Galpão: etapa 2 (conferência), gaiolas, devoluções e estoque.</div>';
  }else{
    body='<form class="card formcard" data-form="newuser"><h3 class="disp">Novo usuário</h3><div class="form2">'
     +'<label class="field"><span>Nome</span><input id="nu_nome" type="text" autocomplete="off" maxlength="40"></label>'
     +'<label class="field"><span>Usuário (para entrar)</span><input id="nu_login" type="text" autocomplete="off" autocapitalize="none" maxlength="24" placeholder="ex.: marina"></label>'
     +'<label class="field"><span>Senha inicial (mín. 8, com letras e números)</span><input id="nu_pw" type="password" autocomplete="new-password"></label>'
     +'<label class="field"><span>Perfil</span><select id="nu_perfil"><option value="escritorio">Escritório</option><option value="galpao">Galpão</option><option value="admin">Administrador</option></select></label></div>'
     +'<div id="nu_err" class="err" hidden></div><div class="acts"><button class="btn pri" type="submit">Criar usuário</button></div></form>';
  }
  return head('Usuários','Quem pode entrar no app e o que cada pessoa vê.')+subs('users',[['e','Equipe'],['n','Adicionar usuário']])+body;
}
function viewConta(){
  return head('Minha conta','Dados de acesso de quem está logado.')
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
  return S.orders.filter(function(o){return (ui.ef==='all'||!o.etq)&&(!q||(o.id+' '+o.codigo+' '+o.produto+' '+o.canal+' '+o.coleta).toLowerCase().indexOf(q)>=0);});
}
function etqSelected(){return S.orders.filter(function(o){return ui.esel[o.id];}).sort(function(a,b){return a.coleta<b.coleta?-1:a.coleta>b.coleta?1:(a.id<b.id?-1:1);});}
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
/* Fontes em ordem de prioridade. O app pede "etiqueta do pedido X"; cada fonte sabe buscar. As outras entram no mesmo contrato. */
var ESRC=[
  {id:'arq',nome:'Arquivo (PDF/ZPL)',ver:'v1.0',on:true,d:'O lojista baixa as etiquetas do marketplace e importa aqui. O app lê o código de cada etiqueta e casa com o pedido. Funciona com qualquer ERP, ou sem ERP.',get:function(o){var ids=[normC(o.codigo),normC(o.id)],i,h;for(i=0;i<ids.length;i++){h=ELX[ids[i]];if(h&&h.length)return {e:h[0],code:ids[i],amb:h.length>1};}return null;}},
  {id:'bling',nome:'Bling',ver:'v1.0',on:false,d:'O servidor busca a etiqueta de envio pela API, com a chave OAuth guardada fora do app. Falta validar se a API devolve a etiqueta de Mercado Livre e Shopee ou só de transportadoras.'},
  {id:'tiny',nome:'Tiny / Olist',ver:'v1.1',on:false,d:'Mais uma fonte no mesmo contrato, sem mexer na bipagem nem na fila.'},
  {id:'ml',nome:'Mercado Livre direto',ver:'v2.0',on:false,d:'API de envios do Mercado Livre. Exige credenciamento como parceiro, que demora; por isso começa antes.'},
  {id:'sp',nome:'Shopee direto',ver:'v2.0',on:false,d:'API de logística da Shopee. Também exige credenciamento.'}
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
  var c={t:S.orders.length,pro:0,imp:0,fal:0,sem:0};
  S.orders.forEach(function(o){c[eoStatus(o).k]++;});
  return c;
}
function eoList(){
  var q=(ui.oq||'').toLowerCase(),f=ui.of;
  return S.orders.map(function(o){return {o:o,s:eoStatus(o)};}).filter(function(x){
    var k=x.s.k;
    if(f==='pro'&&k!=='pro'&&k!=='fal')return false;
    if(f==='imp'&&k!=='imp')return false;
    if(f==='sem'&&k!=='sem')return false;
    return !q||(x.o.id+' '+x.o.codigo+' '+x.o.produto+' '+x.o.canal+' '+x.o.coleta).toLowerCase().indexOf(q)>=0;
  });
}
function eoSelected(){
  return S.orders.filter(function(o){return ui.osel[o.id];}).map(function(o){return {o:o,s:eoStatus(o)};})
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
  var pend=S.orders.filter(function(o){return eoStatus(o).k==='sem';});
  return '<div class="note"><b>Etiqueta de envio do marketplace.</b> Importe o PDF ou o ZPL que você baixou do Mercado Livre, da Shopee ou do seu ERP. O Skannio lê o código de cada etiqueta, casa com o pedido e imprime na ordem das gaiolas. No galpão, a bipagem confirma que a etiqueta colada é a do pedido certo. As etiquetas ficam só neste aparelho.</div>'
   +'<div class="drop" id="eodrop"><div><b>Importar etiquetas</b></div><span class="hint">Arraste os arquivos para cá ou escolha. Aceita PDF (uma etiqueta por página) e ZPL ou TXT (uma por bloco ^XA…^XZ).</span>'
   +'<div class="acts"><label class="btn pri" for="eofile">Escolher arquivos</label><input id="eofile" type="file" multiple accept=".pdf,.zpl,.txt,application/pdf,text/plain" hidden>'
   +(S.sample?'<button class="btn" data-act="eo-sample">Usar etiquetas de exemplo</button>':'')
   +(ELB.length?(ui.confirm==='eo-clear'?'<span class="confirm" style="margin:0"><span>Remover as '+ELB.length+' etiquetas importadas? Vai ser preciso importar os arquivos de novo.</span><button class="btn bad" data-act="eo-clear-do">Remover</button><button class="btn" data-act="close-cancel">Cancelar</button></span>':'<button class="btn" data-act="eo-clear">Remover etiquetas importadas</button>'):'')+'</div>'
   +'<span class="hint" id="eobusy" role="status">'+(busy?esc(busy):(ELB.length?ELB.length+' etiquetas guardadas.':'Nenhuma etiqueta importada ainda.'))+'</span></div>'
   +eoSumHTML()
   +'<div class="cols"><div class="tile"><span class="sub">Pedidos</span><span class="n">'+c.t+'</span></div><div class="tile"><span class="sub">Prontas para imprimir</span><span class="n">'+(c.pro+c.fal)+'</span></div><div class="tile"><span class="sub">Impressas</span><span class="n">'+c.imp+'</span></div><div class="tile"><span class="sub">Sem etiqueta</span><span class="n">'+c.sem+'</span></div></div>'
   +(c.fal?'<div class="alert">'+c.fal+(c.fal===1?' pedido falhou':' pedidos falharam')+' na impressão. Ele não conta como impresso: marque e imprima de novo.</div>':'')
   +(c.sem?'<div class="alert">'+c.sem+(c.sem===1?' pedido está':' pedidos estão')+' sem etiqueta. O lote segue sem eles. Baixe o arquivo que falta e importe de novo: '+esc(pend.slice(0,8).map(function(o){return o.id;}).join(', '))+(pend.length>8?' e mais '+(pend.length-8):'')+'.</div>':'')
   +'<div class="etqg"><section class="col">'
   +'<div class="tools"><input id="eoq" type="search" placeholder="Buscar por pedido, código, produto ou gaiola" value="'+esc(ui.oq)+'" aria-label="Buscar pedidos"><select id="eof" aria-label="Filtrar"><option value="pro"'+(ui.of==='pro'?' selected':'')+'>A imprimir</option><option value="imp"'+(ui.of==='imp'?' selected':'')+'>Impressas</option><option value="sem"'+(ui.of==='sem'?' selected':'')+'>Sem etiqueta</option><option value="all"'+(ui.of==='all'?' selected':'')+'>Todos os pedidos</option></select></div>'
   +'<div class="acts"><button class="btn sm" data-act="eo-all">Marcar todas</button><button class="btn sm" data-act="eo-none">Desmarcar</button><span class="hint" id="eocnt"></span></div>'
   +'<div class="tbl-wrap"><table style="min-width:640px"><thead><tr><th></th><th>Pedido</th><th>Gaiola</th><th>Etiqueta</th><th>Situação</th><th></th></tr></thead><tbody id="eobody">'+r.html+'</tbody></table></div></section>'
   +'<aside class="card"><h3 class="disp">Impressão</h3>'
   +'<label class="field"><span>Formato do PDF</span><select id="eofmt"><option value="term"'+(fmt==='term'?' selected':'')+'>Térmica 10 x 15 cm</option><option value="a4"'+(fmt==='a4'?' selected':'')+'>Folha A4, 4 por página</option><option value="a4f"'+(fmt==='a4f'?' selected':'')+'>Folha A4, 1 por página</option></select></label>'
   +'<div class="acts"><button class="btn pri" id="eopdf" data-act="eo-pdf">Imprimir PDF</button><button class="btn" id="eozpl" data-act="eo-zpl">Baixar ZPL</button></div>'
   +'<p class="hint">O PDF sai pela janela de impressão do sistema, na ordem das gaiolas. O ZPL baixa como arquivo .txt para você enviar pelo utilitário da sua impressora térmica. Pedido já impresso não entra de novo: use Reimprimir, que fica registrado.</p></aside></div>';
}
function eoFontes(){
  return '<div class="note"><b>De onde vem a etiqueta.</b> O app tenta as fontes nesta ordem e cai para a próxima se não achar. Somar um ERP ou marketplace depois não muda a bipagem nem a impressão.</div>'
   +'<div class="grid">'+ESRC.map(function(s,i){return '<article class="card cn"><div class="top"><h3 class="disp">'+(i+1)+'. '+esc(s.nome)+'</h3><span class="stp'+(s.on?' on':'')+'">'+(s.on?'Ativa':esc(s.ver))+'</span></div><p>'+esc(s.d)+'</p>'+(s.on?'':'<span class="chip" style="justify-self:start">Precisa do servidor</span>')+'</article>';}).join('')+'</div>'
   +'<h3 class="sub sec">Impressão e limites desta versão</h3>'
   +'<div class="card" style="max-width:80ch;display:grid;gap:8px"><p><b>PDF</b> imprime pelo driver do sistema, na térmica ou na A4. Falta conferir a nitidez na sua térmica 10 x 15 cm.</p><p><b>ZPL</b> baixa como arquivo. Enviar direto para a impressora de rede (porta 9100) e usar impressora USB exigem o app de computador, porque o navegador não abre conexão com a impressora.</p><p><b>Códigos</b> são lidos do texto da etiqueta. Se um PDF for só imagem, o Skannio tenta o leitor de código de barras do navegador, quando ele existir. Teste com etiquetas reais de cada canal antes de confiar.</p><p><b>Privacidade</b> as etiquetas têm dados do comprador. Elas ficam neste aparelho e nenhum arquivo é enviado para fora.</p></div>';
}
function viewEtq(){
  var s=cur('etq','of');
  return head('Etiquetas')+apCard()+subs('etq',[['of','Etiquetas de envio'],['in','Etiqueta interna'],['fo','Fontes']])+(s==='of'?eoBody():s==='in'?etqInBody():eoFontes());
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
function eoFalta(){return S.orders.filter(function(o){return o.eo&&o.eo.st==='impressa'&&o.etapa!==2;});}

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
  el.className='res '+r.tone;
  el.innerHTML=rmHTML(r.tone)+'<div class="t">'+esc(r.title)+'</div><div class="big">'+esc(r.big)+'</div>'+r.lines.map(function(l){return '<div>'+esc(l)+'</div>';}).join('');
}
var IDLE2={'est:i':'Bipe cada unidade que está na prateleira. Ao final, ajuste só o que deu diferença.','est:e':'Bipe cada produto que está chegando. Cada bipe soma 1 unidade na entrada.','vendas:b':'Bipe cada produto vendido no balcão. O estoque baixa quando você finalizar.','dev:r':'Bipe o rastreio da etiqueta de devolução ou o número do pedido.'};
function paintRes2(){paint($('#res2'),ui.res2,IDLE2[ui.view+':'+subOf(ui.view)]||'');}
function toolbar(ph,filter){return '<div class="tools"><input id="fq" type="search" placeholder="'+esc(ph)+'" value="'+esc(ui.fq)+'" aria-label="Buscar">'+(filter?'<select id="ff" aria-label="Filtrar">'+opts(filter,ui.ff)+'</select>':'')+'</div>';}
function tableShell(heads,r){return '<div class="acts" style="justify-content:space-between;margin-bottom:8px"><p class="hint" id="fcnt">'+r.total+' registros'+(r.total>200?' (mostrando 200)':'')+'</p><button class="btn sm" data-act="tbl-csv">Exportar CSV</button></div><div class="tbl-wrap"><table><thead><tr>'+heads.map(function(h){return '<th>'+h+'</th>';}).join('')+'</tr></thead><tbody id="ftbody">'+r.html+'</tbody></table></div>';}
function noRows(n){return '<tr><td colspan="'+n+'" class="empty">Nada por aqui ainda.</td></tr>';}
function match(q,s){return !q||s.toLowerCase().indexOf(q)>=0;}
function rowsSaldo(){
  var rv=reservas(),q=(ui.fq||'').toLowerCase(),list=S.products.filter(function(p){return match(q,p.sku+' '+p.nome+' '+p.ean)&&(!ui.ff||p.saldo<=p.minimo);});
  return {total:list.length,html:list.slice(0,LIM).map(function(p){var c=p.saldo<=0?'zero':p.saldo<=p.minimo?'low':'s2',t=p.saldo<=0?'Zerado':p.saldo<=p.minimo?'Baixo':'OK';return '<tr><td class="m">'+esc(p.sku)+'</td><td>'+esc(p.nome)+'</td><td class="m">'+esc(p.ean)+'</td><td class="m"><b>'+p.saldo+'</b></td><td class="m">'+(rv[p.sku]||0)+'</td><td class="m"><b class="'+(p.saldo-(rv[p.sku]||0)<0?'neg':'')+'">'+(p.saldo-(rv[p.sku]||0))+'</b></td><td class="m">'+p.minimo+'</td><td><span class="st '+c+'">'+t+'</span></td></tr>';}).join('')||noRows(8)};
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
    return '<tr><td class="m">'+fmtDT(r.ts)+'</td><td class="m">'+esc(r.pedido||r.id)+'</td><td>'+esc(r.produto)+'</td><td>'+esc(r.motivo)+'</td><td>'+lbl(CONDS,r.condicao)+'</td><td>'+lbl(DESTS,r.destino)+'</td><td><span class="st '+(r.status==='Concluída'?'s2':'s1')+'">'+r.status+'</span></td><td>'+(r.fotos&&r.fotos.length?'<button class="btn sm" data-act="foto-ver" data-id="'+r.id+'">Ver ('+r.fotos.length+')</button>':'<span class="hint">—</span>')+'</td><td>'+act+'</td></tr>';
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
  ui.ent=[];ui.entm={doc:''};ui.entUnknown='';
  ui.res2={tone:'ok',title:'Entrada lançada',big:n+' unidades no estoque',lines:['O saldo novo já aparece em Saldo.']};
  save();render();toast('Entrada lançada: '+n+' unidades');
}
function viewEst(){
  var s=subOf('est'),body='';
  if(s==='e'){
    var total=ui.ent.reduce(function(a,l){return a+l.qtd;},0);
    var rows=ui.ent.map(function(l,i){var p=prodBySku(l.sku);return '<tr><td class="m">'+esc(l.sku)+'</td><td>'+esc(p?p.nome:l.sku)+'</td><td><input class="qty" type="number" min="1" step="1" value="'+l.qtd+'" data-act="entqty" data-i="'+i+'" aria-label="Quantidade de '+esc(l.sku)+'"></td><td><button class="btn sm" data-act="ent-del" data-i="'+i+'">Remover</button></td></tr>';}).join('');
    body='<div class="bip"><div class="col"><section class="card lbl"><div class="cell"><form id="entForm" class="scan" autocomplete="off"><label class="field"><span>Código de barras do produto</span><input id="entIn" data-scan type="text" autocomplete="off" spellcheck="false" placeholder="Bipe cada unidade que chegou"></label></form>'
     +(ui.entUnknown?'<div class="acts"><button class="btn sm pri" data-act="go-newprod">Cadastrar o código '+esc(ui.entUnknown)+'</button></div>':'')+'</div>'
     +'<div id="res2" class="res idle" aria-live="assertive"></div></section>'
     +'<div class="try">Testar sem leitor: <button class="btn sm" data-act="ent-sim">Produto de exemplo</button></div></div>'
     +'<aside class="card"><h3 class="disp">Itens desta entrada</h3>'
     +(rows?'<div class="tbl-wrap"><table style="min-width:420px"><thead><tr><th>SKU</th><th>Produto</th><th>Qtd</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="hint">Cada bipe soma 1 unidade aqui.</p>')
     +'<label class="field"><span>Nota fiscal ou fornecedor <span class="hint">(opcional)</span></span><input type="text" data-m="entm.doc" value="'+mval('entm','doc')+'" maxlength="60"></label>'
     +'<div class="acts"><button class="btn pri" data-act="ent-do"'+(rows?'':' disabled')+'>Lançar entrada ('+total+' un.)</button><button class="btn" data-act="ent-clear"'+(rows?'':' disabled')+'>Limpar</button></div></aside></div>';
  }else if(s==='s'){
    var un=0,val=0,low=0;S.products.forEach(function(p){un+=p.saldo;val+=p.saldo*p.custo;if(p.saldo<=p.minimo)low++;});
    body='<div class="cols"><div class="tile"><span class="sub">Produtos</span><span class="n">'+S.products.length+'</span></div><div class="tile"><span class="sub">Unidades</span><span class="n">'+un+'</span></div><div class="tile"><span class="sub">Valor a custo</span><span class="n sm">'+brl(val)+'</span></div><div class="tile"><span class="sub">Abaixo do mínimo</span><span class="n">'+low+'</span></div></div>'
     +toolbar('Buscar por SKU, produto ou código',[['','Todos os produtos'],['low','Só abaixo do mínimo']])+tableShell(['SKU','Produto','Código (EAN)','Saldo','Reservado','Disponível','Mínimo','Situação'],rowsSaldo());
  }else if(s==='m'){
    body=toolbar('Buscar por SKU, produto ou referência',[['','Todos os tipos']].concat(MOVT))+tableShell(['Data','Tipo','SKU','Produto','Qtd','Referência','Usuário'],rowsMov());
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
  return head('Estoque','Entrada por bipe, saldo por produto e histórico de movimentações.')+subs('est',[['e','Entrada por bipe'],['s','Saldo'],['i','Inventário'],['a','Curva ABC'],['m','Movimentações'],['c','Preços e custos'],['n','Novo produto']])+body;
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
  ui.np={};ui.entUnknown='';ui.sub.est='s';save();render();toast('Produto cadastrado');
}

/* Vendas */
function startOfDay(d){var x=new Date(d);x.setHours(0,0,0,0);return x.getTime();}
function dayKey(d){var x=new Date(d);return x.getFullYear()+'-'+(x.getMonth()+1)+'-'+x.getDate();}
function salesSince(days){var from=startOfDay(Date.now())-(days-1)*864e5;return S.sales.filter(function(s){return s.ts>=from;});}
function sumV(list){return list.reduce(function(a,s){return a+s.valor;},0);}
function niceStep(v){var p=Math.pow(10,Math.floor(Math.log(v)/Math.LN10)),n=v/p;return (n<=1?1:n<=2?2:n<=5?5:10)*p;}
function kfmt(v){return v>=1000?(v/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' mil':String(v);}
function chartDias(){
  var base=new Date();base.setHours(0,0,0,0);var days=[],m={};
  for(var i=13;i>=0;i--){var d=new Date(base);d.setDate(d.getDate()-i);var o={k:dayKey(d),dd:d.getDate(),t:0};days.push(o);m[o.k]=o;}
  S.sales.forEach(function(s){var o=m[dayKey(s.ts)];if(o)o.t+=s.valor;});
  var max=0;days.forEach(function(o){if(o.t>max)max=o.t;});
  if(!max)return '<p class="empty">Sem vendas nos últimos 14 dias.</p>';
  var step=niceStep(max/3),n=Math.ceil(max/step),top=n*step,W=640,H=240,L=58,R=8,T=24,B=28,pw=W-L-R,ph=H-T-B,bw=pw/14,g='',bars='';
  for(var k=0;k<=n;k++){var v=k*step,y=T+ph-(v/top)*ph;g+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y+'" y2="'+y+'" style="stroke:var(--line)"/><text x="'+(L-8)+'" y="'+(y+4)+'" text-anchor="end">'+kfmt(v)+'</text>';}
  days.forEach(function(o,i){var h=(o.t/top)*ph,x=L+i*bw+bw*.19,w=bw*.62,y=T+ph-h,td=i===13;bars+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+Math.max(h,1)+'" rx="2" style="fill:'+(td?'var(--lime)':'var(--line2)')+(td?';stroke:var(--edge);stroke-width:1.5':'')+'"/><text x="'+(x+w/2)+'" y="'+(H-10)+'" text-anchor="middle">'+o.dd+'</text>';});
  var last=days[13];
  if(last.t>0)bars+='<text x="'+(W-R)+'" y="'+(T+ph-(last.t/top)*ph-6)+'" text-anchor="end" style="fill:var(--ink);font-weight:600">'+brl(last.t)+'</text>';
  return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Faturamento por dia nos últimos 14 dias">'+g+bars+'</svg>';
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
  ui.res2={tone:low?'warn':'ok',title:low?'Saldo baixo':'No carrinho',big:p.nome,lines:[brl(p.preco)+'. Saldo: '+p.saldo+(low?', menos do que tem no carrinho.':'.')]};
  fb(low?'warn':'ok');render();
}
function cartDo(){
  if(!ui.cart.length)return;
  var ts=Date.now(),ped=(ui.cartm.pedido||'').trim(),tot=0,warn=[];
  ui.cart.forEach(function(l,i){var p=prodBySku(l.sku);if(!p)return;var v=Math.round(p.preco*l.qtd*100)/100;tot+=v;var rsv=reservas()[p.sku]||0;if(p.saldo<l.qtd)warn.push(p.nome);else if(p.saldo-rsv<l.qtd)warn.push(p.nome+' (reservado para pedidos)');S.sales.unshift({id:'V'+(ts+i),ts:ts,canal:ui.cartm.canal,sku:p.sku,produto:p.nome,qtd:l.qtd,valor:v,custo:p.custo,pedido:ped,op:me.nome});mov('venda',p.sku,-l.qtd,ped||'Balcão');});
  S.sales=S.sales.slice(0,3000);ui.cart=[];ui.cartm.pedido='';
  ui.res2={tone:warn.length?'warn':'ok',title:'Venda registrada',big:brl(tot),lines:warn.length?['Saldo insuficiente em: '+warn.join(', ')+'. Confira o estoque.']:['Estoque atualizado.']};
  save();render();
}
function viewVendas(){
  var s=subOf('vendas'),body='';
  if(s==='r'){
    var h=salesSince(1),w=salesSince(7),m=salesSince(30),tk=m.length?sumV(m)/m.length:0;
    var canais=CANAIS.map(function(c){return [c,Math.round(sumV(m.filter(function(x){return x.canal===c;})))];}).filter(function(p){return p[1]>0;}).sort(function(a,b){return b[1]-a[1];});
    var tp={};m.forEach(function(x){tp[x.produto]=(tp[x.produto]||0)+x.qtd;});
    var top=Object.keys(tp).map(function(k){return [k,tp[k]];}).sort(function(a,b){return b[1]-a[1];}).slice(0,5);
    body='<div class="cols"><div class="tile"><span class="sub">Hoje</span><span class="n sm">'+brl(sumV(h))+'</span><span class="x">'+h.length+' vendas</span></div><div class="tile"><span class="sub">7 dias</span><span class="n sm">'+brl(sumV(w))+'</span><span class="x">'+w.length+' vendas</span></div><div class="tile"><span class="sub">30 dias</span><span class="n sm">'+brl(sumV(m))+'</span><span class="x">'+m.length+' vendas</span></div><div class="tile"><span class="sub">Ticket médio em 30 dias</span><span class="n sm">'+brl(tk)+'</span></div></div>'
     +'<div class="card"><h3 class="disp">Faturamento nos últimos 14 dias</h3>'+chartDias()+'</div>'
     +'<div class="two"><div class="card"><h3 class="disp">Por canal, em 30 dias</h3>'+barsHTML(canais,function(v){return brl(v);})+'</div><div class="card"><h3 class="disp">Mais vendidos, em unidades</h3>'+barsHTML(top)+'</div></div>';
  }else if(s==='b'){
    var tot=0,rows=ui.cart.map(function(l,i){var p=prodBySku(l.sku);var v=p?p.preco*l.qtd:0;tot+=v;return '<tr><td>'+esc(p?p.nome:l.sku)+'</td><td><span class="acts" style="flex-wrap:nowrap"><button class="btn sm" data-act="cart-q" data-i="'+i+'" data-d="-1" aria-label="Menos um">−</button><b class="mono">'+l.qtd+'</b><button class="btn sm" data-act="cart-q" data-i="'+i+'" data-d="1" aria-label="Mais um">+</button></span></td><td class="m">'+brl(v)+'</td><td><button class="btn sm" data-act="cart-del" data-i="'+i+'">Remover</button></td></tr>';}).join('');
    body='<div class="bip"><div class="col"><section class="card lbl"><div class="cell"><form id="vndForm" class="scan" autocomplete="off"><label class="field"><span>Código de barras do produto vendido</span><input id="vndIn" data-scan type="text" autocomplete="off" spellcheck="false" placeholder="Bipe cada produto"></label></form></div>'
     +'<div id="res2" class="res idle" aria-live="assertive"></div></section><div class="try">Testar sem leitor: <button class="btn sm" data-act="cart-sim">Produto de exemplo</button></div></div>'
     +'<aside class="card"><h3 class="disp">Carrinho</h3>'
     +(rows?'<div class="tbl-wrap"><table style="min-width:440px"><thead><tr><th>Produto</th><th>Qtd</th><th>Valor</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="hint">Vazio. Bipe o primeiro produto.</p>')
     +'<div class="total">'+brl(tot)+'</div>'
     +'<label class="field"><span>Canal da venda</span><select data-m="cartm.canal">'+opts(CANAIS,ui.cartm.canal)+'</select></label>'
     +'<label class="field"><span>Número do pedido <span class="hint">(opcional)</span></span><input type="text" data-m="cartm.pedido" value="'+mval('cartm','pedido')+'" maxlength="30"></label>'
     +(ui.confirm==='cart'?'<div class="confirm"><span>Tem produto sem saldo suficiente. O estoque vai ficar negativo. Finalizar mesmo assim?</span></div>':'')+'<div class="acts"><button class="btn pri" data-act="cart-do"'+(rows?'':' disabled')+'>'+(ui.confirm==='cart'?'Sim, finalizar':'Finalizar venda')+'</button><button class="btn" data-act="cart-clear"'+(rows?'':' disabled')+'>Limpar</button></div></aside></div>';
  }else{
    body=toolbar('Buscar por pedido ou produto',[['','Todos os canais']].concat(CANAIS))
     +'<div class="tools" style="margin-top:-6px"><label class="field"><span>De</span><input type="date" id="vd1" value="'+esc(ui.vd1||'')+'"></label><label class="field"><span>Até</span><input type="date" id="vd2" value="'+esc(ui.vd2||'')+'"></label><div class="acts" style="align-self:end"><button class="btn sm" data-act="vd-mes" data-v="0">Este mês</button><button class="btn sm" data-act="vd-mes" data-v="1">Mês passado</button><button class="btn sm" data-act="vd-mes" data-v="-1">Tudo</button></div></div>'
     +'<p class="hint" id="vsum" style="margin-bottom:10px">'+vSumHTML()+'</p>'+tableShell(['Data','Pedido','Canal','Produto','Qtd','Valor'],rowsVendas());
  }
  return head('Vendas','Faturamento por dia e por canal, venda de balcão por bipe e lista de vendas.')+subs('vendas',[['r','Resumo'],['b','Venda por bipe'],['l','Vendas']])+body;
}

/* Devoluções */
var fotoCache={},memF={},idb=null;
function fotoDB(){
  return new Promise(function(res,rej){
    if(idb)return res(idb);
    try{var rq=indexedDB.open('bipou-fotos',2);rq.onupgradeneeded=function(){var d=rq.result;if(!d.objectStoreNames.contains('fotos'))d.createObjectStore('fotos',{keyPath:'id'});if(!d.objectStoreNames.contains('etiquetas'))d.createObjectStore('etiquetas',{keyPath:'id'});};rq.onsuccess=function(){idb=rq.result;res(idb);};rq.onerror=function(){rej(rq.error);};}catch(e){rej(e);}
  });
}
function fotoPut(id,url){
  fotoCache[id]=url;
  return fotoDB().then(function(db){return new Promise(function(res,rej){var tx=db.transaction('fotos','readwrite');tx.objectStore('fotos').put({id:id,url:url});tx.oncomplete=res;tx.onerror=function(){rej(tx.error);};});}).catch(function(){memF[id]=url;});
}
function fotoGet(id){
  if(fotoCache[id])return Promise.resolve(fotoCache[id]);
  return fotoDB().then(function(db){return new Promise(function(res){var rq=db.transaction('fotos').objectStore('fotos').get(id);rq.onsuccess=function(){var u=rq.result?rq.result.url:(memF[id]||'');if(u)fotoCache[id]=u;res(u);};rq.onerror=function(){res(memF[id]||'');};});}).catch(function(){return memF[id]||'';});
}
function fotoDelId(id){delete fotoCache[id];delete memF[id];fotoDB().then(function(db){db.transaction('fotos','readwrite').objectStore('fotos').delete(id);}).catch(function(){});}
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
    var p=prodByName(o.produto),hist=S.orders.indexOf(o)<0,tone='ok',title='Pedido encontrado',lines=[o.produto,o.canal+', gaiola '+o.coleta+'.'];
    ui.dev.pedido=o.id;ui.dev.codigo=o.codigo;ui.dev.canal=o.canal;ui.dev.sku=p?p.sku:'';ui.dev.livre=p?'':o.produto;
    if(!hist&&o.etapa<2){tone='warn';title='Pedido não conferido';lines.push('Esse pedido não passou pela conferência no galpão.');}
    else if(hist)lines.push('Pedido de um dia já fechado.');
    ui.res2={tone:tone,title:title,big:o.id,lines:lines};fb(tone);
  }else{
    ui.dev.codigo=code;
    ui.res2={tone:'warn',title:'Pedido não encontrado',big:'Preencha à mão',lines:['O código '+code+' não está nos pedidos de hoje nem no histórico.']};fb('warn');
  }
  render();
}
function devFin(id,dest){
  var r=S.returns.filter(function(x){return x.id===id;})[0];if(!r)return;
  r.destino=dest;r.status='Concluída';
  if(dest==='estoque'&&r.sku)mov('devolucao',r.sku,1,r.id);
  save();render();toast('Devolução concluída: '+lbl(DESTS,dest));
}
function viewDev(){
  var s=subOf('dev'),body='';
  if(s==='r'){
    var d=ui.dev;
    body='<div class="bip"><div class="col"><section class="card lbl"><div class="cell"><form id="devForm" class="scan" autocomplete="off"><label class="field"><span>Rastreio da devolução ou número do pedido</span><input id="devIn" data-scan type="text" autocomplete="off" spellcheck="false" placeholder="Bipe a etiqueta do pacote"></label></form></div>'
     +'<div id="res2" class="res idle" aria-live="assertive"></div></section><div class="try">Testar sem leitor: <button class="btn sm" data-act="dev-sim">Devolução de exemplo</button></div></div>'
     +'<form class="card" data-form="devreg"><h3 class="disp">Registrar recebimento</h3><div class="form3">'
     +'<label class="field"><span>Pedido</span><input type="text" data-m="dev.pedido" value="'+mval('dev','pedido')+'" maxlength="30"></label>'
     +'<label class="field"><span>Canal</span><select data-m="dev.canal">'+opts(CANAIS,d.canal)+'</select></label>'
     +'<label class="field"><span>Produto</span><select data-m="dev.sku">'+opts([['','Outro produto']].concat(S.products.map(function(p){return [p.sku,p.nome];})),d.sku)+'</select></label>'
     +(d.sku?'':'<label class="field"><span>Descreva o produto</span><input type="text" data-m="dev.livre" value="'+mval('dev','livre')+'" maxlength="80"></label>')
     +'<label class="field"><span>Motivo</span><select data-m="dev.motivo">'+opts(MOTIVOS,d.motivo)+'</select></label>'
     +'<label class="field"><span>Condição do produto</span><select data-m="dev.condicao">'+opts(CONDS,d.condicao)+'</select></label>'
     +'<label class="field"><span>Destino</span><select data-m="dev.destino">'+opts(DESTS,d.destino)+'</select></label></div>'
     +'<div class="field"><span>Fotos do produto devolvido (até 4)</span><div class="thumbs">'+ui.devFotos.map(function(id,i){return '<div class="th"><img src="'+esc(fotoCache[id]||'')+'" alt="Foto '+(i+1)+' da devolução"><button type="button" class="btn sm" data-act="foto-del" data-i="'+i+'">Remover</button></div>';}).join('')+'</div><div class="acts"><label class="btn sm" for="devFoto" style="cursor:pointer">Tirar foto ou anexar</label><input id="devFoto" type="file" accept="image/*" capture="environment" multiple hidden></div><p class="hint">Ficam salvas neste aparelho e servem de prova em disputa com o marketplace.</p></div>'
     +'<label class="field"><span>Observação <span class="hint">(opcional)</span></span><input type="text" data-m="dev.obs" value="'+mval('dev','obs')+'" maxlength="120"></label>'
     +'<div class="acts"><button class="btn pri" type="submit">Registrar devolução</button></div></form></div>';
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
var AFTER={etq:function(){var s=cur('etq','of');if(s==='in')etqRefresh(false);else if(s==='of')eoRefresh(false);},bip:function(){updateBip();focusScan();},dev:function(){paintRes2();focusScan();},est:function(){paintRes2();focusScan();},vendas:function(){paintRes2();focusScan();},gaiolas:function(){if(cur('gaiolas','g')==='sep'){paint($('#sepRes'),ui.sepRes,'Bipe cada unidade do produto que você separou. O app marca no primeiro pedido que ainda precisa dele.');var n=$('#sepIn');if(n)n.focus();}}};

function render(){
  if(!me)return;
  if(!allowed(ui.view))ui.view='bip';
  $('#nav').innerHTML=NAV.map(function(g){
    var items=g[1].filter(function(i){return allowed(i[0]);});
    if(!items.length)return '';
    return '<h6>'+g[0]+'</h6>'+items.map(function(i){var on=ui.view===i[0];return '<button data-act="nav" data-v="'+i[0]+'"'+(on?' aria-current="page"':'')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+ICON[i[0]]+'</svg><span'+(on?' class="mk"':'')+'>'+i[1]+'</span></button>';}).join('');
  }).join('');
  var fn={painel:viewPainel,compras:viewCompras,fin:viewFin,bip:viewBip,gaiolas:viewGaiolas,pedidos:viewPedidos,etq:viewEtq,fechar:viewFechar,hist:viewHist,dev:viewDev,est:viewEst,vendas:viewVendas,int:viewInt,users:viewUsers,conta:viewConta}[ui.view];
  $('#view').innerHTML=(S._corrupt?'<div class="banner" style="border-left-color:var(--bad)"><span><b>Os dados salvos estavam corrompidos.</b> Nada foi apagado: guardei uma cópia. Baixe a cópia e restaure um backup em Integrações.</span><button class="btn sm" data-act="load-bak">Baixar cópia</button></div>':'')+(S.sample&&ui.view!=='conta'?'<div class="banner"><span>Você está vendo dados de exemplo.</span>'+(me.perfil==='admin'?'<button class="btn sm" data-act="empty-ask-top">Apagar e começar do zero</button>':'')+'</div>':'')+fn();
  if(AFTER[ui.view])AFTER[ui.view]();
  camButtons();
  $('#sndBtn').textContent=S.sound?'Som ligado':'Som desligado';
  $('#sndBtn').setAttribute('aria-pressed',String(S.sound));
  $('#tvBtn').hidden=!(me.perfil==='admin'||me.perfil==='galpao');
  $('#userChip').innerHTML='<button data-act="nav" data-v="conta" aria-label="Minha conta"><span class="av">'+esc(initials(me.nome))+'</span><span><b>'+esc(me.nome)+'</b><small>'+PERFIS[me.perfil]+'</small></span></button><button class="btn sm" data-act="logout" style="margin-left:6px">Sair</button>';
  $('#barDate').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long'});
}

/* ---------- Painel de TV ---------- */
function renderTV(){
  var tv=$('#tv');if(tv.hidden)return;
  var c=counts(),g=groups();
  $('#tvBody').innerHTML='<div class="tv-total"><div class="n">'+c.conf+'<small> de '+c.t+' conferidos</small></div><p>'+(c.falta?'Faltam '+c.falta+' pacotes.':'Tudo conferido.')+'</p></div>'+meter(S.orders,'tvm')+expTV()
   +'<div class="tv-grid">'+g.map(function(x){return '<div class="tv-tile"><b>'+esc(x.coleta)+'</b><div class="n">'+x.conf+'<small> de '+x.total+'</small></div>'+meter(x.list)+'<span>'+(x.total-x.conf?'Faltam '+(x.total-x.conf):x.list.every(function(o){return o.saida;})?'Coletada':'Pronta para a coleta')+'</span></div>';}).join('')+'</div>';
  $('#tvMsg').textContent=S.messages.length?S.messages[ui.tvIdx%S.messages.length]:'Bipe todo pacote antes de sair.';
  $('#tvDate').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long'});
}
var tvClockT=null,tvMsgT=null;
function openTV(){
  if(!me||!(me.perfil==='admin'||me.perfil==='galpao'))return;
  ui.tvOpen=true;$('#tv').hidden=false;renderTV();
  function tick(){$('#tvClock').textContent=new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});}
  tick();clearInterval(tvClockT);tvClockT=setInterval(tick,10000);
  clearInterval(tvMsgT);tvMsgT=setInterval(function(){ui.tvIdx++;renderTV();},7000);
}
function closeTV(){
  ui.tvOpen=false;$('#tv').hidden=true;clearInterval(tvClockT);clearInterval(tvMsgT);
  try{if(document.fullscreenElement)document.exitFullscreen();}catch(e){}
}

/* ---------- Login ---------- */
function showErr(id,msg){var e=$(id);if(!e)return;e.textContent=msg;e.hidden=!msg;}
/* Esteira do login: os pacotes andam para a direita; ao cruzar o feixe (x=BX) a etiqueta fica lime.
   Duas camadas iguais e sincronizadas, cortadas uma de cada lado do feixe. */
function esteiraSVG(){
  var AX=260,BX=AX+294,P=1200,H=236;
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
  var ast=astro('normal','full','none').replace('<svg class="astro"','<svg class="astro" x="'+AX+'" y="8" width="240" height="223"');
  return '<svg viewBox="0 0 2400 300" preserveAspectRatio="xMinYMax slice" xmlns="http://www.w3.org/2000/svg">'
   +'<defs><clipPath id="cpA"><rect x="-10" y="0" width="'+(BX+10)+'" height="300"/></clipPath><clipPath id="cpB"><rect x="'+BX+'" y="0" width="2400" height="300"/></clipPath></defs>'
   +'<path class="floor" d="M0 299H2400"/>'+legs+rol
   +'<rect class="belt" x="0" y="'+H+'" width="2400" height="16"/><path class="dash" d="M0 '+(H+8)+'H2400"/>'
   +'<g clip-path="url(#cpA)"><g class="run">'+layer(false)+'</g></g>'
   +'<g clip-path="url(#cpB)"><g class="run">'+layer(true)+'</g></g>'
   +'<path class="beam" d="M'+(AX+192)+' 140L'+BX+' 128V'+H+'Z"/><path class="scanl" d="M'+BX+' 128V'+H+'"/>'
   +ast+'</svg>';
}
function paintMascot(){
  var e=$('#esteira'),b=$('#mk2');
  if(e&&!e.firstChild)e.innerHTML=esteiraSVG();
  if(b&&!b.firstChild)b.innerHTML=astro('normal','head');
}
var loginModo='criar';
function showLogin(){
  closeTV();me=null;
  paintMascot();
  $('#shell').hidden=true;$('#login').hidden=false;
  var first=users.length===0,criar=first&&loginModo==='criar';
  var tabs=first?'<div class="acts ltabs" style="margin-bottom:4px"><button type="button" class="btn sm'+(criar?' pri':'')+'" data-act="lmodo" data-v="criar">Criar conta</button><button type="button" class="btn sm'+(criar?'':' pri')+'" data-act="lmodo" data-v="entrar">Já tenho conta</button></div>':'';
  var lojas=ui.nvLojas?'<div><h1 class="disp">Escolha a loja</h1><p class="hint" style="margin-top:6px">Sua conta está em mais de uma loja. Qual vai usar neste aparelho?</p></div><div class="acts" style="flex-direction:column;align-items:stretch">'+ui.nvLojas.map(function(l){return '<button class="btn" type="button" data-act="nvl-loja" data-id="'+esc(l.id)+'">'+esc(l.nome)+'</button>';}).join('')+'</div>':'';
  $('#lcard').innerHTML=lojas||(tabs+(criar
   ?'<div><h1 class="disp">Crie sua conta</h1><p class="hint" style="margin-top:6px">Você vira o administrador: cadastra a equipe e fecha o dia.</p></div>'
    +'<form id="setupForm" data-form="setup" novalidate>'
    +'<label class="field"><span>Seu nome</span><input id="s_nome" type="text" autocomplete="name" maxlength="40"></label>'
    +'<label class="field"><span>E-mail</span><input id="s_email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="120"></label>'
    +'<label class="field"><span>Usuário (para entrar)</span><input id="s_login" type="text" autocomplete="username" autocapitalize="none" maxlength="24" placeholder="ex.: joao"></label>'
    +'<div class="pw2"><label class="field"><span>Senha</span><input id="s_pw" type="password" autocomplete="new-password" aria-describedby="pwh"></label>'
    +'<label class="field"><span>Repita a senha</span><input id="s_pw2" type="password" autocomplete="new-password"></label></div><p class="hint" id="pwh" style="margin-top:-6px">Use 8 caracteres ou mais, com letras e números.</p>'
    +'<div id="l_err" class="err" hidden></div><button class="btn pri" type="submit" id="l_btn" style="padding:13px">Criar e entrar</button></form>'
   :'<h1 class="disp">Entrar</h1>'
    +'<form id="loginForm" data-form="login" novalidate>'
    +'<label class="field"><span>Usuário ou e-mail</span><input id="l_user" type="text" autocomplete="username" autocapitalize="none" spellcheck="false"></label>'
    +'<label class="field"><span>Senha</span><span class="pw"><input id="l_pw" type="password" autocomplete="current-password"><button class="btn" type="button" data-act="showpw">Mostrar</button></span></label>'
    +'<div id="l_err" class="err" hidden></div><button class="btn pri" type="submit" id="l_btn" style="padding:13px">Entrar</button></form>'));
  $('#lnote').textContent=criar?'Com o e-mail você entra em qualquer aparelho e os dados da loja vão junto.':first?'Primeira vez neste aparelho? Entre com seu e-mail.':'Esqueceu a senha? O administrador troca em Usuários.';
  var f=$(criar?'#s_nome':'#l_user');if(f)f.focus();
}
function enterApp(u){
  me=u;sessSet(u.id);
  paintMascot();$('#login').hidden=true;$('#shell').hidden=false;
  ui.view=u.perfil==='galpao'||location.hash==='#bip'?'bip':'painel';ui.sub={};ui.confirm=null;ui.userAct=null;ui.q='';ui.st='';ui.res=null;freshModels();
  render();
  if(location.hash==='#tv')openTV();
}
function doLogin(){
  var now=Date.now();
  if(now<lockUntil){showErr('#l_err','Muitas tentativas. Aguarde '+Math.ceil((lockUntil-now)/1000)+' segundos.');return;}
  var l=$('#l_user').value.trim().toLowerCase(),pw=$('#l_pw').value;
  if(!l||!pw){showErr('#l_err','Informe usuário ou e-mail e a senha.');return;}
  var ehMail=l.indexOf('@')>0;
  $('#l_btn').disabled=true;
  var u=users.filter(function(x){return ehMail?x.email===l:x.login===l;})[0];
  if(ehMail&&!u){nvLoginInicial(l,pw);return;}
  if(!u&&!users.length){$('#l_btn').disabled=false;showErr('#l_err','Esse usuário não existe neste aparelho. Na primeira vez, entre com o e-mail.');return;}
  var p=u?hashPw(pw,u.salt):hashPw(pw,newSalt()).then(function(){return null;});
  p.then(function(h){
    $('#l_btn').disabled=false;
    if(u&&h===u.hash){fails=0;enterApp(u);if(u.email)nvLoginFundo(u.email,pw);return;}
    if(ehMail){nvLoginInicial(l,pw);return;}
    fails++;
    if(fails>=5){lockUntil=Date.now()+30000;fails=0;showErr('#l_err','Muitas tentativas. Aguarde 30 segundos.');}
    else showErr('#l_err','Usuário ou senha incorretos.');
    $('#l_pw').value='';$('#l_pw').focus();
  }).catch(function(){$('#l_btn').disabled=false;showErr('#l_err','Este navegador não permite criar o acesso seguro. Abra o link em outro navegador.');});
}
function doSetup(){
  var nome=$('#s_nome').value.trim(),em=$('#s_email').value.trim().toLowerCase(),l=$('#s_login').value.trim().toLowerCase(),pw=$('#s_pw').value,pw2=$('#s_pw2').value;
  if(nome.length<2){showErr('#l_err','Informe seu nome.');return;}
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){showErr('#l_err','Informe um e-mail válido.');return;}
  if(!validLogin(l)){showErr('#l_err','Usuário: 3 a 24 caracteres, só letras minúsculas, números, ponto, hífen ou sublinhado.');return;}
  if(!pwOk(pw)){showErr('#l_err',PW_MSG);return;}
  if(pw!==pw2){showErr('#l_err','As senhas não conferem.');return;}
  $('#l_btn').disabled=true;
  makeUser(nome,l,pw,'admin').then(function(u){u.email=em;users=[u];saveUsers();enterApp(u);nvCriarConta(em,pw);}).catch(function(){$('#l_btn').disabled=false;showErr('#l_err','Este navegador não permite criar o acesso seguro. Abra o link em outro navegador.');});
}
function logout(){sessSet(null);ui.res=null;showLogin();}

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
function mediaDia(sku,dias){dias=dias||30;var from=startOfDay(Date.now())-(dias-1)*DAY,q=0;S.sales.forEach(function(s){if(s.sku===sku&&s.ts>=from)q+=s.qtd;});return q/dias;}
function sugestao(p){var m=mediaDia(p.sku),alvo=Math.ceil(m*S.cobertura)+(p.minimo||0);return Math.max(0,alvo-p.saldo-aCaminho(p.sku));}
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
  var zer=S.products.filter(function(p){return p.saldo<=0;}),low=S.products.filter(function(p){return p.saldo>0&&p.saldo<=p.minimo;});
  var sug=S.products.filter(function(p){return sugestao(p)>0;});
  var venc=S.contas.filter(contaAtrasada),hoje=S.contas.filter(function(c){return !c.pago&&c.tipo==='pagar'&&c.venc>=t0&&c.venc<t0+3*DAY;});
  var atr=S.compras.filter(function(c){return c.status==='aberto'&&c.prev<t0;});
  var dev=S.returns.filter(function(r){return r.status==='Em análise';});
  var pend=S.orders.filter(function(o){return o.etapa<2;});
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
  var estV=0,estP=0;S.products.forEach(function(p){if(p.saldo>0){estV+=p.saldo*p.custo;estP+=p.saldo*p.preco;}});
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
  var parado=l.filter(function(x){return !x.fat&&x.p.saldo>0;}),pv=parado.reduce(function(a,x){return a+x.p.saldo*x.p.custo;},0);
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
  var seq=S.compras.reduce(function(m,c){var n=parseInt(String(c.id).replace(/\D/g,''),10);return n>m?n:m;},1000);
  Object.keys(g).forEach(function(k){var f=fornById(k);seq++;var id='OC-'+seq;ids.push(id);S.compras.unshift({id:id,ts:Date.now(),forn:k,itens:g[k],status:'aberto',prev:t0+(f?f.prazo:7)*DAY,op:me.nome});});
  ui.sug={};save();ui.sub.compras='o';render();toast(ids.length+(ids.length===1?' ordem criada: ':' ordens criadas: ')+ids.join(', '));
}
function ocRec(id){
  var c=S.compras.filter(function(x){return x.id===id;})[0];if(!c||c.status!=='aberto')return;
  var f=fornById(c.forn),tt=0;
  c.itens.forEach(function(i){var p=prodBySku(i.sku);if(p){if(p.saldo>0&&i.custo!==p.custo)p.custo=Math.round(((p.saldo*p.custo)+(i.qtd*i.custo))/(p.saldo+i.qtd)*100)/100;else p.custo=i.custo;}mov('entrada',i.sku,i.qtd,c.id);tt+=i.qtd*i.custo;});
  c.status='recebido';c.recebido=Date.now();ui.ocSel=null;
  S.contas.unshift({id:gid('C'),tipo:'pagar',desc:'Compra '+c.id+' — '+fornNome(c.forn),cat:'Mercadoria',valor:Math.round(tt*100)/100,venc:startOfDay(Date.now())+(f?f.pagto:0)*DAY,pago:0,ref:c.id});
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
    var lb=r.fat-dv-r.taxa-r.custo,res=lb-dt+outras;
    var mn=new Date(mr[0]).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
    function ln(t,v,cls){return '<tr class="'+(cls||'')+'"><td>'+t+'</td><td class="m r">'+brl(v)+'</td><td class="m r">'+(r.fat?pctf(v/r.fat*100):'—')+'</td></tr>';}
    var dre='<div class="tbl-wrap"><table class="dre" style="min-width:460px"><thead><tr><th>Resultado de '+esc(mn)+'</th><th class="r">Valor</th><th class="r">% da receita</th></tr></thead><tbody>'
      +ln('Receita de vendas',r.fat,'tt')+ln('(−) Devoluções',-dv)+ln('(−) Taxas e comissões dos canais',-r.taxa)+ln('(−) Custo das mercadorias vendidas',-r.custo)+ln('= Lucro bruto',lb,'tt')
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
     +CANAIS.map(function(c){var t=S.taxas[c]||{pct:0,fixo:0};return '<tr><td>'+esc(c)+'</td><td><input class="qty" inputmode="decimal" data-tx="'+esc(c)+'" data-f="pct" value="'+n2(t.pct)+'"></td><td><input class="qty" inputmode="decimal" data-tx="'+esc(c)+'" data-f="fixo" value="'+n2(t.fixo)+'"></td></tr>';}).join('')+'</tbody></table></div>'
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
    var ac=ui.ctPay&&ui.ctPay.id===c.id?'<input class="qty" style="width:96px" inputmode="decimal" data-m="ctPay.v" value="'+esc(ui.ctPay.v)+'" aria-label="Valor da baixa"><input class="inp" style="width:auto" type="date" data-m="ctPay.d" value="'+esc(ui.ctPay.d)+'" aria-label="Data da baixa"><button class="btn sm pri" data-act="ct-pay-do">Confirmar</button><button class="btn sm" data-act="ct-pay-x">Cancelar</button>'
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
function backupDown(){eoSave('Backup Skannio '+todayISO()+'.json',JSON.stringify({app:'skannio',v:2,em:Date.now(),dados:S}),'application/json');}
function backupLoad(f){
  readTxt(f).then(function(t){
    var o=JSON.parse(t),d=o&&o.dados;
    if(!d||!Array.isArray(d.orders)||!Array.isArray(d.products))throw new Error('x');
    S=d;S.sample=false;gNorm();save();freshModels();render();toast('Backup restaurado');
  }).catch(function(){toast('Arquivo de backup inválido.');});
}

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
  if(a==='forn-del'){S.fornecedores=S.fornecedores.filter(function(f){return f.id!==id;});save();render();toast('Fornecedor removido');return;}
  if(a==='ct-pay'){var c2=ctById(id);if(c2){ui.ctPay={id:id,v:n2(ctRest(c2)),d:todayISO()};render();}return;}
  if(a==='ct-pay-do'){ctPagar();return;}
  if(a==='ct-pay-x'){ui.ctPay=null;render();return;}
  if(a==='ct-undo'){var c3=ctById(id);if(c3)ctDesfazer(c3);return;}
  if(a==='ct-linha'){var c4=ctById(id);if(c4)copiar(c4.linha,'Linha digitável copiada.');return;}
  if(a==='bol-ver'){bolVer(id);return;}
  if(a==='ct-del'){ui.confirm='ct:'+id;refreshRows();return;}
  if(a==='ct-del-do'){var cd=ctById(id);if(cd&&cd.bol)fotoDelId('bol:'+id);S.contas=S.contas.filter(function(x){return x.id!==id;});ui.confirm=null;save();render();toast('Conta excluída');return;}
  if(a==='ct-csv'){csvDown('Contas '+todayISO(),['Vencimento','Tipo','Descricao','Categoria','Valor','Pago','Falta','Situacao','Linha digitavel'],contasFilt().map(function(c){return [fmtTs(c.venc),c.tipo,c.desc,c.cat,n2(c.valor),n2(ctPg(c)),n2(ctRest(c)),c.pago?'quitada':ctPg(c)>0?'parcial':contaAtrasada(c)?'vencida':'aberta',c.linha||''];}));return;}
  if(a==='dre-print'){drePrint();return;}
  if(a==='bk-down'){backupDown();return;}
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
  if(t.id==='bkFile'&&t.files&&t.files[0]){backupLoad(t.files[0]);t.value='';return;}
  if(t.getAttribute('data-m')==='ct.tipo'){ui.ct.cat=t.value==='receber'?CATS_R[0]:CATS_P[8];render();return;}
  if(t.id==='ff'&&ui.view==='compras'){render();return;}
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
/* Desfazer bipagem */
function undoScan(){
  var u=S.lastScan;if(!u)return;
  var o=S.orders.filter(function(x){return x.id===u.id;})[0];
  if(!o||o.etapa!==u.depois){S.lastScan=null;save();toast('Não dá para desfazer: o pedido já mudou.');updateBip();return;}
  o.etapa=u.antes;o.t1=u.t1;o.t2=u.t2;S.lastScan=null;
  auditLog(o.codigo,'desfeito',u.depois,o.id);
  ui.res={tone:'warn',title:'Bipe desfeito',big:'Pedido '+o.id+' voltou',lines:['Agora está como: '+stLabel(o.etapa)+'.']};
  save();updateBip();renderTV();focusScan();
}
function voltarEtapa(id){
  var o=S.orders.filter(function(x){return x.id===id;})[0];if(!o||o.etapa<1)return;
  var de=o.etapa;o.etapa--;if(de===2)o.t2=0;else o.t1=0;auditLog(o.codigo,'voltou',de,o.id);save();
  var r=rowsHTML();$('#tbody').innerHTML=r.html;toast('Pedido '+id+' voltou para '+stLabel(o.etapa));
}
/* Log permanente de bipagens */
function auditLog(code,res,st,ped){S.audit=S.audit||[];S.audit.unshift({ts:Date.now(),code:code,res:res,stage:st,pedido:ped||'',op:me?me.nome:''});if(S.audit.length>5000)S.audit.length=5000;}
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
function splitCSV(l,sep){var out=[],cur='',q=false;for(var i=0;i<l.length;i++){var ch=l[i];if(q){if(ch==='"'){if(l[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}else if(ch==='"')q=true;else if(ch===sep){out.push(cur);cur='';}else cur+=ch;}out.push(cur);return out.map(function(s){return s.trim();});}
function normColeta(c,canal){
  c=String(c||'').replace(/\s+/g,' ').trim();if(!c)return COLETA_PADRAO[canal]||canal;
  var known=[];Object.keys(COLETA_PADRAO).forEach(function(k){known.push(COLETA_PADRAO[k]);});known.push('ML Flex');
  S.orders.forEach(function(o){known.push(o.coleta);});S.history.forEach(function(h){h.orders.forEach(function(o){known.push(o.coleta);});});
  var k=c.toLowerCase();for(var i=0;i<known.length;i++){if(String(known[i]).toLowerCase()===k)return known[i];}return c;
}
function previewCSV(t){
  var lines=t.split(/\r?\n/);var first=lines.filter(function(l){return l.trim();})[0];
  if(!first)return {err:'Cole ao menos uma linha de pedido.'};
  var sep=first.indexOf(';')>=0?';':',',ok=[],prob=[],warn=[],have={},n=0;
  S.orders.forEach(function(o){have[o.id]=1;});S.history.forEach(function(h){h.orders.forEach(function(o){have[o.id]=1;});});
  lines.forEach(function(l,i){
    if(!l.trim())return;if(i===lines.indexOf(first)&&/pedido/i.test(l))return;n++;
    var p=splitCSV(l,sep),code=(p[3]||'').toUpperCase().replace(/\s/g,''),ln=i+1;
    if(!p[0]){prob.push([ln,'sem número de pedido']);return;}
    if(!code){prob.push([ln,'pedido '+p[0]+' sem código']);return;}
    if(have[p[0]]){prob.push([ln,'pedido '+p[0]+' já existe']);return;}
    var det=detect(code),canal=p[1]||det||'Outro';
    if(!det)warn.push([ln,'código '+code+' não tem formato de nenhum canal']);
    else if(p[1]&&det!==p[1])warn.push([ln,'código parece '+det+', mas a linha diz '+p[1]]);
    var no={id:p[0],canal:canal,produto:p[2]||'Sem descrição',codigo:code,coleta:normColeta(p[4],canal),etapa:0,t1:0,t2:0},qq=Math.round(Number(String(p[5]||'').replace(',','.')));if(qq>1)no.qtd=qq;if(p[6])no.rastreio=String(p[6]).toUpperCase().replace(/\s/g,'');if(!oProd(no))warn.push([ln,'produto "'+no.produto+'" não está no cadastro: não reserva estoque nem entra na separação']);ok.push(no);have[p[0]]=1;
  });
  return {ok:ok,prob:prob,warn:warn,n:n};
}
function impPrevHTML(){
  var r=ui.impPrev;if(!r)return '';
  function li(a){return a.slice(0,30).map(function(x){return '<li>'+(x[0]?'Linha '+x[0]+': ':'')+esc(x[1])+'</li>';}).join('')+(a.length>30?'<li>e mais '+(a.length-30)+'</li>':'');}
  return '<div class="card formcard" style="margin-top:14px"><h3 class="disp">Prévia</h3><p><b>'+r.ok.length+'</b> '+(r.ok.length===1?'pedido pronto':'pedidos prontos')+' para entrar'+(r.prob.length?', <b>'+r.prob.length+'</b> '+(r.prob.length===1?'aviso do que fica':'avisos do que fica')+' de fora':'')+(r.warn.length?', <b>'+r.warn.length+'</b> com alerta':'')+'.</p>'
   +(r.prob.length?'<details open><summary>Ficam de fora</summary><ul class="pl">'+li(r.prob)+'</ul></details>':'')
   +(r.warn.length?'<details><summary>Entram com alerta</summary><ul class="pl">'+li(r.warn)+'</ul></details>':'')
   +'<div class="acts"><button class="btn pri" data-act="imp-ok"'+(r.ok.length?'':' disabled')+'>Importar '+r.ok.length+' pedidos</button><button class="btn" data-act="imp-cancel">Cancelar</button></div></div>';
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
  return S.orders.filter(function(o){return o.etapa===0&&!o.saida&&!(o.eo&&o.eo.st==='impressa')&&!o.etq;})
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
function colPend(list){return list.filter(function(o){return o.etapa===2&&!o.saida;});}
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
  var vend={},bx=0;S.sales.forEach(function(s){if(s.pedido)vend[s.pedido]=1;});
  S.orders.forEach(function(o){if(o.coleta===g&&o.etapa===2&&!o.saida){o.saida={por:me?me.nome:'',em:now,destino:g};n++;
    if(S.colBaixa&&!vend[o.id]&&!o.baixa){var p=oProd(o);if(p){mov('venda',p.sku,-oQtd(o),'Pedido '+o.id+' coletado');o.baixa=true;bx+=oQtd(o);}}}});
  ui.confirm=null;save();render();renderTV();toast(n?'Coleta registrada: '+n+(n===1?' pacote':' pacotes')+' de '+g+'.'+(bx?' Estoque baixado em '+bx+' un.':''):'Nada para registrar.');
}
/* Contadores do dia */
function expCont(){
  var t0=startOfDay(Date.now()),c={ai:apFila().length,imp:0,bip:0,col:0};
  S.orders.forEach(function(o){if((o.eo&&o.eo.st==='impressa'&&o.eo.ts>=t0)||(o.etq&&o.etq>=t0))c.imp++;if(o.saida&&o.saida.em>=t0)c.col++;});
  (S.audit||[]).some(function(x){if(x.ts<t0)return true;if(x.res==='ok')c.bip++;return false;});
  return c;
}
function expTiles(){var c=expCont();return '<div class="cols"><div class="tile"><span class="sub">A imprimir</span><span class="n">'+c.ai+'</span></div><div class="tile"><span class="sub">Impressos hoje</span><span class="n">'+c.imp+'</span></div><div class="tile"><span class="sub">Bipados hoje</span><span class="n">'+c.bip+'</span></div><div class="tile"><span class="sub">Coletados hoje</span><span class="n">'+c.col+'</span></div></div>';}
function expTV(){var c=expCont();return '<div class="tv-cont">'+[['A imprimir',c.ai],['Impressos hoje',c.imp],['Bipados hoje',c.bip],['Coletados hoje',c.col]].map(function(x){return '<div><span>'+x[0]+'</span><b>'+x[1]+'</b></div>';}).join('')+'</div>';}

/* ---------- Separação, lote por gaiola, rastreio, reserva e painel do dia ---------- */
function oQtd(o){var q=Math.round(Number(o.qtd));return q>0?q:1;}
function oProd(o){return (o.sku&&prodBySku(o.sku))||prodByName(o.produto)||null;}
function oSepTag(o){var s=Math.min(o.sep||0,oQtd(o)),q=oQtd(o);if(!s)return '';return s>=q?' <span class="st s2">Separado</span>':' <span class="st low">Separação '+s+'/'+q+'</span>';}
function porGaiola(a,b){return a.coleta<b.coleta?-1:a.coleta>b.coleta?1:(a.id<b.id?-1:1);}
function sepScope(){var g=ui.sepG||'';return S.orders.filter(function(o){return o.etapa<2&&!o.saida&&(!g||o.coleta===g);}).sort(porGaiola);}
function pickList(){
  var m={},out=[];
  sepScope().forEach(function(o){
    var p=oProd(o),k=p?p.sku:'~'+o.produto,x=m[k];
    if(!x){x=m[k]={nome:p?p.nome:o.produto,sku:p?p.sku:'',ean:p?p.ean:'',saldo:p?p.saldo:null,ped:0,sep:0,n:0};out.push(x);}
    x.ped+=oQtd(o);x.sep+=Math.min(o.sep||0,oQtd(o));x.n++;
  });
  return out.sort(function(a,b){return (b.ped-b.sep)-(a.ped-a.sep)||a.nome.localeCompare(b.nome);});
}
function sepScan(raw){
  var code=String(raw||'').trim();if(!code)return;
  var p=prodByCode(code)||prodBySku(code.toUpperCase());
  if(!p){ui.sepRes={tone:'bad',title:'Não cadastrado',big:'Produto desconhecido',lines:['O código '+code+' não está no cadastro de produtos.']};fb('bad');render();return;}
  var o=sepScope().filter(function(x){var q=oProd(x);return q&&q.sku===p.sku&&(x.sep||0)<oQtd(x);})[0];
  if(!o){ui.sepRes={tone:'warn',title:'Nada a separar',big:p.nome,lines:['Nenhum pedido'+(ui.sepG?' da gaiola '+ui.sepG:'')+' ainda precisa deste produto.']};fb('warn');render();return;}
  o.sep=(o.sep||0)+1;o.sepTs=Date.now();o.sepBy=me?me.nome:'';ui.sepLast=o.id;auditLog(code,'separado',0,o.id);
  var q=oQtd(o),pr=o.sep>=q;
  ui.sepRes={tone:'ok',title:pr?'Pedido pronto':'Separação parcial',big:'Pedido '+o.id,lines:[p.nome+': '+o.sep+' de '+q+'.','Gaiola '+o.coleta+'.'+(pr?'':' Falta '+(q-o.sep)+'.')]};
  save();fb('ok');render();
}
function sepUndo(){
  var o=S.orders.filter(function(x){return x.id===ui.sepLast;})[0];ui.sepLast=null;
  if(!o||!o.sep){render();return;}
  o.sep--;ui.sepRes={tone:'warn',title:'Separação desfeita',big:'Pedido '+o.id,lines:[o.sep+' de '+oQtd(o)+' separados agora.']};save();render();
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
  var list=S.orders.filter(function(o){return o.coleta===g&&o.etapa<2&&!o.saida;}).sort(porGaiola);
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
  return (o.rastreio?'<span class="mono">'+esc(o.rastreio)+'</span> <button class="btn sm" data-act="rast-copy" data-id="'+esc(o.id)+'">Copiar</button> ':'')+'<button class="btn sm" data-act="rast-ed" data-id="'+esc(o.id)+'">'+(o.rastreio?'Editar':'Adicionar')+'</button>';
}
function copiar(t,msg){
  function ok(){toast(msg||'Copiado.');}
  try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(ok,function(){fallback();});return;}}catch(x){}
  fallback();
  function fallback(){var a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();try{document.execCommand('copy');ok();}catch(x){toast(t);}a.remove();}
}
/* Reserva de estoque */
function reservas(){
  var r={},vend={};S.sales.forEach(function(s){if(s.pedido)vend[s.pedido]=1;});
  S.orders.forEach(function(o){if(o.saida||vend[o.id])return;var p=oProd(o);if(p)r[p.sku]=(r[p.sku]||0)+oQtd(o);});
  return r;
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
   +'<div class="card"><h3 class="disp">Por operador hoje</h3>'+(ops.length?'<div class="tbl-wrap"><table><thead><tr><th>Operador</th><th>Vendas</th><th>Valor</th><th>Bipagens</th></tr></thead><tbody>'+ops.map(function(k){var x=op[k];return '<tr><td>'+esc(k)+'</td><td class="m">'+x.n+'</td><td class="m">'+brl(x.v)+'</td><td class="m">'+x.b+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="hint">Ninguém vendeu nem bipou hoje.</p>')+'</div></div>';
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
  c.pagos.push({v:Math.round(v*100)/100,ts:ts,op:me?me.nome:''});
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
  if(t.hasAttribute('data-colbaixa')){S.colBaixa=t.checked;save();render();toast(t.checked?'A coleta vai baixar o estoque.':'A coleta não mexe mais no estoque.');return;}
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
  var lines=String(t||'').replace(/^﻿/,'').split(/\r?\n/).filter(function(l){return l.trim();});
  if(!lines.length)return null;
  var sep=impSep(lines.slice(0,20).join('\n')),hi=0,best=-1;
  for(var i=0;i<Math.min(lines.length,20);i++){
    var cs=splitCSV(lines[i],sep).map(impNorm).filter(Boolean),sc=0;
    if(cs.length<3)continue;
    cs.forEach(function(c){Object.keys(IMP_SIN).some(function(k){if(IMP_SIN[k].some(function(w){return c===w||(w.length>=5&&c.indexOf(w)>=0);})){sc++;return true;}return false;});});
    if(sc>best){best=sc;hi=i;}
    if(sc>=3)break;
  }
  if(best<2)hi=0;
  var head=splitCSV(lines[hi],sep).map(function(h){return h.trim();});
  return {sep:sep,head:head,rows:lines.slice(hi+1).map(function(l){return splitCSV(l,sep);}).filter(function(r){return r.some(function(c){return String(c).trim();});})};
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
function impConverter(d){
  d=d||ui.impMap;var m=d.m,src=d.src,pac={},ordem=[],multi=0,junt=0,fora={},full=0,semCod=0;
  function cel(r,k){return m[k]==null||m[k]===''?'':String(r[m[k]]==null?'':r[m[k]]).trim();}
  d.rows.forEach(function(r){
    var id=cel(r,'pedido');if(!id)return;
    var stt=impNorm(cel(r,'status'));
    if(stt){for(var i=0;i<IMP_FORA.length;i++){if(IMP_FORA[i][0].test(stt)){fora[IMP_FORA[i][1]]=(fora[IMP_FORA[i][1]]||0)+1;return;}}}
    var envio=cel(r,'coleta');if(IMP_FULL.test(impNorm(envio))){full++;return;}
    var sku=cel(r,'sku').toUpperCase(),p=sku?prodBySku(sku):null,prod=p?p.nome:(cel(r,'produto')||sku||'Sem descrição'),q=Math.round(num(cel(r,'qtd'))),cod=cel(r,'codigo').toUpperCase().replace(/\s/g,'').replace(/\.0+$/,'');
    if(!(q>0))q=1;if(!cod)semCod++;
    var canal=impCanal(cel(r,'canal'),src)||detect(cod),key=cod||('#'+id),x=pac[key];
    if(!x){x=pac[key]={ids:[],canal:canal,cod:cod,coleta:impColeta(envio,canal),rast:cel(r,'rastreio').toUpperCase().replace(/\s/g,''),itens:{}};ordem.push(key);}
    if(x.ids.indexOf(id)<0)x.ids.push(id);
    x.itens[prod]=(x.itens[prod]||0)+q;
  });
  var out=['pedido;canal;produto;codigo;coleta;qtd;rastreio'];
  function lim(v){return String(v==null?'':v).replace(/[;\r\n"]/g,' ');}
  ordem.forEach(function(k){
    var x=pac[k],ks=Object.keys(x.itens),prod,q;
    if(ks.length===1){prod=ks[0];q=x.itens[prod];}else{prod=ks.map(function(i){return x.itens[i]+'x '+i;}).join(' + ');q=1;multi++;}
    if(x.ids.length>1)junt++;
    out.push([x.ids[0],x.canal,prod+(x.ids.length>1?' (vendas '+x.ids.join(', ')+')':''),x.cod,x.coleta,q>1?q:'',x.rast].map(lim).join(';'));
  });
  return {txt:out.join('\n'),multi:multi,junt:junt,fora:fora,full:full,semCod:semCod};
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
  var temCab=d.head.some(function(h){return /[a-zA-ZÀ-ú]{3,}/.test(h)&&!/^[A-Z]{2}\d{6,}/.test(h);});
  if(temCab&&!impPadrao(d.head)){ui.impPrev=null;ui.impMap={src:src,head:d.head,rows:d.rows,m:impAuto(d.head,src)};render();return;}
  var r=previewCSV(t);if(r.err){toast(r.err);return;}ui.impMap=null;ui.impPrev=r;render();
}
function impAplicar(){
  var d=ui.impMap;if(!d)return;
  if(d.m.pedido==null||d.m.codigo==null){toast('Escolha as colunas do número do pedido e do código bipado.');return;}
  if(!d.api){S.maps=S.maps||{};var mm={};Object.keys(d.m).forEach(function(k){if(d.m[k]!=null)mm[k]=d.head[d.m[k]];});S.maps[d.src]=mm;save();}
  var c=impConverter(),r=previewCSV(c.txt);if(r.err){toast(r.err);return;}
  if(c.multi)r.warn.unshift([0,c.multi+(c.multi===1?' pacote tem':' pacotes têm')+' mais de um produto: entram como um pacote só, sem reservar estoque']);
  if(c.junt)r.warn.unshift([0,c.junt+(c.junt===1?' pacote junta':' pacotes juntam')+' mais de uma venda com a mesma etiqueta (carrinho)']);
  var fk=Object.keys(c.fora);if(fk.length)r.prob.unshift([0,'ignoradas pelo status: '+fk.map(function(k){return c.fora[k]+' '+k;}).join(', ')]);
  if(c.full)r.prob.unshift([0,c.full+(c.full===1?' venda é':' vendas são')+' do Full/FBA: quem envia é o marketplace, não entra na expedição']);
  if(d.extra)d.extra.forEach(function(x){r.prob.push(x);});
  if(d.resta)r.warn.unshift([0,'faltam '+d.resta+' pedidos: busque de novo para trazer o restante']);
  r.src=d.src;ui.impMap=null;ui.impPrev=r;render();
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
    function pronto(t){ui.impText=t;var el=$('#csv');if(el)el.value=t;toast('Arquivo carregado: '+file.name+'. Toque em Conferir.');}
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
/* Romaneio impresso */
function romPrint(date,orders){
  if(!orders.length){toast('Nenhum pacote conferido.');return;}
  $('#printArea').innerHTML='<div class="romdoc"><h2>Romaneio de '+fmtDate(date)+' — '+esc(S.loja||'Skannio')+'</h2>'+romaneioHTML(date,orders)+'</div>';
  $('#pageStyle').textContent='@page{size:A4;margin:10mm}';
  ui.gTitle=document.title;document.title='Romaneio '+date+' - '+orders.length+' pacotes';
  document.body.classList.add('prt-on');
  try{window.print();}catch(x){document.body.classList.remove('prt-on');$('#printArea').innerHTML='';document.title=ui.gTitle;ui.gTitle=null;toast('A impressão está bloqueada aqui.');}
}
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
  function hit(code){code=String(code||'').trim();if(!code)return;var t=Date.now();if(code===last&&t-lastT<2500)return;last=code;lastT=t;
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
  if(a==='scan-undo'){undoScan();return;}
  if(a==='scan-pick'){scan(b.getAttribute('data-code'),id);focusScan();return;}
  if(a==='ped-back'){voltarEtapa(id);return;}
  if(a==='tbl-csv'){tblCsv();return;}
  if(a==='imp-ok'){var r=ui.impPrev;if(!r)return;S.orders=S.orders.concat(r.ok);S.connLog=S.connLog||{};S.connLog[r.src||ui.impSrc||'csv']={ts:Date.now(),n:r.ok.length};ui.impText='';S.lastImport={ts:Date.now(),ids:r.ok.map(function(o){return o.id;})};ui.impPrev=null;save();ui.sub.pedidos='l';render();toast(r.ok.length+' pedidos importados');return;}
  if(a==='imp-cancel'){ui.impPrev=null;render();return;}
  if(a==='imp-undo'){var li=S.lastImport;if(!li)return;var n0=S.orders.length;S.orders=S.orders.filter(function(o){return !(li.ids.indexOf(o.id)>=0&&o.etapa===0);});var rem=n0-S.orders.length;S.lastImport=null;save();render();toast(rem+' pedidos removidos');return;}
  if(a==='pa-yes'){printAnswer(true);return;}
  if(a==='ap-now'){apRodar(true);return;}
  if(a==='lote-g'){loteGaiola(b.getAttribute('data-g'));return;}
  if(a==='pick-print'){pickPrint();return;}
  if(a==='sep-undo'){sepUndo();return;}
  if(a==='rast-ed'){ui.rastEd=id;render();var ri=document.querySelector('[data-rast]');if(ri)ri.focus();return;}
  if(a==='rast-copy'){var ro=S.orders.filter(function(x){return x.id===id;})[0];if(ro&&ro.rastreio)copiar(ro.rastreio,'Rastreio copiado.');return;}
  if(a==='ped-cancel'){ui.confirm='pc:'+id;render();return;}
  if(a==='ped-cancel-do'){var co=S.orders.filter(function(x){return x.id===id;})[0];if(co&&co.etapa<2&&!co.saida){S.orders=S.orders.filter(function(x){return x!==co;});auditLog(co.codigo,'cancelado',co.etapa,co.id);ui.confirm=null;save();render();renderTV();toast('Pedido '+id+' cancelado. A reserva de estoque foi liberada.');}return;}
  if(a==='col-ask'){ui.confirm='col:'+b.getAttribute('data-g');render();return;}
  if(a==='col-cancel'){ui.confirm=null;render();return;}
  if(a==='col-do'){colRegistrar(b.getAttribute('data-g'));return;}
  if(a==='pa-no'){printAnswer(false);return;}
  if(a==='rom-print'){var key=b.getAttribute('data-key');if(key==='today')romPrint(todayISO(),S.orders.filter(function(o){return o.etapa===2;}));else{var h=S.history.filter(function(x){return String(x.id)===key;})[0];if(h)romPrint(h.date,h.orders);}return;}
  if(a==='audit-csv'){csvDown('Log de bipagens '+todayISO(),['Data','Hora','Codigo','Pedido','Etapa','Resultado','Usuario'],(S.audit||[]).map(function(x){var d=new Date(x.ts);return [d.toLocaleDateString('pt-BR'),d.toLocaleTimeString('pt-BR'),x.code,x.pedido,x.stage,x.res,x.op];}));return;}
  if(a==='cam-open'){camOpen(b.closest('form'));return;}
  if(a==='cam-close'){camClose();return;}
  if(a==='load-bak'){try{var raw=localStorage.getItem(S._corrupt);if(raw)eoSave('Dados corrompidos Skannio '+todayISO()+'.txt',raw,'text/plain');}catch(x){}return;}
});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&cam)camClose();});

/* ---------- Eventos ---------- */
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-act]');if(!b||b.tagName==='INPUT')return;
  var a=b.getAttribute('data-act'),v=b.getAttribute('data-v');
  if(a==='lmodo'){loginModo=v;ui.nvLojas=null;showLogin();return;}
  if(a==='nvl-loja'){nvLoginLoja(b.getAttribute('data-id'));return;}
  if(a==='showpw'){var i=$('#l_pw');i.type=i.type==='password'?'text':'password';b.textContent=i.type==='password'?'Mostrar':'Ocultar';return;}
  if(!me)return;
  if(a==='logout'){logout();return;}
  if(a==='nav'){if(cam)camClose();if(allowed(v)){ui.view=v;ui.confirm=null;ui.userAct=null;ui.q='';ui.st='';ui.res2=null;ui.fq='';ui.ff='';render();}return;}
  if(a==='sub'){ui.sub[b.getAttribute('data-view')]=b.getAttribute('data-id');ui.confirm=null;ui.userAct=null;ui.res2=null;ui.fq='';ui.ff='';render();return;}
  if(a==='stage'){if(me.perfil==='admin'){S.stage=Number(v);ui.res=null;save();render();}return;}
  if(a==='sound'){S.sound=!S.sound;save();render();return;}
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
    var o=S.orders.filter(function(x){return x.etapa===stage()-1;})[0];
    if(o)scan(o.codigo);else{ui.res={tone:'warn',title:'Sem pedidos nesta etapa',big:'Nada a bipar',lines:['Importe novos pedidos ou use a outra etapa.']};renderRes();}
    focusScan();return;
  }
  if(a==='sim-bad'){scan('0000000000X');focusScan();return;}
  if(a==='msg-del'){S.messages.splice(Number(b.getAttribute('data-i')),1);save();render();return;}
  if(a==='imp-model'){$('#csv').value=MODELO;return;}
  if(a==='imp-do'){impConferir();return;}
  if(a==='impm-ok'){impAplicar();return;}
  if(a==='impm-x'){ui.impMap=null;render();return;}
  if(a==='close-ask'){ui.confirm='close';render();return;}
  if(a==='close-cancel'){ui.confirm=null;render();return;}
  if(a==='close-do'){
    var done=S.orders.filter(function(o){return o.etapa===2;}),rest=S.orders.filter(function(o){return o.etapa<2;});
    var h={id:Date.now(),date:todayISO(),closedAt:Date.now(),orders:done,pendentes:rest.length,scans:S.scans.length,operador:me.nome,autoLog:S.autoLog||[]};
    S.history.unshift(h);S.autoLog=[];if(S.autoPrint)S.autoPrint.bloq=false;S.orders=rest;S.scans=[];ui.res=null;ui.confirm=null;ui.lastClosed=h.id;save();render();renderTV();return;
  }
  if(a==='copy-rom'){
    var key=b.getAttribute('data-key');
    if(key==='today')copy(romaneioText(todayISO(),S.orders.filter(function(o){return o.etapa===2;})));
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
  if(a==='cx-ed'){ui.cxEd=cid;render();return;}
  if(a==='cx-ed-x'){ui.cxEd='-'+cid;render();return;}
  if(a==='cx-cb'){copiar(CX_CB,'Link de retorno copiado.');return;}
  if(a==='cx-desc'){ui.confirm='cx:'+cid;render();return;}
  if(a==='cx-desc-do'){ui.confirm=null;cxChamar({acao:'desconectar',conector:cid}).then(function(){toast('Conexão removida. As chaves foram apagadas da nuvem.');if(S.cxAuto)delete S.cxAuto[cid];save();cx.carregado=false;cxCarregar();},function(e){toast(e.message);});render();return;}
  if(a==='go-etq'){ui.view='etq';ui.sub.etq='of';render();return;}
  if(a==='map-reset'){if(S.maps)delete S.maps[b.getAttribute('data-id')];save();render();toast('Colunas esquecidas. Na próxima importação o app reconhece de novo.');return;}
  if(a==='go-import'){ui.view='pedidos';ui.sub.pedidos='imp';var gi=b.getAttribute('data-id');if(gi&&IMP_ORIG[gi])ui.impSrc=gi;ui.impMap=null;ui.impPrev=null;render();return;}
  if(a==='reset-ask'||a==='empty-ask'){ui.confirm=a==='reset-ask'?'reset':'empty';render();return;}
  if(a==='empty-ask-top'){ui.view='int';ui.sub.int='d';ui.confirm='empty';render();return;}
  if(a==='reset-do'){var s=seed();S.orders=s.orders;S.products=s.products;S.sales=s.sales;S.returns=s.returns;S.movs=s.movs;S.scans=[];S.sample=true;S.fornecedores=null;gNorm();ui.res=null;ui.confirm=null;freshModels();save();render();renderTV();return;}
  if(a==='empty-do'){S.orders=[];S.products=[];S.sales=[];S.returns=[];S.movs=[];S.scans=[];S.fornecedores=[];S.compras=[];S.contas=[];S.sample=false;ui.res=null;ui.confirm=null;freshModels();save();render();renderTV();return;}
  if(a==='ent-sim'){if(!S.products.length){toast('Cadastre produtos primeiro.');return;}entScan(S.products[Math.floor(Math.random()*S.products.length)].ean);return;}
  if(a==='ent-del'){ui.ent.splice(Number(b.getAttribute('data-i')),1);render();return;}
  if(a==='ent-clear'){ui.ent=[];ui.res2=null;render();return;}
  if(a==='ent-do'){entDo();return;}
  if(a==='go-newprod'){ui.np={ean:ui.entUnknown};ui.sub.est='n';ui.res2=null;render();return;}
  if(a==='cart-sim'){if(!S.products.length){toast('Cadastre produtos primeiro.');return;}cartScan(S.products[Math.floor(Math.random()*S.products.length)].ean);return;}
  if(a==='cart-q'){var ci=Number(b.getAttribute('data-i')),cl=ui.cart[ci];if(cl){cl.qtd+=Number(b.getAttribute('data-d'));if(cl.qtd<1)ui.cart.splice(ci,1);}render();return;}
  if(a==='cart-del'){ui.cart.splice(Number(b.getAttribute('data-i')),1);render();return;}
  if(a==='cart-clear'){ui.cart=[];ui.res2=null;render();return;}
  if(a==='cart-do'){var falt=ui.cart.filter(function(l){var p=prodBySku(l.sku);return p&&p.saldo<l.qtd;});if(falt.length&&ui.confirm!=='cart'){ui.confirm='cart';render();return;}ui.confirm=null;cartDo();return;}
  if(a==='dev-sim'){
    var pool=S.orders.filter(function(x){return x.etapa===2;});S.history.forEach(function(h){pool=pool.concat(h.orders);});
    if(!pool.length){toast('Nenhum pedido enviado para simular.');return;}
    devScan(pool[Math.floor(Math.random()*pool.length)].codigo);return;
  }
  if(a==='foto-del'){var fi=Number(b.getAttribute('data-i')),fid=ui.devFotos[fi];if(fid){fotoDelId(fid);ui.devFotos.splice(fi,1);render();}return;}
  if(a==='foto-ver'){openFotos(b.getAttribute('data-id'));return;}
  if(a==='foto-close'){$('#fotoModal').hidden=true;return;}
  if(a==='dev-fin'){devFin(b.getAttribute('data-id'),b.getAttribute('data-d'));return;}
  if(me.perfil!=='admin')return;
  if(a==='user-pw'){ui.userAct={id:b.getAttribute('data-id'),mode:'pw'};render();var n=$('#npw');if(n)n.focus();return;}
  if(a==='user-del'){ui.userAct={id:b.getAttribute('data-id'),mode:'del'};render();return;}
  if(a==='user-cancel'){ui.userAct=null;render();return;}
  if(a==='user-del-do'){
    var id=b.getAttribute('data-id'),u=users.filter(function(x){return x.id===id;})[0];
    if(!u||u.id===me.id)return;
    users=users.filter(function(x){return x.id!==id;});saveUsers();ui.userAct=null;render();toast('Usuário removido');return;
  }
});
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
  if(mm==='dev.sku'){render();return;}
  if(mm)return;
  if(t.id==='ff'){ui.ff=t.value;refreshRows();return;}
  if(t.id==='devFoto'){if(t.files&&t.files.length)addFotos(t.files);return;}
  if(t.getAttribute&&t.getAttribute('data-act')==='entqty'){var li=ui.ent[Number(t.getAttribute('data-i'))];if(li){li.qtd=Math.max(1,Math.round(Number(t.value))||1);render();}return;}
  if(t.id==='stf'){ui.st=t.value;var r=rowsHTML();$('#tbody').innerHTML=r.html;$('#cnt').textContent=r.total+' pedidos'+(r.total>150?' (mostrando 150)':'');return;}
  if(t.getAttribute&&t.getAttribute('data-act')==='interest'){S.interest[t.getAttribute('data-id')]=t.checked;save();return;}
  if(t.id==='csvFile'&&t.files&&t.files[0]){impArquivo(t.files[0]);t.value='';}
});
document.addEventListener('input',function(e){
  var t=e.target;
  if(t.id==='eq'){ui.eq=t.value;etqRefresh(true);return;}
  if(t.id==='eoq'){ui.oq=t.value;eoRefresh(true);return;}
  if(t.id==='eloja'){S.loja=t.value;save();var pv=$('#eprev');if(pv)pv.innerHTML=etqPrevHTML();return;}
  if(setModel(t))return;
  if(t.id==='fq'){ui.fq=t.value;refreshRows();return;}
  if(t.id==='q'){ui.q=t.value;var r=rowsHTML();$('#tbody').innerHTML=r.html;$('#cnt').textContent=r.total+' pedidos'+(r.total>150?' (mostrando 150)':'');}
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
  if(!me)return;
  if(id==='scanForm'){var i=$('#scanIn');var v=i.value;i.value='';scan(v);focusScan();return;}
  if(id==='entForm'||id==='vndForm'||id==='devForm'){
    var i2=f.querySelector('input'),v2=i2.value;i2.value='';
    if(id==='entForm')entScan(v2);else if(id==='vndForm')cartScan(v2);else devScan(v2);
    return;
  }
  if(kind==='newprod'){doNewProd();return;}
  if(kind==='devreg'){
    var d=ui.dev,pr=d.sku?prodBySku(d.sku):null;
    if(!(d.pedido||'').trim()&&!pr&&!(d.livre||'').trim()){toast('Informe o pedido ou o produto.');return;}
    var rt={id:'D'+Date.now().toString(36).toUpperCase()+Math.floor(Math.random()*1296).toString(36).toUpperCase(),ts:Date.now(),pedido:(d.pedido||'').trim(),codigo:d.codigo||'',canal:d.canal,sku:pr?pr.sku:'',produto:pr?pr.nome:((d.livre||'').trim()||'Produto não cadastrado'),motivo:d.motivo,condicao:d.condicao,destino:d.destino,obs:(d.obs||'').trim(),valor:pr?pr.preco:0,status:d.destino==='analise'?'Em análise':'Concluída',fotos:ui.devFotos.slice(),op:me.nome};
    S.returns.unshift(rt);
    if(rt.destino==='estoque'&&rt.sku)mov('devolucao',rt.sku,1,rt.id);
    ui.dev=newDev();ui.devFotos=[];
    ui.res2={tone:'ok',title:'Devolução registrada',big:rt.produto,lines:[lbl(DESTS,rt.destino)+(rt.destino==='estoque'&&rt.sku?'. Saldo +1.':'.')]};
    save();fb('ok');render();return;
  }
  if(id==='msgForm'){var m=$('#msgIn').value.trim();if(m){S.messages.push(m);save();render();renderTV();}return;}
  if(kind==='newuser'&&me.perfil==='admin'){
    var nome=$('#nu_nome').value.trim(),l=$('#nu_login').value.trim().toLowerCase(),pw=$('#nu_pw').value,pf=$('#nu_perfil').value;
    if(nome.length<2){showErr('#nu_err','Informe o nome.');return;}
    if(!validLogin(l)){showErr('#nu_err','Usuário: 3 a 24 caracteres, só letras minúsculas, números, ponto, hífen ou sublinhado.');return;}
    if(users.some(function(u){return u.login===l;})){showErr('#nu_err','Já existe um usuário com esse nome de acesso.');return;}
    if(!pwOk(pw)){showErr('#nu_err',PW_MSG);return;}
    makeUser(nome,l,pw,pf).then(function(u){users.push(u);saveUsers();ui.sub.users='e';render();toast('Usuário '+l+' criado');});
    return;
  }
  if(kind==='userpw'&&me.perfil==='admin'){
    var uid=f.getAttribute('data-id'),np=$('#npw').value,uu=users.filter(function(x){return x.id===uid;})[0];
    if(!uu)return;
    if(!pwOk(np)){toast(PW_MSG);return;}
    var salt=newSalt();hashPw(np,salt).then(function(h){uu.salt=salt;uu.hash=h;saveUsers();ui.userAct=null;render();toast('Senha de '+uu.nome+' alterada');});
    return;
  }
  if(kind==='mypw'){
    var old=$('#mp_old').value,n1=$('#mp_new').value,n2=$('#mp_new2').value;
    if(!pwOk(n1)){showErr('#mp_err',PW_MSG);return;}
    if(n1!==n2){showErr('#mp_err','As senhas novas não conferem.');return;}
    hashPw(old,me.salt).then(function(h){
      if(h!==me.hash){showErr('#mp_err','A senha atual está incorreta.');return;}
      var salt=newSalt();
      return hashPw(n1,salt).then(function(h2){me.salt=salt;me.hash=h2;saveUsers();render();toast('Senha alterada');});
    });
  }
});
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&!$('#fotoModal').hidden){$('#fotoModal').hidden=true;return;}
  if(e.key==='Escape'&&ui.tvOpen){closeTV();return;}
  if(me&&!ui.tvOpen&&e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    var tg=e.target&&e.target.tagName;
    if(tg!=='INPUT'&&tg!=='TEXTAREA'&&tg!=='SELECT')focusScan();
  }
});
window.addEventListener('storage',function(e){
  if(e.key===UKEY){
    users=loadUsers();
    if(me){var still=users.filter(function(u){return u.id===me.id;})[0];if(!still){logout();return;}me=still;}
    else if($('#login')&&!$('#login').hidden){showLogin();}
    return;
  }
  if(e.key!==KEY||!e.newValue||!me)return;
  try{S=JSON.parse(e.newValue);}catch(x){return;}
  S.products=S.products||[];S.sales=S.sales||[];S.returns=S.returns||[];S.movs=S.movs||[];S.history=S.history||[];S.scans=S.scans||[];S.messages=S.messages||[];S.interest=S.interest||{};gNorm();
  renderTV();
  var busy=/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'');
  if(ui.view==='bip')updateBip();else if(['painel','compras','fin','gaiolas','fechar','int','dev','est','vendas'].indexOf(ui.view)>=0&&!ui.confirm&&!busy)render();
});
function net(){var on=navigator.onLine!==false;var el=$('#net');el.className='pill'+(on?'':' off');el.lastChild.textContent=on?'Online':'Sem internet, salvando neste aparelho';}
window.addEventListener('online',net);window.addEventListener('offline',net);
window.addEventListener('hashchange',function(){if(me&&location.hash==='#tv')openTV();});

/* ---------- Nuvem (Supabase): conta, loja, equipe e sincronização ---------- */
var NV_URL='https://muxmijnmvuixvdtrvnia.supabase.co',NV_KEY='sb_publishable_PT6P1GGBpoZTS9C8agGOWg_8aOMDFPz',NV_STORE='skannio.nuvem.v1';
var NV_COLS={orders:'id',products:'sku',sales:'id',returns:'id',history:'id',fornecedores:'id',compras:'id',contas:'id',movs:null,scans:null,audit:null};
var NV_FORA={_corrupt:1,lastImport:1,autoPrint:1,cxAuto:1,cxUlt:1};
var nv={cli:null,user:null,lojas:[],membros:[],convites:[],st:'off',msg:'',busy:false,ch:null,t:null,pend:false,aba:'entrar',conf:null,
  cfg:(function(){try{return JSON.parse(localStorage.getItem(NV_STORE))||{};}catch(e){return {};}})()};
nv.cfg.snap=nv.cfg.snap||{};
function nvGuardar(){try{localStorage.setItem(NV_STORE,JSON.stringify(nv.cfg));}catch(e){}}
var nvP=null;
function nvLib(){if(window.supabase&&window.supabase.createClient)return Promise.resolve(window.supabase);if(nvP)return nvP;
  nvP=new Promise(function(res,rej){var s=document.createElement('script');s.src='vendor/supabase/supabase.js';s.onload=function(){window.supabase?res(window.supabase):rej(new Error('lib'));};s.onerror=function(){nvP=null;s.remove();rej(new Error('Não consegui carregar a biblioteca da nuvem.'));};document.head.appendChild(s);});return nvP;}
function nvCli(){if(nv.cli)return Promise.resolve(nv.cli);return nvLib().then(function(sb){nv.cli=sb.createClient(NV_URL,NV_KEY,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'skannio.auth'}});
  nv.cli.auth.onAuthStateChange(function(ev,ses){var u=ses&&ses.user||null;if((u&&u.id)!==(nv.user&&nv.user.id)){nv.user=u;if(!u)nvParar();}});return nv.cli;});}
function nvErr(e){var m=(e&&(e.message||e.error_description))||String(e||'');
  if(/Invalid login/i.test(m))return 'E-mail ou senha incorretos.';
  if(/Email not confirmed/i.test(m))return 'Confirme o e-mail antes de entrar: abra o link que chegou na sua caixa.';
  if(/already registered/i.test(m))return 'Esse e-mail já tem conta. Use Entrar.';
  if(/Password should be/i.test(m))return 'A senha precisa ter pelo menos 6 caracteres.';
  if(/Failed to fetch|NetworkError|network/i.test(m))return 'Sem conexão com a nuvem agora. Os dados continuam salvos neste aparelho.';
  if(/duplicate key/i.test(m))return 'Esse e-mail já foi convidado.';
  return m||'Algo deu errado na nuvem.';}
function nvSet(st,msg){nv.st=st;nv.msg=msg||'';var sf=document.querySelector('.sidefoot');if(sf)sf.textContent=nv.cfg.loja&&st!=='off'?'Dados na nuvem da loja '+(nv.cfg.lojaNome||'')+'. '+nvRot()+'.':'Os dados ficam salvos neste aparelho.';var el=$('#nvPill');if(el){el.textContent=nvRot();el.className='nvpill '+st;}if(me&&ui.view==='int'&&cur('int','c')==='n'&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||''))render();}
function nvRot(){return {off:'Nuvem desligada',sync:'Sincronizando…',ok:'Nuvem em dia',offline:'Nuvem sem conexão, guardando aqui',err:'Nuvem com erro'}[nv.st]||'';}

/* chave de cada registro */
function nvChave(col,o){var k=NV_COLS[col];if(k)return o&&o[k]!=null?String(o[k]):'';
  return [o.ts,o.code||o.sku||'',o.tipo||o.stage||'',o.ref||o.pedido||'',o.qtd!=null?o.qtd:o.res||'',o.op||''].join('|');}
function nvHash(s){var h=5381;for(var i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return (h>>>0).toString(36)+s.length.toString(36);}
function nvGeral(){var o={};Object.keys(S).forEach(function(k){if(!(k in NV_COLS)&&!NV_FORA[k])o[k]=S[k];});return o;}
function nvMapa(){var m={};
  Object.keys(NV_COLS).forEach(function(col){var mc={};(S[col]||[]).forEach(function(o){var k=nvChave(col,o);if(k)mc[k]=o;});m[col]=mc;});
  m._geral={geral:nvGeral()};return m;}

/* envio: só o que mudou desde a última vez */
function nvAgendar(){if(!nv.cfg.loja||!nv.user)return;clearTimeout(nv.t);nv.t=setTimeout(nvEnviar,1200);}
function nvEnviar(){
  if(!nv.cfg.loja||!nv.user||!nv.cli)return Promise.resolve();
  if(nv.busy){nv.pend=true;return Promise.resolve();}
  var m=nvMapa(),snap=nv.cfg.snap,rows=[],novo={};
  Object.keys(m).forEach(function(col){var sc=snap[col]||{},nc={};
    Object.keys(m[col]).forEach(function(k){var h=nvHash(JSON.stringify(m[col][k]));nc[k]=h;if(sc[k]!==h)rows.push({loja_id:nv.cfg.loja,colecao:col,chave:k,dados:m[col][k],excluido:false});});
    Object.keys(sc).forEach(function(k){if(!(k in nc))rows.push({loja_id:nv.cfg.loja,colecao:col,chave:k,dados:{},excluido:true});});
    novo[col]=nc;});
  if(!rows.length){if(nv.st!=='ok')nvSet('ok');return Promise.resolve();}
  if(navigator.onLine===false){nvSet('offline');return Promise.resolve();}
  nv.busy=true;nvSet('sync');
  var lotes=[];for(var i=0;i<rows.length;i+=400)lotes.push(rows.slice(i,i+400));
  return lotes.reduce(function(p,l){return p.then(function(){return nv.cli.from('registros').upsert(l,{onConflict:'loja_id,colecao,chave'}).then(function(r){if(r.error)throw r.error;});});},Promise.resolve())
   .then(function(){nv.cfg.snap=novo;nvGuardar();nv.busy=false;nvSet('ok');if(nv.pend){nv.pend=false;nvEnviar();}})
   .catch(function(e){nv.busy=false;var off=/fetch|network/i.test(String(e&&e.message));nvSet(off?'offline':'err',nvErr(e));});
}

/* recebimento */
var NV_ORD={sales:1,returns:1,movs:1,scans:1,audit:1,history:1,compras:1};
function nvAplicar(rows,quieto){
  if(!rows.length)return;var mexeu={};
  rows.forEach(function(r){
    var col=r.colecao,k=r.chave,snap=nv.cfg.snap[col]=nv.cfg.snap[col]||{};
    if(col==='_geral'){if(r.excluido)return;var g=r.dados||{};Object.keys(g).forEach(function(x){if(!(x in NV_COLS)&&!NV_FORA[x])S[x]=g[x];});snap[k]=nvHash(JSON.stringify(nvGeral()));mexeu._geral=1;return;}
    if(!(col in NV_COLS))return;
    var arr=S[col]=S[col]||[],idx=-1;for(var i=0;i<arr.length;i++){if(nvChave(col,arr[i])===k){idx=i;break;}}
    if(r.excluido){if(idx>=0)arr.splice(idx,1);delete snap[k];}
    else{if(idx>=0)arr[idx]=r.dados;else arr.push(r.dados);snap[k]=nvHash(JSON.stringify(r.dados));}
    mexeu[col]=1;
  });
  Object.keys(mexeu).forEach(function(c){if(NV_ORD[c])S[c].sort(function(a,b){return (b.ts||0)-(a.ts||0);});});
  if(mexeu._geral)snapGeral();
  S.products=S.products||[];S.sales=S.sales||[];S.returns=S.returns||[];S.movs=S.movs||[];S.history=S.history||[];S.scans=S.scans||[];S.messages=S.messages||[];S.interest=S.interest||{};gNorm();
  nvGuardar();
  try{localStorage.setItem(KEY,JSON.stringify(S));}catch(e){}
  if(!me||quieto)return;
  renderTV();
  var busy=/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'');
  if(ui.view==='bip')updateBip();else if(!ui.confirm&&!busy)render();
}
function snapGeral(){nv.cfg.snap._geral={geral:nvHash(JSON.stringify(nvGeral()))};}
function nvBaixar(tudo){
  var desde=tudo?null:nv.cfg.ult,acc=[];
  function pag(de){var q=nv.cli.from('registros').select('colecao,chave,dados,excluido,atualizado_em').eq('loja_id',nv.cfg.loja).order('atualizado_em',{ascending:true}).range(de,de+999);
    if(desde)q=q.gt('atualizado_em',new Date(new Date(desde).getTime()-5000).toISOString());
    return q.then(function(r){if(r.error)throw r.error;acc=acc.concat(r.data);return r.data.length===1000?pag(de+1000):acc;});}
  return pag(0).then(function(rows){if(rows.length)nv.cfg.ult=rows[rows.length-1].atualizado_em;return rows;});
}
function nvOuvir(){
  if(nv.ch)nv.cli.removeChannel(nv.ch);
  nv.ch=nv.cli.channel('loja-'+nv.cfg.loja).on('postgres_changes',{event:'*',schema:'public',table:'registros',filter:'loja_id=eq.'+nv.cfg.loja},function(p){
    var r=p.new;if(!r||!r.colecao)return;if(r.atualizado_em&&(!nv.cfg.ult||r.atualizado_em>nv.cfg.ult))nv.cfg.ult=r.atualizado_em;
    var sc=nv.cfg.snap[r.colecao]||{};if(!r.excluido&&sc[r.chave]===nvHash(JSON.stringify(r.dados)))return;
    nvAplicar([r]);
  }).subscribe(function(s){if(s==='CHANNEL_ERROR'||s==='TIMED_OUT')nvSet('offline');});
}
function nvParar(){if(nv.ch&&nv.cli)nv.cli.removeChannel(nv.ch);nv.ch=null;nvSet('off');}

/* liga a sincronização de uma loja já escolhida */
function nvLigar(){
  if(!nv.cfg.loja||!nv.user)return Promise.resolve();
  nvSet('sync');
  return nvBaixar(false).then(function(rows){nvAplicar(rows);nvOuvir();return nvEnviar();}).catch(function(e){nvSet(/fetch|network/i.test(String(e&&e.message))?'offline':'err',nvErr(e));});
}
/* primeira conexão do aparelho a uma loja */
function nvEntrarLoja(id,nome,modo){
  nv.cfg.loja=id;nv.cfg.lojaNome=nome;nv.cfg.ult=null;nv.cfg.snap={};nvGuardar();nvSet('sync');
  return nvBaixar(true).then(function(rows){
    var vivos=rows.filter(function(r){return !r.excluido;});
    if(modo==='enviar'||!vivos.length){if(modo!=='enviar'&&S.sample){Object.keys(NV_COLS).forEach(function(c){S[c]=[];});}S.sample=false;return nvEnviar().then(function(){nvOuvir();toast('Dados deste aparelho enviados para a loja '+nome+'.');});}
    Object.keys(NV_COLS).forEach(function(c){S[c]=[];});
    nvAplicar(vivos);S.sample=false;nvOuvir();toast('Dados da loja '+nome+' baixados para este aparelho.');return nvEnviar();
  }).catch(function(e){nvSet('err',nvErr(e));toast(nvErr(e));});
}
function nvCarregar(){
  return nv.cli.rpc('aceitar_convites').then(function(r){if(r.data>0)toast('Convite aceito: você entrou em '+r.data+' loja(s).');
    return nv.cli.from('lojas').select('id,nome,criado_em').order('criado_em');}).then(function(r){if(r.error)throw r.error;nv.lojas=r.data||[];
    if(nv.cfg.loja&&!nv.lojas.some(function(l){return l.id===nv.cfg.loja;})){nv.cfg.loja=null;nv.cfg.snap={};nvGuardar();nvParar();}
    return nv.cfg.loja?nvEquipe():null;}).catch(function(e){nv.msg=nvErr(e);});
}
function nvEquipe(){return Promise.all([nv.cli.from('membros').select('user_id,email,papel').eq('loja_id',nv.cfg.loja),nv.cli.from('convites').select('id,email,papel').eq('loja_id',nv.cfg.loja)])
  .then(function(rs){nv.membros=rs[0].data||[];nv.convites=rs[1].data||[];});}
function nvSouAdmin(){var u=nv.user&&nv.user.id;return nv.membros.some(function(m){return m.user_id===u&&m.papel==='admin';});}
function nvIniciar(){
  if(!nv.cfg.usar)return;
  nvCli().then(function(c){return c.auth.getSession();}).then(function(r){nv.user=r.data&&r.data.session&&r.data.session.user||null;
    if(!nv.user){nvSet('off');return;}
    return nvCarregar().then(nvLigar);}).catch(function(){nvSet('offline');});
}
window.addEventListener('online',function(){if(nv.cfg.loja&&nv.user)nvLigar();});

/* tela */
function nvView(){
  var b='<div class="note"><b>Nuvem.</b> Liga vários aparelhos à mesma loja: o que um bipa ou cadastra aparece nos outros em segundos. Sem internet o app continua salvando aqui e envia quando a conexão volta.</div>';
  if(!nv.cli&&!nv.cfg.usar)return b+'<div class="card formcard"><h3 class="disp">Ativar a nuvem</h3><p class="hint">Crie uma conta com seu e-mail. Essa conta é só da nuvem; os usuários do app continuam como estão.</p><div class="acts"><button class="btn pri" data-act="nv-ativar">Ativar</button></div></div>';
  if(!nv.cli)return b+'<p class="hint">Carregando…</p>';
  if(!nv.user){var cad=nv.aba==='criar';
    return b+'<form class="card formcard" data-form="nv-auth" novalidate><div class="acts" style="margin-bottom:6px"><button type="button" class="btn sm'+(cad?'':' pri')+'" data-act="nv-aba" data-v="entrar">Entrar</button><button type="button" class="btn sm'+(cad?' pri':'')+'" data-act="nv-aba" data-v="criar">Criar conta</button></div>'
      +'<div class="form2"><label class="field"><span>E-mail</span><input id="nv_email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false"></label>'
      +'<label class="field"><span>Senha</span><input id="nv_pw" type="password" autocomplete="'+(cad?'new-password':'current-password')+'"></label></div>'
      +(nv.msg?'<div class="err">'+esc(nv.msg)+'</div>':'')
      +'<div class="acts"><button class="btn pri" type="submit"'+(nv.busy?' disabled':'')+'>'+(cad?'Criar conta':'Entrar')+'</button></div></form>';}
  b+='<div class="card formcard"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><span>Conta: <b>'+esc(nv.user.email)+'</b></span><span class="nvpill '+nv.st+'" id="nvPill">'+nvRot()+'</span><button class="btn sm" data-act="nv-sair">Sair da nuvem</button></div>'+(nv.msg&&nv.st==='err'?'<div class="err" style="margin-top:8px">'+esc(nv.msg)+'</div>':'')+'</div>';
  if(!nv.cfg.loja){
    var c=nv.conf;
    b+='<div class="card formcard" style="margin-top:14px"><h3 class="disp">Escolha a loja deste aparelho</h3>';
    if(c)b+='<div class="confirm"><span>'+(c.modo==='enviar'?'Enviar os dados deste aparelho para a loja <b>'+esc(c.nome)+'</b>?':'Trocar os dados deste aparelho pelos da loja <b>'+esc(c.nome)+'</b>? Se a loja estiver vazia, os dados daqui sobem para ela. Baixe um backup antes, se quiser guardar o que está aqui.')+(S.sample&&c.modo==='enviar'?' Este aparelho está com dados de exemplo: eles também vão subir.':'')+'</span><button class="btn pri" data-act="nv-loja-do">Confirmar</button><button class="btn" data-act="nv-loja-x">Cancelar</button></div>';
    else{
      b+=nv.lojas.length?'<div class="tbl-wrap"><table style="min-width:360px"><thead><tr><th>Loja</th><th></th></tr></thead><tbody>'+nv.lojas.map(function(l){return '<tr><td>'+esc(l.nome)+'</td><td><button class="btn sm pri" data-act="nv-loja" data-id="'+l.id+'">Usar neste aparelho</button></td></tr>';}).join('')+'</tbody></table></div>':'<p class="hint">Você ainda não está em nenhuma loja. Crie a sua, ou peça para o dono da loja convidar o seu e-mail e toque em Atualizar.</p>';
      b+='<form class="addrow" data-form="nv-nova" style="margin-top:12px"><input id="nv_loja" type="text" maxlength="80" placeholder="Nome da nova loja" aria-label="Nome da nova loja" value="'+esc(S.loja||'')+'"><button class="btn" type="submit">Criar loja e enviar os dados daqui</button><button class="btn" type="button" data-act="nv-atualizar">Atualizar</button></form>';
    }
    return b+'</div>';
  }
  var adm=nvSouAdmin();
  b+='<div class="card formcard" style="margin-top:14px"><h3 class="disp">Loja: '+esc(nv.cfg.lojaNome||'')+'</h3>'
    +'<div class="acts"><button class="btn" data-act="nv-sync">Sincronizar agora</button>'+(nv.conf&&nv.conf.modo==='desligar'?'<span class="confirm" style="margin:0"><span>Desligar este aparelho da loja? Os dados ficam aqui, mas param de sincronizar.</span><button class="btn bad" data-act="nv-desligar-do">Desligar</button><button class="btn" data-act="nv-loja-x">Cancelar</button></span>':'<button class="btn" data-act="nv-desligar">Desligar este aparelho da loja</button>')+'</div></div>';
  b+='<div class="card formcard" style="margin-top:14px"><h3 class="disp">Equipe na nuvem</h3><div class="tbl-wrap"><table style="min-width:380px"><thead><tr><th>E-mail</th><th>Papel</th><th></th></tr></thead><tbody>'
    +nv.membros.map(function(m){var eu=m.user_id===nv.user.id;return '<tr><td>'+esc(m.email||'')+(eu?' <span class="hint">(você)</span>':'')+'</td><td>'+(m.papel==='admin'?'Dono':'Equipe')+'</td><td>'+(adm&&!eu?'<button class="btn sm" data-act="nv-rem" data-id="'+m.user_id+'">Remover</button>':'')+'</td></tr>';}).join('')
    +nv.convites.map(function(c){return '<tr><td>'+esc(c.email)+' <span class="hint">(convite pendente)</span></td><td>'+(c.papel==='admin'?'Dono':'Equipe')+'</td><td>'+(adm?'<button class="btn sm" data-act="nv-cdel" data-id="'+c.id+'">Cancelar</button>':'')+'</td></tr>';}).join('')
    +'</tbody></table></div>'
    +(adm?'<form class="addrow" data-form="nv-convite" style="margin-top:12px"><input id="nv_cmail" type="email" autocapitalize="none" placeholder="E-mail de quem vai entrar" aria-label="E-mail do convidado"><select id="nv_cpapel" aria-label="Papel"><option value="operador">Equipe</option><option value="admin">Dono</option></select><button class="btn" type="submit">Convidar</button></form><p class="hint" style="margin-top:6px">A pessoa cria a conta na nuvem com esse e-mail, em Integrações → Nuvem, e já entra na loja.</p>':'')
    +'</div>';
  return b;
}
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-act^="nv-"]');if(!b||!me)return;
  var a=b.getAttribute('data-act'),id=b.getAttribute('data-id');
  if(a==='nv-ativar'){nv.cfg.usar=1;nvGuardar();render();nvCli().then(function(){nvIniciar();render();}).catch(function(x){toast(x.message);});return;}
  if(a==='nv-aba'){nv.aba=b.getAttribute('data-v');nv.msg='';render();return;}
  if(a==='nv-sair'){nv.cli.auth.signOut().finally(function(){nv.user=null;nv.lojas=[];nv.membros=[];nv.cfg.loja=null;nv.cfg.snap={};nvGuardar();nvParar();render();});return;}
  if(a==='nv-atualizar'){nvCarregar().then(render);return;}
  if(a==='nv-loja'){var l=nv.lojas.filter(function(x){return x.id===id;})[0];if(l){nv.conf={id:l.id,nome:l.nome,modo:'baixar'};render();}return;}
  if(a==='nv-loja-x'){nv.conf=null;render();return;}
  if(a==='nv-loja-do'){var c=nv.conf;nv.conf=null;if(!c)return;nvEntrarLoja(c.id,c.nome,c.modo).then(nvEquipe).then(render);return;}
  if(a==='nv-sync'){nvLigar().then(nvEquipe).then(render);return;}
  if(a==='nv-desligar'){nv.conf={modo:'desligar'};render();return;}
  if(a==='nv-desligar-do'){nv.conf=null;nv.cfg.loja=null;nv.cfg.snap={};nv.cfg.ult=null;nvGuardar();nvParar();nvCarregar().then(render);return;}
  if(a==='nv-rem'){nv.cli.from('membros').delete().eq('loja_id',nv.cfg.loja).eq('user_id',id).then(function(r){if(r.error)toast(nvErr(r.error));return nvEquipe();}).then(render);return;}
  if(a==='nv-cdel'){nv.cli.from('convites').delete().eq('id',id).then(function(r){if(r.error)toast(nvErr(r.error));return nvEquipe();}).then(render);return;}
});
document.addEventListener('submit',function(e){
  var f=e.target,k=f.getAttribute('data-form');if(!k||k.indexOf('nv-')!==0)return;e.preventDefault();if(!me)return;
  if(k==='nv-auth'){
    var em=($('#nv_email').value||'').trim().toLowerCase(),pw=$('#nv_pw').value||'';
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){nv.msg='Digite um e-mail válido.';render();return;}
    if(pw.length<8||!/[a-zA-Z]/.test(pw)||!/\d/.test(pw)){nv.msg='Use uma senha com 8 caracteres ou mais, com letras e números.';render();return;}
    nv.busy=true;nv.msg='';render();
    var p=nv.aba==='criar'?nv.cli.auth.signUp({email:em,password:pw,options:/^https?:$/.test(location.protocol)?{emailRedirectTo:location.origin+location.pathname}:{}}):nv.cli.auth.signInWithPassword({email:em,password:pw});
    p.then(function(r){nv.busy=false;if(r.error)throw r.error;
      if(!r.data.session){nv.aba='entrar';nv.msg='Conta criada. Abra o link de confirmação que chegou em '+em+' e depois entre aqui.';render();return;}
      nv.user=r.data.user;nv.msg='';return nvCarregar().then(nvLigar).then(render);})
     .catch(function(x){nv.busy=false;nv.msg=nvErr(x);render();});
    return;
  }
  if(k==='nv-nova'){
    var nome=($('#nv_loja').value||'').trim();if(nome.length<2){toast('Dê um nome para a loja.');return;}
    nv.cli.rpc('criar_loja',{p_nome:nome}).then(function(r){if(r.error)throw r.error;nv.lojas.push({id:r.data,nome:nome});return nvEntrarLoja(r.data,nome,'enviar');})
     .then(nvEquipe).then(render).catch(function(x){toast(nvErr(x));});
    return;
  }
  if(k==='nv-convite'){
    var cm=($('#nv_cmail').value||'').trim().toLowerCase(),pp=$('#nv_cpapel').value;
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cm)){toast('Digite um e-mail válido.');return;}
    nv.cli.from('convites').insert({loja_id:nv.cfg.loja,email:cm,papel:pp}).then(function(r){if(r.error)throw r.error;toast('Convite criado para '+cm+'.');return nvEquipe();}).then(render).catch(function(x){toast(nvErr(x));});
  }
});


/* conta da nuvem criada junto com a conta do app */
function nvCriarConta(em,pw){
  nv.cfg.usar=1;nvGuardar();
  nvCli().then(function(c){return c.auth.signUp({email:em,password:pw,options:/^https?:$/.test(location.protocol)?{emailRedirectTo:location.origin+location.pathname}:{}});})
   .then(function(r){
     if(r.error&&/already registered/i.test(r.error.message||''))return nv.cli.auth.signInWithPassword({email:em,password:pw}).then(function(r2){if(r2.error)throw new Error('Esse e-mail já tem conta na nuvem com outra senha. Entre por ele em Integrações → Nuvem.');return r2;});
     if(r.error)throw r.error;return r;})
   .then(function(r){
     if(!r.data.session){toast('Enviamos a confirmação para '+em+'. Depois de confirmar, crie sua loja em Integrações → Nuvem.');return;}
     nv.user=r.data.user;return nvCarregar().then(nvLigar).then(function(){if(me&&ui.view==='int')render();});})
   .catch(function(x){toast(nvErr(x));});
}
function nvLoginFundo(em,pw){
  if(!nv.cfg.usar)return;
  nvCli().then(function(c){return c.auth.getSession();}).then(function(r){
    if(r.data&&r.data.session)return;
    return nv.cli.auth.signInWithPassword({email:em,password:pw}).then(function(r2){if(r2.data&&r2.data.user){nv.user=r2.data.user;return nvCarregar().then(nvLigar);}});
  }).catch(function(){});
}
/* entrar na tela inicial com a conta da nuvem */
var nvl=null;
function nvLoginInicial(em,pw){
  $('#l_btn').disabled=true;showErr('#l_err','');
  nvCli().then(function(c){return c.auth.signInWithPassword({email:em,password:pw});}).then(function(r){
    if(r.error)throw r.error;nv.user=r.data.user;nv.cfg.usar=1;nvGuardar();nvl={email:em,pw:pw};
    return nv.cli.rpc('aceitar_convites').then(function(){return nv.cli.from('lojas').select('id,nome,criado_em').order('criado_em');});
  }).then(function(r){
    if(r.error)throw r.error;nv.lojas=r.data||[];
    var lig=nv.cfg.loja&&nv.lojas.filter(function(l){return l.id===nv.cfg.loja;})[0];
    if(lig)return nvLoginLoja(lig.id);
    if(nv.lojas.length===1)return nvLoginLoja(nv.lojas[0].id);
    if(!nv.lojas.length)return nvLoginLoja(null);
    ui.nvLojas=nv.lojas;showLogin();
  }).catch(function(x){var bt=$('#l_btn');if(bt)bt.disabled=false;showErr('#l_err',nvErr(x));});
}
function nvLoginLoja(id){
  if(!nvl||!nv.user)return;
  var loja=id&&nv.lojas.filter(function(l){return l.id===id;})[0];
  var pap=loja?nv.cli.from('membros').select('papel').eq('loja_id',id).eq('user_id',nv.user.id).then(function(r){return r.data&&r.data[0]&&r.data[0].papel;}):Promise.resolve('admin');
  return pap.then(function(papel){
    var u=users.filter(function(x){return x.email===nvl.email;})[0];
    if(u){var sl=newSalt();return hashPw(nvl.pw,sl).then(function(h){u.salt=sl;u.hash=h;saveUsers();return u;});}
    if(users.length&&!loja){throw new Error('Essa conta não está na loja deste aparelho. Entre com o usuário do aparelho.');}
    if(users.length&&nv.cfg.loja&&loja&&loja.id!==nv.cfg.loja){throw new Error('Este aparelho está ligado a outra loja. Entre com o usuário do aparelho.');}
    var base=nvl.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,20);if(base.length<3)base=(base+'usr').slice(0,3);
    var lg=base,n=1;while(users.some(function(x){return x.login===lg;}))lg=base+(++n);
    var perfil=!users.length||papel==='admin'?'admin':'escritorio';
    return makeUser(nvl.email.split('@')[0],lg,nvl.pw,perfil).then(function(nu){nu.email=nvl.email;users.push(nu);saveUsers();return nu;});
  }).then(function(u){
    nvl=null;ui.nvLojas=null;loginModo='criar';
    var vai=loja&&nv.cfg.loja!==loja.id?nvEntrarLoja(loja.id,loja.nome,'baixar'):(loja?nvLigar():Promise.resolve());
    enterApp(u);
    if(!loja){ui.view='int';ui.sub.int='n';render();toast('Conta conectada. Crie sua loja aqui na Nuvem.');}
    return vai.then(function(){return nvEquipe();}).then(function(){if(me)render();});
  }).catch(function(x){var bt=$('#l_btn');if(bt)bt.disabled=false;ui.nvLojas=null;showLogin();showErr('#l_err',/Invalid login/i.test(String(x&&x.message))?'Usuário, e-mail ou senha incorretos.':nvErr(x));});
}

/* ---------- Conexão direta por API (Bling, Tiny, Mercado Livre) via função "conectores" na nuvem ---------- */
var CX={
  bling:{nome:'Bling',oauth:true,campos:[['client_id','Client ID'],['client_secret','Client Secret']],ajuda:'No Bling, crie um aplicativo em Central de extensões › Área do integrador, com o escopo de pedidos de venda. Copie o Client ID e o Client Secret para cá e use o link de retorno abaixo.'},
  tiny:{nome:'Tiny / Olist',oauth:false,campos:[['token','Token da API']],ajuda:'No Tiny, gere o token em Configurações › E-commerce › Integrações › API (Token da API) e cole aqui.'},
  ml:{nome:'Mercado Livre',oauth:true,campos:[['client_id','App ID (Client ID)'],['client_secret','Chave secreta (Client Secret)']],ajuda:'Crie um aplicativo em developers.mercadolivre.com.br com o link de retorno abaixo e permissão de leitura de vendas. Copie o App ID e a chave secreta para cá.'}
};
var CX_CB=NV_URL+'/functions/v1/conectores/callback';
var cx={st:{},carregado:false,busy:'',carregando:false};
function cxPronto(){return !!(nv.user&&nv.cfg&&nv.cfg.loja);}
function cxCarregar(){
  if(!cxPronto()||cx.carregando)return;cx.carregando=true;if(!cx.app)cxInfo();
  nvCli().then(function(c){return c.from('conexoes').select('conector,status,conta,opcoes,tem_chaves,ultima_sync,erro').eq('loja_id',nv.cfg.loja);})
   .then(function(r){cx.carregando=false;if(r&&!r.error){cx.st={};(r.data||[]).forEach(function(x){cx.st[x.conector]=x;});cx.carregado=true;if(ui.view==='int')render();}},function(){cx.carregando=false;});
}
function cxChamar(corpo){
  return nvCli().then(function(c){return c.functions.invoke('conectores',{body:Object.assign({loja:nv.cfg.loja},corpo)});}).then(function(r){
    if(r.error){var ctx=r.error.context;
      if(ctx&&typeof ctx.json==='function')return ctx.json().then(function(j){throw new Error(j&&j.erro||'A nuvem não respondeu.');},function(e){throw new Error(e&&e.message&&e.message!=='Unexpected end of JSON input'?e.message:'A função de conexões ainda não está ativa na nuvem.');});
      throw new Error(/Failed to send|fetch/i.test(r.error.message||'')?'Sem internet ou a função de conexões ainda não está ativa na nuvem.':r.error.message);}
    if(r.data&&r.data.erro)throw new Error(r.data.erro);return r.data;
  });
}
function cxConhecidos(){
  var k={},t0=Date.now()-20*DAY;
  S.orders.forEach(function(o){k[o.id]=1;k[o.codigo]=1;});
  (S.history||[]).forEach(function(h){if(h.closedAt>=t0)h.orders.forEach(function(o){k[o.id]=1;k[o.codigo]=1;});});
  return Object.keys(k).slice(0,5000);
}
function cxDados(id,r){
  var head=['pedido','codigo','produto','sku','qtd','canal','coleta','rastreio','status'];
  return {src:id,api:true,head:head,rows:(r.linhas||[]).map(function(l){return head.map(function(h){return l[h]==null?'':String(l[h]);});}),m:{pedido:0,codigo:1,produto:2,sku:3,qtd:4,canal:5,coleta:6,rastreio:7,status:8},
    extra:[].concat(r.full?[[0,r.full+(r.full===1?' envio é':' envios são')+' do Full: quem envia é o Mercado Livre']]:[],r.fora?[[0,r.fora+(r.fora===1?' venda já saiu ou não está pronta':' vendas já saíram ou não estão prontas')+' para envio']]:[],r.pulados?[[0,r.pulados+(r.pulados===1?' pedido já estava':' pedidos já estavam')+' no Skannio']]:[]),
    resta:r.restantes||0};
}
function cxBuscar(id,auto){
  if(cx.busy)return;if(!auto)ui.cxAviso=null;cx.busy=id;if(!auto)render();
  cxChamar({acao:'pedidos',conector:id,conhecidos:cxConhecidos(),limite:auto?40:80}).then(function(r){
    cx.busy='';var d=cxDados(id,r);
    if(!d.rows.length){if(!auto)toast('Nenhum pedido novo no '+CX[id].nome+'.'+(r.pulados?' '+r.pulados+' já estavam aqui.':''));cxCarregar();if(!auto)render();return;}
    if(auto){
      var c=impConverter(d),pv=previewCSV(c.txt);if(pv.err||!pv.ok.length){cxCarregar();return;}
      S.orders=S.orders.concat(pv.ok);S.connLog=S.connLog||{};S.connLog[id]={ts:Date.now(),n:pv.ok.length};save();renderTV();if(ui.view==='pedidos'||ui.view==='gaiolas'||ui.view==='painel')render();
      toast(pv.ok.length+(pv.ok.length===1?' pedido novo':' pedidos novos')+' do '+CX[id].nome+'.'+(pv.prob.length?' Alguns ficaram de fora: importe à mão para ver.':''));cxCarregar();return;
    }
    ui.impMap=d;ui.view='pedidos';ui.sub.pedidos='imp';ui.impSrc=id;impAplicar();cxCarregar();
  },function(e){cx.busy='';if(!auto){toast(e.message);render();}cxCarregar();});
}
function cxCard(id){
  var d=CX[id];if(!d)return '';
  var tit='<div class="top"><b>Conexão direta</b>';
  if(!nv.user)return '<div class="cxbox">'+tit+'</div><p class="hint">Liga a sua conta do '+esc(d.nome)+' ao Skannio e os pedidos entram sozinhos. Para isso, ative primeiro a nuvem do Skannio, com o e-mail e a senha do <b>Skannio</b> (não os do '+esc(d.nome)+').</p><button class="btn sm" data-act="sub" data-view="int" data-id="n">Ativar a nuvem</button></div>';
  if(!nv.cfg.loja){
    if(!(me&&me.perfil==='admin'))return '<div class="cxbox">'+tit+'</div><p class="hint">Peça ao administrador para conectar.</p></div>';
    return '<div class="cxbox">'+tit+'</div><p class="hint">Liga a sua conta do '+esc(d.nome)+' ao Skannio e os pedidos entram sozinhos.</p><button class="btn sm pri" data-act="cx-con" data-id="'+id+'"'+(cx.busy?' disabled':'')+'>Conectar com o '+esc(d.nome)+'</button></div>';
  }
  if(!cx.carregado){cxCarregar();return '<div class="cxbox">'+tit+'</div><p class="hint">Carregando…</p></div>';}
  var st=cx.st[id]||{status:'pendente'},adm=me&&me.perfil==='admin',op=st.opcoes||{},con=st.status==='conectado';
  var facil=d.oauth&&cx.app&&cx.app[id]&&!op.proprio;
  var ed=adm&&(ui.cxEd===id||(!facil&&!st.tem_chaves&&ui.cxEd!=='-'+id));
  var chip=con?'<span class="stp on">Conectado'+(st.conta?': '+esc(st.conta):'')+'</span>':st.status==='erro'?'<span class="stp err">Com erro</span>':'<span class="stp">Não conectado</span>';
  var h='<div class="cxbox">'+tit+chip+'</div>';
  if(st.status==='erro'&&st.erro)h+='<p class="hint err-t">'+esc(st.erro)+'</p>';
  if(st.ultima_sync)h+='<p class="hint">Última busca: '+fmtTs(Date.parse(st.ultima_sync))+' às '+hhmm(Date.parse(st.ultima_sync))+'.</p>';
  if(ed){
    h+='<p class="hint">'+esc(d.ajuda)+'</p>'+(d.oauth?'<div class="cxcbw"><span class="hint">Link de retorno</span><code class="mono cxcb">'+esc(CX_CB)+'</code><button class="btn sm" data-act="cx-cb">Copiar link</button></div>':'')
     +d.campos.map(function(f){return '<label class="field"><span>'+f[1]+'</span><input type="password" autocomplete="off" data-cx="'+id+'" data-k="'+f[0]+'" placeholder="'+(st.tem_chaves&&!d.oauth?'Salvo. Deixe em branco para manter':'')+'"></label>';}).join('')
     +'<div class="acts"><button class="btn sm pri" data-act="cx-salvar" data-id="'+id+'"'+(cx.busy?' disabled':'')+'>'+(d.oauth?'Salvar':'Salvar e testar')+'</button>'+(st.tem_chaves||facil?'<button class="btn sm" data-act="cx-ed-x" data-id="'+id+'">Fechar</button>':'')+'</div>';
  }else if(!con&&!st.tem_chaves&&!adm){
    h+='<p class="hint">Peça ao administrador da loja para conectar.</p>';
  }else if(!con&&d.oauth&&adm){
    h+=(facil?'<p class="hint">Abre a página do '+esc(d.nome)+': entre com o seu login de lá e toque em Autorizar. O Skannio só lê os pedidos.</p>':'')
     +'<div class="acts"><button class="btn sm pri" data-act="cx-aut" data-id="'+id+'"'+(cx.busy?' disabled':'')+'>Conectar com o '+esc(d.nome)+'</button>'
     +'<button class="btn sm" data-act="cx-ed" data-id="'+id+'">'+(facil?'Usar aplicativo próprio':'Alterar chaves')+'</button></div>';
  }
  if(con||(!d.oauth&&st.tem_chaves&&!ed)){
    h+='<div class="acts">'
     +'<button class="btn sm pri" data-act="cx-buscar" data-id="'+id+'"'+(cx.busy?' disabled':'')+'>'+(cx.busy===id?'Buscando…':'Buscar pedidos agora')+'</button>'
     +(adm&&!d.oauth?'<button class="btn sm" data-act="cx-ed" data-id="'+id+'">Alterar token</button>':'')
     +(adm?(ui.confirm==='cx:'+id?'<button class="btn sm bad" data-act="cx-desc-do" data-id="'+id+'">Desconectar mesmo</button>':'<button class="btn sm" data-act="cx-desc" data-id="'+id+'">Desconectar</button>'):'')
     +'</div>';
    if(con)h+='<label class="interest"><input type="checkbox" data-cxauto="'+id+'"'+(S.cxAuto&&S.cxAuto[id]?' checked':'')+'> Buscar sozinho a cada 15 min neste aparelho</label>';
  }
  if(id==='bling'&&con&&adm)h+='<details><summary class="hint">Opções do Bling</summary><label class="field"><span>Situações a buscar <span class="hint">(IDs, separados por vírgula)</span></span><input data-cxo="situacoes" value="'+esc(op.situacoes||'6,15')+'"></label><label class="field"><span>Lojas do Bling <span class="hint">(uma por linha: id da loja = canal)</span></span><textarea class="csv" style="min-height:70px" data-cxo="lojas" placeholder="203456789=Mercado Livre">'+esc(Object.keys(op.lojas||{}).map(function(k){return k+'='+op.lojas[k];}).join('\n'))+'</textarea></label><button class="btn sm" data-act="cx-op" data-id="bling">Salvar opções</button></details>';
  return h+'</div>';
}
function cxLojaPronta(){
  if(nv.cfg.loja)return Promise.resolve();
  var nome=(S.loja||'').trim()||(me&&me.nome?'Loja de '+me.nome:'Minha loja');
  return nvCli().then(function(c){return c.rpc('criar_loja',{p_nome:nome});}).then(function(r){if(r.error)throw r.error;nv.lojas.push({id:r.data,nome:nome});return nvEntrarLoja(r.data,nome,'enviar');});
}
function cxConectar(id){
  var oauth=CX[id].oauth,w=oauth?window.open('about:blank','_blank'):null;
  cx.busy=id;render();
  cxLojaPronta().then(function(){cx.carregado=false;return cxInfo();}).then(function(){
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
    cx.busy='';ui.cxEd='-'+id;toast(id==='tiny'?'Tiny conectado.':'Chaves salvas. Agora toque em Conectar com o '+CX[id].nome+'.');cx.carregado=false;cxCarregar();render();
  },function(e){cx.busy='';toast(e.message);cx.carregado=false;cxCarregar();render();});
}
function cxAutorizar(id,w){
  w=w||window.open('about:blank','_blank');
  return cxChamar({acao:'autorizar',conector:id}).then(function(r){
    if(w&&!w.closed)w.location.href=r.url;else window.location.href=r.url;
    toast('Entre com o seu login do '+CX[id].nome+' na janela que abriu e autorize.');cx.carregado=false;cxCarregar();
  },function(e){if(w&&!w.closed)w.close();toast(e.message);});
}
function cxInfo(){
  if(cx.app)return Promise.resolve(cx.app);
  return cxChamar({acao:'info'}).then(function(r){cx.app=r.app||{};if(ui.view==='int')render();return cx.app;},function(){cx.app={};return cx.app;});
}
window.addEventListener('message',function(e){if(e.data&&e.data.skannio==='conexao'){cx.carregado=false;cxCarregar();if(e.data.info){ui.cxAviso=e.data.info;toast(e.data.info.t+'. '+e.data.info.m);if(ui.view==='int')render();}}});
(function(){
  var q;try{q=new URLSearchParams(location.search);}catch(x){return;}
  if(!q.get('cx'))return;
  var info={ok:q.get('cx')==='ok',t:q.get('cxt')||'',m:q.get('cxm')||''};
  try{history.replaceState(null,'',location.pathname);}catch(x){}
  if(window.opener){try{window.opener.postMessage({skannio:'conexao',info:info},'*');}catch(x){}setTimeout(function(){try{window.close();}catch(x){}},400);}
  ui.cxAviso=info;ui.view='int';ui.sub.int='c';
  setTimeout(function(){if(me)toast(info.t+'. '+info.m);},1500);
})();
window.addEventListener('focus',function(){if(ui.view==='int'&&cxPronto()){cx.carregado=false;cxCarregar();}});
setInterval(function(){
  if(!me||!cxPronto()||!S.cxAuto||document.hidden)return;
  Object.keys(S.cxAuto).forEach(function(id){var st=cx.st[id];if(!S.cxAuto[id]||!st||st.status!=='conectado')return;
    S.cxUlt=S.cxUlt||{};if(Date.now()-(S.cxUlt[id]||0)<15*60000)return;S.cxUlt[id]=Date.now();cxBuscar(id,true);});
},60000);
document.addEventListener('change',function(e){var t=e.target;if(!me||!t.getAttribute)return;var k=t.getAttribute('data-cxauto');if(k){S.cxAuto=S.cxAuto||{};S.cxAuto[k]=t.checked;S.cxUlt=S.cxUlt||{};S.cxUlt[k]=t.checked?0:Date.now();save();toast(t.checked?'Vai buscar pedidos do '+CX[k].nome+' a cada 15 min enquanto o app estiver aberto.':'Busca automática desligada.');}});

/* ---------- Início ---------- */
net();
users=loadUsers();
var sid=sessGet(),su=sid?users.filter(function(u){return u.id===sid;})[0]:null;
if(su)enterApp(su);else showLogin();
nvIniciar();

/* ---------- App instalável (PWA) ---------- */
if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol)){
  window.addEventListener('load',function(){navigator.serviceWorker.register('sw.js').then(function(reg){
    reg.addEventListener('updatefound',function(){var w=reg.installing;if(!w)return;w.addEventListener('statechange',function(){if(w.state==='installed'&&navigator.serviceWorker.controller)toast('Nova versão do Skannio pronta. Feche e abra o app para usar.');});});
  }).catch(function(){});});
}
})();
