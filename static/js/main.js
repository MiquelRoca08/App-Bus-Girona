/**
 * Punto de entrada. Enlaza los botones del HTML con sus funciones
 * y arranca la búsqueda al cargar la página.
 */

import { iniciarMapa, mostrarLineas, recentrarUbicacion } from "./mapa.js";
import { iniciarBuscador } from "./buscador.js";
import { activarHorariosDelDia } from "./render.js";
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

activarHorariosDelDia();


/* "Cerca de mí" / "Mapa de líneas": cambia la vista de la página
   (data-modo en <body>) y lo que se dibuja en el mapa. */
async function cambiarModo(modo) {

  const lineas = modo === "lineas";
  document.getElementById("modo-cerca").setAttribute("aria-pressed", String(!lineas));
  document.getElementById("modo-lineas").setAttribute("aria-pressed", String(lineas));
  document.body.dataset.modo = modo;
  document.getElementById("leyenda").hidden = !lineas;

  if (!(await mostrarLineas(lineas))) {
    alert("No se ha podido cargar el mapa de líneas. Comprueba la conexión y vuelve a intentarlo.");
    cambiarModo("cerca");
  }

}

alPulsar("modo-cerca", () => cambiarModo("cerca"));
alPulsar("modo-lineas", () => cambiarModo("lineas"));


window.addEventListener("load", () => {
  // Leaflet (defer) ya está cargado: el mapa existe aunque no haya GPS,
  // para poder buscar paradas o tocarlas igualmente.
  iniciarMapa();
  iniciarBuscador();

  // Mostrar versión en el footer y lanzar la búsqueda
  actualizarVersion();
  buscarAutobuses();

  // A partir de aquí, refrescar automáticamente cada minuto en punto
  // (segundo :00 del reloj del dispositivo), igual que la web de TMG.
  iniciarAutoActualizacion(buscarAutobuses);
});
