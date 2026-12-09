import { escaparHTML } from "./utils.js";

export async function abrirAbout() {
  const modal = document.getElementById("modal-about");
  const content = document.getElementById("about-content");
  const versionEl = document.getElementById("app-version");

  if (!modal.open) modal.showModal();

  try {
    const resp = await fetch("/api/about");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();

    versionEl.textContent = `Versión ${data.version}`;

    content.innerHTML = `
      <p>Consulta cuánto falta para el próximo bus urbano de Girona en las paradas que tienes cerca. Usa el tiempo real de TMG y, si no está disponible, los horarios previstos.</p>
      <p>Versión ${escaparHTML(data.version)}, con ${escaparHTML(String(data.num_paradas))} paradas y ${escaparHTML(String(data.num_rutas))} líneas.</p>
      <p>Proyecto no oficial, sin ánimo de lucro, no afiliado a TMG ni al Ajuntament de Girona. Datos GTFS: Powered by MITRAMS (nap.transportes.gob.es), datos originales de Transports Municipals del Gironès.</p>
      <p><a href="https://github.com/MiquelRoca08/App-Bus-Girona" target="_blank" rel="noopener">Código en GitHub</a></p>
      `;
  } catch (err) {
    versionEl.textContent = `Versión —`;
    content.innerHTML = `<p class="error">No se ha podido cargar la información. Comprueba la conexión.</p>`;
    console.error("Error fetching /api/about:", err);
  }
}

export async function actualizarVersion() {
  const versionEl = document.getElementById("app-version");
  if (!versionEl) return;

  try {
    const resp = await fetch("/api/about");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    versionEl.textContent = `Versión ${data.version}`;
  } catch (err) {
    console.debug("No se pudo cargar la versión:", err);
  }
}
