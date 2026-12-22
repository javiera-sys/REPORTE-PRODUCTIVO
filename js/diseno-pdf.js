/* PROCESOS DE DISEÑO · Descargar la tabla de Excel en PDF tamaño carta (js/diseno-pdf.js) */
(function () {
  var BASE = 'https://cdnjs.cloudflare.com/ajax/libs/';
  function script(url) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = url; s.onload = res;
      s.onerror = function () { s.remove(); rej(new Error('No se pudo cargar la librería de PDF. Revisa tu internet.')); };
      document.head.appendChild(s);
    });
  }
  function librerias() {
    var p = window.jspdf ? Promise.resolve() : script(BASE + 'jspdf/2.5.1/jspdf.umd.min.js');
    return p.then(function () {
      if (window.jspdf.jsPDF.API.autoTable) return;
      return script(BASE + 'jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
    });
  }
  function cargar(src) {
    return new Promise(function (res) {
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () { res(im); };
      im.onerror = function () { res(null); };
      im.src = src;
    });
  }
  // Devuelve la foto como JPEG reducido (fondo blanco) o null si no se pudo leer
  function foto(src) {
    return cargar(src).then(function (im) {
      if (im || /^data:/.test(src) || typeof pdGetBlob !== 'function') return im;
      return pdGetBlob(src, 'image/jpeg').then(function (b) { return cargar(URL.createObjectURL(b)); }).catch(function () { return null; });
    }).then(function (im) {
      if (!im) return null;
      var k = Math.min(1, 500 / Math.max(im.naturalWidth, im.naturalHeight));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k));
      c.height = Math.max(1, Math.round(im.naturalHeight * k));
      var x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(im, 0, 0, c.width, c.height);
      return { data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height };
    });
  }
  function texto(v) {
    return String(v === undefined || v === null ? '' : v)
      .replace(/[\u201C\u201D\u2033]/g, '"').replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u2013\u2014]/g, '-').trim();
  }

  var ocupado = false;
  window.exportPdPdf = function () {
    var sm = getPdSubmodule(pdCurrentSubmoduleId);
    if (!sm || !sm.headers.length || !sm.rows.length) { alert('Esta ficha todavía no tiene datos para el PDF.'); return; }
    if (ocupado) return;
    ocupado = true;
    var btn = document.getElementById('pd-pdf-tabla-btn');
    var original = btn.innerHTML, faltan = 0;
    btn.disabled = true; btn.textContent = 'Generando PDF…';

    var fotos = sm.rows.map(function () { return {}; });
    var cadena = librerias();
    sm.rows.forEach(function (fila, r) {
      sm.headers.forEach(function (h, c) {
        ((fila.__imgs && fila.__imgs[h]) || []).forEach(function (im) {
          cadena = cadena.then(function () { return foto(im.src); }).then(function (f) {
            if (f) (fotos[r][c] = fotos[r][c] || []).push(f); else faltan++;
          });
        });
      });
    });

    cadena.then(function () {
      var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'letter', orientation: sm.headers.length > 4 ? 'landscape' : 'portrait' });
      var ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight(), M = 8;
      var cuerpo = sm.rows.map(function (f) { return sm.headers.map(function (h) { return texto(f[h]); }); });
      var columnas = {};
      sm.headers.forEach(function (h, c) {
        var conFoto = fotos.some(function (f) { return f[c]; });
        if (conFoto && cuerpo.every(function (f) { return !f[c]; })) columnas[c] = { cellWidth: 34 };
      });
      var titulo = doc.splitTextToSize(texto(sm.label), ancho - 2 * M);
      doc.setFontSize(13); doc.setFont('helvetica', 'bold');
      doc.text(titulo, M, M + 5);
      var ALTO_FOTO = 24;
      // En tablas anchas el ancho se reparte según el contenido de cada columna
      if (sm.headers.length > 9) {
        var pesos = sm.headers.map(function (h, c) {
          var suma = cuerpo.reduce(function (t, f) { return t + f[c].length; }, 0);
          var palabra = Math.max.apply(null, texto(h).split(/\s+/).map(function (w) { return w.length; }));
          return Math.max(4, Math.min(30, suma / cuerpo.length), Math.min(14, palabra + 1));
        });
        var totalPesos = pesos.reduce(function (t, n) { return t + n; }, 0);
        pesos.forEach(function (n, c) { columnas[c] = { cellWidth: (ancho - 2 * M) * n / totalPesos }; });
      }
      doc.autoTable({
        head: [sm.headers.map(texto)],
        body: cuerpo,
        startY: M + 4 + titulo.length * 6,
        margin: { top: M, left: M, right: M, bottom: 12 },
        tableWidth: ancho - 2 * M,
        theme: 'grid',
        rowPageBreak: 'avoid',
        styles: { fontSize: sm.headers.length > 14 ? 5.5 : sm.headers.length > 9 ? 6.5 : 8, cellPadding: sm.headers.length > 9 ? 1 : 2, overflow: 'linebreak', valign: 'middle', lineColor: [205, 215, 215] },
        headStyles: { fillColor: [31, 95, 74], textColor: 255 },
        columnStyles: columnas,
        didParseCell: function (d) {
          if (d.section !== 'body') return;
          var lista = (fotos[d.row.index] || {})[d.column.index];
          if (!lista) return;
          var lineas = cuerpo[d.row.index][d.column.index];
          var altoTexto = lineas ? lineas.split('\n').length * 3.4 : 0;
          d.cell.styles.minCellHeight = altoTexto + lista.length * (ALTO_FOTO + 1) + 4;
          d.cell.styles.valign = 'top';
        },
        didDrawCell: function (d) {
          if (d.section !== 'body') return;
          var lista = (fotos[d.row.index] || {})[d.column.index];
          if (!lista) return;
          var bloque = lista.length * (ALTO_FOTO + 1);
          var y = cuerpo[d.row.index][d.column.index] ? d.cell.y + d.cell.height - 2 - bloque : d.cell.y + (d.cell.height - bloque) / 2;
          lista.forEach(function (f) {
            var k = Math.min((d.cell.width - 4) / f.w, ALTO_FOTO / f.h);
            doc.addImage(f.data, 'JPEG', d.cell.x + (d.cell.width - f.w * k) / 2, y + (ALTO_FOTO - f.h * k) / 2, f.w * k, f.h * k);
            y += ALTO_FOTO + 1;
          });
        }
      });
      var total = doc.internal.getNumberOfPages();
      for (var p = 1; p <= total; p++) {
        doc.setPage(p); doc.setFontSize(8); doc.setFont('helvetica', 'normal');
        doc.text('Página ' + p + ' de ' + total, ancho - M, alto - 5, { align: 'right' });
      }
      var nombre = String(sm.excelOriginalName || sm.label || 'ficha').replace(/\.xlsx?$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'ficha';
      doc.save(nombre + '.pdf');
      setPdStatus(faltan ? '⚠️ PDF descargado, pero ' + faltan + ' foto(s) no se pudieron leer.' : '✅ PDF descargado: ' + nombre + '.pdf', faltan ? 'error' : 'ok');
    }).catch(function (e) {
      console.error('[PDF de tabla]', e);
      alert('No se pudo generar el PDF: ' + (e.message || e));
    }).then(function () { ocupado = false; btn.disabled = false; btn.innerHTML = original; });
  };
})();
