# Bitácora del servidor Proxmox

Última actualización: 2026-12-16

> **Para quien retome esto (persona o chat nuevo):** aquí está todo el contexto. La sección 0 explica **qué queremos lograr y por qué**. Las secciones 1 a 7 explican **qué ya está hecho**. Antes de proponer algo, lee las reglas de la sección 0.6.

---

## 0. Qué queremos hacer (objetivo y plan)

### 0.1 Quiénes somos y qué hay hoy

**Moonsystem** es un ISP pequeño en México, con clientes de **fibra (GPON)** e **inalámbricos de IP fija**. Hoy la operación está repartida así:

| Pieza | Dónde corre hoy |
|---|---|
| App de gestión **Moonsystem** (Next.js): mapa de red, clientes, órdenes, Caja, cortes | **Vercel** |
| Base de datos de Moonsystem | **Supabase en la nube** (Postgres 17.6) |
| **SaaSventa**: punto de venta, app web y app de escritorio (.exe) | **Vercel** + otro proyecto de **Supabase en la nube** |
| Proxy hacia el MikroTik, túnel Cloudflare, crons de la app, worker de la OLT, respaldos, Zabbix/Grafana/Uptime Kuma/Dozzle | **Debian físico** en `192.168.115.5` (oficina Cachi) |
| Router principal | **MikroTik CCR2004-16G-2S+** (RouterOS 7.24.4) |
| OLT | **V-SOL** `gpon-moon-system`, `192.168.36.2` (VLAN 9) |

Cómo se conectan:

- La app en Vercel no habla directo con el MikroTik. Pasa por un **proxy en el Debian**, publicado con **Cloudflare Tunnel** en `proxy.moonsystem.site`. Es un Express con pm2 en el puerto 3050, que se autentica con un token Bearer.
- Los **crons** de la app (reactivar programados, renta pendiente, avisos de vencimiento) los dispara el Debian desde `/etc/cron.d/moonsystem`, no Vercel.
- El dominio es **moonsystem.site** y se administra en **Cloudflare**.

### 0.2 Objetivo final

**Traer todo a un servidor propio en la oficina**: el HP Pro Mini con **Proxmox**, con una VM por función. Así dejamos de depender de Vercel y de Supabase en la nube, y la app queda en la misma red que el MikroTik, la OLT y el futuro FreeRADIUS.

| VM | IP | Qué llevará |
|---|---|---|
| `infra` (105) | .150.5 | Lo que hoy hace el Debian viejo: proxy MikroTik, cloudflared, crons, worker OLT, respaldos |
| `monitoreo` (106) | .150.6 | Zabbix, Grafana, Uptime Kuma, Dozzle, syslog |
| `moonsystem` (110) | .150.10 | **Supabase self-hosted** (código abierto, Docker) + la app Moonsystem en Docker |
| `saasventa` (111) | .150.11 | SaaSventa (su propio Supabase self-hosted + app) |
| `radius` (115) | .150.15 | **FreeRADIUS**: autenticación PPPoE, velocidad y cortes |

**Orden previsto:** infra → monitoreo → moonsystem → saasventa → radius. El Debian viejo **no se apaga** hasta que su reemplazo haga todo y esté probado.

### 0.3 Proyectos que dependen de este servidor

- **FreeRADIUS / PPPoE.** Hoy la velocidad de cada cliente se controla con colas simples fijas por IP en el CCR, y se desfasan cuando cambia la IP. La meta es que RADIUS entregue la velocidad (`Mikrotik-Rate-Limit`) y haga corte y cambio de plan por **CoA**, con la app como **única fuente de verdad**.
  - Fase 1: unos 72 clientes PPPoE de GPON.
  - Fase 2: unos 530 inalámbricos, que pasarían a PPPoE poco a poco.
  - FreeRADIUS leerá la base de la VM moonsystem con un rol de solo lectura.
  - Si RADIUS se cae, los clientes nuevos o reconectados se quedan sin internet. Por eso necesita UPS y un plan de respaldo.
- **Otros ISPs (clientes de la app).** Cada empresa tiene su propia instalación: una VM con Docker y su Supabase. El primero no tiene IP pública: le damos internet por un enlace dedicado y su MikroTik se conecta por **WireGuard** a su VM. La convención de túneles es `10.77.N.0/30`, con la VM en `.1` y el MikroTik en `.2`. Esas VMs van en `.150.2x`.

### 0.4 Datos útiles para dimensionar

- **Base de Moonsystem:** unos 40 MB, 11 usuarios de auth y **2.8 GB de Storage** (1136 archivos). Usa **Realtime** y **Storage**. No usa Edge Functions, pg_cron ni pg_net.
- **SaaSventa:** la app de escritorio tiene fija la URL `saa-sventa.vercel.app`. Si cambia el dominio, hay que **recompilar el .exe**.
- **Las migraciones de Moonsystem no se aplican con `supabase db push`**, porque hay prefijos duplicados. Hay un script propio (`deploy/migrar.sh`) en el repositorio de la app.

### 0.5 Etapa actual: laboratorio (hasta cambiar discos)

Van a cambiar los discos por un **M.2 y un SSD de 1 TB**, y eso obliga a reinstalar Proxmox. Mientras tanto **no se migra nada de producción**: solo laboratorios desechables.

**Primer laboratorio (siguiente paso): ensayo de migración nube → local**

**Quién hace qué:**

- **Eduardo** prepara el servidor: VM 150, Debian, Docker, Supabase self-hosted, cloudflared y acceso para su compañero.
- **El compañero** hace la página y el proyecto de Supabase en la nube (Parte A).
- **Parte A: hecha (2026-12-16).** El sitio y la base en la nube funcionan. Detalle en la sección 9.
- **VM 150: lista (2026-12-16).** Debian 13, Docker, Supabase self-hosted con secretos propios y túnel de Cloudflare (`lab` y `api-lab`). Ver la sección 8.
- **Parte B: ensayo de migración hecho (2026-12-16).** Datos, usuarios (con su contraseña) y fotos pasaron de la nube al self-hosted con huellas idénticas. Tiempos, problemas y lecciones en la sección 9.

La idea es practicar, con un sitio de prueba, **exactamente lo que después haremos con Moonsystem y SaaSventa**: pasar una base que vive en **Supabase en la nube** a **Supabase self-hosted** en el Proxmox, sin perder datos, usuarios ni archivos.

**Parte A: el sitio de prueba, con la base en Supabase en la nube**

- Crear un **proyecto nuevo y gratuito en Supabase en la nube**, solo para el laboratorio. **No se usan ni se tocan** los proyectos reales de Moonsystem o SaaSventa.
- Hacer un sitio web **muy básico, full stack**, que use lo mismo que usa Moonsystem, para que el ensayo sirva:
  - **Auth:** inicio de sesión con correo y contraseña, con 2 o 3 usuarios de prueba.
  - **Tablas con un CRUD sencillo:** por ejemplo, equipos con nombre, IP y notas. Debe haber al menos una relación (por ejemplo, equipos → ubicaciones) y **RLS** activado con políticas.
  - **Storage:** subir una foto por equipo a un bucket.
  - **Realtime:** que la lista se actualice sola al cambiar algo en otra pestaña.
- Cargar **datos de prueba** suficientes para notar si algo se pierde: cientos de filas y varias fotos.
- El sitio puede correr en la VM 150 y publicarse con el subdominio, o primero en local mientras se arma.

**Parte B: migrar esa base a Supabase self-hosted (la práctica)**

1. **Preparar el destino:** en la VM 150 (`192.168.150.50`), Debian 13 + Docker + Supabase self-hosted con el `docker compose` oficial, con secretos propios y Studio solo en la LAN.
2. **Congelar escrituras** en la nube durante la migración: es una ventana de mantenimiento corta. Medir cuánto dura.
3. **Exportar de la nube:**
   - roles;
   - esquema: tablas, funciones, triggers, políticas RLS;
   - datos, **incluyendo el esquema `auth`** (usuarios con su contraseña cifrada) y la metadata de `storage`.
   - Herramientas: `supabase db dump` o `pg_dump`.
4. **Importar en local** en ese orden: roles → esquema → datos. Revisar errores de extensiones o de roles que solo existen en la nube.
5. **Copiar los archivos de Storage.** La base solo guarda la metadata: los archivos se bajan del bucket de la nube y se suben al local, con las mismas rutas.
6. **Cambiar el sitio a la base local:** nueva URL y nuevas llaves (`anon` y `service_role`). Como el `JWT_SECRET` es distinto, las sesiones abiertas se pierden y hay que volver a iniciar sesión. Las contraseñas sí siguen funcionando.
7. **Verificar:**
   - conteo de filas por tabla, nube contra local;
   - que los usuarios entren con su contraseña de siempre;
   - que las fotos abran;
   - que RLS siga filtrando;
   - que Realtime funcione.
8. **Plan de regreso:** si algo falla, el sitio vuelve a apuntar a la nube, que sigue intacta.
9. **Escribir la receta paso a paso** con los tiempos medidos. Esa receta es la que se usará con Moonsystem: 40 MB de base, 11 usuarios, 2.8 GB de Storage y Realtime.

**Publicación y red (igual que antes)**

- **Dónde:** VM de laboratorio, ID **150**, IP **`192.168.150.50`**.
- **Subdominio:** de `moonsystem.site` en Cloudflare, por ejemplo `lab.moonsystem.site`, con **Cloudflare Tunnel** (cloudflared), sin abrir puertos en el router.
- **Cuidados:**
  - **No exponer Supabase Studio a internet**: solo por la LAN.
  - El sitio queda en internet: solo entra quien tenga usuario.
  - Se puede mostrar en la página la IP con la que sale el servidor (debe ser `45.174.110.36`), para confirmar la salida a internet.

### 0.6 Reglas para trabajar en esto

- **No tocar producción:**
  - El Debian `192.168.115.5`, la app en Vercel, Supabase en la nube, las reglas del CCR y la OLT siguen igual hasta la migración real.
  - La **fase 2** (sección 4) solo se aplica cuando la VM infra ya funcione.
- **Los cambios en el router los aplica la persona a mano.** Se le entrega el script para que lo revise y lo pegue.
- **No usar segmentos que ya existen en el CCR.** Están ocupados, entre otros: 114–118, 124–130, 136–144, 31 y 36. El `192.168.129.0/24` es de clientes.
- **Respuestas en español.**
- Las **contraseñas no se escriben en esta bitácora.**

## Estado actual

| Parte | Estado |
|---|---|
| Red de servidores en el CCR2004 (fase 1) | **Aplicada** |
| Instalación de Proxmox VE | **Hecha**, repositorios configurados y sistema actualizado |
| VM `infra` (105) | **En pausa**; no se migra nada del Debian viejo por ahora |
| Fase 2 (mover reglas de 192.168.115.5 a la red nueva) | **Pendiente**: solo cuando se migre de verdad |
| Cambio de discos (M.2 + SSD de 1 TB) | **Planeado**: obliga a reinstalar Proxmox |
| VM 150 `lab` (laboratorio) | **Funcionando**: Supabase self-hosted + sitio + túnel `lab` / `api-lab.moonsystem.site` |
| Ensayo de migración nube → self-hosted | **Hecho** (2026-12-16): ventana de 14 min 6 s; falta anotar las pruebas finales |

**Decisión (2026-12-15):** mientras no lleguen los discos nuevos, el servidor solo se usa para **laboratorios**. Todo lo que se instale ahora se pierde al cambiar los discos, así que no se mete nada de producción. El Debian viejo (`192.168.115.5`) sigue haciendo todo: proxy MikroTik, cloudflared, crons, worker de la OLT y respaldos.

**Laboratorio en curso:** una página full stack con un CRUD completo, migrada de Supabase en la nube a **Supabase self-hosted** y publicada en un **subdominio de Cloudflare** (túnel). Ver la sección 9.

---

## 1. Hardware

- **Equipo:** HP Pro Mini 400 G9: i7-13700T, 16 GB de RAM, 1 GbE.
- **Disco actual:** NVMe de 256 GB, con Proxmox instalado en `ext4`. La bahía SATA de 2.5" está libre.
- **Cambio planeado:** un M.2 y un SSD de 1 TB. Proxmox se reinstala en el disco nuevo (ver sección 6).
- **Recomendaciones pendientes:**
  - Subir a 32 GB de RAM antes de producción. Con 16 GB va justo: infra 3, monitoreo 3, moonsystem 6, saasventa 2 y radius 1 suman 15 GB, más lo que usa el propio Proxmox.
  - Poner un UPS.
  - Tener respaldo fuera del sitio.

### BIOS (F10)

- *Virtualization Technology (VT-x)* y *VT-d* activados.
- UEFI. Secure Boot puede quedarse activo.
- *After Power Loss: Power On*, para que el servidor arranque solo cuando vuelva la luz.

---

## 2. Red

### Por qué no 192.168.129.0/24

Ese segmento ya está en uso en `ether10` del CCR, con el comentario "SERVICIO ARMANDO PASCUAL":

- Unos 27 clientes con cola simple, de `.2` a `.28`.
- Las antenas y los enlaces de `.230` a `.238`.
- Un `src-nat` propio por `vlan1000_CesarMoonSystem`.

### Segmento elegido

- **Red:** `192.168.150.0/24`
- **Puerto del CCR:** `ether12`. Va a un switch dedicado solo a servidores.
- **Gateway:** `192.168.150.1` (el CCR)
- **DNS:** `45.174.108.252`
- **Sin DHCP:** todas las IPs son fijas.

En el respaldo del 21 de noviembre también estaban libres `ether1`, `ether8` y de `ether13` a `ether16`.

### Plan de IPs

| IP | Equipo | ID de VM |
|---|---|---|
| .1 | CCR2004 (gateway) | — |
| .2 | Proxmox (host). Web en `https://192.168.150.2:8006` | — |
| .5 | VM infra: proxy MikroTik, cloudflared, crons, worker OLT, respaldos | 105 |
| .6 | VM monitoreo: Zabbix, Grafana, Kuma, Dozzle | 106 |
| .10 | VM moonsystem: Supabase self-hosted + app | 110 |
| .11 | VM saasventa | 111 |
| .15 | VM radius (FreeRADIUS) | 115 |
| .2x | Futuras VMs, una por ISP externo | — |
| .50–.59 | Laboratorios (se borran al cambiar discos) | 150–159 |

Convención: el ID de la VM termina en el mismo número que su IP.

---

## 3. Configuración aplicada en el CCR2004 (fase 1)

El script completo, con la fase 2 comentada, está en `~/Documentos/red-servidores-ccr.rsc`.

```
/interface ethernet
set [ find default-name=ether12 ] comment="SERVIDORES PROXMOX (switch)"

/ip address
add address=192.168.150.1/24 comment="SERVIDORES PROXMOX" interface=ether12 network=192.168.150.0

/ip firewall address-list
add address=192.168.150.0/24 comment="Servidores Proxmox" list=redes-servidores
add address=192.168.150.0/24 comment="Servidores Proxmox" list=infraestructura-isp

/ip firewall nat
add action=src-nat chain=srcnat comment="SERVIDORES PROXMOX" dst-address=0.0.0.0/0 out-interface=vlan1000_CesarMoonSystem src-address=192.168.150.0/24 to-addresses=45.174.110.36
```

**Qué hace:**

- Le da al CCR la IP `192.168.150.1` en `ether12`.
- Mete la red nueva en las listas `redes-servidores` (lista nueva) e `infraestructura-isp`. No va en `redes-clientes`, porque son servidores y no clientes.
- Saca la red a internet por `vlan1000_CesarMoonSystem` con la IP pública `45.174.110.36`, igual que las demás redes.
- Los invitados del hotspot no la ven: ya bloquean todo `192.168.0.0/16` con la lista `redes-internas`.
- El CCR enruta entre sus redes, así que desde la oficina (`192.168.115.x`) se llega al panel de Proxmox.

**Para verificar:**

```
/ip address print where interface=ether12
/ip firewall nat print where comment="SERVIDORES PROXMOX"
/interface print where name=ether12        # debe marcar R (running)
```

**Para revertir** (deja el router como estaba antes):

```
/ip firewall nat remove [ find comment="SERVIDORES PROXMOX" ]
/ip firewall address-list remove [ find address="192.168.150.0/24" ]
/ip address remove [ find address="192.168.150.1/24" ]
/interface ethernet set [ find default-name=ether12 ] comment=""
```

### Lo que todavía NO funciona desde la red nueva

Administrar el CCR (API REST por 443 y SSH) desde `.150` todavía no se puede. Hoy solo se permite desde `192.168.115.5` o `192.168.115.0/24`. Se cambia en la fase 2.

---

## 4. Fase 2 (pendiente): dependencias del Debian viejo `192.168.115.5`

Solo se aplica cuando la VM `infra` (`.150.5`) ya haga todo lo que hace el Debian viejo, **antes** de apagarlo. Si se cambia antes, el proxy pierde la API del MikroTik y fallan los cortes y las reactivaciones.

**En el CCR2004:**

| Qué | Hoy | Cambia a |
|---|---|---|
| `www-ssl` available-from (API REST del proxy) | `192.168.115.5/32` | agregar `192.168.150.5/32` |
| Regla filter "443 solo proxy Debian" | `!192.168.115.5` | `!192.168.150.5` |
| `ssh` available-from (puerto 2223) | `192.168.115.0/24` | agregar `192.168.150.0/24` |
| NAT accept puerto 2222 | `192.168.115.5` | `192.168.150.5` |
| SNMP community `zabbix-read` | `192.168.115.5/32` | agregar `192.168.150.6/32` |
| Logging `syslogdebian` | `192.168.115.5` | `192.168.150.6`, src `192.168.150.1` |
| Cola "SERVIDOR WORKER" | `192.168.115.5/32` | `192.168.150.5/32` |

**En la OLT** (`gpon-moon-system`, `192.168.36.2`, firmware V1.4.5R):

| Qué | Hoy | Cambia a |
|---|---|---|
| `login-access-list permit ssh` | solo `192.168.115.5` | agregar `192.168.150.5` (si no, el worker pierde acceso) |
| `syslog server ip` | `192.168.115.5` | `192.168.150.6` |
| `ntp server` | `192.168.115.5` | `192.168.150.5` |

⚠️ **El reloj de la OLT anda mal.** Su respaldo sale guardado el `2022/01/29`, o sea que no está tomando la hora del NTP. Hay que revisarlo con `show clock`.

---

## 5. Instalación de Proxmox (hecha)

| Campo | Valor |
|---|---|
| Disco | NVMe de 256 GB, `ext4` (un solo disco; ZFS no aporta sin espejo y consume RAM) |
| País / zona / teclado | México · `America/Mexico_City` · Latin American |
| Hostname | `pve.moonsystem.lan` |
| IP | `192.168.150.2/24` · gateway `192.168.150.1` · DNS `45.174.108.252` |
| Puente | `vmbr0` sobre el puerto de red del HP: todas las VMs se cuelgan de él |
| Acceso | `https://192.168.150.2:8006` · usuario `root` · realm *Linux PAM* |

La contraseña de root se definió en el instalador. No se guarda en esta bitácora.

### Repositorios

- **Desactivados** (son de pago y sin suscripción dan `401`):
  - `enterprise.proxmox.com/debian/ceph-tentacle`, en `ceph.sources`
  - `enterprise.proxmox.com/debian/pve`, en `pve-enterprise.sources`
- **Activos:** los de Debian (`deb.debian.org`, `security.debian.org`, suite `trixie`).
- **Agregado:** `pve-no-subscription`.
- Después se corrió `apt update && apt full-upgrade -y` y se reinició el equipo.

El aviso "No valid subscription" al entrar al panel es normal.

### Notas

- En el host se entra como `root` y no hay `sudo`. No hace falta.
- Los paquetes de las VMs, como `qemu-guest-agent`, se instalan **dentro de cada VM**, no en el host.

---

## 6. Al cambiar los discos (M.2 + SSD de 1 TB)

Proxmox se reinstala en el disco nuevo. Para que todo lo demás siga igual:

1. Antes de apagar, anota lo que valga la pena conservar de los laboratorios. Lo demás se pierde.
2. Reinstala con **los mismos datos de red de la sección 5**: misma IP `.2`, mismo hostname. Así no hay que tocar nada en el CCR.
3. Decide el uso de cada disco antes de instalar:
   - **Sugerido:** Proxmox y las VMs en el M.2.
   - **El SSD de 1 TB para respaldos:** en *Datacenter → Storage → Add → Directory*, con contenido *VZDump backup*.
4. Repite la sección de repositorios y actualiza.
5. En la BIOS revisa que sigan VT-x, VT-d y *After Power Loss: Power On*.

---

## 7. Pendientes y riesgos

- [ ] Cambio de discos y reinstalación de Proxmox.
- [x] Laboratorio: sitio con base en Supabase en la nube → ensayo de migración a Supabase self-hosted (VM 150, `192.168.150.50`). Hecho el 2026-12-16 (sección 9).
- [ ] Laboratorio: anotar el resultado de las pruebas finales (sección 9).
- [ ] Antes de Moonsystem: medir aparte la copia de 2.8 GB de Storage (en el ensayo solo hubo 0.4 MB).
- [ ] Subir a 32 GB de RAM antes de producción.
- [ ] UPS para el servidor y el switch.
- [ ] Revisar el reloj/NTP de la OLT.
- [ ] Migración real (VM infra → fase 2): pospuesta hasta tener los discos definitivos.
- [ ] Firewall `input` del CCR casi vacío (Winbox en 8252 expuesto a internet). Revisarlo antes de sumar servicios.

---

## 8. VM 150 de laboratorio: preparación

### Checklist

| # | Paso | Estado |
|---|---|---|
| 0 | Bajar el ISO de Debian 13.8.0 netinst a `local (pve)` | ✅ |
| 1 | Crear la VM 150 desde cero, con los datos de la tabla de abajo | ✅ |
| 2 | Instalar Debian 13: IP `192.168.150.50/24`, gw `.1`, DNS `45.174.108.252`, hostname `lab`, solo SSH + utilidades | ✅ (usuario `eduxdev`) |
| 3 | Quitar el ISO de la unidad CD/DVD (Hardware → CD/DVD → *Do not use any media*) | ✅ |
| 4 | Paquetes base: `sudo`, `qemu-guest-agent`, `curl`, `git`, `ca-certificates`, `postgresql-client` | ✅ |
| 5 | Docker (script oficial `get.docker.com`) y el usuario en el grupo `docker` | ✅ |
| 6 | Supabase self-hosted (`docker compose` oficial) en `~/supabase-lab`, con secretos propios (`deploy/supabase/generar-secretos.sh` del repo). Receta y problemas en `deploy/supabase/README.md` | ✅ |
| 7 | Studio accesible solo desde la LAN, en `http://192.168.150.50:8000` | ✅ |
| 8 | Túnel de Cloudflare `lab-vm150` (cloudflared como servicio) con **dos** rutas: `lab` → `:3000` y `api-lab` → `:8000` **solo** rutas de la API. Ver `deploy/cloudflared/README.md` | ✅ |
| 9 | Usuario y acceso SSH para el compañero (falta saber si trabaja desde la oficina o desde fuera) | ⬜ |
| 10 | Clonar el repo del sitio en `~/sitio-lab` (rama `laboratorio-parte-a`), `cp .env.ejemplo .env` (valores de la **nube**) y `docker compose up -d --build` | ✅ |
| 11 | Probar `https://lab.moonsystem.site` desde datos del celular, y `/diagnostico` | ✅ |
| 12 | Migración: seguir `migracion/README.md` del repo | ✅ (ventana de 14 min 6 s) |

### ISO de Debian

- **Archivo:** `debian-13.8.0-amd64-netinst.iso`, de unos 750 MB.
- **URL:** `https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/debian-13.8.0-amd64-netinst.iso`
- **SHA-256:** `3770c7a54890f7574a68a8b402e553806a81d6bccfb379554caad3a9a857931e`
- **Desde el panel:** local (pve) → ISO Images → *Download from URL* → **Query URL** → Download. En *Advanced* se puede poner el hash.
  - ⚠️ El error `url: value does not match the regex pattern` sale cuando la URL se pega con un **espacio o salto de línea invisible**. Se nota porque *File name* se queda en `debian`. Hay que borrar el campo y pegarla limpia.
- **Alternativa por Shell del host:**
  ```
  cd /var/lib/vz/template/iso/
  wget https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/debian-13.8.0-amd64-netinst.iso
  echo "3770c7a54890f7574a68a8b402e553806a81d6bccfb379554caad3a9a857931e  debian-13.8.0-amd64-netinst.iso" | sha256sum -c
  ```
  Al final debe decir `OK`.

### Datos de la VM 150 (Create VM, con *Advanced* marcado)

| Pestaña | Valor |
|---|---|
| General | VM ID `150` · Name `lab` · ✔ Start at boot |
| OS | ISO `debian-13.8.0-amd64-netinst.iso` · Linux `6.x - 2.6 Kernel` |
| System | Machine `q35` · BIOS `SeaBIOS` · ✔ Qemu Agent |
| Disks | `VirtIO Block` · **60 GB** · ✔ Discard |
| CPU | **4** cores · Type `host` |
| Memory | **6144 MB** (Supabase self-hosted levanta unos 12 contenedores; con 4 GB va justo) |
| Network | `vmbr0` · `VirtIO (paravirtualized)` · sin firewall de Proxmox |

### Instalación de Debian (modo texto)

| Pantalla | Valor |
|---|---|
| Idioma / país / teclado | Español · México · Latinoamericano |
| Red | El DHCP falla (no hay DHCP en `.150`): *Configurar la red manualmente* |
| IP / gateway / DNS | `192.168.150.50/24` · `192.168.150.1` · `45.174.108.252` |
| Hostname / dominio | `lab` · `moonsystem.lan` |
| Root | Contraseña **vacía**, para que el usuario use `sudo` |
| Usuario | `eduardo` |
| Particionado | Guiado, todo el disco `/dev/vda`, una sola partición |
| Programas | Solo *SSH server* y *utilidades estándar* (sin escritorio) |
| GRUB | `/dev/vda` |

### Después de instalar (dentro de la VM, `ssh eduxdev@192.168.150.50`)

En la instalación real el usuario quedó como **`eduxdev`** (no `eduardo`): donde abajo dice `eduardo`, usar `eduxdev`.

```
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y qemu-guest-agent curl git ca-certificates postgresql-client
sudo systemctl enable --now qemu-guest-agent
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker eduardo
# salir y volver a entrar, luego:
docker run --rm hello-world
pg_dump --version
```

`pg_dump` es para la práctica de la migración: con él se exporta la base de la nube.

⚠️ Estos comandos van **dentro de la VM** (el prompt dice `eduardo@lab`), no en el host de Proxmox (`root@pve`). En el host no existe `sudo`.

### Inventario: lo que quedó instalado en la VM 150 (2026-12-16)

Sacado en la VM con `bash ~/sitio-lab/deploy/vm150/inventario.sh` (no imprime secretos). Volver a correrlo después de cualquier cambio.

**Sistema**

| Qué | Valor |
|---|---|
| SO | Debian GNU/Linux 13 (trixie), kernel `6.12.122+deb13-amd64`, sin escritorio |
| Hostname / IP | `lab` · `ens18` `192.168.150.50/24`, gw `192.168.150.1`, DNS `45.174.108.252` |
| Usuario | `eduxdev` (grupos: `sudo`, `docker`, más los de defecto). Root sin contraseña |
| Recursos | 4 cores (`host`), RAM 5.8 GiB útiles, disco 56 GB (**15 GB usados**) |
| Redes de Docker | `docker0` 172.17.0.0/16 y dos bridges del compose: 172.18.0.0/16 y 172.19.0.0/16 (solo internas de la VM) |

**Paquetes agregados a la instalación base**

| Paquete | Versión | De dónde | Para qué |
|---|---|---|---|
| `sudo`, `curl` 8.14.1, `git` 2.47.3, `ca-certificates`, `wget` | — | Debian | Base |
| `qemu-guest-agent` | — | Debian | Que Proxmox vea la IP y apague la VM limpio |
| `postgresql-client` (`psql`, `pg_dump`) | 17.12 | Debian | Scripts de migración contra la nube |
| `kitty-terminfo` | — | Debian | Que nano funcione desde la terminal kitty |
| `docker-ce`, `docker-ce-cli`, `containerd.io`, `docker-buildx-plugin`, `docker-compose-plugin` | Docker 29.10.2 · Compose v5.8.1 | `download.docker.com` (`docker.list`, script `get.docker.com`) | Supabase y el sitio |
| `cloudflared` | 2026.12.1 | `pkg.cloudflare.com` (`cloudflared.list`, llave en `/usr/share/keyrings/cloudflare-main.gpg`) | Túnel |

Repos extra en `/etc/apt/sources.list.d/`: `docker.list` y `cloudflared.list`.

**Servicios (systemd)**

| Servicio | Arranque / estado | Nota |
|---|---|---|
| `ssh` | enabled / active | |
| `docker`, `containerd` | enabled / active | Los contenedores vuelven solos al reiniciar |
| `cloudflared` | enabled / active | Túnel `lab-vm150`, creado con `cloudflared service install <token>` |
| `qemu-guest-agent` | static / active | Lo arranca Proxmox por el dispositivo virtio |

**Carpetas en `/home/eduxdev`**

| Carpeta | Qué es |
|---|---|
| `~/supabase` | Clon del repo oficial de Supabase (solo se usó para copiar `docker/`; se puede borrar) |
| `~/supabase-lab` | Supabase self-hosted: `docker-compose.yml`, `.env` con los secretos (y `.env.original`), `volumes/` (datos de Postgres y archivos de Storage) |
| `~/sitio-lab` | Este repo, rama `laboratorio-parte-a`: el sitio (`.env`) y `migracion/` (`.env.migracion`, y `salida/` hasta borrarla) |
| `~/generar-secretos.sh` | Copia del script de secretos (en el repo: `deploy/supabase/generar-secretos.sh`). **No volver a correrlo** |

**Contenedores (todos *healthy*)**

| Contenedor | Imagen | Tamaño imagen |
|---|---|---|
| `supabase-db` | `supabase/postgres:17.6.1.136` | 1.69 GB |
| `supabase-pooler` | `supabase/supavisor:2.10.2` | 1.76 GB |
| `supabase-envoy` | `envoyproxy/envoy:v1.39.6` (puerta de entrada; reemplaza a Kong) | 283 MB |
| `supabase-auth` | `supabase/gotrue:v2.199.0` | 97 MB |
| `supabase-rest` | `postgrest/postgrest:v14.18` | 28 MB |
| `realtime-dev.supabase-realtime` | `supabase/realtime:v2.177.1` | 560 MB |
| `supabase-storage` | `supabase/storage-api:v1.98.7` | 1.48 GB |
| `supabase-imgproxy` | `ghcr.io/imgproxy/imgproxy:v4.0.25` | 371 MB |
| `supabase-meta` | `supabase/postgres-meta:v0.100.1` | 569 MB |
| `supabase-studio` | `supabase/studio:2026.11.30-sha-2135b29` | 1.43 GB |
| `supabase-edge-functions` | `supabase/edge-runtime:v1.79.2` (no se usa) | 1.14 GB |
| `lab-equipos` | `lab-equipos:latest` (compilada en la VM con el `Dockerfile` del repo) | 383 MB |

- Este compose **no** levanta `analytics` (Logflare) ni `vector`: los logs de Supabase no se guardan en Studio.
- Otras imágenes descargadas: `node:24-bookworm-slim` (333 MB, la usa `migracion/5-copiar-fotos.sh`) y `hello-world` (prueba de Docker; se puede borrar).
- Volúmenes con nombre: `supabase_db-config` y `supabase_deno-cache`. Los datos de Postgres y de Storage están en `~/supabase-lab/volumes/`.
- En total, unos 10 GB de imágenes: la mayor parte de los 15 GB usados del disco.

**Puertos que escuchan**

| Puerto | Escucha en | Servicio | Desde internet |
|---|---|---|---|
| 22 | todas (IPv4 e IPv6) | SSH | no |
| 8000 | todas | Supabase (Envoy): Studio + API | solo `/rest`, `/auth`, `/storage`, `/realtime` por `api-lab.moonsystem.site` |
| 5432 / 6543 | todas | Pooler de Postgres (Supavisor) | no |
| 3000 | `127.0.0.1` y `192.168.150.50` | Sitio | sí, por el túnel: `lab.moonsystem.site` |
| 20241 | `127.0.0.1` | Métricas de `cloudflared` | no |

- No se abrió ningún puerto en el router: todo lo público sale por el túnel.
- 8000, 5432 y 6543 quedan abiertos a **toda la LAN**. Si alguien conoce la contraseña de Postgres, puede conectarse a la base desde la LAN. Para el laboratorio está bien; en producción, limitar esos puertos.

**Secretos en la VM (no se escriben aquí):** `~/supabase-lab/.env`, `~/sitio-lab/.env`, `~/sitio-lab/migracion/.env.migracion` y el token del túnel (lo guarda el servicio `cloudflared`).

---

## 9. Laboratorio: sitio y migración (estado)

Repositorio del sitio: el proyecto `prueba` (Next.js 16). Las contraseñas y llaves **no** están en el repo: van en `.env` (ver `.env.ejemplo`).

### Parte A (hecha, 2026-12-16)

- **Supabase en la nube:** un proyecto gratuito solo para el laboratorio, sin relación con Moonsystem ni SaaSventa.
- **Estructura**, en `supabase/migrations/` del repo:
  - `ubicaciones` → `equipos`, con RLS. Cada usuario **solo ve, edita y borra sus propios equipos**; las ubicaciones son compartidas.
  - Bucket privado `fotos-equipos`: cada usuario solo lee y escribe en su carpeta `<uid>/`.
  - Realtime en las dos tablas.
  - `GRANT` explícitos a `authenticated` (lección: los proyectos nuevos de Supabase ya no los dan solos, y sin ellos sale "permission denied for table").
- **Datos:** 3 usuarios, 8 ubicaciones y 5 equipos por usuario (15 en total). Las fotos se suben a mano desde el sitio.
- **Sitio:** inicio de sesión, CRUD con foto, filtros, Realtime y una página `/diagnostico` (IP de salida, ¿llegó por Cloudflare?, base en uso). El encabezado muestra **a qué base apunta**: así se ve el cambio nube → local.

### Decisiones que afectan a la VM 150

- **El sitio lee la URL de Supabase al arrancar**, no al compilar. No se usan variables `NEXT_PUBLIC_*`: Next las incrusta en la compilación. Cambiar de base = editar `.env` y `docker compose up -d`.
- **El navegador también habla con Supabase**, para Realtime y para las fotos (URLs firmadas). Desde fuera de la red, `192.168.150.50:8000` no sirve. Por eso:
  - el sitio usa `SUPABASE_URL` (LAN) en el servidor y `SUPABASE_PUBLIC_URL` en el navegador;
  - el túnel publica `api-lab.moonsystem.site` **solo** con `/rest/v1`, `/auth/v1`, `/storage/v1` y `/realtime/v1`. Studio (`/`) da 404 desde fuera.

### Parte B: ensayo de migración (hecho, 2026-12-16)

Receta completa, explicación de cada script y huellas en `migracion/README.md` del repo.

**Cómo quedó la VM 150:**

| Qué | Dónde |
|---|---|
| Supabase self-hosted | `~/supabase-lab` (compose oficial, ahora con **Envoy** en el puerto 8000 en vez de Kong) |
| Sitio | `~/sitio-lab`, contenedor `lab-equipos` en el puerto 3000 |
| Túnel | `lab-vm150`, servicio `cloudflared`: `lab.moonsystem.site` → `:3000`, `api-lab.moonsystem.site` → `:8000` solo las rutas `/rest`, `/auth`, `/storage` y `/realtime` (`/v1/`) |
| Credenciales de la migración | `~/sitio-lab/migracion/.env.migracion` (fuera del repo) |

**Scripts usados, en orden** (todos en el repo):

| # | Script | Para qué |
|---|---|---|
| — | `deploy/supabase/generar-secretos.sh` | Secretos propios del self-hosted (una sola vez, antes del primer `up`) |
| 0 | `migracion/0-comprobar.sh` | Prueba las credenciales antes de la ventana (agregado **después** del ensayo, por los dos fallos de abajo) |
| 1 | `migracion/1-preparar-local.sh` | Estructura en local con las mismas migraciones del repo |
| 2 | `migracion/2-congelar-nube.sh` | Inicio de la ventana: quita los permisos de escritura en la nube |
| 3 | `migracion/3-exportar-nube.sh` | Huella + `pg_dump --data-only` (usuarios, identities, ubicaciones, equipos) |
| 4 | `migracion/4-importar-local.sh` | Importa en una sola transacción |
| 5 | `migracion/5-copiar-fotos.sh` | Copia el bucket por la API de Storage |
| 6 | `migracion/6-verificar.sh` | Compara huellas nube ↔ local |
| 7 | (a mano) `.env` del sitio + `docker compose up -d` | Cambia el sitio a la base local |

**Resultado:**

- Ventana: **17:19:08 → 17:33:14 = 14 min 6 s**. Exportar: 6 s. Importar: 0 s. Fotos: 2/2 al segundo intento. Casi todo el tiempo se fue en corregir la llave local y editar el `.env` del sitio; los scripts solos tardan segundos.
- Huellas **idénticas** nube ↔ local: 3 usuarios, 3 identities, 8 ubicaciones, 16 equipos, 2 fotos, 6 políticas RLS, Realtime en `equipos` y `ubicaciones`.
- Los usuarios conservan su contraseña: se copió `auth.users` con los hashes.
- El sitio ya apunta a la base local (contenedor `lab-equipos` recreado a las 17:33:14).
- **Pendiente de anotar:** el resultado de las pruebas del paso 8 de `migracion/README.md` (contraseñas, RLS, fotos, Realtime, `/diagnostico`, Studio no expuesto).
- **Pendiente:** borrar `~/sitio-lab/migracion/salida/` (trae los hashes de contraseñas) cuando todo esté probado.

**Problemas del ensayo (todos resueltos):**

| Problema | Causa | Solución |
|---|---|---|
| `supabase-db` unhealthy, variables `POSTGRES_*` sin definir | El `.env` de Supabase no tenía el contenido del ejemplo | `down -v`, borrar `volumes/db/data`, copiar el `.env.example` |
| Secretos de Supabase de defecto | Se levantó sin cambiarlos | `generar-secretos.sh` sobre una base nueva |
| nano: `xterm-kitty` | La VM no conoce esa terminal | `TERM=xterm-256color nano …` |
| `/rest/v1/` con la llave anon da 403 | Supabase reciente no le da a `anon` la descripción de la API | No es error; las tablas sí responden |
| `curl` a `api-lab` da `000` en la PC | Caché DNS de la red local | Esperar; en el celular con datos ya funcionaba |
| `password authentication failed` contra la nube | Contraseña de la **base** equivocada en `NUBE_DB_URL` | Resetear la contraseña de la base (solo letras y números) |
| Fotos: `400 Invalid Compact JWS` | `LOCAL_SECRET_KEY` mal copiada | Poner la `SERVICE_ROLE_KEY` exacta, sin comillas, y repetir el paso 5 |

**Lecciones para Moonsystem:**

- Correr `0-comprobar.sh` el día antes: los dos fallos con la ventana abierta eran de credenciales.
- El tiempo real lo pondrá Storage (2.8 GB, 1136 archivos): medir la copia aparte antes del día.
- Con la nube congelada, repetir un paso (como el 5) no tiene riesgo.
- Al cambiar de base, las sesiones abiertas se pierden (otro `JWT_SECRET`), pero las contraseñas siguen sirviendo.
