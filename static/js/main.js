/**
 * Punto de entrada. Enlaza los botones del HTML con sus funciones
 * y arranca la búsqueda al cargar la página.
 */

import { recentrarUbicacion } from "./mapa.js";
import { buscarAutobuses } from "./ubicacion.js";
import { abrirPanelConfig, guardarPanelConfig } from "./panel-config.js";
import { abrirAbout, actualizarVersion } from "./about.js";
import { iniciarAutoActualizacion } from "./auto-refresh.js";
import { activarCierreFuera } from "./utils.js";

// Nota: el chequeo de versión y el auto-reset ante una versión nueva del
// servidor viven en un <script> al principio de <head> en index.html.

const alPulsar = (id, fn) =>
  document.getElementById(id).addEventListener("click", fn);

alPulsar("btn-recentrar", recentrarUbicacion);
alPulsar("btn-actualizar", buscarAutobuses);
alPulsar("btn-abrir-config", abrirPanelConfig);
alPulsar("btn-abrir-about", abrirAbout);

// Los botones "Cerrar" son <form method="dialog">: los cierra el navegador.
document.querySelectorAll('dialog[closedby="any"]').forEach(activarCierreFuera);

// "Cancelar" es type="button": si fuera submit, Intro en un campo lo
// usaría como botón por defecto (es el primero) y cerraría sin guardar.
alPulsar("btn-cancelar-config", () => document.getElementById("modal-config").close());

// "Guardar y buscar" o Intro en un campo.
document.getElementById("form-config").addEventListener("submit", (ev) => {
  ev.preventDefault();
  guardarPanelConfig();
  buscarAutobuses();
});

window.addEventListener("load", () => {
  // Mostrar versión en el footer y lanzar la búsqueda
  actualizarVersion();
  buscarAutobuses();

  // A partir de aquí, refrescar automáticamente cada minuto en punto
  // (segundo :00 del reloj del dispositivo), igual que la web de TMG.
  iniciarAutoActualizacion(buscarAutobuses);
});
