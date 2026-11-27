import { createContext, useContext, type ReactNode } from 'react';
import type { LogInput } from '@logging/events';

/** Platform services the feedback components need. The app provides them through the bridge. */
export interface AppServices {
  copyText(text: string): Promise<void>;
  /** Records an event in the log (validated and redacted in the main process). */
  log(event: LogInput): void;
}

const fallback: AppServices = {
  copyText: async (value) => {
    await navigator.clipboard?.writeText(value);
  },
  log: () => {},
};

const ServicesContext = createContext<AppServices>(fallback);

export function AppServicesProvider({
  value,
  children,
}: {
  value: AppServices;
  children: ReactNode;
}) {
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

export const useAppServices = () => useContext(ServicesContext);
