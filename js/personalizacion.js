/* =====================================================================
   MÓDULO PERSONALIZACIÓN  (js/personalizacion.js)

   Panel del ADMIN PRINCIPAL para cambiar colores y logotipos de toda la
   plataforma sin editar código.

   CÓMO FUNCIONA
   - La configuración se guarda en  data/personalizacion.json  (se sube a
     GitHub igual que cambios.json, con la configuración de GitHub que ya
     usa la app). Todos los usuarios y dispositivos la leen al abrir la app.
   - Solo se aplican los colores que sean DISTINTOS de los originales. Si no
     hay personalización, no se inyecta nada y la app se ve exactamente igual.
   - El tema se aplica con una hoja de estilos dinámica (#rpi-theme) que
     redefine las variables CSS de :root y agrega reglas puntuales. No se
     toca css/styles.css ni la lógica de los demás módulos.
   - Los logotipos se guardan dentro del mismo archivo (imagen en base64).
   - Copia local (localStorage) para que el tema aparezca al instante y
     funcione sin internet.
   ===================================================================== */

(function () {
  'use strict';

  var ARCHIVO = 'data/personalizacion.json';
  var CACHE_KEY = 'rpi_personalizacion_cache';
  var FORMATO = 'rpi-personalizacion/1';
  var MAX_LOGO_BYTES = 380 * 1024;          // tamaño máximo (en base64) por logotipo

  /* ---------- Catálogo de colores editables (valor = color original) ---------- */
  var TOKENS = [
    { id: 'principal',           g: 'Marca',               l: 'Color principal',                      d: '#0f6e8c' },
    { id: 'secundario',          g: 'Marca',               l: 'Color secundario',                     d: '#14b8c4' },
    { id: 'acento',              g: 'Marca',               l: 'Color de acento',                      d: '#0d9488' },
    { id: 'fondoGeneral',        g: 'Fondos',              l: 'Fondo general de la página',           d: '#eaf1f2' },
    { id: 'tarjetas',            g: 'Fondos',              l: 'Tarjetas, ventanas y contenedores',    d: '#ffffff' },
    { id: 'fondoSecundario',     g: 'Fondos',              l: 'Fondo secundario (hover, campos)',     d: '#f1f5f6' },
    { id: 'encabezadoPagina',    g: 'Encabezados y barras',l: 'Barra superior de la página',          d: '#ffffff' },
    { id: 'encabezadoVentanas',  g: 'Encabezados y barras',l: 'Encabezado del menú lateral y paneles',d: '#ffffff' },
    { id: 'textoEncabezado',     g: 'Encabezados y barras',l: 'Texto de encabezados',                 d: '#172428' },
    { id: 'botonPrincipal',      g: 'Botones',             l: 'Botón principal (fondo)',              d: '#0f6e8c' },
    { id: 'botonPrincipalTexto', g: 'Botones',             l: 'Botón principal (texto)',              d: '#ffffff' },
    { id: 'botonSecundario',     g: 'Botones',             l: 'Botón secundario (fondo)',             d: '#ffffff' },
    { id: 'botonSecundarioTexto',g: 'Botones',             l: 'Botón secundario (texto)',             d: '#172428' },
    { id: 'textoPrincipal',      g: 'Textos',              l: 'Texto principal',                      d: '#172428' },
    { id: 'textoSecundario',     g: 'Textos',              l: 'Texto secundario',                     d: '#66787c' },
    { id: 'bordes',              g: 'Bordes',              l: 'Bordes',                               d: '#d7e2e1' },
    { id: 'divisores',           g: 'Bordes',              l: 'Divisores',                            d: '#e6eeed' },
    { id: 'pendiente',           g: 'Estados',             l: 'Pendiente',                            d: '#d97706' },
    { id: 'completado',          g: 'Estados',             l: 'Completado',                           d: '#16a34a' },
    { id: 'cancelado',           g: 'Estados',             l: 'Cancelado',                            d: '#9ca3af' },
    { id: 'error',               g: 'Estados',             l: 'Error',                                d: '#dc2626' },
    { id: 'advertencia',         g: 'Estados',             l: 'Advertencia',                          d: '#d97706' },
    { id: 'tablaEncabezado',     g: 'Tablas, filtros y formularios', l: 'Encabezado de tablas',       d: '#f1f5f6' },
    { id: 'filtro',              g: 'Tablas, filtros y formularios', l: 'Botones de filtro',          d: '#f1f5f6' },
    { id: 'filtroActivo',        g: 'Tablas, filtros y formularios', l: 'Filtro activo',              d: '#ccfbf1' },
    { id: 'campoFondo',          g: 'Tablas, filtros y formularios', l: 'Campos de formulario y buscador', d: '#f1f5f6' },
    { id: 'naveFondo', g: 'Nave y modelo', l: 'Nave: fondo (transparente)', d: '#ffffff' },
    { id: 'naveTexto', g: 'Nave y modelo', l: 'Nave: letras', d: '#000000' },
    { id: 'modeloFondo', g: 'Nave y modelo', l: 'Modelo: fondo (transparente)', d: '#f1f5f6' },
    { id: 'modeloTexto', g: 'Nave y modelo', l: 'Modelo: letras y descripción', d: '#000000' },
    { id: 'menuFondo',           g: 'Tablas, filtros y formularios', l: 'Menús desplegables y menú lateral', d: '#ffffff' }
  ];

  var ALTO_LOGO_DEF = 40;
  var TITULO_DEF = 'Errores y Mejoras de Producción';
  var VERSION_DEF = 'ISO 1.5';

  /* ---------- Estado ---------- */
  var guardado = vacia();     // configuración vigente (la que ven todos)
  var borrador = vacia();     // lo que se está editando en el panel
  var panelAbierto = false;

  function vacia() {
    return { formato: FORMATO, colores: {}, logos: { claro: null, oscuro: null }, iconoApp: null, altoLogo: ALTO_LOGO_DEF, textos: {} };
  }
  function clonar(o) { return JSON.parse(JSON.stringify(o)); }

  function normalizarConfig(raw) {
    var c = vacia();
    if (!raw || typeof raw !== 'object') return c;
    if (raw.colores && typeof raw.colores === 'object') {
      TOKENS.forEach(function (t) {
        var v = hexValido(raw.colores[t.id]);
        if (v && v !== t.d.toLowerCase()) c.colores[t.id] = v;
      });
    }
    if (raw.logos && typeof raw.logos === 'object') {
      ['claro', 'oscuro'].forEach(function (k) {
        var L = raw.logos[k];
        if (L && typeof L.data === 'string' && /^data:image\/(png|jpeg|svg\+xml|webp);base64,/.test(L.data)) {
          c.logos[k] = { data: L.data, nombre: String(L.nombre || '').slice(0, 80) };
        }
      });
    }
    if (raw.textos && typeof raw.textos === 'object') {
      var tt = typeof raw.textos.titulo === 'string' ? raw.textos.titulo.trim().slice(0, 80) : '';
      if (tt && tt !== TITULO_DEF) c.textos.titulo = tt;
      if (typeof raw.textos.version === 'string') {
        var vv = raw.textos.version.trim().slice(0, 20);
        if (vv !== VERSION_DEF) c.textos.version = vv;
      }
    }
    if (raw.iconoApp && typeof raw.iconoApp === 'object' && typeof raw.iconoApp.data === 'string' &&
        /^data:image\/(png|jpeg|svg\+xml|webp);base64,/.test(raw.iconoApp.data)) {
      var bgApp = hexValido(raw.iconoApp.fondo) || '#ffffff';
      var mgApp = parseInt(raw.iconoApp.margen, 10);
      var rdApp = parseInt(raw.iconoApp.radio, 10);
      c.iconoApp = {
        data: raw.iconoApp.data,
        nombre: String(raw.iconoApp.nombre || '').slice(0, 80),
        fondo: bgApp,
        transparente: !!raw.iconoApp.transparente,
        margen: (!isNaN(mgApp) && mgApp >= 0 && mgApp <= 35) ? mgApp : 10,
        radio: (!isNaN(rdApp) && rdApp >= 0 && rdApp <= 50) ? rdApp : 22
      };
    }
    var alto = parseInt(raw.altoLogo, 10);
    if (alto >= 16 && alto <= 120) c.altoLogo = alto;
    if (raw.actualizado) c.actualizado = String(raw.actualizado);
    if (raw.por) c.por = String(raw.por);
    return c;
  }

  /* ---------- Utilidades de color ---------- */
  function hexValido(v) {
    if (typeof v !== 'string') return null;
    v = v.trim();
    if (/^#[0-9a-fA-F]{3}$/.test(v)) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    return /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null;
  }
  function aRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function aHex(r) {
    return '#' + r.map(function (n) { n = Math.max(0, Math.min(255, Math.round(n))); return (n < 16 ? '0' : '') + n.toString(16); }).join('');
  }
  function mezclar(h, con, t) {            // t = cuánto de "con" (0..1)
    var a = aRgb(h), b = aRgb(con);
    return aHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  function aclarar(h, t) { return mezclar(h, '#ffffff', t); }
  function oscurecer(h, t) { return mezclar(h, '#000000', t); }
  function luminancia(h) {
    var c = aRgb(h).map(function (n) { n /= 255; return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function defDe(id) { for (var i = 0; i < TOKENS.length; i++) if (TOKENS[i].id === id) return TOKENS[i].d.toLowerCase(); return '#ffffff'; }
  function efectivo(cfg, id) { return cfg.colores[id] || defDe(id); }

  /* ---------- Generación del CSS del tema ---------- */
  function generarCss(cfg) {
    var c = cfg.colores, root = [], r = [];
    function v(nombre, valor) { root.push(nombre + ':' + valor + ' !important'); }

    if (c.naveFondo) v('--rp-nave-fondo', c.naveFondo);
    if (c.naveTexto) v('--rp-nave-texto', c.naveTexto);
    if (c.modeloFondo) v('--rp-modelo-fondo', c.modeloFondo);
    if (c.modeloTexto) v('--rp-modelo-texto', c.modeloTexto);
    if (c.principal) v('--navy', c.principal);
    if (c.secundario) v('--navy-light', c.secundario);
    if (c.acento) v('--accent', c.acento);
    if (c.fondoGeneral) {
      v('--color-background-tertiary', c.fondoGeneral);
      r.push('body{background:' + c.fondoGeneral + ' !important}');
    }
    if (c.tarjetas) v('--color-background-primary', c.tarjetas);
    if (c.fondoSecundario) v('--color-background-secondary', c.fondoSecundario);
    if (c.textoPrincipal) v('--color-text-primary', c.textoPrincipal);
    if (c.textoSecundario) v('--color-text-secondary', c.textoSecundario);
    if (c.bordes) v('--color-border-secondary', c.bordes);
    if (c.divisores) v('--color-border-tertiary', c.divisores);
    if (c.completado) v('--green', c.completado);
    if (c.error) v('--red', c.error);
    if (c.advertencia) v('--amber', c.advertencia);

    if (c.encabezadoPagina) r.push('.top-bar,.rpi-prev-top{background:' + c.encabezadoPagina + ' !important}');
    if (c.encabezadoVentanas) r.push('.side-menu-header,.dash-header{background:' + c.encabezadoVentanas + ' !important}');
    if (c.textoEncabezado) r.push('.top-bar h1,.side-menu-header h3,.dash-header h2,.rpi-prev-top{color:' + c.textoEncabezado + ' !important}');

    var bp = c.botonPrincipal || c.principal;
    if (bp) {
      var bpd = oscurecer(bp, 0.22);
      r.push('.btn-navy{background:linear-gradient(135deg,' + bp + ',' + bpd + ') !important}');
      r.push('.btn-navy:hover{background:linear-gradient(135deg,' + bpd + ',' + bp + ') !important}');
    }
    if (c.botonPrincipalTexto) r.push('.btn-navy,.btn-navy i{color:' + c.botonPrincipalTexto + ' !important}');

    var SEC = '.btn:not(.btn-navy):not(.btn-purple):not(.btn-green):not(.btn-amber):not(.btn-github):not(.btn-excel):not(.btn-ghost):not(.btn-danger-ghost):not([style*="background"])';
    if (c.botonSecundario) r.push(SEC + '{background:' + c.botonSecundario + ' !important}');
    if (c.botonSecundarioTexto) r.push(SEC + ',' + SEC + ' i{color:' + c.botonSecundarioTexto + ' !important}');

    if (c.completado) {
      var k = c.completado;
      r.push('.plano-terminado-badge.done,.ruta-badge.done{background:' + aclarar(k, 0.86) + ' !important;border-color:' + aclarar(k, 0.45) + ' !important;color:' + oscurecer(k, 0.3) + ' !important}');
      r.push('.item-card.plano-done{background:linear-gradient(135deg,' + aclarar(k, 0.93) + ',' + aclarar(k, 0.86) + ') !important;border-color:' + aclarar(k, 0.45) + ' !important;border-left-color:' + k + ' !important}');
      r.push('.btn-green{background:linear-gradient(135deg,' + k + ',' + oscurecer(k, 0.2) + ') !important}');
    }
    if (c.pendiente) {
      var p = c.pendiente;
      r.push('.plano-terminado-badge.pendiente,.ruta-badge.pending,.event-pending,.week-stat-pending{background:' + aclarar(p, 0.86) + ' !important;color:' + oscurecer(p, 0.3) + ' !important}');
      r.push('.plano-terminado-badge.pendiente,.ruta-badge.pending{border-color:' + aclarar(p, 0.45) + ' !important}');
      r.push('.event-pending{border-left-color:' + p + ' !important}');
    }
    if (c.cancelado) {
      var x = c.cancelado;
      r.push('.item-card.item-cancelado{background:' + aclarar(x, 0.92) + ' !important;border-color:' + aclarar(x, 0.5) + ' !important;border-left-color:' + x + ' !important}');
      r.push('.cancelado-badge{background:' + x + ' !important}');
      r.push('.event-cancelled,.week-stat-cancelled{background:' + aclarar(x, 0.86) + ' !important;color:' + oscurecer(x, 0.3) + ' !important}');
      r.push('.event-cancelled{border-left-color:' + x + ' !important}');
    }
    if (c.error) r.push('.pill-error{background:' + aclarar(c.error, 0.88) + ' !important;color:' + oscurecer(c.error, 0.25) + ' !important}');

    if (c.tablaEncabezado) r.push('.pd-table th,.pdf-table th{background:' + c.tablaEncabezado + ' !important}');
    if (c.filtro) r.push('.btn-filter{background:' + c.filtro + ' !important}');
    if (c.filtroActivo) r.push('.btn-filter.active{background:' + c.filtroActivo + ' !important}');
    if (c.campoFondo) {
      r.push('.form-input,#search-input{background:' + c.campoFondo + ' !important}');
      r.push('.form-input:focus,#search-input:focus{background:var(--color-background-primary) !important}');
    }
    if (c.menuFondo) r.push('.dropdown-menu{background:' + c.menuFondo + ' !important}.side-menu{background:color-mix(in srgb,' + c.menuFondo + ' 62%,transparent) !important}');

    var hayLogo = !!(cfg.logos && (cfg.logos.claro || cfg.logos.oscuro));
    if (hayLogo) {
      r.push('.top-bar-left::before{display:none !important}');
      r.push('#modal-session .auth-icon-wrap{display:none !important}');
    }
    else if (c.principal) r.push('.top-bar-left::before{background-color:' + c.principal + ' !important;box-shadow:0 4px 10px -2px rgba(' + aRgb(c.principal).join(',') + ',0.5) !important}');

    var css = '';
    if (root.length) css += ':root{' + root.join(';') + '}\n';
    css += r.join('\n');
    return css;
  }

  /* ---------- Aplicación del tema ---------- */
  function elEstilo() {
    var st = document.getElementById('rpi-theme');
    if (!st) { st = document.createElement('style'); st.id = 'rpi-theme'; }
    // siempre al final del <head> para ganar a css/styles.css
    if (document.head && st.parentNode !== document.head) document.head.appendChild(st);
    else if (document.head && document.head.lastElementChild !== st) document.head.appendChild(st);
    return st;
  }

  function logoPara(cfg, fondoHex) {
    var oscuro = luminancia(fondoHex) < 0.4;
    var a = oscuro ? cfg.logos.oscuro : cfg.logos.claro;
    var b = oscuro ? cfg.logos.claro : cfg.logos.oscuro;
    return a || b || null;
  }

  function colocarLogo(contenedorSel, modo, alto, logo, ref) {
    var cont = document.querySelector(contenedorSel);
    if (!cont) return;
    var previo = cont.querySelector('img.rpi-logo[data-slot="' + ref + '"]');
    if (previo) previo.remove();
    if (!logo) return;
    var img = document.createElement('img');
    img.className = 'rpi-logo';
    img.setAttribute('data-slot', ref);
    img.alt = 'Logotipo';
    img.src = logo.data;
    img.style.cssText = 'height:' + alto + 'px;width:auto;max-width:60vw;object-fit:contain;flex-shrink:0;';
    img.onerror = function () { img.remove(); };
    if (modo === 'primero') {
      cont.insertBefore(img, cont.firstChild);
    } else if (modo === 'en-titulo') {
      var h3 = cont.querySelector('h3');
      if (h3) { img.style.display = 'inline-block'; img.style.verticalAlign = 'middle'; img.style.marginRight = '8px'; h3.insertBefore(img, h3.firstChild); }
    } else if (modo === 'antes-icono') {
      var icono = cont.querySelector('.auth-icon-wrap');
      img.style.display = 'block'; img.style.margin = '0 auto 10px';
      if (icono) cont.insertBefore(img, icono); else cont.insertBefore(img, cont.firstChild);
    }
  }

  function actualizarLogos(cfg) {
    var h = cfg.altoLogo || ALTO_LOGO_DEF;
    colocarLogo('.top-bar-left', 'primero', h, logoPara(cfg, efectivo(cfg, 'encabezadoPagina')), 'top');
    colocarLogo('.side-menu-header', 'en-titulo', Math.max(16, Math.round(h * 0.8)), logoPara(cfg, efectivo(cfg, 'menuFondo')), 'menu');
    colocarLogo('#modal-session .modal', 'antes-icono', Math.min(96, Math.round(h * 1.6)), logoPara(cfg, efectivo(cfg, 'tarjetas')), 'sesion');
  }

  function aplicarTextos(cfg) {
    var h1 = document.querySelector('.top-bar-left h1');
    if (!h1) return;
    var t = cfg.textos || {};
    var nodo = null;
    for (var i = 0; i < h1.childNodes.length; i++) {
      if (h1.childNodes[i].nodeType === 3 && h1.childNodes[i].nodeValue.trim()) { nodo = h1.childNodes[i]; break; }
    }
    if (nodo) {
      if (h1.getAttribute('data-rpi-orig') === null) h1.setAttribute('data-rpi-orig', nodo.nodeValue);
      nodo.nodeValue = t.titulo ? t.titulo + ' ' : h1.getAttribute('data-rpi-orig');
    }
    var b = h1.querySelector('.version-badge');
    if (b) {
      if (b.getAttribute('data-rpi-orig') === null) b.setAttribute('data-rpi-orig', b.textContent);
      if (t.version === undefined) { b.textContent = b.getAttribute('data-rpi-orig'); b.style.display = ''; }
      else if (t.version === '') { b.style.display = 'none'; }
      else { b.textContent = t.version; b.style.display = ''; }
    }
  }

  var claveIconoActual = '';
  var tituloDocOrig = null;

  function trazarCajaIcono(ctx, x, y, w, h, rad) {
    var r = Math.max(0, Math.min(rad, Math.min(w, h) / 2));
    ctx.beginPath();
    if (r <= 0) { ctx.rect(x, y, w, h); ctx.closePath(); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function dibujarIconoCanvas(ic, lado, usarRadio, margenForzado) {
    return new Promise(function (resolve, reject) {
      if (!ic || !ic.data) { reject(new Error('Sin imagen')); return; }
      var im = new Image();
      im.onload = function () {
        try {
          var cv = document.createElement('canvas');
          cv.width = lado; cv.height = lado;
          var ctx = cv.getContext('2d');
          var radPct = usarRadio ? (ic.radio != null ? ic.radio : 22) : 0;
          var radPx = Math.round(lado * (radPct / 100));
          ctx.save();
          if (radPx > 0) { trazarCajaIcono(ctx, 0, 0, lado, lado, radPx); ctx.clip(); }
          if (!ic.transparente) {
            ctx.fillStyle = hexValido(ic.fondo) || '#ffffff';
            ctx.fillRect(0, 0, lado, lado);
          }
          var mg = (margenForzado != null) ? margenForzado : (ic.margen != null ? ic.margen : 10);
          var pad = Math.round(lado * (mg / 100));
          var disp = Math.max(1, lado - pad * 2);
          var iw = im.naturalWidth || im.width || lado;
          var ih = im.naturalHeight || im.height || lado;
          var esc = Math.min(disp / iw, disp / ih);
          var dw = iw * esc, dh = ih * esc;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(im, (lado - dw) / 2, (lado - dh) / 2, dw, dh);
          ctx.restore();
          resolve(cv.toDataURL('image/png'));
        } catch (err) { reject(err); }
      };
      im.onerror = function () { reject(new Error('No se pudo cargar el logo de la aplicación.')); };
      im.src = ic.data;
    });
  }

  function asegurarLinkHead(rel) {
    if (!document.head) return null;
    var el = document.head.querySelector('link[rel="' + rel + '"]');
    if (!el) {
      el = document.createElement('link');
      el.setAttribute('rel', rel);
      document.head.appendChild(el);
    }
    return el;
  }

  function aplicarIconoApp(cfg) {
    if (!document.head) return;
    if (tituloDocOrig === null && document.title) tituloDocOrig = document.title;
    if (tituloDocOrig !== null) {
      document.title = (cfg.textos && cfg.textos.titulo) ? cfg.textos.titulo : tituloDocOrig;
    }
    var ic = cfg && cfg.iconoApp ? cfg.iconoApp : null;
    var lIcon = asegurarLinkHead('icon');
    var lApple = asegurarLinkHead('apple-touch-icon');
    if (!ic) {
      if (claveIconoActual !== 'default') {
        claveIconoActual = 'default';
        if (lIcon) { lIcon.setAttribute('type', 'image/svg+xml'); lIcon.setAttribute('href', 'icons/icon.svg'); }
        if (lApple) { lApple.setAttribute('href', 'icons/icon.svg'); }
      }
      return;
    }
    var clave = [ic.data.length, ic.data.slice(-32), ic.fondo, ic.transparente ? 1 : 0, ic.margen, ic.radio].join('|');
    if (clave === claveIconoActual) return;
    claveIconoActual = clave;
    dibujarIconoCanvas(ic, 64, true).then(function (png64) {
      if (claveIconoActual !== clave) return;
      if (lIcon) { lIcon.setAttribute('type', 'image/png'); lIcon.setAttribute('href', png64); }
    }).catch(function () {});
    dibujarIconoCanvas(ic, 180, !!ic.transparente).then(function (png180) {
      if (claveIconoActual !== clave) return;
      if (lApple) { lApple.setAttribute('href', png180); }
    }).catch(function () {});
  }

  function aplicarTema(cfg) {
    try {
      elEstilo().textContent = generarCss(cfg);
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', cfg.colores.principal || '#0f6e8c');
      aplicarIconoApp(cfg);
      if (document.body) { actualizarLogos(cfg); aplicarTextos(cfg); }
    } catch (e) { console.warn('[Personalización] No se pudo aplicar el tema:', e); }
  }

  function leerCache() {
    try { var raw = localStorage.getItem(CACHE_KEY); return raw ? normalizarConfig(JSON.parse(raw)) : null; }
    catch (e) { return null; }
  }
  function guardarCache(cfg) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cfg)); } catch (e) { /* sin espacio: se ignora */ }
  }
  function borrarCache() { try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* nada */ } }

  /* ---------- Carga inicial (todos los usuarios) ---------- */
  // GitHub Pages puede tardar unos minutos en publicar un archivo recién guardado.
  // Si la copia local es más nueva (guardada hace menos de 30 min), se respeta.
  function esReciente(c) {
    var t = c && c.actualizado ? Date.parse(c.actualizado) : NaN;
    return !isNaN(t) && (Date.now() - t) < 30 * 60 * 1000;
  }

  function cargarPersonalizacion() {
    return fetch(ARCHIVO + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (resp) {
        var local = leerCache();
        if (resp.status === 404) {
          if (local && esReciente(local)) guardado = local;
          else { guardado = vacia(); borrarCache(); }
          if (!panelAbierto) aplicarTema(guardado);
          return;
        }
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json().then(function (json) {
          var remoto = normalizarConfig(json);
          if (local && esReciente(local) && (!remoto.actualizado || local.actualizado > remoto.actualizado)) {
            guardado = local;
          } else {
            guardado = remoto;
            guardarCache(guardado);
          }
          if (!panelAbierto) aplicarTema(guardado);
        });
      })
      .catch(function (e) { console.warn('[Personalización] Se usa la copia local:', e && e.message); });
  }

  // 1) Tema desde la copia local, lo antes posible (evita parpadeos)
  var enCache = leerCache();
  if (enCache) { guardado = enCache; aplicarTema(guardado); }

  // 2) Al terminar de cargar el HTML: reacomoda estilo/logos y pide el archivo vigente
  function alListo() {
    aplicarTema(guardado);
    cargarPersonalizacion();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', alListo);
  else alListo();

  /* ====================================================================
     PANEL DE ADMINISTRACIÓN
     ==================================================================== */
  function toast(msg, tipo) {
    if (typeof showToast === 'function') showToast(msg, tipo || 'info');
    else alert(msg);
  }

  function esAdminPrincipal() {
    return (typeof soyAdminPrincipal === 'function') && soyAdminPrincipal();
  }

  function inyectarEstilosPanel() {
    if (document.getElementById('rpi-pers-style')) return;
    var st = document.createElement('style');
    st.id = 'rpi-pers-style';
    st.textContent = [
      '.rpi-pers-box{width:780px !important;max-width:100%}',
      '.rpi-pers-tabs{display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap}',
      '.rpi-pers-tabs button{padding:8px 16px;border-radius:99px;border:1px solid var(--color-border-secondary);background:var(--color-background-primary);color:var(--color-text-secondary);font-weight:700;font-size:13px;cursor:pointer;font-family:inherit}',
      '.rpi-pers-tabs button.active{background:var(--navy);border-color:var(--navy);color:#fff}',
      '.rpi-prev{border:1px dashed var(--color-border-secondary);border-radius:14px;padding:10px;margin-bottom:14px;background:var(--color-background-tertiary)}',
      '.rpi-prev-top{background:#fff;color:var(--color-text-primary);border-radius:12px;padding:10px 14px;font-weight:800;font-size:13px;margin-bottom:10px;display:flex;align-items:center;gap:10px}',
      '.rpi-prev-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px}',
      '.rpi-prev .form-input{max-width:220px;min-height:36px}',
      '.rpi-prev table{width:100%;border-collapse:collapse;font-size:12px;background:var(--color-background-primary)}',
      '.rpi-prev td{padding:6px 10px;border-bottom:1px solid var(--color-border-tertiary)}',
      '.rpi-grupo{margin:14px 0 6px;font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--color-text-secondary)}',
      '.rpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:8px}',
      '.rpi-fila{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--color-border-tertiary);border-radius:10px;background:var(--color-background-primary)}',
      '.rpi-fila label{flex:1;font-size:12.5px;font-weight:600;color:var(--color-text-primary);min-width:0}',
      '.rpi-fila input[type=color]{width:38px;height:30px;padding:0;border:1px solid var(--color-border-secondary);border-radius:6px;background:none;cursor:pointer}',
      '.rpi-fila input[type=text]{width:84px;padding:6px 8px;border:1px solid var(--color-border-secondary);border-radius:8px;font-family:monospace;font-size:12px;text-transform:uppercase;background:var(--color-background-secondary);color:var(--color-text-primary)}',
      '.rpi-fila input[type=text].rpi-mal{border-color:#dc2626;background:#fee2e2}',
      '.rpi-fila.rpi-cambiado{border-color:var(--navy)}',
      '.rpi-fila button{border:none;background:none;cursor:pointer;color:var(--color-text-secondary);font-size:14px;padding:2px 4px}',
      '.rpi-logo-slot{border:1px solid var(--color-border-secondary);border-radius:14px;padding:12px;margin-bottom:12px;background:var(--color-background-primary)}',
      '.rpi-logo-slot h4{font-size:13px;margin-bottom:8px;color:var(--color-text-primary)}',
      '.rpi-logo-caja{min-height:84px;border-radius:10px;display:flex;align-items:center;justify-content:center;padding:10px;margin-bottom:8px;border:1px dashed var(--color-border-secondary);color:#64748b;font-size:12px}',
      '.rpi-logo-caja.rpi-claro{background:#ffffff}',
      '.rpi-logo-caja.rpi-oscuro{background:#1f2a2e;color:#94a3b8}',
      '.rpi-logo-caja img{object-fit:contain;max-width:100%}',
      '.rpi-app-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:12px}',
      '.rpi-app-mock{border:1px solid var(--color-border-secondary);border-radius:14px;padding:14px 12px;background:var(--color-background-secondary);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:132px;text-align:center}',
      '.rpi-app-mock small{font-size:11px;font-weight:700;color:var(--color-text-secondary);text-transform:uppercase;letter-spacing:.03em}',
      '.rpi-app-ico{width:72px;height:72px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 6px 12px rgba(15,23,42,.16))}',
      '.rpi-app-ico img{width:72px;height:72px;object-fit:contain;display:block}',
      '.rpi-app-lbl{font-size:12px;font-weight:700;color:var(--color-text-primary);max-width:170px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rpi-app-tab{display:inline-flex;align-items:center;gap:8px;background:var(--color-background-primary);border:1px solid var(--color-border-secondary);border-radius:10px 10px 0 0;padding:8px 12px;max-width:220px;box-shadow:0 2px 6px rgba(0,0,0,.05)}',
      '.rpi-app-tab img{width:18px;height:18px;object-fit:contain;flex-shrink:0}',
      '.rpi-app-tab span{font-size:12px;font-weight:600;color:var(--color-text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rpi-app-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}',
      '.rpi-chip-opt{padding:6px 12px;border-radius:99px;border:1px solid var(--color-border-secondary);background:var(--color-background-secondary);color:var(--color-text-primary);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit}',
      '.rpi-chip-opt.active{background:var(--navy);border-color:var(--navy);color:#fff}',
      '.rpi-pers-foot{display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;margin-top:16px;padding-top:12px;border-top:1px solid var(--color-border-tertiary)}',
      '.rpi-pers-foot .rpi-der{display:flex;gap:8px;flex-wrap:wrap}',
      '.rpi-nota{font-size:12px;color:var(--color-text-secondary);margin:6px 0}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function construirPanel() {
    if (document.getElementById('rpi-pers-modal')) return;
    inyectarEstilosPanel();
    var grupos = [];
    TOKENS.forEach(function (t) { if (grupos.indexOf(t.g) < 0) grupos.push(t.g); });
    var html = '';
    grupos.forEach(function (g) {
      html += '<div class="rpi-grupo">' + g + '</div><div class="rpi-grid">';
      TOKENS.filter(function (t) { return t.g === g; }).forEach(function (t) {
        html += '<div class="rpi-fila" id="rpi-fila-' + t.id + '">' +
          '<label for="rpi-hex-' + t.id + '">' + t.l + '</label>' +
          '<input type="color" id="rpi-col-' + t.id + '" value="' + t.d + '" aria-label="Selector de ' + t.l + '">' +
          '<input type="text" id="rpi-hex-' + t.id + '" value="' + t.d.toUpperCase() + '" maxlength="7" spellcheck="false" aria-label="Código HEX de ' + t.l + '">' +
          '<button type="button" id="rpi-rst-' + t.id + '" title="Volver al color original" aria-label="Volver al color original">↺</button>' +
          '</div>';
      });
      html += '</div>';
    });

    var modal = document.createElement('div');
    modal.className = 'modal-bg';
    modal.id = 'rpi-pers-modal';
    modal.innerHTML =
      '<div class="modal rpi-pers-box" onclick="event.stopPropagation()">' +
        '<div class="modal-header"><h2><i class="ti ti-palette"></i> PERSONALIZACIÓN</h2>' +
        '<button type="button" class="btn-ghost btn" id="rpi-pers-x" title="Cerrar sin guardar"><i class="ti ti-x"></i></button></div>' +
        '<div class="rpi-pers-tabs"><button type="button" id="rpi-tab-colores" class="active">Colores</button><button type="button" id="rpi-tab-logos">Logotipo y nombre</button><button type="button" id="rpi-tab-app">Logo de la aplicación</button></div>' +
        '<div class="rpi-nota">Los cambios se ven al instante en esta pantalla. Solo se guardan para todos al pulsar APLICAR CAMBIOS.</div>' +
        '<div id="rpi-pers-colores">' +
          '<div class="rpi-prev"><div class="rpi-prev-top"><span class="rpi-prev-logo"></span><span class="rpi-prev-titulo">Vista previa · Encabezado</span> <span class="version-badge rpi-prev-ver">ISO</span></div>' +
            '<div class="rpi-prev-row"><button type="button" class="btn btn-navy btn-sm">Principal</button><button type="button" class="btn btn-sm">Secundario</button><button type="button" class="btn btn-green btn-sm">Completado</button><button type="button" class="btn btn-amber btn-sm">Advertencia</button></div>' +
            '<div class="rpi-prev-row"><span class="plano-terminado-badge done">Terminado</span><span class="plano-terminado-badge pendiente">Pendiente</span><span class="cancelado-badge">Cancelado</span><button type="button" class="btn-filter">Filtro</button><button type="button" class="btn-filter active">Activo</button></div>' +
            '<div class="rpi-prev-row"><input class="form-input" placeholder="Campo de formulario" tabindex="-1"></div>' +
            '<table class="pd-table"><thead><tr><th>Columna</th><th>Columna</th></tr></thead><tbody><tr><td>Dato</td><td>Dato</td></tr></tbody></table>' +
          '</div>' + html +
        '</div>' +
        '<div id="rpi-pers-logos" style="display:none">' +
          '<div class="rpi-logo-slot"><h4>Nombre del encabezado</h4>' +
            '<label class="rpi-nota" for="rpi-titulo" style="display:block">Título principal (vacío = nombre original)</label>' +
            '<input class="form-input" id="rpi-titulo" maxlength="80" placeholder="' + TITULO_DEF + '">' +
            '<label class="rpi-nota" for="rpi-version" style="display:block;margin-top:8px">Etiqueta de versión (vacía = se oculta)</label>' +
            '<input class="form-input" id="rpi-version" maxlength="20" placeholder="Sin etiqueta" style="max-width:200px"></div>' +
          '<div class="rpi-nota">Formatos: PNG, JPG, SVG o WEBP. Se conservan las proporciones originales. El logotipo claro se usa sobre fondos claros y el oscuro sobre fondos oscuros; si solo subes uno, se usa en ambos casos. Al subir un logotipo, reemplaza el ícono azul del encabezado.</div>' +
          '<div class="rpi-logo-slot"><h4>Logotipo para fondos claros</h4><div class="rpi-logo-caja rpi-claro" id="rpi-caja-claro">Sin logotipo</div>' +
            '<input type="file" id="rpi-file-claro" accept="image/png,image/jpeg,image/svg+xml,image/webp" style="display:none">' +
            '<button type="button" class="btn btn-sm" id="rpi-subir-claro"><i class="ti ti-upload"></i> Subir imagen</button> ' +
            '<button type="button" class="btn btn-sm" id="rpi-quitar-claro"><i class="ti ti-trash"></i> Quitar</button></div>' +
          '<div class="rpi-logo-slot"><h4>Logotipo para fondos oscuros</h4><div class="rpi-logo-caja rpi-oscuro" id="rpi-caja-oscuro">Sin logotipo</div>' +
            '<input type="file" id="rpi-file-oscuro" accept="image/png,image/jpeg,image/svg+xml,image/webp" style="display:none">' +
            '<button type="button" class="btn btn-sm" id="rpi-subir-oscuro"><i class="ti ti-upload"></i> Subir imagen</button> ' +
            '<button type="button" class="btn btn-sm" id="rpi-quitar-oscuro"><i class="ti ti-trash"></i> Quitar</button></div>' +
          '<div class="rpi-logo-slot"><h4>Tamaño del logotipo</h4>' +
            '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><input type="range" id="rpi-alto" min="16" max="120" step="2" style="flex:1;min-width:160px"><b id="rpi-alto-val"></b></div>' +
            '<div class="rpi-nota">Altura en el encabezado (el ancho se ajusta solo). En el menú lateral y en el inicio de sesión se escala en proporción.</div></div>' +
        '</div>' +
        '<div id="rpi-pers-app" style="display:none">' +
          '<div class="rpi-app-grid">' +
            '<div class="rpi-app-mock"><small>App instalada (Celular / PC)</small><div class="rpi-app-ico"><img id="rpi-app-prev-ico" src="icons/icon.svg" alt="Ícono de la aplicación"></div><div class="rpi-app-lbl" id="rpi-app-prev-lbl"></div></div>' +
            '<div class="rpi-app-mock"><small>Pestaña del navegador</small><div class="rpi-app-tab"><img id="rpi-app-prev-fav" src="icons/icon.svg" alt="Favicon"><span id="rpi-app-prev-tab"></span></div><div class="rpi-nota" style="margin:0">Favicon y acceso directo</div></div>' +
          '</div>' +
          '<div class="rpi-logo-slot"><h4>Imagen del logo de la aplicación</h4>' +
            '<div class="rpi-nota">Este logo identifica a la aplicación en la pestaña del navegador, en accesos directos de iPhone/Android y al instalar la aplicación (PWA) en celular o computadora. Formatos: PNG, JPG, SVG o WEBP.</div>' +
            '<input type="file" id="rpi-file-app" accept="image/png,image/jpeg,image/svg+xml,image/webp" style="display:none">' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
              '<button type="button" class="btn btn-navy btn-sm" id="rpi-subir-app"><i class="ti ti-upload"></i> Subir logo</button>' +
              '<button type="button" class="btn btn-sm" id="rpi-copiar-enc-app"><i class="ti ti-copy"></i> Usar logotipo del encabezado</button>' +
              '<button type="button" class="btn btn-sm" id="rpi-aplicar-a-enc"><i class="ti ti-replace"></i> Usar también en encabezado y login</button>' +
              '<button type="button" class="btn btn-sm" id="rpi-quitar-app"><i class="ti ti-trash"></i> Quitar</button>' +
            '</div>' +
            '<div class="rpi-nota" id="rpi-app-nombre" style="margin-top:8px"></div>' +
          '</div>' +
          '<div class="rpi-logo-slot" id="rpi-app-ajustes"><h4>Presentación del ícono</h4>' +
            '<label class="rpi-nota" style="display:block;margin-top:0">Fondo del ícono</label>' +
            '<div class="rpi-app-chips" style="margin-bottom:10px">' +
              '<button type="button" class="rpi-chip-opt" data-app-bg="blanco">Blanco</button>' +
              '<button type="button" class="rpi-chip-opt" data-app-bg="marca">Color principal</button>' +
              '<button type="button" class="rpi-chip-opt" data-app-bg="transparente">Transparente</button>' +
              '<input type="color" id="rpi-app-color" value="#ffffff" title="Color personalizado de fondo" aria-label="Color personalizado de fondo" style="width:38px;height:30px;padding:0;border:1px solid var(--color-border-secondary);border-radius:6px;background:none;cursor:pointer">' +
            '</div>' +
            '<label class="rpi-nota" style="display:block">Forma del ícono</label>' +
            '<div class="rpi-app-chips" style="margin-bottom:10px">' +
              '<button type="button" class="rpi-chip-opt" data-app-rad="22">Cuadrado redondeado</button>' +
              '<button type="button" class="rpi-chip-opt" data-app-rad="50">Circular</button>' +
              '<button type="button" class="rpi-chip-opt" data-app-rad="0">Cuadrado</button>' +
            '</div>' +
            '<label class="rpi-nota" for="rpi-app-margen" style="display:block">Margen interno del logo</label>' +
            '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><input type="range" id="rpi-app-margen" min="0" max="30" step="2" style="flex:1;min-width:160px"><b id="rpi-app-margen-val">10%</b></div>' +
          '</div>' +
        '</div>' +
        '<div class="rpi-pers-foot">' +
          '<button type="button" class="btn btn-sm" id="rpi-btn-restablecer"><i class="ti ti-rotate"></i> RESTABLECER CONFIGURACIÓN ORIGINAL</button>' +
          '<div class="rpi-der"><button type="button" class="btn btn-sm" id="rpi-btn-cancelar">CANCELAR</button>' +
          '<button type="button" class="btn btn-navy btn-sm" id="rpi-btn-aplicar"><i class="ti ti-check"></i> APLICAR CAMBIOS</button></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);

    // eventos
    document.getElementById('rpi-pers-x').onclick = cancelarPersonalizacion;
    document.getElementById('rpi-btn-cancelar').onclick = cancelarPersonalizacion;
    document.getElementById('rpi-btn-aplicar').onclick = aplicarCambiosPersonalizacion;
    document.getElementById('rpi-btn-restablecer').onclick = restablecerPersonalizacion;
    document.getElementById('rpi-tab-colores').onclick = function () { cambiarPestana('colores'); };
    document.getElementById('rpi-tab-logos').onclick = function () { cambiarPestana('logos'); };
    document.getElementById('rpi-tab-app').onclick = function () { cambiarPestana('app'); };

    var fileApp = document.getElementById('rpi-file-app');
    document.getElementById('rpi-subir-app').onclick = function () { fileApp.click(); };
    fileApp.onchange = function () {
      var f = fileApp.files && fileApp.files[0];
      fileApp.value = '';
      if (!f) return;
      procesarImagen(f, 512, 512).then(function (imgObj) {
        var prev = borrador.iconoApp || {};
        borrador.iconoApp = {
          data: imgObj.data,
          nombre: imgObj.nombre,
          fondo: hexValido(prev.fondo) || '#ffffff',
          transparente: !!prev.transparente,
          margen: prev.margen != null ? prev.margen : 10,
          radio: prev.radio != null ? prev.radio : 22
        };
        refrescarIconoAppUI();
        vistaPrevia();
      }).catch(function (err) { toast(err && err.message ? err.message : 'No se pudo cargar la imagen.', 'warning'); });
    };
    document.getElementById('rpi-copiar-enc-app').onclick = function () {
      var base = (borrador.logos && (borrador.logos.claro || borrador.logos.oscuro)) || null;
      if (!base) { toast('Primero sube un logotipo en la pestaña «Logotipo y nombre» o usa «Subir logo».', 'warning'); return; }
      var prev = borrador.iconoApp || {};
      borrador.iconoApp = {
        data: base.data,
        nombre: base.nombre || 'logotipo-encabezado',
        fondo: hexValido(prev.fondo) || '#ffffff',
        transparente: !!prev.transparente,
        margen: prev.margen != null ? prev.margen : 10,
        radio: prev.radio != null ? prev.radio : 22
      };
      refrescarIconoAppUI();
      vistaPrevia();
      toast('Logotipo del encabezado aplicado al ícono de la aplicación.', 'info');
    };
    document.getElementById('rpi-aplicar-a-enc').onclick = function () {
      if (!borrador.iconoApp) return;
      borrador.logos.claro = { data: borrador.iconoApp.data, nombre: borrador.iconoApp.nombre || 'logo-app' };
      refrescarLogos();
      vistaPrevia();
      toast('Logo aplicado también al encabezado, menú lateral e inicio de sesión.', 'info');
    };
    document.getElementById('rpi-quitar-app').onclick = function () {
      borrador.iconoApp = null;
      refrescarIconoAppUI();
      vistaPrevia();
    };
    modal.querySelectorAll('[data-app-bg]').forEach(function (b) {
      b.onclick = function () {
        if (!borrador.iconoApp) return;
        var modo = b.getAttribute('data-app-bg');
        if (modo === 'transparente') { borrador.iconoApp.transparente = true; }
        else if (modo === 'blanco') { borrador.iconoApp.transparente = false; borrador.iconoApp.fondo = '#ffffff'; }
        else if (modo === 'marca') { borrador.iconoApp.transparente = false; borrador.iconoApp.fondo = efectivo(borrador, 'principal'); }
        refrescarIconoAppUI();
        vistaPrevia();
      };
    });
    var colApp = document.getElementById('rpi-app-color');
    colApp.oninput = function () {
      if (!borrador.iconoApp) return;
      var hx = hexValido(colApp.value);
      if (!hx) return;
      borrador.iconoApp.transparente = false;
      borrador.iconoApp.fondo = hx;
      refrescarIconoAppUI();
      vistaPrevia();
    };
    modal.querySelectorAll('[data-app-rad]').forEach(function (b) {
      b.onclick = function () {
        if (!borrador.iconoApp) return;
        borrador.iconoApp.radio = parseInt(b.getAttribute('data-app-rad'), 10);
        refrescarIconoAppUI();
        vistaPrevia();
      };
    });
    var rngApp = document.getElementById('rpi-app-margen');
    rngApp.oninput = function () {
      if (!borrador.iconoApp) return;
      borrador.iconoApp.margen = parseInt(rngApp.value, 10);
      document.getElementById('rpi-app-margen-val').textContent = rngApp.value + '%';
      vistaPrevia();
    };

    TOKENS.forEach(function (t) {
      var sel = document.getElementById('rpi-col-' + t.id);
      var hex = document.getElementById('rpi-hex-' + t.id);
      sel.oninput = function () { ponerColor(t.id, sel.value); };
      hex.oninput = function () {
        var v = hexValido(hex.value.charAt(0) === '#' ? hex.value : '#' + hex.value);
        if (v) { hex.classList.remove('rpi-mal'); ponerColor(t.id, v, true); }
        else hex.classList.add('rpi-mal');
      };
      hex.onblur = function () { sincronizarFila(t.id); };
      document.getElementById('rpi-rst-' + t.id).onclick = function () { ponerColor(t.id, t.d); };
    });

    ['claro', 'oscuro'].forEach(function (k) {
      var file = document.getElementById('rpi-file-' + k);
      document.getElementById('rpi-subir-' + k).onclick = function () { file.click(); };
      document.getElementById('rpi-quitar-' + k).onclick = function () { borrador.logos[k] = null; refrescarLogos(); vistaPrevia(); };
      file.onchange = function () {
        var f = file.files && file.files[0];
        file.value = '';
        if (!f) return;
        procesarImagen(f).then(function (logo) {
          borrador.logos[k] = logo; refrescarLogos(); vistaPrevia();
        }).catch(function (err) { toast(err && err.message ? err.message : 'No se pudo cargar la imagen.', 'warning'); });
      };
    });
    var alto = document.getElementById('rpi-alto');
    alto.oninput = function () { borrador.altoLogo = parseInt(alto.value, 10); document.getElementById('rpi-alto-val').textContent = alto.value + ' px'; vistaPrevia(); };
    var campoTitulo = document.getElementById('rpi-titulo'), campoVersion = document.getElementById('rpi-version');
    campoTitulo.oninput = function () {
      var v = campoTitulo.value.trim();
      if (!borrador.textos) borrador.textos = {};
      if (!v || v === TITULO_DEF) delete borrador.textos.titulo; else borrador.textos.titulo = v;
      vistaPrevia();
    };
    campoVersion.oninput = function () {
      var v = campoVersion.value.trim();
      if (!borrador.textos) borrador.textos = {};
      if (v === VERSION_DEF) delete borrador.textos.version; else borrador.textos.version = v;
      vistaPrevia();
    };
  }

  function cambiarPestana(cual) {
    document.getElementById('rpi-pers-colores').style.display = cual === 'colores' ? '' : 'none';
    document.getElementById('rpi-pers-logos').style.display = cual === 'logos' ? '' : 'none';
    document.getElementById('rpi-pers-app').style.display = cual === 'app' ? '' : 'none';
    document.getElementById('rpi-tab-colores').classList.toggle('active', cual === 'colores');
    document.getElementById('rpi-tab-logos').classList.toggle('active', cual === 'logos');
    document.getElementById('rpi-tab-app').classList.toggle('active', cual === 'app');
  }

  function sincronizarFila(id) {
    var v = efectivo(borrador, id);
    var sel = document.getElementById('rpi-col-' + id), hex = document.getElementById('rpi-hex-' + id);
    if (sel) sel.value = v;
    if (hex) { hex.value = v.toUpperCase(); hex.classList.remove('rpi-mal'); }
    var fila = document.getElementById('rpi-fila-' + id);
    if (fila) fila.classList.toggle('rpi-cambiado', !!borrador.colores[id]);
  }

  function ponerColor(id, valor, desdeTexto) {
    var v = hexValido(valor);
    if (!v) return;
    if (v === defDe(id)) delete borrador.colores[id]; else borrador.colores[id] = v;
    if (desdeTexto) {
      var sel = document.getElementById('rpi-col-' + id); if (sel) sel.value = v;
      var fila = document.getElementById('rpi-fila-' + id); if (fila) fila.classList.toggle('rpi-cambiado', !!borrador.colores[id]);
    } else sincronizarFila(id);
    vistaPrevia();
  }

  function refrescarControles() {
    TOKENS.forEach(function (t) { sincronizarFila(t.id); });
    refrescarLogos();
    var alto = document.getElementById('rpi-alto');
    alto.value = borrador.altoLogo || ALTO_LOGO_DEF;
    var tx = borrador.textos || {};
    document.getElementById('rpi-titulo').value = tx.titulo || '';
    document.getElementById('rpi-version').value = (tx.version === undefined) ? VERSION_DEF : tx.version;
    document.getElementById('rpi-alto-val').textContent = alto.value + ' px';
    refrescarIconoAppUI();
  }

  function refrescarIconoAppPreview() {
    var modal = document.getElementById('rpi-pers-modal');
    if (!modal) return;
    var nombreApp = (borrador.textos && borrador.textos.titulo) || TITULO_DEF;
    var lbl = document.getElementById('rpi-app-prev-lbl');
    var tab = document.getElementById('rpi-app-prev-tab');
    if (lbl) lbl.textContent = nombreApp;
    if (tab) tab.textContent = nombreApp;
    var imIco = document.getElementById('rpi-app-prev-ico');
    var imFav = document.getElementById('rpi-app-prev-fav');
    var ic = borrador.iconoApp;
    if (!ic) {
      if (imIco) imIco.src = 'icons/icon.svg';
      if (imFav) imFav.src = 'icons/icon.svg';
      return;
    }
    dibujarIconoCanvas(ic, 144, true).then(function (url) { if (imIco && borrador.iconoApp === ic) imIco.src = url; }).catch(function () {});
    dibujarIconoCanvas(ic, 64, true).then(function (url) { if (imFav && borrador.iconoApp === ic) imFav.src = url; }).catch(function () {});
  }

  function refrescarIconoAppUI() {
    var modal = document.getElementById('rpi-pers-modal');
    if (!modal) return;
    var ic = borrador.iconoApp;
    var nom = document.getElementById('rpi-app-nombre');
    if (nom) nom.textContent = ic ? ('Logo activo: ' + (ic.nombre || 'imagen personalizada')) : 'Actualmente se usa el ícono original del sistema (icons/icon.svg).';
    var bQuitar = document.getElementById('rpi-quitar-app');
    var bAplEnc = document.getElementById('rpi-aplicar-a-enc');
    if (bQuitar) bQuitar.disabled = !ic;
    if (bAplEnc) bAplEnc.disabled = !ic;
    var aj = document.getElementById('rpi-app-ajustes');
    if (aj) { aj.style.opacity = ic ? '1' : '.55'; aj.style.pointerEvents = ic ? '' : 'none'; }
    var col = document.getElementById('rpi-app-color');
    if (col) col.value = (ic && hexValido(ic.fondo)) || '#ffffff';
    var mg = ic && ic.margen != null ? ic.margen : 10;
    var rng = document.getElementById('rpi-app-margen');
    var rngVal = document.getElementById('rpi-app-margen-val');
    if (rng) rng.value = mg;
    if (rngVal) rngVal.textContent = mg + '%';
    var marcaHex = efectivo(borrador, 'principal');
    var bgActual = (ic && hexValido(ic.fondo)) || '#ffffff';
    modal.querySelectorAll('[data-app-bg]').forEach(function (b) {
      var k = b.getAttribute('data-app-bg');
      var on = false;
      if (ic) {
        if (k === 'transparente') on = !!ic.transparente;
        else if (k === 'blanco') on = !ic.transparente && bgActual === '#ffffff';
        else if (k === 'marca') on = !ic.transparente && bgActual === marcaHex;
      }
      b.classList.toggle('active', on);
    });
    var rad = String(ic && ic.radio != null ? ic.radio : 22);
    modal.querySelectorAll('[data-app-rad]').forEach(function (b) {
      b.classList.toggle('active', !!ic && b.getAttribute('data-app-rad') === rad);
    });
    refrescarIconoAppPreview();
  }

  function refrescarLogos() {
    ['claro', 'oscuro'].forEach(function (k) {
      var caja = document.getElementById('rpi-caja-' + k);
      var L = borrador.logos[k];
      caja.innerHTML = '';
      if (L) {
        var img = document.createElement('img');
        img.src = L.data; img.alt = 'Vista previa del logotipo';
        img.style.maxHeight = '64px';
        caja.appendChild(img);
      } else caja.textContent = 'Sin logotipo';
    });
  }

  // Vista previa en tiempo real (solo en este navegador hasta APLICAR)
  function vistaPrevia() {
    aplicarTema(borrador);
    refrescarIconoAppPreview();
    var pt = document.querySelector('.rpi-prev-titulo');
    if (pt) pt.textContent = (borrador.textos && borrador.textos.titulo) || 'Vista previa · Encabezado';
    var pv = document.querySelector('.rpi-prev-ver');
    if (pv) {
      var vv = borrador.textos ? borrador.textos.version : undefined;
      pv.textContent = (vv === undefined) ? VERSION_DEF : vv;
      pv.style.display = (vv === '') ? 'none' : '';
    }
    var cont = document.querySelector('.rpi-prev-logo');
    if (cont) {
      cont.innerHTML = '';
      var logo = logoPara(borrador, efectivo(borrador, 'encabezadoPagina'));
      if (logo) {
        var img = document.createElement('img');
        img.src = logo.data; img.alt = 'Logotipo';
        img.style.cssText = 'height:' + Math.min(40, borrador.altoLogo || ALTO_LOGO_DEF) + 'px;width:auto;object-fit:contain';
        cont.appendChild(img);
      }
    }
  }

  function abrirPersonalizacion(pestanaInicial) {
    if (!esAdminPrincipal()) {
      toast('🔒 Solo el administrador principal puede personalizar la apariencia.', 'warning');
      return;
    }
    construirPanel();
    borrador = clonar(guardado);
    panelAbierto = true;
    refrescarControles();
    cambiarPestana(pestanaInicial === 'app' || pestanaInicial === 'logos' ? pestanaInicial : 'colores');
    vistaPrevia();
    document.getElementById('rpi-pers-modal').classList.add('open');
  }

  function cerrarPanel() {
    panelAbierto = false;
    var m = document.getElementById('rpi-pers-modal');
    if (m) m.classList.remove('open');
  }

  function cancelarPersonalizacion() {
    aplicarTema(guardado);           // deshace la vista previa
    cerrarPanel();
  }

  /* ---------- Procesamiento de imágenes ---------- */
  function utf8aBase64(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  function procesarImagen(file, maxW, maxH) {
    return new Promise(function (resolve, reject) {
      var nombre = file.name || 'logotipo';
      var ext = (nombre.split('.').pop() || '').toLowerCase();
      var tipo = file.type || ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp' })[ext];
      if (['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'].indexOf(tipo) < 0) {
        reject(new Error('Formato no permitido. Usa PNG, JPG, SVG o WEBP.')); return;
      }
      var lector = new FileReader();
      if (tipo === 'image/svg+xml') {
        lector.onload = function () {
          var texto = String(lector.result || '');
          if (!/<svg[\s>]/i.test(texto)) { reject(new Error('El archivo SVG no es válido.')); return; }
          var data = 'data:image/svg+xml;base64,' + utf8aBase64(texto);
          if (data.length > MAX_LOGO_BYTES) { reject(new Error('El SVG es demasiado pesado (máximo ~280 KB).')); return; }
          resolve({ data: data, nombre: nombre });
        };
        lector.onerror = function () { reject(new Error('No se pudo leer el archivo.')); };
        lector.readAsText(file);
        return;
      }
      lector.onload = function () {
        var img = new Image();
        img.onload = function () {
          var escala = Math.min(1, (maxW || 1200) / img.width, (maxH || 400) / img.height), intento = 0, salida = null;
          while (intento < 5) {
            var w = Math.max(1, Math.round(img.width * escala)), h = Math.max(1, Math.round(img.height * escala));
            var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
            cv.getContext('2d').drawImage(img, 0, 0, w, h);
            salida = tipo === 'image/jpeg' ? cv.toDataURL('image/jpeg', 0.9) : cv.toDataURL(tipo === 'image/webp' ? 'image/webp' : 'image/png');
            if (salida.length <= MAX_LOGO_BYTES) break;
            escala *= 0.75; intento++;
          }
          if (!salida || salida.length > MAX_LOGO_BYTES) { reject(new Error('La imagen es demasiado pesada. Usa una más pequeña.')); return; }
          resolve({ data: salida, nombre: nombre });
        };
        img.onerror = function () { reject(new Error('No se pudo abrir la imagen.')); };
        img.src = String(lector.result);
      };
      lector.onerror = function () { reject(new Error('No se pudo leer el archivo.')); };
      lector.readAsDataURL(file);
    });
  }

  /* ---------- Guardado permanente (GitHub) ---------- */
  function armarArchivosPwa(payload, baseDir) {
    var nombreApp = (payload.textos && payload.textos.titulo) || TITULO_DEF;
    var cortoApp = (payload.textos && payload.textos.titulo) ? payload.textos.titulo.slice(0, 24) : 'Reporte Producción';
    var bgGen = (payload.colores && payload.colores.fondoGeneral) || '#eaf1f2';
    var thCol = (payload.colores && payload.colores.principal) || '#0f6e8c';
    var baseManifest = {
      name: nombreApp,
      short_name: cortoApp,
      description: 'Reporte de errores, ajustes y mejoras de producción, con soporte offline.',
      start_url: './index.html',
      scope: './',
      display: 'standalone',
      background_color: bgGen,
      theme_color: thCol,
      icons: [
        { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' }
      ]
    };
    if (!payload.iconoApp) {
      return Promise.resolve([{ path: baseDir + 'manifest.json', b64: utf8aBase64(JSON.stringify(baseManifest, null, 2)) }]);
    }
    var ic = payload.iconoApp;
    var mgMask = Math.max(12, ic.margen != null ? ic.margen : 10);
    return Promise.all([
      dibujarIconoCanvas(ic, 192, true),
      dibujarIconoCanvas(ic, 512, true),
      dibujarIconoCanvas(ic, 512, false, mgMask)
    ]).then(function (pngs) {
      var bust = '?v=' + Date.now().toString(36);
      baseManifest.icons = [
        { src: 'icons/app-icon-192.png' + bust, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'icons/app-icon-512.png' + bust, sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'icons/app-icon-maskable.png' + bust, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ];
      return [
        { path: baseDir + 'icons/app-icon-192.png', b64: pngs[0].split(',')[1] },
        { path: baseDir + 'icons/app-icon-512.png', b64: pngs[1].split(',')[1] },
        { path: baseDir + 'icons/app-icon-maskable.png', b64: pngs[2].split(',')[1] },
        { path: baseDir + 'manifest.json', b64: utf8aBase64(JSON.stringify(baseManifest, null, 2)) }
      ];
    });
  }

  function guardarEnGithub(cfg) {
    if (!esAdminPrincipal()) return Promise.reject(new Error('Solo el administrador principal puede guardar la personalización.'));
    var gh = (typeof loadGithubConfig === 'function') ? loadGithubConfig() : null;
    if (!gh || !gh.repo || !gh.path || !gh.token) {
      return Promise.reject(new Error('Falta la configuración de GitHub. Abre "Guardar en GitHub" (⚙), captura repositorio, ruta y token, y vuelve a intentar.'));
    }
    if (!navigator.onLine) return Promise.reject(new Error('Sin conexión a internet. Intenta de nuevo cuando vuelva.'));
    var repo = (typeof normalizeRepoInput === 'function') ? normalizeRepoInput(gh.repo) : gh.repo;
    var branch = gh.branch || 'main';
    var path = String(gh.path).replace(/^\/+/, '');
    var baseDir = path.indexOf('/') >= 0 ? path.slice(0, path.lastIndexOf('/') + 1) : '';
    var usuario = (typeof getCurrentUser === 'function' && getCurrentUser()) ? getCurrentUser().username : '';

    var payload = clonar(cfg);
    payload.formato = FORMATO;
    payload.actualizado = new Date().toISOString();
    payload.por = usuario;
    var texto = JSON.stringify(payload, null, 2);
    var headers = { 'Authorization': 'Bearer ' + String(gh.token).replace(/\s+/g, ''), 'Accept': 'application/vnd.github+json' };
    var mensaje = 'Personalización visual' + (usuario ? ' [' + usuario + ']' : '');

    var tocaManifest = JSON.stringify(guardado.iconoApp || null) !== JSON.stringify(payload.iconoApp || null) ||
      ((guardado.textos && guardado.textos.titulo) || '') !== ((payload.textos && payload.textos.titulo) || '') ||
      ((guardado.colores && guardado.colores.principal) || '') !== ((payload.colores && payload.colores.principal) || '');

    if (!tocaManifest) {
      return putFileToGithub(repo, baseDir + ARCHIVO, branch, headers, utf8aBase64(texto), mensaje, undefined)
        .then(function () { return payload; });
    }

    return armarArchivosPwa(payload, baseDir).then(function (extras) {
      var todos = [{ path: baseDir + ARCHIVO, b64: utf8aBase64(texto) }].concat(extras);
      if (typeof createBlob === 'function' && typeof commitGroupedPush === 'function') {
        return Promise.all(todos.map(function (f) {
          return createBlob(repo, f.b64, headers).then(function (sha) {
            return { path: f.path, mode: '100644', type: 'blob', sha: sha };
          });
        })).then(function (entries) {
          return commitGroupedPush(repo, branch, headers, entries, mensaje);
        }).then(function () { return payload; });
      }
      var cadena = Promise.resolve();
      todos.forEach(function (f) {
        cadena = cadena.then(function () { return putFileToGithub(repo, f.path, branch, headers, f.b64, mensaje, undefined); });
      });
      return cadena.then(function () { return payload; });
    });
  }

  function aplicarCambiosPersonalizacion() {
    var malos = document.querySelectorAll('#rpi-pers-modal input.rpi-mal');
    if (malos.length) { toast('Hay códigos HEX inválidos. Corrígelos (ejemplo: #0F6E8C) antes de aplicar.', 'warning'); return; }
    if (!confirm('¿Guardar estos cambios de apariencia?\n\nSe aplicarán para TODOS los usuarios y dispositivos.')) return;
    var btn = document.getElementById('rpi-btn-aplicar');
    btn.disabled = true;
    var t0Pers = performance.now();
    guardarEnGithub(borrador).then(function (guardadoOk) {
      guardado = normalizarConfig(guardadoOk);
      guardarCache(guardado);
      aplicarTema(guardado);
      cerrarPanel();
      if (typeof showSaveSuccessNotification === 'function') showSaveSuccessNotification(performance.now() - t0Pers);
      else toast('✅ Personalización guardada para todos los usuarios.', 'success');
    }).catch(function (e) {
      var msgErr = 'No se pudo guardar: ' + (e && e.message ? e.message : e);
      if (typeof showSaveErrorNotification === 'function') showSaveErrorNotification(msgErr);
      else toast(msgErr, 'error');
    }).then(function () { btn.disabled = false; });
  }

  function restablecerPersonalizacion() {
    if (!confirm('¿Restablecer la apariencia ORIGINAL?\n\nSe quitarán todos los colores y logotipos personalizados y se guardará para TODOS los usuarios.')) return;
    var vacio = vacia();
    borrador = clonar(vacio);
    refrescarControles();
    vistaPrevia();
    var t0Rest = performance.now();
    guardarEnGithub(vacio).then(function (ok) {
      guardado = normalizarConfig(ok);
      guardarCache(guardado);
      aplicarTema(guardado);
      cerrarPanel();
      if (typeof showSaveSuccessNotification === 'function') showSaveSuccessNotification(performance.now() - t0Rest);
      else toast('✅ Apariencia original restablecida para todos.', 'success');
    }).catch(function (e) {
      var msgErr = 'No se pudo guardar el restablecimiento: ' + (e && e.message ? e.message : e);
      if (typeof showSaveErrorNotification === 'function') showSaveErrorNotification(msgErr);
      else toast(msgErr + ' (la vista previa sigue sin guardarse)', 'error');
    });
  }

  // Disponibles para el botón del menú lateral y para pruebas
  window.openPersonalizacion = abrirPersonalizacion;
  window.openLogoAplicacion = function () { abrirPersonalizacion('app'); };
  window.rpiNombreApp = function () { return (guardado.textos && guardado.textos.titulo) || TITULO_DEF; };
  window.rpiVersionApp = function (prefijo, sufijo) {
    var v = (guardado.textos && guardado.textos.version !== undefined) ? guardado.textos.version : VERSION_DEF;
    return v ? (prefijo || '') + v + (sufijo || '') : '';
  };
  window.cancelarPersonalizacion = cancelarPersonalizacion;
  window.rpiPers = { generarCss: generarCss, normalizarConfig: normalizarConfig, TOKENS: TOKENS, estado: function () { return { guardado: guardado, borrador: borrador }; } };
})();
