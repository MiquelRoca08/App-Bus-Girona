/**
 * Obtención de ubicación GPS y consulta al backend para buscar las
 * paradas cercanas y sus próximos autobuses.
 */

import { mostrarEstado } from "./utils.js";
import { inicializarOActualizarMapa } from "./mapa.js";
import { mantenerResultados, mostrarResultados } from "./render.js";
import { obtenerConfig } from "./config.js";

const API_URL = "/api/proxima-parada";

// Con TMG caído el servidor puede tardar unos 30 s en dar los horarios previstos.
const ESPERA_MS = 40000;

const MENSAJES_GPS = {
  2: "El móvil no encuentra tu ubicación ahora mismo. Prueba en un sitio más abierto.",
  3: "El GPS ha tardado demasiado en responder. Pulsa Actualizar para intentarlo de nuevo.",
};


export function buscarAutobuses() {

  const contenedor = document.getElementById("contenido");
  const boton = document.getElementById("btn-actualizar");

  // Si ya hay horarios o la ayuda del permiso en pantalla (refresco
  // automático o manual), se dejan visibles mientras se actualizan en vez de vaciar la página.
  const hayResultados = contenedor.querySelector(".pal, .sin-permiso") !== null;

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

    // En el refresco de cada minuto el mapa se queda como está hasta tener
    // las paradas: si no, las cercanas parpadean y la vista da un salto.
    if (!hayResultados) {
      inicializarOActualizarMapa(lat, lon);
      mostrarEstado(contenedor, "Buscando paradas cerca de ti…");
    }

    let motivo = "No se han podido actualizar los horarios.";
    let consejo = " Comprueba la conexión y pulsa Actualizar.";

    try {

      const config = obtenerConfig();
      const url =
        `${API_URL}?lat=${encodeURIComponent(lat)}` +
        `&lon=${encodeURIComponent(lon)}` +
        `&radio=${encodeURIComponent(config.radio)}` +
        `&max_paradas=${encodeURIComponent(config.maxParadas)}`;

      const resp = await fetch(url, { signal: AbortSignal.timeout(ESPERA_MS) });

      if (resp.status === 429) {
        motivo = "Demasiadas consultas seguidas. Espera un minuto.";
        consejo = "";
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

      mostrarResultados(await resp.json(), lat, lon);

    } catch (err) {

      console.error("Error al consultar la API:", err);

      if (!mantenerResultados(motivo)) {
        mostrarEstado(contenedor, motivo + consejo, { error: true });
      }

    } finally {

      terminar();

    }

  }


  function errorGps(error) {

    console.error("Error de GPS:", error);

    if (error.code === 1) {
      mostrarAyudaUbicacion(contenedor);
    } else {
      const motivo = MENSAJES_GPS[error.code] || "No se ha podido obtener tu ubicación.";
      if (!mantenerResultados(motivo)) mostrarEstado(contenedor, motivo, { error: true });
    }

    terminar();

  }

}


/* Permiso denegado: instrucciones dentro de la página, para no tapar el
   buscador ni el mapa, que funcionan sin ubicación. */
function mostrarAyudaUbicacion(contenedor) {

  // El refresco automático vuelve a pasar por aquí cada minuto.
  if (contenedor.querySelector(".sin-permiso")) return;

  contenedor.innerHTML = `
    <section class="estado sin-permiso">
      <h2>Activa la ubicación para ver las paradas cercanas</h2>
      <ul>
        <li>En el móvil: abre los ajustes del navegador, busca los permisos de esta web y permite la ubicación.</li>
        <li>En el ordenador: pulsa el candado junto a la dirección y permite la ubicación.</li>
      </ul>
      <p>Después, pulsa Actualizar. Mientras tanto, puedes buscar una parada por nombre o tocarla en el mapa para ver sus horarios.</p>
    </section>`;

}
