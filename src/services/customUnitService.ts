import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const DEFAULT_UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'bottle', 'can', 'pack'] as const;

const CUSTOM_UNITS_STORAGE_KEY = 'stockpulse_custom_units_v1';
const ITEM_UNIT_OVERRIDES_STORAGE_KEY = 'stockpulse_item_unit_overrides_v1';
const ITEM_CATEGORY_OVERRIDES_STORAGE_KEY = 'stockpulse_item_category_overrides_v1';

type UnitChangeListener = () => void;

async function readStorage(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeStorage(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    } else {
      await SecureStore.setItemAsync(key, value);
    }
  } catch {
    // Non-blocking storage error
  }
}

class CustomUnitService {
  private customUnits: string[] = [];
  private itemUnitOverrides: Record<string, string> = {};
  private itemCategoryOverrides: Record<string, string> = {};
  private listeners: Set<UnitChangeListener> = new Set();
  private initialized = false;

  constructor() {
    this.loadSyncIfPossible();
  }

  private loadSyncIfPossible(): void {
    try {
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        const rawUnits = localStorage.getItem(CUSTOM_UNITS_STORAGE_KEY);
        if (rawUnits) {
          const parsed = JSON.parse(rawUnits);
          if (Array.isArray(parsed)) {
            this.customUnits = parsed.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
          }
        }
        const rawUnitMap = localStorage.getItem(ITEM_UNIT_OVERRIDES_STORAGE_KEY);
        if (rawUnitMap) {
          const parsed = JSON.parse(rawUnitMap);
          if (parsed && typeof parsed === 'object') {
            this.itemUnitOverrides = parsed;
          }
        }
        const rawCatMap = localStorage.getItem(ITEM_CATEGORY_OVERRIDES_STORAGE_KEY);
        if (rawCatMap) {
          const parsed = JSON.parse(rawCatMap);
          if (parsed && typeof parsed === 'object') {
            this.itemCategoryOverrides = parsed;
          }
        }
        this.initialized = true;
      } else {
        void this.loadAsync();
      }
    } catch {
      // Ignore initial sync read failure
    }
  }

  public async loadAsync(): Promise<void> {
    if (this.initialized) return;
    try {
      const [rawUnits, rawUnitMap, rawCatMap] = await Promise.all([
        readStorage(CUSTOM_UNITS_STORAGE_KEY),
        readStorage(ITEM_UNIT_OVERRIDES_STORAGE_KEY),
        readStorage(ITEM_CATEGORY_OVERRIDES_STORAGE_KEY),
      ]);
      if (rawUnits) {
        const parsed = JSON.parse(rawUnits);
        if (Array.isArray(parsed)) {
          this.customUnits = parsed.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
        }
      }
      if (rawUnitMap) {
        const parsed = JSON.parse(rawUnitMap);
        if (parsed && typeof parsed === 'object') {
          this.itemUnitOverrides = parsed;
        }
      }
      if (rawCatMap) {
        const parsed = JSON.parse(rawCatMap);
        if (parsed && typeof parsed === 'object') {
          this.itemCategoryOverrides = parsed;
        }
      }
      this.initialized = true;
      this.notifyListeners();
    } catch {
      this.initialized = true;
    }
  }

  public subscribe(listener: UnitChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {
        // Ignore listener errors
      }
    });
  }

  public getAllUnitsSync(): string[] {
    const merged: string[] = [...DEFAULT_UNITS];
    const seenLower = new Set(merged.map((u) => u.toLowerCase()));
    for (const u of this.customUnits) {
      if (!seenLower.has(u.toLowerCase())) {
        merged.push(u);
        seenLower.add(u.toLowerCase());
      }
    }
    return merged;
  }

  public async getAllUnits(): Promise<string[]> {
    await this.loadAsync();
    return this.getAllUnitsSync();
  }

  public isCustomUnit(unit: string): boolean {
    const clean = unit.trim().toLowerCase();
    return !(DEFAULT_UNITS as readonly string[]).some((d) => d.toLowerCase() === clean);
  }

  public async addCustomUnit(name: string): Promise<string> {
    await this.loadAsync();
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Unit name is required');
    }

    const existing = this.getAllUnitsSync().find(
      (u) => u.toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) {
      return existing;
    }

    this.customUnits = [...this.customUnits, trimmed];
    await writeStorage(CUSTOM_UNITS_STORAGE_KEY, JSON.stringify(this.customUnits));
    this.notifyListeners();
    return trimmed;
  }

  public async removeCustomUnit(name: string): Promise<void> {
    await this.loadAsync();
    const clean = name.trim().toLowerCase();
    this.customUnits = this.customUnits.filter((u) => u.toLowerCase() !== clean);
    await writeStorage(CUSTOM_UNITS_STORAGE_KEY, JSON.stringify(this.customUnits));
    this.notifyListeners();
  }

  public setItemUnitOverride(itemId: string | undefined, sku: string | undefined, unit: string): void {
    const trimmed = unit.trim();
    if (!trimmed) return;
    if (itemId) this.itemUnitOverrides[itemId] = trimmed;
    if (sku) this.itemUnitOverrides[sku.toUpperCase()] = trimmed;
    void writeStorage(ITEM_UNIT_OVERRIDES_STORAGE_KEY, JSON.stringify(this.itemUnitOverrides));
  }

  public getItemUnitOverride(itemId?: string, sku?: string): string | undefined {
    if (itemId && this.itemUnitOverrides[itemId]) return this.itemUnitOverrides[itemId];
    if (sku && this.itemUnitOverrides[sku.toUpperCase()]) return this.itemUnitOverrides[sku.toUpperCase()];
    return undefined;
  }

  public setItemCategoryOverride(itemId: string | undefined, sku: string | undefined, category: string): void {
    const trimmed = category.trim();
    if (!trimmed) return;
    if (itemId) this.itemCategoryOverrides[itemId] = trimmed;
    if (sku) this.itemCategoryOverrides[sku.toUpperCase()] = trimmed;
    void writeStorage(ITEM_CATEGORY_OVERRIDES_STORAGE_KEY, JSON.stringify(this.itemCategoryOverrides));
  }

  public getItemCategoryOverride(itemId?: string, sku?: string): string | undefined {
    if (itemId && this.itemCategoryOverrides[itemId]) return this.itemCategoryOverrides[itemId];
    if (sku && this.itemCategoryOverrides[sku.toUpperCase()]) return this.itemCategoryOverrides[sku.toUpperCase()];
    return undefined;
  }
}

export const customUnitService = new CustomUnitService();
