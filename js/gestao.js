/* Skannio — gestão comercial: pedidos de venda, orçamentos, clientes, kits, variações, preço por canal,
   depósitos, caixas e bancos, conciliação de extrato, relatórios e busca geral.
   O app.js chama window.SkannioGestao(K) e recebe as telas. K traz o estado e as funções comuns. */
window.SkannioGestao=function(K){
'use strict';
var ui=K.ui,esc=K.esc,brl=K.brl,n2=K.n2,num=K.num,opts=K.opts,DIA=864e5;
var SIT={aberto:['Em aberto','s1'],aprovado:['Aprovado','low'],enviando:['Na expedição','low'],atendido:['Atendido','s2'],cancelado:['Cancelado','zero']};
var SITO={aberto:['Em aberto','s1'],enviado:['Enviado','low'],vencido:['Vencido','zero'],aprovado:['Virou pedido','s2'],recusado:['Recusado','']};
var FORMAS=['Pix','Dinheiro','Cartão de crédito','Cartão de débito','Boleto','Transferência','Outra'];
function S(){return K.S;}
function r2(v){return Math.round((Number(v)||0)*100)/100;}
function byId(l,id){return l.filter(function(x){return x.id===id;})[0];}
function adm(){return K.me.perfil==='admin';}
function norm(t){return String(t||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');}
function diaTs(iso){var p=String(iso||'').split('-');return p.length===3?new Date(+p[0],p[1]-1,+p[2],12).getTime():NaN;}
function isoTs(ts){var d=new Date(ts);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function tag(m,k){var x=m[k]||[k,''];return '<span class="st '+x[1]+'">'+x[0]+'</span>';}
function campo(rot,html,cls){return '<label class="field'+(cls?' '+cls:'')+'"><span>'+rot+'</span>'+html+'</label>';}
function inp(m,v,x){return '<input type="text" data-m="'+m+'" value="'+esc(v==null?'':v)+'" '+(x||'')+'>';}
function tabela(cab,linhas,min){return '<div class="tbl-wrap"><table style="min-width:'+(min||640)+'px"><thead><tr>'+cab.map(function(c){return '<th>'+c+'</th>';}).join('')+'</tr></thead><tbody>'+(linhas||K.noRows(cab.length))+'</tbody></table></div>';}
function tile(t,v,x,neg){return '<div class="tile"><span class="sub">'+t+'</span><span class="n sm'+(neg?' neg':'')+'">'+v+'</span>'+(x?'<span class="x">'+x+'</span>':'')+'</div>';}
function busca(ph){return '<div class="tools"><input type="search" data-xq placeholder="'+esc(ph)+'" aria-label="'+esc(ph)+'" value="'+esc(ui.xq||'')+'"></div>';}
function acha(txt){var q=norm(ui.xq).trim();return !q||norm(txt).indexOf(q)>=0;}
function pergunta(k){return ui.confirm===k;}
function imprime(titulo,html){
  var a=K.$('#printArea');a.innerHTML='<div class="ocdoc">'+html+'</div>';
  K.$('#pageStyle').textContent='@page{size:A4;margin:14mm}';ui.gTitle=document.title;document.title=titulo;
  document.body.classList.add('prt-on');
  try{window.print();}catch(e){document.body.classList.remove('prt-on');a.innerHTML='';document.title=ui.gTitle;ui.gTitle=null;K.toast('A impressão está bloqueada aqui.');}
}

/* ---------- Clientes ---------- */
/* CNPJ aceita letras desde julho de 2026: o valor de cada posição é o código ASCII menos 48. */
function docOk(d){
  d=String(d||'').toUpperCase().replace(/[^0-9A-Z]/g,'');
  function dv(t,p){var s=0;for(var i=0;i<p.length;i++)s+=(t.charCodeAt(i)-48)*p[i];s%=11;return s<2?0:11-s;}
  if(/^\d{11}$/.test(d)){if(/^(\d)\1+$/.test(d))return false;return dv(d,[10,9,8,7,6,5,4,3,2])===+d[9]&&dv(d,[11,10,9,8,7,6,5,4,3,2])===+d[10];}
  if(/^[0-9A-Z]{12}\d{2}$/.test(d)){if(/^(\d)\1+$/.test(d))return false;return dv(d,[5,4,3,2,9,8,7,6,5,4,3,2])===+d[12]&&dv(d,[6,5,4,3,2,9,8,7,6,5,4,3,2])===+d[13];}
  return false;
}
function docFmt(d){d=String(d||'');return d.length===11?d.replace(/(...)(...)(...)(..)/,'$1.$2.$3-$4'):d.length===14?d.replace(/(..)(...)(...)(....)(..)/,'$1.$2.$3/$4-$5'):d;}
function pedidosDe(id){return S().pvendas.filter(function(o){return o.cli===id&&o.st!=='cancelado';});}
function clientes(){
  var hist={};S().pvendas.forEach(function(o){if(!o.cli||o.st==='cancelado')return;var h=hist[o.cli]=hist[o.cli]||{n:0,v:0,u:0};h.n++;h.v+=total(o);h.u=Math.max(h.u,o.ts);});
  var l=S().clientes.filter(function(c){return acha([c.nome,c.doc,c.tel,c.email,c.cidade].join(' '));}).sort(function(a,b){return a.nome.localeCompare(b.nome,'pt-BR');});
  var linhas=l.slice(0,300).map(function(c){var h=hist[c.id]||{n:0,v:0,u:0};return '<tr><td><button class="lk" data-act="x-cli" data-id="'+esc(c.id)+'">'+esc(c.nome)+'</button></td><td class="m">'+esc(docFmt(c.doc)||'—')+'</td><td>'+esc(c.tel||c.email||'—')+'</td><td>'+esc([c.cidade,c.uf].filter(Boolean).join(', ')||'—')+'</td><td class="m">'+h.n+'</td><td class="m"><b>'+brl(h.v)+'</b></td><td class="m">'+(h.u?K.fmtTs(h.u):'—')+'</td></tr>';}).join('');
  return K.head('Clientes','','<div class="acts"><button class="btn" data-act="x-cli-csv"'+(S().clientes.length?'':' disabled')+'>Exportar CSV</button><button class="btn pri" data-act="x-cli" data-id="">Novo cliente</button></div>')
   +(S().clientes.length?busca('Buscar por nome, documento, telefone ou cidade')+'<div id="xlista">'+tabela(['Cliente','CPF ou CNPJ','Contato','Cidade','Pedidos','Comprou','Última compra'],linhas,860)+'</div>'
     :K.vazio('Nenhum cliente ainda. Cadastre o primeiro ou crie um pedido de venda: o cliente novo entra aqui sozinho.'));
}
function painelCliente(id){
  var c=byId(S().clientes,id)||{},ps=id?pedidosDe(id).sort(function(a,b){return b.ts-a.ts;}):[];
  function f(r,k,x){return campo(r,'<input type="text" name="'+k+'" value="'+esc(k==='doc'?docFmt(c.doc):c[k]||'')+'" '+(x||'')+'>');}
  K.abrePainel(id?esc(c.nome):'Novo cliente','<form data-form="x-cli" data-id="'+esc(id||'')+'" class="xform">'
   +f('Nome ou razão social','nome','maxlength="80"')+f('CPF ou CNPJ <span class="hint">(opcional)</span>','doc','maxlength="20"')+'<div class="x2">'+f('Telefone','tel','inputmode="tel" maxlength="20"')+f('E-mail','email','inputmode="email" maxlength="80"')+'</div>'
   +NF.camposEnd(c)+f('Inscrição estadual <span class="hint">(só empresas)</span>','ie','maxlength="16"')+f('Observação','obs','maxlength="200"')
   +'<div id="xc_err" class="err" hidden></div><div class="acts"><button class="btn pri" type="submit">Salvar cliente</button>'
   +(id&&adm()&&!S().pvendas.concat(S().orcs).some(function(o){return o.cli===id;})?'<button class="btn" type="button" data-act="x-cli-del" data-id="'+esc(id)+'">Excluir</button>':'')+'</div></form>'
   +(id?'<h3>Compras</h3>'+(ps.length?'<ul class="xped">'+ps.slice(0,20).map(function(o){return '<li><button class="lk" data-act="x-pv" data-id="'+esc(o.id)+'">'+esc(o.num)+'</button><span class="hint">'+K.fmtTs(o.ts)+'</span>'+tag(SIT,sit(o))+'<b>'+brl(total(o))+'</b></li>';}).join('')+'</ul>':'<p class="hint">Nenhum pedido ainda.</p>'):''));
}
function salvaCliente(f){
  var id=f.getAttribute('data-id'),v={};[].forEach.call(f.elements,function(e){if(e.name)v[e.name]=e.value.trim();});
  function erro(m){var e=K.$('#xc_err');e.textContent=m;e.hidden=false;}
  v.doc=v.doc.toUpperCase().replace(/[^0-9A-Z]/g,'');v.uf=v.uf.toUpperCase();v.ie=/^isento$/i.test(v.ie)?'':v.ie.replace(/\D/g,'');
  if(v.nome.length<2)return erro('Informe o nome.');
  if(v.doc&&!docOk(v.doc))return erro('Esse CPF ou CNPJ não é válido. Confira os números.');
  if(v.email&&!/^\S+@\S+\.\S+$/.test(v.email))return erro('Confira o e-mail.');
  var outro=v.doc&&S().clientes.filter(function(c){return c.doc===v.doc&&c.id!==id;})[0];
  if(outro)return erro('Esse documento já está em '+outro.nome+'.');
  var c=id?byId(S().clientes,id):null;if(!c){c={id:'CL'+K.rid(),ts:Date.now()};S().clientes.push(c);}
  Object.keys(v).forEach(function(k){if(v[k])c[k]=v[k];else delete c[k];});
  K.save();K.render();NF.volta('Cliente salvo.',f);
}

/* ---------- Orçamentos e pedidos de venda ---------- */
function subtotal(o){return r2(o.itens.reduce(function(a,i){return a+i.qtd*i.preco;},0));}
function total(o){return r2(subtotal(o)-(num(o.desc)||0)+(num(o.frete)||0));}
/* O desconto é dividido entre os itens, com os centavos que sobram no último. */
function valores(o){
  var sub=subtotal(o),liq=r2(sub-(o.desc||0)),ja=0;
  return o.itens.map(function(i,k){var v=k===o.itens.length-1?r2(liq-ja):sub?r2(i.qtd*i.preco*liq/sub):0;ja=r2(ja+v);return v;});
}
function pacote(o){return o.exp?K.orderById(o.exp):null;}
function sit(o){if(o.st!=='aprovado'||!o.exp)return o.st;var p=pacote(o);return p&&p.etapa===2?'atendido':'enviando';}
function sitO(o){return (o.st==='aberto'||o.st==='enviado')&&o.val&&o.val<K.startOfDay(Date.now())?'vencido':o.st;}
function numero(lista,pre){var m=1000;lista.forEach(function(o){var n=parseInt(String(o.num).replace(/\D/g,''),10);if(n>m)m=n;});return pre+(m+1);}
function rascunho(tipo,o){
  ui.pvE=o?{tipo:tipo,id:o.id,num:o.num,nome:o.nome,canal:o.canal,desc:o.desc?n2(o.desc):'',frete:o.frete?n2(o.frete):'',obs:o.obs,forma:o.forma||'Pix',parc:String(o.parc||1),dias:String(o.dias||0),val:o.val?isoTs(o.val):'',itens:o.itens.map(function(i){return {sku:i.sku,nome:i.nome,qtd:i.qtd,preco:i.preco};})}
    :{tipo:tipo,id:'',nome:'',canal:'Loja própria',desc:'',frete:'',obs:'',forma:'Pix',parc:'1',dias:'0',val:isoTs(Date.now()+7*DIA),itens:[]};
  ui.pvE.ca=ui.pvE.canal;ui.sub.pv=tipo==='orc'?'o':'p';ui.view='pv';ui.confirm=null;K.render();window.scrollTo(0,0);
}
function editor(){
  var e=ui.pvE,orc=e.tipo==='orc';
  var linhas=e.itens.map(function(i,k){var p=K.prodBySku(i.sku),falta=p&&p.saldo<i.qtd;return '<tr><td><div>'+esc(i.nome)+'<br><span class="hint mono">'+esc(i.sku)+(p?' · saldo '+p.saldo:'')+'</span>'+(falta&&!orc?' <span class="st low">falta estoque</span>':'')+'</div></td><td><input class="qty" inputmode="numeric" data-xi="'+k+'" data-f="qtd" value="'+i.qtd+'" aria-label="Quantidade de '+esc(i.nome)+'"></td><td><input class="qty" inputmode="decimal" data-xi="'+k+'" data-f="preco" value="'+n2(i.preco)+'" aria-label="Preço de '+esc(i.nome)+'"></td><td class="m" data-xt="'+k+'">'+brl(i.qtd*i.preco)+'</td><td><button type="button" class="btn sm" data-act="x-i-del" data-i="'+k+'">Tirar</button></td></tr>';}).join('');
  return K.head((e.id?'Editar '+esc(e.num):orc?'Novo orçamento':'Novo pedido de venda'),'','<button class="btn" data-act="x-pv-x">Descartar</button>')
   +'<div class="xed"><div class="col"><section class="card"><h2 class="ct">Produtos</h2><form data-form="x-item" class="addrow"><input id="xitem" list="xprod" autocomplete="off" placeholder="Nome, SKU ou código de barras" aria-label="Produto"><button class="btn" type="submit">Adicionar</button></form><datalist id="xprod">'+S().products.map(function(p){return '<option value="'+esc(p.sku)+'">'+esc(p.nome)+'</option>';}).join('')+'</datalist>'
   +(linhas?tabela(['Produto','Qtd','Preço','Total',''],linhas,560):'<p class="hint">Adicione o primeiro produto. O leitor de código de barras também funciona aqui.</p>')+'</section>'
   +'<section class="card"><h2 class="ct">Cliente e condições</h2><div class="form3">'
   +campo('Cliente',inp('pvE.nome',e.nome,'list="xclis" autocomplete="off" maxlength="80" placeholder="Escolha ou digite um novo"'))+'<datalist id="xclis">'+S().clientes.map(function(c){return '<option value="'+esc(c.nome)+'">';}).join('')+'</datalist>'
   +campo('Canal','<select data-m="pvE.canal" id="xcanal">'+opts(K.CANAIS,e.canal)+'</select>')
   +(orc?campo('Válido até','<input type="date" data-m="pvE.val" value="'+esc(e.val)+'">'):'')
   +campo('Forma de pagamento','<select data-m="pvE.forma">'+opts(FORMAS,e.forma)+'</select>')+campo('Parcelas',inp('pvE.parc',e.parc,'inputmode="numeric" maxlength="2"'))+campo('Primeira em quantos dias',inp('pvE.dias',e.dias,'inputmode="numeric" maxlength="3"'))+'</div>'+campo('Observação',inp('pvE.obs',e.obs,'maxlength="200"'))+'</section></div>'
   +'<aside class="card xtot"><h2 class="ct">Resumo</h2>'+campo('Desconto (R$)',inp('pvE.desc',e.desc,'inputmode="decimal" data-xs'))+campo('Frete cobrado (R$)',inp('pvE.frete',e.frete,'inputmode="decimal" data-xs'))+'<div id="xsoma">'+soma()+'</div>'
   +'<div id="xp_err" class="err" hidden></div>'+(orc?'<button class="btn pri" data-act="x-pv-ok" data-v="aberto">Salvar orçamento</button>':'<button class="btn pri" data-act="x-pv-ok" data-v="aprovado">Salvar e aprovar</button><button class="btn" data-act="x-pv-ok" data-v="aberto">Salvar em aberto</button><p class="hint">Aprovar reserva o estoque.</p>')+'</aside></div>';
}
function soma(){
  var e=ui.pvE,t=total(e),imp=(S().prec||{}).imp||0,custo=e.itens.reduce(function(a,i){var p=K.prodBySku(i.sku);return a+(p?p.custo:0)*i.qtd;},0),v=r2(subtotal(e)-(num(e.desc)||0)),luc=v-custo-K.saleTaxa({canal:e.canal,valor:v})-v*imp/100;
  return '<dl class="xdl"><div><dt>Produtos</dt><dd>'+brl(subtotal(e))+'</dd></div><div class="t"><dt>Total</dt><dd>'+brl(t)+'</dd></div>'+(e.itens.length&&K.me.perfil==='admin'?'<div><dt>Lucro estimado</dt><dd class="'+(luc<0?'neg':'')+'">'+brl(luc)+(v?' ('+K.pctf(luc/v*100)+')':'')+'</dd></div>':'')+'</dl>';
}
function addItem(cod){
  var e=ui.pvE,q=norm(cod).trim();if(!q)return;
  var p=K.prodByCode(cod)||S().products.filter(function(x){return norm(x.nome)===q;})[0];
  if(!p){var c=S().products.filter(function(x){return norm(x.nome+' '+x.sku).indexOf(q)>=0;});if(c.length===1)p=c[0];else{K.toast(c.length?c.length+' produtos combinam. Escolha um da lista.':'Produto não encontrado.');return;}}
  var i=e.itens.filter(function(x){return x.sku===p.sku;})[0];
  if(i)i.qtd++;else e.itens.push({sku:p.sku,nome:p.nome,qtd:1,preco:K.precoDe(p,e.canal)});
  K.render();var f=K.$('#xitem');if(f)f.focus();
}
function salvaPv(st){
  var e=ui.pvE,s=S(),orc=e.tipo==='orc',lista=orc?s.orcs:s.pvendas;
  function erro(m){var x=K.$('#xp_err');x.textContent=m;x.hidden=false;}
  var desc=e.desc?num(e.desc):0,fr=e.frete?num(e.frete):0,parc=Number(e.parc||1),dias=Number(e.dias||0),nome=e.nome.trim();
  if(!e.itens.length)return erro('Adicione pelo menos um produto.');
  if(!(desc>=0)||!(fr>=0))return erro('Confira o desconto e o frete.');
  if(desc>subtotal(e))return erro('O desconto é maior que os produtos.');
  if(!(parc>=1&&parc<=48&&parc%1===0)||!(dias>=0&&dias<=365&&dias%1===0))return erro('Confira as parcelas e o prazo.');
  if(orc&&!nome)return erro('Informe o cliente do orçamento.');
  var c=nome?s.clientes.filter(function(x){return norm(x.nome)===norm(nome);})[0]:null;
  if(nome&&!c){c={id:'CL'+K.rid(),nome:nome.slice(0,80),ts:Date.now()};s.clientes.push(c);}
  var o=e.id?byId(lista,e.id):null;
  if(e.id&&!o)return erro('Este registro foi apagado em outro aparelho.');
  if(!o){o={id:(orc?'OR':'PV')+K.rid(),num:numero(lista,orc?'ORC-':'PV-'),ts:Date.now(),op:K.me.nome};lista.unshift(o);}
  o.cli=c?c.id:'';o.nome=c?c.nome:'';o.canal=e.canal;o.itens=e.itens;o.desc=r2(desc);o.frete=r2(fr);o.obs=e.obs.trim();o.forma=e.forma;o.parc=parc;o.dias=dias;o.st=st;
  if(orc){if(e.val)o.val=diaTs(e.val);else delete o.val;}
  K.save();ui.pvE=null;K.render();K.toast(o.num+' salvo.');if(!orc)painelPv(o.id);
}
function linhasPv(){
  var f=ui.xf||'';
  return S().pvendas.filter(function(o){return (!f||sit(o)===f)&&acha([o.num,o.nome,o.canal,K.resumoItens(o.itens)].join(' '));}).sort(function(a,b){return b.ts-a.ts;}).slice(0,300).map(function(o){
    return '<tr><td><button class="lk mono" data-act="x-pv" data-id="'+esc(o.id)+'">'+esc(o.num)+'</button></td><td class="m">'+K.fmtTs(o.ts)+'</td><td>'+esc(o.nome||'Sem cliente')+'</td><td>'+esc(o.canal)+'</td><td>'+esc(K.resumoItens(o.itens))+'</td><td class="m"><b>'+brl(total(o))+'</b></td><td>'+tag(SIT,sit(o))+'</td></tr>';}).join('');
}
function linhasOrc(){
  return S().orcs.filter(function(o){return acha([o.num,o.nome,K.resumoItens(o.itens)].join(' '));}).sort(function(a,b){return b.ts-a.ts;}).slice(0,300).map(function(o){
    return '<tr><td><button class="lk mono" data-act="x-orc" data-id="'+esc(o.id)+'">'+esc(o.num)+'</button></td><td class="m">'+K.fmtTs(o.ts)+'</td><td>'+esc(o.nome)+'</td><td>'+esc(K.resumoItens(o.itens))+'</td><td class="m">'+(o.val?K.fmtTs(o.val):'—')+'</td><td class="m"><b>'+brl(total(o))+'</b></td><td>'+tag(SITO,sitO(o))+'</td></tr>';}).join('');
}
function viewPv(){
  if(ui.pvE)return editor();
  var s=K.cur('pv','p'),s0=S(),body;
  if(s==='n')body=NF.view();
  else if(s==='o'){
    body=s0.orcs.length?busca('Buscar por número, cliente ou produto')+'<div id="xlista">'+tabela(['Número','Data','Cliente','Produtos','Validade','Total','Situação'],linhasOrc(),860)+'</div>':K.vazio('Nenhum orçamento ainda. Monte um, mande pelo WhatsApp e transforme em pedido quando o cliente aceitar.');
  }else{
    var c={},v={};s0.pvendas.forEach(function(o){var k=sit(o);c[k]=(c[k]||0)+1;v[k]=(v[k]||0)+total(o);});
    body=s0.pvendas.length?'<div class="xsit" role="group" aria-label="Situação">'+[['','Todos']].concat(Object.keys(SIT).map(function(k){return [k,SIT[k][0]];})).map(function(x){var on=(ui.xf||'')===x[0];return '<button data-act="x-sit" data-v="'+x[0]+'" aria-pressed="'+on+'"><span>'+x[1]+'</span><b>'+(x[0]?c[x[0]]||0:s0.pvendas.length)+'</b>'+(x[0]?'<small>'+brl(v[x[0]]||0)+'</small>':'<small>pedidos</small>')+'</button>';}).join('')+'</div>'
      +busca('Buscar por número, cliente ou produto')+'<div id="xlista">'+tabela(['Pedido','Data','Cliente','Canal','Produtos','Total','Situação'],linhasPv(),860)+'</div>'
      :K.vazio('Nenhum pedido de venda ainda. Use para vendas por WhatsApp, atacado e loja própria. Os pedidos dos marketplaces continuam entrando em Pacotes.');
  }
  return K.head('Pedidos de venda','','<div class="acts"><button class="btn" data-act="x-novo" data-v="orc">Novo orçamento</button><button class="btn pri" data-act="x-novo" data-v="ped">Novo pedido</button></div>')+K.subs('pv',[['p','Pedidos'],['o','Orçamentos'],['n','Notas fiscais']])+body;
}
function detalhe(o){
  return '<ul class="pitens">'+o.itens.map(function(i){return '<li><b>'+i.qtd+'×</b><span>'+esc(i.nome)+'<br><span class="hint">'+brl(i.preco)+' cada</span></span></li>';}).join('')+'</ul><dl class="xdl"><div><dt>Produtos</dt><dd>'+brl(subtotal(o))+'</dd></div>'+(o.desc?'<div><dt>Desconto</dt><dd>− '+brl(o.desc)+'</dd></div>':'')+(o.frete?'<div><dt>Frete</dt><dd>'+brl(o.frete)+'</dd></div>':'')+'<div class="t"><dt>Total</dt><dd>'+brl(total(o))+'</dd></div></dl><p class="hint">'+esc(o.forma||'')+(o.parc>1?', '+o.parc+' parcelas':', à vista')+(o.dias?', a partir de '+o.dias+' dias':'')+'.</p>'+(o.obs?'<p>'+esc(o.obs)+'</p>':'');
}
function contasDe(o){return S().contas.filter(function(c){return c.ref===o.id;});}
function painelPv(id,aviso){
  var o=byId(S().pvendas,id);if(!o)return;
  var k=sit(o),p=pacote(o),ct=contasDe(o),b='',col=ui.pvCol||K.COLETA[o.canal]||'Correios';
  function bt(a,t,c){return '<button class="btn'+(c?' '+c:'')+'" data-act="'+a+'" data-id="'+esc(id)+'">'+t+'</button>';}
  if(k==='aberto')b=bt('x-pv-apr','Aprovar e reservar estoque','pri')+bt('x-pv-ed','Editar');
  if(k==='aprovado')b='<div class="xenv">'+campo('Gaiola ou transportadora','<input type="text" id="xcol" maxlength="40" value="'+esc(col)+'">')+bt('x-pv-exp','Mandar para a expedição','pri')+'</div>'+(pergunta('pvs:'+id)?bt('x-pv-dir','Entregar mesmo sem saldo','bad'):bt('x-pv-dir','Entregar agora, sem expedição'))+bt('x-pv-ed','Editar');
  if(k==='enviando')b='<p>Está em Pacotes como <b class="mono">'+esc(o.exp)+'</b>. O estoque baixa quando o galpão conferir.</p>'+bt('x-pv-pac','Abrir pacote');
  if(k==='atendido')b=p?bt('x-pv-pac','Abrir pacote'):'';
  K.abrePainel('Pedido '+esc(o.num),(aviso?'<div class="alert">'+esc(aviso)+'</div>':'')+'<p>'+tag(SIT,k)+' '+esc(o.canal)+', '+K.fmtTs(o.ts)+'</p>'+(o.cli?'<p><button class="lk" data-act="x-cli" data-id="'+esc(o.cli)+'">'+esc(o.nome)+'</button></p>':'')+detalhe(o)
   +(b?'<h3>Próximo passo</h3><div class="acts">'+b+'</div>':'')
   +NF.secao(o)
   +(k!=='cancelado'?'<h3>Recebimento</h3>'+(o.ctas?(ct.length?'<ul class="xped">'+ct.map(function(c){return '<li><span>'+K.fmtTs(c.venc)+'</span>'+(c.pago?'<span class="st s2">Recebida</span>':'<span class="st s1">A receber</span>')+'<b>'+brl(c.valor)+'</b></li>';}).join('')+'</ul>':'<p class="hint">Lançado no Financeiro.</p>'):'<div class="acts">'+bt('x-pv-ct','Lançar a receber')+PIX.botao(o)+'</div>')+(o.ctas&&PIX.botao(o)?'<div class="acts">'+PIX.botao(o)+'</div>':''):'')
   +'<div class="acts pacts">'+bt('x-pv-print','Imprimir')+bt('x-pv-dup','Duplicar')+(k!=='cancelado'?(pergunta('pvc:'+id)?'<span>Cancelar o pedido? O estoque volta e as contas em aberto saem.</span>'+bt('x-pv-can','Cancelar mesmo','bad'):bt('x-pv-can','Cancelar pedido')):'')+'</div>');
}
/* Vencimentos a partir de hoje, no mesmo dia de cada mês. Os centavos que sobram vão na última. */
function parcelas(o){
  var t=Math.round(total(o)*100),n=o.parc||1,base=Math.floor(t/n),d0=new Date(K.startOfDay(Date.now())),l=[];
  for(var i=0;i<n;i++){
    var d=new Date(d0.getFullYear(),d0.getMonth()+i,1),ult=new Date(d.getFullYear(),d.getMonth()+1,0).getDate(),v=new Date(d.getFullYear(),d.getMonth(),Math.min(d0.getDate(),ult)+(o.dias||0));
    l.push({venc:v.getTime(),valor:(i===n-1?t-base*(n-1):base)/100});
  }
  return l;
}
function lancaContas(o){
  var s=S(),n=o.parc||1;
  if(o.ctas||Math.round(total(o)*100)<n)return false;
  parcelas(o).forEach(function(p,i){
    s.contas.push({id:'C'+K.rid()+i,tipo:'receber',desc:o.num+(o.nome?' — '+o.nome:'')+(n>1?' ('+(i+1)+'/'+n+')':''),cat:'Pedido de venda',valor:p.valor,venc:p.venc,pago:0,ref:o.id});
  });
  o.ctas=1;return true;
}
function expedir(o,col){
  var s=S(),val=valores(o),id=o.num;
  /* Com vários aparelhos, dois podem usar o mesmo número antes de sincronizar: o final do código separa os pacotes. */
  if(K.nuvem||K.orderById(id))id=o.num+'-'+K.rid().slice(-5).toUpperCase();
  s.orders.push({id:id,canal:o.canal,produto:K.resumoItens(o.itens),codigo:id,coleta:col,etapa:0,t1:0,t2:0,ti:Date.now(),itens:o.itens.map(function(i,k){return {sku:i.sku,nome:i.nome,qtd:i.qtd,vt:val[k]};})});
  o.exp=id;
}
function entregar(o){
  var s=S(),val=valores(o),ts=Date.now(),b=o.bn||0;
  o.itens.forEach(function(i,k){var p=K.prodBySku(i.sku);if(p)K.mov('venda',i.sku,-i.qtd,o.num,'P'+o.id+'-'+k+'-'+b);
    s.sales.unshift({id:'P'+o.id+'-'+k+'-'+b,ts:ts,canal:o.canal,sku:i.sku,produto:i.nome,qtd:i.qtd,valor:val[k],custo:p?p.custo:0,pedido:o.num,op:K.me.nome});});
  o.st='atendido';o.dir=1;o.fim=ts;
}
function cancelar(o){
  var s=S(),p=pacote(o),ct=contasDe(o);
  if(p&&p.etapa===2&&!p.canc)return 'O pacote já foi conferido. Abra o pacote e cancele por lá antes, para o estoque voltar.';
  if(ct.some(function(c){return K.ctPg(c)>0;}))return 'Este pedido já tem recebimento. Desfaça a baixa no Financeiro antes de cancelar.';
  if(o.ctas&&!adm())return 'Este pedido já está no Financeiro. Só o administrador pode cancelar.';
  if(p&&!p.canc){p.canc=Date.now();p.cancBy=K.me.nome;K.auditLog(p.codigo,'cancelado',p.etapa,p.id);}
  if(o.dir){
    var b=o.bn||0;o.itens.forEach(function(i,k){if(K.prodBySku(i.sku))K.mov('ajuste',i.sku,i.qtd,'Cancelado '+o.num,'Q'+o.id+'-'+k+'-'+b);});
    s.sales=s.sales.filter(function(v){var meu=v.id.indexOf('P'+o.id+'-')===0;if(meu){K.arqDelVenda(v.id);K.nvDel('venda',v.id);}return !meu;});
    o.bn=b+1;delete o.dir;
  }
  ct.forEach(function(c){K.nvDel('conta',c.id);});s.contas=s.contas.filter(function(c){return c.ref!==o.id;});
  delete o.ctas;o.st='cancelado';o.fim=Date.now();return '';
}
function textoOrc(o){
  return 'Olá'+(o.nome?', '+o.nome.split(' ')[0]:'')+'! Segue o orçamento '+o.num+(S().loja?' da '+S().loja:'')+':\n\n'+o.itens.map(function(i){return i.qtd+'× '+i.nome+': '+brl(i.qtd*i.preco);}).join('\n')+(o.desc?'\nDesconto: '+brl(o.desc):'')+(o.frete?'\nFrete: '+brl(o.frete):'')+'\n\nTotal: '+brl(total(o))+'\nPagamento: '+(o.forma||'a combinar')+(o.parc>1?' em '+o.parc+' vezes':'')+(o.val?'\nVálido até '+K.fmtTs(o.val):'');
}
/* Telefone do cliente no formato do link do WhatsApp. */
function zap(cli){var c=byId(S().clientes,cli),t=c&&c.tel?c.tel.replace(/\D/g,''):'';return t.length===10||t.length===11?'55'+t:t;}
function painelOrc(id){
  var o=byId(S().orcs,id);if(!o)return;
  var k=sitO(o),tel=zap(o.cli);
  function bt(a,t,x){return '<button class="btn'+(x?' '+x:'')+'" data-act="'+a+'" data-id="'+esc(id)+'">'+t+'</button>';}
  K.abrePainel('Orçamento '+esc(o.num),'<p>'+tag(SITO,k)+' '+esc(o.nome)+(o.val?', válido até '+K.fmtTs(o.val):'')+'</p>'+detalhe(o)
   +(k==='aprovado'?(o.ped&&byId(S().pvendas,o.ped)?'<div class="acts"><button class="btn" data-act="x-pv" data-id="'+esc(o.ped)+'">Abrir o pedido</button></div>':'')
     :'<div class="acts">'+bt('x-orc-ped','Virar pedido','pri')+'<a class="btn" target="_blank" rel="noopener" data-act="x-orc-env" data-id="'+esc(id)+'" href="https://wa.me/'+tel+'?text='+encodeURIComponent(textoOrc(o))+'">Mandar no WhatsApp</a>'+bt('x-orc-cop','Copiar texto')+bt('x-orc-ed','Editar')+(k==='recusado'?'':bt('x-orc-rec','Cliente recusou'))+'</div>')
   +'<div class="acts pacts">'+bt('x-orc-print','Imprimir')+'</div>');
}
function imprimeVenda(o,tipo){
  var c=byId(S().clientes,o.cli)||{};
  imprime(tipo+' '+o.num,'<div class="oh"><div><b class="wm">'+esc(S().loja||'Skannio')+'</b><p>'+tipo+'</p></div><div class="r"><b class="m">'+esc(o.num)+'</b><p>'+K.fmtTs(o.ts)+'</p>'+(o.val&&tipo==='Orçamento'?'<p>Válido até '+K.fmtTs(o.val)+'</p>':'')+'</div></div><div class="ob"><div><span>Cliente</span><b>'+esc(o.nome||'Não informado')+'</b>'+[docFmt(c.doc),c.tel,[c.end,c.nro,c.compl,c.bairro].filter(Boolean).join(', '),[c.cidade,c.uf,c.cep].filter(Boolean).join(', ')].filter(Boolean).map(function(x){return '<p>'+esc(x)+'</p>';}).join('')+'</div><div><span>Pagamento</span><b>'+esc(o.forma||'A combinar')+'</b><p>'+(o.parc>1?o.parc+' parcelas':'À vista')+'</p></div><div><span>Atendido por</span><b>'+esc(o.op||'')+'</b></div></div>'
   +'<table><thead><tr><th>SKU</th><th>Produto</th><th class="r">Qtd</th><th class="r">Preço</th><th class="r">Total</th></tr></thead><tbody>'+o.itens.map(function(i){return '<tr><td>'+esc(i.sku)+'</td><td>'+esc(i.nome)+'</td><td class="r">'+i.qtd+'</td><td class="r">'+brl(i.preco)+'</td><td class="r">'+brl(i.qtd*i.preco)+'</td></tr>';}).join('')+'</tbody><tfoot>'+(o.desc?'<tr><td colspan="4" class="r">Desconto</td><td class="r">− '+brl(o.desc)+'</td></tr>':'')+(o.frete?'<tr><td colspan="4" class="r">Frete</td><td class="r">'+brl(o.frete)+'</td></tr>':'')+'<tr><td colspan="4" class="r">Total</td><td class="r"><b>'+brl(total(o))+'</b></td></tr></tfoot></table>'+(o.obs?'<p>'+esc(o.obs)+'</p>':'')+'<p style="margin-top:10mm;font-size:9pt">Documento sem valor fiscal.</p>');
}

/* ---------- Kits, variações e preço por canal ---------- */
function prec(){var p=S().prec||{};return {imp:p.imp||0,emb:p.emb||0,ads:p.ads||0,mg:p.mg==null?20:p.mg};}
function custoKit(l){return r2(l.reduce(function(a,c){var p=K.prodBySku(c.sku);return a+(p?p.custo*c.qtd:0);},0));}
/* Quanto sobra de cada venda e que preço deixa a margem pedida. */
function conta(custo,preco,canal){
  var t=S().taxas[canal]||{pct:0,fixo:0},q=prec(),com=preco*(Number(t.pct)||0)/100+(Number(t.fixo)||0),imp=preco*q.imp/100,ads=preco*q.ads/100,l=preco-custo-q.emb-com-imp-ads,div=1-((Number(t.pct)||0)+q.imp+q.ads+q.mg)/100;
  return {com:com,imp:imp,ads:ads,lucro:l,mg:preco?l/preco*100:0,ideal:div>0?Math.ceil((custo+q.emb+(Number(t.fixo)||0))/div*100)/100:null};
}
function mgTag(m){return '<span class="st '+(m<0?'zero':m<10?'low':'s2')+'">'+K.pctf(m)+'</span>';}
function viewCat(){
  var s=K.cur('cat','p'),s0=S(),body;
  if(s==='k'){
    var kits=s0.products.filter(function(p){return p.kit;}),e=ui.kit=ui.kit||{nome:'',sku:'',preco:'',itens:[]};
    body='<div class="xed"><div class="col">'+(kits.length?tabela(['Kit','O que leva','Dá para montar','Custo','Preço',''],kits.map(function(p){return '<tr><td><div>'+esc(p.nome)+'<br><span class="hint mono">'+esc(p.sku)+'</span></div></td><td><div>'+p.kit.map(function(c){var x=K.prodBySku(c.sku);return c.qtd+'× '+esc(x?x.nome:c.sku);}).join('<br>')+'</div></td><td class="m"><b>'+p.saldo+'</b></td><td class="m">'+brl(custoKit(p.kit))+'</td><td class="m">'+brl(p.preco)+'</td><td>'+(p.custo!==custoKit(p.kit)?'<button class="btn sm" data-act="x-kit-cus" data-id="'+esc(p.sku)+'">Atualizar custo</button>':'')+'</td></tr>';}).join(''),760):K.vazio('Nenhum kit ainda. Um kit junta produtos num SKU só: ao vender, cada componente sai do estoque.'))+'</div>'
     +'<aside class="card"><h2 class="ct">Novo kit</h2>'+campo('Nome',inp('kit.nome',e.nome,'maxlength="80"'))+campo('SKU',inp('kit.sku',e.sku,'maxlength="20"'))+campo('Preço (R$)',inp('kit.preco',e.preco,'inputmode="decimal"'))
     +'<form data-form="x-kit-i" class="addrow"><select id="xk_p" class="inp" aria-label="Componente">'+opts(s0.products.filter(function(p){return !p.kit;}).map(function(p){return [p.sku,p.nome];}),'')+'</select><input id="xk_q" class="qty" inputmode="numeric" value="1" aria-label="Quantidade"><button class="btn" type="submit">Pôr no kit</button></form>'
     +(e.itens.length?'<ul class="xped">'+e.itens.map(function(c,i){var p=K.prodBySku(c.sku);return '<li><span>'+c.qtd+'× '+esc(p?p.nome:c.sku)+'</span><button class="btn sm" data-act="x-kit-del" data-i="'+i+'">Tirar</button></li>';}).join('')+'</ul><p class="hint">Custo do kit: '+brl(custoKit(e.itens))+'</p>':'')+'<div id="xk_err" class="err" hidden></div><button class="btn pri" data-act="x-kit-ok">Criar kit</button></aside></div>';
  }else if(s==='v'){
    ui.vr=ui.vr||{nome:'',sku:'',a:'',b:'',preco:'',custo:'',minimo:''};var g=grade();
    body='<div class="card formcard"><h2 class="ct">Criar variações de uma vez</h2><p class="hint">Escreva as opções separadas por vírgula. Cada combinação vira um produto com SKU e estoque próprios.</p><div class="form3">'+campo('Nome do produto',inp('vr.nome',ui.vr.nome,'maxlength="50" placeholder="Capa de almofada"'))+campo('SKU base',inp('vr.sku',ui.vr.sku,'maxlength="10" placeholder="CAPA"'))+campo('Primeira variação',inp('vr.a',ui.vr.a,'placeholder="Azul, Verde, Cru"'))+campo('Segunda variação <span class="hint">(opcional)</span>',inp('vr.b',ui.vr.b,'placeholder="45 cm, 50 cm"'))+campo('Preço (R$)',inp('vr.preco',ui.vr.preco,'inputmode="decimal"'))+campo('Custo (R$)',inp('vr.custo',ui.vr.custo,'inputmode="decimal"'))+campo('Estoque mínimo',inp('vr.minimo',ui.vr.minimo,'inputmode="numeric"'))+'</div><div id="xgrade">'+gradeHTML(g)+'</div><div id="xv_err" class="err" hidden></div><div class="acts"><button class="btn pri" data-act="x-var-ok">Criar variações</button></div></div>';
  }else{
    var q=prec(),sel=K.prodBySku(ui.precSku)||s0.products[0];
    body='<section class="card" style="margin-bottom:16px"><h2 class="ct">O que entra na conta</h2><div class="form3">'+[['mg','Margem desejada (%)'],['imp','Imposto sobre a venda (%)'],['ads','Anúncios (%)'],['emb','Embalagem por pedido (R$)']].map(function(x){return campo(x[1],'<input type="text" inputmode="decimal" data-xprec="'+x[0]+'" value="'+n2(q[x[0]])+'">');}).join('')+'</div><p class="hint">A comissão e a tarifa de cada canal vêm de Financeiro, aba Taxas. Confira lá os valores atuais do seu contrato.</p></section>'
     +(sel?'<section class="card" style="margin-bottom:16px"><h2 class="ct">Preço ideal por canal</h2>'+campo('Produto','<select id="xprecs">'+opts(s0.products.map(function(p){return [p.sku,p.nome+' ('+p.sku+')'];}),sel.sku)+'</select>')+'<p>Custo: <b>'+brl(sel.custo)+'</b></p>'
       +tabela(['Canal','Preço hoje','Taxas do canal','Sobra','Margem','Preço ideal',''],K.CANAIS.map(function(c){var v=K.precoDe(sel,c),r=conta(sel.custo,v,c);return '<tr><td>'+esc(c)+'</td><td><input class="qty" inputmode="decimal" data-xpc="'+esc(c)+'" data-sku="'+esc(sel.sku)+'" value="'+n2(v)+'" aria-label="Preço em '+esc(c)+'"></td><td class="m">'+brl(r.com)+'</td><td class="m"><b class="'+(r.lucro<0?'neg':'')+'">'+brl(r.lucro)+'</b></td><td>'+mgTag(r.mg)+'</td><td class="m">'+(r.ideal==null?'impossível com essas taxas':brl(r.ideal))+'</td><td>'+(r.ideal!=null&&r.ideal!==v?'<button class="btn sm" data-act="x-pc" data-c="'+esc(c)+'" data-id="'+esc(sel.sku)+'">Usar</button>':'')+'</td></tr>';}).join(''),760)+'</section>'
       +'<h2 class="sec">Margem de todos os produtos</h2>'+tabela(['Produto','Custo'].concat(K.CANAIS),s0.products.slice(0,300).map(function(p){return '<tr><td><button class="lk" data-act="x-prec" data-id="'+esc(p.sku)+'">'+esc(p.nome)+'</button></td><td class="m">'+brl(p.custo)+'</td>'+K.CANAIS.map(function(c){return '<td>'+mgTag(conta(p.custo,K.precoDe(p,c),c).mg)+'</td>';}).join('')+'</tr>';}).join(''),760)
      :K.vazio('Cadastre produtos em Estoque para calcular os preços.'));
  }
  return K.head('Kits e preços')+K.subs('cat',[['p','Preço por canal'],['k','Kits'],['v','Variações']])+body;
}
function grade(){
  var v=ui.vr,f=function(t){var m={};return String(t||'').split(',').map(function(x){return x.trim();}).filter(function(x){var k=norm(x);if(!x||m[k])return false;m[k]=1;return true;});},a=f(v.a),b=f(v.b),out=[],usa={};
  function cod(t){return norm(t).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);}
  a.forEach(function(x){(b.length?b:['']).forEach(function(y){var sku=[v.sku.trim().toUpperCase(),cod(x),cod(y)].filter(Boolean).join('-').slice(0,20),base=sku,n=2;while(usa[sku])sku=base.slice(0,17)+'-'+n++;usa[sku]=1;out.push({sku:sku,nome:(v.nome.trim()+' '+x+(y?' '+y:'')).slice(0,80)});});});
  return out;
}
function gradeHTML(g){return g.length?'<p class="hint">'+g.length+(g.length===1?' produto será criado:':' produtos serão criados:')+'</p><ul class="xped">'+g.slice(0,30).map(function(x){return '<li><span class="mono">'+esc(x.sku)+'</span><span>'+esc(x.nome)+'</span></li>';}).join('')+'</ul>'+(g.length>30?'<p class="hint">e mais '+(g.length-30)+'.</p>':''):'';}

/* ---------- Depósitos ---------- */
/* O saldo total é o do produto. Cada depósito extra guarda só o que foi transferido para ele; o resto está no principal. */
function noDep(sku,dep){var n=0;S().transf.forEach(function(t){if(t.sku!==sku)return;if(t.para===dep)n+=t.qtd;if(t.de===dep)n-=t.qtd;});return n;}
function saldoDep(p,dep){if(dep)return noDep(p.sku,dep);return S().deps.reduce(function(a,d){return a-noDep(p.sku,d.id);},p.saldo);}
function viewDeps(){
  var s=S(),d=s.deps,t=ui.tr=ui.tr||{sku:'',qtd:'',de:'',para:''},lst=[['','Principal']].concat(d.map(function(x){return [x.id,x.nome];})),ps=s.products.filter(function(p){return !p.kit;});
  function nome(id){var x=byId(d,id);return id?x?x.nome:'Depósito removido':'Principal';}
  if(!t.para&&d[0])t.para=d[0].id;if(!t.sku&&ps[0])t.sku=ps[0].sku;
  return (d.length?'<form class="card formcard" data-form="x-transf" style="margin-bottom:16px"><h2 class="ct">Transferir entre depósitos</h2><div class="form3">'+campo('Produto','<select data-m="tr.sku">'+opts(ps.map(function(p){return [p.sku,p.nome];}),t.sku)+'</select>')+campo('Quantidade',inp('tr.qtd',t.qtd,'inputmode="numeric" maxlength="6"'))+campo('Sai de','<select data-m="tr.de">'+opts(lst,t.de)+'</select>')+campo('Vai para','<select data-m="tr.para">'+opts(lst,t.para)+'</select>')+'</div><div class="acts"><button class="btn pri" type="submit">Transferir</button></div><p class="hint">Vendas e conferências saem sempre do Principal.</p></form>'
     +tabela(['Produto','Total','Principal'].concat(d.map(function(x){return esc(x.nome);})),ps.slice(0,300).map(function(p){var a=saldoDep(p,'');return '<tr><td>'+esc(p.nome)+'</td><td class="m"><b>'+p.saldo+'</b></td><td class="m"><span class="'+(a<0?'neg':'')+'">'+a+'</span></td>'+d.map(function(x){return '<td class="m">'+noDep(p.sku,x.id)+'</td>';}).join('')+'</tr>';}).join(''),560)
     +(s.transf.length?'<h2 class="sec">Últimas transferências</h2>'+tabela(['Data','Produto','Qtd','De','Para','Por'],s.transf.slice(0,50).map(function(x){var p=K.prodBySku(x.sku);return '<tr><td class="m">'+K.fmtDT(x.ts)+'</td><td>'+esc(p?p.nome:x.sku)+'</td><td class="m">'+x.qtd+'</td><td>'+esc(nome(x.de))+'</td><td>'+esc(nome(x.para))+'</td><td>'+esc(x.op)+'</td></tr>';}).join('')):'')
     :'<p style="margin-bottom:14px">Hoje todo o estoque está no depósito <b>Principal</b>. Crie outro se você guarda mercadoria em mais de um lugar, como loja, garagem ou centro do marketplace.</p>')
   +(adm()?'<section class="card formcard" style="margin-top:16px"><h2 class="ct">Depósitos</h2><form class="addrow" data-form="x-dep"><input id="xdep" type="text" maxlength="40" placeholder="Nome do depósito" aria-label="Nome do depósito"><button class="btn" type="submit">Criar depósito</button></form>'+(d.length?'<ul class="xped">'+d.map(function(x){var tem=ps.some(function(p){return noDep(p.sku,x.id)!==0;});return '<li><span>'+esc(x.nome)+'</span>'+(tem?'<span class="hint">com estoque</span>':'<button class="btn sm" data-act="x-dep-del" data-id="'+esc(x.id)+'">Remover</button>')+'</li>';}).join('')+'</ul>':'')+'</section>':'');
}
function transfere(){
  var s=S(),t=ui.tr,p=K.prodBySku(t.sku),q=Number(t.qtd);
  if(!p)return K.toast('Escolha o produto.');
  if(!(q>0&&q%1===0))return K.toast('Informe a quantidade, em número inteiro.');
  if(t.de===t.para)return K.toast('Escolha dois depósitos diferentes.');
  var tem=saldoDep(p,t.de);if(q>tem)return K.toast('Só tem '+tem+' nesse depósito.');
  s.transf.unshift({id:'T'+K.rid(),ts:Date.now(),sku:p.sku,qtd:q,de:t.de,para:t.para,op:K.me.nome});
  t.qtd='';K.save();K.render();K.toast('Transferência registrada.');
}

/* ---------- Caixas e bancos ---------- */
/* O extrato nasce das baixas do Financeiro que indicam o caixa, mais as transferências entre caixas. */
function extrato(id){
  var l=[];
  S().contas.forEach(function(c){(c.pagos||[]).forEach(function(x){if(x.cx===id)l.push({ts:x.ts,v:c.tipo==='pagar'?-x.v:x.v,t:c.desc,cat:c.cat,fit:x.fit,ref:x});});});
  S().lancs.forEach(function(x){if(x.de===id)l.push({ts:x.ts,v:-x.v,t:'Transferência para '+nomeCx(x.para),cat:'Transferência',fit:x.fd,lc:x,lado:'fd',ref:x});if(x.para===id)l.push({ts:x.ts,v:x.v,t:'Transferência de '+nomeCx(x.de),cat:'Transferência',fit:x.fp,lc:x,lado:'fp',ref:x});});
  return l.sort(function(a,b){return a.ts-b.ts;});
}
function nomeCx(id){var c=byId(S().caixas,id);return c?c.nome:'caixa removido';}
function saldoCx(c){return r2(extrato(c.id).reduce(function(a,x){return a+x.v;},c.ini));}
function viewCaixa(){
  var s=K.cur('caixa','s'),cs=S().caixas,body,cx=byId(cs,ui.cxSel)||cs[0];if(cx)ui.cxSel=cx.id;
  var seletor=cs.length?'<div class="tools"><select id="xcx" aria-label="Caixa ou banco">'+opts(cs.map(function(c){return [c.id,c.nome];}),ui.cxSel)+'</select></div>':'';
  if(!cs.length&&s!=='s')body=K.vazio('Crie o primeiro caixa ou banco na aba Saldos.');
  else if(s==='e'){
    var ac=cx.ini,l=extrato(cx.id).map(function(x){ac=r2(ac+x.v);x.s=ac;return x;}).reverse();
    body=seletor+'<div class="cols">'+tile('Saldo',brl(ac),'',ac<0)+tile('Lançamentos',l.length)+tile('Conciliados com o banco',l.filter(function(x){return x.fit;}).length)+'</div>'
     +tabela(['Data','Descrição','Categoria','Valor','Saldo','Banco'],l.slice(0,300).map(function(x){return '<tr><td class="m">'+K.fmtTs(x.ts)+'</td><td>'+esc(x.t)+'</td><td>'+esc(x.cat)+'</td><td class="m"><b class="'+(x.v<0?'neg':'')+'">'+brl(x.v)+'</b></td><td class="m">'+brl(x.s)+'</td><td>'+(x.fit?'<span class="st s2">Conciliado</span>':'<span class="hint">—</span>')+'</td></tr>';}).join(''),760);
  }else if(s==='o')body=seletor+viewOfx(cx);
  else{
    ui.ncx=ui.ncx||{nome:'',tipo:'banco',ini:''};ui.tcx=ui.tcx||{de:'',para:'',v:'',d:''};var tot=cs.reduce(function(a,c){return a+saldoCx(c);},0);
    body=(cs.length?'<div class="cols">'+tile('Total',brl(tot),cs.length+(cs.length===1?' conta':' contas'),tot<0)+cs.map(function(c){var v=saldoCx(c);return tile(esc(c.nome),brl(v),c.tipo==='banco'?'Banco':c.tipo==='carteira'?'Carteira digital':'Dinheiro',v<0);}).join('')+'</div>':'<p style="margin-bottom:14px">Cadastre onde o dinheiro fica. Depois, ao pagar ou receber uma conta, escolha o caixa e o saldo se atualiza sozinho.</p>')
     +'<div class="two" style="margin-top:0"><form class="card" data-form="x-cx"><h2 class="ct">Novo caixa ou banco</h2>'+campo('Nome',inp('ncx.nome',ui.ncx.nome,'maxlength="40" placeholder="Ex.: Banco, Mercado Pago, Dinheiro"'))+campo('Tipo','<select data-m="ncx.tipo">'+opts([['banco','Banco'],['carteira','Carteira digital'],['dinheiro','Dinheiro']],ui.ncx.tipo)+'</select>')+campo('Saldo de hoje (R$)',inp('ncx.ini',ui.ncx.ini,'inputmode="decimal"'))+'<button class="btn pri" type="submit">Criar</button></form>'
     +(cs.length>1?'<form class="card" data-form="x-tcx"><h2 class="ct">Transferir dinheiro</h2>'+campo('Sai de','<select data-m="tcx.de">'+opts(cs.map(function(c){return [c.id,c.nome];}),ui.tcx.de=ui.tcx.de||cs[0].id)+'</select>')+campo('Vai para','<select data-m="tcx.para">'+opts(cs.map(function(c){return [c.id,c.nome];}),ui.tcx.para=ui.tcx.para||cs[1].id)+'</select>')+campo('Valor (R$)',inp('tcx.v',ui.tcx.v,'inputmode="decimal"'))+campo('Data','<input type="date" data-m="tcx.d" value="'+esc(ui.tcx.d||(ui.tcx.d=K.todayISO()))+'">')+'<button class="btn pri" type="submit">Transferir</button></form>':'')+'</div>'
     +(cs.length?'<h2 class="sec">Contas cadastradas</h2><ul class="xped">'+cs.map(function(c){var tem=extrato(c.id).length;return '<li><span>'+esc(c.nome)+'</span>'+(tem?'<span class="hint">'+tem+' lançamentos</span>':'<button class="btn sm" data-act="x-cx-del" data-id="'+esc(c.id)+'">Remover</button>')+'</li>';}).join('')+'</ul>':'');
  }
  return K.head('Caixas e bancos')+K.subs('caixa',[['s','Saldos'],['e','Extrato'],['o','Conciliar extrato']])+body;
}
/* Lê o OFX dos bancos brasileiros: com ou sem fechamento das marcas, ponto ou vírgula no valor. */
function lerOfx(t){
  var vistos={};
  return String(t).split(/<STMTTRN>/i).slice(1).map(function(b){
    b=b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0];
    function g(k){var m=b.match(new RegExp('<'+k+'>([^<\\r\\n]*)','i'));return m?m[1].replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim():'';}
    var d=g('DTPOSTED').match(/^(\d{4})(\d\d)(\d\d)/),v=num(g('TRNAMT').replace(/^\+/,''));if(!d||!v)return null;
    var x={ts:new Date(+d[1],d[2]-1,+d[3],12).getTime(),v:r2(v),t:(g('MEMO')||g('NAME')||g('TRNTYPE')).slice(0,120)};
    /* Alguns bancos repetem o identificador: junta data e valor, e numera os iguais. */
    var k=(g('FITID')||x.t)+'/'+d[0]+'/'+x.v;vistos[k]=(vistos[k]||0)+1;x.fit=(k+(vistos[k]>1?'#'+vistos[k]:'')).slice(0,390);return x;
  }).filter(Boolean);
}
function casa(cx){
  var ex=extrato(cx.id),feitos={},usados=[];ex.forEach(function(x){if(x.fit)feitos[x.fit]=1;});
  /* Cobranças por Pix levam a identificação do pedido: quando o banco a escreve no extrato, o par é certo. */
  var cob=[];S().pvendas.forEach(function(p){if(p.ctas&&p.st!=='cancelado')PIX.abertas(p).forEach(function(x){cob.push(x);});});
  var certo={};ui.ofx.forEach(function(o){
    if(feitos[o.fit]||o.v<=0)return;var pal=o.t.toUpperCase().split(/[^A-Z0-9]+/);
    var px=cob.filter(function(x){return usados.indexOf(x.conta)<0&&Math.abs(x.valor-o.v)<.005&&pal.indexOf(x.tx)>=0;})[0];
    if(px){usados.push(px.conta);certo[o.fit]=px.conta;}
  });
  return ui.ofx.map(function(o){
    if(feitos[o.fit])return {o:o,ok:1};
    var px=certo[o.fit];if(px)return {o:o,conta:px};
    function perto(l,f){return l.filter(function(x){return usados.indexOf(x)<0;}).sort(function(a,b){return Math.abs(f(a)-o.ts)-Math.abs(f(b)-o.ts);})[0];}
    var m=perto(ex.filter(function(x){return !x.fit&&usados.indexOf(x.ref)<0&&Math.abs(x.v-o.v)<.005&&Math.abs(x.ts-o.ts)<=5*DIA;}),function(x){return x.ts;});
    if(m){usados.push(m.ref);return {o:o,mov:m};}
    var c=perto(S().contas.filter(function(c){return !c.pago&&(c.tipo==='pagar')===(o.v<0)&&Math.abs(K.ctRest(c)-Math.abs(o.v))<.005&&Math.abs(c.venc-o.ts)<=20*DIA;}),function(c){return c.venc;});
    if(c){usados.push(c);return {o:o,conta:c};}
    return {o:o};
  });
}
function viewOfx(cx){
  var up='<label class="btn'+(ui.ofx?'':' pri')+'" style="cursor:pointer">'+(ui.ofx?'Trocar arquivo':'Escolher arquivo OFX')+'<input type="file" id="xofx" accept=".ofx,.OFX" hidden></label>';
  if(!ui.ofx)return '<section class="card formcard"><h2 class="ct">Conciliar com o banco</h2><p>No site do seu banco, baixe o extrato em formato <b>OFX</b> e carregue aqui. O Skannio compara cada linha com as suas contas e sugere a baixa. O arquivo é lido neste aparelho e não vai para lugar nenhum.</p><div class="acts">'+up+'</div></section>';
  var l=casa(cx),ok=l.filter(function(x){return x.ok;}).length,sg=l.filter(function(x){return x.mov||x.conta;}).length;
  return '<div class="cols">'+tile('No arquivo',l.length)+tile('Já conciliados',ok)+tile('Com sugestão',sg)+tile('Sem par',l.length-ok-sg)+'</div><div class="acts" style="margin-bottom:12px">'+(sg?'<button class="btn pri" data-act="x-ofx-todos">Aceitar '+(sg===1?'a sugestão':'as '+sg+' sugestões')+'</button>':'')+up+'<button class="btn" data-act="x-ofx-x">Fechar</button></div>'
   +tabela(['Data','Banco','Valor','No Skannio',''],l.map(function(x,i){var o=x.o,id=esc(o.fit),pg=o.v<0;
     return '<tr><td class="m">'+K.fmtTs(o.ts)+'</td><td>'+esc(o.t)+'</td><td class="m"><b class="'+(pg?'neg':'')+'">'+brl(o.v)+'</b></td><td>'+(x.ok?'<span class="st s2">Conciliado</span>':x.mov?'Já lançado: '+esc(x.mov.t):x.conta?(pg?'Conta a pagar: ':'Conta a receber: ')+esc(x.conta.desc)+' <span class="hint">vence '+K.fmtTs(x.conta.venc)+'</span>':'<select class="inp" data-xcat="'+i+'" aria-label="Categoria">'+opts(pg?K.CATS_P:K.CATS_R,pg?'Despesa operacional':'Outras receitas')+'</select>')+'</td><td>'+(x.ok?'':'<button class="btn sm" data-act="x-ofx-1" data-i="'+i+'" data-id="'+id+'">'+(x.mov?'Conciliar':x.conta?'Dar baixa':'Lançar')+'</button>')+'</td></tr>';}).join(''),760);
}
function concilia(cx,x,cat){
  var o=x.o,v=Math.abs(o.v);
  if(x.mov){if(x.mov.lc)x.mov.lc[x.mov.lado]=o.fit;else x.mov.ref.fit=o.fit;return;}
  var b={v:v,ts:o.ts,op:K.me.nome,cx:cx.id,fit:o.fit};
  if(x.conta){var c=x.conta;c.pagos=c.pagos||[];c.pagos.push(b);c.pago=K.ctRest(c)<=.004?o.ts:0;return;}
  S().contas.push({id:'C'+K.rid(),tipo:o.v<0?'pagar':'receber',desc:o.t.slice(0,80)||'Lançamento do banco',cat:cat,valor:v,venc:K.startOfDay(o.ts),pago:o.ts,pagos:[b]});
}

/* ---------- Relatórios ---------- */
function periodo(){var d=ui.rp||30,a=K.startOfDay(Date.now())-(d-1)*DIA;return [a,Date.now()+1,d];}
function agrupa(vs,chave){
  var m={},imp=prec().imp;
  vs.forEach(function(v){var k=chave(v);if(k==null)return;var g=m[k.id]=m[k.id]||{id:k.id,nome:k.nome,canal:v.canal,ts:v.ts,n:0,un:0,fat:0,custo:0,taxa:0,imp:0};g.n++;g.un+=v.qtd;g.fat+=v.valor;g.custo+=K.saleCusto(v);g.taxa+=K.saleTaxa(v);g.imp+=v.valor*imp/100;});
  return Object.keys(m).map(function(k){var g=m[k];g.lucro=g.fat-g.custo-g.taxa-g.imp;g.mg=g.fat?g.lucro/g.fat*100:0;return g;});
}
function relDados(){
  var s=K.cur('rel','m'),p=periodo(),vs=K.salesRange(p[0],p[1]),pv={};S().pvendas.forEach(function(o){pv[o.num]=o;if(o.exp)pv[o.exp]=o;});
  if(s==='p')return agrupa(vs,function(v){return {id:v.sku||v.produto,nome:v.produto};}).sort(function(a,b){return b.lucro-a.lucro;});
  if(s==='c')return agrupa(vs,function(v){var o=pv[v.pedido];return o&&o.cli?{id:o.cli,nome:o.nome}:null;}).sort(function(a,b){return b.fat-a.fat;});
  return agrupa(vs,function(v){return {id:v.pedido||v.id,nome:v.pedido||'Balcão'};}).sort(ui.rpior?function(a,b){return a.lucro-b.lucro;}:function(a,b){return b.ts-a.ts;});
}
function meses(){
  var out=[],d=new Date();d.setDate(1);d.setHours(0,0,0,0);
  for(var i=5;i>=0;i--){var a=new Date(d.getFullYear(),d.getMonth()-i,1),b=new Date(d.getFullYear(),d.getMonth()-i+1,1);out.push({a:a.getTime(),b:b.getTime(),n:a.toLocaleDateString('pt-BR',{month:'short',year:'2-digit'}).replace('.','')});}
  var linhas={};S().contas.forEach(function(c){var pg=c.pagos&&c.pagos.length?c.pagos:c.pago?[{v:c.valor,ts:c.pago}]:[];pg.forEach(function(x){out.forEach(function(m,i){if(x.ts>=m.a&&x.ts<m.b){var k=c.tipo+'|'+c.cat;(linhas[k]=linhas[k]||[0,0,0,0,0,0])[i]+=x.v;}});});});
  return {m:out,l:linhas};
}
function viewRel(){
  var s=K.cur('rel','m'),p=periodo(),body;
  var per='<div class="per" role="group" aria-label="Período">'+[7,30,90].map(function(d){return '<button data-act="x-rp" data-v="'+d+'" aria-pressed="'+(p[2]===d)+'"'+(p[2]===d?' class="on"':'')+'>'+d+' dias</button>';}).join('')+'</div>';
  if(s==='f'){
    var f=meses(),tot=[0,0,0,0,0,0];
    var bloco=function(tp,nome){var ks=Object.keys(f.l).filter(function(k){return k.indexOf(tp+'|')===0;}).sort(),st=[0,0,0,0,0,0],sg=tp==='pagar'?-1:1;var h=ks.map(function(k){return '<tr><td>'+esc(k.split('|')[1])+'</td>'+f.l[k].map(function(v,i){st[i]+=v;tot[i]+=sg*v;return '<td class="m">'+(v?brl(v):'—')+'</td>';}).join('')+'</tr>';}).join('');return '<tr class="xsub"><td><b>'+nome+'</b></td>'+st.map(function(v){return '<td class="m"><b>'+brl(v)+'</b></td>';}).join('')+'</tr>'+h;};
    var ent=bloco('receber','Entrou'),sai=bloco('pagar','Saiu');
    body='<p class="hint" style="margin-bottom:10px">O que foi recebido e pago de verdade em cada mês, pelas baixas do Financeiro.</p>'+tabela(['Categoria'].concat(f.m.map(function(m){return m.n;})),ent+sai+'<tr class="xsub"><td><b>Sobrou</b></td>'+tot.map(function(v){return '<td class="m"><b class="'+(v<0?'neg':'')+'">'+brl(v)+'</b></td>';}).join('')+'</tr>',860);
  }else{
    var l=relDados(),t=l.reduce(function(a,g){a.f+=g.fat;a.l+=g.lucro;a.r+=g.lucro<0?1:0;return a;},{f:0,l:0,r:0}),cab={m:['Pedido','Canal'],p:['Produto','Unidades'],c:['Cliente','Itens']}[s];
    body='<div class="cols">'+tile('Vendido',brl(t.f))+tile('Sobrou',brl(t.l),'',t.l<0)+tile('Margem',K.pctf(t.f?t.l/t.f*100:0))+tile(s==='m'?'Pedidos com prejuízo':s==='p'?'Produtos com prejuízo':'Clientes',s==='c'?l.length:t.r)+'</div>'
     +'<div class="acts" style="margin-bottom:10px">'+(s==='m'?'<button class="btn sm" data-act="x-rpior" aria-pressed="'+!!ui.rpior+'">'+(ui.rpior?'Mostrar os mais recentes':'Mostrar os piores primeiro')+'</button>':'')+'<button class="btn sm" data-act="x-rel-csv">Exportar CSV</button></div>'
     +(l.length?tabela(cab.concat(['Vendido','Custo','Taxas','Imposto','Sobrou','Margem']),l.slice(0,300).map(function(g){return '<tr><td>'+esc(g.nome)+'</td><td>'+(s==='m'?esc(g.canal):g.un)+'</td><td class="m">'+brl(g.fat)+'</td><td class="m">'+brl(g.custo)+'</td><td class="m">'+brl(g.taxa)+'</td><td class="m">'+brl(g.imp)+'</td><td class="m"><b class="'+(g.lucro<0?'neg':'')+'">'+brl(g.lucro)+'</b></td><td>'+mgTag(g.mg)+'</td></tr>';}).join(''),900):K.vazio(s==='c'?'Aparecem aqui os clientes dos pedidos de venda já atendidos no período.':'Nenhuma venda no período.'))
     +'<p class="hint" style="margin-top:10px">Taxas de Financeiro, aba Taxas. Imposto de Kits e preços'+(prec().imp?': '+K.pctf(prec().imp):', hoje em 0%')+'. Não entram anúncios nem custos fixos, como aluguel.</p>';
  }
  return K.head('Relatórios','',s==='f'?'':per)+K.subs('rel',[['m','Margem por pedido'],['p','Por produto'],['c','Por cliente'],['f','Dinheiro mês a mês']])+body;
}

/* ---------- Busca geral ---------- */
function abreBusca(){if(!K.me)return;K.abrePainel('Buscar','<input type="search" id="xbusca" class="inp" placeholder="Pedido, cliente, produto ou tela" aria-label="Buscar em tudo" autocomplete="off"><div id="xres" aria-live="polite">'+resBusca('')+'</div>');var i=K.$('#xbusca');if(i)i.focus();}
function resBusca(t){
  var q=norm(t).trim(),s=S(),gr=[];
  function g(nome,l){if(l.length)gr.push('<h3>'+nome+'</h3><ul class="xbus">'+l.slice(0,6).join('')+'</ul>');}
  function li(a,id,x,y){return '<li><button data-act="'+a+'" data-id="'+esc(id)+'"><b>'+esc(x)+'</b><span class="hint">'+esc(y)+'</span></button></li>';}
  function tem(x){return norm(x).indexOf(q)>=0;}
  var telas=[];K.NAV.forEach(function(n){n[1].forEach(function(i){if(K.allowed(i[0])&&(!q||tem(i[1]+' '+n[0])))telas.push('<li><button data-act="nav" data-v="'+i[0]+'"><b>'+i[1]+'</b><span class="hint">'+n[0]+'</span></button></li>');});});
  if(q){
    if(K.allowed('pv')){g('Pedidos de venda',s.pvendas.filter(function(o){return tem(o.num+' '+o.nome);}).map(function(o){return li('x-pv',o.id,o.num,(o.nome||'Sem cliente')+', '+brl(total(o)));}));g('Orçamentos',s.orcs.filter(function(o){return tem(o.num+' '+o.nome);}).map(function(o){return li('x-orc',o.id,o.num,o.nome+', '+brl(total(o)));}));}
    if(K.allowed('cli'))g('Clientes',s.clientes.filter(function(c){return tem([c.nome,c.doc,c.tel,c.email].join(' '));}).map(function(c){return li('x-cli',c.id,c.nome,c.tel||c.email||'');}));
    g('Pacotes',s.orders.filter(function(o){return tem([o.id,o.codigo,o.rastreio].join(' '));}).map(function(o){return li('ped',o.id,o.id,o.canal+', '+o.produto);}));
    g('Produtos',s.products.filter(function(p){return tem([p.nome,p.sku,p.ean].join(' '));}).map(function(p){return li('prod',p.sku,p.nome,p.sku+', saldo '+p.saldo);}));
  }
  g('Telas',telas);
  return gr.join('')||'<p class="hint">Nada encontrado para “'+esc(t)+'”.</p>';
}

/* ---------- Ações ---------- */
var ACT={
  busca:abreBusca,
  cli:function(id){painelCliente(id);},
  'cli-del':function(id){var s=S();s.clientes=s.clientes.filter(function(c){return c.id!==id;});K.nvDel('cliente',id);K.save();K.fechaPainel();K.render();K.toast('Cliente excluído.');},
  'cli-csv':function(){K.csvDown('Clientes '+K.todayISO(),['Nome','Documento','Telefone','E-mail','Endereço','Cidade','UF','CEP','Observação'],S().clientes.map(function(c){return [c.nome,docFmt(c.doc),c.tel,c.email,c.end,c.cidade,c.uf,c.cep,c.obs];}));},
  novo:function(id,b){rascunho(b.getAttribute('data-v'));},
  sit:function(id,b){ui.xf=b.getAttribute('data-v');K.render();},
  pv:function(id){ui.confirm=null;painelPv(id);},orc:painelOrc,
  'pv-x':function(){ui.pvE=null;K.render();},
  'pv-ok':function(id,b){salvaPv(b.getAttribute('data-v'));},
  'i-del':function(id,b){ui.pvE.itens.splice(Number(b.getAttribute('data-i')),1);K.render();},
  'pv-ed':function(id){var o=byId(S().pvendas,id);if(!o||o.exp||o.dir)return;if(o.ctas){painelPv(id,'O recebimento já foi lançado. Para mudar valores, cancele e duplique o pedido.');return;}K.fechaPainel();rascunho('ped',o);},
  'pv-apr':function(id){var o=byId(S().pvendas,id);if(!o||o.st!=='aberto')return;o.st='aprovado';K.save();K.render();
    var rv=K.reservas(),f=o.itens.filter(function(i){var p=K.prodBySku(i.sku);return p&&p.saldo<(rv[i.sku]||0);}).map(function(i){return i.nome;});painelPv(id,f.length?'Aprovado, mas o estoque não cobre tudo o que está reservado: '+f.join(', ')+'.':'');},
  'pv-exp':function(id){var o=byId(S().pvendas,id),c=K.$('#xcol').value.trim();if(!o||o.st!=='aprovado'||o.exp)return;if(!c){K.toast('Informe a gaiola ou a transportadora.');return;}expedir(o,c);K.save();K.render();painelPv(id);K.toast(o.num+' está na expedição.');},
  'pv-dir':function(id){var o=byId(S().pvendas,id);if(!o||o.st!=='aprovado'||o.exp)return;
    var pre={};o.itens.forEach(function(i){var p=K.prodBySku(i.sku);if(p)(p.kit||[{sku:p.sku,qtd:1}]).forEach(function(c){pre[c.sku]=(pre[c.sku]||0)+c.qtd*i.qtd;});});
    var f=Object.keys(pre).filter(function(k){var p=K.prodBySku(k);return p&&p.saldo<pre[k];}).map(function(k){var p=K.prodBySku(k);return p.nome+' (saldo '+p.saldo+')';});
    if(f.length&&!(adm()&&pergunta('pvs:'+id))){if(adm())ui.confirm='pvs:'+id;painelPv(id,'Sem saldo: '+f.join(', ')+'.'+(adm()?'':' Só o administrador pode entregar sem saldo.'));return;}
    ui.confirm=null;entregar(o);K.save();K.render();painelPv(id);K.toast('Pedido atendido. Estoque baixado.');},
  'pv-pac':function(id){var o=byId(S().pvendas,id);if(o&&o.exp)K.painelPedido(o.exp);},
  'pv-ct':function(id){var o=byId(S().pvendas,id);if(!o)return;var ok=lancaContas(o);if(!ok){K.toast('Não há valor a receber.');return;}K.save();K.render();painelPv(id);K.toast('Recebimento lançado no Financeiro.');},
  'pv-can':function(id){var o=byId(S().pvendas,id);if(!o||o.st==='cancelado')return;if(!pergunta('pvc:'+id)){ui.confirm='pvc:'+id;painelPv(id);return;}ui.confirm=null;var e=cancelar(o);if(e){painelPv(id,e);return;}K.save();K.render();painelPv(id);},
  'pv-dup':function(id){var o=byId(S().pvendas,id);if(!o)return;K.fechaPainel();rascunho('ped',o);ui.pvE.id='';ui.pvE.num='';K.render();},
  'pv-print':function(id){var o=byId(S().pvendas,id);if(o)imprimeVenda(o,'Pedido de venda');},
  'orc-print':function(id){var o=byId(S().orcs,id);if(o)imprimeVenda(o,'Orçamento');},
  'orc-ed':function(id){var o=byId(S().orcs,id);if(o){K.fechaPainel();rascunho('orc',o);}},
  'orc-cop':function(id){var o=byId(S().orcs,id);if(o)K.copiar(textoOrc(o),'Texto copiado.');},
  'orc-env':function(id){var o=byId(S().orcs,id);if(o&&o.st==='aberto'){o.st='enviado';K.save();K.render();}},
  'orc-rec':function(id){var o=byId(S().orcs,id);if(o){o.st='recusado';K.save();K.render();painelOrc(id);}},
  'orc-ped':function(id){var s=S(),o=byId(s.orcs,id);if(!o||o.st==='aprovado')return;var p={id:'PV'+K.rid(),num:numero(s.pvendas,'PV-'),ts:Date.now(),op:K.me.nome,orc:o.id,st:'aberto'};['cli','nome','canal','desc','frete','obs','forma','parc','dias'].forEach(function(k){p[k]=o[k];});p.itens=o.itens.map(function(i){return {sku:i.sku,nome:i.nome,qtd:i.qtd,preco:i.preco};});s.pvendas.unshift(p);o.st='aprovado';o.ped=p.id;K.save();ui.view='pv';ui.sub.pv='p';K.render();painelPv(p.id);K.toast(o.num+' virou '+p.num+'.');},
  'kit-del':function(id,b){ui.kit.itens.splice(Number(b.getAttribute('data-i')),1);K.render();},
  'kit-cus':function(id){var p=K.prodBySku(id);if(p&&p.kit&&adm()){p.custo=custoKit(p.kit);K.save();K.render();K.toast('Custo do kit atualizado.');}},
  'kit-ok':function(){
    var e=ui.kit,sku=e.sku.trim().toUpperCase(),v=num(e.preco);function erro(m){var x=K.$('#xk_err');x.textContent=m;x.hidden=false;}
    if(!adm())return;if(e.nome.trim().length<2)return erro('Informe o nome do kit.');if(!/^[A-Z0-9._-]{2,20}$/.test(sku))return erro('SKU: 2 a 20 letras, números, ponto, hífen ou sublinhado.');if(K.prodBySku(sku))return erro('Já existe um produto com esse SKU.');
    if(!(v>0))return erro('Informe o preço.');if(!e.itens.length||(e.itens.length===1&&e.itens[0].qtd<2))return erro('Um kit precisa de pelo menos duas unidades.');
    S().products.push({sku:sku,nome:e.nome.trim(),ean:'',preco:r2(v),custo:custoKit(e.itens),minimo:0,saldo:0,kit:e.itens});K.kitSaldos();ui.kit=null;K.save();K.render();K.toast('Kit criado.');},
  'var-ok':function(){
    var v=ui.vr,g=grade(),pr=num(v.preco),cu=v.custo?num(v.custo):0,mi=v.minimo?num(v.minimo):0;function erro(m){var x=K.$('#xv_err');x.textContent=m;x.hidden=false;}
    if(!adm())return;if(v.nome.trim().length<2)return erro('Informe o nome do produto.');if(!/^[A-Z0-9._-]{2,10}$/i.test(v.sku.trim()))return erro('SKU base: 2 a 10 letras, números, ponto, hífen ou sublinhado.');if(!g.length)return erro('Escreva pelo menos uma opção de variação.');if(g.length>100)return erro('São '+g.length+' combinações. Crie até 100 por vez.');
    if(!(pr>0)||!(cu>=0)||!(mi>=0))return erro('Confira preço, custo e estoque mínimo.');var ja=g.filter(function(x){return K.prodBySku(x.sku);});if(ja.length)return erro('Já existe o SKU '+ja[0].sku+'.');
    g.forEach(function(x){S().products.push({sku:x.sku,nome:x.nome,ean:'',preco:r2(pr),custo:r2(cu),minimo:Math.round(mi),saldo:0,pai:v.sku.trim().toUpperCase()});});ui.vr=null;K.save();ui.view='est';ui.sub.est='s';K.render();K.toast(g.length+' produtos criados. Inclua o código de barras de cada um quando tiver.');},
  pc:function(id,b){var p=K.prodBySku(id),c=b.getAttribute('data-c');if(!p||!adm())return;p.pc=p.pc||{};p.pc[c]=conta(p.custo,K.precoDe(p,c),c).ideal;K.save();K.render();K.toast('Preço de '+c+' atualizado no Skannio. Mude também no anúncio.');},
  prec:function(id){ui.precSku=id;K.render();window.scrollTo(0,0);},
  'dep-del':function(id){var s=S();if(!adm())return;s.deps=s.deps.filter(function(d){return d.id!==id;});if(ui.tr)ui.tr.de=ui.tr.para='';K.save();K.render();},
  'cx-del':function(id){var s=S();if(!adm()||extrato(id).length)return;s.caixas=s.caixas.filter(function(c){return c.id!==id;});K.nvDel('caixa',id);ui.tcx=null;K.save();K.render();},
  'ofx-x':function(){ui.ofx=null;K.render();},
  'ofx-1':function(id,b){var cx=byId(S().caixas,ui.cxSel),i=Number(b.getAttribute('data-i')),x=casa(cx)[i],c=document.querySelector('[data-xcat="'+i+'"]');if(!x||x.ok||x.o.fit!==id)return;concilia(cx,x,c?c.value:'Outros');K.save();K.render();},
  'ofx-todos':function(){var cx=byId(S().caixas,ui.cxSel),l=casa(cx).filter(function(x){return x.mov||x.conta;});l.forEach(function(x){concilia(cx,x);});K.save();K.render();K.toast(l.length+(l.length===1?' linha conciliada.':' linhas conciliadas.'));},
  rp:function(id,b){ui.rp=Number(b.getAttribute('data-v'));K.render();},
  rpior:function(){ui.rpior=!ui.rpior;K.render();},
  'rel-csv':function(){var s=K.cur('rel','m');K.csvDown('Margem '+K.todayISO(),[{m:'Pedido',p:'Produto',c:'Cliente'}[s],'Unidades','Vendido','Custo','Taxas','Imposto','Sobrou','Margem %'],relDados().map(function(g){return [g.nome,g.un,n2(g.fat),n2(g.custo),n2(g.taxa),n2(g.imp),n2(g.lucro),n2(g.mg)];}));}
};
var NF=window.SkannioNotas(K,{total:total,valores:valores,parcelas:parcelas,docOk:docOk,docFmt:docFmt,campo:campo,tabela:tabela,tag:tag,busca:busca,acha:acha,imprime:imprime,painelPv:painelPv,painelCliente:painelCliente});
var PIX=window.SkannioPix(K,{campo:campo,docOk:docOk,parcelas:parcelas,contasDe:contasDe,zap:zap});
Object.keys(PIX.ACT).forEach(function(k){ACT[k]=PIX.ACT[k];});
Object.keys(NF.ACT).forEach(function(k){ACT[k]=NF.ACT[k];});
/* Cada ação só vale para quem pode abrir a tela dela. */
function pode(a){
  if(/^(pv|orc|i-del|novo|sit|nf|pix)/.test(a))return K.allowed('pv');if(/^cli/.test(a))return K.allowed('cli');if(/^(kit|var|pc|prec)/.test(a))return K.allowed('cat');
  if(/^(cx|ofx)/.test(a))return K.allowed('caixa');if(/^r/.test(a))return K.allowed('rel');return true;
}
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-act^="x-"]');if(!b||!K.me)return;
  var a=b.getAttribute('data-act').slice(2);if(ACT[a]&&pode(a))ACT[a](b.getAttribute('data-id'),b);
});
document.addEventListener('submit',function(e){
  var k=e.target.getAttribute('data-form')||'',s;if(k.indexOf('x-')!==0||!K.me)return;e.preventDefault();s=S();
  if(k==='x-cli'&&K.allowed('cli'))return salvaCliente(e.target);
  if(k==='x-pix')return PIX.salva(e.target);
  if(k==='x-nf-emp')return NF.salvaEmp(e.target);
  if(k==='x-item'&&ui.pvE)return addItem(K.$('#xitem').value);
  if(k==='x-transf'&&K.allowed('est'))return transfere();
  if(!adm())return;
  if(k==='x-kit-i'){var sk=K.$('#xk_p').value,q=Number(K.$('#xk_q').value);if(!K.prodBySku(sk)||!(q>0&&q%1===0)){K.toast('Confira o componente e a quantidade.');return;}var j=ui.kit.itens.filter(function(c){return c.sku===sk;})[0];if(j)j.qtd+=q;else ui.kit.itens.push({sku:sk,qtd:q});K.render();return;}
  if(k==='x-dep'){var n=K.$('#xdep').value.trim();if(n.length<2||norm(n)==='principal'||s.deps.some(function(d){return norm(d.nome)===norm(n);})){K.toast('Escolha um nome que ainda não existe.');return;}s.deps=s.deps.concat([{id:'DP'+K.rid(),nome:n}]);K.save();K.render();return;}
  if(k==='x-cx'){var c=ui.ncx,ini=c.ini?num(c.ini):0;if(c.nome.trim().length<2||isNaN(ini)){K.toast('Confira o nome e o saldo.');return;}s.caixas.push({id:'CX'+K.rid(),nome:c.nome.trim(),tipo:c.tipo,ini:r2(ini),ts:Date.now()});ui.ncx=null;K.save();K.render();K.toast('Conta criada.');return;}
  if(k==='x-tcx'){var t=ui.tcx,v=num(t.v),d=diaTs(t.d);if(t.de===t.para||!(v>0)||isNaN(d)){K.toast(t.de===t.para?'Escolha duas contas diferentes.':'Confira o valor e a data.');return;}s.lancs.push({id:'TX'+K.rid(),ts:d,de:t.de,para:t.para,v:r2(v),op:K.me.nome});ui.tcx=null;K.save();K.render();K.toast('Transferência registrada.');}
});
document.addEventListener('input',function(e){
  var t=e.target;if(!K.me||!t.hasAttribute)return;
  if(t.id==='xbusca'){K.$('#xres').innerHTML=resBusca(t.value);return;}
  if(t.hasAttribute('data-xq')){ui.xq=t.value;var pos=t.selectionStart;K.render();var n=document.querySelector('[data-xq]');if(n){n.focus();n.setSelectionRange(pos,pos);}return;}
  if(ui.pvE&&t.hasAttribute('data-xi')){
    var k=Number(t.getAttribute('data-xi')),i=ui.pvE.itens[k],v=num(t.value);if(!i)return;
    if(t.getAttribute('data-f')==='qtd'){if(v>=1&&v%1===0)i.qtd=v;}else if(v>=0)i.preco=r2(v);
    var c=document.querySelector('[data-xt="'+k+'"]');if(c)c.textContent=brl(i.qtd*i.preco);K.$('#xsoma').innerHTML=soma();return;
  }
  if(ui.pvE&&t.hasAttribute('data-xs')){K.$('#xsoma').innerHTML=soma();return;}
  if(ui.view==='cat'&&/^vr\./.test(t.getAttribute('data-m')||'')&&K.$('#xgrade'))K.$('#xgrade').innerHTML=gradeHTML(grade());
});
document.addEventListener('change',function(e){
  var t=e.target;if(!K.me||!t.hasAttribute)return;
  if(ui.pvE&&t.hasAttribute('data-xi')){var i=ui.pvE.itens[Number(t.getAttribute('data-xi'))];if(i)t.value=t.getAttribute('data-f')==='qtd'?i.qtd:n2(i.preco);return;}
  /* Trocar de canal troca os preços que ainda são os de tabela. */
  if(ui.pvE&&t.id==='xcanal'){var ant=ui.pvE.ca;ui.pvE.itens.forEach(function(x){var p=K.prodBySku(x.sku);if(p&&x.preco===K.precoDe(p,ant))x.preco=K.precoDe(p,t.value);});ui.pvE.ca=t.value;K.render();return;}
  if(t.id==='xcx'){ui.cxSel=t.value;K.render();return;}
  if(t.id==='xprecs'){ui.precSku=t.value;K.render();return;}
  if(t.id==='xofx'&&t.files&&t.files[0]){K.readTxt(t.files[0]).then(function(x){var l=lerOfx(x);if(!l.length){K.toast('Não achei lançamentos nesse arquivo. Baixe o extrato em formato OFX.');return;}ui.ofx=l;K.render();});return;}
  if(!adm())return;
  if(t.hasAttribute('data-xprec')){var v=num(t.value),k=t.getAttribute('data-xprec');if(!(v>=0)||(k!=='emb'&&v>=100)){K.toast('Valor inválido.');K.render();return;}var q=prec();q[k]=v;S().prec=q;K.save();K.render();return;}
  if(t.hasAttribute('data-xpc')){var p=K.prodBySku(t.getAttribute('data-sku')),y=num(t.value),c=t.getAttribute('data-xpc');if(!p)return;if(!(y>0)){K.toast('Informe um preço maior que zero.');K.render();return;}p.pc=p.pc||{};if(r2(y)===p.preco)delete p.pc[c];else p.pc[c]=r2(y);if(!Object.keys(p.pc).length)delete p.pc;K.save();K.render();}
});
document.addEventListener('keydown',function(e){if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&String(e.key).toLowerCase()==='k'&&K.me&&!ui.tvOpen){e.preventDefault();abreBusca();}});

return {nota:NF,pv:viewPv,cli:clientes,cat:viewCat,deps:viewDeps,caixa:viewCaixa,rel:viewRel};
};
