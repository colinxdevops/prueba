#!/usr/bin/env bash
# Paso 4: carga los datos en la base local.
# session_replication_role = replica desactiva triggers y revisión de llaves
# foráneas mientras se carga (el orden de las tablas en el volcado no importa).
source "$(dirname "$0")/comun.sh"
t=$(marca)

[[ -f "$SALIDA/datos.sql" ]] || { echo "Falta $SALIDA/datos.sql: corre antes ./3-exportar-nube.sh" >&2; exit 1; }

if [[ "$(psql_local -tA -c "select count(*) from public.equipos")" != "0" ]]; then
  echo "La base local ya tiene equipos: no se importa encima." >&2
  exit 1
fi

paso "Importando en una sola transacción (si algo falla, no queda nada a medias)"
{
  echo "set session_replication_role = replica;"
  cat "$SALIDA/datos.sql"
  # Ajusta los contadores de las columnas identity al máximo importado
  echo "select setval(pg_get_serial_sequence('public.ubicaciones','id'), coalesce((select max(id) from public.ubicaciones), 1));"
  echo "select setval(pg_get_serial_sequence('public.equipos','id'),     coalesce((select max(id) from public.equipos), 1));"
} | psql_local --single-transaction > /dev/null

echo "Importado en $(duracion "$t"). Siguiente: ./5-copiar-fotos.sh"
