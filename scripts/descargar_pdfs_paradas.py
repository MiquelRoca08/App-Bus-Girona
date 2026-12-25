#!/usr/bin/env python3
"""
Descarga automáticamente el PDF de horarios de cada parada de Girona Bus.

Para cada stop_id de libs/stops.txt:
  1. Se miran las líneas GTFS que pasan por esa parada (app/gtfs/paradas.py).
  2. Para cada línea, se consulta:
       https://umat.girona.cat/apps/bus/cerca_pdf/parada/<stop_id>_L<linea>
     Ese endpoint hace un redirect a la URL final del PDF (o falla si no
     existe combinación parada+línea).
  3. Se guarda el PRIMER PDF que responda con éxito como:
       pdfs/<stop_id>.pdf
     y se pasa a la siguiente parada (una parada = un único PDF).

Uso:
    python3 scripts/descargar_pdfs_paradas.py
    python3 scripts/descargar_pdfs_paradas.py --forzar        # re-descarga aunque ya exista el PDF
    python3 scripts/descargar_pdfs_paradas.py --stops 15040 15041

Solo depende de la librería `requests`:
    pip install requests
"""

import argparse
import os
import sys
import time

import requests

PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, PROJECT_DIR)

from app.config import PDFS_DIR  # noqa: E402
from app.gtfs.paradas import lista_paradas  # noqa: E402

URL_TEMPLATE = "https://umat.girona.cat/apps/bus/cerca_pdf/parada/{stop_id}_{linea}"
TIMEOUT = 15
PAUSA_ENTRE_PETICIONES = 0.3  # segundos, para no machacar el servidor


def descargar_pdf_parada(stop_id, lineas, sesion, debug=False):
    """Prueba cada línea de la parada contra el endpoint de umat.girona.cat
    y guarda el primer PDF que responda con éxito como pdfs/<stop_id>.pdf.

    Devuelve una tupla (ok: bool, detalle: str) para poder resumir al final.
    """
    if not lineas:
        return False, "sin líneas GTFS conocidas para esta parada"

    for linea in lineas:
        url = URL_TEMPLATE.format(stop_id=stop_id, linea=linea)

        try:
            respuesta = sesion.get(url, timeout=TIMEOUT, allow_redirects=True)
        except requests.RequestException as e:
            print(f"    {linea}: error de red ({e})")
            continue

        content_type = respuesta.headers.get("Content-Type", "")

        if respuesta.status_code == 200 and "pdf" in content_type.lower():
            destino = os.path.join(PDFS_DIR, f"{stop_id}.pdf")
            with open(destino, "wb") as f:
                f.write(respuesta.content)
            return True, f"{linea} -> {respuesta.url} ({len(respuesta.content)} bytes)"

        print(
            f"    {linea}: sin PDF válido "
            f"(status={respuesta.status_code}, content-type={content_type or 'desconocido'})"
        )

        if debug:
            print(f"      URL solicitada: {url}")
            print(f"      URL final tras redirects: {respuesta.url}")
            print(f"      Headers: {dict(respuesta.headers)}")
            cuerpo = respuesta.content[:300]
            print(f"      Primeros bytes del cuerpo: {cuerpo!r}")

    return False, "ninguna línea devolvió un PDF válido"


def main():
    parser = argparse.ArgumentParser(
        description="Descarga el PDF de horarios de cada parada de Girona Bus."
    )
    parser.add_argument(
        "--stops",
        nargs="+",
        default=None,
        help="Procesar solo estos stop_id (por defecto: todas las paradas de stops.txt)",
    )
    parser.add_argument(
        "--forzar",
        action="store_true",
        help="Re-descargar aunque ya exista pdfs/<stop_id>.pdf",
    )
    parser.add_argument(
        "--debug",
        action="store_true",
        help="Mostrar detalle (headers, URL final, cuerpo) de cada intento fallido",
    )
    args = parser.parse_args()

    os.makedirs(PDFS_DIR, exist_ok=True)

    lineas_por_parada = {p["stop_id"]: p["lineas"] for p in lista_paradas()}
    stop_ids = args.stops or list(lineas_por_parada)
    print(f"Paradas a procesar: {len(stop_ids)}")

    ok_count = 0
    saltadas_count = 0
    fallidas = []

    with requests.Session() as sesion:
        sesion.headers.update({"User-Agent": "GironaBusTracker-DescargaPDFs/1.0"})

        for i, stop_id in enumerate(stop_ids, start=1):
            destino = os.path.join(PDFS_DIR, f"{stop_id}.pdf")

            if os.path.exists(destino) and not args.forzar:
                print(f"[{i}/{len(stop_ids)}] {stop_id}: ya existe, se omite (usa --forzar para re-descargar)")
                saltadas_count += 1
                continue

            lineas = lineas_por_parada.get(stop_id, [])
            print(f"[{i}/{len(stop_ids)}] {stop_id}: probando líneas {lineas or '(ninguna)'}")

            ok, detalle = descargar_pdf_parada(stop_id, lineas, sesion, debug=args.debug)

            if ok:
                print(f"    ✔ guardado: {detalle}")
                ok_count += 1
            else:
                print(f"    ✘ sin PDF: {detalle}")
                fallidas.append(stop_id)

            time.sleep(PAUSA_ENTRE_PETICIONES)

    print("\n" + "=" * 60)
    print(f"Completado. PDFs descargados: {ok_count}")
    print(f"Paradas omitidas (ya tenían PDF): {saltadas_count}")
    print(f"Paradas sin PDF encontrado: {len(fallidas)}")
    if fallidas:
        print("Stop_ids sin PDF:", ", ".join(fallidas))

    return 0


if __name__ == "__main__":
    sys.exit(main())
