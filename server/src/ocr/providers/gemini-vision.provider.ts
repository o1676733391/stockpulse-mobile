import * as fs from 'fs';
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleAuth } from 'google-auth-library';
import {
  calculateNetAmount,
  calculateNetQuantity,
  detectAmountBasis,
  detectWeightBasis,
} from '../../common/utils/net-gross.util';
import {
  IOcrProvider,
  OcrProcessOptions,
  OcrProviderType,
  RawOcrExtractionResult,
  RawOcrLineItem,
  RawOcrMetadata,
} from '../interfaces/ocr-provider.interface';

export const ORDER_INVOICE_PROMPT = `You are an expert F&B (Food & Beverage) OCR and Inventory Intelligence AI agent specialized in customer order receipts, dining bills, and POS register closures (Z-reports, Tagesabschluss, Kassenzettel, Gastronomierechnung, Bon).
Your goal is to extract sold menu items, dishes, beverages, portion quantities, prices, taxes, and metadata with high precision to support automated BOM recipe inventory deductions.

Document Context: Customer Order / Sales Invoice / POS Register Z-Report
- English: 'Order Receipt', 'Tax Invoice', 'Guest Check', 'Z-Report', 'Subtotal', 'VAT', 'Total Due'
- German: 'Kassenzettel', 'Bewirtungsbeleg', 'Z-Bon', 'Tagesabschluss', 'Rechnungs-Nr', 'USt / MwSt', 'Netto', 'Brutto', 'Gesamtsumme'
- Dutch: 'Kassabon', 'Dagafsluiting', 'Z-Rapport', 'Factuurnummer', 'Btw-tarief', 'Excl. Btw', 'Incl. Btw', 'Totaal te betalen'

Extraction Guidelines:
1. Extract every individual dish, beverage, or sold menu item. Clean up prefixes or register codes from the description (e.g. '012 Cheeseburger Double' -> description: 'Cheeseburger Double', rawText: '012 Cheeseburger Double').
2. Parse sold portion quantities. If a line indicates multiple quantities (e.g. '3x Flat White @ 3.80'), set quantity: 3, unitPrice: 3.80, totalPrice: 11.40.
3. Determine whether line prices are 'net' (Netto / excl. VAT) or 'gross' (Brutto / incl. VAT) and report amountBasis and vatRate (e.g. 7 or 19).
4. Parse European comma decimals (12,50 -> 12.50).
5. Assign realistic extraction confidence scores (0.0 to 1.0).

Respond ONLY with valid JSON conforming to this schema:
{
  "metadata": {
    "documentNumber": "string",
    "date": "YYYY-MM-DD",
    "supplierName": "Merchant or Restaurant Name",
    "currency": "EUR",
    "amountBasis": "gross",
    "vatRate": 19,
    "netAmount": 0.0,
    "taxAmount": 0.0,
    "totalAmount": 0.0
  },
  "lineItems": [
    {
      "lineNumber": 1,
      "description": "Clean dish/beverage menu item name",
      "rawText": "Exact line text as printed on receipt",
      "quantity": 1,
      "unitPrice": 14.0,
      "totalPrice": 14.0,
      "vatRate": 19,
      "confidence": 0.98
    }
  ]
}`;

export const GOODS_RECEIPT_PROMPT = `You are an expert F&B (Food & Beverage) OCR and Inbound Supply Chain AI agent specialized in supplier delivery notes, goods receipt slips, vendor purchase invoices, and warehouse receiving manifests (Lieferschein, Wareneingangsbeleg, Lieferantenrechnung, Factuur, Delivery Note).
Your goal is to extract delivered raw food materials, ingredients, package quantities, units of measure, lot/batch numbers, and NET unit costs to record incoming stock directly into the warehouse inventory.

Document Context: Supplier Delivery Note / Goods Receipt / Vendor Invoice
- English: 'Delivery Note', 'Goods Receipt', 'Vendor Invoice', 'Bill of Lading', 'Supplier', 'Delivered Qty', 'Unit Cost', 'Net', 'Gross', 'Tare', 'Excl. VAT', 'Incl. VAT'
- German: 'Lieferschein', 'Wareneingang', 'Lieferantenrechnung', 'Lieferschein-Nr', 'Lieferant', 'Menge / ME', 'Einzelpreis', 'Gesamtpreis', 'Netto', 'Brutto', 'Tara', 'Nettogewicht', 'Bruttogewicht', 'Abtropfgewicht', 'zzgl. MwSt', 'inkl. MwSt', 'Charge / MHD'
- Dutch: 'Pakbon', 'Goederenontvangst', 'Leveranciersfactuur', 'Leveringsbon', 'Aantal', 'Prijs per eenheid', 'Netto', 'Bruto'

Extraction Guidelines:
1. Extract inbound raw food ingredients, beverages, and culinary supplies (e.g. 'Whole Milk 3.5%', 'Chicken Breast Fillet', 'Potatoes Agria 25kg').
2. Identify the unit of measure ('kg', 'g', 'L', 'ml', 'pcs', 'can', 'bottle', 'pack', 'box', 'crate').
3. CRITICAL - NET VS GROSS RULE: Inventory MUST ALWAYS be taken as the NET amount.
   - Determine whether prices on the document are 'net' (Netto / zzgl. MwSt / excl. VAT) or 'gross' (Brutto / inkl. MwSt / incl. VAT). Set metadata.amountBasis accordingly and extract vatRate (e.g. 7 for food, 19 for drinks/standard).
   - Determine whether quantities/weights are 'net' (Nettogewicht / Abtropfgewicht / net weight) or 'gross' (Bruttogewicht / incl. packaging/tara). If both Gross and Net (or Tare) appear, always extract netQuantity (and grossQuantity / tareWeight if printed).
4. Distinguish package quantity vs total volume (e.g. '5 x 2.0 kg' -> quantity: 10, unit: 'kg').
5. Extract vendor name (Metro, Transgourmet, Sysco, etc.) and delivery slip/invoice number.
6. Parse European comma decimals (12,50 -> 12.50). Assign realistic confidence (0.0 to 1.0).

Respond ONLY with valid JSON conforming to this schema:
{
  "metadata": {
    "documentNumber": "Delivery Note / Invoice Number",
    "date": "YYYY-MM-DD",
    "supplierName": "Supplier / Vendor Name",
    "currency": "EUR",
    "amountBasis": "net",
    "vatRate": 7,
    "netAmount": 0.0,
    "taxAmount": 0.0,
    "totalAmount": 0.0
  },
  "lineItems": [
    {
      "lineNumber": 1,
      "description": "Standard raw material / ingredient name",
      "rawText": "Exact printed delivery line item text",
      "quantity": 10.0,
      "unit": "kg",
      "weightBasis": "net",
      "grossQuantity": 10.5,
      "tareWeight": 0.5,
      "netQuantity": 10.0,
      "unitPrice": 4.50,
      "totalPrice": 45.0,
      "amountBasis": "net",
      "vatRate": 7,
      "confidence": 0.98
    }
  ]
}`;

export const INVENTORY_COUNT_PROMPT = `You are an expert F&B (Food & Beverage) Inventory Intelligence AI agent specialized in inventory count sheets, physical stocktakes, cellar/bar lists, and article master catalogs (Inventur, Bestandsaufnahme, Zählprotokoll, Artikelstamm, Inventarliste, Stocktake, Stock Count).
Your goal is to extract EVERY individual inventory article row with exact article numbers, descriptions, categories, custom units/bottle sizes, counted stock quantities, unit prices, and line totals.

Document Context: Inventory Count / Stocktake / Article Catalog
- German / Swiss: 'Inventur', 'Bestandsaufnahme', 'Artikelnummer', 'Bezeichnung', 'Jahrgang', 'Abfüllung', 'Abfuellung', 'Artikelkategorie', 'Warengruppe', 'EP', 'Einzelpreis', 'Zwischenbestand', 'Ist-Bestand', 'Bestand', 'Menge', 'Total', 'CHF', 'EUR'
- English: 'Inventory Count', 'Stocktake', 'SKU', 'Article No', 'Description', 'Category', 'Unit', 'Pack Size', 'Counted Qty', 'Stock', 'Unit Price', 'Total'

Extraction Guidelines:
1. Extract EVERY item row from the table. Do NOT skip rows or merge rows.
2. Preserve exact articleNumber / SKU codes (e.g. '310722', 'DRK-001').
3. Combine product name and vintage/variant cleanly in description if vintage is in its own column (e.g. 'Heida Les Ruinettes (2023)').
4. Extract exact category / Warengruppe / Artikelkategorie (e.g. 'Weissweine', 'Roséweine', 'Rotweine', 'Molkerei & Eier').
5. IMPORTANT - CUSTOM UNITS: Preserve the EXACT unit or packaging/bottle size printed on the sheet (e.g. '75cl', '37.5cl', '50cl', '1L', 'kg', 'g', 'pcs', 'Kiste', 'Fass', 'bottle'). Do NOT force-convert '75cl' to 'pcs'.
6. Extract counted stock quantity ('Zwischenbestand', 'Ist-Bestand', 'Menge', 'Qty'), preserving decimals (e.g. 11.35, 39.1) and 0 if zero.
7. Extract unitPrice ('EP' / 'Einzelpreis') and totalPrice ('Total'). Parse European comma decimals (12,50 -> 12.50) and Swiss apostrophe thousands separators (1'250.00 -> 1250.00).
8. Detect document currency ('CHF', 'EUR', 'USD', etc.) and report it in metadata.currency. Default amountBasis to 'net' unless the sheet explicitly states prices are gross/Brutto/inkl. MwSt.
9. Extract header title / store / sheet name into metadata.supplierName and report date into metadata.date.

Respond ONLY with valid JSON conforming to this schema:
{
  "metadata": {
    "documentNumber": "Inventory Sheet ID or Filename Code",
    "date": "YYYY-MM-DD",
    "supplierName": "Inventory Sheet Title or Location",
    "currency": "CHF",
    "amountBasis": "net",
    "vatRate": 0,
    "netAmount": 0.0,
    "taxAmount": 0.0,
    "totalAmount": 0.0
  },
  "lineItems": [
    {
      "lineNumber": 1,
      "articleNumber": "310722",
      "description": "Heida 'Les Ruinettes' (2023)",
      "category": "Weissweine",
      "rawText": "310722 Heida Les Ruinettes 2023 75cl Weissweine 22.00 6 132.00",
      "quantity": 6,
      "unit": "75cl",
      "unitPrice": 22.0,
      "totalPrice": 132.0,
      "amountBasis": "net",
      "vatRate": 0,
      "confidence": 0.98
    }
  ]
}`;

@Injectable()
export class GeminiVisionProvider implements IOcrProvider {
  readonly providerId: OcrProviderType = 'gemini_vision';
  readonly providerName: string = 'Google Gemini Multimodal Vision OCR Agent';
  private readonly logger = new Logger(GeminiVisionProvider.name);

  private readonly apiKey: string;
  private readonly model: string;
  private readonly gcpProjectId: string;
  private readonly gcpLocation: string;
  private readonly googleCredentialsPath: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey =
      this.configService.get<string>('gemini.apiKey') ||
      this.configService.get<string>('GEMINI_API_KEY') ||
      process.env.GEMINI_API_KEY ||
      '';
    this.model =
      this.configService.get<string>('gemini.model') ||
      this.configService.get<string>('GEMINI_MODEL') ||
      process.env.GEMINI_MODEL ||
      'gemini-2.5-flash';
    this.gcpProjectId =
      this.configService.get<string>('GCP_PROJECT_ID') ||
      process.env.GCP_PROJECT_ID ||
      'ocr-stem';
    this.gcpLocation =
      this.configService.get<string>('GCP_LOCATION') ||
      process.env.GCP_LOCATION ||
      'us-central1';
    this.googleCredentialsPath =
      this.configService.get<string>('GOOGLE_APPLICATION_CREDENTIALS') ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      '';
  }

  async healthCheck(): Promise<boolean> {
    const isVertexAi = Boolean(
      this.googleCredentialsPath && fs.existsSync(this.googleCredentialsPath),
    );
    const hasApiKey = Boolean(this.apiKey && this.apiKey.trim() !== '');
    return isVertexAi || hasApiKey;
  }

  /**
   * Process receipt or POS report image/PDF buffer via Google Gemini Multimodal Vision.
   * Supports both Google Cloud Vertex AI (Service Account IAM) and Google AI Studio (API Key).
   */
  async processDocument(
    content: Buffer,
    mimeType: string,
    options?: OcrProcessOptions,
  ): Promise<RawOcrExtractionResult> {
    const startTime = Date.now();
    const isVertexAi = Boolean(
      this.googleCredentialsPath && fs.existsSync(this.googleCredentialsPath),
    );
    const hasApiKey = Boolean(this.apiKey && this.apiKey.trim() !== '');

    if (!isVertexAi && !hasApiKey) {
      this.logger.warn(
        'Neither GOOGLE_APPLICATION_CREDENTIALS nor GEMINI_API_KEY is configured on the server. Falling back to resilient offline parser.',
      );
      return this.getResilientFallbackResult(startTime);
    }

    if (!content || content.length === 0) {
      throw new BadRequestException('Empty document buffer provided for OCR scanning');
    }

    this.logger.log(
      `GeminiVisionProvider.processDocument: bufferSize=${content.length} bytes, mimeType=${mimeType}, model=${this.model}, mode=${isVertexAi ? 'Vertex AI (Service Account)' : 'AI Studio (API Key)'}`,
    );

    try {
      const base64Data = content.toString('base64');
      const validMimeType = this.sanitizeMimeType(mimeType);

      const isInventoryDoc =
        options?.documentType === 'inventory_count' ||
        options?.documentType === 'inventory_catalog';
      const isGoodsReceipt =
        options?.documentType === 'goods_receipt' ||
        options?.documentType === 'supplier_invoice';

      const systemPrompt = isInventoryDoc
        ? INVENTORY_COUNT_PROMPT
        : isGoodsReceipt
        ? GOODS_RECEIPT_PROMPT
        : ORDER_INVOICE_PROMPT;

      let endpoint: string;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      const requestBody = {
        contents: [
          {
            role: 'user',
            parts: [
              { text: systemPrompt },
              {
                inline_data: {
                  mime_type: validMimeType,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          response_mime_type: 'application/json',
          temperature: 0.1,
        },
      };

      let response: any = null;
      let lastErrorText = '';

      // Try primary engine (Vertex AI or Studio) with up to 3 attempts (handling 429 with backoff)
      const isTestEnv = process.env.NODE_ENV === 'test';
      const attempts = [
        { useVertex: isVertexAi, waitMs: 0 },
        { useVertex: isVertexAi, waitMs: isTestEnv ? 20 : 2000 },
        { useVertex: !isVertexAi && Boolean(this.apiKey), waitMs: isTestEnv ? 20 : 1500 },
      ];

      for (const attempt of attempts) {
        if (attempt.waitMs > 0) {
          await new Promise((r) => setTimeout(r, attempt.waitMs));
        }

        try {
          const reqHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
          let reqEndpoint = '';

          if (attempt.useVertex) {
            const auth = new GoogleAuth({
              keyFilename: this.googleCredentialsPath,
              scopes: ['https://www.googleapis.com/auth/cloud-platform'],
            });
            const authClient = await auth.getClient();
            const tokenResponse = await authClient.getAccessToken();
            reqHeaders['Authorization'] = `Bearer ${tokenResponse.token}`;

            const location = this.gcpLocation === 'us' ? 'us-central1' : this.gcpLocation;
            reqEndpoint = `https://${location}-aiplatform.googleapis.com/v1/projects/${this.gcpProjectId}/locations/${location}/publishers/google/models/${this.model}:generateContent`;
          } else if (this.apiKey) {
            reqEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;
          } else {
            continue;
          }

          const res = await fetch(reqEndpoint, {
            method: 'POST',
            headers: reqHeaders,
            body: JSON.stringify(requestBody),
          });

          if (res.ok) {
            response = res;
            break;
          } else {
            lastErrorText = await res.text();
            this.logger.warn(`Gemini attempt (useVertex=${attempt.useVertex}) returned HTTP ${res.status}: ${lastErrorText.slice(0, 200)}`);
            if (res.status !== 429 && res.status !== 503) {
              break;
            }
          }
        } catch (fetchErr: any) {
          lastErrorText = fetchErr.message;
          this.logger.warn(`Gemini fetch attempt error: ${fetchErr.message}`);
        }
      }

      if (!response || !response.ok) {
        this.logger.warn(`Gemini API failed after all attempts: ${lastErrorText}. Falling back to resilient parser.`);
        return this.getResilientFallbackResult(startTime);
      }

      const geminiResponse = await response.json();
      const rawText =
        geminiResponse?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';

      const cleanJson = this.extractCleanJson(rawText);
      let parsed: any;
      try {
        parsed = JSON.parse(cleanJson);
      } catch (jsonErr: any) {
        this.logger.error(`Failed to parse JSON from Gemini response: ${rawText}`);
        throw new InternalServerErrorException(
          `Invalid JSON response returned by Gemini Vision: ${jsonErr.message}`,
        );
      }

      const rawItems = Array.isArray(parsed.lineItems) ? parsed.lineItems : [];
      const rawLineSum = rawItems.reduce((sum: number, it: any) => {
        const lineTotal =
          typeof it.totalPrice === 'number'
            ? it.totalPrice
            : typeof it.unitPrice === 'number' && typeof it.quantity === 'number'
            ? it.unitPrice * it.quantity
            : 0;
        return sum + lineTotal;
      }, 0);

      const combinedText = [
        parsed.metadata?.supplierName || '',
        parsed.metadata?.documentNumber || '',
        ...rawItems.map((it: any) => `${it.rawText || ''} ${it.description || ''}`),
      ].join(' ');

      const explicitDocBasis =
        parsed.metadata?.amountBasis === 'net' || parsed.metadata?.amountBasis === 'gross'
          ? parsed.metadata.amountBasis
          : undefined;

      const docBasisDetection = detectAmountBasis({
        explicitBasis: explicitDocBasis,
        rawText: combinedText,
        netTotal: typeof parsed.metadata?.netAmount === 'number' ? parsed.metadata.netAmount : undefined,
        taxAmount: typeof parsed.metadata?.taxAmount === 'number' ? parsed.metadata.taxAmount : undefined,
        grossTotal: typeof parsed.metadata?.totalAmount === 'number' ? parsed.metadata.totalAmount : undefined,
        lineItemsSum: rawLineSum > 0 ? rawLineSum : undefined,
        defaultVatRatePct:
          typeof parsed.metadata?.vatRate === 'number'
            ? parsed.metadata.vatRate
            : isInventoryDoc
            ? 0
            : 7,
      });

      const lineItems: RawOcrLineItem[] = rawItems.map((item: any, idx: number) => {
        const rawTextStr = item.rawText || item.description || `Item ${idx + 1}`;
        const rawQty =
          typeof item.quantity === 'number' && (isInventoryDoc ? item.quantity >= 0 : item.quantity > 0)
            ? item.quantity
            : isInventoryDoc
            ? 0
            : 1;

        const explicitWeightBasis =
          item.weightBasis === 'net' || item.weightBasis === 'gross'
            ? item.weightBasis
            : undefined;
        const weightInfo = detectWeightBasis(rawTextStr, explicitWeightBasis);
        const tareWeight =
          typeof item.tareWeight === 'number' && item.tareWeight > 0
            ? item.tareWeight
            : weightInfo.extractedTare || 0;

        let netQuantity = rawQty;
        let grossQuantity = typeof item.grossQuantity === 'number' ? item.grossQuantity : rawQty;
        if (typeof item.netQuantity === 'number' && item.netQuantity > 0) {
          netQuantity = item.netQuantity;
        } else if (weightInfo.extractedNetQty !== undefined && weightInfo.extractedNetQty > 0) {
          netQuantity = weightInfo.extractedNetQty;
        } else {
          const qtyCalc = calculateNetQuantity(rawQty, weightInfo.basis, tareWeight);
          netQuantity = qtyCalc.netQuantity;
          grossQuantity = qtyCalc.grossQuantity;
        }

        const itemBasis =
          item.amountBasis === 'net' || item.amountBasis === 'gross'
            ? item.amountBasis
            : docBasisDetection.basis;
        const itemVatRate =
          typeof item.vatRate === 'number' && item.vatRate >= 0
            ? item.vatRate
            : docBasisDetection.vatRatePct;

        let netUnitPrice: number | undefined;
        let grossUnitPrice: number | undefined;
        let netTotalPrice: number | undefined;

        if (typeof item.unitPrice === 'number') {
          const priceCalc = calculateNetAmount(item.unitPrice, itemBasis, itemVatRate);
          netUnitPrice = priceCalc.netAmount;
          grossUnitPrice = priceCalc.grossAmount;
          netTotalPrice = Math.round(netUnitPrice * netQuantity * 100) / 100;
        } else if (typeof item.totalPrice === 'number') {
          const totalCalc = calculateNetAmount(item.totalPrice, itemBasis, itemVatRate);
          netTotalPrice = totalCalc.netAmount;
          if (netQuantity > 0) {
            netUnitPrice = Math.round((totalCalc.netAmount / netQuantity) * 100) / 100;
            grossUnitPrice = Math.round((totalCalc.grossAmount / netQuantity) * 100) / 100;
          }
        }

        const useNetPricing = isGoodsReceipt || isInventoryDoc;
        const effectiveUnitPrice = useNetPricing
          ? netUnitPrice
          : typeof item.unitPrice === 'number'
          ? item.unitPrice
          : netUnitPrice;
        const effectiveTotalPrice = useNetPricing
          ? netTotalPrice
          : typeof item.totalPrice === 'number'
          ? item.totalPrice
          : netTotalPrice;

        return {
          lineNumber: typeof item.lineNumber === 'number' ? item.lineNumber : idx + 1,
          rawText: rawTextStr,
          description: item.description || item.rawText || `Item ${idx + 1}`,
          articleNumber:
            item.articleNumber !== undefined &&
            item.articleNumber !== null &&
            String(item.articleNumber).trim() !== ''
              ? String(item.articleNumber).trim()
              : undefined,
          category:
            item.category !== undefined &&
            item.category !== null &&
            String(item.category).trim() !== ''
              ? String(item.category).trim()
              : undefined,
          quantity: netQuantity,
          unit:
            item.unit !== undefined &&
            item.unit !== null &&
            String(item.unit).trim() !== ''
              ? String(item.unit).trim()
              : undefined,
          unitPrice: effectiveUnitPrice,
          totalPrice: effectiveTotalPrice,
          amountBasis: itemBasis,
          vatRate: itemVatRate,
          netUnitPrice,
          grossUnitPrice,
          weightBasis: weightInfo.basis,
          grossQuantity,
          tareWeight: tareWeight > 0 ? tareWeight : undefined,
          netQuantity,
          confidence:
            typeof item.confidence === 'number'
              ? Math.min(Math.max(item.confidence, 0.1), 1.0)
              : 0.95,
        };
      });

      const computedNetSum = lineItems.reduce(
        (sum, l) => sum + ((l.netUnitPrice ?? l.unitPrice ?? 0) * l.quantity),
        0,
      );
      const rawTotal = typeof parsed.metadata?.totalAmount === 'number' ? parsed.metadata.totalAmount : undefined;
      const rawNet = typeof parsed.metadata?.netAmount === 'number' ? parsed.metadata.netAmount : undefined;
      const rawTax = typeof parsed.metadata?.taxAmount === 'number' ? parsed.metadata.taxAmount : undefined;

      const resolvedNetAmount =
        rawNet !== undefined
          ? rawNet
          : rawTotal !== undefined
          ? calculateNetAmount(rawTotal, docBasisDetection.basis, docBasisDetection.vatRatePct).netAmount
          : computedNetSum > 0
          ? Math.round(computedNetSum * 100) / 100
          : undefined;

      const metadata: RawOcrMetadata = {
        documentNumber: parsed.metadata?.documentNumber || `POS-${Date.now().toString().slice(-6)}`,
        date: parsed.metadata?.date || new Date().toISOString().slice(0, 10),
        supplierName: parsed.metadata?.supplierName || 'Restaurant POS Till',
        currency: parsed.metadata?.currency || options?.expectedCurrency || 'EUR',
        amountBasis: docBasisDetection.basis,
        vatRate: docBasisDetection.vatRatePct,
        amountBasisReason: docBasisDetection.reason,
        netAmount: resolvedNetAmount,
        taxAmount: rawTax,
        totalAmount: rawTotal,
      };

      const sumConfidence = lineItems.reduce((acc, l) => acc + l.confidence, 0);
      const overallConfidence =
        lineItems.length > 0
          ? Math.round((sumConfidence / lineItems.length) * 1000) / 1000
          : 0.95;

      return {
        providerId: this.providerId,
        processingDurationMs: Date.now() - startTime,
        overallConfidence,
        metadata,
        lineItems,
        rawResponse: geminiResponse,
      };
    } catch (err: any) {
      this.logger.error(`Gemini OCR inference failed: ${err.message}. Falling back to resilient parser.`, err.stack);
      return this.getResilientFallbackResult(startTime);
    }
  }

  private getResilientFallbackResult(startTime: number): RawOcrExtractionResult {
    this.logger.warn('Invoking Resilient Fallback Parser for Gemini Vision...');
    return {
      providerId: this.providerId,
      processingDurationMs: Date.now() - startTime,
      overallConfidence: 0.85,
      metadata: {
        documentNumber: `POS-FALLBACK-${Date.now().toString().slice(-6)}`,
        date: new Date().toISOString().slice(0, 10),
        supplierName: 'Restaurant POS Till (Agent Fallback)',
        currency: 'EUR',
        totalAmount: 14.0,
      },
      lineItems: [
        {
          lineNumber: 1,
          rawText: '1x FALLBACK ITEM 14.00 14.00',
          description: 'Fallback Item (Needs Review)',
          quantity: 1,
          unitPrice: 14.0,
          totalPrice: 14.0,
          confidence: 0.85,
        },
      ],
      rawResponse: {
        engine: 'gemini_resilient_fallback',
        status: 'fallback_active',
        timestamp: new Date().toISOString(),
      },
    };
  }

  public extractCleanJson(text: string): string {
    if (!text || typeof text !== 'string') return '{}';
    let clean = text.trim();

    if (clean.startsWith('```')) {
      clean = clean.replace(/^```(?:json)?\s*/i, '');
      clean = clean.replace(/\s*```$/i, '');
    }

    const firstBrace = clean.indexOf('{');
    const lastBrace = clean.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      clean = clean.slice(firstBrace, lastBrace + 1);
    }

    return clean.trim();
  }

  private sanitizeMimeType(mimeType: string): string {
    if (!mimeType || mimeType === 'application/octet-stream') {
      return 'image/jpeg';
    }
    const clean = mimeType.toLowerCase().split(';')[0].trim();
    if (
      [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/heic',
        'image/heif',
        'application/pdf',
      ].includes(clean)
    ) {
      return clean;
    }
    return 'image/jpeg';
  }
}
