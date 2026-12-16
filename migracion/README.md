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
   cp migracion/.env.migracion.ejemplo migracion/.env.migracion   # llenar, sin comillas
   ./migracion/0-comprobar.sh                                       # prueba las 4 credenciales
   ```
   | Variable | De dónde sale |
   |---|---|
   | `NUBE_DB_URL` | Panel de la nube → **Connect → Session pooler**. Usuario `postgres.<ref>` y la contraseña **de la base** (no la de la cuenta). Sin corchetes; si tiene `@ # / : ? %`, resetearla a una solo de letras y números |
   | `NUBE_URL` | `https://<ref>.supabase.co` |
   | `NUBE_SECRET_KEY` | Project Settings → API Keys → **Secret key** (`sb_secret_...`) |
   | `LOCAL_SECRET_KEY` | `SERVICE_ROLE_KEY` del `.env` de Supabase self-hosted (un JWT: empieza con `eyJ`, 2 puntos) |

4. **Estructura en local:**
   ```
   ./migracion/1-preparar-local.sh
   ```
   Debe terminar mostrando 6 políticas RLS y `equipos,ubicaciones` en Realtime.

## Los scripts

Todos se corren desde la raíz del repo clonado en la VM (`~/sitio-lab`) y cargan
`comun.sh`, que lee `.env.migracion` y define `psql_nube` (cliente `psql` 17 de la VM
contra el pooler) y `psql_local` (`docker exec` al contenedor `supabase-db` como
`supabase_admin`).

| Script | Cuándo | Qué hace | ¿Toca la nube? |
|---|---|---|---|
| `0-comprobar.sh` | Antes | Prueba `pg_dump` 17, la conexión a la base de la nube, la llave de Storage de la nube, la base local y la llave de Storage local | Solo lee |
| `1-preparar-local.sh` | Antes | Aplica `supabase/migrations/*.sql` en local (tablas, RLS, GRANTs, bucket, Realtime). Se niega si `public.equipos` ya existe | No |
| `2-congelar-nube.sh` | Inicio ventana | `revoke insert, update, delete` a `authenticated`. Con `--deshacer` los devuelve. Guarda la hora en `salida/inicio-ventana` | **Sí** (permisos) |
| `3-exportar-nube.sh` | Ventana | Huella de la nube → `salida/conteos-nube.txt`; `pg_dump --data-only` de `auth.users`, `auth.identities`, `public.ubicaciones`, `public.equipos` → `salida/datos.sql` (permisos 600) | Solo lee |
| `4-importar-local.sh` | Ventana | Carga `datos.sql` en **una transacción** con `session_replication_role = replica` y ajusta las secuencias (`setval`). Se niega si local ya tiene equipos | No |
| `5-copiar-fotos.sh` | Ventana | Corre `copiar-fotos.mjs` en un contenedor `node:24` temporal: lista el bucket de la nube y sube cada archivo a local con la misma ruta (`x-upsert`: se puede repetir) | Solo lee |
| `6-verificar.sh` | Ventana | Huella local → `salida/conteos-local.txt` y `diff` contra la de la nube. Si hay diferencias, **no cambiar el sitio** | No |
| `conteos.sql` | (lo usan 1, 3 y 6) | Por tabla: filas + md5 del contenido; equipos con foto, objetos del bucket, políticas RLS y tablas en Realtime | — |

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

## Tiempos medidos (ensayo del 2026-12-16)

| Paso | Hora / duración | Notas |
|---|---|---|
| 1 Preparar local | antes de la ventana | 6 políticas RLS, Realtime en `equipos,ubicaciones` |
| 2 Congelar | 17:19:08 | **Inicio de la ventana** |
| 3 Exportar | 6 s | `datos.sql` de 7.5 KB |
| 4 Importar | 0 s | Sin errores de columnas de `auth.users` |
| 5 Fotos (1er intento) | 3.2 s, 0/2 | `400 Invalid Compact JWS`: `LOCAL_SECRET_KEY` mal copiada |
| 5 Fotos (2º intento) | 2/2 | Tras poner la `SERVICE_ROLE_KEY` correcta |
| 6 Verificar | todo coincide | |
| 7 Cambiar sitio | 17:33:14 | **Fin de la ventana**: `docker compose up -d` con el `.env` local |
| **Ventana total** | **14 min 6 s** (17:19:08 → 17:33:14) | Casi todo fue corregir `LOCAL_SECRET_KEY` y editar `.env` a mano. Los scripts solos tardaron segundos |

Datos del ensayo: 3 usuarios, 8 ubicaciones, 16 equipos, 2 fotos (0.4 MB).
Para Moonsystem (2.8 GB, 1136 archivos) el paso 5 será el más largo: medirlo aparte
antes del día, copiando a una base local de prueba.

## Lecciones del ensayo

- **Correr `0-comprobar.sh` antes de congelar.** Los dos fallos del ensayo fueron de
  credenciales: la contraseña de la base de la nube (`password authentication failed`) y
  la llave local (`Invalid Compact JWS`). Los dos los detecta ese script.
- La contraseña de `NUBE_DB_URL` es la de la **base**, se puede resetear sin afectar al
  sitio (el sitio usa la llave publishable).
- El paso 5 se puede repetir: con la nube congelada no pasa nada por reintentar.
- En la PC de trabajo, `curl` a `api-lab` dio `000` justo después de crear las rutas del
  túnel: era la caché DNS de la red (en el celular con datos ya respondía). Esperar unos minutos.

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

## Referencia: huella del ensayo (2026-12-16, nube = local)

| Tabla | Filas | md5 |
|---|---|---|
| auth.users | 3 | `73550e830b19e5176f4d339cc0fd48e0` |
| auth.identities | 3 | `76860591b028f134f698a3b77817f1a3` |
| public.ubicaciones | 8 | `ee8e9ce4984cc129b59726d75dfea872` |
| public.equipos | 16 | `39d50c182b0e0d10b8bb754ca2f46d80` |
| equipos con foto | 2 | |
| storage (fotos-equipos) | 2 | `cea1daaf18239ac1bc133d646692793e` |
| políticas RLS public | 6 | `3b62438ba3e43c9aa2318c48297ad2f7` |
| tablas en Realtime | 2 | equipos, ubicaciones |
