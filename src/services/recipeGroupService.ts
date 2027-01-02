import { SupportedLanguage } from '@/i18n/types';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export interface RecipeGroup {
  id: string;
  parentId: string | null;
  isCustom?: boolean;
  labels: Record<SupportedLanguage, string>;
  aliases: string[];
}

const CUSTOM_RECIPE_GROUPS_KEY = 'stockpulse_recipe_groups_custom_v1';
const HIDDEN_RECIPE_GROUPS_KEY = 'stockpulse_recipe_groups_hidden_v1';

/**
 * Default hierarchical recipe categories supporting customer workflows such as:
 * Kitchen > Hot Kitchen > Pasta > Spaghetti Bolognese
 * Kitchen > Hot Kitchen > Beef > Entrecôte
 * Bar & Drinks > Wine > White wine / Red wine
 */
export const BUILTIN_RECIPE_GROUPS: RecipeGroup[] = [
  {
    id: 'rg_kitchen',
    parentId: null,
    labels: { de: 'Küche', en: 'Kitchen', fr: 'Cuisine', es: 'Cocina', it: 'Cucina' },
    aliases: ['kitchen', 'küche', 'food', 'speisen'],
  },
  {
    id: 'rg_hot_kitchen',
    parentId: 'rg_kitchen',
    labels: {
      de: 'Warme Küche',
      en: 'Hot Kitchen',
      fr: 'Cuisine Chaude',
      es: 'Cocina Caliente',
      it: 'Cucina Calda',
    },
    aliases: ['hot kitchen', 'warme küche'],
  },
  {
    id: 'rg_pasta',
    parentId: 'rg_hot_kitchen',
    labels: { de: 'Pasta', en: 'Pasta', fr: 'Pâtes', es: 'Pasta', it: 'Pasta' },
    aliases: ['pasta', 'teigwaren', 'nudeln', 'pâtes'],
  },
  {
    id: 'rg_pizza',
    parentId: 'rg_hot_kitchen',
    labels: { de: 'Pizza', en: 'Pizza', fr: 'Pizza', es: 'Pizza', it: 'Pizza' },
    aliases: ['pizza', 'pizzen', 'pizzas'],
  },
  {
    id: 'rg_beef',
    parentId: 'rg_hot_kitchen',
    labels: { de: 'Rind / Beef', en: 'Beef', fr: 'Bœuf', es: 'Carne de Res', it: 'Manzo' },
    aliases: ['beef', 'rind', 'rindfleisch', 'fleisch', 'meat', 'meat & poultry'],
  },
  {
    id: 'rg_main_course',
    parentId: 'rg_hot_kitchen',
    labels: {
      de: 'Hauptgerichte',
      en: 'Main Course',
      fr: 'Plats Principaux',
      es: 'Platos Principales',
      it: 'Piatti Principali',
    },
    aliases: ['main course', 'hauptgerichte', 'hauptspeisen', 'mains'],
  },
  {
    id: 'rg_fish_seafood',
    parentId: 'rg_hot_kitchen',
    labels: {
      de: 'Fisch & Meeresfrüchte',
      en: 'Fish & Seafood',
      fr: 'Poissons & Fruits de Mer',
      es: 'Pescados y Mariscos',
      it: 'Pesce e Frutti di Mare',
    },
    aliases: ['fish & seafood', 'fisch & meeresfrüchte', 'fish', 'fisch', 'seafood'],
  },
  {
    id: 'rg_burgers',
    parentId: 'rg_hot_kitchen',
    labels: { de: 'Burger', en: 'Burgers', fr: 'Burgers', es: 'Hamburguesas', it: 'Burger' },
    aliases: ['burgers', 'burger'],
  },
  {
    id: 'rg_cold_kitchen',
    parentId: 'rg_kitchen',
    labels: {
      de: 'Kalte Küche',
      en: 'Cold Kitchen',
      fr: 'Cuisine Froide',
      es: 'Cocina Fría',
      it: 'Cucina Fredda',
    },
    aliases: ['cold kitchen', 'kalte küche'],
  },
  {
    id: 'rg_starters',
    parentId: 'rg_cold_kitchen',
    labels: { de: 'Vorspeisen', en: 'Starters', fr: 'Entrées', es: 'Entrantes', it: 'Antipasti' },
    aliases: ['starters', 'vorspeisen', 'appetizers'],
  },
  {
    id: 'rg_salads',
    parentId: 'rg_cold_kitchen',
    labels: { de: 'Salate', en: 'Salads', fr: 'Salades', es: 'Ensaladas', it: 'Insalate' },
    aliases: ['salads', 'salate', 'salat'],
  },
  {
    id: 'rg_desserts',
    parentId: 'rg_cold_kitchen',
    labels: { de: 'Desserts', en: 'Desserts', fr: 'Desserts', es: 'Postres', it: 'Dolci' },
    aliases: ['desserts', 'dessert', 'nachspeisen', 'bakery', 'breakfast', 'sides & snacks'],
  },
  {
    id: 'rg_drinks',
    parentId: null,
    labels: {
      de: 'Bar & Getränke',
      en: 'Bar & Drinks',
      fr: 'Bar & Boissons',
      es: 'Bar y Bebidas',
      it: 'Bar e Bevande',
    },
    aliases: ['bar & drinks', 'bar & getränke', 'drinks', 'getränke', 'beverages'],
  },
  {
    id: 'rg_cocktails',
    parentId: 'rg_drinks',
    labels: {
      de: 'Cocktails & Spirituosen',
      en: 'Cocktails & Spirits',
      fr: 'Cocktails & Spiritueux',
      es: 'Cócteles y Licores',
      it: 'Cocktail e Distillati',
    },
    aliases: ['cocktails & mixed', 'cocktails & spirits', 'cocktails', 'spirits', 'bar'],
  },
  {
    id: 'rg_wine_beer',
    parentId: 'rg_drinks',
    labels: {
      de: 'Wein & Bier',
      en: 'Wine & Beer',
      fr: 'Vin & Bière',
      es: 'Vino y Cerveza',
      it: 'Vino e Birra',
    },
    aliases: ['wine & spirits', 'beer & cider', 'wine & beer', 'wein', 'bier', 'wine', 'beer'],
  },
  {
    id: 'rg_coffee_tea',
    parentId: 'rg_drinks',
    labels: {
      de: 'Kaffee, Tee & Softdrinks',
      en: 'Coffee, Tea & Soft Drinks',
      fr: 'Café, Thé & Sans Alcool',
      es: 'Café, Té y Refrescos',
      it: 'Caffè, Tè e Analcolici',
    },
    aliases: [
      'hot coffee & espresso',
      'iced coffee & cold brew',
      'hot drinks',
      'heißgetränke',
      'tea & chai',
      'smoothies & juices',
      'soft drinks',
      'coffee',
      'kaffee',
      'tee',
    ],
  },
];

type Listener = () => void;

class RecipeGroupService {
  private customGroups: RecipeGroup[] = [];
  private hiddenIds: Set<string> = new Set();
  private listeners: Set<Listener> = new Set();
  private initialized = false;

  constructor() {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(CUSTOM_RECIPE_GROUPS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) this.customGroups = parsed;
        }
        const hiddenRaw = localStorage.getItem(HIDDEN_RECIPE_GROUPS_KEY);
        if (hiddenRaw) {
          const parsedHidden = JSON.parse(hiddenRaw);
          if (Array.isArray(parsedHidden)) this.hiddenIds = new Set(parsedHidden);
        }
        this.initialized = true;
      } catch {
        // ignore
      }
    } else {
      Promise.resolve().then(() => {
        void this.loadAsync();
      });
    }
  }

  public async loadAsync(): Promise<void> {
    if (this.initialized) return;
    try {
      let raw: string | null = null;
      let hiddenRaw: string | null = null;
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        raw = localStorage.getItem(CUSTOM_RECIPE_GROUPS_KEY);
        hiddenRaw = localStorage.getItem(HIDDEN_RECIPE_GROUPS_KEY);
      } else {
        [raw, hiddenRaw] = await Promise.all([
          SecureStore.getItemAsync(CUSTOM_RECIPE_GROUPS_KEY),
          SecureStore.getItemAsync(HIDDEN_RECIPE_GROUPS_KEY),
        ]);
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.customGroups = parsed;
      }
      if (hiddenRaw) {
        const parsedHidden = JSON.parse(hiddenRaw);
        if (Array.isArray(parsedHidden)) this.hiddenIds = new Set(parsedHidden);
      }
      this.initialized = true;
      this.notify();
    } catch {
      this.initialized = true;
    }
  }

  private async persist(): Promise<void> {
    try {
      const serialized = JSON.stringify(this.customGroups);
      const hiddenSerialized = JSON.stringify(Array.from(this.hiddenIds));
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        localStorage.setItem(CUSTOM_RECIPE_GROUPS_KEY, serialized);
        localStorage.setItem(HIDDEN_RECIPE_GROUPS_KEY, hiddenSerialized);
      } else {
        await Promise.all([
          SecureStore.setItemAsync(CUSTOM_RECIPE_GROUPS_KEY, serialized),
          SecureStore.setItemAsync(HIDDEN_RECIPE_GROUPS_KEY, hiddenSerialized),
        ]);
      }
    } catch {
      // non-blocking
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
  }

  public getAllGroupsSync(): RecipeGroup[] {
    const visibleBuiltins = BUILTIN_RECIPE_GROUPS.filter((g) => !this.hiddenIds.has(g.id));
    return [...visibleBuiltins, ...this.customGroups];
  }

  public async getAllGroups(): Promise<RecipeGroup[]> {
    await this.loadAsync();
    return this.getAllGroupsSync();
  }

  public getChildGroups(parentId: string | null = null): RecipeGroup[] {
    const all = this.getAllGroupsSync();
    const idSet = new Set(all.map((g) => g.id));
    if (!parentId) {
      return all.filter((g) => !g.parentId || !idSet.has(g.parentId));
    }
    return all.filter((g) => g.parentId === parentId);
  }

  public getGroupLabel(groupOrId: RecipeGroup | string, lang: SupportedLanguage = 'de'): string {
    if (!groupOrId) return '';
    if (typeof groupOrId === 'object') {
      return groupOrId.labels[lang] || groupOrId.labels.en;
    }
    const found = this.resolveGroup(groupOrId);
    if (found) {
      return found.labels[lang] || found.labels.en;
    }
    return groupOrId;
  }

  public getAncestors(groupId: string): RecipeGroup[] {
    const all = this.getAllGroupsSync();
    const byId = new Map(all.map((g) => [g.id, g]));
    const trail: RecipeGroup[] = [];
    const seen = new Set<string>();
    let cur = byId.get(groupId);
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      trail.unshift(cur);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return trail;
  }

  public getGroupPath(groupIdOrCategory: string, lang: SupportedLanguage = 'de'): string {
    const resolved = this.resolveGroup(groupIdOrCategory);
    if (!resolved) return groupIdOrCategory;
    return this.getAncestors(resolved.id)
      .map((g) => this.getGroupLabel(g, lang))
      .join(' › ');
  }

  public getGroupsTree(): Array<{ group: RecipeGroup; depth: number }> {
    const result: Array<{ group: RecipeGroup; depth: number }> = [];
    const visited = new Set<string>();
    const visit = (parentId: string | null, depth: number) => {
      for (const child of this.getChildGroups(parentId)) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        result.push({ group: child, depth });
        visit(child.id, depth + 1);
      }
    };
    visit(null, 0);
    return result;
  }

  public getDescendantIds(groupId: string): string[] {
    const ids: string[] = [groupId];
    const queue: string[] = [groupId];
    const seen = new Set<string>([groupId]);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const child of this.getChildGroups(cur)) {
        if (!seen.has(child.id)) {
          seen.add(child.id);
          ids.push(child.id);
          queue.push(child.id);
        }
      }
    }
    return ids;
  }

  public resolveGroup(categoryOrId?: string | null): RecipeGroup | undefined {
    if (!categoryOrId) return undefined;
    const clean = categoryOrId.trim().toLowerCase();
    const all = this.getAllGroupsSync();
    const exact = all.find(
      (g) =>
        g.id.toLowerCase() === clean ||
        Object.values(g.labels).some((l) => l.toLowerCase() === clean) ||
        g.aliases.some((a) => a.toLowerCase() === clean)
    );
    if (exact) return exact;

    if (clean.includes('›') || clean.includes('>')) {
      const leaf = clean.split(/[›>]/).pop()?.trim();
      if (leaf) {
        return all.find(
          (g) =>
            Object.values(g.labels).some((l) => l.toLowerCase() === leaf) ||
            g.aliases.some((a) => a.toLowerCase() === leaf)
        );
      }
    }
    return undefined;
  }

  public matchesGroup(recipeCategory: string, selectedGroupId: string | null): boolean {
    if (!selectedGroupId || selectedGroupId === 'all') return true;
    const target = this.resolveGroup(selectedGroupId);
    const recCatClean = (recipeCategory || '').trim().toLowerCase();
    if (!target) {
      return recCatClean === selectedGroupId.trim().toLowerCase();
    }

    const descendantIds = new Set(this.getDescendantIds(target.id));
    const recipeGroup = this.resolveGroup(recipeCategory);
    if (recipeGroup && descendantIds.has(recipeGroup.id)) {
      return true;
    }
    const all = this.getAllGroupsSync();
    for (const g of all) {
      if (!descendantIds.has(g.id)) continue;
      if (
        g.id.toLowerCase() === recCatClean ||
        Object.values(g.labels).some((l) => l.toLowerCase() === recCatClean) ||
        g.aliases.some((a) => a.toLowerCase() === recCatClean)
      ) {
        return true;
      }
    }
    return false;
  }

  public async addGroup(name: string, parentId: string | null = null): Promise<RecipeGroup> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Group name is required');
    const parent = parentId ? this.resolveGroup(parentId) : undefined;

    const existing = this.getAllGroupsSync().find(
      (g) =>
        (g.parentId || null) === (parent?.id || null) &&
        Object.values(g.labels).some((l) => l.toLowerCase() === trimmed.toLowerCase())
    );
    if (existing) return existing;

    const newGroup: RecipeGroup = {
      id: `rg_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      parentId: parent?.id || null,
      isCustom: true,
      labels: {
        de: trimmed,
        en: trimmed,
        fr: trimmed,
        es: trimmed,
        it: trimmed,
      },
      aliases: [trimmed.toLowerCase()],
    };

    this.customGroups = [...this.customGroups, newGroup];
    await this.persist();
    this.notify();
    return newGroup;
  }

  public async deleteGroup(id: string): Promise<void> {
    const toRemove = new Set(this.getDescendantIds(id));
    for (const gid of toRemove) {
      if (BUILTIN_RECIPE_GROUPS.some((b) => b.id === gid)) {
        this.hiddenIds.add(gid);
      }
    }
    this.customGroups = this.customGroups.filter((g) => !toRemove.has(g.id));
    await this.persist();
    this.notify();
  }
}

export const recipeGroupService = new RecipeGroupService();
