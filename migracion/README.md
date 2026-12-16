# Parte B: migrar el laboratorio de Supabase nube → self-hosted (VM 150)

Receta del ensayo. Lo que se mida aquí (tiempos, problemas) es lo que se usará
con Moonsystem (40 MB de base, 11 usuarios, 2.8 GB de Storage).

## Idea general

| Qué | Cómo | Por qué así |
|---|---|---|
| **Estructura** (tablas, RLS, GRANTs, bucket, Realtime) | Se aplican en local las **mismas migraciones del repo** (`supabase/migrations/`) | Un `pg_dump` completo trae los esquemas internos de la nube (`auth`, `storage`, `realtime`…), que chocan con los del self-hosted |
| **Datos** (usuarios + tablas) | `pg_dump --data-only` de `auth.users`, `auth.identities`, `public.*` | Los usuarios conservan su contraseña (hash bcrypt) |
| **Fotos** | Se bajan de la nube y se suben al local por la API de Storage | La base solo guarda la metadata; los archivos viven aparte |
| **Cambio del sitio** | Editar `.env` y `docker compose up -d` | El sitio lee la URL de Supabase al arrancar: no hay que recompilar |

## Antes del día (sin ventana de mantenimiento)

En la VM 150, con el checklist de la sección 8 de la bitácora hecho (Debian,
Docker, `postgresql-client` 17, Supabase self-hosted levantado y túnel):

1. **Supabase self-hosted** (`supabase/docker/.env`): además de los secretos propios,
   ```
   SUPABASE_PUBLIC_URL=https://api-lab.moonsystem.site
   API_EXTERNAL_URL=https://api-lab.moonsystem.site
   SITE_URL=https://lab.moonsystem.site
   DISABLE_SIGNUP=true
   ```
   y `docker compose up -d` para aplicarlo. Ver `deploy/cloudflared/README.md`.

2. **El sitio corriendo contra la nube** (todavía):
   ```
   git clone <repo> lab && cd lab
   cp .env.ejemplo .env          # llenar con la URL y la llave de la NUBE
   docker compose up -d --build
   ```
   Comprobar `https://lab.moonsystem.site` desde datos del celular, y `/diagnostico`.

3. **Credenciales de la migración:**
   ```
   cp migracion/.env.migracion.ejemplo migracion/.env.migracion   # llenar
   ```

4. **Estructura en local:**
   ```
   ./migracion/1-preparar-local.sh
   ```
   Debe terminar mostrando 6 políticas RLS y `equipos,ubicaciones` en Realtime.

## El día: ventana de mantenimiento

Anotar la hora de cada paso en la tabla de abajo.

| # | Comando | Qué hace |
|---|---|---|
| 2 | `./migracion/2-congelar-nube.sh` | **Empieza la ventana.** Los usuarios siguen viendo todo, pero no pueden guardar |
| 3 | `./migracion/3-exportar-nube.sh` | Huella de la nube + volcado de datos a `migracion/salida/` |
| 4 | `./migracion/4-importar-local.sh` | Carga los datos en local, en una sola transacción |
| 5 | `./migracion/5-copiar-fotos.sh` | Copia los archivos del bucket |
| 6 | `./migracion/6-verificar.sh` | Compara las huellas: **todo debe coincidir** |
| 7 | Cambiar el sitio (abajo) | **Termina la ventana** |

### 7. Cambiar el sitio a la base local

En el `.env` del sitio (ver `.env.ejemplo`, etapa 2):

```
SUPABASE_URL=http://192.168.150.50:8000
SUPABASE_PUBLIC_URL=https://api-lab.moonsystem.site
SUPABASE_PUBLISHABLE_KEY=<ANON_KEY del self-hosted>
```

```
docker compose up -d      # recrea el contenedor con el .env nuevo (segundos)
```

El encabezado del sitio muestra el host de la base: debe decir `192.168.150.50:8000`.

### 8. Pruebas después del cambio (desde datos del celular)

- [ ] Cada usuario entra **con su contraseña de siempre** (las sesiones abiertas se pierden: el JWT secret es otro).
- [ ] Cada usuario ve **sus mismos 5 equipos**, y no los de los demás (RLS).
- [ ] Las fotos abren (vienen de `api-lab.moonsystem.site`).
- [ ] Crear / editar / borrar funciona, con foto.
- [ ] Realtime: cambio en una pestaña → la otra se actualiza sola ("En vivo" en verde).
- [ ] `/diagnostico`: IP de salida `45.174.110.36`, llegó por Cloudflare, base local.
- [ ] Studio **no** abre desde fuera: `https://api-lab.moonsystem.site/` → 404.

## Plan de regreso

Si algo falla en el paso 6, 7 u 8: la nube sigue intacta (solo congelada).

```
# en el .env del sitio: volver a la URL y la llave de la nube
docker compose up -d
./migracion/2-congelar-nube.sh --deshacer
```

## Tiempos medidos

| Paso | Inicio | Fin | Duración | Notas |
|---|---|---|---|---|
| 2 Congelar | | | | |
| 3 Exportar | | | | |
| 4 Importar | | | | |
| 5 Fotos | | | | |
| 6 Verificar | | | | |
| 7 Cambiar sitio | | | | |
| **Ventana total** | | | | |

## Cosas a vigilar

- **Columnas de `auth.users`**: si la versión de GoTrue del self-hosted es más vieja que la
  de la nube, el `COPY` puede fallar por una columna que no existe en local. El paso 4 es
  una sola transacción: si falla, no queda nada a medias. Solución: actualizar las imágenes
  del self-hosted (`docker compose pull`).
- **Fotos subidas durante la ventana**: congelar quita permisos sobre las tablas, pero Storage
  sigue aceptando archivos. Un archivo subido en ese rato quedaría huérfano (sin equipo). Para
  el laboratorio no importa; para Moonsystem, poner la app en modo mantenimiento.
- **`migracion/salida/`** guarda los hashes de las contraseñas: está en `.gitignore`.
  Borrarla al terminar (`rm -r migracion/salida`).
- **Llaves**: el self-hosted usa la `ANON_KEY` (JWT) en lugar de `sb_publishable_...`. El sitio
  acepta las dos.

## Referencia: huella de la nube (2026-12-16)

| Tabla | Filas |
|---|---|
| auth.users | 3 |
| auth.identities | 3 |
| public.ubicaciones | 8 |
| public.equipos | 15 (5 por usuario) |
| equipos con foto | 0 (pendiente: se suben a mano) |
| storage (fotos-equipos) | 0 |
| políticas RLS public | 6 |
| tablas en Realtime | equipos, ubicaciones |
