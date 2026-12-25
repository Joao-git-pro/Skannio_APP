/* Skannio — central de integrações: catálogo de canais, busca, filtros e a página de cada um.
   Um canal só aparece como "Conecta direto" quando a conexão funciona de verdade; o servidor informa quais estão liberados. */
window.SkannioIntegracoes=function(K){
'use strict';
var ui=K.ui,esc=K.esc;
/* id, nome, canal gravado no pedido. Os ids curtos já existiam e estão nos dados salvos: não mude. */
var GRUPOS=[
  ['mkt','Marketplaces',[['ml','Mercado Livre','Mercado Livre'],['sp','Shopee','Shopee'],['mg','Magalu','Magalu'],['cb','Casas Bahia','Casas Bahia'],['am','Amazon','Amazon'],['tt','TikTok Shop','TikTok Shop'],['sh','Shein','Shein'],['americanas','Americanas','Americanas'],['aliexpress','AliExpress','AliExpress'],['carrefour','Carrefour','Carrefour'],['madeira','MadeiraMadeira','MadeiraMadeira'],['leroy','Leroy Merlin','Leroy Merlin'],['netshoes','Netshoes','Netshoes'],['dafiti','Dafiti','Dafiti'],['centauro','Centauro','Centauro'],['cea','C&A','C&A'],['riachuelo','Riachuelo','Riachuelo'],['decathlon','Decathlon','Decathlon'],['kabum','KaBuM!','KaBuM!'],['colombo','Lojas Colombo','Lojas Colombo'],['casavideo','Casa&Vídeo','Casa&Vídeo'],['beleza','Beleza na Web','Beleza na Web'],['temu','Temu','Temu'],['kwai','Kwai Shop','Kwai Shop'],['fastshop','Fast Shop','Fast Shop'],['webcont','Webcontinental','Webcontinental'],['lojasmm','Lojas MM','Lojas MM'],['lebiscuit','Le Biscuit','Le Biscuit'],['ferreira','Ferreira Costa','Ferreira Costa'],['paodeacucar','Pão de Açúcar','Pão de Açúcar'],['zattini','Zattini','Zattini'],['marisa','Marisa','Marisa'],['privalia','Privalia','Privalia'],['epoca','Época Cosméticos','Época Cosméticos'],['petlove','Petlove','Petlove'],['rihappy','Ri Happy','Ri Happy'],['drogasil','Raia Drogasil','Raia Drogasil'],['panvel','Panvel','Panvel']]],
  ['loja','Lojas virtuais',[['nv','Nuvemshop','Loja própria'],['woo','WooCommerce','Loja própria'],['shopify','Shopify','Loja própria'],['tray','Tray','Loja própria'],['li','Loja Integrada','Loja própria'],['vtex','VTEX','Loja própria'],['wix','Wix','Loja própria'],['yampi','Yampi','Loja própria'],['bagy','Bagy','Loja própria'],['wake','Wake Commerce','Loja própria'],['magento','Magento','Loja própria'],['presta','PrestaShop','Loja própria'],['opencart','OpenCart','Loja própria']]],
  ['erp','ERPs e hubs',[['bling','Bling'],['tiny','Tiny / Olist'],['omie','Omie'],['anymarket','AnyMarket'],['base','Base (BaseLinker)'],['ideris','Ideris'],['magis','Magis5'],['csv','Outra planilha']]],
  ['log','Entregas',[['correios','Correios'],['melhorenvio','Melhor Envio'],['frenet','Frenet'],['kangu','Kangu'],['jadlog','Jadlog'],['loggi','Loggi'],['jamef','Jamef'],['total','Total Express']]]
];
/* Canais com a conexão direta em preparação: o que falta para liberar. */
var FALTA={ml:'o cadastro do aplicativo do Skannio no Mercado Livre',sp:'a aprovação do Skannio como parceiro da Shopee',nv:'o cadastro do aplicativo do Skannio na Nuvemshop',bling:'o cadastro do aplicativo do Skannio no Bling',mg:'o cadastro do Skannio na Magalu',cb:'a homologação do Skannio na Casas Bahia',am:'a aprovação do Skannio como desenvolvedor na Amazon',tt:'a aprovação do Skannio como parceiro do TikTok Shop'};
var SING={mkt:'Marketplace',loja:'Loja virtual',erp:'ERP ou hub',log:'Entrega'};
var LISTA=[],POR={};
GRUPOS.forEach(function(g){g[2].forEach(function(x){var c={id:x[0],nome:x[1],canal:x[2]||'',g:g[0],gn:g[1]};LISTA.push(c);POR[c.id]=c;});});
function norm(t){return String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');}
function planilha(c){return c.g!=='log';}
function est(c){return K.cx.st[c.id]||{};}
function direto(c){var d=K.CX[c.id];return !!d&&(!d.oauth||!!(K.cx.app&&K.cx.app[c.id])||!!est(c).tem_chaves);}
function situacao(c){
  var s=est(c);
  if(s.status==='conectado')return ['on','Conectado',0];
  if(s.status==='erro'&&s.tem_chaves)return ['err','Com erro',0];
  if(direto(c))return ['dir','Conecta direto',1];
  if(planilha(c))return ['','Por planilha',2];
  return ['','Em estudo',3];
}
function usada(c){return situacao(c)[2]===0||!!(K.S.connLog||{})[c.id];}
var SIGLA={Shopee:'SP',Shein:'SN',Americanas:'AC',Amazon:'AZ',Magalu:'MG',Carrefour:'CF','C&A':'C&A',Centauro:'CT','Loja Integrada':'LI',Magento:'MT',Magis5:'M5',Wake:'WK'};
function sigla(n){if(SIGLA[n])return SIGLA[n];var p=n.replace(/[^\wÀ-ÿ& ]/g,'').split(/[ ]+/).filter(Boolean);return (p.length>1?p[0][0]+p[1][0]:n.slice(0,2)).toUpperCase();}
function cartao(c){
  var s=situacao(c),st=est(c),l=(K.S.connLog||{})[c.id];
  return '<li><button class="ig" data-act="ig" data-id="'+c.id+'"><span class="igs ig-'+c.g+'" aria-hidden="true">'+esc(sigla(c.nome))+'</span><span class="igt"><b>'+esc(c.nome)+'</b><span class="hint">'+(s[2]===0&&st.conta?esc(st.conta):l?'Última entrada em '+K.fmtTs(l.ts):SING[c.g])+'</span></span><span class="stp '+s[0]+'">'+s[1]+'</span></button></li>';
}
function grade(l){return '<ul class="igl">'+l.map(cartao).join('')+'</ul>';}
function lista(){
  var q=norm(ui.igq),f=ui.igf||'',l=LISTA.filter(function(c){return (!q||norm(c.nome+' '+c.gn).indexOf(q)>=0)&&(!f||(f==='dir'?situacao(c)[2]<2:c.g===f));});
  if(!l.length)return K.vazio('Nenhuma integração com esse nome. Se o sistema exporta planilha, use Outra planilha.');
  if(q||f)return grade(l.sort(function(a,b){return situacao(a)[2]-situacao(b)[2];}));
  var u=l.filter(usada);
  return (u.length?'<h2 class="sec">Em uso</h2>'+grade(u):'')+GRUPOS.map(function(g){return '<h2 class="sec">'+g[1]+'</h2>'+grade(l.filter(function(c){return c.g===g[0];}));}).join('');
}
function filtros(){
  var n={dir:LISTA.filter(function(c){return situacao(c)[2]<2;}).length};
  return '<div class="igf" role="group" aria-label="Filtrar integrações">'+[['','Todas',LISTA.length],['dir','Conecta direto',n.dir]].concat(GRUPOS.map(function(g){return [g[0],g[1],g[2].length];})).map(function(x){return '<button data-act="ig-f" data-v="'+x[0]+'" aria-pressed="'+((ui.igf||'')===x[0])+'">'+x[1]+' <span>'+x[2]+'</span></button>';}).join('')+'</div>';
}
function pagina(c){
  var d=K.CX[c.id],lig=direto(c),adm=K.me.perfil==='admin',quer=!!K.S.interest[c.id],mkt=c.g==='mkt';
  var direta=d&&(lig||!FALTA[c.id])?K.cxCard(c.id)
    :'<h2 class="ct">Conexão direta</h2><p>'+(FALTA[c.id]?'Em preparação. Falta '+FALTA[c.id]+'.':'Ainda não existe para '+esc(c.nome)+'.')+(planilha(c)?' Até lá, a planilha traz os mesmos pedidos.':'')+'</p><label class="interest"><input type="checkbox" data-act="interest" data-id="'+c.id+'"'+(quer?' checked':'')+'> Tenho interesse nessa conexão</label>'
      +(d&&d.campos&&d.campos.length&&adm?'<details class="ajuda"><summary>Já tenho um aplicativo próprio: '+esc(c.nome)+'</summary>'+K.cxCard(c.id,true)+'</details>':'');
  return '<div class="igv"><button class="lk" data-act="ig-x">Todas as integrações</button></div>'
   +'<div class="igh"><span class="igs ig-'+c.g+'" aria-hidden="true">'+esc(sigla(c.nome))+'</span><div><h2>'+esc(c.nome)+'</h2><p class="hint">'+SING[c.g]+'</p></div><span class="stp '+situacao(c)[0]+'">'+situacao(c)[1]+'</span></div>'
   +'<div class="igp"><section class="card">'+direta+'</section>'
   +(planilha(c)?'<section class="card"><h2 class="ct">Planilha</h2><p>'+(c.id==='csv'?'Funciona com qualquer sistema que exporte Excel (.xlsx) ou CSV.':'Exporte os pedidos do painel '+esc(c.nome)+', ou do sistema que você usa com ele, em Excel (.xlsx) ou CSV e carregue aqui.')+' O Skannio reconhece as colunas'+(mkt?' e deixa de fora os pedidos do Full':'')+'.</p>'+K.connInfo(c.id)
     +'<div class="acts"><button class="btn'+(lig?'':' pri')+'" data-act="go-import" data-id="'+c.id+'">Importar planilha</button>'+(mkt?'<button class="btn" data-act="go-etq">Importar etiquetas</button>':'')+(K.S.maps&&K.S.maps[c.id]?'<button class="btn" data-act="map-reset" data-id="'+c.id+'">Esquecer colunas</button>':'')+'</div></section>'+K.cxRasCard(c.id)+regras(c,adm)+estoque(c,adm):'')+'</div>';
}
/* ---------- Regras do canal: o que fazer com cada situação e quanto estoque oferecer ---------- */
var SITN={devolvido:'Devolvido','sem pagamento':'Aguardando pagamento','já entregue':'Entregue','já enviado':'Enviado'};
function rg(id){return (K.S.regras||{})[id]||{};}
function regras(c,adm){
  var r=rg(c.id),d=adm?'':' disabled';
  function sel(k,rot,op,v){return '<label class="igr"><span>'+rot+'</span><select data-igr="'+k+'" data-id="'+c.id+'"'+d+'>'+op.map(function(o){return '<option value="'+o[0]+'"'+(o[0]===v?' selected':'')+'>'+o[1]+'</option>';}).join('')+'</select></label>';}
  return '<section class="card"><h2 class="ct">Regras dos pedidos</h2><p>O que o Skannio faz com cada situação que vem na planilha'+(K.CX[c.id]&&K.CX[c.id].est?'. O cancelamento vale também para a conexão direta':'')+'.</p><div class="igrs">'
   +sel('canc','Cancelado',[['1','Cancela aqui'],['','Fica de fora']],r.nc?'':'1')
   +K.SITS.map(function(s){return sel('ent:'+s,SITN[s]||s,[['','Fica de fora'],['1','Entra para expedir']],(r.ent||[]).indexOf(s)>=0?'1':'');}).join('')
   +'</div>'+(adm?'':'<p class="hint">Só o administrador muda as regras.</p>')+'</section>';
}
/* O kit vale o que os componentes livres conseguem montar: um componente vendido sozinho também diminui o kit. */
function linhasEstoque(c){
  var res=K.reservas(K.cxEsperando()),seg=rg(c.id).res||0;
  function livre(p){return (p.saldo||0)-(res[p.sku]||0);}
  return K.S.products.map(function(p){
    var q=p.kit&&p.kit.length?Math.min.apply(null,p.kit.map(function(i){var x=K.prodBySku(i.sku);return x?Math.floor(livre(x)/i.qtd):0;})):livre(p);
    return {p:p,q:Math.max(0,Math.floor(q-seg)),preco:c.canal&&p.pc&&p.pc[c.canal]||0};
  });
}
function estoque(c,adm){
  var l=linhasEstoque(c),z=l.filter(function(x){return !x.q;}).length;
  if(!l.length)return '';
  return '<section class="card"><h2 class="ct">Estoque e preço para o canal</h2><p>O que você pode vender agora: saldo menos o que os pedidos já reservaram'+(c.canal?', com o seu preço para '+esc(c.canal):'')+'. '+(K.cxEnvCard(c.id)?'Envie direto ou baixe a planilha.':'Use os valores para atualizar o painel do canal.')+'</p>'
   +'<label class="igr"><span>Segurar por produto</span><input type="number" inputmode="numeric" min="0" max="9999" step="1" data-igr="res" data-id="'+c.id+'" value="'+(rg(c.id).res||0)+'"'+(adm?'':' disabled')+'></label>'
   +'<p class="hint">Essas unidades não são oferecidas, para não vender o que acabou de sair em outro canal. '+l.length+(l.length===1?' produto':' produtos')+(z?', '+z+(z===1?' vai com zero':' vão com zero'):'')+'.</p>'
   +'<div class="acts"><button class="btn" data-act="ig-est" data-id="'+c.id+'">Baixar planilha</button></div>'+K.cxEnvCard(c.id)+'</section>';
}
function mudaRegra(t){
  var id=t.getAttribute('data-id'),k=t.getAttribute('data-igr'),r=Object.assign({},rg(id));
  if(!POR[id]||K.me.perfil!=='admin')return;
  if(k==='canc'){if(t.value)delete r.nc;else r.nc=true;}
  else if(k==='res')r.res=Math.min(9999,Math.max(0,Math.round(Number(t.value)||0)));
  else{var s=k.slice(4);r.ent=(r.ent||[]).filter(function(x){return x!==s;});if(t.value)r.ent.push(s);if(!r.ent.length)delete r.ent;}
  if(!r.res)delete r.res;
  K.S.regras=K.S.regras||{};if(Object.keys(r).length)K.S.regras[id]=r;else delete K.S.regras[id];
  K.save();K.toast('Regra salva para '+POR[id].nome+'.');if(k==='res')K.render();
}
function view(){
  if(K.nuvem&&!K.cx.carregado)K.cxCarregar();
  var c=POR[ui.ig],av=ui.cxAviso?'<div class="alert'+(ui.cxAviso.ok?' ok':'')+'"><b>'+esc(ui.cxAviso.t)+'.</b> '+esc(ui.cxAviso.m)+'</div>':'';
  if(c)return av+pagina(c);
  return av+'<div class="tools"><input type="search" id="igq" placeholder="Buscar canal, loja virtual, ERP ou transportadora" aria-label="Buscar integração" value="'+esc(ui.igq||'')+'"></div>'+filtros()+'<div id="iglista">'+lista()+'</div>';
}
/* ---------- Produtos: liga o código que vem do canal ao produto do estoque ---------- */
function semVinculo(){
  var m={},l=[];
  K.ativos().forEach(function(o){K.itens(o).forEach(function(i){
    if(K.itemProd(i))return;var k=K.vincK(i.sku||i.nome);if(!k)return;
    if(!m[k]){m[k]={k:k,sku:i.sku,nome:i.nome,canais:[],n:0};l.push(m[k]);}
    m[k].n+=i.qtd;if(m[k].canais.indexOf(o.canal)<0)m[k].canais.push(o.canal);
  });});
  return l.sort(function(a,b){return b.n-a.n;});
}
function rot(p){return p.sku+' · '+p.nome;}
/* Só sugere com certeza: código de barras igual ou nome igual, sem contar acento e pontuação. */
function sugestao(x){var c=norm(x.sku),n=norm(x.nome);return K.S.products.filter(function(p){return (c&&(c===norm(p.sku)||c===norm(p.ean)))||n===norm(p.nome);})[0];}
function vinculos(){
  var l=semVinculo(),ja=K.S.products.filter(function(p){return p.vinc&&p.vinc.length;});
  return '<datalist id="vcp">'+K.S.products.map(function(p){return '<option value="'+esc(rot(p))+'"></option>';}).join('')+'</datalist>'
   +'<h2 class="sec">Sem vínculo</h2>'+(l.length?'<p class="hint vch">Estes produtos vieram dos canais com um código que o estoque não conhece. Vincule uma vez e as próximas importações já entram certas.</p><ul class="vcl">'+l.map(function(x,i){
      var g=sugestao(x);
      return '<li><div class="vcn"><b>'+esc(x.nome)+'</b><span class="hint">'+(x.sku?'<span class="mono">'+esc(x.sku)+'</span>, ':'')+esc(x.canais.join(', '))+', '+x.n+(x.n===1?' unidade':' unidades')+'</span></div><label class="field"><span>Produto do estoque</span><input list="vcp" id="vc'+i+'" autocomplete="off" placeholder="Digite o nome ou o SKU" value="'+(g?esc(rot(g)):'')+'"></label><button class="btn pri" data-act="ig-vc" data-id="'+esc(x.k)+'" data-i="'+i+'">Vincular</button></li>';
    }).join('')+'</ul>':'<div class="card"><p>'+(K.ativos().length?'Todos os produtos dos pedidos estão ligados ao estoque.':'Quando um pedido trouxer um código que o estoque não conhece, ele aparece aqui para você vincular.')+'</p></div>')
   +(ja.length?'<h2 class="sec">Vinculados</h2><ul class="vcl">'+ja.map(function(p){return '<li><div class="vcn"><b>'+esc(p.nome)+'</b><span class="hint mono">'+esc(p.sku)+'</span></div><div class="vct">'+p.vinc.map(function(k){return '<button class="btn sm" data-act="ig-vx" data-id="'+esc(p.sku)+'" data-k="'+esc(k)+'" aria-label="Desvincular '+esc(k)+'">'+esc(k)+' <span aria-hidden="true">×</span></button>';}).join('')+'</div></li>';}).join('')+'</ul>':'');
}
function vincular(k,v){
  var p=K.prodBySku(String(v).split(' · ')[0].trim()),n=0,bx=0,S=K.S;
  if(!p){K.toast('Escolha um produto da lista.');return;}
  p.vinc=(p.vinc||[]).concat(k);
  K.ativos().forEach(function(o){
    var its=K.itens(o),mexeu=false;
    its.forEach(function(i,x){
      if(K.itemProd(i)||K.vincK(i.sku||i.nome)!==k)return;
      i.sku=p.sku;i.nome=p.nome;mexeu=true;
      /* O pacote já conferido saiu sem baixar este item: baixa agora, com a mesma chave que a conferência usaria. */
      if(o.bx&&!o.baixa){var id='E'+o.id+'-'+x+'-'+(o.bn||0);K.mov('venda',p.sku,-i.qtd,o.id,id);S.sales.unshift({id:id,ts:o.t2||Date.now(),canal:o.canal,sku:p.sku,produto:p.nome,qtd:i.qtd,valor:Math.round(K.precoDe(p,o.canal)*i.qtd*100)/100,custo:p.custo,pedido:o.id,op:K.me.nome});bx++;}
    });
    if(mexeu){o.itens=its;o.produto=K.resumoItens(its);n++;}
  });
  K.save();K.render();K.toast('Vinculado a '+p.nome+'. '+n+(n===1?' pedido atualizado':' pedidos atualizados')+(bx?' e estoque baixado do que já tinha saído':'')+'.');
}
document.addEventListener('input',function(e){if(e.target.id!=='igq')return;ui.igq=e.target.value;K.$('#iglista').innerHTML=lista();});
document.addEventListener('change',function(e){if(K.me&&e.target.hasAttribute&&e.target.hasAttribute('data-igr')&&K.allowed('int'))mudaRegra(e.target);});
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-act^="ig"]');if(!b||!K.me||!K.allowed('int'))return;var a=b.getAttribute('data-act');
  if(a==='ig'){ui.ig=b.getAttribute('data-id');ui.cxAviso=null;K.render();window.scrollTo(0,0);}
  else if(a==='ig-x'){ui.ig='';ui.cxAviso=null;K.render();}
  else if(a==='ig-vc')vincular(b.getAttribute('data-id'),K.$('#vc'+b.getAttribute('data-i')).value);
  else if(a==='ig-vx'){var p=K.prodBySku(b.getAttribute('data-id'));if(!p)return;p.vinc=p.vinc.filter(function(k){return k!==b.getAttribute('data-k');});if(!p.vinc.length)delete p.vinc;K.save();K.render();K.toast('Vínculo desfeito. Os pedidos que já entraram não mudam.');}
  else if(a==='ig-est'){var c=POR[b.getAttribute('data-id')];K.csvDown('estoque-'+norm(c.nome)+'-'+K.todayISO(),['sku','produto','ean','estoque','preco'],linhasEstoque(c).map(function(x){return [x.p.sku,x.p.nome,x.p.ean||'',x.q,K.n2(K.precoDe(x.p,c.canal)||0)];}));}
  else if(a==='ig-f'){ui.igf=b.getAttribute('data-v');K.render();}
});
return {view:view,vinculos:vinculos,semVinculo:semVinculo,linhasEstoque:function(id){return linhasEstoque(POR[id]);},LISTA:LISTA};
};
