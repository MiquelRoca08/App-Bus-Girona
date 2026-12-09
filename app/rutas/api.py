"""Endpoints HTTP: búsqueda de la próxima parada y frontend."""

import os
import re
import logging
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse

from app.config import BASE_DIR, PDFS_DIR, VERSION
from app.gtfs.horarios import horario_del_dia, obtener_proximos_horarios
from app.gtfs.paradas import buscar_paradas_cercanas, lineas_mapa, lista_paradas, obtener_parada_por_id, todas_las_paradas
from app.gtfs.loader import cargar_gtfs
from app.tmg.cliente import obtener_horarios_tiempo_real

router = APIRouter()
logger = logging.getLogger(__name__)

# Un stop_id GTFS válido es alfanumérico (en la práctica, numérico). Se
# valida con una whitelist estricta para evitar cualquier intento de
# path traversal a través del parámetro de la URL.
_STOP_ID_VALIDO = re.compile(r"^[A-Za-z0-9_-]+$")


def _ruta_pdf_parada(stop_id: str) -> str:
    """Devuelve la ruta absoluta esperada para el PDF de una parada,
    o lanza HTTPException(400) si el stop_id no tiene un formato válido."""
    if not _STOP_ID_VALIDO.match(stop_id):
        raise HTTPException(status_code=400, detail="stop_id no válido")
    return os.path.join(PDFS_DIR, f"{stop_id}.pdf")


def _calcular_horarios_parada(stop_id: str) -> dict:
    """Calcula los próximos autobuses de una parada: intenta tiempo real
    TMG y, si no hay respuesta, cae a los horarios programados GTFS.
    Reutilizado tanto por /api/proxima-parada (varias paradas por
    coordenadas) como por /api/parada/{stop_id}/horarios (una parada
    concreta por stop_id, p. ej. al tocarla en el mapa)."""
    tiempo_real = obtener_horarios_tiempo_real(stop_id, limite=5)

    if tiempo_real:
        proximos_buses = tiempo_real
        fuente_horarios = "tmg_tiempo_real"
    else:
        proximos_buses = obtener_proximos_horarios(stop_id, limite=5)
        fuente_horarios = "gtfs"

    return {
        "proximos_autobuses": proximos_buses,
        "fuente_horarios": fuente_horarios,
        "tiempo_real_disponible": bool(tiempo_real),
    }


@router.get("/api/proxima-parada")
def proxima_parada(
    lat: float = Query(..., description="Latitud GPS del móvil"),
    lon: float = Query(..., description="Longitud GPS del móvil"),
    # Acotado al máximo del panel (RADIO_MAX en panel-config.js): un radio enorme recorre todas las paradas y consulta TMG para
    # cada una (antes, radio=1e8 tardaba 10 s por petición).
    radio: float = Query(100.0, gt=0, le=2000, description="Radio de búsqueda en metros"),
    max_paradas: int = Query(
        1, ge=1, le=20, description="Número máximo de paradas a devolver"
    ),
):
    logger.info(
        "/api/proxima-parada called: lat=%s lon=%s radio=%s max_paradas=%s",
        lat,
        lon,
        radio,
        max_paradas,
    )

    paradas_cercanas = buscar_paradas_cercanas(lat, lon, radio, max_paradas)

    if not paradas_cercanas:
        return {
            "encontrada": False,
            "mensaje": f"No hay paradas a menos de {radio}m",
            "paradas": [],
        }

    # En paralelo: en serie, 20 paradas con TMG lento eran 20 × 8 s.
    with ThreadPoolExecutor(max_workers=4) as executor:
        infos = executor.map(_calcular_horarios_parada, [p["stop_id"] for p in paradas_cercanas])
        resultado_paradas = [
            {"parada": parada, **info} for parada, info in zip(paradas_cercanas, infos)
        ]

    return {
        "encontrada": True,
        "paradas": resultado_paradas,
    }


@router.get("/api/parada/{stop_id}/horarios")
def parada_horarios(stop_id: str):
    """Horarios de una parada concreta por stop_id, sin depender de
    coordenadas/radio. Pensado para el mapa: al tocar cualquier parada
    visible (esté o no dentro del radio de búsqueda actual), se pueden
    consultar sus horarios bajo demanda."""
    if not _STOP_ID_VALIDO.match(stop_id):
        raise HTTPException(status_code=400, detail="stop_id no válido")

    parada = obtener_parada_por_id(stop_id)

    if parada is None:
        raise HTTPException(status_code=404, detail="Parada no encontrada")

    info_horarios = _calcular_horarios_parada(stop_id)

    return {
        "parada": parada,
        **info_horarios,
    }


@router.get("/api/parada/{stop_id}/horario-dia")
def parada_horario_dia(stop_id: str):
    """Todos los pasos previstos de hoy (GTFS) por la parada, por línea."""
    if not _STOP_ID_VALIDO.match(stop_id):
        raise HTTPException(status_code=400, detail="stop_id no válido")
    if obtener_parada_por_id(stop_id) is None:
        raise HTTPException(status_code=404, detail="Parada no encontrada")
    return {"stop_id": stop_id, "lineas": horario_del_dia(stop_id)}


@router.get("/api/paradas")
def paradas():
    """Todas las paradas con sus líneas: para el buscador y el mapa."""
    return lista_paradas()


@router.get("/api/lineas")
def lineas():
    """Líneas con color y trazados, para el mapa general de líneas."""
    return lineas_mapa()


@router.get("/api/parada/{stop_id}/tiene-pdf")
def parada_tiene_pdf(stop_id: str):
    """Indica si existe un PDF asociado a esta parada, sin descargarlo.
    Pensado para que el frontend decida si mostrar el botón/enlace."""
    ruta = _ruta_pdf_parada(stop_id)
    return {"stop_id": stop_id, "tiene_pdf": os.path.isfile(ruta)}


@router.get("/api/parada/{stop_id}/pdf")
def parada_pdf(stop_id: str):
    """Sirve el PDF de una parada concreta (pdfs/<stop_id>.pdf) para que
    se abra en el visor del navegador (Content-Disposition: inline) en
    lugar de forzar una descarga."""
    ruta = _ruta_pdf_parada(stop_id)

    if not os.path.isfile(ruta):
        raise HTTPException(status_code=404, detail="No hay PDF para esta parada")

    return FileResponse(
        ruta,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="parada-{stop_id}.pdf"'
        },
    )


@router.get("/")
def servir_frontend():
    return FileResponse(os.path.join(BASE_DIR, "index.html"))


@router.get("/api/about")
def about():
    """Devuelve información sencilla sobre la aplicación."""
    _, rutas = cargar_gtfs()

    return {
        "version": VERSION,
        "num_paradas": len(todas_las_paradas()),
        "num_rutas": len(rutas),
    }
