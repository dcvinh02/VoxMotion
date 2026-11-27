import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ResolvedTheme } from '@core/settings';
import {
  Button,
  Card,
  Dialog,
  Icon,
  Input,
  Menu,
  SegmentedControl,
  Slider,
  Switch,
  Tabs,
  ThumbnailGrid,
  Tooltip,
} from '../components';
import { ERROR_KINDS, type ErrorKind } from '@core/errors';
import {
  ConfirmDialog,
  HelpButton,
  Notice,
  PaperLoader,
  ProgressBar,
  TaskProgress,
  text,
  toFriendlyError,
  useNotices,
  useRunTask,
  useTask,
} from '../feedback';
import { ThemeScope } from '../theme/ThemeContext';
import { sampleError, simulateWork } from './simulatedTasks';
import { DEV_ONLY_MARKER } from './marker';
import './GalleryPage.css';

/** Development-only page that shows every component in light and dark mode. */
export default function GalleryPage() {
  const { t } = useTranslation();
  return (
    <div className="vm-page vm-gallery" data-dev-only={DEV_ONLY_MARKER} data-testid="page-gallery">
      <header className="vm-page__header">
        <h1 className="vm-page__title">{t('gallery.title')}</h1>
        <p className="vm-page__description">{t('gallery.description')}</p>
      </header>
      <div className="vm-gallery__themes">
        <GalleryColumn theme="light" />
        <GalleryColumn theme="dark" />
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="vm-gallery__section">
      <h3 className="vm-gallery__section-title">{title}</h3>
      <div className="vm-gallery__row">{children}</div>
    </section>
  );
}

function GalleryColumn({ theme }: { theme: ResolvedTheme }) {
  const { t } = useTranslation();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [volume, setVolume] = useState(40);
  const [subtitles, setSubtitles] = useState(true);
  const [selectedThumb, setSelectedThumb] = useState<string | null>('house');
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const notices = useNotices();
  const runTask = useRunTask();
  const [foregroundId, setForegroundId] = useState<string | null>(null);
  const foreground = useTask(foregroundId);
  const [errorKind, setErrorKind] = useState<ErrorKind>('offline');
  const [confirm, setConfirm] = useState<'reversible' | 'permanent' | null>(null);
  const [confirmResult, setConfirmResult] = useState<string | null>(null);
  const [format, setFormat] = useState<'vertical' | 'landscape' | 'square' | 'portrait'>(
    'landscape',
  );

  const menuItems = [
    { id: 'duplicate', label: t('gallery.samples.menuDuplicate') },
    { id: 'rename', label: t('gallery.samples.menuRename') },
    { id: 'delete', label: t('gallery.samples.menuDelete'), danger: true },
  ];

  return (
    <ThemeScope theme={theme} className="vm-gallery__column">
      <div data-testid={`gallery-${theme}`}>
        <h2 className="vm-gallery__theme-title">
          <Icon name={theme === 'light' ? 'sun' : 'moon'} />
          {theme === 'light' ? t('gallery.lightTheme') : t('gallery.darkTheme')}
        </h2>

        <Section title={t('gallery.sections.buttons')}>
          <Button variant="primary">{t('gallery.samples.primary')}</Button>
          <Button variant="secondary">{t('gallery.samples.secondary')}</Button>
          <Button variant="ghost">{t('gallery.samples.ghost')}</Button>
          <Button variant="danger">{t('gallery.samples.danger')}</Button>
          <Button variant="primary" size="sm">
            {t('gallery.samples.small')}
          </Button>
          <Button variant="primary" size="lg" icon={<Icon name="check" />}>
            {t('gallery.samples.large')}
          </Button>
          <Button disabled>{t('gallery.samples.disabled')}</Button>
        </Section>

        <Section title={t('gallery.sections.inputs')}>
          <Input
            label={t('gallery.samples.inputLabel')}
            placeholder={t('gallery.samples.inputPlaceholder')}
            hint={t('gallery.samples.inputHint')}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Input
            label={t('gallery.samples.inputErrorLabel')}
            error={t('gallery.samples.inputError')}
            defaultValue="0:05"
          />
        </Section>

        <Section title={t('gallery.sections.cards')}>
          <Card
            interactive
            title={t('gallery.samples.cardTitle')}
            description={t('gallery.samples.cardBody')}
            actions={<Button variant="primary">{t('gallery.samples.cardAction')}</Button>}
          />
        </Section>

        <Section title={t('gallery.sections.segmented')}>
          <SegmentedControl
            label={t('gallery.samples.segmentedLabel')}
            value={format}
            onChange={setFormat}
            options={[
              { id: 'vertical', label: t('home.formats.vertical') },
              { id: 'landscape', label: t('home.formats.landscape') },
              { id: 'square', label: t('home.formats.square') },
              { id: 'portrait', label: t('home.formats.portrait') },
            ]}
          />
          <SegmentedControl
            size="sm"
            label={t('preferences.theme')}
            value={theme === 'light' ? 'light' : 'dark'}
            onChange={() => {}}
            options={[
              {
                id: 'light',
                label: t('preferences.themes.light'),
                icon: <Icon name="sun" size={16} />,
                iconOnly: true,
              },
              {
                id: 'dark',
                label: t('preferences.themes.dark'),
                icon: <Icon name="moon" size={16} />,
                iconOnly: true,
              },
            ]}
          />
        </Section>

        <Section title={t('gallery.sections.tabs')}>
          <Tabs
            label={t('gallery.samples.tabsLabel')}
            items={[
              {
                id: 'script',
                label: t('gallery.samples.tabScript'),
                content: t('gallery.samples.tabScriptBody'),
              },
              {
                id: 'scenes',
                label: t('gallery.samples.tabScenes'),
                content: t('gallery.samples.tabScenesBody'),
              },
              {
                id: 'voice',
                label: t('gallery.samples.tabVoice'),
                content: t('gallery.samples.tabVoiceBody'),
              },
            ]}
          />
        </Section>

        <Section title={t('gallery.sections.menus')}>
          <Menu
            label={t('gallery.samples.menuTrigger')}
            icon={<Icon name="more" />}
            items={menuItems}
            onSelect={(id) => setChosen(id)}
          />
          {chosen ? (
            <span className="vm-gallery__note">
              {t('gallery.samples.menuChosen', {
                item: menuItems.find((item) => item.id === chosen)?.label ?? chosen,
              })}
            </span>
          ) : null}
        </Section>

        <Section title={t('gallery.sections.dialogs')}>
          <Button onClick={() => setDialogOpen(true)}>{t('gallery.samples.dialogOpen')}</Button>
          <Dialog
            open={dialogOpen}
            onClose={() => setDialogOpen(false)}
            title={t('gallery.samples.dialogTitle')}
            description={t('gallery.samples.dialogBody')}
            footer={
              <>
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                  {t('common.cancel')}
                </Button>
                <Button variant="danger" onClick={() => setDialogOpen(false)}>
                  {t('gallery.samples.danger')}
                </Button>
              </>
            }
          />
        </Section>

        <Section title={t('gallery.sections.sliders')}>
          <Slider
            className="vm-gallery__wide"
            label={t('gallery.samples.sliderLabel')}
            value={volume}
            onChange={setVolume}
            formatValue={(value) => t('gallery.samples.sliderValue', { value })}
          />
        </Section>

        <Section title={t('gallery.sections.switches')}>
          <Switch
            label={t('gallery.samples.switchLabel')}
            description={t('gallery.samples.switchDescription')}
            checked={subtitles}
            onChange={setSubtitles}
          />
          <Switch
            label={t('gallery.samples.disabled')}
            checked={false}
            onChange={() => {}}
            disabled
          />
        </Section>

        <Section title={t('gallery.sections.thumbnails')}>
          <ThumbnailGrid
            className="vm-gallery__wide"
            label={t('gallery.samples.thumbnailsLabel')}
            minItemWidth={150}
            selectedId={selectedThumb}
            onSelect={setSelectedThumb}
            items={[
              {
                id: 'house',
                label: t('gallery.samples.thumbnailHouse'),
                meta: t('gallery.samples.thumbnailMeta'),
                duration: '0:12',
              },
              {
                id: 'tree',
                label: t('gallery.samples.thumbnailTree'),
                meta: t('gallery.samples.thumbnailMeta'),
                duration: '0:08',
              },
              {
                id: 'sun',
                label: t('gallery.samples.thumbnailSun'),
                meta: t('gallery.samples.thumbnailMeta'),
                duration: '0:05',
              },
              {
                id: 'wave',
                label: t('gallery.samples.thumbnailWave'),
                meta: t('gallery.samples.thumbnailMeta'),
                duration: '0:21',
              },
            ]}
          />
        </Section>

        <Section title={t('gallery.sections.notices')}>
          <div className="vm-gallery__stack">
            <Notice
              level="info"
              title={t('gallery.samples.noticeInfoTitle')}
              reason={t('gallery.samples.noticeInfoReason')}
              impact={t('gallery.samples.noticeInfoImpact')}
              actions={[{ id: 'later', label: t('gallery.samples.noticeActionLater') }]}
            />
            <Notice
              level="success"
              title={t('gallery.samples.noticeSuccessTitle')}
              reason={t('gallery.samples.noticeSuccessReason')}
              impact={t('gallery.samples.noticeSuccessImpact')}
              actions={[
                { id: 'open', label: t('gallery.samples.noticeActionOpen'), primary: true },
                { id: 'later', label: t('gallery.samples.noticeActionLater') },
              ]}
            />
            <Notice {...toFriendlyError(sampleError('rateLimited'), t)} />
            <Notice {...toFriendlyError(sampleError('offline'), t)} />
            <Button onClick={() => notices.show(toFriendlyError(sampleError('diskFull'), t))}>
              {t('gallery.samples.showToast')}
            </Button>
          </div>
        </Section>

        <Section title={t('gallery.sections.errors')}>
          <div className="vm-gallery__stack">
            <Menu
              label={`${t('gallery.samples.errorKindLabel')}: ${t(`errors.${errorKind}.title`)}`}
              items={ERROR_KINDS.map((kind) => ({ id: kind, label: t(`errors.${kind}.title`) }))}
              selectedId={errorKind}
              onSelect={(id) => setErrorKind(id as ErrorKind)}
            />
            <Notice {...toFriendlyError(sampleError(errorKind), t)} />
          </div>
        </Section>

        <Section title={t('gallery.sections.confirm')}>
          <Button variant="secondary" onClick={() => setConfirm('reversible')}>
            {t('gallery.samples.confirmOpen')}
          </Button>
          <Button variant="danger" onClick={() => setConfirm('permanent')}>
            {t('gallery.samples.confirmPermanentOpen')}
          </Button>
          {confirmResult ? (
            <span className="vm-gallery__note">
              {t('gallery.samples.confirmResult', { choice: confirmResult })}
            </span>
          ) : null}
          <ConfirmDialog
            open={confirm === 'reversible'}
            title={t('gallery.samples.confirmTitle')}
            consequence={t('gallery.samples.confirmConsequence')}
            confirmLabel={t('gallery.samples.confirmAction')}
            reversible
            onConfirm={() => {
              setConfirm(null);
              setConfirmResult(t('gallery.samples.confirmAction'));
            }}
            onCancel={() => {
              setConfirm(null);
              setConfirmResult(t('confirm.cancel'));
            }}
          />
          <ConfirmDialog
            open={confirm === 'permanent'}
            title={t('gallery.samples.confirmPermanentTitle')}
            consequence={t('gallery.samples.confirmPermanentConsequence')}
            confirmLabel={t('gallery.samples.confirmPermanentAction')}
            reversible={false}
            onConfirm={() => {
              setConfirm(null);
              setConfirmResult(t('gallery.samples.confirmPermanentAction'));
            }}
            onCancel={() => {
              setConfirm(null);
              setConfirmResult(t('confirm.cancel'));
            }}
          />
        </Section>

        <Section title={t('gallery.sections.help')}>
          <HelpButton topic="taskCenter" />
          <HelpButton topic="makeVideo" />
        </Section>

        <Section title={t('gallery.sections.progress')}>
          <div className="vm-gallery__stack">
            <ProgressBar value={0.42} label={t('gallery.samples.taskTitle')} />
            <ProgressBar value={null} label={t('gallery.samples.taskUnmeasuredTitle')} />
          </div>
        </Section>

        <Section title={t('gallery.sections.loader')}>
          <PaperLoader size="sm" />
          <PaperLoader size="md" />
          <PaperLoader size="lg" />
        </Section>

        <Section title={t('gallery.sections.tasks')}>
          <Button
            variant="primary"
            onClick={() =>
              setForegroundId(
                runTask({
                  title: text('gallery.samples.taskTitle'),
                  run: simulateWork({ durationMs: 9000 }),
                }).id,
              )
            }
          >
            {t('gallery.samples.startForeground')}
          </Button>
          <Button
            onClick={() =>
              runTask({
                title: text('gallery.samples.taskBackgroundTitle'),
                run: simulateWork({ durationMs: 15000 }),
                background: true,
              })
            }
          >
            {t('gallery.samples.startBackground')}
          </Button>
          <Button
            onClick={() =>
              runTask({
                title: text('gallery.samples.taskUnmeasuredTitle'),
                run: simulateWork({ durationMs: 7000, measured: false }),
                background: true,
              })
            }
          >
            {t('gallery.samples.startUnmeasured')}
          </Button>
          <Button
            onClick={() =>
              runTask({
                title: text('gallery.samples.taskFailingTitle'),
                run: simulateWork({ durationMs: 4000, failWith: 'quotaExceeded' }),
                background: true,
              })
            }
          >
            {t('gallery.samples.startFailing')}
          </Button>
          {foreground && foreground.visible ? (
            <TaskProgress className="vm-gallery__wide" task={foreground} />
          ) : null}
        </Section>

        <Section title={t('gallery.sections.tooltips')}>
          <Tooltip content={t('gallery.samples.tooltipContent')}>
            <Button variant="secondary">{t('gallery.samples.tooltipTrigger')}</Button>
          </Tooltip>
        </Section>
      </div>
    </ThemeScope>
  );
}
