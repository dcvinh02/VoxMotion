import { z } from 'zod';

export const VI_FONT_SAMPLE =
  'Tiếng Việt thật đẹp: Bé kể chuyện về những ước mơ, đốm lửa và ánh trăng.';
const vietnamese = [...'aăâeêioôơuưy'].flatMap((letter) =>
  ['', '\u0300', '\u0301', '\u0303', '\u0309', '\u0323'].flatMap((mark) =>
    [letter, letter.toUpperCase()].map((value) => (value + mark).normalize('NFC')),
  ),
);
export const VI_FONT_CHARS = [
  ...new Set([...vietnamese, 'đ', 'Đ', ...VI_FONT_SAMPLE.replace(/[^\p{L}]/gu, '')]),
];
export const FONT_EXTENSIONS = ['ttf', 'otf', 'woff', 'woff2'] as const;
export const TEXT_SURFACES = [
  'plain',
  'label',
  'torn',
  'tape',
  'stamp',
  'marker',
  'newsprint',
  'outline',
] as const;
export const TEXT_LETTERING = ['solid', 'collage', 'press', 'shadow'] as const;
export const TEXT_ENTRANCES = ['fadeIn', 'slideIn', 'popIn'] as const;
export const TEXT_EXITS = ['fadeOut', 'slideOut'] as const;
export const BUILTIN_FONTS = ['be-vietnam-pro', 'jetbrains-mono'] as const;
const color = z.string().regex(/^#[0-9a-f]{6}$/i);

export const textStyleSchema = z.object({
  name: z.string().trim().min(1).max(70),
  font: z.union([z.enum(BUILTIN_FONTS), z.string().regex(/^[a-f0-9]{32}$/)]),
  surface: z.enum(TEXT_SURFACES),
  lettering: z.enum(TEXT_LETTERING),
  ink: color,
  paper: color,
  enter: z.enum(TEXT_ENTRANCES),
  exit: z.enum(TEXT_EXITS),
});
export type TextStyle = z.infer<typeof textStyleSchema>;
export interface LocalFont {
  id: string;
  name: string;
  file: string;
  missing: string[];
}
export interface SavedTextStyle {
  id: string;
  style: TextStyle;
}
export interface TypographyLibrary {
  fonts: LocalFont[];
  styles: SavedTextStyle[];
}
export interface FontImportReport {
  imported: LocalFont[];
  skipped: number;
  rejected: string[];
}
export const FONT_ID = /^[a-f0-9]{32}$/;

export const TEXT_STYLES = [
  ['classic', 'label', 'shadow', '#21190f', '#fff1ce'],
  ['ink', 'plain', 'solid', '#312922', '#faf1d9'],
  ['torn', 'torn', 'solid', '#622e23', '#f0c591'],
  ['taped', 'tape', 'solid', '#344c35', '#f5e0a9'],
  ['stamp', 'stamp', 'press', '#8f2c33', '#fbe6cc'],
  ['marker', 'marker', 'solid', '#2b291e', '#efd34e'],
  ['news', 'newsprint', 'press', '#302a24', '#e0d6ba'],
  ['collage', 'newsprint', 'collage', '#29231c', '#fbdfad'],
  ['cutout', 'outline', 'solid', '#91482d', '#fff5db'],
  ['raised', 'plain', 'shadow', '#485b41', '#d1dab4'],
  ['sticker', 'outline', 'shadow', '#304f67', '#fbe5b0'],
  ['note', 'tape', 'collage', '#624637', '#ecd181'],
  ['inkBlue', 'stamp', 'press', '#295275', '#e8edda'],
  ['rose', 'torn', 'collage', '#723d50', '#efd1ce'],
  ['mono', 'label', 'solid', '#ece9d5', '#364637'],
].map(([name, surface, lettering, ink, paper], i) =>
  textStyleSchema.parse({
    name,
    surface,
    lettering,
    ink,
    paper,
    font: name === 'mono' ? 'jetbrains-mono' : 'be-vietnam-pro',
    enter: TEXT_ENTRANCES[i % 3],
    exit: TEXT_EXITS[i % 2],
  }),
);
