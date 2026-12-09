# Operación del servidor (droplet)

Guía para acceder al droplet que crea Terraform (`terraform/environments/<env>`), consultar la base de datos y hacer cambios de configuración sin recrear el servidor.

Los ejemplos usan el ambiente `dev`. Para `prod`, cambiá la carpeta del ambiente.

## Datos de conexión

| Dato | Dónde obtenerlo |
|---|---|
| IP del droplet | `terraform -chdir=terraform/environments/dev output droplet_ip` |
| Usuario SSH | `root` (con la llave SSH registrada en `ssh_fingerprint`) |
| Ruta de la app | `/opt/app` |
| Variables de entorno | `/opt/app/.env` |
| Usuario / base Postgres | `app` / `appdb` (valores por defecto de `docker-compose.db.yml`) |
| Contraseña Postgres | `POSTGRES_PASSWORD` en `/opt/app/.env`, o el campo `result` de `terraform -chdir=terraform/environments/dev state show random_password.postgres` |

Todos los comandos `docker compose` en el droplet usan los mismos archivos que el deploy:

```bash
cd /opt/app
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.db.yml <comando>
```

## Ver los datos de Postgres

Postgres corre como el servicio `db` dentro del droplet y **no publica ningún puerto**: no es accesible desde internet. Hay dos formas de entrar.

### Opción 1: `psql` dentro del contenedor

```bash
ssh root@<IP_DROPLET>
cd /opt/app
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.db.yml exec db psql -U app -d appdb
```

No pide contraseña. Comandos útiles: `\dt` (tablas), `\d tabla` (columnas), `\x` (vista vertical), `\q` (salir).

### Opción 2: cliente gráfico (DBeaver, pgAdmin, etc.) con túnel SSH

No hace falta cambiar nada en el droplet ni en el firewall: el túnel usa el puerto 22 y llega a la IP interna del contenedor por la red de Docker.

1. En el droplet, obtené la IP interna del contenedor `db`:

   ```bash
   cd /opt/app
   docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' \
     $(docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.db.yml ps -q db)
   ```

2. En tu máquina, abrí el túnel y dejá la terminal abierta (no muestra nada, es normal):

   ```bash
   ssh -N -L 5433:<IP_CONTENEDOR>:5432 root@<IP_DROPLET>
   ```

3. En el cliente conectate a:

   | Campo | Valor |
   |---|---|
   | Host | `localhost` |
   | Port | **`5433`** |
   | Database | **`appdb`** |
   | Usuario | `app` |
   | Contraseña | `POSTGRES_PASSWORD` del droplet (sin comillas) |

**Alternativa en DBeaver:** en la pestaña *SSH* activá *Use SSH Tunnel* (host = IP del droplet, puerto 22, usuario `root`, autenticación *Public Key* con tu llave privada) y en *General* poné Host = IP del contenedor, Port = `5432`, Database = `appdb`. Así no hace falta abrir el túnel en una terminal aparte.

> ⚠️ **Usá el puerto 5433, no el 5432.** El modo desarrollo (`docker compose up`) publica un Postgres local en `localhost:5432`. Si el cliente apunta a 5432 se conecta a ese Postgres local y falla con `password authentication failed for user "app"`.

> La IP interna del contenedor puede cambiar cuando el contenedor se recrea (deploy, `up -d`). Si el cliente deja de conectar, repetí el paso 1.

## Visitas y logs de acceso

Hay dos registros distintos, cada uno para algo:

| | Mapa de visitantes | Logs de acceso de Caddy |
|---|---|---|
| Para qué | Ver de dónde visitan la landing (`/dashboard`) | Auditar tráfico raro: escáneres, ataques, errores |
| Dónde | Tablas `visits` y `visit_salts` en Postgres | Volumen `caddy_logs`, archivo `/var/log/caddy/access.log` |
| Qué cuenta | Solo navegadores que cargan la landing (el frontend hace `POST /api/visits`) | Toda petición que llega a Caddy, incluidos bots |
| Datos personales | No guarda IPs: país + hash que cambia cada día | IPs completas; `Authorization` y `Cookie` quedan como `REDACTED` |
| Retención | Sin límite | Rota a los 50 MiB y borra a los 30 días |

### Consultar las visitas en Postgres

```sql
-- visitas por país en los últimos 30 días
SELECT country_code, count(*) AS visitas, count(DISTINCT visitor_hash) AS visitantes
FROM visits WHERE visited_at > now() - interval '30 days'
GROUP BY 1 ORDER BY 2 DESC;
```

La API equivalente es `GET /api/stats/countries?days=30` (pide el mismo usuario y contraseña que `/dashboard`).

El país sale de la base gratuita DB-IP Lite, que se descarga al construir la imagen del backend. Para actualizarla basta con volver a publicar la imagen (cualquier push a `backend/**`).

### Reporte de tráfico (GoAccess)

`https://<dominio>/dashboard/logs` (o el enlace **Logs de tráfico** del dashboard, con la misma clave) muestra un reporte de GoAccess armado con los logs de Caddy: IPs con más peticiones y su país, rutas 404 (escáneres buscando `/wp-admin`, `/.env`…), códigos 401/403/500, bots, navegadores y tráfico por hora.

- Lo genera el servicio `goaccess` ([goaccess/generate.sh](../goaccess/generate.sh)) **cada 10 minutos**: recargá la página para ver el último. Mientras no haya logs, la ruta responde 404.
- GoAccess solo corre unos segundos por ciclo y tiene un tope de 256 MB de RAM (`mem_limit`).
- Intervalo y zona horaria: `REPORT_INTERVAL` y `REPORT_TZ` en `docker-compose.prod.yml`.
- Si algo no se ve: `docker compose ... logs --tail 20 goaccess`.

### Leer los logs de Caddy

Los logs son JSON, una línea por petición. En el droplet, instalá `jq` una vez (`apt-get install -y jq`) y definí un alias:

```bash
cd /opt/app
alias caddylog='docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.db.yml exec -T caddy cat /var/log/caddy/access.log'
```

Consultas útiles:

```bash
# últimas 20 peticiones: IP, código, método y ruta
caddylog | tail -n 20 | jq -r '[.request.client_ip, .status, .request.method, .request.uri] | @tsv'

# IPs con más peticiones
caddylog | jq -r '.request.client_ip' | sort | uniq -c | sort -rn | head -20

# rutas que dieron 404 (típico de escáneres buscando /wp-admin, /.env, etc.)
caddylog | jq -r 'select(.status == 404) | .request.uri' | sort | uniq -c | sort -rn | head -20

# intentos fallidos de login al dashboard o la API protegida
caddylog | jq -r 'select(.status == 401) | [.request.client_ip, .request.uri] | @tsv' | sort | uniq -c | sort -rn

# seguir en vivo
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.db.yml exec caddy tail -f /var/log/caddy/access.log
```

`cat` solo lee el archivo actual; los rotados quedan como `access-<fecha>.log` en la misma carpeta (`exec caddy ls /var/log/caddy`).

## Cambiar la contraseña del `/dashboard`

Caddy protege `/dashboard` con basicauth usando `DASHBOARD_USER` y `DASHBOARD_PASS_HASH` del `.env` del droplet.

1. Generá el hash de la nueva contraseña (en el droplet):

   ```bash
   docker run --rm caddy:2-alpine caddy hash-password --plaintext 'NuevaPassword'
   ```

2. En `/opt/app/.env`, reemplazá el valor **entre comillas simples**:

   ```
   DASHBOARD_PASS_HASH='$2a$14$...'
   ```

   Sin comillas, Docker Compose interpreta los `$` del hash bcrypt como variables, el hash queda truncado (aparece el warning `The "..." variable is not set`) y ninguna contraseña funciona.

3. Recreá Caddy (`restart` no relee el `.env`) y verificá el valor:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.db.yml up -d caddy
   docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.db.yml exec caddy printenv DASHBOARD_PASS_HASH
   ```

4. Actualizá también `dashboard_pass_hash` en `terraform.tfvars` en cada máquina, para que quede igual que la contraseña real del servidor.

## Cambios en `user_data` y Terraform

El script `terraform/modules/compute/scripts/deploy.sh.tftpl` se ejecuta **una sola vez, al crear el droplet**, y es el que escribe `/opt/app/.env`. Por eso el droplet tiene `lifecycle { ignore_changes = [user_data] }`:

- Cambiar variables que solo van al script (`dashboard_pass_hash`, `github_token`, `domain`, ...) **no actualiza el servidor existente**: hay que cambiarlas a mano en `/opt/app/.env` como se describe arriba.
- Para aplicar cambios del script recreando el droplet (⚠️ se pierden los datos de Postgres guardados en él):

  ```bash
  terraform -chdir=terraform/environments/dev apply -replace=module.compute.digitalocean_droplet.this
  ```

## Trabajar desde otra máquina

El estado de Terraform es local y `terraform.tfstate` y `terraform.tfvars` están en `.gitignore`: no viajan con git.

1. Copiá por un medio privado (no git ni chat) `terraform.tfstate` y `terraform.tfvars` a `terraform/environments/<env>/`.
2. Corré `terraform init` en esa carpeta.
3. Corré `terraform plan`: debe decir `No changes. Your infrastructure matches the configuration.`
   - Si propone crear recursos que ya existen, falta o no coincide el `terraform.tfstate`. **No hagas `apply`.**
   - Si propone reemplazar el droplet, alguna variable de `terraform.tfvars` difiere entre máquinas.

No trabajes desde dos máquinas a la vez con estados locales distintos: se desincronizan.
