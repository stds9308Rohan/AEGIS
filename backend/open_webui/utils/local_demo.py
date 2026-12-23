import ipaddress
from urllib.parse import urlsplit

from fastapi import Request

from open_webui.env import AEGIS_LOCAL_DEMO, WEBUI_AUTH, WEBUI_AUTH_TRUSTED_EMAIL_HEADER

AEGIS_LOCAL_DEMO_EMAIL = 'aegis.local.demo@localhost'
AEGIS_LOCAL_DEMO_NAME = 'AEGIS Local Demo'

_LOCAL_HOSTNAMES = {'localhost', 'localhost.localdomain'}
_ALLOWED_FETCH_SITES = {'same-origin', 'same-site', 'none'}


def _is_loopback_hostname(hostname: str | None) -> bool:
    if not hostname:
        return False
    value = hostname.strip().strip('[]')
    if value.lower() in _LOCAL_HOSTNAMES:
        return True
    try:
        address = ipaddress.ip_address(value)
    except ValueError:
        return False
    if address.is_loopback:
        return True
    return isinstance(address, ipaddress.IPv6Address) and bool(
        address.ipv4_mapped and address.ipv4_mapped.is_loopback
    )


def _parse_hostname(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return urlsplit(f'//{value.strip()}').hostname
    except ValueError:
        return None


def _header_entries(value: str) -> list[str]:
    return [entry.strip() for entry in value.split(',') if entry.strip()]


def local_demo_enabled() -> bool:
    return bool(AEGIS_LOCAL_DEMO and WEBUI_AUTH and not WEBUI_AUTH_TRUSTED_EMAIL_HEADER)


def is_local_demo_request(request: Request) -> bool:
    if not local_demo_enabled():
        return False

    client = request.client
    if not client or not _is_loopback_hostname(client.host):
        return False

    if not _is_loopback_hostname(_parse_hostname(request.headers.get('host'))):
        return False

    forwarded_host = request.headers.get('x-forwarded-host')
    if forwarded_host is not None:
        entries = _header_entries(forwarded_host)
        if not entries or not all(_is_loopback_hostname(_parse_hostname(entry)) for entry in entries):
            return False

    forwarded_for = request.headers.get('x-forwarded-for')
    if forwarded_for is not None:
        entries = _header_entries(forwarded_for)
        if not entries or not all(_is_loopback_hostname(entry) for entry in entries):
            return False

    real_ip = request.headers.get('x-real-ip')
    if real_ip is not None:
        entries = _header_entries(real_ip)
        if not entries or not all(_is_loopback_hostname(entry) for entry in entries):
            return False

    if request.headers.get('forwarded') is not None:
        return False

    fetch_site = request.headers.get('sec-fetch-site')
    if fetch_site is not None and fetch_site.strip().lower() not in _ALLOWED_FETCH_SITES:
        return False

    origin = request.headers.get('origin')
    if origin is not None:
        try:
            parsed_origin = urlsplit(origin)
        except ValueError:
            return False
        if parsed_origin.scheme not in {'http', 'https'} or not _is_loopback_hostname(parsed_origin.hostname):
            return False

    return True
