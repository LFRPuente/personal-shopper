"""System-wide settings kept in a small JSON file next to the media (no database table).

Today it holds the time zone the whole app uses for calendar days (shopping day,
purchase date, first-evidence payment date). The default is America/Matamoros.
"""
import json
from pathlib import Path

from django.conf import settings

DEFAULT_TIME_ZONE = 'America/Matamoros'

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


def set_system_time_zone(value):
    if value not in ALLOWED_TIME_ZONES:
        raise ValueError('Zona horaria no permitida.')
    path = settings_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    data = _read()
    data['time_zone'] = value
    temp_path = path.with_suffix('.tmp')
    with temp_path.open('w', encoding='utf-8') as handle:
        json.dump(data, handle, ensure_ascii=False)
    temp_path.replace(path)
    return get_system_time_zone()


def system_settings_payload():
    return {
        'time_zone': get_system_time_zone(),
        'default_time_zone': DEFAULT_TIME_ZONE,
        'time_zones': [{'value': value, 'label': label} for value, label in TIME_ZONE_CHOICES],
    }
