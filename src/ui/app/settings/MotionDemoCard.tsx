import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { evaluateMotion, motionParam, MOTION_GROUPS, MOTIONS, type MotionName } from '@core/motion';
import { motionStyle, paperTransitionStyle } from '@render/composition/motionStyle';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Slider } from '../../components/Slider';
import './MotionDemoCard.css';

const names = Object.keys(MOTIONS) as MotionName[];
const WIDTH = 140;
const HEIGHT = 90;

function MotionSample({ name, progress }: { name: MotionName; progress: number }) {
  const group = MOTIONS[name].group;
  const frames = motionParam(name, 'frames', 0, undefined);
  const frame = (frames * progress) / 100;
  const duration = frames + 1;
  const motion = evaluateMotion(name, frame, {}, { duration });
  const transition = group === 'transition';
  const camera = group === 'camera';
  const scenery = (
    <>
      <path fill="#a8b8a1" d="M0 75 32 45 63 67 105 30 140 58v32H0Z" />
      <path fill="#748367" d="M0 83 44 68 79 85 118 58 140 65v25H0Z" />
    </>
  );
  return (
    <div className="vm-motion-sample" aria-hidden="true">
      {camera || transition ? (
        <svg
          viewBox="0 0 140 90"
          className="vm-motion-sample__fill"
          style={camera && name !== 'parallax' ? motionStyle(motion, WIDTH, HEIGHT) : undefined}
        >
          <path fill="#e7dabb" d="M0 0h140v90H0Z" />
          <circle cx="105" cy="23" r="12" fill="#e5a634" />
          {scenery}
        </svg>
      ) : null}
      {(!camera && !transition) || name === 'parallax' ? (
        <div className="vm-motion-sample__fill" style={motionStyle(motion, WIDTH, HEIGHT)}>
          {group === 'number' ? (
            <span className="vm-motion-sample__number">{Math.round(motion.value ?? 0)}</span>
          ) : group === 'chart' ? (
            <svg viewBox="0 0 140 90" className="vm-motion-sample__fill">
              <g transform={`translate(0 73) scale(1 ${motion.chart}) translate(0 -73)`}>
                <rect x="34" y="52" width="19" height="21" rx="2" fill="#b46c52" />
                <rect x="61" y="40" width="19" height="33" rx="2" fill="#879475" />
                <rect x="88" y="20" width="19" height="53" rx="2" fill="#e5a634" />
              </g>
              <path d="M26 73h88" stroke="#6b5c45" />
            </svg>
          ) : (
            <svg viewBox="0 0 140 90" className="vm-motion-sample__fill">
              <path
                fill="#fff9e8"
                d="M70 14 81 34 102 39 87 55 89 76 70 67 50 76 53 54 38 39 59 34Z"
              />
              <path
                fill="#c67851"
                d="M70 19 78 37 96 41 83 53 86 70 70 62 54 70 57 53 44 41 62 37Z"
              />
              <circle cx="70" cy="48" r="9" fill="#efae67" />
            </svg>
          )}
        </div>
      ) : null}
      {transition && (
        <div
          className="vm-motion-sample__paper vm-motion-sample__fill"
          style={paperTransitionStyle(name, motion, WIDTH, HEIGHT)}
        />
      )}
    </div>
  );
}

export function MotionDemoCard() {
  const { t } = useTranslation();
  const [group, setGroup] = useState<(typeof MOTION_GROUPS)[number] | ''>('');
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    let request = 0;
    const animate = (now: number) => {
      const next = Math.min(100, ((now - start) / 2400) * 100);
      setProgress(Math.floor(next));
      if (next < 100) request = requestAnimationFrame(animate);
      else setPlaying(false);
    };
    request = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(request);
  }, [playing]);

  return (
    <Card className="vm-settings__card">
      <h2 className="vm-settings__title">{t('settingsPage.motion.title')}</h2>
      <label className="vm-field">
        <span className="vm-field__label">{t('settingsPage.motion.group')}</span>
        <select
          className="vm-input"
          value={group}
          onChange={(event) =>
            setGroup(MOTION_GROUPS.find((item) => item === event.target.value) ?? '')
          }
        >
          <option value="">{t('settingsPage.motion.all')}</option>
          {MOTION_GROUPS.map((item) => (
            <option key={item} value={item}>
              {t(`settingsPage.motion.groups.${item}`)}
            </option>
          ))}
        </select>
      </label>
      <Slider
        label={t('settingsPage.motion.frame')}
        value={progress}
        onChange={(value) => {
          setPlaying(false);
          setProgress(value);
        }}
        formatValue={(value) => `${value}%`}
      />
      <div className="vm-settings__actions">
        <Button
          onClick={() => {
            if (!playing) setProgress(0);
            setPlaying(!playing);
          }}
        >
          {t(playing ? 'settingsPage.motion.pause' : 'settingsPage.motion.play')}
        </Button>
      </div>
      <ul className="vm-motion-demo" data-testid="motion-demo-grid">
        {names
          .filter((name) => !group || group === MOTIONS[name].group)
          .map((name) => (
            <li key={name}>
              <MotionSample name={name} progress={progress} />
              <span>{t(`settingsPage.motion.${name}`)}</span>
            </li>
          ))}
      </ul>
    </Card>
  );
}
