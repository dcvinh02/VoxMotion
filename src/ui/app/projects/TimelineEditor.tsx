import { TEXT_STYLES, type TextStyle } from '@core/textStyles';
import { PAPER_MATERIALS } from '@core/paper';
import { SUBTITLE_STYLES } from '@core/project/subtitles';
import { motionName, MOTIONS } from '@core/motion';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import { Dialog } from '../../components/Dialog';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { InfoTip, Tooltip } from '../../components/Tooltip';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Player, type PlayerRef } from '@remotion/player';
import { Html5Audio, Sequence } from 'remotion';
import { VoxVideo } from '../../../render/composition/VoxVideo';
import type { BrandLogoOverlayProp, VoxVideoProps } from '../../../render/compositionProps';
import { VIDEO_FORMATS } from '@core/project/formats';
import { audioPlan } from '@core/project/audio';
import {
  TRACK_KINDS,
  TrackSchema,
  timelineProblems,
  type Clip,
  type Project,
  type Track,
  type TrackKind,
} from '@core/project/schema';
import {
  EditHistory,
  lanes,
  newClip,
  sliceClip,
  replaceContent,
  keyPose,
  setKeyframeEasing,
  removeKeyframeAt,
  poseAt,
  snapFrame,
  type KeyframeEasing,
  type Pose,
} from '@core/project/timelineEdit';
import { KEYFRAME_EASINGS } from '@core/project/scriptDraft';
import { LIBRARY_ASSET_MIME, type LibraryAsset } from '@core/library';
import type { VoxMotionApi } from '../../../preload/api';
import type { AiError } from '@core/ai';
import './TimelineEditor.css';

type SubtitleStyle = (typeof SUBTITLE_STYLES)[number];
type DrawerTab = 'visual' | 'backgrounds' | 'audio' | 'text';
type InspectorTab = 'layer' | 'scene';
type PickerTarget =
  | { mode: 'clip'; lane: string; replace?: string; start: number }
  | { mode: 'sceneBackground'; applyAll?: boolean };

const Preview = memo(function Preview(props: VoxVideoProps) {
  const sounds = useMemo(() => audioPlan(props.project).clips, [props.project]);
  const fps = props.project.timeline.fps;
  return (
    <>
      <VoxVideo {...props} />
      {sounds.map((s, i) => (
        <Sequence
          key={i}
          from={Math.round(s.at * fps)}
          durationInFrames={Math.round(s.length * fps)}
          layout="none"
        >
          <Html5Audio
            src={props.assetBaseUrl + s.asset.file.split('/').map(encodeURIComponent).join('/')}
            trimBefore={Math.round(s.trim * fps)}
            volume={Math.min(1, s.gain)}
            loop={s.loop}
          />
        </Sequence>
      ))}
    </>
  );
});

const types: Record<TrackKind, LibraryAsset['kind'][]> = {
  visual: ['svg', 'image', 'map'],
  scenes: ['svg', 'image', 'map'],
  text: ['text-style'],
  subtitles: ['font'],
  voice: ['voice'],
  music: ['music'],
  sfx: ['sfx'],
  ambience: ['ambience'],
};

const DRAWER_KINDS: Record<DrawerTab, LibraryAsset['kind'][]> = {
  visual: ['svg', 'image', 'map'],
  backgrounds: ['image', 'svg'],
  audio: ['music', 'sfx', 'ambience'],
  text: ['text-style'],
};

type Session = { history: EditHistory<Project>; saved: Project; stamp: string; base: string };
const sessions = new Map<string, Session>();

function mediaUrl(base: string, file: string) {
  return base + file.split('/').map(encodeURIComponent).join('/');
}

function thumbSrc(raw: string) {
  return raw.startsWith('data:') ? raw : `data:image/png;base64,${raw}`;
}

function formatTimecode(frame: number, fps: number) {
  const totalSec = Math.floor(frame / Math.max(1, fps));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const rem = Math.max(0, Math.round(frame % Math.max(1, fps)));
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(rem).padStart(2, '0')}`;
}

function rulerLabel(sec: number) {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function formatFrameCounter(frame: number, duration: number, fps: number) {
  return `${frame} / ${Math.max(0, duration - 1)} · ${formatTimecode(frame, fps)}`;
}

function formatResolutionPill(format: string, width: number, height: number) {
  return `${format} · ${width}×${height}`;
}

function trackLabel(base: string, kind: TrackKind, depth: number) {
  return kind === 'visual' ? `${base} ${depth}` : base;
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function applyPoseValues(clip: Clip, local: number, values: Partial<Pose>) {
  for (const [key, value] of Object.entries(values) as [keyof Pose, number][]) {
    if (clip.keyframes.some((k) => k.param === key)) {
      keyPose(clip, local, { [key]: value });
    } else {
      clip.transform[key] = value;
    }
  }
}

function frameBadge(f: number) {
  return `f${f}`;
}

type KeyframePresetId = 'smoothSlide' | 'zoomFocus' | 'riseUp' | 'driftAcross' | 'popSettle';
const KEYFRAME_PRESET_IDS: readonly KeyframePresetId[] = [
  'smoothSlide',
  'zoomFocus',
  'riseUp',
  'driftAcross',
  'popSettle',
];

function applyKeyframePreset(clip: Clip, preset: KeyframePresetId) {
  const base = { ...clip.transform };
  const end = Math.max(1, clip.duration - 1);
  const intro = Math.min(end, Math.max(1, Math.round(clip.duration * 0.28)));
  const settle = Math.min(end, Math.max(intro + 1, Math.round(clip.duration * 0.45)));
  clip.keyframes = [];
  clip.props.noEnter = true;
  if (preset === 'smoothSlide') {
    keyPose(
      clip,
      0,
      {
        ...base,
        x: clamp(base.x - 0.14, 0.08, 0.92),
        scale: Math.max(0.4, base.scale * 0.92),
        opacity: 0,
      },
      'easeOut',
    );
    keyPose(clip, intro, { ...base, opacity: 1 }, 'easeOut');
    keyPose(clip, end, { ...base, x: clamp(base.x + 0.03, 0.08, 0.92), opacity: 1 }, 'easeInOut');
  } else if (preset === 'zoomFocus') {
    keyPose(clip, 0, { ...base, scale: Math.max(0.4, base.scale * 0.84), opacity: 0.2 }, 'easeOut');
    keyPose(clip, intro, { ...base, scale: base.scale * 1.0, opacity: 1 }, 'easeOut');
    keyPose(
      clip,
      end,
      { ...base, scale: Math.min(2.4, base.scale * 1.14), opacity: 1 },
      'easeInOut',
    );
  } else if (preset === 'riseUp') {
    keyPose(
      clip,
      0,
      {
        ...base,
        y: clamp(base.y + 0.14, 0.1, 0.92),
        scale: Math.max(0.4, base.scale * 0.9),
        opacity: 0,
      },
      'easeOut',
    );
    keyPose(clip, intro, { ...base, y: base.y, opacity: 1 }, 'easeOut');
    keyPose(clip, end, { ...base, y: clamp(base.y - 0.08, 0.1, 0.92), opacity: 1 }, 'easeInOut');
  } else if (preset === 'driftAcross') {
    keyPose(clip, 0, { ...base, x: clamp(base.x - 0.13, 0.08, 0.92), opacity: 0.9 }, 'easeInOut');
    keyPose(clip, end, { ...base, x: clamp(base.x + 0.13, 0.08, 0.92), opacity: 1 }, 'easeInOut');
  } else {
    keyPose(
      clip,
      0,
      {
        ...base,
        scale: Math.max(0.35, base.scale * 0.68),
        rotation: base.rotation - 4,
        opacity: 0,
      },
      'easeOut',
    );
    keyPose(
      clip,
      intro,
      {
        ...base,
        scale: Math.min(2.4, base.scale * 1.09),
        rotation: base.rotation + 1.5,
        opacity: 1,
      },
      'easeOut',
    );
    keyPose(
      clip,
      settle,
      { ...base, scale: base.scale, rotation: base.rotation, opacity: 1 },
      'easeInOut',
    );
  }
}

const commands = ['split', 'duplicate', 'replace', 'lock', 'hide', 'mute', 'delete'] as const;
type Command = (typeof commands)[number];
const PAPER_IDS = Object.keys(PAPER_MATERIALS);
type EntranceOption = 'none' | 'popIn' | 'slideIn' | 'fadeIn';
type BreathingOption = 'none' | 'breathe' | 'float' | 'sway';

/** Sleek drag-scrubbing bar + numeric input that never collides with DOM input[type=range] order. */
function ScrubBar({
  label,
  value,
  min,
  max,
  step,
  disabled,
  displayMultiplier = 1,
  decimals = 0,
  onPreview,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  displayMultiplier?: number;
  decimals?: number;
  onPreview?: (v: number) => void;
  onCommit: (v: number) => void;
}) {
  const pct = clamp(((value - min) / Math.max(0.0001, max - min)) * 100, 0, 100);
  const shown = Number((value * displayMultiplier).toFixed(decimals));

  function valueFromClientX(el: HTMLElement, clientX: number) {
    const rect = el.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const raw = min + ratio * (max - min);
    return Number((Math.round(raw / step) * step).toFixed(4));
  }

  return (
    <div className="vm-scrub">
      <div className="vm-scrub__head">
        <span className="vm-scrub__label">{label}</span>
        <input
          className="vm-scrub__num"
          type="number"
          aria-label={label}
          disabled={disabled}
          step={Number((step * displayMultiplier).toFixed(3))}
          value={shown}
          onChange={(e) => {
            const raw = e.target.valueAsNumber;
            if (!Number.isFinite(raw)) return;
            onCommit(clamp(raw / displayMultiplier, min, max));
          }}
        />
      </div>
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(value.toFixed(3))}
        className={`vm-scrub__track${disabled ? ' is-disabled' : ''}`}
        onPointerDown={(e) => {
          if (disabled) return;
          e.preventDefault();
          const el = e.currentTarget;
          el.setPointerCapture(e.pointerId);
          let latest = valueFromClientX(el, e.clientX);
          (onPreview ?? onCommit)(latest);
          el.onpointermove = (ev) => {
            latest = valueFromClientX(el, ev.clientX);
            (onPreview ?? onCommit)(latest);
          };
          el.onpointerup = () => {
            el.onpointermove = null;
            el.onpointerup = null;
            onCommit(latest);
          };
          el.onpointercancel = () => {
            el.onpointermove = null;
            el.onpointerup = null;
            onCommit(value);
          };
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onCommit(clamp(value - step, min, max));
          } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onCommit(clamp(value + step, min, max));
          }
        }}
      >
        <span className="vm-scrub__fill" style={{ width: `${pct}%` }} />
        <span className="vm-scrub__thumb" style={{ left: `${pct}%` }} />
      </div>
    </div>
  );
}

const waves = new Map<string, Promise<string>>();
const Wave = memo(function Wave({ src }: { src: string }) {
  const [path, setPath] = useState('');
  useEffect(() => {
    let active = true;
    let task = waves.get(src);
    if (!task) {
      task = (async () => {
        const ctx = new AudioContext();
        try {
          const data = await ctx.decodeAudioData(await (await fetch(src)).arrayBuffer());
          const samples = data.getChannelData(0);
          return Array.from({ length: 64 }, (_, i) => {
            let peak = 0;
            const start = Math.floor((i * samples.length) / 64);
            const end = Math.floor(((i + 1) * samples.length) / 64);
            for (let j = start; j < end; j += Math.max(1, Math.floor((end - start) / 96)))
              peak = Math.max(peak, Math.abs(samples[j]!));
            return 'M' + i + ' ' + (10 - peak * 10) + 'v' + peak * 20;
          }).join(' ');
        } finally {
          await ctx.close();
        }
      })();
      waves.set(src, task);
    }
    void task.then(
      (p) => active && setPath(p),
      () => {},
    );
    return () => {
      active = false;
    };
  }, [src]);
  return (
    <svg aria-hidden viewBox="0 0 64 20" preserveAspectRatio="none">
      <path d={path} stroke="currentColor" />
    </svg>
  );
});

/** Memoized multi-track list so playhead scrubbing never re-renders 300 clip elements! */
const TrackRows = memo(function TrackRows({
  tracks,
  assets,
  baseUrl,
  duration,
  selected,
  onSelectClip,
  onSeekFrame,
  onOpenPicker,
  onReorderVisual,
  onDropLibraryAsset,
  onMoveClip,
  onTrimEdge,
}: {
  tracks: Track[];
  assets: Project['assets'];
  baseUrl: string;
  duration: number;
  selected: string;
  onSelectClip: (clip: Clip) => void;
  onSeekFrame: (frame: number) => void;
  onOpenPicker: (laneId: string, replaceId?: string, start?: number) => void;
  onReorderVisual: (srcId: string, destId: string) => void;
  onDropLibraryAsset: (
    laneId: string,
    id: number,
    kind: LibraryAsset['kind'],
    rawFrame: number,
  ) => void;
  onMoveClip: (clipId: string, destLaneId: string, rawFrame: number) => void;
  onTrimEdge: (
    e: React.PointerEvent<HTMLElement>,
    laneId: string,
    clip: Clip,
    side: 'left' | 'right',
  ) => void;
}) {
  const { t } = useTranslation();
  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  return (
    <>
      {tracks.map((l) => (
        <div className="vm-tl-row" data-kind={l.kind} data-lane={l.id} key={l.id}>
          <header
            draggable={l.kind === 'visual'}
            onDragStart={(e) => e.dataTransfer.setData('text/lane', l.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const id = e.dataTransfer.getData('text/lane');
              if (l.kind === 'visual' && id && id !== l.id) onReorderVisual(id, l.id);
            }}
          >
            <span className="vm-tl-track-title">
              <span className="vm-tl-track-dot" aria-hidden="true" />
              <span>{trackLabel(t(`cut.${l.kind}`), l.kind, l.depth)}</span>
            </span>
            <button
              type="button"
              className="vm-tl-track-add"
              aria-label={`${t('cut.add')} ${t(`cut.${l.kind}`)}`}
              onClick={() => onOpenPicker(l.id)}
            >
              <Icon name="plus" size={13} />
            </button>
          </header>
          <div
            className="vm-tl-lane"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              const n = ((e.clientX - r.left) / Math.max(1, r.width)) * duration;
              const raw = e.dataTransfer.getData(LIBRARY_ASSET_MIME);
              if (raw) {
                try {
                  const a = JSON.parse(raw) as { id: number; kind: LibraryAsset['kind'] };
                  onDropLibraryAsset(l.id, a.id, a.kind, n);
                } catch {
                  /* Ignore malformed drag payload */
                }
                return;
              }
              const id = e.dataTransfer.getData('text/clip');
              const offset = Number(e.dataTransfer.getData('text/offset'));
              if (id) onMoveClip(id, l.id, n - offset);
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                const r = e.currentTarget.getBoundingClientRect();
                onSeekFrame(((e.clientX - r.left) / Math.max(1, r.width)) * duration);
              }
            }}
          >
            {l.clips.map((c) => {
              const effectiveRef =
                l.kind === 'scenes' && typeof c.props.bgAssetRef === 'string' && c.props.bgAssetRef
                  ? c.props.bgAssetRef
                  : c.assetRef;
              const asset = effectiveRef ? assetById.get(effectiveRef) : undefined;
              const label =
                asset?.name ||
                String(
                  c.props.text ??
                    (c.props.template as { title?: string })?.title ??
                    t(`cut.${l.kind}`),
                );
              return (
                <button
                  key={c.id}
                  type="button"
                  data-id={c.id}
                  data-start={c.start}
                  data-duration={c.duration}
                  data-kind={l.kind}
                  className={`vm-tl-clip${c.locked ? ' is-locked' : ''}${c.props.muted ? ' is-muted' : ''}`}
                  data-active={selected === c.id}
                  title={asset?.name || c.id}
                  style={{
                    left: (c.start / duration) * 100 + '%',
                    width: (c.duration / duration) * 100 + '%',
                    opacity: c.hidden ? 0.35 : 1,
                  }}
                  draggable={!c.locked}
                  onDragStart={(e) => {
                    onSelectClip(c);
                    e.dataTransfer.setData('text/clip', c.id);
                    e.dataTransfer.setData(
                      'text/offset',
                      String(
                        ((e.clientX - e.currentTarget.getBoundingClientRect().left) /
                          Math.max(1, e.currentTarget.parentElement!.clientWidth)) *
                          duration,
                      ),
                    );
                  }}
                  onClick={() => onSelectClip(c)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (!c.locked) {
                      onSelectClip(c);
                      onOpenPicker(l.id, c.id, c.start);
                    }
                  }}
                >
                  {(['left', 'right'] as const).map((side) => (
                    <span
                      key={side}
                      className={'vm-tl-edge ' + side}
                      onPointerDown={(e) => {
                        if (c.locked) return;
                        onTrimEdge(e, l.id, c, side);
                      }}
                    />
                  ))}
                  {[...new Set(c.keyframes.map((k) => k.frame))].map((f) => (
                    <b
                      key={f}
                      className="vm-tl-key"
                      style={{ left: (f / Math.max(1, c.duration)) * 100 + '%' }}
                    />
                  ))}
                  {asset && (asset.type === 'image' || asset.type === 'svg') && (
                    <img alt="" src={mediaUrl(baseUrl, asset.file)} loading="lazy" />
                  )}
                  {asset?.type === 'audio' && <Wave src={mediaUrl(baseUrl, asset.file)} />}
                  <span className="vm-tl-clip__label">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
});

export function TimelineEditor({
  api,
  file,
  standalone = false,
  onDirty,
  next,
  onSave,
}: {
  api: VoxMotionApi;
  file: string;
  standalone?: boolean;
  onDirty: (dirty: boolean) => void;
  next: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  const [session, setSession] = useState<Session>();
  const [, refresh] = useState(0);
  const [selected, select] = useState('');
  const [frame, setFrame] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [snap, setSnap] = useState(true);
  const [showGuides, setShowGuides] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('visual');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('layer');
  const [newEasing, setNewEasing] = useState<KeyframeEasing>('easeInOut');
  const [bgCategoryId, setBgCategoryId] = useState<number>();
  const [drawerQuery, setDrawerQuery] = useState('');
  const [drawerItems, setDrawerItems] = useState<LibraryAsset[]>([]);
  const [drawerTotal, setDrawerTotal] = useState(0);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const thumbLoaded = useRef(new Set<number>());
  const [query, search] = useState('');
  const [results, setResults] = useState<LibraryAsset[]>([]);
  const [resultsTotal, setResultsTotal] = useState(0);
  const [picker, setPicker] = useState<PickerTarget>();
  const [pickerBgOnly, setPickerBgOnly] = useState(true);
  const [error, setError] = useState<AiError | ''>('');
  const [exportedPath, setExportedPath] = useState('');
  const [exportError, setExportError] = useState('');
  const runTask = useRunTask();
  const [taskId, setTaskId] = useState<string>();
  const task = useTask(taskId);
  const busy = task?.status === 'running';
  const [live, setLive] = useState<Project>();
  const [brandLogo, setBrandLogo] = useState<BrandLogoOverlayProp>();
  const player = useRef<PlayerRef>(null);
  const scrubRaf = useRef(0);
  const rulerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    void api
      .brandGet()
      .then((res) => {
        if (!active || !res.ok) return;
        const { settings, logoPreviewUrl } = res.value;
        if (settings.logo.enabled && logoPreviewUrl) {
          setBrandLogo({
            src: logoPreviewUrl,
            x: settings.logo.x,
            y: settings.logo.y,
            scale: settings.logo.scale,
            opacity: settings.logo.opacity,
          });
        } else {
          setBrandLogo(undefined);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api]);

  const history = session?.history;
  const project = live ?? history?.current;
  const cut = project?.timeline;
  const lane = cut?.tracks.find((l) => l.clips.some((c) => c.id === selected));
  const clip = lane?.clips.find((c) => c.id === selected);
  const dirty = !!session && session.history.current !== session.saved;

  const playerInputProps = useMemo<VoxVideoProps | undefined>(
    () =>
      project && session
        ? { project, assetBaseUrl: session.base, ...(brandLogo ? { brandLogo } : {}) }
        : undefined,
    [project, session, brandLogo],
  );

  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  useEffect(() => {
    let current = true;
    void api
      .scriptEdit(file, { action: 'cutOpen' })
      .then((r) => {
        if (!current) return;
        if (!r.ok || r.data.kind !== 'cut') {
          setError('invalid');
          return;
        }
        const { document, base } = r.data;
        let s = sessions.get(file);
        if (!s || s.stamp !== document.meta.updatedAt) {
          document.timeline = lanes(document.timeline);
          s = {
            saved: document,
            history: new EditHistory(document),
            stamp: document.meta.updatedAt,
            base,
          };
          sessions.set(file, s);
        }
        s.base = base;
        setSession(s);
      })
      .catch(() => current && setError('storage'));
    return () => {
      current = false;
    };
  }, [api, file]);

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const update = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    p.addEventListener('frameupdate', update);
    return () => p.removeEventListener('frameupdate', update);
  }, [session]);

  useEffect(
    () => () => {
      if (scrubRaf.current) cancelAnimationFrame(scrubRaf.current);
    },
    [],
  );

  // Resolve the real `images/backgrounds` category ID once so the Backdrops tab shows all backdrops.
  useEffect(() => {
    let active = true;
    void api
      .libraryCategories()
      .then((cats) => {
        if (!active) return;
        const bg = cats.find((c) => c.slug === 'backgrounds' || c.path === 'images/backgrounds');
        if (bg) setBgCategoryId(bg.id);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api]);

  // Load ALL matching left Media Library items (paginating 100/batch across the entire library).
  useEffect(() => {
    let active = true;
    if (drawerTab === 'text') return;
    async function loadAllDrawer() {
      const collected: LibraryAsset[] = [];
      let offset = 0;
      while (active && offset < 2000) {
        const r = await api
          .librarySearch({
            text: drawerQuery.trim(),
            kinds: DRAWER_KINDS[drawerTab],
            ...(drawerTab === 'backgrounds' && bgCategoryId ? { categoryId: bgCategoryId } : {}),
            review: 'approved',
            limit: 100,
            offset,
          })
          .catch(() => null);
        if (!active || !r) break;
        const batch =
          drawerTab === 'backgrounds' && !bgCategoryId
            ? r.items.filter((i) =>
                /background|giay|paper|backdrop|sky|forest|mountain|desert|sunset/i.test(
                  `${i.path} ${i.name}`,
                ),
              )
            : r.items;
        collected.push(...batch);
        setDrawerItems([...collected]);
        setDrawerTotal(
          drawerTab === 'backgrounds' && !bgCategoryId
            ? collected.length
            : (r.total ?? collected.length),
        );
        if (!r.more || r.items.length === 0) break;
        offset += r.items.length;
      }
    }
    void loadAllDrawer();
    return () => {
      active = false;
    };
  }, [api, drawerTab, drawerQuery, bgCategoryId]);

  const pickKind =
    picker?.mode === 'sceneBackground'
      ? ('scenes' as const)
      : picker?.mode === 'clip'
        ? cut?.tracks.find((l) => l.id === picker.lane)?.kind
        : undefined;
  useEffect(() => {
    if (!pickKind) return;
    let active = true;
    const isBgPicker = picker?.mode === 'sceneBackground';
    const filterByBgCat = isBgPicker && pickerBgOnly && Boolean(bgCategoryId);
    async function loadAllPicker() {
      const collected: LibraryAsset[] = [];
      let offset = 0;
      while (active && offset < 2000) {
        const r = await api
          .librarySearch({
            text: query.trim(),
            kinds: isBgPicker && pickerBgOnly ? ['image', 'svg'] : types[pickKind!],
            ...(filterByBgCat ? { categoryId: bgCategoryId } : {}),
            review: 'approved',
            limit: 100,
            offset,
          })
          .catch(() => null);
        if (!active) return;
        if (!r) {
          if (offset === 0) setError('storage');
          break;
        }
        const batch =
          isBgPicker && pickerBgOnly && !bgCategoryId
            ? r.items.filter((i) =>
                /background|giay|paper|backdrop|sky|forest|mountain|desert|sunset/i.test(
                  `${i.path} ${i.name}`,
                ),
              )
            : r.items;
        collected.push(...batch);
        setResults([...collected]);
        setResultsTotal(
          isBgPicker && pickerBgOnly && !bgCategoryId
            ? collected.length
            : (r.total ?? collected.length),
        );
        if (!r.more || r.items.length === 0) break;
        offset += r.items.length;
      }
    }
    void loadAllPicker();
    return () => {
      active = false;
    };
  }, [api, pickKind, picker, pickerBgOnly, bgCategoryId, query]);

  // Parallel 4-worker visual thumbnail loader shared by BOTH Left Library Drawer & Replace/Add Picker.
  const visualThumbIds = useMemo(() => {
    const ids: number[] = [];
    const pushVisuals = (list: LibraryAsset[]) => {
      for (const item of list) {
        if (['image', 'svg', 'map'].includes(item.kind)) ids.push(item.id);
      }
    };
    if (drawerTab === 'visual' || drawerTab === 'backgrounds') pushVisuals(drawerItems);
    if (picker) pushVisuals(results);
    return [...new Set(ids)].sort((a, b) => a - b).join(',');
  }, [drawerTab, drawerItems, picker, results]);

  useEffect(() => {
    if (!visualThumbIds) return;
    let active = true;
    const missing = visualThumbIds
      .split(',')
      .map(Number)
      .filter((id) => id > 0 && !thumbLoaded.current.has(id));
    if (!missing.length) return;
    let cursor = 0;
    async function worker() {
      while (active && cursor < missing.length) {
        const id = missing[cursor++]!;
        const img = await api.libraryThumbnail(id).catch(() => '');
        if (active && img) {
          thumbLoaded.current.add(id);
          setThumbs((prev) => ({ ...prev, [id]: img }));
        }
      }
    }
    void Promise.all([worker(), worker(), worker(), worker()]);
    return () => {
      active = false;
    };
  }, [api, visualThumbIds]);

  const commit = useCallback(
    (fn: (d: Project) => void) => {
      if (!history) return;
      const d = {
        ...history.current,
        settings: { ...history.current.settings },
        assets: [...history.current.assets],
        timeline: structuredClone(history.current.timeline),
      };
      fn(d);
      d.timeline.durationInFrames = Math.max(
        1,
        ...d.timeline.tracks.flatMap((l) => l.clips.map((c) => c.start + c.duration)),
      );
      if (timelineProblems(d).length) {
        setError('invalid');
        return;
      }
      setError('');
      setLive(undefined);
      history.push(d);
      refresh((v) => v + 1);
    },
    [history],
  );

  const previewDraft = useCallback(
    (fn: (d: Project) => void) => {
      if (!history) return;
      const d = structuredClone(history.current);
      fn(d);
      setLive(d);
    },
    [history],
  );

  const duration = cut?.durationInFrames ?? 1;
  const fps = cut?.fps ?? 30;

  const seek = useCallback(
    (n: number) => {
      const f = clamp(Math.round(n), 0, Math.max(0, duration - 1));
      setFrame(f);
      player.current?.seekTo(f);
    },
    [duration],
  );

  const seekSmooth = useCallback(
    (n: number) => {
      const f = clamp(Math.round(n), 0, Math.max(0, duration - 1));
      if (scrubRaf.current) cancelAnimationFrame(scrubRaf.current);
      scrubRaf.current = requestAnimationFrame(() => {
        scrubRaf.current = 0;
        setFrame(f);
        player.current?.seekTo(f);
      });
    },
    [duration],
  );

  const change = useCallback(
    (fn: (c: Clip, l: Track, d: Project) => void, allowLocked = false) => {
      if (!lane || !clip || (clip.locked && !allowLocked)) return;
      commit((d) => {
        const l = d.timeline.tracks.find((row) => row.id === lane.id);
        const c = l?.clips.find((row) => row.id === clip.id);
        if (l && c) fn(c, l, d);
      });
    },
    [lane, clip, commit],
  );

  function previewClip(fn: (c: Clip, l: Track, d: Project) => void) {
    if (!lane || !clip || clip.locked) return;
    previewDraft((d) => {
      const l = d.timeline.tracks.find((row) => row.id === lane.id);
      const c = l?.clips.find((row) => row.id === clip.id);
      if (l && c) fn(c, l, d);
    });
  }

  function action(a: Command) {
    if (!clip || !lane || !cut) return;
    if (a === 'replace') {
      search('');
      setPicker({ mode: 'clip', lane: lane.id, replace: clip.id, start: clip.start });
      return;
    }
    change((c, l) => {
      const i = l.clips.indexOf(c);
      if (a === 'lock') c.locked = !c.locked;
      if (a === 'hide') c.hidden = !c.hidden;
      if (a === 'mute') c.props.muted = !c.props.muted;
      if (a === 'delete') l.clips.splice(i, 1);
      if (a === 'duplicate')
        l.clips.push({
          ...structuredClone(c),
          id: crypto.randomUUID(),
          start: c.start + c.duration,
        });
      if (a === 'split' && frame > c.start && frame < c.start + c.duration) {
        const offset = frame - c.start;
        l.clips.splice(i, 1, sliceClip(c, 0, offset, cut.fps), {
          ...sliceClip(c, offset, c.duration, cut.fps),
          id: crypto.randomUUID(),
        });
      }
    }, a === 'lock');
  }

  function applyContent(
    target: Extract<PickerTarget, { mode: 'clip' }>,
    asset?: Project['assets'][number],
    style?: TextStyle,
  ) {
    commit((d) => {
      const l = d.timeline.tracks.find((row) => row.id === target.lane)!;
      const c = target.replace
        ? l.clips.find((row) => row.id === target.replace)!
        : newClip(l.kind, target.start, 3 * d.timeline.fps);
      if (c.locked) return;
      if (!target.replace) l.clips.push(c);
      if (asset && !d.assets.some((a) => a.id === asset.id)) d.assets.push(asset);
      replaceContent(c, asset, style);
      select(c.id);
    });
    setPicker(undefined);
    setInspectorTab('layer');
  }

  const applySceneBackgroundAsset = useCallback(
    (asset: Project['assets'][number] | null, allScenes: boolean, targetFrame?: number) => {
      const atFrame = targetFrame ?? frame;
      commit((d) => {
        if (asset && !d.assets.some((a) => a.id === asset.id)) d.assets.push(asset);
        let scenesTrack = d.timeline.tracks.find((tr) => tr.kind === 'scenes');
        if (!scenesTrack) {
          scenesTrack = TrackSchema.parse({ id: 'lane-scenes', kind: 'scenes' });
          d.timeline.tracks.unshift(scenesTrack);
        }
        if (!scenesTrack.clips.length) {
          scenesTrack.clips.push(newClip('scenes', 0, Math.max(1, d.timeline.durationInFrames)));
        }
        const matched = allScenes
          ? scenesTrack.clips
          : scenesTrack.clips.filter((c) => atFrame >= c.start && atFrame < c.start + c.duration);
        const targets = matched.length ? matched : [scenesTrack.clips[0]!];
        for (const sc of targets) {
          if (sc.locked) continue;
          if (asset) {
            sc.props.bgAssetRef = asset.id;
            sc.props.staticBackdrop = true;
            if (!sc.props.template) sc.assetRef = asset.id;
          } else {
            delete sc.props.bgAssetRef;
            delete sc.props.bgOpacity;
            if (!sc.props.template) sc.assetRef = null;
          }
          // Clean up any legacy full-bleed cover visual clips overlapping this scene so the new
          // scene background (or clean paper texture) is never hidden underneath a stale cover clip.
          for (const tr of d.timeline.tracks) {
            if (tr.kind !== 'visual') continue;
            tr.clips = tr.clips.filter(
              (vc) =>
                !(
                  vc.props.cover === true &&
                  !vc.locked &&
                  vc.start < sc.start + sc.duration &&
                  vc.start + vc.duration > sc.start
                ),
            );
          }
        }
      });
    },
    [commit, frame],
  );

  const applySceneBackground = useCallback(
    async (id: number, allScenes = false, targetFrame?: number) => {
      if (!project || !session || busy) return;
      try {
        const op = runTask({
          title: text('cut.add'),
          category: 'system',
          run: () => api.scriptEdit(file, { action: 'cutAsset', id, updatedAt: session.stamp }),
        });
        setTaskId(op.id);
        const r = await op.result;
        if (!r.ok || r.data.kind !== 'asset' || !r.data.asset) {
          setError('invalid');
          return;
        }
        const { asset, updatedAt } = r.data;
        const nextSession = { ...session, stamp: updatedAt };
        sessions.set(file, nextSession);
        setSession(nextSession);
        applySceneBackgroundAsset(asset, allScenes, targetFrame);
        setPicker(undefined);
        setInspectorTab('scene');
      } catch {
        setError('storage');
      }
    },
    [api, applySceneBackgroundAsset, busy, file, project, runTask, session],
  );

  const attach = useCallback(
    async (
      target: Extract<PickerTarget, { mode: 'clip' }>,
      id: number,
      kind: LibraryAsset['kind'],
    ) => {
      if (!project || !session || busy) return;
      const track = project.timeline.tracks.find((l) => l.id === target.lane);
      if (
        !track ||
        !types[track.kind].includes(kind) ||
        track.clips.find((c) => c.id === target.replace)?.locked
      )
        return;

      try {
        const op = runTask({
          title: text('cut.add'),
          category: 'system',
          run: () => api.scriptEdit(file, { action: 'cutAsset', id, updatedAt: session.stamp }),
        });
        setTaskId(op.id);
        const r = await op.result;
        if (!r.ok || r.data.kind !== 'asset') {
          setError('invalid');
          return;
        }
        const { asset, style, updatedAt } = r.data;
        const nextSession = { ...session, stamp: updatedAt };
        sessions.set(file, nextSession);
        setSession(nextSession);
        commit((d) => {
          const l = d.timeline.tracks.find((row) => row.id === target.lane)!;
          const c = target.replace
            ? l.clips.find((row) => row.id === target.replace)!
            : newClip(l.kind, target.start, 3 * d.timeline.fps);
          if (c.locked) return;
          if (!target.replace) l.clips.push(c);
          if (asset && !d.assets.some((a) => a.id === asset.id)) d.assets.push(asset);
          replaceContent(c, asset, style);
          // If replacing a multi-layer scene clip's background, clear conflicting cover clips too.
          if (l.kind === 'scenes' && !c.props.template && asset) {
            for (const tr of d.timeline.tracks) {
              if (tr.kind !== 'visual') continue;
              tr.clips = tr.clips.filter(
                (vc) =>
                  !(
                    vc.props.cover === true &&
                    !vc.locked &&
                    vc.start < c.start + c.duration &&
                    vc.start + vc.duration > c.start
                  ),
              );
            }
          }
          select(c.id);
        });
        setPicker(undefined);
        setInspectorTab(track.kind === 'scenes' ? 'scene' : 'layer');
      } catch {
        setError('storage');
      }
    },
    [api, busy, commit, file, project, runTask, session],
  );

  function insertFromDrawer(item: LibraryAsset) {
    if (!cut) return;
    if (drawerTab === 'backgrounds') {
      void applySceneBackground(item.id, false);
      return;
    }
    const desiredKind: TrackKind =
      item.kind === 'music'
        ? 'music'
        : item.kind === 'sfx'
          ? 'sfx'
          : item.kind === 'ambience'
            ? 'ambience'
            : item.kind === 'text-style'
              ? 'text'
              : 'visual';
    const targetTrack =
      cut.tracks.find((l) => l.kind === desiredKind && l.depth >= 2) ??
      cut.tracks.find((l) => l.kind === desiredKind);
    if (!targetTrack) return;
    void attach({ mode: 'clip', lane: targetTrack.id, start: frame }, item.id, item.kind);
  }

  function addTrackKind(kind: TrackKind) {
    commit((d) => {
      const sameKind = d.timeline.tracks.filter((l) => l.kind === kind);
      const highest = Math.max(-1, ...sameKind.map((l) => l.depth));
      d.timeline.tracks.push(
        TrackSchema.parse({
          kind,
          depth: highest + 1,
          id: crypto.randomUUID(),
        }),
      );
      d.timeline = lanes(d.timeline);
    });
  }

  function addQuickText() {
    if (!cut) return;
    const textLane = cut.tracks.find((tr) => tr.kind === 'text');
    if (textLane) {
      applyContent({ mode: 'clip', lane: textLane.id, start: frame }, undefined, TEXT_STYLES[0]);
    }
  }

  async function save() {
    if (!session || !project) return;
    try {
      const op = runTask({
        title: text('cut.save'),
        category: 'system',
        run: () =>
          api.scriptEdit(file, {
            action: 'cutSave',
            updatedAt: session.stamp,
            revision: project.script.history?.at(-1)?.id,
            timeline: project.timeline,
            format: project.settings.format,
          }),
      });
      setTaskId(op.id);
      const r = await op.result;
      if (!r.ok || r.data.kind !== 'cut') {
        setError(r.ok ? 'invalid' : r.error);
        return;
      }
      const nextSession = {
        ...session,
        saved: session.history.current,
        stamp: r.data.document.meta.updatedAt,
      };
      sessions.set(file, nextSession);
      setSession(nextSession);
      setError('');
      onSave();
      refresh((v) => v + 1);
    } catch {
      setError('storage');
    }
  }

  async function exportFromStudio() {
    if (dirty) await save();
    setExportError('');
    setExportedPath('');
    const op = runTask({
      title: text('studio.exportMp4'),
      category: 'render',
      run: async (ctx) => {
        const stop = api.onRenderProgress((p) => ctx.report({ progress: p.progress }));
        const cancel = () => void api.cancelRender();
        ctx.signal.addEventListener('abort', cancel);
        try {
          return await api.renderScript(file);
        } finally {
          stop();
          ctx.signal.removeEventListener('abort', cancel);
        }
      },
    });
    setTaskId(op.id);
    void op.result.then(
      (r) => (r.ok ? setExportedPath(r.value.output) : setExportError(t('flow.failed'))),
      () => setExportError(t('flow.failed')),
    );
  }

  function travel(redo: boolean) {
    if (!history) return;
    if (redo) history.redo();
    else history.undo();
    setLive(undefined);
    refresh((v) => v + 1);
  }

  const markers = useMemo(() => {
    if (!project) return [];
    const marks = new Set([0]);
    for (const l of project.timeline.tracks)
      for (const c of l.clips) {
        if (l.kind === 'scenes') {
          marks.add(c.start);
          marks.add(c.start + c.duration);
        }
        const words =
          (c.props.subtitles as { words?: { startMs: number }[] } | undefined)?.words ?? [];
        for (const w of words)
          marks.add(c.start + Math.round((w.startMs * project.timeline.fps) / 1000));
        const audio = project.assets.find((a) => a.id === c.assetRef)?.audio;
        if (audio?.bpm) {
          const period = 60 / audio.bpm;
          const offset =
            (((Number(audio.beatOffset ?? 0) - Number(c.props.trim ?? 0)) % period) + period) %
            period;
          for (
            let n = c.start + offset * project.timeline.fps;
            n < c.start + c.duration;
            n += period * project.timeline.fps
          )
            marks.add(Math.round(n));
        }
      }
    return [...marks];
  }, [project]);

  const snapped = useCallback(
    (n: number) => Math.max(0, Math.round(snap ? snapFrame(Math.round(n), markers, 3) : n)),
    [snap, markers],
  );

  const handleSelectClip = useCallback(
    (c: Clip) => {
      select(c.id);
      setInspectorTab('layer');
      const cur = player.current?.getCurrentFrame() ?? 0;
      if (cur < c.start || cur >= c.start + c.duration) seek(c.start);
    },
    [seek],
  );

  const handleOpenPicker = useCallback((laneId: string, replaceId?: string, start?: number) => {
    search('');
    setPicker({
      mode: 'clip',
      lane: laneId,
      replace: replaceId,
      start: start ?? player.current?.getCurrentFrame() ?? 0,
    });
  }, []);

  const handleReorderVisual = useCallback(
    (srcId: string, destId: string) => {
      commit((d) => {
        const ordered = d.timeline.tracks.filter((a) => a.kind === 'visual');
        const i = ordered.findIndex((a) => a.id === srcId);
        if (i < 0) return;
        const dest = ordered.findIndex((a) => a.id === destId);
        const [moved] = ordered.splice(i, 1);
        ordered.splice(dest, 0, moved!);
        ordered.forEach((a, idx) => (a.depth = idx));
        d.timeline = lanes(d.timeline);
      });
    },
    [commit],
  );

  const handleDropLibraryAsset = useCallback(
    (laneId: string, id: number, kind: LibraryAsset['kind'], rawFrame: number) => {
      const targetTrack = cut?.tracks.find((l) => l.id === laneId);
      if (targetTrack?.kind === 'scenes' && ['image', 'svg', 'map'].includes(kind)) {
        void applySceneBackground(id, false, Math.max(0, Math.round(rawFrame)));
        return;
      }
      void attach({ mode: 'clip', lane: laneId, start: snapped(rawFrame) }, id, kind);
    },
    [applySceneBackground, attach, cut, snapped],
  );

  const handleMoveClip = useCallback(
    (clipId: string, destLaneId: string, rawFrame: number) => {
      commit((d) => {
        const src = d.timeline.tracks.find((a) => a.clips.some((c) => c.id === clipId));
        const c = src?.clips.find((c) => c.id === clipId);
        const dest = d.timeline.tracks.find((a) => a.id === destLaneId);
        if (!c || !src || !dest || c.locked || src.kind !== dest.kind) return;
        c.start = snapped(rawFrame);
        if (src.id !== dest.id) {
          src.clips = src.clips.filter((x) => x.id !== clipId);
          dest.clips.push(c);
        }
      });
    },
    [commit, snapped],
  );

  function gesture(
    e: React.PointerEvent<HTMLElement>,
    apply: (dx: number, dy: number, done: boolean) => void,
  ) {
    e.preventDefault();
    e.stopPropagation();
    const node = e.currentTarget;
    const x = e.clientX;
    const y = e.clientY;
    node.setPointerCapture(e.pointerId);
    node.onpointermove = (ev) => apply(ev.clientX - x, ev.clientY - y, false);
    node.onpointerup = (ev) => {
      node.onpointermove = null;
      node.onpointerup = null;
      apply(ev.clientX - x, ev.clientY - y, true);
    };
    node.onpointercancel = () => {
      node.onpointermove = null;
      node.onpointerup = null;
      setLive(undefined);
    };
  }

  const handleTrimEdge = useCallback(
    (e: React.PointerEvent<HTMLElement>, laneId: string, c: Clip, side: 'left' | 'right') => {
      select(c.id);
      const w = Math.max(1, e.currentTarget.parentElement!.parentElement!.clientWidth);
      e.preventDefault();
      e.stopPropagation();
      const node = e.currentTarget;
      const startX = e.clientX;
      node.setPointerCapture(e.pointerId);
      const applyTrim = (dx: number, done: boolean) => {
        if (!done || !dx) return;
        const bound = snapped(c.start + (side === 'right' ? c.duration : 0) + (dx / w) * duration);
        const from = side === 'left' ? Math.min(c.duration - 1, Math.max(0, bound - c.start)) : 0;
        const to = side === 'right' ? Math.max(1, bound - c.start) : c.duration;
        commit((d) => {
          const row = d.timeline.tracks.find((a) => a.id === laneId);
          if (!row) return;
          const idx = row.clips.findIndex((a) => a.id === c.id);
          if (idx >= 0) row.clips[idx] = sliceClip(c, from, to, fps);
        });
      };
      node.onpointermove = (ev) => applyTrim(ev.clientX - startX, false);
      node.onpointerup = (ev) => {
        node.onpointermove = null;
        node.onpointerup = null;
        applyTrim(ev.clientX - startX, true);
      };
      node.onpointercancel = () => {
        node.onpointermove = null;
        node.onpointerup = null;
      };
    },
    [commit, duration, fps, snapped],
  );

  if (!project || !cut || !session || !playerInputProps)
    return <p role="status">{t(error ? 'ai.errors.invalid' : 'flow.timeline')}</p>;

  const size = VIDEO_FORMATS[project.settings.format];
  const visual = clip && (clip.track === 'visual' || clip.track === 'text');
  const isAudioClip = clip && ['voice', 'music', 'sfx', 'ambience'].includes(clip.track);
  const local = clip ? clamp(frame - clip.start, 0, Math.max(0, clip.duration - 1)) : 0;
  const pose = clip ? poseAt(clip, local) : undefined;

  const scenesCount = project.script.scenes.length;
  const voicedScenes = project.script.voices?.filter((v) => v.durationMs).length ?? 0;
  const missingVoices = Math.max(0, scenesCount - voicedScenes);
  const totalSlots = project.script.scenes.reduce(
    (sum, s) => sum + (s.draft?.requests.filter((r) => r.kind === 'visual').length ?? 0),
    0,
  );
  const matchedSlots = project.script.scenes.reduce(
    (sum, s) =>
      sum +
      (s.draft?.requests.filter((r, idx) => r.kind === 'visual' && s.draft?.matches[idx]).length ??
        0),
    0,
  );
  const missingSlots = Math.max(0, totalSlots - matchedSlots);
  const directorReports = project.script.scenes
    .map((s) => s.draft?.directorReport)
    .filter((r): r is NonNullable<typeof r> => Boolean(r));
  const avgDirectorScore = directorReports.length
    ? Math.round(
        directorReports.reduce((sum, r) => sum + (r.qualityScore ?? 100), 0) /
          directorReports.length,
      )
    : 100;
  const directorHighWarnings = directorReports.reduce(
    (sum, r) => sum + r.warnings.filter((w) => w.level === 'HIGH' || w.level === 'CRITICAL').length,
    0,
  );

  const currentSceneClip = cut.tracks
    .find((tr) => tr.kind === 'scenes')
    ?.clips.find((c) => frame >= c.start && frame < c.start + c.duration);
  const currentScriptScene = currentSceneClip
    ? project.script.scenes.find((s) => s.id === String(currentSceneClip.props.sceneId ?? ''))
    : undefined;
  const currentPaper = String(currentSceneClip?.props.paper ?? project.settings.paper ?? 'cream');
  const activeCoverVisualClip = cut.tracks
    .filter((tr) => tr.kind === 'visual' && !tr.muted)
    .flatMap((tr) => tr.clips)
    .find(
      (c) =>
        !c.hidden &&
        c.props.cover === true &&
        frame >= c.start &&
        frame < c.start + c.duration &&
        Boolean(c.assetRef),
    );
  const activeSceneBgRef =
    (typeof currentSceneClip?.props.bgAssetRef === 'string' && currentSceneClip.props.bgAssetRef
      ? currentSceneClip.props.bgAssetRef
      : !currentSceneClip?.props.template && currentSceneClip?.assetRef
        ? currentSceneClip.assetRef
        : null) ??
    activeCoverVisualClip?.assetRef ??
    null;
  const activeSceneBgAsset = activeSceneBgRef
    ? project.assets.find(
        (a) => a.id === activeSceneBgRef && (a.type === 'image' || a.type === 'svg'),
      )
    : undefined;
  const currentBgOpacity =
    typeof currentSceneClip?.props.bgOpacity === 'number'
      ? currentSceneClip.props.bgOpacity
      : activeCoverVisualClip
        ? activeCoverVisualClip.transform.opacity
        : 1;
  const currentSubtitleTrack = cut.tracks.find((tr) => tr.kind === 'subtitles');
  const currentSubClip = currentSubtitleTrack?.clips.find(
    (c) => frame >= c.start && frame < c.start + c.duration,
  );
  const currentSubStyle = String(
    (currentSubClip?.props.subtitles as { style?: string } | undefined)?.style ?? 'karaoke',
  );

  const activeEntrance = (() => {
    if (!clip) return 'none';
    if (clip.props.noEnter === true) return 'none';
    const found = clip.effects.find((e) => {
      const m = motionName(e.name);
      return m && MOTIONS[m].group === 'enter';
    });
    return found ? (motionName(found.name) ?? 'popIn') : 'popIn';
  })();

  const activeBreathing = (() => {
    if (!clip) return 'none';
    const found = clip.effects.find((e) => {
      const m = motionName(e.name);
      return m && MOTIONS[m].group === 'breathing';
    });
    return found ? (motionName(found.name) ?? 'none') : 'none';
  })();

  function setClipEntrance(nextEnter: EntranceOption) {
    change((c) => {
      c.effects = c.effects.filter((e) => {
        const m = motionName(e.name);
        return !m || MOTIONS[m].group !== 'enter';
      });
      if (nextEnter === 'none') {
        c.props.noEnter = true;
      } else {
        delete c.props.noEnter;
        const params =
          nextEnter === 'popIn'
            ? { frames: 14, amount: 0.1 }
            : nextEnter === 'slideIn'
              ? { frames: 16, distance: 0.055 }
              : { frames: 12 };
        c.effects.push({ name: nextEnter, params });
      }
    });
  }

  function setClipBreathing(nextMotion: BreathingOption) {
    change((c) => {
      c.effects = c.effects.filter((e) => {
        const m = motionName(e.name);
        return !m || MOTIONS[m].group !== 'breathing';
      });
      c.props.noAutoMotion = true;
      if (nextMotion !== 'none') {
        const params =
          nextMotion === 'breathe'
            ? { frames: 144, amount: 0.014 }
            : nextMotion === 'float'
              ? { frames: 156, amount: 0.007 }
              : { frames: 162, amount: 0.75 };
        c.effects.push({ name: nextMotion, params });
      }
    });
  }

  function setPaperMaterial(paperId: string, allScenes: boolean) {
    commit((d) => {
      if (allScenes) d.settings.paper = paperId;
      for (const tr of d.timeline.tracks) {
        if (tr.kind !== 'scenes') continue;
        for (const c of tr.clips) {
          if (allScenes || (frame >= c.start && frame < c.start + c.duration)) {
            c.props.paper = paperId;
          }
        }
      }
    });
  }

  function setSubtitleStyle(style: SubtitleStyle, allScenes: boolean) {
    commit((d) => {
      for (const tr of d.timeline.tracks) {
        if (tr.kind !== 'subtitles') continue;
        for (const c of tr.clips) {
          if (allScenes || (frame >= c.start && frame < c.start + c.duration)) {
            const sub = (c.props.subtitles as Record<string, unknown> | undefined) ?? {};
            c.props.subtitles = { ...sub, style };
          }
        }
      }
    });
  }

  function startRulerScrub(e: React.PointerEvent<HTMLElement>) {
    e.preventDefault();
    e.stopPropagation();
    const ruler = rulerRef.current;
    if (!ruler) return;
    player.current?.pause();
    const compute = (clientX: number) => {
      const r = ruler.getBoundingClientRect();
      return ((clientX - r.left) / Math.max(1, r.width)) * duration;
    };
    seek(compute(e.clientX));
    const node = e.currentTarget;
    node.setPointerCapture(e.pointerId);
    node.onpointermove = (ev) => seekSmooth(compute(ev.clientX));
    node.onpointerup = (ev) => {
      node.onpointermove = null;
      node.onpointerup = null;
      seek(compute(ev.clientX));
    };
    node.onpointercancel = () => {
      node.onpointermove = null;
      node.onpointerup = null;
    };
  }

  const rulerTicks = Math.min(24, Math.max(8, Math.round(zoom * 10)));
  const playheadPct = clamp((frame / Math.max(1, duration)) * 100, 0, 100);
  const currentTextStyleName =
    (clip?.props.textStyle as { name?: string } | undefined)?.name ?? TEXT_STYLES[0]!.name;
  const currentTextColor = typeof clip?.props.color === 'string' ? clip.props.color : '#111111';

  return (
    <section
      className={`vm-tl${standalone ? ' vm-tl--standalone' : ''}`}
      tabIndex={0}
      onKeyDown={(e) => {
        if (busy || picker || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName))
          return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') travel(e.shiftKey);
        else if (e.key === 'Delete' || e.key === 'Backspace') action('delete');
        else if (e.code === 'Space') player.current?.toggle();
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
          seek(frame + (e.key === 'ArrowLeft' ? -1 : 1));
        else if (e.key === 'Home') seek(0);
        else if (e.key === 'End') seek(duration - 1);
        else if (e.key.toLowerCase() === 's') action('split');
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') action('duplicate');
        else return;
        e.preventDefault();
      }}
    >
      {/* Top NLE Studio Bar */}
      <header className="vm-tl-topbar">
        <div className="vm-tl-topbar__title">
          <span className="vm-tl-brand-dot">
            <Icon name="film" size={15} />
          </span>
          <h2>{project.meta.title || t('studio.title')}</h2>
          <span className="vm-tl-pill" data-testid="studio-format-pill">
            {formatResolutionPill(project.settings.format, size.width, size.height)}
          </span>
          {!standalone && (
            <span className="vm-tl-pill vm-tl-pill--subtle">
              {t('studio.focusMode')}
              <InfoTip
                content={t('tooltips.timeline.focusMode')}
                label={t('studio.focusMode')}
                placement="bottom"
              />
            </span>
          )}
        </div>
        <div className="vm-tl-topbar__actions">
          <button
            type="button"
            data-testid="cut-undo"
            disabled={!history?.canUndo || busy}
            onClick={() => travel(false)}
          >
            {t('cut.undo')}
          </button>
          <button
            type="button"
            data-testid="cut-redo"
            disabled={!history?.canRedo || busy}
            onClick={() => travel(true)}
          >
            {t('cut.redo')}
          </button>
          <Tooltip content={t('tooltips.timeline.guides')} placement="bottom">
            <button
              type="button"
              aria-pressed={showGuides}
              onClick={() => setShowGuides((v) => !v)}
            >
              {t('studio.guides')}
            </button>
          </Tooltip>
          <Tooltip content={t('tooltips.timeline.checklist')} placement="bottom">
            <button
              type="button"
              data-testid="studio-checklist-btn"
              onClick={() => setShowChecklist(true)}
            >
              {t('studio.checklist')}
            </button>
          </Tooltip>
          <button
            type="button"
            className={dirty ? 'is-dirty' : ''}
            data-testid="cut-save"
            disabled={!dirty || busy}
            onClick={() => void save()}
          >
            {t('cut.save')}
          </button>
          {standalone ? (
            <button
              type="button"
              className="vm-tl-btn-primary"
              data-testid="studio-export-btn"
              disabled={busy || missingVoices > 0}
              onClick={() => void exportFromStudio()}
            >
              {t('studio.exportMp4')}
            </button>
          ) : (
            <button
              type="button"
              className="vm-tl-btn-primary"
              disabled={dirty || busy}
              onClick={next}
            >
              {t('flow.next')}
            </button>
          )}
        </div>
      </header>

      {task?.visible && busy && <TaskProgress task={task} compact />}
      {error && (
        <p role="alert" className="vm-tl-alert">
          {error === 'invalid' ? t('cut.invalid') : t(`ai.errors.${error}`)}
        </p>
      )}
      {exportError && (
        <p role="alert" className="vm-tl-alert">
          {exportError}
        </p>
      )}
      {exportedPath && (
        <div className="vm-tl-exported">
          <span>{t('studio.exportDone')}</span>
          <button type="button" onClick={() => void api.showItemInFolder(exportedPath)}>
            {t('studio.openFolder')}
          </button>
        </div>
      )}

      {/* Upper 3-Pane NLE Workspace */}
      <div className="vm-tl-workspace">
        {/* Left Pane: Visual Media & Layer Library */}
        <aside className="vm-tl-drawer" aria-label={t('studio.mediaDrawer')}>
          <div className="vm-tl-drawer__tabs">
            {(['visual', 'backgrounds', 'audio', 'text'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={drawerTab === tab ? 'is-active' : ''}
                onClick={() => setDrawerTab(tab)}
              >
                {t(`studio.mediaTabs.${tab}`)}
              </button>
            ))}
          </div>
          <div className="vm-tl-search-wrap">
            <Icon name="search" size={14} />
            <input
              className="vm-tl-drawer__search"
              type="search"
              aria-label={t('cut.search')}
              placeholder={t('storyboard.pickerSearch')}
              value={drawerQuery}
              onChange={(e) => setDrawerQuery(e.target.value)}
            />
            {drawerTab !== 'text' && (
              <span className="vm-tl-drawer__count">{drawerTotal || drawerItems.length}</span>
            )}
          </div>
          <div className="vm-tl-drawer__grid">
            {drawerTab === 'text' &&
              TEXT_STYLES.filter((s) =>
                s.name.toLowerCase().includes(drawerQuery.toLowerCase()),
              ).map((style) => (
                <button
                  key={style.name}
                  type="button"
                  className="vm-tl-drawer__item vm-tl-drawer__item--text"
                  onClick={() => {
                    const textLane = cut.tracks.find((tr) => tr.kind === 'text');
                    if (textLane)
                      applyContent(
                        { mode: 'clip', lane: textLane.id, start: frame },
                        undefined,
                        style,
                      );
                  }}
                >
                  <span className="vm-tl-drawer__text-preview">{style.name}</span>
                </button>
              ))}
            {drawerTab !== 'text' &&
              drawerItems.map((item) => {
                const isAudioItem = ['music', 'sfx', 'ambience'].includes(item.kind);
                const thumb = thumbs[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="vm-tl-drawer__item"
                    draggable
                    onDragStart={(e) =>
                      e.dataTransfer.setData(
                        LIBRARY_ASSET_MIME,
                        JSON.stringify({ id: item.id, kind: item.kind }),
                      )
                    }
                    disabled={busy}
                    onClick={() => insertFromDrawer(item)}
                  >
                    <span className={`vm-tl-drawer__thumb${isAudioItem ? ' is-audio' : ''}`}>
                      {thumb ? (
                        <img src={thumbSrc(thumb)} alt="" loading="lazy" />
                      ) : (
                        <Icon name={isAudioItem ? 'music' : 'image'} size={18} />
                      )}
                    </span>
                    <span className="vm-tl-drawer__name">{item.name}</span>
                  </button>
                );
              })}
          </div>
        </aside>

        {/* Center Pane: Stage Monitor + Smooth Transport */}
        <div className="vm-tl-monitor">
          <div className="vm-tl-stage-wrap">
            <div
              className="vm-tl-stage"
              style={
                {
                  aspectRatio: size.width / size.height,
                  '--stage-ratio': size.width / size.height,
                } as React.CSSProperties
              }
            >
              <Player
                ref={player}
                component={Preview}
                inputProps={playerInputProps}
                compositionWidth={size.width}
                compositionHeight={size.height}
                durationInFrames={duration}
                fps={fps}
                style={{ width: '100%', height: '100%' }}
              />
              {showGuides && (
                <div className="vm-tl-guides" aria-hidden="true">
                  <div className="vm-tl-guides__safe" />
                  <div className="vm-tl-guides__v" />
                  <div className="vm-tl-guides__h" />
                </div>
              )}
              {visual &&
                pose &&
                !clip.locked &&
                frame >= clip.start &&
                frame < clip.start + clip.duration && (
                  <div
                    className="vm-tl-handle"
                    style={{
                      left: pose.x * 100 + '%',
                      top: pose.y * 100 + '%',
                      rotate: pose.rotation + 'deg',
                    }}
                  >
                    {(['move', 'scale', 'rotation'] as const).map((tool) => (
                      <button
                        key={tool}
                        type="button"
                        aria-label={t(`cut.${tool}`)}
                        onPointerDown={(e) => {
                          const rect = e.currentTarget
                            .closest('.vm-tl-stage')!
                            .getBoundingClientRect();
                          player.current?.pause();
                          gesture(e, (dx, dy, done) => {
                            const values =
                              tool === 'move'
                                ? { x: pose.x + dx / rect.width, y: pose.y + dy / rect.height }
                                : tool === 'scale'
                                  ? { scale: Math.max(0.05, pose.scale + (dx / rect.width) * 3) }
                                  : { rotation: pose.rotation + dx };
                            if (done) {
                              setLive(undefined);
                              change((c) => keyPose(c, local, values));
                            } else {
                              previewClip((c) => keyPose(c, local, values));
                            }
                          });
                        }}
                      >
                        {tool === 'move' ? '✥' : tool === 'scale' ? '⤢' : '↻'}
                      </button>
                    ))}
                  </div>
                )}
            </div>
          </div>

          <div className="vm-tl-bar vm-tl-transport">
            <button type="button" aria-label={t('cut.prev')} onClick={() => seek(frame - 1)}>
              ◀
            </button>
            <button
              type="button"
              className="vm-tl-btn-play"
              aria-label={t('cut.play')}
              onClick={() => player.current?.toggle()}
            >
              ⏯
            </button>
            <button type="button" aria-label={t('cut.next')} onClick={() => seek(frame + 1)}>
              ▶
            </button>
            <output className="vm-tl-timecode">{formatFrameCounter(frame, duration, fps)}</output>
            <input
              className="vm-tl-scrubber"
              aria-label={t('cut.seek')}
              type="range"
              min={0}
              max={Math.max(0, duration - 1)}
              value={frame}
              onChange={(e) => seek(+e.target.value)}
            />
          </div>
        </div>

        {/* Right Pane: Tabbed Pro Inspector */}
        <aside className="vm-tl-inspector" aria-label={t('studio.inspector')}>
          <div className="vm-tl-inspector__tabs">
            {(['layer', 'scene'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={inspectorTab === tab ? 'is-active' : ''}
                onClick={() => setInspectorTab(tab)}
              >
                {t(`studio.inspectorTabs.${tab}`)}
              </button>
            ))}
          </div>

          {inspectorTab === 'layer' && (
            <>
              {!clip ? (
                <p className="vm-tl-inspector__empty">{t('studio.noSelection')}</p>
              ) : (
                <div className="vm-tl-inspector__groups">
                  <div className="vm-tl-group">
                    <div className="vm-tl-group__head">
                      <h4>{t('studio.timing')}</h4>
                      <span className="vm-tl-pill vm-tl-pill--subtle">
                        {t(`cut.${clip.track}`)}
                      </span>
                    </div>
                    <div className="vm-tl-fields-row">
                      {(['start', 'duration'] as const).map((field) => (
                        <label key={field}>
                          {t(`cut.${field}`)}
                          <input
                            type="number"
                            value={clip[field]}
                            min={field === 'start' ? 0 : 1}
                            disabled={clip.locked}
                            onChange={(e) => {
                              const value = e.target.valueAsNumber;
                              if (
                                !Number.isSafeInteger(value) ||
                                value < (field === 'start' ? 0 : 1)
                              )
                                return;
                              change((c) => {
                                if (field === 'start') c.start = value;
                                else Object.assign(c, sliceClip(c, 0, value, fps));
                              });
                            }}
                          />
                        </label>
                      ))}
                    </div>
                    <div className="vm-tl-cmd-grid">
                      {commands.map((a) => (
                        <button
                          key={a}
                          type="button"
                          data-testid={'cut-' + a}
                          className={
                            a === 'delete' ? 'is-danger' : a === 'replace' ? 'is-accent' : ''
                          }
                          disabled={
                            busy ||
                            (clip.locked && a !== 'lock') ||
                            (a === 'split' &&
                              (frame <= clip.start || frame >= clip.start + clip.duration))
                          }
                          aria-pressed={
                            a === 'lock'
                              ? clip.locked
                              : a === 'hide'
                                ? clip.hidden
                                : a === 'mute'
                                  ? !!clip.props.muted
                                  : undefined
                          }
                          onClick={() => action(a)}
                        >
                          {t(`cut.${a}`)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {clip.track === 'text' && (
                    <div className="vm-tl-group">
                      <h4>{t('cut.text')}</h4>
                      <label>
                        {t('cut.text')}
                        <input
                          disabled={clip.locked}
                          value={String(clip.props.text ?? '')}
                          onChange={(e) => {
                            const value = e.target.value;
                            change((c) => {
                              c.props.text = value;
                            });
                          }}
                        />
                      </label>
                      <label>
                        {t('studio.textStyleLabel')}
                        <select
                          disabled={clip.locked}
                          value={currentTextStyleName}
                          onChange={(e) => {
                            const found = TEXT_STYLES.find((s) => s.name === e.target.value);
                            if (found)
                              change((c) => {
                                c.props.textStyle = found;
                              });
                          }}
                        >
                          {TEXT_STYLES.map((st) => (
                            <option key={st.name} value={st.name}>
                              {st.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="vm-tl-color-row">
                        <label>
                          {t('studio.textColorLabel')}
                          <input
                            type="color"
                            disabled={clip.locked}
                            value={currentTextColor}
                            onChange={(e) => {
                              const color = e.target.value;
                              change((c) => {
                                c.props.color = color;
                              });
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={clip.locked}
                          onClick={() =>
                            change((c) => {
                              delete c.props.color;
                            })
                          }
                        >
                          {t('studio.resetColor')}
                        </button>
                      </div>
                    </div>
                  )}

                  {visual && pose && (
                    <div className="vm-tl-group">
                      <div className="vm-tl-group__head">
                        <h4>{t('studio.transform')}</h4>
                        <div className="vm-tl-inline-btns">
                          <button
                            type="button"
                            disabled={clip.locked}
                            onClick={() =>
                              change((c) => applyPoseValues(c, local, { x: 0.5, y: 0.5 }))
                            }
                          >
                            {t('studio.resetCenter')}
                          </button>
                          <button
                            type="button"
                            disabled={clip.locked}
                            onClick={() =>
                              change((c) => {
                                c.keyframes = [];
                                c.transform = {
                                  x: 0.5,
                                  y: 0.5,
                                  scale: 1,
                                  rotation: 0,
                                  opacity: 1,
                                };
                                delete c.props.flipX;
                                delete c.props.flipY;
                              })
                            }
                          >
                            {t('studio.resetTransform')}
                          </button>
                        </div>
                      </div>

                      <ScrubBar
                        label={t('cut.x')}
                        value={pose.x}
                        min={-0.2}
                        max={1.2}
                        step={0.01}
                        displayMultiplier={100}
                        disabled={clip.locked}
                        onPreview={(v) => previewClip((c) => applyPoseValues(c, local, { x: v }))}
                        onCommit={(v) => change((c) => applyPoseValues(c, local, { x: v }))}
                      />
                      <ScrubBar
                        label={t('cut.y')}
                        value={pose.y}
                        min={-0.2}
                        max={1.2}
                        step={0.01}
                        displayMultiplier={100}
                        disabled={clip.locked}
                        onPreview={(v) => previewClip((c) => applyPoseValues(c, local, { y: v }))}
                        onCommit={(v) => change((c) => applyPoseValues(c, local, { y: v }))}
                      />
                      <ScrubBar
                        label={t('cut.scale')}
                        value={pose.scale}
                        min={0.1}
                        max={3}
                        step={0.02}
                        displayMultiplier={100}
                        disabled={clip.locked}
                        onPreview={(v) =>
                          previewClip((c) => applyPoseValues(c, local, { scale: v }))
                        }
                        onCommit={(v) => change((c) => applyPoseValues(c, local, { scale: v }))}
                      />
                      <ScrubBar
                        label={t('cut.rotation')}
                        value={pose.rotation}
                        min={-180}
                        max={180}
                        step={1}
                        disabled={clip.locked}
                        onPreview={(v) =>
                          previewClip((c) => applyPoseValues(c, local, { rotation: v }))
                        }
                        onCommit={(v) => change((c) => applyPoseValues(c, local, { rotation: v }))}
                      />
                      <ScrubBar
                        label={t('cut.opacity')}
                        value={pose.opacity}
                        min={0}
                        max={1}
                        step={0.02}
                        displayMultiplier={100}
                        disabled={clip.locked}
                        onPreview={(v) =>
                          previewClip((c) => applyPoseValues(c, local, { opacity: v }))
                        }
                        onCommit={(v) => change((c) => applyPoseValues(c, local, { opacity: v }))}
                      />

                      <div className="vm-tl-inline-btns">
                        {clip.track === 'visual' && (
                          <>
                            <button
                              type="button"
                              aria-pressed={clip.props.flipX === true}
                              disabled={clip.locked}
                              onClick={() =>
                                change((c) => {
                                  c.props.flipX = !c.props.flipX;
                                })
                              }
                            >
                              {t('studio.flipH')}
                            </button>
                            <button
                              type="button"
                              aria-pressed={clip.props.flipY === true}
                              disabled={clip.locked}
                              onClick={() =>
                                change((c) => {
                                  c.props.flipY = !c.props.flipY;
                                })
                              }
                            >
                              {t('studio.flipV')}
                            </button>
                          </>
                        )}
                        <Tooltip content={t('tooltips.timeline.addKeyframe')} placement="top">
                          <button
                            type="button"
                            disabled={clip.locked}
                            onClick={() => change((c) => keyPose(c, local, pose, newEasing))}
                          >
                            {t('studio.addKeyframe')}
                          </button>
                        </Tooltip>
                        {clip.keyframes.length > 0 && (
                          <Tooltip
                            content={t('tooltips.timeline.clearKeyframes')}
                            placement="top"
                            align="end"
                          >
                            <button
                              type="button"
                              disabled={clip.locked}
                              onClick={() =>
                                change((c) => {
                                  c.transform = poseAt(c, local);
                                  c.keyframes = [];
                                })
                              }
                            >
                              {t('studio.clearKeyframes')}
                            </button>
                          </Tooltip>
                        )}
                      </div>

                      {/* Pro Keyframe Easing & 1-Click Keyframe Motion Presets */}
                      <div className="vm-tl-kf-section">
                        <label>
                          <span>
                            {t('studio.easingLabel')}
                            <InfoTip
                              content={t('tooltips.timeline.easing')}
                              label={t('studio.easingLabel')}
                              align="end"
                            />
                          </span>
                          <select
                            disabled={clip.locked}
                            value={newEasing}
                            onChange={(e) => setNewEasing(e.target.value as KeyframeEasing)}
                          >
                            {KEYFRAME_EASINGS.map((ease) => (
                              <option key={ease} value={ease}>
                                {t(`studio.easing.${ease}`)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          {t('studio.keyframePresetsTitle')}
                          <select
                            disabled={clip.locked}
                            value=""
                            onChange={(e) => {
                              const preset = e.target.value as KeyframePresetId | '';
                              if (preset) change((c) => applyKeyframePreset(c, preset));
                            }}
                          >
                            <option value="">{t('studio.keyframePresetsTitle')}</option>
                            {KEYFRAME_PRESET_IDS.map((pid) => (
                              <option key={pid} value={pid}>
                                {t(`studio.keyframePresets.${pid}`)}
                              </option>
                            ))}
                          </select>
                        </label>

                        {clip.keyframes.length > 0 && (
                          <div className="vm-tl-kf-list">
                            <span className="vm-tl-kf-list__title">
                              {t('studio.keyframesListTitle')}
                            </span>
                            {[...new Set(clip.keyframes.map((k) => k.frame))]
                              .sort((a, b) => a - b)
                              .map((kfFrame) => {
                                const firstAtFrame = clip.keyframes.find(
                                  (k) => k.frame === kfFrame,
                                );
                                const currentEase: KeyframeEasing =
                                  firstAtFrame?.easing ?? 'easeInOut';
                                return (
                                  <div
                                    key={kfFrame}
                                    className={`vm-tl-kf-row${local === kfFrame ? ' is-current' : ''}`}
                                  >
                                    <button
                                      type="button"
                                      className="vm-tl-kf-jump"
                                      onClick={() => seek(clip.start + kfFrame)}
                                    >
                                      {frameBadge(kfFrame)}
                                    </button>
                                    <select
                                      aria-label={t('studio.easingLabel')}
                                      disabled={clip.locked}
                                      value={currentEase}
                                      onChange={(e) =>
                                        change((c) =>
                                          setKeyframeEasing(
                                            c,
                                            kfFrame,
                                            e.target.value as KeyframeEasing,
                                          ),
                                        )
                                      }
                                    >
                                      {KEYFRAME_EASINGS.map((ease) => (
                                        <option key={ease} value={ease}>
                                          {t(`studio.easing.${ease}`)}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      className="vm-tl-kf-del"
                                      aria-label={t('studio.removeKeyframe')}
                                      disabled={clip.locked}
                                      onClick={() => change((c) => removeKeyframeAt(c, kfFrame))}
                                    >
                                      ×
                                    </button>
                                  </div>
                                );
                              })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {clip.track === 'visual' && (
                    <div className="vm-tl-group">
                      <h4>{t('studio.motionTitle')}</h4>
                      <label>
                        <span>
                          {t('studio.photoStyle')}
                          <InfoTip
                            content={t('tooltips.timeline.photoStyle')}
                            label={t('studio.photoStyle')}
                            align="end"
                          />
                        </span>
                        <select
                          disabled={clip.locked}
                          value={String(clip.props.photoStyle ?? 'cutout')}
                          onChange={(e) =>
                            change((c) => {
                              c.props.photoStyle = e.target.value;
                            })
                          }
                        >
                          <option value="cutout">{t('studio.cutout')}</option>
                          <option value="pasted">{t('studio.pasted')}</option>
                        </select>
                      </label>
                      <label className="vm-tl-check">
                        <input
                          type="checkbox"
                          disabled={clip.locked}
                          checked={Boolean(clip.props.cover)}
                          onChange={(e) =>
                            change((c) => {
                              c.props.cover = e.target.checked;
                            })
                          }
                        />
                        <span>
                          {t('studio.cover')}
                          <InfoTip
                            content={t('tooltips.timeline.cover')}
                            label={t('studio.cover')}
                            align="end"
                          />
                        </span>
                      </label>
                      <label>
                        <span>
                          {t('studio.entranceLabel')}
                          <InfoTip
                            content={t('tooltips.timeline.entrance')}
                            label={t('studio.entranceLabel')}
                            align="end"
                          />
                        </span>
                        <select
                          disabled={clip.locked}
                          value={activeEntrance}
                          onChange={(e) => setClipEntrance(e.target.value as EntranceOption)}
                        >
                          <option value="none">{t('studio.entranceNone')}</option>
                          <option value="popIn">{t('studio.entrancePop')}</option>
                          <option value="slideIn">{t('studio.entranceSlide')}</option>
                          <option value="fadeIn">{t('studio.entranceFade')}</option>
                        </select>
                      </label>
                      <label>
                        <span>
                          {t('studio.breathingLabel')}
                          <InfoTip
                            content={t('tooltips.timeline.breathing')}
                            label={t('studio.breathingLabel')}
                            align="end"
                          />
                        </span>
                        <select
                          disabled={clip.locked}
                          value={activeBreathing}
                          onChange={(e) => setClipBreathing(e.target.value as BreathingOption)}
                        >
                          <option value="none">{t('studio.breathingNone')}</option>
                          <option value="breathe">{t('studio.breathingBreathe')}</option>
                          <option value="float">{t('studio.breathingFloat')}</option>
                          <option value="sway">{t('studio.breathingSway')}</option>
                        </select>
                      </label>
                    </div>
                  )}

                  {isAudioClip && (
                    <div className="vm-tl-group">
                      <h4>{t('studio.volume')}</h4>
                      <ScrubBar
                        label={t('studio.volume')}
                        value={Number(clip.props.volume ?? 1)}
                        min={0}
                        max={2}
                        step={0.05}
                        displayMultiplier={100}
                        disabled={clip.locked}
                        onPreview={(v) =>
                          previewClip((c) => {
                            c.props.volume = v;
                          })
                        }
                        onCommit={(v) =>
                          change((c) => {
                            c.props.volume = v;
                          })
                        }
                      />
                      <div className="vm-tl-fields-row">
                        <label>
                          {t('studio.fadeIn')}
                          <input
                            type="number"
                            min={0}
                            max={5}
                            step={0.1}
                            disabled={clip.locked}
                            value={Number(clip.props.fadeIn ?? 0)}
                            onChange={(e) => {
                              const v = e.target.valueAsNumber;
                              if (Number.isFinite(v))
                                change((c) => {
                                  c.props.fadeIn = Math.max(0, v);
                                });
                            }}
                          />
                        </label>
                        <label>
                          {t('studio.fadeOut')}
                          <input
                            type="number"
                            min={0}
                            max={5}
                            step={0.1}
                            disabled={clip.locked}
                            value={Number(clip.props.fadeOut ?? 0)}
                            onChange={(e) => {
                              const v = e.target.valueAsNumber;
                              if (Number.isFinite(v))
                                change((c) => {
                                  c.props.fadeOut = Math.max(0, v);
                                });
                            }}
                          />
                        </label>
                      </div>
                      <label className="vm-tl-check">
                        <input
                          type="checkbox"
                          disabled={clip.locked}
                          checked={Boolean(clip.props.loop)}
                          onChange={(e) =>
                            change((c) => {
                              c.props.loop = e.target.checked;
                            })
                          }
                        />
                        <span>{t('studio.loop')}</span>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {inspectorTab === 'scene' && (
            <div className="vm-tl-inspector__groups">
              <div className="vm-tl-group" data-testid="scene-bg-panel">
                <h4>{t('studio.sceneBgTitle')}</h4>
                <div className="vm-tl-bg-card">
                  <div className="vm-tl-bg-card__thumb">
                    {activeSceneBgAsset ? (
                      <img
                        src={mediaUrl(session.base, activeSceneBgAsset.file)}
                        alt={activeSceneBgAsset.name}
                      />
                    ) : (
                      <Icon name="image" size={20} />
                    )}
                  </div>
                  <div className="vm-tl-bg-card__meta">
                    <strong>
                      {activeSceneBgAsset ? activeSceneBgAsset.name : t('studio.sceneBgPaperOnly')}
                    </strong>
                    <span>
                      {activeSceneBgAsset
                        ? t('studio.sceneBgLibraryActive')
                        : t('studio.sceneBgHint')}
                    </span>
                  </div>
                </div>
                <div className="vm-tl-bg-actions">
                  <button
                    type="button"
                    className="is-accent"
                    data-testid="scene-bg-pick"
                    disabled={busy}
                    onClick={() => {
                      search('');
                      setPickerBgOnly(true);
                      setPicker({ mode: 'sceneBackground', applyAll: false });
                    }}
                  >
                    {t(activeSceneBgAsset ? 'studio.sceneBgReplace' : 'studio.sceneBgChoose')}
                  </button>
                  {activeSceneBgAsset && (
                    <>
                      <button
                        type="button"
                        data-testid="scene-bg-apply-all"
                        disabled={busy}
                        onClick={() => applySceneBackgroundAsset(activeSceneBgAsset, true)}
                      >
                        {t('studio.applyAllScenes')}
                      </button>
                      <button
                        type="button"
                        data-testid="scene-bg-clear"
                        disabled={busy}
                        onClick={() => applySceneBackgroundAsset(null, false)}
                      >
                        {t('studio.sceneBgClear')}
                      </button>
                    </>
                  )}
                </div>
                {activeSceneBgAsset && (
                  <ScrubBar
                    label={t('studio.sceneBgOpacity')}
                    value={currentBgOpacity}
                    min={0.1}
                    max={1}
                    step={0.05}
                    displayMultiplier={100}
                    onPreview={(v) =>
                      previewDraft((d) => {
                        for (const tr of d.timeline.tracks) {
                          if (tr.kind === 'scenes') {
                            for (const c of tr.clips) {
                              if (frame >= c.start && frame < c.start + c.duration)
                                c.props.bgOpacity = v;
                            }
                          } else if (tr.kind === 'visual') {
                            for (const c of tr.clips) {
                              if (
                                c.props.cover === true &&
                                frame >= c.start &&
                                frame < c.start + c.duration
                              )
                                c.transform.opacity = v;
                            }
                          }
                        }
                      })
                    }
                    onCommit={(v) =>
                      commit((d) => {
                        for (const tr of d.timeline.tracks) {
                          if (tr.kind === 'scenes') {
                            for (const c of tr.clips) {
                              if (frame >= c.start && frame < c.start + c.duration)
                                c.props.bgOpacity = v;
                            }
                          } else if (tr.kind === 'visual') {
                            for (const c of tr.clips) {
                              if (
                                c.props.cover === true &&
                                frame >= c.start &&
                                frame < c.start + c.duration
                              )
                                c.transform.opacity = v;
                            }
                          }
                        }
                      })
                    }
                  />
                )}
              </div>

              <div className="vm-tl-group">
                <h4>{t('studio.sceneStyle')}</h4>
                <label>
                  {t('studio.paperLabel')}
                  <select
                    value={currentPaper}
                    onChange={(e) => setPaperMaterial(e.target.value, false)}
                  >
                    {PAPER_IDS.map((pid) => (
                      <option key={pid} value={pid}>
                        {pid}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" onClick={() => setPaperMaterial(currentPaper, true)}>
                  {t('studio.applyAllScenes')}
                </button>
                <ScrubBar
                  label={t('studio.paperIntensity')}
                  value={project.settings.paperIntensity}
                  min={0}
                  max={1}
                  step={0.05}
                  displayMultiplier={100}
                  onPreview={(v) =>
                    previewDraft((d) => {
                      d.settings.paperIntensity = v;
                    })
                  }
                  onCommit={(v) =>
                    commit((d) => {
                      d.settings.paperIntensity = v;
                    })
                  }
                />
                <label>
                  {t('studio.subtitleLabel')}
                  <select
                    value={currentSubStyle}
                    onChange={(e) => setSubtitleStyle(e.target.value as SubtitleStyle, false)}
                  >
                    {SUBTITLE_STYLES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => setSubtitleStyle(currentSubStyle as SubtitleStyle, true)}
                >
                  {t('studio.applyAllScenes')}
                </button>
              </div>
              {currentScriptScene?.draft?.director && (
                <div className="vm-tl-group" data-testid="studio-scene-director">
                  <h4>{t('studio.directorInspectorTitle')}</h4>
                  <div className="vm-tl-scene-bg-actions">
                    <span className="vm-tl-pill">
                      {t(
                        `storyboard.director.composition.${currentScriptScene.draft.director.composition}`,
                      )}
                    </span>
                    <span className="vm-tl-pill vm-tl-pill--subtle">
                      {t(
                        `storyboard.director.motionMode.${currentScriptScene.draft.director.motionMode}`,
                      )}
                    </span>
                    <span className="vm-tl-pill vm-tl-pill--subtle">
                      {t(`storyboard.director.camera.${currentScriptScene.draft.director.camera}`)}
                    </span>
                    {currentScriptScene.draft.directorReport?.qualityScore !== undefined && (
                      <span className="vm-tl-pill">
                        {t('storyboard.director.qualityScore', {
                          score: currentScriptScene.draft.directorReport.qualityScore,
                        })}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Bottom Full-Width Multi-Track Pro NLE Timeline */}
      <div className="vm-tl-dock">
        <div className="vm-tl-dock__bar">
          <div className="vm-tl-dock__left">
            <button type="button" data-testid="cut-layer" onClick={() => addTrackKind('visual')}>
              <Icon name="plus" size={13} />
              <span>{t('cut.layer')}</span>
            </button>
            <button type="button" onClick={addQuickText}>
              <Icon name="edit" size={13} />
              <span>{t('studio.addTextQuick')}</span>
            </button>
            <select
              className="vm-tl-add-track-select"
              aria-label={t('studio.addTrackOfType')}
              value=""
              onChange={(e) => {
                const kind = e.target.value as TrackKind | '';
                if (kind) addTrackKind(kind);
              }}
            >
              <option value="">{t('studio.addTrackOfType')}</option>
              {TRACK_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`cut.${kind}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="vm-tl-dock__right">
            <label className="vm-tl-check">
              <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
              <span>
                {t('cut.snap')}
                <InfoTip content={t('tooltips.timeline.snap')} label={t('cut.snap')} align="end" />
              </span>
            </label>
            <label className="vm-tl-zoom">
              <span>{t('cut.zoom')}</span>
              <input
                type="range"
                min={1}
                max={8}
                value={zoom}
                onChange={(e) => setZoom(+e.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="vm-tl-scroll">
          <div className="vm-tl-canvas" style={{ width: zoom * 100 + '%' }}>
            {/* Tall, Smooth Dedicated Scrub Ruler + Draggable Playhead Cap */}
            <div className="vm-tl-row vm-tl-row--ruler">
              <header>{t('cut.time')}</header>
              <div
                ref={rulerRef}
                className="vm-tl-ruler"
                aria-label={t('studio.playheadScrub')}
                onPointerDown={startRulerScrub}
              >
                {Array.from({ length: rulerTicks }, (_, i) => {
                  const sec = Math.floor((duration * i) / (rulerTicks * fps));
                  return <span key={i}>{rulerLabel(sec)}</span>;
                })}
                <div
                  className="vm-tl-playhead-cap"
                  style={{ left: `${playheadPct}%` }}
                  onPointerDown={startRulerScrub}
                />
              </div>
            </div>

            {/* Tracks container with single continuous pointer-events-none playhead line */}
            <div className="vm-tl-tracks">
              <div className="vm-tl-playhead-overlay" aria-hidden="true">
                <div className="vm-tl-playhead-spacer" />
                <div className="vm-tl-playhead-lane">
                  <div className="vm-tl-playhead-line" style={{ left: `${playheadPct}%` }} />
                </div>
              </div>

              <TrackRows
                tracks={cut.tracks}
                assets={project.assets}
                baseUrl={session.base}
                duration={duration}
                selected={selected}
                onSelectClip={handleSelectClip}
                onSeekFrame={seek}
                onOpenPicker={handleOpenPicker}
                onReorderVisual={handleReorderVisual}
                onDropLibraryAsset={handleDropLibraryAsset}
                onMoveClip={handleMoveClip}
                onTrimEdge={handleTrimEdge}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Non-Blocking Visual Thumbnail Picker Panel for Replace / Add / Scene Background */}
      {picker && (
        <aside
          className="vm-tl-picker"
          role="region"
          aria-label={
            picker.mode === 'sceneBackground'
              ? t('studio.sceneBgTitle')
              : t(picker.replace ? 'cut.replace' : 'cut.add')
          }
          data-testid="timeline-asset-picker"
        >
          <div className="vm-tl-picker__head">
            <div className="vm-tl-picker__title">
              <strong>
                {picker.mode === 'sceneBackground'
                  ? t('studio.sceneBgTitle')
                  : t(picker.replace ? 'cut.replace' : 'cut.add')}
              </strong>
              {pickKind && picker.mode === 'clip' && (
                <span className="vm-tl-pill">{t(`cut.${pickKind}`)}</span>
              )}
              {picker.mode === 'sceneBackground' && (
                <div className="vm-tl-picker__scope">
                  <button
                    type="button"
                    className={pickerBgOnly ? 'is-active' : ''}
                    data-testid="picker-scope-bg"
                    onClick={() => setPickerBgOnly(true)}
                  >
                    {t('studio.sceneBgFilterBackdrops')}
                  </button>
                  <button
                    type="button"
                    className={!pickerBgOnly ? 'is-active' : ''}
                    data-testid="picker-scope-all"
                    onClick={() => setPickerBgOnly(false)}
                  >
                    {t('studio.sceneBgFilterAllVisuals')}
                  </button>
                </div>
              )}
              <span className="vm-tl-pill vm-tl-pill--subtle">
                {t('studio.pickerCount', {
                  count: pickKind === 'text' ? TEXT_STYLES.length : resultsTotal || results.length,
                })}
              </span>
            </div>
            <button type="button" onClick={() => setPicker(undefined)}>
              {t('common.close')}
            </button>
          </div>
          <div className="vm-tl-search-wrap">
            <Icon name="search" size={15} />
            <input
              type="search"
              aria-label={t('cut.search')}
              placeholder={t('storyboard.pickerSearch')}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="vm-tl-results">
            {picker.mode === 'clip' &&
              pickKind === 'text' &&
              TEXT_STYLES.filter((style) =>
                style.name.toLowerCase().includes(query.toLowerCase()),
              ).map((style) => (
                <button
                  key={style.name}
                  type="button"
                  className="vm-tl-result-card vm-tl-result-card--text"
                  onClick={() => applyContent(picker, undefined, style)}
                >
                  <span className="vm-tl-result-name">{style.name}</span>
                </button>
              ))}
            {results.map((a) => {
              const isAudioItem = ['music', 'sfx', 'ambience', 'voice'].includes(a.kind);
              const thumb = thumbs[a.id];
              return (
                <button
                  key={a.id}
                  type="button"
                  className="vm-tl-result-card"
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData(
                      LIBRARY_ASSET_MIME,
                      JSON.stringify({ id: a.id, kind: a.kind }),
                    )
                  }
                  disabled={busy}
                  onClick={() =>
                    picker.mode === 'sceneBackground'
                      ? void applySceneBackground(a.id, Boolean(picker.applyAll))
                      : void attach(picker, a.id, a.kind)
                  }
                >
                  <span className={`vm-tl-result-thumb${isAudioItem ? ' is-audio' : ''}`}>
                    {thumb ? (
                      <img src={thumbSrc(thumb)} alt="" loading="lazy" />
                    ) : (
                      <Icon name={isAudioItem ? 'music' : 'image'} size={20} />
                    )}
                  </span>
                  <span className="vm-tl-result-name">{a.name}</span>
                </button>
              );
            })}
          </div>
          {!results.length && pickKind !== 'text' && (
            <p className="vm-tl-picker__empty">{t('cut.empty')}</p>
          )}
        </aside>
      )}

      {/* Pre-export Quality Checklist Dialog */}
      {showChecklist && (
        <Dialog open onClose={() => setShowChecklist(false)} title={t('studio.checklistTitle')}>
          <ul className="vm-tl-checklist">
            <li className={missingVoices === 0 ? 'is-ok' : 'is-warn'}>
              <strong>{t('studio.checkVoices')}:</strong>{' '}
              {missingVoices === 0
                ? t('studio.checkVoicesOk', { count: scenesCount })
                : t('studio.checkVoicesMissing', { missing: missingVoices })}
            </li>
            <li className={missingSlots === 0 ? 'is-ok' : 'is-warn'}>
              <strong>{t('studio.checkAssets')}:</strong>{' '}
              {missingSlots === 0
                ? t('studio.checkAssetsOk', { count: matchedSlots })
                : t('studio.checkAssetsMissing', { missing: missingSlots })}
            </li>
            <li className={directorHighWarnings === 0 ? 'is-ok' : 'is-warn'}>
              <strong>{t('studio.checkDirector')}:</strong>{' '}
              {directorHighWarnings === 0
                ? t('studio.checkDirectorOk', { score: avgDirectorScore })
                : t('studio.checkDirectorWarn', {
                    count: directorHighWarnings,
                    score: avgDirectorScore,
                  })}
            </li>
            <li className="is-ok">
              <strong>{t('studio.checkDuration')}:</strong> {formatTimecode(duration, fps)} ·{' '}
              {project.settings.format}
            </li>
          </ul>
          <Button onClick={() => setShowChecklist(false)}>{t('common.close')}</Button>
        </Dialog>
      )}
    </section>
  );
}
