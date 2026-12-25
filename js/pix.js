/* Skannio — cobrança por Pix no pedido de venda. Monta o código estático do Banco Central (BR Code) neste aparelho,
   com valor e identificação do pedido. O dinheiro cai direto na conta da chave: o Skannio não passa por ele
   nem recebe aviso do banco. O gestao.js chama window.SkannioPix(K,G). */
window.SkannioPix=function(K,G){
'use strict';
var esc=K.esc,campo=G.campo;
var TIPO=[['cpf','CPF'],['cnpj','CNPJ'],['cel','Celular'],['email','E-mail'],['alea','Chave aleatória']];
function adm(){return K.me.perfil==='admin';}
function cfg(){return K.S.pix;}
function sem(t,n){return String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^A-Za-z0-9 .\-]/g,' ').replace(/ +/g,' ').trim().slice(0,n).trim();}
/* Devolve a chave no formato do Banco Central, ou vazio se não for válida. */
function chave(tipo,v){
  v=String(v||'').trim();var d=v.replace(/\D/g,'');
  if(tipo==='cpf')return d.length===11&&G.docOk(d)?d:'';
  if(tipo==='cnpj'){d=v.toUpperCase().replace(/[^0-9A-Z]/g,'');return d.length===14&&G.docOk(d)?d:'';}
  if(tipo==='cel'){if(d.length===13&&d.indexOf('55')===0)d=d.slice(2);return /^[1-9]{2}9\d{8}$/.test(d)?'+55'+d:'';}
  if(tipo==='email')return v.length<=77&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)?v.toLowerCase():'';
  v=v.toLowerCase();return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v)?v:'';
}
function crc(t){
  var c=0xFFFF;for(var i=0;i<t.length;i++){c^=t.charCodeAt(i)<<8;for(var j=0;j<8;j++)c=c&0x8000?(c<<1^0x1021)&0xFFFF:c<<1&0xFFFF;}
  return c.toString(16).toUpperCase().padStart(4,'0');
}
function codigo(p,valor,txid){
  function f(id,v){return id+String(v.length).padStart(2,'0')+v;}
  var t=f('00','01')+f('26',f('00','br.gov.bcb.pix')+f('01',p.chave))+f('52','0000')+f('53','986')+(valor?f('54',Number(valor).toFixed(2)):'')+f('58','BR')+f('59',sem(p.nome,25))+f('60',sem(p.cidade,15))+f('62',f('05',txid||'***'))+'6304';
  return t+crc(t);
}
/* Identificação que o banco mostra no recebimento. O final do código separa pedidos com o mesmo número feitos em dois aparelhos. */
function txid(o,n){return (String(o.num)+String(o.id).slice(-5)+(n?'P'+n:'')).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,25);}
/* O que ainda falta receber: as contas lançadas ou, sem elas, a primeira parcela do pedido. */
function abertas(o){
  if(!o.ctas){var p=G.parcelas(o);return p[0]&&p[0].valor>0?[{valor:p[0].valor,id:'',tx:txid(o,p.length>1?1:0),de:p.length>1?'Parcela 1 de '+p.length:''}]:[];}
  var l=G.contasDe(o);
  return l.map(function(c,i){return {valor:K.ctRest(c),id:c.id,venc:c.venc,tx:txid(o,l.length>1?i+1:0),de:l.length>1?'Parcela '+(i+1)+' de '+l.length:'',conta:c};}).filter(function(x){return !x.conta.pago&&x.valor>0;});
}
function botao(o){var l=abertas(o);return l.length?'<button class="btn" data-act="x-pix" data-id="'+esc(o.id)+'">Cobrar por Pix</button>':'';}
/* Só o quadriculado do QR Code: vira um desenho nítido em qualquer tamanho e na impressão. */
function qr(t){
  return K.zxLoad().then(function(Z){
    /* Sem escolher UTF-8 de propósito: isso poria no QR Code uma marca (ECI) que nem todo aplicativo de banco lê. */
    var h=new Map();h.set(Z.EncodeHintType.MARGIN,4);
    var m=new Z.QRCodeWriter().encode(t,Z.BarcodeFormat.QR_CODE,0,0,h),w=m.getWidth(),d='';
    for(var y=0;y<w;y++)for(var x=0;x<w;x++)if(m.get(x,y))d+='M'+x+' '+y+'h1v1h-1z';
    return '<svg viewBox="0 0 '+w+' '+w+'" role="img" aria-label="QR Code do Pix" shape-rendering="crispEdges"><rect width="'+w+'" height="'+w+'" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>';
  });
}
function painel(id,qual){
  var o=K.S.pvendas.filter(function(x){return x.id===id;})[0];if(!o||o.st==='cancelado')return;
  var l=abertas(o),x=l.filter(function(y){return y.id===qual;})[0]||l[0],p=cfg();if(!x)return;
  if(!p){if(adm())return painelChave(id);K.toast('Peça ao administrador para cadastrar a chave Pix.');return;}
  var t=codigo(p,x.valor,x.tx),tel=G.zap(o.cli);
  K.abrePainel('Cobrar '+esc(o.num),'<div class="pixv"><b>'+K.brl(x.valor)+'</b>'+(x.de?'<span class="hint">'+x.de+(x.venc?', vence '+K.fmtTs(x.venc):'')+'</span>':'')+'</div>'
   +(l.length>1?campo('Qual cobrar','<select data-pixsel="'+esc(id)+'">'+K.opts(l.map(function(y){return [y.id,y.de+', '+K.brl(y.valor)];}),x.id)+'</select>'):'')
   +'<div class="pixq" id="pixq"><p class="hint">Montando o QR Code…</p></div><textarea class="mono pixt" id="pixt" readonly rows="5" aria-label="Pix copia e cola">'+esc(t)+'</textarea>'
   +'<div class="acts"><button class="btn pri" data-act="x-pix-cop">Copiar código</button><a class="btn" target="_blank" rel="noopener" href="https://wa.me/'+tel+'?text='+encodeURIComponent('Olá'+(o.nome?', '+o.nome.split(' ')[0]:'')+'! O valor do pedido '+o.num+(x.de?' ('+x.de.toLowerCase()+')':'')+' é '+K.brl(x.valor)+'. Para pagar por Pix, copie o código abaixo e cole no aplicativo do seu banco:\n\n'+t)+'">Mandar no WhatsApp</a></div>'
   +'<p>Quem recebe: <b>'+esc(p.nome)+'</b><br><span class="hint">Chave '+esc(p.chave)+'</span></p><p class="hint">Confira no seu banco se o Pix caiu antes de entregar. O Skannio não recebe aviso do banco. Com o recebimento lançado, o extrato carregado em Caixas e bancos sugere a baixa.</p>'
   +'<div class="acts"><button class="btn" data-act="x-pv" data-id="'+esc(id)+'">Voltar ao pedido</button>'+(adm()?'<button class="btn" data-act="x-pix-ch" data-id="'+esc(id)+'">Trocar a chave</button>':'')+'</div>');
  qr(t).then(function(s){var q=K.$('#pixq'),a=K.$('#pixt');if(q&&a&&a.value===t)q.innerHTML=s;}).catch(function(){var q=K.$('#pixq');if(q)q.innerHTML='<p class="hint">O QR Code não abriu. Use o código abaixo.</p>';});
}
function painelChave(id){
  if(!adm())return;var p=cfg()||{},f=K.S.fis||{};if(f.ex)f={};
  K.abrePainel('Sua chave Pix','<form data-form="x-pix" data-id="'+esc(id||'')+'" class="xform"><p>O dinheiro das cobranças cai na conta desta chave. Confira com atenção.</p>'
   +campo('Tipo da chave','<select name="tipo">'+K.opts(TIPO,p.tipo||'cpf')+'</select>')+campo('Chave','<input type="text" name="chave" maxlength="77" autocomplete="off" autocapitalize="none" spellcheck="false" value="'+esc(p.chave||'')+'">')
   +campo('Nome de quem recebe','<input type="text" name="nome" maxlength="25" value="'+esc(p.nome||sem(f.nome,25))+'">')+campo('Cidade','<input type="text" name="cidade" maxlength="15" value="'+esc(p.cidade||sem(f.cidade,15))+'">')
   +'<div id="pix_err" class="err" role="alert" hidden></div><div class="acts"><button class="btn pri" type="submit">Salvar chave</button></div></form>');
}
function salva(fm){
  if(!adm())return;
  function erro(m){var e=K.$('#pix_err');e.textContent=m;e.hidden=false;}
  var v={},id=fm.getAttribute('data-id');['tipo','chave','nome','cidade'].forEach(function(k){v[k]=fm.elements[k].value;});
  var c=chave(v.tipo,v.chave),n=sem(v.nome,25),ci=sem(v.cidade,15);
  if(!c)return erro({cpf:'Esse CPF não é válido.',cnpj:'Esse CNPJ não é válido.',cel:'Informe o celular com DDD.',email:'Confira o e-mail.',alea:'A chave aleatória tem 36 caracteres, com letras, números e hífens.'}[v.tipo]);
  if(n.length<2)return erro('Informe o nome de quem recebe.');if(ci.length<2)return erro('Informe a cidade.');
  K.S.pix={tipo:v.tipo,chave:c,nome:n,cidade:ci};K.save();K.render();K.toast('Chave Pix salva.');if(id)painel(id);else K.fechaPainel();
}
document.addEventListener('change',function(e){var t=e.target;if(K.me&&t.hasAttribute&&t.hasAttribute('data-pixsel'))painel(t.getAttribute('data-pixsel'),t.value);});
return {botao:botao,abertas:abertas,salva:salva,codigo:codigo,ACT:{pix:function(id){painel(id);},'pix-ch':painelChave,'pix-cop':function(){K.copiar(K.$('#pixt').value,'Código Pix copiado.');}}};
};
