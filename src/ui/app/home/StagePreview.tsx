import { useTranslation } from 'react-i18next';
import { PaperScene } from '../../art/PaperScene';
import './StagePreview.css';

/** Deterministic waveform heights (0–1) so the picture never changes between runs. */
function waveform(count: number, seed: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const v = Math.abs(Math.sin(i * 0.55 + seed) * 0.6 + Math.sin(i * 1.7 + seed * 2) * 0.4);
    return 0.18 + v * 0.82;
  });
}

const SCENE_CLIPS = [
  { start: 0, width: 22, tone: 'a' },
  { start: 22.5, width: 30, tone: 'b' },
  { start: 53, width: 18, tone: 'c' },
  { start: 71.5, width: 28.5, tone: 'd' },
] as const;

const VOICE_CLIPS = [
  { start: 2, width: 36, seed: 1 },
  { start: 41, width: 27, seed: 4 },
  { start: 71, width: 25, seed: 7 },
] as const;

const RULER = ['0:00', '0:05', '0:10', '0:15', '0:20'];

function Wave({ seed, bars }: { seed: number; bars: number }) {
  return (
    <span className="vm-stage__wave">
      {waveform(bars, seed).map((h, i) => (
        <span key={i} style={{ height: `${Math.round(h * 100)}%` }} />
      ))}
    </span>
  );
}

/** Decorative "editor" picture on the home page: a monitor and a timeline with a moving playhead. */
export function StagePreview() {
  const { t } = useTranslation();
  return (
    <figure className="vm-stage" aria-label={t('home.preview.label')} role="img">
      <div className="vm-stage__monitor">
        <PaperScene />
        <span className="vm-stage__safe" aria-hidden="true" />
        <span className="vm-stage__rec vm-mono">
          <span className="vm-stage__rec-dot" />
          00:00:12:04
        </span>
        <span className="vm-stage__ratio vm-mono">16:9</span>
      </div>

      <div className="vm-stage__timeline">
        <div className="vm-stage__ruler vm-mono" aria-hidden="true">
          {RULER.map((mark) => (
            <span key={mark}>{mark}</span>
          ))}
        </div>
        <div className="vm-stage__tracks">
          <div className="vm-stage__track">
            <span className="vm-stage__track-label">{t('home.preview.tracks.scenes')}</span>
            <span className="vm-stage__lane">
              {SCENE_CLIPS.map((clip) => (
                <span
                  key={clip.start}
                  className={`vm-stage__clip vm-stage__clip--${clip.tone}`}
                  style={{ left: `${clip.start}%`, width: `${clip.width}%` }}
                />
              ))}
            </span>
          </div>
          <div className="vm-stage__track">
            <span className="vm-stage__track-label">{t('home.preview.tracks.voice')}</span>
            <span className="vm-stage__lane">
              {VOICE_CLIPS.map((clip) => (
                <span
                  key={clip.start}
                  className="vm-stage__clip vm-stage__clip--voice"
                  style={{ left: `${clip.start}%`, width: `${clip.width}%` }}
                >
                  <Wave seed={clip.seed} bars={Math.round(clip.width * 1.1)} />
                </span>
              ))}
            </span>
          </div>
          <div className="vm-stage__track">
            <span className="vm-stage__track-label">{t('home.preview.tracks.music')}</span>
            <span className="vm-stage__lane">
              <span
                className="vm-stage__clip vm-stage__clip--music"
                style={{ left: '0%', width: '100%' }}
              >
                <Wave seed={2.5} bars={96} />
              </span>
            </span>
          </div>
          <span className="vm-stage__playhead" aria-hidden="true" />
        </div>
      </div>
    </figure>
  );
}
