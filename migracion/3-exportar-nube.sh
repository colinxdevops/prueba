#!/usr/bin/env bash
# Paso 3: exporta de la nube SOLO los datos (la estructura ya está en local).
#   - auth.users e auth.identities: usuarios con su contraseña cifrada (bcrypt).
#     Sin identities no pueden iniciar sesión con correo.
#   - public.ubicaciones y public.equipos.
# La metadata de storage.objects NO se exporta: la crea Storage al subir
# los archivos en el paso 5.
source "$(dirname "$0")/comun.sh"
t=$(marca)

paso "Huella de la nube (antes)"
psql_nube < "$DIR/conteos.sql" | tee "$SALIDA/conteos-nube.txt"

paso "Volcando datos"
pg_dump "$NUBE_DB_URL" \
  --data-only --no-owner --no-privileges \
  --table=auth.users --table=auth.identities \
  --table=public.ubicaciones --table=public.equipos \
  --file="$SALIDA/datos.sql"
chmod 600 "$SALIDA/datos.sql"

ls -lh "$SALIDA/datos.sql"
echo "Exportado en $(duracion "$t"). Siguiente: ./4-importar-local.sh"
