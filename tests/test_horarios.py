"""Tests de la lógica con riesgo: parser de TMG y calendario GTFS.
Ejecutar desde la raíz: python3 -m unittest"""

import unittest
from datetime import date, datetime
from unittest import mock

from app.config import TZ_MADRID
from app.gtfs import loader
from app.gtfs.horarios import obtener_proximos_horarios
from app.gtfs.paradas import obtener_destino_por_direccion
from app.tmg import cliente
from app.tmg.parser import _parsear_contingut_tmg


class ParserTMG(unittest.TestCase):
    def test_formatos_de_minutos(self):
        for texto in ("5 min", "5 minuts", "5m", "5 min.", "5'"):
            with self.subTest(texto=texto):
                r = _parsear_contingut_tmg(f"<b>{texto}</b>")
                self.assertEqual([x["minutos"] for x in r], [5])

    def test_hora_absoluta(self):
        r = _parsear_contingut_tmg("<p>22:10</p><p>12 min</p>")
        self.assertEqual([x["minutos"] for x in r], [12, None])
        self.assertEqual(r[-1]["hora"], "22:10")

    def test_sin_informacion_y_metros(self):
        self.assertEqual(_parsear_contingut_tmg("Sense informació"), [])
        self.assertEqual(_parsear_contingut_tmg("a 15 metres"), [])

    def test_ignora_scripts(self):
        r = _parsear_contingut_tmg("<script>var a='9 min'</script>4 min")
        self.assertEqual([x["minutos"] for x in r], [4])


class ClienteTMG(unittest.TestCase):
    def test_ordena_y_quita_repetidas(self):
        def respuesta(url, params, timeout):
            texto = "<p>12 min</p><p>3 min</p><p>3 min</p>" if params["linia"] == "2" else "Sense informació"
            return mock.Mock(json=lambda: {"contingut": texto})

        with mock.patch.object(cliente.TMG_SESSION, "get", respuesta):
            r = cliente._consultar_parada("15040", 5)
        self.assertEqual([(x["linea"], x["minutos"]) for x in r], [("L2", 3), ("L2", 12)])

    def test_si_tmg_cambia_la_respuesta_avisa(self):
        with mock.patch.object(cliente.TMG_SESSION, "get", return_value=mock.Mock(json=lambda: {"otra": ""})):
            with self.assertLogs(cliente.logger, "WARNING"):
                self.assertEqual(cliente._consultar_parada("15040", 5), [])


class CalendarioGTFS(unittest.TestCase):
    """Usa los datos reales de libs/ (curso 2026-27)."""

    def test_laborable_sabado_domingo(self):
        self.assertEqual(loader.servicios_activos(date(2026, 11, 11)), {"Feiners-26"})
        self.assertEqual(loader.servicios_activos(date(2026, 11, 14)), {"Dissabtes-26"})
        self.assertEqual(loader.servicios_activos(date(2026, 11, 15)), {"Festius-26"})

    def test_festivo_entre_semana(self):
        # 12 de octubre (lunes): calendar_dates quita Feiners y añade Festius.
        self.assertEqual(loader.servicios_activos(date(2026, 10, 12)), {"Festius-26"})

    def test_solo_viajes_del_dia(self):
        # En la 15000 el domingo solo pasa la L5 de Festius-26 a las 22:08;
        # antes salían también los laborables y servicios de 2023.
        domingo = datetime(2026, 11, 15, 10, 0, tzinfo=TZ_MADRID)
        h = obtener_proximos_horarios("15000", limite=1, ahora=domingo)
        self.assertEqual([(x["linea"], x["hora"]) for x in h], [("L5", "22:08")])

    def test_cerca_de_medianoche_muestra_manana(self):
        noche = datetime(2026, 11, 11, 23, 59, tzinfo=TZ_MADRID)
        horarios = obtener_proximos_horarios("15000", limite=3, ahora=noche)
        self.assertTrue(horarios)
        self.assertTrue(all(h["hora"] < "12:00" for h in horarios))


class Destinos(unittest.TestCase):
    def test_extremo_con_guion(self):
        # L11: "... - UdG-Montilivi" no debe quedar cortado en "Montilivi".
        # Parada sin destinos propios -> se usa route_long_name.
        self.assertEqual(obtener_destino_por_direccion("11", "torna", "no-existe"), "UdG-Montilivi")


class BuscadorYMapa(unittest.TestCase):
    def test_lista_paradas_con_lineas(self):
        from app.gtfs.paradas import lista_paradas
        paradas = {p["stop_id"]: p for p in lista_paradas()}
        self.assertEqual(len(paradas), 251)
        self.assertIn("L2", paradas["15040"]["lineas"])
        self.assertEqual(paradas["15000"]["lineas"], ["L5"])

    def test_lineas_con_color_y_trazados(self):
        from app.gtfs.paradas import lineas_mapa
        lineas = {l["linea"]: l for l in lineas_mapa()}
        self.assertEqual(list(lineas)[:2], ["L1", "L2"])  # orden numérico, no L1, L10, L11...
        self.assertEqual(lineas["L2"]["color"], "#FFDC4E")
        trazado = lineas["L2"]["trazados"][0]
        self.assertGreater(len(trazado), 10)
        self.assertTrue(41.8 < trazado[0][0] < 42.1 and 2.7 < trazado[0][1] < 2.9)  # [lat, lon]


class HorarioDelDia(unittest.TestCase):
    def test_solo_servicio_del_dia_y_ordenado(self):
        from app.gtfs.horarios import horario_del_dia
        domingo = datetime(2026, 11, 15, 10, 0, tzinfo=TZ_MADRID)
        self.assertEqual(horario_del_dia("15000", domingo), [{"linea": "L5", "destino": "Aiguaviva", "horas": ["22:08"]}])
        laborable = datetime(2026, 11, 11, 10, 0, tzinfo=TZ_MADRID)
        grupo = horario_del_dia("15040", laborable)[0]
        self.assertEqual(grupo["horas"], sorted(grupo["horas"]))
        self.assertGreater(len(grupo["horas"]), 30)

    def test_parada_sin_servicio(self):
        from app.gtfs.horarios import horario_del_dia
        self.assertEqual(horario_del_dia("no-existe"), [])
