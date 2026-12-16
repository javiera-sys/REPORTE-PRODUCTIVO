/* =====================================================================
   PROCESOS DE DISEÑO · EXTRAS  (js/diseno-extra.js)

   1) DESCRIPCIÓN de cada ficha (Excel o PDF): título, texto e imágenes que
      explican qué contiene o cuáles son las reglas. Se muestra debajo de
      "Insertar fila / columna" y antes de la tabla (Excel) o del visor (PDF).
      - Quien edita ve siempre el espacio para escribir.
      - Los invitados solo lo ven si hay algo escrito o alguna imagen.
      Se guarda dentro de la misma ficha (descTitulo, descTexto,
      descImagenes), así viaja con "Guardar en GitHub".

   2) COMPARTIR: botón con dos opciones
      - Archivo completo (PDF, o Excel original / con mis cambios).
      - Solo el enlace: al abrirlo se entra directo a Procesos de Diseño y a
        esa ficha (enlace con  #diseno=<id de la ficha>).
   ===================================================================== */
(function () {
  'use strict';

  var MAX_IMAGENES = 12;
  var MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  function toast(msg, tipo) {
    if (typeof showToast === 'function') showToast(msg, tipo || 'info'); else alert(msg);
  }
  function editando() { return (typeof isEditableMode !== 'undefined') && !!isEditableMode; }
  function fichaActual() {
    if (typeof getPdSubmodule !== 'function' || typeof pdCurrentSubmoduleId === 'undefined' || !pdCurrentSubmoduleId) return null;
    return getPdSubmodule(pdCurrentSubmoduleId);
  }
  function estado(msg) { if (typeof setPdStatus === 'function') setPdStatus(msg, 'ok'); }

  function estilos() {
    if (document.getElementById('rpi-pdx-style')) return;
    var st = document.createElement('style');
    st.id = 'rpi-pdx-style';
    st.textContent = [
      '#pd-desc-block{margin:0 0 12px}',
      '.pdx-card{background:var(--color-background-primary,#fff);border:1px solid var(--color-border-secondary,#d7e2e1);border-radius:12px;padding:12px 14px}',
      '.pdx-card h4{margin:0 0 6px;font-size:14px;color:var(--color-text-primary,#172428)}',
      '.pdx-texto{margin:0 0 8px;font-size:13px;line-height:1.5;color:var(--color-text-primary,#172428);white-space:pre-wrap;overflow-wrap:anywhere}',
      '.pdx-head{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;letter-spacing:.03em;text-transform:uppercase;color:var(--color-text-secondary,#66787c);margin-bottom:8px}',
      '.pdx-card .form-input{width:100%;margin-bottom:8px;box-sizing:border-box}',
      '.pdx-card textarea.form-input{resize:vertical;min-height:84px;font-family:inherit;line-height:1.45}',
      '.pdx-imgs{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}',
      '.pdx-img{position:relative;width:96px;height:96px;border-radius:10px;overflow:hidden;border:1px solid var(--color-border-secondary,#d7e2e1);background:#f1f5f6;cursor:zoom-in;flex-shrink:0}',
      '.pdx-img img{width:100%;height:100%;object-fit:cover;display:block}',
      '.pdx-img.pdx-grande{width:160px;height:160px}',
      '.pdx-quitar{position:absolute;top:3px;right:3px;width:24px;height:24px;border-radius:50%;border:none;background:rgba(15,23,42,.75);color:#fff;font-size:13px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}',
      '.pdx-add{width:96px;height:96px;border-radius:10px;border:1.5px dashed var(--color-border-secondary,#d7e2e1);background:transparent;color:var(--color-text-secondary,#66787c);font-size:12px;font-weight:700;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-family:inherit;flex-shrink:0}',
      '.pdx-add:hover{border-color:var(--navy,#0f6e8c);color:var(--navy,#0f6e8c)}',
      '.pdx-nota{font-size:11.5px;color:var(--color-text-secondary,#66787c);margin-top:8px}',
      '.pdx-share-box{width:440px !important;max-width:100%}',
      '.pdx-opcion{display:flex;align-items:flex-start;gap:12px;width:100%;text-align:left;padding:14px;border-radius:12px;border:1px solid var(--color-border-secondary,#d7e2e1);background:var(--color-background-primary,#fff);cursor:pointer;font-family:inherit;margin-bottom:10px;color:var(--color-text-primary,#172428)}',
      '.pdx-opcion:hover{border-color:var(--navy,#0f6e8c);background:var(--color-background-secondary,#f1f5f6)}',
      '.pdx-opcion i{font-size:22px;color:var(--navy,#0f6e8c);margin-top:2px}',
      '.pdx-opcion b{display:block;font-size:14px}',
      '.pdx-opcion small{display:block;font-size:12px;color:var(--color-text-secondary,#66787c);margin-top:2px;font-weight:500}',
      '.pdx-opcion[disabled]{opacity:.6;cursor:progress}',
      '.pdx-modo{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}',
      '.pdx-enlace{font-size:11.5px;color:var(--color-text-secondary,#66787c);word-break:break-all;margin:0 0 10px}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ====================== DESCRIPCIÓN DE LA FICHA ====================== */
  function leerArchivo(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result)); };
      r.onerror = function () { rej(new Error('No se pudo leer la imagen.')); };
      r.readAsDataURL(file);
    });
  }

  function miniatura(src, grande, onQuitar) {
    var d = document.createElement('div');
    d.className = 'pdx-img' + (grande ? ' pdx-grande' : '');
    var img = document.createElement('img');
    img.src = src; img.alt = 'Imagen de la descripción'; img.loading = 'lazy';
    d.appendChild(img);
    d.onclick = function () { if (typeof viewImage === 'function') viewImage(src); };
    if (onQuitar) {
      var q = document.createElement('button');
      q.type = 'button'; q.className = 'pdx-quitar'; q.title = 'Quitar imagen'; q.setAttribute('aria-label', 'Quitar imagen');
      q.innerHTML = '✕';
      q.onclick = function (e) { e.stopPropagation(); onQuitar(); };
      d.appendChild(q);
    }
    return d;
  }

  function contenedor(ficha) {
    var destino = document.getElementById(ficha.type === 'pdf' ? 'pd-pdf-viewer-wrap' : 'pd-table-wrap');
    if (!destino || !destino.parentNode) return null;
    var cont = document.getElementById('pd-desc-block');
    if (!cont) { cont = document.createElement('div'); cont.id = 'pd-desc-block'; }
    if (cont.nextSibling !== destino || cont.parentNode !== destino.parentNode) destino.parentNode.insertBefore(cont, destino);
    return cont;
  }

  function pintarDescripcion() {
    estilos();
    var f = fichaActual();
    var existente = document.getElementById('pd-desc-block');
    if (!f) { if (existente) { existente.style.display = 'none'; } return; }
    var cont = contenedor(f);
    if (!cont) return;

    var titulo = (f.descTitulo || '').trim(), texto = (f.descTexto || '').trim();
    var imgs = Array.isArray(f.descImagenes) ? f.descImagenes.filter(Boolean) : [];
    cont.innerHTML = '';

    if (!editando()) {
      if (!titulo && !texto && !imgs.length) { cont.style.display = 'none'; return; }   // invitado: nada si está vacío
      cont.style.display = 'block';
      var card = document.createElement('div'); card.className = 'pdx-card';
      if (titulo) { var h = document.createElement('h4'); h.textContent = titulo; card.appendChild(h); }
      if (texto) { var p = document.createElement('p'); p.className = 'pdx-texto'; p.textContent = texto; card.appendChild(p); }
      if (imgs.length) {
        var fila = document.createElement('div'); fila.className = 'pdx-imgs';
        imgs.forEach(function (src) { fila.appendChild(miniatura(src, true, null)); });
        card.appendChild(fila);
      }
      cont.appendChild(card);
      return;
    }

    // Modo edición: siempre visible
    cont.style.display = 'block';
    var ed = document.createElement('div'); ed.className = 'pdx-card';
    var cab = document.createElement('div'); cab.className = 'pdx-head';
    cab.innerHTML = '<i class="ti ti-info-circle"></i> Descripción de la ficha (qué contiene o cuáles son las reglas)';
    ed.appendChild(cab);

    var inT = document.createElement('input');
    inT.className = 'form-input'; inT.type = 'text'; inT.maxLength = 120; inT.id = 'pdx-titulo';
    inT.placeholder = 'Título (ej: Reglas de tolerancias)'; inT.value = f.descTitulo || '';
    inT.oninput = function () { f.descTitulo = inT.value; f.updatedAt = Date.now(); };
    inT.onchange = function () { estado('✅ Descripción actualizada. Presiona "Guardar en GitHub" para subirla.'); };
    ed.appendChild(inT);

    var tx = document.createElement('textarea');
    tx.className = 'form-input'; tx.id = 'pdx-texto'; tx.rows = 4; tx.maxLength = 4000;
    tx.placeholder = 'Describe qué contiene esta ficha o cuáles son las reglas…'; tx.value = f.descTexto || '';
    tx.oninput = function () { f.descTexto = tx.value; f.updatedAt = Date.now(); };
    tx.onchange = function () { estado('✅ Descripción actualizada. Presiona "Guardar en GitHub" para subirla.'); };
    ed.appendChild(tx);

    var fila2 = document.createElement('div'); fila2.className = 'pdx-imgs';
    imgs.forEach(function (src, i) {
      fila2.appendChild(miniatura(src, false, function () {
        if (!confirm('¿Quitar esta imagen de la descripción?')) return;
        f.descImagenes.splice(f.descImagenes.indexOf(src), 1);
        f.updatedAt = Date.now();
        estado('✅ Imagen quitada. Presiona "Guardar en GitHub" para aplicarlo.');
        pintarDescripcion();
      }));
    });
    var inFile = document.createElement('input');
    inFile.type = 'file'; inFile.accept = 'image/*'; inFile.multiple = true; inFile.style.display = 'none'; inFile.id = 'pdx-file';
    inFile.onchange = function () { agregarImagenes(f, inFile); };
    var add = document.createElement('button');
    add.type = 'button'; add.className = 'pdx-add'; add.id = 'pdx-add';
    add.innerHTML = '<i class="ti ti-photo-plus" style="font-size:22px"></i>Agregar imágenes';
    add.onclick = function () { inFile.click(); };
    if (imgs.length < MAX_IMAGENES) fila2.appendChild(add);
    ed.appendChild(fila2);
    ed.appendChild(inFile);

    var nota = document.createElement('div'); nota.className = 'pdx-nota';
    nota.textContent = 'Si dejas título, texto e imágenes vacíos, los invitados no verán este espacio. Los cambios se suben con "Guardar en GitHub".';
    ed.appendChild(nota);
    cont.appendChild(ed);
  }

  function agregarImagenes(f, input) {
    var archivos = Array.prototype.slice.call(input.files || []);
    input.value = '';
    if (!archivos.length) return;
    if (!Array.isArray(f.descImagenes)) f.descImagenes = [];
    var libres = MAX_IMAGENES - f.descImagenes.length;
    if (libres <= 0) { toast('Máximo ' + MAX_IMAGENES + ' imágenes por ficha.', 'warning'); return; }
    if (archivos.length > libres) { toast('Solo se agregarán ' + libres + ' imágenes (máximo ' + MAX_IMAGENES + ').', 'warning'); archivos = archivos.slice(0, libres); }
    var cadena = Promise.resolve(), agregadas = 0;
    archivos.forEach(function (file) {
      cadena = cadena.then(function () {
        if (!/^image\//.test(file.type)) { toast('"' + file.name + '" no es una imagen.', 'warning'); return; }
        return leerArchivo(file).then(function (dataUrl) {
          return (typeof compressImageDataUrl === 'function') ? compressImageDataUrl(dataUrl, 1600, 0.85) : dataUrl;
        }).then(function (comprimida) {
          f.descImagenes.push(comprimida); agregadas++;
        });
      }).catch(function (e) { toast((e && e.message) || 'No se pudo agregar la imagen.', 'error'); });
    });
    cadena.then(function () {
      if (agregadas) { f.updatedAt = Date.now(); estado('✅ ' + agregadas + ' imagen(es) agregada(s). Presiona "Guardar en GitHub" para subirlas.'); }
      pintarDescripcion();
    });
  }

  /* ====================== BOTÓN Y VENTANA DE COMPARTIR ====================== */
  function asegurarBotones() {
    var a = document.getElementById('pd-toolbar');
    if (a && !a.querySelector('.pdx-share-btn')) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btn-sm pdx-share-btn';
      b.innerHTML = '<i class="ti ti-share"></i> Compartir';
      b.onclick = abrirCompartir;
      var referencia = a.querySelector('[onclick*="exportPdExcelRebuilt"]');
      if (referencia && referencia.nextSibling) a.insertBefore(b, referencia.nextSibling); else a.appendChild(b);
    }
    var p = document.getElementById('pd-pdf-toolbar');
    if (p && !p.querySelector('.pdx-share-btn')) {
      var c = document.createElement('button');
      c.type = 'button'; c.className = 'btn btn-sm pdx-share-btn';
      c.innerHTML = '<i class="ti ti-share"></i> Compartir';
      c.onclick = abrirCompartir;
      var dl = document.getElementById('pd-pdf-download-btn');
      if (dl && dl.nextSibling) p.insertBefore(c, dl.nextSibling); else p.appendChild(c);
    }
  }

  function enlaceDe(id) {
    return location.origin + location.pathname + '#diseno=' + encodeURIComponent(id);
  }

  function nombreSeguro(nombre, ext) {
    var n = String(nombre || 'ficha').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'ficha';
    return new RegExp('\\' + ext + '$', 'i').test(n) ? n : n + ext;
  }

  // Prepara el archivo a compartir. modo (solo Excel): 'original' | 'cambios'
  function prepararArchivo(f, modo) {
    if (f.type === 'pdf') {
      if (!f.pdfContent) return Promise.reject(new Error('Esta ficha todavía no tiene un PDF cargado.'));
      return pdGetBlob(f.pdfContent, 'application/pdf').then(function (blob) {
        return new File([blob], nombreSeguro(f.pdfName || f.label, '.pdf'), { type: 'application/pdf' });
      });
    }
    if (modo !== 'cambios' && f.excelOriginal) {
      return pdGetBlob(f.excelOriginal, MIME_XLSX).then(function (blob) {
        return new File([blob], nombreSeguro(f.excelOriginalName || f.label, '.xlsx'), { type: MIME_XLSX });
      });
    }
    if (!f.rows || !f.rows.length) return Promise.reject(new Error('Esta ficha todavía no tiene datos de Excel.'));
    if (typeof pdTieneImagenes === 'function' && pdTieneImagenes(f) && typeof pdConstruirXlsxConImagenes === 'function') {
      return pdConstruirXlsxConImagenes(f).then(function (r) {
        return new File([r.blob], nombreSeguro(f.label, '.xlsx'), { type: MIME_XLSX });
      });
    }
    if (typeof XLSX === 'undefined') return Promise.reject(new Error('No se pudo cargar la librería de Excel. Revisa tu conexión a internet.'));
    var ws = XLSX.utils.json_to_sheet(typeof pdFilasLimpias === 'function' ? pdFilasLimpias(f) : f.rows, { header: f.headers });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, String(f.label).slice(0, 31));
    var out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    return Promise.resolve(new File([out], nombreSeguro(f.label, '.xlsx'), { type: MIME_XLSX }));
  }

  var archivoListo = null;      // promesa del archivo ya preparado (para compartir sin esperas)
  var modoExcel = 'original';

  function precargar(f) {
    archivoListo = prepararArchivo(f, modoExcel);
    archivoListo.catch(function () { /* el error se muestra al pulsar la opción */ });
  }

  function construirVentana() {
    if (document.getElementById('pdx-share-modal')) return;
    estilos();
    var m = document.createElement('div');
    m.className = 'modal-bg'; m.id = 'pdx-share-modal';
    m.innerHTML =
      '<div class="modal pdx-share-box" onclick="event.stopPropagation()">' +
        '<div class="modal-header"><h2 id="pdx-share-titulo"><i class="ti ti-share"></i> Compartir</h2>' +
        '<button type="button" class="btn-ghost btn" id="pdx-share-x"><i class="ti ti-x"></i></button></div>' +
        '<p class="pdx-enlace" id="pdx-share-enlace"></p>' +
        '<div class="pdx-modo" id="pdx-share-modo" style="display:none">' +
          '<label class="radio-opt selected" id="pdx-modo-original"><input type="radio" name="pdx-modo" value="original" checked> Excel original</label>' +
          '<label class="radio-opt" id="pdx-modo-cambios"><input type="radio" name="pdx-modo" value="cambios"> Excel con mis cambios</label>' +
        '</div>' +
        '<button type="button" class="pdx-opcion" id="pdx-opt-archivo"><i class="ti ti-paperclip"></i><span><b id="pdx-opt-archivo-t">Compartir archivo completo</b><small id="pdx-opt-archivo-s"></small></span></button>' +
        '<button type="button" class="pdx-opcion" id="pdx-opt-enlace"><i class="ti ti-link"></i><span><b>Compartir solo el enlace</b><small>Quien lo abra entra directo a Procesos de Diseño y a esta ficha.</small></span></button>' +
        '<div class="form-footer"><button type="button" class="btn" id="pdx-share-cancelar">Cancelar</button></div>' +
      '</div>';
    document.body.appendChild(m);
    document.getElementById('pdx-share-x').onclick = cerrarCompartir;
    document.getElementById('pdx-share-cancelar').onclick = cerrarCompartir;
    m.onclick = function (e) { if (e.target === m) cerrarCompartir(); };
    document.getElementById('pdx-opt-archivo').onclick = compartirArchivo;
    document.getElementById('pdx-opt-enlace').onclick = compartirEnlace;
    ['original', 'cambios'].forEach(function (k) {
      document.getElementById('pdx-modo-' + k).onclick = function () {
        modoExcel = k;
        document.getElementById('pdx-modo-original').classList.toggle('selected', k === 'original');
        document.getElementById('pdx-modo-cambios').classList.toggle('selected', k === 'cambios');
        document.querySelector('#pdx-share-modo input[value="' + k + '"]').checked = true;
        var f = fichaActual(); if (f) precargar(f);
      };
    });
  }

  function cerrarCompartir() {
    var m = document.getElementById('pdx-share-modal');
    if (m) m.classList.remove('open');
  }

  function abrirCompartir() {
    var f = fichaActual();
    if (!f) return;
    construirVentana();
    var esPdf = f.type === 'pdf';
    modoExcel = 'original';
    document.getElementById('pdx-share-titulo').innerHTML = '<i class="ti ti-share"></i> ';
    document.getElementById('pdx-share-titulo').appendChild(document.createTextNode('Compartir «' + f.label + '»'));
    document.getElementById('pdx-share-enlace').textContent = enlaceDe(f.id);
    document.getElementById('pdx-opt-archivo-t').textContent = esPdf ? 'Compartir el PDF completo' : 'Compartir el Excel completo';
    document.getElementById('pdx-opt-archivo-s').textContent = esPdf ? 'Se envía el archivo PDF.' : 'Se envía el archivo de Excel.';
    var conOriginal = !esPdf && !!f.excelOriginal;
    var modo = document.getElementById('pdx-share-modo');
    modo.style.display = conOriginal ? 'flex' : 'none';
    document.getElementById('pdx-modo-original').classList.add('selected');
    document.getElementById('pdx-modo-cambios').classList.remove('selected');
    modo.querySelector('input[value="original"]').checked = true;
    document.getElementById('pdx-opt-archivo').disabled = false;
    document.getElementById('pdx-opt-enlace').disabled = false;
    precargar(f);
    document.getElementById('pdx-share-modal').classList.add('open');
  }

  function descargarArchivo(file) {
    var url = URL.createObjectURL(file);
    var a = document.createElement('a');
    a.href = url; a.download = file.name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function compartirArchivo() {
    var f = fichaActual(); if (!f) return;
    var btn = document.getElementById('pdx-opt-archivo');
    btn.disabled = true;
    (archivoListo || prepararArchivo(f, modoExcel)).then(function (file) {
      if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        return navigator.share({ files: [file], title: f.label }).then(function () { cerrarCompartir(); });
      }
      descargarArchivo(file);
      cerrarCompartir();
      toast('Tu navegador no permite compartir archivos directamente. Se descargó "' + file.name + '"; adjúntalo en WhatsApp o en tu correo.', 'info');
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return;                      // la persona canceló el menú de compartir
      toast((e && e.message) || 'No se pudo compartir el archivo.', 'error');
    }).then(function () { btn.disabled = false; });
  }

  function compartirEnlace() {
    var f = fichaActual(); if (!f) return;
    var url = enlaceDe(f.id);
    if (navigator.share) {
      navigator.share({ title: f.label, text: 'Procesos de Diseño: ' + f.label, url: url })
        .then(function () { cerrarCompartir(); })
        .catch(function (e) { if (!e || e.name !== 'AbortError') copiarEnlace(url); });
      return;
    }
    copiarEnlace(url);
  }

  function copiarEnlace(url) {
    var listo = function () { cerrarCompartir(); toast('🔗 Enlace copiado. Pégalo donde quieras compartirlo.', 'success'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(listo).catch(function () { window.prompt('Copia el enlace:', url); cerrarCompartir(); });
    } else {
      window.prompt('Copia el enlace:', url); cerrarCompartir();
    }
  }

  /* ====================== ENLACE DIRECTO A LA FICHA ====================== */
  function idDeEnlace() {
    var m = /[#&]diseno=([^&]+)/.exec(location.hash || '');
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch (e) { return null; }
  }

  function abrirDesdeEnlace() {
    var id = idDeEnlace();
    if (!id) return;
    var inicio = Date.now();
    (function intentar() {
      var d = (typeof data !== 'undefined') ? data : null;
      var lista = d && d.procesosDiseno && Array.isArray(d.procesosDiseno.submodules) ? d.procesosDiseno.submodules : null;
      if (lista && lista.some(function (s) { return s.id === id; })) {
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* nada */ }
        openProcesosDiseno();
        openPdSubmodule(id);
        return;
      }
      var cargado = d && Array.isArray(d.naves) && d.naves.length > 0;
      if (cargado && Date.now() - inicio > 1500) {
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* nada */ }
        toast('La ficha del enlace ya no existe o no está disponible.', 'warning');
        return;
      }
      if (Date.now() - inicio > 30000) {
        toast('No se pudo abrir la ficha del enlace. Revisa tu conexión e intenta de nuevo.', 'warning');
        return;
      }
      setTimeout(intentar, 300);
    })();
  }

  /* ====================== ENGANCHE CON app.js ====================== */
  // app.js llama a esta función al final de renderPdView()
  window.pdRenderDescripcion = function () {
    try { asegurarBotones(); pintarDescripcion(); } catch (e) { console.warn('[Procesos de Diseño] extras:', e); }
  };
  window.pdAbrirCompartir = abrirCompartir;
  window.pdEnlaceFicha = enlaceDe;

  window.addEventListener('hashchange', abrirDesdeEnlace);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', abrirDesdeEnlace);
  else abrirDesdeEnlace();
})();
