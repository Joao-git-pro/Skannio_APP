/* Skannio — página de vendas: a conferência de exemplo e os planos que estão à venda no painel. */
(function(){
'use strict';
var URL_=(/^(localhost|127\.0\.0\.1)$/.test(location.hostname)&&window.SKANNIO_NUVEM)||'https://muxmijnmvuixvdtrvnia.supabase.co',CHAVE='sb_publishable_PT6P1GGBpoZTS9C8agGOWg_8aOMDFPz';
function $(s){return document.querySelector(s);}
function todos(s,f){Array.prototype.forEach.call(document.querySelectorAll(s),f);}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

/* ---------- Conferência de exemplo: as mesmas respostas do app ---------- */
var FILA=[
  ['Shopee','P5014','Porta-retrato de madeira','BR956163683206','ok','Conferido','Gaiola Shopee Xpress','Pode entrar na gaiola.'],
  ['Mercado Livre','P5019','Espelho redondo 50 cm','45277049003','bad','Cancelado','Não envie este pacote','O pedido foi cancelado às 11:42.'],
  ['Amazon','P5008','Vela aromática lavanda','TBA681955132887','ok','Conferido','Gaiola Amazon DBA','Pode entrar na gaiola.'],
  ['Shopee','P5014','Porta-retrato de madeira','BR956163683206','warn','Já bipado','Pacote repetido','Este código já foi conferido hoje.'],
  ['Loja própria','P4871','Manta de tricô cinza','PB207978929BR','bad','Não encontrado','Não está nos pedidos de hoje','Separe o pacote e avise o responsável.']
];
var i=0,lido=false,calmo=matchMedia('(prefers-reduced-motion:reduce)'),bt=$('#bipar');
/* Barras derivadas do texto do código, só para ilustrar. */
function barras(t){
  var x=0,s='';for(var k=0;k<t.length*4;k++){var n=t.charCodeAt(k%t.length)*(k+7),a=1+n%4,v=1+(n>>3)%3;s+='<rect x="'+x+'" width="'+a+'" height="10"/>';x+=a+v;}
  return '<svg viewBox="0 0 '+x+' 10" preserveAspectRatio="none" aria-hidden="true">'+s+'</svg>';
}
function pinta(){
  var p=FILA[i],r=$('#dres');
  if(!lido)$('#envio').innerHTML='<div class="ln"><span class="cn">'+p[0]+'</span><span class="pd">'+p[1]+'</span></div><p class="pr">'+p[2]+'</p>'+barras(p[3])+'<p class="cd">'+p[3]+'</p><i class="fx"></i>';
  r.className='dres'+(lido?' '+p[4]:'');
  r.innerHTML='<div>'+(lido?'<b>'+p[5]+'</b><strong>'+p[6]+'</strong><span>'+p[7]+'</span>':'<b>Pronto para bipar</b><span>Toque no botão, como se fosse o leitor.</span>')+'</div>';
  bt.textContent=!lido?'Bipar este pacote':i===FILA.length-1?'Começar de novo':'Próximo pacote';
  $('#dcont').textContent='Pacote '+(i+1)+' de '+FILA.length;
}
bt.addEventListener('click',function(){
  if(lido){i=(i+1)%FILA.length;lido=false;pinta();if(!calmo.matches)$('#envio').animate([{transform:'translateX(28px)',opacity:0},{transform:'none',opacity:1}],{duration:220,easing:'cubic-bezier(.23,1,.32,1)'});return;}
  lido=true;pinta();
  if(calmo.matches)return;
  $('#envio .fx').animate([{left:'0',opacity:1},{left:'calc(100% - 6px)',opacity:1}],{duration:260,easing:'ease-out'});
  $('#dres').firstChild.animate([{transform:'translateY(8px)',opacity:0},{transform:'none',opacity:1}],{duration:200,easing:'cubic-bezier(.23,1,.32,1)'});
});
pinta();

/* ---------- Planos ---------- */
var MOD=[['devolucoes','Devoluções com fotos'],['vendas','Pedidos de venda e clientes'],['compras','Compras e fornecedores'],['catalogo','Kits e preço por canal'],['integracoes','Conexão direta com canais'],['financeiro','Financeiro e caixas'],['relatorios','Relatórios de margem']];
var SIM='<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M5.5 11.5l3.6 3.6 7.4-8" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>',NAO='<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M6 11h10" stroke="currentColor" stroke-width="2"/></svg>';
function linha(tem,t){return '<li class="'+(tem?'sim':'nao')+'">'+(tem?SIM:NAO)+'<span>'+(tem?'':'<span class="so-leitor">Não inclui: </span>')+esc(t)+'</span></li>';}
function preco(c){return (c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:c%100?2:0});}
function plano(p,aberto){
  var m=p.modulos||[];
  return '<article class="etq pl"><h3>'+esc(p.nome)+'</h3><p>'+esc(p.resumo)+'</p>'
    +(p.preco==null?'<div class="pv sem"><b>Preço em definição</b></div>':'<div class="pv"><b>'+(p.preco?preco(p.preco):'Grátis')+'</b>'+(p.preco?'<span>por mês</span>':'')+'</div>')
    +'<ul>'+linha(true,p.max_usuarios==null?'Pessoas sem limite':p.max_usuarios===1?'1 pessoa':'Até '+p.max_usuarios+' pessoas')
    +MOD.map(function(x){var tem=m.indexOf(x[0])>=0&&!(x[0]==='integracoes'&&p.max_canais===0),t=x[1];
      if(tem&&x[0]==='integracoes')t='Conexão direta'+(p.max_canais==null?' com canais sem limite':' com até '+p.max_canais+(p.max_canais===1?' canal':' canais'))+', em preparação'; /* tirar "em preparação" quando o primeiro canal conectar de verdade */
      return linha(tem,t);}).join('')
    +'</ul>'+(aberto?'<a class="btn" href="/#criar">Começar o teste</a>':'')+'</article>';
}
fetch(URL_+'/rest/v1/rpc/planos_publicos',{method:'POST',headers:{apikey:CHAVE,'content-type':'application/json'},body:'{}'}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json();}).then(function(d){
  if(!d||!d.planos||!d.planos.length)return;
  $('#lista').innerHTML=d.planos.map(function(p){return plano(p,d.cadastro);}).join('');
  todos('[data-dias]',function(e){e.textContent=d.dias;if(d.dias===1)e.nextSibling.textContent=' dia';});
  $('[data-teste-frase]').textContent=d.cadastro?'O teste libera o plano '+d.plano_teste+' por '+d.dias+(d.dias===1?' dia.':' dias.'):'';
  if(!d.cadastro)todos('[data-teste]',function(e){e.textContent='Ver os planos';e.setAttribute('href','#planos');});
  if(d.suporte){$('#contato').textContent='Ficou com dúvida? '+d.suporte;$('#contato').hidden=false;}
}).catch(function(){});
})();
