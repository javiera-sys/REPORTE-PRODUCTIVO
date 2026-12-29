/* Exporta las estadísticas a .xlsx: hoja Datos + fórmulas vinculadas + gráficas nativas. Solo lee `data`. */
(function () {
  var NS = 'http://schemas.openxmlformats.org/', R = NS + 'officeDocument/2006/relationships', CT = 'application/vnd.openxmlformats-officedocument.';
  function esc(s) { return String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function col(i) { return String.fromCharCode(65 + i); }
  function F(f, v, s) { return { f: f, v: v, s: s }; }

  function zip(files) {   // ZIP sin compresión, sin librerías
    var te = new TextEncoder(), partes = [], dir = [], pos = 0, T = [];
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
    function le(a) { var o = []; a.forEach(function (p) { for (var i = 0; i < p[1]; i++) o.push((p[0] >>> (8 * i)) & 255); }); return new Uint8Array(o); }
    Object.keys(files).forEach(function (nombre) {
      var nb = te.encode(nombre), d = te.encode(files[nombre]), crc = -1;
      for (var i = 0; i < d.length; i++) crc = T[(crc ^ d[i]) & 255] ^ (crc >>> 8);
      var com = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [(crc ^ -1) >>> 0, 4], [d.length, 4], [d.length, 4], [nb.length, 2], [0, 2]];
      partes.push(le([[0x04034b50, 4]].concat(com)), nb, d);
      dir.push(le([[0x02014b50, 4], [20, 2]].concat(com, [[0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]])), nb);
      pos += 30 + nb.length + d.length;
    });
    var largo = dir.reduce(function (s, a) { return s + a.length; }, 0), num = dir.length / 2;
    return new Blob(partes.concat(dir, [le([[0x06054b50, 4], [0, 4], [num, 2], [num, 2], [largo, 4], [pos, 4], [0, 2]])]), { type: CT + 'spreadsheetml.sheet' });
  }

  function hojaXml(filas, anchos, calor, grafica) {
    var x = filas.map(function (f, r) {
      return '<row r="' + (r + 1) + '">' + f.map(function (c, i) {
        var o = c !== null && typeof c === 'object' ? c : { v: c }, s = r === 0 ? 1 : o.s || 0, a = ' r="' + col(i) + (r + 1) + '" s="' + s + '"';
        if (o.f) return '<c' + a + (typeof o.v === 'string' ? ' t="str"' : '') + '><f>' + esc(o.f) + '</f><v>' + esc(o.v) + '</v></c>';
        if (typeof o.v === 'number') return '<c' + a + '><v>' + o.v + '</v></c>';
        return '<c' + a + ' t="inlineStr"><is><t>' + esc(o.v == null ? '' : o.v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    return '<worksheet xmlns="' + NS + 'spreadsheetml/2006/main" xmlns:r="' + R + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols>' +
      anchos.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' + x + '</sheetData>' +
      (calor ? '<conditionalFormatting sqref="' + calor + '"><cfRule type="colorScale" priority="1"><colorScale><cfvo type="min"/><cfvo type="max"/><color rgb="FFFFFFFF"/><color rgb="FFF97316"/></colorScale></cfRule></conditionalFormatting>' : '') +
      (grafica ? '<drawing r:id="d"/>' : '') + '</worksheet>';
  }

  // g = { titulo, hoja, filas, barras:[columnas], lineas:[columnas], sec: líneas en eje secundario }
  function graficaXml(g, filas) {
    var fin = g.filas + 1, colores = ['2563EB', '7C3AED', '0891B2', 'EA580C', 'DC2626'], n = 0;
    function ref(c, a, b) { return "'" + g.hoja + "'!$" + col(c) + '$' + a + ':$' + col(c) + '$' + b; }
    function serie(c, linea) {
      var color = '<a:solidFill><a:srgbClr val="' + colores[n % 5] + '"/></a:solidFill>', i = n++;
      return '<c:ser><c:idx val="' + i + '"/><c:order val="' + i + '"/><c:tx><c:strRef><c:f>' + ref(c, 1, 1) + '</c:f></c:strRef></c:tx><c:spPr>' + (linea ? '<a:ln w="28575">' + color + '</a:ln>' : color) + '</c:spPr>' +
        (linea ? '<c:marker><c:symbol val="none"/></c:marker>' : '') + '<c:cat><c:strRef><c:f>' + ref(0, 2, fin) + '</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>' + ref(c, 2, fin) + '</c:f></c:numRef></c:val></c:ser>';
    }
    function ejes(a, b) { return '<c:axId val="' + a + '"/><c:axId val="' + b + '"/>'; }
    function eje(tag, id, cruza, pos, extra) { return '<c:' + tag + '><c:axId val="' + id + '"/><c:scaling><c:orientation val="minMax"/>' + (id === 4 ? '<c:max val="1"/>' : '') + (tag === 'valAx' ? '<c:min val="0"/>' : '') + '</c:scaling><c:delete val="' + (tag === 'catAx' && id > 2 ? 1 : 0) + '"/><c:axPos val="' + pos + '"/>' + (extra || '') + '<c:crossAx val="' + cruza + '"/>' + (id === 4 ? '<c:crosses val="max"/>' : '') + '</c:' + tag + '>'; }
    var plot = '';
    if (g.barras) plot += '<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>' + g.barras.map(function (c) { return serie(c); }).join('') + ejes(1, 2) + '</c:barChart>';
    var a = g.sec ? 3 : 1, b = g.sec ? 4 : 2;
    if (g.lineas) plot += '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' + g.lineas.map(function (c) { return serie(c, true); }).join('') + '<c:marker val="1"/>' + ejes(a, b) + '</c:lineChart>';
    plot += eje('catAx', 1, 2, 'b') + eje('valAx', 2, 1, 'l', '<c:majorGridlines/>');
    if (g.sec) plot += eje('catAx', 3, 4, 'b') + eje('valAx', 4, 3, 'r', '<c:numFmt formatCode="0%" sourceLinked="0"/>');
    return '<c:chartSpace xmlns:c="' + NS + 'drawingml/2006/chart" xmlns:a="' + NS + 'drawingml/2006/main"><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>' + esc(g.titulo) + '</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>' + plot + '</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/></c:chart></c:chartSpace>';
  }

  function libro() {
    var vistos = {}, regs = [];
    (data.naves || []).forEach(function (n) { (n.items || []).forEach(function (i) {
      if (!i || vistos[i.id]) return; vistos[i.id] = 1;
      var f = /^\d{4}-\d\d-\d\d/.test(i.fecha || '') ? Date.parse(i.fecha.slice(0, 10)) : Number(i.createdAt) || NaN, p = i.proceso || {};
      var x = ['habilitado', 'planos', 'etiquetas'].map(function (k) { return i.proceso && p[k] !== true; });
      regs.push({ f: isNaN(f) ? '' : Math.floor(f / 864e5) + 25569, nave: n.nave || 'Sin nave', modelo: n.consola || 'Sin modelo', tipo: i.type || 'Sin tipo', clas: i.subType || 'Sin clasificación', titulo: i.title || '',
        estado: i.cancelado === true ? 'Cancelado' : p.planoTerminado ? 'Terminado' : 'Pendiente', x: x, ok: i.cancelado === true ? 0 : 1 });
    }); });
    var ult = regs.length + 1000;   // margen: las filas que se agreguen a Datos también cuentan
    function D(c) { return 'Datos!$' + c + '$2:$' + c + '$' + ult; }
    function suma(l, fn) { return l.reduce(function (s, r) { return s + fn(r); }, 0); }
    var vivos = regs.filter(function (r) { return r.ok; });
    var datos = [['Fecha', 'Nave', 'Modelo', 'Tipo', 'Clasificación', 'Cambio', 'Estado', 'Habilitado', 'Planos', 'Etiquetas', 'Cuenta', 'Mes (AAAAMM)', 'Mod. Habil.', 'Mod. Planos', 'Mod. Etiq.', 'Mod. total']];
    regs.forEach(function (r, j) {
      var n = j + 2, m = r.x.map(function (v) { return v && r.ok ? 1 : 0; }), d = r.f === '' ? null : new Date((r.f - 25569) * 864e5);
      datos.push([r.f === '' ? '' : { v: r.f, s: 3 }, r.nave, r.modelo, r.tipo, r.clas, r.titulo, r.estado].concat(r.x.map(function (v) { return v ? 'X' : '✓'; }), [
        F('IF(G' + n + '="Cancelado",0,1)', r.ok), F('IF(A' + n + '="","",YEAR(A' + n + ')*100+MONTH(A' + n + '))', d ? d.getUTCFullYear() * 100 + d.getUTCMonth() + 1 : ''),
        F('K' + n + '*(H' + n + '="X")', m[0]), F('K' + n + '*(I' + n + '="X")', m[1]), F('K' + n + '*(J' + n + '="X")', m[2]), F('SUM(M' + n + ':O' + n + ')', m[0] + m[1] + m[2])]));
    });
    var P = ['Habilitado', 'Planos', 'Etiquetas'], c = [0, 1, 2].map(function (k) { return suma(vivos, function (r) { return +r.x[k]; }); }), tm = c[0] + c[1] + c[2];
    var res = [['Indicador', 'Valor'], ['Cambios (sin cancelados)', F('SUM(' + D('K') + ')', vivos.length)], ['Procesos modificados', F('SUM(' + D('P') + ')', tm)],
      ['Cancelados', F('COUNTIFS(' + D('G') + ',"Cancelado")', regs.length - vivos.length)]];
    ['Terminado', 'Pendiente'].forEach(function (e) { res.push([e + 's', F('COUNTIFS(' + D('G') + ',"' + e + '")', vivos.filter(function (r) { return r.estado === e; }).length)]); });
    ['111', '110', '101', '011', '100', '010', '001', '000'].forEach(function (k) {
      var nom = P.filter(function (p, i) { return k[i] === '1'; }).join(' + ') || 'Ninguno';
      res.push(['Combinación: ' + nom, F('COUNTIFS(' + D('K') + ',1,' + [0, 1, 2].map(function (i) { return D(col(7 + i)) + ',"' + (k[i] === '1' ? 'X' : '✓') + '"'; }).join(',') + ')',
        vivos.filter(function (r) { return r.x.map(Number).join('') === k; }).length)]);
    });
    var proc = [['Proceso', 'Modificados (X)', 'No requiere (✓)', '% del total de modificaciones', '% acumulado', 'Referencia 80%']], ac = 0;
    [0, 1, 2].sort(function (a, b) { return c[b] - c[a]; }).forEach(function (k, j) {
      var n = j + 2, cm = col(12 + k); ac += c[k];
      proc.push([P[k], F('SUM(' + D(cm) + ')', c[k]), F('SUM(' + D('K') + ')-B' + n, vivos.length - c[k]), F('IFERROR(B' + n + '/SUM($B$2:$B$4),0)', tm ? c[k] / tm : 0, 2),
        F('IFERROR(SUM($B$2:B' + n + ')/SUM($B$2:$B$4),0)', tm ? ac / tm : 0, 2), { v: 0.8, s: 2 }]);
    });
    function grupo(titulo, campo, letra) {
      var g = {}; vivos.forEach(function (r) { var k = String(r[campo]).toLowerCase(); (g[k] = g[k] || []).push(r); });
      var l = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return b.length - a.length; }), fin = l.length + 1, ac = 0;
      var t = [[titulo, 'Cambios', '% del total', '% acumulado', 'Referencia 80%', 'Habilitado', 'Planos', 'Etiquetas']];
      l.forEach(function (g, j) {
        var n = j + 2; ac += g.length;
        t.push([String(g[0][campo]), F('COUNTIFS(' + D(letra) + ',A' + n + ',' + D('K') + ',1)', g.length), F('IFERROR(B' + n + '/SUM($B$2:$B$' + fin + '),0)', g.length / vivos.length, 2),
          F('IFERROR(SUM($B$2:B' + n + ')/SUM($B$2:$B$' + fin + '),0)', ac / vivos.length, 2), { v: 0.8, s: 2 }].concat(['M', 'N', 'O'].map(function (m, k) {
            return F('SUMIFS(' + D(m) + ',' + D(letra) + ',A' + n + ')', suma(g, function (r) { return +r.x[k]; }));
          })));
      });
      return t;
    }
    var meses = {}; vivos.forEach(function (r) { if (r.f === '') return; var d = new Date((r.f - 25569) * 864e5), k = d.getUTCFullYear() * 100 + d.getUTCMonth() + 1; (meses[k] = meses[k] || []).push(r); });
    var ten = [['Mes', 'Cambios', 'Habilitado', 'Planos', 'Etiquetas', 'Clave']];
    Object.keys(meses).sort().forEach(function (k, j) {
      var n = j + 2, g = meses[k];
      ten.push([k.slice(4) + '/' + k.slice(0, 4), F('COUNTIFS(' + D('L') + ',F' + n + ',' + D('K') + ',1)', g.length)].concat(['M', 'N', 'O'].map(function (m, i) {
        return F('SUMIFS(' + D(m) + ',' + D('L') + ',F' + n + ')', suma(g, function (r) { return +r.x[i]; }));
      }), [Number(k)]));
    });
    var hojas = [{ n: 'Resumen', f: res, w: [46, 14] }, { n: 'Procesos', f: proc, w: [16, 18, 18, 30, 16, 16], g: { titulo: 'Pareto de procesos', barras: [1], lineas: [4, 5], sec: true } }];
    [['Modelos', 'Modelo', 'modelo', 'C'], ['Clasificaciones', 'Clasificación', 'clas', 'E'], ['Tipos', 'Tipo', 'tipo', 'D'], ['Naves', 'Nave', 'nave', 'B']].forEach(function (d) {
      var t = grupo(d[1], d[2], d[3]);
      hojas.push({ n: d[0], f: t, w: [38, 11, 13, 14, 15, 12, 10, 11], calor: d[0] === 'Modelos' && t.length > 1 ? 'F2:H' + t.length : '', g: { titulo: 'Pareto: ' + d[0].toLowerCase(), barras: [1], lineas: [3, 4], sec: true } });
    });
    hojas.push({ n: 'Tendencia', f: ten, w: [12, 11, 12, 10, 11, 10], g: { titulo: 'Tendencia mensual', barras: [1], lineas: [2, 3, 4] } });
    hojas.push({ n: 'Datos', f: datos, w: [12, 12, 34, 10, 26, 34, 11, 11, 9, 10, 8, 14, 11, 11, 11, 10] });

    var z = {}, tipos = '', wb = '', rels = '', ng = 0;
    function rel(id, tipo, destino) { return '<Relationship Id="' + id + '" Type="' + R + '/' + tipo + '" Target="' + destino + '"/>'; }
    function paquete(r) { return '<Relationships xmlns="' + NS + 'package/2006/relationships">' + r + '</Relationships>'; }
    function tipo(parte, t) { tipos += '<Override PartName="/xl/' + parte + '" ContentType="' + CT + t + '+xml"/>'; }
    hojas.forEach(function (h, i) {
      var n = i + 1, graf = h.g && h.f.length > 1;
      z['xl/worksheets/sheet' + n + '.xml'] = hojaXml(h.f, h.w, h.calor, graf);
      tipo('worksheets/sheet' + n + '.xml', 'spreadsheetml.worksheet');
      wb += '<sheet name="' + h.n + '" sheetId="' + n + '" r:id="r' + n + '"/>';
      rels += rel('r' + n, 'worksheet', 'worksheets/sheet' + n + '.xml');
      if (!graf) return;
      ng++; h.g.hoja = h.n; h.g.filas = h.f.length - 1;
      var y = h.f.length + 1, alto = 20;
      z['xl/charts/chart' + ng + '.xml'] = graficaXml(h.g); tipo('charts/chart' + ng + '.xml', 'drawingml.chart');
      z['xl/worksheets/_rels/sheet' + n + '.xml.rels'] = paquete(rel('d', 'drawing', '../drawings/drawing' + ng + '.xml'));
      z['xl/drawings/_rels/drawing' + ng + '.xml.rels'] = paquete(rel('c', 'chart', '../charts/chart' + ng + '.xml'));
      z['xl/drawings/drawing' + ng + '.xml'] = '<xdr:wsDr xmlns:xdr="' + NS + 'drawingml/2006/spreadsheetDrawing" xmlns:a="' + NS + 'drawingml/2006/main"><xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + y + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + (y + alto) + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="g"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm/><a:graphic><a:graphicData uri="' + NS + 'drawingml/2006/chart"><c:chart xmlns:c="' + NS + 'drawingml/2006/chart" xmlns:r="' + R + '" r:id="c"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>';
      tipo('drawings/drawing' + ng + '.xml', 'drawing');
    });
    tipo('workbook.xml', 'spreadsheetml.sheet.main'); tipo('styles.xml', 'spreadsheetml.styles');
    z['[Content_Types].xml'] = '<Types xmlns="' + NS + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + tipos + '</Types>';
    z['_rels/.rels'] = paquete(rel('r1', 'officeDocument', 'xl/workbook.xml'));
    z['xl/workbook.xml'] = '<workbook xmlns="' + NS + 'spreadsheetml/2006/main" xmlns:r="' + R + '"><sheets>' + wb + '</sheets><calcPr fullCalcOnLoad="1"/></workbook>';
    z['xl/_rels/workbook.xml.rels'] = paquete(rels + rel('s', 'styles', 'styles.xml'));
    z['xl/styles.xml'] = '<styleSheet xmlns="' + NS + 'spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="10" applyNumberFormat="1"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>';
    return zip(z);
  }

  function exportar() {
    try {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(libro()); a.download = 'Estadisticas_Reporte_Productivo_' + new Date().toISOString().slice(0, 10) + '.xlsx';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000);
    } catch (e) { console.error(e); window.alert('No se pudo crear el Excel: ' + e.message); }
  }
  function iniciar() {
    var barra = document.getElementById('est-tabs');
    if (!barra || document.getElementById('est-xlsx')) return;
    var b = document.createElement('button'); b.id = 'est-xlsx'; b.type = 'button'; b.textContent = 'Exportar Excel';
    b.onclick = function (e) { e.stopPropagation(); exportar(); };
    barra.appendChild(b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
