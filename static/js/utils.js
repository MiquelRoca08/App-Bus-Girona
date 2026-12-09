/**
 * Utilidades generales.
 */

export function escaparHTML(texto) {

  if (texto === null || texto === undefined) {
    return "";
  }

  const div = document.createElement("div");

  div.textContent = String(texto);

  return div.innerHTML;
}


const LINEAS_CON_COLOR = new Set(["L1", "L2", "L5", "L7", "L8", "L10", "L11", "L12"]);

/** Clase CSS con el color oficial de la línea (ver styles.css); la CSP
    no admite atributos style. Vacío si la línea no se conoce. */
export function claseLinea(linea) {
  const clave = "L" + String(linea || "").replace(/^L/i, "").trim();
  return LINEAS_CON_COLOR.has(clave) ? `l-${clave}` : "";
}

/** Pinta un mensaje de estado en `contenedor`. */
export function mostrarEstado(contenedor, mensaje, { error = false } = {}) {
  contenedor.innerHTML =
    `<p class="estado${error ? " error" : ""}">${escaparHTML(mensaje)}</p>`;
}

/**
 * Cerrar un <dialog closedby="any"> al tocar fuera, donde el navegador
 * aún no soporta closedby (Safari). Se mira la posición del puntero, no
 * event.target: el propio <dialog> es el target de su relleno. Se exige
 * pulsar y soltar fuera para que arrastrar al seleccionar texto no cierre.
 */
export function activarCierreFuera(dialog) {
  if ("closedBy" in HTMLDialogElement.prototype) return;
  const fuera = (e) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pulsadoFuera = false;
  dialog.addEventListener("pointerdown", (e) => { pulsadoFuera = fuera(e); });
  dialog.addEventListener("pointerup", (e) => { if (pulsadoFuera && fuera(e)) dialog.close(); });
}

let promesaParadas = null;

/** Todas las paradas con sus líneas (/api/paradas), pedidas una sola vez
    y compartidas por el mapa y el buscador. Si falla, se reintenta. */
export function cargarParadas() {
  promesaParadas ??= fetch("/api/paradas")
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .catch((err) => {
      promesaParadas = null;
      throw err;
    });
  return promesaParadas;
}

/** Texto para comparar sin mayúsculas, acentos, apóstrofos ni espacios dobles. */
export function normalizar(texto) {
  return String(texto)
    .normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .toLowerCase().replace(/['’·.]/g, " ").replace(/\s+/g, " ").trim();
}
