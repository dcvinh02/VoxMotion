import { Dialog } from '../../components/Dialog';
import type { VoiceProgress } from '../../../core/project/scriptEditor';
import { PronunciationEditor } from '../settings/PronunciationCard';
import { SceneAssetsBoard } from './SceneAssetsBoard';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VIENEU_MODEL_ID, VIENEU_PROVIDER_ID, VIENEU_VOICES, type VieNeuStatus } from '@core/index';
import { routeHref } from '../routes';
import {
  estimateSceneSeconds,
  sceneEdits,
  voiceChoice,
  type EditableScene,
  type EditorCommand,
  type EditorResult,
  type EditorState,
  type VoiceChoice,
} from '@core/project/scriptEditor';
import { providerGroups, type AiError, type AiState, type CatalogItem } from '@core/ai';
import type { VoxMotionApi } from '../../../preload/api';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';

type Quote = {
  usd: number;
  characters?: number;
  next: Extract<EditorCommand, { approvedUsd: number }>;
};

export function ScriptEditor({
  api,
  file,
  mock,
  voiceStep = false,
  onState,
  onApproved,
  onEditing,
  auto = false,
  onVoiced,
}: {
  api: VoxMotionApi;
  file: string;
  mock?: boolean;
  voiceStep?: boolean;
  onState?: (state: EditorState) => void;
  onApproved?: () => void;
  onEditing?: (value: boolean) => void;
  auto?: boolean;
  onVoiced?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [project, setProject] = useState<EditorState>();
  const [scenes, setScenes] = useState<EditableScene[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [error, setError] = useState<AiError>();
  const [providers, setProviders] = useState<AiState['providers']>([]);
  const [vieneu, setVieNeu] = useState<VieNeuStatus | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState('');
  const [voices, setVoices] = useState<CatalogItem[]>([]);
  const [voice, setVoice] = useState<VoiceChoice>({
    provider: mock ? 'mock' : '',
    model: mock ? 'demo' : '',
    voice: mock ? 'demo-vi' : '',
    language: 'vi-VN',
  });
  const [sample, setSample] = useState('');
  const [audio, setAudio] = useState('');
  const [version, setVersion] = useState('');
  const [note, setNote] = useState('');
  const [quote, setQuote] = useState<Quote>();
  const [generated, setGenerated] = useState<number>();
  const [voiceProgress, setVoiceProgress] = useState<Record<string, VoiceProgress>>({});
  useEffect(
    () =>
      api.onVoiceProgress((event) => {
        if (event.file === file)
          setVoiceProgress((previous) => ({ ...previous, [event.sceneId]: event }));
      }),
    [api, file],
  );
  const [taskId, setTaskId] = useState<string>();
  const runTask = useRunTask();
  const task = useTask(taskId);
  const busy = task?.status === 'running';

  const accept = useCallback(
    (state: EditorState) => {
      setProject(state);
      onState?.(state);
      setScenes(state.scenes);
    },
    [onState],
  );
  useEffect(() => {
    let active = true;
    void api
      .scriptEdit(file, { action: 'open' })
      .then((result) => {
        if (!active) return;
        if (!result.ok) {
          setError(result.error);
          return;
        }
        if (result.data.kind === 'project') {
          const state = result.data.project;
          accept(state);
          try {
            const raw = localStorage.getItem('flow-scenes:' + file);
            if (raw) {
              const draft = JSON.parse(raw);
              const saved = sceneEdits.safeParse(draft.scenes);
              if (saved.success && draft.revision === state.revision) setScenes(saved.data);
            }
          } catch {
            /* Use the last saved scenes. */
          }
          setVoice(
            (v) =>
              (state.voiceChoice?.provider === 'recorded' ||
              (state.voiceChoice?.provider === 'mock' && !mock)
                ? undefined
                : state.voiceChoice) ?? {
                ...v,
                language: state.language === 'vi' ? 'vi-VN' : 'en-US',
              },
          );
        }
      })
      .catch(() => {
        if (active) setError('storage');
      });
    void api
      .aiState()
      .then((result) => {
        if (active && result.ok)
          setProviders(
            result.data.providers.filter(
              (p) => p.group !== 'tasks' && providerGroups.speech.some((v) => v === p.vendor),
            ),
          );
      })
      .catch(() => undefined);
    void api
      .vieneuStatus()
      .then((status) => {
        if (active) setVieNeu(status);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, file, mock, accept]);

  useEffect(() => {
    let active = true;
    const ids = new Set(
      project?.scenes.flatMap(
        (scene) => scene.assets?.matches.flatMap((match) => (match ? [match.id] : [])) ?? [],
      ),
    );
    async function load() {
      for (const id of ids) {
        if (!active) break;
        const image = await api.libraryThumbnail(id).catch(() => '');
        if (active && image) setThumbnails((previous) => ({ ...previous, [id]: image }));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [api, project]);

  const parsed = sceneEdits.safeParse(scenes);
  const dirty =
    JSON.stringify(parsed.success ? parsed.data : scenes) !==
    JSON.stringify(
      project?.scenes.map(
        ({
          issues: _issues,
          seconds: _seconds,
          voiceReady: _ready,
          voiceRecorded: _recorded,
          assets: _assets,
          ...scene
        }) => scene,
      ),
    );
  useEffect(() => onEditing?.(dirty || busy), [dirty, busy, onEditing]);
  const blocked = project?.scenes.some((scene) => scene.issues.length) ?? true;
  const sameVoice = (['provider', 'model', 'voice', 'language'] as const).every(
    (key) => voice[key] === project?.voiceChoice?.[key],
  );
  const chars = scenes.reduce((total, scene) => total + [...scene.narration].length, 0);
  const timings = new Map(project?.scenes.map((scene) => [scene.id, scene]));
  const secondsFor = (scene: EditableScene) => {
    const saved = timings.get(scene.id);
    return saved?.narration === scene.narration
      ? saved.seconds
      : estimateSceneSeconds(scene.narration);
  };
  const total = Math.round(scenes.reduce((sum, scene) => sum + secondsFor(scene), 0) * 10) / 10;
  const hasAudioForAll =
    scenes.length > 0 &&
    scenes.every((scene) => {
      const saved = timings.get(scene.id);
      return saved?.narration === scene.narration && saved.voiceReady;
    });
  const before = project?.versions.find((entry) => entry.id === version);

  function change(next: EditableScene[]) {
    setScenes(next);
    localStorage.setItem(
      'flow-scenes:' + file,
      JSON.stringify({ revision: project?.revision, scenes: next }),
    );
    setQuote(undefined);
    setGenerated(undefined);
    setVoiceProgress({});
  }
  function patch(index: number, value: Partial<EditableScene>) {
    change(scenes.map((scene, i) => (i === index ? { ...scene, ...value } : scene)));
  }
  function move(index: number, delta: number) {
    const next = [...scenes];
    const [scene] = next.splice(index, 1);
    if (!scene) return;
    next.splice(index + delta, 0, scene);
    change(next);
  }

  function perform(command: EditorCommand, done?: (result: EditorResult) => void) {
    setError(undefined);
    setGenerated(undefined);
    if (command.action === 'voice' || command.action === 'recording') setVoiceProgress({});
    const pending = runTask({
      title: text('scriptEditor.working'),
      category: 'ai',
      run: () => api.scriptEdit(file, command),
    });
    setTaskId(pending.id);
    void pending.result.then(
      (result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        if (result.data.kind === 'project') {
          localStorage.removeItem('flow-scenes:' + file);
          accept(result.data.project);
          setGenerated(result.data.generated);
          setError(result.data.voiceError);
          if (result.data.fallbackFrom && result.data.usedVoice) {
            setFallbackNotice(
              t('vieneu.fallbackNotice', {
                provider:
                  result.data.usedVoice.provider === VIENEU_PROVIDER_ID
                    ? t('vieneu.providerOption')
                    : result.data.usedVoice.provider,
              }),
            );
          } else {
            setFallbackNotice('');
          }
          if (command.action === 'approve') {
            onApproved?.();
            if (auto && voiceChoice.safeParse(voice).success) quoteVoice();
          }
          if (
            command.action === 'voice' &&
            !result.data.voiceError &&
            result.data.project.scenes.every((s) => s.voiceReady)
          )
            onVoiced?.();
        }
        if (result.data.kind === 'audio') {
          setAudio(result.data.data);
          if (result.data.fallbackFrom && result.data.usedVoice) {
            setFallbackNotice(
              t('vieneu.fallbackNotice', {
                provider:
                  result.data.usedVoice.provider === VIENEU_PROVIDER_ID
                    ? t('vieneu.providerOption')
                    : result.data.usedVoice.provider,
              }),
            );
          }
        }
        done?.(result.data);
      },
      () => undefined,
    );
  }

  function rewrite(scene?: string) {
    setQuote(undefined);
    perform({ action: 'rewriteQuote', revision: project?.revision, scene, note }, (result) => {
      if (result.kind === 'quote')
        setQuote({
          ...result,
          next: {
            action: 'rewrite',
            revision: project?.revision,
            scene,
            note,
            approvedUsd: result.usd,
          },
        });
    });
  }
  function quoteVoice(preview = false) {
    const selected = voiceChoice.safeParse(voice);
    if (!selected.success) {
      setError('invalid');
      return;
    }
    setQuote(undefined);
    const revision = project?.revision;
    const phrase = preview ? sample : undefined;
    perform({ action: 'voiceQuote', revision, voice: selected.data, sample: phrase }, (result) => {
      if (result.kind !== 'quote') return;
      const options = { revision, voice: selected.data, approvedUsd: result.usd };
      setQuote({
        ...result,
        next:
          phrase !== undefined
            ? { action: 'preview', ...options, sample: phrase }
            : { action: 'voice', ...options },
      });
    });
  }
  function confirm() {
    if (!quote) return;
    setQuote(undefined);
    const command = quote.next;
    if (command.action === 'voice' && !project?.approved) {
      perform({ action: 'approve', revision: command.revision }, () => perform(command));
    } else perform(command);
  }

  return (
    <Card>
      <header className="vm-script__actions vm-script__editor-head">
        <div>
          <h2>{project?.title ?? t('scriptEditor.title')}</h2>
          {project && (
            <span className="vm-pill vm-pill--accent" data-testid="locked-format-badge">
              {t('hub.formatLocked', { format: project.format })}
            </span>
          )}
        </div>
        <Button size="sm" variant="secondary" onClick={() => void api.showItemInFolder(file)}>
          {t('scriptPage.reveal')}
        </Button>
      </header>
      {task?.visible && task.status === 'running' && <TaskProgress task={task} compact />}
      {error && <p role="alert">{t(`ai.errors.${error}`)}</p>}
      {fallbackNotice && (
        <p role="status" className="vm-meta-note">
          {fallbackNotice}
        </p>
      )}
      {project && (
        <>
          {dirty && <p role="status">{t('scriptEditor.unsaved')}</p>}
          <p>
            {t(hasAudioForAll ? 'scriptEditor.audioLength' : 'scriptEditor.total', {
              seconds: new Intl.NumberFormat(i18n.language).format(total),
              chars,
            })}{' '}
            · {t(project.approved && !dirty ? 'scriptEditor.approved' : 'scriptEditor.draft')}
          </p>
          <fieldset disabled={busy}>
            <div hidden={voiceStep}>
              {scenes.map((scene, index) => {
                const stored = project.scenes.find((row) => row.id === scene.id);
                const narrationChanged = stored?.narration !== scene.narration;
                return (
                  <article key={scene.id} className="vm-script__fact">
                    <div className="vm-script__actions">
                      <strong>{t('scriptEditor.scene', { number: index + 1 })}</strong>
                      <span>
                        {t(
                          stored?.voiceReady && !narrationChanged
                            ? 'scriptEditor.audioLength'
                            : 'scriptEditor.total',
                          {
                            seconds: new Intl.NumberFormat(i18n.language).format(secondsFor(scene)),
                            chars: [...scene.narration].length,
                          },
                        )}
                      </span>
                      <span>
                        {t(
                          stored?.voiceReady &&
                            (sameVoice || stored.voiceRecorded) &&
                            !narrationChanged
                            ? 'scriptEditor.ready'
                            : 'scriptEditor.needsVoice',
                        )}
                      </span>
                    </div>
                    <label>
                      {t('scriptEditor.sceneTitle')}
                      <input
                        maxLength={300}
                        value={scene.title}
                        onChange={(e) => patch(index, { title: e.target.value })}
                      />
                    </label>
                    <label>
                      {t('scriptEditor.narration')}
                      <textarea
                        aria-label={t('scriptEditor.narration')}
                        rows={3}
                        maxLength={800}
                        value={scene.narration}
                        onChange={(e) => patch(index, { narration: e.target.value })}
                      />
                    </label>
                    <label>
                      {t('scriptEditor.onScreen')}
                      <input
                        maxLength={300}
                        value={scene.onScreen}
                        onChange={(e) => patch(index, { onScreen: e.target.value })}
                      />
                    </label>
                    {stored?.issues.length ? (
                      <p role="alert">
                        {t('scriptPage.unsupported', { values: stored.issues.join(', ') })}
                      </p>
                    ) : null}
                    {stored && (
                      <SceneAssetsBoard
                        api={api}
                        scene={stored}
                        thumbnails={thumbnails}
                        disabled={busy || dirty}
                        onReplace={(slot, libraryId) =>
                          perform({
                            action: 'sceneAsset',
                            revision: project.revision,
                            sceneId: scene.id,
                            op: 'replace',
                            slot,
                            libraryId,
                          })
                        }
                        onAdd={(libraryId) =>
                          perform({
                            action: 'sceneAsset',
                            revision: project.revision,
                            sceneId: scene.id,
                            op: 'add',
                            libraryId,
                          })
                        }
                        onRemove={(slot) =>
                          perform({
                            action: 'sceneAsset',
                            revision: project.revision,
                            sceneId: scene.id,
                            op: 'remove',
                            slot,
                          })
                        }
                      />
                    )}
                    {voiceProgress[scene.id] && (
                      <p role="status">
                        {t(`scriptEditor.voicePhase.${voiceProgress[scene.id]!.phase}`)}
                        {voiceProgress[scene.id]!.phase === 'download' && (
                          <> · {Math.round((voiceProgress[scene.id]!.fraction ?? 0) * 100)}%</>
                        )}
                      </p>
                    )}
                    <Button
                      size="sm"
                      disabled={dirty || !project.approved || blocked}
                      onClick={() => {
                        perform({
                          action: 'recording',
                          revision: project.revision,
                          sceneId: scene.id,
                        });
                      }}
                    >
                      {t('scriptEditor.recording')}
                    </Button>
                    {scene.claims.map((claim, claimIndex) => (
                      <div className="vm-script__actions" key={claimIndex}>
                        <label>
                          {t('scriptEditor.claim')}
                          <input
                            maxLength={300}
                            value={claim.value}
                            onChange={(e) =>
                              patch(index, {
                                claims: scene.claims.map((entry, i) =>
                                  i === claimIndex ? { ...entry, value: e.target.value } : entry,
                                ),
                              })
                            }
                          />
                        </label>
                        <label>
                          {t('scriptEditor.source')}
                          <select
                            value={claim.sourceId}
                            onChange={(e) =>
                              patch(index, {
                                claims: scene.claims.map((entry, i) =>
                                  i === claimIndex ? { ...entry, sourceId: e.target.value } : entry,
                                ),
                              })
                            }
                          >
                            <option value="">{t('scriptPage.choose')}</option>
                            {project.sources.map((source) => (
                              <option key={source.id} value={source.id}>
                                {source.title}
                              </option>
                            ))}
                          </select>
                        </label>
                        <Button
                          size="sm"
                          onClick={() =>
                            patch(index, {
                              claims: scene.claims.filter((_, i) => i !== claimIndex),
                            })
                          }
                        >
                          {t('scriptEditor.deleteClaim')}
                        </Button>
                      </div>
                    ))}
                    <div className="vm-script__actions">
                      <Button size="sm" disabled={index === 0} onClick={() => move(index, -1)}>
                        {t('scriptEditor.up')}
                      </Button>
                      <Button
                        size="sm"
                        disabled={index === scenes.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        {t('scriptEditor.down')}
                      </Button>
                      <Button
                        size="sm"
                        disabled={scenes.length === 1}
                        onClick={() => change(scenes.filter((row) => row.id !== scene.id))}
                      >
                        {t('scriptEditor.delete')}
                      </Button>
                      <Button
                        size="sm"
                        disabled={!project.sources.length || scene.claims.length >= 12}
                        onClick={() =>
                          patch(index, {
                            claims: [
                              ...scene.claims,
                              { value: '', sourceId: project.sources[0]?.id ?? '' },
                            ],
                          })
                        }
                      >
                        {t('scriptEditor.addClaim')}
                      </Button>
                      <Button size="sm" disabled={dirty} onClick={() => rewrite(scene.id)}>
                        {t('scriptEditor.rewriteScene')}
                      </Button>
                    </div>
                  </article>
                );
              })}
              <div className="vm-script__actions">
                <Button
                  disabled={scenes.length >= 40}
                  onClick={() =>
                    change([
                      ...scenes,
                      {
                        id: crypto.randomUUID(),
                        title: t('scriptEditor.newScene'),
                        narration: '',
                        onScreen: '',
                        claims: [],
                      },
                    ])
                  }
                >
                  {t('scriptEditor.addScene')}
                </Button>
                <Button
                  disabled={!dirty || !parsed.success}
                  onClick={() =>
                    parsed.success &&
                    perform({ action: 'save', revision: project.revision, scenes: parsed.data })
                  }
                >
                  {t('scriptEditor.save')}
                </Button>
              </div>
              <label>
                {t('scriptEditor.note')}
                <textarea
                  maxLength={800}
                  rows={2}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    setQuote(undefined);
                  }}
                />
              </label>
              <Button disabled={dirty} onClick={() => rewrite()}>
                {t('scriptEditor.rewriteAll')}
              </Button>

              <PronunciationEditor
                api={api}
                entries={project.pronunciation}
                global={project.globalPronunciation}
                disabled={busy}
                save={async (entries) => {
                  const response = await api.scriptEdit(file, {
                    action: 'pronunciation',
                    revision: project.revision,
                    entries,
                  });
                  if (!response.ok || response.data.kind !== 'project')
                    throw new Error('Could not save pronunciation');
                  setProject(response.data.project);
                  setQuote(undefined);
                }}
              />
            </div>
            <h3 hidden={!voiceStep}>{t('scriptEditor.voice')}</h3>
            <div hidden={!voiceStep}>
              <div className="vm-script__grid">
                <label>
                  {t('ai.provider')}
                  <select
                    value={voice.provider}
                    onChange={(e) => {
                      const nextProvider = e.target.value;
                      if (nextProvider === VIENEU_PROVIDER_ID) {
                        setVoice({
                          ...voice,
                          provider: VIENEU_PROVIDER_ID,
                          model: VIENEU_MODEL_ID,
                          voice: VIENEU_VOICES[0]!.id,
                          language: 'vi-VN',
                        });
                        setVoices(
                          VIENEU_VOICES.map((v) => ({
                            id: v.id,
                            name: v.name,
                            languages: ['vi-VN'],
                            tier: 'free',
                          })),
                        );
                      } else if (nextProvider === 'auto') {
                        setVoice({
                          ...voice,
                          provider: 'auto',
                          model: 'auto',
                          voice: 'auto',
                        });
                        setVoices([]);
                      } else {
                        setVoice({ ...voice, provider: nextProvider, voice: '', model: '' });
                        setVoices([]);
                      }
                      setQuote(undefined);
                    }}
                  >
                    <option value="">{t('scriptPage.choose')}</option>
                    <option value="auto">{t('vieneu.autoOption')}</option>
                    {vieneu?.installed && (
                      <option value={VIENEU_PROVIDER_ID}>{t('vieneu.providerOption')}</option>
                    )}
                    {mock && <option value="mock">{t('scriptEditor.mockVoice')}</option>}
                    {providers.map((provider) => (
                      <option key={provider.id} value={provider.id}>
                        {provider.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('ai.model')}
                  <input
                    value={voice.model}
                    maxLength={160}
                    onChange={(e) => {
                      setVoice({ ...voice, model: e.target.value });
                      setQuote(undefined);
                    }}
                  />
                </label>
                <label>
                  {t('scriptEditor.voiceId')}
                  <input
                    list="script-voices"
                    value={voice.voice}
                    maxLength={160}
                    onChange={(e) => {
                      setVoice({ ...voice, voice: e.target.value });
                      setQuote(undefined);
                    }}
                  />
                </label>
                <datalist id="script-voices">
                  {voices.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.tier === 'paid'
                        ? `${entry.name} (${t('flow.paidVoice')})`
                        : entry.name}
                    </option>
                  ))}
                </datalist>
              </div>
              {!vieneu?.installed && (
                <p className="vm-meta-note">
                  {t('vieneu.installHint')} <a href={routeHref('settings')}>{t('nav.settings')}</a>
                </p>
              )}
              <ol>
                {project.scenes.map((scene) => (
                  <li key={scene.id}>
                    {scene.title} ·{' '}
                    {voiceProgress[scene.id]
                      ? t(`scriptEditor.voicePhase.${voiceProgress[scene.id]!.phase}`)
                      : t(scene.voiceReady ? 'scriptEditor.ready' : 'scriptEditor.needsVoice')}{' '}
                    <Button
                      size="sm"
                      disabled={dirty || !project.approved}
                      onClick={() =>
                        perform({
                          action: 'recording',
                          sceneId: scene.id,
                          revision: project.revision,
                        })
                      }
                    >
                      {t('scriptEditor.recording')}
                    </Button>
                  </li>
                ))}
              </ol>
            </div>
            <div className="vm-script__actions">
              {!project.approved && (
                <Button
                  size="sm"
                  disabled={dirty || blocked}
                  data-testid="flow-approve"
                  onClick={() => perform({ action: 'approve', revision: project.revision })}
                >
                  {t('scriptEditor.approve')}
                </Button>
              )}
              <Button
                size="sm"
                hidden={!voiceStep}
                disabled={
                  !voice.provider ||
                  voice.provider === 'mock' ||
                  voice.provider === 'auto' ||
                  voice.provider === VIENEU_PROVIDER_ID
                }
                onClick={() => {
                  void api.aiList(voice.provider, 'voices').then(
                    (result) => (result.ok ? setVoices(result.data) : setError(result.error)),
                    () => setError('storage'),
                  );
                }}
              >
                {t('ai.voices')}
              </Button>
              <Button
                hidden={!voiceStep}
                disabled={
                  dirty || blocked || !project.approved || !voiceChoice.safeParse(voice).success
                }
                data-testid="flow-voice"
                onClick={() => quoteVoice()}
              >
                {t(project.approved ? 'scriptEditor.generateVoice' : 'scriptEditor.approveVoice')}
              </Button>
            </div>
            <div hidden={!voiceStep}>
              {generated !== undefined && (
                <p role="status">{t('scriptEditor.generated', { count: generated })}</p>
              )}
              <label>
                {t('scriptEditor.sample')}
                <input
                  maxLength={300}
                  value={sample}
                  onChange={(e) => {
                    setSample(e.target.value);
                    setQuote(undefined);
                  }}
                />
              </label>
              <Button
                size="sm"
                disabled={dirty || !sample.trim() || !voiceChoice.safeParse(voice).success}
                onClick={() => quoteVoice(true)}
              >
                {t('scriptEditor.preview')}
              </Button>
              {audio && <audio controls src={audio} />}
            </div>
            {quote && (
              <Dialog open onClose={() => setQuote(undefined)} title={t('flow.estimate')}>
                <p>{t('flow.time', { seconds: Math.max(5, scenes.length * 4) })}</p>
                <p>
                  {t('scriptEditor.quote', {
                    usd: quote.usd.toLocaleString(i18n.language, { maximumFractionDigits: 8 }),
                  })}
                  {quote.characters !== undefined && (
                    <> · {t('scriptEditor.characters', { count: quote.characters })}</>
                  )}
                </p>
                <Button data-testid="flow-confirm" disabled={dirty} onClick={confirm}>
                  {t(
                    quote.next.action === 'rewrite' && !quote.next.scene
                      ? 'scriptEditor.confirmAll'
                      : 'scriptEditor.confirm',
                  )}
                </Button>
                <Button variant="secondary" onClick={() => setQuote(undefined)}>
                  {t('scriptEditor.cancel')}
                </Button>
              </Dialog>
            )}
            {!!project.versions.length && (
              <>
                <h3>{t('scriptEditor.history')}</h3>
                <label>
                  {t('scriptEditor.revision')}
                  <select
                    aria-label={t('scriptEditor.revision')}
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                  >
                    <option value="">{t('scriptPage.choose')}</option>
                    {[...project.versions].reverse().map((entry, index) => (
                      <option key={entry.id} value={entry.id}>
                        {project.versions.length - index} ·{' '}
                        {new Date(entry.date).toLocaleString(i18n.language)}
                      </option>
                    ))}
                  </select>
                </label>
                {before && (
                  <>
                    <div className="vm-script__grid">
                      {[
                        { label: t('scriptEditor.previous'), entries: before.scenes },
                        { label: t('scriptEditor.current'), entries: scenes },
                      ].map((column) => (
                        <section className="vm-script__fact" key={column.label}>
                          <h4>{column.label}</h4>
                          {column.entries.map((scene) => (
                            <div key={scene.id}>
                              <strong>{scene.title}</strong>
                              <p>{scene.narration}</p>
                              <p>{scene.onScreen}</p>
                            </div>
                          ))}
                        </section>
                      ))}
                    </div>
                    <Button
                      disabled={dirty}
                      onClick={() =>
                        perform({ action: 'restore', revision: project.revision, version })
                      }
                    >
                      {t('scriptEditor.restore')}
                    </Button>
                  </>
                )}
              </>
            )}
          </fieldset>
        </>
      )}
    </Card>
  );
}
