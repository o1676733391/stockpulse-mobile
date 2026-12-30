import { InventoryItem } from '@/types/inventory';
import { mockInventoryItems } from '@/mocks/inventoryMockData';
import {
  apiClient,
  getActiveStoreId,
  logDebugFallback,
  setActiveStoreId,
} from './apiClient';
import { supabase } from './supabaseClient';
import { customUnitService } from './customUnitService';
import { upperGroupService } from './upperGroupService';

export interface IInventoryService {
  getItems(category?: string, status?: string, search?: string): Promise<InventoryItem[]>;
  getItemById(id: string): Promise<InventoryItem | null>;
  adjustStock(itemId: string, delta: number, reason?: string, note?: string, batchId?: string): Promise<void>;
  createItem(item: Partial<InventoryItem>): Promise<InventoryItem>;
  updateItem(id: string, item: Partial<InventoryItem>): Promise<InventoryItem>;
  archiveItem(id: string): Promise<void>;
  deleteItem(id: string): Promise<void>;
  getCategories(): Promise<Array<{ id: string; name: string }>>;
  bulkImportItems(items: Array<Partial<InventoryItem>>): Promise<number>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value?: string | null): value is string {
  return Boolean(value && UUID_REGEX.test(value.trim()));
}

const VALID_BACKEND_UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'can', 'bottle', 'pack'] as const;
type BackendUnit = (typeof VALID_BACKEND_UNITS)[number];

export function normalizeUnitForBackend(unit?: string): BackendUnit {
  const raw = (unit || '').trim();
  if ((VALID_BACKEND_UNITS as readonly string[]).includes(raw)) {
    return raw as BackendUnit;
  }
  const lower = raw.toLowerCase();
  if (lower === 'l' || lower === 'liter' || lower === 'litre' || lower === 'lt') return 'L';
  if (lower === 'ml' || lower === 'cl') return 'ml';
  if (/^\d+([.,]\d+)?\s*(cl|ml|l)$/.test(lower)) return 'bottle';
  if (lower === 'kg' || lower === 'kilogram' || lower === 'kilo') return 'kg';
  if (lower === 'g' || lower === 'gr' || lower === 'gram' || lower === 'gramm') return 'g';
  if (lower === 'bottle' || lower === 'flasche' || lower === 'flaschen' || lower === 'btl' || lower === 'fl') {
    return 'bottle';
  }
  if (lower === 'can' || lower === 'dose' || lower === 'dosen') return 'can';
  if (
    lower === 'pack' ||
    lower === 'crate' ||
    lower === 'kiste' ||
    lower === 'sack' ||
    lower === 'canister' ||
    lower === 'kanister' ||
    lower === 'keg' ||
    lower === 'fass' ||
    lower === 'box' ||
    lower === 'carton' ||
    lower === 'karton'
  ) {
    return 'pack';
  }
  return 'pcs';
}

const VALID_REASON_CODES = [
  'SPOILAGE_TRIM_LOSS',
  'PREPARATION_WASTE',
  'STORAGE_FAILURE',
  'UNRECORDED_USAGE',
  'SUPPLIER_SHORTAGE',
  'MANUAL_CORRECTION',
] as const;

export function normalizeAdjustmentReasonCode(reason?: string): string {
  if (!reason) return 'MANUAL_CORRECTION';
  const upper = reason.trim().toUpperCase();
  if ((VALID_REASON_CODES as readonly string[]).includes(upper)) {
    return upper;
  }
  const lower = reason.toLowerCase();
  if (lower.includes('spoil') || lower.includes('verderb') || lower.includes('expir') || lower.includes('mhd')) {
    return 'SPOILAGE_TRIM_LOSS';
  }
  if (lower.includes('waste') || lower.includes('prep') || lower.includes('bruch')) {
    return 'PREPARATION_WASTE';
  }
  if (lower.includes('storage') || lower.includes('kühl') || lower.includes('temp')) {
    return 'STORAGE_FAILURE';
  }
  if (lower.includes('shortage') || lower.includes('fehlmenge') || lower.includes('supplier')) {
    return 'SUPPLIER_SHORTAGE';
  }
  if (lower.includes('usage') || lower.includes('verbrauch')) {
    return 'UNRECORDED_USAGE';
  }
  return 'MANUAL_CORRECTION';
}

export function normalizeInventoryItem(raw: any): InventoryItem {
  if (!raw) return raw;
  const rawBatches = Array.isArray(raw.batches)
    ? raw.batches
    : Array.isArray(raw.inventory_batches)
    ? raw.inventory_batches
    : [];

  const batches = rawBatches.map((b: any) => ({
    id: b.id || b.batchNumber || b.batch_number || '',
    quantity: Number(b.quantity || 0),
    expiryDate: b.expiryDate || b.expiry_date || '',
    daysRemaining:
      b.daysRemaining !== undefined
        ? Number(b.daysRemaining)
        : b.expiry_date || b.expiryDate
        ? Math.ceil((new Date(b.expiry_date || b.expiryDate).getTime() - Date.now()) / 86400000)
        : 99,
  }));

  const transactions = Array.isArray(raw.recentTransactions || raw.transactions)
    ? (raw.recentTransactions || raw.transactions).map((t: any) => ({
        id: t.id || '',
        type: (t.type || t.transactionType || 'adjustment').toLowerCase(),
        date: t.date || t.createdAt || t.created_at || new Date().toISOString(),
        user: t.user || t.actorName || t.actor_name || 'Staff',
        delta: Number(t.delta || 0),
        note: t.note || t.notes || '',
      }))
    : [];

  const categoryFromJoin = Array.isArray(raw.categories)
    ? raw.categories[0]?.name
    : raw.categories?.name;

  const physicalStock = Number(raw.physicalStock ?? raw.physical_stock ?? 0);
  const theoreticalStock = Number(raw.theoreticalStock ?? raw.theoretical_stock ?? 0);
  const targetStock = Number(raw.targetStock ?? raw.target_stock ?? 0);
  const safetyStock = Number(raw.safetyStock ?? raw.safety_stock ?? 0);

  let status: InventoryItem['status'] = raw.status || 'healthy';
  if (targetStock <= 0 && status === 'overstock') {
    if (physicalStock <= 0) {
      status = 'critical';
    } else if (safetyStock > 0 && physicalStock < safetyStock) {
      status = 'low';
    } else {
      status = 'healthy';
    }
  }

  return {
    id: raw.id,
    name: raw.name || '',
    sku: raw.sku || '',
    category: raw.category || raw.categoryName || categoryFromJoin || 'General',
    unit: raw.unit || 'pcs',
    physicalStock,
    theoreticalStock,
    targetStock,
    safetyStock,
    costPerUnit: Number(raw.costPerUnit ?? raw.cost_per_unit ?? 0),
    supplierId: raw.supplierId || raw.supplier_id || '',
    storageArea: raw.storageArea || raw.storage_area || undefined,
    shelfLifeDays: raw.shelfLifeDays ?? raw.shelf_life_days ?? undefined,
    barcode: raw.barcode || undefined,
    status,
    batches,
    transactions,
  };
}

let localMockItems: InventoryItem[] = JSON.parse(JSON.stringify(mockInventoryItems));
const itemCategoryOverrides: Record<string, string> = {};
const locallyCreatedItems: InventoryItem[] = [];

async function ensureActiveStoreId(): Promise<string> {
  const existing = getActiveStoreId();
  if (isValidUuid(existing)) {
    return existing;
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) return existing;

    const { data: dbUser } = await supabase
      .from('users')
      .select('default_store_id')
      .eq('id', user.id)
      .maybeSingle();

    let resolvedStoreId: string = dbUser?.default_store_id || '';

    if (!isValidUuid(resolvedStoreId)) {
      const { data: assignment } = await supabase
        .from('user_store_assignments')
        .select('store_id')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .limit(1)
        .maybeSingle();
      if (assignment?.store_id) {
        resolvedStoreId = assignment.store_id;
      }
    }

    if (!isValidUuid(resolvedStoreId) && user.user_metadata?.store_id) {
      resolvedStoreId = String(user.user_metadata.store_id);
    }

    if (isValidUuid(resolvedStoreId)) {
      setActiveStoreId(resolvedStoreId);
      return resolvedStoreId;
    }
  } catch {
    // Non-blocking store resolution
  }

  return existing;
}

async function fetchItemsFromSupabase(storeId?: string): Promise<InventoryItem[] | null> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      return null;
    }

    const selectColumns = `
      id,
      store_id,
      sku,
      name,
      category_id,
      unit,
      physical_stock,
      theoretical_stock,
      target_stock,
      safety_stock,
      cost_per_unit,
      status,
      barcode,
      storage_area,
      shelf_life_days,
      version,
      created_at,
      updated_at,
      deleted_at,
      categories (
        id,
        name
      ),
      inventory_batches (
        id,
        batch_number,
        quantity,
        expiry_date,
        status
      )
    `;

    let rows: any[] | null = null;
    let queryError: any = null;

    if (isValidUuid(storeId)) {
      const res = await supabase
        .from('inventory_items')
        .select(selectColumns)
        .eq('store_id', storeId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(500);
      rows = res.data;
      queryError = res.error;
    }

    // If scoped store returned 0 rows (or no storeId was provided), query under RLS
    // so products registered in any store the authenticated user has access to are still found.
    if (!queryError && (!rows || rows.length === 0)) {
      const fallbackRes = await supabase
        .from('inventory_items')
        .select(selectColumns)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(500);
      if (!fallbackRes.error && Array.isArray(fallbackRes.data) && fallbackRes.data.length > 0) {
        rows = fallbackRes.data;
        const firstStoreId = fallbackRes.data[0]?.store_id;
        if (isValidUuid(firstStoreId) && !isValidUuid(getActiveStoreId())) {
          setActiveStoreId(firstStoreId);
        }
      }
    }

    if (queryError) {
      return null;
    }

    return (rows || []).map((raw) => {
      const item = normalizeInventoryItem(raw);
      const catOverride =
        itemCategoryOverrides[item.id] ||
        itemCategoryOverrides[item.sku] ||
        customUnitService.getItemCategoryOverride(item.id, item.sku);
      if (catOverride) {
        item.category = catOverride;
      }
      const unitOverride = customUnitService.getItemUnitOverride(item.id, item.sku);
      if (unitOverride) {
        item.unit = unitOverride;
      }
      return item;
    });
  } catch {
    return null;
  }
}

function applyClientFilters(
  items: InventoryItem[],
  category?: string,
  status?: string,
  search?: string,
): InventoryItem[] {
  let filtered = items;
  if (category && category !== 'All' && category !== 'All Items' && category !== 'all') {
    filtered = filtered.filter((i) => upperGroupService.matchesGroup(i.category, category));
  }
  if (status && status !== 'All' && status !== 'all') {
    filtered = filtered.filter((i) => i.status.toLowerCase() === status.toLowerCase());
  }
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q),
    );
  }
  return filtered;
}

function mergeLocalItems(serverItems: InventoryItem[]): InventoryItem[] {
  const merged = [...serverItems];
  const existingIds = new Set(merged.map((i) => i.id));
  const existingSkus = new Set(merged.map((i) => i.sku.toLowerCase()));
  for (const localItem of locallyCreatedItems) {
    if (!existingIds.has(localItem.id) && !existingSkus.has(localItem.sku.toLowerCase())) {
      merged.unshift(localItem);
    }
  }
  return merged;
}

export class RealInventoryService implements IInventoryService {
  async getItems(category?: string, status?: string, search?: string): Promise<InventoryItem[]> {
    const [storeId] = await Promise.all([ensureActiveStoreId(), customUnitService.loadAsync()]);

    try {
      const allRawItems: any[] = [];
      let page = 1;
      let hasNextPage = true;
      const maxPages = 20;

      while (hasNextPage && page <= maxPages) {
        const params = new URLSearchParams();
        params.append('page', String(page));
        params.append('limit', '100');
        if (isValidUuid(category)) params.append('categoryId', category);
        if (
          status &&
          ['healthy', 'low', 'critical', 'overstock'].includes(status.toLowerCase())
        ) {
          params.append('status', status.toLowerCase());
        }
        if (search && search.trim()) params.append('search', search.trim());

        const res = await apiClient.get<any>(`/inventory?${params.toString()}`);

        const pageList: any[] = Array.isArray(res)
          ? res
          : Array.isArray(res?.items)
          ? res.items
          : Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.data?.data)
          ? res.data.data
          : [];

        allRawItems.push(...pageList);

        const meta = res?.meta || res?.data?.meta;
        if (meta && meta.hasNextPage === true && pageList.length > 0) {
          page += 1;
        } else {
          hasNextPage = false;
        }
      }

      let normalized = allRawItems.map((raw) => {
        const item = normalizeInventoryItem(raw);
        const catOverride =
          itemCategoryOverrides[item.id] ||
          itemCategoryOverrides[item.sku] ||
          customUnitService.getItemCategoryOverride(item.id, item.sku);
        if (catOverride) {
          item.category = catOverride;
        }
        const unitOverride = customUnitService.getItemUnitOverride(item.id, item.sku);
        if (unitOverride) {
          item.unit = unitOverride;
        }
        return item;
      });

      // If REST API returned 0 items, verify directly against authenticated Supabase RLS
      // (protects against stale/mismatched store header context when products exist in DB)
      if (normalized.length === 0 && !search) {
        const supabaseItems = await fetchItemsFromSupabase(storeId);
        if (supabaseItems && supabaseItems.length > 0) {
          normalized = supabaseItems;
        }
      }

      const merged = mergeLocalItems(normalized);
      return applyClientFilters(merged, category, status, search);
    } catch (err) {
      logDebugFallback('InventoryService', '/inventory', err);

      // Direct authenticated Supabase fallback before giving up
      const supabaseItems = await fetchItemsFromSupabase(storeId);
      if (supabaseItems !== null) {
        const merged = mergeLocalItems(supabaseItems);
        return applyClientFilters(merged, category, status, search);
      }

      if (apiClient.isFallbackEnabled()) {
        return applyClientFilters([...locallyCreatedItems, ...localMockItems], category, status, search);
      }

      if (locallyCreatedItems.length > 0) {
        return applyClientFilters([...locallyCreatedItems], category, status, search);
      }

      throw err;
    }
  }

  async getItemById(id: string): Promise<InventoryItem | null> {
    await Promise.all([ensureActiveStoreId(), customUnitService.loadAsync()]);
    const applyOverrides = (item: InventoryItem): InventoryItem => {
      const catOverride =
        itemCategoryOverrides[item.id] ||
        itemCategoryOverrides[item.sku] ||
        customUnitService.getItemCategoryOverride(item.id, item.sku);
      if (catOverride) item.category = catOverride;
      const unitOverride = customUnitService.getItemUnitOverride(item.id, item.sku);
      if (unitOverride) item.unit = unitOverride;
      return item;
    };

    try {
      const res = await apiClient.get<any>(`/inventory/${id}`);
      return res ? applyOverrides(normalizeInventoryItem(res)) : null;
    } catch (err) {
      logDebugFallback('InventoryService', `/inventory/${id}`, err);
      try {
        const { data } = await supabase
          .from('inventory_items')
          .select('*, categories(id, name), inventory_batches(*)')
          .eq('id', id)
          .maybeSingle();
        if (data) {
          return applyOverrides(normalizeInventoryItem(data));
        }
      } catch {
        // Fallback below
      }
      if (apiClient.isFallbackEnabled()) {
        const found = localMockItems.find((i) => i.id === id);
        return found ? applyOverrides({ ...found }) : null;
      }
      return locallyCreatedItems.find((i) => i.id === id) || null;
    }
  }

  async adjustStock(
    itemId: string,
    delta: number,
    reason?: string,
    note?: string,
    batchId?: string,
  ): Promise<void> {
    await ensureActiveStoreId();
    const reasonCode = normalizeAdjustmentReasonCode(reason);
    const combinedNote =
      reason && reason.toUpperCase() !== reasonCode
        ? note
          ? `${reason}: ${note}`
          : reason
        : note;

    const payload: Record<string, any> = {
      delta: Number(delta),
      reasonCode,
    };
    if (combinedNote && combinedNote.trim()) {
      payload.note = combinedNote.trim().slice(0, 500);
    }
    if (isValidUuid(batchId)) {
      payload.batchId = batchId;
    }

    try {
      await apiClient.post(`/inventory/${itemId}/adjustments`, payload);
      const localIdx = locallyCreatedItems.findIndex((i) => i.id === itemId);
      if (localIdx !== -1) {
        locallyCreatedItems[localIdx].physicalStock = Math.max(
          0,
          locallyCreatedItems[localIdx].physicalStock + Number(delta),
        );
      }
    } catch (err) {
      logDebugFallback('InventoryService', `/inventory/${itemId}/adjustments`, err);
      if (apiClient.isFallbackEnabled()) {
        const idx = localMockItems.findIndex((i) => i.id === itemId);
        if (idx !== -1) {
          const item = localMockItems[idx];
          const newStock = Math.max(0, item.physicalStock + delta);
          item.physicalStock = newStock;
          item.transactions.unshift({
            id: `tx-${Date.now()}`,
            type: 'adjustment',
            date: new Date().toISOString(),
            user: 'Staff',
            delta,
            note: note || reason || 'Manual adjustment',
          });
        }
        return;
      }
      throw err;
    }
  }

  async createItem(item: Partial<InventoryItem>): Promise<InventoryItem> {
    await ensureActiveStoreId();
    const chosenCategory = item.category || 'General';
    const skuCode = (item.sku || `SKU-${Date.now().toString().slice(-5)}`).trim().toUpperCase();
    const initialStock = Math.max(0, Number(item.physicalStock ?? 0));
    const displayUnit = (item.unit || 'pcs').trim();
    const normalizedUnit = normalizeUnitForBackend(displayUnit);

    itemCategoryOverrides[skuCode] = chosenCategory;
    customUnitService.setItemCategoryOverride(undefined, skuCode, chosenCategory);
    if (customUnitService.isCustomUnit(displayUnit)) {
      customUnitService.setItemUnitOverride(undefined, skuCode, displayUnit);
    }

    // Build strict payload matching server CreateInventoryItemDto (forbidNonWhitelisted: true)
    const dtoPayload: Record<string, any> = {
      sku: skuCode,
      name: (item.name || 'New Item').trim(),
      unit: normalizedUnit,
      targetStock: Math.max(0, Number(item.targetStock ?? 0)),
      safetyStock: Math.max(0, Number(item.safetyStock ?? 0)),
      costPerUnit: Math.max(0, Number(item.costPerUnit ?? 0)),
      physicalStock: initialStock,
    };

    if (isValidUuid((item as any).categoryId)) {
      dtoPayload.categoryId = (item as any).categoryId;
    }
    if (isValidUuid(item.supplierId)) {
      dtoPayload.supplierId = item.supplierId;
    }
    if (item.barcode && item.barcode.trim()) {
      dtoPayload.barcode = item.barcode.trim().slice(0, 100);
    }
    if (item.storageArea && item.storageArea.trim()) {
      dtoPayload.storageArea = item.storageArea.trim().slice(0, 100);
    }
    if (item.shelfLifeDays !== undefined && Number(item.shelfLifeDays) >= 1) {
      dtoPayload.shelfLifeDays = Math.max(1, Math.round(Number(item.shelfLifeDays)));
    }

    try {
      let createdRaw: any;
      try {
        createdRaw = await apiClient.post<any>('/inventory', dtoPayload);
      } catch (postErr: any) {
        const status = Number(postErr?.status || 0);
        const msg = String(postErr?.message || '').toLowerCase();
        if (
          status === 400 &&
          (msg.includes('physicalstock') || msg.includes('should not exist'))
        ) {
          const { physicalStock: _omit, ...compatPayload } = dtoPayload;
          createdRaw = await apiClient.post<any>('/inventory', compatPayload);
        } else {
          throw postErr;
        }
      }
      const created = normalizeInventoryItem(createdRaw);
      created.category = chosenCategory;
      created.unit = displayUnit;
      itemCategoryOverrides[created.id] = chosenCategory;
      itemCategoryOverrides[created.sku] = chosenCategory;
      customUnitService.setItemCategoryOverride(created.id, created.sku, chosenCategory);
      if (customUnitService.isCustomUnit(displayUnit)) {
        customUnitService.setItemUnitOverride(created.id, created.sku, displayUnit);
      }

      // Backend POST /inventory initializes stock to 0; apply initial opening stock if > 0
      if (initialStock > 0 && Number(created.physicalStock || 0) === 0) {
        try {
          await this.adjustStock(
            created.id,
            initialStock,
            'MANUAL_CORRECTION',
            'Initial opening stock',
          );
          created.physicalStock = initialStock;
          created.theoreticalStock = initialStock;
          created.status =
            initialStock < created.safetyStock
              ? 'low'
              : created.targetStock > 0 && initialStock > created.targetStock * 1.5
              ? 'overstock'
              : 'healthy';
        } catch {
          // Non-blocking: item was already created
        }
      }

      locallyCreatedItems.unshift(created);
      return created;
    } catch (err) {
      logDebugFallback('InventoryService', '/inventory [POST]', err);
      if (apiClient.isFallbackEnabled()) {
        const newItem: InventoryItem = {
          id: `item-${Date.now()}`,
          name: dtoPayload.name,
          sku: skuCode,
          category: chosenCategory,
          unit: displayUnit,
          physicalStock: initialStock,
          theoreticalStock: initialStock,
          targetStock: dtoPayload.targetStock,
          safetyStock: dtoPayload.safetyStock,
          costPerUnit: dtoPayload.costPerUnit,
          supplierId: item.supplierId || '',
          status: initialStock <= 0 ? 'critical' : 'healthy',
          batches: item.batches || [],
          transactions: [],
        };
        itemCategoryOverrides[newItem.id] = chosenCategory;
        itemCategoryOverrides[newItem.sku] = chosenCategory;
        customUnitService.setItemCategoryOverride(newItem.id, newItem.sku, chosenCategory);
        if (customUnitService.isCustomUnit(displayUnit)) {
          customUnitService.setItemUnitOverride(newItem.id, newItem.sku, displayUnit);
        }
        locallyCreatedItems.unshift(newItem);
        localMockItems.unshift(newItem);
        return newItem;
      }
      throw err;
    }
  }

  async updateItem(id: string, item: Partial<InventoryItem>): Promise<InventoryItem> {
    await ensureActiveStoreId();
    if (item.category) {
      itemCategoryOverrides[id] = item.category;
      if (item.sku) itemCategoryOverrides[item.sku] = item.category;
      customUnitService.setItemCategoryOverride(id, item.sku, item.category);
    }
    const displayUnit = item.unit ? item.unit.trim() : undefined;
    if (displayUnit) {
      customUnitService.setItemUnitOverride(id, item.sku, displayUnit);
    }

    // Build strict payload matching server UpdateInventoryItemDto (forbidNonWhitelisted: true)
    const dtoPayload: Record<string, any> = {};
    if (item.name !== undefined) dtoPayload.name = item.name.trim();
    if (isValidUuid((item as any).categoryId)) dtoPayload.categoryId = (item as any).categoryId;
    if (isValidUuid(item.supplierId)) dtoPayload.supplierId = item.supplierId;
    if (displayUnit !== undefined) dtoPayload.unit = normalizeUnitForBackend(displayUnit);
    if (item.targetStock !== undefined) dtoPayload.targetStock = Math.max(0, Number(item.targetStock));
    if (item.safetyStock !== undefined) dtoPayload.safetyStock = Math.max(0, Number(item.safetyStock));
    if (item.costPerUnit !== undefined) dtoPayload.costPerUnit = Math.max(0, Number(item.costPerUnit));
    if (item.barcode !== undefined) dtoPayload.barcode = item.barcode.trim().slice(0, 100);
    if (item.storageArea !== undefined) dtoPayload.storageArea = item.storageArea.trim().slice(0, 100);
    if (item.shelfLifeDays !== undefined && Number(item.shelfLifeDays) >= 1) {
      dtoPayload.shelfLifeDays = Math.max(1, Math.round(Number(item.shelfLifeDays)));
    }
    if ((item as any).version !== undefined) dtoPayload.version = Number((item as any).version);

    try {
      const updatedRaw = await apiClient.patch<any>(`/inventory/${id}`, dtoPayload);
      const updated = normalizeInventoryItem(updatedRaw);
      if (item.category) {
        updated.category = item.category;
      } else {
        const catOverride =
          itemCategoryOverrides[id] || customUnitService.getItemCategoryOverride(id, updated.sku);
        if (catOverride) updated.category = catOverride;
      }
      if (displayUnit) {
        updated.unit = displayUnit;
      } else {
        const unitOverride = customUnitService.getItemUnitOverride(id, updated.sku);
        if (unitOverride) updated.unit = unitOverride;
      }
      const localIdx = locallyCreatedItems.findIndex((i) => i.id === id);
      if (localIdx !== -1) {
        locallyCreatedItems[localIdx] = { ...locallyCreatedItems[localIdx], ...item };
      }
      return updated;
    } catch (err) {
      logDebugFallback('InventoryService', `/inventory/${id} [PATCH]`, err);
      if (apiClient.isFallbackEnabled()) {
        const localIdx = locallyCreatedItems.findIndex((i) => i.id === id);
        if (localIdx !== -1) {
          locallyCreatedItems[localIdx] = { ...locallyCreatedItems[localIdx], ...item };
          return locallyCreatedItems[localIdx];
        }
        const idx = localMockItems.findIndex((i) => i.id === id);
        if (idx !== -1) {
          localMockItems[idx] = { ...localMockItems[idx], ...item };
          return localMockItems[idx];
        }
      }
      throw err;
    }
  }

  async archiveItem(id: string): Promise<void> {
    await ensureActiveStoreId();
    try {
      await apiClient.del(`/inventory/${id}`);
      const localIdx = locallyCreatedItems.findIndex((i) => i.id === id);
      if (localIdx !== -1) {
        locallyCreatedItems.splice(localIdx, 1);
      }
    } catch (err) {
      logDebugFallback('InventoryService', `/inventory/${id} [DELETE]`, err);
      if (apiClient.isFallbackEnabled()) {
        localMockItems = localMockItems.filter((i) => i.id !== id);
        return;
      }
      throw err;
    }
  }

  async deleteItem(id: string): Promise<void> {
    return this.archiveItem(id);
  }

  async bulkImportItems(items: Array<Partial<InventoryItem>>): Promise<number> {
    const existing = await this.getItems().catch(() => []);
    let count = 0;

    for (const item of items) {
      if (!item.name) continue;
      const skuUpper = (item.sku || '').trim().toUpperCase();
      const matched = existing.find(
        (ex) =>
          (skuUpper && ex.sku.toUpperCase() === skuUpper) ||
          ex.name.toLowerCase().trim() === item.name!.toLowerCase().trim(),
      );

      if (matched) {
        try {
          const targetQty = Number(item.physicalStock ?? matched.physicalStock);
          const delta = targetQty - Number(matched.physicalStock || 0);
          if (delta !== 0) {
            await this.adjustStock(
              matched.id,
              delta,
              'MANUAL_CORRECTION',
              'Updated via document import (NET)',
            );
          }
          if (item.costPerUnit !== undefined && item.costPerUnit > 0) {
            await this.updateItem(matched.id, {
              costPerUnit: item.costPerUnit,
              category: item.category || matched.category,
            });
          }
          count++;
        } catch (err) {
          logDebugFallback('InventoryService', 'bulkImportItem [update]', err);
        }
        continue;
      }

      try {
        await this.createItem(item);
        count++;
      } catch (err) {
        logDebugFallback('InventoryService', 'bulkImportItem [create]', err);
      }
    }
    return count;
  }

  async getCategories(): Promise<Array<{ id: string; name: string }>> {
    try {
      return await apiClient.get<Array<{ id: string; name: string }>>('/inventory/meta/categories');
    } catch (err) {
      logDebugFallback('InventoryService', '/inventory/meta/categories', err);
      if (apiClient.isFallbackEnabled()) {
        const set = new Set<string>();
        localMockItems.forEach((i) => set.add(i.category));
        return Array.from(set).map((cat) => ({ id: cat, name: cat }));
      }
      return [];
    }
  }
}

export const inventoryService: IInventoryService = new RealInventoryService();
