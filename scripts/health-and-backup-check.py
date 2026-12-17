#!/usr/bin/env python3
"""Health and nightly backup monitor for Personal Shopper (Dev or PS).

Checks:
  1. Docker containers (postgres, redis, backend, frontend) are running and healthy.
  2. Web root returns HTTP 200 and unauthenticated API returns HTTP 401.
  3. PostgreSQL connection usage stays below the configured threshold (default 75%).
  4. (Optional / default on ps) Nightly DB backup dump is fresh (<28h) and non-empty,
     and the media backup directory is mounted and accessible.

Optional WhatsApp notifications (via WAHA) require --notify plus env vars:
  PS_ALERT_WAHA_URL, PS_ALERT_WAHA_SESSION, PS_ALERT_CHAT_ID (and optional PS_ALERT_WAHA_API_KEY).
Cooldown prevents alert spam; a single recovery notice is sent when issues clear.
"""
import argparse
import glob
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DOCKER = '/usr/local/bin/docker'

TARGETS = {
    'ps': {
        'prefix': 'personal-shopper',
        'url': 'http://192.168.3.100:18173',
        'host': 'ps.servidorfs.com',
        'pg_user': 'personal_shopper',
        'pg_db': 'personal_shopper',
        'check_backups': True,
    },
    'dev': {
        'prefix': 'personal-shopper-dev',
        'url': 'http://192.168.3.100:18174',
        'host': 'dev.servidorfs.com',
        'pg_user': 'personal_shopper_dev',
        'pg_db': 'personal_shopper_dev',
        'check_backups': False,
    },
}


def run_cmd(args, timeout=15):
    return subprocess.run(args, text=True, capture_output=True, timeout=timeout)


def check_containers(prefix):
    issues = []
    details = {}
    for svc in ('postgres', 'redis', 'backend', 'frontend'):
        name = f'{prefix}-{svc}-1'
        res = run_cmd([DOCKER, 'inspect', name, '--format', '{{.State.Status}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}'])
        if res.returncode != 0:
            details[svc] = 'missing'
            issues.append(f'Contenedor {name} no existe o no responde.')
            continue
        state, health = (res.stdout.strip().split('|') + ['none'])[:2]
        details[svc] = f'{state} ({health})' if health != 'none' else state
        if state != 'running':
            issues.append(f'Contenedor {name} está en estado {state}.')
        elif health not in ('none', 'healthy'):
            issues.append(f'Contenedor {name} tiene health={health}.')
    return details, issues


def check_http(url, host):
    issues = []
    details = {}
    try:
        req = urllib.request.Request(f'{url}/', headers={'Host': host})
        with urllib.request.urlopen(req, timeout=10) as resp:
            details['web'] = resp.status
            if resp.status != 200:
                issues.append(f'Web {url}/ respondió HTTP {resp.status} (esperado 200).')
    except Exception as exc:
        details['web'] = f'error: {exc}'
        issues.append(f'Web {url}/ no respondió: {exc}')

    try:
        req = urllib.request.Request(f'{url}/api/shipments/', headers={'Host': host})
        with urllib.request.urlopen(req, timeout=10) as resp:
            details['api_anon'] = resp.status
            issues.append(f'API sin sesión respondió HTTP {resp.status} (esperado 401).')
    except urllib.error.HTTPError as exc:
        details['api_anon'] = exc.code
        if exc.code != 401:
            issues.append(f'API sin sesión respondió HTTP {exc.code} (esperado 401).')
    except Exception as exc:
        details['api_anon'] = f'error: {exc}'
        issues.append(f'API {url}/api/shipments/ no respondió: {exc}')
    return details, issues


def check_postgres(prefix, pg_user, pg_db, max_pct=75):
    issues = []
    details = {}
    container = f'{prefix}-postgres-1'
    sql = "SELECT count(*), current_setting('max_connections')::int FROM pg_stat_activity;"
    res = run_cmd([DOCKER, 'exec', container, 'psql', '-X', '-At', '-F', '|', '-U', pg_user, '-d', pg_db, '-c', sql])
    if res.returncode != 0:
        err = (res.stderr or res.stdout).strip()[:160]
        details['error'] = err
        issues.append(f'Postgres {container} rechazó consulta: {err}')
        return details, issues
    parts = res.stdout.strip().split('|')
    active, max_conn = int(parts[0]), int(parts[1])
    pct = round((active / max(max_conn, 1)) * 100, 1)
    details['connections'] = active
    details['max_connections'] = max_conn
    details['usage_pct'] = pct
    if pct >= max_pct:
        issues.append(f'Postgres {container} al {pct}% de conexiones ({active}/{max_conn}).')
    return details, issues


def check_backups(backup_root, max_age_hours):
    issues = []
    details = {}
    pg_dir = Path(backup_root) / 'postgres' / 'personal-shopper'
    dumps = sorted(glob.glob(str(pg_dir / 'personal-shopper_*.dump')), key=os.path.getmtime, reverse=True)
    if not dumps:
        details['latest_dump'] = None
        issues.append(f'No se encontraron respaldos PostgreSQL en {pg_dir}.')
    else:
        latest = Path(dumps[0])
        stat = latest.stat()
        age_h = round((time.time() - stat.st_mtime) / 3600, 2)
        details['latest_dump'] = latest.name
        details['dump_size_bytes'] = stat.st_size
        details['dump_age_hours'] = age_h
        if stat.st_size < 10_000:
            issues.append(f'Respaldo {latest.name} parece vacío ({stat.st_size} bytes).')
        if age_h > max_age_hours:
            issues.append(f'Último respaldo PostgreSQL tiene {age_h} h (máximo {max_age_hours} h).')

    media_dir = Path(backup_root) / 'files' / 'personal-shopper-media' / 'ps'
    details['media_backup_present'] = media_dir.is_dir()
    if not media_dir.is_dir():
        issues.append(f'Carpeta de respaldo de fotos no disponible: {media_dir}.')
    return details, issues


def send_waha_alert(text):
    url = os.getenv('PS_ALERT_WAHA_URL', '').strip()
    session = os.getenv('PS_ALERT_WAHA_SESSION', '').strip()
    chat_id = os.getenv('PS_ALERT_CHAT_ID', '').strip()
    api_key = os.getenv('PS_ALERT_WAHA_API_KEY', '').strip()
    if not (url and session and chat_id):
        return False, 'missing PS_ALERT_WAHA_* env vars'
    headers = {'Content-Type': 'application/json', 'Accept': 'application/json'}
    if api_key:
        headers['X-Api-Key'] = api_key
    body = json.dumps({'session': session, 'chatId': chat_id, 'text': text}).encode('utf-8')
    req = urllib.request.Request(url, data=body, headers=headers, method='POST')
    with urllib.request.urlopen(req, timeout=15) as resp:
        return 200 <= resp.status < 300, f'HTTP {resp.status}'


def main():
    ap = argparse.ArgumentParser(description='Personal Shopper health & backup monitor')
    ap.add_argument('--target', choices=('ps', 'dev'), default='ps')
    ap.add_argument('--check-backups', dest='check_backups', action='store_true', default=None)
    ap.add_argument('--no-check-backups', dest='check_backups', action='store_false')
    ap.add_argument('--backup-root', default='/Volumes/HDD_ORANGE4TB/Backup_Docker_DB')
    ap.add_argument('--max-backup-age-hours', type=float, default=28.0)
    ap.add_argument('--max-conn-pct', type=float, default=75.0)
    ap.add_argument('--state-file', default='/tmp/ps-health-monitor-state.json')
    ap.add_argument('--cooldown-seconds', type=int, default=7200)
    ap.add_argument('--notify', action='store_true')
    ap.add_argument('--json', action='store_true')
    args = ap.parse_args()

    cfg = TARGETS[args.target]
    do_backups = cfg['check_backups'] if args.check_backups is None else args.check_backups

    c_details, c_issues = check_containers(cfg['prefix'])
    h_details, h_issues = check_http(cfg['url'], cfg['host'])
    p_details, p_issues = check_postgres(cfg['prefix'], cfg['pg_user'], cfg['pg_db'], args.max_conn_pct)
    b_details, b_issues = check_backups(args.backup_root, args.max_backup_age_hours) if do_backups else ({}, [])

    issues = c_issues + h_issues + p_issues + b_issues
    report = {
        'timestamp': datetime.now(timezone.utc).isoformat(),
        'target': args.target,
        'ok': len(issues) == 0,
        'containers': c_details,
        'http': h_details,
        'postgres': p_details,
        'backups': b_details if do_backups else 'skipped',
        'issues': issues,
    }

    if args.notify:
        state_path = Path(args.state_file)
        prev = {}
        if state_path.exists():
            try:
                prev = json.loads(state_path.read_text())
            except Exception:
                prev = {}
        now_ts = time.time()
        if issues:
            last_sent = float(prev.get('last_alert_ts', 0))
            if not prev.get('failing') or (now_ts - last_sent) >= args.cooldown_seconds:
                msg = f"⚠️ Alerta Personal Shopper ({args.target.upper()}):\n" + '\n'.join(f'• {i}' for i in issues)
                ok_sent, info = send_waha_alert(msg)
                report['alert_sent'] = {'ok': ok_sent, 'detail': info}
                prev = {'failing': True, 'last_alert_ts': now_ts}
                state_path.write_text(json.dumps(prev))
        elif prev.get('failing'):
            msg = f"✅ Personal Shopper ({args.target.upper()}) recuperado: todos los chequeos en verde."
            ok_sent, info = send_waha_alert(msg)
            report['recovery_sent'] = {'ok': ok_sent, 'detail': info}
            state_path.write_text(json.dumps({'failing': False, 'last_alert_ts': 0}))

    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        status_label = 'OK' if report['ok'] else 'ALERTA'
        print(f"[{status_label}] Personal Shopper ({args.target}) — {report['timestamp']}")
        print(f"  Contenedores: {c_details}")
        print(f"  HTTP: {h_details}")
        print(f"  Postgres: {p_details}")
        if do_backups:
            print(f"  Respaldos: {b_details}")
        for issue in issues:
            print(f"  ! {issue}")

    sys.exit(0 if report['ok'] else 1)


if __name__ == '__main__':
    main()
