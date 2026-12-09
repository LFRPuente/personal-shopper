import { V, c } from '../utils.js';
import { getApiActivity, subscribeApiActivity } from '../apiActivity.js';

// Quick requests never show it; only waits longer than this do.
const SHOW_AFTER_MS = 400;

export default function ApiActivityIndicator() {
  const [visible, setVisible] = V.useState(false);

  V.useEffect(() => {
    let timer = null;
    const update = (active) => {
      if (active > 0) {
        if (!timer) timer = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
      } else {
        if (timer) clearTimeout(timer);
        timer = null;
        setVisible(false);
      }
    };
    update(getApiActivity());
    const stop = subscribeApiActivity(update);
    return () => {
      stop();
      if (timer) clearTimeout(timer);
    };
  }, []);

  return c.jsx('div', {
    role: 'status',
    'aria-live': 'polite',
    className: `pointer-events-none fixed left-1/2 top-2 z-[140] -translate-x-1/2 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`,
    children: visible &&
      c.jsxs('div', {
        className: 'flex items-center gap-1.5 rounded-full bg-slate-900/85 px-3 py-1 text-[11px] font-semibold text-white shadow-lg backdrop-blur-sm dark:bg-white/90 dark:text-slate-900',
        children: [
          c.jsx('span', { className: 'material-symbols-outlined animate-spin text-[14px]', 'aria-hidden': true, children: 'progress_activity' }),
          'Actualizando…',
        ],
      }),
  });
}
