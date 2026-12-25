/**
 * Modal flotante con los horarios de una parada, abierto al tocar
 * cualquier parada en el minimapa (esté o no dentro del radio de
 * búsqueda actual del usuario).
 *
 * Los horarios se piden bajo demanda a /api/parada/{stop_id}/horarios,
 * reutilizando el mismo marcado (generarHTMLParada) que ya usa el
 * listado principal de paradas.
 */

import { generarHTMLParada } from "./render.js";
import { mostrarEstado } from "./utils.js";

const modal = document.getElementById("modal-parada-mapa");
const contenido = document.getElementById("modal-parada-mapa-contenido");

let idPeticionActual = 0;

export async function abrirModalParadaMapa(stopId) {

  // Si se tocan varias paradas seguidas, solo se pinta la respuesta de la
  // última.
  const miPeticionId = ++idPeticionActual;

  mostrarEstado(contenido, "Cargando horarios…");

  if (!modal.open) modal.showModal();

  try {

    const respuesta = await fetch(`/api/parada/${encodeURIComponent(stopId)}/horarios`);
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const datos = await respuesta.json();

    if (miPeticionId === idPeticionActual) contenido.innerHTML = generarHTMLParada(datos, "h1");

  } catch (error) {

    console.warn(`No se pudieron cargar los horarios de la parada ${stopId}:`, error);

    if (miPeticionId === idPeticionActual) {
      mostrarEstado(contenido, "No se han podido cargar los horarios de esta parada. Vuelve a tocarla en el mapa.", { error: true });
    }

  }

}
