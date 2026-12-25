# App Bus Girona

Aplicación web para consultar la próxima salida de autobuses urbanos de
Girona utilizando la ubicación GPS del usuario, datos GTFS y la
información de tiempo real proporcionada por TMG.

---

## 1. Descripción general

Girona Bus Tracker permite al usuario conocer qué autobús puede coger
en la parada más cercana a su posición.

La prioridad es siempre **tiempo real de TMG**. Los horarios GTFS se
utilizan como alternativa cuando TMG no proporciona información.

---

## 2. Arquitectura

El proyecto está dividido en dos partes:

```
┌───────────────────────────────┐
│          Navegador            │
│                               │
│         index.html            │
│                               │
│  GPS + Leaflet + interfaz JS  │
│      (módulos ES6)            │
└──────────────┬────────────────┘
               │ HTTP
               ▼
┌───────────────────────────────┐
│       FastAPI / Uvicorn       │
│                               │
│     main.py + paquete app/    │
└──────────────┬────────────────┘
               │
       ┌───────┴────────┐
       │                │
       ▼                ▼
┌────────────┐   ┌──────────────┐
│    GTFS    │   │     TMG      │
│            │   │  AppBus API  │
│ libs/*.txt │   │              │
└────────────┘   └──────────────┘
```

### 2.1 Backend: `main.py` + `app/`

El backend está modularizado por responsabilidad. `main.py` solo crea
la aplicación FastAPI, registra la compresión y el límite por IP, incluye el router
de la API y monta `/static`:

```
main.py
app/
├── config.py           # Rutas de archivos, constantes, timezone, logger
├── utils/
│   └── geo.py            # Distancia Haversine
├── gtfs/
│   ├── loader.py           # Carga y caché de routes.txt / trips.txt
│   ├── paradas.py           # Destinos y líneas por parada, parada más cercana
│   └── horarios.py           # Fallback a horarios programados GTFS
├── tmg/
│   ├── parser.py             # Parseo del HTML/JSON que devuelve AppBus
│   └── cliente.py             # Sesión HTTP + consulta combinada por parada
└── rutas/
    └── api.py                  # Endpoints HTTP (APIRouter)
```

### 2.2 Frontend: `index.html` + `static/js/`

El frontend usa módulos ES6 nativos (`<script type="module">`), sin
bundler ni build step:

```
static/
├── styles.css
└── js/
    ├── main.js                  # Punto de entrada: enlaza los botones y arranca la búsqueda
    ├── ubicacion.js             # GPS y consulta al backend
    ├── render.js                # HTML de cada parada y su horario del día
    ├── mapa.js, brujula.js      # Mapa Leaflet, mapa de líneas y giro
    ├── modal-parada-mapa.js     # Horarios de una parada tocada en el mapa
    ├── buscador.js              # Buscador de paradas por nombre o número
    ├── panel-config.js, config.js  # Ajustes de búsqueda (localStorage)
    ├── auto-refresh.js, ultima-actualizacion.js  # Refresco cada minuto en punto
    ├── about.js, version-check.js  # Versión, y recarga cuando hay una nueva
    └── utils.js
```

Dependencias externas: **Leaflet** (mapa) y la **Geolocation API** del
navegador. No hay `npm`, `package.json` ni proceso de build: los
módulos se sirven tal cual desde `/static/js/`.

---

## 3. Backend en detalle

### 3.1 API interna

| Endpoint | Qué devuelve |
|---|---|
| `GET /api/proxima-parada` | Las paradas cercanas con sus próximos autobuses |
| `GET /api/parada/{stop_id}/horarios` | Lo mismo para una parada concreta |
| `GET /api/parada/{stop_id}/horario-dia` | Todos los pasos previstos de hoy, por línea |
| `GET /api/parada/{stop_id}/pdf` | El PDF de horarios de la parada |
| `GET /api/paradas` | Todas las paradas con sus líneas |
| `GET /api/lineas` | Las líneas con color y recorrido |
| `GET /api/about` | Versión y número de paradas y rutas |

Parámetros de `/api/proxima-parada`:

| Parámetro | Descripción |
|---|---|
| `lat`, `lon` | Ubicación del usuario |
| `radio` | Radio de búsqueda en metros (100 por defecto, 2000 como máximo) |
| `max_paradas` | Cuántas paradas como máximo (1 por defecto, 20 como máximo) |

Ejemplo:

```
/api/proxima-parada?lat=41.97909563627919&lon=2.8179344907402992&radio=100
```

Las paradas cercanas se buscan por distancia **Haversine**
(`app/utils/geo.py`) contra todas las de `libs/stops.txt`
(`app/gtfs/paradas.py :: buscar_paradas_cercanas`).

### 3.2 Sistema GTFS

`app/gtfs/loader.py` carga y cachea en memoria, una sola vez por
proceso, `routes.txt` y `trips.txt`:

```
libs/
├── stops.txt
├── routes.txt
├── trips.txt
├── stop_times.txt
├── calendar.txt
└── ...
```

`stops.txt` contiene, entre otros campos: `stop_id`, `stop_name`,
`stop_lat`, `stop_lon`. Parada usada como referencia en pruebas:

```
15040
Estació d'Autobusos / RENFE
41.9791062170036
2.81791852377473
```

### 3.3 Integración con TMG (AppBus)

`app/tmg/cliente.py` consulta el endpoint interno que usa la web de
AppBus de TMG:

```
https://web2.girona.cat/appbus/cat/busos_json.php
```

Ejemplo real observado:

```
https://web2.girona.cat/appbus/cat/busos_json.php?linia=1&dir=anada&codi=15014&_=1786392261197
```

Parámetros relevantes:

- `linia` — identifica la línea (p. ej. `1`).
- `dir` — sentido de circulación (`anada` o `torna`); se sigue
  consultando internamente para cubrir ambos casos, pero el resultado
  ya **no** se etiqueta ni se muestra en la interfaz.
- `codi` — identifica la parada (`stop_id`).
- `_` — cache-buster con timestamp; no aporta información.

`app/tmg/parser.py` extrae del HTML embebido en la respuesta JSON
tanto tiempos relativos (`5 min`, `12 minuts`, `5'`) como horas
absolutas (`HH:MM`), soportando pequeñas variaciones de formato.

### 3.4 Prioridad de datos

```
1. TMG tiempo real
       │
       ├── disponible → mostrar X min
       │
       └── no disponible
                 │
                 ▼
2. GTFS
       │
       └── mostrar HH:MM
```

Si TMG falla (timeout, error de red, o devuelve
`"sense informació"`), la aplicación no queda inutilizable: recurre
automáticamente a `app/gtfs/horarios.py`, que calcula los próximos
horarios programados a partir de `stop_times.txt`.

### 3.5 Respuesta del backend

```jsonc
{
  "encontrada": true,
  "paradas": [
    {
      "parada": {
        "stop_id": "15040",
        "stop_name": "Estació d'Autobusos / RENFE",
        "stop_lat": 41.9791062170036,
        "stop_lon": 2.81791852377473,
        "distancia_m": 0.0
      },
      "proximos_autobuses": [
        {
          "linea": "L2",
          "destino": "Avellaneda",
          "hora": "11:10",
          "minutos": null,
          "fuente": "gtfs",
          "tiempo_real": false
        }
      ],
      "fuente_horarios": "gtfs",
      "tiempo_real_disponible": false,
      "tiene_pdf": true
    }
  ]
}
```

---

## 4. Ejecución local (sin Docker)

```bash
pip install fastapi "uvicorn[standard]" requests
uvicorn main:app --reload --port 8000
```

La app queda disponible en `http://localhost:8000`. Asegúrate de que
la carpeta `libs/` con los archivos GTFS está presente en la raíz del
proyecto, al mismo nivel que `main.py`.

---

## 5. Despliegue con Docker

```bash
docker-compose down
docker-compose build --no-cache
docker-compose up -d
```

Los archivos GTFS de `libs/` van dentro de la imagen y son el punto de
partida. Al arrancar, y luego cada 24 h, la app descarga el GTFS más
reciente de TMG (espejo público de Mobility Database del feed del NAP) y,
si es válido, lo cambia en memoria sin reiniciar. Si la descarga falla o
el feed está roto o caducado, sigue con el que tenía. `GTFS_URL=` (vacío)
lo desactiva: para decidir a mano cuándo cambian los horarios, monta además
`./libs:/app/libs:ro` y sustituye esa carpeta. Por defecto solo `./pdfs` se
monta como volumen. Si TMG falla o cambia
su respuesta, queda un aviso en el log.

Tests: `python3 -m unittest` desde la raíz del repo.

| Variable    | Descripción                                  | Por defecto      |
|-------------|-----------------------------------------------|------------------|
| `GTFS_URL`  | De dónde descargar el GTFS (vacío = no actualizar) | espejo Mobility Database |
| `VERSION`   | Versión mostrada en `/api/about` (`.env`)        | `v0.0.0`          |
| `TZ`        | Zona horaria del contenedor                      | —                 |

---

## 6. Notas conocidas / mejoras futuras

### 6.1 PDFs de paradas

Los PDFs de horarios se descargan automáticamente con `scripts/descargar_pdfs_paradas.py`,
que consulta el endpoint público `https://umat.girona.cat/apps/bus/cerca_pdf/parada/<stop_id>_L<linea>`
para cada parada y línea GTFS.

**Cobertura: 249 de 251 paradas.**

Dos paradas no tienen PDF disponible en el sistema de Girona:
- `15392` — ctra de Palau (Vedruna)
- `15398` — ctra de Palau (Vedruna)

Para esa combinación parada+línea (L10), el endpoint no devuelve un PDF sino la SPA
genérica de girona.cat con status 200 (no un 404), lo que indica que esas paradas
simplemente no tienen ficha PDF generada en su sistema — no es un fallo del script
ni del mapeo GTFS. Verificado con `--debug` el 01/09/2026.

La app no muestra el botón de PDF para paradas sin fichero, así que esto no rompe
nada de cara al usuario. Si en el futuro Girona genera esas fichas, basta con
re-ejecutar:

```bash
python3 scripts/descargar_pdfs_paradas.py --stops 15392 15398 --forzar
```

---

## 7. Fuentes de datos, atribución y avisos legales

Este proyecto es una iniciativa **personal, no oficial y sin ánimo de
lucro**. No está afiliado, patrocinado ni respaldado por Transports
Municipals del Gironès S.A.U. (TMG), l'Ajuntament de Girona, ni
l'Autoritat del Transport Metropolità (ATM).

### 7.1 Datos GTFS estáticos

Los horarios, paradas y líneas en formato GTFS estático se descargan
del feed oficial de Transports Municipals del Gironès (TMG) publicado
en el **Punto de Acceso Nacional de Transporte Multimodal (NAP)** del
Ministerio de Transportes y Movilidad Sostenible (MITMA/MITRAMS):
`https://nap.transportes.gob.es/api/Fichero/download/1570` (también
disponible como espejo en
[Mobility Database, feed mdb-2751](https://mobilitydatabase.org/feeds/gtfs/mdb-2751)).

Esta reutilización se realiza bajo la
[Licencia de datos abiertos (LDA) del NAP](https://nap.transportes.gob.es/licencia-datos),
que permite la reutilización de los datos con fines comerciales y no
comerciales. En cumplimiento de dicha licencia:

- **Powered by MITRAMS** — datos obtenidos a través del Punto de
  Acceso Nacional de Transporte Multimodal del Ministerio de
  Transportes y Movilidad Sostenible
  ([transportes.gob.es](https://www.transportes.gob.es/)).
- Los datos originales corresponden a Transports Municipals del
  Gironès (TMG); se utilizan en bruto (raw data GTFS), sin manipular
  ni desnaturalizar su sentido, únicamente procesados para calcular
  la parada más cercana y los próximos horarios de paso.
- No se sugiere en ningún momento que el MITRAMS ni TMG patrocinen,
  participen o avalen este proyecto.
- **Fecha de los datos GTFS usados:** la que consta en
  `libs/feed_info.txt`; la app en marcha descarga cada 24 h la versión
  más reciente (si `GTFS_URL` no está vacío).

> [!NOTE]
> La LDA del NAP indica expresamente que no exime de las
> restricciones que pueda establecer la licencia de la fuente
> original de cada conjunto de datos (en este caso, TMG), prevaleciendo
> en caso de discrepancia la más restrictiva de ambas.

### 7.2 Datos en tiempo real (AppBus)


La información de tiempo real ("X min") se obtiene consultando el
endpoint interno que utiliza la web pública de AppBus de TMG
(`web2.girona.cat/appbus/...`). A diferencia del GTFS estático, este
tiempo real **no** forma parte del portal de dades obertes del CGIM y
no está cubierto por ninguna licencia de reutilización explícita: su
uso aquí se realiza de forma no oficial, consultando el mismo endpoint
público que usa la web de AppBus, sin alterar, redistribuir ni
almacenar los datos más allá de mostrarlos al usuario en el momento de
la consulta.

Si Transports Municipals del Gironès S.A.U. desea que se modifique o
retire este uso, este proyecto se ajustará o discontinuará dicha
funcionalidad a la mayor brevedad. Cualquier consulta al respecto puede
dirigirse a gestio@tmgsau.cat.

### 7.3 Contacto

Si detectas algún dato incorrecto, tienes dudas sobre el uso de la
información mostrada, o eres de TMG / MITRAMS / l'Ajuntament de
Girona y quieres comentar algo sobre este proyecto:

- **Issues en GitHub:** https://github.com/miquelroca08/app-bus-girona/issues
- **Email:** miquel@rocanode.com

### 7.4 Exención de responsabilidad

Este proyecto se ofrece "tal cual", sin garantía de disponibilidad,
exactitud o continuidad de los datos mostrados. TMG y la ATM no se
hacen responsables del contenido de esta aplicación, y el autor de
este proyecto no se hace responsable de decisiones tomadas en base a
la información aquí mostrada. Para información oficial, consulta
siempre [web2.girona.cat/tmg](https://web2.girona.cat/tmg/cat/index.php).