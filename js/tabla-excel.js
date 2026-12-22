/* ============================================================
   TABLA EXCEL — PROCESOS DE DISEÑO
   Mejora la vista de tabla de las fichas tipo Excel:
   1) PANTALLA COMPLETA: la tabla ocupa todo el alto/ancho disponible y
      tiene su propio desplazamiento (vertical y horizontal), así la barra
      lateral siempre está a la vista, sin bajar toda la página.
   2) FILTROS como Excel: botón en cada título con ordenar A→Z / Z→A,
      búsqueda de valores y casillas por valor. Más una búsqueda rápida.
   3) FIJAR TÍTULOS: deja la fila de títulos visible al desplazarte
      (y opcionalmente las primeras columnas).
   4) Teclado: flechas, Enter y Shift+Enter se mueven entre celdas.
   Los filtros y el orden son solo de VISTA: no modifican los datos.
   ============================================================ */
(function () {
  'use strict';

  var LS_KEY = 'rp_pd_tabla_excel_v1';
  var cfg = { v: 2, fijarTitulos: true, colsFijas: 0, verDesc: true };
  try {
    var g = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    if (typeof g.fijarTitulos === 'boolean') cfg.fijarTitulos = g.fijarTitulos;
    if (typeof g.colsFijas === 'number' && g.colsFijas >= 0 && g.colsFijas <= 3) cfg.colsFijas = g.colsFijas;
    if (g.v === 2 && typeof g.verDesc === 'boolean') cfg.verDesc = g.verDesc;
  } catch (e) { /* sin almacenamiento: se usan los valores por defecto */ }
  function guardarCfg() { try { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); } catch (e) { } }

  var estado = {}; // por apartado: { filtros:{col:Set}, orden:{col,dir}|null, buscar:'', sig }
  function est(id) { return estado[id] || (estado[id] = { filtros: {}, orden: null, buscar: '', sig: undefined }); }

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function txt(v) { return v == null ? '' : String(v).replace(/^\s+|\s+$/g, ''); }
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  function subActual() {
    try {
      if (typeof pdCurrentSubmoduleId === 'undefined' || !pdCurrentSubmoduleId) return null;
      if (typeof getPdSubmodule !== 'function') return null;
      return getPdSubmodule(pdCurrentSubmoduleId);
    } catch (e) { return null; }
  }
  function esExcel(s) { return !!(s && s.type !== 'pdf'); }

  function numDe(s) {
    var t = String(s).replace(',', '.');
    if (!/^[-+]?\d+(\.\d+)?$/.test(t)) return null;
    return parseFloat(t);
  }
  // Compara dos textos (números como números, vacíos al final).
  function cmpTxt(a, b) {
    if (a === '' && b === '') return 0;
    if (a === '') return 1;
    if (b === '') return -1;
    var na = numDe(a), nb = numDe(b);
    if (na !== null && nb !== null) return na - nb;
    return a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
  }

  /* ---------- Estilos ---------- */
  function estilos() {
    if ($('rpi-pdxl-style')) return;
    var st = document.createElement('style');
    st.id = 'rpi-pdxl-style';
    st.textContent = [
      /* Pantalla completa */
      '#modal-procesos-diseno .dashboard-modal.pd-modal-full{width:100%;max-width:100%;height:100%;border-radius:0}',
      '.pd-modal-full .dash-header{padding:10px 16px}',
      '.pd-body-full{overflow:hidden !important;padding:8px 14px 10px !important;gap:6px !important}',
      '.pd-modal-full #pd-table-view{display:flex !important;flex-direction:column;flex:1 1 auto;min-height:0}',
      '.pd-modal-full #pd-excel-view{display:flex !important;flex-direction:column;flex:1 1 auto;min-height:0}',
      '.pd-modal-full #pd-table-wrap{flex:1 1 auto;min-height:0;overflow:auto !important;overscroll-behavior:contain}',
      '.pd-modal-full #pd-empty-state{flex:1 1 auto}',
      '.pd-modal-full #pd-toolbar,.pd-modal-full #pd-editor-bar{margin-bottom:6px !important}',
      '.pd-modal-full #pd-excel-view.pd-desc-oculta #pd-desc-block{display:none !important}',
      '.pd-modal-full #pd-excel-view:not(.pd-desc-oculta) #pd-desc-block{max-height:38vh;overflow:auto;margin-bottom:8px}',
      /* Barra de filtros */
      '#pd-xl-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 8px}',
      '#pd-xl-bar .pdxl-search{position:relative;flex:1 1 220px;max-width:340px;min-width:160px}',
      '#pd-xl-bar .pdxl-search i.ti-search{position:absolute;left:10px;top:50%;transform:translateY(-50%);font-size:14px;color:var(--color-text-secondary,#66787c);pointer-events:none}',
      '#pd-xl-bar .pdxl-search input{width:100%;box-sizing:border-box;padding:7px 30px 7px 30px;border-radius:8px;border:1px solid var(--color-border-secondary,#d7e2e1);background:var(--color-background-secondary,#f1f5f6);font:inherit;font-size:13px;color:var(--color-text-primary,#172428)}',
      '#pd-xl-bar .pdxl-search button{position:absolute;right:4px;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;color:var(--color-text-secondary,#66787c);padding:4px;display:none}',
      '#pd-xl-bar .btn.pdxl-on{background:#ccfbf1;border-color:var(--accent,#0d9488);color:var(--accent,#0d9488)}',
      '#pd-xl-bar label.pdxl-sel{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--color-text-secondary,#66787c)}',
      '#pd-xl-bar label.pdxl-sel select{padding:6px 8px;border-radius:8px;border:1px solid var(--color-border-secondary,#d7e2e1);background:var(--color-background-primary,#fff);font:inherit;font-size:12.5px;color:var(--color-text-primary,#172428)}',
      '#pd-xl-bar .pdxl-cuenta{margin-left:auto;font-size:12px;color:var(--color-text-secondary,#66787c);white-space:nowrap}',
      '#pd-xl-bar .pdxl-cuenta.pdxl-cero{color:var(--red,#dc2626);font-weight:700}',
      /* Títulos y columnas fijas */
      '#pd-table-wrap:not(.pd-titulos-fijos) .pd-table th{position:static}',
      '#pd-table-wrap .pd-table th.pdxl-fz{position:sticky;z-index:4}',
      '#pd-table-wrap:not(.pd-titulos-fijos) .pd-table th.pdxl-fz{top:auto}',
      '#pd-table-wrap .pd-table td.pdxl-fz{position:sticky;z-index:2;background:var(--color-background-primary,#fff)}',
      '#pd-table-wrap .pd-table .pdxl-fz-ult{box-shadow:2px 0 0 var(--color-border-secondary,#d7e2e1)}',
      '#pd-table-wrap.pd-titulos-fijos .pd-table th{box-shadow:0 2px 0 var(--color-border-secondary,#d7e2e1)}',
      /* Botón de filtro en cada título */
      '.pdxl-fb{background:none;border:1px solid transparent;border-radius:6px;cursor:pointer;padding:2px 4px;line-height:1;color:var(--color-text-secondary,#66787c);margin-left:auto}',
      '.pdxl-fb:hover{background:var(--color-background-primary,#fff);border-color:var(--color-border-secondary,#d7e2e1)}',
      '.pdxl-fb.activo{background:#ccfbf1;border-color:var(--accent,#0d9488);color:var(--accent,#0d9488)}',
      '.pdxl-fb i{font-size:14px}',
      /* Menú de filtro */
      '.pdxl-menu{position:fixed;z-index:1000;width:270px;max-width:94vw;background:var(--color-background-primary,#fff);border:1px solid var(--color-border-secondary,#d7e2e1);border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,.22);padding:10px;display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--color-text-primary,#172428)}',
      '.pdxl-m-tit{font-weight:800;font-size:12px;letter-spacing:.03em;text-transform:uppercase;color:var(--color-text-secondary,#66787c);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.pdxl-m-op{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:none;border:none;border-radius:8px;padding:7px 8px;cursor:pointer;font:inherit;color:inherit}',
      '.pdxl-m-op:hover{background:var(--color-background-secondary,#f1f5f6)}',
      '.pdxl-m-op.activo{color:var(--accent,#0d9488);font-weight:700}',
      '.pdxl-m-sep{height:1px;background:var(--color-border-tertiary,#e5ecec);margin:2px 0}',
      '.pdxl-m-bus{width:100%;box-sizing:border-box;padding:7px 9px;border-radius:8px;border:1px solid var(--color-border-secondary,#d7e2e1);font:inherit;font-size:13px;background:var(--color-background-secondary,#f1f5f6);color:inherit}',
      '.pdxl-m-list{max-height:min(240px,34vh);overflow:auto;border:1px solid var(--color-border-tertiary,#e5ecec);border-radius:8px;padding:4px}',
      '.pdxl-m-it,.pdxl-m-all{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:6px;cursor:pointer}',
      '.pdxl-m-it:hover,.pdxl-m-all:hover{background:var(--color-background-secondary,#f1f5f6)}',
      '.pdxl-m-it span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.pdxl-m-it em{font-style:normal;font-size:11px;color:var(--color-text-secondary,#66787c)}',
      '.pdxl-m-all{font-weight:700}',
      '.pdxl-m-vacio{padding:8px;color:var(--color-text-secondary,#66787c);font-size:12px}',
      '.pdxl-m-pie{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
      '.pdxl-m-pie .pdxl-sp{flex:1}',
      '.pdxl-m-err{color:var(--red,#dc2626);font-size:12px;display:none}',
      '@media (max-width:640px){#pd-xl-bar .pdxl-search{max-width:none;flex-basis:100%}#pd-xl-bar .pdxl-cuenta{margin-left:0}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------- Barra superior (búsqueda, filtros, fijar) ---------- */
  function crearBarra() {
    if ($('pd-xl-bar')) return;
    var ancla = $('pd-editor-bar') || $('pd-toolbar');
    if (!ancla || !ancla.parentNode) return;
    var b = document.createElement('div');
    b.id = 'pd-xl-bar';
    b.innerHTML =
      '<div class="pdxl-search"><i class="ti ti-search"></i><input type="text" id="pdxl-buscar" placeholder="Buscar en toda la tabla..." autocomplete="off"><button type="button" id="pdxl-buscar-x" title="Limpiar búsqueda"><i class="ti ti-x"></i></button></div>' +
      '<button type="button" class="btn btn-sm" id="pdxl-limpiar" title="Quitar todos los filtros y el orden"><i class="ti ti-filter-off"></i> Quitar filtros <span id="pdxl-nfil"></span></button>' +
      '<button type="button" class="btn btn-sm" id="pdxl-fijar" title="Deja la fila de títulos visible al desplazarte"><i class="ti ti-pin"></i> Fijar títulos</button>' +
      '<label class="pdxl-sel" title="Deja las primeras columnas visibles al desplazarte a la derecha">Fijar columnas <select id="pdxl-cols"><option value="0">Ninguna</option><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label>' +
      '<button type="button" class="btn btn-sm" id="pdxl-desc" title="Muestra u oculta la descripción de la ficha"><i class="ti ti-info-circle"></i> Descripción</button>' +
      '<span class="pdxl-cuenta" id="pdxl-cuenta"></span>';
    ancla.parentNode.insertBefore(b, ancla.nextSibling);

    var tmr = null;
    $('pdxl-buscar').addEventListener('input', function () {
      var v = this.value;
      clearTimeout(tmr);
      tmr = setTimeout(function () {
        var s = subActual(); if (!s) return;
        est(s.id).buscar = v;
        aplicar();
      }, 140);
    });
    $('pdxl-buscar-x').addEventListener('click', function () {
      var s = subActual(); if (!s) return;
      est(s.id).buscar = '';
      $('pdxl-buscar').value = '';
      aplicar();
    });
    $('pdxl-limpiar').addEventListener('click', function () {
      var s = subActual(); if (!s) return;
      limpiarVista(s.id);
      aplicar();
    });
    $('pdxl-fijar').addEventListener('click', function () {
      cfg.fijarTitulos = !cfg.fijarTitulos; guardarCfg(); aplicarLayout(); pintarBarra();
    });
    $('pdxl-cols').addEventListener('change', function () {
      cfg.colsFijas = parseInt(this.value, 10) || 0; guardarCfg(); aplicarLayout();
    });
    $('pdxl-desc').addEventListener('click', function () {
      cfg.verDesc = !cfg.verDesc; guardarCfg(); aplicarModal(); pintarBarra();
    });
    var wrap = $('pd-table-wrap');
    if (wrap) wrap.addEventListener('scroll', cerrarMenu, { passive: true });
    var body = $('pd-table-body');
    if (body) body.addEventListener('keydown', teclado);
    window.addEventListener('resize', function () { aplicarLayout(); });
  }

  function limpiarVista(id) {
    var e = est(id);
    e.filtros = {}; e.orden = null; e.buscar = '';
    var inp = $('pdxl-buscar'); if (inp) inp.value = '';
  }

  function pintarBarra() {
    var f = $('pdxl-fijar'), c = $('pdxl-cols'), d = $('pdxl-desc');
    if (f) { f.classList.toggle('pdxl-on', cfg.fijarTitulos); f.innerHTML = '<i class="ti ' + (cfg.fijarTitulos ? 'ti-pinned' : 'ti-pin') + '"></i> ' + (cfg.fijarTitulos ? 'Títulos fijos' : 'Fijar títulos'); }
    if (c) c.value = String(cfg.colsFijas);
    if (d) d.classList.toggle('pdxl-on', cfg.verDesc);
  }

  /* ---------- Modal en pantalla completa ---------- */
  function aplicarModal() {
    var s = subActual();
    var full = esExcel(s);
    var modal = document.querySelector('#modal-procesos-diseno .modal');
    var tv = $('pd-table-view');
    var body = tv ? tv.parentElement : null;
    var ex = $('pd-excel-view');
    if (modal) modal.classList.toggle('pd-modal-full', full);
    if (body) body.classList.toggle('pd-body-full', full);
    if (ex) ex.classList.toggle('pd-desc-oculta', !cfg.verDesc);
  }

  /* ---------- Títulos y columnas fijas ---------- */
  function aplicarLayout() {
    var wrap = $('pd-table-wrap'), thead = $('pd-table-head'), tbody = $('pd-table-body');
    if (!wrap || !thead || !tbody) return;
    wrap.classList.toggle('pd-titulos-fijos', cfg.fijarTitulos);

    Array.prototype.forEach.call(wrap.querySelectorAll('.pdxl-fz'), function (el) {
      el.classList.remove('pdxl-fz', 'pdxl-fz-ult'); el.style.left = '';
    });
    var fila = thead.rows[0];
    var altoTit = (cfg.fijarTitulos && fila) ? fila.offsetHeight : 0;
    var anchoFijo = 0;
    var s = subActual();
    var nCols = s ? s.headers.length : 0;
    var n = Math.min(cfg.colsFijas, nCols);
    if (fila && n > 0) {
      var lefts = [], acum = 0;
      for (var i = 0; i < n; i++) { lefts.push(acum); acum += fila.cells[i].offsetWidth; }
      anchoFijo = acum;
      for (var c = 0; c < n; c++) {
        var marcar = function (el) {
          if (!el) return;
          el.classList.add('pdxl-fz'); el.style.left = lefts[c] + 'px';
          if (c === n - 1) el.classList.add('pdxl-fz-ult');
        };
        marcar(fila.cells[c]);
        Array.prototype.forEach.call(tbody.rows, function (tr) { marcar(tr.cells[c]); });
      }
    }
    wrap.style.scrollPaddingTop = altoTit ? (altoTit + 4) + 'px' : '';
    wrap.style.scrollPaddingLeft = anchoFijo ? (anchoFijo + 4) + 'px' : '';
  }

  /* ---------- Filtrar / ordenar (solo la vista) ---------- */
  function sigDe(s) { return s.headers.join('\u0001'); }

  function aplicar() {
    var s = subActual(), tbody = $('pd-table-body');
    if (!esExcel(s) || !tbody) return;
    var e = est(s.id);
    var trs = Array.prototype.slice.call(tbody.rows);
    if (trs.length !== s.rows.length) { pintarCuenta(s.rows.length, s.rows.length); return; }

    // Etiqueta cada fila con su posición real en los datos (sin importar el orden visual).
    var natural = new Array(trs.length);
    var sinMarcar = trs.some(function (tr) { return tr.dataset.pdi === undefined; });
    trs.forEach(function (tr, i) {
      if (sinMarcar) tr.dataset.pdi = String(i);
      natural[parseInt(tr.dataset.pdi, 10)] = tr;
    });

    var cols = Object.keys(e.filtros);
    var q = norm(txt(e.buscar));
    var visibles = 0;
    var ok = new Array(natural.length);
    natural.forEach(function (tr, i) {
      var row = s.rows[i], pasa = true;
      for (var k = 0; k < cols.length; k++) {
        if (!e.filtros[cols[k]].has(txt(row[cols[k]]))) { pasa = false; break; }
      }
      if (pasa && q) {
        pasa = s.headers.some(function (h) { return norm(txt(row[h])).indexOf(q) >= 0; });
      }
      ok[i] = pasa;
      tr.style.display = pasa ? '' : 'none';
      if (pasa) visibles++;
    });

    var orden = natural.map(function (tr, i) { return i; });
    if (e.orden && s.headers.indexOf(e.orden.col) >= 0) {
      var col = e.orden.col, dir = e.orden.dir === 'desc' ? -1 : 1;
      orden.sort(function (a, b) {
        var va = txt(s.rows[a][col]), vb = txt(s.rows[b][col]);
        if (va === '' || vb === '') return cmpTxt(va, vb) || (a - b); // vacíos siempre al final
        return (cmpTxt(va, vb) * dir) || (a - b);
      });
    }
    var frag = document.createDocumentFragment();
    orden.forEach(function (i) { frag.appendChild(natural[i]); });
    tbody.appendChild(frag);

    pintarEstadoBotones();
    pintarCuenta(visibles, s.rows.length);
    aplicarLayout();
  }

  function pintarCuenta(vis, total) {
    var s = subActual(); if (!s) return;
    var e = est(s.id);
    var nf = Object.keys(e.filtros).length + (e.orden ? 1 : 0) + (txt(e.buscar) ? 1 : 0);
    var c = $('pdxl-cuenta');
    if (c) {
      c.classList.toggle('pdxl-cero', vis === 0 && total > 0);
      c.textContent = (vis === total) ? (total + (total === 1 ? ' fila' : ' filas'))
        : (vis === 0 ? 'Sin coincidencias (0 de ' + total + ')' : 'Mostrando ' + vis + ' de ' + total + ' filas');
    }
    var n = $('pdxl-nfil'); if (n) n.textContent = nf ? '(' + nf + ')' : '';
    var l = $('pdxl-limpiar'); if (l) l.disabled = !nf;
    var x = $('pdxl-buscar-x'); if (x) x.style.display = txt(e.buscar) ? 'block' : 'none';
  }

  function pintarEstadoBotones() {
    var s = subActual(), thead = $('pd-table-head');
    if (!s || !thead) return;
    var e = est(s.id);
    Array.prototype.forEach.call(thead.querySelectorAll('.pdxl-fb'), function (b) {
      var h = s.headers[parseInt(b.dataset.col, 10)];
      var f = !!(h !== undefined && e.filtros[h]);
      var o = !!(e.orden && e.orden.col === h);
      b.classList.toggle('activo', f || o);
      var ic = b.querySelector('i');
      if (ic) ic.className = 'ti ' + (o ? (e.orden.dir === 'desc' ? 'ti-sort-descending' : 'ti-sort-ascending') : (f ? 'ti-filter' : 'ti-filter'));
      b.title = f ? 'Filtro activo en esta columna' : (o ? 'Ordenada (clic para opciones)' : 'Filtrar u ordenar');
    });
  }

  function inyectarBotones() {
    var s = subActual(), thead = $('pd-table-head');
    if (!s || !thead || !thead.rows[0]) return;
    for (var i = 0; i < s.headers.length; i++) {
      var th = thead.rows[0].cells[i];
      if (!th || th.querySelector('.pdxl-fb')) continue;
      var cont = th.querySelector('span') || th;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pdxl-fb'; b.dataset.col = String(i);
      b.setAttribute('aria-label', 'Filtrar u ordenar la columna');
      b.innerHTML = '<i class="ti ti-filter"></i>';
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        abrirMenu(parseInt(this.dataset.col, 10), this);
      });
      cont.appendChild(b);
    }
  }

  /* ---------- Menú de filtro (estilo Excel) ---------- */
  var menuEl = null;
  function cerrarMenu() {
    if (menuEl && menuEl.parentNode) menuEl.parentNode.removeChild(menuEl);
    menuEl = null;
    document.removeEventListener('mousedown', fueraMenu, true);
    document.removeEventListener('keydown', tecladoMenu, true);
  }
  function fueraMenu(ev) {
    if (menuEl && !menuEl.contains(ev.target) && !(ev.target.closest && ev.target.closest('.pdxl-fb'))) cerrarMenu();
  }
  function tecladoMenu(ev) { if (ev.key === 'Escape') { ev.stopPropagation(); cerrarMenu(); } }

  function abrirMenu(ci, btn) {
    var s = subActual(); if (!s) return;
    var h = s.headers[ci]; if (h === undefined) return;
    var reabrir = menuEl && menuEl.dataset.col === String(ci);
    cerrarMenu();
    if (reabrir) return;
    var e = est(s.id);

    var cuenta = new Map();
    s.rows.forEach(function (r) { var v = txt(r[h]); cuenta.set(v, (cuenta.get(v) || 0) + 1); });
    var vals = Array.from(cuenta.keys()).sort(cmpTxt);
    var sel = new Set(e.filtros[h] ? Array.from(e.filtros[h]) : vals);
    var busca = '';

    var m = document.createElement('div');
    m.className = 'pdxl-menu'; m.dataset.col = String(ci); m.setAttribute('role', 'dialog');
    var ord = (e.orden && e.orden.col === h) ? e.orden.dir : null;
    m.innerHTML =
      '<div class="pdxl-m-tit">' + esc(h) + '</div>' +
      '<button type="button" class="pdxl-m-op' + (ord === 'asc' ? ' activo' : '') + '" data-a="asc"><i class="ti ti-sort-ascending"></i> Ordenar de A a Z</button>' +
      '<button type="button" class="pdxl-m-op' + (ord === 'desc' ? ' activo' : '') + '" data-a="desc"><i class="ti ti-sort-descending"></i> Ordenar de Z a A</button>' +
      (ord ? '<button type="button" class="pdxl-m-op" data-a="noorden"><i class="ti ti-arrows-sort"></i> Quitar orden</button>' : '') +
      '<div class="pdxl-m-sep"></div>' +
      '<input type="text" class="pdxl-m-bus" placeholder="Buscar valor..." autocomplete="off">' +
      '<label class="pdxl-m-all"><input type="checkbox" class="pdxl-m-todo"> <span>(Seleccionar todo)</span></label>' +
      '<div class="pdxl-m-list"></div>' +
      '<div class="pdxl-m-err">Marca al menos un valor.</div>' +
      '<div class="pdxl-m-pie"><button type="button" class="btn btn-sm" data-a="quitar">Borrar filtro</button><span class="pdxl-sp"></span><button type="button" class="btn btn-sm" data-a="cancel">Cancelar</button><button type="button" class="btn btn-sm btn-green" data-a="ok">Aceptar</button></div>';
    document.body.appendChild(m);
    menuEl = m;

    var lista = m.querySelector('.pdxl-m-list');
    var todo = m.querySelector('.pdxl-m-todo');
    var err = m.querySelector('.pdxl-m-err');

    function visiblesLista() {
      var q = norm(busca);
      return vals.filter(function (v) { return !q || norm(v === '' ? '(vacías)' : v).indexOf(q) >= 0; });
    }
    function pintarLista() {
      var vis = visiblesLista();
      var tope = vis.slice(0, 800);
      if (!tope.length) { lista.innerHTML = '<div class="pdxl-m-vacio">Sin resultados</div>'; }
      else {
        lista.innerHTML = tope.map(function (v) {
          var i = vals.indexOf(v);
          return '<label class="pdxl-m-it"><input type="checkbox" data-i="' + i + '"' + (sel.has(v) ? ' checked' : '') + '> <span>' + (v === '' ? '(Vacías)' : esc(v)) + '</span><em>' + cuenta.get(v) + '</em></label>';
        }).join('') + (vis.length > tope.length ? '<div class="pdxl-m-vacio">Hay más valores: usa el buscador para acotarlos.</div>' : '');
      }
      var marcados = vis.filter(function (v) { return sel.has(v); }).length;
      todo.checked = vis.length > 0 && marcados === vis.length;
      todo.indeterminate = marcados > 0 && marcados < vis.length;
    }
    pintarLista();

    m.querySelector('.pdxl-m-bus').addEventListener('input', function () { busca = this.value; pintarLista(); });
    todo.addEventListener('change', function () {
      var on = this.checked;
      visiblesLista().forEach(function (v) { if (on) sel.add(v); else sel.delete(v); });
      err.style.display = 'none'; pintarLista();
    });
    lista.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || t.tagName !== 'INPUT') return;
      var v = vals[parseInt(t.dataset.i, 10)];
      if (t.checked) sel.add(v); else sel.delete(v);
      err.style.display = 'none';
      var vis = visiblesLista();
      var marcados = vis.filter(function (x) { return sel.has(x); }).length;
      todo.checked = vis.length > 0 && marcados === vis.length;
      todo.indeterminate = marcados > 0 && marcados < vis.length;
    });
    m.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-a]') : null;
      if (!b) return;
      var a = b.getAttribute('data-a');
      if (a === 'asc' || a === 'desc') { e.orden = { col: h, dir: a }; cerrarMenu(); aplicar(); }
      else if (a === 'noorden') { e.orden = null; cerrarMenu(); aplicar(); }
      else if (a === 'quitar') { delete e.filtros[h]; cerrarMenu(); aplicar(); }
      else if (a === 'cancel') { cerrarMenu(); }
      else if (a === 'ok') {
        if (sel.size === 0) { err.style.display = 'block'; return; }
        if (sel.size >= vals.length) delete e.filtros[h]; else e.filtros[h] = new Set(sel);
        cerrarMenu(); aplicar();
      }
    });

    // Posición junto al botón, sin salirse de la pantalla.
    var r = btn.getBoundingClientRect();
    var ancho = m.offsetWidth, alto = m.offsetHeight;
    var left = Math.max(8, Math.min(r.left, window.innerWidth - ancho - 8));
    var top = r.bottom + 4;
    if (top + alto > window.innerHeight - 8) top = Math.max(8, Math.min(r.top - alto - 4, window.innerHeight - alto - 8));
    m.style.left = left + 'px'; m.style.top = top + 'px';

    document.addEventListener('mousedown', fueraMenu, true);
    document.addEventListener('keydown', tecladoMenu, true);
    var bus = m.querySelector('.pdxl-m-bus'); if (bus) bus.focus();
  }

  /* ---------- Teclado tipo Excel ---------- */
  function teclado(ev) {
    var t = ev.target;
    if (!t || !t.classList || !t.classList.contains('pd-cell-input') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var td = t.closest('td'), tr = td && td.parentNode;
    if (!td || !tr) return;
    var ci = td.cellIndex;
    var esArea = t.tagName === 'TEXTAREA';
    var dest = null;

    function filaVecina(dir) {
      var f = tr;
      do { f = dir > 0 ? f.nextElementSibling : f.previousElementSibling; } while (f && f.style.display === 'none');
      return f;
    }
    function celdaEn(f, i) { return f && f.cells[i] ? f.cells[i].querySelector('.pd-cell-input') : null; }

    if (ev.key === 'ArrowDown' || (ev.key === 'Enter' && !esArea && !ev.shiftKey)) dest = celdaEn(filaVecina(1), ci);
    else if (ev.key === 'ArrowUp' || (ev.key === 'Enter' && !esArea && ev.shiftKey)) dest = celdaEn(filaVecina(-1), ci);
    else if (ev.key === 'ArrowRight' && !esArea && t.selectionStart === t.value.length && t.selectionEnd === t.value.length) dest = celdaEn(tr, ci + 1);
    else if (ev.key === 'ArrowLeft' && !esArea && t.selectionStart === 0 && t.selectionEnd === 0) dest = celdaEn(tr, ci - 1);
    else return;

    if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && esArea) return; // en listas de varias líneas las flechas mueven el cursor
    ev.preventDefault();
    if (dest) { dest.focus(); try { dest.select(); } catch (e) { } }
  }

  /* ---------- Después de pintar la tabla ---------- */
  function despuesDeTabla() {
    try {
      estilos(); crearBarra();
      var s = subActual();
      if (!esExcel(s)) return;
      var e = est(s.id);
      var sg = sigDe(s);
      if (e.sig !== undefined && e.sig !== sg) { limpiarVista(s.id); } // cambiaron las columnas (importar / insertar / eliminar)
      e.sig = sg;
      var tbody = $('pd-table-body');
      if (tbody) Array.prototype.forEach.call(tbody.rows, function (tr, i) { tr.dataset.pdi = String(i); });
      inyectarBotones();
      var inp = $('pdxl-buscar'); if (inp && inp.value !== e.buscar) inp.value = e.buscar;
      pintarBarra();
      aplicarModal();
      aplicar();
    } catch (err) { console.warn('[Tabla Excel]', err); }
  }

  function envolver(nombre, antes, despues) {
    var orig = window[nombre];
    if (typeof orig !== 'function' || orig.__pdxl) return;
    var w = function () {
      if (antes) { try { antes.apply(this, arguments); } catch (e) { console.warn('[Tabla Excel]', e); } }
      var r = orig.apply(this, arguments);
      if (despues) { try { despues.apply(this, arguments); } catch (e) { console.warn('[Tabla Excel]', e); } }
      return r;
    };
    w.__pdxl = true;
    window[nombre] = w;
  }

  function iniciar() {
    estilos();
    envolver('renderPdTable', null, despuesDeTabla);
    envolver('renderPdView', function () { cerrarMenu(); }, function () {
      try {
        crearBarra(); pintarBarra(); aplicarModal();
        setTimeout(aplicarLayout, 0);
      } catch (e) { console.warn('[Tabla Excel]', e); }
    });
    // Al insertar una fila se quitan filtros/orden para que la fila nueva se vea (al final) y se pueda escribir.
    envolver('addPdRow', function () {
      var s = subActual(); if (s) limpiarVista(s.id);
    }, function () {
      var w = $('pd-table-wrap'); if (!w) return;
      w.scrollTop = w.scrollHeight;
      var tb = $('pd-table-body');
      var ult = tb && tb.rows[tb.rows.length - 1];
      var inp = ult && ult.querySelector('.pd-cell-input');
      if (inp) { try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); } }
    });
    envolver('closeProcesosDiseno', cerrarMenu, null);
  }

  iniciar();
})();
