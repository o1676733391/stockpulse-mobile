import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { getCurrencySymbol, SupportedCurrency } from './formatters';
import { i18n } from './manager';
import {
  LanguageMetadata,
  SupportedLanguage,
  TranslationInterpolation,
} from './types';

interface I18nContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  currency: SupportedCurrency;
  currencySymbol: string;
  setCurrency: (currency: SupportedCurrency) => void;
  metadata: LanguageMetadata;
  availableLanguages: LanguageMetadata[];
  t: (key: string, options?: TranslationInterpolation & { count?: number }) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatCurrency: (value: number, currency?: string, options?: Intl.NumberFormatOptions) => string;
  formatPercent: (value: number, decimals?: number) => string;
  formatDate: (date: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
  formatTime: (date: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
  formatRelativeTime: (value: number, unit: Intl.RelativeTimeFormatUnit) => string;
  formatTimestampRelative: (timestamp: number) => string;
  isRTL: boolean;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(() => i18n.getLanguage());
  const [currency, setCurrencyState] = useState<SupportedCurrency>(() => i18n.getCurrency());

  useEffect(() => {
    // If i18n is currently resolving from persistent storage, synchronize state immediately upon resolution
    void i18n.init().then((lang) => {
      if (lang) {
        setLanguageState(lang);
      }
      setCurrencyState(i18n.getCurrency());
    });

    const current = i18n.getLanguage();
    if (current !== language) {
      setLanguageState(current);
    }
    const currentCurr = i18n.getCurrency();
    if (currentCurr !== currency) {
      setCurrencyState(currentCurr);
    }

    const unsubscribe = i18n.subscribe((newLang) => {
      setLanguageState(newLang);
    });
    const unsubscribeCurrency = i18n.subscribeCurrency((newCurr) => {
      setCurrencyState(newCurr);
    });
    return () => {
      unsubscribe();
      unsubscribeCurrency();
    };
  }, []);

  const setLanguage = useCallback((lang: SupportedLanguage) => {
    i18n.setLanguage(lang);
  }, []);

  const setCurrency = useCallback((curr: SupportedCurrency) => {
    i18n.setCurrency(curr);
  }, []);

  // IMPORTANT: Explicitly reference `language` inside each closure body so React Compiler
  // tracks `language` as a reactive dependency and invalidates downstream memoized JSX.
  const t = useCallback(
    (key: string, options?: TranslationInterpolation & { count?: number }) => {
      return i18n.t(key, { ...options, _lang: language });
    },
    [language]
  );

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) => {
      return language ? i18n.formatNumber(value, options) : i18n.formatNumber(value, options);
    },
    [language]
  );

  const formatCurrency = useCallback(
    (value: number, currencyOverride?: string, options?: Intl.NumberFormatOptions) => {
      return language
        ? i18n.formatCurrency(value, currencyOverride || currency, options)
        : i18n.formatCurrency(value, currencyOverride || currency, options);
    },
    [language, currency]
  );

  const formatPercent = useCallback(
    (value: number, decimals?: number) => {
      return language ? i18n.formatPercent(value, decimals) : i18n.formatPercent(value, decimals);
    },
    [language]
  );

  const formatDate = useCallback(
    (date: Date | string | number, options?: Intl.DateTimeFormatOptions) => {
      return language ? i18n.formatDate(date, options) : i18n.formatDate(date, options);
    },
    [language]
  );

  const formatTime = useCallback(
    (date: Date | string | number, options?: Intl.DateTimeFormatOptions) => {
      return language ? i18n.formatTime(date, options) : i18n.formatTime(date, options);
    },
    [language]
  );

  const formatRelativeTime = useCallback(
    (value: number, unit: Intl.RelativeTimeFormatUnit) => {
      return language ? i18n.formatRelativeTime(value, unit) : i18n.formatRelativeTime(value, unit);
    },
    [language]
  );

  const formatTimestampRelative = useCallback(
    (timestamp: number) => {
      return language ? i18n.formatTimestampRelative(timestamp) : i18n.formatTimestampRelative(timestamp);
    },
    [language]
  );

  const metadata = useMemo(() => i18n.getLanguageMetadata(language), [language]);
  const availableLanguages = useMemo(() => i18n.getAvailableLanguages(), []);
  const currencySymbol = useMemo(() => getCurrencySymbol(currency), [currency]);
  const isRTL = metadata.direction === 'rtl';

  const contextValue = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      currency,
      currencySymbol,
      setCurrency,
      metadata,
      availableLanguages,
      t,
      formatNumber,
      formatCurrency,
      formatPercent,
      formatDate,
      formatTime,
      formatRelativeTime,
      formatTimestampRelative,
      isRTL,
    }),
    [
      language,
      setLanguage,
      currency,
      currencySymbol,
      setCurrency,
      metadata,
      availableLanguages,
      t,
      formatNumber,
      formatCurrency,
      formatPercent,
      formatDate,
      formatTime,
      formatRelativeTime,
      formatTimestampRelative,
      isRTL,
    ]
  );

  return <I18nContext.Provider value={contextValue}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    const curr = i18n.getCurrency();
    return {
      language: i18n.getLanguage(),
      setLanguage: (l) => i18n.setLanguage(l),
      currency: curr,
      currencySymbol: getCurrencySymbol(curr),
      setCurrency: (c) => i18n.setCurrency(c),
      metadata: i18n.getLanguageMetadata(),
      availableLanguages: i18n.getAvailableLanguages(),
      t: (k, opt) => i18n.t(k, opt),
      formatNumber: (v, o) => i18n.formatNumber(v, o),
      formatCurrency: (v, c, o) => i18n.formatCurrency(v, c, o),
      formatPercent: (v, d) => i18n.formatPercent(v, d),
      formatDate: (d, o) => i18n.formatDate(d, o),
      formatTime: (d, o) => i18n.formatTime(d, o),
      formatRelativeTime: (v, u) => i18n.formatRelativeTime(v, u),
      formatTimestampRelative: (ts) => i18n.formatTimestampRelative(ts),
      isRTL: false,
    };
  }
  return context;
}
