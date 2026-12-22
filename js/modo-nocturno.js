/* ============================================================
   MÓDULO MODO NOCTURNO  (js/modo-nocturno.js)
   - Botón (luna/sol) en la barra superior.
   - Guarda la preferencia solo en este dispositivo (localStorage).
   - Se desactiva temporalmente al exportar a PDF o imprimir.
   - No modifica datos, guardado, GitHub ni sincronización.
   ============================================================ */
(function () {
  'use strict';

  var CLAVE = 'rpi-tema';
  var CLASE = 'modo-nocturno';
  var raiz = document.documentElement;
  var activo = false;
  var pausado = false;
  var boton = null;

  function leer() {
    try { return localStorage.getItem(CLAVE); } catch (e) { return null; }
  }
  function guardar(valor) {
    try { localStorage.setItem(CLAVE, valor); } catch (e) { /* sin almacenamiento: solo dura la sesión */ }
  }

  function colorBarraEstado(oscuro) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    if (!meta.getAttribute('data-rpi-original')) {
      meta.setAttribute('data-rpi-original', meta.getAttribute('content') || '');
    }
    meta.setAttribute('content', oscuro ? '#0b1214' : meta.getAttribute('data-rpi-original'));
  }

  function pintarBoton() {
    if (!boton) return;
    boton.innerHTML = '<i class="ti ' + (activo ? 'ti-sun' : 'ti-moon') + '" aria-hidden="true"></i>';
    boton.title = activo ? 'Cambiar a modo claro' : 'Cambiar a modo nocturno';
    boton.setAttribute('aria-label', boton.title);
    boton.setAttribute('aria-pressed', activo ? 'true' : 'false');
  }

  function aplicar() {
    var oscuro = activo && !pausado;
    raiz.classList.toggle(CLASE, oscuro);
    colorBarraEstado(oscuro);
    pintarBoton();
  }

  function alternar() {
    activo = !activo;
    guardar(activo ? 'oscuro' : 'claro');
    aplicar();
  }

  function crearBoton() {
    if (document.getElementById('btn-theme')) { boton = document.getElementById('btn-theme'); pintarBoton(); return; }
    var contenedor = document.querySelector('.top-header-row > div:last-child');
    if (!contenedor) return;
    boton = document.createElement('button');
    boton.type = 'button';
    boton.id = 'btn-theme';
    boton.className = 'btn-theme';
    boton.addEventListener('click', alternar);
    var candado = document.getElementById('btn-lock-toggle');
    if (candado && candado.parentNode === contenedor) contenedor.insertBefore(boton, candado);
    else contenedor.appendChild(boton);
    pintarBoton();
  }

  // Durante la exportación a PDF la hoja debe salir clara
  function vigilarExportacion() {
    if (!document.body || typeof MutationObserver === 'undefined') return;
    new MutationObserver(function () {
      var exportando = document.body.classList.contains('exporting-pdf');
      if (exportando !== pausado) { pausado = exportando; aplicar(); }
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  window.addEventListener('beforeprint', function () { pausado = true; aplicar(); });
  window.addEventListener('afterprint', function () {
    pausado = !!(document.body && document.body.classList.contains('exporting-pdf'));
    aplicar();
  });

  // Aplicar de inmediato para evitar el parpadeo de pantalla clara
  activo = leer() === 'oscuro';
  aplicar();

  function iniciar() {
    crearBoton();
    vigilarExportacion();
    aplicar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
  window.addEventListener('load', function () { if (!boton) crearBoton(); pintarBoton(); });
})();
