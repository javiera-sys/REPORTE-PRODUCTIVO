/* =====================================================================
   CATÁLOGOS EDITABLES  (js/catalogos.js)

   Permite AGREGAR y ELIMINAR:
   - CLASIFICACIONES de cada categoría (ERROR EN PLANO, etc.).
   - CATEGORÍAS nuevas (además de Error, Ajuste y Mejora, que son fijas
     porque el resto de la app depende de ellas).

   Dónde se guarda: dentro de los mismos datos de la app (data.catalogos),
   así viaja con el botón "Guardar en GitHub" igual que todo lo demás.
   Si data.catalogos no existe, la app usa las listas originales.

   Seguridad de la información:
   - Eliminar una clasificación NO cambia los cambios que ya la usan: la
     conservan tal cual.
   - Una categoría nueva solo se puede eliminar si ningún cambio la usa.
   - Si por cualquier motivo un cambio quedara con una categoría que ya no
     existe, se muestra igual en una sección "Otros cambios" (nunca se oculta).
   ===================================================================== */
(function () {
  'use strict';

  var BASE_CATS = [
    { id: 'error',  nombre: 'Error',  emoji: '🚨' },
    { id: 'ajuste', nombre: 'Ajuste', emoji: '🔧' },
    { id: 'mejora', nombre: 'Mejora', emoji: '✨' }
  ];
  var CLASIF_BASE = {
    error:  ['ERROR EN PLANO', 'ERROR EN PIEZA', 'ERROR EN ENSAMBLE'],
    ajuste: ['AJUSTE EN PLANO', 'AJUSTE EN PIEZA', 'AJUSTE EN ENSAMBLE'],
    mejora: ['MEJORA DE INGENIERÍA', 'APROVECHAMIENTO DE MATERIAL']
  };
  var MAX_CATEGORIAS_NUEVAS = 8;
  var firmaEstilos = null;

  /* ---------- Utilidades ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function hexOk(v) { return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v); }
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function mezcla(h, con, t) {
    var a = rgb(h), b = rgb(con);
    return '#' + [0, 1, 2].map(function (i) {
      var n = Math.round(a[i] + (b[i] - a[i]) * t); n = Math.max(0, Math.min(255, n));
      return (n < 16 ? '0' : '') + n.toString(16);
    }).join('');
  }
  function toast(msg, tipo) { if (typeof showToast === 'function') showToast(msg, tipo || 'info'); else alert(msg); }

  /* ---------- Acceso a los datos ---------- */
  function datos() { return (typeof data !== 'undefined' && data) ? data : null; }
  function cat() {
    var d = datos();
    return (d && d.catalogos && typeof d.catalogos === 'object') ? d.catalogos : null;
  }
  function asegurar() {
    var d = datos();
    if (!d.catalogos || typeof d.catalogos !== 'object') d.catalogos = {};
    if (!Array.isArray(d.catalogos.categorias)) d.catalogos.categorias = [];
    if (!d.catalogos.clasificaciones || typeof d.catalogos.clasificaciones !== 'object') d.catalogos.clasificaciones = {};
    return d.catalogos;
  }
  function categoriasNuevas() {
    var c = cat();
    if (!c || !Array.isArray(c.categorias)) return [];
    return c.categorias.filter(function (x) { return x && /^cat-[a-z0-9-]+$/.test(x.id) && x.nombre; });
  }
  function todasLasCategorias() {
    return BASE_CATS.map(function (b) { return { id: b.id, nombre: b.nombre, emoji: b.emoji, base: true }; })
      .concat(categoriasNuevas().map(function (x) {
        return { id: x.id, nombre: x.nombre, emoji: '🏷️', color: hexOk(x.color) ? x.color : '#7c3aed', base: false };
      }));
  }
  function buscarCategoria(id) {
    var t = todasLasCategorias();
    for (var i = 0; i < t.length; i++) if (t[i].id === id) return t[i];
    return null;
  }
  function listaClasificaciones(tipo) {
    var c = cat();
    if (c && c.clasificaciones && Array.isArray(c.clasificaciones[tipo])) return c.clasificaciones[tipo].slice();
    return CLASIF_BASE[tipo] ? CLASIF_BASE[tipo].slice() : [];
  }
  function estaEnAlgunaLista(valor) {
    return todasLasCategorias().some(function (c) { return listaClasificaciones(c.id).indexOf(valor) >= 0; });
  }
  function itemsDe(fn) {
    var n = 0, d = datos();
    ((d && d.naves) || []).forEach(function (nave) {
      (nave.items || []).forEach(function (it) { if (fn(it)) n++; });
    });
    return n;
  }

  /* ---------- Funciones que usa app.js ---------- */
  // Lista de clasificaciones para el desplegable
  window.catalogoClasificaciones = function (tipo, porDefecto) {
    var c = cat();
    if (c && c.clasificaciones && Array.isArray(c.clasificaciones[tipo])) return c.clasificaciones[tipo].slice();
    if (CLASIF_BASE[tipo]) return CLASIF_BASE[tipo].slice();
    return (porDefecto || []).slice();
  };

  // En la edición de un cambio: conserva su clasificación aunque ya no esté en la lista
  window.catalogoConservarValor = function (sel, previo) {
    if (!sel || !previo || String(sel.id).indexOf('esc-') !== 0) return;
    var existe = Array.prototype.some.call(sel.options, function (o) { return o.value === previo; });
    if (existe) { sel.value = previo; return; }
    if (estaEnAlgunaLista(previo)) return;           // pertenece a otra categoría: no se arrastra
    var o = document.createElement('option');
    o.value = previo; o.textContent = previo;
    sel.appendChild(o); sel.value = previo;
  };

  window.catalogoOpcionesCategoria = function (tipoActual) {
    return categoriasNuevas().map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (tipoActual === c.id ? ' selected' : '') + '>🏷️ ' + esc(c.nombre) + '</option>';
    }).join('');
  };

  window.catalogoDotClass = function (tipo) { return buscarCategoria(tipo) && !buscarCategoria(tipo).base ? 'dot-' + tipo : 'dot-mejora'; };

  window.catalogoEtiquetaCategoria = function (tipo) {
    var c = buscarCategoria(tipo);
    return c ? c.nombre.toUpperCase() : 'CAMBIO';
  };

  function actualizarEstilos() {
    var reglas = [];
    categoriasNuevas().forEach(function (c) {
      var col = hexOk(c.color) ? c.color : '#7c3aed';
      reglas.push('.dot-' + c.id + '{background:' + col + '}');
      reglas.push('.item-card:has(.dot-' + c.id + '){border-left-color:' + col + '}');
    });
    reglas.push('.rpi-cat-edit{float:right;border:none;background:none;color:var(--navy,#0f6e8c);font-weight:700;font-size:12px;cursor:pointer;font-family:inherit;padding:0}');
    reglas.push('.rpi-cat-box{width:560px !important;max-width:100%}');
    reglas.push('.rpi-cat-sec{margin:14px 0 6px;font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--color-text-secondary)}');
    reglas.push('.rpi-cat-fila{display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--color-border-tertiary);border-radius:10px;margin-bottom:6px;background:var(--color-background-primary);font-size:13px;font-weight:600;color:var(--color-text-primary)}');
    reglas.push('.rpi-cat-fila span.rpi-grow{flex:1;min-width:0;overflow-wrap:anywhere}');
    reglas.push('.rpi-cat-fila small{color:var(--color-text-secondary);font-weight:500}');
    reglas.push('.rpi-cat-punto{width:12px;height:12px;border-radius:50%;flex-shrink:0}');
    reglas.push('.rpi-cat-fila button{border:none;background:none;cursor:pointer;font-size:15px;padding:2px 6px;color:var(--color-text-secondary)}');
    reglas.push('.rpi-cat-fila button:hover{color:#dc2626}');
    reglas.push('.rpi-cat-add{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px}');
    reglas.push('.rpi-cat-add .form-input{flex:1;min-width:140px}');
    reglas.push('.rpi-cat-add input[type=color]{width:42px;height:38px;padding:0;border:1px solid var(--color-border-secondary);border-radius:8px;background:none;cursor:pointer}');
    reglas.push('.rpi-cat-nota{font-size:12px;color:var(--color-text-secondary);margin:6px 0}');
    var firma = reglas.join('\n');
    if (firma === firmaEstilos) return;
    firmaEstilos = firma;
    var st = document.getElementById('rpi-cat-style');
    if (!st) { st = document.createElement('style'); st.id = 'rpi-cat-style'; document.head.appendChild(st); }
    st.textContent = firma;
  }

  // Secciones extra en la tarjeta de cada mueble (categorías nuevas)
  window.catalogoSeccionesExtra = function (nave) {
    actualizarEstilos();
    if (typeof renderItemsRow !== 'function') return '';
    var html = '', items = nave.items || [];
    function seccion(titulo, emoji, col, lista, tipoAgregar) {
      var fondo = mezcla(col, '#ffffff', 0.86), borde = mezcla(col, '#ffffff', 0.45), texto = mezcla(col, '#000000', 0.3);
      return '<div class="divider"></div><div class="section-block"><div class="section-header">' +
        '<span class="section-pill" style="background:' + fondo + ';color:' + texto + ';border:1px solid ' + borde + ';padding:4px 10px;border-radius:99px;font-size:11px;font-weight:700;display:inline-flex;align-items:center;gap:4px">' + emoji + ' ' + esc(titulo) + '</span>' +
        (tipoAgregar ? '<button class="btn btn-xs btn-ghost only-editable" onclick="openAddItem(\'' + nave.id + '\',\'' + tipoAgregar + '\')"><i class="ti ti-plus" style="font-size:12px"></i> Agregar</button>' : '') +
        '</div>' + renderItemsRow(lista, nave.id) + '</div>';
    }
    categoriasNuevas().forEach(function (c) {
      var lista = items.filter(function (i) { return i.type === c.id; });
      if (lista.length) html += seccion(c.nombre, '🏷️', hexOk(c.color) ? c.color : '#7c3aed', lista, c.id);
    });
    // Red de seguridad: cambios con una categoría que ya no existe nunca se ocultan
    var conocidas = {};
    todasLasCategorias().forEach(function (c) { conocidas[c.id] = true; });
    var huerfanos = items.filter(function (i) { return !conocidas[i.type]; });
    if (huerfanos.length) html += seccion('Otros cambios', '📌', '#64748b', huerfanos, null);
    return html;
  };

  /* ---------- Formulario "Agregar elemento" ---------- */
  window.catalogoPrepararModal = function () {
    actualizarEstilos();
    var grp = document.getElementById('cat-select');
    if (!grp) return;
    Array.prototype.forEach.call(grp.querySelectorAll('.radio-opt[data-custom="1"]'), function (e) { e.remove(); });
    categoriasNuevas().forEach(function (c) {
      var l = document.createElement('label');
      l.className = 'radio-opt';
      l.setAttribute('data-custom', '1');
      l.setAttribute('onclick', "selectCat(this,'" + c.id + "'); updateSubCatDropdown('" + c.id + "', 'new-item-subcat');");
      l.innerHTML = '<input type="radio" name="cat" value="' + esc(c.id) + '"> 🏷️ ' + esc(c.nombre);
      grp.appendChild(l);
    });
    var actual = (typeof newCat !== 'undefined') ? newCat : 'error';
    Array.prototype.forEach.call(grp.querySelectorAll('.radio-opt'), function (el) {
      var inp = el.querySelector('input'), on = inp && inp.value === actual;
      el.classList.toggle('selected', !!on);
      if (on) inp.checked = true;
    });
    // botones "Editar" junto a las etiquetas
    var lblCat = grp.parentNode && grp.parentNode.querySelector('.form-label');
    var lblClas = document.querySelector('#subcat-group .form-label');
    [[lblCat, 'categorias'], [lblClas, 'clasificaciones']].forEach(function (p) {
      if (!p[0] || p[0].querySelector('.rpi-cat-edit')) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'rpi-cat-edit';
      b.innerHTML = '✎ Editar lista';
      b.onclick = function (ev) { ev.preventDefault(); window.abrirCatalogos(p[1]); };
      p[0].appendChild(b);
    });
  };

  function refrescarFormulario() {
    var abierto = document.getElementById('modal-item');
    if (abierto && abierto.classList.contains('open')) {
      window.catalogoPrepararModal();
      var tipo = (typeof newCat !== 'undefined') ? newCat : 'error';
      if (!buscarCategoria(tipo) && typeof selectCat === 'function') {
        var primero = document.querySelector('#cat-select .radio-opt');
        if (primero) { selectCat(primero, 'error'); }
        tipo = 'error';
        window.catalogoPrepararModal();
      }
      if (typeof updateSubCatDropdown === 'function') updateSubCatDropdown(tipo, 'new-item-subcat');
    }
    if (typeof render === 'function') render();
  }

  /* ---------- Administrador de listas ---------- */
  var seleccionada = 'error';

  function construir() {
    if (document.getElementById('rpi-cat-modal')) return;
    actualizarEstilos();
    var m = document.createElement('div');
    m.className = 'modal-bg';
    m.id = 'rpi-cat-modal';
    m.innerHTML =
      '<div class="modal rpi-cat-box" onclick="event.stopPropagation()">' +
        '<div class="modal-header"><h2><i class="ti ti-list-details"></i> Categorías y clasificaciones</h2>' +
        '<button type="button" class="btn-ghost btn" id="rpi-cat-x"><i class="ti ti-x"></i></button></div>' +
        '<div class="rpi-cat-nota">Los cambios se aplican al momento. Para que los vean todos los usuarios, usa <b>Guardar en GitHub</b>.</div>' +
        '<div class="rpi-cat-sec">Categorías</div><div id="rpi-cat-lista-cat"></div>' +
        '<div class="rpi-cat-add"><input class="form-input" id="rpi-cat-nueva" maxlength="24" placeholder="Nueva categoría (ej: Seguridad)">' +
          '<input type="color" id="rpi-cat-color" value="#7c3aed" title="Color de la categoría">' +
          '<button type="button" class="btn btn-navy btn-sm" id="rpi-cat-agregar"><i class="ti ti-plus"></i> Agregar</button></div>' +
        '<div class="rpi-cat-nota">Error, Ajuste y Mejora no se pueden eliminar porque otras partes de la app dependen de ellas.</div>' +
        '<div class="rpi-cat-sec">Clasificaciones</div>' +
        '<select class="form-input" id="rpi-cat-sel" style="margin-bottom:8px"></select>' +
        '<div id="rpi-cat-lista-cla"></div>' +
        '<div class="rpi-cat-add"><input class="form-input" id="rpi-cla-nueva" maxlength="50" placeholder="Nueva clasificación (ej: ERROR EN CNC)">' +
          '<button type="button" class="btn btn-navy btn-sm" id="rpi-cla-agregar"><i class="ti ti-plus"></i> Agregar</button></div>' +
        '<div class="rpi-cat-nota">Quitar una clasificación solo la saca de la lista para cambios nuevos. Los cambios que ya la usan la conservan.</div>' +
        '<div class="form-footer"><button type="button" class="btn btn-sm" id="rpi-cla-reset">Restablecer clasificaciones originales</button>' +
        '<button type="button" class="btn btn-purple" id="rpi-cat-cerrar">Listo</button></div>' +
      '</div>';
    document.body.appendChild(m);
    document.getElementById('rpi-cat-x').onclick = cerrar;
    document.getElementById('rpi-cat-cerrar').onclick = cerrar;
    document.getElementById('rpi-cat-agregar').onclick = agregarCategoria;
    document.getElementById('rpi-cla-agregar').onclick = agregarClasificacion;
    document.getElementById('rpi-cla-reset').onclick = restablecerClasificaciones;
    document.getElementById('rpi-cat-sel').onchange = function () { seleccionada = this.value; pintarClasificaciones(); };
    document.getElementById('rpi-cat-nueva').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); agregarCategoria(); } };
    document.getElementById('rpi-cla-nueva').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); agregarClasificacion(); } };
  }

  function cerrar() {
    var m = document.getElementById('rpi-cat-modal');
    if (m) m.classList.remove('open');
    refrescarFormulario();
  }

  function pintarCategorias() {
    var cont = document.getElementById('rpi-cat-lista-cat');
    cont.innerHTML = '';
    todasLasCategorias().forEach(function (c) {
      var usados = itemsDe(function (i) { return i.type === c.id; });
      var fila = document.createElement('div');
      fila.className = 'rpi-cat-fila';
      fila.innerHTML = (c.base
          ? '<span>' + c.emoji + '</span>'
          : '<span class="rpi-cat-punto" style="background:' + c.color + '"></span>') +
        '<span class="rpi-grow">' + esc(c.nombre) + ' <small>' + usados + ' cambio' + (usados === 1 ? '' : 's') + '</small></span>' +
        (c.base ? '<span title="Categoría fija">🔒</span>' : '<button type="button" title="Eliminar categoría" aria-label="Eliminar categoría">🗑</button>');
      if (!c.base) fila.querySelector('button').onclick = function () { eliminarCategoria(c.id); };
      cont.appendChild(fila);
    });
    var sel = document.getElementById('rpi-cat-sel');
    sel.innerHTML = '';
    todasLasCategorias().forEach(function (c) {
      var o = document.createElement('option');
      o.value = c.id; o.textContent = c.emoji + ' ' + c.nombre;
      sel.appendChild(o);
    });
    if (!buscarCategoria(seleccionada)) seleccionada = 'error';
    sel.value = seleccionada;
  }

  function pintarClasificaciones() {
    var cont = document.getElementById('rpi-cat-lista-cla');
    cont.innerHTML = '';
    var lista = listaClasificaciones(seleccionada);
    if (!lista.length) cont.innerHTML = '<div class="rpi-cat-nota">Esta categoría no tiene clasificaciones.</div>';
    lista.forEach(function (nombre) {
      var usados = itemsDe(function (i) { return i.type === seleccionada && i.subType === nombre; });
      var fila = document.createElement('div');
      fila.className = 'rpi-cat-fila';
      fila.innerHTML = '<span class="rpi-grow">' + esc(nombre) + ' <small>' + usados + ' cambio' + (usados === 1 ? '' : 's') + '</small></span>' +
        '<button type="button" title="Quitar de la lista" aria-label="Quitar de la lista">🗑</button>';
      fila.querySelector('button').onclick = function () { eliminarClasificacion(nombre, usados); };
      cont.appendChild(fila);
    });
    document.getElementById('rpi-cla-reset').style.display = CLASIF_BASE[seleccionada] ? '' : 'none';
  }

  function pintar() { pintarCategorias(); pintarClasificaciones(); }

  function permitido() {
    if (typeof isEditableMode !== 'undefined' && !isEditableMode) { toast('🔒 Activa el modo edición para cambiar las listas.', 'warning'); return false; }
    return true;
  }

  function agregarCategoria() {
    if (!permitido()) return;
    var campo = document.getElementById('rpi-cat-nueva');
    var nombre = campo.value.replace(/\s+/g, ' ').trim();
    if (nombre.length < 2) { toast('Escribe el nombre de la categoría (mínimo 2 letras).', 'warning'); return; }
    var igual = todasLasCategorias().some(function (c) { return c.nombre.toLowerCase() === nombre.toLowerCase(); });
    if (igual) { toast('Ya existe una categoría con ese nombre.', 'warning'); return; }
    if (categoriasNuevas().length >= MAX_CATEGORIAS_NUEVAS) { toast('Máximo ' + MAX_CATEGORIAS_NUEVAS + ' categorías nuevas.', 'warning'); return; }
    var slug = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 14) || 'nueva';
    var id = 'cat-' + slug + '-' + Math.random().toString(16).slice(2, 6);
    var color = document.getElementById('rpi-cat-color').value;
    var c = asegurar();
    c.categorias.push({ id: id, nombre: nombre, color: hexOk(color) ? color : '#7c3aed' });
    c.clasificaciones[id] = ['GENERAL'];
    campo.value = '';
    seleccionada = id;
    pintar();
    toast('Categoría "' + nombre + '" agregada. Recuerda usar Guardar en GitHub.', 'success');
  }

  function eliminarCategoria(id) {
    if (!permitido()) return;
    var c = buscarCategoria(id);
    if (!c || c.base) return;
    var usados = itemsDe(function (i) { return i.type === id; });
    if (usados > 0) {
      toast('No se puede eliminar "' + c.nombre + '": ' + usados + ' cambio(s) la usan. Primero cámbialos de categoría.', 'warning');
      return;
    }
    if (!confirm('¿Eliminar la categoría "' + c.nombre + '"?\n\nNingún cambio la está usando.')) return;
    var cc = asegurar();
    cc.categorias = cc.categorias.filter(function (x) { return x.id !== id; });
    delete cc.clasificaciones[id];
    if (seleccionada === id) seleccionada = 'error';
    pintar();
    toast('Categoría eliminada. Recuerda usar Guardar en GitHub.', 'success');
  }

  function agregarClasificacion() {
    if (!permitido()) return;
    var campo = document.getElementById('rpi-cla-nueva');
    var nombre = campo.value.replace(/\s+/g, ' ').trim().toLocaleUpperCase('es-MX');
    if (nombre.length < 2) { toast('Escribe el nombre de la clasificación.', 'warning'); return; }
    var lista = listaClasificaciones(seleccionada);
    if (lista.some(function (x) { return x.toLocaleUpperCase('es-MX') === nombre; })) { toast('Esa clasificación ya existe en la lista.', 'warning'); return; }
    lista.push(nombre);
    asegurar().clasificaciones[seleccionada] = lista;
    campo.value = '';
    pintarClasificaciones();
    toast('Clasificación agregada. Recuerda usar Guardar en GitHub.', 'success');
  }

  function eliminarClasificacion(nombre, usados) {
    if (!permitido()) return;
    var lista = listaClasificaciones(seleccionada);
    if (lista.length <= 1) { toast('Debe quedar al menos una clasificación en la categoría.', 'warning'); return; }
    var msg = '¿Quitar "' + nombre + '" de la lista?\n\n' +
      (usados ? usados + ' cambio(s) ya la usan y la conservarán tal cual.' : 'Ningún cambio la usa.');
    if (!confirm(msg)) return;
    asegurar().clasificaciones[seleccionada] = lista.filter(function (x) { return x !== nombre; });
    pintarClasificaciones();
    toast('Clasificación quitada de la lista. Recuerda usar Guardar en GitHub.', 'success');
  }

  function restablecerClasificaciones() {
    if (!permitido()) return;
    if (!CLASIF_BASE[seleccionada]) return;
    if (!confirm('¿Volver a las clasificaciones originales de esta categoría?\n\nLos cambios que ya existen no se modifican.')) return;
    var c = cat();
    if (c && c.clasificaciones) delete c.clasificaciones[seleccionada];
    pintarClasificaciones();
    toast('Clasificaciones originales restauradas. Recuerda usar Guardar en GitHub.', 'success');
  }

  window.abrirCatalogos = function (seccion) {
    if (!permitido()) return;
    construir();
    pintar();
    var m = document.getElementById('rpi-cat-modal');
    m.classList.add('open');
    if (seccion === 'clasificaciones' && typeof newCat !== 'undefined' && buscarCategoria(newCat)) {
      seleccionada = newCat; pintar();
    }
  };

  window.rpiCatalogos = { todasLasCategorias: todasLasCategorias, listaClasificaciones: listaClasificaciones };
})();
