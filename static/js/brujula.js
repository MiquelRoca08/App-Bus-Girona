/**
 * Orientación del mapa: botón de brújula (la aguja siempre señala el
 * norte) y giro según hacia dónde mira el móvil.
 *
 * Tocar el botón: si el mapa está girado, vuelve al norte; si mira al
 * norte, empieza a girar con el móvil; si ya gira con el móvil, para y
 * vuelve al norte. Girar a mano (dos dedos, o Mayús + arrastrar en el
 * ordenador) lo da leaflet-rotate.
 */

const ESPERA_SENSOR_MS = 2000;

let map = null;
let boton = null;
let aguja = null;
let siguiendo = false;
let evento = null;        // "deviceorientationabsolute" o "deviceorientation"
let rumboPendiente = null;
let hayDatos = false;
let temporizador = null;


/** Grados del norte hacia los que apunta la parte de arriba de la pantalla, o null. */
function rumboDelMovil(e) {
  let rumbo;
  if (typeof e.webkitCompassHeading === "number") {
    rumbo = e.webkitCompassHeading;                 // iOS: ya es rumbo, sentido horario
  } else if (e.absolute && typeof e.alpha === "number") {
    rumbo = 360 - e.alpha;                          // alpha crece en sentido antihorario
  } else {
    return null;                                    // sin referencia al norte: no sirve
  }
  const giroPantalla = screen.orientation?.angle ?? window.orientation ?? 0;
  return (rumbo + giroPantalla + 360) % 360;
}


function alOrientar(e) {
  const rumbo = rumboDelMovil(e);
  if (rumbo === null) return;
  hayDatos = true;
  // Un cambio de vista por fotograma como mucho.
  if (rumboPendiente === null) {
    requestAnimationFrame(() => {
      // Para que arriba quede el rumbo del móvil, el mapa gira lo mismo al revés.
      if (siguiendo && Math.abs(((360 - rumboPendiente) - map.getBearing() + 540) % 360 - 180) >= 1) {
        map.setBearing(360 - rumboPendiente);
      }
      rumboPendiente = null;
    });
  }
  rumboPendiente = rumbo;
}


function pintar() {
  const bearing = map.getBearing();
  aguja.style.transform = `rotate(${bearing}deg)`;
  const girado = Math.abs(((bearing + 180) % 360) - 180) >= 1;
  const texto = siguiendo
    ? "Dejar de girar con el móvil y orientar al norte"
    : girado ? "Orientar el mapa al norte" : "Girar el mapa según hacia dónde mira el móvil";
  boton.setAttribute("aria-label", texto);
  boton.title = texto;
  boton.setAttribute("aria-pressed", String(siguiendo));
}


function dejarDeSeguir() {
  siguiendo = false;
  clearTimeout(temporizador);
  if (evento) window.removeEventListener(evento, alOrientar);
  map.touchRotate.enable();
  map.setBearing(0, { animate: true });
  pintar();
}


async function empezarASeguir() {

  // iOS 13+: el permiso solo se puede pedir al tocar un botón.
  if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
    try {
      if (await DeviceOrientationEvent.requestPermission() !== "granted") {
        alert("Sin permiso para usar la brújula del móvil, el mapa no puede girar contigo. Puedes darlo en los ajustes de Safari para esta web.");
        return;
      }
    } catch {
      alert("No se ha podido pedir permiso para usar la brújula del móvil.");
      return;
    }
  }

  if (!("DeviceOrientationEvent" in window)) {
    alert("Este navegador no da la orientación del móvil.");
    return;
  }

  evento = "ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation";
  siguiendo = true;
  hayDatos = false;
  map.touchRotate.disable(); // el giro a mano pelearía con la brújula
  window.addEventListener(evento, alOrientar);
  pintar();

  // Ordenadores y móviles sin brújula: el evento no llega o llega vacío.
  temporizador = setTimeout(() => {
    if (siguiendo && !hayDatos) {
      dejarDeSeguir();
      alert("Este dispositivo no tiene brújula o el navegador no la comparte, así que el mapa no puede girar contigo.");
    }
  }, ESPERA_SENSOR_MS);

}


export function anadirBrujula(mapa) {

  map = mapa;

  const Control = L.Control.extend({
    options: { position: "topright" },
    onAdd() {
      boton = L.DomUtil.create("button", "brujula");
      boton.type = "button";
      boton.innerHTML = `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <g class="aguja"><path class="norte" d="M12 3l3.2 9H8.8z"/><path class="sur" d="M12 21l-3.2-9h6.4z"/></g>
        </svg>`;
      aguja = boton.querySelector(".aguja");
      L.DomEvent.disableClickPropagation(boton);
      L.DomEvent.on(boton, "click", () => {
        if (siguiendo) dejarDeSeguir();
        else if (Math.abs(((map.getBearing() + 180) % 360) - 180) >= 1) map.setBearing(0, { animate: true });
        else empezarASeguir();
      });
      return boton;
    },
  });

  new Control().addTo(map);
  map.on("rotate", pintar);
  pintar();

}
