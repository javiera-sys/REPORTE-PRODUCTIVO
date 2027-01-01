/* Permisos por usuario. Se guardan en cada cuenta como permisos:{clave:false}. Lo no marcado como false está permitido.
   Controla lo que la app muestra y deja hacer; no sustituye a un servidor. */
(function () {
  var P = [
    ['editar', 'Editar reportes', ['activarModoEdicion']],
    ['mueble', 'Crear muebles nuevos', ['openAddNave']],
    ['guardar', 'Guardar en GitHub', ['quickSaveGithub']],
    ['diseno', 'Procesos de diseño: ver', ['openProcesosDiseno']],
    ['disenoSubir', 'Procesos de diseño: subir y editar', ['addPdSubmodule', 'renamePdSubmodule', 'deletePdSubmodule', 'triggerPdImport', 'handlePdImport', 'triggerPdPdfUpload', 'handlePdPdfUpload', 'deletePdPdf', 'editPdCell', 'addPdRow', 'deletePdRow', 'addPdColumn', 'deletePdColumn', 'savePdChanges']],
    ['estadisticas', 'Estadísticas', ['openDashboard']],
    ['calendario', 'Calendario', ['openCalendarioActividades']],
    ['seguimiento', 'Seguimiento', ['openCalendarioSeguimiento']],
    ['excel', 'Excel', ['toggleExcelMenu']],
    ['pdf', 'Exportar PDF', []],
    ['importar', 'Importar datos', ['triggerImport']],
    ['descargar', 'Descargar repositorio y versión offline', ['downloadOfflineVersion', 'exportProjectZip']]
  ];
  function lista() { return typeof usuariosDB !== 'undefined' ? usuariosDB : []; }
  function cuenta() {
    var s = typeof currentUser !== 'undefined' && currentUser;
    return s ? lista().find(function (u) { return u.username.toLowerCase() === s.username.toLowerCase(); }) : null;
  }
  function puede(k) {
    var u = cuenta();
    if (!u || esAdminProtegido(u.username)) return true;   // sin sesión la app ya limita; la cuenta principal siempre puede
    return !(u.permisos && u.permisos[k] === false);
  }
  window.rpPuede = puede;
  function negar() { if (typeof showToast === 'function') showToast('Tu usuario no tiene permiso para esta función.', 'warning'); else alert('Tu usuario no tiene permiso para esta función.'); }
  function proteger(nombre, k) {
    var f = window[nombre];
    if (typeof f !== 'function') return;
    window[nombre] = function () { if (!puede(k)) { negar(); return; } return f.apply(this, arguments); };
  }
  P.forEach(function (p) { p[2].forEach(function (n) { proteger(n, p[0]); }); });
  var exportar = window.openExport;
  if (exportar) window.openExport = function (t) { if (!puede(t === 'pdf' ? 'pdf' : 'descargar')) return negar(); return exportar.apply(this, arguments); };

  function aplicar() {
    P.forEach(function (p) { document.body.classList.toggle('np-' + p[0], !puede(p[0])); });
    if (!puede('editar') && !document.body.classList.contains('is-locked') && typeof handleLockToggle === 'function') handleLockToggle();
  }
  var ui = window.actualizarUISesion;
  if (ui) window.actualizarUISesion = function () { var r = ui.apply(this, arguments); aplicar(); return r; };

  function editar(idx) {
    var u = lista()[idx];
    if (!u || !soyAdminPrincipal()) return;
    var c = document.createElement('div'); c.id = 'pm';
    c.innerHTML = '<div class="pm-caja"><strong></strong><div class="pm-lista">' + P.map(function (p) {
      return '<label><input type="checkbox" data-k="' + p[0] + '"> ' + p[1] + '</label>';
    }).join('') + '</div><div class="pm-pie"><button type="button" class="btn" data-a="no">Cancelar</button><button type="button" class="btn btn-green" data-a="si">Guardar permisos</button></div></div>';
    c.querySelector('strong').textContent = 'Permisos de ' + u.nombre;
    c.querySelectorAll('input').forEach(function (i) { i.checked = !(u.permisos && u.permisos[i.dataset.k] === false); });
    c.onchange = function (e) {   // subir y editar requiere poder ver
      var ver = c.querySelector('[data-k=diseno]'), subir = c.querySelector('[data-k=disenoSubir]');
      if (e.target === subir && subir.checked) ver.checked = true;
      if (e.target === ver && !ver.checked) subir.checked = false;
    };
    c.onclick = async function (e) {
      var a = e.target.getAttribute('data-a');
      if (!a) return;
      if (a === 'si') {
        var p = {};
        c.querySelectorAll('input').forEach(function (i) { if (!i.checked) p[i.dataset.k] = false; });
        u.permisos = p; usuariosDBChanged = true; aplicar();
        c.remove();
        if (typeof showToast === 'function') showToast('Permisos listos. Pulsa Guardar en GitHub para que apliquen en los demás dispositivos.', 'success');
      } else c.remove();
    };
    document.body.appendChild(c);
  }
  var pintar = window.renderAdminUsuarios;
  if (pintar) window.renderAdminUsuarios = function () {
    pintar.apply(this, arguments);
    document.querySelectorAll('#admin-usuarios-list > .access-chip').forEach(function (fila, i) {
      var u = lista()[i];
      if (!u || esAdminProtegido(u.username)) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-xs';
      b.innerHTML = '<i class="ti ti-shield-lock"></i> Permisos'; b.onclick = function () { editar(i); };
      fila.appendChild(b);
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aplicar); else aplicar();
})();
