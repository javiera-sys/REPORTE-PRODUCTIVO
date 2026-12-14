/* =====================================================================
   MÓDULO HISTÓRICO  (js/historico.js)

   IDEA CENTRAL
   - Los registros NUNCA se borran ni se copian: siguen dentro de
     data.naves (igual que siempre). Lo único que cambia es en qué
     "vista" se muestran: PRINCIPAL o HISTÓRICO.
   - Por eso el Marcador, el Dashboard, el calendario, el Excel, el
     ZIP, el compartir y el guardado en GitHub siguen viendo TODOS los
     registros, sin duplicarlos y sin perder nada.

   CÓMO SE DECIDE A QUÉ MÓDULO PERTENECE UN BLOQUE (mueble):
   1) nave.historico === true   -> HISTÓRICO (traslado manual)
   2) nave.historico === false  -> PRINCIPAL (devuelto manualmente)
   3) sin el campo              -> regla automática:
        · el bloque tiene al menos un cambio,
        · TODOS sus cambios están terminados y validados (mismo criterio
          del Marcador) o cancelados,
        · y ya pasó UN MES CALENDARIO desde la fecha del cambio más
          reciente del bloque.
   La regla automática se calcula cada vez que se dibuja la pantalla
   (al abrir, al editar, al marcar un pendiente). No escribe nada en
   los datos, por eso es idempotente y no genera conflictos entre
   usuarios.
   ===================================================================== */

var vistaActual = 'principal';   // 'principal' | 'historico'
var histModoSel = false;         // modo "seleccionar varios"
var histSel = new Set();         // ids de bloques seleccionados

/* ---------- Reglas ---------- */

// Fecha local (sin desfase de zona horaria) a partir de 'AAAA-MM-DD'
function histParseFecha(str) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(str || ''));
  if (!m) return null;
  return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
}

// Fecha de realización de un cambio: su fecha; si no tiene, la de creación
function histFechaDeItem(item, nave) {
  var f = histParseFecha(item && item.fecha);
  if (f) return f;
  var ts = (item && item.createdAt) || (nave && nave.createdAt);
  if (ts) {
    var d = new Date(ts);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  return null;
}

// Suma UN MES CALENDARIO (31 ene -> 28/29 feb; 15 mar -> 15 abr)
function histSumarUnMes(f) {
  var y = f.getFullYear(), m = f.getMonth() + 1, d = f.getDate();
  var ultimo = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(d, ultimo));
}

// Terminado = mismo criterio del Marcador (planoTerminado + validado), o cancelado
function histItemResuelto(item) {
  if (!item) return false;
  if (item.cancelado) return true;
  return !!(item.proceso && item.proceso.planoTerminado && item.validadoPorAdmin);
}

function histCumpleReglaAuto(nave, hoy) {
  var items = (nave && nave.items) || [];
  if (!items.length) return false;
  var masReciente = null;
  for (var i = 0; i < items.length; i++) {
    if (!histItemResuelto(items[i])) return false;           // algo pendiente
    var f = histFechaDeItem(items[i], nave);
    if (!f) return false;                                      // sin fecha: no se mueve solo
    if (!masReciente || f > masReciente) masReciente = f;
  }
  var base = hoy || new Date();
  var hoyLocal = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  return hoyLocal >= histSumarUnMes(masReciente);
}

function esNaveHistorico(nave, hoy) {
  if (!nave) return false;
  if (nave.historico === true) return true;
  if (nave.historico === false) return false;
  return histCumpleReglaAuto(nave, hoy);
}

function histMotivo(nave) {
  if (nave.historico === true) return 'manual';
  if (nave.historico === false) return null;
  return histCumpleReglaAuto(nave) ? 'auto' : null;
}

// Bloques que se dibujan en la vista actual (mantiene el orden original)
var histBusquedaActiva = false;   // true si la última pantalla se dibujó con una búsqueda escrita

function histHayBusqueda() {
  var el = document.getElementById('search-input');
  return !!(el && el.value.trim());
}

function getNavesDeVista() {
  histBusquedaActiva = histHayBusqueda();
  // Con texto en el buscador se muestran PRINCIPAL e HISTÓRICO juntos
  if (histBusquedaActiva) return data.naves || [];
  var verHist = (vistaActual === 'historico');
  return (data.naves || []).filter(function (n) { return esNaveHistorico(n) === verHist; });
}

// Lo llama filterItems(): si el buscador pasó de vacío a con texto (o al revés),
// vuelve a dibujar la pantalla para incluir u ocultar el HISTÓRICO.
function histAjustarPorBusqueda() {
  if (histHayBusqueda() === histBusquedaActiva) return false;
  render();
  return true;
}

function histContar() {
  var h = 0, t = (data.naves || []).length;
  (data.naves || []).forEach(function (n) { if (esNaveHistorico(n)) h++; });
  return { principal: t - h, historico: h, total: t };
}

/* ---------- Traslado manual ---------- */

function histTrasladar(ids, destino) {
  if (!isEditableMode) return false;
  var aHist = (destino === 'historico');
  var objetivos = [];
  ids.forEach(function (id) {
    var n = (data.naves || []).find(function (x) { return x.id === id; });
    if (n && esNaveHistorico(n) !== aHist) objetivos.push(n);
  });
  if (!objetivos.length) {
    showToast('Los registros elegidos ya están en ese módulo.', 'info');
    return false;
  }
  var msg = aHist
    ? '¿Trasladar ' + objetivos.length + ' registro(s) al HISTÓRICO?\n\nNo se borra ni se modifica ningún dato (fechas, responsables, imágenes, modelos...). Solo cambian de módulo y siguen contando en el Marcador.'
    : '¿Devolver ' + objetivos.length + ' registro(s) al concentrado PRINCIPAL?\n\nConservan toda su información.';
  if (!confirm(msg)) return false;
  var ahora = Date.now();
  objetivos.forEach(function (n) { n.historico = aHist; n.historicoAt = ahora; });
  histSel.clear();
  render();
  showToast((aHist ? 'Trasladado al HISTÓRICO' : 'Devuelto al PRINCIPAL') + ' (' + objetivos.length + '). Recuerda usar "Guardar en GitHub".', 'success');
  return true;
}

function histTrasladarUno(id) {
  var n = (data.naves || []).find(function (x) { return x.id === id; });
  if (!n) return;
  histTrasladar([id], esNaveHistorico(n) ? 'principal' : 'historico');
}

function histTrasladarSeleccion() {
  var ids = Array.from(histSel);
  if (!ids.length) { showToast('Primero marca uno o más registros.', 'warning'); return; }
  histTrasladar(ids, vistaActual === 'historico' ? 'principal' : 'historico');
}

/* ---------- Selección múltiple ---------- */

function histToggleModoSel() {
  histModoSel = !histModoSel;
  histSel.clear();
  render();
}

function histToggleSel(id, marcado) {
  if (marcado) histSel.add(id); else histSel.delete(id);
  histActualizarBarra();
}

function histSeleccionarTodos() {
  var visibles = getNavesDeVista();
  var todos = visibles.length > 0 && visibles.every(function (n) { return histSel.has(n.id); });
  histSel.clear();
  if (!todos) visibles.forEach(function (n) { histSel.add(n.id); });
  render();
}

/* ---------- Cambio de vista ---------- */

function histSetVista(vista) {
  vistaActual = (vista === 'historico') ? 'historico' : 'principal';
  histSel.clear();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Usado al crear un mueble nuevo: siempre se ve en PRINCIPAL
function histForzarPrincipal() { vistaActual = 'principal'; }

// Usado por el calendario del Dashboard: cambia a la vista donde está el cambio
function histMostrarItem(itemId) {
  var nave = (data.naves || []).find(function (n) {
    return (n.items || []).some(function (i) { return i.id === itemId; });
  });
  if (!nave) return;
  var destino = esNaveHistorico(nave) ? 'historico' : 'principal';
  if (destino !== vistaActual) {
    vistaActual = destino;
    histSel.clear();
    render();
  }
}

/* ---------- Dibujo de la barra y de las tarjetas ---------- */

function histInyectarEstilos() {
  if (document.getElementById('hist-style')) return;
  var st = document.createElement('style');
  st.id = 'hist-style';
  st.textContent = [
    '.hist-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:14px 0 12px}',
    '.hist-tabs{display:flex;gap:6px;flex-wrap:wrap}',
    '.hist-tab{display:inline-flex;align-items:center;gap:6px;padding:9px 16px;border-radius:99px;border:1px solid var(--color-border-secondary,#d7e2e1);background:#fff;color:var(--color-text-secondary,#66787c);font-weight:700;font-size:13px;cursor:pointer;font-family:inherit}',
    '.hist-tab:hover{border-color:var(--navy,#0f6e8c);color:var(--navy,#0f6e8c)}',
    '.hist-tab.active{background:var(--navy,#0f6e8c);border-color:var(--navy,#0f6e8c);color:#fff}',
    '.hist-tab.hist-tab-h.active{background:#475569;border-color:#475569}',
    '.hist-count{background:rgba(0,0,0,.12);border-radius:99px;padding:1px 8px;font-size:11px}',
    '.hist-tab:not(.active) .hist-count{background:#eaf1f2}',
    '.hist-tools{display:flex;gap:6px;flex-wrap:wrap;align-items:center}',
    '.hist-tool{padding:8px 12px;border-radius:8px;border:1px solid var(--color-border-secondary,#d7e2e1);background:#fff;color:var(--color-text-primary,#172428);font-weight:600;font-size:12px;cursor:pointer;font-family:inherit}',
    '.hist-tool:hover{border-color:var(--navy,#0f6e8c)}',
    '.hist-tool-primary{background:var(--navy,#0f6e8c);border-color:var(--navy,#0f6e8c);color:#fff}',
    '.hist-info{flex-basis:100%;font-size:12px;color:var(--color-text-secondary,#66787c)}',
    '.hist-pill{display:inline-flex;align-items:center;gap:4px;background:#e2e8f0;color:#334155;border:1px solid #cbd5e1;border-radius:99px;padding:2px 9px;font-size:11px;font-weight:700}',
    '.hist-chk-wrap{display:inline-flex;align-items:center;cursor:pointer}',
    '.hist-chk{width:20px;height:20px;cursor:pointer}',
    '.hist-vacio{padding:2rem;text-align:center;color:var(--color-text-secondary,#66787c);background:#fff;border:1px dashed var(--color-border-secondary,#d7e2e1);border-radius:14px}',
    '.exporting-pdf .hist-bar,.exporting-pdf .hist-chk-wrap,.exporting-pdf .hist-card-btn{display:none !important}'
  ].join('\n');
  document.head.appendChild(st);
}

function histAsegurarBarra() {
  var cont = document.getElementById('naves-container');
  if (!cont) return null;
  var barra = document.getElementById('hist-bar');
  if (barra) return barra;
  histInyectarEstilos();
  barra = document.createElement('div');
  barra.id = 'hist-bar';
  barra.className = 'hist-bar';
  barra.innerHTML =
    '<div class="hist-tabs" role="tablist">' +
      '<button type="button" class="hist-tab" id="hist-tab-principal" onclick="histSetVista(\'principal\')"><i class="ti ti-layout-list"></i> PRINCIPAL <span class="hist-count" id="hist-count-principal">0</span></button>' +
      '<button type="button" class="hist-tab hist-tab-h" id="hist-tab-historico" onclick="histSetVista(\'historico\')"><i class="ti ti-archive"></i> HISTÓRICO <span class="hist-count" id="hist-count-historico">0</span></button>' +
    '</div>' +
    '<div class="hist-tools only-editable">' +
      '<button type="button" class="hist-tool" id="hist-btn-sel" onclick="histToggleModoSel()"><i class="ti ti-checkbox"></i> Seleccionar varios</button>' +
      '<button type="button" class="hist-tool" id="hist-btn-todos" onclick="histSeleccionarTodos()" style="display:none">Marcar / desmarcar todos</button>' +
      '<button type="button" class="hist-tool hist-tool-primary" id="hist-btn-mover" onclick="histTrasladarSeleccion()" style="display:none"></button>' +
    '</div>' +
    '<div class="hist-info" id="hist-info"></div>';
  cont.parentNode.insertBefore(barra, cont);
  return barra;
}

function histActualizarBarra() {
  var barra = histAsegurarBarra();
  if (!barra) return;
  var enHist = (vistaActual === 'historico');
  var c = histContar();
  var tp = document.getElementById('hist-tab-principal');
  var th = document.getElementById('hist-tab-historico');
  tp.classList.toggle('active', !enHist);
  th.classList.toggle('active', enHist);
  document.getElementById('hist-count-principal').textContent = c.principal;
  document.getElementById('hist-count-historico').textContent = c.historico;

  document.getElementById('hist-btn-sel').innerHTML = histModoSel
    ? '<i class="ti ti-x"></i> Cancelar selección'
    : '<i class="ti ti-checkbox"></i> Seleccionar varios';
  document.getElementById('hist-btn-todos').style.display = histModoSel ? '' : 'none';
  var mover = document.getElementById('hist-btn-mover');
  mover.style.display = histModoSel ? '' : 'none';
  mover.innerHTML = enHist
    ? '<i class="ti ti-arrow-back-up"></i> Devolver al PRINCIPAL (' + histSel.size + ')'
    : '<i class="ti ti-archive"></i> Trasladar al HISTÓRICO (' + histSel.size + ')';

  document.getElementById('hist-info').textContent = enHist
    ? 'HISTÓRICO: cambios terminados con más de un mes (o enviados manualmente). Siguen contando en el Marcador y en las estadísticas. Total general: ' + c.total + ' muebles.'
    : 'Los cambios terminados pasan solos al HISTÓRICO al cumplir un mes. Total general (principal + histórico): ' + c.total + ' muebles.';
}

function histDecorarNaves() {
  document.querySelectorAll('#naves-container .nave-card').forEach(function (card) {
    if (card.querySelector('.hist-card-btn')) return;       // ya decorada
    var id = card.id.replace('nave-', '');
    var nave = (data.naves || []).find(function (n) { return n.id === id; });
    if (!nave) return;
    var left = card.querySelector('.nave-header-left');
    var right = card.querySelector('.nave-header-right');
    var enHist = esNaveHistorico(nave);

    if (right) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'hbtn hist-card-btn';
      b.title = enHist ? 'Devolver este registro al concentrado principal' : 'Trasladar este registro al HISTÓRICO';
      b.innerHTML = enHist
        ? '<i class="ti ti-arrow-back-up"></i> Devolver'
        : '<i class="ti ti-archive"></i> Histórico';
      b.setAttribute('onclick', "histTrasladarUno('" + id + "')");
      right.insertBefore(b, right.firstChild);
    }
    if (left && enHist) {
      var motivo = histMotivo(nave);
      var p = document.createElement('span');
      p.className = 'hist-pill';
      p.title = (motivo === 'manual') ? 'Enviado manualmente al HISTÓRICO' : 'Trasladado automáticamente (terminado y con más de un mes)';
      p.innerHTML = '<i class="ti ti-archive"></i> HISTÓRICO' + (motivo === 'manual' ? ' · manual' : '');
      left.appendChild(p);
    }
    if (left && histModoSel) {
      var lbl = document.createElement('label');
      lbl.className = 'hist-chk-wrap only-editable';
      lbl.title = 'Seleccionar este registro';
      lbl.onclick = function (e) { e.stopPropagation(); };
      var chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.className = 'hist-chk';
      chk.checked = histSel.has(id);
      chk.onchange = function () { histToggleSel(id, chk.checked); };
      lbl.appendChild(chk);
      left.insertBefore(lbl, left.firstChild);
    }
  });
}

// Se llama desde render() cada vez que se dibuja la pantalla
function aplicarVistaHistorico() {
  var enHist = (vistaActual === 'historico');
  var pg = document.getElementById('pg-wrapper');
  var ru = document.getElementById('rutas-wrapper');
  if (pg) pg.style.display = enHist ? 'none' : '';
  if (ru) ru.style.display = enHist ? 'none' : '';

  histActualizarBarra();
  histDecorarNaves();

  var cont = document.getElementById('naves-container');
  if (cont && enHist && !histBusquedaActiva && !cont.querySelector('.nave-card')) {
    cont.insertAdjacentHTML('beforeend', '<div class="hist-vacio"><i class="ti ti-archive" style="font-size:28px"></i><br>Todavía no hay registros en el HISTÓRICO.</div>');
  }
}
