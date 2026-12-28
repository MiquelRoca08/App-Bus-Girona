/**
 * Renderizado de resultados: cada parada es una "señal" con la placa
 * azul (nombre), una fila por autobús y los enlaces a PDF y TMG.
 */

import { escaparHTML, claseLinea } from "./utils.js";
import { inicializarOActualizarMapa } from "./mapa.js";
import { registrarActualizacion } from "./ultima-actualizacion.js";
import { obtenerConfig } from "./config.js";

const PICTO_BUS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h12a3 3 0 0 1 3 3v11a2 2 0 0 1-1 1.7V20a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H7v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2.3A2 2 0 0 1 3 16V5a3 3 0 0 1 3-3Zm-1 4v5h14V6H5Zm2 8.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Zm10 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z"/></svg>`;


function generarHTMLAutobus(bus) {

  const linea = escaparHTML(bus.linea || "Bus");
  const destino = escaparHTML(bus.destino || "Destino sin indicar");
  const hora = escaparHTML(bus.hora || "--:--");
  const { minutos } = bus; // null si solo se sabe la hora

  let detalle;
  let cuando;
  let leido; // texto para lectores de pantalla

  if (minutos === null) {
    detalle = "Horario previsto";
    cuando = `<span class="cuando prevista">${hora}</span>`;
    leido = `a las ${hora}, horario previsto`;
  } else if (minutos <= 0) {
    detalle = `Llega a las ${hora}`;
    cuando = `<span class="cuando ahora">Ahora</span>`;
    leido = "llegando ahora";
  } else {
    detalle = `Llega a las ${hora}`;
    cuando = `<span class="cuando">${minutos}<small>min</small></span>`;
    leido = `en ${minutos} ${minutos === 1 ? "minuto" : "minutos"}, a las ${hora}`;
  }

  return `
    <li class="bus" aria-label="Línea ${linea} hacia ${destino}, ${leido}">
      <span class="linea ${claseLinea(bus.linea)}" aria-hidden="true">${linea}</span>
      <span class="destino" aria-hidden="true">${destino}<small>${detalle}</small></span>
      <span aria-hidden="true">${cuando}</span>
    </li>`;

}


/** `titulo`: "h2" en la lista; "h1" dentro del diálogo, donde es el título principal. */
export function generarHTMLParada(entradaParada, titulo = "h2") {

  const parada = entradaParada.parada;
  const id = escaparHTML(parada.stop_id);
  const autobuses = entradaParada.proximos_autobuses;

  const distancia = parada.distancia_m !== undefined
    ? `A ${escaparHTML(Math.round(parada.distancia_m))} m de ti, parada ${id}`
    : `Parada ${id}`;

  // TMG no ha dado tiempo real: las horas son las del horario y el bus
  // puede adelantarse o retrasarse. Se avisa bien visible, no solo en gris.
  const aviso = autobuses.length > 0 && !entradaParada.tiempo_real_disponible
    ? `
      <div class="aviso-previsto">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        <p><strong>Sin tiempo real.</strong> Son las horas del horario: el bus puede pasar antes o después.</p>
      </div>`
    : "";

  const lista = autobuses.length > 0
    ? `<ul class="buses">${autobuses.map(generarHTMLAutobus).join("")}</ul>`
    : `<p class="sin-buses">No hay autobuses previstos en las próximas horas.</p>`;

  const enlacePdf = entradaParada.tiene_pdf
    ? `<a class="link-pdf" href="/api/parada/${encodeURIComponent(parada.stop_id)}/pdf" target="_blank" rel="noopener">Horarios en PDF</a>`
    : "";

  return `
    <article class="pal">
      <div class="placa">
        <div class="picto">${PICTO_BUS}</div>
        <div>
          <${titulo}>${escaparHTML(parada.stop_name)}</${titulo}>
          <p>${distancia}</p>
        </div>
      </div>
      ${aviso}
      ${lista}
      <details class="horario-dia" data-parada="${id}">
        <summary>Horario de hoy</summary>
        <div class="horario-contenido"><p class="nota">Cargando horario…</p></div>
      </details>
      <div class="enlaces">
        ${enlacePdf}
        <a href="https://web2.girona.cat/appbus/cat/parada.php?codi=${encodeURIComponent(parada.stop_id)}" target="_blank" rel="noopener">Ver en TMG</a>
      </div>
    </article>`;

}


/* ---------- Horario de hoy (desplegable de cada parada) ---------- */

function generarHTMLHorario(lineas) {

  if (lineas.length === 0) {
    return `<p class="nota">Hoy no pasa ningún autobús por esta parada.</p>`;
  }

  const ahora = new Date().toTimeString().slice(0, 5);

  const grupos = lineas.map(({ linea, destino, horas }) => {
    // Las horas vienen en orden de paso; si una es menor que la anterior,
    // es de pasada la medianoche y aún no ha pasado.
    let trasMedianoche = false;
    let siguienteMarcada = false;
    const items = horas.map((hora, i) => {
      if (i > 0 && hora < horas[i - 1]) trasMedianoche = true;
      const pasada = !trasMedianoche && hora < ahora;
      let clase = pasada ? "pasada" : "";
      if (!pasada && !siguienteMarcada) {
        clase = "siguiente";
        siguienteMarcada = true;
      }
      return `<li${clase ? ` class="${clase}"` : ""}>${escaparHTML(hora)}</li>`;
    }).join("");

    return `
      <div class="grupo-horario">
        <p class="grupo-titulo"><span class="mini ${claseLinea(linea)}">${escaparHTML(linea)}</span> ${escaparHTML(destino || "Destino sin indicar")}</p>
        <ol class="horas">${items}</ol>
      </div>`;
  }).join("");

  return `${grupos}<p class="nota">Horario previsto para hoy. Los minutos de arriba son en tiempo real cuando TMG los da.</p>`;

}


async function cargarHorarioDelDia(details) {

  if (details.dataset.cargado) return;

  const contenido = details.querySelector(".horario-contenido");

  try {
    const resp = await fetch(`/api/parada/${encodeURIComponent(details.dataset.parada)}/horario-dia`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    contenido.innerHTML = generarHTMLHorario((await resp.json()).lineas);
    details.dataset.cargado = "1";
  } catch (err) {
    console.warn("No se pudo cargar el horario del día:", err);
    contenido.innerHTML = `<p class="nota error">No se ha podido cargar el horario. Ciérralo y vuelve a abrirlo para reintentar.</p>`;
  }

}


/** Carga el horario la primera vez que se abre cada desplegable, esté en
    la lista o en el diálogo del mapa. "toggle" no burbujea: captura. */
export function activarHorariosDelDia() {
  document.addEventListener("toggle", (ev) => {
    if (ev.target.matches?.("details.horario-dia") && ev.target.open) cargarHorarioDelDia(ev.target);
  }, { capture: true });
}


// Lo último que llegó bien, para seguir enseñándolo si se pierde la conexión.
let ultimas = null;
const MAX_MINUTOS_SIN_CONEXION = 20;


function pintarParadas(contenedor, paradas, aviso = "") {

  // El refresco de cada minuto no debe cerrar los horarios que estés mirando.
  const abiertos = new Set(
    [...contenedor.querySelectorAll("details.horario-dia[open]")].map((d) => d.dataset.parada)
  );

  contenedor.innerHTML = aviso + paradas.map((p) => generarHTMLParada(p)).join("");

  contenedor.querySelectorAll("details.horario-dia").forEach((d) => {
    if (abiertos.has(d.dataset.parada)) d.open = true;
  });

}


/**
 * Si la actualización falla, deja los últimos horarios con un aviso y les
 * descuenta el tiempo pasado. Devuelve false si no hay o son demasiado viejos.
 */
export function mantenerResultados(motivo) {

  if (!ultimas) return false;

  const pasados = Math.floor((Date.now() - ultimas.momento) / 60000);
  if (pasados > MAX_MINUTOS_SIN_CONEXION) return false;

  const paradas = ultimas.paradas.map((p) => ({
    ...p,
    proximos_autobuses: p.proximos_autobuses
      .map((b) => (b.minutos === null ? b : { ...b, minutos: b.minutos - pasados }))
      .filter((b) => b.minutos === null || b.minutos >= 0),
  }));

  const hora = new Date(ultimas.momento).toTimeString().slice(0, 5);

  pintarParadas(document.getElementById("contenido"), paradas, `
    <div class="aviso-previsto sin-conexion">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/></svg>
      <p><strong>${escaparHTML(motivo)}</strong> Son los datos de las ${hora}, con el tiempo descontado.</p>
    </div>`);

  return true;

}


export function mostrarResultados(data, lat, lon) {

  const contenedor = document.getElementById("contenido");

  ultimas = data.encontrada ? { paradas: data.paradas, momento: Date.now() } : null;

  if (!data.encontrada) {

    contenedor.innerHTML = `
      <div class="estado">
        <p>No hay ninguna parada a menos de ${escaparHTML(Math.round(obtenerConfig().radio))} m. Amplía la distancia de búsqueda.</p>
        <button type="button" class="btn btn-principal" id="btn-ampliar-radio">Cambiar distancia</button>
      </div>`;

    document.getElementById("btn-ampliar-radio")
      .addEventListener("click", () => document.getElementById("btn-abrir-config").click());

    inicializarOActualizarMapa(lat, lon);
    registrarActualizacion();
    return;

  }

  inicializarOActualizarMapa(lat, lon, data.paradas.map((p) => p.parada));

  pintarParadas(contenedor, data.paradas);

  registrarActualizacion();

}
