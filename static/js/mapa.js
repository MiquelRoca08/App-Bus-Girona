/**
 * Mapa Leaflet. Siempre muestra todas las paradas (se pueden tocar para
 * ver sus horarios); en "Cerca de mí" resalta las paradas cercanas y tu
 * ubicación, y en "Mapa de líneas" dibuja el recorrido de cada línea.
 */

import { abrirModalParadaMapa } from "./modal-parada-mapa.js";
import { cargarParadas, claseLinea, escaparHTML } from "./utils.js";
import { anadirBrujula } from "./brujula.js";

const GIRONA = [41.9794, 2.8214];
const AZUL_SENAL = "#0D4A86";

let map = null;
let userMarker = null;
let cercanas = [];        // marcadores grandes de las paradas cercanas
let lastUserCoords = null;
let encuadreCerca = null; // lo que se ve en "Cerca de mí", para volver a ello
let modoLineas = false;
let capasLinea = null;    // Map linea -> L.layerGroup, cargado la primera vez
let todasLasParadas = []; // marcadores pequeños de todas las paradas

/* Con la ciudad entera a la vista, paradas grandes taparían los
   recorridos: el tamaño del punto depende del zoom. */
function ajustarTamanoParadas() {
  const z = map.getZoom();
  const estilo = z < 13.5 ? { radius: 3, weight: 1.5 } : z < 14.5 ? { radius: 5, weight: 2 } : { radius: 7, weight: 3 };
  todasLasParadas.forEach((m) => m.setStyle(estilo).setRadius(estilo.radius));
}


function abrirParada(parada) {
  abrirModalParadaMapa(parada.stop_id);
}


export function iniciarMapa() {

  // zoomSnap fraccionario: fitBounds encaja la red de líneas sin quedarse un nivel entero lejos.
  // rotate/touchRotate/shiftKeyRotate: leaflet-rotate (giro con dos dedos o
  // Mayús + arrastrar); su control propio se sustituye por anadirBrujula().
  map = L.map("map-card", {
    zoomControl: false, attributionControl: false, zoomSnap: 0.25,
    rotate: true, touchRotate: true, shiftKeyRotate: true, touchPitch: false, pitchDrag: false, rotateControl: false,
    // Margen de dibujo del 50 %: cubre la vista girada en cualquier ángulo, así
    // girar no obliga a redibujar paradas y líneas en cada fotograma.
    renderer: L.svg({ padding: 0.5 }),
  })
    .setView(GIRONA, 14);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(map);

  // Los recorridos van por debajo de los marcadores de parada (z 350 < 400).
  // Dentro del panel que gira (leaflet-rotate): fuera de él quedan tapados
  // por las teselas y no giran con el mapa.
  map.createPane("lineas", map.getPane("rotatePane") || map.getPane("mapPane")).style.zIndex = 350;
  map.on("zoomend", ajustarTamanoParadas);
  anadirBrujula(map);

  // Todas las paradas, pequeñas: cualquiera se puede tocar.
  cargarParadas().then((paradas) => {
    todasLasParadas = paradas.map((parada) =>
      L.circleMarker([parada.stop_lat, parada.stop_lon], {
        color: AZUL_SENAL, fillColor: "#ffffff", fillOpacity: 1,
      })
        .bindTooltip(parada.stop_name)
        .on("click", () => abrirParada(parada))
        .addTo(map)
    );
    ajustarTamanoParadas();
  }).catch((err) => console.warn("No se pudieron cargar las paradas del mapa:", err));

}


export function recentrarUbicacion() {

  if (map && lastUserCoords) {
    map.flyTo(lastUserCoords, 16, { animate: true, duration: 1.0 });
  } else {
    alert("Todavía no sabemos dónde estás. Espera a que el GPS responda.");
  }

}


/** Centra el mapa en una parada (al elegirla en el buscador). */
export function enfocarParada(parada) {
  map.flyTo([parada.stop_lat, parada.stop_lon], 17, { animate: true, duration: 0.8 });
}


export function inicializarOActualizarMapa(userLat, userLon, paradas = []) {

  lastUserCoords = [userLat, userLon];

  if (userMarker) {
    userMarker.setLatLng(lastUserCoords);
  } else {
    userMarker = L.circleMarker(lastUserCoords, {
      radius: 8, fillColor: "#2A2F35", color: "#ffffff", weight: 3, opacity: 1, fillOpacity: 1,
    }).addTo(map).bindPopup("Estás aquí");
  }

  cercanas.forEach((marker) => map.removeLayer(marker));

  // Las cercanas, grandes y en azul señal, como la placa de la parada.
  cercanas = paradas
    .filter((p) => p && Number.isFinite(Number(p.stop_lat)) && Number.isFinite(Number(p.stop_lon)))
    .map((parada) =>
      L.circleMarker([Number(parada.stop_lat), Number(parada.stop_lon)], {
        radius: 11, fillColor: AZUL_SENAL, fillOpacity: 1, color: "#ffffff", weight: 3,
      })
        .bindTooltip(parada.stop_name || `Parada ${parada.stop_id}`)
        .on("click", () => abrirParada(parada))
        .addTo(map)
    );

  encuadreCerca = cercanas.length > 0
    ? L.latLngBounds([lastUserCoords, ...cercanas.map((m) => m.getLatLng())])
    : null;

  // En el mapa de líneas no se mueve la vista con cada refresco.
  if (!modoLineas) volverACerca();

}


/* Leaflet descarta en silencio un cambio de vista pedido mientras aún
   anima el zoom anterior (p. ej. pasar a "Mapa de líneas" justo tras
   cargar o tras el refresco del minuto): se espera a que acabe.
   shortcut: usa el campo privado _animatingZoom de Leaflet 1.9; revisar si se actualiza Leaflet. */
function cuandoTermineElZoom(fn) {
  if (map._animatingZoom) map.once("zoomend", fn);
  else fn();
}


function volverACerca() {

  map.invalidateSize();

  cuandoTermineElZoom(() => {
    if (modoLineas) return; // se cambió a líneas mientras se esperaba
    if (encuadreCerca) {
      map.fitBounds(encuadreCerca, { padding: [30, 30] });
    } else {
      map.setView(lastUserCoords || GIRONA, lastUserCoords ? 16 : 14);
    }
  });

}


/* ---------- Mapa de líneas ---------- */

async function cargarLineas() {

  if (capasLinea) return capasLinea;

  const resp = await fetch("/api/lineas");
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

  capasLinea = new Map();
  for (const linea of await resp.json()) {
    const capa = L.layerGroup(
      linea.trazados.map((trazado) =>
        L.polyline(trazado, { pane: "lineas", color: linea.color, weight: 5, opacity: 0.85, interactive: false })
      )
    );
    capasLinea.set(linea.linea, { capa, nombre: linea.nombre });
  }

  pintarLeyenda();
  return capasLinea;

}


function pintarLeyenda() {

  const leyenda = document.getElementById("leyenda");

  leyenda.innerHTML = [...capasLinea].map(([linea, { nombre }]) => `
    <button type="button" class="chip ${claseLinea(linea)}" aria-pressed="true" data-linea="${escaparHTML(linea)}" title="${escaparHTML(nombre)}">
      ${escaparHTML(linea)}
    </button>`).join("");

  leyenda.addEventListener("click", (ev) => {
    const boton = ev.target.closest("button[data-linea]");
    if (!boton) return;
    const visible = boton.getAttribute("aria-pressed") !== "true";
    boton.setAttribute("aria-pressed", String(visible));
    const { capa } = capasLinea.get(boton.dataset.linea);
    if (visible) capa.addTo(map); else map.removeLayer(capa);
  });

}


/** Activa o desactiva el mapa de líneas. Devuelve false si no se pudo cargar. */
export async function mostrarLineas(activar) {

  modoLineas = activar;

  if (!activar) {
    capasLinea?.forEach(({ capa }) => map.removeLayer(capa));
    volverACerca();
    return true;
  }

  try {
    await cargarLineas();
  } catch (err) {
    console.error("No se pudieron cargar las líneas:", err);
    return false;
  }

  if (!modoLineas) return true; // se volvió a "Cerca de mí" mientras cargaba

  const visibles = document.querySelectorAll('#leyenda button[aria-pressed="true"]');
  const limites = L.latLngBounds([]);
  for (const boton of visibles) {
    const { capa } = capasLinea.get(boton.dataset.linea);
    capa.addTo(map);
    capa.eachLayer((l) => limites.extend(l.getBounds()));
  }

  map.invalidateSize();
  if (limites.isValid()) {
    cuandoTermineElZoom(() => {
      if (modoLineas) map.fitBounds(limites, { padding: [16, 16] });
    });
  }
  return true;

}
