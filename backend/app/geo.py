import ipaddress
import logging
import os
from functools import lru_cache

import maxminddb

logger = logging.getLogger(__name__)

GEOIP_DB_PATH = os.environ.get("GEOIP_DB_PATH", "/opt/geoip/dbip-country-lite.mmdb")


@lru_cache(maxsize=1)
def _reader() -> maxminddb.Reader | None:
    try:
        return maxminddb.open_database(GEOIP_DB_PATH)
    except (FileNotFoundError, maxminddb.InvalidDatabaseError):
        logger.warning(
            "Base GeoIP no disponible en %s: las visitas se guardan sin país",
            GEOIP_DB_PATH,
        )
        return None


def country_for_ip(ip: str | None) -> str | None:
    """Código ISO 3166-1 alfa-2 del país de la IP, o None si no se sabe."""
    if not ip:
        return None
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return None
    if not addr.is_global:
        return None
    reader = _reader()
    if reader is None:
        return None
    record = reader.get(str(addr))
    if not isinstance(record, dict):
        return None
    code = record.get("country", {}).get("iso_code")
    return code if isinstance(code, str) and len(code) == 2 else None
