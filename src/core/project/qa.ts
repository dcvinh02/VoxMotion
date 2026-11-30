import type { Project } from './schema';

export const QA_LEVELS = ['block', 'fix', 'tip'] as const;
export type QaLevel = (typeof QA_LEVELS)[number];
export type QaCode =
  | 'textOverflow'
  | 'textClipped'
  | 'textOverlap'
  | 'safeArea'
  | 'brokenImage'
  | 'missingAsset'
  | 'unreviewedAsset'
  | 'fontGlyphs'
  | 'shortScene'
  | 'longScene'
  | 'silence'
  | 'musicCut'
  | 'loudness'
  | 'unsupportedClaims'
  | 'spelling'
  | 'license';
export type QaFix = 'centerText' | 'fallbackFont' | 'fadeMusic' | 'spelling';
export type QaIssue = {
  code: QaCode;
  level: QaLevel;
  frame: number;
  clipId?: string;
  sceneId?: string;
  detail?: string;
  fix?: QaFix;
};

const typos = {
  vi: {
    'sữa chữa': 'sửa chữa',
    'xữ lý': 'xử lý',
    'chuyễn động': 'chuyển động',
    'nghành nghề': 'ngành nghề',
  },
  en: {
    teh: 'the',
    recieve: 'receive',
    seperate: 'separate',
    accomodate: 'accommodate',
    definately: 'definitely',
  },
};
export function correctQaSpelling(value: string, language: Project['meta']['language']) {
  return Object.entries(typos[language]).reduce(
    (text, [wrong, right]) =>
      text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${wrong}(?![\\p{L}\\p{N}])`, 'giu'), (match) =>
        match === match.toUpperCase()
          ? right.toUpperCase()
          : match[0] === match[0]?.toUpperCase()
            ? right[0]!.toUpperCase() + right.slice(1)
            : right,
      ),
    value,
  );
}

export function applyQaFix(project: Project, issue: QaIssue) {
  const clip = project.timeline.tracks
    .flatMap((track) => track.clips)
    .find(({ id }) => id === issue.clipId);
  if (!clip || clip.locked || !issue.fix) return;
  switch (issue.fix) {
    case 'centerText':
      clip.transform = { ...clip.transform, x: 0.5, y: 0.5, rotation: 0, scale: 1 };
      clip.keyframes = clip.keyframes.filter(
        ({ param }) => !['x', 'y', 'rotation', 'scale'].includes(param),
      );
      break;
    case 'fallbackFont':
      clip.assetRef = null;
      if (
        clip.track === 'subtitles' &&
        clip.props.subtitles &&
        typeof clip.props.subtitles === 'object'
      )
        clip.props.subtitles = { ...clip.props.subtitles, font: 'be-vietnam-pro' };
      else if (clip.props.textStyle && typeof clip.props.textStyle === 'object')
        clip.props.textStyle = { ...clip.props.textStyle, font: 'be-vietnam-pro' };
      break;
    case 'fadeMusic':
      clip.props.fadeOut = 0.2;
      break;
    case 'spelling':
      for (const field of ['text', 'subtitle'])
        if (typeof clip.props[field] === 'string')
          clip.props[field] = correctQaSpelling(clip.props[field], project.meta.language);
      break;
  }
}
