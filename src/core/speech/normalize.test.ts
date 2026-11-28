import { describe, expect, it } from 'vitest';
import { mapSpeechRange, normalizeSpeech } from './normalize';
import { pronunciationFile, pronunciationLayers } from './pronunciation';

const numbers = {
  vi: [
    'không',
    'một',
    'hai',
    'ba',
    'bốn',
    'năm',
    'sáu',
    'bảy',
    'tám',
    'chín',
    'mười',
    'mười một',
    'mười hai',
    'mười ba',
    'mười bốn',
    'mười lăm',
    'mười sáu',
    'mười bảy',
    'mười tám',
    'mười chín',
    'hai mươi',
    'hai mươi mốt',
    'hai mươi hai',
    'hai mươi ba',
    'hai mươi bốn',
    'hai mươi lăm',
    'hai mươi sáu',
    'hai mươi bảy',
    'hai mươi tám',
    'hai mươi chín',
    'ba mươi',
  ],
  en: [
    'zero',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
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
    'twenty',
    'twenty one',
    'twenty two',
    'twenty three',
    'twenty four',
    'twenty five',
    'twenty six',
    'twenty seven',
    'twenty eight',
    'twenty nine',
    'thirty',
  ],
};
type Pair = [string, string];
const editorial: Record<'vi' | 'en', Pair[]> = {
  vi: [
    ['5 tỷ', 'năm tỷ'],
    ['1.234', 'một nghìn hai trăm ba mươi bốn'],
    ['1.234,05', 'một nghìn hai trăm ba mươi bốn phẩy không năm'],
    ['3.14', 'ba phẩy một bốn'],
    ['1.005.021', 'một triệu không trăm lẻ năm nghìn không trăm hai mươi mốt'],
    ['2\u202f500', 'hai nghìn năm trăm'],
    ['0012', 'không không một hai'],
    ['-$5', 'âm năm đô la Mỹ'],
    ['€2', 'hai ơ rô'],
    ['9 USD', 'chín đô la Mỹ'],
    ['500.000₫', 'năm trăm nghìn đồng'],
    ['£10', 'mười bảng Anh'],
    ['3‰', 'ba phần nghìn'],
    ['10–15 km/h', 'mười đến mười lăm ki lô mét trên giờ'],
    ['2–6%', 'hai đến sáu phần trăm'],
    ['2 m²', 'hai mét vuông'],
    ['30 °C', 'ba mươi độ C'],
    ['2024-02-29', 'ngày hai mươi chín tháng hai năm hai nghìn không trăm hai mươi bốn'],
    ['31/12/2025', 'ngày ba mươi mốt tháng mười hai năm hai nghìn không trăm hai mươi lăm'],
    ['2023-02-29', '2023-02-29'],
    ['07:30', 'bảy giờ ba mươi phút'],
    ['7h05', 'bảy giờ năm phút'],
    ['11:05:08 PM', 'mười một giờ năm phút tám giây chiều'],
    ['0912345678', 'không chín một hai ba bốn năm sáu bảy tám'],
    ['0912 345 678', 'không chín một hai ba bốn năm sáu bảy tám'],
    ['+84 912 345 678', 'cộng tám bốn chín một hai ba bốn năm sáu bảy tám'],
    [
      '123 456 789',
      'một trăm hai mươi ba triệu bốn trăm năm mươi sáu nghìn bảy trăm tám mươi chín',
    ],
    ['TS. An tại TP.HCM', 'tiến sĩ An tại Thành phố Hồ Chí Minh'],
    ['OpenAI & Google', 'ô pân ây ai và gu gồ'],
    ['2×3=6', 'hai nhân ba bằng sáu'],
    ['A1B', 'A1B'],
    ['24:61', '24:61'],
    ['5–10 USD', 'năm đến mười đô la Mỹ'],
    ['−5–−2 °C', 'âm năm đến âm hai độ C'],
    ['0.123456789', 'không phẩy một hai ba bốn năm sáu bảy tám chín'],
    ['Ai đến New York?', 'Ai đến niu yoóc?'],
    ['Einstein và AI', 'anh xtanh và ây ai'],
    ['9AM', 'chín giờ sáng'],
  ],
  en: [
    ['1,234', 'one thousand two hundred thirty four'],
    ['1,234.05', 'one thousand two hundred thirty four point zero five'],
    ['1.234,05', 'one thousand two hundred thirty four point zero five'],
    ['2\u202f500', 'two thousand five hundred'],
    ['0012', 'zero zero one two'],
    ['$1', 'one US dollar'],
    ['EUR 2.50', 'two point five zero euros'],
    ['9 USD', 'nine US dollars'],
    ['£10', 'ten British pounds'],
    ['3‰', 'three per mille'],
    ['10–15 km/h', 'ten to fifteen kilometers per hour'],
    ['2–6%', 'two to six percent'],
    ['2 m²', 'two square meters'],
    ['1 °C', 'one degree Celsius'],
    ['2024-02-29', 'February twenty ninth, two thousand twenty four'],
    ['12/31/2025', 'December thirty first, two thousand twenty five'],
    ['2023-02-29', '2023-02-29'],
    ['07:30', 'seven thirty'],
    ['11:05:08 PM', 'eleven oh five and eight seconds P M'],
    ['1:00', 'one o’clock'],
    ['9:00 AM', 'nine A M'],
    ['(415) 555-2671', 'four one five five five five two six seven one'],
    ['415-555-2671', 'four one five five five five two six seven one'],
    ['+14155552671', 'plus one four one five five five five two six seven one'],
    [
      '123 456 789',
      'one hundred twenty three million four hundred fifty six thousand seven hundred eighty nine',
    ],
    ['Dr. Reed, e.g.', 'Doctor Reed, for example'],
    ['OpenAI & NASA', 'Open A I and Nasa'],
    ['2×3=6', 'two times three equals six'],
    ['A1B', 'A1B'],
    ['24:61', '24:61'],
    ['5–10 USD', 'five to ten US dollars'],
    ['-5–-2 °C', 'minus five to minus two degrees Celsius'],
    ['0.123456789', 'zero point one two three four five six seven eight nine'],
    ['Jan. 2nd, 2025', 'January second, two thousand twenty five'],
    ['9AM', 'nine A M'],
  ],
};

describe.each(['vi', 'en'] as const)('%s text normalization', (language) => {
  const vi = language === 'vi';
  const cases: Pair[] = numbers[language]
    .flatMap(
      (word, n) =>
        [
          [String(n), word],
          [`+${n}`, (vi ? 'cộng ' : 'plus ') + word],
          [`−${n}`, (vi ? 'âm ' : 'minus ') + word],
          [n + '%', word + (vi ? ' phần trăm' : ' percent')],
          [n + ' kg', word + (vi ? ' ki lô gam' : n === 1 ? ' kilogram' : ' kilograms')],
          [`${n}${vi ? ',' : '.'}04`, word + (vi ? ' phẩy không bốn' : ' point zero four')],
          [`${n}–30`, word + (vi ? ' đến ba mươi' : ' to thirty')],
        ] as Pair[],
    )
    .concat(editorial[language]);
  it('includes at least 200 distinct examples', () => {
    expect(new Set(cases.map(([input]) => input)).size).toBeGreaterThanOrEqual(200);
  });
  it.each(cases)('normalizes %s', (input, expected) => {
    const normalized = normalizeSpeech(input, language);
    expect(normalized.spoken).toBe(expected);
    expect(mapSpeechRange(normalized.spans, 0, expected.length, 'spoken')).toEqual({
      start: 0,
      end: input.length,
    });
    expect(mapSpeechRange(normalized.spans, 0, input.length, 'original')).toEqual({
      start: 0,
      end: expected.length,
    });
  });
});

it('maps replacement and unchanged positions both ways, preserving UTF-16 offsets and original text', () => {
  const original = '🌿 Giá 5 tỷ, giảm 12,5%.';
  const result = normalizeSpeech(original, 'vi-VN');
  expect(result.original).toBe(original);
  expect(result.spoken).toBe('🌿 Giá năm tỷ, giảm mười hai phẩy năm phần trăm.');
  const percent = original.indexOf('12,5%');
  const to = mapSpeechRange(result.spans, percent, percent + 5, 'original')!;
  expect(result.spoken.slice(to.start, to.end)).toBe('mười hai phẩy năm phần trăm');
  expect(mapSpeechRange(result.spans, to.start + 5, to.start + 8, 'spoken')).toEqual({
    start: percent,
    end: percent + 5,
  });
  expect(mapSpeechRange(result.spans, 0, 2, 'spoken')).toEqual({ start: 0, end: 2 });
  expect(mapSpeechRange(result.spans, 2, 2, 'original')).toBeUndefined();
  for (const { originalStart, originalEnd, spokenStart, spokenEnd, changed } of result.spans) {
    if (!changed)
      expect(result.original.slice(originalStart, originalEnd)).toBe(
        result.spoken.slice(spokenStart, spokenEnd),
      );
  }
  expect(result.spans.at(-1)?.originalEnd).toBe(original.length);
  expect(result.spans.at(-1)?.spokenEnd).toBe(result.spoken.length);
});

it('uses project pronunciations first, handles decomposed names and keeps untouched language input', () => {
  const app = [{ written: 'Đà Nẵng', spoken: 'cách đọc app', language: 'vi' as const }];
  const project = [{ written: 'Đà Nẵng', spoken: 'cách đọc dự án', language: 'all' as const }];
  const dictionary = pronunciationLayers(app, project);
  const name = 'Đà Nẵng'.normalize('NFD');
  const result = normalizeSpeech(name + ' / Đà Nẵngville', 'vi', dictionary);
  expect(result.spoken).toBe('cách đọc dự án / Đà Nẵngville');
  expect(mapSpeechRange(result.spans, 0, 2, 'spoken')).toEqual({ start: 0, end: name.length });
  expect(normalizeSpeech('3 kg', 'fr-FR').spoken).toBe('3 kg');
  expect(
    pronunciationFile.safeParse({ version: 1, entries: [...project, ...project] }).success,
  ).toBe(false);
});
