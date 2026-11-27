import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from './Notice';
import { noticeEvent } from './noticeLog';
import { useAppServices } from './services';
import type { NoticeContent } from './types';
import './NoticeCenter.css';

interface Toast {
  id: string;
  content: NoticeContent;
}

export interface NoticesApi {
  /** Shows a notification in the corner. Info and success hide by themselves; problems stay. */
  show(content: NoticeContent): string;
  dismiss(id: string): void;
}

const NoticesContext = createContext<NoticesApi | null>(null);
const ToastsContext = createContext<readonly Toast[]>([]);

const AUTO_HIDE_MS = 6000;

export function NoticesProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const counter = useRef(0);
  const { log } = useAppServices();

  const dismiss = useCallback((id: string) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (content: NoticeContent) => {
      const id = `notice-${++counter.current}`;
      log(noticeEvent(content));
      setToasts((list) => [...list.slice(-3), { id, content }]);
      if (content.level === 'info' || content.level === 'success') {
        setTimeout(() => dismiss(id), AUTO_HIDE_MS);
      }
      return id;
    },
    [dismiss, log],
  );

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <NoticesContext.Provider value={api}>
      <ToastsContext.Provider value={toasts}>{children}</ToastsContext.Provider>
    </NoticesContext.Provider>
  );
}

export function useNotices(): NoticesApi {
  const api = useContext(NoticesContext);
  if (!api) throw new Error('useNotices must be used inside NoticesProvider');
  return api;
}

/** The stack of notifications in the top-right corner. */
export function NoticeToasts() {
  const { t } = useTranslation();
  const toasts = useContext(ToastsContext);
  const { dismiss } = useNotices();
  return (
    <div className="vm-toasts" aria-label={t('notice.region')} role="region">
      {toasts.map((toast) => (
        <Notice
          key={toast.id}
          {...toast.content}
          compact
          className="vm-toast"
          onAction={() => dismiss(toast.id)}
          onClose={() => dismiss(toast.id)}
          data-testid="toast"
        />
      ))}
    </div>
  );
}
