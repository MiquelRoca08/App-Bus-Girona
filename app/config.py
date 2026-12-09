"""Configuración centralizada del proyecto: rutas, constantes y logger."""

import logging
import os
from zoneinfo import ZoneInfo

TZ_MADRID = ZoneInfo("Europe/Madrid")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIBS_DIR = os.path.join(BASE_DIR, "libs")

# Carpeta donde se guardan los PDFs de cada parada, nombrados como
# "<stop_id>.pdf" (por ejemplo: pdfs/15000.pdf).
PDFS_DIR = os.path.join(BASE_DIR, "pdfs")

# Versión de la aplicación: llega por entorno (env_file: .env en docker-compose).
VERSION = os.environ.get("VERSION", "v0.0.0")

# Endpoint utilizado por la aplicación AppBus de TMG.
TMG_REALTIME_URL = "https://web2.girona.cat/appbus/cat/busos_json.php"
TMG_TIMEOUT = 8
TMG_DEBUG = os.getenv("TMG_DEBUG", "0") == "1"

# GTFS de TMG: espejo público de Mobility Database del feed del NAP
# (nap.transportes.gob.es, que exige API key). Se comprueba cada 24 h.
# Vacío = no actualizar nunca y usar solo libs/ de la imagen.
GTFS_URL = os.getenv("GTFS_URL", "https://files.mobilitydatabase.org/mdb-2751/latest.zip")
GTFS_INTERVALO_H = 24

logger = logging.getLogger("girona_bus_tracker")
