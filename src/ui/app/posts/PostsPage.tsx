import { AiAction } from '../ai/AiAction';
import { TaskProgress } from '../../feedback/TaskProgress';
import './PostsPage.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_SOCIAL,
  SOCIAL_PLATFORMS,
  socialSettings,
  type SocialSettings,
} from '@core/project/social';
import type { EditorState } from '@core/project/scriptEditor';
import type { ProjectCard } from '@core/project/workspace';
import type { VoxMotionApi } from '../../../preload/api';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { Card } from '../../components/Card';
import { Switch } from '../../components/Switch';
import { Dialog } from '../../components/Dialog';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { text } from '../../feedback/types';

export function PostsPage({ api }: { api: VoxMotionApi }) {
  const { t } = useTranslation();
  const run = useRunTask();
  const [taskId, setTaskId] = useState<string>();
  const task = useTask(taskId);
  const busy = task?.status === 'running';
  const [config, setConfig] = useState<SocialSettings>();
  const [fixed, setFixed] = useState('');
  const [projects, setProjects] = useState<ProjectCard[]>([]);
  const [file, setFile] = useState('');
  const [project, setProject] = useState<EditorState>();
  const [usd, setUsd] = useState<number>();
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    void Promise.all([api.getBootstrap(), api.scriptProjects()]).then(
      ([boot, rows]) => {
        if (!active) return;
        const options = boot.settings.social ?? DEFAULT_SOCIAL;
        setConfig(options);
        setFixed(options.fixedHashtags.join(', '));
        if (rows.ok) setProjects(rows.data.filter((row) => row.editable && row.area !== 'trash'));
      },
      () => {
        if (active) setMessage(t('cut.invalid'));
      },
    );
    return () => {
      active = false;
    };
  }, [api, t]);
  const set = <K extends keyof SocialSettings>(key: K, value: SocialSettings[K]) =>
    setConfig((old) => old && { ...old, [key]: value });
  async function save(next: SocialSettings) {
    const parsed = socialSettings.safeParse(next);
    if (!parsed.success) {
      setMessage(t('cut.invalid'));
      return;
    }
    try {
      const settings = await api.updateSettings({ social: parsed.data });
      setConfig(settings.social);
      setMessage(t('brand.saved'));
    } catch {
      setMessage(t('cut.invalid'));
    }
  }
  function regenerate(cost?: number) {
    const operation = run({
      title: text('social.regenerate'),
      category: 'ai',
      run: () =>
        api.scriptEdit(
          file,
          cost === undefined
            ? { action: 'postQuote' }
            : { action: 'postGenerate', approvedUsd: cost, revision: project?.revision },
        ),
    });
    setTaskId(operation.id);
    void operation.result.then(
      (result) => {
        if (!result.ok) {
          setMessage(t(`ai.errors.${result.error}`));
          return;
        }
        if (result.data.kind === 'quote') setUsd(result.data.usd);
        if (result.data.kind === 'project') setProject(result.data.project);
      },
      () => setMessage(t('cut.invalid')),
    );
  }
  return (
    <section className="vm-page vm-posts" data-testid="page-posts">
      <h1 className="vm-page__title">{t('nav.posts')}</h1>
      {config && (
        <Card className="vm-posts__card">
          <Switch
            label={t('social.enable')}
            checked={config.enabled}
            onChange={(enabled) => void save({ ...config, enabled })}
          />
          {config.enabled && (
            <>
              <fieldset className="vm-posts__platforms">
                <legend>{t('social.platforms')}</legend>
                {(Object.keys(SOCIAL_PLATFORMS) as SocialSettings['platforms']).map((platform) => (
                  <label key={platform}>
                    <input
                      type="checkbox"
                      checked={config.platforms.includes(platform)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...config.platforms, platform]
                          : config.platforms.filter((value) => value !== platform);
                        if (next.length) set('platforms', next);
                      }}
                    />{' '}
                    {platform}
                  </label>
                ))}
              </fieldset>
              <label>
                {t('social.language')}{' '}
                <select
                  value={config.language}
                  onChange={(e) => set('language', e.target.value as SocialSettings['language'])}
                >
                  <option value="vi">{t('social.vi')}</option>
                  <option value="en">{t('social.en')}</option>
                </select>
              </label>
              <Input
                label={t('social.tone')}
                maxLength={100}
                value={config.tone}
                onChange={(e) => set('tone', e.target.value)}
              />
              <label>
                {t('social.length')}{' '}
                <select
                  value={config.length}
                  onChange={(e) => set('length', e.target.value as SocialSettings['length'])}
                >
                  {(['short', 'medium', 'long'] as const).map((value) => (
                    <option key={value} value={value}>
                      {t(`social.${value}`)}
                    </option>
                  ))}
                </select>
              </label>
              <Input
                label={t('social.hashtagCount')}
                type="number"
                min={0}
                max={20}
                value={config.hashtagCount}
                onChange={(e) => set('hashtagCount', Number(e.target.value))}
              />
              <Input
                label={t('social.fixed')}
                value={fixed}
                onChange={(e) => setFixed(e.target.value)}
              />
              <Switch
                label={t('social.emoji')}
                checked={config.emoji}
                onChange={(value) => set('emoji', value)}
              />
              <Switch
                label={t('social.cover')}
                checked={config.cover}
                onChange={(value) => set('cover', value)}
              />
              <Button
                onClick={() =>
                  void save({ ...config, fixedHashtags: fixed.split(/[,\s]+/).filter(Boolean) })
                }
              >
                {t('social.save')}
              </Button>
            </>
          )}
        </Card>
      )}
      {config?.enabled && (
        <Card className="vm-posts__card">
          <label>
            {t('nav.projects')}{' '}
            <select
              value={file}
              disabled={busy}
              onChange={(e) => {
                const next = e.target.value;
                setFile(next);
                setProject(undefined);
                setUsd(undefined);
                if (next)
                  void api.scriptEdit(next, { action: 'open' }).then(
                    (r) => {
                      if (r.ok && r.data.kind === 'project') setProject(r.data.project);
                    },
                    () => setMessage(t('cut.invalid')),
                  );
              }}
            >
              <option value="">{t('scriptPage.choose')}</option>
              {projects.map((item) => (
                <option key={item.file} value={item.file}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <AiAction job="post" disabled={!file || !project || busy} onClick={() => regenerate()}>
            {t('social.regenerate')}
          </AiAction>
          {project?.posts?.map((post) => (
            <section key={post.platform} className="vm-posts__result">
              <h2>{post.platform}</h2>
              {post.issues.length > 0 && (
                <p role="alert">
                  {t('social.issues')} {post.issues.join(', ')}
                </p>
              )}
              {(
                [
                  ['title', post.title],
                  ['body', post.body],
                  ['tags', post.hashtags.join(' ')],
                ] as const
              ).map(([part, value]) => (
                <div key={part}>
                  <p>{value}</p>
                  <Button
                    disabled={post.issues.length > 0}
                    onClick={() => void api.copyText(value)}
                  >
                    {t(`social.copy.${part}`)}
                  </Button>
                </div>
              ))}
            </section>
          ))}
        </Card>
      )}
      {config?.enabled && usd !== undefined && (
        <Dialog open title={t('social.regenerate')} onClose={() => setUsd(undefined)}>
          <p>{t('social.quote', { usd: usd.toFixed(4) })}</p>
          <Button
            onClick={() => {
              regenerate(usd);
              setUsd(undefined);
            }}
          >
            {t('social.confirm')}
          </Button>
        </Dialog>
      )}
      {task?.visible && busy && <TaskProgress task={task} compact />}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
