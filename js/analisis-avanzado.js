/* Análisis avanzado. Solo lee `data`. X (false) = proceso modificado. */
(function () {
  var P = [['habilitado','Habilitado','#2563eb'],['planos','Planos','#7c3aed'],['etiquetas','Etiquetas','#0891b2']];
  var caja, F, S, grupo = 'mes', eje = 'proceso', orden = 'n', firma = '';
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return '&#'+c.charCodeAt(0)+';';});}
  function pct(n,t){return t?Math.round(n*1000/t)/10+'%':'—';}
  function iso(d){return d.toISOString().slice(0,10);}
  function dia(s,n){var d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return iso(d);}
  function todos(){
    var v={},s=[];
    ((typeof data!=='undefined'&&data&&data.naves)||[]).forEach(function(n){(n.items||[]).forEach(function(i){
      if(!i||v[i.id])return; v[i.id]=1;
      var f=/^\d{4}-\d\d-\d\d/.test(i.fecha||'')?i.fecha.slice(0,10):(Number(i.createdAt)?iso(new Date(Number(i.createdAt))):'');
      var p=i.proceso||null;
      s.push({f:f,nave:n.nave||'Sin nave',modelo:n.consola||'Sin modelo',tipo:i.type||'Sin tipo',clas:i.subType||'Sin clasificación',titulo:i.title||'',desc:i.desc||'',
        cancel:i.cancelado===true,fin:!!(p&&p.planoTerminado),x:P.map(function(q){return !!p&&p[q[0]]!==true&&(F.proc===''||F.proc===q[0]);})});
    });});
    return s;
  }
  function pasa(r){
    return (F.estado==='cancelado'?r.cancel:!r.cancel&&(F.estado===''||(F.estado==='terminado')===r.fin))&&
      ['nave','modelo','tipo','clas'].every(function(k){return !F[k]||r[k]===F[k];})&&(!F.proc||r.x.some(Boolean));
  }
  function entre(l,a,b){return l.filter(function(r){return (!a||(r.f&&r.f>=a))&&(!b||(r.f&&r.f<=b));});}
  function mods(l,k){return l.reduce(function(s,r){return s+(k==null?r.x.filter(Boolean).length:+r.x[k]);},0);}
  function por(l,k){var g={};l.forEach(function(r){(g[r[k]]=g[r[k]]||[]).push(r);});return Object.keys(g).map(function(n){return{n:n,l:g[n]};}).sort(function(a,b){return b.l.length-a.l.length;});}
  function ver(t,l){S.push({t:t,l:l});return 'data-s="'+(S.length-1)+'" tabindex="0" role="button"';}
  function vari(a,b){return b?(a>=b?'+':'')+Math.round((a-b)*1000/b)/10+'%':'Sin base';}
  function card(t,c){return '<div class="ep-card ep-scroll"><strong>'+t+'</strong>'+c+'</div>';}
  function kpi(t,v,n){return '<div class="ep-card"><small>'+t+'</small><b>'+esc(v)+'</b><small>'+(n||'')+'</small></div>';}
  function barra(nom,n,t,col,l){return '<div class="ep-fila bi-clic" '+ver(nom,l)+'><span>'+esc(nom)+'</span><b>'+n+' · '+pct(n,t)+'</b><div class="ep-bar"><i style="width:'+(t?n*100/t:0)+'%;background:'+col+'"></i></div></div>';}
  function sel(k,op){return '<select data-g="'+k+'">'+op.map(function(o){return '<option value="'+o[0]+'"'+(({grupo:grupo,eje:eje,orden:orden})[k]===o[0]?' selected':'')+'>'+o[1]+'</option>';}).join('')+'</select>';}

  function pareto(l){
    var it=eje==='proceso'?P.map(function(p,k){var s=l.filter(function(r){return r.x[k];});return{n:p[1],l:s};}).sort(function(a,b){return b.l.length-a.l.length;}):por(l,eje);
    var tot=it.reduce(function(s,i){return s+i.l.length;},0),u=eje==='proceso'?'modificaciones':'cambios';
    if(!tot)return '<p>Sin datos.</p>';
    var w=Math.max(330,it.length*46),a=w/it.length,max=it[0].l.length,ac=0,pts=[],svg='';
    it.forEach(function(i,j){var n=i.l.length;ac+=n;var h=n*150/max,x=j*a+6,y=180-ac*150/tot;pts.push((x+a/2-6)+','+y);
      svg+='<g class="bi-clic" '+ver(i.n,i.l)+'><title>'+esc(i.n)+': '+n+' '+u+', '+pct(n,tot)+', acumulado '+pct(ac,tot)+'</title><rect x="'+x+'" y="'+(180-h)+'" width="'+(a-12)+'" height="'+h+'" rx="4" fill="#2563eb"/><text x="'+(x+a/2-6)+'" y="'+(194)+'">'+n+'</text><text x="'+(x+a/2-6)+'" y="208">'+pct(n,tot)+'</text><text x="'+(x+a/2-6)+'" y="222">Σ'+pct(ac,tot)+'</text><text x="'+(x+a/2-6)+'" y="236">'+esc(i.n.slice(0,7))+'</text></g>';});
    return '<small>Unidad: '+u+'. Barras: cantidad. Línea naranja: acumulado. Línea roja: 80%.</small><svg viewBox="0 0 '+w+' 242" style="min-width:'+w+'px;max-height:300px">'+svg+'<line x1="0" x2="'+w+'" y1="60" y2="60" stroke="#dc2626" stroke-dasharray="5 4"/><polyline points="'+pts.join(' ')+'" fill="none" stroke="#ea580c" stroke-width="2.5"/></svg>';
  }
  function clave(f){
    if(grupo==='dia')return f; if(grupo==='mes')return f.slice(0,7); if(grupo==='anio')return f.slice(0,4);
    var d=new Date(f+'T12:00:00Z').getUTCDay();return dia(f,-((d+6)%7));
  }
  function tendencia(l){
    var g={};l.forEach(function(r){if(r.f)(g[clave(r.f)]=g[clave(r.f)]||[]).push(r);});
    var ks=Object.keys(g).sort(); if(!ks.length)return '<p>Sin datos.</p>';
    var max=Math.max.apply(null,ks.map(function(k){return g[k].length;})),w=Math.max(330,ks.length*34),a=w/ks.length;
    var max2=Math.max(max,Math.max.apply(null,ks.map(function(k){return Math.max(mods(g[k],0),mods(g[k],1),mods(g[k],2));})));
    var svg=ks.map(function(k,j){var h=g[k].length*140/max2;return '<g class="bi-clic" '+ver(k,g[k])+'><title>'+k+': '+g[k].length+' cambios; '+P.map(function(p,q){return p[1]+' '+mods(g[k],q);}).join(', ')+'</title><rect x="'+(j*a+3)+'" y="'+(160-h)+'" width="'+(a-6)+'" height="'+h+'" fill="#94a3b8" opacity=".35"/><text x="'+(j*a+a/2)+'" y="174">'+g[k].length+'</text><text x="'+(j*a+a/2)+'" y="188">'+(grupo==='anio'?k:k.slice(5))+'</text></g>';}).join('');
    svg+=P.map(function(p,q){return ks.map(function(k,j){return '<circle cx="'+(j*a+a/2)+'" cy="'+(160-mods(g[k],q)*140/max2)+'" r="3" fill="'+p[2]+'"/>';}).join('')+'<polyline fill="none" stroke="'+p[2]+'" stroke-width="2" points="'+ks.map(function(k,j){return (j*a+a/2)+','+(160-mods(g[k],q)*140/max2);}).join(' ')+'"/>';}).join('');
    return '<small>Gris: cambios. Líneas: '+P.map(function(p){return '<span style="color:'+p[2]+'">'+p[1]+'</span>';}).join(', ')+'. Los periodos sin registros no aparecen.</small><svg viewBox="0 0 '+w+' 194" style="min-width:'+w+'px;max-height:260px">'+svg+'</svg>';
  }
  function pintar(forzar){
    var T=todos(),base=T.filter(pasa),l=entre(base,F.desde,F.hasta),marca=JSON.stringify([T,F,grupo,eje,orden]);
    if(!forzar&&marca===firma)return; firma=marca; S=[];
    var fin=F.hasta||iso(new Date()),ini=F.desde||dia(fin,-29),largo=Math.round((new Date(fin)-new Date(ini))/864e5)+1;
    var act=entre(base,ini,fin),ant=entre(base,dia(ini,-largo),dia(ini,-1)),t=l.length,tm=mods(l);
    var pr=P.map(function(p,k){return mods(l,k);}),mp=Math.max.apply(null,pr),mo=por(l,'modelo'),na=por(l,'nave');
    var top=function(g){return g.length?g.filter(function(i){return i.l.length===g[0].l.length;}).map(function(i){return i.n;}).join(', '):'—';};
    var h='';
    if(!t)h=card('Sin datos','<p>No hay registros con estos filtros.</p>');
    else{
      h+='<div class="ep-grid">'+kpi('Cambios registrados',t,l.filter(function(r){return r.fin;}).length+' terminados')+kpi('Procesos modificados',tm)+
        kpi('Proceso más recurrente',mp?P.filter(function(p,k){return pr[k]===mp;}).map(function(p){return p[1];}).join(', '):'—',mp+' modificaciones')+
        kpi('Modelo con más cambios',top(mo),mo[0].l.length+' cambios')+kpi('Área con más cambios',top(na),pct(na[0].l.length,t))+
        kpi('Variación de cambios',vari(act.length,ant.length),act.length+' vs '+ant.length+' (periodos de '+largo+' días, hasta '+fin+')')+'</div>';
      var con=['<b>'+esc(top(mo))+'</b>: '+mo[0].l.length+' de '+t+' cambios ('+pct(mo[0].l.length,t)+').','<b>'+esc(top(na))+'</b> concentra '+na[0].l.length+' cambios ('+pct(na[0].l.length,t)+').'];
      if(mp)con.unshift(P.filter(function(p,k){return pr[k]===mp;}).map(function(p){return p[1];}).join(' y ')+': '+mp+' de '+tm+' modificaciones ('+pct(mp,tm)+').');
      if(ant.length)con.push('Los cambios '+(act.length>ant.length?'aumentaron':act.length<ant.length?'disminuyeron':'se mantuvieron')+': '+act.length+' frente a '+ant.length+'.');
      h+=card('Conclusiones',t<5?'<p>Se necesitan al menos 5 cambios.</p>':'<ul><li>'+con.join('</li><li>')+'</li></ul>');
      h+=card('Diagrama de Pareto '+sel('eje',[['proceso','Procesos'],['modelo','Modelos'],['clas','Clasificaciones'],['tipo','Tipos de cambio']]),pareto(l));
      h+=card('Procesos: periodo actual vs anterior',P.map(function(p,k){return barra(p[1],pr[k],tm,p[2],l.filter(function(r){return r.x[k];}))+'<small>Actual '+mods(act,k)+' · anterior '+mods(ant,k)+' · '+vari(mods(act,k),mods(ant,k))+'</small>';}).join(''));
      h+=card('Tendencia '+sel('grupo',[['dia','Diaria'],['semana','Semanal'],['mes','Mensual'],['anio','Anual']]),tendencia(l));
      h+=card('Distribución por área',na.map(function(n){return barra(n.n,n.l.length,t,'#0d9488',n.l);}).join(''));
      var filas=mo.map(function(m){var a=entre(m.l,ini,fin).length,b=ant.filter(function(r){return r.modelo===m.n;}).length;return{n:m.n,l:m.l,c:m.l.length,m:mods(m.l),d:a-b,a:a,b:b};}).sort(function(x,y){return y[orden==='n'?'c':orden]-x[orden==='n'?'c':orden];});
      var hm=Math.max.apply(null,filas.map(function(f){return Math.max(mods(f.l,0),mods(f.l,1),mods(f.l,2));}))||1;
      h+=card('Ranking y mapa de calor por modelo '+sel('orden',[['n','Más cambios'],['m','Más procesos modificados'],['d','Mayor aumento']]),'<table><tr><th>Modelo</th><th>Cambios</th><th>%</th>'+P.map(function(p){return '<th>'+p[1].slice(0,5)+'.</th>';}).join('')+'<th>Actual / ant.</th></tr>'+
        filas.map(function(f){return '<tr><td class="bi-clic" '+ver(f.n,f.l)+'>'+esc(f.n)+'</td><td>'+f.c+'</td><td>'+pct(f.c,t)+'</td>'+P.map(function(p,k){var v=mods(f.l,k);return '<td class="bi-clic" '+ver(f.n+' · '+p[1],f.l.filter(function(r){return r.x[k];}))+' style="background:rgba(234,88,12,'+(v/hm*.75)+')">'+v+'</td>';}).join('')+'<td>'+f.a+' / '+f.b+'</td></tr>';}).join('')+'</table>');
    }
    caja.querySelector('#bi-cuerpo').innerHTML=h;
  }
  function detalle(s){
    var d=caja.querySelector('#bi-det');d.hidden=false;
    d.innerHTML='<div class="ep-hoja"><button type="button" class="btn" data-volver>← Volver al análisis</button><h3>'+esc(s.t)+' ('+s.l.length+')</h3>'+
      s.l.slice().sort(function(a,b){return b.f.localeCompare(a.f);}).map(function(r){return '<details class="ep-card"><summary>'+(r.f||'Sin fecha')+' · '+esc(r.modelo)+' · '+esc(r.titulo)+'</summary><p>'+esc(r.clas)+' · '+esc(r.nave)+' · '+(r.cancel?'Cancelado':r.fin?'Terminado':'Pendiente')+'<br>Modificados: '+(P.filter(function(p,k){return r.x[k];}).map(function(p){return p[1];}).join(', ')||'ninguno')+'</p><p>'+esc(String(r.desc).replace(/<[^>]*>/g,' '))+'</p></details>';}).join('')+'</div>';
    d.scrollTop=0;
  }
  function filtros(){
    F={desde:'',hasta:'',nave:'',modelo:'',tipo:'',clas:'',proc:'',estado:''};
    var T=todos();
    function op(k,t,l){return '<label>'+t+'<select data-f="'+k+'"><option value="">Todos</option>'+l.map(function(o){return '<option value="'+esc(o[0])+'">'+esc(o[1])+'</option>';}).join('')+'</select></label>';}
    function u(k){return por(T,k).map(function(i){return [i.n,i.n];}).sort();}
    caja.querySelector('.ep-filtros').innerHTML='<label>Desde<input type="date" data-f="desde"></label><label>Hasta<input type="date" data-f="hasta"></label>'+op('nave','Nave',u('nave'))+op('modelo','Modelo',u('modelo'))+op('tipo','Tipo',u('tipo'))+op('clas','Clasificación',u('clas'))+op('proc','Proceso',P)+
      op('estado','Estado',[['pendiente','Pendientes'],['terminado','Terminados'],['cancelado','Cancelados']])+'<button type="button" class="btn" data-limpiar>Limpiar filtros</button>';
  }
  function abrir(){
    if(caja)caja.remove();
    caja=document.createElement('div');caja.id='bi';
    caja.innerHTML='<div class="ep-hoja"><div class="ep-top"><h3><i class="ti ti-chart-bar"></i> Análisis avanzado</h3><button type="button" class="btn" title="Cerrar" data-cerrar><i class="ti ti-x"></i></button></div><div class="ep-filtros"></div><div id="bi-cuerpo"></div></div><div id="bi-det" hidden></div>';
    caja.addEventListener('change',function(e){var f=e.target.getAttribute('data-f'),g=e.target.getAttribute('data-g');if(f)F[f]=e.target.value;else if(g==='grupo')grupo=e.target.value;else if(g==='eje')eje=e.target.value;else if(g==='orden')orden=e.target.value;pintar(true);});
    function clic(e){var b=e.target.closest('[data-cerrar],[data-limpiar],[data-volver],[data-s]');if(!b)return;
      if(b.hasAttribute('data-cerrar')){caja.remove();caja=null;}else if(b.hasAttribute('data-limpiar')){filtros();pintar(true);}else if(b.hasAttribute('data-volver'))caja.querySelector('#bi-det').hidden=true;else detalle(S[b.getAttribute('data-s')]);}
    caja.addEventListener('click',clic);caja.addEventListener('keydown',function(e){if(e.key==='Enter'&&e.target.hasAttribute('data-s'))clic(e);});
    document.body.appendChild(caja);filtros();pintar(true);
  }
  function iniciar(){
    var m=document.querySelector('.side-menu-body'),app=document.querySelector('.app'),e;
    if(m&&!document.getElementById('bi-boton')){var b=document.createElement('button');b.id='bi-boton';b.type='button';b.className='btn';b.innerHTML='<i class="ti ti-chart-pie"></i> Análisis avanzado';b.onclick=abrir;m.appendChild(b);}
    if(app)new MutationObserver(function(){clearTimeout(e);e=setTimeout(function(){if(caja)pintar();},300);}).observe(app,{subtree:true,childList:true,characterData:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',iniciar);else iniciar();
})();
