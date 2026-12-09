/**
 * Gestión del minimapa Leaflet: inicialización, marcador de usuario,
 * marcador de parada, y recentrado.
 */

import { abrirModalParadaMapa } from "./modal-parada-mapa.js";

let map = null;
let userMarker = null;
let stopMarkers = [];
let lastUserCoords = null;


export function recentrarUbicacion() {

  if (map && lastUserCoords) {

    map.flyTo(
      lastUserCoords,
      16,
      {
        animate: true,
        duration: 1.0
      }
    );

  } else {

    alert("Todavía no sabemos dónde estás. Espera a que el GPS responda.");

  }
}



export function inicializarOActualizarMapa(
  userLat,
  userLon,
  paradas = []
) {

  lastUserCoords = [
    userLat,
    userLon
  ];


  /* Crear mapa si todavía no existe */

  if (!map) {

    map = L.map("map-card", {

      zoomControl: false,

      attributionControl: false

    }).setView(
      lastUserCoords,
      16
    );


    L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19
      }
    ).addTo(map);

  }


  /* ========================================================
     MARCADOR DEL USUARIO
     ======================================================== */

  if (userMarker) {

    userMarker.setLatLng(
      lastUserCoords
    );

  } else {

    userMarker = L.circleMarker(
      lastUserCoords,
      {
        radius: 8,

        fillColor: "#2A2F35",

        color: "#ffffff",

        weight: 3,

        opacity: 1,

        fillOpacity: 1
      }
    )
    .addTo(map)
    .bindPopup("Estás aquí");

  }


  /* ========================================================
     MARCADORES DE LAS PARADAS
     ======================================================== */

  /* Limpiar marcadores de paradas anteriores */

  stopMarkers.forEach((marker) => {
    map.removeLayer(marker);
  });

  stopMarkers = [];


  const paradasValidas = paradas.filter((parada) =>
    parada &&
    parada.stop_lat !== null &&
    parada.stop_lat !== undefined &&
    parada.stop_lon !== null &&
    parada.stop_lon !== undefined &&
    !Number.isNaN(Number(parada.stop_lat)) &&
    !Number.isNaN(Number(parada.stop_lon))
  );


  if (paradasValidas.length > 0) {

    const puntosEncuadre = [
      lastUserCoords
    ];


    paradasValidas.forEach((parada) => {

      const stopCoords = [
        Number(parada.stop_lat),
        Number(parada.stop_lon)
      ];

      // Círculo azul señal, como la placa de la parada; radio grande
      // para que sea fácil de tocar con el dedo.
      const marker = L.circleMarker(stopCoords, {
        radius: 11,
        fillColor: "#0D4A86",
        fillOpacity: 1,
        color: "#ffffff",
        weight: 3,
      })
      .bindTooltip(parada.stop_name || `Parada ${parada.stop_id}`)
      .addTo(map)
      .on("click", () => {
        abrirModalParadaMapa(parada.stop_id);
      });

      stopMarkers.push(marker);

      puntosEncuadre.push(stopCoords);

    });


    /* Encuadrar usuario y todas las paradas */

    const bounds = L.latLngBounds(
      puntosEncuadre
    );


    map.fitBounds(
      bounds,
      {
        padding: [30, 30]
      }
    );

  } else {

    map.setView(
      lastUserCoords,
      16
    );

  }


  /* Leaflet necesita recalcular el tamaño */

  setTimeout(
    () => map.invalidateSize(),
    100
  );

}
