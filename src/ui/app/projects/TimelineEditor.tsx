import { TEXT_STYLES, type TextStyle } from '@core/textStyles';
import { PAPER_MATERIALS } from '@core/paper';
import { SUBTITLE_STYLES } from '@core/project/subtitles';
type SubtitleStyle = (typeof SUBTITLE_STYLES)[number];
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import { Dialog } from '../../components/Dialog';
import { Button } from '../../components/Button';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Player, type PlayerRef } from '@remotion/player';
import { Html5Audio, Sequence } from 'remotion';
import { VoxVideo } from '../../../render/composition/VoxVideo';
import type { VoxVideoProps } from '../../../render/compositionProps';
import { VIDEO_FORMATS } from '@core/project/formats';
import { audioPlan } from '@core/project/audio';
import {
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
  poseAt,
  snapFrame,
  type Pose,
} from '@core/project/timelineEdit';
import { LIBRARY_ASSET_MIME, type LibraryAsset } from '@core/library';
import type { VoxMotionApi } from '../../../preload/api';
import type { AiError } from '@core/ai';
import './TimelineEditor.css';

function Preview(props: VoxVideoProps) {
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
}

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

const DRAWER_KINDS: Record<'visual' | 'audio' | 'text', LibraryAsset['kind'][]> = {
  visual: ['svg', 'image', 'map'],
  audio: ['music', 'sfx', 'ambience'],
  text: ['text-style'],
};

type Session = { history: EditHistory<Project>; saved: Project; stamp: string; base: string };
const sessions = new Map<string, Session>();

function mediaUrl(base: string, file: string) {
  return base + file.split('/').map(encodeURIComponent).join('/');
}

function formatTimecode(frame: number, fps: number) {
  const totalSec = Math.floor(frame / Math.max(1, fps));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const rem = Math.max(0, Math.round(frame % Math.max(1, fps)));
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(rem).padStart(2, '0')}`;
}

const commands = ['split', 'duplicate', 'delete', 'lock', 'hide', 'mute', 'replace'] as const;
type Command = (typeof commands)[number];
const PAPER_IDS = Object.keys(PAPER_MATERIALS);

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
  const [drawerTab, setDrawerTab] = useState<'visual' | 'audio' | 'text'>('visual');
  const [drawerQuery, setDrawerQuery] = useState('');
  const [drawerItems, setDrawerItems] = useState<LibraryAsset[]>([]);
  const [drawerThumbs, setDrawerThumbs] = useState<Record<number, string>>({});
  const [query, search] = useState('');
  const [results, setResults] = useState<LibraryAsset[]>([]);
  const [picker, setPicker] = useState<{ lane: string; replace?: string; start: number }>();
  const [error, setError] = useState<AiError | ''>('');
  const [exportedPath, setExportedPath] = useState('');
  const [exportError, setExportError] = useState('');
  const runTask = useRunTask();
  const [taskId, setTaskId] = useState<string>();
  const task = useTask(taskId);
  const busy = task?.status === 'running';
  const [live, setLive] = useState<Project>();
  const player = useRef<PlayerRef>(null);

  const history = session?.history;
  const project = live ?? history?.current;
  const cut = project?.timeline;
  const lane = cut?.tracks.find((l) => l.clips.some((c) => c.id === selected));
  const clip = lane?.clips.find((c) => c.id === selected);
  const dirty = !!session && session.history.current !== session.saved;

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

  useEffect(() => {
    let active = true;
    void api
      .librarySearch({
        text: drawerQuery,
        kinds: DRAWER_KINDS[drawerTab],
        review: 'approved',
        limit: 40,
      })
      .then(
        async (r) => {
          if (!active) return;
          setDrawerItems(r.items);
          if (drawerTab === 'visual') {
            for (const item of r.items) {
              if (!active) break;
              const thumb = await api.libraryThumbnail(item.id).catch(() => '');
              if (active && thumb) setDrawerThumbs((prev) => ({ ...prev, [item.id]: thumb }));
            }
          }
        },
        () => undefined,
      );
    return () => {
      active = false;
    };
  }, [api, drawerTab, drawerQuery]);

  const pickKind = cut?.tracks.find((l) => l.id === picker?.lane)?.kind;
  useEffect(() => {
    if (!pickKind) return;
    let active = true;
    void api
      .librarySearch({ text: query, kinds: types[pickKind], review: 'approved', limit: 80 })
      .then(
        (r) => active && setResults(r.items),
        () => active && setError('storage'),
      );
    return () => {
      active = false;
    };
  }, [api, pickKind, query]);

  function commit(fn: (d: Project) => void) {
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
    history.push(d);
    refresh((v) => v + 1);
  }

  function seek(n: number) {
    const f = Math.min((cut?.durationInFrames ?? 1) - 1, Math.max(0, Math.round(n)));
    setFrame(f);
    player.current?.seekTo(f);
  }

  function change(fn: (c: Clip, l: Track, d: Project) => void, allowLocked = false) {
    if (!lane || !clip || (clip.locked && !allowLocked)) return;
    commit((d) => {
      const l = d.timeline.tracks.find((l) => l.id === lane.id)!;
      fn(
        l.clips.find((c) => c.id === clip.id)!,
        l,
        d,
      );
    });
  }

  function action(a: Command) {
    if (!clip || !lane || !cut) return;
    if (a === 'replace') {
      setPicker({ lane: lane.id, replace: clip.id, start: clip.start });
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
    target: NonNullable<typeof picker>,
    asset?: Project['assets'][number],
    style?: TextStyle,
  ) {
    commit((d) => {
      const l = d.timeline.tracks.find((l) => l.id === target.lane)!;
      const c = target.replace
        ? l.clips.find((c) => c.id === target.replace)!
        : newClip(l.kind, target.start, 3 * d.timeline.fps);
      if (c.locked) return;
      if (!target.replace) l.clips.push(c);
      if (asset && !d.assets.some((a) => a.id === asset.id)) d.assets.push(asset);
      replaceContent(c, asset, style);
      select(c.id);
    });
    setPicker(undefined);
  }

  async function attach(
    target: NonNullable<typeof picker>,
    id: number,
    kind: LibraryAsset['kind'],
  ) {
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
      applyContent(target, asset, style);
    } catch {
      setError('storage');
    }
  }

  function insertFromDrawer(item: LibraryAsset) {
    if (!cut) return;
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
    void attach({ lane: targetTrack.id, start: frame }, item.id, item.kind);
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

  if (!project || !cut || !session)
    return <p role="status">{t(error ? 'ai.errors.invalid' : 'flow.timeline')}</p>;

  const size = VIDEO_FORMATS[project.settings.format];
  const duration = cut.durationInFrames;
  const fps = cut.fps;
  const visual = clip && (clip.track === 'visual' || clip.track === 'text');
  const isAudioClip = clip && ['voice', 'music', 'sfx', 'ambience'].includes(clip.track);
  const local = clip ? Math.max(0, Math.min(clip.duration - 1, frame - clip.start)) : 0;
  const pose = clip ? poseAt(clip, local) : undefined;
  const snapped = (n: number) =>
    Math.max(0, Math.round(snap ? snapFrame(Math.round(n), markers, 3) : n));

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

  const currentSceneClip = cut.tracks
    .find((tr) => tr.kind === 'scenes')
    ?.clips.find((c) => frame >= c.start && frame < c.start + c.duration);
  const currentPaper = String(currentSceneClip?.props.paper ?? project.settings.paper ?? 'cream');
  const currentSubtitleTrack = cut.tracks.find((tr) => tr.kind === 'subtitles');
  const currentSubClip = currentSubtitleTrack?.clips.find(
    (c) => frame >= c.start && frame < c.start + c.duration,
  );
  const currentSubStyle = String(
    (currentSubClip?.props.subtitles as { style?: string } | undefined)?.style ?? 'karaoke',
  );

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

  function trim(c: Clip, side: string, bound: number) {
    const from = side === 'left' ? Math.min(c.duration - 1, Math.max(0, bound - c.start)) : 0;
    const to = side === 'right' ? Math.max(1, bound - c.start) : c.duration;
    return sliceClip(c, from, to, fps);
  }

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
        else if (e.key.toLowerCase() === 's') action('split');
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') action('duplicate');
        else return;
        e.preventDefault();
      }}
    >
      {/* Top NLE Studio Header */}
      <header className="vm-tl-topbar">
        <div className="vm-tl-topbar__title">
          <h2>{project.meta.title || t('studio.title')}</h2>
          <span className="vm-tl-pill" data-testid="studio-format-pill">
            {project.settings.format} · {size.width}×{size.height}
          </span>
        </div>
        <div className="vm-tl-topbar__actions">
          <button
            data-testid="cut-undo"
            disabled={!history?.canUndo || busy}
            onClick={() => travel(false)}
          >
            {t('cut.undo')}
          </button>
          <button
            data-testid="cut-redo"
            disabled={!history?.canRedo || busy}
            onClick={() => travel(true)}
          >
            {t('cut.redo')}
          </button>
          <button type="button" aria-pressed={showGuides} onClick={() => setShowGuides((v) => !v)}>
            {t('studio.guides')}
          </button>
          <button
            type="button"
            data-testid="studio-checklist-btn"
            onClick={() => setShowChecklist(true)}
          >
            {t('studio.checklist')}
          </button>
          <button data-testid="cut-save" disabled={!dirty || busy} onClick={() => void save()}>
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
            <button className="vm-tl-btn-primary" disabled={dirty || busy} onClick={next}>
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
        {/* Left Pane: Media & Library Drawer */}
        <aside className="vm-tl-drawer" aria-label={t('studio.mediaDrawer')}>
          <div className="vm-tl-drawer__tabs">
            {(['visual', 'audio', 'text'] as const).map((tab) => (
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
          <input
            className="vm-tl-drawer__search"
            aria-label={t('cut.search')}
            placeholder={t('storyboard.pickerSearch')}
            value={drawerQuery}
            onChange={(e) => setDrawerQuery(e.target.value)}
          />
          <div className="vm-tl-drawer__grid">
            {drawerTab === 'text' &&
              TEXT_STYLES.filter((s) =>
                s.name.toLowerCase().includes(drawerQuery.toLowerCase()),
              ).map((style) => (
                <button
                  key={style.name}
                  type="button"
                  className="vm-tl-drawer__item"
                  onClick={() => {
                    const textLane = cut.tracks.find((tr) => tr.kind === 'text');
                    if (textLane)
                      applyContent({ lane: textLane.id, start: frame }, undefined, style);
                  }}
                >
                  <span className="vm-tl-drawer__text-preview">{style.name}</span>
                </button>
              ))}
            {drawerItems.map((item) => (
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
                {drawerThumbs[item.id] ? (
                  <img
                    src={`data:image/png;base64,${drawerThumbs[item.id]}`}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <span className="vm-tl-drawer__kind">{item.kind}</span>
                )}
                <span className="vm-tl-drawer__name">{item.name}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Center Pane: Stage Monitor + Transport */}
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
                inputProps={{ project, assetBaseUrl: session.base }}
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
                              const d = structuredClone(history!.current);
                              keyPose(
                                d.timeline.tracks
                                  .find((l) => l.id === lane!.id)!
                                  .clips.find((c) => c.id === clip.id)!,
                                local,
                                values,
                              );
                              setLive(d);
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
            <button aria-label={t('cut.prev')} onClick={() => seek(frame - 1)}>
              ◀
            </button>
            <button
              className="vm-tl-btn-play"
              aria-label={t('cut.play')}
              onClick={() => player.current?.toggle()}
            >
              ⏯
            </button>
            <button aria-label={t('cut.next')} onClick={() => seek(frame + 1)}>
              ▶
            </button>
            <output className="vm-tl-timecode">
              {frame} / {duration - 1} · {formatTimecode(frame, fps)}
            </output>
            <input
              className="vm-tl-scrubber"
              aria-label={t('cut.seek')}
              type="range"
              min={0}
              max={duration - 1}
              value={frame}
              onChange={(e) => seek(+e.target.value)}
            />
          </div>
        </div>

        {/* Right Pane: Properties Inspector */}
        <aside className="vm-tl-inspector" aria-label={t('studio.inspector')}>
          <h3>{t('studio.inspector')}</h3>
          {!clip ? (
            <p className="vm-tl-inspector__empty">{t('studio.noSelection')}</p>
          ) : (
            <div className="vm-tl-inspector__groups">
              <div className="vm-tl-group">
                <h4>{t('studio.timing')}</h4>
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
                          if (!Number.isSafeInteger(value) || value < (field === 'start' ? 0 : 1))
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
                      data-testid={'cut-' + a}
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
                  <label>
                    {t('cut.text')}
                    <input
                      key={clip.id}
                      disabled={clip.locked}
                      defaultValue={String(clip.props.text ?? '')}
                      onBlur={(e) => {
                        const value = e.target.value;
                        if (value !== clip.props.text)
                          change((c) => {
                            c.props.text = value;
                          });
                      }}
                    />
                  </label>
                </div>
              )}

              {visual && pose && (
                <div className="vm-tl-group">
                  <div className="vm-tl-group__head">
                    <h4>{t('studio.transform')}</h4>
                    <button
                      type="button"
                      disabled={clip.locked}
                      onClick={() => change((c) => keyPose(c, local, { x: 0.5, y: 0.5 }))}
                    >
                      {t('studio.resetCenter')}
                    </button>
                  </div>
                  <div className="vm-tl-fields-row">
                    {(Object.keys(pose) as (keyof Pose)[]).map((k) => (
                      <label key={k}>
                        {t(`cut.${k}`)}
                        <input
                          type="number"
                          step={k === 'rotation' ? 1 : 0.05}
                          value={Number(pose[k].toFixed(3))}
                          disabled={clip.locked}
                          onChange={(e) => {
                            const value = e.target.valueAsNumber;
                            if (Number.isFinite(value))
                              change((c) =>
                                keyPose(c, local, {
                                  [k]:
                                    k === 'opacity'
                                      ? Math.min(1, Math.max(0, value))
                                      : k === 'scale'
                                        ? Math.max(0.05, value)
                                        : value,
                                }),
                              );
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {clip.track === 'visual' && (
                <div className="vm-tl-group">
                  <h4>{t('studio.appearance')}</h4>
                  <label>
                    {t('studio.photoStyle')}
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
                    <span>{t('studio.cover')}</span>
                  </label>
                </div>
              )}

              {isAudioClip && (
                <div className="vm-tl-group">
                  <h4>{t('studio.volume')}</h4>
                  <div className="vm-tl-fields-row">
                    <label>
                      {t('studio.volume')}
                      <input
                        type="number"
                        min={0}
                        max={2}
                        step={0.05}
                        disabled={clip.locked}
                        value={Number(clip.props.volume ?? 1)}
                        onChange={(e) => {
                          const v = e.target.valueAsNumber;
                          if (Number.isFinite(v))
                            change((c) => {
                              c.props.volume = Math.max(0, Math.min(2, v));
                            });
                        }}
                      />
                    </label>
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

          {/* Scene Paper & Subtitle Style Controls (Always Accessible) */}
          <div className="vm-tl-group vm-tl-group--scene-style">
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
        </aside>
      </div>

      {/* Bottom Full-Width Multi-Track NLE Timeline */}
      <div className="vm-tl-dock">
        <div className="vm-tl-dock__bar">
          <label>
            {t('cut.zoom')}
            <input
              type="range"
              min={1}
              max={8}
              value={zoom}
              onChange={(e) => setZoom(+e.target.value)}
            />
          </label>
          <label className="vm-tl-check">
            <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
            <span>{t('cut.snap')}</span>
          </label>
          <button
            data-testid="cut-layer"
            onClick={() =>
              commit((d) => {
                const highest = Math.max(0, ...d.timeline.tracks.map((l) => l.depth));
                d.timeline.tracks.push(
                  TrackSchema.parse({
                    kind: 'visual',
                    depth: highest + 1,
                    id: crypto.randomUUID(),
                  }),
                );
                d.timeline = lanes(d.timeline);
              })
            }
          >
            {t('cut.layer')}
          </button>
        </div>

        <div className="vm-tl-scroll">
          <div style={{ width: zoom * 100 + '%' }}>
            <div className="vm-tl-row vm-tl-row--ruler">
              <header>{t('cut.time')}</header>
              <div
                className="vm-tl-ruler"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  seek(((e.clientX - r.left) / r.width) * duration);
                }}
              >
                {Array.from({ length: 10 }, (_, i) => {
                  const sec = Math.floor((duration * i) / (10 * fps));
                  return (
                    <span key={i}>
                      {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}
                    </span>
                  );
                })}
              </div>
            </div>
            {cut.tracks.map((l) => (
              <div className="vm-tl-row" data-kind={l.kind} data-lane={l.id} key={l.id}>
                <header
                  draggable={l.kind === 'visual'}
                  onDragStart={(e) => e.dataTransfer.setData('text/lane', l.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    const id = e.dataTransfer.getData('text/lane');
                    if (l.kind === 'visual' && id && id !== l.id)
                      commit((d) => {
                        const ordered = d.timeline.tracks.filter((a) => a.kind === 'visual');
                        const i = ordered.findIndex((a) => a.id === id);
                        if (i < 0) return;
                        const dest = ordered.findIndex((a) => a.id === l.id);
                        const [moved] = ordered.splice(i, 1);
                        ordered.splice(dest, 0, moved!);
                        ordered.forEach((a, idx) => (a.depth = idx));
                        d.timeline = lanes(d.timeline);
                      });
                  }}
                >
                  <span>
                    {t(`cut.${l.kind}`)} {l.kind === 'visual' ? l.depth : ''}
                  </span>
                  <button
                    aria-label={t('cut.add') + ' ' + t(`cut.${l.kind}`)}
                    onClick={() => {
                      search('');
                      setPicker({ lane: l.id, start: frame });
                    }}
                  >
                    +
                  </button>
                </header>
                <div
                  className="vm-tl-lane"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const r = e.currentTarget.getBoundingClientRect();
                    const n = ((e.clientX - r.left) / r.width) * duration;
                    const raw = e.dataTransfer.getData(LIBRARY_ASSET_MIME);
                    if (raw) {
                      try {
                        const a = JSON.parse(raw);
                        void attach({ lane: l.id, start: snapped(n) }, a.id, a.kind);
                      } catch {
                        setError('invalid');
                      }
                      return;
                    }
                    const id = e.dataTransfer.getData('text/clip');
                    const offset = Number(e.dataTransfer.getData('text/offset'));
                    if (id)
                      commit((d) => {
                        const src = d.timeline.tracks.find((a) => a.clips.some((c) => c.id === id));
                        const c = src?.clips.find((c) => c.id === id);
                        if (!c || !src || c.locked || src.kind !== l.kind) return;
                        c.start = snapped(n - offset);
                        if (src.id !== l.id) {
                          src.clips = src.clips.filter((x) => x.id !== id);
                          d.timeline.tracks.find((a) => a.id === l.id)!.clips.push(c);
                        }
                      });
                  }}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) {
                      const r = e.currentTarget.getBoundingClientRect();
                      seek(((e.clientX - r.left) / r.width) * duration);
                    }
                  }}
                >
                  <i style={{ left: (frame / duration) * 100 + '%' }} />
                  {l.clips.map((c) => {
                    const asset = project.assets.find((a) => a.id === c.assetRef);
                    return (
                      <button
                        key={c.id}
                        data-id={c.id}
                        data-start={c.start}
                        data-duration={c.duration}
                        data-kind={l.kind}
                        className="vm-tl-clip"
                        data-active={selected === c.id}
                        title={asset?.name || c.id}
                        style={{
                          left: (c.start / duration) * 100 + '%',
                          width: (c.duration / duration) * 100 + '%',
                          opacity: c.hidden ? 0.4 : 1,
                        }}
                        draggable={!c.locked}
                        onDragStart={(e) => {
                          select(c.id);
                          e.dataTransfer.setData('text/clip', c.id);
                          e.dataTransfer.setData(
                            'text/offset',
                            String(
                              ((e.clientX - e.currentTarget.getBoundingClientRect().left) /
                                e.currentTarget.parentElement!.clientWidth) *
                                duration,
                            ),
                          );
                        }}
                        onClick={() => {
                          select(c.id);
                          if (frame < c.start || frame >= c.start + c.duration) seek(c.start);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!c.locked) {
                            select(c.id);
                            setPicker({ lane: l.id, replace: c.id, start: c.start });
                          }
                        }}
                      >
                        {(['left', 'right'] as const).map((side) => (
                          <span
                            key={side}
                            className={'vm-tl-edge ' + side}
                            onPointerDown={(e) => {
                              if (c.locked) return;
                              select(c.id);
                              const w = e.currentTarget.parentElement!.parentElement!.clientWidth;
                              gesture(e, (dx, _dy, done) => {
                                if (done && dx)
                                  commit((d) => {
                                    const row = d.timeline.tracks.find((a) => a.id === l.id)!;
                                    row.clips[row.clips.findIndex((a) => a.id === c.id)] = trim(
                                      c,
                                      side,
                                      snapped(
                                        c.start +
                                          (side === 'right' ? c.duration : 0) +
                                          (dx / w) * duration,
                                      ),
                                    );
                                  });
                              });
                            }}
                          />
                        ))}
                        {[...new Set(c.keyframes.map((k) => k.frame))].map((f) => (
                          <b
                            key={f}
                            className="vm-tl-key"
                            style={{ left: (f / c.duration) * 100 + '%' }}
                          />
                        ))}
                        {asset && (asset.type === 'image' || asset.type === 'svg') && (
                          <img alt="" src={mediaUrl(session.base, asset.file)} />
                        )}
                        {asset?.type === 'audio' && (
                          <Wave src={mediaUrl(session.base, asset.file)} />
                        )}
                        <span>
                          {asset?.name ||
                            String(
                              c.props.text ??
                                (c.props.template as { title?: string })?.title ??
                                t(`cut.${l.kind}`),
                            )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Inline Non-Blocking Picker Panel for Replace / Add (allows drag-to-track!) */}
      {picker && (
        <aside
          className="vm-tl-picker"
          role="region"
          aria-label={t(picker.replace ? 'cut.replace' : 'cut.add')}
        >
          <div className="vm-tl-picker__head">
            <strong>{t(picker.replace ? 'cut.replace' : 'cut.add')}</strong>
            <button type="button" onClick={() => setPicker(undefined)}>
              {t('common.close')}
            </button>
          </div>
          <input
            aria-label={t('cut.search')}
            placeholder={t('storyboard.pickerSearch')}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className="vm-tl-results">
            {pickKind === 'text' &&
              TEXT_STYLES.filter((style) =>
                style.name.toLowerCase().includes(query.toLowerCase()),
              ).map((style) => (
                <button key={style.name} onClick={() => applyContent(picker, undefined, style)}>
                  {style.name}
                </button>
              ))}
            {results.map((a) => (
              <button
                key={a.id}
                draggable
                onDragStart={(e) =>
                  e.dataTransfer.setData(
                    LIBRARY_ASSET_MIME,
                    JSON.stringify({ id: a.id, kind: a.kind }),
                  )
                }
                disabled={busy}
                onClick={() => void attach(picker, a.id, a.kind)}
              >
                {a.name}
              </button>
            ))}
          </div>
          {!results.length && pickKind !== 'text' && <p>{t('cut.empty')}</p>}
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

const waves = new Map<string, Promise<string>>();
function Wave({ src }: { src: string }) {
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
}
