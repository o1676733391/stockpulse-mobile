export type AmountBasis = 'net' | 'gross';
export type WeightBasis = 'net' | 'gross';

export interface NetGrossAmountDetection {
  basis: AmountBasis;
  vatRatePct: number;
  confidence: number;
  reason: string;
}

export interface NetAmountCalculation {
  netAmount: number;
  grossAmount: number;
  taxAmount: number;
  vatRatePct: number;
  originalBasis: AmountBasis;
  wasConverted: boolean;
}

export interface NetQuantityCalculation {
  netQuantity: number;
  grossQuantity: number;
  tareWeight: number;
  originalBasis: WeightBasis;
  wasConverted: boolean;
}

const GROSS_KEYWORDS = [
  'brutto',
  'inkl. mwst',
  'inkl mwst',
  'inkl. ust',
  'inkl ust',
  'incl. vat',
  'incl vat',
  'including vat',
  'including tax',
  'gross',
  'ttc',
  'toutes taxes comprises',
  'iva incl',
  'iva inclusa',
  'iva incluida',
  'endpreis',
];

const NET_KEYWORDS = [
  'netto',
  'zzgl. mwst',
  'zzgl mwst',
  'zzgl. ust',
  'exkl. mwst',
  'exkl mwst',
  'excl. vat',
  'excl vat',
  'excluding vat',
  'net price',
  'net amount',
  'hors taxes',
  'sin iva',
  'iva esclusa',
];

const GROSS_WEIGHT_KEYWORDS = [
  'bruttogewicht',
  'brutto gewicht',
  'gross weight',
  'gross wt',
  'inkl. verpackung',
  'inkl. tara',
  'with packaging',
  'poids brut',
  'peso bruto',
  'peso lordo',
];

const NET_WEIGHT_KEYWORDS = [
  'nettogewicht',
  'netto gewicht',
  'abtropfgewicht',
  'net weight',
  'net wt',
  'drained weight',
  'poids net',
  'peso neto',
  'peso netto',
];

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/**
 * Determines whether a document or price input is Net (Netto / excl. VAT) or Gross (Brutto / incl. VAT),
 * inspecting explicit hints, numeric totals vs line item sums, and multilingual keywords.
 */
export function detectAmountBasis(params: {
  explicitBasis?: AmountBasis;
  rawText?: string;
  netTotal?: number;
  taxAmount?: number;
  grossTotal?: number;
  lineItemsSum?: number;
  defaultVatRatePct?: number;
}): NetGrossAmountDetection {
  const defaultVat = params.defaultVatRatePct ?? 7;

  // Compute effective VAT rate if totals are provided
  let inferredVat = defaultVat;
  if (
    typeof params.netTotal === 'number' &&
    params.netTotal > 0 &&
    typeof params.taxAmount === 'number' &&
    params.taxAmount >= 0
  ) {
    const rate = (params.taxAmount / params.netTotal) * 100;
    if (rate >= 0 && rate <= 35) {
      inferredVat = Math.round(rate * 10) / 10;
    }
  } else if (
    typeof params.netTotal === 'number' &&
    params.netTotal > 0 &&
    typeof params.grossTotal === 'number' &&
    params.grossTotal > params.netTotal
  ) {
    const rate = ((params.grossTotal - params.netTotal) / params.netTotal) * 100;
    if (rate >= 0 && rate <= 35) {
      inferredVat = Math.round(rate * 10) / 10;
    }
  }

  // 1. Explicit basis always takes precedence
  if (params.explicitBasis === 'net' || params.explicitBasis === 'gross') {
    return {
      basis: params.explicitBasis,
      vatRatePct: inferredVat,
      confidence: 1.0,
      reason: `Explicitly marked as ${params.explicitBasis.toUpperCase()}`,
    };
  }

  // 2. Mathematical reconciliation between line item sum and document net/gross totals
  if (
    typeof params.lineItemsSum === 'number' &&
    params.lineItemsSum > 0 &&
    typeof params.netTotal === 'number' &&
    typeof params.grossTotal === 'number' &&
    params.grossTotal > params.netTotal
  ) {
    const distToNet = Math.abs(params.lineItemsSum - params.netTotal) / Math.max(params.netTotal, 0.01);
    const distToGross = Math.abs(params.lineItemsSum - params.grossTotal) / Math.max(params.grossTotal, 0.01);

    if (distToGross <= 0.025 && distToGross < distToNet) {
      return {
        basis: 'gross',
        vatRatePct: inferredVat,
        confidence: 0.96,
        reason: 'Line items sum matches Gross total (incl. VAT)',
      };
    }
    if (distToNet <= 0.025 && distToNet < distToGross) {
      return {
        basis: 'net',
        vatRatePct: inferredVat,
        confidence: 0.96,
        reason: 'Line items sum matches Net subtotal (excl. VAT)',
      };
    }
  }

  // 3. Keyword analysis in document text / description
  const text = (params.rawText || '').toLowerCase();
  if (text) {
    const hasGross = GROSS_KEYWORDS.some((kw) => text.includes(kw));
    const hasNet = NET_KEYWORDS.some((kw) => text.includes(kw));

    // Look for explicit VAT rate in text e.g. "19% MwSt" or "7% VAT"
    const vatMatch = text.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*%\s*(?:mwst|ust|vat|tva|iva)/i);
    if (vatMatch) {
      const parsedRate = parseFloat(vatMatch[1].replace(',', '.'));
      if (!isNaN(parsedRate) && parsedRate >= 0 && parsedRate <= 35) {
        inferredVat = parsedRate;
      }
    }

    if (hasGross && !hasNet) {
      return {
        basis: 'gross',
        vatRatePct: inferredVat,
        confidence: 0.9,
        reason: 'Detected gross/incl.-VAT indicator in document text',
      };
    }
    if (hasNet && !hasGross) {
      return {
        basis: 'net',
        vatRatePct: inferredVat,
        confidence: 0.9,
        reason: 'Detected net/excl.-VAT indicator in document text',
      };
    }
  }

  // 4. Default to Net for B2B wholesale invoices unless marked Gross
  return {
    basis: 'net',
    vatRatePct: inferredVat,
    confidence: 0.75,
    reason: 'Standard B2B net basis (excl. VAT)',
  };
}

/**
 * Always normalizes a monetary amount (unit cost or line total) into Net (excl. VAT).
 * If the input is Gross, deducts VAT: Net = Gross / (1 + vatRatePct / 100).
 */
export function calculateNetAmount(
  amount: number,
  basis: AmountBasis,
  vatRatePct: number = 7,
): NetAmountCalculation {
  const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const safeVat = Number.isFinite(vatRatePct) && vatRatePct >= 0 ? vatRatePct : 0;
  const divisor = 1 + safeVat / 100;

  if (basis === 'gross') {
    const netAmount = roundCurrency(safeAmount / divisor);
    const grossAmount = roundCurrency(safeAmount);
    const taxAmount = roundCurrency(grossAmount - netAmount);
    return {
      netAmount,
      grossAmount,
      taxAmount,
      vatRatePct: safeVat,
      originalBasis: 'gross',
      wasConverted: true,
    };
  }

  const netAmount = roundCurrency(safeAmount);
  const grossAmount = roundCurrency(netAmount * divisor);
  const taxAmount = roundCurrency(grossAmount - netAmount);
  return {
    netAmount,
    grossAmount,
    taxAmount,
    vatRatePct: safeVat,
    originalBasis: 'net',
    wasConverted: false,
  };
}

/**
 * Determines whether a weight/quantity text indicates Gross (incl. packaging/tare) or Net.
 * Also extracts explicit Net or Tare values if present in text (e.g. "Brutto 12kg / Netto 10kg").
 */
export function detectWeightBasis(
  rawText?: string,
  explicitBasis?: WeightBasis,
): { basis: WeightBasis; extractedNetQty?: number; extractedTare?: number } {
  const text = (rawText || '').toLowerCase();

  // Extract explicit net weight if both gross and net are printed, e.g. "netto 10,5 kg" or "net 5 kg"
  let extractedNetQty: number | undefined;
  const netQtyMatch = text.match(/(?:netto(?:gewicht)?|abtropfgewicht|net(?:\s*wt\.?|\s*weight)?)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i);
  if (netQtyMatch) {
    const parsed = parseFloat(netQtyMatch[1].replace(',', '.'));
    if (!isNaN(parsed) && parsed >= 0) {
      extractedNetQty = roundQuantity(parsed);
    }
  }

  let extractedTare: number | undefined;
  const tareMatch = text.match(/(?:tara|tare)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i);
  if (tareMatch) {
    const parsed = parseFloat(tareMatch[1].replace(',', '.'));
    if (!isNaN(parsed) && parsed >= 0) {
      extractedTare = roundQuantity(parsed);
    }
  }

  if (explicitBasis === 'net' || explicitBasis === 'gross') {
    return { basis: explicitBasis, extractedNetQty, extractedTare };
  }

  if (GROSS_WEIGHT_KEYWORDS.some((kw) => text.includes(kw)) && !extractedNetQty) {
    return { basis: 'gross', extractedNetQty, extractedTare };
  }

  if (NET_WEIGHT_KEYWORDS.some((kw) => text.includes(kw)) || extractedNetQty !== undefined) {
    return { basis: 'net', extractedNetQty, extractedTare };
  }

  return { basis: 'net', extractedNetQty, extractedTare };
}

/**
 * Always normalizes a stock quantity / weight to its Net amount.
 * If the measurement is Gross (product + container/packaging), subtracts Tare weight.
 */
export function calculateNetQuantity(
  quantity: number,
  basis: WeightBasis,
  tareWeight: number = 0,
): NetQuantityCalculation {
  const safeQty = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;
  const safeTare = Number.isFinite(tareWeight) && tareWeight > 0 ? tareWeight : 0;

  if (basis === 'gross') {
    const netQuantity = Math.max(0, roundQuantity(safeQty - safeTare));
    return {
      netQuantity,
      grossQuantity: roundQuantity(safeQty),
      tareWeight: roundQuantity(safeTare),
      originalBasis: 'gross',
      wasConverted: safeTare > 0,
    };
  }

  return {
    netQuantity: roundQuantity(safeQty),
    grossQuantity: roundQuantity(safeQty + safeTare),
    tareWeight: roundQuantity(safeTare),
    originalBasis: 'net',
    wasConverted: false,
  };
}
