import { applyQaFix, type QaIssue } from '@core/project/qa';
import { MOTIONS, motionName } from '@core/motion';
import { TEXT_STYLES, BUILTIN_FONTS, type TextStyle } from '@core/textStyles';
import { subtitleSchema, SUBTITLE_STYLES } from '@core/project/subtitles';
import { PAPER_MATERIALS } from '@core/paper';
import { useRunTask, useTask } from '../../feedback/TaskContext';
import { TaskProgress } from '../../feedback/TaskProgress';
import { text } from '../../feedback/types';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Player, type PlayerRef } from '@remotion/player';
import { Html5Audio, Sequence } from 'remotion';
import { VoxVideo } from '../../../render/composition/VoxVideo';
import type { VoxVideoProps } from '../../../render/compositionProps';
import { VIDEO_FORMATS, VIDEO_FORMAT_IDS } from '@core/project/formats';
import { audioPlan } from '@core/project/audio';
import {
  ProjectSettingsSchema,
  TimelineSchema,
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
type Session = { history: EditHistory<Project>; saved: Project; stamp: string; base: string };
const sessions = new Map<string, Session>();
function mediaUrl(base: string, file: string) {
  return base + file.split('/').map(encodeURIComponent).join('/');
}
const commands = ['split', 'duplicate', 'delete', 'lock', 'hide', 'mute', 'replace'] as const;
type Command = (typeof commands)[number];
export function TimelineEditor({
  api,
  file,
  onDirty,
  next,
  onSave,
  qaTarget,
}: {
  api: VoxMotionApi;
  file: string;
  onDirty: (dirty: boolean) => void;
  next: () => void;
  onSave: () => void;
  qaTarget?: { issue: QaIssue; fix: boolean };
}) {
  const { t } = useTranslation();
  const [session, setSession] = useState<Session>();
  const [, refresh] = useState(0);
  const [styleName, setStyleName] = useState('');
  const [presets, setPresets] = useState<
    Record<
      string,
      Pick<
        Project['settings'],
        | 'paper'
        | 'paperIntensity'
        | 'paperEdge'
        | 'paperShadow'
        | 'paperJitter'
        | 'palette'
        | 'ducking'
      >
    >
  >(() => {
    try {
      return JSON.parse(localStorage.getItem('timeline-style-presets') ?? '{}');
    } catch {
      return {};
    }
  });
  const [selected, select] = useState(qaTarget?.issue.clipId ?? '');
  const [frame, setFrame] = useState(qaTarget?.issue.frame ?? 0),
    [zoom, setZoom] = useState(1),
    [snap, setSnap] = useState(true);
  const [query, search] = useState(''),
    [results, setResults] = useState<LibraryAsset[]>([]);
  const [picker, setPicker] = useState<{ lane: string; replace?: string; start: number }>();
  const [error, setError] = useState<AiError | ''>('');
  const runTask = useRunTask();
  const [taskId, setTaskId] = useState<string>();
  const task = useTask(taskId);
  const busy = task?.status === 'running';
  const [live, setLive] = useState<Project>();
  const player = useRef<PlayerRef>(null);
  const history = session?.history,
    project = live ?? history?.current,
    cut = project?.timeline;
  const lane = cut?.tracks.find((l) => l.clips.some((c) => c.id === selected)),
    clip = lane?.clips.find((c) => c.id === selected);
  const journalKey = 'flow-cut:' + file;
  function journal(value: Project, stamp: string) {
    void api
      .scriptEdit(file, {
        action: 'cutCheckpoint',
        updatedAt: stamp,
        timeline: value.timeline,
        settings: value.settings,
      })
      .catch(() => {});
    try {
      localStorage.setItem(
        journalKey,
        JSON.stringify({ stamp, timeline: value.timeline, settings: value.settings }),
      );
    } catch {
      setError('storage');
    }
  }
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
        const { document, base, draft: checkpoint } = r.data;
        let s = sessions.get(file);
        if (!s || s.stamp !== document.meta.updatedAt) {
          document.timeline = lanes(document.timeline);
          s = {
            saved: document,
            history: new EditHistory(document),
            stamp: document.meta.updatedAt,
            base,
          };
          if (checkpoint) s.history.push(checkpoint);
          try {
            const draft = JSON.parse(localStorage.getItem(journalKey) ?? 'null');
            if (!checkpoint && draft?.stamp === s.stamp) {
              const timeline = TimelineSchema.parse(draft.timeline);
              const settings = ProjectSettingsSchema.parse(draft.settings);
              const restored = { ...document, timeline, settings };
              if (!timelineProblems(restored).length) s.history.push(restored);
            }
          } catch {
            /* The saved project remains readable if the draft was invalid. */
          }
          sessions.set(file, s);
        }
        if (qaTarget?.fix) {
          const draft = structuredClone(s.history.current);
          applyQaFix(draft, qaTarget.issue);
          if (!timelineProblems(draft).length) {
            s.history.push(draft);
            void api
              .scriptEdit(file, {
                action: 'cutCheckpoint',
                updatedAt: s.stamp,
                timeline: draft.timeline,
                settings: draft.settings,
              })
              .catch(() => {});
          }
        }
        s.base = base;
        setSession(s);
      })
      .catch(() => current && setError('storage'));
    return () => {
      current = false;
    };
  }, [api, file, journalKey, qaTarget]);
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const update = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    p.addEventListener('frameupdate', update);
    return () => p.removeEventListener('frameupdate', update);
  }, [session]);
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
    if (session) journal(d, session.stamp);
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
      const next = { ...session, stamp: updatedAt };
      sessions.set(file, next);
      setSession(next);
      applyContent(target, asset, style);
      journal(session.history.current, updatedAt);
    } catch {
      setError('storage');
    }
  }
  async function save() {
    if (!session || busy) return;
    const snapshot = session.history.current;

    try {
      const op = runTask({
        title: text('cut.save'),
        category: 'system',
        run: () =>
          api.scriptEdit(file, {
            action: 'cutSave',
            updatedAt: session.stamp,
            revision: snapshot.script.history?.at(-1)?.id,
            timeline: snapshot.timeline,
            settings: snapshot.settings,
            format: snapshot.settings.format,
          }),
      });
      setTaskId(op.id);
      const r = await op.result;
      if (!r.ok || r.data.kind !== 'cut') {
        setError(r.ok ? 'invalid' : r.error);
        return;
      }
      const next = {
        ...session,
        saved: snapshot,
        stamp: r.data.document.meta.updatedAt,
      };
      if (session.history.current === snapshot) localStorage.removeItem(journalKey);
      else journal(session.history.current, next.stamp);
      sessions.set(file, next);
      setSession(next);
      setError('');
      onSave();
      refresh((v) => v + 1);
    } catch {
      setError('storage');
    }
  }
  function travel(redo: boolean) {
    if (!history) return;
    if (redo) history.redo();
    else history.undo();
    if (session) journal(history.current, session.stamp);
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
          const period = 60 / audio.bpm,
            offset =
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
  const size = VIDEO_FORMATS[project.settings.format],
    duration = cut.durationInFrames,
    fps = cut.fps;
  const paperClip = clip?.track === 'scenes' || clip?.track === 'visual' ? clip : undefined;
  const visual = clip && (clip.track === 'visual' || clip.track === 'text');
  const local = clip ? Math.max(0, Math.min(clip.duration - 1, frame - clip.start)) : 0;
  const pose = clip ? poseAt(clip, local) : undefined;
  const snapped = (n: number) =>
    Math.max(0, Math.round(snap ? snapFrame(Math.round(n), markers, 3) : n));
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
    const node = e.currentTarget,
      x = e.clientX,
      y = e.clientY;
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
      className="vm-tl"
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
      <div className="vm-tl-bar">
        <h2>{t('flow.timeline')}</h2>
        <select
          aria-label={t('flow.format')}
          value={project.settings.format}
          onChange={(e) =>
            commit((d) => {
              d.settings.format = e.target.value as keyof typeof VIDEO_FORMATS;
            })
          }
        >
          {VIDEO_FORMAT_IDS.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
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
        <button data-testid="cut-save" disabled={!dirty || busy} onClick={() => void save()}>
          {t('cut.save')}
        </button>
        <button disabled={dirty || busy} onClick={next}>
          {t('flow.next')}
        </button>
      </div>
      {task?.visible && busy && <TaskProgress task={task} compact />}
      {error && (
        <p role="alert">{error === 'invalid' ? t('cut.invalid') : t(`ai.errors.${error}`)}</p>
      )}
      <div className="vm-tl-preview-layout">
        <aside className="vm-tl-inspector">
          <h3>{t('cut.inspector')}</h3>
          <label>
            {t('cut.styleName')}
            <input
              maxLength={60}
              value={styleName}
              onChange={(e) => setStyleName(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={!styleName.trim()}
            onClick={() => {
              const {
                paper,
                paperIntensity,
                paperEdge,
                paperShadow,
                paperJitter,
                palette,
                ducking,
              } = project.settings;
              const next = {
                ...presets,
                [styleName.trim()]: {
                  paper,
                  paperIntensity,
                  paperEdge,
                  paperShadow,
                  paperJitter,
                  palette,
                  ducking,
                },
              };
              localStorage.setItem('timeline-style-presets', JSON.stringify(next));
              setPresets(next);
              setStyleName('');
            }}
          >
            {t('cut.saveStyle')}
          </button>
          {Object.entries(presets).map(([name, preset]) => (
            <button
              key={name}
              type="button"
              onClick={() =>
                commit((d) => {
                  Object.assign(d.settings, preset);
                })
              }
            >
              <span
                aria-hidden
                className="vm-tl-paper-sample"
                style={{
                  background: PAPER_MATERIALS[preset.paper as keyof typeof PAPER_MATERIALS]?.color,
                }}
              />
              {name}
            </button>
          ))}

          <fieldset>
            <legend>{t('cut.paper')}</legend>
            {Object.entries(PAPER_MATERIALS).map(([name, material]) => (
              <button
                type="button"
                key={name}
                aria-pressed={(paperClip?.props.paper ?? project.settings.paper) === name}
                onClick={() => {
                  if (paperClip)
                    change((c) => {
                      c.props.paper = name;
                    });
                  else
                    commit((d) => {
                      d.settings.paper = name;
                    });
                }}
              >
                <span
                  aria-hidden
                  className="vm-tl-paper-sample"
                  style={{ background: material.color }}
                />
                {name}
              </button>
            ))}
          </fieldset>
          <label>
            {t('cut.paperIntensity')}
            <input
              type="range"
              min={0}
              max={100}
              value={project.settings.paperIntensity}
              onChange={(e) =>
                commit((d) => {
                  d.settings.paperIntensity = e.target.valueAsNumber;
                })
              }
            />
          </label>
          {typeof paperClip?.props.paper === 'string' && (
            <button
              type="button"
              onClick={() =>
                commit((d) => {
                  d.settings.paper = String(paperClip.props.paper);
                  for (const track of d.timeline.tracks)
                    if (track.kind === 'scenes' || track.kind === 'visual')
                      for (const scene of track.clips) if (!scene.locked) delete scene.props.paper;
                })
              }
            >
              {t('cut.applyVideo')}
            </button>
          )}
          {clip && ['scenes', 'visual', 'text'].includes(clip.track) && (
            <>
              {(clip.track === 'scenes'
                ? (['enter', 'exit', 'transition'] as const)
                : (['enter', 'exit', 'breathing'] as const)
              ).map((group) => {
                const names = Object.keys(MOTIONS)
                  .map(motionName)
                  .filter((name) => name && MOTIONS[name].group === group);
                return (
                  <fieldset key={group}>
                    <legend>{t(`cut.${group}`)}</legend>
                    {names.map(
                      (name) =>
                        name && (
                          <button
                            key={name}
                            type="button"
                            disabled={clip.locked}
                            aria-pressed={clip.effects.some((effect) => effect.name === name)}
                            onClick={() =>
                              change((c) => {
                                const selected = c.effects.some((effect) => effect.name === name);
                                c.effects = c.effects.filter((effect) => {
                                  const known = motionName(effect.name);
                                  return !known || MOTIONS[known].group !== group;
                                });
                                if (!selected) c.effects.push({ name, params: {} });
                              })
                            }
                          >
                            {name}
                          </button>
                        ),
                    )}
                  </fieldset>
                );
              })}
            </>
          )}
          {clip?.track === 'text' && (
            <fieldset>
              <legend>{t('cut.text')}</legend>
              {TEXT_STYLES.map((style) => (
                <button
                  key={style.name}
                  type="button"
                  disabled={clip.locked}
                  style={{ color: style.ink, background: style.paper }}
                  onClick={() =>
                    change((c) => {
                      c.assetRef = null;
                      c.props.textStyle = style;
                    })
                  }
                >
                  {style.name}
                </button>
              ))}
              {BUILTIN_FONTS.map((font) => (
                <button
                  key={font}
                  type="button"
                  disabled={clip.locked}
                  onClick={() =>
                    change((c) => {
                      c.assetRef = null;
                      c.props.textStyle = {
                        ...TEXT_STYLES[0],
                        ...(c.props.textStyle as object),
                        font,
                      };
                    })
                  }
                >
                  {font}
                </button>
              ))}
            </fieldset>
          )}
          {clip?.track === 'subtitles' && (
            <fieldset>
              <legend>{t('cut.subtitles')}</legend>
              {SUBTITLE_STYLES.map((style) => (
                <button
                  key={style}
                  type="button"
                  disabled={clip.locked}
                  onClick={() =>
                    change((c) => {
                      const subtitle = subtitleSchema.safeParse(c.props.subtitles);
                      if (subtitle.success) c.props.subtitles = { ...subtitle.data, style };
                    })
                  }
                >
                  {style}
                </button>
              ))}
            </fieldset>
          )}
          <button
            type="button"
            onClick={() =>
              commit((d) => {
                const papers = Object.keys(PAPER_MATERIALS);
                const transitions = Object.keys(MOTIONS)
                  .map(motionName)
                  .filter((name) => name && MOTIONS[name].group === 'transition');
                d.settings.paper = papers[Math.floor(Math.random() * papers.length)]!;
                for (const track of d.timeline.tracks)
                  if (track.kind === 'scenes')
                    for (const c of track.clips)
                      if (!c.locked) {
                        delete c.props.paper;
                        c.effects = c.effects.filter((effect) => {
                          const name = motionName(effect.name);
                          return !name || MOTIONS[name].group !== 'transition';
                        });
                        const name = transitions[Math.floor(Math.random() * transitions.length)];
                        if (name) c.effects.push({ name, params: {} });
                      }
              })
            }
          >
            {t('cut.shuffle')}
          </button>
          {(['paperEdge', 'paperShadow', 'paperJitter'] as const).map((key) => (
            <label key={key}>
              {t(`cut.${key}`)}
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={project.settings[key] ?? 1}
                onChange={(e) =>
                  commit((d) => {
                    d.settings[key] = e.target.valueAsNumber;
                  })
                }
              />
            </label>
          ))}
          <label>
            {t('cut.palette')}
            <input
              type="color"
              value={project.settings.palette[0] ?? '#a54e37'}
              onChange={(e) =>
                commit((d) => {
                  d.settings.palette = [e.target.value, ...d.settings.palette.slice(1)];
                })
              }
            />
          </label>
          <label>
            {t('cut.ducking')}
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={project.settings.ducking ?? 0.72}
              onChange={(e) =>
                commit((d) => {
                  d.settings.ducking = e.target.valueAsNumber;
                })
              }
            />
          </label>
          {lane && ['voice', 'music', 'sfx', 'ambience'].includes(lane.kind) && (
            <label>
              {t('cut.volume')}
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={lane.volume}
                onChange={(e) =>
                  commit((d) => {
                    d.timeline.tracks.find((track) => track.id === lane.id)!.volume =
                      e.target.valueAsNumber;
                  })
                }
              />
            </label>
          )}
        </aside>
        <div className="vm-tl-stage" style={{ aspectRatio: size.width / size.height }}>
          <Player
            initialFrame={Math.min(duration - 1, qaTarget?.issue.frame ?? 0)}
            ref={player}
            component={Preview}
            inputProps={{ project, assetBaseUrl: session.base }}
            compositionWidth={size.width}
            compositionHeight={size.height}
            durationInFrames={duration}
            fps={fps}
            style={{ width: '100%', height: '100%' }}
          />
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
                      const rect = e.currentTarget.closest('.vm-tl-stage')!.getBoundingClientRect();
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
      <div className="vm-tl-bar">
        <button aria-label={t('cut.play')} onClick={() => player.current?.toggle()}>
          ⏯
        </button>
        <button aria-label={t('cut.prev')} onClick={() => seek(frame - 1)}>
          ◀
        </button>
        <button aria-label={t('cut.next')} onClick={() => seek(frame + 1)}>
          ▶
        </button>
        <output>
          {frame} / {duration - 1}
        </output>
        <input
          aria-label={t('cut.seek')}
          type="range"
          min={0}
          max={duration - 1}
          value={frame}
          onChange={(e) => seek(+e.target.value)}
        />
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
        <label>
          <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
          {t('cut.snap')}
        </label>
        <button
          data-testid="cut-layer"
          onClick={() =>
            commit((d) => {
              const highest = Math.max(0, ...d.timeline.tracks.map((l) => l.depth));
              d.timeline.tracks.push(
                TrackSchema.parse({ kind: 'visual', depth: highest + 1, id: crypto.randomUUID() }),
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
          <div className="vm-tl-row">
            <header>{t('cut.time')}</header>
            <div className="vm-tl-ruler">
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
                      ordered.forEach((a, i) => (a.depth = i));
                      d.timeline = lanes(d.timeline);
                    });
                }}
              >
                {t(`cut.${l.kind}`)} {l.kind === 'visual' ? l.depth : ''}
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
                  const r = e.currentTarget.getBoundingClientRect(),
                    n = ((e.clientX - r.left) / r.width) * duration;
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
                      {asset?.type === 'audio' && <Wave src={mediaUrl(session.base, asset.file)} />}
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
      {clip && (
        <div className="vm-tl-bar">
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
                  if (!Number.isSafeInteger(value) || value < (field === 'start' ? 0 : 1)) return;
                  change((c) => {
                    if (field === 'start') c.start = value;
                    else Object.assign(c, sliceClip(c, 0, value, fps));
                  });
                }}
              />
            </label>
          ))}
          {commands.map((a) => (
            <button
              key={a}
              data-testid={'cut-' + a}
              disabled={
                busy ||
                (clip.locked && a !== 'lock') ||
                (a === 'split' && (frame <= clip.start || frame >= clip.start + clip.duration))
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
          {clip.track === 'text' && (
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
          )}
          {visual &&
            pose &&
            (Object.keys(pose) as (keyof Pose)[]).map((k) => (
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
      )}
      {picker && (
        <aside role="region" aria-label={t(picker.replace ? 'cut.replace' : 'cut.add')}>
          <button onClick={() => setPicker(undefined)}>{t('common.close')}</button>
          <input
            aria-label={t('cut.search')}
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
            const start = Math.floor((i * samples.length) / 64),
              end = Math.floor(((i + 1) * samples.length) / 64);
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
