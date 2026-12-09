/**
 * Obtención de ubicación GPS y consulta al backend para buscar las
 * paradas cercanas y sus próximos autobuses.
 */

import { activarCierreFuera, mostrarEstado } from "./utils.js";
import { inicializarOActualizarMapa } from "./mapa.js";
import { mostrarResultados } from "./render.js";
import { obtenerConfig } from "./config.js";

const API_URL = "/api/proxima-parada";

const MENSAJES_GPS = {
  1: "No tienes activado el permiso de ubicación para esta web.",
  2: "El móvil no encuentra tu ubicación ahora mismo. Prueba en un sitio más abierto.",
  3: "El GPS ha tardado demasiado en responder. Pulsa Actualizar para intentarlo de nuevo.",
};


export function buscarAutobuses() {

  const contenedor = document.getElementById("contenido");
  const boton = document.getElementById("btn-actualizar");

  // Si ya hay horarios en pantalla (refresco automático o manual), se
  // dejan visibles mientras se actualizan en vez de vaciar la página.
  const hayResultados = contenedor.querySelector(".pal") !== null;

  const empezar = () => {
    boton.disabled = true;
    boton.textContent = "Actualizando…";
    if (!hayResultados) mostrarEstado(contenedor, "Buscando tu ubicación…");
  };

  const terminar = () => {
    boton.disabled = false;
    boton.textContent = "Actualizar";
  };

  if (!navigator.geolocation) {
    mostrarEstado(contenedor, "Este navegador no permite usar la ubicación.", { error: true });
    return;
  }

  empezar();

  // Si el permiso ya está denegado no tiene sentido pedir la posición:
  // se explica cómo activarlo.
  const permiso = navigator.permissions?.query
    ? navigator.permissions.query({ name: "geolocation" }).catch(() => null)
    : Promise.resolve(null);

  permiso.then((estado) => {

    if (estado?.state === "denied") {
      errorGps({ code: 1 });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      consultarParadas,
      errorGps,
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

  });


  async function consultarParadas(pos) {

    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;

    inicializarOActualizarMapa(lat, lon);

    if (!hayResultados) mostrarEstado(contenedor, "Buscando paradas cerca de ti…");

    try {

      const config = obtenerConfig();
      const url =
        `${API_URL}?lat=${encodeURIComponent(lat)}` +
        `&lon=${encodeURIComponent(lon)}` +
        `&radio=${encodeURIComponent(config.radio)}` +
        `&max_paradas=${encodeURIComponent(config.maxParadas)}`;

      const resp = await fetch(url);

      if (resp.status === 429) {
        throw new Error("Demasiadas consultas seguidas. Espera un minuto.");
      }

      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

      mostrarResultados(await resp.json(), lat, lon);

    } catch (err) {

      console.error("Error al consultar la API:", err);

      const mensaje = err.message.startsWith("Demasiadas")
        ? err.message
        : "No se han podido cargar los horarios. Comprueba la conexión y pulsa Actualizar.";

      mostrarEstado(contenedor, mensaje, { error: true });

    } finally {

      terminar();

    }

  }


  function errorGps(error) {

    console.error("Error de GPS:", error);

    mostrarEstado(
      contenedor,
      MENSAJES_GPS[error.code] || "No se ha podido obtener tu ubicación.",
      { error: true }
    );

    if (error.code === 1) mostrarModalActivarUbicacion();

    terminar();

  }

}


/* ========================================================
   Diálogo con instrucciones para activar la ubicación
   ======================================================== */

function mostrarModalActivarUbicacion() {

  if (document.getElementById("modal-activar-ubicacion")) return;

  const modal = document.createElement("dialog");
  modal.id = "modal-activar-ubicacion";
  modal.className = "modal";
  modal.setAttribute("closedby", "any");
  modal.setAttribute("aria-labelledby", "titulo-ubicacion");

  modal.innerHTML = `
    <div class="modal-contenido">
      <h1 id="titulo-ubicacion">Activa la ubicación</h1>
      <p>Para encontrar las paradas que tienes cerca, esta web necesita saber dónde estás.</p>
      <ul>
        <li>En el móvil: abre los ajustes del navegador, busca los permisos de esta web y permite la ubicación.</li>
        <li>En el ordenador: pulsa el candado junto a la dirección y permite la ubicación.</li>
      </ul>
      <p>Mientras tanto, puedes buscar una parada por nombre o tocarla en el mapa para ver sus horarios.</p>
      <form method="dialog" class="modal-botones">
        <button class="btn btn-secundario" value="cerrar">Cerrar</button>
        <button class="btn btn-principal" value="reintentar" autofocus>Volver a intentarlo</button>
      </form>
    </div>`;

  document.body.appendChild(modal);
  modal.addEventListener("close", () => {
    const reintentar = modal.returnValue === "reintentar";
    modal.remove();
    if (reintentar) buscarAutobuses();
  });
  activarCierreFuera(modal);

  modal.showModal();

}
