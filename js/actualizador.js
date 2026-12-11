/* ============================================================
   ACTUALIZADOR DE CÓDIGO — REPORTE-PRODUCTIVO
   Archivo: js/actualizador.js

   Aplica archivos de actualización (.json) generados por Claude sobre
   el código fuente del repositorio, con vista previa y guardado manual.

   - Es AUTÓNOMO: no depende de funciones de app.js. Solo lee la
     configuración de GitHub que ya guarda la app en localStorage
     (clave reporte_produccion_gh_config).
   - Inyecta su propio modal y sus propios estilos al abrirse.
   - Punto de entrada: openActualizador()
   ============================================================ */
(function (root) {
  'use strict';

  /* ---------- Constantes ---------- */
  const FORMATO = 'reporte-productivo-patch/1';
  const GH_CONFIG_KEY = 'reporte_produccion_gh_config';
  const RUTA_HISTORIAL = 'data/actualizaciones.json';
  // Rutas que un parche NO puede tocar (datos, imágenes, el propio actualizador).
  const RUTAS_BLOQUEADAS = ['data/', 'icons/', '.github/', 'js/actualizador.js'];
  const TIPOS = ['REEMPLAZAR', 'AGREGAR', 'ELIMINAR', 'CREAR_ARCHIVO'];
  const MAX_FILAS_DIFF = 400;

  /* ============================================================
     LÓGICA PURA (sin DOM, sin red) — se puede probar aparte
     ============================================================ */

  function normalizarRuta(r) {
    if (typeof r !== 'string') return null;
    const s = r.trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (!s || s.startsWith('/')) return null;
    if (s.split('/').some(p => p === '..' || p === '')) return null;
    return s;
  }

  function rutaBloqueada(ruta) {
    const l = ruta.toLowerCase();
    return RUTAS_BLOQUEADAS.some(b => (b.endsWith('/') ? l.startsWith(b) : l === b));
  }

  function tipoOp(t) {
    const s = String(t || '').toUpperCase().trim().replace(/[\s-]+/g, '_');
    return s === 'CREAR' ? 'CREAR_ARCHIVO' : s;
  }

  function contar(texto, frag) {
    if (!frag) return 0;
    let n = 0, i = 0;
    while ((i = texto.indexOf(frag, i)) !== -1) { n++; i += frag.length; }
    return n;
  }

  function numLinea(texto, pos) {
    let n = 1, i = -1;
    while ((i = texto.indexOf('\n', i + 1)) !== -1 && i < pos) n++;
    return n;
  }

  // Si el archivo original usa CRLF, los saltos del parche se adaptan (no es una aproximación:
  // solo iguala el tipo de salto de línea).
  function adaptar(s, crlf) {
    const lf = String(s).replace(/\r\n/g, '\n');
    return crlf ? lf.replace(/\n/g, '\r\n') : lf;
  }

  function lineasDe(s) {
    const l = s.split(/\r?\n/);
    if (l.length && l[l.length - 1] === '') l.pop();
    return l;
  }

  function diffLineas(a, b) {
    let ini = 0;
    while (ini < a.length && ini < b.length && a[ini] === b[ini]) ini++;
    let fa = a.length, fb = b.length;
    while (fa > ini && fb > ini && a[fa - 1] === b[fb - 1]) { fa--; fb--; }
    const out = [];
    for (let i = 0; i < ini; i++) out.push({ t: '=', s: a[i] });
    const A = a.slice(ini, fa), B = b.slice(ini, fb);
    if (A.length * B.length > 250000) {
      A.forEach(s => out.push({ t: '-', s }));
      B.forEach(s => out.push({ t: '+', s }));
    } else {
      const n = A.length, m = B.length, w = m + 1;
      const L = new Int32Array((n + 1) * w);
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
          L[i * w + j] = A[i] === B[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
        }
      }
      let i = 0, j = 0;
      while (i < n && j < m) {
        if (A[i] === B[j]) { out.push({ t: '=', s: A[i] }); i++; j++; }
        else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) { out.push({ t: '-', s: A[i++] }); }
        else { out.push({ t: '+', s: B[j++] }); }
      }
      while (i < n) out.push({ t: '-', s: A[i++] });
      while (j < m) out.push({ t: '+', s: B[j++] });
    }
    for (let i = fa; i < a.length; i++) out.push({ t: '=', s: a[i] });
    return out;
  }

  function inicioLinea(t, p) { if (p <= 0) return 0; return t.lastIndexOf('\n', p - 1) + 1; }
  function finLinea(t, p) {
    if (p >= t.length) return t.length;
    if (p > 0 && t[p - 1] === '\n') return p;
    const nl = t.indexOf('\n', p);
    return nl === -1 ? t.length : nl + 1;
  }

  // Diff con 3 líneas de contexto alrededor de un cambio en [pos, pos+len) por "nuevo".
  function hunk(t, pos, len, nuevo) {
    let s = inicioLinea(t, pos);
    for (let k = 0; k < 3 && s > 0; k++) s = inicioLinea(t, s - 1);
    let e = finLinea(t, pos + len);
    for (let k = 0; k < 3 && e < t.length; k++) {
      const nl = t.indexOf('\n', e);
      e = nl === -1 ? t.length : nl + 1;
    }
    const viejo = t.slice(s, e);
    const nuevoV = t.slice(s, pos) + nuevo + t.slice(pos + len, e);
    return diffLineas(lineasDe(viejo), lineasDe(nuevoV));
  }

  function resBase(op, tipo) {
    return {
      id: op.id, tipo, descripcion: op.descripcion || '', estado: 'ok', mensaje: '',
      linea: null, coincidencias: 0, hunk: [], fragmento: ''
    };
  }

  /* Aplica UNA operación sobre el texto. Nunca modifica por aproximación:
     si el fragmento no aparece exactamente las veces esperadas, devuelve conflicto. */
  function aplicarOperacion(texto, op) {
    const crlf = texto.includes('\r\n');
    const tipo = tipoOp(op.tipo);
    const res = resBase(op, tipo);
    const falla = (m) => { res.estado = 'conflicto'; res.mensaje = m; return { texto, res }; };
    const esperadas = (Number.isInteger(op.ocurrencias) && op.ocurrencias > 0) ? op.ocurrencias : 1;

    if (tipo === 'REEMPLAZAR' || tipo === 'ELIMINAR') {
      if (typeof op.buscar !== 'string' || !op.buscar) return falla('Falta el campo "buscar" (fragmento original).');
      if (tipo === 'REEMPLAZAR' && typeof op.reemplazar !== 'string') return falla('Falta el campo "reemplazar".');
      const buscar = adaptar(op.buscar, crlf);
      const nuevo = tipo === 'ELIMINAR' ? '' : adaptar(op.reemplazar, crlf);
      const n = contar(texto, buscar);
      res.coincidencias = n;
      if (n !== esperadas) {
        res.fragmento = op.buscar.slice(0, 400);
        if (n === 0) {
          return falla(nuevo.length >= 15 && texto.includes(nuevo)
            ? 'No se encontró el fragmento original, pero el código nuevo ya está en el archivo: es probable que esta modificación ya se aplicó.'
            : 'No se encontró el fragmento original. El archivo cambió o el fragmento no es exacto.');
        }
        return falla('Se esperaba ' + esperadas + ' coincidencia(s) y se encontraron ' + n + '. No se modifica por ser ambiguo.');
      }
      const pos = texto.indexOf(buscar);
      res.linea = numLinea(texto, pos);
      res.hunk = hunk(texto, pos, buscar.length, nuevo);
      return { texto: texto.split(buscar).join(nuevo), res };
    }

    if (tipo === 'AGREGAR') {
      if (typeof op.codigo !== 'string' || !op.codigo) return falla('Falta el campo "codigo".');
      const codigo = adaptar(op.codigo, crlf);
      const posicion = String(op.posicion || '').toLowerCase();
      if (posicion === 'inicio_de_archivo') {
        res.linea = 1; res.coincidencias = 1;
        res.hunk = hunk(texto, 0, 0, codigo);
        return { texto: codigo + texto, res };
      }
      if (posicion === 'fin_de_archivo') {
        res.linea = numLinea(texto, texto.length); res.coincidencias = 1;
        res.hunk = hunk(texto, texto.length, 0, codigo);
        return { texto: texto + codigo, res };
      }
      if (posicion !== 'antes_de' && posicion !== 'despues_de') {
        return falla('"posicion" debe ser antes_de, despues_de, inicio_de_archivo o fin_de_archivo.');
      }
      if (typeof op.ancla !== 'string' || !op.ancla) return falla('Falta el campo "ancla".');
      const ancla = adaptar(op.ancla, crlf);
      const n = contar(texto, ancla);
      res.coincidencias = n;
      if (n !== esperadas) {
        res.fragmento = op.ancla.slice(0, 400);
        return falla(n === 0
          ? 'No se encontró el ancla indicada. El archivo cambió o el texto no es exacto.'
          : 'Se esperaba ' + esperadas + ' coincidencia(s) del ancla y se encontraron ' + n + '. No se modifica por ser ambiguo.');
      }
      const idx = texto.indexOf(ancla);
      const punto = posicion === 'antes_de' ? idx : idx + ancla.length;
      res.linea = numLinea(texto, punto);
      res.hunk = hunk(texto, punto, 0, codigo);
      const nuevoTexto = posicion === 'antes_de'
        ? texto.split(ancla).join(codigo + ancla)
        : texto.split(ancla).join(ancla + codigo);
      return { texto: nuevoTexto, res };
    }

    return falla('Tipo de operación no válido: ' + (tipo || '(vacío)') + '.');
  }

  function validarSintaxis(ruta, texto, textoOriginal) {
    const r = ruta.toLowerCase();
    if (r.endsWith('.json')) {
      try { JSON.parse(texto); return { ok: true, mensaje: 'JSON válido' }; }
      catch (e) { return { ok: false, mensaje: e.message }; }
    }
    if (r.endsWith('.js')) {
      try { new Function(texto); return { ok: true, mensaje: 'Sintaxis JavaScript válida' }; }
      catch (e) {
        if (typeof EvalError !== 'undefined' && e instanceof EvalError) {
          return { ok: 'aviso', mensaje: 'El navegador bloquea la verificación de sintaxis.' };
        }
        if (/import|export/i.test(e.message)) {
          return { ok: 'aviso', mensaje: 'No se pudo verificar la sintaxis (el archivo usa módulos).' };
        }
        // Si el original ya fallaba igual, no es culpa del parche.
        if (textoOriginal) {
          try { new Function(textoOriginal); }
          catch (e2) { return { ok: 'aviso', mensaje: 'El archivo original ya tenía un error de sintaxis: ' + e2.message }; }
        }
        return { ok: false, mensaje: e.message };
      }
    }
    return { ok: null, mensaje: '' };
  }

  function contarCambios(hunkArr) {
    let mas = 0, menos = 0;
    (hunkArr || []).forEach(l => { if (l.t === '+') mas++; else if (l.t === '-') menos++; });
    return { mas, menos };
  }

  /* Analiza todo el parche contra el contenido actual del repositorio.
     leerArchivo(ruta) -> Promise<{existe, sha, texto}> */
  async function analizarParche(parche, leerArchivo) {
    const salida = { errores: [], archivos: [] };
    if (!parche || typeof parche !== 'object' || Array.isArray(parche)) {
      salida.errores.push('El archivo no contiene un objeto JSON de actualización.');
      return salida;
    }
    if (parche.formato !== FORMATO) salida.errores.push('Formato no reconocido: se esperaba "' + FORMATO + '".');
    if (!Array.isArray(parche.archivos) || !parche.archivos.length) {
      salida.errores.push('El parche no incluye la lista "archivos".');
      return salida;
    }

    for (const a of parche.archivos) {
      const ruta = normalizarRuta(a && a.ruta);
      const f = {
        ruta: ruta || String((a && a.ruta) || '(sin ruta)'),
        estado: 'ok', mensajes: [], avisos: [], ops: [],
        cambia: false, mas: 0, menos: 0,
        sha: null, existia: false, textoOriginal: '', textoNuevo: null, validacion: null
      };
      salida.archivos.push(f);

      if (!ruta) { f.estado = 'bloqueado'; f.mensajes.push('Ruta inválida.'); continue; }
      if (rutaBloqueada(ruta)) {
        f.estado = 'bloqueado';
        f.mensajes.push('Ruta no permitida: el actualizador solo modifica archivos de código.');
        continue;
      }
      if (!Array.isArray(a.operaciones) || !a.operaciones.length) {
        f.estado = 'conflicto'; f.mensajes.push('El archivo no tiene "operaciones".'); continue;
      }

      let orig;
      try { orig = await leerArchivo(ruta); }
      catch (e) { f.estado = 'conflicto'; f.mensajes.push('No se pudo leer de GitHub: ' + e.message); continue; }
      f.sha = orig.sha; f.existia = orig.existe; f.textoOriginal = orig.texto;
      if (a.baseSha && orig.sha && a.baseSha !== orig.sha) {
        f.avisos.push('El archivo cambió en GitHub desde que se generó el parche (baseSha distinto). Se validan los fragmentos igualmente.');
      }

      let texto = orig.texto, existe = orig.existe, hayConflicto = false;
      for (let i = 0; i < a.operaciones.length; i++) {
        const op = Object.assign({}, a.operaciones[i]);
        op.id = op.id || ('op' + (i + 1));
        const tipo = tipoOp(op.tipo);
        let r;

        if (!TIPOS.includes(tipo)) {
          const res = resBase(op, tipo || '?');
          res.estado = 'conflicto'; res.mensaje = 'Tipo de operación no válido.';
          r = { texto, res };
        } else if (tipo === 'CREAR_ARCHIVO') {
          const res = resBase(op, tipo);
          if (typeof op.contenido !== 'string') {
            res.estado = 'conflicto'; res.mensaje = 'Falta el campo "contenido".'; r = { texto, res };
          } else if (existe && !op.sobrescribir) {
            res.estado = 'conflicto';
            res.mensaje = 'El archivo ya existe. Usa "sobrescribir": true solo si es intencional.';
            r = { texto, res };
          } else {
            const nuevo = adaptar(op.contenido, false);
            res.linea = 1;
            res.hunk = diffLineas(existe ? lineasDe(texto) : [], lineasDe(nuevo));
            texto = nuevo; existe = true;
            r = { texto, res };
          }
        } else if (!existe) {
          const res = resBase(op, tipo);
          res.estado = 'conflicto'; res.mensaje = 'El archivo no existe en el repositorio.';
          r = { texto, res };
        } else {
          r = aplicarOperacion(texto, op);
        }

        if (r.res.estado === 'conflicto') hayConflicto = true; else texto = r.texto;
        const c = contarCambios(r.res.hunk);
        f.mas += c.mas; f.menos += c.menos;
        f.ops.push(r.res);
      }

      if (hayConflicto) { f.estado = 'conflicto'; continue; }

      f.textoNuevo = texto;
      f.cambia = !orig.existe || texto !== orig.texto;
      if (!f.cambia) f.avisos.push('Las operaciones no producen ningún cambio en este archivo.');

      f.validacion = validarSintaxis(ruta, texto, orig.texto);
      if (f.validacion.ok === false) {
        f.estado = 'conflicto';
        f.mensajes.push('Error de sintaxis después de aplicar: ' + f.validacion.mensaje);
      } else if (f.validacion.ok === 'aviso') {
        f.avisos.push(f.validacion.mensaje);
      }
      if (f.estado === 'ok' && f.avisos.length) f.estado = 'aviso';
    }
    return salida;
  }

  /* ============================================================
     ACCESO A GITHUB (autónomo)
     ============================================================ */

  function cfgGithub() {
    try {
      const raw = root.localStorage.getItem(GH_CONFIG_KEY);
      const c = raw ? JSON.parse(raw) : null;
      if (c && c.repo && c.token) {
        const path = c.path || 'index.html';
        return {
          repo: c.repo,
          branch: c.branch || 'main',
          token: c.token,
          baseDir: path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : ''
        };
      }
    } catch (e) { /* sin configuración */ }
    return null;
  }

  function hdrs(cfg) {
    return { 'Authorization': 'Bearer ' + cfg.token, 'Accept': 'application/vnd.github+json' };
  }

  function utf8ab64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function b64autf8(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  }

  async function ghJson(cfg, url, opts) {
    opts = opts || {};
    const r = await fetch(url, {
      cache: 'no-store',
      method: opts.method || 'GET',
      headers: Object.assign({}, hdrs(cfg), opts.body ? { 'Content-Type': 'application/json' } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    if (!r.ok) {
      let m = '';
      try { m = (await r.json()).message; } catch (e) { /* sin cuerpo */ }
      const err = new Error('GitHub ' + r.status + (m ? ': ' + m : ''));
      err.status = r.status;
      throw err;
    }
    return r.json();
  }

  function urlContenido(cfg, ruta) {
    return 'https://api.github.com/repos/' + cfg.repo + '/contents/' +
      (cfg.baseDir + ruta).split('/').map(encodeURIComponent).join('/');
  }

  async function leerArchivoRepo(cfg, ruta, ref) {
    const url = urlContenido(cfg, ruta) + '?ref=' + encodeURIComponent(ref || cfg.branch);
    const r = await fetch(url, { headers: hdrs(cfg), cache: 'no-store' });
    if (r.status === 404) return { existe: false, sha: null, texto: '' };
    if (!r.ok) {
      let m = '';
      try { m = (await r.json()).message; } catch (e) { /* sin cuerpo */ }
      const err = new Error('GitHub ' + r.status + (m ? ': ' + m : '') + ' (' + ruta + ')');
      err.status = r.status;
      throw err;
    }
    const j = await r.json();
    if (Array.isArray(j)) throw new Error('"' + ruta + '" es una carpeta, no un archivo.');
    let b64 = j.content;
    if (!b64 || j.encoding === 'none') {
      const blob = await ghJson(cfg, 'https://api.github.com/repos/' + cfg.repo + '/git/blobs/' + j.sha);
      b64 = blob.content;
    }
    return { existe: true, sha: j.sha, texto: b64autf8(b64) };
  }

  async function leerHistorial(cfg, ref) {
    const f = await leerArchivoRepo(cfg, RUTA_HISTORIAL, ref);
    if (!f.existe) return { lista: [] };
    try {
      const j = JSON.parse(f.texto);
      return { lista: Array.isArray(j.actualizaciones) ? j.actualizaciones : [] };
    } catch (e) {
      throw new Error('data/actualizaciones.json está dañado y no se puede leer.');
    }
  }

  const esperar = (ms) => new Promise(r => setTimeout(r, ms));

  /* Un solo commit con todos los archivos. "armar(head)" recibe el SHA de la cabeza
     actual de la rama y devuelve [{path, contenido|null}] (null = borrar). */
  async function subirCommit(cfg, armar, mensaje) {
    const base = 'https://api.github.com/repos/' + cfg.repo;
    let ultimo = null;
    for (let intento = 0; intento < 3; intento++) {
      try {
        const head = (await ghJson(cfg, base + '/git/ref/heads/' + encodeURIComponent(cfg.branch))).object.sha;
        const entradas = await armar(head);
        const baseTree = (await ghJson(cfg, base + '/git/commits/' + head)).tree.sha;
        const tree = [];
        for (const e of entradas) {
          if (e.contenido === null) {
            tree.push({ path: e.path, mode: '100644', type: 'blob', sha: null });
          } else {
            const b = await ghJson(cfg, base + '/git/blobs', { method: 'POST', body: { content: utf8ab64(e.contenido), encoding: 'base64' } });
            tree.push({ path: e.path, mode: '100644', type: 'blob', sha: b.sha });
          }
        }
        const t = await ghJson(cfg, base + '/git/trees', { method: 'POST', body: { base_tree: baseTree, tree } });
        const c = await ghJson(cfg, base + '/git/commits', { method: 'POST', body: { message: mensaje, tree: t.sha, parents: [head] } });
        await ghJson(cfg, base + '/git/refs/heads/' + encodeURIComponent(cfg.branch), { method: 'PATCH', body: { sha: c.sha, force: false } });
        return { commit: c.sha, padre: head };
      } catch (e) {
        ultimo = e;
        if (e.status === 409 || e.status === 422) { await esperar(600 * (intento + 1)); continue; }
        throw e;
      }
    }
    throw ultimo || new Error('No se pudo crear el commit tras varios intentos.');
  }

  function usuarioActual() {
    try {
      const u = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
      return u && u.username ? u.username : 'anonimo';
    } catch (e) { return 'anonimo'; }
  }

  function nuevoId() { return 'act_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ============================================================
     INTERFAZ
     ============================================================ */

  const CSS = `
.act-modal{width:min(1040px,100%);padding:0;display:flex;flex-direction:column;overflow:hidden}
.act-modal [hidden]{display:none !important}
.act-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:1.25rem 1.5rem;background:linear-gradient(135deg,#0f6e8c,#0d9488);color:#fff}
.act-head h2{font-size:19px;font-weight:800;letter-spacing:-.01em;display:flex;align-items:center;gap:8px;color:#fff}
.act-head .btn-ghost{color:#fff}
.act-sub{font-size:12px;margin-top:4px;opacity:.92;line-height:1.4}
.act-tabs{display:flex;gap:4px;padding:0 1.5rem;border-bottom:1px solid var(--color-border-tertiary);background:var(--color-background-secondary)}
.act-tab{border:0;background:transparent;padding:12px 14px;font:700 13px var(--font-sans);color:var(--color-text-secondary);cursor:pointer;border-bottom:3px solid transparent;margin-bottom:-1px}
.act-tab:hover{color:var(--color-text-primary)}
.act-tab.active{color:var(--navy);border-bottom-color:var(--accent)}
.act-body{padding:1.25rem 1.5rem 1.5rem;overflow-y:auto;max-height:calc(100dvh - 190px)}
.act-drop{display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;padding:22px 16px;border:2px dashed var(--color-border-secondary);border-radius:var(--border-radius-lg);background:var(--color-background-secondary);cursor:pointer;color:var(--color-text-secondary);transition:border-color .15s,background .15s}
.act-drop:hover,.act-drop.over{border-color:var(--accent);background:#e8f6f4}
.act-drop i{font-size:26px;color:var(--accent)}
.act-drop strong{color:var(--color-text-primary);font-size:14px}
.act-drop span{font-size:12px}
.act-resumen{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-top:16px}
.act-kv{background:var(--color-background-secondary);border:1px solid var(--color-border-tertiary);border-radius:var(--border-radius-md);padding:10px 12px;min-width:0}
.act-kv>span{display:block;font-size:11px;font-weight:700;color:var(--color-text-secondary);margin-bottom:3px}
.act-kv>b{font-size:13.5px;word-break:break-word}
.act-kv p{font-size:13px;line-height:1.5}
.act-wide{grid-column:1/-1}
.act-estado{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:11px 14px;border-radius:var(--border-radius-md);font-weight:700;font-size:13px}
.act-estado.ok{background:#e8f7ee;color:#14532d;border:1px solid #bbf7d0}
.act-estado.err{background:#fdeaec;color:#7f1d1d;border:1px solid #fecaca}
.act-estado.warn{background:#fef3c7;color:#92400e;border:1px solid #fde68a}
.act-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap}
.act-chip.ok{background:#dcfce7;color:#15803d}
.act-chip.err{background:#fee2e2;color:#b91c1c}
.act-chip.warn{background:#fef3c7;color:#b45309}
.act-chip.neutro{background:#e2eef0;color:#0f6e8c}
.act-file{margin-top:12px;border:1px solid var(--color-border-secondary);border-radius:var(--border-radius-lg);background:var(--color-background-primary);overflow:hidden}
.act-file>summary{list-style:none;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:11px 14px;cursor:pointer;background:var(--color-background-secondary)}
.act-file>summary::-webkit-details-marker{display:none}
.act-ruta{font-family:ui-monospace,'Cascadia Code',Consolas,monospace;font-size:13px;font-weight:700;flex:1;min-width:140px;word-break:break-all}
.act-cnt{font-size:12px;font-weight:700;font-family:ui-monospace,Consolas,monospace}
.act-cnt .m{color:#15803d}.act-cnt .d{color:#b91c1c}
.act-fbody{padding:6px 14px 14px}
.act-op{margin-top:12px}
.act-ophead{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px;margin-bottom:6px}
.act-ophead b{font-family:ui-monospace,Consolas,monospace}
.act-ophead .desc{color:var(--color-text-secondary);flex:1;min-width:120px}
.act-msg{font-size:12.5px;line-height:1.45;padding:8px 10px;border-radius:var(--border-radius-md);margin-top:6px}
.act-msg.err{background:#fdeaec;color:#7f1d1d}
.act-msg.warn{background:#fef3c7;color:#92400e}
.act-frag{margin-top:6px;padding:8px 10px;background:#0f1d21;color:#d6e4e6;border-radius:var(--border-radius-md);font:12px/1.5 ui-monospace,'Cascadia Code',Consolas,monospace;white-space:pre-wrap;word-break:break-all;max-height:150px;overflow:auto}
.act-diff{border:1px solid var(--color-border-secondary);border-radius:var(--border-radius-md);overflow:auto;max-height:340px;font:12px/1.55 ui-monospace,'Cascadia Code',Consolas,monospace;background:#fff}
.act-ln{display:flex;min-width:max-content}
.act-mk{width:22px;flex:none;text-align:center;user-select:none;font-weight:700}
.act-cd{white-space:pre;padding-right:14px}
.act-ln.add{background:#e8f7ee;color:#14532d}.act-ln.add .act-mk{background:#c9efd7}
.act-ln.del{background:#fdeaec;color:#7f1d1d}.act-ln.del .act-mk{background:#f9cdd2}
.act-ln.ctx{color:#52666a}
.act-status{margin-top:14px;padding:11px 14px;border-radius:var(--border-radius-md);font-size:13px;line-height:1.5;white-space:pre-line}
.act-status.info{background:#e7f6fb;color:#0f6e8c}
.act-status.ok{background:#e8f7ee;color:#14532d}
.act-status.err{background:#fdeaec;color:#7f1d1d}
.act-footer{align-items:center}
.act-check{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:var(--color-text-secondary);margin-right:auto;cursor:pointer}
.act-check input{width:15px;height:15px;cursor:pointer}
.act-hbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12.5px;color:var(--color-text-secondary);margin-bottom:6px}
.act-h{margin-top:10px;padding:12px 14px;border:1px solid var(--color-border-secondary);border-radius:var(--border-radius-lg);display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap}
.act-h .info{flex:1;min-width:220px}
.act-h .tit{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:800;font-size:14px}
.act-h .meta{font-size:12px;color:var(--color-text-secondary);margin-top:3px}
.act-h .txt{font-size:13px;margin-top:6px;line-height:1.45}
.act-h .arch{margin-top:6px;font:11.5px/1.5 ui-monospace,Consolas,monospace;color:#0f6e8c;word-break:break-all}
.act-vacio{padding:26px 10px;text-align:center;color:var(--color-text-secondary);font-size:13px}
@media (max-width:640px){.act-head,.act-body{padding-left:1rem;padding-right:1rem}.act-tabs{padding:0 1rem}}
`;

  const HTML = `
<div class="modal act-modal" role="dialog" aria-label="Actualizador de código">
  <div class="act-head">
    <div>
      <h2><i class="ti ti-file-code"></i> Actualizador de código</h2>
      <p class="act-sub" id="act-conexion"></p>
    </div>
    <button type="button" class="btn btn-ghost" data-act="cerrar" aria-label="Cerrar"><i class="ti ti-x"></i></button>
  </div>
  <div class="act-tabs" role="tablist">
    <button type="button" class="act-tab active" data-act="tab" data-tab="aplicar">Aplicar actualización</button>
    <button type="button" class="act-tab" data-act="tab" data-tab="historial">Historial</button>
  </div>

  <div class="act-body" id="act-panel-aplicar">
    <label class="act-drop" id="act-drop">
      <input type="file" id="act-file" accept=".json,application/json" hidden>
      <i class="ti ti-upload"></i>
      <strong>Cargar archivo de actualización</strong>
      <span>Arrastra el archivo .json aquí o haz clic para elegirlo</span>
    </label>
    <div id="act-resumen"></div>
    <div id="act-archivos"></div>
    <div class="act-status" id="act-status" hidden></div>
    <div class="form-footer act-footer">
      <label class="act-check"><input type="checkbox" id="act-parcial"> Aplicar solo los archivos sin conflicto</label>
      <button type="button" class="btn" data-act="limpiar">Limpiar</button>
      <button type="button" class="btn btn-green" data-act="aplicar" id="act-aplicar" disabled><i class="ti ti-brand-github"></i> Aplicar cambios en GitHub</button>
    </div>
  </div>

  <div class="act-body" id="act-panel-historial" hidden>
    <div class="act-hbar">
      <span>Registro guardado en <code>data/actualizaciones.json</code></span>
      <button type="button" class="btn" data-act="recargar-hist"><i class="ti ti-refresh"></i> Actualizar</button>
    </div>
    <div id="act-hist-lista"></div>
    <div class="act-status" id="act-hist-status" hidden></div>
  </div>
</div>`;

  const estado = { cfg: null, parche: null, analisis: null, ocupado: false };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  const $ = (id) => document.getElementById(id);

  function asegurarUI() {
    if ($('modal-actualizador')) return;
    const st = document.createElement('style');
    st.id = 'act-css';
    st.textContent = CSS;
    document.head.appendChild(st);

    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.id = 'modal-actualizador';
    bg.innerHTML = HTML;
    document.body.appendChild(bg);

    bg.addEventListener('mousedown', (e) => { bg._down = e.target === bg; });
    bg.addEventListener('click', (e) => {
      if (e.target === bg && bg._down) { cerrar(); return; }
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.getAttribute('data-act');
      if (a === 'cerrar') cerrar();
      else if (a === 'tab') cambiarTab(b.getAttribute('data-tab'));
      else if (a === 'limpiar') limpiar();
      else if (a === 'aplicar') aplicar();
      else if (a === 'recargar-hist') cargarHistorial();
      else if (a === 'revertir') revertir(b.getAttribute('data-id'));
      else if (a === 'recargar-pagina') root.location.reload();
    });

    const input = $('act-file');
    input.addEventListener('change', () => { if (input.files && input.files[0]) cargarArchivo(input.files[0]); input.value = ''; });
    const drop = $('act-drop');
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) cargarArchivo(f);
    });
    $('act-parcial').addEventListener('change', actualizarBotonAplicar);
  }

  function abrir() {
    if (typeof isAdmin === 'function' && !isAdmin()) {
      alert('🔒 Solo un administrador puede usar el Actualizador de código.');
      return;
    }
    asegurarUI();
    estado.cfg = cfgGithub();
    const c = $('act-conexion');
    if (estado.cfg) {
      c.textContent = 'Repositorio ' + estado.cfg.repo + ' · rama ' + estado.cfg.branch;
    } else {
      c.textContent = 'Sin conexión a GitHub: configúrala con el engranaje junto a «Guardar en GitHub» y vuelve a abrir esta ventana.';
    }
    cambiarTab('aplicar');
    $('modal-actualizador').classList.add('open');
  }

  function cerrar() {
    const m = $('modal-actualizador');
    if (m) m.classList.remove('open');
  }

  function cambiarTab(tab) {
    document.querySelectorAll('#modal-actualizador .act-tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === tab));
    $('act-panel-aplicar').hidden = tab !== 'aplicar';
    $('act-panel-historial').hidden = tab !== 'historial';
    if (tab === 'historial') cargarHistorial();
  }

  function setStatus(id, msg, tipo, htmlExtra) {
    const el = $(id);
    if (!msg) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.className = 'act-status ' + (tipo || 'info');
    el.innerHTML = esc(msg) + (htmlExtra || '');
  }

  function limpiar() {
    estado.parche = null; estado.analisis = null;
    $('act-resumen').innerHTML = '';
    $('act-archivos').innerHTML = '';
    setStatus('act-status', '');
    actualizarBotonAplicar();
  }

  /* ---------- Carga y análisis ---------- */

  async function cargarArchivo(file) {
    limpiar();
    if (!estado.cfg) estado.cfg = cfgGithub();
    if (!estado.cfg) {
      setStatus('act-status', 'No hay una conexión de GitHub configurada en este navegador. Usa el engranaje junto a «Guardar en GitHub» y vuelve a intentarlo.', 'err');
      return;
    }
    let parche;
    try { parche = JSON.parse(await file.text()); }
    catch (e) { setStatus('act-status', 'El archivo no es un JSON válido: ' + e.message, 'err'); return; }

    estado.parche = parche;
    setStatus('act-status', 'Leyendo los archivos actuales desde GitHub y validando…', 'info');
    try {
      const cache = new Map();
      const leer = (ruta) => {
        if (!cache.has(ruta)) cache.set(ruta, leerArchivoRepo(estado.cfg, ruta));
        return cache.get(ruta);
      };
      estado.analisis = await analizarParche(parche, leer);
    } catch (e) {
      setStatus('act-status', 'No se pudo analizar la actualización: ' + e.message, 'err');
      return;
    }
    setStatus('act-status', '');
    renderAnalisis();
  }

  function hayConflictos() {
    const a = estado.analisis;
    return !!a && a.archivos.some(f => f.estado === 'conflicto' || f.estado === 'bloqueado');
  }

  function aplicables() {
    const a = estado.analisis;
    if (!a) return [];
    return a.archivos.filter(f => (f.estado === 'ok' || f.estado === 'aviso') && f.cambia);
  }

  function repoCoincide() {
    const p = estado.parche;
    if (!p || !p.repositorio || !estado.cfg) return false;
    return String(p.repositorio).toLowerCase() === estado.cfg.repo.toLowerCase();
  }

  function puedeAplicar() {
    const a = estado.analisis;
    if (!a || a.errores.length || !repoCoincide() || estado.ocupado) return false;
    if (!aplicables().length) return false;
    if (hayConflictos() && !$('act-parcial').checked) return false;
    return true;
  }

  function actualizarBotonAplicar() {
    const b = $('act-aplicar');
    if (b) b.disabled = !puedeAplicar();
  }

  function chipEstado(est) {
    if (est === 'ok') return '<span class="act-chip ok"><i class="ti ti-circle-check"></i> Coincide</span>';
    if (est === 'aviso') return '<span class="act-chip warn"><i class="ti ti-alert-triangle"></i> Aviso</span>';
    if (est === 'bloqueado') return '<span class="act-chip err"><i class="ti ti-lock"></i> Ruta no permitida</span>';
    return '<span class="act-chip err"><i class="ti ti-circle-x"></i> Conflicto</span>';
  }

  function htmlHunk(h) {
    if (!h || !h.length) return '';
    const filas = h.slice(0, MAX_FILAS_DIFF).map(l =>
      '<div class="act-ln ' + (l.t === '+' ? 'add' : l.t === '-' ? 'del' : 'ctx') + '">' +
      '<span class="act-mk">' + (l.t === '=' ? '&nbsp;' : l.t) + '</span>' +
      '<span class="act-cd">' + (esc(l.s) || '&nbsp;') + '</span></div>').join('');
    const extra = h.length > MAX_FILAS_DIFF
      ? '<div class="act-ln ctx"><span class="act-mk"></span><span class="act-cd">… ' + (h.length - MAX_FILAS_DIFF) + ' líneas más</span></div>' : '';
    return '<div class="act-diff">' + filas + extra + '</div>';
  }

  function renderAnalisis() {
    const a = estado.analisis, p = estado.parche;
    if (!a) return;

    const coincide = repoCoincide();
    const conflictos = hayConflictos();
    let estadoHtml;
    if (a.errores.length) {
      estadoHtml = '<div class="act-estado err"><i class="ti ti-circle-x"></i> ' + esc(a.errores.join(' ')) + '</div>';
    } else if (!coincide) {
      estadoHtml = '<div class="act-estado err"><i class="ti ti-circle-x"></i> El parche es para «' + esc(p.repositorio || '(sin repositorio)') + '» y esta sesión está conectada a «' + esc(estado.cfg.repo) + '». No se puede aplicar.</div>';
    } else if (conflictos) {
      estadoHtml = '<div class="act-estado err"><i class="ti ti-circle-x"></i> Hay conflictos. Ningún fragmento se modifica por aproximación; revisa los marcados en rojo.</div>';
    } else if (!aplicables().length) {
      estadoHtml = '<div class="act-estado warn"><i class="ti ti-alert-triangle"></i> La actualización no produce cambios en el repositorio.</div>';
    } else if (a.archivos.some(f => f.estado === 'aviso')) {
      estadoHtml = '<div class="act-estado warn"><i class="ti ti-alert-triangle"></i> Validación correcta con avisos. Revísalos antes de aplicar.</div>';
    } else {
      estadoHtml = '<div class="act-estado ok"><i class="ti ti-circle-check"></i> Validación correcta: todos los fragmentos coinciden y la sintaxis es válida.</div>';
    }

    $('act-resumen').innerHTML =
      '<div class="act-resumen">' +
      '<div class="act-kv"><span>Proyecto</span><b>' + esc(p.proyecto || '—') + '</b></div>' +
      '<div class="act-kv"><span>Repositorio</span><b>' + esc(p.repositorio || '—') + ' ' +
        (coincide ? '<span class="act-chip ok">detectado</span>' : '<span class="act-chip err">no coincide</span>') + '</b></div>' +
      '<div class="act-kv"><span>Versión</span><b>' + esc(p.version || '—') + '</b></div>' +
      '<div class="act-kv"><span>Archivos afectados</span><b>' + a.archivos.length + '</b></div>' +
      '<div class="act-kv act-wide"><span>Descripción</span><p>' + esc(p.descripcion || 'Sin descripción') + '</p></div>' +
      estadoHtml + '</div>';

    $('act-archivos').innerHTML = a.archivos.map((f, i) => {
      const ops = f.ops.map(o => {
        const chipOp = o.estado === 'conflicto' ? '<span class="act-chip err">Conflicto</span>' : '<span class="act-chip ok">OK</span>';
        return '<div class="act-op">' +
          '<div class="act-ophead"><b>' + esc(o.id) + '</b><span class="act-chip neutro">' + esc(o.tipo) + '</span>' +
          (o.linea ? '<span>línea ' + o.linea + '</span>' : '') +
          '<span class="desc">' + esc(o.descripcion) + '</span>' + chipOp + '</div>' +
          (o.mensaje ? '<div class="act-msg err">' + esc(o.mensaje) + '</div>' : '') +
          (o.fragmento ? '<pre class="act-frag">' + esc(o.fragmento) + '</pre>' : '') +
          htmlHunk(o.hunk) + '</div>';
      }).join('');
      const msgs = f.mensajes.map(m => '<div class="act-msg err">' + esc(m) + '</div>').join('') +
        f.avisos.map(m => '<div class="act-msg warn">' + esc(m) + '</div>').join('');
      const abierto = (f.estado === 'conflicto' || f.estado === 'bloqueado' || a.archivos.length === 1) ? ' open' : '';
      return '<details class="act-file"' + abierto + '>' +
        '<summary><i class="ti ti-file-code"></i><span class="act-ruta">' + esc(f.ruta) + '</span>' +
        (f.existia ? '' : '<span class="act-chip neutro">nuevo</span>') +
        '<span class="act-cnt"><span class="m">+' + f.mas + '</span> <span class="d">−' + f.menos + '</span></span>' +
        chipEstado(f.estado) + '</summary>' +
        '<div class="act-fbody">' + msgs + ops + '</div></details>';
    }).join('');

    actualizarBotonAplicar();
  }

  /* ---------- Aplicar ---------- */

  async function aplicar() {
    if (!puedeAplicar()) return;
    const cfg = estado.cfg, p = estado.parche;
    const lista = aplicables();
    const omitidos = estado.analisis.archivos.filter(f => !lista.includes(f));
    const usuario = usuarioActual();

    let txt = 'Se subirá UN commit a ' + cfg.repo + ' (rama ' + cfg.branch + ') con ' + lista.length + ' archivo(s):\n\n' +
      lista.map(f => '• ' + f.ruta).join('\n');
    if (omitidos.length) txt += '\n\nSe OMITEN por conflicto o sin cambios:\n' + omitidos.map(f => '• ' + f.ruta).join('\n');
    txt += '\n\n¿Aplicar la actualización?';
    if (!confirm(txt)) return;

    if (typeof guardadoEnProgreso !== 'undefined' && guardadoEnProgreso) {
      alert('Hay un guardado de la aplicación en progreso. Espera a que termine e inténtalo de nuevo.');
      return;
    }

    estado.ocupado = true; actualizarBotonAplicar();
    try { if (typeof guardadoEnProgreso !== 'undefined') guardadoEnProgreso = true; } catch (e) { /* no crítico */ }
    setStatus('act-status', 'Subiendo la actualización a GitHub…', 'info');

    const desc = String(p.descripcion || 'Actualización de código').replace(/\s+/g, ' ').slice(0, 72);
    const mensaje = '[ACTUALIZADOR v' + (p.version || '?') + '] ' + desc + ' [' + usuario + ']';

    try {
      const r = await subirCommit(cfg, async (head) => {
        const out = [];
        for (const f of lista) {
          const act = await leerArchivoRepo(cfg, f.ruta, head);
          if (act.existe !== f.existia || (act.existe && act.sha !== f.sha)) {
            throw new Error('«' + f.ruta + '» cambió en GitHub después de la vista previa. Vuelve a cargar el archivo de actualización.');
          }
          out.push({ path: cfg.baseDir + f.ruta, contenido: f.textoNuevo });
        }
        const h = await leerHistorial(cfg, head);
        h.lista.unshift({
          id: nuevoId(), tipo: 'actualizacion',
          version: p.version || '', fecha: new Date().toISOString(), usuario,
          descripcion: p.descripcion || '',
          archivos: lista.map(f => f.ruta),
          creados: lista.filter(f => !f.existia).map(f => f.ruta),
          operaciones: lista.reduce((n, f) => n + f.ops.length, 0),
          commitPadre: head
        });
        out.push({ path: cfg.baseDir + RUTA_HISTORIAL, contenido: JSON.stringify({ actualizaciones: h.lista }, null, 2) });
        return out;
      }, mensaje);

      estado.analisis = null; estado.parche = null;
      $('act-resumen').innerHTML = ''; $('act-archivos').innerHTML = '';
      setStatus('act-status',
        '✅ Actualización aplicada (commit ' + r.commit.slice(0, 7) + ').\nGitHub Pages tarda 1–2 minutos en publicar; después recarga con Ctrl+F5 para usar el código nuevo.',
        'ok', '<div style="margin-top:8px"><button type="button" class="btn" data-act="recargar-pagina"><i class="ti ti-refresh"></i> Recargar página</button></div>');
      if (typeof showToast === 'function') showToast('Actualización aplicada (commit ' + r.commit.slice(0, 7) + ')', 'success');
    } catch (e) {
      setStatus('act-status', '❌ No se aplicó la actualización. No se cambió nada en GitHub.\n' + e.message, 'err');
    } finally {
      estado.ocupado = false;
      try { if (typeof guardadoEnProgreso !== 'undefined') guardadoEnProgreso = false; } catch (e) { /* no crítico */ }
      actualizarBotonAplicar();
    }
  }

  /* ---------- Historial y recuperación ---------- */

  async function cargarHistorial() {
    const cont = $('act-hist-lista');
    estado.cfg = cfgGithub();
    setStatus('act-hist-status', '');
    if (!estado.cfg) {
      cont.innerHTML = '<div class="act-vacio">Configura primero la conexión con GitHub.</div>';
      return;
    }
    cont.innerHTML = '<div class="act-vacio">Cargando historial…</div>';
    try {
      const h = await leerHistorial(estado.cfg);
      estado.historial = h.lista;
      renderHistorial();
    } catch (e) {
      cont.innerHTML = '';
      setStatus('act-hist-status', e.message, 'err');
    }
  }

  function renderHistorial() {
    const cont = $('act-hist-lista');
    const lista = estado.historial || [];
    if (!lista.length) {
      cont.innerHTML = '<div class="act-vacio">Todavía no hay actualizaciones registradas.</div>';
      return;
    }
    const revertidas = new Set(lista.filter(x => x.tipo === 'reversion' && x.revierteId).map(x => x.revierteId));
    cont.innerHTML = lista.map(x => {
      const esRev = x.tipo === 'reversion';
      const ya = revertidas.has(x.id);
      const fecha = x.fecha ? new Date(x.fecha).toLocaleString('es-MX') : '';
      const boton = esRev ? '' : (ya
        ? '<span class="act-chip neutro">Revertida</span>'
        : '<button type="button" class="btn" data-act="revertir" data-id="' + esc(x.id) + '"><i class="ti ti-arrow-back-up"></i> Revertir</button>');
      return '<div class="act-h"><div class="info">' +
        '<div class="tit">' + (esRev ? '<i class="ti ti-arrow-back-up"></i> Reversión' : '<i class="ti ti-file-diff"></i> v' + esc(x.version || '?')) +
        (esRev ? '' : '<span class="act-chip ok">aplicada</span>') + '</div>' +
        '<div class="meta">' + esc(fecha) + ' · ' + esc(x.usuario || '') + (x.commitPadre ? ' · base ' + esc(String(x.commitPadre).slice(0, 7)) : '') + '</div>' +
        '<div class="txt">' + esc(x.descripcion || '') + '</div>' +
        '<div class="arch">' + (x.archivos || []).map(esc).join('<br>') + '</div></div>' + boton + '</div>';
    }).join('');
  }

  /* Revertir = nuevo commit que deja los archivos tocados como estaban antes de esa
     actualización (commit padre). No reescribe el historial de Git. */
  async function revertir(id) {
    const cfg = estado.cfg || cfgGithub();
    const ent = (estado.historial || []).find(x => x.id === id);
    if (!cfg || !ent || !ent.commitPadre) return;
    if (!confirm('¿Revertir la actualización v' + (ent.version || '?') + '?\n\n' +
      'Estos archivos volverán al estado que tenían antes de aplicarla:\n' +
      (ent.archivos || []).map(r => '• ' + r).join('\n') +
      '\n\nSi después de esa actualización hubo otros cambios en esos archivos, también se perderán.')) return;

    if (typeof guardadoEnProgreso !== 'undefined' && guardadoEnProgreso) {
      alert('Hay un guardado de la aplicación en progreso. Espera a que termine e inténtalo de nuevo.');
      return;
    }
    estado.ocupado = true;
    try { if (typeof guardadoEnProgreso !== 'undefined') guardadoEnProgreso = true; } catch (e) { /* no crítico */ }
    setStatus('act-hist-status', 'Revirtiendo…', 'info');
    const usuario = usuarioActual();
    try {
      const r = await subirCommit(cfg, async (head) => {
        const out = [];
        for (const ruta of (ent.archivos || [])) {
          const antes = await leerArchivoRepo(cfg, ruta, ent.commitPadre);
          const ahora = await leerArchivoRepo(cfg, ruta, head);
          if (!antes.existe) { if (ahora.existe) out.push({ path: cfg.baseDir + ruta, contenido: null }); }
          else if (!ahora.existe || ahora.texto !== antes.texto) out.push({ path: cfg.baseDir + ruta, contenido: antes.texto });
        }
        if (!out.length) throw new Error('Los archivos ya están como estaban antes de esa actualización.');
        const h = await leerHistorial(cfg, head);
        h.lista.unshift({
          id: nuevoId(), tipo: 'reversion', revierteId: ent.id,
          version: ent.version || '', fecha: new Date().toISOString(), usuario,
          descripcion: 'Reversión de v' + (ent.version || '?'),
          archivos: ent.archivos || [], commitPadre: head
        });
        out.push({ path: cfg.baseDir + RUTA_HISTORIAL, contenido: JSON.stringify({ actualizaciones: h.lista }, null, 2) });
        return out;
      }, '[ACTUALIZADOR] Revertir v' + (ent.version || '?') + ' [' + usuario + ']');
      setStatus('act-hist-status', '✅ Reversión aplicada (commit ' + r.commit.slice(0, 7) + '). Espera 1–2 minutos y recarga con Ctrl+F5.', 'ok');
      if (typeof showToast === 'function') showToast('Reversión aplicada (commit ' + r.commit.slice(0, 7) + ')', 'success');
      await cargarHistorial();
    } catch (e) {
      setStatus('act-hist-status', '❌ No se pudo revertir. No se cambió nada en GitHub.\n' + e.message, 'err');
    } finally {
      estado.ocupado = false;
      try { if (typeof guardadoEnProgreso !== 'undefined') guardadoEnProgreso = false; } catch (e) { /* no crítico */ }
    }
  }

  /* ---------- Exportación ---------- */
  if (typeof document !== 'undefined') root.openActualizador = abrir;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      analizarParche, aplicarOperacion, validarSintaxis, diffLineas,
      normalizarRuta, rutaBloqueada, subirCommit, leerArchivoRepo, leerHistorial, cfgGithub, FORMATO
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
