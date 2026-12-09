#!/bin/sh
# Genera el reporte HTML de tráfico a partir de los logs de acceso de Caddy.
# Corre en ciclo: GoAccess procesa los logs, escribe el HTML y termina; el
# contenedor solo queda esperando (sleep) hasta la siguiente corrida.
#
#   /logs    logs de Caddy (solo lectura): access.log + rotados access-*.log.gz
#   /report  index.html que sirve Caddy en /dashboard/logs
#   /data    base GeoIP descargada (DB-IP Lite, CC BY 4.0, https://db-ip.com)
set -u

INTERVAL="${REPORT_INTERVAL:-600}"
TZ_NAME="${REPORT_TZ:-America/Mexico_City}"
GEOIP_DB=/data/dbip-country-lite.mmdb
GEOIP_URL=https://download.db-ip.com/free/dbip-country-lite
BACK_LINK="<a href='/dashboard' style='position:fixed;right:16px;bottom:16px;z-index:9999;padding:8px 14px;border-radius:8px;background:#7c3aed;color:#fff;font:600 14px system-ui,sans-serif;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.35)'>← Dashboard</a>"

# Descarga la base de países si falta o tiene más de 35 días. Si falla, el
# reporte se genera igual, solo que sin países.
update_geoip() {
  if [ -s "$GEOIP_DB" ] && [ -z "$(find "$GEOIP_DB" -mtime +35)" ]; then
    return
  fi
  month=$(date -u +%Y-%m)
  if wget -q -O /tmp/geo.mmdb.gz "$GEOIP_URL-$month.mmdb.gz" \
    && gunzip -c /tmp/geo.mmdb.gz > /tmp/geo.mmdb; then
    mv /tmp/geo.mmdb "$GEOIP_DB"
    echo "GeoIP actualizada ($month)"
  else
    echo "No se pudo descargar GeoIP de $month; se reintenta en la próxima corrida"
  fi
  rm -f /tmp/geo.mmdb.gz /tmp/geo.mmdb
}

# Rotados (comprimidos) primero y el actual al final, en orden cronológico.
read_logs() {
  for f in /logs/access-*.log.gz; do
    [ -e "$f" ] && zcat "$f"
  done
  [ -e /logs/access.log ] && cat /logs/access.log
}

while true; do
  update_geoip

  if [ -s /logs/access.log ] || ls /logs/access-*.log.gz >/dev/null 2>&1; then
    set -- --log-format=CADDY --tz="$TZ_NAME" \
      --html-report-title="Tráfico del sitio" \
      --html-prefs='{"theme":"darkPurple","perPage":20}' \
      -o /report/.index.html
    [ -s "$GEOIP_DB" ] && set -- "$@" --geoip-database="$GEOIP_DB"

    # Se escribe a un archivo temporal y se renombra: Caddy nunca sirve un
    # reporte a medio escribir.
    if read_logs | goaccess - "$@" >/dev/null 2>/tmp/goaccess.err; then
      # El HTML de GoAccess no tiene forma de volver: se inserta un enlace fijo.
      sed -i "s|<body>|<body>$BACK_LINK|" /report/.index.html
      mv /report/.index.html /report/index.html
      echo "$(date -u +%FT%TZ) reporte generado"
    else
      echo "$(date -u +%FT%TZ) error al generar el reporte:"
      cat /tmp/goaccess.err
    fi
  else
    echo "$(date -u +%FT%TZ) todavía no hay logs de acceso"
  fi

  sleep "$INTERVAL"
done
