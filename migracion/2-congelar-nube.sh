#!/usr/bin/env bash
# Paso 2: EMPIEZA la ventana de mantenimiento.
# Quita a los usuarios el permiso de escribir en la nube (siguen pudiendo
# leer: el sitio sigue funcionando, pero "Crear"/"Guardar" dan error de permiso).
# Así nada cambia entre el volcado y el cambio de base.
#
# Para deshacerlo (plan de regreso): ./2-congelar-nube.sh --deshacer
source "$(dirname "$0")/comun.sh"

if [[ "${1:-}" == "--deshacer" ]]; then
  paso "Devolviendo permisos de escritura en la nube"
  psql_nube <<'SQL'
grant insert                 on public.ubicaciones to authenticated;
grant insert, update, delete on public.equipos     to authenticated;
SQL
  echo "Nube descongelada."
  exit 0
fi

paso "Congelando escrituras en la nube"
psql_nube <<'SQL'
revoke insert, update, delete on public.ubicaciones, public.equipos from authenticated;
SQL
date +%s > "$SALIDA/inicio-ventana"
echo "Nube congelada a las $(date +%T). Corre ahora ./3-exportar-nube.sh"
