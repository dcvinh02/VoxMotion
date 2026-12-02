import { Dialog } from '../../components/Dialog';
import type { VoiceProgress } from '../../../core/project/scriptEditor';
import { PronunciationEditor } from '../settings/PronunciationCard';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { InfoTip, Tooltip } from '../../components/Tooltip';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';

type Quote = {
  usd: number;
  characters?: number;
  next: Extract<EditorCommand, { approvedUsd: number }>;
};

type PresetModelId =
  | 'eleven_v3'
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
  elevenlabs: ['eleven_v3', 'eleven_multilingual_v2', 'eleven_flash_v2_5', 'eleven_turbo_v2_5'],
  openai: ['gpt-4o-mini-tts', 'tts-1', 'tts-1-hd'],
  google: ['neural2', 'wavenet', 'standard'],
  local: ['kokoro', 'tts-1'],
};

const DEFAULT_CHAR_RATE: Partial<Record<Vendor, number>> = {
  elevenlabs: 220,
  openai: 15,
  google: 16,
  local: 0,
};

const PRESET_MODEL_IDS = new Set<string>([
  'eleven_v3',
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

const secBadge = (seconds: number) => `${seconds}s`;

function dataUriToBlobUrl(uri: string): { url: string; revoke: boolean } {
  const match = /^data:([^;,]+)?;base64,(.*)$/s.exec(uri);
  if (!match) return { url: uri, revoke: false };
  const mime = match[1] || 'audio/mpeg';
  const binary = atob(match[2] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { url: URL.createObjectURL(new Blob([bytes], { type: mime })), revoke: true };
}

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
  liveModels: CatalogItem[] = [],
): { id: string; name?: string; priced: boolean }[] {
  if (providerId === VIENEU_PROVIDER_ID) return [{ id: VIENEU_MODEL_ID, priced: true }];
  if (providerId === 'auto') return [{ id: 'auto', priced: true }];
  if (providerId === 'mock') return [{ id: 'demo', priced: true }];
  const provider = providers.find((p) => p.id === providerId);
  if (!provider) return [];
  const pricedSet = new Set(rates.filter((r) => r.provider === providerId).map((r) => r.model));
  const priced = [...pricedSet].filter(
    (m) =>
      rates.some((r) => r.provider === providerId && r.model === m && r.chars > 0) ||
      provider.group === 'speech',
  );
  const liveMap = new Map(liveModels.map((m) => [m.id, m.name]));
  const presets = [...(TTS_MODELS_BY_VENDOR[provider.vendor] ?? [])];
  const ids = [...new Set([...liveModels.map((m) => m.id), ...priced, ...presets])];
  return ids.map((id) => ({
    id,
    name: liveMap.get(id),
    priced: provider.vendor === 'local' || pricedSet.has(id),
  }));
}

function sceneVoicePercent(phase: VoiceProgress | undefined, ready: boolean): number {
  if (!phase) return ready ? 100 : 0;
  switch (phase.phase) {
    case 'queued':
      return 10;
    case 'synthesis':
      return 48;
    case 'download':
      return Math.min(78, 52 + Math.round((phase.fraction ?? 0) * 24));
    case 'alignment':
      return 84;
    case 'done':
    case 'error':
      return 100;
    default:
      return ready ? 100 : 0;
  }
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
  const [selectedSceneId, setSelectedSceneId] = useState<string>('');
  const [error, setError] = useState<AiError>();
  const [providers, setProviders] = useState<AiState['providers']>([]);
  const [budget, setBudget] = useState<Budget>();
  const [rates, setRates] = useState<Budget['rates']>([]);
  const [vieneu, setVieNeu] = useState<VieNeuStatus | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState('');
  const [voices, setVoices] = useState<CatalogItem[]>([]);
  const [liveModels, setLiveModels] = useState<CatalogItem[]>([]);
  const [voiceSearch, setVoiceSearch] = useState('');
  const [voiceLangFilter, setVoiceLangFilter] = useState<'all' | 'vi' | 'en'>('all');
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
  const [audioPlayError, setAudioPlayError] = useState('');
  const [playingSceneId, setPlayingSceneId] = useState('');
  const sceneAudioRef = useRef<HTMLAudioElement | null>(null);
  const sceneAudioUrlRef = useRef<string | null>(null);
  const sampleAudioUrlRef = useRef<string | null>(null);
  const stopSceneAudio = useCallback(() => {
    if (sceneAudioRef.current) {
      sceneAudioRef.current.pause();
      sceneAudioRef.current.src = '';
      sceneAudioRef.current = null;
    }
    if (sceneAudioUrlRef.current) {
      URL.revokeObjectURL(sceneAudioUrlRef.current);
      sceneAudioUrlRef.current = null;
    }
    setPlayingSceneId('');
  }, []);
  useEffect(() => stopSceneAudio, [stopSceneAudio, file, voiceStep]);
  useEffect(
    () => () => {
      if (sampleAudioUrlRef.current) {
        URL.revokeObjectURL(sampleAudioUrlRef.current);
        sampleAudioUrlRef.current = null;
      }
    },
    [],
  );
  async function toggleSceneAudio(sceneId: string) {
    setAudioPlayError('');
    if (playingSceneId === sceneId) {
      stopSceneAudio();
      return;
    }
    stopSceneAudio();
    setPlayingSceneId(sceneId);
    try {
      const res = await api.scriptEdit(file, { action: 'sceneAudio', sceneId });
      if (!res.ok || res.data.kind !== 'audio') {
        setPlayingSceneId('');
        if (!res.ok) setError(res.error);
        return;
      }
      const { url, revoke } = dataUriToBlobUrl(res.data.data);
      if (revoke) sceneAudioUrlRef.current = url;
      const el = new Audio(url);
      el.preload = 'auto';
      sceneAudioRef.current = el;
      el.onended = () => {
        if (sceneAudioRef.current === el) stopSceneAudio();
      };
      el.onerror = () => {
        if (sceneAudioRef.current === el) {
          stopSceneAudio();
          setAudioPlayError(t('scriptEditor.voiceStudio.audioPlayFailed'));
        }
      };
      await el.play();
    } catch {
      stopSceneAudio();
      setAudioPlayError(t('scriptEditor.voiceStudio.audioPlayFailed'));
    }
  }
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

  const reloadProject = useCallback(
    (preserveLocalDraft = false) => {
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
            if (preserveLocalDraft) {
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
      return () => {
        active = false;
      };
    },
    [api, file, mock, accept],
  );

  useEffect(() => {
    const cancelOpen = reloadProject(true);
    let active = true;
    void api
      .aiState()
      .then((result) => {
        if (active && result.ok) {
          const speechProviders = result.data.providers.filter(
            (p) => p.group !== 'tasks' && providerGroups.speech.some((v) => v === p.vendor),
          );
          const budgetRates = result.data.budget.rates;
          setProviders(speechProviders);
          setBudget(result.data.budget);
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
                : { ...prev, provider: first.id, model: defaultModel?.id ?? '', voice: '' },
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
      cancelOpen();
    };
  }, [api, mock, reloadProject]);

  // Keep project revision fresh when switching into Step 3 (e.g. after editing assets on Step 2).
  useEffect(() => {
    if (!voiceStep) return;
    return reloadProject(false);
  }, [voiceStep, reloadProject]);

  const selectProvider = useCallback(
    (nextProvider: string) => {
      setVoiceSearch('');
      setVoiceLangFilter('all');
      setManualVoiceId(false);
      setCustomModel(false);
      setQuote(undefined);
      setError(undefined);
      setLiveModels([]);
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
        const pricedFirst = suggested.find((m) => m.priced) ?? suggested[0];
        setVoice((prev) => ({
          ...prev,
          provider: nextProvider,
          model: pricedFirst?.id ?? '',
          voice: '',
        }));
        setVoices([]);
      }
    },
    [providers, rates],
  );

  const fetchProviderCatalog = useCallback(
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
      void api.aiList(providerId, 'models', refresh).then(
        (result) => {
          if (!isActive() || !result.ok) return;
          setLiveModels(result.data);
        },
        () => undefined,
      );
    },
    [api],
  );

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
    fetchProviderCatalog(voice.provider, false, () => active);
    return () => {
      active = false;
    };
  }, [voiceStep, voice.provider, fetchProviderCatalog]);

  const activeVoices =
    voice.provider === VIENEU_PROVIDER_ID
      ? VIENEU_CATALOG
      : !voice.provider || voice.provider === 'auto' || voice.provider === 'mock'
        ? []
        : voices;
  const modelOptions = modelsForSpeechProvider(voice.provider, providers, rates, liveModels);
  const modelInOptions = Boolean(voice.model && modelOptions.some((m) => m.id === voice.model));
  const hasPaidVoices = activeVoices.some((item) => item.tier === 'paid');
  const visibleVoices = activeVoices.filter((entry) => {
    if (freeVoicesOnly && entry.tier === 'paid') return false;
    if (voiceLangFilter !== 'all') {
      const langs = (entry.languages ?? []).map((l) => l.toLowerCase());
      const matchesLang =
        langs.some((l) => l.startsWith(voiceLangFilter)) ||
        (voiceLangFilter === 'vi' && /viet/i.test(entry.name));
      if (!matchesLang) return false;
    }
    const q = voiceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.name.toLowerCase().includes(q) ||
      entry.id.toLowerCase().includes(q) ||
      (entry.languages ?? []).some((l) => l.toLowerCase().includes(q))
    );
  });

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
  const chars = scenes.reduce((total, scene) => total + [...scene.narration].length, 0);
  const timings = new Map(project?.scenes.map((scene) => [scene.id, scene]));
  const secondsFor = (scene: EditableScene) => {
    const saved = timings.get(scene.id);
    return saved?.narration === scene.narration
      ? saved.seconds
      : estimateSceneSeconds(scene.narration);
  };
  const total = Math.round(scenes.reduce((sum, scene) => sum + secondsFor(scene), 0) * 10) / 10;
  const voicedCount =
    project?.scenes.filter((s) => {
      const current = scenes.find((row) => row.id === s.id);
      return s.voiceReady && current?.narration === s.narration;
    }).length ?? 0;
  const hasAudioForAll = scenes.length > 0 && voicedCount === scenes.length;
  const before = project?.versions.find((entry) => entry.id === version);

  const activeProgressEntries = Object.values(voiceProgress);
  const liveProgressTotal = activeProgressEntries.length;
  const liveProgressDone = activeProgressEntries.filter((p) => p.phase === 'done').length;
  const liveProgressPct = liveProgressTotal
    ? Math.round(
        activeProgressEntries.reduce((sum, p) => sum + sceneVoicePercent(p, false), 0) /
          liveProgressTotal,
      )
    : 0;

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
          setAudioPlayError('');
          if (sampleAudioUrlRef.current) {
            URL.revokeObjectURL(sampleAudioUrlRef.current);
            sampleAudioUrlRef.current = null;
          }
          const { url, revoke } = dataUriToBlobUrl(result.data.data);
          if (revoke) sampleAudioUrlRef.current = url;
          setAudio(url);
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

  function applyDefaultModelRate() {
    if (!budget || !voice.provider || !voice.model) return;
    const provider = providers.find((p) => p.id === voice.provider);
    if (!provider) return;
    const existingRate = rates.find((r) => r.provider === voice.provider && r.chars > 0)?.chars;
    const charPrice = existingRate ?? DEFAULT_CHAR_RATE[provider.vendor] ?? 20;
    const nextRates = [
      ...budget.rates.filter((r) => !(r.provider === voice.provider && r.model === voice.model)),
      { provider: voice.provider, model: voice.model, input: 0, output: 0, chars: charPrice },
    ];
    const nextBudget: Budget = { ...budget, rates: nextRates };
    const op = runTask({
      title: text('ai.loading'),
      category: 'ai',
      run: () => api.aiBudget(nextBudget),
    });
    setTaskId(op.id);
    void op.result.then((res) => {
      if (res.ok) {
        setBudget(res.data.budget);
        setRates(res.data.budget.rates);
        setError(undefined);
        quoteVoice(false);
      } else {
        setError(res.error);
      }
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

  const visibleScriptScenes = selectedSceneId
    ? scenes
        .map((scene, index) => ({ scene, index }))
        .filter(({ scene }) => scene.id === selectedSceneId)
    : scenes.map((scene, index) => ({ scene, index }));

  return (
    <div className="vm-editor-shell">
      {/* Compact Project Context Strip */}
      <header className="vm-editor-strip">
        <div className="vm-editor-strip__left">
          <h2>{project?.title ?? t('scriptEditor.title')}</h2>
          {project && (
            <div className="vm-editor-strip__pills">
              <span className="vm-pill vm-pill--accent vm-mono" data-testid="locked-format-badge">
                {t('hub.formatLocked', { format: project.format })}
              </span>
              <span
                className={`vm-pill ${project.approved && !dirty ? 'vm-pill--ok' : 'vm-pill--subtle'}`}
              >
                {t(project.approved && !dirty ? 'scriptEditor.approved' : 'scriptEditor.draft')}
              </span>
              <span className="vm-meta-note">
                {t(hasAudioForAll ? 'scriptEditor.audioLength' : 'scriptEditor.total', {
                  seconds: new Intl.NumberFormat(i18n.language).format(total),
                  chars,
                })}
              </span>
            </div>
          )}
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon={<Icon name="folder" size={14} />}
          onClick={() => void api.showItemInFolder(file)}
        >
          {t('scriptPage.reveal')}
        </Button>
      </header>

      {task?.visible && task.status === 'running' && !voiceStep && (
        <TaskProgress task={task} compact />
      )}
      {dirty && (
        <p role="status" className="vm-editor-banner vm-editor-banner--warn">
          {t('scriptEditor.unsaved')}
        </p>
      )}
      {error && !voiceStep && (
        <div role="alert" className="vm-voice-alert">
          <Icon name="alert" size={16} />
          <span>{t(`ai.errors.${error}`)}</span>
        </div>
      )}
      {fallbackNotice && (
        <p role="status" className="vm-editor-banner vm-editor-banner--warn">
          {fallbackNotice}
        </p>
      )}

      {project && (
        <>
          {/* STEP 1: Clean 2-Column Editorial Script Studio */}
          <div hidden={voiceStep} className="vm-script-studio" data-testid="script-studio">
            {/* Left Sticky Outline & Studio Tools */}
            <aside className="vm-script-studio__rail">
              <Card className="vm-script-rail-card">
                <div className="vm-script-rail-card__head">
                  <strong>{t('scriptEditor.outlineTitle')}</strong>
                  <span className="vm-pill vm-pill--subtle">
                    {t('hub.scenesCount', { count: scenes.length })}
                  </span>
                </div>

                <div className="vm-script-rail-card__actions">
                  {dirty && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busy || !parsed.success}
                      onClick={() =>
                        parsed.success &&
                        perform({ action: 'save', revision: project.revision, scenes: parsed.data })
                      }
                    >
                      {t('scriptEditor.save')}
                    </Button>
                  )}
                  {!project.approved && (
                    <Button
                      variant={dirty ? 'secondary' : 'primary'}
                      size="sm"
                      disabled={busy || dirty || blocked}
                      data-testid="flow-approve"
                      onClick={() => perform({ action: 'approve', revision: project.revision })}
                    >
                      {t('scriptEditor.approve')}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Icon name="plus" size={14} />}
                    disabled={busy || scenes.length >= 200}
                    onClick={() => {
                      const nextId = crypto.randomUUID();
                      change([
                        ...scenes,
                        {
                          id: nextId,
                          title: t('scriptEditor.newScene'),
                          narration: '',
                          onScreen: '',
                          claims: [],
                        },
                      ]);
                      setSelectedSceneId(nextId);
                    }}
                  >
                    {t('scriptEditor.addScene')}
                  </Button>
                </div>

                <nav className="vm-outline-list" aria-label={t('scriptEditor.outlineTitle')}>
                  <button
                    type="button"
                    className={`vm-outline-item${!selectedSceneId ? ' is-active' : ''}`}
                    onClick={() => setSelectedSceneId('')}
                  >
                    <span className="vm-outline-item__num">
                      <Icon name="layers" size={13} />
                    </span>
                    <span className="vm-outline-item__title">
                      {t('scriptEditor.allScenesFilter')}
                    </span>
                    <span className="vm-outline-item__meta vm-mono">{secBadge(total)}</span>
                  </button>
                  {scenes.map((scene, idx) => {
                    const stored = project.scenes.find((r) => r.id === scene.id);
                    const hasIssue = Boolean(stored?.issues.length);
                    const active = selectedSceneId === scene.id;
                    return (
                      <button
                        key={scene.id}
                        type="button"
                        className={`vm-outline-item${active ? ' is-active' : ''}${hasIssue ? ' has-issue' : ''}`}
                        onClick={() => setSelectedSceneId(active ? '' : scene.id)}
                      >
                        <span className="vm-outline-item__num vm-mono">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="vm-outline-item__title">{scene.title}</span>
                        <span className="vm-outline-item__meta vm-mono">
                          {secBadge(secondsFor(scene))}
                        </span>
                      </button>
                    );
                  })}
                </nav>
              </Card>

              <Card className="vm-script-rail-card">
                <details className="vm-rail-details">
                  <summary>{t('scriptEditor.rewriteAll')}</summary>
                  <div className="vm-rail-details__body">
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
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy || dirty}
                      onClick={() => rewrite()}
                    >
                      {t('scriptEditor.rewriteAll')}
                    </Button>
                  </div>
                </details>

                <details className="vm-rail-details">
                  <summary>{t('scriptEditor.aiToolsTitle')}</summary>
                  <div className="vm-rail-details__body">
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
                </details>

                {!!project.versions.length && (
                  <details className="vm-rail-details">
                    <summary>{t('scriptEditor.history')}</summary>
                    <div className="vm-rail-details__body">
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
                                  </div>
                                ))}
                              </section>
                            ))}
                          </div>
                          <Button
                            size="sm"
                            disabled={busy || dirty}
                            onClick={() =>
                              perform({
                                action: 'restore',
                                revision: project.revision,
                                version,
                              })
                            }
                          >
                            {t('scriptEditor.restore')}
                          </Button>
                        </>
                      )}
                    </div>
                  </details>
                )}
              </Card>
            </aside>

            {/* Right Clean Scene Cards */}
            <fieldset disabled={busy} className="vm-composer__fieldset vm-script-studio__cards">
              {visibleScriptScenes.map(({ scene, index }) => {
                const stored = project.scenes.find((row) => row.id === scene.id);
                const narrationChanged = stored?.narration !== scene.narration;
                return (
                  <Card key={scene.id} className="vm-scene-card">
                    <header className="vm-scene-card__head">
                      <div className="vm-scene-card__title-meta">
                        <span className="vm-scene-num vm-mono">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="vm-pill vm-pill--subtle vm-mono">
                          {t(
                            stored?.voiceReady && !narrationChanged
                              ? 'scriptEditor.audioLength'
                              : 'scriptEditor.total',
                            {
                              seconds: new Intl.NumberFormat(i18n.language).format(
                                secondsFor(scene),
                              ),
                              chars: [...scene.narration].length,
                            },
                          )}
                        </span>
                        {scene.claims.length > 0 && (
                          <span className="vm-pill vm-pill--subtle">
                            {t('scriptEditor.claimsCount', { count: scene.claims.length })}
                          </span>
                        )}
                      </div>
                      <div className="vm-scene-card__tools">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={index === 0}
                          onClick={() => move(index, -1)}
                        >
                          {t('scriptEditor.up')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={index === scenes.length - 1}
                          onClick={() => move(index, 1)}
                        >
                          {t('scriptEditor.down')}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Icon name="sparkle" size={13} />}
                          disabled={dirty}
                          onClick={() => rewrite(scene.id)}
                        >
                          {t('scriptEditor.rewriteScene')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('scriptEditor.delete')}
                          icon={<Icon name="trash" size={14} />}
                          disabled={scenes.length === 1}
                          onClick={() => {
                            if (selectedSceneId === scene.id) setSelectedSceneId('');
                            change(scenes.filter((row) => row.id !== scene.id));
                          }}
                        />
                      </div>
                    </header>

                    <div className="vm-scene-card__top-fields">
                      <label>
                        {t('scriptEditor.sceneTitle')}
                        <input
                          maxLength={300}
                          value={scene.title}
                          onChange={(e) => patch(index, { title: e.target.value })}
                        />
                      </label>
                      <label>
                        <span>
                          {t('scriptEditor.onScreen')}
                          <InfoTip
                            content={t('tooltips.projects.onScreen')}
                            label={t('scriptEditor.onScreen')}
                            align="end"
                          />
                        </span>
                        <input
                          maxLength={300}
                          value={scene.onScreen}
                          onChange={(e) => patch(index, { onScreen: e.target.value })}
                        />
                      </label>
                    </div>

                    <label className="vm-scene-card__narration">
                      {t('scriptEditor.narration')}
                      <textarea
                        aria-label={t('scriptEditor.narration')}
                        rows={3}
                        maxLength={800}
                        value={scene.narration}
                        onChange={(e) => patch(index, { narration: e.target.value })}
                      />
                    </label>

                    {stored?.issues.length ? (
                      <div role="alert" className="vm-voice-alert">
                        <Icon name="alert" size={15} />
                        <span>
                          {t('scriptPage.unsupported', { values: stored.issues.join(', ') })}
                        </span>
                      </div>
                    ) : null}

                    {(scene.claims.length > 0 || project.sources.length > 0) && (
                      <div className="vm-scene-card__claims">
                        {scene.claims.map((claim, claimIndex) => (
                          <div className="vm-scene-claim-row" key={claimIndex}>
                            <label>
                              {t('scriptEditor.claim')}
                              <input
                                maxLength={300}
                                value={claim.value}
                                onChange={(e) =>
                                  patch(index, {
                                    claims: scene.claims.map((entry, i) =>
                                      i === claimIndex
                                        ? { ...entry, value: e.target.value }
                                        : entry,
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
                                      i === claimIndex
                                        ? { ...entry, sourceId: e.target.value }
                                        : entry,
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
                              variant="ghost"
                              aria-label={t('scriptEditor.deleteClaim')}
                              icon={<Icon name="trash" size={14} />}
                              onClick={() =>
                                patch(index, {
                                  claims: scene.claims.filter((_, i) => i !== claimIndex),
                                })
                              }
                            />
                          </div>
                        ))}
                        {project.sources.length > 0 && scene.claims.length < 12 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<Icon name="plus" size={13} />}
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
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </fieldset>
          </div>

          {/* STEP 3: Upgraded 2-Column Voice Studio with Live Models & Per-Scene Progress Bars */}
          <div hidden={!voiceStep} className="vm-voice-studio" data-testid="voice-studio">
            {/* Left Column: Provider + Live Model Presets + Interactive Voice Picker + Audition */}
            <fieldset disabled={busy} className="vm-composer__fieldset vm-voice-studio__setup">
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
                            setError(undefined);
                          }
                        }}
                      >
                        {!voice.model && <option value="">{t('scriptPage.choose')}</option>}
                        {modelOptions.map((item) => {
                          const label = PRESET_MODEL_IDS.has(item.id)
                            ? t(`scriptEditor.voiceStudio.modelPresets.${item.id as PresetModelId}`)
                            : item.name && item.name !== item.id
                              ? `${item.name} (${item.id})`
                              : item.id;
                          return (
                            <option key={item.id} value={item.id}>
                              {item.priced
                                ? label
                                : `${label} · ${t('scriptEditor.voiceStudio.unpricedTag')}`}
                            </option>
                          );
                        })}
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
                      <option value="vi-VN">{t('scriptPage.vi')}</option>
                      <option value="en-US">{t('scriptPage.en')}</option>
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
                        setError(undefined);
                      }}
                    />
                  </label>
                )}

                {!providers.length && !vieneu?.installed && !mock && (
                  <p className="vm-meta-warn">
                    {t('scriptEditor.voiceStudio.noProviderHint')}{' '}
                    <a href={routeHref('ai')}>{t('nav.ai')}</a>
                  </p>
                )}
                {!vieneu?.installed && providers.length > 0 && (
                  <p className="vm-meta-note">
                    {t('vieneu.installHint')}{' '}
                    <a href={routeHref('settings')}>{t('nav.settings')}</a>
                  </p>
                )}
              </section>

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
                        onClick={() => fetchProviderCatalog(voice.provider, true, () => true)}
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
                        <div className="vm-voice-lang-chips">
                          {(['all', 'vi', 'en'] as const).map((code) => (
                            <button
                              key={code}
                              type="button"
                              className={`vm-chip${voiceLangFilter === code ? ' is-active' : ''}`}
                              onClick={() => setVoiceLangFilter(code)}
                            >
                              {t(
                                code === 'all'
                                  ? 'scriptEditor.voiceStudio.langAll'
                                  : code === 'vi'
                                    ? 'scriptEditor.voiceStudio.langVi'
                                    : 'scriptEditor.voiceStudio.langEn',
                              )}
                            </button>
                          ))}
                        </div>
                        {hasPaidVoices && (
                          <label className="vm-voice-filter-check">
                            <input
                              type="checkbox"
                              checked={freeVoicesOnly}
                              onChange={(e) => setFreeVoicesOnly(e.target.checked)}
                            />
                            <span>
                              {t('scriptEditor.voiceStudio.freeOnly')}
                              <InfoTip
                                content={t('tooltips.projects.freeVoicesOnly')}
                                label={t('scriptEditor.voiceStudio.freeOnly')}
                              />
                            </span>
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
                                setError(undefined);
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
                      <p className="vm-meta-note">{t('scriptEditor.voiceStudio.noVoicesFound')}</p>
                    )}

                    <div className="vm-voice-manual-wrap">
                      <Tooltip
                        content={t('tooltips.projects.customVoiceId')}
                        placement="top"
                        align="start"
                      >
                        <button
                          type="button"
                          className="vm-voice-manual-toggle"
                          onClick={() => setManualVoiceId((v) => !v)}
                        >
                          {t('scriptEditor.voiceStudio.customVoiceToggle')}
                        </button>
                      </Tooltip>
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
                              setError(undefined);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </>
                )}
              </section>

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
                {audio && (
                  <audio
                    className="vm-voice-player"
                    controls
                    src={audio}
                    onError={() => setAudioPlayError(t('scriptEditor.voiceStudio.audioPlayFailed'))}
                  />
                )}
                {audioPlayError && (
                  <p role="alert" className="vm-meta-note">
                    {audioPlayError}
                  </p>
                )}
              </section>
            </fieldset>

            {/* Right Column: Live Status + Unmissable Alerts + Per-Scene Progress Bars */}
            <div className="vm-voice-studio__queue">
              <section className="vm-voice-panel vm-voice-summary">
                <div className="vm-voice-panel__head">
                  <h3>{t('scriptEditor.voiceStudio.queueTitle')}</h3>
                  <span className={`vm-pill ${hasAudioForAll ? 'vm-pill--ok' : 'vm-pill--accent'}`}>
                    {t('scriptEditor.voiceStudio.readySummary', {
                      ready: voicedCount,
                      total: project.scenes.length,
                    })}
                  </span>
                </div>

                {/* Overall progress bar (live during generation or static summary) */}
                <div className="vm-voice-overall-progress">
                  <div className="vm-voice-bar" aria-hidden="true">
                    <span
                      className={`vm-voice-bar__fill${busy && liveProgressTotal > 0 ? ' is-running' : hasAudioForAll ? ' is-done' : ''}`}
                      style={{
                        width: `${
                          busy && liveProgressTotal > 0
                            ? liveProgressPct
                            : project.scenes.length
                              ? Math.round((voicedCount / project.scenes.length) * 100)
                              : 0
                        }%`,
                      }}
                    />
                  </div>
                  {busy && liveProgressTotal > 0 && (
                    <span className="vm-meta-note vm-mono">
                      {t('scriptEditor.voiceStudio.generatingOverall', {
                        done: liveProgressDone,
                        total: liveProgressTotal,
                        pct: liveProgressPct,
                      })}
                    </span>
                  )}
                </div>

                {task?.visible && task.status === 'running' && <TaskProgress task={task} compact />}

                {/* Prominent Inline Error Alert RIGHT NEXT TO THE GENERATE BUTTON */}
                {error && (
                  <div role="alert" className="vm-voice-alert" data-testid="voice-error-alert">
                    <Icon name="alert" size={16} />
                    <div className="vm-voice-alert__body">
                      <strong>{t(`ai.errors.${error}`)}</strong>
                      <div className="vm-voice-alert__actions">
                        {error === 'price' && budget && voice.provider && voice.model && (
                          <Button
                            size="sm"
                            variant="primary"
                            type="button"
                            disabled={busy}
                            onClick={applyDefaultModelRate}
                          >
                            {t('scriptEditor.voiceStudio.fixPriceAction')}
                          </Button>
                        )}
                        {error === 'staleScript' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setError(undefined);
                              reloadProject(false);
                            }}
                          >
                            {t('scriptEditor.voiceStudio.reloadRevisionAction')}
                          </Button>
                        )}
                        {(['price', 'budget'] as const).some((e) => e === error) && (
                          <a href={routeHref('costs')}>{t('nav.costs')}</a>
                        )}
                        {(['missingKey', 'auth', 'permission', 'voicePermission'] as const).some(
                          (e) => e === error,
                        ) && <a href={routeHref('ai')}>{t('nav.ai')}</a>}
                      </div>
                    </div>
                  </div>
                )}

                {audioPlayError && (
                  <div role="alert" className="vm-voice-alert" data-testid="voice-audio-error">
                    <Icon name="alert" size={16} />
                    <div className="vm-voice-alert__body">
                      <strong>{audioPlayError}</strong>
                    </div>
                  </div>
                )}

                {hasAudioForAll && !error && (
                  <p className="vm-meta-note">{t('scriptEditor.voiceStudio.allReady')}</p>
                )}

                <div className="vm-voice-summary__cta">
                  {!project.approved && (
                    <Button
                      size="md"
                      variant="secondary"
                      disabled={busy || dirty || blocked}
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
                      busy ||
                      dirty ||
                      blocked ||
                      !project.approved ||
                      !voiceChoice.safeParse(voice).success
                    }
                    data-testid="flow-voice"
                    onClick={() => quoteVoice()}
                  >
                    {t(
                      project.approved ? 'scriptEditor.generateVoice' : 'scriptEditor.approveVoice',
                    )}
                  </Button>
                </div>

                {generated !== undefined && !error && (
                  <p role="status" className="vm-editor-banner vm-editor-banner--ok">
                    {generated === 0
                      ? t('scriptEditor.voiceStudio.upToDate')
                      : t('scriptEditor.generated', { count: generated })}
                  </p>
                )}
              </section>

              {/* Per-Scene Narration Queue with Individual Live Progress Bars */}
              <ol className="vm-voice-queue">
                {project.scenes.map((scene, index) => {
                  const phase = voiceProgress[scene.id];
                  const readyScene = (scene.voiceReady && !phase) || phase?.phase === 'done';
                  const errorScene = phase?.phase === 'error';
                  const activeScene =
                    Boolean(phase) &&
                    ['queued', 'synthesis', 'download', 'alignment'].includes(phase!.phase);
                  const pct = sceneVoicePercent(phase, scene.voiceReady);
                  return (
                    <li
                      key={scene.id}
                      className={`vm-voice-scene${activeScene ? ' is-running' : errorScene ? ' is-error' : readyScene ? ' is-ready' : ''}`}
                      data-testid={`voice-scene-${scene.id}`}
                    >
                      <span className="vm-scene-num vm-mono">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="vm-voice-scene__copy">
                        <div className="vm-voice-scene__top">
                          <strong>{scene.title}</strong>
                          <span
                            className={`vm-pill ${
                              errorScene
                                ? 'vm-pill--danger'
                                : activeScene
                                  ? 'vm-pill--accent'
                                  : readyScene
                                    ? 'vm-pill--ok'
                                    : 'vm-pill--subtle'
                            }`}
                          >
                            {phase
                              ? `${t(`scriptEditor.voicePhase.${phase.phase}`)}${activeScene ? ` · ${pct}%` : ''}`
                              : t(readyScene ? 'scriptEditor.ready' : 'scriptEditor.needsVoice')}
                          </span>
                        </div>
                        <p className="vm-voice-scene__narration">{scene.narration}</p>
                        <div
                          className="vm-voice-bar vm-voice-bar--sm"
                          role="progressbar"
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={scene.title}
                        >
                          <span
                            className={`vm-voice-bar__fill${
                              errorScene
                                ? ' is-error'
                                : activeScene
                                  ? ' is-running'
                                  : readyScene
                                    ? ' is-done'
                                    : ''
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <div className="vm-voice-scene__actions">
                        {readyScene && (
                          <Button
                            size="sm"
                            variant={playingSceneId === scene.id ? 'primary' : 'secondary'}
                            icon={
                              <Icon
                                name={playingSceneId === scene.id ? 'close' : 'play'}
                                size={13}
                              />
                            }
                            data-testid={`voice-play-${scene.id}`}
                            disabled={busy}
                            onClick={() => void toggleSceneAudio(scene.id)}
                          >
                            {t(
                              playingSceneId === scene.id
                                ? 'scriptEditor.voiceStudio.stopScene'
                                : 'scriptEditor.voiceStudio.playScene',
                            )}
                          </Button>
                        )}
                        <Tooltip
                          content={t('tooltips.projects.importRecording')}
                          placement="top"
                          align="end"
                        >
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy || dirty || !project.approved}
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
                        </Tooltip>
                      </div>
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
              <div className="vm-script__actions">
                <Button
                  variant="primary"
                  data-testid="flow-confirm"
                  disabled={dirty}
                  onClick={confirm}
                >
                  {t(
                    quote.next.action === 'rewrite' && !quote.next.scene
                      ? 'scriptEditor.confirmAll'
                      : 'scriptEditor.confirm',
                  )}
                </Button>
                <Button variant="secondary" onClick={() => setQuote(undefined)}>
                  {t('scriptEditor.cancel')}
                </Button>
              </div>
            </Dialog>
          )}
        </>
      )}
    </div>
  );
}
