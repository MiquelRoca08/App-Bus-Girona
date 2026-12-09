/**
 * Panel de configuración (⚙️): abre y cierra el modal, valida los
 * inputs de radio y máximo de paradas, y guarda los cambios.
 */

import { obtenerConfig, guardarConfig } from "./config.js";

const RADIO_MIN = 10;
const RADIO_MAX = 2000;
const MAX_PARADAS_MIN = 1;
const MAX_PARADAS_MAX = 20;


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


export function abrirPanelConfig() {

  const modal =
    document.getElementById("modal-config");

  const inputRadio =
    document.getElementById("input-radio");

  const inputMaxParadas =
    document.getElementById("input-max-paradas");

  const config = obtenerConfig();

  inputRadio.value = config.radio;
  inputMaxParadas.value = config.maxParadas;

  modal.showModal();

}


export function cerrarPanelConfig() {

  const modal =
    document.getElementById("modal-config");

  modal.close();

}


export function guardarPanelConfig() {

  const inputRadio =
    document.getElementById("input-radio");

  const inputMaxParadas =
    document.getElementById("input-max-paradas");

  let radio = Number(inputRadio.value);
  let maxParadas = Number(inputMaxParadas.value);

  if (!Number.isFinite(radio)) {
    radio = RADIO_MIN;
  }

  if (!Number.isFinite(maxParadas)) {
    maxParadas = MAX_PARADAS_MIN;
  }

  radio = Math.min(
    Math.max(radio, RADIO_MIN),
    RADIO_MAX
  );

  maxParadas = Math.min(
    Math.max(Math.round(maxParadas), MAX_PARADAS_MIN),
    MAX_PARADAS_MAX
  );

  guardarConfig({ radio, maxParadas });

  cerrarPanelConfig();

  return { radio, maxParadas };

}
