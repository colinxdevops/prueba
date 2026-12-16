#!/usr/bin/env bash
# Paso 1 (se puede hacer el día antes, sin ventana de mantenimiento):
# crea en el Supabase local la MISMA estructura que la nube, aplicando las
# migraciones del repositorio: tablas, RLS, GRANTs, bucket y Realtime.
source "$(dirname "$0")/comun.sh"

paso "Comprobando que la base local responde"
psql_local -c "select version();" -t

if [[ "$(psql_local -tA -c "select to_regclass('public.equipos') is not null")" == "t" ]]; then
  echo "La base local ya tiene public.equipos: no se vuelve a aplicar nada." >&2
  echo "Si quieres empezar de cero, borra las tablas a mano en Studio." >&2
  exit 1
fi

for f in "$RAIZ"/supabase/migrations/*.sql; do
  paso "Aplicando $(basename "$f")"
  psql_local < "$f"
done

paso "Estructura local lista"
psql_local < "$DIR/conteos.sql"
