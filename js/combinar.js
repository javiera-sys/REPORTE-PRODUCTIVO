/* Antes de guardar, combina los datos de este equipo con los de GitHub para no borrar lo que otro guardó.
   base = lo que este equipo tenía al cargar o al último guardado; local = este equipo; remoto = GitHub. */
(function () {
  var choques = 0, pendiente = null;
  function igual(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    var k = Object.keys(a);
    return k.length === Object.keys(b).length && k.every(function (x) { return x in b && igual(a[x], b[x]); });
  }
  function clave(x) { return x && typeof x === 'object' ? String(x.id || x.codigo || x.code || JSON.stringify(x)) : typeof x + ':' + x; }
  function mapa(l) { var m = new Map(); (l || []).forEach(function (x) { m.set(clave(x), x); }); return m; }
  function esObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function unir(base, local, remoto, localManda) {
    if (igual(local, remoto)) return local;
    if (base !== undefined && igual(local, base)) return remoto;
    if (base !== undefined && igual(remoto, base)) return local;
    if (Array.isArray(local) && Array.isArray(remoto)) return lista(Array.isArray(base) ? base : null, local, remoto, localManda);
    if (esObj(local) && esObj(remoto)) {
      var mio = !(Number(new Date(remoto.modifiedAt || 0)) > Number(new Date(local.modifiedAt || 0))), sal = {}, b = esObj(base) ? base : null;
      Object.keys(Object.assign({}, remoto, local)).forEach(function (k) {
        var v;
        if (!(k in local)) v = b && k in b && igual(remoto[k], b[k]) ? undefined : remoto[k];
        else if (!(k in remoto)) v = b && k in b && igual(local[k], b[k]) ? undefined : local[k];
        else v = unir(b ? b[k] : undefined, local[k], remoto[k], mio);
        if (v !== undefined) sal[k] = v;
      });
      return sal;
    }
    choques++;
    return localManda === false ? remoto : local;
  }
  function lista(base, local, remoto, localManda) {
    var B = base ? mapa(base) : null, L = mapa(local), R = mapa(remoto), sal = [];
    local.forEach(function (x) {
      var k = clave(x), b = B ? B.get(k) : undefined;
      if (R.has(k)) sal.push(unir(b, x, R.get(k), localManda));
      else if (!B || b === undefined || !igual(x, b)) sal.push(x);   // nuevo aquí, o editado aquí
    });
    remoto.forEach(function (x, i) {
      var k = clave(x), b = B ? B.get(k) : undefined;
      if (L.has(k) || (b !== undefined && igual(x, b))) return;       // ya está, o se borró aquí
      var antes = i ? sal.findIndex(function (y) { return clave(y) === clave(remoto[i - 1]); }) : -1;
      sal.splice(antes + 1, 0, x);
    });
    return sal;
  }
  window.rpUnir = function (base, local, remoto) { choques = 0; var d = unir(base || undefined, local, remoto); d.accessPasswords = []; return { datos: d, choques: choques }; };

  async function preparar(repo, ref, ruta, headers) {
    var url = 'https://api.github.com/repos/' + repo + '/contents/' + ruta.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(ref);
    var r = await fetch(url, { headers: Object.assign({}, headers, { Accept: 'application/vnd.github.raw+json' }), cache: 'no-store' });
    var mio = JSON.parse(JSON.stringify(data));
    if (r.status === 404) return { datos: mio, mio: mio, choques: 0 };
    if (!r.ok) throw new Error('No se pudo leer GitHub antes de guardar (' + r.status + '). No se guardó nada para no borrar cambios.');
    var res = window.rpUnir(window.rpBase ? JSON.parse(window.rpBase) : null, mio, await r.json());
    res.mio = mio;
    return res;
  }
  function aplicar(p) {
    var final = window.rpUnir(p.mio, data, p.datos).datos;   // conserva lo editado mientras se subía
    Object.keys(data).forEach(function (k) { delete data[k]; });
    Object.assign(data, final);
    window.rpBase = JSON.stringify(p.datos);
    render();
    if (p.choques && typeof showToast === 'function') showToast(p.choques + ' dato(s) se editaron en dos equipos. Se conservó el más reciente; revísalos.', 'warning');
  }
  window.rpCombinar = async function (repo, ref, headers, entries) {
    pendiente = null;
    var e = entries.find(function (x) { return /(^|\/)data\/cambios\.json$/.test(x.path) && x.sha; });
    if (!e) return;
    pendiente = await preparar(repo, ref, e.path, headers);
    e.sha = await createBlob(repo, utf8ToBase64(JSON.stringify(pendiente.datos)), headers);
  };
  window.rpCombinado = function () { if (pendiente) aplicar(pendiente); pendiente = null; };
  window.rpFusionarRemoto = async function (repo, rama, ruta, headers) { var p = await preparar(repo, rama, ruta, headers); aplicar(p); return p.datos; };
})();
