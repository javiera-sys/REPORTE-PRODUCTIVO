/* =====================================================================
   PROCESOS DE DISEÑO · IMÁGENES DE EXCEL  (js/diseno-imagenes.js)

   SOLO afecta a las tablas de Excel de Procesos de Diseño.

   1) IMPORTAR: al importar un .xlsx, además de las celdas se leen las
      imágenes del archivo (flotantes sobre una celda o "imagen en celda"),
      se detecta a qué fila y columna pertenece cada una y se guardan junto
      a su fila:  fila.__imgs = { "ENCABEZADO": [ {src, w, h, ew, eh} ] }
      Varias imágenes por celda se conservan todas.
   2) VER: las imágenes se muestran dentro de su celda, sin deformarse, y
      al tocarlas se abren en grande.
   3) EXPORTAR: "Exportar con mis cambios" genera un .xlsx que conserva las
      imágenes en la misma fila y columna (con la librería ExcelJS, que se
      descarga solo cuando hace falta).
   4) NO SE PIERDEN: al volver a importar, las imágenes de filas que
      coinciden con las anteriores se conservan y las nuevas se suman sin
      duplicarse. Al guardar en GitHub se suben como archivos (data/images).
   ===================================================================== */
(function () {
  'use strict';

  var NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var MAX_BYTES_SIN_COMPRIMIR = 350 * 1024;
  var MAX_TOTAL_BYTES = 40 * 1024 * 1024;
  var MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
  var EXCELJS_URLS = [
    'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(msg, tipo) { if (typeof showToast === 'function') showToast(msg, tipo || 'info'); }
  function editando() { return (typeof isEditableMode !== 'undefined') && !!isEditableMode; }
  function fichaActual() {
    if (typeof getPdSubmodule !== 'function' || typeof pdCurrentSubmoduleId === 'undefined' || !pdCurrentSubmoduleId) return null;
    return getPdSubmodule(pdCurrentSubmoduleId);
  }
  function estado(msg, tipo) { if (typeof setPdStatus === 'function') setPdStatus(msg, tipo || 'ok'); }

  /* ====================== LECTURA DEL ARCHIVO XLSX ====================== */
  function xml(texto) { return new DOMParser().parseFromString(texto, 'application/xml'); }
  function porNombre(el, local) { return Array.prototype.slice.call(el.getElementsByTagNameNS('*', local)); }
  function hijosDe(el, local) {
    return Array.prototype.filter.call(el.childNodes, function (n) { return n.nodeType === 1 && n.localName === local; });
  }
  function atributo(el, nombre) { return el ? el.getAttribute(nombre) : null; }
  function atributoR(el, nombre) {
    return el.getAttributeNS(NS_R, nombre) || el.getAttribute('r:' + nombre);
  }
  function entero(v, def) { var n = parseInt(v, 10); return isNaN(n) ? (def || 0) : n; }

  function resolver(base, destino) {
    if (!destino) return null;
    if (destino.charAt(0) === '/') return destino.slice(1);
    var partes = (base + destino).split('/'), salida = [];
    partes.forEach(function (p) { if (p === '..') salida.pop(); else if (p && p !== '.') salida.push(p); });
    return salida.join('/');
  }
  function carpetaDe(ruta) { return ruta.slice(0, ruta.lastIndexOf('/') + 1); }
  function rutaRels(ruta) { return carpetaDe(ruta) + '_rels/' + ruta.slice(ruta.lastIndexOf('/') + 1) + '.rels'; }

  function decodificarCelda(ref) {
    var m = /^([A-Z]+)(\d+)$/.exec(String(ref || '').toUpperCase());
    if (!m) return null;
    var col = 0;
    for (var i = 0; i < m[1].length; i++) col = col * 26 + (m[1].charCodeAt(i) - 64);
    return { col: col - 1, fila: parseInt(m[2], 10) - 1 };
  }

  function leerRelaciones(zip, rutaParte) {
    var f = zip.file(rutaRels(rutaParte));
    if (!f) return Promise.resolve({});
    return f.async('string').then(function (t) {
      var doc = xml(t), mapa = {}, base = carpetaDe(rutaParte);
      porNombre(doc, 'Relationship').forEach(function (r) {
        var modo = r.getAttribute('TargetMode');
        mapa[r.getAttribute('Id')] = { tipo: r.getAttribute('Type') || '', destino: modo === 'External' ? null : resolver(base, r.getAttribute('Target')) };
      });
      return mapa;
    });
  }

  function textoDe(zip, ruta) {
    var f = zip.file(ruta);
    return f ? f.async('string') : Promise.resolve(null);
  }

  // Devuelve [{fila, col, media, recorte, ew, eh}] de la PRIMERA hoja
  function leerAnclas(zip) {
    var resultado = { items: [], omitidas: 0 };
    return textoDe(zip, 'xl/workbook.xml').then(function (wbTxt) {
      if (!wbTxt) return resultado;
      var wbDoc = xml(wbTxt), hoja = porNombre(wbDoc, 'sheet')[0];
      if (!hoja) return resultado;
      var rid = atributoR(hoja, 'id');
      return leerRelaciones(zip, 'xl/workbook.xml').then(function (rels) {
        var rutaHoja = rels[rid] && rels[rid].destino;
        if (!rutaHoja) return resultado;
        return leerRelaciones(zip, rutaHoja).then(function (relsHoja) {
          var tareas = [];
          // --- imágenes flotantes (dibujo de la hoja)
          Object.keys(relsHoja).forEach(function (id) {
            if (/\/drawing$/.test(relsHoja[id].tipo) && relsHoja[id].destino) {
              tareas.push(leerDibujo(zip, relsHoja[id].destino, resultado));
            }
          });
          // --- imágenes dentro de la celda (Excel 365: "Colocar en celda")
          tareas.push(leerImagenesEnCelda(zip, rutaHoja, resultado));
          return Promise.all(tareas).then(function () { return resultado; });
        });
      });
    });
  }

  function leerDibujo(zip, rutaDibujo, resultado) {
    return Promise.all([textoDe(zip, rutaDibujo), leerRelaciones(zip, rutaDibujo)]).then(function (r) {
      if (!r[0]) return;
      var doc = xml(r[0]), rels = r[1];
      Array.prototype.forEach.call(doc.documentElement.childNodes, function (anc) {
        if (anc.nodeType !== 1) return;
        var tipo = anc.localName;
        if (tipo !== 'twoCellAnchor' && tipo !== 'oneCellAnchor') {
          if (tipo === 'absoluteAnchor' && porNombre(anc, 'pic').length) resultado.omitidas += porNombre(anc, 'pic').length;
          return;
        }
        var desde = hijosDe(anc, 'from')[0];
        if (!desde) return;
        var val = function (n) { var e = hijosDe(desde, n)[0]; return e ? entero(e.textContent, 0) : 0; };
        var col = val('col'), fila = val('row');
        var extAnc = hijosDe(anc, 'ext')[0];
        porNombre(anc, 'pic').forEach(function (pic) {
          var blip = porNombre(pic, 'blip')[0];
          if (!blip) return;
          var idR = atributoR(blip, 'embed');
          var rel = idR && rels[idR];
          if (!rel || !rel.destino) return;
          var recorteEl = porNombre(pic, 'srcRect')[0], recorte = null;
          if (recorteEl) {
            var rc = { l: entero(recorteEl.getAttribute('l')) / 100000, t: entero(recorteEl.getAttribute('t')) / 100000, r: entero(recorteEl.getAttribute('r')) / 100000, b: entero(recorteEl.getAttribute('b')) / 100000 };
            if (rc.l > 0 || rc.t > 0 || rc.r > 0 || rc.b > 0) recorte = rc;
          }
          var xfrm = porNombre(pic, 'xfrm')[0], ext = xfrm ? hijosDe(xfrm, 'ext')[0] : null;
          if (!ext) ext = extAnc;
          var ew = ext ? Math.round(entero(ext.getAttribute('cx')) / 9525) : 0;
          var eh = ext ? Math.round(entero(ext.getAttribute('cy')) / 9525) : 0;
          resultado.items.push({ fila: fila, col: col, media: rel.destino, recorte: recorte, ew: ew, eh: eh });
        });
      });
    });
  }

  function leerImagenesEnCelda(zip, rutaHoja, resultado) {
    var rv = 'xl/richData/rdrichvalue.xml', rs = 'xl/richData/rdrichvaluestructure.xml', rr = 'xl/richData/richValueRel.xml', md = 'xl/metadata.xml';
    if (!zip.file(rv) || !zip.file(rr) || !zip.file(md)) return Promise.resolve();
    return Promise.all([textoDe(zip, rutaHoja), textoDe(zip, md), textoDe(zip, rv), textoDe(zip, rs), textoDe(zip, rr), leerRelaciones(zip, rr)]).then(function (p) {
      if (!p[0] || !p[1] || !p[2] || !p[4]) return;
      var hojaDoc = xml(p[0]), metaDoc = xml(p[1]), valDoc = xml(p[2]), estDoc = p[3] ? xml(p[3]) : null, relDoc = xml(p[4]), rels = p[5];

      var valueMeta = porNombre(metaDoc, 'valueMetadata')[0];
      var bksVm = valueMeta ? hijosDe(valueMeta, 'bk') : [];
      var futuro = porNombre(metaDoc, 'futureMetadata').filter(function (f) { return f.getAttribute('name') === 'XLRICHVALUE'; })[0];
      var bksFuturo = futuro ? hijosDe(futuro, 'bk') : [];

      var estructuras = estDoc ? porNombre(estDoc, 's').map(function (s) {
        return hijosDe(s, 'k').map(function (k) { return k.getAttribute('n'); });
      }) : [];
      var valores = porNombre(valDoc, 'rv');
      var relIds = porNombre(relDoc, 'rel').map(function (e) { return atributoR(e, 'id'); });

      porNombre(hojaDoc, 'c').forEach(function (c) {
        if (!c.hasAttribute('vm')) return;
        var pos = decodificarCelda(c.getAttribute('r'));
        if (!pos) return;
        var bk = bksVm[entero(c.getAttribute('vm'), 1) - 1];
        var rc = bk ? hijosDe(bk, 'rc')[0] : null;
        if (!rc) return;
        var fb = bksFuturo[entero(rc.getAttribute('v'), 0)];
        var rvb = fb ? porNombre(fb, 'rvb')[0] : null;
        if (!rvb) return;
        var rvEl = valores[entero(rvb.getAttribute('i'), 0)];
        if (!rvEl) return;
        var claves = estructuras[entero(rvEl.getAttribute('s'), 0)] || [];
        var idx = claves.indexOf('_rvRel:LocalImageIdentifier');
        if (idx < 0) idx = 0;
        var vs = hijosDe(rvEl, 'v');
        if (!vs[idx]) return;
        var rid = relIds[entero(vs[idx].textContent, 0)];
        var rel = rid && rels[rid];
        if (!rel || !rel.destino) return;
        resultado.items.push({ fila: pos.fila, col: pos.col, media: rel.destino, recorte: null, ew: 0, eh: 0, enCelda: true });
      });
    });
  }

  /* ====================== PROCESO DE IMÁGENES ====================== */
  function cargarImagen(src) {
    return new Promise(function (res) {
      var im = new Image();
      var t = setTimeout(function () { res(null); }, 8000);
      im.onload = function () { clearTimeout(t); res(im); };
      im.onerror = function () { clearTimeout(t); res(null); };
      im.src = src;
    });
  }

  function aCanvasDataUrl(im, recorte, mime) {
    var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    var sx = 0, sy = 0, sw = w, sh = h;
    if (recorte) {
      sx = Math.round(w * recorte.l); sy = Math.round(h * recorte.t);
      sw = Math.max(1, Math.round(w * (1 - recorte.l - recorte.r))); sh = Math.max(1, Math.round(h * (1 - recorte.t - recorte.b)));
    }
    var cv = document.createElement('canvas'); cv.width = sw; cv.height = sh;
    cv.getContext('2d').drawImage(im, sx, sy, sw, sh, 0, 0, sw, sh);
    var salida = cv.toDataURL(mime === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9);
    return { src: salida, w: sw, h: sh };
  }

  // Convierte un medio del xlsx en {src,w,h} listo para guardar (o null si no se puede mostrar)
  function prepararMedio(zip, ruta, recorte, cache) {
    var clave = ruta + '|' + (recorte ? [recorte.l, recorte.t, recorte.r, recorte.b].join(',') : '');
    if (cache[clave]) return cache[clave];
    var p = (function () {
      var ext = (ruta.split('.').pop() || '').toLowerCase();
      var mime = MIME[ext];
      var archivo = zip.file(ruta);
      if (!archivo) return Promise.resolve(null);
      return archivo.async('base64').then(function (b64) {
        var dataUrl = 'data:' + (mime || 'application/octet-stream') + ';base64,' + b64;
        var bytes = Math.floor(b64.length * 0.75);
        var directos = (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/gif' || mime === 'image/webp');
        return cargarImagen(dataUrl).then(function (im) {
          if (!im) return null;                                       // formato que el navegador no muestra (EMF, WMF, TIFF...)
          var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
          if (directos && !recorte && bytes <= MAX_BYTES_SIN_COMPRIMIR) return { src: dataUrl, w: w, h: h };
          if (directos && !recorte && mime === 'image/gif') return { src: dataUrl, w: w, h: h };
          try {
            var salida = aCanvasDataUrl(im, recorte, mime);
            if (!recorte && typeof compressImageDataUrl === 'function' && mime !== 'image/png') {
              return compressImageDataUrl(salida.src, 1800, 0.88).then(function (c) { return { src: c, w: salida.w, h: salida.h }; });
            }
            return salida;
          } catch (e) { return directos && !recorte ? { src: dataUrl, w: w, h: h } : null; }
        });
      });
    })();
    cache[clave] = p;
    return p;
  }

  function extraerImagenes(buffer) {
    if (typeof JSZip === 'undefined') return Promise.reject(new Error('JSZip no está disponible'));
    return JSZip.loadAsync(buffer).then(function (zip) {
      return leerAnclas(zip).then(function (anclas) {
        var cache = {}, salida = { imagenes: [], sinFormato: 0, omitidas: anclas.omitidas, bytes: 0 };
        var cadena = Promise.resolve();
        anclas.items.forEach(function (it) {
          cadena = cadena.then(function () {
            return prepararMedio(zip, it.media, it.recorte, cache).then(function (m) {
              if (!m) { salida.sinFormato++; return; }
              salida.bytes += m.src.length;
              salida.imagenes.push({ fila: it.fila, col: it.col, src: m.src, w: m.w, h: m.h, ew: it.ew, eh: it.eh });
            });
          });
        });
        return cadena.then(function () { return salida; });
      });
    });
  }

  /* ====================== IMPORTACIÓN (enganche con app.js) ====================== */
  function firmaFila(fila, headers) {
    return headers.map(function (h) { return String(fila[h] == null ? '' : fila[h]); }).join('\u241F');
  }
  function mismaImagen(a, b) {
    if (a.src === b.src) return true;
    var d = function (x, y) { return Math.abs((x || 0) - (y || 0)) <= 1; };
    return !!(a.w && a.h && d(a.w, b.w) && d(a.h, b.h) && d(a.ew, b.ew) && d(a.eh, b.eh));
  }
  function agregarSinDuplicar(fila, col, img) {
    if (!fila.__imgs || typeof fila.__imgs !== 'object') fila.__imgs = {};
    if (!Array.isArray(fila.__imgs[col])) fila.__imgs[col] = [];
    var existe = fila.__imgs[col].some(function (x) { return mismaImagen(x, img); });
    if (existe) return false;
    fila.__imgs[col].push(img);
    return true;
  }

  // sm: ficha | buffer: bytes del archivo | ws: hoja leída por XLSX | filasHoja: matriz de la hoja
  // filasPrevias: filas que había antes de importar | headers: encabezados nuevos
  window.pdImportarImagenesExcel = function (sm, buffer, ws, filasHoja, filasPrevias, headers) {
    estilos();
    var nuevas = sm.rows;

    // 1) Conserva SIEMPRE las imágenes de filas que ya existían (misma información en la fila)
    var conservadas = 0;
    try {
      var previas = {};
      (filasPrevias || []).forEach(function (f) {
        if (f && f.__imgs) { var k = firmaFila(f, headers); (previas[k] = previas[k] || []).push(f); }
      });
      nuevas.forEach(function (f) {
        var k = firmaFila(f, headers), lista = previas[k];
        if (lista && lista.length) {
          var vieja = lista.shift();
          headers.forEach(function (h) {
            if (Array.isArray(vieja.__imgs[h]) && vieja.__imgs[h].length) {
              if (!f.__imgs) f.__imgs = {};
              f.__imgs[h] = vieja.__imgs[h].slice();
              conservadas += vieja.__imgs[h].length;
            }
          });
        }
      });
    } catch (e) { console.warn('[Imágenes Excel] no se pudieron conservar las anteriores:', e); }

    // 2) Lee las imágenes del archivo nuevo
    var base = { r: 0, c: 0 };
    if (ws && ws['!ref'] && typeof XLSX !== 'undefined') { var rango = XLSX.utils.decode_range(ws['!ref']); base = { r: rango.s.r, c: rango.s.c }; }
    var mapaFilas = {}, idx = 0;
    for (var i = 1; i < filasHoja.length; i++) {
      var r = filasHoja[i];
      if (!r || r.every(function (c) { return String(c || '').trim() === ''; })) continue;
      mapaFilas[base.r + i] = idx++;
    }

    // Los .xls antiguos no son ZIP y no traen imágenes legibles: solo se conservan las anteriores
    var cab = new Uint8Array(buffer, 0, 2);
    if (!(cab[0] === 0x50 && cab[1] === 0x4B)) {
      if (conservadas && typeof renderPdTable === 'function') renderPdTable();
      return Promise.resolve({ agregadas: 0, conservadas: conservadas, omitidas: 0 });
    }

    return extraerImagenes(buffer).then(function (res) {
      var agregadas = 0, sinFila = 0, sinColumna = 0, enEncabezado = 0;
      res.imagenes.forEach(function (im) {
        if (im.fila === base.r) { enEncabezado++; return; }
        var di = mapaFilas[im.fila];
        if (di === undefined) { sinFila++; return; }
        var ci = im.col - base.c;
        if (ci < 0 || ci >= headers.length) { sinColumna++; return; }
        var fila = nuevas[di];
        if (!fila || sm.rows !== nuevas) return;
        if (agregarSinDuplicar(fila, headers[ci], { src: im.src, w: im.w, h: im.h, ew: im.ew, eh: im.eh })) agregadas++;
      });
      if (sm.rows === nuevas && fichaActual() === sm && typeof renderPdTable === 'function') renderPdTable();
      var partes = [];
      if (agregadas) partes.push('🖼️ ' + agregadas + ' imagen(es) importada(s) del Excel');
      if (conservadas) partes.push(conservadas + ' imagen(es) anterior(es) conservada(s)');
      var omit = sinFila + sinColumna + enEncabezado + res.sinFormato + res.omitidas;
      if (omit) partes.push(omit + ' imagen(es) no se pudieron ubicar en una celda de datos o tienen un formato no compatible');
      if (res.bytes > MAX_TOTAL_BYTES) partes.push('⚠️ las imágenes son muy pesadas; considera reducirlas en el Excel');
      if (partes.length) {
        var el = document.getElementById('pd-status');
        var previo = el && el.textContent ? el.textContent + '\n' : '';
        estado(previo + partes.join(' · ') + '.', omit && !agregadas ? 'info' : 'ok');
      }
      return { agregadas: agregadas, conservadas: conservadas, omitidas: omit };
    }).catch(function (e) {
      console.warn('[Imágenes Excel] no se pudieron leer las imágenes:', e);
      if (conservadas) renderPdTable();
      estado('⚠️ Los datos se importaron, pero no se pudieron leer las imágenes del archivo.', 'info');
    });
  };

  /* ====================== VISUALIZACIÓN EN LA TABLA ====================== */
  function estilos() {
    if (document.getElementById('rpi-pdi-style')) return;
    var st = document.createElement('style');
    st.id = 'rpi-pdi-style';
    st.textContent = [
      '.pdi-wrap{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;align-items:flex-start}',
      '.pdi-item{position:relative;display:inline-block;line-height:0}',
      '.pdi-img{display:block;max-width:150px;max-height:96px;width:auto;height:auto;object-fit:contain;border-radius:6px;border:1px solid var(--color-border-tertiary,#e6eeed);background:#fff;cursor:zoom-in}',
      '.pdi-quitar{position:absolute;top:2px;right:2px;width:20px;height:20px;border-radius:50%;border:none;background:rgba(15,23,42,.75);color:#fff;font-size:11px;line-height:1;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center}',
      '@media (max-width:640px){.pdi-img{max-width:110px;max-height:72px}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  window.pdHtmlImagenesCelda = function (fila, h) {
    if (!fila || !fila.__imgs || !Array.isArray(fila.__imgs[h]) || !fila.__imgs[h].length) return '';
    estilos();
    var sm = fichaActual();
    if (!sm) return '';
    var c = sm.headers.indexOf(h), r = sm.rows.indexOf(fila);
    if (c < 0 || r < 0) return '';
    var ed = editando();
    return '<div class="pdi-wrap">' + fila.__imgs[h].map(function (im, k) {
      return '<span class="pdi-item"><img class="pdi-img" src="' + esc(im.src) + '" alt="Imagen de la celda" loading="lazy" onclick="pdVerImagen(' + r + ',' + c + ',' + k + ')">' +
        (ed ? '<button type="button" class="pdi-quitar" title="Quitar imagen" aria-label="Quitar imagen" onclick="pdQuitarImagen(' + r + ',' + c + ',' + k + ')">✕</button>' : '') +
        '</span>';
    }).join('') + '</div>';
  };

  function imagenDe(r, c, k) {
    var sm = fichaActual();
    if (!sm || !sm.rows[r] || !sm.headers[c]) return null;
    var lista = sm.rows[r].__imgs && sm.rows[r].__imgs[sm.headers[c]];
    return lista && lista[k] ? { sm: sm, lista: lista, img: lista[k] } : null;
  }
  window.pdVerImagen = function (r, c, k) {
    var d = imagenDe(r, c, k);
    if (d && typeof viewImage === 'function') viewImage(d.img.src);
  };
  window.pdQuitarImagen = function (r, c, k) {
    if (!editando()) return;
    var d = imagenDe(r, c, k);
    if (!d) return;
    if (!confirm('¿Quitar esta imagen de la celda?')) return;
    d.lista.splice(k, 1);
    if (!d.lista.length) delete d.sm.rows[r].__imgs[d.sm.headers[c]];
    d.sm.updatedAt = Date.now();
    renderPdTable();
    estado('✅ Imagen quitada. Presiona "Guardar cambios del Excel" para aplicarlo.');
  };

  window.pdTieneImagenes = function (sm) {
    return !!(sm && Array.isArray(sm.rows) && sm.rows.some(function (f) {
      return f && f.__imgs && Object.keys(f.__imgs).some(function (h) { return Array.isArray(f.__imgs[h]) && f.__imgs[h].length; });
    }));
  };

  // Filas solo con sus columnas (sin datos internos) para exportar sin contaminar el Excel
  window.pdFilasLimpias = function (sm) {
    return sm.rows.map(function (f) {
      var o = {};
      sm.headers.forEach(function (h) { if (Object.prototype.hasOwnProperty.call(f, h)) o[h] = f[h]; });
      return o;
    });
  };

  /* ====================== EXPORTACIÓN CON IMÁGENES ====================== */
  function nombreHoja(txt) {
    return String(txt || 'Hoja1').replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 31) || 'Hoja1';
  }
  function tamanoMostrado(im) {
    var w = im.ew > 0 ? im.ew : im.w, h = im.eh > 0 ? im.eh : im.h;
    if (!(w > 0 && h > 0)) { w = im.w || 100; h = im.h || 100; }
    var s = Math.min(1, 240 / w, 170 / h);
    return { w: Math.max(8, Math.round(w * s)), h: Math.max(8, Math.round(h * s)) };
  }
  function extDeDataUrl(src) {
    var m = /^data:image\/(png|jpeg|jpg|gif|webp|bmp)/i.exec(src);
    var e = m ? m[1].toLowerCase() : 'png';
    return e === 'jpg' ? 'jpeg' : e;
  }

  // Construye el libro con ExcelJS. obtenerBase64(src) -> Promise<"data:image/...;base64,...">
  window.pdConstruirLibroExcelJS = function (ExcelJS, sm, obtenerBase64) {
    var wb = new ExcelJS.Workbook();
    var ws = wb.addWorksheet(nombreHoja(sm.label));
    var headers = sm.headers, filas = sm.rows;
    ws.addRow(headers);

    // tamaños de columnas y filas
    var anchoTexto = headers.map(function (h) { return Math.min(60, Math.max(10, Math.ceil(String(h).length * 1.25) + 3)); });
    filas.forEach(function (f) {
      ws.addRow(headers.map(function (h) { return f[h] === undefined ? null : f[h]; }));
      headers.forEach(function (h, c) {
        var l = String(f[h] == null ? '' : f[h]).length + 2;
        if (l > anchoTexto[c]) anchoTexto[c] = Math.min(60, l);
      });
    });

    var anchoImgPx = headers.map(function () { return 0; });
    var altoFilaPx = filas.map(function () { return 0; });
    var plan = [];
    filas.forEach(function (f, i) {
      headers.forEach(function (h, c) {
        var lista = f.__imgs && f.__imgs[h];
        if (!Array.isArray(lista) || !lista.length) return;
        var x = 4, alto = 0;
        lista.forEach(function (im) {
          var t = tamanoMostrado(im);
          plan.push({ fila: i, col: c, x: x, w: t.w, h: t.h, src: im.src });
          x += t.w + 4;
          if (t.h > alto) alto = t.h;
        });
        if (x > anchoImgPx[c]) anchoImgPx[c] = x;
        if (alto + 8 > altoFilaPx[i]) altoFilaPx[i] = alto + 8;
      });
    });

    var anchoCol = headers.map(function (h, c) {
      var chars = Math.max(anchoTexto[c], anchoImgPx[c] ? (anchoImgPx[c] + 6 - 5) / 7 : 0);
      return chars;
    });
    headers.forEach(function (h, c) { ws.getColumn(c + 1).width = anchoCol[c]; });
    ws.getRow(1).font = { bold: true };
    filas.forEach(function (f, i) {
      headers.forEach(function (h, c) {
        if (typeof f[h] === 'string' && f[h].indexOf('\n') >= 0) ws.getRow(i + 2).getCell(c + 1).alignment = { wrapText: true, vertical: 'top' };
      });
    });
    filas.forEach(function (f, i) {
      if (altoFilaPx[i]) {
        var fila = ws.getRow(i + 2);
        fila.height = Math.round(altoFilaPx[i] * 0.75 * 100) / 100;
        fila.alignment = { vertical: 'top' };
      }
    });

    // imágenes (una sola vez por archivo distinto)
    var ids = {}, cadena = Promise.resolve();
    plan.forEach(function (p) {
      cadena = cadena.then(function () {
        if (ids[p.src] !== undefined) return;
        return obtenerBase64(p.src).then(function (b64) {
          ids[p.src] = wb.addImage({ base64: b64, extension: extDeDataUrl(b64) });
        }).catch(function () { ids[p.src] = null; });
      });
    });
    return cadena.then(function () {
      var colocadas = 0;
      plan.forEach(function (p) {
        if (ids[p.src] == null) return;
        ws.addImage(ids[p.src], {
          tl: { nativeCol: p.col, nativeColOff: Math.round(p.x * 9525), nativeRow: p.fila + 1, nativeRowOff: Math.round(4 * 9525) },
          ext: { width: p.w, height: p.h },
          editAs: 'oneCell'
        });
        colocadas++;
      });
      return { workbook: wb, colocadas: colocadas, total: plan.length };
    });
  };

  function cargarExcelJS() {
    if (typeof ExcelJS !== 'undefined') return Promise.resolve(ExcelJS);
    return new Promise(function (resolve, reject) {
      var i = 0;
      (function siguiente() {
        if (i >= EXCELJS_URLS.length) { reject(new Error('No se pudo descargar la librería de exportación con imágenes.')); return; }
        var s = document.createElement('script');
        s.src = EXCELJS_URLS[i++];
        s.onload = function () { if (typeof ExcelJS !== 'undefined') resolve(ExcelJS); else siguiente(); };
        s.onerror = function () { s.remove(); siguiente(); };
        document.head.appendChild(s);
      })();
    });
  }

  function aDataUrl(src) {
    if (/^data:/.test(src)) return Promise.resolve(src);
    return pdGetBlob(src, 'image/png').then(function (blob) {
      return new Promise(function (res, rej) {
        var r = new FileReader();
        r.onload = function () {
          // el tipo real sale de la extensión del archivo guardado (el blob puede venir sin tipo)
          var ext = (String(src).split('?')[0].split('.').pop() || 'png').toLowerCase();
          res('data:' + (MIME[ext] || 'image/png') + ';base64,' + String(r.result).split(',')[1]);
        };
        r.onerror = function () { rej(new Error('No se pudo leer una imagen guardada.')); };
        r.readAsDataURL(blob);
      });
    });
  }

  // Devuelve un Blob .xlsx con datos + imágenes
  window.pdConstruirXlsxConImagenes = function (sm) {
    return cargarExcelJS().then(function (ExcelJSLib) {
      return window.pdConstruirLibroExcelJS(ExcelJSLib, sm, aDataUrl);
    }).then(function (r) {
      return r.workbook.xlsx.writeBuffer().then(function (buf) {
        return { blob: new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), colocadas: r.colocadas, total: r.total };
      });
    });
  };

  function descargar(blob, nombre) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  // Exportar con mis cambios (con imágenes). Si falla, ofrece exportar solo los datos.
  window.pdExportarConImagenes = function (sm) {
    estado('Preparando el Excel con imágenes…', 'info');
    return window.pdConstruirXlsxConImagenes(sm).then(function (r) {
      var fecha = new Date().toISOString().slice(0, 10);
      var slug = String(sm.id).replace(/[^a-z0-9_-]/gi, '_');
      descargar(r.blob, slug + '_' + fecha + '.xlsx');
      estado('✅ Excel exportado con ' + r.colocadas + ' imagen(es) en su fila y columna.' + (r.colocadas < r.total ? ' (' + (r.total - r.colocadas) + ' no se pudieron incluir)' : ''), 'ok');
    }).catch(function (e) {
      console.warn('[Imágenes Excel] exportación con imágenes falló:', e);
      estado('', 'info');
      if (confirm('No se pudo incluir las imágenes en el Excel (' + ((e && e.message) || 'error') + ').\n\n¿Exportar solo los datos, sin imágenes?')) {
        var ws = XLSX.utils.json_to_sheet(window.pdFilasLimpias(sm), { header: sm.headers });
        var wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, nombreHoja(sm.label));
        XLSX.writeFile(wb, String(sm.id).replace(/[^a-z0-9_-]/gi, '_') + '_' + new Date().toISOString().slice(0, 10) + '.xlsx');
      }
    });
  };
})();
