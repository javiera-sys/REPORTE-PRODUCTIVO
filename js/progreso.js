/* Barra de avance para las descargas. La X solo la minimiza: la descarga sigue. */
(function () {
  var caja, activas = 0, mini = false;
  function crear() {
    if (caja) return;
    caja = document.createElement('div'); caja.id = 'rp-dl'; caja.setAttribute('role', 'status');
    caja.innerHTML = '<div class="dl-cab"><strong></strong><button type="button" title="Seguir en segundo plano">✕</button></div><small></small><div class="dl-barra"><i></i></div><span class="dl-mini"></span>';
    caja.querySelector('button').onclick = function (e) {
      e.stopPropagation();
      if (caja.classList.contains('fin')) { caja.remove(); caja = null; return; }
      mini = true; caja.classList.add('mini');
    };
    caja.onclick = function () { if (caja && mini) { mini = false; caja.classList.remove('mini'); } };
    document.body.appendChild(caja);
  }
  function poner(titulo, texto, pct, estado) {
    crear();
    if (titulo) caja.querySelector('strong').textContent = titulo;
    if (texto != null) caja.querySelector('small').textContent = texto;
    caja.classList.toggle('sinfin', pct == null && !estado);
    caja.classList.toggle('fin', !!estado);
    caja.classList.toggle('error', estado === 'error');
    if (pct != null) { caja.querySelector('i').style.width = pct + '%'; caja.dataset.pct = Math.round(pct); }
    caja.querySelector('.dl-mini').textContent = estado ? (estado === 'error' ? 'Error en la descarga' : 'Descarga lista') : 'Descargando ' + (pct == null ? '…' : Math.round(pct) + '%');
    if (estado) { mini = false; caja.classList.remove('mini'); }
  }
  window.addEventListener('beforeunload', function (e) { if (activas) { e.preventDefault(); e.returnValue = ''; } });

  // Repositorio (ZIP)
  var original = window.exportProjectZip;
  if (typeof original === 'function') {
    var enCurso = false, informado = false;
    window.rpProgreso = { fin: function (resumen) { informado = true; poner('Repositorio descargado', resumen.replace(/[✅✔]/g, '').trim(), 100, 'ok'); } };
    window.exportProjectZip = async function () {
      if (enCurso) { if (caja) { mini = false; caja.classList.remove('mini'); } return; }
      enCurso = true; activas++; informado = false; mini = false;
      if (caja) { caja.remove(); caja = null; }
      poner('Descargando repositorio', 'Preparando…', 2);
      var boton = document.getElementById('export-btn'), pct = 2;
      var ojo = new MutationObserver(function () {
        var t = boton.textContent.trim(), m = t.match(/(\d+)\s*\/\s*(\d+)/);
        if (!t || informado) return;
        if (m && +m[2]) pct = Math.max(pct, 5 + 80 * m[1] / m[2]);
        else if (/externas/i.test(t)) pct = Math.max(pct, 86);
        else if (/ZIP/i.test(t)) pct = Math.max(pct, 90);
        poner(null, t, pct);
      });
      if (boton) ojo.observe(boton, { childList: true, characterData: true, subtree: true });
      var P = window.JSZip && window.JSZip.prototype, generar = P && P.generateAsync;
      if (generar) P.generateAsync = function (op, avance) {
        return generar.call(this, op, function (m) { poner(null, 'Comprimiendo el archivo…', 90 + m.percent / 10.5); if (avance) avance(m); });
      };
      try { await original.apply(this, arguments); }
      finally {
        ojo.disconnect(); if (generar) P.generateAsync = generar;
        activas--; enCurso = false;
        if (!informado) poner('No se completó la descarga', 'Cierra este aviso e inténtalo de nuevo.', 100, 'error');
      }
    };
  }
  // Versión offline
  function iniciar() {
    var b = document.getElementById('btn-download-offline');
    if (!b) return;
    var corriendo = false;
    new MutationObserver(function () {
      if (b.disabled && !corriendo) { corriendo = true; activas++; mini = false; poner('Descargando versión offline', 'Guardando archivos en este dispositivo…', null); }
      else if (!b.disabled && corriendo) {
        corriendo = false; activas--;
        var ok = b.classList.contains('is-cached') && /lista/i.test(b.textContent);
        poner(ok ? 'Versión offline lista' : 'No se pudo descargar', ok ? 'Ya puedes abrir la app sin conexión.' : 'Inténtalo de nuevo con internet.', 100, ok ? 'ok' : 'error');
      }
    }).observe(b, { attributes: true, childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
