"""Cliente HTTP contra AppBus/TMG: consulta por línea+dirección y
combina los resultados de todas las líneas de una parada."""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import requests

from app.config import TMG_REALTIME_URL, TMG_TIMEOUT, TZ_MADRID, logger
from app.gtfs.paradas import obtener_destino_por_direccion, obtener_lineas_de_parada
from app.tmg.parser import _parsear_contingut_tmg


TMG_SESSION = requests.Session()
TMG_SESSION.headers.update({
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "Referer": "https://web2.girona.cat/appbus/cat/app_index.php",
    "User-Agent": "Mozilla/5.0 (compatible; Girona-Bus-Tracker/1.0)",
    "X-Requested-With": "XMLHttpRequest",
})


def _consultar_tmg(linea, stop_id, direccion):
    """Consulta una dirección de una línea en AppBus."""
    params = {
        "linia": str(linea),
        "dir": direccion,
        "codi": str(stop_id),
        "_": int(datetime.now(TZ_MADRID).timestamp() * 1000),
    }

    try:
        response = TMG_SESSION.get(
            TMG_REALTIME_URL,
            params=params,
            timeout=TMG_TIMEOUT,
        )
        response.raise_for_status()
        return _parsear_contingut_tmg(response.json()["contingut"])

    except (requests.RequestException, ValueError, TypeError, KeyError) as exc:
        logger.warning("Error TMG %s %s/%s: %r", stop_id, linea, direccion, exc)
        return []


# stop_id -> (momento, resultado). Varios usuarios en la misma parada (y
# el refresco cada 60 s) comparten una sola tanda de consultas a TMG.
# Las claves son stop_id ya validados contra stops.txt: como mucho ~250.
CACHE_TTL = 30
_cache = {}


def obtener_horarios_tiempo_real(stop_id, limite=5):
    """Obtiene próximos buses desde AppBus, cacheado CACHE_TTL segundos."""
    clave = (str(stop_id), limite)
    guardado = _cache.get(clave)
    if guardado and time.monotonic() - guardado[0] < CACHE_TTL:
        return guardado[1]

    resultado = _consultar_parada(stop_id, limite)
    _cache[clave] = (time.monotonic(), resultado)
    return resultado


def _consultar_parada(stop_id, limite):
    lineas = obtener_lineas_de_parada(stop_id)

    if not lineas:
        return []

    consultas = [
        (linea, direccion)
        for linea in sorted(lineas, key=lambda x: int(x))
        for direccion in ("anada", "torna")
    ]

    resultados = []

    with ThreadPoolExecutor(max_workers=min(6, len(consultas))) as executor:
        respuestas = executor.map(lambda c: _consultar_tmg(c[0], stop_id, c[1]), consultas)

        for (linea, direccion), llegadas in zip(consultas, respuestas):
            destino = obtener_destino_por_direccion(linea, direccion, stop_id)

            for llegada in llegadas:
                resultados.append({
                    "linea": f"L{linea}",
                    "destino": destino,
                    "hora": llegada["hora"],
                    "minutos": llegada["minutos"],
                    "fuente": "tmg_tiempo_real",
                    "tiempo_real": True,
                })

    resultados.sort(
        key=lambda item: (
            item["minutos"] is None,
            item["minutos"] if item["minutos"] is not None else 9999,
            item["hora"],
            item["linea"],
        )
    )

    unicos = []
    vistos = set()

    for item in resultados:
        clave = (
            item["linea"],
            item["hora"],
            item["minutos"],
        )

        if clave in vistos:
            continue

        vistos.add(clave)
        unicos.append(item)

    return unicos[:limite]
