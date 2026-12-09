/**
 * Modal flotante con los horarios de una parada, abierto al tocar
 * cualquier parada en el minimapa (esté o no dentro del radio de
 * búsqueda actual del usuario).
 *
 * Los horarios se piden bajo demanda a /api/parada/{stop_id}/horarios,
 * reutilizando el mismo marcado (generarHTMLParada) que ya usa el
 * listado principal de paradas.
 */

import { generarHTMLParada, anadirEnlacePdfSiExiste } from "./render.js";
import { mostrarEstado } from "./utils.js";

let idPeticionActual = 0;

function elementoModal() {
  return document.getElementById("modal-parada-mapa");
}

function elementoContenido() {
  return document.getElementById("modal-parada-mapa-contenido");
}

export async function abrirModalParadaMapa(stopId) {

  const modal = elementoModal();
  const contenido = elementoContenido();

  if (!modal || !contenido) {
    return;
  }

  // Invalida cualquier petición anterior todavía en vuelo: si el
  // usuario toca varias paradas seguidas rápido, solo debe pintarse
  // la respuesta de la última que tocó.
  const miPeticionId = ++idPeticionActual;

  mostrarEstado(contenido, "Cargando horarios…");

  if (!modal.open) modal.showModal();

  try {

    const respuesta = await fetch(
      `/api/parada/${encodeURIComponent(stopId)}/horarios`
    );

    if (miPeticionId !== idPeticionActual) {
      // Llegó tarde: el usuario ya tocó otra parada, ignorar.
      return;
    }

    if (!respuesta.ok) {

      mostrarEstado(contenido, "No se han podido cargar los horarios de esta parada. Vuelve a tocarla en el mapa.", { error: true });

      return;

    }

    const datos = await respuesta.json();

    // generarHTMLParada espera la misma forma que las entradas de
    // data.paradas del listado principal: { parada, proximos_autobuses,
    // fuente_horarios, tiempo_real_disponible }. El endpoint por
    // stop_id ya devuelve exactamente esa forma.
    contenido.innerHTML = generarHTMLParada(datos, "h1");

    anadirEnlacePdfSiExiste(datos.parada.stop_id, contenido);

  } catch (error) {

    if (miPeticionId !== idPeticionActual) {
      return;
    }

    console.warn(
      `No se pudieron cargar los horarios de la parada ${stopId}:`,
      error
    );

    mostrarEstado(contenido, "No se han podido cargar los horarios de esta parada. Vuelve a tocarla en el mapa.", { error: true });

  }

}
