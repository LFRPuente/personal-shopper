import { V, c, NATIVE_DROPDOWN_OPTION_STYLE } from '../utils.js';
import { useAppServices } from '../AppContext.jsx';
import {
  DEFAULT_APP_TIME_ZONE,
  getAppTimeZone,
  getTimeZoneOffsetLabel,
  setAppTimeZone,
} from '../appTimeZone.js';

// Settings card: the time zone the whole system uses for calendar days.
// Everyone sees it; only an administrator can change it.
export default function SystemTimeZoneSetting({ canEdit }) {
  const { apiFetch, notifySuccess, notifyError } = useAppServices();
  const [timeZone, setTimeZone] = V.useState(getAppTimeZone());
  const [options, setOptions] = V.useState([]);
  const [saving, setSaving] = V.useState(false);

  V.useEffect(() => {
    let cancelled = false;
    apiFetch('/settings/system/')
      .then((data) => {
        if (cancelled || !data) return;
        setOptions(Array.isArray(data.time_zones) ? data.time_zones : []);
        setTimeZone(setAppTimeZone(data.time_zone));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiFetch]);

  const now = new Date();
  const choices = options.length ? options : [{ value: DEFAULT_APP_TIME_ZONE, label: 'Matamoros / Reynosa / Nuevo Laredo' }];

  const save = async (next) => {
    if (!canEdit || next === timeZone) return;
    const previous = timeZone;
    setTimeZone(next);
    setSaving(true);
    try {
      const data = await apiFetch('/settings/system/', {
        method: 'PATCH',
        body: JSON.stringify({ time_zone: next }),
      });
      setTimeZone(setAppTimeZone(data && data.time_zone));
      notifySuccess('Horario del sistema actualizado.');
    } catch (error) {
      setTimeZone(previous);
      notifyError((error && error.message) || 'No se pudo cambiar el horario.');
    } finally {
      setSaving(false);
    }
  };

  return c.jsxs('div', {
    className: 'profile-setting-group space-y-2',
    children: [
      c.jsxs('div', {
        children: [
          c.jsx('h3', { className: 'text-sm font-bold text-text-main', children: 'Horario del sistema' }),
          c.jsx('p', {
            className: 'text-xs text-text-sub mt-1',
            children: canEdit
              ? 'Define el día de cada shopping, compra y pago para todo el equipo.'
              : 'Define el día de cada shopping, compra y pago. Solo un administrador lo cambia.',
          }),
        ],
      }),
      c.jsx('select', {
        'aria-label': 'Horario del sistema',
        value: timeZone,
        disabled: !canEdit || saving,
        onChange: (event) => save(event.target.value),
        className:
          'w-full rounded-xl border border-border-light dark:border-border-dark bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-semibold text-text-main dark:text-white disabled:opacity-70',
        children: choices.map((option) => {
          const offset = getTimeZoneOffsetLabel(option.value, now);
          return c.jsx(
            'option',
            {
              value: option.value,
              style: NATIVE_DROPDOWN_OPTION_STYLE,
              children: `${option.label}${offset ? ` (hoy ${offset})` : ''}`,
            },
            option.value,
          );
        }),
      }),
      c.jsx('p', {
        className: 'text-[11px] text-text-sub',
        children: `Hora actual del sistema: ${now.toLocaleString('es-MX', { timeZone, dateStyle: 'medium', timeStyle: 'short' })}`,
      }),
    ],
  });
}
