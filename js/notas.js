/* Skannio — nota fiscal (NF-e) dos pedidos de venda. Por enquanto só em teste: a nota vai para o simulador
   aberto do PlugNotas, que não fala com a SEFAZ. O gestao.js chama window.SkannioNotas(K,G); G traz as contas
   do pedido e os desenhos de tela dele.
   Os códigos de imposto seguem o caso comum do Simples Nacional e do MEI e precisam do aval de um contador. */
window.SkannioNotas=function(K,G){
'use strict';
var ui=K.ui,esc=K.esc,brl=K.brl,campo=G.campo;
/* Chave pública que o PlugNotas divulga na documentação para o simulador. Não é segredo. */
var SIM={url:'https://api.sandbox.plugnotas.com.br',chave:'2da392a6-79d2-4304-a8b7-959572c7e44d'};
var MEIO={'Pix':'17','Dinheiro':'01','Cartão de crédito':'03','Cartão de débito':'04','Boleto':'15','Transferência':'18'};
var ORIG=[['0','Nacional'],['1','Importada por você'],['2','Importada, comprada no Brasil'],['3','Nacional, com 40% a 70% importado'],['4','Nacional, com processo produtivo básico'],['5','Nacional, com até 40% importado'],['6','Importada por você, sem similar nacional'],['7','Importada, comprada no Brasil, sem similar nacional'],['8','Nacional, com mais de 70% importado']];
var CSOSN=[['102','102, sem crédito de ICMS'],['103','103, isento por faixa de receita'],['300','300, imune'],['400','400, não tributado']];
var UFS='AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
var ST={ok:['Teste aceito','s2'],proc:['Em teste','s1'],erro:['Recusada no teste','zero']};
function S(){return K.S;}
function r2(v){return Math.round((Number(v)||0)*100)/100;}
function dig(t){return String(t||'').replace(/\D/g,'');}
function adm(){return K.me.perfil==='admin';}
function emp(){return S().fis||{};}

/* ---------- Código da cidade no IBGE ---------- */
var CID=null,cidP=null;
function chaveCid(t){return String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/[^A-Z]/g,'');}
function carrega(){
  if(!cidP)cidP=fetch('dados/ibge.json').then(function(r){if(!r.ok)throw 0;return r.json();}).then(function(d){CID=d;}).catch(function(){cidP=null;});
  return cidP;
}
function ibge(cidade,uf){return CID&&CID[uf]&&CID[uf][chaveCid(cidade)]||'';}

/* ---------- O que falta para a nota ---------- */
function faltaEnd(x){
  var f=[];
  if(!x.end)f.push('rua');if(!x.nro)f.push('número');if(!x.bairro)f.push('bairro');if(!x.cidade)f.push('cidade');
  if(UFS.indexOf(x.uf)<0)f.push('UF');if(dig(x.cep).length!==8)f.push('CEP');
  if(x.cidade&&UFS.indexOf(x.uf)>=0&&CID&&!ibge(x.cidade,x.uf))f.push('cidade com o nome oficial ('+x.cidade+' não existe em '+x.uf+')');
  return f;
}
function faltaEmp(){
  var e=emp(),f=[];
  if(!e.doc)f.push('CNPJ');if(!e.nome)f.push('razão social');if(!e.ie&&e.crt!==4)f.push('inscrição estadual');
  return f.concat(faltaEnd(e));
}
function faltaProd(p){var x=p&&p.fis||{},f=[];if(!/^\d{8}$/.test(x.ncm||''))f.push('NCM');if(x.st&&!/^\d{7}$/.test(x.cest||''))f.push('CEST');return f;}
function lista(l){return l.length>1?l.slice(0,-1).join(', ')+' e '+l[l.length-1]:l[0];}
/* Cada pendência diz onde resolver. */
function falta(o){
  var out=[],c=S().clientes.filter(function(x){return x.id===o.cli;})[0],f=faltaEmp(),ja={};
  if(f.length)out.push({de:'Sua empresa',t:lista(f),act:adm()?'x-nf-emp':'',id:''});
  if(!c)out.push({de:'Cliente',t:'o pedido está sem cliente',act:o.exp||o.dir||o.ctas?'':'x-pv-ed',id:o.id});
  else{f=(c.doc?[]:['CPF ou CNPJ']).concat(faltaEnd(c));if(f.length)out.push({de:c.nome,t:lista(f),act:'x-nf-cli',id:c.id});}
  o.itens.forEach(function(i){
    if(ja[i.sku])return;ja[i.sku]=1;var p=K.prodBySku(i.sku);
    if(!p){out.push({de:i.nome,t:'não está mais no cadastro de produtos',act:'',id:''});return;}
    f=faltaProd(p);if(f.length)out.push({de:p.nome,t:lista(f),act:adm()?'x-nf-prod':'',id:p.sku});
  });
  if(!(G.total(o)>0))out.push({de:'Pedido',t:'o total precisa ser maior que zero',act:'',id:''});
  return out;
}

/* ---------- Montagem da nota ---------- */
/* CFOP: dentro ou fora do estado, revenda ou fabricação própria, e ICMS já recolhido antes (substituição tributária). */
function cfop(fora,fab,st,contrib){
  if(st)return fora?'6404':'5405';
  if(!fora)return fab?'5101':'5102';
  if(!contrib)return fab?'6107':'6108';
  return fab?'6101':'6102';
}
/* Divide um valor entre os itens na proporção do preço. Os centavos que sobram ficam no último. */
function rateia(v,pesos){
  var t=pesos.reduce(function(a,b){return a+b;},0),ja=0;
  return pesos.map(function(p,k){var x=k===pesos.length-1?r2(v-ja):r2(t?v*p/t:0);ja=r2(ja+x);return x;});
}
/* Formato do Skannio, sem nada de um emissor específico. */
function monta(o){
  var e=emp(),c=S().clientes.filter(function(x){return x.id===o.cli;})[0]||{},fora=c.uf!==e.uf,liq=G.valores(o),bruto=o.itens.map(function(i){return r2(i.qtd*i.preco);}),fr=rateia(o.frete||0,bruto),tot=G.total(o);
  return {
    natureza:'Venda de mercadoria',marketplace:o.canal!=='Loja própria',consumidor:!c.ie,
    emit:{doc:e.doc,nome:e.nome,ie:e.ie||'',crt:e.crt,end:e.end,nro:e.nro,compl:e.compl||'',bairro:e.bairro,cidade:e.cidade,uf:e.uf,cep:dig(e.cep),mun:ibge(e.cidade,e.uf)},
    dest:{doc:c.doc,nome:c.nome,ie:c.ie||'',email:c.email||'',end:c.end,nro:c.nro,compl:c.compl||'',bairro:c.bairro,cidade:c.cidade,uf:c.uf,cep:dig(c.cep),mun:ibge(c.cidade,c.uf)},
    itens:o.itens.map(function(i,k){
      var p=K.prodBySku(i.sku)||{},x=p.fis||{},st=!!x.st;
      return {sku:i.sku,nome:i.nome,ean:p.ean||'',ncm:x.ncm||'',cest:x.cest||'',cfop:cfop(fora,!!x.fab,st,!!c.ie),orig:x.orig||'0',csosn:st?'500':e.csosn||'102',un:x.un||'UN',qtd:i.qtd,preco:i.preco,bruto:bruto[k],desc:r2(bruto[k]-liq[k]),frete:fr[k]};
    }),
    pag:{meio:MEIO[o.forma]||'99',nome:o.forma||'A combinar',vista:(o.parc||1)===1&&!o.dias,valor:tot},
    frete:o.frete||0,parcelas:(o.parc||1)>1||o.dias?G.parcelas(o):[],obs:o.obs||'',total:tot
  };
}
/* Tradução para o PlugNotas. Em teste, quem compra, quem vende e o nome dos produtos são trocados por dados inventados:
   o simulador é aberto a qualquer pessoa. */
function plug(n,id){
  var h=new Date().toISOString().slice(0,10);
  return [{
    idIntegracao:id,presencial:n.marketplace?'2':'9',consumidorFinal:n.consumidor,natureza:n.natureza.toUpperCase(),
    emitente:{cpfCnpj:'08187168000160'},
    destinatario:{cpfCnpj:'08114280956',razaoSocial:'CLIENTE DE TESTE',indicadorInscricaoEstadual:9,endereco:{tipoLogradouro:'Rua',logradouro:'DE TESTE',numero:'1',bairro:'CENTRO',codigoCidade:'4115200',descricaoCidade:'MARINGA',estado:'PR',cep:'87020025'}},
    itens:n.itens.map(function(i,k){
      var x={codigo:String(k+1),descricao:'PRODUTO DE TESTE '+(k+1),ncm:i.ncm,cfop:i.cfop,unidade:{comercial:i.un,tributavel:i.un},quantidade:{comercial:i.qtd,tributavel:i.qtd},valorUnitario:{comercial:i.preco,tributavel:i.preco},valor:i.bruto,
        tributos:{icms:{origem:i.orig,cst:i.csosn},pis:{cst:'49'},cofins:{cst:'49'}}};
      if(i.cest)x.cest=i.cest;if(i.desc)x.valorDesconto=i.desc;if(i.frete)x.valorFrete=i.frete;return x;
    }),
    transporte:{modalidadeFrete:n.frete?'0':'9'},
    pagamentos:[n.pag.meio==='99'?{aVista:n.pag.vista,meio:'99',descricaoMeio:n.pag.nome,valor:n.pag.valor}:{aVista:n.pag.vista,meio:n.pag.meio,valor:n.pag.valor}]
  }].map(function(x){
    if(n.parcelas.length)x.cobranca={numero:'1',valorTotal:n.total,valorDesconto:0,valorLiquido:n.total,parcelas:n.parcelas.map(function(p,k){return {numero:String(k+1).padStart(3,'0'),dataVencimento:new Date(p.venc-new Date(p.venc).getTimezoneOffset()*6e4).toISOString().slice(0,10),valor:p.valor};})};
    x.informacoesComplementares='TESTE EM '+h+', SEM VALOR FISCAL';return x;
  });
}

/* ---------- Conversa com o simulador ---------- */
function chama(cam,corpo){
  var ab=window.AbortController?new AbortController():null,t=ab&&setTimeout(function(){ab.abort();},20000);
  return fetch(SIM.url+cam,{method:corpo?'POST':'GET',headers:corpo?{'x-api-key':SIM.chave,'content-type':'application/json'}:{'x-api-key':SIM.chave},body:corpo?JSON.stringify(corpo):undefined,signal:ab?ab.signal:undefined})
    .then(function(r){return r.json().catch(function(){return {};}).then(function(d){return {ok:r.ok,d:d};});}).finally(function(){clearTimeout(t);});
}
function motivo(d){
  var e=d&&d.error||{},f=e.data&&e.data.fields;
  if(f)return Object.keys(f).slice(0,4).map(function(k){return k.replace(/^documento\[\d+\]\./,'')+': '+f[k];}).join('. ');
  return String(e.message||d&&d.message||'o simulador não explicou o motivo').slice(0,240);
}
function pega(id){return S().pvendas.filter(function(o){return o.id===id;})[0];}
/* A tela pode ter mudado enquanto o simulador respondia: só redesenha o pedido se ele ainda estiver aberto. */
function mostra(id){K.render();if(K.$('#painel').open&&K.$('#painel [data-nota="'+id+'"]'))G.painelPv(id);}
function grava(id,nf){var o=pega(id);if(!o)return;o.nf=nf;K.save();}
function consulta(id,vez){
  var o=pega(id),nf=o&&o.nf;if(!nf||nf.st!=='proc')return Promise.resolve();
  return chama('/nfe/'+encodeURIComponent(nf.id)+'/resumo').then(function(r){
    var d=(Array.isArray(r.d)?r.d[0]:r.d)||{},st=d.status==='CONCLUIDO'?'ok':/^(REJEITADO|DENEGADO)$/.test(d.status)?'erro':'';
    if(st){grava(id,Object.assign({},nf,{st:st,msg:st==='erro'?String(d.mensagem||'Sem motivo informado.').slice(0,240):''}));return;}
    if(vez<5)return new Promise(function(ok){setTimeout(ok,2000);}).then(function(){return consulta(id,vez+1);});
  });
}
function envia(id){
  var o=pega(id);if(!o||ui.nfE)return;
  ui.nfE=id;ui.nfM='';mostra(id);
  carrega().then(function(){
    if(!CID)throw 0;
    var f=falta(o),t=G.total(o);if(f.length||o.st==='cancelado')return;
    return chama('/nfe',plug(monta(o),'T'+K.rid())).then(function(r){
      var doc=r.d&&r.d.documents&&r.d.documents[0];
      if(!r.ok||!doc||!doc.id){grava(id,{st:'erro',sim:1,ts:Date.now(),v:t,by:K.me.nome,msg:motivo(r.d)});return;}
      grava(id,{id:String(doc.id),st:'proc',sim:1,ts:Date.now(),v:t,by:K.me.nome});return consulta(id,1);
    });
  }).catch(function(){ui.nfM='O simulador não respondeu. Confira a internet e tente de novo.';}).then(function(){ui.nfE='';mostra(id);});
}

/* ---------- Telas ---------- */
function bt(a,id,t,c){return '<button class="btn'+(c?' '+c:'')+'" data-act="'+a+'" data-id="'+esc(id)+'">'+t+'</button>';}
function pendHTML(f){
  return '<ul class="nfp">'+f.map(function(x){return '<li><span><b>'+esc(x.de)+'</b><br>Falta: '+esc(x.t)+'</span>'+(x.act?'<button class="btn sm" data-act="'+x.act+'" data-id="'+esc(x.id)+'">Completar</button>':'')+'</li>';}).join('')+'</ul>'
   +(!adm()&&f.some(function(x){return !x.act;})?'<p class="hint">O que está sem botão só o administrador completa.</p>':'');
}
function secao(o){
  if(o.st==='cancelado'||o.st==='aberto')return '';
  if(!CID)carrega().then(function(){if(CID)mostra(o.id);});
  var f=falta(o),nf=o.nf,corpo,envv=ui.nfE===o.id;
  if(envv)corpo='<p role="status">Testando a nota no simulador…</p>';
  else if(f.length)corpo=pendHTML(f);
  else{
    corpo=(nf?'<p>'+G.tag(ST,nf.st)+' <span class="hint">'+K.fmtDT(nf.ts)+(nf.by?', '+esc(nf.by):'')+'</span></p>'+(nf.msg?'<p>'+esc(nf.msg)+'</p>':'')+(nf.st==='ok'&&r2(nf.v)!==G.total(o)?'<p class="hint">O pedido mudou depois do teste. Teste de novo.</p>':''):'<p>Os dados estão completos.</p>')
     +'<div class="acts">'+(nf&&nf.st==='proc'?bt('x-nf-con',o.id,'Consultar de novo','pri'):bt('x-nf-emi',o.id,nf?'Testar de novo':'Testar emissão',nf&&nf.st==='ok'?'':'pri'))+bt('x-nf-ver',o.id,'Conferir a nota')+'</div>';
  }
  return '<section data-nota="'+esc(o.id)+'"><h3>Nota fiscal <span class="st s1">Em teste</span></h3>'+(ui.nfM&&!envv?'<div class="alert">'+esc(ui.nfM)+'</div>':'')+corpo+(o.canal!=='Loja própria'?'<p class="hint">Venda por marketplace: a nota de verdade também vai pedir o CNPJ do canal.</p>':'')+'<p class="hint">Teste não emite nota de verdade nem vai para a SEFAZ.</p></section>';
}
function espelho(id){
  var o=pega(id);if(!o||falta(o).length)return;
  var n=monta(o);
  function par(t,p){return '<div><span>'+t+'</span><b>'+esc(p.nome)+'</b><p>'+esc(G.docFmt(p.doc))+(p.ie?', IE '+esc(p.ie):'')+'</p><p>'+esc([p.end+', '+p.nro,p.compl,p.bairro].filter(Boolean).join(', '))+'</p><p>'+esc(p.cidade+', '+p.uf+', CEP '+p.cep)+'</p></div>';}
  G.imprime('Rascunho da nota '+o.num,'<div class="nfx">SEM VALOR FISCAL: rascunho para conferência</div><div class="oh"><div><b class="wm">Rascunho da nota</b><p>'+esc(n.natureza)+'</p></div><div class="r"><b class="m">'+esc(o.num)+'</b><p>'+K.fmtTs(o.ts)+'</p></div></div><div class="ob nfb">'+par('Quem vende',n.emit)+par('Quem compra',n.dest)+'</div>'
   +'<table><thead><tr><th>Produto</th><th>NCM</th><th>CFOP</th><th>CSOSN</th><th class="r">Qtd</th><th class="r">Preço</th><th class="r">Desc.</th><th class="r">Frete</th><th class="r">Total</th></tr></thead><tbody>'+n.itens.map(function(i){return '<tr><td>'+esc(i.nome)+'</td><td>'+esc(i.ncm)+'</td><td>'+i.cfop+'</td><td>'+esc(i.csosn)+'</td><td class="r">'+i.qtd+' '+esc(i.un)+'</td><td class="r">'+brl(i.preco)+'</td><td class="r">'+brl(i.desc)+'</td><td class="r">'+brl(i.frete)+'</td><td class="r">'+brl(r2(i.bruto-i.desc+i.frete))+'</td></tr>';}).join('')+'</tbody><tfoot><tr><td colspan="8" class="r">Total da nota</td><td class="r"><b>'+brl(n.total)+'</b></td></tr></tfoot></table>'
   +'<p>Pagamento: '+esc(n.pag.nome)+(n.parcelas.length>1?', em '+n.parcelas.length+' parcelas':'')+'.</p><p style="margin-top:8mm;font-size:9pt">Peça para o contador conferir NCM, CFOP e CSOSN antes da primeira nota de verdade.</p>');
}
function situacao(o){return o.nf?o.nf.st:falta(o).length?'falta':'pronta';}
var SITN={falta:['Falta dado','low'],pronta:['Pronta para testar','s1'],ok:ST.ok,proc:ST.proc,erro:ST.erro};
function linhas(){
  return S().pvendas.filter(function(o){return (o.st==='aprovado'||o.st==='atendido')&&G.acha([o.num,o.nome,o.canal].join(' '));}).sort(function(a,b){return b.ts-a.ts;}).slice(0,300).map(function(o){
    return '<tr><td><button class="lk mono" data-act="x-pv" data-id="'+esc(o.id)+'">'+esc(o.num)+'</button></td><td class="m">'+K.fmtTs(o.ts)+'</td><td>'+esc(o.nome||'Sem cliente')+'</td><td class="m"><b>'+brl(G.total(o))+'</b></td><td>'+G.tag(SITN,situacao(o))+'</td></tr>';}).join('');
}
function view(){
  if(!CID)carrega().then(function(){if(CID&&ui.view==='pv'&&ui.sub.pv==='n')K.render();});
  var e=emp(),f=faltaEmp(),tem=S().pvendas.some(function(o){return o.st==='aprovado'||o.st==='atendido';});
  return '<div class="nfc"><section class="card"><h2 class="ct">Sua empresa na nota</h2>'+(e.nome?'<p><b>'+esc(e.nome)+'</b>'+(e.ex?' <span class="st low">Exemplo</span>':'')+'<br><span class="hint">'+esc(G.docFmt(e.doc))+(e.cidade?', '+esc(e.cidade)+', '+esc(e.uf):'')+'</span></p>':'<p>Ainda sem dados. Se a empresa não foi aberta, dá para testar com uma de exemplo.</p>')
   +(e.nome&&f.length?'<p class="hint">Falta: '+esc(lista(f))+'.</p>':'')
   +(adm()?'<div class="acts">'+bt('x-nf-emp','',e.nome?'Editar dados':'Preencher dados',e.nome&&!f.length?'':'pri')+(e.nome?'':bt('x-nf-ex','','Usar empresa de exemplo'))+'</div>':'<p class="hint">Só o administrador muda estes dados.</p>')+'</section>'
   +'<section class="card"><h2 class="ct">Para emitir de verdade</h2><ol class="nfl"><li>CNPJ aberto, com inscrição estadual.</li><li>Certificado digital A1 da empresa.</li><li>Contrato com um emissor de notas, ligado ao Skannio.</li><li>Contador conferindo NCM, CFOP e impostos.</li></ol><p class="hint">Hoje o Skannio só testa a nota. No teste, os dados do cliente, da empresa e o nome dos produtos são trocados por inventados. Vão só valores, forma de pagamento e códigos fiscais.</p></section></div>'
   +(tem?G.busca('Buscar por número ou cliente')+'<div id="xlista">'+G.tabela(['Pedido','Data','Cliente','Total','Nota'],linhas(),620)+'</div>':K.vazio('Nenhum pedido aprovado ainda. Aprove um pedido de venda para testar a nota dele.'));
}
function f(r,k,v,x){return campo(r,'<input type="text" name="'+k+'" value="'+esc(v||'')+'" '+(x||'')+'>');}
function sel(r,k,l,v){return campo(r,'<select name="'+k+'">'+K.opts(l,v)+'</select>');}
/* Endereço completo: serve para a empresa e para o cliente. */
function camposEnd(x){
  return '<div class="x4">'+f('Rua ou avenida','end',x.end,'maxlength="120" autocomplete="off"')+f('Número','nro',x.nro,'maxlength="10"')+'</div><div class="x2">'+f('Bairro','bairro',x.bairro,'maxlength="60"')+f('Complemento','compl',x.compl,'maxlength="60"')+'</div><div class="x3">'+f('Cidade','cidade',x.cidade,'maxlength="60"')+f('UF','uf',x.uf,'maxlength="2" autocapitalize="characters"')+f('CEP','cep',x.cep,'inputmode="numeric" maxlength="9"')+'</div>';
}
function painelEmp(){
  if(!adm())return;var e=emp();carrega();
  K.abrePainel('Sua empresa na nota','<form data-form="x-nf-emp" class="xform">'+(e.ex?'<div class="alert">Esta é uma empresa de exemplo. Troque pelos dados reais quando abrir o CNPJ.</div>':'')
   +f('CNPJ','doc',G.docFmt(e.doc),'maxlength="20"')+f('Razão social','nome',e.nome,'maxlength="60"')+f('Inscrição estadual','ie',e.ie,'maxlength="16"')
   +sel('Regime da empresa','crt',[['1','Simples Nacional'],['4','MEI']],String(e.crt||1))+'<p class="hint">Lucro presumido e lucro real ainda não são atendidos.</p>'
   +camposEnd(e)+sel('ICMS dos produtos (CSOSN)','csosn',CSOSN,e.csosn||'102')+'<p class="hint">O 102 é o mais comum no Simples. Confirme com o contador.</p>'
   +'<div id="nf_err" class="err" role="alert" hidden></div><button class="btn pri" type="submit">Salvar dados</button></form>');
}
function ler(fm){var v={};[].forEach.call(fm.elements,function(e){if(e.name)v[e.name]=e.type==='checkbox'?e.checked:e.value.trim();});return v;}
function erro(m){var e=K.$('#nf_err');e.textContent=m;e.hidden=false;}
function salvaEmp(fm){
  if(!adm())return;
  var v=ler(fm),a=emp(),n={};v.doc=v.doc.toUpperCase().replace(/[^0-9A-Z]/g,'');v.uf=v.uf.toUpperCase();
  if(v.doc.length!==14||!G.docOk(v.doc))return erro('Esse CNPJ não é válido. Confira os números.');
  if(v.nome.length<2)return erro('Informe a razão social.');
  if(v.ie&&!dig(v.ie))return erro('A inscrição estadual tem só números.');
  if(v.uf&&UFS.indexOf(v.uf)<0)return erro('Confira a UF.');
  Object.keys(v).forEach(function(k){if(v[k])n[k]=v[k];});n.crt=Number(v.crt);if(n.ie)n.ie=dig(n.ie);
  if(a.ex&&v.doc===a.doc)n.ex=1;
  S().fis=n;K.save();K.render();volta('Dados da empresa salvos.',fm);
}
/* Quem veio de um pedido volta para ele depois de completar o cadastro. */
function volta(m,fm){var id=fm.getAttribute('data-volta');if(id&&pega(id))G.painelPv(id);else K.fechaPainel();K.toast(m);}
function daqui(abre){var s=K.$('#painel').open&&K.$('#painel [data-nota]'),id=s?s.getAttribute('data-nota'):'';abre();if(id)[].forEach.call(document.querySelectorAll('#painel form'),function(x){x.setAttribute('data-volta',id);});}
/* Parte fiscal do cadastro de produto. */
function camposProd(p){
  var x=p.fis||{};
  return '<h3>Nota fiscal</h3><div class="x2">'+f('NCM (8 dígitos)','ncm',x.ncm,'inputmode="numeric" maxlength="10"')+f('Unidade','un',x.un||'UN','maxlength="6"')+'</div>'
   +sel('Origem','orig',ORIG,x.orig||'0')+sel('Você','fab',[['','Revende este produto'],['1','Fabrica este produto']],x.fab?'1':'')
   +sel('ICMS','st',[['','Pago por você na venda'],['1','Já pago antes, por substituição tributária']],x.st?'1':'')+f('CEST <span class="hint">(só com substituição tributária)</span>','cest',x.cest,'inputmode="numeric" maxlength="9"')
   +'<p class="hint">O NCM costuma vir na nota de compra do fornecedor.'+(p.kit?' Para kits, pergunte ao contador se a nota leva um NCM só ou cada item separado.':'')+'</p>';
}
/* Lê os campos fiscais do formulário do produto. Devolve a mensagem de erro ou vazio. */
function leProd(fm,p){
  var v=ler(fm),x={},ncm=dig(v.ncm),cest=dig(v.cest);
  if(ncm&&ncm.length!==8)return 'O NCM tem 8 dígitos.';if(cest&&cest.length!==7)return 'O CEST tem 7 dígitos.';
  if(ncm)x.ncm=ncm;if(cest)x.cest=cest;if(v.un&&v.un.toUpperCase()!=='UN')x.un=v.un.toUpperCase();if(v.orig!=='0')x.orig=v.orig;if(v.fab)x.fab=1;if(v.st)x.st=1;
  if(Object.keys(x).length)p.fis=x;else delete p.fis;return '';
}
var ACT={
  'nf-emi':envia,
  'nf-con':function(id){if(ui.nfE)return;ui.nfE=id;ui.nfM='';mostra(id);consulta(id,1).catch(function(){ui.nfM='O simulador não respondeu. Confira a internet e tente de novo.';}).then(function(){ui.nfE='';mostra(id);});},
  'nf-ver':espelho,
  'nf-emp':function(){daqui(painelEmp);},
  'nf-ex':function(){if(!adm()||emp().nome)return;S().fis={doc:'11222333000181',nome:'Empresa de Exemplo',ie:'110042490114',crt:1,end:'Rua do Teste',nro:'100',bairro:'Centro',cidade:'São Paulo',uf:'SP',cep:'01001000',csosn:'102',ex:1};K.save();K.render();K.toast('Empresa de exemplo pronta para os testes.');},
  'nf-cli':function(id){daqui(function(){G.painelCliente(id);});},
  'nf-prod':function(id){daqui(function(){K.painelProduto(id);});}
};
return {secao:secao,view:view,camposEnd:camposEnd,camposProd:camposProd,leProd:leProd,volta:volta,salvaEmp:salvaEmp,ACT:ACT,UFS:UFS};
};
