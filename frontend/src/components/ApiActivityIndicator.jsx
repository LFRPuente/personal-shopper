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

  // Sits next to the refresh button: small, grey, and only during waits longer than 0.4 s.
  return c.jsxs('span', {
    role: 'status',
    'aria-live': 'polite',
    className: `pointer-events-none flex items-center gap-1 text-[10px] font-medium text-slate-400 dark:text-slate-500 transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0'}`,
    children: [
      c.jsx('span', { className: 'material-symbols-outlined animate-spin text-[12px]', 'aria-hidden': true, children: 'progress_activity' }),
      c.jsx('span', { className: visible ? '' : 'sr-only', children: visible ? 'Actualizando' : '' }),
    ],
  });
}
