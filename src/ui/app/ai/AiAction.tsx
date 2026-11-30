import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { AiState, Routing } from '@core/ai';
import { providerGroups } from '@core/ai';
import type { VoxMotionApi } from '../../../preload/api';
import { Button, type ButtonProps } from '../../components/Button';
import { routeHref } from '../routes';

const Context = createContext<Pick<AiState, 'providers' | 'routes'> | undefined>(undefined);
export function AiAccess({
  api,
  mock,
  route,
  children,
}: {
  api: VoxMotionApi;
  mock?: boolean;
  route: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<Pick<AiState, 'providers' | 'routes'>>();
  useEffect(() => {
    if (mock || !api.aiState) return;
    let active = true;
    void api
      .aiState()
      .then((result) => {
        if (active && result.ok)
          setState({ providers: result.data.providers, routes: result.data.routes });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [api, mock, route]);
  return <Context.Provider value={mock ? undefined : state}>{children}</Context.Provider>;
}
export function AiAction({
  job,
  voiceProvider,
  ...props
}: ButtonProps & { job?: keyof Routing | 'voice'; voiceProvider?: string }) {
  const state = useContext(Context);
  const { t } = useTranslation();
  if (state && job) {
    const available = (p: AiState['providers'][number]) =>
      p.hasKey || p.vendor === 'compatible' || p.vendor === 'local';
    const ready =
      job === 'voice'
        ? state.providers.some(
            (p) =>
              p.group !== 'tasks' &&
              providerGroups.speech.some((v) => v === p.vendor) &&
              (!voiceProvider || p.id === voiceProvider) &&
              available(p),
          )
        : state.providers.some((p) => p.id === state.routes[job]?.provider && available(p));
    if (!ready)
      return (
        <Button
          {...props}
          type="button"
          disabled={false}
          onClick={() => {
            window.location.hash = routeHref('ai');
          }}
        >
          {t('welcome.key')}
        </Button>
      );
  }
  return <Button {...props} />;
}
