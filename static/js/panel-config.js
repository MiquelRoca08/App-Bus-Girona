/**
 * Panel de configuración (⚙️): abre el modal, marca los campos no
 * válidos y guarda los cambios.
 */

import { obtenerConfig, guardarConfig } from "./config.js";

// Enlaza el mensaje de error con el campo solo mientras es inválido, para
// que el lector de pantalla no lo lea antes de tiempo.
for (const input of document.querySelectorAll("#form-config input[data-error]")) {
  const ayuda = input.getAttribute("aria-describedby");
  const marcar = () => {
    const invalido = input.matches(":user-invalid");
    input.setAttribute("aria-invalid", String(invalido));
    input.setAttribute("aria-describedby", invalido ? `${ayuda} ${input.dataset.error}` : ayuda);
  };
  input.addEventListener("input", marcar);
  input.addEventListener("blur", marcar);
}


const modal = document.getElementById("modal-config");
const inputRadio = document.getElementById("input-radio");
const inputMaxParadas = document.getElementById("input-max-paradas");

export function abrirPanelConfig() {
  const config = obtenerConfig();
  inputRadio.value = config.radio;
  inputMaxParadas.value = config.maxParadas;
  modal.showModal();
}

/** Los límites los comprueba el formulario (min, max y step en index.html). */
export function guardarPanelConfig() {
  guardarConfig({ radio: Number(inputRadio.value), maxParadas: Number(inputMaxParadas.value) });
  modal.close();
}
