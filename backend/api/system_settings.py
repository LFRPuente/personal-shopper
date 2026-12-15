"""System-wide settings kept in a small JSON file next to the media (no database table).

Stores the operating time zone and the switch for scheduled warehouse reminders.
"""
import fcntl
import json
import re
from pathlib import Path

from django.conf import settings

DEFAULT_TIME_ZONE = 'America/Matamoros'
DEFAULT_REMINDER_DAY = 4
DEFAULT_REMINDER_TIME = '21:00'
REMINDER_TIME_PATTERN = re.compile(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]')

# Only these zones can be chosen. "Horario de verano" means the clock changes twice a year.
TIME_ZONE_CHOICES = [
    ('America/Matamoros', 'Matamoros / Reynosa / Nuevo Laredo — cambia con el horario de verano de EE. UU.'),
    ('America/Monterrey', 'Monterrey / Saltillo — sin horario de verano'),
    ('America/Mexico_City', 'Ciudad de México / Guadalajara — sin horario de verano'),
    ('America/Merida', 'Mérida — sin horario de verano'),
    ('America/Cancun', 'Cancún / Quintana Roo — sin horario de verano'),
    ('America/Chihuahua', 'Chihuahua — sin horario de verano'),
    ('America/Ciudad_Juarez', 'Ciudad Juárez — cambia con el horario de verano de EE. UU.'),
    ('America/Mazatlan', 'Mazatlán / Sinaloa / Nayarit — sin horario de verano'),
    ('America/Hermosillo', 'Hermosillo / Sonora — sin horario de verano'),
    ('America/Tijuana', 'Tijuana / Mexicali — cambia con el horario de verano de EE. UU.'),
    ('America/Chicago', 'Texas (Houston, San Antonio, McAllen) — cambia con el horario de verano de EE. UU.'),
    ('America/Denver', 'Montaña de EE. UU. (Denver, El Paso) — cambia con el horario de verano de EE. UU.'),
    ('America/Los_Angeles', 'California / Pacífico de EE. UU. — cambia con el horario de verano de EE. UU.'),
    ('America/New_York', 'Nueva York / Este de EE. UU. — cambia con el horario de verano de EE. UU.'),
]
ALLOWED_TIME_ZONES = {value for value, _label in TIME_ZONE_CHOICES}


def settings_file():
    return Path(settings.MEDIA_ROOT) / 'system_settings.json'


def _read():
    try:
        with settings_file().open('r', encoding='utf-8') as handle:
            data = json.load(handle)
        return data if isinstance(data, dict) else {}
    except (FileNotFoundError, ValueError, OSError):
        return {}


def get_system_time_zone():
    value = _read().get('time_zone')
    return value if value in ALLOWED_TIME_ZONES else DEFAULT_TIME_ZONE


def warehouse_reminders_available():
    return settings.DATABASES['default']['NAME'] == 'personal_shopper'


def warehouse_reminders_enabled():
    return warehouse_reminders_available() and _read().get('warehouse_reminders_enabled') is True


def warehouse_reminder_schedule():
    data = _read()
    day = data.get('warehouse_reminder_day')
    start = data.get('warehouse_reminder_time')
    return (
        day if type(day) is int and 0 <= day <= 6 else DEFAULT_REMINDER_DAY,
        start if isinstance(start, str) and REMINDER_TIME_PATTERN.fullmatch(start) else DEFAULT_REMINDER_TIME,
    )


def update_system_settings(fields):
    updates = {}
    if 'time_zone' in fields:
        zone = str(fields.get('time_zone') or '').strip()
        if zone not in ALLOWED_TIME_ZONES:
            raise ValueError('Zona horaria no permitida.')
        updates['time_zone'] = zone
    if 'warehouse_reminders_enabled' in fields:
        enabled = fields['warehouse_reminders_enabled']
        if not isinstance(enabled, bool):
            raise ValueError('Selecciona encendido o apagado.')
        if enabled and not warehouse_reminders_available():
            raise ValueError('Los avisos automáticos solo se pueden activar en PS.')
        updates['warehouse_reminders_enabled'] = enabled
    if 'warehouse_reminder_day' in fields or 'warehouse_reminder_time' in fields:
        if not warehouse_reminders_available():
            raise ValueError('El horario de avisos solo se puede cambiar en PS.')
        day = fields.get('warehouse_reminder_day')
        start = fields.get('warehouse_reminder_time')
        if type(day) is not int or not 0 <= day <= 6:
            raise ValueError('Selecciona un día de la semana.')
        if not isinstance(start, str) or not REMINDER_TIME_PATTERN.fullmatch(start):
            raise ValueError('Selecciona una hora válida.')
        updates.update(warehouse_reminder_day=day, warehouse_reminder_time=start)
    if not updates:
        raise ValueError('No se recibió una configuración válida.')

    path = settings_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.with_suffix('.lock').open('a', encoding='utf-8') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        data = _read()
        data.update(updates)
        temp_path = path.with_suffix('.tmp')
        with temp_path.open('w', encoding='utf-8') as handle:
            json.dump(data, handle, ensure_ascii=False)
        temp_path.replace(path)


def set_system_time_zone(value):
    update_system_settings({'time_zone': value})
    return get_system_time_zone()


def system_settings_payload():
    reminder_day, reminder_time = warehouse_reminder_schedule()
    return {
        'time_zone': get_system_time_zone(),
        'default_time_zone': DEFAULT_TIME_ZONE,
        'time_zones': [{'value': value, 'label': label} for value, label in TIME_ZONE_CHOICES],
        'warehouse_reminders_available': warehouse_reminders_available(),
        'warehouse_reminders_enabled': warehouse_reminders_enabled(),
        'warehouse_reminder_day': reminder_day,
        'warehouse_reminder_time': reminder_time,
    }
