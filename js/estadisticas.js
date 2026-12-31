/* ============================================================
   DASHBOARD DE ESTADÍSTICAS — UNA SOLA FUENTE DE DATOS
   (js/estadisticas.js)

   Reemplaza SOLO estas funciones del módulo Estadísticas:
     renderDashboard · renderDashList · clearDashFilter ·
     updateFilterBadges · generateStatsPDF

   PROBLEMAS DEL CÁLCULO ANTERIOR (corregidos aquí)
   1) "Impacto por Área" sumaba 3 marcas por reporte (Planos,
      Habilitado, Etiquetas) y se mezclaba con el conteo de reportes
      sin explicarlo. Ahora se llama "afectaciones" y su total es
      siempre 3 × reportes.
   2) "Tipo de Reporte" solo contaba error/ajuste/mejora: los reportes
      de categorías nuevas o sin tipo desaparecían y el total no
      cuadraba con "Clasificación". Ahora cada reporte cae en UN solo
      grupo y la suma siempre es el total.
   3) El filtro de "Sin clasificar" nunca encontraba registros
      (comparaba contra un texto vacío).
   4) "Modelos relacionados" repetía los mismos modelos una vez por
      cada reporte del bloque. Ahora se agrupa por bloque (mueble) y
      cada modelo aparece una sola vez.
   5) El PDF recalculaba sus propios totales con TODOS los registros
      (ignorando filtros) y marcaba "TERMINADO" con otro criterio.
      Ahora usa exactamente la misma información que la pantalla.
   6) Las conclusiones redondeaban distinto que los gráficos.

   CRITERIOS (todo sale de calcularEstadisticas):
   - Población = todos los cambios de data.naves (incluye los del
     HISTÓRICO, sin duplicar). Opción "Incluir cancelados" (activa por
     defecto, igual que antes).
   - Estado: CANCELADO · TERMINADO (plano terminado y validado, igual
     que el Marcador) · POR REVISAR (plano terminado sin validar) ·
     PENDIENTE. La suma de los cuatro es el total de reportes.
   - Afectaciones: cada reporte marca 3 áreas (Planos, Habilitado,
     Etiquetas) como atendida (✔) o pendiente (✖). Total = 3 × reportes.
   - Afectaciones a modelos = por cada reporte, los modelos DISTINTOS de
     su bloque. "Modelos únicos" cuenta cada código una sola vez.
   - Porcentajes: n / total del mismo grupo, con 1 decimal.
   No se modifica ningún registro ni se guarda nada.
   ============================================================ */
(function () {
  'use strict';

  var dashStats = null;
  var incluirCancelados = false;

  var AREAS = [
    { key: 'planos', label: 'Planos', ok: '#34d399', no: '#f87171' },
    { key: 'habilitado', label: 'Habilitado', ok: '#10b981', no: '#ef4444' },
    { key: 'etiquetas', label: 'Etiquetas', ok: '#059669', no: '#dc2626' }
  ];
  var TIPOS_BASE = [
    { key: 'error', label: 'Errores', color: '#ef4444', tonos: ['#dc2626', '#f87171', '#fca5a5', '#b91c1c'] },
    { key: 'ajuste', label: 'Ajustes', color: '#f59e0b', tonos: ['#d97706', '#fbbf24', '#fcd34d', '#b45309'] },
    { key: 'mejora', label: 'Mejoras', color: '#8b5cf6', tonos: ['#7c3aed', '#a78bfa', '#c4b5fd', '#6d28d9'] }
  ];
  var COLOR_APROV = '#14b8a6';
  var COLOR_SIN = '#94a3b8';
  var COLOR_OTROS = ['#0ea5e9', '#ec4899', '#84cc16', '#f97316', '#6366f1', '#06b6d4', '#d946ef', '#10b981'];

  /* ---------- utilidades ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pct(n, total) { return total > 0 ? (n / total * 100).toFixed(1) + '%' : '0.0%'; }
  function suma(arr, f) { return arr.reduce(function (a, x) { return a + (f ? f(x) : x); }, 0); }
  function capitalizar(s) {
    var t = String(s).toLocaleLowerCase('es');
    return t.charAt(0).toLocaleUpperCase('es') + t.slice(1);
  }
  function claveClasif(it) {
    var s = it.subType == null ? '' : String(it.subType).replace(/\s+/g, ' ').trim();
    return s ? s.toLocaleUpperCase('es') : '__SIN__';
  }
  function etiquetaClasif(k) { return k === '__SIN__' ? 'Sin clasificar' : capitalizar(k); }
  function estadoDe(it) {
    if (it.cancelado) return 'cancelado';
    if (it.proceso && it.proceso.planoTerminado && it.validadoPorAdmin) return 'terminado';
    if (it.proceso && it.proceso.planoTerminado) return 'porRevisar';
    return 'pendiente';
  }
  function catalogo() {
    try { return (window.rpiCatalogos && window.rpiCatalogos.todasLasCategorias) ? window.rpiCatalogos.todasLasCategorias() : []; } catch (e) { return []; }
  }
  function etiquetaTipo(k) {
    for (var i = 0; i < TIPOS_BASE.length; i++) if (TIPOS_BASE[i].key === k) return TIPOS_BASE[i].label;
    if (k === '__sin__') return 'Sin tipo';
    var c = catalogo().filter(function (x) { return x.id === k; })[0];
    return c ? c.nombre : String(k);
  }
  var otrosColor = {};
  function colorTipo(k) {
    for (var i = 0; i < TIPOS_BASE.length; i++) if (TIPOS_BASE[i].key === k) return TIPOS_BASE[i].color;
    if (k === '__sin__') return COLOR_SIN;
    var c = catalogo().filter(function (x) { return x.id === k; })[0];
    if (c && /^#[0-9a-fA-F]{6}$/.test(c.color || '')) return c.color;
    if (!otrosColor[k]) otrosColor[k] = COLOR_OTROS[Object.keys(otrosColor).length % COLOR_OTROS.length];
    return otrosColor[k];
  }

  /* ============================================================
     ÚNICA FUENTE DE DATOS
     ============================================================ */
  function calcularEstadisticas() {
    var f = dashFilters || {};
    var pob = [];
    var base = 0;

    ((typeof data !== 'undefined' && data && data.naves) || []).forEach(function (nave) {
      (nave.items || []).forEach(function (item) {
        if (!item) return;
        if (!incluirCancelados && item.cancelado) return;
        base++;
        var proc = item.proceso || {};
        var reg = {
          nave: nave, item: item,
          t: item.type ? String(item.type) : '__sin__',
          ck: claveClasif(item),
          flags: { planos: !!proc.planos, habilitado: !!proc.habilitado, etiquetas: !!proc.etiquetas },
          estado: estadoDe(item)
        };
        if (f.tipo && f.tipo !== reg.t) return;
        if (f.clasificacion && f.clasificacion !== reg.ck) return;
        if (f.impacto) {
          var p = String(f.impacto).split('|');
          if (reg.flags[p[0]] !== (p[1] === 'ok')) return;
        }
        pob.push(reg);
      });
    });

    var total = pob.length;
    var st = { total: total, totalSinFiltros: base, fecha: new Date(), incluirCancelados: incluirCancelados, filtros: { tipo: f.tipo || null, clasificacion: f.clasificacion || null, impacto: f.impacto || null } };

    // Tipos (cada reporte en un único grupo)
    var ordenT = TIPOS_BASE.map(function (t) { return t.key; });
    pob.forEach(function (r) { if (ordenT.indexOf(r.t) < 0) ordenT.push(r.t); });
    var cT = {};
    pob.forEach(function (r) { cT[r.t] = (cT[r.t] || 0) + 1; });
    st.tipos = ordenT.map(function (k) { var n = cT[k] || 0; return { key: k, label: etiquetaTipo(k), color: colorTipo(k), n: n, pct: pct(n, total) }; });

    // Clasificaciones (mayor a menor)
    var cC = {}, tC = {};
    pob.forEach(function (r) {
      cC[r.ck] = (cC[r.ck] || 0) + 1;
      tC[r.ck] = tC[r.ck] || {};
      tC[r.ck][r.t] = (tC[r.ck][r.t] || 0) + 1;
    });
    var cl = Object.keys(cC).map(function (k) {
      var tipoPadre = Object.keys(tC[k]).sort(function (a, b) { return tC[k][b] - tC[k][a]; })[0];
      return { key: k, label: etiquetaClasif(k), n: cC[k], pct: pct(cC[k], total), tipo: tipoPadre };
    });
    cl.sort(function (a, b) { return (b.n - a.n) || a.label.localeCompare(b.label, 'es'); });
    var usados = {};
    cl.forEach(function (c) {
      if (c.key === '__SIN__') { c.color = COLOR_SIN; return; }
      if (/APROVECHAMIENTO/.test(c.key)) { c.color = COLOR_APROV; return; }
      var base0 = TIPOS_BASE.filter(function (t) { return t.key === c.tipo; })[0];
      var idx = usados[c.tipo] || 0; usados[c.tipo] = idx + 1;
      c.color = base0 ? base0.tonos[idx % base0.tonos.length] : colorTipo(c.tipo);
    });
    st.clasif = cl;

    // Estados
    st.estados = { terminado: 0, porRevisar: 0, pendiente: 0, cancelado: 0 };
    pob.forEach(function (r) { st.estados[r.estado]++; });

    // Áreas / afectaciones (3 marcas por reporte)
    st.areas = AREAS.map(function (a) {
      var ok = 0, no = 0;
      pob.forEach(function (r) { if (r.flags[a.key]) ok++; else no++; });
      return { key: a.key, label: a.label, ok: ok, no: no };
    });
    st.totalAfect = total * AREAS.length;
    st.impacto = [];
    AREAS.forEach(function (a, i) {
      var ar = st.areas[i];
      st.impacto.push({ key: a.key + '|ok', area: a.label, estado: 'Atendido ✔', n: ar.ok, pct: pct(ar.ok, st.totalAfect), color: a.ok });
      st.impacto.push({ key: a.key + '|no', area: a.label, estado: 'Pendiente ✖', n: ar.no, pct: pct(ar.no, st.totalAfect), color: a.no });
    });

    // Modelos: agrupados por bloque (mueble), sin duplicar
    var grupos = [], mapa = {};
    pob.forEach(function (r) {
      var id = r.nave.id || ('n' + grupos.length);
      if (!mapa[id]) {
        var vistos = {}, modelos = [];
        (r.nave.models || []).forEach(function (m) {
          var nombre = m && m.name ? String(m.name).trim() : '';
          if (nombre && !vistos[nombre]) { vistos[nombre] = true; modelos.push(nombre); }
        });
        mapa[id] = { nave: r.nave, modelos: modelos, regs: [] };
        grupos.push(mapa[id]);
      }
      mapa[id].regs.push(r);
    });
    st.grupos = grupos;
    var unicos = {};
    st.afectModelos = 0; st.sinModelo = 0;
    grupos.forEach(function (g) {
      g.modelos.forEach(function (m) { unicos[m] = true; });
      st.afectModelos += g.modelos.length * g.regs.length;
      if (!g.modelos.length) st.sinModelo += g.regs.length;
    });
    st.modelosUnicos = Object.keys(unicos).length;

    st.colorClasif = {};
    cl.forEach(function (c) { st.colorClasif[c.key] = c.color; });
    st.problemas = validar(st);
    st.conclusionesHtml = conclusiones(st);
    return st;
  }

  function validar(st) {
    var p = [];
    var sT = suma(st.tipos, function (x) { return x.n; });
    var sC = suma(st.clasif, function (x) { return x.n; });
    var sE = suma([st.estados.terminado, st.estados.porRevisar, st.estados.pendiente, st.estados.cancelado]);
    var sI = suma(st.impacto, function (x) { return x.n; });
    if (sT !== st.total) p.push('La suma por tipo (' + sT + ') no coincide con el total (' + st.total + ').');
    if (sC !== st.total) p.push('La suma por clasificación (' + sC + ') no coincide con el total (' + st.total + ').');
    if (sE !== st.total) p.push('La suma por estado (' + sE + ') no coincide con el total (' + st.total + ').');
    if (sI !== st.totalAfect) p.push('La suma de afectaciones (' + sI + ') no coincide con 3 × reportes (' + st.totalAfect + ').');
    return p;
  }

  function maximos(arr) {
    var m = 0;
    arr.forEach(function (x) { if (x.n > m) m = x.n; });
    return m > 0 ? arr.filter(function (x) { return x.n === m; }) : [];
  }
  function unir(arr) { return arr.length <= 1 ? (arr[0] || '') : arr.slice(0, -1).join(', ') + ' y ' + arr[arr.length - 1]; }

  function conclusiones(st) {
    var out = [], t = st.total;
    if (t === 0) return 'No hay registros para generar un análisis con los filtros actuales.';

    var mt = maximos(st.tipos);
    if (mt.length === 1) out.push('📌 <b>Tendencia principal:</b> el tipo de reporte predominante es <b>' + esc(mt[0].label) + '</b>, con ' + mt[0].n + ' de ' + t + ' reportes (' + mt[0].pct + ').');
    else if (mt.length > 1) out.push('📌 <b>Tendencia principal:</b> hay empate entre <b>' + esc(unir(mt.map(function (x) { return x.label; }))) + '</b>, con ' + mt[0].n + ' reportes cada uno (' + mt[0].pct + ' c/u, de ' + t + ' reportes).');

    var mc = maximos(st.clasif);
    if (mc.length === 1) out.push('📊 <b>Clasificación más frecuente:</b> <b>' + esc(mc[0].label) + '</b>, con ' + mc[0].n + ' de ' + t + ' reportes (' + mc[0].pct + ').');
    else if (mc.length > 1) out.push('📊 <b>Clasificación más frecuente:</b> empatan <b>' + esc(unir(mc.map(function (x) { return x.label; }))) + '</b>, con ' + mc[0].n + ' reportes cada una (' + mc[0].pct + ' c/u).');

    var pend = st.areas.map(function (a) { return { label: a.label, n: a.no }; });
    var ma = maximos(pend);
    if (ma.length) {
      out.push('⚠️ <b>Área más impactada:</b> <b>' + esc(unir(ma.map(function (x) { return x.label; }))) + '</b> ' + (ma.length > 1 ? 'concentran' : 'concentra') + ' ' + ma[0].n + ' afectaciones pendientes (✖)' + (ma.length > 1 ? ' cada una' : '') + ', ' + pct(ma[0].n, st.totalAfect) + ' de las ' + st.totalAfect + ' afectaciones (' + t + ' reportes × 3 áreas).');
    } else {
      out.push('✅ <b>Área más impactada:</b> no hay afectaciones pendientes (✖) en Planos, Habilitado ni Etiquetas.');
    }

    out.push('🧮 <b>Distribución general:</b> ' + st.tipos.filter(function (x) { return x.n > 0 || TIPOS_BASE.some(function (b) { return b.key === x.key; }); })
      .map(function (x) { return esc(x.label) + ' ' + x.pct + ' (' + x.n + ')'; }).join(' · ') + ' — total ' + t + ' reportes.');

    var obs = [];
    var sc = st.clasif.filter(function (c) { return c.key === '__SIN__'; })[0];
    if (sc && sc.n > 0) obs.push(sc.n + ' reporte' + (sc.n === 1 ? '' : 's') + ' sin clasificar (' + sc.pct + ').');
    var st0 = st.tipos.filter(function (x) { return x.key === '__sin__'; })[0];
    if (st0 && st0.n > 0) obs.push(st0.n + ' reporte' + (st0.n === 1 ? '' : 's') + ' sin tipo asignado.');
    if (st.sinModelo > 0) obs.push(st.sinModelo + ' reporte' + (st.sinModelo === 1 ? '' : 's') + ' sin modelos relacionados.');
    obs.push('Estado: ' + st.estados.terminado + ' terminados, ' + st.estados.porRevisar + ' por revisar, ' + st.estados.pendiente + ' pendientes y ' + st.estados.cancelado + ' cancelados' + (st.incluirCancelados ? ' (los cancelados están incluidos en el total).' : ' (los cancelados están excluidos del análisis).'));
    obs.push(t + ' reportes afectan ' + st.afectModelos + ' modelos en total (' + st.modelosUnicos + ' modelos distintos).');
    if (st.problemas.length) obs.push('🚨 Inconsistencia estadística detectada: ' + esc(st.problemas.join(' ')));
    else obs.push('Validación: los totales de todos los gráficos coinciden con ' + t + ' reportes.');
    out.push('🔎 <b>Observaciones:</b><br>• ' + obs.join('<br>• '));
    return out.join('<br><br>');
  }

  /* ============================================================
     DOM auxiliar y estilos
     ============================================================ */
  function estilos() {
    if (document.getElementById('rpi-stats-style')) return;
    var s = document.createElement('style');
    s.id = 'rpi-stats-style';
    s.textContent = [
      '#dash-kpis{display:flex;flex-direction:column;gap:10px;flex-shrink:0}',
      '.dk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}',
      '.dk-card{background:#fff;border:1px solid var(--color-border-tertiary);border-radius:12px;padding:10px 12px;box-shadow:var(--shadow-sm);min-width:0}',
      '.dk-card b{display:block;font-size:22px;font-weight:800;line-height:1.1;color:var(--navy,#0f6e8c)}',
      '.dk-card small{display:block;font-size:11px;font-weight:600;color:#64748b;margin-top:3px;text-transform:uppercase;letter-spacing:.02em}',
      '.dk-card em{font-style:normal;font-size:11px;color:#64748b}',
      '.dk-card.dk-main{border-color:var(--accent,#0d9488)}',
      '.dk-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;font-size:12px;color:#475569}',
      '.dk-bar label{display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-weight:600}',
      '.dk-bar .dk-limpiar{background:#ccfbf1;color:#0f766e;border:none;border-radius:8px;padding:3px 10px;font-weight:700;cursor:pointer;font-size:12px}',
      '.dk-nota{color:#64748b;font-size:11.5px}',
      '.dl-wrap{margin-top:10px;display:flex;flex-direction:column;gap:4px}',
      '.dl-row{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:8px;font-size:12px;color:#334155;cursor:pointer;min-width:0}',
      '.dl-row:hover{background:#f1f5f9}',
      '.dl-row.sel{background:#ccfbf1}',
      '.dl-dot{width:11px;height:11px;border-radius:3px;flex-shrink:0}',
      '.dl-name{flex:1;min-width:0;overflow-wrap:anywhere}',
      '.dl-num{font-weight:800;color:#0f172a}',
      '.dl-pct{color:#64748b;min-width:48px;text-align:right}',
      '.dl-cero{opacity:.55}',
      '.dl-inline{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px;font-size:11.5px;color:#475569}',
      '.dl-inline span{display:inline-flex;align-items:center;gap:5px}',
      '#dash-list{max-height:560px}',
      '.dsl-resumen{grid-column:1/-1;font-size:12px;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px}',
      '.dsl-card{background:#fff;border:1px solid var(--color-border-tertiary);border-radius:10px;padding:10px 12px;cursor:pointer;transition:border-color .2s,box-shadow .2s;min-width:0}',
      '.dsl-card:hover{border-color:var(--accent,#0d9488);box-shadow:var(--shadow-sm)}',
      '.dsl-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}',
      '.dsl-t{font-weight:800;font-size:13px;color:var(--navy,#0f6e8c);flex:1;min-width:160px;overflow-wrap:anywhere}',
      '.dsl-tag{font-size:10px;font-weight:700;padding:3px 8px;border-radius:6px;background:#e0f2fe;color:#075985;white-space:nowrap}',
      '.dsl-tag.n{background:#f1f5f9;color:#475569}',
      '.dsl-models{display:flex;flex-wrap:wrap;gap:4px;margin-top:7px}',
      '.dsl-chip{font-size:11px;font-weight:600;padding:2px 7px;border-radius:6px;background:#f1f5f9;color:#334155;border:1px solid #e2e8f0;white-space:nowrap}',
      '.dsl-models details{display:contents}',
      '.dsl-models summary{font-size:11px;font-weight:700;color:var(--accent,#0d9488);cursor:pointer;padding:2px 4px;list-style:none}',
      '.dsl-items{display:flex;flex-direction:column;gap:4px;margin-top:8px;padding-top:8px;border-top:1px dashed #e2e8f0}',
      '.dsl-it{display:flex;align-items:flex-start;gap:8px;font-size:12px;color:#334155;min-width:0}',
      '.dsl-badge{display:inline-flex;align-items:center;gap:5px;font-size:10px;font-weight:700;padding:3px 8px;border-radius:6px;white-space:nowrap;flex-shrink:0;color:#1e293b}',
      '.dsl-badge i{width:8px;height:8px;border-radius:50%;display:inline-block}',
      '.dsl-ittl{flex:1;min-width:0;overflow-wrap:anywhere}',
      '.dsl-est{font-size:10px;font-weight:700;color:#64748b;white-space:nowrap}',
      '@media (max-width:640px){.dk-grid{grid-template-columns:repeat(2,1fr)}.dk-card b{font-size:19px}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function prepararDom() {
    estilos();
    var cont = document.querySelector('#modal-dashboard .dash-content');
    var charts = document.querySelector('#modal-dashboard .charts-section');
    if (cont && charts && !document.getElementById('dash-kpis')) {
      var k = document.createElement('div');
      k.id = 'dash-kpis';
      cont.insertBefore(k, charts);
    }
    var ci = document.getElementById('chart-impacto');
    if (ci && !document.getElementById('dash-impacto-leyenda')) {
      var l = document.createElement('div'); l.id = 'dash-impacto-leyenda'; l.className = 'dl-wrap';
      ci.parentNode.insertBefore(l, ci.nextSibling);
    }
    var cc = document.getElementById('chart-clasificacion');
    if (cc && !document.getElementById('dash-clasif-leyenda')) {
      var l2 = document.createElement('div'); l2.id = 'dash-clasif-leyenda'; l2.className = 'dl-inline';
      cc.parentNode.insertBefore(l2, cc.nextSibling);
    }
  }

  /* ---------- Resumen (tarjetas) ---------- */
  function pintarKpis(st) {
    var k = document.getElementById('dash-kpis'); if (!k) return;
    var e = st.estados, t = st.total;
    function card(num, lbl, extra, main) {
      return '<div class="dk-card' + (main ? ' dk-main' : '') + '"><b>' + num + '</b><small>' + lbl + '</small>' + (extra ? '<em>' + extra + '</em>' : '') + '</div>';
    }
    var hayFiltro = st.filtros.tipo || st.filtros.clasificacion || st.filtros.impacto;
    k.innerHTML =
      '<div class="dk-grid">' +
      card(t, 'Total de reportes', hayFiltro ? 'de ' + st.totalSinFiltros + ' sin filtros' : '', true) +
      card(st.modelosUnicos, 'Modelos únicos', 'sin repetir códigos') +
      card(st.afectModelos, 'Afectaciones a modelos', 'reporte × modelos') +
      card(e.terminado, 'Terminados', pct(e.terminado, t)) +
      card(e.porRevisar, 'Por revisar', pct(e.porRevisar, t)) +
      card(e.pendiente, 'Pendientes', pct(e.pendiente, t)) +
      card(e.cancelado, 'Cancelados', pct(e.cancelado, t)) +
      '</div>' +
      '<div class="dk-bar"><label><input type="checkbox" id="dk-cancel"' + (incluirCancelados ? ' checked' : '') + '> Incluir cancelados</label>' +
      (hayFiltro ? '<button type="button" class="dk-limpiar" id="dk-limpiar">Quitar filtros ×</button>' : '<span class="dk-nota">Toca una barra, categoría o área para filtrar todo el tablero.</span>') +
      '</div>' +
      '<div class="dk-nota">Terminado = plano terminado y validado · Por revisar = plano terminado sin validar. Cada reporte cuenta 3 afectaciones (Planos, Habilitado, Etiquetas).</div>';
    var cb = document.getElementById('dk-cancel');
    if (cb) cb.onchange = function () { incluirCancelados = this.checked; renderDashboard(); };
    var lim = document.getElementById('dk-limpiar');
    if (lim) lim.onclick = function () { dashFilters.tipo = null; dashFilters.clasificacion = null; dashFilters.impacto = null; renderDashboard(); };
  }

  /* ---------- Gráficos ---------- */
  function asegurarCharts(e1, e2, e3) {
    if (chartTipo && !chartTipo.__rpiStats) { try { chartTipo.dispose(); } catch (e) { } chartTipo = null; }
    if (chartClasif && !chartClasif.__rpiStats) { try { chartClasif.dispose(); } catch (e) { } chartClasif = null; }
    if (chartImpacto && !chartImpacto.__rpiStats) { try { chartImpacto.dispose(); } catch (e) { } chartImpacto = null; }
    if (!chartTipo) {
      chartTipo = echarts.init(e1); chartTipo.__rpiStats = true;
      chartTipo.on('click', function (p) {
        var t = dashStats && dashStats.tipos[p.dataIndex]; if (!t) return;
        dashFilters.tipo = dashFilters.tipo === t.key ? null : t.key;
        dashFilters.clasificacion = null;
        renderDashboard();
      });
    }
    if (!chartClasif) {
      chartClasif = echarts.init(e3); chartClasif.__rpiStats = true;
      chartClasif.on('click', function (p) {
        var c = dashStats && dashStats.clasif[p.dataIndex]; if (!c) return;
        dashFilters.clasificacion = dashFilters.clasificacion === c.key ? null : c.key;
        renderDashboard();
      });
    }
    if (!chartImpacto) {
      chartImpacto = echarts.init(e2); chartImpacto.__rpiStats = true;
      chartImpacto.on('click', function (p) {
        var i = dashStats && dashStats.impacto[p.dataIndex]; if (!i) return;
        dashFilters.impacto = dashFilters.impacto === i.key ? null : i.key;
        renderDashboard();
      });
    }
  }

  function pintarTipo(st) {
    var t = st.total;
    chartTipo.setOption({
      animationDuration: 500,
      tooltip: { trigger: 'item', formatter: function (p) { var x = st.tipos[p.dataIndex]; return '<b>' + esc(x.label) + '</b><br>' + x.n + ' reportes (' + x.pct + ' de ' + t + ')'; } },
      grid: { left: 10, right: 10, top: 44, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: st.tipos.map(function (x) { return x.label; }), axisTick: { show: false }, axisLine: { lineStyle: { color: '#cbd5e1' } }, axisLabel: { interval: 0, fontWeight: 700, color: '#334155', fontSize: 12 } },
      yAxis: { type: 'value', min: 0, minInterval: 1, max: function (v) { return Math.max(1, Math.ceil(v.max * 1.15)); }, splitLine: { lineStyle: { color: '#e2e8f0', type: 'dashed' } }, axisLabel: { color: '#64748b' } },
      series: [{
        type: 'bar', barMaxWidth: 70,
        data: st.tipos.map(function (x) { return { value: x.n, itemStyle: { color: x.color, borderRadius: [8, 8, 0, 0] } }; }),
        label: { show: true, position: 'top', formatter: function (p) { var x = st.tipos[p.dataIndex]; return '{v|' + x.n + '}\n{p|' + x.pct + '}'; }, rich: { v: { fontSize: 15, fontWeight: 800, color: '#0f172a', align: 'center', lineHeight: 18 }, p: { fontSize: 11, color: '#64748b', align: 'center', lineHeight: 14 } } },
        emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(15,23,42,.25)' } }
      }]
    }, true);
    chartTipo.resize();
  }

  function pintarImpacto(st) {
    chartImpacto.setOption({
      animationDuration: 500,
      tooltip: { trigger: 'item', formatter: function (p) { var x = st.impacto[p.dataIndex]; return '<b>' + esc(x.area) + ' · ' + esc(x.estado) + '</b><br>' + x.n + ' afectaciones (' + x.pct + ' de ' + st.totalAfect + ')'; } },
      graphic: {
        type: 'group', left: 'center', top: 'middle',
        children: [
          { type: 'text', style: { text: String(st.totalAfect), x: 0, y: -10, textAlign: 'center', textVerticalAlign: 'middle', fontSize: 28, fontWeight: 800, fill: '#0f172a' } },
          { type: 'text', style: { text: 'afectaciones', x: 0, y: 14, textAlign: 'center', textVerticalAlign: 'middle', fontSize: 12, fill: '#64748b' } }
        ]
      },
      series: [{
        type: 'pie', radius: ['52%', '78%'], center: ['50%', '50%'], avoidLabelOverlap: true,
        itemStyle: { borderRadius: 5, borderColor: '#fff', borderWidth: 2 },
        label: { show: false }, labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 5 },
        data: st.impacto.map(function (x) { return { value: x.n, name: x.area + ' · ' + x.estado, itemStyle: { color: x.color } }; })
      }]
    }, true);
    chartImpacto.resize();

    var l = document.getElementById('dash-impacto-leyenda');
    if (l) {
      l.innerHTML = st.impacto.map(function (x, i) {
        return '<div class="dl-row' + (dashFilters.impacto === x.key ? ' sel' : '') + (x.n === 0 ? ' dl-cero' : '') + '" data-i="' + i + '"><span class="dl-dot" style="background:' + x.color + '"></span><span class="dl-name">' + esc(x.area) + ' · ' + esc(x.estado) + '</span><span class="dl-num">' + x.n + '</span><span class="dl-pct">' + x.pct + '</span></div>';
      }).join('') + '<div class="dk-nota" style="margin-top:4px">Porcentaje sobre el total de ' + st.totalAfect + ' afectaciones.</div>';
      Array.prototype.forEach.call(l.querySelectorAll('.dl-row'), function (row) {
        row.onclick = function () {
          var x = st.impacto[parseInt(this.getAttribute('data-i'), 10)]; if (!x) return;
          dashFilters.impacto = dashFilters.impacto === x.key ? null : x.key;
          renderDashboard();
        };
      });
    }
  }

  function pintarClasif(st, el) {
    var n = st.clasif.length;
    var h = Math.max(250, n * 40 + 40);
    el.style.height = h + 'px';
    var ancho = el.clientWidth || 600;
    var wEtiqueta = Math.max(90, Math.min(210, Math.floor(ancho * 0.4)));
    chartClasif.resize();
    chartClasif.setOption({
      animationDuration: 500,
      tooltip: { trigger: 'item', formatter: function (p) { var x = st.clasif[p.dataIndex]; return '<b>' + esc(x.label) + '</b><br>' + x.n + ' reportes (' + x.pct + ' de ' + st.total + ')'; } },
      grid: { left: 6, right: 86, top: 8, bottom: 8, containLabel: true },
      xAxis: { type: 'value', min: 0, minInterval: 1, max: function (v) { return Math.max(1, Math.ceil(v.max * 1.1)); }, splitLine: { lineStyle: { color: '#e2e8f0', type: 'dashed' } }, axisLabel: { color: '#64748b' } },
      yAxis: { type: 'category', inverse: true, data: st.clasif.map(function (x) { return x.label; }), axisTick: { show: false }, axisLine: { show: false }, axisLabel: { width: wEtiqueta, overflow: 'break', fontSize: 11.5, lineHeight: 14, color: '#334155' } },
      series: [{
        type: 'bar', barMaxWidth: 24,
        data: st.clasif.map(function (x) { return { value: x.n, itemStyle: { color: x.color, borderRadius: [0, 6, 6, 0] } }; }),
        label: { show: true, position: 'right', formatter: function (p) { var x = st.clasif[p.dataIndex]; return x.n + '  (' + x.pct + ')'; }, fontSize: 12, fontWeight: 700, color: '#0f172a' }
      }]
    }, true);
    chartClasif.resize();

    var l = document.getElementById('dash-clasif-leyenda');
    if (l) {
      var items = [];
      st.tipos.forEach(function (t) { if (t.n > 0 || TIPOS_BASE.some(function (b) { return b.key === t.key; })) items.push([t.color, t.label]); });
      if (st.clasif.some(function (c) { return /APROVECHAMIENTO/.test(c.key); })) items.push([COLOR_APROV, 'Aprovechamiento de material']);
      if (st.clasif.some(function (c) { return c.key === '__SIN__'; })) items.push([COLOR_SIN, 'Sin clasificar']);
      l.innerHTML = items.map(function (x) { return '<span><i class="dl-dot" style="background:' + x[0] + '"></i>' + esc(x[1]) + '</span>'; }).join('');
    }
  }

  function pintarBadges(st) {
    function poner(id, texto) {
      var b = document.getElementById(id); if (!b) return;
      if (texto) { b.style.display = 'inline-block'; b.innerHTML = esc(texto) + ' &times;'; } else b.style.display = 'none';
    }
    var f = st.filtros;
    poner('filter-badge-tipo', f.tipo ? etiquetaTipo(f.tipo) : '');
    poner('filter-badge-clasif', f.clasificacion ? etiquetaClasif(f.clasificacion) : '');
    var imp = '';
    if (f.impacto) {
      var x = st.impacto.filter(function (i) { return i.key === f.impacto; })[0];
      imp = x ? x.area + ' · ' + x.estado : f.impacto;
    }
    poner('filter-badge-impacto', imp);
  }

  /* ---------- Modelos relacionados ---------- */
  function badgeClasif(st, r) {
    var c = st.colorClasif[r.ck] || COLOR_SIN;
    return '<span class="dsl-badge" style="background:' + c + '26"><i style="background:' + c + '"></i>' + esc(etiquetaClasif(r.ck).toUpperCase()) + '</span>';
  }
  var ETQ_ESTADO = { terminado: 'TERMINADO', porRevisar: 'POR REVISAR', pendiente: 'PENDIENTE', cancelado: 'CANCELADO' };

  function renderDashListSt(st) {
    var list = document.getElementById('dash-list'); if (!list) return;
    if (!st.grupos.length) { list.innerHTML = '<div style="padding:20px; text-align:center; color:#94a3b8;">No se encontraron modelos con estos filtros.</div>'; return; }
    var html = '<div class="dsl-resumen"><b>' + st.grupos.length + '</b> bloques · <b>' + st.total + '</b> reportes · <b>' + st.modelosUnicos + '</b> modelos únicos · <b>' + st.afectModelos + '</b> afectaciones a modelos</div>';
    html += st.grupos.map(function (g) {
      var chips = g.modelos.map(function (m) { return '<span class="dsl-chip">' + esc(m) + '</span>'; });
      var visibles = chips.slice(0, 10).join('');
      var resto = chips.slice(10);
      var modelosHtml = g.modelos.length ? visibles + (resto.length ? '<details onclick="event.stopPropagation()"><summary>+' + resto.length + ' más</summary>' + resto.join('') + '</details>' : '') : '<span class="dsl-chip" style="color:#94a3b8">Sin modelo</span>';
      var items = g.regs.map(function (r) {
        return '<div class="dsl-it">' + badgeClasif(st, r) + '<span class="dsl-ittl">' + esc(r.item.title || '(sin título)') + '</span><span class="dsl-est">' + ETQ_ESTADO[r.estado] + '</span></div>';
      }).join('');
      return '<div class="dsl-card" onclick="dashIrAlCambio(\'' + esc(g.regs[0].item.id) + '\')">' +
        '<div class="dsl-head"><div class="dsl-t">' + esc(g.nave.consola || 'Sin descripción del mueble') + '</div>' +
        (g.nave.nave ? '<span class="dsl-tag">' + esc(g.nave.nave) + '</span>' : '') +
        '<span class="dsl-tag n">' + g.regs.length + (g.regs.length === 1 ? ' reporte' : ' reportes') + ' · ' + g.modelos.length + (g.modelos.length === 1 ? ' modelo' : ' modelos') + '</span></div>' +
        '<div class="dsl-models">' + modelosHtml + '</div>' +
        '<div class="dsl-items">' + items + '</div></div>';
    }).join('');
    list.innerHTML = html;
  }

  window.dashIrAlCambio = function (id) {
    closeModal('modal-dashboard');
    try { if (typeof histMostrarItem === 'function') histMostrarItem(id); } catch (e) { }
    setTimeout(function () {
      var el = document.getElementById('ic-' + id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 350);
  };

  /* ============================================================
     Funciones que reemplazan a las anteriores
     ============================================================ */
  function renderDashboardNuevo() {
    if (!window.echarts) { setTimeout(renderDashboardNuevo, 500); return; }
    var e1 = document.getElementById('chart-tipo'), e2 = document.getElementById('chart-impacto'), e3 = document.getElementById('chart-clasificacion');
    if (!e1 || !e2 || !e3) return;
    if (e1.offsetWidth === 0 || e2.offsetWidth === 0) { setTimeout(renderDashboardNuevo, 300); return; }
    try {
      prepararDom();
      asegurarCharts(e1, e2, e3);
      var st = calcularEstadisticas();
      dashStats = st;
      if (st.problemas.length) console.warn('[Estadísticas] Inconsistencias:', st.problemas);
      pintarBadges(st);
      pintarKpis(st);
      pintarTipo(st);
      pintarImpacto(st);
      pintarClasif(st, e3);
      renderDashListSt(st);
      var c = document.getElementById('dash-conclusions');
      if (c) c.innerHTML = st.conclusionesHtml;
    } catch (err) {
      console.error('[Estadísticas]', err);
    }
  }
  window.renderDashboard = renderDashboardNuevo;
  window.renderDashList = function () { if (dashStats) renderDashListSt(dashStats); };
  window.updateFilterBadges = function () { if (dashStats) pintarBadges(dashStats); };
  window.clearDashFilter = function (field) {
    dashFilters[field] = null;
    if (field === 'tipo') dashFilters.clasificacion = null;
    renderDashboardNuevo();
  };

  /* ---------- Reporte estadístico (PDF) ---------- */
  function tabla(cab, filas) {
    return '<table class="pdf-table" style="margin-bottom:18px"><thead><tr>' + cab.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
      filas.map(function (f) { return '<tr style="page-break-inside:avoid">' + f.map(function (c) { return '<td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top;overflow-wrap:anywhere">' + c + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table>';
  }
  function titulo(t, salto) {
    return '<div style="font-size:16px;font-weight:800;border-bottom:2px solid #cbd5e1;margin:20px 0 12px;padding-bottom:5px;color:#1e293b;' + (salto ? 'page-break-before:always;' : '') + '">' + t + '</div>';
  }

  async function generateStatsPDFNuevo() {
    var btn = document.querySelector('#modal-dashboard .dash-header .btn-green');
    var oldTxt = btn ? btn.innerHTML : '';
    if (btn) btn.innerHTML = '<i class="ti ti-loader"></i> Generando...';
    try {
      if (!dashStats || !chartTipo || !chartClasif || !chartImpacto) { renderDashboardNuevo(); }
      if (!dashStats || !chartTipo || !chartClasif || !chartImpacto) { alert('Abre primero las estadísticas para generar el reporte.'); return; }
      var st = dashStats; // exactamente lo que se ve en pantalla
      chartTipo.resize(); chartClasif.resize(); chartImpacto.resize();
      var img1 = chartTipo.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#fff' });
      var img2 = chartImpacto.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#fff' });
      var img3 = chartClasif.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#fff' });
      var t = st.total, e = st.estados;
      var fecha = st.fecha.toLocaleString('es-MX');
      var f = st.filtros, notas = [];
      if (f.tipo) notas.push('Tipo: ' + esc(etiquetaTipo(f.tipo)));
      if (f.clasificacion) notas.push('Clasificación: ' + esc(etiquetaClasif(f.clasificacion)));
      if (f.impacto) { var xi = st.impacto.filter(function (i) { return i.key === f.impacto; })[0]; notas.push('Impacto: ' + esc(xi ? xi.area + ' · ' + xi.estado : f.impacto)); }
      notas.push(st.incluirCancelados ? 'Incluye cancelados' : 'Sin cancelados');

      function metric(v, l) { return '<div class="pdf-metric-box"><div class="pdf-metric-val">' + v + '</div><div class="pdf-metric-lbl">' + l + '</div></div>'; }

      var tipoRows = st.tipos.map(function (x) { return [esc(x.label), String(x.n), x.pct]; });
      tipoRows.push(['<b>Total</b>', '<b>' + t + '</b>', '<b>' + (t ? '100.0%' : '0.0%') + '</b>']);
      var clasRows = st.clasif.map(function (x) { return [esc(x.label), String(x.n), x.pct]; });
      clasRows.push(['<b>Total</b>', '<b>' + t + '</b>', '<b>' + (t ? '100.0%' : '0.0%') + '</b>']);
      var impRows = st.impacto.map(function (x) { return [esc(x.area), esc(x.estado), String(x.n), x.pct]; });
      impRows.push(['<b>Total</b>', '', '<b>' + st.totalAfect + '</b>', '<b>' + (st.totalAfect ? '100.0%' : '0.0%') + '</b>']);

      var modelosRows = st.grupos.map(function (g) {
        var regs = g.regs.map(function (r) { return esc(etiquetaClasif(r.ck)) + ' — ' + esc(r.item.title || '(sin título)'); }).join('<br>');
        return ['<b>' + esc(g.nave.consola || 'Sin descripción') + '</b>' + (g.nave.nave ? '<br><span style="color:#64748b">' + esc(g.nave.nave) + '</span>' : ''), g.modelos.length ? esc(g.modelos.join(', ')) : 'Sin modelo', regs];
      });
      var detalleRows = [];
      st.grupos.forEach(function (g) {
        g.regs.forEach(function (r) {
          detalleRows.push([typeof formatDateEs === 'function' ? esc(formatDateEs(r.item.fecha)) : esc(r.item.fecha || '-'), esc(g.nave.consola || '-'), esc(r.item.odt || '-'), esc(etiquetaTipo(r.t)), esc(etiquetaClasif(r.ck)), ETQ_ESTADO[r.estado]]);
        });
      });

      var container = document.getElementById('pdf-report-container');
      container.style.display = 'block';
      container.innerHTML =
        '<div class="pdf-title">Reporte Estadístico de Producción</div>' +
        '<div class="pdf-subtitle">Generado el ' + esc(fecha) + '</div>' +
        '<div style="font-size:11px;color:#64748b;text-align:center;margin-bottom:14px">' + notas.join(' · ') + '</div>' +
        '<div class="pdf-metrics">' + metric(t, 'Total reportes') + metric(st.modelosUnicos, 'Modelos únicos') + metric(st.afectModelos, 'Afectaciones a modelos') + metric(e.terminado, 'Terminados') + metric(e.porRevisar, 'Por revisar') + metric(e.pendiente, 'Pendientes') + metric(e.cancelado, 'Cancelados') + '</div>' +
        titulo('Gráficas Generales') +
        '<div class="pdf-chart-row"><div class="pdf-chart-col"><div style="font-size:12px;font-weight:700;margin-bottom:10px;text-align:center">1. Tipo de Reporte</div><img src="' + img1 + '" class="pdf-chart-img"></div>' +
        '<div class="pdf-chart-col"><div style="font-size:12px;font-weight:700;margin-bottom:10px;text-align:center">2. Impacto por Área</div><img src="' + img2 + '" class="pdf-chart-img"></div></div>' +
        '<div class="pdf-chart-row"><div class="pdf-chart-col" style="flex:1"><div style="font-size:12px;font-weight:700;margin-bottom:10px;text-align:center">3. Clasificación del Reporte</div><img src="' + img3 + '" class="pdf-chart-img" style="max-height:420px;object-fit:contain"></div></div>' +
        titulo('Valores numéricos', true) +
        '<div style="font-size:12px;font-weight:700;margin-bottom:6px">Tipo de reporte</div>' + tabla(['Tipo', 'Reportes', '%'], tipoRows) +
        '<div style="font-size:12px;font-weight:700;margin-bottom:6px">Clasificación del reporte</div>' + tabla(['Clasificación', 'Reportes', '%'], clasRows) +
        '<div style="font-size:12px;font-weight:700;margin-bottom:6px">Impacto por área (afectaciones: ' + t + ' reportes × 3 áreas)</div>' + tabla(['Área', 'Estado', 'Afectaciones', '%'], impRows) +
        titulo('Conclusiones Automáticas') +
        '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:15px;font-size:12px;color:#1e40af;line-height:1.6;margin-bottom:20px">' + st.conclusionesHtml + '</div>' +
        titulo('Modelos Relacionados', true) +
        '<div style="font-size:11px;color:#475569;margin-bottom:8px">' + st.grupos.length + ' bloques · ' + st.modelosUnicos + ' modelos únicos (cada código aparece una sola vez por bloque).</div>' +
        (modelosRows.length ? tabla(['Mueble', 'Modelos', 'Reportes y clasificación'], modelosRows) : '<div style="color:#94a3b8">Sin modelos con estos filtros.</div>') +
        titulo('Detalle de Registros', true) +
        (detalleRows.length ? tabla(['Fecha', 'Mueble', 'ODT', 'Tipo', 'Clasificación', 'Estado'], detalleRows) : '<div style="color:#94a3b8">Sin registros con estos filtros.</div>') +
        '<div style="font-size:12px;color:#64748b;margin-top:30px">* Fin del reporte. Mismos datos que el Dashboard de Estadísticas al momento de generarlo (' + esc(fecha) + ').</div>';

      var opt = { margin: 10, filename: 'Reporte_Estadistico.pdf', image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }, pagebreak: { mode: ['css', 'legacy'] } };
      await html2pdf().set(opt).from(container).save();
    } catch (err) {
      console.error(err);
      alert('Hubo un error al generar el PDF.');
    } finally {
      var c = document.getElementById('pdf-report-container');
      if (c) c.style.display = 'none';
      if (btn) btn.innerHTML = oldTxt;
    }
  }
  window.generateStatsPDF = generateStatsPDFNuevo;

  // Al girar el celular o cambiar el tamaño: se vuelve a ajustar (etiquetas y alto).
  var tmr = null;
  function alCambiarTamano() {
    clearTimeout(tmr);
    tmr = setTimeout(function () {
      var m = document.getElementById('modal-dashboard');
      if (m && m.classList.contains('open')) renderDashboardNuevo();
    }, 250);
  }
  window.addEventListener('resize', alCambiarTamano);
  window.addEventListener('orientationchange', alCambiarTamano);

  // Para pruebas y revisión manual en consola: rpiEstadisticas.calcular()
  window.rpiEstadisticas = { calcular: calcularEstadisticas };
})();
