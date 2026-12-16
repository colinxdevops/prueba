#!/usr/bin/env bash
# Paso 5: copia los archivos del bucket nube → local.
# La VM no tiene Node instalado: el script corre en un contenedor node:24
# temporal, con red del host (para llegar a localhost:8000).
source "$(dirname "$0")/comun.sh"

paso "Copiando fotos ($BUCKET)"
docker run --rm --network host \
  --env-file "$DIR/.env.migracion" \
  -v "$DIR/copiar-fotos.mjs:/copiar-fotos.mjs:ro" \
  node:24-bookworm-slim node /copiar-fotos.mjs

echo "Siguiente: ./6-verificar.sh"
