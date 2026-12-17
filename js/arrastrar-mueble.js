/* =====================================================================
   ARRASTRAR Y SOLTAR PARA ORDENAR LOS MUEBLES  (js/arrastrar-mueble.js)

   Reemplaza las flechas "mover arriba / abajo". Con el modo edición activo:
   - MOUSE: haz clic en la barra verde del mueble (o en el ícono ⠿) y
     arrastra hacia arriba o hacia abajo; suelta donde lo quieras.
   - CELULAR / TABLET: mantén el dedo sobre el ícono ⠿ y arrastra.
   - TECLADO: enfoca el ícono ⠿ y usa las flechas ↑ ↓.
   - Esc mientras arrastras: cancela y deja todo como estaba.
   Mientras arrastras, el mueble "flota" y aparece un hueco punteado donde
   caerá. Si llegas al borde de la pantalla, esta se desplaza sola.

   El orden se guarda en data.naves (igual que antes) y se sube con
   "Guardar en GitHub". No se modifica ninguna otra información del mueble.
   Funciona en PRINCIPAL y en HISTÓRICO (solo se reordenan los muebles que
   se están viendo; los demás conservan su lugar).
   ===================================================================== */
(function () {
  'use strict';

  var UMBRAL = 6;            // píxeles que hay que mover para empezar a arrastrar
  var ZONA_BORDE = 80;       // distancia al borde para desplazar la pantalla
  var VEL_MAX = 22;          // velocidad máxima del desplazamiento (px por cuadro)
  var cand = null;           // posible arrastre (aún sin mover)
  var est = null;            // arrastre en curso

  function editando() { return (typeof isEditableMode !== 'undefined') && !!isEditableMode; }
  function toast(msg, tipo) { if (typeof showToast === 'function') showToast(msg, tipo || 'info'); }

  function estilos() {
    if (document.getElementById('rpi-drag-style')) return;
    var st = document.createElement('style');
    st.id = 'rpi-drag-style';
    st.textContent = [
      '.nave-drag-handle{cursor:grab;touch-action:none;-webkit-user-select:none;user-select:none}',
      '.nave-drag-handle i{pointer-events:none;font-size:18px}',
      'body:not(.is-locked) .nave-header{cursor:grab}',
      'body:not(.is-locked) .nave-header button,body:not(.is-locked) .nave-header a,body:not(.is-locked) .nave-header input{cursor:pointer}',
      'body.rpi-arrastrando,body.rpi-arrastrando *{cursor:grabbing !important;-webkit-user-select:none !important;user-select:none !important}',
      '.nave-card.nave-arrastrando{box-shadow:0 22px 48px -14px rgba(15,23,42,.5) !important;opacity:1;transform:scale(1.008);border-radius:16px}',
      '.nave-placeholder{box-sizing:border-box;border:2px dashed var(--navy,#0f6e8c);border-radius:16px;background:rgba(15,110,140,.07);margin:0 0 20px 0}',
      '.nave-drag-handle:focus-visible{outline:2px solid #fff;outline-offset:2px}'
    ].join('\n');
    document.head.appendChild(st);
  }
  estilos();

  /* ---------- Orden ---------- */
  function idsEnPantalla(cont) {
    return Array.prototype.map.call(cont.querySelectorAll(':scope > .nave-card'), function (c) { return c.id.replace(/^nave-/, ''); });
  }

  function aplicarOrden(ids) {
    var vis = (typeof getNavesDeVista === 'function') ? getNavesDeVista() : data.naves;
    var porId = {};
    vis.forEach(function (n) { porId[n.id] = n; });
    var nuevos = [];
    for (var i = 0; i < ids.length; i++) {
      if (!porId[ids[i]]) return false;                       // algo no cuadra: no se toca nada
      nuevos.push(porId[ids[i]]);
    }
    if (nuevos.length !== vis.length) return false;
    var huecos = vis.map(function (n) { return data.naves.indexOf(n); }).sort(function (a, b) { return a - b; });
    huecos.forEach(function (pos, k) { data.naves[pos] = nuevos[k]; });
    return true;
  }

  /* ---------- Arrastre ---------- */
  function onDown(e) {
    if (est || !editando()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var handle = t.closest('.nave-drag-handle');
    var card = t.closest('.nave-card');
    if (!card || !card.parentNode || card.parentNode.id !== 'naves-container') return;
    var desdeHeader = false;
    if (!handle) {
      // con mouse o lápiz también se puede tomar la barra verde (no con el dedo: ahí se necesita el ícono)
      if (e.pointerType === 'touch') return;
      var header = t.closest('.nave-header');
      if (!header || t.closest('button,a,input,select,textarea,label')) return;
      desdeHeader = true;
    }
    cand = { card: card, x: e.clientX, y: e.clientY, id: e.pointerId, handle: handle, tipo: e.pointerType, header: desdeHeader };
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', onUp, true);
    document.addEventListener('pointercancel', onCancel, true);
  }

  function limpiarListeners() {
    document.removeEventListener('pointermove', onMove, true);
    document.removeEventListener('pointerup', onUp, true);
    document.removeEventListener('pointercancel', onCancel, true);
    document.removeEventListener('keydown', onKeyDrag, true);
    document.removeEventListener('touchmove', bloquearScroll, { capture: true });
  }

  function bloquearScroll(e) { if (est && e.cancelable) e.preventDefault(); }

  function iniciar(e) {
    var card = cand.card, cont = card.parentNode, r = card.getBoundingClientRect();
    var cs = window.getComputedStyle(card);
    var ph = document.createElement('div');
    ph.className = 'nave-placeholder';
    ph.style.height = r.height + 'px';
    ph.style.marginBottom = cs.marginBottom;
    cont.insertBefore(ph, card);
    est = {
      card: card, cont: cont, ph: ph, offY: cand.y - r.top, alto: r.height,
      estiloOriginal: card.getAttribute('style'), siguienteOriginal: ph.nextSibling === card ? card.nextSibling : null,
      ordenOriginal: idsEnPantalla(cont), ultimoY: e.clientY, raf: 0, hizoArrastre: true
    };
    card.classList.add('nave-arrastrando');
    card.style.cssText = (est.estiloOriginal ? est.estiloOriginal + ';' : '') +
      'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;margin:0;z-index:1200;pointer-events:none;';
    document.body.classList.add('rpi-arrastrando');
    document.addEventListener('keydown', onKeyDrag, true);
    document.addEventListener('touchmove', bloquearScroll, { capture: true, passive: false });
    if (cand.handle && cand.handle.setPointerCapture) { try { cand.handle.setPointerCapture(cand.id); } catch (er) { /* nada */ } }
    est.raf = requestAnimationFrame(bucle);
  }

  function reubicar() {
    var centro = est.card.getBoundingClientRect().top + est.alto / 2;
    var hermanos = Array.prototype.filter.call(est.cont.querySelectorAll(':scope > .nave-card'), function (c) {
      return c !== est.card && c.offsetParent !== null;
    });
    var destino = null;
    for (var i = 0; i < hermanos.length; i++) {
      var r = hermanos[i].getBoundingClientRect();
      if (centro < r.top + r.height / 2) { destino = hermanos[i]; break; }
    }
    if (destino) { if (est.ph.nextSibling !== destino) est.cont.insertBefore(est.ph, destino); }
    else if (hermanos.length) {
      var ultimo = hermanos[hermanos.length - 1];
      if (ultimo.nextSibling !== est.ph) est.cont.insertBefore(est.ph, ultimo.nextSibling);
    }
  }

  function bucle() {
    if (!est) return;
    var y = est.ultimoY, h = window.innerHeight, v = 0;
    if (y < ZONA_BORDE) v = -Math.ceil(VEL_MAX * (ZONA_BORDE - Math.max(y, 0)) / ZONA_BORDE);
    else if (y > h - ZONA_BORDE) v = Math.ceil(VEL_MAX * (Math.min(y, h) - (h - ZONA_BORDE)) / ZONA_BORDE);
    if (v) { window.scrollBy(0, v); }
    est.card.style.top = (est.ultimoY - est.offY) + 'px';
    reubicar();
    est.raf = requestAnimationFrame(bucle);
  }

  function onMove(e) {
    if (cand && !est) {
      if (e.pointerId !== cand.id) return;
      if (Math.abs(e.clientX - cand.x) + Math.abs(e.clientY - cand.y) < UMBRAL) return;
      iniciar(e);
    }
    if (!est) return;
    est.ultimoY = e.clientY;
    if (e.cancelable) e.preventDefault();
    est.card.style.top = (e.clientY - est.offY) + 'px';
    reubicar();
  }

  function restaurar(cancelar) {
    var s = est;
    cancelAnimationFrame(s.raf);
    s.card.classList.remove('nave-arrastrando');
    if (s.estiloOriginal === null) s.card.removeAttribute('style'); else s.card.setAttribute('style', s.estiloOriginal);
    if (cancelar) {
      s.cont.insertBefore(s.card, s.siguienteOriginal && s.siguienteOriginal.parentNode === s.cont ? s.siguienteOriginal : s.ph);
    } else {
      s.cont.insertBefore(s.card, s.ph);
    }
    if (s.ph.parentNode) s.ph.parentNode.removeChild(s.ph);
    document.body.classList.remove('rpi-arrastrando');
  }

  function terminar(cancelar) {
    limpiarListeners();
    var c = cand; cand = null;
    if (!est) return;
    var s = est;
    restaurar(cancelar);
    est = null;
    // evita que el clic al soltar active algún botón de la barra
    var frenar = function (ev) { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener('click', frenar, { capture: true, once: true });
    setTimeout(function () { window.removeEventListener('click', frenar, true); }, 350);
    if (cancelar) return;
    var nuevo = idsEnPantalla(s.cont);
    if (nuevo.join('|') === s.ordenOriginal.join('|')) return;     // lo soltó donde estaba
    if (aplicarOrden(nuevo)) {
      if (typeof render === 'function') render();
      toast('↕️ Orden actualizado. Recuerda usar "Guardar en GitHub".', 'success');
    } else {
      if (typeof render === 'function') render();
      toast('No se pudo cambiar el orden. Intenta de nuevo.', 'warning');
    }
  }

  function onUp(e) { if (cand && e.pointerId !== cand.id) return; terminar(false); }
  function onCancel() { terminar(true); }
  function onKeyDrag(e) { if (e.key === 'Escape' && est) { e.preventDefault(); terminar(true); } }

  /* ---------- Teclado (accesibilidad): ↑ ↓ en el ícono ---------- */
  function onTecla(e) {
    var h = e.target && e.target.closest ? e.target.closest('.nave-drag-handle') : null;
    if (!h || !editando() || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    var idx = parseInt(h.getAttribute('data-index'), 10), id = h.getAttribute('data-nave-id');
    if (isNaN(idx)) return;
    if (e.key === 'ArrowUp') moveNaveUp(idx); else moveNaveDown(idx);
    setTimeout(function () {
      var nuevo = document.querySelector('.nave-drag-handle[data-nave-id="' + id + '"]');
      if (nuevo) nuevo.focus();
    }, 0);
  }

  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onTecla, true);
  window.rpiArrastrarMueble = { aplicarOrden: aplicarOrden };
})();
