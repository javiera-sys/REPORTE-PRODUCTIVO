/* =====================================================================
   REDACCIÓN  (js/redaccion.js)

   1) PEGADO LIMPIO: al pegar texto en la descripción se inserta solo el
      texto, sin formato y sin saltos de renglón de más.
   2) BOTÓN "Mejorar" (✨): reescribe el texto de la descripción para que
      se lea mejor, como el "Ayúdame a escribir" de Gemini. Si hay un
      texto seleccionado, mejora solo esa parte; si no, mejora todo.

   Cómo funciona el botón Mejorar
   - Con una clave de IA (Gemini de Google o Claude de Anthropic) reescribe
     el texto. La clave se guarda SOLO en este dispositivo (localStorage) y
     el texto se envía directamente al proveedor elegido.
   - Sin clave, ofrece una "limpieza básica" local (espacios, puntuación y
     mayúsculas) que no usa internet.
   - El resultado se inserta como edición normal: se puede deshacer con
     Ctrl+Z o con el botón de deshacer de la barra.
   ===================================================================== */
(function () {
  'use strict';

  var CLAVE = 'rpi_ia_config';
  var MODELOS = { gemini: 'gemini-2.5-flash', claude: 'claude-haiku-5-5' };
  var PROMPT_SISTEMA =
    'Eres un asistente de redacción para un reporte de producción de una fábrica de muebles en México. ' +
    'Reescribe el texto del usuario para que sea claro, profesional y fácil de leer, en español de México. ' +
    'Reglas: (1) conserva EXACTAMENTE todos los datos técnicos: códigos de modelo, ODT, medidas, cantidades, ' +
    'nombres propios y unidades; (2) no inventes información ni agregues datos nuevos; (3) corrige ortografía, ' +
    'puntuación y mayúsculas; (4) sé conciso y directo; (5) si el texto es una lista, conserva la lista; ' +
    '(6) responde SOLO con el texto reescrito, sin comillas, sin comentarios y sin explicaciones.';

  function toast(msg, tipo) { if (typeof showToast === 'function') showToast(msg, tipo || 'info'); else alert(msg); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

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

  /* ====================== TEXTO <-> EDITOR ====================== */
  var BLOQUES = { DIV: 1, P: 1, LI: 1, UL: 1, OL: 1, H1: 1, H2: 1, H3: 1, BLOCKQUOTE: 1 };
  function textoPlano(nodo) {
    var out = '';
    (function rec(n) {
      for (var i = 0; i < n.childNodes.length; i++) {
        var h = n.childNodes[i];
        if (h.nodeType === 3) out += h.nodeValue;
        else if (h.nodeType === 1) {
          if (h.tagName === 'BR') { out += '\n'; continue; }
          rec(h);
          if (BLOQUES[h.tagName] && out.slice(-1) !== '\n') out += '\n';
        }
      }
    })(nodo);
    return out.replace(/\u00A0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }
  function textoAHtml(texto) { return esc(texto).replace(/\n/g, '<br>'); }

  function obtenerTexto(editor) {
    var sel = window.getSelection ? window.getSelection() : null;
    if (sel && sel.rangeCount && !sel.isCollapsed && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      return { texto: sel.toString(), rango: sel.getRangeAt(0).cloneRange(), seleccion: true };
    }
    return { texto: textoPlano(editor), rango: null, seleccion: false };
  }

  function insertarResultado(editor, info, resultado) {
    var html = textoAHtml(resultado);
    editor.focus();
    var sel = window.getSelection();
    if (info.seleccion && info.rango) {
      sel.removeAllRanges(); sel.addRange(info.rango);
    } else {
      try { document.execCommand('selectAll'); } catch (e) { /* se usa el respaldo */ }
    }
    var ok = false;
    try { ok = document.execCommand('insertHTML', false, html); } catch (e) { ok = false; }
    if (!ok && !info.seleccion) editor.innerHTML = html;          // respaldo si el navegador no deja
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ====================== LIMPIEZA BÁSICA (sin IA) ====================== */
  window.mejorarTextoLocal = function (texto) {
    var lineas = String(texto || '').replace(/\r\n?/g, '\n').split('\n').map(function (l) {
      l = l.replace(/\s+/g, ' ').trim();
      if (!l) return '';
      l = l.replace(/\s+([,;:.!?])/g, '$1');                         // sin espacio antes de la puntuación
      l = l.replace(/([,;])(?=[A-Za-zÁÉÍÓÚÑáéíóúñ0-9])/g, '$1 ');    // espacio después de coma y punto y coma
      l = l.replace(/:(?=[A-Za-zÁÉÍÓÚÑáéíóúñ])/g, ': ');
      l = l.replace(/([a-záéíóúñ])\.(?=[A-ZÁÉÍÓÚÑ])/g, '$1. ');
      l = l.replace(/(^|[.!?]\s+)([a-záéíóúñü])/g, function (m, a, b) { return a + b.toLocaleUpperCase('es-MX'); });
      if (l.length >= 20 && /[A-Za-zÁÉÍÓÚÑáéíóúñ0-9)]$/.test(l)) l += '.';
      return l;
    });
    return lineas.join('\n');
  };

  /* ====================== CONFIGURACIÓN DE LA IA ====================== */
  function leerCfg() {
    try { var c = JSON.parse(localStorage.getItem(CLAVE) || 'null'); return (c && c.key) ? c : null; } catch (e) { return null; }
  }
  function guardarCfg(c) { try { localStorage.setItem(CLAVE, JSON.stringify(c)); } catch (e) { toast('No se pudo guardar la clave en este dispositivo.', 'error'); } }
  function borrarCfg() { try { localStorage.removeItem(CLAVE); } catch (e) { /* nada */ } }

  function inyectarEstilos() {
    if (document.getElementById('rpi-ia-style')) return;
    var st = document.createElement('style');
    st.id = 'rpi-ia-style';
    st.textContent = [
      '.rte-btn.rte-btn-ia{width:auto;padding:0 10px;gap:5px;font-weight:700;font-size:12px;color:var(--navy,#0f6e8c)}',
      '.rte-btn.rte-btn-ia i{font-size:15px}',
      '.rte-btn.rte-btn-ia.rpi-busy{opacity:.7;cursor:progress}',
      '.rte-btn.rte-btn-ia.rpi-busy i{animation:rpi-giro 1s linear infinite}',
      '@keyframes rpi-giro{to{transform:rotate(360deg)}}',
      '.rpi-ia-box{width:480px !important;max-width:100%}',
      '.rpi-ia-nota{font-size:12px;color:var(--color-text-secondary);margin:6px 0 10px;line-height:1.45}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function construirDialogo() {
    if (document.getElementById('rpi-ia-modal')) return;
    inyectarEstilos();
    var m = document.createElement('div');
    m.className = 'modal-bg';
    m.id = 'rpi-ia-modal';
    m.innerHTML =
      '<div class="modal rpi-ia-box" onclick="event.stopPropagation()">' +
        '<div class="modal-header"><h2><i class="ti ti-sparkles"></i> Mejorar redacción</h2>' +
        '<button type="button" class="btn-ghost btn" id="rpi-ia-x"><i class="ti ti-x"></i></button></div>' +
        '<div class="rpi-ia-nota">Para reescribir con IA necesitas una clave de uso personal. Se guarda solo en este dispositivo y el texto se envía directamente al servicio que elijas. ' +
        'Sin clave puedes usar la <b>limpieza básica</b> (espacios, puntuación y mayúsculas).</div>' +
        '<div class="form-group"><label class="form-label">Servicio de IA</label>' +
          '<select class="form-input" id="rpi-ia-prov">' +
            '<option value="gemini">Google Gemini (clave gratuita en aistudio.google.com)</option>' +
            '<option value="claude">Claude de Anthropic (clave en console.anthropic.com, de pago)</option>' +
          '</select></div>' +
        '<div class="form-group"><label class="form-label">Clave (API key)</label>' +
          '<input class="form-input" type="password" id="rpi-ia-key" autocomplete="off" placeholder="Pega aquí tu clave"></div>' +
        '<div class="form-group"><label class="form-label">Modelo (opcional)</label>' +
          '<input class="form-input" type="text" id="rpi-ia-modelo" autocomplete="off"></div>' +
        '<div class="form-footer" style="flex-wrap:wrap">' +
          '<button type="button" class="btn btn-sm" id="rpi-ia-quitar" style="margin-right:auto">Quitar clave</button>' +
          '<button type="button" class="btn btn-sm" id="rpi-ia-local">Solo limpieza básica</button>' +
          '<button type="button" class="btn btn-purple btn-sm" id="rpi-ia-guardar">Guardar y mejorar</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);
    document.getElementById('rpi-ia-x').onclick = cerrarDialogo;
    document.getElementById('rpi-ia-prov').onchange = function () {
      document.getElementById('rpi-ia-modelo').placeholder = MODELOS[this.value];
    };
  }
  function cerrarDialogo() { var m = document.getElementById('rpi-ia-modal'); if (m) m.classList.remove('open'); }

  // contexto = { editor, boton, info } (info puede ser null si solo se abre la configuración)
  function abrirDialogo(contexto) {
    construirDialogo();
    var cfg = leerCfg() || {};
    var prov = document.getElementById('rpi-ia-prov');
    prov.value = cfg.proveedor || 'gemini';
    document.getElementById('rpi-ia-key').value = cfg.key || '';
    var mod = document.getElementById('rpi-ia-modelo');
    mod.value = cfg.modelo || '';
    mod.placeholder = MODELOS[prov.value];
    document.getElementById('rpi-ia-quitar').style.display = cfg.key ? '' : 'none';
    document.getElementById('rpi-ia-guardar').textContent = contexto && contexto.info ? 'Guardar y mejorar' : 'Guardar';
    document.getElementById('rpi-ia-local').style.display = contexto && contexto.info ? '' : 'none';

    document.getElementById('rpi-ia-guardar').onclick = function () {
      var key = document.getElementById('rpi-ia-key').value.trim();
      if (!key) { toast('Pega tu clave para usar la IA.', 'warning'); return; }
      var nueva = { proveedor: prov.value, key: key, modelo: mod.value.trim() };
      guardarCfg(nueva);
      cerrarDialogo();
      if (contexto && contexto.info) ejecutarIA(contexto.editor, contexto.boton, contexto.info, nueva);
      else toast('Listo. La clave quedó guardada en este dispositivo.', 'success');
    };
    document.getElementById('rpi-ia-local').onclick = function () {
      cerrarDialogo();
      if (contexto && contexto.info) {
        insertarResultado(contexto.editor, contexto.info, window.mejorarTextoLocal(contexto.info.texto));
        toast('Limpieza básica aplicada. Puedes deshacer con Ctrl+Z.', 'success');
      }
    };
    document.getElementById('rpi-ia-quitar').onclick = function () {
      borrarCfg(); cerrarDialogo(); toast('Clave eliminada de este dispositivo.', 'success');
    };
    document.getElementById('rpi-ia-modal').classList.add('open');
  }

  /* ====================== LLAMADAS A LA IA ====================== */
  function conTiempo(promesaFn, ms) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, ms);
    return promesaFn(ctl.signal).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  function errorHttp(status) {
    if (status === 400) return 'El servicio rechazó la solicitud (revisa el modelo en la configuración).';
    if (status === 401 || status === 403) return 'La clave no es válida o no tiene permiso. Revísala en la configuración (⚙).';
    if (status === 404) return 'No se encontró el modelo. Revisa el nombre del modelo en la configuración (⚙).';
    if (status === 429) return 'Se alcanzó el límite de uso del servicio. Intenta de nuevo en un momento.';
    return 'El servicio de IA respondió con un error (' + status + ').';
  }

  function pedirIA(texto, cfg) {
    var modelo = cfg.modelo || MODELOS[cfg.proveedor] || MODELOS.gemini;
    if (cfg.proveedor === 'claude') {
      return conTiempo(function (signal) {
        return fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST', signal: signal,
          headers: {
            'content-type': 'application/json',
            'x-api-key': cfg.key,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
          },
          body: JSON.stringify({ model: modelo, max_tokens: 2000, system: PROMPT_SISTEMA, messages: [{ role: 'user', content: texto }] })
        });
      }, 40000).then(function (r) {
        if (!r.ok) throw new Error(errorHttp(r.status));
        return r.json();
      }).then(function (j) {
        var partes = (j && j.content || []).filter(function (p) { return p.type === 'text'; }).map(function (p) { return p.text; });
        return partes.join('').trim();
      });
    }
    return conTiempo(function (signal) {
      return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent', {
        method: 'POST', signal: signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: PROMPT_SISTEMA }] },
          contents: [{ role: 'user', parts: [{ text: texto }] }],
          generationConfig: { temperature: 0.3 }
        })
      });
    }, 40000).then(function (r) {
      if (!r.ok) throw new Error(errorHttp(r.status));
      return r.json();
    }).then(function (j) {
      var c = j && j.candidates && j.candidates[0];
      var partes = (c && c.content && c.content.parts || []).map(function (p) { return p.text || ''; });
      return partes.join('').trim();
    });
  }

  function ejecutarIA(editor, boton, info, cfg) {
    boton.classList.add('rpi-busy'); boton.dataset.busy = '1';
    pedirIA(info.texto, cfg).then(function (resultado) {
      if (!resultado) throw new Error('La IA no devolvió texto. Intenta de nuevo.');
      insertarResultado(editor, info, resultado);
      toast('✨ Texto mejorado. Puedes deshacer con Ctrl+Z.', 'success');
    }).catch(function (e) {
      var msg = (e && e.name === 'AbortError') ? 'La IA tardó demasiado. Intenta de nuevo.'
        : (e && e.message && !/Failed to fetch|NetworkError|Load failed/i.test(e.message)) ? e.message
        : 'No se pudo conectar con el servicio de IA. Revisa tu conexión a internet.';
      toast(msg, 'error');
    }).then(function () { boton.classList.remove('rpi-busy'); boton.dataset.busy = ''; });
  }

  /* ====================== BOTÓN EN LA BARRA DEL EDITOR ====================== */
  window.crearBotonMejorarTexto = function (editor) {
    inyectarEstilos();
    var cont = document.createDocumentFragment();

    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'rte-btn rte-btn-ia';
    b.title = 'Mejorar redacción (selecciona un texto para mejorar solo esa parte)';
    b.setAttribute('aria-label', 'Mejorar redacción');
    b.innerHTML = '<i class="ti ti-sparkles"></i><span>Mejorar</span>';
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });      // conserva la selección
    b.addEventListener('click', function () {
      if (b.dataset.busy === '1') return;
      var info = obtenerTexto(editor);
      if (!info.texto.trim()) { toast('Escribe o selecciona un texto para mejorarlo.', 'warning'); return; }
      var cfg = leerCfg();
      if (!cfg) { abrirDialogo({ editor: editor, boton: b, info: info }); return; }
      ejecutarIA(editor, b, info, cfg);
    });

    var g = document.createElement('button');
    g.type = 'button';
    g.className = 'rte-btn';
    g.title = 'Configurar la IA de redacción';
    g.setAttribute('aria-label', 'Configurar la IA de redacción');
    g.innerHTML = '<i class="ti ti-settings"></i>';
    g.addEventListener('mousedown', function (e) { e.preventDefault(); });
    g.addEventListener('click', function () { abrirDialogo({ editor: editor, boton: b, info: null }); });

    cont.appendChild(b);
    cont.appendChild(g);
    return cont;
  };

  window.rpiRedaccion = { textoPlano: textoPlano, leerConfig: leerCfg };
})();
