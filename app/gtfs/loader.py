"""Datos estáticos GTFS en memoria.

Todo el feed (más las cachés derivadas) vive en un único dict `_datos`.
Actualizar el GTFS (app/gtfs/actualizador.py) es sustituir esa referencia
de golpe: ninguna petición ve nunca una mezcla de feed viejo y nuevo."""

import csv
import io
import os
import threading
from datetime import date

from app.config import LIBS_DIR

DIAS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
OBLIGATORIOS = ("stops.txt", "routes.txt", "trips.txt", "stop_times.txt")

_datos = None
_lock = threading.Lock()


def _filas(abrir, nombre):
    f = abrir(nombre)
    if f is None:
        return []
    with f:
        return list(csv.DictReader(f))


def construir(abrir):
    """Construye los datos a partir de `abrir(nombre) -> fichero de texto
    o None`. Lanza ValueError si falta algo imprescindible."""
    rutas = {}
    for row in _filas(abrir, "routes.txt"):
        rutas[row["route_id"]] = {
            "linea": row.get("route_short_name") or row.get("route_long_name", "Bus"),
            "nombre": row.get("route_long_name", ""),
            "color": "#" + (row.get("route_color") or "2A2F35"),
        }

    viajes = {}
    for row in _filas(abrir, "trips.txt"):
        ruta = rutas.get(row["route_id"], {})
        viajes[row["trip_id"]] = {
            "route_id": row["route_id"],
            "service_id": row.get("service_id", ""),
            "linea": ruta.get("linea", "Bus"),
            "route_long_name": ruta.get("nombre", ""),
            "destino": (row.get("trip_headsign") or "").strip(),
            "shape_id": row.get("shape_id", ""),
        }

    # Trazado de cada variante de recorrido, en orden: [[lat, lon], ...].
    # Redondeado a 5 decimales (~1 m), de sobra para dibujarlo.
    puntos = {}
    for row in _filas(abrir, "shapes.txt"):
        try:
            punto = (int(row["shape_pt_sequence"]), round(float(row["shape_pt_lat"]), 5), round(float(row["shape_pt_lon"]), 5))
        except (KeyError, ValueError):
            continue
        puntos.setdefault(row["shape_id"], []).append(punto)
    trazados = {sid: [[lat, lon] for _, lat, lon in sorted(pts)] for sid, pts in puntos.items()}

    stop_times = {}
    for row in _filas(abrir, "stop_times.txt"):
        stop_times.setdefault(row["stop_id"], []).append(
            (row["trip_id"], row.get("departure_time", ""))
        )

    paradas = {}
    for row in _filas(abrir, "stops.txt"):
        try:
            lat, lon = float(row["stop_lat"]), float(row["stop_lon"])
        except (KeyError, ValueError):
            continue
        paradas[row["stop_id"]] = {
            "stop_id": row["stop_id"],
            "stop_name": row["stop_name"],
            "stop_lat": lat,
            "stop_lon": lon,
        }

    if not (rutas and viajes and stop_times and paradas):
        raise ValueError("GTFS incompleto: faltan rutas, viajes, horarios o paradas")

    return {
        "rutas": rutas,
        "viajes": viajes,
        "stop_times": stop_times,
        "paradas": paradas,
        "trazados": trazados,
        "calendar": _filas(abrir, "calendar.txt"),
        "calendar_dates": _filas(abrir, "calendar_dates.txt"),
        # cachés derivadas: se tiran junto con el feed al actualizar
        "servicios": {},
        "lineas_parada": {},
        "destinos_parada": {},
    }


def abrir_carpeta(carpeta):
    def abrir(nombre):
        ruta = os.path.join(carpeta, nombre)
        return open(ruta, encoding="utf-8-sig") if os.path.exists(ruta) else None
    return abrir


def abrir_zip(z):
    """Lee los .txt de un zipfile.ZipFile sin extraerlos (sin zip-slip)."""
    nombres = set(z.namelist())

    def abrir(nombre):
        if nombre not in nombres:
            return None
        return io.TextIOWrapper(z.open(nombre), encoding="utf-8-sig")
    return abrir


def datos():
    """Datos actuales; la primera vez se cargan de libs/ (los de la imagen)."""
    global _datos
    if _datos is None:
        with _lock:
            if _datos is None:
                _datos = construir(abrir_carpeta(LIBS_DIR))
    return _datos


def activar(nuevos):
    """Sustituye el feed en uso por `nuevos` (ya construidos y validados)."""
    global _datos
    _datos = nuevos


def cargar_gtfs():
    d = datos()
    return d["viajes"], d["rutas"]


def obtener_info_lineas():
    return datos()["viajes"]


def stop_times_de_parada(stop_id):
    """Lista de (trip_id, departure_time) de una parada."""
    return datos()["stop_times"].get(str(stop_id), [])


def servicios_activos(dia: date, d=None):
    """service_id que circulan el día `dia` según calendar.txt y las
    excepciones de calendar_dates.txt (1 = añade, 2 = quita)."""
    d = d or datos()
    if dia in d["servicios"]:
        return d["servicios"][dia]

    fecha = dia.strftime("%Y%m%d")
    activos = {
        row["service_id"]
        for row in d["calendar"]
        if row.get(DIAS[dia.weekday()]) == "1"
        and row.get("start_date", "") <= fecha <= row.get("end_date", "")
    }

    for row in d["calendar_dates"]:
        if row.get("date") != fecha:
            continue
        if row.get("exception_type") == "1":
            activos.add(row["service_id"])
        elif row.get("exception_type") == "2":
            activos.discard(row["service_id"])

    d["servicios"][dia] = activos  # crece un día por día de uptime: despreciable
    return activos


def _normalizar_linea(linea):
    linea = str(linea or "").strip()
    if linea.upper().startswith("L"):
        linea = linea[1:]
    return linea
