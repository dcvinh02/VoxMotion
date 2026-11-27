import i18next, { type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { FALLBACK_LANGUAGE, type Language } from '@core/locale';
import { en } from './locales/en';
import { vi } from './locales/vi';
import type { Messages } from './types';

export const messages: Record<Language, Messages> = { vi, en };

/** Creates a ready-to-use i18next instance (synchronous, resources are bundled). */
export function createI18n(language: Language): i18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    resources: { vi: { translation: vi }, en: { translation: en } },
    lng: language,
    fallbackLng: FALLBACK_LANGUAGE,
    supportedLngs: ['vi', 'en'],
    interpolation: { escapeValue: false },
    initAsync: false,
    returnNull: false,
  });
  return instance;
}

export type { Messages };
