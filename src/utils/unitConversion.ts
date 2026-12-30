/**
 * Unit conversion helpers for F&B recipe ingredients and inventory valuation.
 * Converts between weight (kg, g), volume (L, dl, cl, ml, 75cl, 37.5cl, etc.),
 * and maps custom units to backend-compatible enum values when needed.
 */

export const RECIPE_STANDARD_UNITS = [
  'kg',
  'g',
  'L',
  'cl',
  'ml',
  'pcs',
  'portion',
  'bottle',
  'can',
  'pack',
  'box',
] as const;

export const BACKEND_RECIPE_UNITS = new Set<string>([
  'kg',
  'g',
  'L',
  'ml',
  'pcs',
  'pack',
  'box',
  'can',
  'bottle',
  'portion',
]);

interface UnitDimension {
  family: 'weight' | 'volume';
  toBase: number; // grams for weight, milliliters for volume
}

function parseUnitDimension(unit?: string): UnitDimension | null {
  if (!unit) return null;
  const raw = unit.trim().toLowerCase().replace(',', '.');

  if (raw === 'kg' || raw === 'kilogram' || raw === 'kilogramm') {
    return { family: 'weight', toBase: 1000 };
  }
  if (raw === 'g' || raw === 'gr' || raw === 'gram' || raw === 'gramm') {
    return { family: 'weight', toBase: 1 };
  }
  if (raw === 'mg') {
    return { family: 'weight', toBase: 0.001 };
  }
  if (raw === 'l' || raw === 'lt' || raw === 'liter' || raw === 'litre') {
    return { family: 'volume', toBase: 1000 };
  }
  if (raw === 'dl') {
    return { family: 'volume', toBase: 100 };
  }
  if (raw === 'cl') {
    return { family: 'volume', toBase: 10 };
  }
  if (raw === 'ml') {
    return { family: 'volume', toBase: 1 };
  }

  // Handle sized bottle/container units like "75cl", "37.5cl", "500ml", "0.75l", "1.5l", "500g"
  const sizedMatch = raw.match(/^(\d+(?:\.\d+)?)\s*(kg|g|l|dl|cl|ml)$/);
  if (sizedMatch) {
    const amount = parseFloat(sizedMatch[1]);
    const suffix = sizedMatch[2];
    if (Number.isFinite(amount) && amount > 0) {
      const base = parseUnitDimension(suffix);
      if (base) {
        return { family: base.family, toBase: amount * base.toBase };
      }
    }
  }

  return null;
}

/**
 * Converts `quantity` expressed in `fromUnit` into `toUnit`.
 * If the units are identical or belong to different physical families (e.g. pcs vs kg),
 * returns `quantity` unchanged.
 */
export function convertUnitQuantity(
  quantity: number,
  fromUnit?: string,
  toUnit?: string
): number {
  if (!Number.isFinite(quantity)) return 0;
  if (!fromUnit || !toUnit) return quantity;
  if (fromUnit.trim().toLowerCase() === toUnit.trim().toLowerCase()) {
    return quantity;
  }

  const fromDim = parseUnitDimension(fromUnit);
  const toDim = parseUnitDimension(toUnit);
  if (fromDim && toDim && fromDim.family === toDim.family && toDim.toBase > 0) {
    return (quantity * fromDim.toBase) / toDim.toBase;
  }

  return quantity;
}

/**
 * Converts a recipe ingredient's quantity + unit into a backend-enum-safe unit & quantity
 * (while preserving the user's chosen display unit locally for non-enum units like `cl` or `75cl`).
 */
export function normalizeRecipeIngredientForBackend(
  quantity: number,
  unit: string
): { quantity: number; unit: string } {
  const trimmed = (unit || 'pcs').trim();
  if (BACKEND_RECIPE_UNITS.has(trimmed)) {
    return { quantity, unit: trimmed };
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'l') {
    return { quantity, unit: 'L' };
  }
  if (lower === 'cl') {
    return { quantity: Math.round(quantity * 10 * 10000) / 10000, unit: 'ml' };
  }
  if (lower === 'dl') {
    return { quantity: Math.round(quantity * 100 * 10000) / 10000, unit: 'ml' };
  }

  // Sized bottle/container units like "75cl", "37.5cl" -> map to 'bottle'
  if (/^\d+(?:[.,]\d+)?\s*(cl|ml|l)$/i.test(lower)) {
    return { quantity, unit: 'bottle' };
  }
  if (lower.includes('flasche') || lower.includes('bottle')) {
    return { quantity, unit: 'bottle' };
  }
  if (lower.includes('kiste') || lower.includes('box') || lower.includes('karton')) {
    return { quantity, unit: 'box' };
  }
  if (lower.includes('dose') || lower.includes('can')) {
    return { quantity, unit: 'can' };
  }
  if (lower.includes('pack') || lower.includes('bund')) {
    return { quantity, unit: 'pack' };
  }
  if (lower.includes('portion')) {
    return { quantity, unit: 'portion' };
  }

  return { quantity, unit: 'pcs' };
}
