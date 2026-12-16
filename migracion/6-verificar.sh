#!/usr/bin/env bash
# Paso 6: compara la huella de la nube con la local. Deben coincidir
# todas las líneas (filas y md5).
source "$(dirname "$0")/comun.sh"

paso "Huella local"
psql_local < "$DIR/conteos.sql" | tee "$SALIDA/conteos-local.txt"

paso "Diferencias nube → local"
if diff -u "$SALIDA/conteos-nube.txt" "$SALIDA/conteos-local.txt"; then
  echo "✓ Todo coincide."
else
  echo "✗ Hay diferencias (arriba). No cambies el sitio todavía." >&2
  exit 1
fi

if [[ -f "$SALIDA/inicio-ventana" ]]; then
  echo "Ventana de mantenimiento hasta ahora: $(duracion "$(cat "$SALIDA/inicio-ventana")")"
fi
echo "Siguiente: cambiar el .env del sitio (ver README.md, paso 7)."
