"""Horarios GTFS programados: fallback cuando TMG no da tiempo real."""

from datetime import datetime, timedelta

from app.config import TZ_MADRID
from app.gtfs.loader import obtener_info_lineas, servicios_activos, stop_times_de_parada


def _a_segundos(hora):
    """'25:10:00' -> 90600. GTFS permite horas >= 24 para viajes que
    cruzan la medianoche. None si el formato no es válido."""
    try:
        h, m, s = (int(x) for x in hora.split(":"))
    except (AttributeError, ValueError):
        return None
    return h * 3600 + m * 60 + s


def obtener_proximos_horarios(stop_id, limite=5, ahora=None):
    """Fallback a horarios GTFS si AppBus no proporciona datos.

    Solo cuenta los viajes cuyo servicio circula ese día. Para no quedarse
    vacío cerca de medianoche, mira también los viajes de ayer que pasan de
    las 24:00 y los de mañana."""
    ahora = ahora or datetime.now(TZ_MADRID)
    hoy = ahora.date()
    ahora_s = ahora.hour * 3600 + ahora.minute * 60 + ahora.second

    # (desfase en segundos respecto a hoy 00:00, servicios activos ese día)
    dias = [
        (-86400, servicios_activos(hoy - timedelta(days=1))),
        (0, servicios_activos(hoy)),
        (86400, servicios_activos(hoy + timedelta(days=1))),
    ]

    info_viajes = obtener_info_lineas()
    candidatos = []

    for trip_id, hora_paso in stop_times_de_parada(stop_id):
        segundos = _a_segundos(hora_paso)
        detalles = info_viajes.get(trip_id)
        if segundos is None or detalles is None:
            continue

        for desfase, servicios in dias:
            absoluto = segundos + desfase
            if detalles["service_id"] in servicios and absoluto >= ahora_s:
                candidatos.append((absoluto, detalles))

    candidatos.sort(key=lambda c: c[0])

    horarios = []
    vistos = set()

    for absoluto, detalles in candidatos:
        minuto_dia = (absoluto // 60) % (24 * 60)
        hora = f"{minuto_dia // 60:02d}:{minuto_dia % 60:02d}"
        clave = (detalles["linea"], detalles["destino"], hora)
        if clave in vistos:
            continue
        vistos.add(clave)
        horarios.append({
            "linea": detalles["linea"],
            "destino": detalles["destino"],
            "hora": hora,
            "minutos": None,
            "fuente": "gtfs",
            "tiempo_real": False,
        })
        if len(horarios) == limite:
            break

    return horarios


def horario_del_dia(stop_id, ahora=None):
    """Todos los pasos previstos de hoy por la parada, agrupados por línea y
    destino: [{linea, destino, horas: ["06:15", ...]}]. Las horas >= 24:00
    del servicio de hoy salen como 00:xx al final, que es cuando pasan."""
    ahora = ahora or datetime.now(TZ_MADRID)
    servicios = servicios_activos(ahora.date())
    info_viajes = obtener_info_lineas()
    grupos = {}

    for trip_id, hora_paso in stop_times_de_parada(stop_id):
        segundos = _a_segundos(hora_paso)
        viaje = info_viajes.get(trip_id)
        if segundos is None or viaje is None or viaje["service_id"] not in servicios:
            continue
        grupos.setdefault((viaje["linea"], viaje["destino"]), set()).add(segundos // 60)

    def hhmm(minuto):
        minuto %= 24 * 60
        return f"{minuto // 60:02d}:{minuto % 60:02d}"

    return [
        {"linea": linea, "destino": destino, "horas": [hhmm(m) for m in sorted(minutos)]}
        for (linea, destino), minutos in sorted(
            grupos.items(), key=lambda g: (len(g[0][0]), g[0][0], g[0][1])
        )
    ]
