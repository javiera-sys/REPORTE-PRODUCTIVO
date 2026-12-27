/* Token de GitHub cifrado con un PIN por dispositivo. En la configuración queda solo una marca. */
(function () {
  var CFG = 'reporte_produccion_gh_config', ENC = 'reporte_produccion_gh_pin';
  var MARCA = 'ghp_PINPROTEGIDO000000000000000000000';
  if (!window.crypto || !window.crypto.subtle) return;
  var secreto = null, abriendo = null, ultimoToque = 0;
  var original = window.fetch.bind(window), te = new TextEncoder();

  function leer(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function b64(a) { return btoa(String.fromCharCode.apply(null, new Uint8Array(a))); }
  function bin(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  async function llave(pin, sal) {
    var base = await crypto.subtle.importKey('raw', te.encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: 310000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function cifrar(token, pin) {
    var sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    var d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, await llave(pin, sal), te.encode(token));
    localStorage.setItem(ENC, JSON.stringify({ sal: b64(sal), iv: b64(iv), d: b64(d) }));
  }
  async function descifrar(pin) {
    var e = leer(ENC);
    var d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bin(e.iv) }, await llave(pin, bin(e.sal)), bin(e.d));
    return new TextDecoder().decode(d);
  }

  function dialogo(titulo, campos, aviso) {
    return new Promise(function (resolver) {
      var f = document.createElement('div');
      f.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5)';
      var c = document.createElement('div');
      c.style.cssText = 'width:min(320px,90vw);padding:18px;border-radius:14px;background:var(--color-background-primary);color:var(--color-text-primary)';
      c.innerHTML = '<b></b><p style="font-size:13px;margin:8px 0"></p>' + campos.map(function (n) {
        return '<input type="password" class="form-input" autocomplete="off" placeholder="' + n + '" style="width:100%;box-sizing:border-box;margin-bottom:8px">';
      }).join('') + '<button type="button" class="btn">Aceptar</button> <button type="button" class="btn">Cancelar</button>';
      c.querySelector('b').textContent = titulo;
      c.querySelector('p').textContent = aviso || '';
      var b = c.querySelectorAll('button'), i = c.querySelectorAll('input');
      function fin(v) { f.remove(); resolver(v); }
      b[0].onclick = function () { fin(Array.prototype.map.call(i, function (x) { return x.value; })); };
      b[1].onclick = function () { fin(null); };
      f.appendChild(c); document.body.appendChild(f);
      if (i[0]) i[0].focus();
    });
  }

  async function pinNuevo(token) {
    var aviso = 'Mínimo 6 caracteres. Si lo olvidas, tendrás que pegar el token otra vez.';
    for (;;) {
      var v = await dialogo('Crear PIN del token', ['PIN nuevo', 'Repite el PIN'], aviso);
      if (!v) return false;
      if (v[0].length >= 6 && v[0] === v[1]) { await cifrar(token, v[0]); return true; }
      aviso = 'Deben coincidir y tener al menos 6 caracteres.';
    }
  }

  async function proteger() {   // cifra cualquier token que esté guardado en claro
    var cfg = leer(CFG);
    if (!cfg || !cfg.token || cfg.token === MARCA) return;
    var token = cfg.token;
    if (await pinNuevo(token)) {
      secreto = token; cfg.token = MARCA;
      localStorage.setItem(CFG, JSON.stringify(cfg));
    }
  }

  function desbloquear() {
    if (secreto) return Promise.resolve(secreto);
    if (!abriendo) abriendo = (async function () {
      var aviso = '';
      if (!leer(ENC)) throw new Error('No hay token guardado. Pégalo en los ajustes de GitHub.');
      for (;;) {
        var v = await dialogo('PIN del token', ['PIN'], aviso);
        if (!v) throw new Error('No se ingresó el PIN.');
        try { secreto = await descifrar(v[0]); return secreto; } catch (e) { aviso = 'PIN incorrecto.'; }
      }
    })().finally(function () { abriendo = null; });
    return abriendo;
  }

  window.fetch = async function (recurso, opciones) {
    var h = new Headers((opciones && opciones.headers) || (recurso && recurso.headers) || {});
    var auth = h.get('Authorization') || '';
    var url = String((recurso && recurso.url) || recurso);
    if (auth.indexOf(MARCA) < 0 || url.indexOf('https://api.github.com/') !== 0) return original(recurso, opciones);
    var metodo = String((opciones && opciones.method) || (recurso && recurso.method) || 'GET').toUpperCase();
    // Las consultas automáticas van sin token para no pedir el PIN al abrir la app
    if (!secreto && metodo === 'GET' && Date.now() - ultimoToque > 15000) h.delete('Authorization');
    else h.set('Authorization', auth.replace(MARCA, await desbloquear()));
    return original(recurso, Object.assign({}, opciones, { headers: h }));
  };
  document.addEventListener('click', function () { ultimoToque = Date.now(); }, true);

  var guardar = window.saveGithubConfig;
  if (typeof guardar === 'function') window.saveGithubConfig = function (cfg) {
    guardar(cfg);
    if (cfg && cfg.token && cfg.token !== MARCA) { secreto = cfg.token; proteger(); }
  };

  async function cambiarPin() {
    var cfg = leer(CFG);
    if (cfg && cfg.token && cfg.token !== MARCA) return proteger();
    var aviso = 'Escribe tu PIN actual.';
    for (;;) {
      if (!leer(ENC)) return dialogo('PIN del token', [], 'Primero guarda tu token en los ajustes de GitHub.');
      var v = await dialogo('Cambiar PIN', ['PIN actual'], aviso);
      if (!v) return;
      try { var token = await descifrar(v[0]); } catch (e) { aviso = 'PIN incorrecto.'; continue; }
      if (await pinNuevo(token)) { secreto = token; await dialogo('Listo', [], 'El PIN se cambió.'); }
      return;
    }
  }

  function iniciar() {
    var menu = document.querySelector('.side-menu-body');
    if (menu && !document.getElementById('rp-pin')) {
      var b = document.createElement('button');
      b.id = 'rp-pin'; b.type = 'button'; b.className = 'btn';
      b.innerHTML = '<i class="ti ti-lock"></i> PIN del token';
      b.onclick = cambiarPin;
      menu.appendChild(b);
    }
    proteger();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
