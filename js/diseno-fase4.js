/* Diseño: muebles plegables con resumen de pendientes y menú agrupado. No cambia datos. */
(function () {
  var abiertas = new Set(), vistas = null, todas = false;
  function filtrando() {
    var q = document.getElementById('search-input'), a = document.querySelector('.status-filter.active');
    return !!(q && q.value.trim()) || !!(a && (a.getAttribute('onclick') || '').indexOf("'all'") < 0);
  }
  function resumen(id) {
    var n = ((typeof data !== 'undefined' && data.naves) || []).find(function (x) { return 'nave-' + x.id === id; });
    var p = ((n && n.items) || []).filter(function (i) { return i.cancelado !== true && !(i.proceso && i.proceso.planoTerminado); });
    if (!p.length) return { t: 'Sin pendientes', c: 'ok' };
    var min = Math.min.apply(null, p.map(function (i) { return Number(i.createdAt) || Date.parse(i.createdAt || i.fecha) || Date.now(); }));
    var d = Math.max(0, Math.floor((Date.now() - min) / 864e5));
    return { t: p.length + (p.length > 1 ? ' pendientes · ' : ' pendiente · ') + d + ' d', c: d > 7 ? 'rojo' : d > 3 ? 'ambar' : 'gris' };
  }
  function pintar() {
    var cards = document.querySelectorAll('.nave-card'), f = filtrando();
    cards.forEach(function (c) {
      var izq = c.querySelector('.nave-header-left');
      if (!izq) return;
      if (vistas && !vistas.has(c.id)) abiertas.add(c.id);   // un mueble nuevo nace abierto
      var b = izq.querySelector('.rp-plegar');
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; b.className = 'rp-plegar';
        b.innerHTML = '<i class="ti ti-chevron-down"></i>';
        var s = document.createElement('span'); s.className = 'rp-resumen';
        izq.insertBefore(b, izq.firstChild); izq.appendChild(s);
      }
      var abierta = f || todas || abiertas.has(c.id), r = resumen(c.id), s2 = izq.querySelector('.rp-resumen');
      c.classList.toggle('rp-plegada', !abierta);
      b.setAttribute('aria-expanded', abierta); b.title = abierta ? 'Plegar' : 'Ver detalle';
      if (s2.textContent !== r.t) s2.textContent = r.t;
      s2.className = 'rp-resumen rp-' + r.c;
    });
    if (cards.length) {
      if (!vistas) vistas = new Set();
      cards.forEach(function (c) { vistas.add(c.id); });
      var btn = document.getElementById('rp-todas');
      if (!btn) {
        btn = document.createElement('button'); btn.id = 'rp-todas'; btn.type = 'button'; btn.className = 'btn';
        btn.onclick = function () { todas = !todas; if (!todas) abiertas.clear(); pintar(); };
        cards[0].parentNode.insertBefore(btn, cards[0]);
      }
      var t = todas ? 'Plegar todos' : 'Abrir todos';
      if (btn.textContent !== t) btn.textContent = t;
    }
    document.querySelectorAll('.app img:not([alt])').forEach(function (i) { i.alt = 'Imagen del reporte'; });
  }
  document.addEventListener('click', function (e) {
    var cab = e.target.closest && e.target.closest('.nave-card .nave-header');
    if (!cab) return;
    var id = cab.parentNode.id;
    if (e.target.closest('.rp-plegar') || !e.target.closest('button,input,a,select')) {
      if (cab.parentNode.classList.contains('rp-plegada')) abiertas.add(id);
      else { abiertas.delete(id); if (todas) { todas = false; vistas.forEach(function (x) { if (x !== id) abiertas.add(x); }); } }
    } else abiertas.add(id);   // al usar un botón del encabezado, se abre
    setTimeout(pintar, 0);
  }, true);

  function menu() {
    var m = document.querySelector('.side-menu-body');
    if (!m) return;
    var grupos = [['Operación', /openAddNave|quickSaveGithub|triggerImport|openCalendario|openProcesosDiseno/], ['Reportes', /openDashboard|toggleExcelMenu|'pdf'|downloadOffline/], ['Administración', /./]];
    var cabezas = grupos.map(function (g, i) {
      var h = document.getElementById('rp-g' + i);
      if (!h) { h = document.createElement('h4'); h.id = 'rp-g' + i; h.className = 'rp-grupo'; h.textContent = g[0]; m.appendChild(h); }
      h.style.order = i * 10; return h;
    });
    var hay = [0, 0, 0];
    Array.prototype.forEach.call(m.children, function (el) {
      if (el.classList.contains('rp-grupo')) return;
      var b = el.matches('[onclick]') ? el : el.querySelector('[onclick]');
      var codigo = (b && b.getAttribute('onclick')) || '';
      var i = grupos.findIndex(function (g) { return g[1].test(codigo); });
      if (i < 0) i = 2;
      el.style.order = i * 10 + 1;
      if (el.getClientRects().length) hay[i] = 1;
    });
    if (m.getClientRects().length) cabezas.forEach(function (h, i) { h.hidden = !hay[i]; });
  }

  function iniciar() {
    var app = document.querySelector('.app'), espera;
    if (!app) return;
    function luego() { clearTimeout(espera); espera = setTimeout(pintar, 60); }
    new MutationObserver(luego).observe(app, { childList: true, subtree: true });
    app.addEventListener('input', luego); app.addEventListener('click', luego);
    document.addEventListener('click', function () { setTimeout(menu, 80); });
    pintar(); menu();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
