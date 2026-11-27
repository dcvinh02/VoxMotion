import type { vi } from './locales/vi';

type DeepStrings<T> = { readonly [K in keyof T]: T[K] extends string ? string : DeepStrings<T[K]> };

/** Shape every language file must follow (taken from vi.ts). */
export type Messages = DeepStrings<typeof vi>;
