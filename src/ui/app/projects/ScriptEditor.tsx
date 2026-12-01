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
import {
  providerGroups,
  type AiError,
  type AiState,
  type Budget,
  type CatalogItem,
  type Vendor,
} from '@core/ai';
import type { VoxMotionApi } from '../../../preload/api';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';

type Quote = {
  usd: number;
  characters?: number;
  next: Extract<EditorCommand, { approvedUsd: number }>;
};

type PresetModelId =
  | 'eleven_multilingual_v2'
  | 'eleven_flash_v2_5'
  | 'eleven_turbo_v2_5'
  | 'tts-1'
  | 'tts-1-hd'
  | 'gpt-4o-mini-tts'
  | 'neural2'
  | 'wavenet'
  | 'standard'
  | 'kokoro'
  | 'vieneu-tts-int8';

const TTS_MODELS_BY_VENDOR: Partial<Record<Vendor, readonly PresetModelId[]>> = {
  elevenlabs: ['eleven_multilingual_v2', 'eleven_flash_v2_5', 'eleven_turbo_v2_5'],
  openai: ['tts-1', 'tts-1-hd', 'gpt-4o-mini-tts'],
  google: ['neural2', 'wavenet', 'standard'],
  local: ['kokoro', 'tts-1'],
};

const PRESET_MODEL_IDS = new Set<string>([
  'eleven_multilingual_v2',
  'eleven_flash_v2_5',
  'eleven_turbo_v2_5',
  'tts-1',
  'tts-1-hd',
  'gpt-4o-mini-tts',
  'neural2',
  'wavenet',
  'standard',
  'kokoro',
  'vieneu-tts-int8',
]);

const VIENEU_CATALOG: CatalogItem[] = VIENEU_VOICES.map((v) => ({
  id: v.id,
  name: v.name,
  languages: ['vi-VN'],
  tier: 'free',
}));

function modelsForSpeechProvider(
  providerId: string,
  providers: AiState['providers'],
  rates: Budget['rates'],
): string[] {
  if (providerId === VIENEU_PROVIDER_ID) return [VIENEU_MODEL_ID];
  if (providerId === 'auto') return ['auto'];
  if (providerId === 'mock') return ['demo'];
  const provider = providers.find((p) => p.id === providerId);
  if (!provider) return [];
  const priced = rates
    .filter((r) => r.provider === providerId && (r.chars > 0 || provider.group === 'speech'))
    .map((r) => r.model);
  const presets = [...(TTS_MODELS_BY_VENDOR[provider.vendor] ?? [])];
  return [...new Set([...priced, ...presets])];
}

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
  const [rates, setRates] = useState<Budget['rates']>([]);
  const [vieneu, setVieNeu] = useState<VieNeuStatus | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState('');
  const [voices, setVoices] = useState<CatalogItem[]>([]);
  const [voiceSearch, setVoiceSearch] = useState('');
  const [freeVoicesOnly, setFreeVoicesOnly] = useState(false);
  const [customModel, setCustomModel] = useState(false);
  const [manualVoiceId, setManualVoiceId] = useState(false);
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
          setSample((prev) => prev || state.scenes[0]?.narration.slice(0, 180) || '');
        }
      })
      .catch(() => {
        if (active) setError('storage');
      });
    void api
      .aiState()
      .then((result) => {
        if (active && result.ok) {
          const speechProviders = result.data.providers.filter(
            (p) => p.group !== 'tasks' && providerGroups.speech.some((v) => v === p.vendor),
          );
          const budgetRates = result.data.budget.rates;
          setProviders(speechProviders);
          setRates(budgetRates);
          if (!mock && speechProviders.length > 0) {
            const priced = speechProviders.find((p) =>
              budgetRates.some((r) => r.provider === p.id && r.chars > 0),
            );
            const first = priced ?? speechProviders[0]!;
            const defaultModel = modelsForSpeechProvider(first.id, speechProviders, budgetRates)[0];
            setVoice((prev) =>
              prev.provider
                ? prev
                : { ...prev, provider: first.id, model: defaultModel ?? '', voice: '' },
            );
          }
        }
      })
      .catch(() => undefined);
    void api
      .vieneuStatus()
      .then((status) => {
        if (active) {
          setVieNeu(status);
          if (!mock && status.installed) {
            setVoice((prev) =>
              prev.provider
                ? prev
                : {
                    ...prev,
                    provider: VIENEU_PROVIDER_ID,
                    model: VIENEU_MODEL_ID,
                    voice: VIENEU_VOICES[0]!.id,
                    language: 'vi-VN',
                  },
            );
          }
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, file, mock, accept]);

  const selectProvider = useCallback(
    (nextProvider: string) => {
      setVoiceSearch('');
      setManualVoiceId(false);
      setCustomModel(false);
      setQuote(undefined);
      setError(undefined);
      if (nextProvider === VIENEU_PROVIDER_ID) {
        setVoice((prev) => ({
          ...prev,
          provider: VIENEU_PROVIDER_ID,
          model: VIENEU_MODEL_ID,
          voice: VIENEU_VOICES[0]!.id,
          language: 'vi-VN',
        }));
      } else if (nextProvider === 'auto') {
        setVoice((prev) => ({ ...prev, provider: 'auto', model: 'auto', voice: 'auto' }));
      } else if (nextProvider === 'mock') {
        setVoice((prev) => ({ ...prev, provider: 'mock', model: 'demo', voice: 'demo-vi' }));
      } else {
        const suggested = modelsForSpeechProvider(nextProvider, providers, rates);
        setVoice((prev) => ({
          ...prev,
          provider: nextProvider,
          model: suggested[0] ?? '',
          voice: '',
        }));
        setVoices([]);
      }
    },
    [providers, rates],
  );

  const fetchProviderVoices = useCallback(
    (providerId: string, refresh: boolean, isActive: () => boolean) => {
      void api.aiList(providerId, 'voices', refresh).then(
        (result) => {
          if (!isActive()) return;
          if (!result.ok) {
            setError(result.error);
            return;
          }
          setVoices(result.data);
          setVoice((prev) => {
            if (prev.provider !== providerId) return prev;
            if (prev.voice && result.data.some((item) => item.id === prev.voice)) return prev;
            const preferred = result.data.find((item) => item.tier !== 'paid') ?? result.data[0];
            return preferred ? { ...prev, voice: preferred.id } : prev;
          });
        },
        () => {
          if (isActive()) setError('storage');
        },
      );
    },
    [api],
  );

  // Auto-load the voice list whenever a cloud/local speech provider is active on Step 3.
  useEffect(() => {
    if (
      !voiceStep ||
      !voice.provider ||
      voice.provider === 'auto' ||
      voice.provider === 'mock' ||
      voice.provider === VIENEU_PROVIDER_ID
    )
      return;
    let active = true;
    fetchProviderVoices(voice.provider, false, () => active);
    return () => {
      active = false;
    };
  }, [voiceStep, voice.provider, fetchProviderVoices]);

  const activeVoices =
    voice.provider === VIENEU_PROVIDER_ID
      ? VIENEU_CATALOG
      : !voice.provider || voice.provider === 'auto' || voice.provider === 'mock'
        ? []
        : voices;
  const modelOptions = modelsForSpeechProvider(voice.provider, providers, rates);
  const modelInOptions = Boolean(voice.model && modelOptions.includes(voice.model));
  const hasPaidVoices = activeVoices.some((item) => item.tier === 'paid');
  const visibleVoices = activeVoices.filter((entry) => {
    if (freeVoicesOnly && entry.tier === 'paid') return false;
    const q = voiceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.name.toLowerCase().includes(q) ||
      entry.id.toLowerCase().includes(q) ||
      (entry.languages ?? []).some((l) => l.toLowerCase().includes(q))
    );
  });
  const voicedCount =
    project?.scenes.filter((s) => {
      const current = scenes.find((row) => row.id === s.id);
      return s.voiceReady && current?.narration === s.narration;
    }).length ?? 0;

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
                  disabled={scenes.length >= 200}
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
            {/* Step 1: Approve script action */}
            {!voiceStep && !project.approved && (
              <div className="vm-script__actions">
                <Button
                  variant="primary"
                  disabled={dirty || blocked}
                  data-testid="flow-approve"
                  onClick={() => perform({ action: 'approve', revision: project.revision })}
                >
                  {t('scriptEditor.approve')}
                </Button>
              </div>
            )}

            {/* Step 3: Redesigned 2-Column Voice Studio */}
            <div hidden={!voiceStep} className="vm-voice-studio" data-testid="voice-studio">
              {/* Left Column: Provider + Model + Interactive Voice List + Audition */}
              <div className="vm-voice-studio__setup">
                {/* 1. Provider, Model & Language */}
                <section className="vm-voice-panel">
                  <div className="vm-voice-panel__head">
                    <h3>{t('scriptEditor.voiceStudio.setupTitle')}</h3>
                  </div>
                  <div className="vm-voice-setup-grid">
                    <label>
                      {t('ai.provider')}
                      <select
                        data-testid="voice-provider-select"
                        value={voice.provider}
                        onChange={(e) => selectProvider(e.target.value)}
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

                    {voice.provider !== 'auto' && voice.provider !== 'mock' && (
                      <label>
                        {t('ai.model')}
                        <select
                          data-testid="voice-model-select"
                          disabled={!voice.provider}
                          value={
                            customModel || (voice.model && !modelInOptions)
                              ? '__custom__'
                              : voice.model
                          }
                          onChange={(e) => {
                            if (e.target.value === '__custom__') {
                              setCustomModel(true);
                            } else {
                              setCustomModel(false);
                              setVoice({ ...voice, model: e.target.value });
                              setQuote(undefined);
                            }
                          }}
                        >
                          {!voice.model && <option value="">{t('scriptPage.choose')}</option>}
                          {modelOptions.map((modelId) => (
                            <option key={modelId} value={modelId}>
                              {PRESET_MODEL_IDS.has(modelId)
                                ? t(
                                    `scriptEditor.voiceStudio.modelPresets.${modelId as PresetModelId}`,
                                  )
                                : modelId}
                            </option>
                          ))}
                          {voice.provider !== VIENEU_PROVIDER_ID && (
                            <option value="__custom__">
                              {t('scriptEditor.voiceStudio.customModel')}
                            </option>
                          )}
                        </select>
                      </label>
                    )}

                    <label>
                      {t('scriptEditor.voiceStudio.language')}
                      <select
                        value={voice.language}
                        onChange={(e) => {
                          setVoice({ ...voice, language: e.target.value });
                          setQuote(undefined);
                        }}
                      >
                        <option value="vi-VN">{t('scriptPage.vi')} (vi-VN)</option>
                        <option value="en-US">{t('scriptPage.en')} (en-US)</option>
                      </select>
                    </label>
                  </div>

                  {(customModel ||
                    (voice.model &&
                      !modelInOptions &&
                      voice.provider !== 'auto' &&
                      voice.provider !== 'mock')) && (
                    <label className="vm-voice-custom-input">
                      {t('ai.model')}
                      <input
                        value={voice.model}
                        maxLength={160}
                        placeholder={t('scriptEditor.voiceStudio.customModelPlaceholder')}
                        onChange={(e) => {
                          setVoice({ ...voice, model: e.target.value });
                          setQuote(undefined);
                        }}
                      />
                    </label>
                  )}

                  {!providers.length && !vieneu?.installed && !mock && (
                    <p className="vm-meta-warn">
                      {t('scriptEditor.voiceStudio.noProviderHint')}{' '}
                      <a href={routeHref('settings')}>{t('nav.settings')}</a>
                    </p>
                  )}
                  {!vieneu?.installed && providers.length > 0 && (
                    <p className="vm-meta-note">
                      {t('vieneu.installHint')}{' '}
                      <a href={routeHref('settings')}>{t('nav.settings')}</a>
                    </p>
                  )}
                </section>

                {/* 2. Interactive Visual Voice Picker */}
                <section className="vm-voice-panel">
                  <div className="vm-voice-panel__head">
                    <div className="vm-voice-panel__title-row">
                      <h3>{t('scriptEditor.voiceStudio.voiceListTitle')}</h3>
                      {activeVoices.length > 0 && (
                        <span className="vm-pill vm-pill--subtle">
                          {t('scriptEditor.voiceStudio.voiceCount', {
                            count: visibleVoices.length,
                          })}
                        </span>
                      )}
                    </div>
                    {voice.provider &&
                      voice.provider !== 'auto' &&
                      voice.provider !== 'mock' &&
                      voice.provider !== VIENEU_PROVIDER_ID && (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Icon name="refresh" size={14} />}
                          onClick={() => fetchProviderVoices(voice.provider, true, () => true)}
                        >
                          {t('ai.refresh')}
                        </Button>
                      )}
                  </div>

                  {voice.provider === 'auto' ? (
                    <p className="vm-meta-note">{t('scriptEditor.voiceStudio.autoHint')}</p>
                  ) : voice.provider === 'mock' ? (
                    <p className="vm-meta-note">{t('scriptEditor.voiceStudio.mockHint')}</p>
                  ) : (
                    <>
                      {activeVoices.length > 4 && (
                        <div className="vm-voice-toolbar">
                          <div className="vm-hub__search vm-voice-toolbar__search">
                            <Icon name="search" size={15} />
                            <input
                              type="search"
                              aria-label={t('scriptEditor.voiceStudio.searchVoices')}
                              placeholder={t('scriptEditor.voiceStudio.searchVoices')}
                              value={voiceSearch}
                              onChange={(e) => setVoiceSearch(e.target.value)}
                            />
                          </div>
                          {hasPaidVoices && (
                            <label className="vm-voice-filter-check">
                              <input
                                type="checkbox"
                                checked={freeVoicesOnly}
                                onChange={(e) => setFreeVoicesOnly(e.target.checked)}
                              />
                              <span>{t('scriptEditor.voiceStudio.freeOnly')}</span>
                            </label>
                          )}
                        </div>
                      )}

                      {visibleVoices.length > 0 ? (
                        <div className="vm-voice-grid" data-testid="voice-picker-grid">
                          {visibleVoices.map((entry) => {
                            const active = voice.voice === entry.id;
                            const langs = (entry.languages ?? []).slice(0, 3);
                            return (
                              <button
                                key={entry.id}
                                type="button"
                                className={`vm-voice-card${active ? ' is-active' : ''}`}
                                aria-pressed={active}
                                onClick={() => {
                                  setVoice({ ...voice, voice: entry.id });
                                  setQuote(undefined);
                                }}
                              >
                                <span className="vm-voice-card__top">
                                  <strong className="vm-voice-card__name">{entry.name}</strong>
                                  {active && (
                                    <span className="vm-voice-card__check" aria-hidden="true">
                                      <Icon name="check" size={12} />
                                    </span>
                                  )}
                                </span>
                                <span className="vm-voice-card__meta">
                                  {entry.tier === 'paid' ? (
                                    <span className="vm-badge vm-badge--paid">
                                      {t('flow.paidVoice')}
                                    </span>
                                  ) : (
                                    <span className="vm-badge vm-badge--free">
                                      {t('scriptEditor.voiceStudio.freeBadge')}
                                    </span>
                                  )}
                                  {langs.map((l) => (
                                    <span key={l} className="vm-badge vm-mono">
                                      {l}
                                    </span>
                                  ))}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="vm-meta-note">
                          {t('scriptEditor.voiceStudio.noVoicesFound')}
                        </p>
                      )}

                      <div className="vm-voice-manual-wrap">
                        <button
                          type="button"
                          className="vm-voice-manual-toggle"
                          onClick={() => setManualVoiceId((v) => !v)}
                        >
                          {t('scriptEditor.voiceStudio.customVoiceToggle')}
                        </button>
                        {manualVoiceId && (
                          <label>
                            <span className="vm-sr-only">{t('scriptEditor.voiceId')}</span>
                            <input
                              value={voice.voice}
                              maxLength={160}
                              placeholder={t('scriptEditor.voiceStudio.customVoicePlaceholder')}
                              onChange={(e) => {
                                setVoice({ ...voice, voice: e.target.value });
                                setQuote(undefined);
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </>
                  )}
                </section>

                {/* 3. Inline Audition Before Batch Generation */}
                <section className="vm-voice-panel">
                  <div className="vm-voice-panel__head">
                    <h3>{t('scriptEditor.voiceStudio.auditionTitle')}</h3>
                  </div>
                  <div className="vm-voice-audition">
                    <label>
                      <span className="vm-sr-only">{t('scriptEditor.sample')}</span>
                      <input
                        maxLength={300}
                        placeholder={t('scriptEditor.voiceStudio.samplePlaceholder')}
                        value={sample}
                        onChange={(e) => {
                          setSample(e.target.value);
                          setQuote(undefined);
                        }}
                      />
                    </label>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Icon name="mic" size={14} />}
                      disabled={dirty || !sample.trim() || !voiceChoice.safeParse(voice).success}
                      onClick={() => quoteVoice(true)}
                    >
                      {t('scriptEditor.preview')}
                    </Button>
                  </div>
                  {audio && <audio className="vm-voice-player" controls src={audio} />}
                </section>
              </div>

              {/* Right Column: Sticky Generate Action + Clean Per-Scene Queue */}
              <div className="vm-voice-studio__queue">
                <section className="vm-voice-panel vm-voice-summary">
                  <div className="vm-voice-panel__head">
                    <h3>{t('scriptEditor.voiceStudio.queueTitle')}</h3>
                    <span
                      className={`vm-pill ${hasAudioForAll ? 'vm-pill--ok' : 'vm-pill--accent'}`}
                    >
                      {t('scriptEditor.voiceStudio.readySummary', {
                        ready: voicedCount,
                        total: project.scenes.length,
                      })}
                    </span>
                  </div>
                  <div className="vm-project-card__progress" aria-hidden="true">
                    <span
                      style={{
                        width: `${project.scenes.length ? Math.round((voicedCount / project.scenes.length) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  {hasAudioForAll && (
                    <p className="vm-meta-note">{t('scriptEditor.voiceStudio.allReady')}</p>
                  )}
                  <div className="vm-voice-summary__cta">
                    {!project.approved && (
                      <Button
                        size="md"
                        variant="secondary"
                        disabled={dirty || blocked}
                        onClick={() => perform({ action: 'approve', revision: project.revision })}
                      >
                        {t('scriptEditor.approve')}
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="lg"
                      icon={<Icon name="mic" size={17} />}
                      className="vm-composer__submit"
                      disabled={
                        dirty ||
                        blocked ||
                        !project.approved ||
                        !voiceChoice.safeParse(voice).success
                      }
                      data-testid="flow-voice"
                      onClick={() => quoteVoice()}
                    >
                      {t(
                        project.approved
                          ? 'scriptEditor.generateVoice'
                          : 'scriptEditor.approveVoice',
                      )}
                    </Button>
                  </div>
                  {generated !== undefined && (
                    <p role="status" className="vm-meta-note">
                      {t('scriptEditor.generated', { count: generated })}
                    </p>
                  )}
                </section>

                <ol className="vm-voice-queue">
                  {project.scenes.map((scene, index) => {
                    const phase = voiceProgress[scene.id];
                    const readyScene = scene.voiceReady && !phase;
                    return (
                      <li key={scene.id} className="vm-voice-scene">
                        <span className="vm-scene-num vm-mono">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <div className="vm-voice-scene__copy">
                          <div className="vm-voice-scene__top">
                            <strong>{scene.title}</strong>
                            <span
                              className={`vm-pill ${readyScene ? 'vm-pill--ok' : 'vm-pill--subtle'}`}
                            >
                              {phase
                                ? t(`scriptEditor.voicePhase.${phase.phase}`)
                                : t(readyScene ? 'scriptEditor.ready' : 'scriptEditor.needsVoice')}
                            </span>
                          </div>
                          <p className="vm-voice-scene__narration">{scene.narration}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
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
                    );
                  })}
                </ol>
              </div>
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
            {!voiceStep && !!project.versions.length && (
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
