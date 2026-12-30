/* Un solo apartado de Estadísticas con pestañas. Reutiliza las tres ventanas existentes sin cambiarlas. */
(function () {
  function iniciar() {
    var modal = document.getElementById('modal-dashboard');
    if (!modal || document.getElementById('est-tabs')) return;
    var barra = document.createElement('nav');
    barra.id = 'est-tabs'; barra.hidden = true; barra.setAttribute('aria-label', 'Secciones de estadísticas');
    var tabs = [['gen', 'General'], ['ep', 'Procesos'], ['bi', 'Análisis'], ['tiempos', 'Tiempos']];
    function actual() {
      return document.getElementById('tiempos') ? 'tiempos' : document.getElementById('bi') ? 'bi' : document.getElementById('ep') ? 'ep' : modal.classList.contains('open') ? 'gen' : '';
    }
    function ir(destino) {
      var de = actual();
      if (de === destino) return;
      if (de === 'gen') window.closeModal('modal-dashboard');
      else if (de === 'tiempos') document.querySelector('#tiempos [data-cerrar]').click();
      else if (de) document.querySelector(de === 'bi' ? '#bi [data-cerrar]' : '#ep .ep-top button').click();
      if (destino === 'gen') window.openDashboard();
      else document.getElementById(destino + '-boton').click();
    }
    tabs.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = t[1]; b.setAttribute('data-tab', t[0]);
      b.onclick = function (e) { e.stopPropagation(); ir(t[0]); };
      barra.appendChild(b);
    });
    document.body.appendChild(barra);
    function marcar() {
      var a = actual();
      barra.hidden = !a;
      document.body.classList.toggle('est-abierto', !!a);
      Array.prototype.forEach.call(barra.children, function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === a); });
    }
    var o = new MutationObserver(marcar);
    o.observe(document.body, { childList: true });
    o.observe(modal, { attributes: true, attributeFilter: ['class'] });
    marcar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
