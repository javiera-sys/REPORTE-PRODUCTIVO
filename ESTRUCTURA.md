# Cómo está organizada la app
- index.html: pantalla y orden de carga de los archivos.
- js/app.js: registro, edición, guardado en GitHub y exportaciones.
- js/usuarios.js: cuentas y sesión. js/combinar.js: une cambios antes de guardar. js/pin-token.js: cifra el token.
- js/estadisticas*.js, analisis-avanzado.js, tiempos.js, exportar-estadisticas.js: apartado de Estadísticas.
- js/diseno-*.js, iconos.js y css/: apariencia.
- data/: registros e imágenes. No editar a mano.

Al agregar un archivo js o css, añádelo también a APP_SHELL_URLS en firebase-messaging-sw.js.
