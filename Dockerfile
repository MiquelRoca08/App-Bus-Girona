# Usar una imagen oficial de Python ligera
FROM python:3.11-slim
 
# Evitar que Python escriba archivos .pyc y asegurar logs inmediatos
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
 
# Directorio de trabajo en el contenedor
WORKDIR /app
 
# Instalar dependencias necesarias
RUN pip install --no-cache-dir fastapi uvicorn[standard] requests
 
# Copiar todos los archivos del proyecto al contenedor
COPY . /app/

# Descargar los PDFs de horarios de cada parada en tiempo de build, para
# que queden "horneados" dentro de la imagen. Si el endpoint de Girona
# falla puntualmente durante el build, no queremos que rompa el build
# entero (la app funciona igual sin PDFs, el botón simplemente no
# aparece), así que se ejecuta con "|| true".
RUN python3 scripts/descargar_pdfs_paradas.py || true

# libs/ (GTFS) NO se monta como volumen: así cada build trae el GTFS del
# repo. pdfs/ sí puede montarse; se guarda una copia "de fábrica" para que
# el entrypoint rellene el volumen del host si está vacío.
RUN cp -a /app/pdfs /app/pdfs_default

# Versión visible en /api/about (docker.sh la pasa con --build-arg;
# docker-compose puede sobrescribirla con env_file).
ARG VERSION=v0.0.0
ENV VERSION=$VERSION

RUN chmod +x /app/entrypoint.sh
 
# Exponer el puerto donde correrá la API
EXPOSE 8000

ENTRYPOINT ["/app/entrypoint.sh"]

# Comando para arrancar el servidor web
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]