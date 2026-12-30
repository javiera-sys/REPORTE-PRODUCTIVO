/* Tiempo de resolución y reincidencia. Solo lee `data`. */
(function () {
  var caja, nave = '', grupos = [];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function ms(v) { var n = Number(v); if (!n && v) n = Date.parse(v); return n || NaN; }
  function mediana(l) { if (!l.length) return null; var s = l.slice().sort(function (a, b) { return a - b; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function dias(n) { return n == null ? '—' : (Math.round(n * 10) / 10) + ' d'; }
  function registros() {
    var v = {}, s = [];
    ((typeof data !== 'undefined' && data.naves) || []).forEach(function (n) {
      (n.items || []).forEach(function (i) {
        if (v[i.id] || i.cancelado === true) return; v[i.id] = 1;
        var ini = ms(i.createdAt) || ms(i.fecha), fin = ms(i.completedAt), hecho = !!(i.proceso && i.proceso.planoTerminado);
        var t = hecho ? (fin - ini) / 864e5 : NaN;
        s.push({ nave: n.nave || 'Sin nave', mueble: n.consola || 'Sin nombre', clas: i.subType || 'Sin clasificación', tipo: i.type, titulo: i.title || '', fecha: i.fecha || '', ini: ini, fin: fin, hecho: hecho, t: t >= 0 ? t : null });
      });
    });
    return s;
  }
  function por(l, f) { var g = {}; l.forEach(function (r) { var k = f(r); (g[k] = g[k] || []).push(r); }); return g; }
  function card(t, c) { return '<div class="ep-card ep-scroll"><strong>' + t + '</strong>' + c + '</div>'; }
  function kpi(t, v, n) { return '<div class="ep-card"><small>' + t + '</small><b>' + v + '</b><small>' + n + '</small></div>'; }
  function barra(nom, val, max, texto) { return '<div class="ep-fila"><span>' + esc(nom) + '</span><b>' + texto + '</b><div class="ep-bar"><i style="width:' + (max ? val * 100 / max : 0) + '%;background:#0d9488"></i></div></div>'; }
  function comparar(l, f) {
    var g = por(l, f), x = Object.keys(g).map(function (k) { return { k: k, m: mediana(g[k].map(function (r) { return r.t; })), n: g[k].length }; }).sort(function (a, b) { return b.m - a.m; });
    var max = x.length ? x[0].m : 0;
    return x.map(function (o) { return barra(o.k, o.m, max, dias(o.m) + ' · ' + o.n + ' casos'); }).join('') || '<p>Sin datos.</p>';
  }
  function lista(l) {
    return '<ul>' + l.slice().sort(function (a, b) { return b.ini - a.ini; }).map(function (r) { return '<li>' + esc(r.fecha) + ' · ' + esc(r.titulo) + ' · ' + (r.hecho ? 'Terminado' : 'Pendiente') + '</li>'; }).join('') + '</ul>';
  }
  function pintar() {
    var T = registros(), l = T.filter(function (r) { return !nave || r.nave === nave; });
    var res = l.filter(function (r) { return r.t !== null; }), pend = l.filter(function (r) { return !r.hecho; }), ahora = Date.now();
    var problemas = l.filter(function (r) { return r.tipo !== 'mejora' && r.clas !== 'Sin clasificación'; });
    var g = por(problemas, function (r) { return r.mueble + ' · ' + r.clas; });
    grupos = Object.keys(g).filter(function (k) { return g[k].length > 1; }).map(function (k) { return { k: k, l: g[k] }; }).sort(function (a, b) { return b.l.length - a.l.length; });
    var repetidos = grupos.reduce(function (s, o) { return s + o.l.length - 1; }, 0);
    var prom = res.length ? res.reduce(function (s, r) { return s + r.t; }, 0) / res.length : null;
    var h = '<div class="ep-grid">' + kpi('Mediana de resolución', dias(mediana(res.map(function (r) { return r.t; }))), res.length + ' casos con ambas fechas') +
      kpi('Promedio de resolución', dias(prom), 'sensible a casos muy largos') + kpi('Pendientes', pend.length, 'sin terminar') +
      kpi('Reincidencia', problemas.length ? Math.round(repetidos * 100 / problemas.length) + '%' : '—', repetidos + ' de ' + problemas.length + ' errores y ajustes') + '</div>';
    var tramos = [['Menos de 1 día', 0, 1], ['1 a 3 días', 1, 3], ['3 a 7 días', 3, 7], ['7 a 30 días', 7, 30], ['Más de 30 días', 30, Infinity]].map(function (x) {
      return [x[0], res.filter(function (r) { return r.t >= x[1] && r.t < x[2]; }).length];
    });
    var tope = Math.max.apply(null, tramos.map(function (x) { return x[1]; }));
    h += card('¿Cuánto tardamos?', tramos.map(function (x) { return barra(x[0], x[1], tope, x[1]); }).join(''));
    h += card('Mediana por nave', comparar(res, function (r) { return r.nave; }));
    h += card('Mediana por clasificación', comparar(res, function (r) { return r.clas; }));
    h += card('Mediana por mes de término', comparar(res, function (r) { return new Date(r.fin).toISOString().slice(0, 7); }));
    h += card('Pendientes más antiguos', pend.filter(function (r) { return r.ini; }).sort(function (a, b) { return a.ini - b.ini; }).slice(0, 10).map(function (r) {
      return '<p><b>' + Math.floor((ahora - r.ini) / 864e5) + ' d</b> · ' + esc(r.mueble) + ' · ' + esc(r.titulo) + '</p>';
    }).join('') || '<p>No hay pendientes.</p>');
    h += card('Problemas que se repiten (' + grupos.length + ')', '<small>Mismo mueble y misma clasificación, 2 o más veces. Toca para ver los casos.</small>' +
      (grupos.map(function (o) { return '<details><summary>' + o.l.length + '× ' + esc(o.k) + '</summary>' + lista(o.l) + '</details>'; }).join('') || '<p>Sin repeticiones.</p>'));
    caja.querySelector('.tm-cuerpo').innerHTML = h;
  }
  function abrir() {
    if (caja) caja.remove();
    nave = '';
    var naves = Object.keys(por(registros(), function (r) { return r.nave; })).sort();
    caja = document.createElement('div'); caja.id = 'tiempos';
    caja.innerHTML = '<div class="ep-hoja"><div class="ep-top"><h3><i class="ti ti-calendar-event"></i> Tiempos y reincidencia</h3><button type="button" class="btn" title="Cerrar" data-cerrar><i class="ti ti-x"></i></button></div>' +
      '<div class="ep-filtros"><label>Nave<select><option value="">Todas</option>' + naves.map(function (n) { return '<option>' + esc(n) + '</option>'; }).join('') + '</select></label></div><div class="tm-cuerpo"></div></div>';
    caja.querySelector('select').onchange = function (e) { nave = e.target.value; pintar(); };
    caja.querySelector('[data-cerrar]').onclick = function () { caja.remove(); caja = null; };
    document.body.appendChild(caja); pintar();
  }
  var b = document.createElement('button'); b.id = 'tiempos-boton'; b.type = 'button'; b.hidden = true; b.onclick = abrir; document.body.appendChild(b);
})();
