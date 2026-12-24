/* Skannio — painel do administrador geral (/admin/).
   Esta tela só mostra e envia. Quem confere se a pessoa pode é o banco, em cada chamada (migração 005). */
(function(){
'use strict';
var URL_=(/^(localhost|127\.0\.0\.1)$/.test(location.hostname)&&window.SKANNIO_NUVEM)||'https://muxmijnmvuixvdtrvnia.supabase.co',CHAVE='sb_publishable_PT6P1GGBpoZTS9C8agGOWg_8aOMDFPz';
var sb=window.supabase.createClient(URL_,CHAVE,{auth:{storageKey:'skannio.sessao.nuvem'}});
var MOD=[['devolucoes','Devoluções'],['vendas','Vendas e clientes'],['compras','Compras'],['catalogo','Kits e preço por canal'],['financeiro','Financeiro e caixas'],['relatorios','Relatórios'],['integracoes','Integrações']];
var EST={teste:'Em teste',ativa:'Em dia',atrasada:'Atrasada',parada:'Parada'},SIT={teste:'Em teste',ativa:'Ativa',suspensa:'Suspensa',cancelada:'Cancelada'},PERF={admin:'Administrador',escritorio:'Escritório',galpao:'Galpão',operador:'Galpão'};
var ACAO={criou_cliente:'Cliente criado',mudou_assinatura:'Assinatura alterada',registrou_pagamento:'Pagamento registrado',gerou_link:'Link de acesso gerado',pediu_encerramento:'O cliente pediu para encerrar',desistiu_encerramento:'O cliente desistiu de encerrar',acesso_equipe:'O cliente mudou o acesso de alguém da equipe'};
var ERRO=[[/ja_tem_loja/,'Esse e-mail já tem uma loja.'],[/teste_sem_data/,'Informe até quando vai o teste.'],[/data_invalida/,'A data de validade precisa ser depois do pagamento.'],[/termos_url|privacidade_url|plataforma_check/,'Para pedir o aceite, preencha a versão e os dois endereços, começando com https://.'],[/planos_id_check|duplicate/,'Escolha outro nome para o plano.'],[/so_administrador_geral|JWT|sem_login/,'Sua sessão terminou. Entre de novo.'],[/fetch|network/i,'Sem conexão com o servidor.']];
var D=null,tela='clientes',filtro='',busca='',ficha=null,det=null,novo=false,link='',ocupado=false;

function $(s){return document.querySelector(s);}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function brl(c){return c==null?'A definir':(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});}
function dia(v){if(!v)return '';var p=String(v).slice(0,10).split('-');return p[2]+'/'+p[1]+'/'+p[0];}
function hora(v){return v?new Date(v).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'Nunca';}
function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function mais(dias){var d=new Date();d.setDate(d.getDate()+dias);return iso(d);}
/* Um mês depois, sem pular para o mês seguinte quando o dia não existe. */
function maisMes(base){var p=base.split('-').map(Number),u=new Date(p[0],p[1]+1,0).getDate();return iso(new Date(p[0],p[1],Math.min(p[2],u)));}
function cent(v){v=String(v||'').replace(/[^\d,.]/g,'');if(!v)return null;if(v.indexOf(',')>=0)v=v.replace(/\./g,'').replace(',','.');var n=Math.round(Number(v)*100);return isFinite(n)?n:null;}
function emReais(c){return c==null?'':(c/100).toFixed(2).replace('.',',');}
function int(v){v=String(v||'').trim();return /^\d+$/.test(v)?Number(v):null;}
function plano(id){return D.planos.filter(function(p){return p.id===id;})[0]||{};}
function precoDe(c){return c.preco!=null?c.preco:plano(c.plano).preco;}
function vence(c){return c.situacao==='teste'?c.teste_ate:c.situacao==='ativa'?c.pago_ate:null;}
var avT;function avisa(t){var e=$('#aviso');e.textContent=t;e.hidden=false;clearTimeout(avT);avT=setTimeout(function(){e.hidden=true;},4500);}
function ptErro(e){var m=(e&&e.message)||'';if(e&&e.pt)return e.pt;for(var i=0;i<ERRO.length;i++)if(ERRO[i][0].test(m))return ERRO[i][1];return 'Não foi possível concluir. Confira os campos e tente de novo.';}
function rpc(n,a){return sb.rpc(n,a).then(function(x){if(x.error)throw x.error;return x.data;});}
function funcao(corpo){return sb.functions.invoke('plataforma',{body:corpo}).then(function(x){
  if(!x.error)return x.data;var c=x.error.context;
  if(c&&c.json)return c.json().catch(function(){return {};}).then(function(j){var e=new Error('x');e.pt=j.erro||'O servidor não respondeu. Tente de novo.';throw e;});
  throw new Error('fetch');
});}

/* ---------- Entrada ---------- */
function entra(msg){
  D=null;$('#topo').hidden=true;
  $('#tela').innerHTML='<div class="entra"><div class="wm">Skannio</div><section class="etq"><div class="etq-body"><div class="lcard"><h1 class="disp">Administração</h1><form data-f="entra" novalidate><label class="field"><span>E-mail</span><input id="em" type="email" autocomplete="username" autocapitalize="none"></label><label class="field"><span>Senha</span><input id="pw" type="password" autocomplete="current-password"></label><div class="err" id="erro" role="alert"'+(msg?'':' hidden')+'>'+esc(msg)+'</div><button class="btn pri" type="submit">Entrar</button></form></div></div></section><a class="lk" href="/">Ir para o Skannio da loja</a></div>';
}
function negado(){
  $('#topo').hidden=true;
  $('#tela').innerHTML='<div class="entra"><div class="wm">Skannio</div><section class="etq"><div class="etq-body"><div class="lcard"><h1 class="disp">Esta conta não abre a administração</h1><p>Ela é de uma loja. A administração é só de quem vende o Skannio.</p><a class="btn pri" href="/" style="text-align:center;text-decoration:none">Ir para a minha loja</a><button class="btn" data-a="sair">Entrar com outra conta</button></div></div></section></div>';
}
function abre(){
  return sb.auth.getSession().then(function(x){
    if(!x.data.session)return entra();
    return rpc('sou_dono').then(function(sim){return sim===true?carrega().then(pinta):negado();});
  }).catch(function(e){entra(/function|schema cache/i.test(e.message||'')?'O painel ainda não foi instalado no servidor.':ptErro(e));});
}
function carrega(){return rpc('adm_inicio').then(function(d){D=d;});}
function abreFicha(id){ficha=id;det=null;link='';pinta();window.scrollTo(0,0);return carregaFicha();}
function carregaFicha(){var id=ficha;return rpc('adm_cliente',{p_loja:id}).then(function(d){if(ficha!==id)return;det=d;pinta();}).catch(function(e){avisa(ptErro(e));});}

/* ---------- Telas ---------- */
function campo(r,id,v,x){return '<label class="field"><span>'+r+'</span><input id="'+id+'" value="'+esc(v)+'" '+(x||'type="text"')+'></label>';}
function sel(r,id,l,v){return '<label class="field"><span>'+r+'</span><select id="'+id+'">'+l.map(function(o){return '<option value="'+esc(o[0])+'"'+(o[0]===v?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select></label>';}
function planosSel(v){return D.planos.filter(function(p){return p.ativo||p.id===v;}).map(function(p){return [p.id,p.nome+(p.preco!=null?', '+brl(p.preco):'')];});}
function mods(l,tit){return '<fieldset class="mods"><legend>'+tit+'</legend>'+MOD.map(function(m){return '<label class="interest"><input type="checkbox" data-mod="'+m[0]+'"'+(l.indexOf(m[0])>=0?' checked':'')+'> '+m[1]+'</label>';}).join('')+'</fieldset>';}
function modsDe(f){return [].map.call(f.querySelectorAll('[data-mod]:checked'),function(i){return i.getAttribute('data-mod');});}
function err(){return '<div class="err" role="alert" hidden></div>';}
function selo(c){return '<span class="est '+c.estado+'">'+(c.situacao==='cancelada'?'Cancelada':c.situacao==='suspensa'?'Suspensa':c.estado==='parada'?(c.situacao==='teste'?'Teste vencido':'Vencida'):EST[c.estado])+'</span>';}

function pinta(){
  $('#topo').hidden=false;
  $('#abas').innerHTML=[['clientes','Clientes'],['planos','Planos'],['ajustes','Ajustes']].map(function(a){return '<button data-a="aba" data-v="'+a[0]+'"'+(tela===a[0]?' aria-current="page"':'')+'>'+a[1]+'</button>';}).join('');
  $('#tela').innerHTML=tela==='planos'?vPlanos():tela==='ajustes'?vAjustes():ficha?vFicha():novo?vNovo():vClientes();
}
function vClientes(){
  var cs=D.clientes,n={teste:0,ativa:0,ruim:0},rec=0,sem=0;
  cs.forEach(function(c){if(c.estado==='teste')n.teste++;if(c.estado==='ativa')n.ativa++;if(c.estado==='atrasada'||(c.estado==='parada'&&c.situacao!=='cancelada'))n.ruim++;if(c.estado==='ativa'||c.estado==='atrasada'){var p=precoDe(c);if(p==null)sem++;else rec+=p;}});
  function num(f,v,t){return '<button data-a="filtro" data-v="'+f+'" aria-pressed="'+(filtro===f)+'"><b>'+v+'</b><span>'+t+'</span></button>';}
  return '<div class="ph"><h1 class="disp">Clientes</h1><button class="btn pri" data-a="novo">Novo cliente</button></div>'
   +'<div class="nums">'+num('ativa',n.ativa,'em dia')+num('teste',n.teste,'em teste')+num('ruim',n.ruim,'precisam de atenção')+'<div><b>'+brl(rec)+'</b><span>por mês, previsto'+(sem?'. '+sem+' sem preço':'')+'</span></div></div>'
   +(cs.length?'<div class="tools"><input class="inp" id="busca" type="search" placeholder="Buscar por loja, responsável ou e-mail" aria-label="Buscar cliente" value="'+esc(busca)+'"></div><div class="tbl-wrap"><table class="tcli"><thead><tr><th>Loja</th><th>Situação</th><th class="op">Plano</th><th class="op">Validade</th><th class="op r">Pessoas</th><th class="op r">Pacotes em 30 dias</th><th class="op">Último acesso</th></tr></thead><tbody id="linhas">'+linhas()+'</tbody></table></div>'
     :'<section class="card formcard"><h2>Nenhum cliente ainda</h2><p>Cadastre o primeiro: você escolhe o plano e recebe um link para mandar a ele. Quem abre conta sozinho no site também aparece aqui, em teste.</p></section>');
}
function linhas(){
  var q=busca.trim().toLowerCase(),l=D.clientes.filter(function(c){
    if(q&&[c.nome,c.email,c.responsavel,c.codigo].join(' ').toLowerCase().indexOf(q)<0)return false;
    return !filtro||(filtro==='ruim'?c.estado==='atrasada'||(c.estado==='parada'&&c.situacao!=='cancelada'):c.estado===filtro);
  });
  return l.map(function(c){return '<tr data-a="ficha" data-v="'+c.id+'"><td><button class="lnk" data-a="ficha" data-v="'+c.id+'">'+esc(c.nome)+'</button><small>'+esc(c.responsavel||c.email||'')+'</small></td><td>'+selo(c)+(c.encerrar_em?'<small>Pediu para encerrar</small>':'')+'</td><td class="op">'+esc(plano(c.plano).nome)+(c.modulos?'<small>Personalizado</small>':'')+'</td><td class="op">'+(dia(vence(c))||(c.situacao==='ativa'?'Sem vencimento':''))+'</td><td class="op r">'+c.usuarios+'</td><td class="op r">'+c.pacotes30+'</td><td class="op">'+hora(c.visto)+'</td></tr>';}).join('')||'<tr><td colspan="7">Nenhum cliente com esse filtro. <button class="lk" data-a="filtro" data-v="">Ver todos</button></td></tr>';
}
function vNovo(){
  return '<div class="ph"><h1 class="disp">Novo cliente</h1><button class="btn" data-a="volta">Voltar</button></div><form class="card formcard" data-f="novo" novalidate><div class="form2">'
   +campo('Nome da loja','n_loja','','type="text" maxlength="60"')+campo('Nome do responsável','n_nome','','type="text" maxlength="40"')+campo('E-mail do responsável','n_email','','type="email" autocapitalize="none"')
   +sel('Plano','n_plano',planosSel(),D.config.teste_plano)+sel('Começa como','n_sit',[['teste','Em teste'],['ativa','Cliente ativo']],'teste')+campo('Válido até','n_ate',mais(D.config.teste_dias),'type="date"')+'</div>'
   +'<p class="hint">Você recebe um link para mandar ao cliente. Ele cria a própria senha, e você não fica sabendo qual é.</p>'+err()+'<div class="acts"><button class="btn pri" type="submit">Criar cliente</button></div></form>';
}
function vLink(){return '<section class="card" id="linkc"><h2>Link de acesso</h2><p>Mande para o cliente. Ele abre, cria a senha e já entra. O link vale por cerca de uma hora e só funciona uma vez.</p><div class="linkb"><input class="inp" id="lk" readonly aria-label="Link de acesso" value="'+esc(link)+'"><button class="btn pri" data-a="copia">Copiar</button></div></section>';}
function vFicha(){
  var c=D.clientes.filter(function(x){return x.id===ficha;})[0];if(!c){ficha=null;return vClientes();}
  var p=plano(c.plano),v=vence(c),base=c.situacao==='ativa'&&c.pago_ate&&c.pago_ate>iso(new Date())?c.pago_ate:iso(new Date());
  return '<div class="ph"><h1 class="disp">'+esc(c.nome)+'</h1><button class="btn" data-a="volta">Todos os clientes</button></div>'
   +(c.encerrar_em&&c.situacao!=='cancelada'?'<div class="alert" role="alert">O cliente pediu para encerrar em '+hora(c.encerrar_em)+'. Mude a situação para Cancelada e depois apague os dados.</div>':'')
   +'<div class="duas-c"><div>'+(link?vLink():'')
   +'<form class="card" data-f="ass" novalidate><h2>Assinatura</h2><div class="form2">'+sel('Plano','a_plano',planosSel(c.plano),c.plano)+sel('Situação','a_sit',Object.keys(SIT).map(function(k){return [k,SIT[k]];}),c.situacao)
   +campo('Teste até','a_teste',c.teste_ate||'','type="date"')+campo('Pago até (vazio = sem vencimento)','a_pago',c.pago_ate||'','type="date"')
   +campo('Mensalidade (R$)','a_preco',emReais(c.preco),'type="text" inputmode="decimal" placeholder="'+(p.preco!=null?emReais(p.preco)+' do plano':'A definir')+'"')
   +campo('Limite de pessoas','a_us',c.max_usuarios==null?'':c.max_usuarios,'type="text" inputmode="numeric" placeholder="'+(p.max_usuarios||'Sem limite')+(p.max_usuarios?' do plano':'')+'"')
   +campo('Limite de canais conectados','a_can',c.max_canais==null?'':c.max_canais,'type="text" inputmode="numeric" placeholder="'+(p.max_canais!=null?p.max_canais+' do plano':'Sem limite')+'"')+'</div>'
   +mods(c.modulos||p.modulos,'O que este cliente acessa, além da expedição')
   +'<label class="field"><span>Anotações (só você vê)</span><textarea class="inp" id="a_obs" maxlength="2000">'+esc(c.obs)+'</textarea></label>'+err()+'<div class="acts"><button class="btn pri" type="submit">Salvar assinatura</button></div></form>'
   +'<form class="card" data-f="pago" novalidate><h2>Registrar pagamento</h2><div class="form2">'+campo('Valor (R$)','p_valor',emReais(precoDe(c)),'type="text" inputmode="decimal"')+campo('Forma','p_forma','Pix','type="text" maxlength="40"')+campo('Pago em','p_em',iso(new Date()),'type="date"')+campo('Libera o uso até','p_ate',maisMes(base),'type="date"')+'</div>'+err()+'<div class="acts"><button class="btn pri" type="submit">Registrar pagamento</button></div>'
   +(det&&det.pagamentos.length?'<ul class="reg">'+det.pagamentos.map(function(g){return '<li><b>'+brl(g.valor)+'</b>'+(g.forma?' por '+esc(g.forma):'')+'<time>Pago em '+dia(g.pago_em)+', vale até '+dia(g.ate)+'</time></li>';}).join('')+'</ul>':'')+'</form></div>'
   +'<div><section class="card"><h2>Uso</h2><dl class="fatos"><div><dt>Situação</dt><dd>'+selo(c)+'</dd></div>'+(v?'<div><dt>Validade</dt><dd>'+dia(v)+'</dd></div>':'')+'<div><dt>Responsável</dt><dd>'+esc(c.responsavel||'')+'</dd></div><div><dt>E-mail</dt><dd>'+esc(c.email||'')+'</dd></div><div><dt>Código da loja</dt><dd class="mono">'+esc(c.codigo)+'</dd></div><div><dt>Cliente desde</dt><dd>'+dia(c.desde)+'</dd></div><div><dt>Pacotes em 30 dias</dt><dd>'+c.pacotes30+'</dd></div><div><dt>Canais conectados</dt><dd>'+c.canais+'</dd></div><div><dt>Último acesso</dt><dd>'+hora(c.visto)+'</dd></div>'+(det?'<div><dt>Termos aceitos</dt><dd>'+(det.aceite?'Versão '+esc(det.aceite.versao)+', '+hora(det.aceite.em):'Ainda não')+'</dd></div>':'')+'</dl><p class="hint">Você vê cadastro e números de uso. Os pedidos, clientes e vendas da loja não aparecem aqui.</p><div class="acts"><button class="btn sm" data-a="link">Gerar link de acesso</button></div></section>'
   +(det?'<section class="card"><h2>Equipe ('+det.equipe.length+')</h2><ul class="reg">'+det.equipe.map(function(m){return '<li><b>'+esc(m.nome||m.login)+'</b> <span class="hint">'+PERF[m.perfil]+'</span><time>Último acesso: '+hora(m.visto)+'</time></li>';}).join('')+'</ul></section>'
     +'<section class="card"><h2>Histórico</h2>'+(det.auditoria.length?'<ul class="reg">'+det.auditoria.map(function(h){return '<li>'+esc(ACAO[h.acao]||h.acao)+'<time>'+hora(h.em)+'</time></li>';}).join('')+'</ul>':'<p class="hint">Nada registrado ainda.</p>')+'</section>':'<p class="hint">Carregando equipe e histórico…</p>')
   +(c.situacao==='cancelada'?'<form class="card" data-f="apaga" novalidate><h2>Apagar os dados do cliente</h2><p>Apaga a loja, os registros, as fotos e os logins da equipe, sem volta. Ficam o registro dos pagamentos, este histórico e os registros de acesso exigidos por lei.</p>'+campo('Digite '+esc(c.nome)+' para confirmar','x_nome','','type="text" autocomplete="off"')+err()+'<div class="acts"><button class="btn bad" type="submit">Apagar de vez</button></div></form>':'')+'</div></div>';
}
function vPlanos(){
  return '<div class="ph"><h1 class="disp">Planos</h1></div><p class="hint" style="margin:-4px 0 18px;max-width:70ch">Mudar um plano muda na hora o acesso de todos os clientes dele, menos o que você personalizou na ficha de um cliente. A expedição com estoque está em todos.</p><div class="planos">'
   +D.planos.concat([{id:'',nome:'',resumo:'',modulos:[],ativo:true,novo:true}]).map(function(p){return '<form class="card" data-f="plano" data-id="'+esc(p.id)+'" data-ordem="'+(p.ordem||0)+'" novalidate><h2>'+(p.novo?'Novo plano':esc(p.nome)+' <span class="hint">'+p.clientes+(p.clientes===1?' cliente':' clientes')+'</span>')+'</h2>'
     +campo('Nome','pl_n',p.nome,'type="text" maxlength="40"')+campo('Descrição','pl_r',p.resumo,'type="text" maxlength="200"')+'<div class="form2 tres">'+campo('Por mês (R$)','pl_p',emReais(p.preco),'type="text" inputmode="decimal" placeholder="A definir"')+campo('Pessoas','pl_u',p.max_usuarios==null?'':p.max_usuarios,'type="text" inputmode="numeric" placeholder="Sem limite"')+campo('Canais','pl_c',p.max_canais==null?'':p.max_canais,'type="text" inputmode="numeric" placeholder="Sem limite"')+'</div>'
     +mods(p.modulos,'Inclui')+'<label class="interest"><input type="checkbox" id="pl_a"'+(p.ativo?' checked':'')+'> À venda</label>'+err()+'<div class="acts"><button class="btn'+(p.novo?'':' pri')+'" type="submit">'+(p.novo?'Criar plano':'Salvar plano')+'</button></div></form>';}).join('')+'</div>';
}
function vAjustes(){
  var c=D.config;
  return '<div class="ph"><h1 class="disp">Ajustes</h1></div><form class="fm" data-f="ajustes" novalidate><section class="card formcard"><h2>Teste e cobrança</h2><label class="interest"><input type="checkbox" id="c_ab"'+(c.cadastro_aberto?' checked':'')+'> Qualquer pessoa pode criar uma conta de teste no site</label><div class="form2">'
   +campo('Dias de teste','c_td',c.teste_dias,'type="text" inputmode="numeric"')+sel('Plano do teste','c_tp',planosSel(c.teste_plano),c.teste_plano)+campo('Dias de tolerância depois do vencimento','c_ca',c.carencia_dias,'type="text" inputmode="numeric"')+'</div><p class="hint">Passada a tolerância, a loja para de gravar. Nada é apagado, e o cliente ainda pode baixar os dados dele.</p>'
   +campo('Contato que o cliente vê para falar com você','c_su',c.suporte,'type="text" maxlength="200" placeholder="ex.: WhatsApp (00) 00000-0000"')+'</section>'
   +'<section class="card formcard"><h2>Termos e privacidade</h2><p>Quando os textos finais estiverem publicados, preencha os três campos. O titular de cada loja só continua depois de aceitar, e o aceite fica registrado com data. Mudar a versão pede um aceite novo.</p><div class="form2">'+campo('Versão','c_tv',c.termos_versao||'','type="text" maxlength="40" placeholder="ex.: 2027-01"')+campo('Endereço dos termos de uso','c_tu',c.termos_url||'','type="url" placeholder="https://"')+campo('Endereço da política de privacidade','c_pu',c.privacidade_url||'','type="url" placeholder="https://"')+'</div></section>'
   +err()+'<div class="acts"><button class="btn pri" type="submit">Salvar ajustes</button></div></form>';
}

/* ---------- Ações ---------- */
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-a]');if(!b)return;var a=b.getAttribute('data-a'),v=b.getAttribute('data-v');
  if(a==='sair'){sb.auth.signOut({scope:'local'}).then(function(){entra();});return;}
  if(!D)return;
  if(a==='aba'){tela=v;ficha=null;novo=false;link='';carrega().then(pinta).catch(function(e){avisa(ptErro(e));});return;}
  if(a==='filtro'){filtro=filtro===v?'':v;pinta();return;}
  if(a==='novo'){novo=true;pinta();$('#n_loja').focus();return;}
  if(a==='volta'){novo=false;ficha=null;link='';carrega().then(pinta).catch(function(e){avisa(ptErro(e));});return;}
  if(a==='ficha'){abreFicha(v);return;}
  if(a==='copia'){var i=$('#lk');i.select();(navigator.clipboard?navigator.clipboard.writeText(link):Promise.reject()).then(function(){avisa('Link copiado.');},function(){avisa('Selecione o link e copie.');});return;}
  if(a==='link'){b.disabled=true;funcao({acao:'link',loja:ficha}).then(function(r){link=r.link;pinta();$('#linkc').scrollIntoView({block:'center'});return carregaFicha();}).catch(function(e){b.disabled=false;avisa(ptErro(e));});}
});
document.addEventListener('input',function(e){if(e.target.id==='busca'){busca=e.target.value;$('#linhas').innerHTML=linhas();}});
document.addEventListener('change',function(e){
  if(e.target.id==='n_sit')$('#n_ate').value=e.target.value==='teste'?mais(D.config.teste_dias):maisMes(iso(new Date()));
  /* Trocar o plano marca o que ele inclui. */
  if(e.target.id==='a_plano'){var m=plano(e.target.value).modulos||[];[].forEach.call(e.target.form.querySelectorAll('[data-mod]'),function(i){i.checked=m.indexOf(i.getAttribute('data-mod'))>=0;});}
});
document.addEventListener('submit',function(e){
  e.preventDefault();var f=e.target,k=f.getAttribute('data-f'),bt=f.querySelector('[type=submit]'),er=f.querySelector('.err');
  function v(id){var x=f.querySelector('#'+id);return x?(x.type==='checkbox'?x.checked:x.value.trim()):'';}
  function falha(m){er.textContent=m;er.hidden=false;}
  function faz(p,ok){if(ocupado)return;ocupado=true;bt.disabled=true;er.hidden=true;p().then(ok).catch(function(x){falha(ptErro(x));}).then(function(){ocupado=false;bt.disabled=false;});}
  /* Número digitado errado não pode virar "sem limite". */
  function numRuim(ids){return ids.some(function(i){return v(i)!==''&&int(v(i))==null;});}
  function valRuim(i){return v(i)!==''&&cent(v(i))==null;}
  function atualiza(msg){return carrega().then(function(){pinta();avisa(msg);if(ficha)return carregaFicha();});}
  if(k==='entra'){
    var em=v('em').toLowerCase(),pw=f.querySelector('#pw').value;if(!em||!pw)return falha('Informe o e-mail e a senha.');
    return faz(function(){return sb.auth.signInWithPassword({email:em,password:pw}).then(function(x){if(x.error){var z=new Error(x.error.message);if(!/fetch|network/i.test(z.message))z.pt='E-mail ou senha incorretos.';throw z;}});},abre);
  }
  if(k==='novo'){
    if(v('n_loja').length<2||v('n_nome').length<2)return falha('Informe o nome da loja e do responsável.');
    if(!/^\S+@\S+\.\S+$/.test(v('n_email')))return falha('Informe um e-mail válido.');
    return faz(function(){return funcao({acao:'criar',loja:v('n_loja'),nome:v('n_nome'),email:v('n_email'),plano:v('n_plano'),situacao:v('n_sit'),ate:v('n_ate')||null});},function(r){return carrega().then(function(){novo=false;var p=abreFicha(r.loja);link=r.link;pinta();avisa('Cliente criado. Mande o link a ele.');return p;});});
  }
  if(k==='ass'){
    if(numRuim(['a_us','a_can'])||v('a_us')==='0'||valRuim('a_preco'))return falha('Confira os limites e a mensalidade: use só números.');
    var m=modsDe(f),pm=plano(v('a_plano')).modulos;
    return faz(function(){return rpc('adm_salva_cliente',{p_loja:ficha,p:{plano:v('a_plano'),situacao:v('a_sit'),teste_ate:v('a_teste'),pago_ate:v('a_pago'),preco:cent(v('a_preco')),max_usuarios:int(v('a_us')),max_canais:int(v('a_can')),obs:v('a_obs'),modulos:m.slice().sort().join()===pm.slice().sort().join()?null:m}});},function(){return atualiza('Assinatura salva. Vale na hora para o cliente.');});
  }
  if(k==='pago'){
    var c=cent(v('p_valor'));if(c==null||!v('p_em')||!v('p_ate'))return falha('Preencha o valor e as datas.');
    return faz(function(){return rpc('adm_pagamento',{p_loja:ficha,p_valor:c,p_pago_em:v('p_em'),p_ate:v('p_ate'),p_forma:v('p_forma')});},function(){return atualiza('Pagamento registrado.');});
  }
  if(k==='apaga')return faz(function(){return funcao({acao:'apagar',loja:ficha,confirma:v('x_nome')});},function(r){ficha=null;return atualiza(r.falhas?'Loja apagada, mas algum arquivo ou login não saiu. Confira no Supabase.':'Cliente apagado.');});
  if(k==='plano'){
    if(v('pl_n').length<2)return falha('Dê um nome ao plano.');
    if(numRuim(['pl_u','pl_c'])||v('pl_u')==='0'||valRuim('pl_p'))return falha('Confira os limites e a mensalidade: use só números.');
    var id=f.getAttribute('data-id'),nid=id||v('pl_n').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,30);
    if(!id&&D.planos.some(function(p){return p.id===nid;}))return falha('Já existe um plano com esse nome.');
    return faz(function(){return rpc('adm_salva_plano',{p:{id:nid,nome:v('pl_n'),resumo:v('pl_r'),preco:cent(v('pl_p')),modulos:modsDe(f),max_usuarios:int(v('pl_u')),max_canais:int(v('pl_c')),ordem:id?Number(f.getAttribute('data-ordem')):D.planos.length+1,ativo:v('pl_a')}});},function(){return atualiza('Plano salvo.');});
  }
  if(k==='ajustes'){
    if(int(v('c_td'))==null||int(v('c_ca'))==null||int(v('c_td'))<1||int(v('c_td'))>90||int(v('c_ca'))>60)return falha('Use de 1 a 90 dias de teste e até 60 de tolerância.');
    return faz(function(){return rpc('adm_salva_config',{p:{cadastro_aberto:v('c_ab'),teste_dias:int(v('c_td')),teste_plano:v('c_tp'),carencia_dias:int(v('c_ca')),suporte:v('c_su'),termos_versao:v('c_tv'),termos_url:v('c_tu'),privacidade_url:v('c_pu')}});},function(){return atualiza('Ajustes salvos.');});
  }
});
abre();
})();
