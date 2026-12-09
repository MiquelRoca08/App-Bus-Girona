"""Tests de la actualización automática del GTFS (sin red)."""

import io
import os
import unittest
import zipfile
from unittest import mock

from app.config import LIBS_DIR
from app.gtfs import actualizador, loader


def zip_de_libs(sin=(), cambios=None):
    """Zip en memoria con los ficheros de libs/, menos `sin`, con `cambios`."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for nombre in os.listdir(LIBS_DIR):
            if nombre.endswith(".txt") and nombre not in sin:
                with open(os.path.join(LIBS_DIR, nombre), "rb") as f:
                    z.writestr(nombre, (cambios or {}).get(nombre, f.read()))
    return buf.getvalue()


class Actualizador(unittest.TestCase):
    def setUp(self):
        self.original = loader.datos()
        actualizador._huella_actual = None

    def tearDown(self):
        loader.activar(self.original)
        actualizador._huella_actual = None

    def test_activa_feed_valido_y_no_repite(self):
        contenido = zip_de_libs()
        self.assertTrue(actualizador.aplicar_zip(contenido))
        self.assertIsNot(loader.datos(), self.original)
        self.assertEqual(len(loader.datos()["paradas"]), len(self.original["paradas"]))
        self.assertFalse(actualizador.aplicar_zip(contenido))  # mismo zip: no hace nada

    def test_rechaza_feed_incompleto(self):
        with self.assertRaises(ValueError):
            actualizador.aplicar_zip(zip_de_libs(sin=("stop_times.txt",)))
        with self.assertRaises(ValueError):
            actualizador.aplicar_zip(zip_de_libs(cambios={"stops.txt": b"stop_id,stop_name\n"}))
        self.assertIs(loader.datos(), self.original)

    def test_no_cambia_vigente_por_caducado(self):
        # El actual tiene servicio y el nuevo no -> se queda el actual.
        con_servicio = lambda d: d is self.original  # noqa: E731
        with mock.patch.object(actualizador, "_servicio_proxima_semana", con_servicio):
            with self.assertRaises(ValueError):
                actualizador.aplicar_zip(zip_de_libs())
        self.assertIs(loader.datos(), self.original)

    def test_error_de_red_no_rompe(self):
        with mock.patch.object(actualizador.requests, "get", side_effect=OSError("sin red")):
            actualizador.actualizar()
        self.assertIs(loader.datos(), self.original)

    def test_cambio_limpia_cachés_derivadas(self):
        self.original["lineas_parada"]["15000"] = {"99"}
        actualizador.aplicar_zip(zip_de_libs())
        from app.gtfs.paradas import obtener_lineas_de_parada
        try:
            self.assertNotIn("99", obtener_lineas_de_parada("15000"))
        finally:
            del self.original["lineas_parada"]["15000"]


if __name__ == "__main__":
    unittest.main()
