#!/usr/bin/env bash
# Inventario de lo instalado en la VM 150 (laboratorio). No imprime secretos.
# Uso en la VM:  bash ~/sitio-lab/deploy/vm150/inventario.sh > inventario.txt
set -uo pipefail
t() { printf '\n== %s ==\n' "$*"; }

t "Sistema"
hostnamectl 2>/dev/null | grep -E 'Static hostname|Operating System|Kernel' || uname -a
ip -4 -br addr show scope global
echo "DNS: $(grep -m1 '^nameserver' /etc/resolv.conf)"
echo "Disco /: $(df -h / | awk 'NR==2{print $3" usados de "$2}')   RAM: $(free -h | awk '/Mem/{print $2}')"

t "Usuarios con shell y grupos"
getent passwd | awk -F: '$3>=1000 && $7 !~ /nologin|false/ {print $1}' | while read -r u; do echo "$u: $(id -nG "$u")"; done

t "Paquetes instalados a mano (apt)"
apt-mark showmanual | sort | tr '\n' ' '; echo

t "Versiones"
for c in docker cloudflared psql pg_dump git curl; do
  printf '%-12s %s\n' "$c" "$(command -v "$c" >/dev/null && "$c" --version 2>&1 | head -1 || echo 'no instalado')"
done
docker compose version 2>/dev/null

t "Repositorios apt extra"
ls /etc/apt/sources.list.d/

t "Servicios"
for s in ssh docker containerd cloudflared qemu-guest-agent; do
  printf '%-18s %s / %s\n' "$s" "$(systemctl is-enabled "$s" 2>/dev/null)" "$(systemctl is-active "$s" 2>/dev/null)"
done

t "Contenedores"
docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'

t "Imágenes"
docker images --format 'table {{.Repository}}:{{.Tag}}\t{{.Size}}'

t "Volúmenes de Docker"
docker volume ls --format '{{.Name}}'

t "Puertos escuchando"
sudo ss -tlnp 2>/dev/null | awk 'NR>1{print $4, $6}' | sed -E 's/users:\(\("([^"]+)".*/\1/' | sort -u

t "Carpetas en el home"
ls -la ~ | awk 'NR>3{print $1, $NF}'
