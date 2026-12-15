/* =====================================================================
   VER / OCULTAR CONTRASEÑA  (js/contrasena.js)

   Agrega un botón de "ojito" a todos los campos de contraseña de la app
   (inicio de sesión, usuarios, GitHub, etc.), incluso a los que se crean
   después. Al cerrar una ventana, la contraseña vuelve a quedar oculta.
   No cambia la lógica de ningún campo: solo alterna entre type="password"
   y type="text".
   ===================================================================== */
(function () {
  'use strict';

  function inyectarEstilos() {
    if (document.getElementById('rpi-pw-style')) return;
    var st = document.createElement('style');
    st.id = 'rpi-pw-style';
    st.textContent = [
      '.rpi-pw-wrap{position:relative;display:block}',
      '.rpi-pw-wrap > input{padding-right:46px !important;width:100%;box-sizing:border-box}',
      '.rpi-pw-btn{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:36px;height:36px;display:flex;align-items:center;justify-content:center;border:none;background:transparent;color:var(--color-text-secondary,#66787c);border-radius:8px;cursor:pointer;font-size:18px;padding:0}',
      '.rpi-pw-btn:hover,.rpi-pw-btn:focus-visible{color:var(--navy,#0f6e8c);background:var(--color-background-secondary,#f1f5f6);outline:none}',
      'input::-ms-reveal,input::-ms-clear{display:none}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function pintarIcono(btn, visible) {
    btn.innerHTML = '<i class="ti ' + (visible ? 'ti-eye-off' : 'ti-eye') + '" aria-hidden="true"></i>';
    btn.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña');
    btn.title = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
  }

  function decorar(input) {
    if (!input || input.getAttribute('data-rpi-pw') === '1') return;
    if (!input.parentNode) return;
    input.setAttribute('data-rpi-pw', '1');
    var wrap = document.createElement('div');
    wrap.className = 'rpi-pw-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rpi-pw-btn';
    btn.tabIndex = 0;
    pintarIcono(btn, false);
    btn.addEventListener('mousedown', function (e) { e.preventDefault(); });   // no le quita el foco al campo
    btn.addEventListener('click', function () {
      var mostrar = input.type === 'password';
      input.type = mostrar ? 'text' : 'password';
      pintarIcono(btn, mostrar);
      try { input.focus(); var n = input.value.length; input.setSelectionRange(n, n); } catch (e) { /* nada */ }
    });
    wrap.appendChild(btn);
  }

  function ocultarTodas(raiz) {
    Array.prototype.forEach.call(raiz.querySelectorAll('input[data-rpi-pw="1"]'), function (inp) {
      if (inp.type === 'text') {
        inp.type = 'password';
        var b = inp.parentNode && inp.parentNode.querySelector('.rpi-pw-btn');
        if (b) pintarIcono(b, false);
      }
    });
  }

  function barrer(raiz) {
    Array.prototype.forEach.call((raiz || document).querySelectorAll('input[type="password"]'), decorar);
  }

  function iniciar() {
    inyectarEstilos();
    barrer(document);
    var obs = new MutationObserver(function (muts) {
      var hayNuevos = false;
      muts.forEach(function (m) {
        if (m.type === 'childList' && m.addedNodes.length) hayNuevos = true;
        if (m.type === 'attributes' && m.target.classList && m.target.classList.contains('modal-bg') && !m.target.classList.contains('open')) {
          ocultarTodas(m.target);                         // al cerrar una ventana, vuelve a ocultarse
        }
      });
      if (hayNuevos) barrer(document);
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
