/* =====================================================================
   BUSCADOR GENERAL · PROCESOS DE DISEÑO  (js/diseno-busqueda.js)

   El buscador de la página principal ("Buscar por código de modelo, título
   o palabra clave...") ahora también busca en Procesos de Diseño:
   - nombre de cada apartado (ficha) y nombre del archivo,
   - título y descripción de la ficha,
   - contenido de las tablas de Excel (todas las celdas).
   Los resultados aparecen en un panel debajo del buscador. Al tocar uno se
   abre esa ficha; si la coincidencia está en una tabla, se resalta la fila.

   No cambia la búsqueda de cambios/muebles, que sigue funcionando igual.
   La búsqueda no distingue mayúsculas ni acentos. Con varias palabras
   busca fichas o filas que contengan todas.
   ===================================================================== */
(function () {
  'use strict';

  var MAX_RESULTADOS = 12;
  var MAX_FRAGMENTO = 60;
  var MIN_CARACTERES = 2;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function normalizar(s) {
    return (typeof normalizeSearch === 'function')
      ? normalizeSearch(String(s == null ? '' : s))
      : String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function fichas() {
    var d = (typeof data !== 'undefined') ? data : null;
    return (d && d.procesosDiseno && Array.isArray(d.procesosDiseno.submodules)) ? d.procesosDiseno.submodules : [];
  }
  function coincide(texto, q, palabras) {
    var t = normalizar(texto);
    if (t.indexOf(q) >= 0) return true;
    return palabras.length > 1 && palabras.every(function (p) { return t.indexOf(p) >= 0; });
  }
  function recortar(txt) {
    txt = String(txt == null ? '' : txt).replace(/\s+/g, ' ').trim();
    return txt.length > MAX_FRAGMENTO ? txt.slice(0, MAX_FRAGMENTO - 1) + '…' : txt;
  }

  /* ====================== BÚSQUEDA ====================== */
  function buscarEnFicha(f, q, palabras) {
    var enNombre = coincide((f.label || '') + ' ' + (f.pdfName || '') + ' ' + (f.excelOriginalName || ''), q, palabras);
    var enDescripcion = coincide((f.descTitulo || '') + ' ' + (f.descTexto || ''), q, palabras);
    var filas = [];
    if (f.type !== 'pdf' && Array.isArray(f.rows) && Array.isArray(f.headers)) {
      for (var i = 0; i < f.rows.length; i++) {
        var fila = f.rows[i], partes = [];
        for (var c = 0; c < f.headers.length; c++) partes.push(fila[f.headers[c]] == null ? '' : fila[f.headers[c]]);
        if (coincide(partes.join(' '), q, palabras)) filas.push(i);
      }
    }
    if (!enNombre && !enDescripcion && !filas.length) return null;
    return { ficha: f, enNombre: enNombre, enDescripcion: enDescripcion, filas: filas, puntaje: (enNombre ? 4 : 0) + (enDescripcion ? 2 : 0) + (filas.length ? 1 : 0) };
  }

  function buscar(q, palabras) {
    var res = [];
    fichas().forEach(function (f) {
      var r = buscarEnFicha(f, q, palabras);
      if (r) res.push(r);
    });
    res.sort(function (a, b) { return b.puntaje - a.puntaje || String(a.ficha.label).localeCompare(String(b.ficha.label), 'es'); });
    return res;
  }

  /* ====================== PANEL DE RESULTADOS ====================== */
  function estilos() {
    if (document.getElementById('rpi-pdb-style')) return;
    var st = document.createElement('style');
    st.id = 'rpi-pdb-style';
    st.textContent = [
      '#pd-busqueda-resultados{margin:12px 0}',
      '.pdb-box{background:var(--color-background-primary,#fff);border:1px solid var(--color-border-secondary,#d7e2e1);border-radius:16px;padding:12px 14px;box-shadow:0 1px 2px rgba(15,23,42,.05)}',
      '.pdb-head{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--color-text-secondary,#66787c);margin-bottom:10px}',
      '.pdb-head i{font-size:16px;color:var(--navy,#0f6e8c)}',
      '.pdb-count{background:var(--navy,#0f6e8c);color:#fff;border-radius:99px;padding:1px 9px;font-size:11px}',
      '.pdb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:10px}',
      '.pdb-card{display:flex;align-items:center;gap:12px;padding:10px 12px;border:1px solid var(--color-border-secondary,#d7e2e1);border-radius:12px;background:var(--color-background-primary,#fff);cursor:pointer;text-align:left;font-family:inherit;color:var(--color-text-primary,#172428);width:100%;min-width:0;transition:border-color .15s,box-shadow .15s}',
      '.pdb-card:hover{border-color:var(--navy,#0f6e8c);box-shadow:0 8px 20px -10px rgba(15,23,42,.28)}',
      '.pdb-card:focus-visible{outline:2px solid var(--navy,#0f6e8c);outline-offset:-2px}',
      '.pdb-ico{flex:0 0 auto;width:40px;height:40px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:20px}',
      '.pdb-ico.is-excel,.pdb-chip.is-excel{background:#dcfce7;color:#15803d}',
      '.pdb-ico.is-pdf,.pdb-chip.is-pdf{background:#fee2e2;color:#b91c1c}',
      '.pdb-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}',
      '.pdb-title{font-size:13px;font-weight:700;line-height:1.3;overflow-wrap:anywhere}',
      '.pdb-title mark,.pdb-sub mark{background:#fde68a;color:inherit;border-radius:3px;padding:0 1px}',
      '.pdb-meta{display:flex;align-items:flex-start;gap:8px;min-width:0}',
      '.pdb-chip{flex:0 0 auto;font-size:10px;font-weight:800;letter-spacing:.06em;padding:2px 7px;border-radius:99px;margin-top:1px}',
      '.pdb-sub{font-size:11.5px;color:var(--color-text-secondary,#66787c);line-height:1.35;overflow-wrap:anywhere}',
      '.pdb-go{flex:0 0 auto;color:var(--color-text-secondary,#66787c);opacity:.6}',
      '.pdb-mas{font-size:12px;color:var(--color-text-secondary,#66787c);margin-top:8px}',
      '#pd-table-body tr.pdb-fila-hit td{background:#fef3c7 !important}',
      '#pd-table-body td.pdb-celda-hit{box-shadow:inset 0 0 0 2px #f59e0b}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function resaltar(texto, q) {
    var t = String(texto == null ? '' : texto), n = normalizar(t);
    if (!q || n.length !== t.length) return esc(t);
    var salida = '', pos = 0, i;
    while ((i = n.indexOf(q, pos)) >= 0) {
      salida += esc(t.slice(pos, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>';
      pos = i + q.length;
    }
    return salida + esc(t.slice(pos));
  }

  function contenedor() {
    var c = document.getElementById('pd-busqueda-resultados');
    if (c) return c;
    var barra = document.querySelector('.top-bar');
    if (!barra || !barra.parentNode) return null;
    c = document.createElement('div');
    c.id = 'pd-busqueda-resultados';
    c.style.display = 'none';
    barra.parentNode.insertBefore(c, barra.nextSibling);
    return c;
  }

  function detalle(r, q) {
    var partes = [];
    if (r.enNombre && r.ficha.type === 'pdf' && r.ficha.pdfName && normalizar(r.ficha.pdfName).indexOf(q) >= 0 && normalizar(r.ficha.label).indexOf(q) < 0) {
      partes.push('Archivo: ' + resaltar(r.ficha.pdfName, q));
    } else if (r.enNombre) {
      partes.push('Coincide en el nombre');
    }
    if (r.enDescripcion) partes.push('Coincide en la descripción');
    if (r.filas.length) {
      var f = r.ficha, fila = f.rows[r.filas[0]], frag = [];
      f.headers.forEach(function (h, k) {
        var v = fila[h];
        var esNumeracion = k === 0 && /^(#|no\.?|n[uú]m\.?|n°)$/i.test(String(h).trim());   // columna de numeración: no aporta
        if (!esNumeracion && frag.length < 3 && v != null && String(v).trim() !== '') frag.push(resaltar(recortar(v), q));
      });
      partes.push(r.filas.length + (r.filas.length === 1 ? ' coincidencia' : ' coincidencias') + ' en la tabla — fila ' + (r.filas[0] + 1) + ': ' + frag.join(' · '));
    }
    return partes.join('<br>');
  }

  function pintar(resultados, q) {
    var c = contenedor();
    if (!c) return;
    estilos();
    if (!resultados.length) { c.style.display = 'none'; c.innerHTML = ''; return; }
    var visibles = resultados.slice(0, MAX_RESULTADOS);
    var html = '<div class="pdb-box"><div class="pdb-head"><i class="ti ti-clipboard-list"></i> Procesos de Diseño <span class="pdb-count">' + resultados.length + '</span></div><div class="pdb-grid">';
    visibles.forEach(function (r, i) {
      var excel = r.ficha.type !== 'pdf';
      html += '<button type="button" class="pdb-card" data-pdb="' + i + '">' +
        '<span class="pdb-ico ' + (excel ? 'is-excel' : 'is-pdf') + '"><i class="ti ' + (excel ? 'ti-file-spreadsheet' : 'ti-file-type-pdf') + '"></i></span>' +
        '<span class="pdb-txt"><span class="pdb-title">' + resaltar(r.ficha.label, q) + '</span>' +
        '<span class="pdb-meta"><span class="pdb-chip ' + (excel ? 'is-excel' : 'is-pdf') + '">' + (excel ? 'EXCEL' : 'PDF') + '</span><span class="pdb-sub">' + detalle(r, q) + '</span></span></span>' +
        '<i class="ti ti-chevron-right pdb-go"></i></button>';
    });
    html += '</div>' + (resultados.length > visibles.length ? '<div class="pdb-mas">Se muestran ' + visibles.length + ' de ' + resultados.length + ' resultados. Escribe más palabras para afinar.</div>' : '') + '</div>';
    c.innerHTML = html;
    c.style.display = 'block';
    Array.prototype.forEach.call(c.querySelectorAll('.pdb-card'), function (b) {
      b.onclick = function () { abrir(visibles[parseInt(b.getAttribute('data-pdb'), 10)], q); };
    });
  }

  /* ====================== ABRIR LA FICHA ====================== */
  function marcarFila(r, q, palabras) {
    if (!r.filas.length) return;
    var tr = document.querySelectorAll('#pd-table-body tr')[r.filas[0]];
    if (!tr) return;
    tr.classList.add('pdb-fila-hit');
    Array.prototype.forEach.call(tr.children, function (td) {
      if (coincide(td.textContent + ' ' + Array.prototype.map.call(td.querySelectorAll('input'), function (i) { return i.value; }).join(' '), q, palabras)) td.classList.add('pdb-celda-hit');
    });
    try { tr.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { tr.scrollIntoView(); }
  }

  function abrir(r, q) {
    if (!r || typeof openProcesosDiseno !== 'function' || typeof openPdSubmodule !== 'function') return;
    var palabras = q.split(/\s+/).filter(Boolean);
    estilos();
    openProcesosDiseno();
    openPdSubmodule(r.ficha.id);
    setTimeout(function () { marcarFila(r, q, palabras); }, 250);
  }

  /* ====================== ENGANCHE CON EL BUSCADOR ====================== */
  window.pdBuscarGlobal = function () {
    try {
      var campo = document.getElementById('search-input');
      var q = campo ? normalizar(campo.value.trim()) : '';
      if (q.length < MIN_CARACTERES) { pintar([], q); return; }
      pintar(buscar(q, q.split(/\s+/).filter(Boolean)), q);
    } catch (e) { console.warn('[Búsqueda Procesos de Diseño]', e); }
  };
  window.pdBuscarEnFichas = function (texto) {
    var q = normalizar(String(texto || '').trim());
    return q ? buscar(q, q.split(/\s+/).filter(Boolean)) : [];
  };
})();
