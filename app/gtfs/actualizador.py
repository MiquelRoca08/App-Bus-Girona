"""Actualización automática del GTFS: cada GTFS_INTERVALO_H horas descarga
el feed de GTFS_URL y, si es válido y distinto del actual, lo activa.
Ante cualquier fallo se sigue con el feed que ya estaba en uso."""

import hashlib
import io
import threading
import zipfile
from datetime import datetime, timedelta

import requests

from app.config import GTFS_INTERVALO_H, GTFS_URL, TZ_MADRID, logger
from app.gtfs import loader

TAMANO_MAX = 50 * 1024 * 1024  # el feed de TMG ronda 0,5 MB

_huella_actual = None


def _servicio_proxima_semana(d):
    hoy = datetime.now(TZ_MADRID).date()
    return any(loader.servicios_activos(hoy + timedelta(days=i), d) for i in range(7))


def aplicar_zip(contenido: bytes) -> bool:
    """Valida un zip GTFS y lo activa. True si se ha cambiado el feed."""
    global _huella_actual

    huella = hashlib.sha256(contenido).hexdigest()
    if huella == _huella_actual:
        return False

    with zipfile.ZipFile(io.BytesIO(contenido)) as z:
        faltan = [n for n in loader.OBLIGATORIOS if n not in z.namelist()]
        if faltan:
            raise ValueError(f"GTFS sin {', '.join(faltan)}")
        nuevos = loader.construir(loader.abrir_zip(z))

    # Un feed caducado no sustituye a uno que aún tiene servicio.
    if not _servicio_proxima_semana(nuevos) and _servicio_proxima_semana(loader.datos()):
        raise ValueError("el GTFS descargado no tiene servicio en los próximos 7 días")

    loader.activar(nuevos)
    _huella_actual = huella
    return True


def actualizar():
    try:
        r = requests.get(GTFS_URL, timeout=60, stream=True)
        r.raise_for_status()
        contenido = r.raw.read(TAMANO_MAX + 1, decode_content=True)
        if len(contenido) > TAMANO_MAX:
            raise ValueError("GTFS demasiado grande")
        if aplicar_zip(contenido):
            logger.warning("GTFS actualizado desde %s", GTFS_URL)
    except Exception as exc:  # nunca tumbar la app por esto
        logger.warning("No se pudo actualizar el GTFS (%s): se sigue con el actual", exc)

    if not _servicio_proxima_semana(loader.datos()):
        logger.warning("El GTFS en uso no tiene servicio en los próximos 7 días: horarios programados vacíos")


def arrancar():
    """Hilo en segundo plano: actualiza ya y luego cada GTFS_INTERVALO_H h."""
    if not GTFS_URL:
        return

    parar = threading.Event()

    def bucle():
        while True:
            actualizar()
            if parar.wait(GTFS_INTERVALO_H * 3600):
                return

    threading.Thread(target=bucle, name="gtfs-actualizador", daemon=True).start()
    return parar
