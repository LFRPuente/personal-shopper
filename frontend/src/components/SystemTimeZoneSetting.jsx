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
  const [remindersAvailable, setRemindersAvailable] = V.useState(false);
  const [remindersEnabled, setRemindersEnabled] = V.useState(false);
  const [savingReminders, setSavingReminders] = V.useState(false);

  V.useEffect(() => {
    let cancelled = false;
    apiFetch('/settings/system/')
      .then((data) => {
        if (cancelled || !data) return;
        setOptions(Array.isArray(data.time_zones) ? data.time_zones : []);
        setTimeZone(setAppTimeZone(data.time_zone));
        setRemindersAvailable(data.warehouse_reminders_available === true);
        setRemindersEnabled(data.warehouse_reminders_enabled === true);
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

  const toggleReminders = async () => {
    if (!canEdit || !remindersAvailable || savingReminders) return;
    setSavingReminders(true);
    try {
      const data = await apiFetch('/settings/system/', {
        method: 'PATCH',
        body: JSON.stringify({ warehouse_reminders_enabled: !remindersEnabled }),
      });
      setRemindersEnabled(data.warehouse_reminders_enabled === true);
      notifySuccess(data.warehouse_reminders_enabled ? 'Avisos de bodega activados.' : 'Avisos de bodega pausados.');
    } catch (error) {
      notifyError(error.message || 'No se pudo actualizar el envío automático.');
    } finally {
      setSavingReminders(false);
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
      c.jsxs('div', {
        className: 'flex items-center justify-between gap-3 border-t border-border-light pt-3 dark:border-border-dark',
        children: [
          c.jsxs('div', {
            children: [
              c.jsx('h3', { className: 'text-sm font-bold text-slate-800 dark:text-slate-100', children: 'Avisos automáticos de bodega' }),
              c.jsx('p', {
                className: 'mt-1 text-xs text-slate-600 dark:text-slate-300',
                children: remindersAvailable ? 'Viernes a las 9:00 p. m. · Hora de Matamoros' : 'Disponible en PS.',
              }),
            ],
          }),
          c.jsx('button', {
            type: 'button',
            role: 'switch',
            'aria-label': 'Avisos automáticos de bodega',
            'aria-checked': remindersEnabled,
            disabled: !canEdit || !remindersAvailable || savingReminders,
            onClick: toggleReminders,
            className: `shrink-0 rounded-xl px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-70 ${remindersEnabled
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`,
            children: remindersEnabled ? 'Encendido' : 'Apagado',
          }),
        ],
      }),
    ],
  });
}
