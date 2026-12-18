/* =====================================================================
   PEGADO LIMPIO EN EL EDITOR  (js/redaccion.js)
   Al pegar texto en la descripción se inserta solo el texto limpio,
   sin formato externo y sin saltos de renglón de más.
   ===================================================================== */
(function () {
  'use strict';

  /* =========================== PEGADO LIMPIO =========================== */
  window.limpiarTextoPegado = function (texto) {
    var t = String(texto == null ? '' : texto)
      .replace(/\r\n?/g, '\n')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/\t/g, ' ');
    var lineas = t.split('\n')
      .map(function (l) { return l.replace(/ {2,}/g, ' ').trim(); })
      .filter(function (l) { return l.length > 0; });          // fuera renglones vacíos
    var salida = [];
    lineas.forEach(function (l) {
      var prev = salida.length ? salida[salida.length - 1] : null;
      // une renglones cortados a mitad de oración (típico al copiar de PDF o correo)
      if (prev && prev.length >= 45 && !/[.:;!?)\]»"”]$/.test(prev) && /^[a-záéíóúñü]/.test(l)) {
        salida[salida.length - 1] = prev + ' ' + l;
      } else {
        salida.push(l);
      }
    });
    return salida.join('\n');
  };

})();
