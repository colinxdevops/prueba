# Funciones compartidas por los scripts de migración. Se carga con `source`.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ="$(cd "$DIR/.." && pwd)"
SALIDA="$DIR/salida"
mkdir -p "$SALIDA"
chmod 700 "$SALIDA"   # el volcado trae los hashes de contraseñas de auth.users

if [[ ! -f "$DIR/.env.migracion" ]]; then
  echo "Falta $DIR/.env.migracion (copiar de .env.migracion.ejemplo y llenar)." >&2
  exit 1
fi
set -a; source "$DIR/.env.migracion"; set +a

# psql contra la nube (pg_dump/psql 17 instalados en la VM: postgresql-client)
psql_nube() { psql "$NUBE_DB_URL" -v ON_ERROR_STOP=1 -X -q "$@"; }

# psql contra la base local, dentro del contenedor. supabase_admin es el
# superusuario de la imagen de Supabase (hace falta para session_replication_role).
psql_local() { docker exec -i "$LOCAL_DB_CONTAINER" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -X -q "$@"; }

marca() { date +%s; }
duracion() { echo "$(( $(date +%s) - $1 )) s"; }
paso() { printf '\n\033[1m== %s ==\033[0m\n' "$*"; }
