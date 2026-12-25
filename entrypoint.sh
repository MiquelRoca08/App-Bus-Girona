#!/bin/sh
# Si ./pdfs (bind mount del host) no tiene ningún PDF, se rellena con los que
# trae la imagen. Si ya tiene alguno no se toca, para no pisar los del usuario.
set -e

if ! ls /app/pdfs/*.pdf >/dev/null 2>&1; then
    echo "[entrypoint] /app/pdfs no tiene PDF: se copian los de la imagen."
    cp -a /app/pdfs_default/. /app/pdfs/
fi

exec "$@"
