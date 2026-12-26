/* Barra lateral: refleja los contadores y usa los mismos botones y funciones de la app */
(function () {
  function iniciar() {
    var app = document.querySelector('.app');
    if (!app) return;
    var vieja = document.getElementById('rp-side');   // p. ej. al abrir una copia exportada
    if (vieja) vieja.remove();
    var side = document.createElement('nav');
    side.id = 'rp-side';
    side.setAttribute('aria-label', 'Navegación');
    document.body.appendChild(side);

    function txt(id) { var e = document.getElementById(id); return e ? e.textContent.trim() : '0'; }
    function el(tag, texto) { var e = document.createElement(tag); if (texto != null) e.textContent = texto; return e; }
    function fila(icono, nombre, num, activo, accion, sub) {
      var b = el('button'); b.type = 'button';
      if (activo) b.className = 'on';
      var i = el('i'); i.className = 'ti ' + icono;
      var s = el('span', nombre);
      if (sub) s.appendChild(el('small', sub));
      b.appendChild(i); b.appendChild(s);
      if (num != null) b.appendChild(el('b', num));
      b.onclick = accion;
      side.appendChild(b);
    }
    function filtro(clase, valor) {
      return Array.prototype.find.call(document.querySelectorAll(clase), function (b) {
        return (b.getAttribute('onclick') || '').indexOf("'" + valor + "'") > -1;
      });
    }
    function panel(panelId, fn, envoltura) {
      var p = document.getElementById(panelId);
      if (p && p.style.display === 'none' && typeof window[fn] === 'function') window[fn]();
      var w = document.getElementById(envoltura);
      if (w) w.scrollIntoView({ block: 'center' });
    }

    function pintar() {
      side.textContent = '';
      side.appendChild(el('h4', 'Marcador'));
      [['pending', 'ti-hourglass', 'Pendientes', 'pendiente'],
       ['done', 'ti-circle-check', 'Terminados', 'terminado'],
       ['cancelado', 'ti-ban', 'Cancelados', 'cancelado']].forEach(function (f) {
        var btn = filtro('.status-filter', f[0]);
        var activo = !!btn && btn.classList.contains('active');
        fila(f[1], f[2], txt('marcador-count-' + f[3]), activo, function () {
          var destino = activo ? filtro('.status-filter', 'all') : btn;   // segundo clic: quita el filtro
          if (destino) destino.click();
        });
      });

      side.appendChild(el('h4', 'Secciones'));
      fila('ti-alert-triangle', 'Pendientes generales', txt('pg-counter'), false, function () { panel('pg-panel', 'togglePGPanel', 'pg-wrapper'); });
      fila('ti-route', 'Rutas', txt('rutas-counter'), false, function () { panel('rutas-panel', 'toggleRutasPanel', 'rutas-wrapper'); });
      [['principal', 'ti-home', 'Principal'], ['historico', 'ti-archive', 'Histórico']].forEach(function (v) {
        var tab = document.getElementById('hist-tab-' + v[0]);
        if (!tab) return;
        fila(v[1], v[2], txt('hist-count-' + v[0]), tab.classList.contains('active'), function () { tab.click(); });
      });

      side.appendChild(el('h4', 'Naves y talleres'));
      Array.prototype.forEach.call(document.querySelectorAll('.nave-filter'), function (btn) {
        var m = (btn.getAttribute('onclick') || '').match(/setFilterNave\('([^']*)'/);
        if (!m) return;
        var lista = (typeof data !== 'undefined' && data && data.naves) || [];
        var primera = lista.find(function (n) { return n.nave === m[1]; });
        fila(m[1] === 'TAPICERIA' ? 'ti-armchair' : 'ti-building-factory', btn.textContent.trim(), null,
          btn.classList.contains('active'), function () { btn.click(); }, primera && primera.consola);
      });
    }

    var pendiente = false;
    new MutationObserver(function () {
      if (pendiente) return;
      pendiente = true;
      setTimeout(function () { pendiente = false; pintar(); }, 100);
    }).observe(app, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    pintar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
