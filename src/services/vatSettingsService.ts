import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const VAT_STORAGE_KEY = 'stockpulse_vat_settings_v1';

export interface VatSettings {
  defaultVatRate: number;
  customRates: number[];
}

export const PRESET_VAT_RATES_BY_CURRENCY: Record<string, number[]> = {
  CHF: [0, 2.6, 3.8, 8.1],
  EUR: [0, 7, 19],
  GBP: [0, 5, 20],
  USD: [0, 5, 8, 10],
};

export function getDefaultVatForCurrency(currency: string): number {
  switch ((currency || '').toUpperCase()) {
    case 'CHF':
      return 8.1;
    case 'GBP':
      return 20;
    case 'USD':
      return 8;
    case 'EUR':
    default:
      return 7;
  }
}

export function getPresetVatRates(currency: string): number[] {
  const key = (currency || 'CHF').toUpperCase();
  return PRESET_VAT_RATES_BY_CURRENCY[key] || [0, 2.6, 8.1, 7, 19];
}

export function normalizeVatRate(value: number): number | null {
  if (!Number.isFinite(value) || value < 0 || value > 50) return null;
  return Math.round(value * 100) / 100;
}

type VatListener = (settings: VatSettings) => void;

class VatSettingsService {
  private settings: VatSettings = {
    defaultVatRate: 8.1,
    customRates: [],
  };
  private loaded = false;
  private hasExplicitDefault = false;
  private listeners = new Set<VatListener>();

  private notify() {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => {
      try {
        fn(snap);
      } catch {
        // ignore listener errors
      }
    });
  }

  public getSnapshot(): VatSettings {
    return {
      defaultVatRate: this.settings.defaultVatRate,
      customRates: [...this.settings.customRates],
    };
  }

  public subscribe(listener: VatListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public async load(currency?: string): Promise<VatSettings> {
    if (this.loaded) {
      return this.getSnapshot();
    }
    this.loaded = true;
    try {
      let raw: string | null = null;
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        raw = localStorage.getItem(VAT_STORAGE_KEY);
      } else {
        raw = await SecureStore.getItemAsync(VAT_STORAGE_KEY);
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        const def = normalizeVatRate(Number(parsed?.defaultVatRate));
        const custom = Array.isArray(parsed?.customRates)
          ? parsed.customRates
              .map((v: any) => normalizeVatRate(Number(v)))
              .filter((v: number | null): v is number => v !== null)
          : [];
        if (def !== null) {
          this.settings.defaultVatRate = def;
          this.hasExplicitDefault = true;
        }
        this.settings.customRates = Array.from(new Set<number>(custom)).sort((a, b) => a - b);
      } else if (currency) {
        this.settings.defaultVatRate = getDefaultVatForCurrency(currency);
      }
    } catch {
      if (currency && !this.hasExplicitDefault) {
        this.settings.defaultVatRate = getDefaultVatForCurrency(currency);
      }
    }
    this.notify();
    return this.getSnapshot();
  }

  private async persist(): Promise<void> {
    const serialized = JSON.stringify(this.settings);
    try {
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        localStorage.setItem(VAT_STORAGE_KEY, serialized);
      } else {
        await SecureStore.setItemAsync(VAT_STORAGE_KEY, serialized);
      }
    } catch {
      // non-blocking
    }
  }

  public getAvailableRates(currency: string): number[] {
    const presets = getPresetVatRates(currency);
    const merged = new Set<number>([...presets, ...this.settings.customRates]);
    if (Number.isFinite(this.settings.defaultVatRate)) {
      merged.add(this.settings.defaultVatRate);
    }
    return Array.from(merged).sort((a, b) => a - b);
  }

  public getDefaultRate(currency?: string): number {
    if (this.hasExplicitDefault) {
      return this.settings.defaultVatRate;
    }
    return currency ? getDefaultVatForCurrency(currency) : this.settings.defaultVatRate;
  }

  public async setDefaultVatRate(rate: number): Promise<VatSettings> {
    const norm = normalizeVatRate(rate);
    if (norm === null) return this.getSnapshot();
    this.settings.defaultVatRate = norm;
    this.hasExplicitDefault = true;
    await this.persist();
    this.notify();
    return this.getSnapshot();
  }

  public async addCustomVatRate(rate: number): Promise<VatSettings> {
    const norm = normalizeVatRate(rate);
    if (norm === null) return this.getSnapshot();
    if (!this.settings.customRates.includes(norm)) {
      this.settings.customRates = [...this.settings.customRates, norm].sort((a, b) => a - b);
    }
    this.settings.defaultVatRate = norm;
    this.hasExplicitDefault = true;
    await this.persist();
    this.notify();
    return this.getSnapshot();
  }

  public async removeCustomVatRate(rate: number): Promise<VatSettings> {
    this.settings.customRates = this.settings.customRates.filter((r) => r !== rate);
    await this.persist();
    this.notify();
    return this.getSnapshot();
  }
}

export const vatSettingsService = new VatSettingsService();
