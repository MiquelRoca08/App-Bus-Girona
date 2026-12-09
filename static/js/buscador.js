/**
 * Buscador de paradas por nombre o número. Filtra en el navegador la
 * lista de /api/paradas (unas 250); al elegir una, el mapa va a ella y
 * se abren sus horarios.
 */

import { cargarParadas, claseLinea, escaparHTML, normalizar } from "./utils.js";
import { enfocarParada } from "./mapa.js";
import { abrirModalParadaMapa } from "./modal-parada-mapa.js";

const MAX_RESULTADOS = 8;

let indice = null; // [{parada, texto}] con el nombre ya normalizado


export function buscarParadas(paradas, consulta) {

  const q = normalizar(consulta);
  if (!q) return [];

  const palabras = q.split(" ");
  const encontradas = paradas.filter(({ parada, texto }) =>
    parada.stop_id.startsWith(q) || palabras.every((p) => texto.includes(p))
  );

  // Primero las que empiezan por lo escrito (o coinciden en número).
  const empieza = ({ parada, texto }) => (parada.stop_id.startsWith(q) || texto.startsWith(q) ? 0 : 1);
  return encontradas
    .sort((a, b) => empieza(a) - empieza(b))
    .slice(0, MAX_RESULTADOS)
    .map(({ parada }) => parada);

}


export function iniciarBuscador() {

  const buscador = document.querySelector(".buscador");
  const input = document.getElementById("buscar");
  const lista = document.getElementById("resultados");
  const estado = document.getElementById("resultados-estado");
  let ultimas = [];

  const cerrar = () => { lista.hidden = true; };

  async function actualizar() {

    if (!input.value.trim()) {
      lista.hidden = true;
      estado.textContent = "";
      return;
    }

    try {
      indice ??= (await cargarParadas()).map((parada) => ({ parada, texto: normalizar(parada.stop_name) }));
    } catch {
      lista.innerHTML = `<li class="sin-resultados">No se ha podido cargar la lista de paradas. Comprueba la conexión.</li>`;
      lista.hidden = false;
      return;
    }

    ultimas = buscarParadas(indice, input.value);

    lista.innerHTML = ultimas.length
      ? ultimas.map((p, i) => `
          <li>
            <button type="button" class="resultado" data-i="${i}">
              <span class="resultado-nombre">${escaparHTML(p.stop_name)}<small>Parada ${escaparHTML(p.stop_id)}</small></span>
              <span class="resultado-lineas" aria-label="Líneas ${escaparHTML(p.lineas.join(", "))}">
                ${p.lineas.map((l) => `<span class="mini ${claseLinea(l)}" aria-hidden="true">${escaparHTML(l)}</span>`).join("")}
              </span>
            </button>
          </li>`).join("")
      : `<li class="sin-resultados">No hay ninguna parada con ese nombre o número.</li>`;

    lista.hidden = false;
    estado.textContent = ultimas.length
      ? `${ultimas.length} ${ultimas.length === 1 ? "parada encontrada" : "paradas encontradas"}`
      : "Ninguna parada encontrada";

  }

  function elegir(parada) {
    input.value = "";
    cerrar();
    estado.textContent = "";
    enfocarParada(parada);
    abrirModalParadaMapa(parada.stop_id);
  }

  input.addEventListener("input", actualizar);
  input.addEventListener("focus", () => { if (input.value.trim()) actualizar(); });

  // Pulsar un resultado no debe quitar el foco al campo: en Safari los
  // botones no reciben foco al tocarlos y "focusout" cerraría la lista
  // antes de que llegue el click.
  lista.addEventListener("pointerdown", (ev) => {
    if (ev.target.closest("button.resultado")) ev.preventDefault();
  });

  lista.addEventListener("click", (ev) => {
    const boton = ev.target.closest("button.resultado");
    if (boton) elegir(ultimas[Number(boton.dataset.i)]);
  });

  // Intro elige el primer resultado.
  document.getElementById("form-buscar").addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (ultimas.length && !lista.hidden) elegir(ultimas[0]);
  });

  // Esc cierra la lista; salir del buscador también.
  buscador.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !lista.hidden) {
      cerrar();
      input.focus();
    }
  });
  buscador.addEventListener("focusout", (ev) => {
    if (!buscador.contains(ev.relatedTarget)) cerrar();
  });

}
