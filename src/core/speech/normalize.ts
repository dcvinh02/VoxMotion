import { z } from 'zod';
import { pronunciationKey, type PronunciationDictionary } from './pronunciation';

export const speechSpan = z.object({
  originalStart: z.number().int().nonnegative(),
  originalEnd: z.number().int().nonnegative(),
  spokenStart: z.number().int().nonnegative(),
  spokenEnd: z.number().int().nonnegative(),
  changed: z.boolean(),
});
export type SpeechSpan = z.infer<typeof speechSpan>;
export type NormalizedSpeech = { original: string; spoken: string; spans: SpeechSpan[] };

const viDigits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const enDigits = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const teens = [
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
type Locale = 'vi' | 'en';
type Context = {
  locale: Locale;
  digits: string[];
  number: (raw: string) => string;
  integer: (raw: string) => string;
};

function group(value: number, locale: Locale, fill: boolean) {
  const hundred = Math.floor(value / 100);
  const ten = Math.floor((value % 100) / 10);
  const one = value % 10;
  if (locale === 'en') {
    const rest =
      ten === 1 ? teens[one] : [tens[ten], one ? enDigits[one] : ''].filter(Boolean).join(' ');
    return [hundred ? enDigits[hundred] + ' hundred' : '', rest].filter(Boolean).join(' ');
  }
  return [
    hundred || fill ? viDigits[hundred] + ' trăm' : '',
    ten > 1 ? viDigits[ten] + ' mươi' : ten === 1 ? 'mười' : (hundred || fill) && one ? 'lẻ' : '',
    one ? (one === 1 && ten > 1 ? 'mốt' : one === 5 && ten ? 'lăm' : viDigits[one]) : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function makeContext(locale: Locale): Context {
  const digits = locale === 'vi' ? viDigits : enDigits;
  const scales =
    locale === 'vi'
      ? ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ', 'tỷ tỷ']
      : ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion'];
  const integer = (raw: string) => {
    const value = raw.replace(/^0+(?=\d)/, '');
    if (value === '0') return digits[0]!;
    if (value.length > 21) return [...value].map((d) => digits[Number(d)]).join(' ');
    const parts = value.match(/\d{1,3}(?=(?:\d{3})*$)/g) ?? [];
    return parts
      .flatMap((part, index) => {
        const n = Number(part);
        return n
          ? [group(n, locale, index > 0 && n < 100), scales[parts.length - index - 1]].filter(
              Boolean,
            )
          : [];
      })
      .join(' ');
  };
  const sep = locale === 'vi' ? ',' : '.';
  const alt = sep === ',' ? '.' : ',';
  const number = (raw: string) => {
    const signed = raw.startsWith('-') || raw.startsWith('−');
    const positive = raw.startsWith('+');
    let value = raw.replace(/^[+−-]/, '').replace(/[\u00a0\u202f ]/g, '');
    const lastDecimal = value.lastIndexOf(sep);
    const lastAlt = value.lastIndexOf(alt);
    let split = -1;
    if (lastDecimal >= 0 && lastAlt >= 0) split = Math.max(lastAlt, lastDecimal);
    else if (lastDecimal >= 0) {
      const parts = value.split(sep);
      if (!(parts.length > 2 && parts.slice(1).every((part) => part.length === 3)))
        split = lastDecimal;
    } else if (lastAlt >= 0 && !new RegExp('^\\d{1,3}(?:\\' + alt + '\\d{3})+$').test(value))
      split = lastAlt;
    const fraction = split >= 0 ? value.slice(split + 1).replace(/\D/g, '') : '';
    if (split >= 0) value = value.slice(0, split);
    const whole = value.replace(/\D/g, '') || '0';
    const sign = signed
      ? locale === 'vi'
        ? 'âm '
        : 'minus '
      : positive
        ? locale === 'vi'
          ? 'cộng '
          : 'plus '
        : '';
    const head = /^0\d/.test(whole)
      ? [...whole].map((d) => digits[Number(d)]).join(' ')
      : integer(whole);
    return (
      sign +
      head +
      (fraction
        ? ' ' +
          (locale === 'vi' ? 'phẩy' : 'point') +
          ' ' +
          [...fraction].map((d) => digits[Number(d)]).join(' ')
        : '')
    );
  };
  return { locale, digits, integer, number };
}

const contexts = { vi: makeContext('vi'), en: makeContext('en') };
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const ordinals = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
  'eleventh',
  'twelfth',
  'thirteenth',
  'fourteenth',
  'fifteenth',
  'sixteenth',
  'seventeenth',
  'eighteenth',
  'nineteenth',
  'twentieth',
  'twenty first',
  'twenty second',
  'twenty third',
  'twenty fourth',
  'twenty fifth',
  'twenty sixth',
  'twenty seventh',
  'twenty eighth',
  'twenty ninth',
  'thirtieth',
  'thirty first',
];
const isoDate = '(\\d{4})[-/](\\d{2})[-/](\\d{2})';
const localDate = '(\\d{1,2})([/.-])(\\d{1,2})\\2(\\d{4})';
const num = '[+−-]?(?:\\d{1,3}(?:(?:[.,\\u00a0\\u202f ])\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)';
const currency = '(USD|VND|VNĐ|EUR|GBP|JPY|CAD|AUD|₫|đ|\\$|€|£|¥)';
const units: Record<string, [string, string, string?]> = {
  'km/h': ['ki lô mét trên giờ', 'kilometer per hour', 'kilometers per hour'],
  'm/s': ['mét trên giây', 'meter per second', 'meters per second'],
  'm²': ['mét vuông', 'square meter', 'square meters'],
  'm³': ['mét khối', 'cubic meter', 'cubic meters'],
  km: ['ki lô mét', 'kilometer', 'kilometers'],
  cm: ['xen ti mét', 'centimeter', 'centimeters'],
  mm: ['mi li mét', 'millimeter', 'millimeters'],
  m: ['mét', 'meter', 'meters'],
  kg: ['ki lô gam', 'kilogram', 'kilograms'],
  g: ['gam', 'gram', 'grams'],
  mg: ['mi li gam', 'milligram', 'milligrams'],
  ml: ['mi li lít', 'milliliter', 'milliliters'],
  l: ['lít', 'liter', 'liters'],
  '°C': ['độ C', 'degree Celsius', 'degrees Celsius'],
  '°F': ['độ F', 'degree Fahrenheit', 'degrees Fahrenheit'],
  ha: ['héc ta', 'hectare', 'hectares'],
  Hz: ['héc', 'hertz'],
  kHz: ['ki lô héc', 'kilohertz'],
  MB: ['mê ga bai', 'megabyte', 'megabytes'],
  GB: ['ghi ga bai', 'gigabyte', 'gigabytes'],
};
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unit = Object.keys(units)
  .sort((a, b) => b.length - a.length)
  .map(escape)
  .join('|');
const currencies: Record<string, [string, string, string?]> = {
  USD: ['đô la Mỹ', 'US dollar', 'US dollars'],
  VND: ['đồng', 'Vietnamese dong'],
  EUR: ['ơ rô', 'euro', 'euros'],
  GBP: ['bảng Anh', 'British pound', 'British pounds'],
  JPY: ['yên Nhật', 'Japanese yen'],
  CAD: ['đô la Canada', 'Canadian dollar', 'Canadian dollars'],
  AUD: ['đô la Úc', 'Australian dollar', 'Australian dollars'],
};
const currencyAlias: Record<string, string> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  '₫': 'VND',
  Đ: 'VND',
  VNĐ: 'VND',
};
const common: Record<Locale, Record<string, string>> = {
  vi: {
    'TP.HCM': 'Thành phố Hồ Chí Minh',
    'TS.': 'tiến sĩ',
    'ThS.': 'thạc sĩ',
    'PGS.': 'phó giáo sư',
    'GS.': 'giáo sư',
    'BS.': 'bác sĩ',
    UBND: 'ủy ban nhân dân',
    THPT: 'trung học phổ thông',
    'VD.': 'ví dụ',
    CEO: 'xi i ô',
    AI: 'ây ai',
    NASA: 'na sa',
    OpenAI: 'ô pân ây ai',
    Google: 'gu gồ',
    YouTube: 'diu túp',
    'New York': 'niu yoóc',
    Washington: 'oa sinh tơn',
    London: 'lân đân',
    Einstein: 'anh xtanh',
    Microsoft: 'mai crô sóp',
    VN: 'Việt Nam',
    USA: 'Hoa Kỳ',
  },
  en: {
    'Dr.': 'Doctor',
    'Mr.': 'Mister',
    'Mrs.': 'Missus',
    'Prof.': 'Professor',
    'e.g.': 'for example',
    'i.e.': 'that is',
    'etc.': 'et cetera',
    'U.S.': 'United States',
    'U.K.': 'United Kingdom',
    EU: 'E U',
    USB: 'U S B',
    CEO: 'C E O',
    AI: 'A I',
    NASA: 'Nasa',
    OpenAI: 'Open A I',
  },
};
const symbols: Record<string, [string, string]> = {
  '&': ['và', 'and'],
  '@': ['a còng', 'at'],
  '©': ['bản quyền', 'copyright'],
  '→': ['đến', 'to'],
  '×': ['nhân', 'times'],
  '÷': ['chia', 'divided by'],
  '=': ['bằng', 'equals'],
  '≤': ['nhỏ hơn hoặc bằng', 'less than or equal to'],
  '≥': ['lớn hơn hoặc bằng', 'greater than or equal to'],
  '%': ['phần trăm', 'percent'],
  '+': ['cộng', 'plus'],
  '±': ['cộng trừ', 'plus or minus'],
};

type Rule = { re: RegExp; say: (m: RegExpExecArray, c: Context) => string | undefined };
const edge = '(?![\\p{L}\\p{M}\\p{N}_])';
function date(y: string, month: string, day: string, c: Context) {
  const n = Number(day),
    m = Number(month),
    year = Number(y);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (!m || !n || n > (days[m - 1] ?? 0)) return undefined;
  return c.locale === 'vi'
    ? `ngày ${c.integer(day)} tháng ${c.integer(month)} năm ${c.integer(y)}`
    : `${months[m - 1]} ${ordinals[n - 1]}, ${c.integer(y)}`;
}
function quantity(raw: string, forms: [string, string, string?], c: Context) {
  // Compare the spoken magnitude so formatting such as 1.0 and signed values use the singular.
  const magnitude = c.number(raw.replace(/^[+−-]/, ''));
  const one = magnitude === c.digits[1] || /^one point(?: zero)+$/.test(magnitude);
  return (
    c.number(raw) + ' ' + (c.locale === 'vi' ? forms[0] : one ? forms[1] : (forms[2] ?? forms[1]))
  );
}

const monthPattern = months.map((name) => name + '|' + name.slice(0, 3) + '\\.?').join('|');
const rules: Rule[] = [
  {
    re: new RegExp(
      '(' + monthPattern + ')[ \\t]+(\\d{1,2})(?:st|nd|rd|th)?,?[ \\t]+(\\d{4})' + edge,
      'iuy',
    ),
    say: (m, c) =>
      c.locale === 'en'
        ? date(
            m[3]!,
            String(
              months.findIndex(
                (name) => name.slice(0, 3).toLowerCase() === m[1]!.slice(0, 3).toLowerCase(),
              ) + 1,
            ),
            m[2]!,
            c,
          )
        : undefined,
  },
  {
    re: /(1[0-2]|[1-9])[ \u00a0]*(a\.?m\.?|p\.?m\.?)(?![\p{L}\p{N}_])/iuy,
    say: (m, c) =>
      c.integer(m[1]!) +
      (c.locale === 'vi'
        ? m[2]![0]!.toLowerCase() === 'a'
          ? ' giờ sáng'
          : ' giờ chiều'
        : ' ' + m[2]![0]!.toUpperCase() + ' M'),
  },
  { re: new RegExp(isoDate + edge, 'uy'), say: (m, c) => date(m[1]!, m[2]!, m[3]!, c) },
  {
    re: new RegExp(localDate + edge, 'uy'),
    say: (m, c) =>
      date(m[4]!, (c.locale === 'vi' ? m[3] : m[1])!, (c.locale === 'vi' ? m[1] : m[3])!, c),
  },
  {
    re: /(?:\+\d{1,3}[ .()-]+(?:\(?\d{1,4}\)?[ .-]+){1,3}\d{3,4}|\(\d{2,4}\)[ .-]*\d{3,4}[ .-]\d{3,4}|\d{3}-\d{3}-\d{4}|0[235789]\d{8,9}|0[235789]\d{1,2}[ .-]\d{3}[ .-]\d{3,4}|\+\d{9,15})(?![\p{L}\p{N}_])/uy,
    say: (m, c) =>
      (m[0].startsWith('+') ? (c.locale === 'vi' ? 'cộng ' : 'plus ') : '') +
      [...m[0].replace(/\D/g, '')].map((d) => c.digits[Number(d)]).join(' '),
  },
  {
    re: /(\d{1,2})h(\d{2})(?![\p{L}\p{N}_])/iuy,
    say: (m, c) =>
      c.locale === 'vi' && Number(m[1]) <= 23 && Number(m[2]) <= 59
        ? c.integer(m[1]!) + ' giờ' + (Number(m[2]) ? ' ' + c.integer(m[2]!) + ' phút' : '')
        : undefined,
  },
  {
    re: /(\d{1,2}):(\d{2})(?::(\d{2}))?(?:[ \t]?(a\.?m\.?|p\.?m\.?))?(?![\p{L}\p{N}_])/iuy,
    say: (m, c) => {
      const hour = Number(m[1]),
        min = Number(m[2]),
        second = Number(m[3] ?? 0);
      if (hour > 23 || min > 59 || second > 59 || (m[4] && (!hour || hour > 12))) return undefined;
      const period = m[4]?.[0]?.toLowerCase();
      const h = c.integer(m[1]!);
      if (c.locale === 'vi')
        return [
          h + ' giờ',
          min ? c.integer(m[2]!) + ' phút' : '',
          m[3] ? c.integer(m[3]) + ' giây' : '',
          period === 'a' ? 'sáng' : period === 'p' ? 'chiều' : '',
        ]
          .filter(Boolean)
          .join(' ');
      return [
        h,
        min ? (min < 10 ? 'oh ' : '') + c.integer(m[2]!) : period ? '' : 'o’clock',
        m[3] ? 'and ' + c.integer(m[3]) + ' seconds' : '',
        period ? period.toUpperCase() + ' M' : '',
      ]
        .filter(Boolean)
        .join(' ');
    },
  },
  {
    re: new RegExp(
      '(' + num + ')[ \\t]*[-–—~][ \\t]*(' + num + ')[ \\t]*' + currency + edge,
      'iuy',
    ),
    say: (m, c) => {
      const code = m[3]!.toUpperCase();
      return (
        c.number(m[1]!) +
        (c.locale === 'vi' ? ' đến ' : ' to ') +
        quantity(m[2]!, currencies[currencyAlias[code] ?? code]!, c)
      );
    },
  },
  {
    re: new RegExp('([+−-]?)' + currency + '[ \\t]*(' + num + ')' + edge, 'iuy'),
    say: (m, c) => {
      const code = m[2]!.toUpperCase();
      return quantity(m[1]! + m[3]!, currencies[currencyAlias[code] ?? code]!, c);
    },
  },
  {
    re: new RegExp('(' + num + ')[ \\t]*' + currency + edge, 'iuy'),
    say: (m, c) => {
      const code = m[2]!.toUpperCase();
      return quantity(m[1]!, currencies[currencyAlias[code] ?? code]!, c);
    },
  },
  {
    re: new RegExp(
      '(' + num + ')[ \\t]*[-–—~][ \\t]*(' + num + ')(?:[ \\t]*(' + unit + '|%))?' + edge,
      'uy',
    ),
    say: (m, c) =>
      c.number(m[1]!) +
      (c.locale === 'vi' ? ' đến ' : ' to ') +
      (m[3] && m[3] !== '%'
        ? quantity(m[2]!, units[m[3]]!, c)
        : c.number(m[2]!) + (m[3] ? (c.locale === 'vi' ? ' phần trăm' : ' percent') : '')),
  },
  {
    re: new RegExp('(' + num + ')[ \\t]*(%|‰)', 'uy'),
    say: (m, c) =>
      c.number(m[1]!) +
      (m[2] === '%'
        ? c.locale === 'vi'
          ? ' phần trăm'
          : ' percent'
        : c.locale === 'vi'
          ? ' phần nghìn'
          : ' per mille'),
  },
  {
    re: new RegExp('(' + num + ')[ \\t]*(' + unit + ')' + edge, 'uy'),
    say: (m, c) => quantity(m[1]!, units[m[2]!]!, c),
  },
  { re: new RegExp(num + edge, 'uy'), say: (m, c) => c.number(m[0]) },
];

// Offsets are UTF-16 boundaries, matching DOM selections and String.slice.
export function normalizeSpeech(
  original: string,
  language: string,
  dictionary: PronunciationDictionary = [],
): NormalizedSpeech {
  const locale = language.toLowerCase().split('-')[0];
  if (locale !== 'vi' && locale !== 'en')
    return {
      original,
      spoken: original,
      spans: original
        ? [
            {
              originalStart: 0,
              originalEnd: original.length,
              spokenStart: 0,
              spokenEnd: original.length,
              changed: false,
            },
          ]
        : [],
    };
  const c = contexts[locale];
  const replacements = new Map<string, { written: string; spoken: string; exactCase?: boolean }>(
    Object.entries(common[locale]).map(([key, value]) => [
      pronunciationKey(key),
      { written: key, spoken: value, exactCase: /^[A-Z.]+$/.test(key) },
    ]),
  );
  for (const entry of dictionary)
    if (entry.language === 'all' || entry.language === locale)
      replacements.set(pronunciationKey(entry.written), entry);
  const names = [...replacements.values()].sort((a, b) => b.written.length - a.written.length);
  const namesRe = new RegExp(
    '(?:' +
      names
        .flatMap((v) => [...new Set([v.written.normalize('NFC'), v.written.normalize('NFD')])])
        .map(escape)
        .join('|') +
      ')' +
      edge,
    'iuy',
  );
  const spans: SpeechSpan[] = [];
  let spoken = '';
  function append(start: number, end: number, value: string) {
    const changed = value !== original.slice(start, end);
    const last = spans.at(-1);
    if (!changed && last && !last.changed) {
      last.originalEnd = end;
      last.spokenEnd += value.length;
    } else
      spans.push({
        originalStart: start,
        originalEnd: end,
        spokenStart: spoken.length,
        spokenEnd: spoken.length + value.length,
        changed,
      });
    spoken += value;
  }
  let previous = '';
  for (let i = 0; i < original.length;) {
    const point = String.fromCodePoint(original.codePointAt(i)!);
    const atBoundary = !/[\p{L}\p{M}\p{N}_]/u.test(previous);
    let replacement: { length: number; value: string } | undefined;
    if (atBoundary) {
      namesRe.lastIndex = i;
      const name = namesRe.exec(original)?.[0];
      if (name) {
        const entry = replacements.get(pronunciationKey(name));
        if (entry && (!entry.exactCase || name === entry.written))
          replacement = { length: name.length, value: entry.spoken };
      }
      if (!replacement)
        for (const rule of rules) {
          rule.re.lastIndex = i;
          const match = rule.re.exec(original);
          if (!match) continue;
          const value = rule.say(match, c);
          replacement = { length: match[0].length, value: value ?? match[0] };
          break;
        }
    }
    const symbol = symbols[point]?.[locale === 'vi' ? 0 : 1];
    if (!replacement && symbol) {
      const left = i > 0 && !/\s/u.test(original[i - 1]!);
      const right = i + point.length < original.length && !/\s/u.test(original[i + point.length]!);
      replacement = {
        length: point.length,
        value: (left ? ' ' : '') + symbol + (right ? ' ' : ''),
      };
    }
    if (replacement) {
      append(i, i + replacement.length, replacement.value);
      previous = Array.from(original.slice(i, i + replacement.length)).at(-1) ?? '';
      i += replacement.length;
    } else {
      append(i, i + point.length, point);
      previous = point;
      i += point.length;
    }
  }
  return { original, spoken, spans };
}

/** Expand any touched replacement to its full counterpart; unchanged spans map one-to-one. */
export function mapSpeechRange(
  spans: SpeechSpan[],
  start: number,
  end: number,
  from: 'original' | 'spoken',
) {
  if (end <= start) return undefined;
  const sourceStart = from === 'original' ? 'originalStart' : 'spokenStart';
  const sourceEnd = from === 'original' ? 'originalEnd' : 'spokenEnd';
  const targetStart = from === 'original' ? 'spokenStart' : 'originalStart';
  const targetEnd = from === 'original' ? 'spokenEnd' : 'originalEnd';
  const touched = spans.filter((span) => span[sourceStart] < end && span[sourceEnd] > start);
  const first = touched[0],
    last = touched.at(-1);
  if (!first || !last) return undefined;
  return {
    start: first.changed
      ? first[targetStart]
      : first[targetStart] + Math.max(0, start - first[sourceStart]),
    end: last.changed ? last[targetEnd] : last[targetEnd] - Math.max(0, last[sourceEnd] - end),
  };
}
