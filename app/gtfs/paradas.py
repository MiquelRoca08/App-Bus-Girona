"""Funciones relacionadas con paradas: destinos, líneas que pasan por
ellas, y localización de la parada GTFS más cercana."""

from app.gtfs.loader import cargar_gtfs, datos, obtener_info_lineas, stop_times_de_parada, _normalizar_linea
from app.utils.geo import haversine


def todas_las_paradas():
    """Índice stop_id -> {stop_id, stop_name, stop_lat, stop_lon}."""
    return datos()["paradas"]


def obtener_parada_por_id(stop_id):
    """Datos de una parada, o None si no existe en stops.txt."""
    return todas_las_paradas().get(str(stop_id))


def obtener_destinos_de_parada(stop_id, linea):
    """Devuelve los destinos GTFS que pasan por una parada y línea."""
    cache = datos()["destinos_parada"]
    clave = (str(stop_id), _normalizar_linea(linea))
    if clave in cache:
        return cache[clave]

    info_viajes = obtener_info_lineas()
    destinos = set()

    for trip_id, _ in stop_times_de_parada(stop_id):
        info = info_viajes.get(trip_id)
        if not info or _normalizar_linea(info["linea"]) != clave[1]:
            continue

        destino = info.get("destino", "").strip()
        if destino:
            destinos.add(destino)

    resultado = sorted(destinos)
    cache[clave] = resultado
    return resultado

def obtener_destino_por_direccion(linea, direccion, stop_id):
    """Determina un destino útil para una respuesta TMG.

    Primero usa el GTFS de la propia parada. Si la parada solo tiene un
    destino para esa línea (caso de la 15040 -> Avellaneda), ese destino es
    inequívoco y se utiliza para ambos sentidos consultados a TMG.

    Si hay varios destinos, se intenta usar el orden de extremos de
    route_long_name como aproximación a anada/torna.
    """
    destinos = obtener_destinos_de_parada(stop_id, linea)

    if len(destinos) == 1:
        return destinos[0]

    info_viajes, rutas = cargar_gtfs()
    route_id = None
    linea_normalizada = _normalizar_linea(linea)

    for info in info_viajes.values():
        if _normalizar_linea(info.get("linea")) == linea_normalizada:
            route_id = info.get("route_id")
            break

    if route_id:
        nombre = rutas.get(route_id, {}).get("nombre", "")
        # " - " con espacios: "UdG-Montilivi" es un solo extremo
        extremos = [x.strip() for x in nombre.split(" - ") if x.strip()]
        if len(extremos) >= 2:
            if direccion == "anada":
                return extremos[0]
            if direccion == "torna":
                return extremos[-1]

    if destinos:
        return destinos[0]

    return ""

def obtener_lineas_de_parada(stop_id):
    """Obtiene las líneas GTFS que pasan por una parada."""
    stop_id = str(stop_id)
    cache = datos()["lineas_parada"]
    if stop_id in cache:
        return cache[stop_id]

    info_viajes = obtener_info_lineas()
    lineas = set()

    for trip_id, _ in stop_times_de_parada(stop_id):
        info = info_viajes.get(trip_id)
        if not info:
            continue

        linea = _normalizar_linea(info["linea"])
        if linea.isdigit():
            lineas.add(linea)

    cache[stop_id] = lineas
    return lineas

def buscar_paradas_cercanas(lat, lon, radio, max_paradas):
    """Paradas a menos de `radio` metros de (lat, lon), de más a menos
    cercana y recortada a `max_paradas`. Lista vacía si no hay ninguna."""
    paradas = []

    for parada in todas_las_paradas().values():
        dist = haversine(lat, lon, parada["stop_lat"], parada["stop_lon"])
        if dist <= radio:
            paradas.append({**parada, "distancia_m": round(dist, 1)})

    paradas.sort(key=lambda p: p["distancia_m"])

    return paradas[:max_paradas]


def lista_paradas():
    """Todas las paradas con las líneas que pasan por cada una, ordenadas
    por nombre. Para el buscador y el mapa. Se calcula una vez por feed."""
    d = datos()
    if "lista_paradas" not in d:
        d["lista_paradas"] = sorted(
            (
                {
                    "stop_id": p["stop_id"],
                    "stop_name": p["stop_name"],
                    "stop_lat": p["stop_lat"],
                    "stop_lon": p["stop_lon"],
                    "lineas": [f"L{n}" for n in sorted(obtener_lineas_de_parada(p["stop_id"]), key=int)],
                }
                for p in d["paradas"].values()
            ),
            key=lambda p: (p["stop_name"].casefold(), p["stop_id"]),
        )
    return d["lista_paradas"]


def lineas_mapa():
    """Cada línea con su color, nombre y los trazados de todas sus
    variantes de recorrido. Se calcula una vez por feed."""
    d = datos()
    if "lineas_mapa" not in d:
        variantes = {}
        for viaje in d["viajes"].values():
            if viaje.get("shape_id") in d["trazados"]:
                variantes.setdefault(viaje["route_id"], set()).add(viaje["shape_id"])

        d["lineas_mapa"] = sorted(
            (
                {
                    "linea": ruta["linea"],
                    "nombre": ruta["nombre"],
                    "color": ruta["color"],
                    "trazados": [d["trazados"][s] for s in sorted(variantes.get(route_id, ()))],
                }
                for route_id, ruta in d["rutas"].items()
            ),
            key=lambda l: (len(_normalizar_linea(l["linea"])), _normalizar_linea(l["linea"])),
        )
    return d["lineas_mapa"]
