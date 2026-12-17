"""URL shortening via local Kutt (g02u.link) with automatic fallback to the long URL.

- Uses reuse=True so identical target URLs (e.g., shared between Chatwoot's gemini-panel,
  warehouse reminders, copy-link buttons, and WhatsApp shipment messages) always return
  the same existing short link instead of creating duplicates.
- For shipment-focused links, requests a slug with 3 random mixed-case letters plus the
  shipment ID (e.g. kXm195) on first creation; subsequent requests for that shipment reuse
  the already-created link.
- Any network/HTTP/config failure silently falls back to the original long URL.
"""
import json
import os
import re
import secrets
import string
from urllib import error as urllib_error
from urllib import request as urllib_request

SHORT_LINK_RE = re.compile(r'^https://[A-Za-z0-9.-]+/[A-Za-z0-9_-]{3,64}$')
DEFAULT_TIMEOUT = 3.0
MAX_CUSTOM_ATTEMPTS = 3


def generate_shipment_slug(shipment_id):
    prefix = ''.join(secrets.choice(string.ascii_letters) for _ in range(3))
    return f'{prefix}{int(shipment_id)}'


def _post_kutt(api_url, api_key, payload, timeout):
    req = urllib_request.Request(
        api_url,
        method='POST',
        data=json.dumps(payload).encode('utf-8'),
        headers={
            'X-API-KEY': api_key,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'personal-shopper/1.0 (+https://ps.servidorfs.com)',
        },
    )
    with urllib_request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode('utf-8', errors='replace')
    data = json.loads(raw or '{}')
    link = str(data.get('link') or '').strip()
    if link.startswith('http://'):
        link = 'https://' + link[len('http://'):]
    if SHORT_LINK_RE.fullmatch(link):
        return link
    raise RuntimeError('Unexpected Kutt response payload')


def shorten_share_url(target_url, *, shipment_id=None, description=''):
    """Shorten target_url via Kutt; return target_url untouched on any error or when unconfigured."""
    api_url = str(os.getenv('KUTT_API_URL') or '').strip()
    api_key = str(os.getenv('KUTT_API_KEY') or '').strip()
    if not api_url or not api_key or not target_url:
        return target_url
    try:
        timeout = float(os.getenv('KUTT_TIMEOUT', str(DEFAULT_TIMEOUT)))
    except ValueError:
        timeout = DEFAULT_TIMEOUT

    base_payload = {'target': target_url, 'reuse': True}
    clean_desc = str(description or '').strip()
    if clean_desc:
        base_payload['description'] = clean_desc[:250]

    if shipment_id is not None:
        for _ in range(MAX_CUSTOM_ATTEMPTS):
            payload = {**base_payload, 'customurl': generate_shipment_slug(shipment_id)}
            try:
                return _post_kutt(api_url, api_key, payload, timeout)
            except urllib_error.HTTPError as exc:
                # 400 on customurl collision: retry with a fresh 3-letter random prefix.
                if exc.code == 400:
                    continue
                return target_url
            except Exception:
                return target_url
        # After rare customurl collisions, fall back to a Kutt-generated slug before giving up.
        try:
            return _post_kutt(api_url, api_key, base_payload, timeout)
        except Exception:
            return target_url

    try:
        return _post_kutt(api_url, api_key, base_payload, timeout)
    except Exception:
        return target_url
