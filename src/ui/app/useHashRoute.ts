import { useEffect, useState } from 'react';
import { parseRoute } from './routes';

/** Current route id from the URL hash (#/id). Unknown ids fall back to `fallback`. */
export function useHashRoute<T extends string>(validIds: readonly T[], fallback: T): T {
  const read = (): T => {
    const id = parseRoute(window.location.hash);
    return (validIds as readonly string[]).includes(id) ? (id as T) : fallback;
  };
  const [route, setRoute] = useState<T>(read);
  const key = validIds.join('|');
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener('hashchange', onChange);
    onChange();
    return () => window.removeEventListener('hashchange', onChange);
    // `key` captures every change of the valid ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return route;
}
