import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export interface GastronomyCalcParams {
  /** Overhead surcharge % (Gemeinkostenzuschlag) — e.g. 200 */
  overheadPct: number;
  /** Profit margin % (Gewinnzuschlag) — e.g. 30 */
  profitPct: number;
  /** Service charge % (Bedienungszuschlag) — e.g. 30 */
  servicePct: number;
  /** Value-added tax % (MwSt.) — e.g. 8.1 */
  vatPct: number;
  /** Guest-facing menu / ticket price (Kartenpreis), optional override */
  ticketPrice?: number | null;
}

export interface GastronomyCalcResult {
  /** Cost of goods sold / Wareneinsatz (100%) */
  costOfGoodsSold: number;
  /** Overhead surcharge % */
  overheadPct: number;
  /** Total cost % = 100 + overheadPct (e.g. 300%) */
  totalCostPct: number;
  /** Total cost / Selbstkosten = COGS * (100 + overheadPct) / 100 */
  totalCost: number;
  /** Profit margin % */
  profitPct: number;
  /** Base price for service charge % = 100 + profitPct (e.g. 130%) */
  basePriceForServicePct: number;
  /** Base price for service charge = totalCost * (100 + profitPct) / 100 */
  basePriceForService: number;
  /** Service charge % */
  servicePct: number;
  /** Net selling price % = 100 + servicePct (e.g. 130%) */
  netSellingPricePct: number;
  /** Net selling price = basePriceForService * (100 + servicePct) / 100 */
  netSellingPrice: number;
  /** VAT % */
  vatPct: number;
  /** Inclusive price % = 100 + vatPct (e.g. 108.10%) */
  inclusivePricePct: number;
  /** Inclusive (gross) price = netSellingPrice * (100 + vatPct) / 100 */
  inclusivePrice: number;
  /** Calculation factor = netSellingPrice / costOfGoodsSold */
  calculationFactor: number;
  /** Suggested rounded guest-facing ticket price (rounded up to nearest .00 or .50) */
  suggestedTicketPrice: number;
  /** Final ticket price (custom override or suggested) */
  ticketPrice: number;
}

/**
 * Exact progressive Swiss/DACH gastronomy price calculation matching client Excel specification:
 *   COGS (100%)
 *   + Overhead surcharge %     -> Total cost (100 + overhead%)
 *   + Profit margin %          -> Base price for service charge (100 + profit%)
 *   + Service charge %         -> Net selling price (100 + service%)
 *   + VAT %                    -> Inclusive price (100 + vat%)
 *   Calculation factor         = Net selling price / COGS
 *   Ticket price               = Guest-facing menu price
 */
export function computeGastronomyCalculation(
  costOfGoodsSold: number,
  params: GastronomyCalcParams
): GastronomyCalcResult {
  const cogs = Number.isFinite(costOfGoodsSold) && costOfGoodsSold > 0 ? costOfGoodsSold : 0;
  const overheadPct = Number.isFinite(params.overheadPct) ? Math.max(0, params.overheadPct) : 0;
  const profitPct = Number.isFinite(params.profitPct) ? Math.max(0, params.profitPct) : 0;
  const servicePct = Number.isFinite(params.servicePct) ? Math.max(0, params.servicePct) : 0;
  const vatPct = Number.isFinite(params.vatPct) ? Math.max(0, params.vatPct) : 0;

  const totalCostPct = 100 + overheadPct;
  const totalCost = (cogs * totalCostPct) / 100;

  const basePriceForServicePct = 100 + profitPct;
  const basePriceForService = (totalCost * basePriceForServicePct) / 100;

  const netSellingPricePct = 100 + servicePct;
  const netSellingPrice = (basePriceForService * netSellingPricePct) / 100;

  const inclusivePricePct = 100 + vatPct;
  const inclusivePrice = (netSellingPrice * inclusivePricePct) / 100;

  const calculationFactor = cogs > 0 ? netSellingPrice / cogs : 0;

  // Suggest rounding up to the nearest 0.50 (or whole unit when close, matching CHF 28.87 -> CHF 29.00)
  const suggestedTicketPrice =
    inclusivePrice > 0 ? Math.ceil(inclusivePrice * 2) / 2 : 0;

  const ticketPrice =
    params.ticketPrice !== undefined &&
    params.ticketPrice !== null &&
    Number.isFinite(params.ticketPrice)
      ? params.ticketPrice
      : suggestedTicketPrice;

  return {
    costOfGoodsSold: cogs,
    overheadPct,
    totalCostPct,
    totalCost,
    profitPct,
    basePriceForServicePct,
    basePriceForService,
    servicePct,
    netSellingPricePct,
    netSellingPrice,
    vatPct,
    inclusivePricePct,
    inclusivePrice,
    calculationFactor,
    suggestedTicketPrice,
    ticketPrice,
  };
}

/**
 * Exact compound ingredient line cost matching client Excel specification:
 *   base = convertedQty * unitCost
 *   trimmingsCost = base * (wastePct / 100)
 *   afterTrimmings = base + trimmingsCost
 *   cookingLossCost = afterTrimmings * (cookingLossPct / 100)
 *   totalLineCost = afterTrimmings + cookingLossCost
 */
export function computeIngredientLineCostBreakdown(
  convertedQty: number,
  unitCost: number,
  wastePct: number = 0,
  cookingLossPct: number = 0
): {
  baseCost: number;
  trimmingsCost: number;
  afterTrimmings: number;
  cookingLossCost: number;
  totalLineCost: number;
} {
  const safeQty = Number.isFinite(convertedQty) && convertedQty > 0 ? convertedQty : 0;
  const safeCost = Number.isFinite(unitCost) && unitCost > 0 ? unitCost : 0;
  const safeWaste = Number.isFinite(wastePct) && wastePct > 0 ? wastePct : 0;
  const safeCook = Number.isFinite(cookingLossPct) && cookingLossPct > 0 ? cookingLossPct : 0;

  const baseCost = safeQty * safeCost;
  const trimmingsCost = baseCost * (safeWaste / 100);
  const afterTrimmings = baseCost + trimmingsCost;
  const cookingLossCost = afterTrimmings * (safeCook / 100);
  const totalLineCost = afterTrimmings + cookingLossCost;

  return {
    baseCost,
    trimmingsCost,
    afterTrimmings,
    cookingLossCost,
    totalLineCost,
  };
}

const CALC_STORAGE_KEY = 'stockpulse_recipe_calculations_v1';

interface StoredCalculationsMap {
  defaults?: Omit<GastronomyCalcParams, 'ticketPrice'>;
  byRecipeId: Record<string, GastronomyCalcParams>;
}

class CalculationService {
  private cache: StoredCalculationsMap = { byRecipeId: {} };
  private loaded = false;

  public async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      let raw: string | null = null;
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        raw = localStorage.getItem(CALC_STORAGE_KEY);
      } else {
        raw = await SecureStore.getItemAsync(CALC_STORAGE_KEY);
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.cache = {
            defaults: parsed.defaults,
            byRecipeId: parsed.byRecipeId && typeof parsed.byRecipeId === 'object' ? parsed.byRecipeId : {},
          };
        }
      }
    } catch {
      // non-blocking
    }
  }

  private async persist(): Promise<void> {
    try {
      const serialized = JSON.stringify(this.cache);
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        localStorage.setItem(CALC_STORAGE_KEY, serialized);
      } else {
        await SecureStore.setItemAsync(CALC_STORAGE_KEY, serialized);
      }
    } catch {
      // non-blocking
    }
  }

  public async getForRecipe(
    recipeId: string,
    defaultVatPct: number = 8.1
  ): Promise<GastronomyCalcParams> {
    await this.load();
    const existing = this.cache.byRecipeId[recipeId];
    if (existing) return { ...existing };
    const defs = this.cache.defaults;
    return {
      overheadPct: defs?.overheadPct ?? 200,
      profitPct: defs?.profitPct ?? 30,
      servicePct: defs?.servicePct ?? 30,
      vatPct: defs?.vatPct ?? defaultVatPct,
      ticketPrice: null,
    };
  }

  public async saveForRecipe(
    recipeId: string,
    params: GastronomyCalcParams,
    saveAsDefaults: boolean = false
  ): Promise<void> {
    await this.load();
    this.cache.byRecipeId[recipeId] = { ...params };
    if (saveAsDefaults) {
      this.cache.defaults = {
        overheadPct: params.overheadPct,
        profitPct: params.profitPct,
        servicePct: params.servicePct,
        vatPct: params.vatPct,
      };
    }
    await this.persist();
  }
}

export const calculationService = new CalculationService();
