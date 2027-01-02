import { SupportedLanguage } from '@/i18n/types';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type UpperGroupDomain = 'food' | 'drinks' | 'non_food';

export interface UpperGroupDefinition {
  id: string;
  domain: UpperGroupDomain;
  type: UpperGroupDomain;
  parentId?: string | null;
  isCustom?: boolean;
  labels: Record<SupportedLanguage, string>;
  aliases: string[];
  defaultUnit?: string;
}

export type UpperGroup = UpperGroupDefinition;

const CUSTOM_GROUPS_STORAGE_KEY = 'stockpulse_custom_upper_groups_v1';
const HIDDEN_GROUPS_STORAGE_KEY = 'stockpulse_hidden_upper_groups_v1';

export const BUILTIN_UPPER_GROUPS: UpperGroupDefinition[] = [
  {
    id: 'drinks_soft',
    domain: 'drinks',
    type: 'drinks',
    parentId: null,
    defaultUnit: 'bottle',
    labels: {
      de: 'Alkoholfrei & Softdrinks',
      en: 'Soft Drinks & Water',
      fr: 'Boissons & Sans Alcool',
      es: 'Bebidas y Refrescos',
      it: 'Bevande e Analcolici',
    },
    aliases: [
      'drinks',
      'getränke',
      'getränke & alkoholfrei',
      'drinks & soft drinks',
      'soft drinks',
      'softs',
      'open softs',
      'water',
      'alkoholfreie getränke',
      'beverages',
      'coffee & beverages',
      'kaffee & getränke',
      'smoothies & juices',
      'wasser',
      'saft',
      'juice',
    ],
  },
  {
    id: 'drinks_beer_wine',
    domain: 'drinks',
    type: 'drinks',
    parentId: null,
    defaultUnit: 'L',
    labels: {
      de: 'Bier, Wein & Sekt',
      en: 'Beer, Wine & Sparkling',
      fr: 'Bière, Vin & Champagne',
      es: 'Cerveza, Vino y Cava',
      it: 'Birra, Vino e Spumante',
    },
    aliases: [
      'beer, wine & sparkling',
      'bier, wein & sekt',
      'beer & cider',
      'wine & spirits',
      'bier',
      'wein',
      'sekt',
      'beer',
      'wine',
      'prosecco',
    ],
  },
  {
    id: 'drinks_spirits_bar',
    domain: 'drinks',
    type: 'drinks',
    parentId: null,
    defaultUnit: 'L',
    labels: {
      de: 'Spirituosen & Bar',
      en: 'Spirits & Bar',
      fr: 'Spiritueux & Bar',
      es: 'Licores y Coctelería',
      it: 'Distillati e Bar',
    },
    aliases: [
      'spirits & bar',
      'spirituosen & bar',
      'spirituosen',
      'spirits',
      'cocktails & mixed',
      'cocktails',
      'bar',
    ],
  },
  {
    id: 'drinks_hot',
    domain: 'drinks',
    type: 'drinks',
    parentId: null,
    defaultUnit: 'kg',
    labels: {
      de: 'Kaffee, Tee & Heißgetränke',
      en: 'Coffee, Tea & Hot Drinks',
      fr: 'Café, Thé & Boissons Chaudes',
      es: 'Café, Té y Bebidas Calientes',
      it: 'Caffè, Tè e Bevande Calde',
    },
    aliases: [
      'coffee, tea & hot drinks',
      'kaffee, tee & heißgetränke',
      'hot coffee & espresso',
      'iced coffee & cold brew',
      'tea & chai',
      'kaffee',
      'tee',
      'coffee',
      'tea',
    ],
  },
  {
    id: 'meat',
    domain: 'food',
    type: 'food',
    parentId: null,
    defaultUnit: 'kg',
    labels: {
      de: 'Fleisch & Geflügel',
      en: 'Meat & Poultry',
      fr: 'Viandes & Volailles',
      es: 'Carnes y Aves',
      it: 'Carne e Pollame',
    },
    aliases: [
      'meat & poultry',
      'fleisch & geflügel',
      'viandes & volailles',
      'carnes y aves',
      'carne e pollame',
      'meat',
      'poultry',
      'fleisch',
      'main course',
      'burgers',
    ],
  },
  {
    id: 'seafood',
    domain: 'food',
    type: 'food',
    parentId: null,
    defaultUnit: 'kg',
    labels: {
      de: 'Fisch & Meeresfrüchte',
      en: 'Fish & Seafood',
      fr: 'Poissons & Fruits de Mer',
      es: 'Pescados y Mariscos',
      it: 'Pesce e Frutti di Mare',
    },
    aliases: [
      'fish & seafood',
      'fisch & meeresfrüchte',
      'poissons & fruits de mer',
      'pescados y mariscos',
      'pesce e frutti di mare',
      'seafood',
      'fish',
      'fisch',
    ],
  },
  {
    id: 'produce',
    domain: 'food',
    type: 'food',
    parentId: null,
    defaultUnit: 'kg',
    labels: {
      de: 'Obst, Gemüse & Frische',
      en: 'Fresh Produce & Veg',
      fr: 'Fruits & Légumes Frais',
      es: 'Frutas y Verduras Frescas',
      it: 'Frutta e Verdura Fresca',
    },
    aliases: [
      'fresh produce',
      'fresh produce & vegetables',
      'frische erzeugnisse',
      'frische erzeugnisse & gemüse',
      'fruits & légumes frais',
      'frutas y verduras frescas',
      'frutta e verdura fresca',
      'vegetables',
      'produce',
      'gemüse',
      'obst',
      'salads',
      'starters',
    ],
  },
  {
    id: 'dairy',
    domain: 'food',
    type: 'food',
    parentId: null,
    defaultUnit: 'L',
    labels: {
      de: 'Molkerei & Eier',
      en: 'Dairy & Eggs',
      fr: 'Produits Laitiers & Œufs',
      es: 'Lácteos y Huevos',
      it: 'Latticini e Uova',
    },
    aliases: [
      'dairy & eggs',
      'molkerei & eier',
      'produits laitiers & œufs',
      'lácteos y huevos',
      'latticini e uova',
      'dairy',
      'molkerei',
      'desserts',
      'breakfast',
    ],
  },
  {
    id: 'pantry',
    domain: 'food',
    type: 'food',
    parentId: null,
    defaultUnit: 'kg',
    labels: {
      de: 'Trockenlager & Vorrat',
      en: 'Pantry & Dry Goods',
      fr: 'Épicerie & Réserve Sèche',
      es: 'Despensa y Secos',
      it: 'Dispensa e Secco',
    },
    aliases: [
      'pantry & dry goods',
      'trockenlager & vorrat',
      'épicerie & réserve sèche',
      'despensa y secos',
      'dispensa e secco',
      'dry goods',
      'pantry',
      'general',
      'bakery',
      'sides & snacks',
    ],
  },
];

type GroupChangeListener = () => void;

class UpperGroupService {
  private customGroups: UpperGroupDefinition[] = [];
  private hiddenBuiltinIds: Set<string> = new Set();
  private listeners: Set<GroupChangeListener> = new Set();
  private initialized = false;

  constructor() {
    this.loadSyncIfPossible();
  }

  private loadSyncIfPossible(): void {
    try {
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(CUSTOM_GROUPS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.customGroups = parsed;
          }
        }
        const hiddenRaw = localStorage.getItem(HIDDEN_GROUPS_STORAGE_KEY);
        if (hiddenRaw) {
          const parsedHidden = JSON.parse(hiddenRaw);
          if (Array.isArray(parsedHidden)) {
            this.hiddenBuiltinIds = new Set(parsedHidden);
          }
        }
        this.initialized = true;
      } else {
        Promise.resolve().then(() => {
          void this.loadAsync();
        });
      }
    } catch {
      // ignore storage read error
    }
  }

  public async loadAsync(): Promise<void> {
    if (this.initialized) return;
    try {
      let raw: string | null = null;
      let hiddenRaw: string | null = null;
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        raw = localStorage.getItem(CUSTOM_GROUPS_STORAGE_KEY);
        hiddenRaw = localStorage.getItem(HIDDEN_GROUPS_STORAGE_KEY);
      } else {
        [raw, hiddenRaw] = await Promise.all([
          SecureStore.getItemAsync(CUSTOM_GROUPS_STORAGE_KEY),
          SecureStore.getItemAsync(HIDDEN_GROUPS_STORAGE_KEY),
        ]);
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.customGroups = parsed;
        }
      }
      if (hiddenRaw) {
        const parsedHidden = JSON.parse(hiddenRaw);
        if (Array.isArray(parsedHidden)) {
          this.hiddenBuiltinIds = new Set(parsedHidden);
        }
      }
      this.initialized = true;
      this.notifyListeners();
    } catch {
      this.initialized = true;
    }
  }

  private async persist(): Promise<void> {
    try {
      const serialized = JSON.stringify(this.customGroups);
      const hiddenSerialized = JSON.stringify(Array.from(this.hiddenBuiltinIds));
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        localStorage.setItem(CUSTOM_GROUPS_STORAGE_KEY, serialized);
        localStorage.setItem(HIDDEN_GROUPS_STORAGE_KEY, hiddenSerialized);
      } else {
        await Promise.all([
          SecureStore.setItemAsync(CUSTOM_GROUPS_STORAGE_KEY, serialized),
          SecureStore.setItemAsync(HIDDEN_GROUPS_STORAGE_KEY, hiddenSerialized),
        ]);
      }
    } catch {
      // ignore storage write error
    }
  }

  public subscribe(listener: GroupChangeListener): () => void {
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
        // ignore
      }
    });
  }

  public getAllGroupsSync(): UpperGroupDefinition[] {
    const visibleBuiltins = BUILTIN_UPPER_GROUPS.filter(
      (g) => !this.hiddenBuiltinIds.has(g.id)
    );
    return [...visibleBuiltins, ...this.customGroups];
  }

  public async getAllGroups(): Promise<UpperGroupDefinition[]> {
    await this.loadAsync();
    return this.getAllGroupsSync();
  }

  public getCustomGroups(): UpperGroupDefinition[] {
    return [...this.customGroups];
  }

  /**
   * Returns top-level groups (parentId == null) or direct children of a parent group
   */
  public getChildGroups(parentId: string | null = null): UpperGroupDefinition[] {
    const all = this.getAllGroupsSync();
    const idSet = new Set(all.map((g) => g.id));
    if (!parentId) {
      return all.filter((g) => !g.parentId || !idSet.has(g.parentId));
    }
    return all.filter((g) => g.parentId === parentId);
  }

  /**
   * Returns the full folder hierarchy trail from root to the given group (inclusive)
   */
  public getAncestors(groupId: string): UpperGroupDefinition[] {
    const all = this.getAllGroupsSync();
    const byId = new Map(all.map((g) => [g.id, g]));
    const trail: UpperGroupDefinition[] = [];
    const seen = new Set<string>();
    let current = byId.get(groupId);
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      trail.unshift(current);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return trail;
  }

  /**
   * Returns formatted folder path (e.g. "Wine > Red wine")
   */
  public getGroupPath(groupId: string, lang: SupportedLanguage = 'de'): string {
    const trail = this.getAncestors(groupId);
    if (trail.length === 0) return this.getGroupLabel(groupId, lang);
    return trail.map((g) => this.getGroupLabel(g, lang)).join(' › ');
  }

  /**
   * Returns flattened tree ordered parent -> children with nesting depth
   */
  public getGroupsTree(): Array<{ group: UpperGroupDefinition; depth: number }> {
    const result: Array<{ group: UpperGroupDefinition; depth: number }> = [];
    const visited = new Set<string>();

    const visit = (parentId: string | null, depth: number) => {
      const children = this.getChildGroups(parentId);
      for (const child of children) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        result.push({ group: child, depth });
        visit(child.id, depth + 1);
      }
    };

    visit(null, 0);
    return result;
  }

  /**
   * Returns the group ID plus all nested descendant subfolder IDs
   */
  public getDescendantIds(groupId: string): string[] {
    const ids: string[] = [groupId];
    const queue: string[] = [groupId];
    const seen = new Set<string>([groupId]);
    while (queue.length > 0) {
      const current = queue.shift()!;
      const children = this.getChildGroups(current);
      for (const child of children) {
        if (!seen.has(child.id)) {
          seen.add(child.id);
          ids.push(child.id);
          queue.push(child.id);
        }
      }
    }
    return ids;
  }

  public getGroupLabel(
    groupOrIdOrCategory: UpperGroupDefinition | string,
    lang: SupportedLanguage = 'de'
  ): string {
    if (!groupOrIdOrCategory) return '';
    if (typeof groupOrIdOrCategory === 'object') {
      return groupOrIdOrCategory.labels[lang] || groupOrIdOrCategory.labels.en;
    }
    const clean = groupOrIdOrCategory.trim().toLowerCase();
    const all = this.getAllGroupsSync();
    const found = all.find(
      (g) =>
        g.id.toLowerCase() === clean ||
        Object.values(g.labels).some((lbl) => lbl.toLowerCase() === clean) ||
        g.aliases.some((a) => a.toLowerCase() === clean)
    );
    if (found) {
      return found.labels[lang] || found.labels.en;
    }
    return groupOrIdOrCategory;
  }

  public translateCategory(category: string, lang: SupportedLanguage = 'de'): string {
    if (!category) return '';
    // Preserve folder path display if stored as "Parent › Child" or matching a child group
    const resolved = this.resolveGroup(category);
    if (resolved) {
      return resolved.parentId ? this.getGroupPath(resolved.id, lang) : this.getGroupLabel(resolved, lang);
    }
    return category;
  }

  public resolveGroup(categoryOrId: string): UpperGroupDefinition | undefined {
    if (!categoryOrId) return undefined;
    const clean = categoryOrId.trim().toLowerCase();
    const all = this.getAllGroupsSync();
    const exact = all.find(
      (g) =>
        g.id.toLowerCase() === clean ||
        Object.values(g.labels).some((lbl) => lbl.toLowerCase() === clean) ||
        g.aliases.some((a) => a.toLowerCase() === clean)
    );
    if (exact) return exact;
    // Also support path format like "Wine › Red wine" or "Wine > Red wine"
    if (clean.includes('›') || clean.includes('>')) {
      const leaf = clean.split(/[›>]/).pop()?.trim();
      if (leaf) {
        return all.find(
          (g) =>
            Object.values(g.labels).some((lbl) => lbl.toLowerCase() === leaf) ||
            g.aliases.some((a) => a.toLowerCase() === leaf)
        );
      }
    }
    return undefined;
  }

  /**
   * Matches an item's category string against a selected group ID/label OR any of its nested subfolders
   */
  public matchesGroup(itemCategory: string, selectedGroupIdOrLabel: string): boolean {
    if (!selectedGroupIdOrLabel || selectedGroupIdOrLabel === 'all') return true;
    const itemClean = (itemCategory || '').trim().toLowerCase();
    const selClean = selectedGroupIdOrLabel.trim().toLowerCase();
    if (itemClean === selClean) return true;

    const targetGroup = this.resolveGroup(selectedGroupIdOrLabel);
    const itemGroup = this.resolveGroup(itemCategory);

    if (targetGroup) {
      const descendantIds = new Set(this.getDescendantIds(targetGroup.id));
      if (itemGroup && descendantIds.has(itemGroup.id)) {
        return true;
      }
      const all = this.getAllGroupsSync();
      for (const g of all) {
        if (!descendantIds.has(g.id)) continue;
        if (
          g.id.toLowerCase() === itemClean ||
          Object.values(g.labels).some((l) => l.toLowerCase() === itemClean) ||
          g.aliases.some((a) => a.toLowerCase() === itemClean)
        ) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Creates a new user-defined Upper Group (Obergruppe) or Subfolder inside a parent folder
   */
  public async addCustomGroup(
    name: string,
    domain: UpperGroupDomain = 'drinks',
    defaultUnit: string = 'bottle',
    parentId?: string | null
  ): Promise<UpperGroupDefinition> {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Group name is required');
    }

    const parent = parentId ? this.resolveGroup(parentId) : undefined;
    const effectiveDomain = parent ? parent.domain : domain;

    // Only reuse existing group if it lives under the same parent
    const existingSameParent = this.getAllGroupsSync().find(
      (g) =>
        (g.parentId || null) === (parent?.id || null) &&
        Object.values(g.labels).some((l) => l.toLowerCase() === trimmed.toLowerCase())
    );
    if (existingSameParent) {
      return existingSameParent;
    }

    const id = `custom_${effectiveDomain}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newGroup: UpperGroupDefinition = {
      id,
      domain: effectiveDomain,
      type: effectiveDomain,
      parentId: parent?.id || null,
      isCustom: true,
      defaultUnit,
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
    this.notifyListeners();
    return newGroup;
  }

  /**
   * Deletes any Upper Group (custom or built-in) along with its nested subfolders
   */
  public async deleteGroup(id: string): Promise<void> {
    const toRemove = new Set(this.getDescendantIds(id));
    for (const gid of toRemove) {
      if (BUILTIN_UPPER_GROUPS.some((b) => b.id === gid)) {
        this.hiddenBuiltinIds.add(gid);
      }
    }
    this.customGroups = this.customGroups.filter((g) => !toRemove.has(g.id));
    await this.persist();
    this.notifyListeners();
  }

  public async removeCustomGroup(id: string): Promise<void> {
    await this.deleteGroup(id);
  }

  public async restoreBuiltinGroups(): Promise<void> {
    this.hiddenBuiltinIds.clear();
    await this.persist();
    this.notifyListeners();
  }
}

export const upperGroupService = new UpperGroupService();
