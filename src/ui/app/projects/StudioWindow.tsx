import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import type { VoxMotionApi } from '../../../preload/api';

const TimelineEditor = lazy(async () => ({
  default: (await import('./TimelineEditor')).TimelineEditor,
}));

export function StudioWindow({ api, file }: { api: VoxMotionApi; file: string }) {
  const { t } = useTranslation();
  if (!file) {
    return (
      <div className="vm-studio-shell vm-studio-empty">
        <p role="alert">{t('ai.errors.invalid')}</p>
      </div>
    );
  }
  return (
    <div className="vm-studio-shell" data-testid="studio-window">
      <Suspense fallback={<p className="vm-studio-loading">{t('studio.title')}</p>}>
        <TimelineEditor
          file={file}
          api={api}
          standalone
          onDirty={() => undefined}
          onSave={() => undefined}
          next={() => undefined}
        />
      </Suspense>
    </div>
  );
}
