/* =====================================================================
   CALENDARIO DE ACTIVIDADES  (js/calendario.js)

   Pantalla completa, al estilo de Google Calendar. Se abre desde el menú
   lateral ("Calendario de actividades") y usa los mismos eventos que antes
   mostraba el Dashboard (getCalendarEvents): cambios creados / terminados /
   cancelados y pendientes generales.

   Vistas:  Mes · Semana · Agenda      Filtros: Todos · Pendientes ·
   Terminados · Cancelados.            Teclado: ← → cambian de periodo,
   T = hoy, Esc = cerrar.

   Al tocar un evento se abre su detalle con el botón "Ir al cambio
   completo". No modifica ningún dato.
   ===================================================================== */
(function () {
  'use strict';

  var DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  var TIPOS = {
    pending:   { etiqueta: 'PENDIENTE', verbo: 'Creado',    color: 'var(--amber,#d97706)' },
    done:      { etiqueta: 'TERMINADO', verbo: 'Terminado', color: 'var(--green,#16a34a)' },
    cancelled: { etiqueta: 'CANCELADO', verbo: 'Cancelado', color: 'var(--red,#dc2626)' }
  };
  var vista = 'mes', foco = new Date(), filtro = 'all';
  var porClave = {}, listaVista = [], maxChips = 3, abierto = false, temporizador = null;

  function esc(s) {
    if (typeof escHtml === 'function') return escHtml(String(s == null ? '' : s));
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function mayus(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function clave(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function mismoDia(a, b) { return clave(a) === clave(b); }
  function lunesDe(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }
  function esMovil() { return window.innerWidth <= 640; }

  /* ---------- Estilos ---------- */
  function estilos() {
    if (document.getElementById('rpi-cal-style')) return;
    var st = document.createElement('style');
    st.id = 'rpi-cal-style';
    st.textContent = [
      'body.ca-abierto{overflow:hidden}',
      '#cal-act{display:none;position:fixed;inset:0;z-index:600;flex-direction:column;background:var(--color-background-primary,#fff);color:var(--color-text-primary,#172428);padding:env(safe-area-inset-top,0) env(safe-area-inset-right,0) env(safe-area-inset-bottom,0) env(safe-area-inset-left,0);font-family:inherit}',
      '#cal-act.ca-open{display:flex}',
      '.ca-top{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid var(--color-border-secondary,#d7e2e1);flex-wrap:wrap;background:var(--color-background-primary,#fff)}',
      '.ca-brand{display:flex;align-items:center;gap:10px;font-size:20px;font-weight:700;margin-right:10px;white-space:nowrap}',
      '.ca-brand i{font-size:26px;color:var(--navy,#0f6e8c)}',
      '.ca-btn{border:1px solid var(--color-border-secondary,#d7e2e1);background:var(--color-background-primary,#fff);color:inherit;border-radius:99px;padding:7px 16px;font-size:14px;font-weight:600;cursor:pointer;font-family:inherit}',
      '.ca-btn:hover{background:var(--color-background-secondary,#f1f5f6)}',
      '.ca-icono{width:38px;height:38px;border-radius:50%;border:none;background:transparent;color:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-size:20px;padding:0}',
      '.ca-icono:hover{background:var(--color-background-secondary,#f1f5f6)}',
      '.ca-titulo{margin:0;font-size:21px;font-weight:600;min-width:150px}',
      '.ca-spacer{flex:1}',
      '.ca-nav{display:flex;align-items:center;gap:4px}',
      '.ca-sub{display:flex;align-items:center;gap:6px;padding:6px 16px;border-bottom:1px solid var(--color-border-tertiary,#e6eeed);overflow-x:auto;flex-shrink:0}',
      '.ca-sub-t{font-size:12px;font-weight:700;color:var(--color-text-secondary,#66787c);text-transform:uppercase;letter-spacing:.04em;margin-right:2px}',
      '.ca-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px}',
      '.ca-vistas{display:flex;gap:4px;align-items:center}',
      '.ca-pill{border:1px solid var(--color-border-secondary,#d7e2e1);background:var(--color-background-primary,#fff);color:inherit;border-radius:99px;padding:6px 12px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;white-space:nowrap}',
      '.ca-pill.on{background:var(--navy,#0f6e8c);border-color:var(--navy,#0f6e8c);color:#fff}',
      '.ca-vistas{border:1px solid var(--color-border-secondary,#d7e2e1);border-radius:99px;padding:2px}',
      '.ca-vistas .ca-pill{border:none}',
      '.ca-body{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}',
      /* mes */
      '.ca-dias-h{display:grid;grid-template-columns:repeat(7,1fr);border-bottom:1px solid var(--color-border-secondary,#d7e2e1)}',
      '.ca-dias-h div{padding:8px 6px;text-align:center;font-size:12px;font-weight:700;color:var(--color-text-secondary,#66787c);letter-spacing:.04em;text-transform:uppercase}',
      '.ca-celdas{flex:1;min-height:0;display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}',
      '.ca-celda{border-right:1px solid var(--color-border-tertiary,#e6eeed);border-bottom:1px solid var(--color-border-tertiary,#e6eeed);padding:4px 4px 2px;min-width:0;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:2px;cursor:pointer}',
      '.ca-celda:nth-child(7n){border-right:none}',
      '.ca-celda.otro .ca-num{color:var(--color-text-secondary,#66787c);opacity:.6}',
      '.ca-celda:hover{background:var(--color-background-secondary,#f1f5f6)}',
      '.ca-num{align-self:center;width:28px;height:28px;border-radius:50%;border:none;background:transparent;color:inherit;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;flex-shrink:0;padding:0}',
      '.ca-celda.hoy .ca-num{background:var(--navy,#0f6e8c);color:#fff}',
      '.ca-chips{display:flex;flex-direction:column;gap:2px;min-height:0}',
      '.ca-ev{display:flex;align-items:center;gap:5px;width:100%;border:none;border-radius:5px;padding:0 6px;height:20px;font-size:12px;font-weight:600;color:#fff;cursor:pointer;text-align:left;font-family:inherit;overflow:hidden;flex-shrink:0}',
      '.ca-ev .ca-tx{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
      '.ca-ev:hover{filter:brightness(.92)}',
      '.ca-mas{border:none;background:transparent;color:var(--color-text-secondary,#66787c);font-size:12px;font-weight:700;text-align:left;cursor:pointer;padding:1px 6px;font-family:inherit;border-radius:5px}',
      '.ca-mas:hover{background:var(--color-background-secondary,#f1f5f6)}',
      /* semana */
      '.ca-semana{flex:1;min-height:0;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));overflow:hidden}',
      '.ca-col{display:flex;flex-direction:column;min-width:0;min-height:0;border-right:1px solid var(--color-border-tertiary,#e6eeed)}',
      '.ca-col:last-child{border-right:none}',
      '.ca-col-h{padding:10px 6px;text-align:center;border-bottom:1px solid var(--color-border-secondary,#d7e2e1);cursor:pointer}',
      '.ca-col-h small{display:block;font-size:11px;font-weight:700;color:var(--color-text-secondary,#66787c);text-transform:uppercase;letter-spacing:.05em}',
      '.ca-col-h b{display:inline-flex;width:34px;height:34px;align-items:center;justify-content:center;border-radius:50%;font-size:18px;margin-top:2px}',
      '.ca-col.hoy .ca-col-h b{background:var(--navy,#0f6e8c);color:#fff}',
      '.ca-col-b{flex:1;min-height:0;overflow-y:auto;padding:6px;display:flex;flex-direction:column;gap:5px}',
      '.ca-col-b .ca-ev{height:auto;min-height:20px;padding:5px 7px;flex-direction:column;align-items:flex-start;gap:1px}',
      '.ca-col-b .ca-ev .ca-tx{white-space:normal;overflow:visible;line-height:1.25}',
      '.ca-ev small{font-size:10.5px;font-weight:500;opacity:.9}',
      /* agenda */
      '.ca-agenda{flex:1;min-height:0;overflow-y:auto;padding:10px 16px 24px;max-width:900px;width:100%;margin:0 auto;box-sizing:border-box}',
      '.ca-ag-dia{display:flex;gap:16px;padding:12px 0;border-bottom:1px solid var(--color-border-tertiary,#e6eeed)}',
      '.ca-ag-fecha{width:62px;flex-shrink:0;text-align:center;cursor:pointer}',
      '.ca-ag-fecha b{display:flex;width:40px;height:40px;margin:0 auto;align-items:center;justify-content:center;border-radius:50%;font-size:20px}',
      '.ca-ag-fecha.hoy b{background:var(--navy,#0f6e8c);color:#fff}',
      '.ca-ag-fecha small{font-size:11px;font-weight:700;color:var(--color-text-secondary,#66787c);text-transform:uppercase}',
      '.ca-ag-evs{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}',
      '.ca-ag-ev{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;border:1px solid var(--color-border-tertiary,#e6eeed);background:var(--color-background-primary,#fff);color:inherit;border-radius:10px;padding:9px 12px;cursor:pointer;font-family:inherit}',
      '.ca-ag-ev:hover{background:var(--color-background-secondary,#f1f5f6)}',
      '.ca-pt{width:10px;height:10px;border-radius:50%;flex-shrink:0;margin-top:4px}',
      '.ca-ag-ev .t{font-size:13.5px;font-weight:700;overflow-wrap:anywhere}',
      '.ca-ag-ev .s{font-size:12px;color:var(--color-text-secondary,#66787c)}',
      '.ca-vacio{padding:40px 16px;text-align:center;color:var(--color-text-secondary,#66787c);font-size:14px}',
      /* detalle */
      '.ca-velo{display:none;position:fixed;inset:0;z-index:650;background:rgba(15,23,42,.45);align-items:center;justify-content:center;padding:16px}',
      '.ca-velo.ca-open{display:flex}',
      '.ca-dialogo{background:var(--color-background-primary,#fff);border-radius:18px;width:520px;max-width:100%;max-height:88vh;overflow-y:auto;padding:20px 22px;box-shadow:0 24px 60px -16px rgba(0,0,0,.45);color:var(--color-text-primary,#172428)}',
      '.ca-dialogo h3{margin:0 0 4px;font-size:17px}',
      '.ca-tarjeta{border:1px solid var(--color-border-secondary,#d7e2e1);border-radius:12px;padding:12px 14px;margin-top:10px}',
      '.ca-tarjeta h4{margin:6px 0 8px;font-size:15px;overflow-wrap:anywhere}',
      '.ca-tipo{display:inline-block;color:#fff;font-size:10.5px;font-weight:800;letter-spacing:.06em;padding:2px 9px;border-radius:99px}',
      '.ca-meta{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--color-text-secondary,#66787c)}',
      '.ca-desc{margin-top:10px;font-size:13px;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere;max-height:160px;overflow-y:auto}',
      '.ca-acciones{display:flex;justify-content:flex-end;gap:8px;margin-top:14px;flex-wrap:wrap}',
      '.ca-primario{border:none;background:var(--navy,#0f6e8c);color:#fff;border-radius:99px;padding:8px 16px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit}',
      '.ca-primario:hover{filter:brightness(.92)}',
      '@media (max-width:900px){.ca-brand span{display:none}}',
      '@media (max-width:640px){',
      '  .ca-top{display:grid;grid-template-columns:auto 1fr auto;grid-template-areas:"brand titulo cerrar" "nav nav vistas";align-items:center;padding:8px 10px;gap:4px 8px}',
      '  .ca-brand{grid-area:brand;margin:0}.ca-titulo{grid-area:titulo;font-size:18px;min-width:0}.ca-nav{grid-area:nav}.ca-vistas{grid-area:vistas}#ca-cerrar{grid-area:cerrar}.ca-spacer{display:none}',
      '  .ca-sub{padding:6px 10px}',
      '  .ca-celda{padding:2px 1px}.ca-num{width:24px;height:24px;font-size:12px}',
      '  .ca-chips{flex-direction:row;flex-wrap:wrap;justify-content:center;gap:3px;padding:1px}',
      '  .ca-ev{width:8px;height:8px;border-radius:50%;padding:0}.ca-ev .ca-tx{display:none}',
      '  .ca-mas{padding:0 2px;font-size:10px}',
      '  .ca-semana{grid-template-columns:repeat(7,minmax(46px,1fr));overflow-x:auto}',
      '  .ca-col-b .ca-ev{border-radius:5px;width:100%;height:auto}.ca-col-b .ca-ev .ca-tx{display:block;font-size:10.5px}',
      '  .ca-ag-dia{gap:10px}.ca-ag-fecha{width:48px}',
      '  .ca-velo{align-items:flex-end;padding:0}.ca-dialogo{border-radius:18px 18px 0 0;width:100%;max-height:85vh}',
      '}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------- Datos ---------- */
  function cargarEventos() {
    porClave = {};
    var todos = (typeof getCalendarEvents === 'function') ? getCalendarEvents() : [];
    todos.forEach(function (ev) {
      if (filtro !== 'all' && ev.type !== filtro) return;
      var d = new Date(ev.date);
      if (isNaN(d.getTime())) return;
      ev._d = d;
      var k = clave(d);
      (porClave[k] = porClave[k] || []).push(ev);
    });
    Object.keys(porClave).forEach(function (k) { porClave[k].sort(function (a, b) { return a._d - b._d; }); });
  }

  function hora(ev) {
    var h = ev._d.getHours(), m = ev._d.getMinutes();
    if (!h && !m) return '';
    return ev._d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  }

  function chip(ev) {
    var i = listaVista.push(ev) - 1, t = TIPOS[ev.type] || TIPOS.pending;
    return '<button type="button" class="ca-ev" data-ev="' + i + '" style="background:' + t.color + '" title="' + esc(t.etiqueta + ': ' + ev.item.title) + '"><span class="ca-tx">' + esc(ev.item.title) + '</span></button>';
  }

  /* ---------- Vistas ---------- */
  function vistaMes() {
    var primero = new Date(foco.getFullYear(), foco.getMonth(), 1);
    var inicio = lunesDe(primero);
    var diasMes = new Date(foco.getFullYear(), foco.getMonth() + 1, 0).getDate();
    var offset = (primero.getDay() + 6) % 7;
    var filas = Math.ceil((offset + diasMes) / 7), hoy = new Date();
    var h = '<div class="ca-dias-h">' + DIAS.map(function (d) { return '<div>' + d + '</div>'; }).join('') + '</div>';
    h += '<div class="ca-celdas" style="grid-template-rows:repeat(' + filas + ',minmax(0,1fr))">';
    for (var i = 0; i < filas * 7; i++) {
      var d = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i);
      var evs = porClave[clave(d)] || [], ver = evs.length <= maxChips ? evs : evs.slice(0, Math.max(0, maxChips - 1)), resto = evs.length - ver.length;
      h += '<div class="ca-celda' + (mismoDia(d, hoy) ? ' hoy' : '') + (d.getMonth() !== foco.getMonth() ? ' otro' : '') + '" data-dia="' + clave(d) + '">' +
        '<button type="button" class="ca-num" data-dia="' + clave(d) + '" aria-label="' + esc(d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })) + '">' + d.getDate() + '</button>' +
        '<div class="ca-chips">' + ver.map(chip).join('') + (resto > 0 ? '<button type="button" class="ca-mas" data-dia="' + clave(d) + '">+' + resto + (esMovil() ? '' : ' más') + '</button>' : '') + '</div></div>';
    }
    return h + '</div>';
  }

  function vistaSemana() {
    var inicio = lunesDe(foco), hoy = new Date(), h = '<div class="ca-semana">';
    for (var i = 0; i < 7; i++) {
      var d = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i), evs = porClave[clave(d)] || [];
      h += '<div class="ca-col' + (mismoDia(d, hoy) ? ' hoy' : '') + '"><div class="ca-col-h" data-dia="' + clave(d) + '"><small>' + DIAS[i] + '</small><b>' + d.getDate() + '</b></div><div class="ca-col-b">';
      h += evs.map(function (ev) {
        var idx = listaVista.push(ev) - 1, t = TIPOS[ev.type] || TIPOS.pending, hr = hora(ev);
        return '<button type="button" class="ca-ev" data-ev="' + idx + '" style="background:' + t.color + '"><span class="ca-tx">' + esc(ev.item.title) + '</span><small>' + esc((hr ? hr + ' · ' : '') + ev.naveName) + '</small></button>';
      }).join('');
      h += '</div></div>';
    }
    return h + '</div>';
  }

  function vistaAgenda() {
    var y = foco.getFullYear(), m = foco.getMonth(), dias = new Date(y, m + 1, 0).getDate(), hoy = new Date(), h = '<div class="ca-agenda">', hay = false;
    for (var n = 1; n <= dias; n++) {
      var d = new Date(y, m, n), evs = porClave[clave(d)] || [];
      if (!evs.length) continue;
      hay = true;
      h += '<div class="ca-ag-dia"><div class="ca-ag-fecha' + (mismoDia(d, hoy) ? ' hoy' : '') + '" data-dia="' + clave(d) + '"><b>' + n + '</b><small>' + DIAS[(d.getDay() + 6) % 7] + '</small></div><div class="ca-ag-evs">';
      h += evs.map(function (ev) {
        var idx = listaVista.push(ev) - 1, t = TIPOS[ev.type] || TIPOS.pending, hr = hora(ev);
        return '<button type="button" class="ca-ag-ev" data-ev="' + idx + '"><span class="ca-pt" style="background:' + t.color + '"></span><span><span class="t">' + esc(ev.item.title) + '</span><br><span class="s">' + esc(t.etiqueta + ' · ' + ev.naveName + (hr ? ' · ' + hr : '')) + '</span></span></button>';
      }).join('');
      h += '</div></div>';
    }
    if (!hay) h += '<div class="ca-vacio">No hay actividades en este mes con el filtro elegido.</div>';
    return h + '</div>';
  }

  function titulo() {
    if (vista === 'semana') {
      var a = lunesDe(foco), b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
      var f = function (d, conAnio) { return d.toLocaleDateString('es-MX', conAnio ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }); };
      return f(a, false) + ' – ' + f(b, true);
    }
    return mayus(foco.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }));
  }

  /* ---------- Dibujo ---------- */
  function dibujar(medir) {
    var raiz = document.getElementById('cal-act');
    if (!raiz) return;
    cargarEventos();
    listaVista = [];
    var cuerpo = document.getElementById('ca-body');
    cuerpo.innerHTML = vista === 'mes' ? vistaMes() : vista === 'semana' ? vistaSemana() : vistaAgenda();
    document.getElementById('ca-titulo').textContent = titulo();
    Array.prototype.forEach.call(raiz.querySelectorAll('[data-vista]'), function (b) { b.classList.toggle('on', b.getAttribute('data-vista') === vista); });
    Array.prototype.forEach.call(raiz.querySelectorAll('[data-filtro]'), function (b) { b.classList.toggle('on', b.getAttribute('data-filtro') === filtro); });
    if (vista === 'mes' && medir !== false) {
      // cuántos eventos caben en cada celda según el alto real disponible
      var celda = cuerpo.querySelector('.ca-celda');
      if (celda) {
        var alto = celda.clientHeight - 30, por = esMovil() ? 11 : 22;
        var nuevo = esMovil() ? Math.max(1, Math.floor((celda.clientWidth - 2) / por) * 2) : Math.max(1, Math.floor(alto / por));
        if (nuevo !== maxChips) { maxChips = nuevo; dibujar(false); }
      }
    }
  }

  function mover(sentido) {
    if (vista === 'semana') foco = new Date(foco.getFullYear(), foco.getMonth(), foco.getDate() + 7 * sentido);
    else foco = new Date(foco.getFullYear(), foco.getMonth() + sentido, 1);
    dibujar();
  }

  /* ---------- Detalle ---------- */
  function tarjeta(ev) {
    var t = TIPOS[ev.type] || TIPOS.pending, it = ev.item;
    var desc = typeof stripHTML === 'function' ? stripHTML(it.desc || '') : String(it.desc || '');
    var hr = hora(ev);
    return '<div class="ca-tarjeta"><span class="ca-tipo" style="background:' + t.color + '">' + t.etiqueta + '</span><h4>' + esc(it.title) + '</h4>' +
      '<div class="ca-meta"><span><i class="ti ti-building-factory"></i> ' + esc(ev.naveName) + '</span>' +
      '<span><i class="ti ti-calendar"></i> ' + t.verbo + ': ' + ev._d.toLocaleDateString('es-MX') + (hr ? ' · ' + hr : '') + '</span>' +
      (it.odt ? '<span><i class="ti ti-hash"></i> ODT: ' + esc(it.odt) + '</span>' : '') +
      '<span><i class="ti ti-category"></i> ' + esc(it.subType || it.type || '') + '</span></div>' +
      (desc ? '<div class="ca-desc">' + esc(desc) + '</div>' : '') +
      '<div class="ca-acciones"><button type="button" class="ca-primario" data-ir="' + esc(it.id) + '" data-pg="' + (it.isPG ? '1' : '0') + '"><i class="ti ti-external-link"></i> Ir al cambio completo</button></div></div>';
  }

  function velo() {
    var v = document.getElementById('ca-velo');
    if (v) return v;
    v = document.createElement('div');
    v.id = 'ca-velo'; v.className = 'ca-velo';
    v.addEventListener('click', function (e) {
      if (e.target === v) { cerrarDetalle(); return; }
      var cerrar = e.target.closest('[data-cerrar]'), ir = e.target.closest('[data-ir]');
      if (cerrar) cerrarDetalle();
      else if (ir) { var id = ir.getAttribute('data-ir'), pg = ir.getAttribute('data-pg') === '1'; irAlCambio(id, pg); }
    });
    document.body.appendChild(v);
    return v;
  }
  function abrirDetalle(html) {
    var v = velo();
    v.innerHTML = '<div class="ca-dialogo" role="dialog" aria-modal="true">' + html + '<div class="ca-acciones"><button type="button" class="ca-btn" data-cerrar="1">Cerrar</button></div></div>';
    v.classList.add('ca-open');
  }
  function cerrarDetalle() { var v = document.getElementById('ca-velo'); if (v) v.classList.remove('ca-open'); }
  function detalleAbierto() { var v = document.getElementById('ca-velo'); return !!(v && v.classList.contains('ca-open')); }

  function abrirEvento(ev) { abrirDetalle(tarjeta(ev)); }
  function abrirDia(k) {
    var evs = porClave[k] || [];
    var p = k.split('-'), d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    var cab = '<h3>' + esc(mayus(d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))) + '</h3>';
    if (!evs.length) { abrirDetalle(cab + '<div class="ca-vacio">Sin actividades este día.</div>'); return; }
    abrirDetalle(cab + '<div class="ca-meta">' + evs.length + (evs.length === 1 ? ' actividad' : ' actividades') + '</div>' + evs.map(tarjeta).join(''));
  }

  function irAlCambio(id, esPG) {
    cerrarDetalle();
    cerrar();
    if (typeof irAEventoCalendario === 'function') irAEventoCalendario(id, esPG);
  }

  /* ---------- Apertura / cierre ---------- */
  function construir() {
    if (document.getElementById('cal-act')) return;
    estilos();
    var r = document.createElement('div');
    r.id = 'cal-act';
    r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', 'Calendario de actividades');
    r.innerHTML =
      '<div class="ca-top">' +
        '<div class="ca-brand"><i class="ti ti-calendar-event"></i><span>Calendario de actividades</span></div>' +
        '<div class="ca-nav"><button type="button" class="ca-btn" id="ca-hoy">Hoy</button>' +
        '<button type="button" class="ca-icono" id="ca-prev" aria-label="Anterior" title="Anterior"><i class="ti ti-chevron-left"></i></button>' +
        '<button type="button" class="ca-icono" id="ca-next" aria-label="Siguiente" title="Siguiente"><i class="ti ti-chevron-right"></i></button></div>' +
        '<h2 class="ca-titulo" id="ca-titulo"></h2><div class="ca-spacer"></div>' +
        '<div class="ca-vistas" role="group" aria-label="Vista">' +
          '<button type="button" class="ca-pill" data-vista="mes">Mes</button>' +
          '<button type="button" class="ca-pill" data-vista="semana">Semana</button>' +
          '<button type="button" class="ca-pill" data-vista="agenda">Agenda</button>' +
        '</div>' +
        '<button type="button" class="ca-icono" id="ca-cerrar" aria-label="Cerrar calendario" title="Cerrar (Esc)"><i class="ti ti-x"></i></button>' +
      '</div>' +
      '<div class="ca-sub" role="group" aria-label="Filtrar actividades"><span class="ca-sub-t">Mostrar:</span>' +
        '<button type="button" class="ca-pill" data-filtro="all">Todos</button>' +
        '<button type="button" class="ca-pill" data-filtro="pending"><span class="ca-dot" style="background:var(--amber,#d97706)"></span>Pendientes</button>' +
        '<button type="button" class="ca-pill" data-filtro="done"><span class="ca-dot" style="background:var(--green,#16a34a)"></span>Terminados</button>' +
        '<button type="button" class="ca-pill" data-filtro="cancelled"><span class="ca-dot" style="background:var(--red,#dc2626)"></span>Cancelados</button>' +
      '</div><div class="ca-body" id="ca-body"></div>';
    document.body.appendChild(r);

    r.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest('#ca-cerrar')) { cerrar(); return; }
      if (t.closest('#ca-hoy')) { foco = new Date(); dibujar(); return; }
      if (t.closest('#ca-prev')) { mover(-1); return; }
      if (t.closest('#ca-next')) { mover(1); return; }
      var v = t.closest('[data-vista]');
      if (v) { vista = v.getAttribute('data-vista'); try { localStorage.setItem('rpi_cal_vista', vista); } catch (er) { /* nada */ } dibujar(); return; }
      var f = t.closest('[data-filtro]');
      if (f) { filtro = f.getAttribute('data-filtro'); dibujar(); return; }
      var ev = t.closest('[data-ev]');
      if (ev) { var e2 = listaVista[parseInt(ev.getAttribute('data-ev'), 10)]; if (e2) abrirEvento(e2); return; }
      var d = t.closest('[data-dia]');
      if (d) abrirDia(d.getAttribute('data-dia'));
    });
  }

  function alTeclado(e) {
    if (!abierto) return;
    if (e.key === 'Escape') { e.preventDefault(); if (detalleAbierto()) cerrarDetalle(); else cerrar(); return; }
    if (detalleAbierto()) return;
    var tag = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); mover(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); mover(1); }
    else if (e.key === 't' || e.key === 'T') { foco = new Date(); dibujar(); }
  }
  function alRedimensionar() {
    if (!abierto) return;
    clearTimeout(temporizador);
    temporizador = setTimeout(function () { maxChips = 0; dibujar(); }, 120);
  }

  function abrir() {
    construir();
    try { var g = localStorage.getItem('rpi_cal_vista'); if (g === 'mes' || g === 'semana' || g === 'agenda') vista = g; } catch (e) { /* nada */ }
    foco = new Date(); filtro = 'all'; maxChips = 3;
    var r = document.getElementById('cal-act');
    r.classList.add('ca-open');
    document.body.classList.add('ca-abierto');
    abierto = true;
    dibujar();
    var cerrarBtn = document.getElementById('ca-cerrar');
    if (cerrarBtn) cerrarBtn.focus();
  }
  function cerrar() {
    var r = document.getElementById('cal-act');
    if (r) r.classList.remove('ca-open');
    cerrarDetalle();
    document.body.classList.remove('ca-abierto');
    abierto = false;
  }

  document.addEventListener('keydown', alTeclado, true);
  window.addEventListener('resize', alRedimensionar);
  window.openCalendarioActividades = abrir;
  window.closeCalendarioActividades = cerrar;
})();
