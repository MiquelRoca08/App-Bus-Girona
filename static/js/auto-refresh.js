/**
 * Llama a `callback` cada minuto en punto (segundo :00 del reloj del
 * dispositivo), igual que la web oficial de TMG. Cada disparo programa el
 * siguiente, así no se desfasa aunque el navegador frene los temporizadores.
 */
export function iniciarAutoActualizacion(callback) {
  // +50 ms: si el temporizador salta un pelo antes, no se dispara dos veces.
  setTimeout(() => {
    iniciarAutoActualizacion(callback);
    callback();
  }, 60050 - (Date.now() % 60000));
}
