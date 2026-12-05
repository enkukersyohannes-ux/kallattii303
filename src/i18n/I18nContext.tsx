import React, {createContext, useCallback, useContext, useEffect, useState} from 'react';
import {am} from './am';
import {en} from './en';
import {om} from './om';
import {so} from './so';
import {ti} from './ti';
import type {LanguageCode, TranslationDictionary, TranslationKey} from './types';

const DICTIONARIES: Record<LanguageCode, TranslationDictionary> = {
  am,
  om,
  ti,
  so,
  en,
};

const LANG_STORAGE_KEY = 'cal_lang_pref_v1';
const DIR_STORAGE_KEY = 'cal_somali_rtl_v1';

interface I18nContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  isRtl: boolean;
  setSomaliRtl: (rtl: boolean) => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readInitialLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY) as LanguageCode | null;
    if (saved && saved in DICTIONARIES) {
      return saved;
    }
  } catch {
    // ignore storage failures
  }
  return 'am';
}

function readInitialSomaliRtl(): boolean {
  try {
    return localStorage.getItem(DIR_STORAGE_KEY) === 'rtl';
  } catch {
    return false;
  }
}

export const I18nProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [language, setLanguageState] = useState<LanguageCode>(readInitialLanguage);
  const [somaliRtl, setSomaliRtlState] = useState<boolean>(readInitialSomaliRtl);

  const isRtl = language === 'so' && somaliRtl;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    // Update neutral page title safely in the selected language
    document.title = DICTIONARIES[language]['app.title'];
  }, [language, isRtl]);

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, []);

  const setSomaliRtl = useCallback((rtl: boolean) => {
    setSomaliRtlState(rtl);
    try {
      localStorage.setItem(DIR_STORAGE_KEY, rtl ? 'rtl' : 'ltr');
    } catch {
      // ignore
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey): string => {
      return DICTIONARIES[language][key] ?? DICTIONARIES.en[key] ?? key;
    },
    [language]
  );

  return (
    <I18nContext.Provider value={{language, setLanguage, isRtl, setSomaliRtl, t}}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
