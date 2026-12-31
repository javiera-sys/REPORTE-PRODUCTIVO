/* Seguimiento: responsable, prioridad y fecha compromiso. Agrega esos 3 campos opcionales a cada cambio. */
(function () {
  var caja, ver = 'todos';
  var PRI = { alta: ['Alta', 0], media: ['Media', 1], baja: ['Baja', 2] };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function hoy() { var d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
  function yo() { return (typeof currentUser !== 'undefined' && currentUser) || null; }
  function todos() {
    var s = [];
    ((typeof data !== 'undefined' && data.naves) || []).forEach(function (n) { (n.items || []).forEach(function (i) { s.push({ i: i, n: n }); }); });
    return s;
  }
  function abierto(i) { return i.cancelado !== true && !(i.proceso && i.proceso.planoTerminado); }
  function atrasado(i) { return abierto(i) && !!i.compromiso && i.compromiso < hoy(); }
  function nombre(u) { var x = (typeof usuariosDB !== 'undefined' ? usuariosDB : []).find(function (y) { return y.username === u; }); return x ? x.nombre || u : u; }
  function opciones(lista, actual) {
    if (actual && !lista.some(function (o) { return o[0] === actual; })) lista = lista.concat([[actual, actual]]);
    return lista.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === (actual || '') ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
  }
  function pintar() {
    var u = yo(), l = todos().filter(function (r) { return abierto(r.i); });
    var mios = l.filter(function (r) { return u && r.i.responsable === u.username; }), tarde = l.filter(function (r) { return atrasado(r.i); });
    var vista = ver === 'mios' ? mios : ver === 'tarde' ? tarde : ver === 'sin' ? l.filter(function (r) { return !r.i.responsable; }) : l;
    function orden(r) { return (atrasado(r.i) ? '0' : '1') + (PRI[r.i.prioridad] ? PRI[r.i.prioridad][1] : 3) + (r.i.compromiso || '9999') + (r.i.fecha || ''); }
    vista.sort(function (a, b) { return orden(a).localeCompare(orden(b)); });
    var gente = [['', 'Sin responsable']].concat((typeof usuariosDB !== 'undefined' ? usuariosDB : []).map(function (x) { return [x.username, x.nombre || x.username]; }));
    var dis = u ? '' : ' disabled';
    caja.querySelector('.sg-cuerpo').innerHTML =
      '<div class="sg-tabs">' + [['todos', 'Pendientes', l.length], ['mios', 'Míos', mios.length], ['tarde', 'Atrasados', tarde.length], ['sin', 'Sin responsable', l.filter(function (r) { return !r.i.responsable; }).length]].map(function (t) {
        return '<button type="button" class="btn' + (ver === t[0] ? ' on' : '') + '" data-ver="' + t[0] + '">' + t[1] + ' (' + t[2] + ')</button>';
      }).join('') + '</div>' + (u ? '<small>Los cambios se publican al pulsar Guardar en GitHub.</small>' : '<small>Inicia sesión para asignar.</small>') +
      (vista.map(function (r) {
        var i = r.i;
        return '<div class="ep-card' + (atrasado(i) ? ' sg-tarde' : '') + '" data-id="' + esc(i.id) + '"><strong>' + esc(i.title) + '</strong><small>' + esc(r.n.consola) + ' · ' + esc(r.n.nave) + ' · ' + esc(i.fecha) + (atrasado(i) ? ' · Atrasado' : '') + '</small>' +
          '<div class="ep-filtros"><label>Responsable<select data-c="responsable"' + dis + '>' + opciones(gente, i.responsable) + '</select></label>' +
          '<label>Prioridad<select data-c="prioridad"' + dis + '>' + opciones([['', 'Sin definir'], ['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja']], i.prioridad) + '</select></label>' +
          '<label>Fecha compromiso<input type="date" data-c="compromiso" value="' + esc(i.compromiso || '') + '"' + dis + '></label></div></div>';
      }).join('') || '<div class="ep-card">No hay cambios en esta vista.</div>');
  }
  function chips() {
    var mapa = {};
    todos().forEach(function (r) { mapa[r.i.id] = r.i; });
    document.querySelectorAll('.app .item-card').forEach(function (c) {
      var b = c.querySelector('[data-sk^="i:"]'), i = b && mapa[b.getAttribute('data-sk').slice(2)];
      var t = i ? [PRI[i.prioridad] ? 'Prioridad ' + PRI[i.prioridad][0].toLowerCase() : '', i.responsable ? 'Resp. ' + nombre(i.responsable) : '', i.compromiso ? (atrasado(i) ? 'Atrasado ' : 'Para ') + i.compromiso.split('-').reverse().join('/') : ''].filter(Boolean).join(' · ') : '';
      var e = c.querySelector('.sg-chip');
      if (!t) { if (e) e.remove(); return; }
      if (!e) { e = document.createElement('div'); c.appendChild(e); }
      var cl = 'sg-chip' + (atrasado(i) ? ' rojo' : '');
      if (e.className !== cl) e.className = cl;
      if (e.textContent !== t) e.textContent = t;
    });
  }
  window.openCalendarioSeguimiento = function () {
    if (typeof closeSideMenu === 'function') closeSideMenu();
    if (caja) caja.remove();
    ver = 'todos';
    caja = document.createElement('div'); caja.id = 'seg';
    caja.innerHTML = '<div class="ep-hoja"><div class="ep-top"><h3><i class="ti ti-list-check"></i> Seguimiento</h3><button type="button" class="btn" title="Cerrar" data-cerrar><i class="ti ti-x"></i></button></div><div class="sg-cuerpo"></div></div>';
    caja.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cerrar],[data-ver]');
      if (!b) return;
      if (b.hasAttribute('data-ver')) { ver = b.getAttribute('data-ver'); pintar(); } else { caja.remove(); caja = null; }
    });
    caja.addEventListener('change', function (e) {
      var c = e.target.getAttribute('data-c');
      if (!c || !yo()) return;
      var id = e.target.closest('[data-id]').getAttribute('data-id');
      var r = todos().find(function (x) { return String(x.i.id) === id; });
      if (!r) return;
      r.i[c] = e.target.value; r.i.modifiedAt = Date.now();
      render(); pintar();
    });
    document.body.appendChild(caja); pintar();
  };
  function iniciar() {
    var m = document.querySelector('.side-menu-body'), app = document.querySelector('.app'), espera;
    if (m && !document.getElementById('sg-boton')) {
      var b = document.createElement('button'); b.id = 'sg-boton'; b.type = 'button'; b.className = 'btn';
      b.setAttribute('onclick', 'openCalendarioSeguimiento()'); b.innerHTML = '<i class="ti ti-list-check"></i> Seguimiento';
      m.appendChild(b);
    }
    if (app) new MutationObserver(function () { clearTimeout(espera); espera = setTimeout(chips, 80); }).observe(app, { childList: true, subtree: true });
    chips();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
