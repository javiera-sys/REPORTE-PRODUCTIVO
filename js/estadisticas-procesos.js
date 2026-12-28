/* Estadísticas de procesos. Solo lee `data`; X (false) = requiere modificación, ✓ (true) = no requiere. */
(function () {
  var P = [['habilitado', 'Habilitados', '#2563eb'], ['planos', 'Planos', '#7c3aed'], ['etiquetas', 'Etiquetas', '#0891b2']];
  var MES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  var F = { desde: '', hasta: '', mes: '', anio: '', q: '' }, caja = null, anterior = '';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function pct(n, t) { return t ? Math.round(n * 1000 / t) / 10 : 0; }
  function fechaDe(i) {
    if (/^\d{4}-\d{2}-\d{2}/.test(i.fecha || '')) return i.fecha.slice(0, 10);
    var d = new Date(Number(i.createdAt) || NaN);
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  }
  function registros() {
    var vistos = {}, sal = [];
    ((typeof data !== 'undefined' && data && data.naves) || []).forEach(function (n) {
      (n.items || []).forEach(function (i) {
        if (!i || !i.proceso || i.cancelado === true || vistos[i.id]) return;
        vistos[i.id] = 1;
        var mods = (n.models || []).map(function (m) { return typeof m === 'string' ? m : Object.values(m).join(' '); }).join(' ');
        sal.push({ f: fechaDe(i), txt: (i.title + ' ' + (n.consola || '') + ' ' + mods).toLowerCase(), x: P.map(function (p) { return i.proceso[p[0]] !== true; }) });
      });
    });
    return sal;
  }
  function filtrar(l) {
    var q = F.q.trim().toLowerCase();
    return l.filter(function (r) {
      return (!F.desde || (r.f && r.f >= F.desde)) && (!F.hasta || (r.f && r.f <= F.hasta)) &&
        (!F.anio || r.f.slice(0, 4) === F.anio) && (!F.mes || r.f.slice(5, 7) === F.mes) && (!q || r.txt.indexOf(q) > -1);
    });
  }
  function tarjeta(t, v, nota) { return '<div class="ep-card"><small>' + t + '</small><b>' + v + '</b><small>' + (nota || '') + '</small></div>'; }
  function barra(n, t, color) { return '<div class="ep-bar"><i style="width:' + pct(n, t) + '%;background:' + color + '"></i></div>'; }
  function fila(nombre, n, t, color) { return '<div class="ep-fila"><span>' + nombre + '</span><b>' + n + ' · ' + pct(n, t) + '%</b>' + barra(n, t, color) + '</div>'; }
  function extremos(c, max) {
    var v = (max ? Math.max : Math.min).apply(null, c);
    return P.filter(function (p, k) { return c[k] === v; }).map(function (p) { return p[1]; }).join(' y ');
  }
  function pintar() {
    var l = filtrar(registros()), t = l.length, cuerpo = caja.querySelector('#ep-cuerpo');
    var html = '';
    if (!t) html = '<div class="ep-card">Todavía no existen datos suficientes para estos filtros.</div>';
    else {
      var c = P.map(function (p, k) { return l.filter(function (r) { return r.x[k]; }).length; });
      var total = c[0] + c[1] + c[2], combos = {}, meses = {};
      l.forEach(function (r) {
        var key = r.x.map(Number).join('');
        combos[key] = (combos[key] || 0) + 1;
        if (!r.f) return;
        var m = meses[r.f.slice(0, 7)] || (meses[r.f.slice(0, 7)] = [0, 0, 0, 0]);
        m[0]++; r.x.forEach(function (v, k) { if (v) m[k + 1]++; });
      });
      var cero = combos['000'] || 0, tres = combos['111'] || 0, dos = (combos['110'] || 0) + (combos['101'] || 0) + (combos['011'] || 0);
      var hay = total > 0;
      html += '<div class="ep-grid">' + tarjeta('Cambios registrados', t) + P.map(function (p, k) { return tarjeta('Modificaciones de ' + p[1].toLowerCase(), c[k], pct(c[k], t) + '% de los cambios'); }).join('') +
        tarjeta('Mayor recurrencia', hay ? extremos(c, true) : 'Ninguno') + tarjeta('Sin ninguna modificación', pct(cero, t) + '%', cero + ' cambios') + '</div>';

      html += '<div class="ep-grid ep-tres">' + P.map(function (p, k) {
        var x = pct(c[k], t), nivel = x >= 50 ? 'Alta' : x >= 20 ? 'Media' : 'Baja';
        return '<div class="ep-card" style="border-top:4px solid ' + p[2] + '"><strong>' + p[1] + '</strong>' +
          '<div class="ep-dona" style="background:conic-gradient(#ea580c ' + x + '%,#16a34a 0)"><span>' + x + '%</span></div>' +
          '<div class="ep-x">✖ Requiere: ' + c[k] + ' (' + x + '%)</div><div class="ep-ok">✔ No requiere: ' + (t - c[k]) + ' (' + pct(t - c[k], t) + '%)</div>' +
          '<small>Recurrencia ' + nivel + '</small></div>';
      }).join('') + '</div>';

      var orden = [0, 1, 2].sort(function (a, b) { return c[b] - c[a]; });
      html += '<div class="ep-card"><strong>Ranking y comparación</strong>' + orden.map(function (k, pos) { return fila((pos + 1) + '. ' + P[k][1], c[k], t, P[k][2]); }).join('') + '</div>';
      html += '<div class="ep-card"><strong>Patrones</strong><p>Se modifica más: <b>' + (hay ? extremos(c, true) : 'ninguno') + '</b><br>Se modifica menos: <b>' + extremos(c, false) +
        '</b><br>Dos procesos a la vez: <b>' + dos + ' (' + pct(dos, t) + '%)</b><br>Los tres a la vez: <b>' + tres + ' (' + pct(tres, t) + '%)</b><br>Ninguno: <b>' + cero + ' (' + pct(cero, t) + '%)</b></p></div>';
      html += '<div class="ep-card"><strong>Combinaciones</strong>' + [['100', 'Solo habilitados'], ['010', 'Solo planos'], ['001', 'Solo etiquetas'], ['110', 'Habilitados + planos'], ['101', 'Habilitados + etiquetas'], ['011', 'Planos + etiquetas'], ['111', 'Los tres procesos'], ['000', 'Ninguno']]
        .map(function (o) { return fila(o[1], combos[o[0]] || 0, t, o[0] === '000' ? '#16a34a' : '#ea580c'); }).join('') + '</div>';
      html += '<div class="ep-card ep-scroll"><strong>Por mes (% que requiere modificación)</strong><table><tr><th>Mes</th><th>Cambios</th><th>Habil.</th><th>Planos</th><th>Etiq.</th></tr>' +
        Object.keys(meses).sort().reverse().map(function (k) {
          var m = meses[k];
          return '<tr><td>' + MES[+k.slice(5) - 1] + ' ' + k.slice(0, 4) + '</td><td>' + m[0] + '</td>' + [1, 2, 3].map(function (j) { return '<td>' + pct(m[j], m[0]) + '%</td>'; }).join('') + '</tr>';
        }).join('') + '</table></div>';
    }
    if (html !== anterior) { anterior = html; cuerpo.innerHTML = html; }
  }
  function abrir() {
    if (caja) caja.remove();
    anterior = ''; F = { desde: '', hasta: '', mes: '', anio: '', q: '' };
    var anios = registros().map(function (r) { return r.f.slice(0, 4); }).filter(function (a, i, l) { return a && l.indexOf(a) === i; }).sort();
    caja = document.createElement('div'); caja.id = 'ep'; caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-label', 'Estadísticas de procesos');
    caja.innerHTML = '<div class="ep-hoja"><div class="ep-top"><h3><i class="ti ti-chart-bar"></i> Estadísticas de procesos</h3><button type="button" class="btn" title="Cerrar"><i class="ti ti-x"></i></button></div>' +
      '<div class="ep-filtros"><label>Desde<input type="date" data-f="desde"></label><label>Hasta<input type="date" data-f="hasta"></label>' +
      '<label>Mes<select data-f="mes"><option value="">Todos</option>' + MES.map(function (m, i) { return '<option value="' + ('0' + (i + 1)).slice(-2) + '">' + m + '</option>'; }).join('') + '</select></label>' +
      '<label>Año<select data-f="anio"><option value="">Todos</option>' + anios.map(function (a) { return '<option>' + esc(a) + '</option>'; }).join('') + '</select></label>' +
      '<label>Modelo o cambio<input type="search" data-f="q"></label></div><div id="ep-cuerpo"></div></div>';
    caja.querySelector('button').onclick = function () { caja.remove(); caja = null; };
    caja.addEventListener('input', function (e) { var k = e.target.getAttribute('data-f'); if (k) { F[k] = e.target.value; pintar(); } });
    document.body.appendChild(caja); pintar();
  }
  function iniciar() {
    var menu = document.querySelector('.side-menu-body'), app = document.querySelector('.app');
    if (menu && !document.getElementById('ep-boton')) {
      var b = document.createElement('button'); b.id = 'ep-boton'; b.type = 'button'; b.className = 'btn';
      b.innerHTML = '<i class="ti ti-chart-donut-2"></i> Estadísticas de procesos'; b.onclick = abrir; menu.appendChild(b);
    }
    var espera;
    if (app) new MutationObserver(function () { clearTimeout(espera); espera = setTimeout(function () { if (caja) pintar(); }, 200); }).observe(app, { subtree: true, childList: true, characterData: true, attributes: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
