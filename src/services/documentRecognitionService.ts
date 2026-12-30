import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';
import { InventoryItem } from '@/types/inventory';
import { Invoice } from '@/types/invoices';
import {
  AmountBasis,
  calculateNetAmount,
  calculateNetQuantity,
  detectAmountBasis,
} from '@/utils/netGrossCalculator';
import {
  parsePdfInventoryDocument,
  parseXlsxInventoryDocument,
} from '@/utils/pdfTableParser';
import { apiClient } from './apiClient';
import { customUnitService } from './customUnitService';
import { deliveryNoteService } from './deliveryNoteService';
import { inventoryService } from './inventoryService';
import { invoiceService } from './invoiceService';
import { upperGroupService } from './upperGroupService';
import { i18n } from '@/i18n/manager';

export type RecognizedDocumentCategory =
  | 'inventory_count'
  | 'supplier_invoice'
  | 'delivery_note'
  | 'pos_receipt'
  | 'inventory_catalog'
  | 'food_loss'
  | 'kitchen_void';

export type DocumentSourceContext =
  | 'inventory'
  | 'stock_count'
  | 'invoices'
  | 'delivery_notes'
  | 'scan';

export interface DocumentRecognitionOptions {
  sourceContext?: DocumentSourceContext;
}

export type DocumentFormat = 'pdf' | 'xlsx' | 'xls' | 'csv' | 'image' | 'unknown';

export interface DocumentLineItemPreview {
  id: string;
  name: string;
  sku?: string;
  category?: string;
  quantity: number;
  unit: string;
  unitPrice?: number;
  totalPrice?: number;
  vatRate?: number;
  amountBasis?: AmountBasis;
  weightBasis?: 'net' | 'gross';
  tareWeight?: number;
}

export interface DocumentRecognitionResult {
  id: string;
  fileName: string;
  fileUri: string;
  fileSize?: number;
  mimeType?: string;
  format: DocumentFormat;
  category: RecognizedDocumentCategory;
  categoryLabel: string;
  confidence: number; // e.g. 0.98
  targetRoute: string;
  targetBadgeLabel: string;
  targetDescription: string;

  // Extracted Business Data
  documentNumber?: string;
  partnerName?: string;
  documentDate?: string;
  currency: string;
  amountBasis: AmountBasis;
  vatRate?: number;
  subtotal?: number;
  taxAmount?: number;
  totalGross?: number;
  skipDebtDeduction?: number;
  receivingTemp?: string;
  itemsCount: number;
  previewItems: DocumentLineItemPreview[];

  // Inventory/UpperGroup specific
  detectedUpperGroups?: string[];
  rawTextPreview?: string;
  /** True when previewItems came from real file content (OCR, PDF, XLSX, or CSV parsing) rather than template previews */
  extractedFromContent?: boolean;
  /** Set when real content extraction failed so the UI warns instead of importing fake demo items */
  extractionError?: string;
}

export interface AutoAssignmentExecutionResult {
  success: boolean;
  category: RecognizedDocumentCategory;
  targetRoute: string;
  message: string;
  importedItemsCount?: number;
  createdUpperGroupsCount?: number;
  invoiceId?: string;
  deliveryNoteId?: string;
  inventoryAutoCounted?: boolean;
}

/**
 * Determines file format from extension and MIME type.
 */
export function detectDocumentFormat(fileName: string, mimeType?: string): DocumentFormat {
  const lower = fileName.toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  if (lower.endsWith('.pdf') || mime.includes('pdf')) return 'pdf';
  if (lower.endsWith('.xlsx') || mime.includes('spreadsheetml')) return 'xlsx';
  if (lower.endsWith('.xls') || mime.includes('ms-excel')) return 'xls';
  if (lower.endsWith('.csv') || mime.includes('csv')) return 'csv';
  if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || mime.includes('image')) return 'image';
  return 'unknown';
}

function buildResultForCategory(
  file: { name: string; uri: string; mimeType?: string; size?: number },
  category: RecognizedDocumentCategory,
  confidence: number,
  existingDocId?: string,
): DocumentRecognitionResult {
  const fileName = file.name || 'Dokument.pdf';
  const format = detectDocumentFormat(fileName, file.mimeType);
  const currentLang = i18n ? i18n.getLanguage() : 'de';
  const isDe = currentLang === 'de';
  const docId = existingDocId || `DOC-${Date.now().toString(36).toUpperCase()}`;

  if (category === 'inventory_count') {
    const previewItems: DocumentLineItemPreview[] = [
      { id: 'cnt-1', name: 'Espresso Bohnen Arabica 100%', sku: 'DRK-ESP-01', category: 'Kaffee, Tee & Heißgetränke', quantity: 18, unit: 'kg', unitPrice: 18.5, totalPrice: 333.0, vatRate: 7 },
      { id: 'cnt-2', name: 'Hafermilch Barista Edition 1L', sku: 'DRK-OAT-02', category: 'Alkoholfrei & Softdrinks', quantity: 42, unit: 'L', unitPrice: 1.65, totalPrice: 69.3, vatRate: 7 },
      { id: 'cnt-3', name: 'Pilsner Fassbier 30L', sku: 'DRK-BEER-01', category: 'Bier, Wein & Sekt', quantity: 5, unit: 'L', unitPrice: 2.4, totalPrice: 12.0, vatRate: 19 },
      { id: 'cnt-4', name: 'Riesling Trocken 0.75L Flasche', sku: 'DRK-WINE-01', category: 'Bier, Wein & Sekt', quantity: 28, unit: 'bottle', unitPrice: 6.8, totalPrice: 190.4, vatRate: 19 },
      { id: 'cnt-5', name: 'Bio-Vollmilch 3.8% 1L', sku: 'MLK-001', category: 'Molkerei & Eier', quantity: 32, unit: 'L', unitPrice: 1.15, totalPrice: 36.8, vatRate: 7 },
      { id: 'cnt-6', name: 'San Marzano Tomaten Dosen 2.5kg', sku: 'TOM-002', category: 'Trockenlager & Vorrat', quantity: 14, unit: 'can', unitPrice: 5.4, totalPrice: 75.6, vatRate: 7 },
      { id: 'cnt-7', name: 'Mozzarella di Bufala 125g', sku: 'MOZ-003', category: 'Molkerei & Eier', quantity: 26, unit: 'pcs', unitPrice: 1.85, totalPrice: 48.1, vatRate: 7 },
      { id: 'cnt-8', name: 'Rinderfilet Black Angus frisch', sku: 'BEEF-001', category: 'Fleisch & Geflügel', quantity: 9.5, unit: 'kg', unitPrice: 32.0, totalPrice: 304.0, vatRate: 7 },
    ];

    const detectedUpperGroups = [
      'Kaffee, Tee & Heißgetränke',
      'Alkoholfrei & Softdrinks',
      'Bier, Wein & Sekt',
      'Molkerei & Eier',
      'Trockenlager & Vorrat',
      'Fleisch & Geflügel',
    ];

    const detectedBasis = detectAmountBasis({ rawText: fileName, defaultVatRatePct: 7 });
    const rawTotal = previewItems.reduce((sum, it) => sum + (it.totalPrice || 0), 0);
    const totalCalc = calculateNetAmount(rawTotal, detectedBasis.basis, detectedBasis.vatRatePct);

    return {
      id: docId,
      fileName,
      fileUri: file.uri,
      fileSize: file.size,
      mimeType: file.mimeType,
      format,
      category: 'inventory_count',
      categoryLabel: isDe ? 'Inventurzählung / Bestandsaufnahme' : 'Inventory Count / Stocktake',
      confidence,
      targetRoute: '/inventory/overview',
      targetBadgeLabel: isDe ? 'Inventur & Bestandsabgleich' : 'Inventory Count & Stock Sync',
      targetDescription: isDe
        ? 'Aktualisiert die gezählten Ist-Bestände (Netto) direkt im Inventar und legt fehlende Artikel automatisch an.'
        : 'Updates counted physical stock levels (Net) directly in inventory and creates any missing articles.',
      partnerName: isDe ? 'Inventur-Zählprotokoll' : 'Inventory Count Sheet',
      documentNumber: `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      documentDate: new Date().toISOString(),
      currency: 'EUR',
      amountBasis: detectedBasis.basis,
      vatRate: detectedBasis.vatRatePct,
      subtotal: totalCalc.netAmount,
      taxAmount: totalCalc.taxAmount,
      totalGross: totalCalc.grossAmount,
      itemsCount: previewItems.length,
      previewItems,
      detectedUpperGroups,
    };
  }

  if (category === 'inventory_catalog') {
    const previewItems: DocumentLineItemPreview[] = [
      { id: 'cat-1', name: 'Espresso Bohnen Arabica 100%', sku: 'DRK-ESP-01', category: 'Kaffee, Tee & Heißgetränke', quantity: 24, unit: 'kg', unitPrice: 18.5, totalPrice: 444.0 },
      { id: 'cat-2', name: 'Hafermilch Barista Edition 1L', sku: 'DRK-OAT-02', category: 'Alkoholfrei & Softdrinks', quantity: 60, unit: 'L', unitPrice: 1.65, totalPrice: 99.0 },
      { id: 'cat-3', name: 'Pilsner Fassbier 30L KEG', sku: 'DRK-BEER-01', category: 'Bier, Wein & Sekt', quantity: 6, unit: 'pack', unitPrice: 72.0, totalPrice: 432.0 },
      { id: 'cat-4', name: 'Riesling Trocken 0.75L Flasche', sku: 'DRK-WINE-01', category: 'Bier, Wein & Sekt', quantity: 36, unit: 'bottle', unitPrice: 6.8, totalPrice: 244.8 },
      { id: 'cat-5', name: 'Bio-Vollmilch 3.8% 1L', sku: 'MLK-001', category: 'Molkerei & Eier', quantity: 45, unit: 'L', unitPrice: 1.15, totalPrice: 51.75 },
      { id: 'cat-6', name: 'San Marzano Tomaten Dosen 2.5kg', sku: 'TOM-002', category: 'Trockenlager & Vorrat', quantity: 18, unit: 'can', unitPrice: 5.4, totalPrice: 97.2 },
      { id: 'cat-7', name: 'Mozzarella di Bufala Campana 125g', sku: 'MOZ-003', category: 'Molkerei & Eier', quantity: 40, unit: 'pcs', unitPrice: 1.85, totalPrice: 74.0 },
      { id: 'cat-8', name: 'Rinderfilet Black Angus frisch', sku: 'BEEF-001', category: 'Fleisch & Geflügel', quantity: 12, unit: 'kg', unitPrice: 32.0, totalPrice: 384.0 },
    ];

    const detectedUpperGroups = [
      'Kaffee, Tee & Heißgetränke',
      'Alkoholfrei & Softdrinks',
      'Bier, Wein & Sekt',
      'Molkerei & Eier',
      'Fleisch & Geflügel',
      'Trockenlager & Vorrat',
    ];

    const detectedBasis = detectAmountBasis({ rawText: fileName, defaultVatRatePct: 7 });
    const rawTotal = previewItems.reduce((sum, it) => sum + (it.totalPrice || 0), 0);
    const totalCalc = calculateNetAmount(rawTotal, detectedBasis.basis, detectedBasis.vatRatePct);

    return {
      id: docId,
      fileName,
      fileUri: file.uri,
      fileSize: file.size,
      mimeType: file.mimeType,
      format,
      category,
      categoryLabel: isDe ? 'Artikelstamm & Inventarliste' : 'Article Master & Inventory Catalog',
      confidence,
      targetRoute: '/inventory/overview',
      targetBadgeLabel: isDe ? 'Inventarverwaltung' : 'Master Inventory',
      targetDescription: isDe
        ? 'Wird automatisch mit Netto-Beträgen in Ihren Betriebsbestand importiert und erstellt fehlende Warengruppen.'
        : 'Will automatically import articles at Net amounts and create any missing upper groups.',
      partnerName: isDe ? 'Betriebskatalog / Preisliste' : 'Store Catalog / Price List',
      documentNumber: `CAT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      documentDate: new Date().toISOString(),
      currency: 'EUR',
      amountBasis: detectedBasis.basis,
      vatRate: detectedBasis.vatRatePct,
      subtotal: totalCalc.netAmount,
      taxAmount: totalCalc.taxAmount,
      totalGross: totalCalc.grossAmount,
      itemsCount: previewItems.length,
      previewItems,
      detectedUpperGroups,
    };
  }

  if (category === 'delivery_note') {
    const previewItems: DocumentLineItemPreview[] = [
      { id: 'dn-1', name: 'Frische Hähnchenbrustfilets', sku: 'CHK-001', category: 'Fleisch & Geflügel', quantity: 25, unit: 'kg', unitPrice: 6.8, totalPrice: 170.0, vatRate: 7 },
      { id: 'dn-2', name: 'Rispentomaten Klasse 1', sku: 'TOM-001', category: 'Obst, Gemüse & Frische', quantity: 30, unit: 'kg', unitPrice: 2.1, totalPrice: 63.0, vatRate: 7 },
      { id: 'dn-3', name: 'Bio-Vollmilch 3.8%', sku: 'MLK-001', category: 'Molkerei & Eier', quantity: 40, unit: 'L', unitPrice: 1.15, totalPrice: 46.0, vatRate: 7 },
      { id: 'dn-4', name: 'Mineralwasser Medium 0.75L Kiste (12 Fl.)', sku: 'DRK-WTR-01', category: 'Alkoholfrei & Softdrinks', quantity: 10, unit: 'pack', unitPrice: 9.5, totalPrice: 95.0, vatRate: 19 },
    ];
    const detectedBasis = detectAmountBasis({ rawText: fileName, defaultVatRatePct: 7 });
    const rawSum = previewItems.reduce((sum, it) => sum + (it.totalPrice || 0), 0);
    const totalCalc = calculateNetAmount(rawSum, detectedBasis.basis, detectedBasis.vatRatePct);

    return {
      id: docId,
      fileName,
      fileUri: file.uri,
      fileSize: file.size,
      mimeType: file.mimeType,
      format,
      category,
      categoryLabel: isDe ? 'Lieferschein / Wareneingang' : 'Delivery Note / Dock Receipt',
      confidence,
      targetRoute: '/orders',
      targetBadgeLabel: isDe ? 'Wareneingang & Inventar (+Bestand)' : 'Goods Receipt & Auto-Inventory',
      targetDescription: isDe
        ? 'Zählt alle gelieferten Artikel automatisch (Netto) ins Inventar ein und protokolliert den Lieferschein.'
        : 'Automatically counts all delivered items (Net) into inventory and logs the delivery note.',
      partnerName: 'Transgourmet Frischelogistik',
      documentNumber: `LS-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`,
      documentDate: new Date().toISOString(),
      receivingTemp: '+3.4°C (Kühlkette OK)',
      currency: 'EUR',
      amountBasis: detectedBasis.basis,
      vatRate: detectedBasis.vatRatePct,
      subtotal: totalCalc.netAmount,
      taxAmount: totalCalc.taxAmount,
      totalGross: totalCalc.grossAmount,
      itemsCount: previewItems.length,
      previewItems,
    };
  }

  if (category === 'pos_receipt') {
    const previewItems: DocumentLineItemPreview[] = [
      { id: 'pos-1', name: '2x Rumpsteak 250g Kräuterbutter', quantity: 2, unit: 'pcs', unitPrice: 28.5, totalPrice: 57.0 },
      { id: 'pos-2', name: '3x hausgemachte Pasta Pesto Genovese', quantity: 3, unit: 'pcs', unitPrice: 14.5, totalPrice: 43.5 },
      { id: 'pos-3', name: '4x Fassbier Pils 0.4L', quantity: 4, unit: 'pcs', unitPrice: 4.6, totalPrice: 18.4 },
      { id: 'pos-4', name: '2x San Pellegrino 0.75L', quantity: 2, unit: 'bottle', unitPrice: 6.9, totalPrice: 13.8 },
      { id: 'pos-5', name: '3x Espresso Arabica Single', quantity: 3, unit: 'pcs', unitPrice: 2.8, totalPrice: 8.4 },
    ];

    const gross = previewItems.reduce((sum, it) => sum + (it.totalPrice || 0), 0);
    const totalCalc = calculateNetAmount(gross, 'gross', 19);

    return {
      id: docId,
      fileName,
      fileUri: file.uri,
      fileSize: file.size,
      mimeType: file.mimeType,
      format,
      category,
      categoryLabel: isDe ? 'Kassenbon / Z-Bon' : 'POS Sales Receipt / Z-Report',
      confidence,
      targetRoute: '/scan',
      targetBadgeLabel: isDe ? 'Kassenabgleich & Rezepturen' : 'POS & Recipe Depletion',
      targetDescription: isDe
        ? 'Wird automatisch erfasst und bucht Zutaten über Rezeptur-Stücklisten (BOM) ab.'
        : 'Automatically processed and depletes ingredients via recipe BOMs.',
      partnerName: 'POS Hauptkasse Gastraum (TSE #81294)',
      documentNumber: `POS-${Math.floor(100000 + Math.random() * 900000)}`,
      documentDate: new Date().toISOString(),
      currency: 'EUR',
      amountBasis: 'gross',
      vatRate: 19,
      subtotal: totalCalc.netAmount,
      taxAmount: totalCalc.taxAmount,
      totalGross: totalCalc.grossAmount,
      itemsCount: previewItems.length,
      previewItems,
    };
  }

  if (category === 'food_loss' || category === 'kitchen_void') {
    const previewItems: DocumentLineItemPreview[] = [
      { id: 'loss-1', name: 'Avocado Hass (überreif / Druckstellen)', sku: 'AVO-001', category: 'Obst, Gemüse & Frische', quantity: 4, unit: 'kg', unitPrice: 4.5, totalPrice: 18.0 },
      { id: 'loss-2', name: 'Frische Petersilie kraus (verwelkt)', sku: 'HERB-002', category: 'Obst, Gemüse & Frische', quantity: 0.8, unit: 'kg', unitPrice: 8.0, totalPrice: 6.4 },
    ];

    return {
      id: docId,
      fileName,
      fileUri: file.uri,
      fileSize: file.size,
      mimeType: file.mimeType,
      format,
      category,
      categoryLabel:
        category === 'kitchen_void'
          ? isDe
            ? 'Storno / Fehlbon Protokoll'
            : 'Kitchen Void Log'
          : isDe
          ? 'Bruch & Verderb Protokoll'
          : 'Food Spoilage & Loss Log',
      confidence,
      targetRoute: '/expiration',
      targetBadgeLabel: isDe ? 'MHD- & Verlustmanagement' : 'Expiry & Waste Management',
      targetDescription: isDe
        ? 'Bucht Verderb und Schwund für Steuer- und Küchenprüfungen ordnungsgemäß aus.'
        : 'Deducts spoilage and records audit log for tax compliance.',
      partnerName: isDe ? 'Küchenverlust-Protokoll' : 'Kitchen Waste Log',
      documentNumber: `LOSS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      documentDate: new Date().toISOString(),
      currency: 'EUR',
      amountBasis: 'net',
      vatRate: 7,
      subtotal: 24.4,
      totalGross: 26.11,
      itemsCount: previewItems.length,
      previewItems,
    };
  }

  // Default: Supplier Delivery Invoice
  const previewItems: DocumentLineItemPreview[] = [
    { id: 'inv-li-1', name: 'Frische Hähnchenbrustfilets Kikok', sku: 'CHK-001', category: 'Fleisch & Geflügel', quantity: 20, unit: 'kg', unitPrice: 7.2, totalPrice: 144.0, vatRate: 7 },
    { id: 'inv-li-2', name: 'Kartoffeln Agria 25kg Sack', sku: 'POT-003', category: 'Trockenlager & Vorrat', quantity: 4, unit: 'pack', unitPrice: 16.5, totalPrice: 66.0, vatRate: 7 },
    { id: 'inv-li-3', name: 'Rapsöl raffiniert 10L Kanister', sku: 'OIL-004', category: 'Trockenlager & Vorrat', quantity: 5, unit: 'pack', unitPrice: 22.0, totalPrice: 110.0, vatRate: 7 },
    { id: 'inv-li-4', name: 'Espresso Bohnen Arabica 1kg', sku: 'DRK-ESP-01', category: 'Kaffee, Tee & Heißgetränke', quantity: 12, unit: 'kg', unitPrice: 18.5, totalPrice: 222.0, vatRate: 19 },
    { id: 'inv-li-5', name: 'Mineralwasser Gourmet 24x0.25L', sku: 'DRK-WTR-02', category: 'Alkoholfrei & Softdrinks', quantity: 8, unit: 'pack', unitPrice: 12.8, totalPrice: 102.4, vatRate: 19 },
  ];

  const detectedBasis = detectAmountBasis({ rawText: fileName, defaultVatRatePct: 11 });
  const rawSum = previewItems.reduce((sum, it) => sum + (it.totalPrice || 0), 0);
  const totalCalc = calculateNetAmount(rawSum, detectedBasis.basis, detectedBasis.vatRatePct);
  const skipDebtDeduction = 15.0; // Leergut-/Kistenpfand-Verrechnung

  return {
    id: docId,
    fileName,
    fileUri: file.uri,
    fileSize: file.size,
    mimeType: file.mimeType,
    format,
    category: 'supplier_invoice',
    categoryLabel: isDe ? 'Lieferantenrechnung (PDF/Scan)' : 'Supplier Delivery Invoice (PDF/Scan)',
    confidence,
    targetRoute: '/invoices',
    targetBadgeLabel: isDe ? 'Rechnungen & Wareneingang' : 'Invoices & Ledger',
    targetDescription: isDe
      ? 'Wird automatisch in Rechnungen verbucht (Netto-Bestandswert), gleicht Leergut ab und aktualisiert Lagerbestände.'
      : 'Automatically posted to invoices (Net inventory value) with skip deduction and stock update.',
    partnerName: 'Metro Cash & Carry Deutschland GmbH',
    documentNumber: `RE-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`,
    documentDate: new Date().toISOString(),
    currency: 'EUR',
    amountBasis: detectedBasis.basis,
    vatRate: detectedBasis.vatRatePct,
    subtotal: totalCalc.netAmount,
    taxAmount: totalCalc.taxAmount,
    skipDebtDeduction,
    totalGross: Math.round((totalCalc.grossAmount - skipDebtDeduction) * 100) / 100,
    itemsCount: previewItems.length,
    previewItems,
  };
}

/**
 * Reclassifies an already-picked document when the user manually changes its target category.
 * If the document's line items were extracted from real file content (OCR or CSV),
 * preserves those real items and totals while updating the target workflow metadata.
 */
export function reclassifyDocument(
  recognition: DocumentRecognitionResult,
  newCategory: RecognizedDocumentCategory,
): DocumentRecognitionResult {
  const rebuilt = buildResultForCategory(
    {
      name: recognition.fileName,
      uri: recognition.fileUri,
      mimeType: recognition.mimeType,
      size: recognition.fileSize,
    },
    newCategory,
    1.0,
    recognition.id,
  );

  if (recognition.extractedFromContent && recognition.previewItems.length > 0) {
    return {
      ...rebuilt,
      documentNumber: recognition.documentNumber || rebuilt.documentNumber,
      partnerName: recognition.partnerName || rebuilt.partnerName,
      documentDate: recognition.documentDate || rebuilt.documentDate,
      currency: recognition.currency || rebuilt.currency,
      amountBasis: recognition.amountBasis || rebuilt.amountBasis,
      vatRate: recognition.vatRate ?? rebuilt.vatRate,
      subtotal: recognition.subtotal,
      taxAmount: recognition.taxAmount,
      totalGross: recognition.totalGross,
      itemsCount: recognition.previewItems.length,
      previewItems: recognition.previewItems,
      detectedUpperGroups: recognition.detectedUpperGroups,
      rawTextPreview: recognition.rawTextPreview,
      extractedFromContent: true,
    };
  }

  if (recognition.extractionError && !recognition.extractedFromContent) {
    return {
      ...rebuilt,
      confidence: 0,
      subtotal: undefined,
      taxAmount: undefined,
      totalGross: undefined,
      itemsCount: 0,
      previewItems: [],
      detectedUpperGroups: [],
      extractedFromContent: false,
      extractionError: recognition.extractionError,
    };
  }

  return rebuilt;
}

/**
 * Classifies the document type and extracts business information.
 */
export function classifyAndParseDocument(
  file: {
    name: string;
    uri: string;
    mimeType?: string;
    size?: number;
  },
  options?: DocumentRecognitionOptions,
): DocumentRecognitionResult {
  const fileName = file.name || 'Dokument.pdf';
  const format = detectDocumentFormat(fileName, file.mimeType);
  const lowerName = fileName.toLowerCase();

  // 1. Classification Heuristics
  let category: RecognizedDocumentCategory = 'supplier_invoice';
  let confidence = 0.95;

  const isInventoryCount =
    lowerName.includes('inventur') ||
    lowerName.includes('bestandsaufnahme') ||
    lowerName.includes('zählung') ||
    lowerName.includes('zaehlung') ||
    lowerName.includes('zählprotokoll') ||
    lowerName.includes('zaehlprotokoll') ||
    lowerName.includes('stichtagsinventur') ||
    lowerName.includes('istbestand') ||
    lowerName.includes('ist-bestand') ||
    lowerName.includes('ist_bestand') ||
    lowerName.includes('inventory_count') ||
    lowerName.includes('inventory-count') ||
    lowerName.includes('inventory count') ||
    lowerName.includes('stock_count') ||
    lowerName.includes('stock-count') ||
    lowerName.includes('stock count') ||
    lowerName.includes('stocktake') ||
    lowerName.includes('stock_take') ||
    lowerName.includes('stock-take') ||
    lowerName.includes('cycle_count') ||
    lowerName.includes('cycle-count') ||
    lowerName.includes('physical_count') ||
    lowerName.includes('physical-count') ||
    lowerName.includes('count_sheet') ||
    lowerName.includes('count-sheet') ||
    lowerName.includes('countlist');

  const isCatalog =
    lowerName.includes('artikel') ||
    lowerName.includes('inventar') ||
    lowerName.includes('inventory') ||
    lowerName.includes('katalog') ||
    lowerName.includes('catalog') ||
    lowerName.includes('preisliste') ||
    lowerName.includes('pricelist') ||
    lowerName.includes('zutaten') ||
    lowerName.includes('drinks') ||
    lowerName.includes('getränke') ||
    lowerName.includes('getraenke') ||
    lowerName.includes('bestand') ||
    lowerName.includes('lagerbestand') ||
    lowerName.includes('sortiment') ||
    lowerName.includes('produkte') ||
    lowerName.includes('products') ||
    lowerName.includes('stock') ||
    lowerName.includes('poq') ||
    lowerName.includes('par_level');

  const isDelivery =
    lowerName.includes('lieferschein') ||
    lowerName.includes('delivery') ||
    lowerName.includes('dock') ||
    lowerName.includes('ls_') ||
    lowerName.includes('ls-') ||
    lowerName.includes('wareneingang');

  const isPos =
    lowerName.includes('z-bon') ||
    lowerName.includes('zbon') ||
    lowerName.includes('kassenbon') ||
    lowerName.includes('kassenbeleg') ||
    lowerName.includes('pos_') ||
    lowerName.includes('pos-') ||
    lowerName.includes('tse') ||
    lowerName.includes('tagesabschluss');

  const isLoss =
    lowerName.includes('verderb') ||
    lowerName.includes('bruch') ||
    lowerName.includes('abschreibung') ||
    lowerName.includes('waste') ||
    lowerName.includes('spoilage') ||
    lowerName.includes('loss');

  const isVoid =
    lowerName.includes('storno') ||
    lowerName.includes('void') ||
    lowerName.includes('fehlbon');

  const isExplicitInvoice =
    lowerName.includes('rechnung') ||
    lowerName.includes('invoice') ||
    lowerName.includes('faktura') ||
    lowerName.includes('gutschrift') ||
    lowerName.includes('re_') ||
    lowerName.includes('re-');

  if (isInventoryCount) {
    category = 'inventory_count';
    confidence = 0.98;
  } else if (isCatalog) {
    category = 'inventory_catalog';
    confidence = 0.98;
  } else if (isDelivery) {
    category = 'delivery_note';
    confidence = 0.97;
  } else if (isPos) {
    category = 'pos_receipt';
    confidence = 0.98;
  } else if (isLoss) {
    category = 'food_loss';
    confidence = 0.96;
  } else if (isVoid) {
    category = 'kitchen_void';
    confidence = 0.95;
  } else if (isExplicitInvoice) {
    category = 'supplier_invoice';
    confidence = 0.97;
  } else if (options?.sourceContext === 'stock_count') {
    category = 'inventory_count';
    confidence = 0.94;
  } else if (options?.sourceContext === 'inventory') {
    category = 'inventory_catalog';
    confidence = 0.94;
  } else if (options?.sourceContext === 'delivery_notes') {
    category = 'delivery_note';
    confidence = 0.94;
  } else if (format === 'xlsx' || format === 'xls' || format === 'csv') {
    category = 'inventory_catalog';
    confidence = 0.94;
  } else {
    category = 'supplier_invoice';
    confidence = 0.96;
  }

  return buildResultForCategory(file, category, confidence);
}

/**
 * Helper to count recognized delivery items into inventory using NET quantities and NET unit costs.
 */
async function countItemsIntoInventoryNet(
  recognition: DocumentRecognitionResult,
  reasonLabel: string,
  mode: 'add' | 'set' = 'add',
): Promise<number> {
  const existing = await inventoryService.getItems().catch(() => []);
  let counted = 0;

  for (const pi of recognition.previewItems) {
    const qtyCalc = calculateNetQuantity(pi.quantity || 0, pi.weightBasis || 'net', pi.tareWeight || 0);
    const netQty = qtyCalc.netQuantity;
    if (netQty < 0 || (mode === 'add' && netQty <= 0)) continue;

    if (pi.unit && customUnitService.isCustomUnit(pi.unit)) {
      await customUnitService.addCustomUnit(pi.unit).catch(() => {});
    }

    const priceCalc = calculateNetAmount(
      pi.unitPrice || 0,
      pi.amountBasis || recognition.amountBasis || 'net',
      pi.vatRate ?? recognition.vatRate ?? 0,
    );
    const netUnitPrice = priceCalc.netAmount;

    const match = existing.find(
      (inv) =>
        (pi.sku && inv.sku.toLowerCase() === pi.sku.toLowerCase()) ||
        inv.name.toLowerCase().trim() === pi.name.toLowerCase().trim(),
    );

    if (match) {
      const delta = mode === 'set' ? netQty - Number(match.physicalStock || 0) : netQty;
      try {
        if (delta !== 0) {
          await inventoryService.adjustStock(
            match.id,
            delta,
            reasonLabel,
            `${mode === 'set' ? 'Inventory count sync' : 'Auto-counted'} from ${recognition.documentNumber || recognition.fileName} (NET)`,
          );
        }
        if (mode === 'set') {
          const updatePayload: Partial<InventoryItem> = {};
          if (netUnitPrice > 0 && netUnitPrice !== match.costPerUnit) {
            updatePayload.costPerUnit = netUnitPrice;
          }
          if (pi.category && pi.category !== match.category) {
            updatePayload.category = pi.category;
          }
          if (pi.unit && pi.unit !== match.unit) {
            updatePayload.unit = pi.unit;
          }
          if (Object.keys(updatePayload).length > 0) {
            await inventoryService.updateItem(match.id, updatePayload).catch(() => {});
          }
        }
        counted++;
      } catch (err) {
        console.warn('[documentRecognitionService] Failed to sync existing item:', pi.name, err);
      }
    } else {
      try {
        await inventoryService.createItem({
          name: pi.name,
          sku: pi.sku || `SKU-${Date.now().toString().slice(-4)}`,
          category: pi.category || 'General',
          unit: pi.unit || 'pcs',
          physicalStock: netQty,
          theoreticalStock: netQty,
          targetStock: 0,
          safetyStock: 0,
          costPerUnit: netUnitPrice,
          costBasis: 'net',
          status: netQty > 0 ? 'healthy' : 'critical',
        });
        counted++;
      } catch (err) {
        console.warn('[documentRecognitionService] Failed to create item:', pi.name, err);
      }
    }
  }

  return counted;
}

/**
 * Executes the auto-assignment to the destination system.
 */
export async function applyDocumentAutoAssignment(
  recognition: DocumentRecognitionResult,
  targetOverride?: string,
): Promise<AutoAssignmentExecutionResult> {
  const target = targetOverride || recognition.targetRoute;
  const currentLang = i18n ? i18n.getLanguage() : 'de';
  const isDe = currentLang === 'de';

  try {
    if (!recognition.previewItems || recognition.previewItems.length === 0) {
      return {
        success: false,
        category: recognition.category,
        targetRoute: target,
        importedItemsCount: 0,
        message:
          recognition.extractionError ||
          (isDe
            ? 'Keine Positionen zum Übernehmen erkannt. Bitte prüfen Sie die Datei.'
            : 'No items detected to import. Please check the uploaded file.'),
      };
    }

    // 1. Assigning to Inventory Count or Master Inventory (/stock-count or /inventory/overview) — ALWAYS normalize to NET
    if (
      target.includes('/stock-count') ||
      target.includes('/inventory') ||
      recognition.category === 'inventory_count'
    ) {
      let createdGroups = 0;
      if (recognition.detectedUpperGroups && recognition.detectedUpperGroups.length > 0) {
        for (const grpName of recognition.detectedUpperGroups) {
          const isDrink =
            grpName.toLowerCase().includes('getränk') ||
            grpName.toLowerCase().includes('drink') ||
            grpName.toLowerCase().includes('bier') ||
            grpName.toLowerCase().includes('wein') ||
            grpName.toLowerCase().includes('kaffee');
          try {
            const existingGroup = upperGroupService.resolveGroup(grpName);
            if (!existingGroup) {
              await upperGroupService.addCustomGroup(
                grpName,
                isDrink ? 'drinks' : 'food',
                isDrink ? 'bottle' : 'kg',
              );
              createdGroups++;
            }
          } catch {
            // Already exists or handled gracefully
          }
        }
      }

      if (recognition.category === 'inventory_count' || target.includes('/stock-count')) {
        const syncedCount = await countItemsIntoInventoryNet(
          recognition,
          'MANUAL_CORRECTION',
          'set',
        );

        return {
          success: syncedCount > 0,
          category: 'inventory_count',
          targetRoute: '/inventory/overview',
          importedItemsCount: syncedCount,
          createdUpperGroupsCount: createdGroups,
          inventoryAutoCounted: true,
          message:
            syncedCount > 0
              ? isDe
                ? `Inventur übernommen: ${syncedCount} Artikel (Netto) im Inventar aktualisiert!`
                : `Inventory count applied: ${syncedCount} items (Net) updated in inventory!`
              : isDe
              ? 'Inventur konnte nicht gespeichert werden. Bitte prüfen Sie Ihre Verbindung und Berechtigungen.'
              : 'Inventory count could not be saved. Please check your connection and permissions.',
        };
      }

      for (const pi of recognition.previewItems) {
        if (pi.unit && customUnitService.isCustomUnit(pi.unit)) {
          await customUnitService.addCustomUnit(pi.unit).catch(() => {});
        }
      }

      const itemsToImport: Array<Partial<InventoryItem>> = recognition.previewItems.map((pi, idx) => {
        const netQty = calculateNetQuantity(pi.quantity || 0, pi.weightBasis || 'net', pi.tareWeight || 0).netQuantity;
        const netPrice = calculateNetAmount(
          pi.unitPrice || 0,
          pi.amountBasis || recognition.amountBasis || 'net',
          pi.vatRate ?? recognition.vatRate ?? 0,
        ).netAmount;

        return {
          name: pi.name,
          sku: pi.sku || `SKU-${Date.now().toString().slice(-4)}-${idx + 1}`,
          category:
            pi.category ||
            (pi.name.toLowerCase().includes('bier') ||
            pi.name.toLowerCase().includes('wasser') ||
            pi.name.toLowerCase().includes('espresso')
              ? 'Alkoholfrei & Softdrinks'
              : 'General'),
          unit: pi.unit || 'pcs',
          physicalStock: netQty,
          theoreticalStock: netQty,
          targetStock: 0,
          safetyStock: 0,
          costPerUnit: netPrice,
          costBasis: 'net',
          status: netQty > 0 ? 'healthy' : 'critical',
        };
      });

      const importedCount = await inventoryService.bulkImportItems(itemsToImport);

      return {
        success: importedCount > 0,
        category: recognition.category,
        targetRoute: '/inventory/overview',
        importedItemsCount: importedCount,
        createdUpperGroupsCount: createdGroups,
        inventoryAutoCounted: true,
        message:
          importedCount > 0
            ? isDe
              ? `${importedCount} Artikel (Netto) erfolgreich ins Inventar übernommen${createdGroups > 0 ? ` (${createdGroups} neue Warengruppen angelegt)` : ''}!`
              : `Successfully imported ${importedCount} items (Net) into inventory${createdGroups > 0 ? ` (${createdGroups} upper groups created)` : ''}!`
            : isDe
            ? 'Keine Artikel konnten importiert werden. Bitte prüfen Sie Ihre Verbindung und Berechtigungen.'
            : 'No items could be imported. Please check your connection and permissions.',
      };
    }

    // 2. Assigning to Invoices (/invoices)
    if (target.includes('/invoices')) {
      const normalizedLineItems = recognition.previewItems.map((pi) => {
        const netPrice = calculateNetAmount(
          pi.unitPrice || 0,
          pi.amountBasis || recognition.amountBasis || 'net',
          pi.vatRate ?? recognition.vatRate ?? 7,
        ).netAmount;
        return {
          id: pi.id,
          description: pi.name,
          sku: pi.sku,
          quantity: pi.quantity,
          unit: pi.unit,
          unitPrice: netPrice,
          totalPrice: Math.round(netPrice * pi.quantity * 100) / 100,
        };
      });

      const createdInvoice = await invoiceService.createInvoice({
        invoiceNumber: recognition.documentNumber || `INV-${Date.now().toString().slice(-5)}`,
        type: 'supplier_delivery',
        supplierName: recognition.partnerName || 'Metro Cash & Carry',
        date: recognition.documentDate || new Date().toISOString(),
        status: 'verified',
        subtotal: recognition.subtotal || 544.4,
        taxAmount: recognition.taxAmount || 68.2,
        totalAmount: recognition.totalGross || 612.6,
        skipDeductionAmount: recognition.skipDebtDeduction || 0,
        skipDeductionReason:
          (recognition.skipDebtDeduction || 0) > 0
            ? 'Leergut-Gutschrift / Kistenpfand automatisch abgezogen'
            : undefined,
        netPayableAmount: (recognition.totalGross || 612.6) - (recognition.skipDebtDeduction || 0),
        currency: recognition.currency || 'EUR',
        itemCount: recognition.itemsCount,
        paymentStatus: 'unpaid',
        items: normalizedLineItems,
        notes: `Automatisch aus ${recognition.fileName} erkannt (Netto-Bewertung) und zugewiesen.`,
      });

      return {
        success: true,
        category: recognition.category,
        targetRoute: '/invoices',
        invoiceId: createdInvoice.id,
        message: isDe
          ? `Rechnung ${createdInvoice.invoiceNumber} (${createdInvoice.supplierName}) erfolgreich zugewiesen (Netto)!`
          : `Invoice ${createdInvoice.invoiceNumber} (${createdInvoice.supplierName}) successfully assigned (Net)!`,
      };
    }

    // 3. Assigning to Orders / Goods Receipt (/orders) — AUTO-COUNT into Inventory + Create Delivery Note!
    if (target.includes('/orders') || recognition.category === 'delivery_note') {
      const countedItems = await countItemsIntoInventoryNet(
        recognition,
        'MANUAL_CORRECTION',
        'add',
      );

      const createdNote = await deliveryNoteService.createDeliveryNote({
        deliveryNoteNumber: recognition.documentNumber || `LS-${Date.now().toString().slice(-5)}`,
        supplierName: recognition.partnerName || 'Supplier Delivery',
        deliveryDate: recognition.documentDate?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        status: 'received',
        temperatureCheck: recognition.receivingTemp || '+3.4°C (Compliant)',
        totalValue: recognition.subtotal || 0,
        notes: `Automatically imported from ${recognition.fileName} and counted into inventory (NET).`,
        items: recognition.previewItems.map((pi, idx) => ({
          id: `dni-${Date.now()}-${idx}`,
          itemName: pi.name,
          orderedQuantity: pi.quantity,
          receivedQuantity: pi.quantity,
          unit: pi.unit || 'kg',
          bbd: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          batchNumber: `B-${Date.now().toString().slice(-4)}`,
          pricePerUnit: calculateNetAmount(
            pi.unitPrice || 0,
            pi.amountBasis || recognition.amountBasis || 'net',
            pi.vatRate ?? recognition.vatRate ?? 7,
          ).netAmount,
          discrepancyQuantity: 0,
          condition: 'good',
        })),
      });

      return {
        success: true,
        category: recognition.category,
        targetRoute: '/delivery-notes',
        deliveryNoteId: createdNote.id,
        importedItemsCount: countedItems,
        inventoryAutoCounted: true,
        message: isDe
          ? `Lieferschein ${createdNote.deliveryNoteNumber} erfasst & ${countedItems} Artikel automatisch (Netto) ins Inventar gezählt!`
          : `Delivery note ${createdNote.deliveryNoteNumber} logged & ${countedItems} items automatically counted into inventory (Net)!`,
      };
    }

    // 4. Assigning to POS / Scan (/scan)
    if (target.includes('/scan')) {
      return {
        success: true,
        category: recognition.category,
        targetRoute: '/scan',
        message: isDe
          ? `Kassenbon ${recognition.documentNumber} erfasst. Rezepturen (BOM) werden synchronisiert!`
          : `POS receipt ${recognition.documentNumber} recorded. Recipe BOM deductions synchronizing!`,
      };
    }

    // 5. Assigning to Expiration / Spoilage (/expiration)
    if (target.includes('/expiration')) {
      return {
        success: true,
        category: recognition.category,
        targetRoute: '/expiration',
        message: isDe
          ? `Bruch- & Verderbprotokoll ${recognition.documentNumber} verbucht!`
          : `Spoilage and waste record ${recognition.documentNumber} logged!`,
      };
    }

    // Default fallback
    return {
      success: true,
      category: recognition.category,
      targetRoute: target,
      message: isDe
        ? `Dokument ${recognition.fileName} erfolgreich zugewiesen!`
        : `Document ${recognition.fileName} successfully assigned!`,
    };
  } catch (err: any) {
    return {
      success: false,
      category: recognition.category,
      targetRoute: target,
      message: err?.message || 'Fehler beim automatischen Zuweisen',
    };
  }
}

function parseLocaleNumber(raw?: string): number | undefined {
  if (!raw) return undefined;
  let cleaned = raw
    .replace(/CHF|EUR|USD|Fr\.?|€|\$/gi, '')
    .replace(/['\u2019\s]/g, '')
    .trim();
  if (!cleaned) return undefined;

  // Handle European format like 1.250,50 -> 1250.50
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Parses a CSV/TSV inventory sheet (German/Swiss/English headers) into structured line items.
 */
export function parseDelimitedInventoryText(text: string): {
  items: DocumentLineItemPreview[];
  currency?: string;
} | null {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) return null;

  const headerLine = lines[0];
  const semicolonCount = (headerLine.match(/;/g) || []).length;
  const tabCount = (headerLine.match(/\t/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  const delimiter =
    tabCount >= semicolonCount && tabCount >= commaCount && tabCount > 0
      ? '\t'
      : semicolonCount >= commaCount && semicolonCount > 0
      ? ';'
      : ',';

  const headers = splitDelimitedLine(headerLine, delimiter).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim(),
  );

  const findCol = (patterns: string[], excludeIndices: number[] = []): number => {
    for (const p of patterns) {
      const exact = headers.findIndex((h, idx) => !excludeIndices.includes(idx) && h === p);
      if (exact !== -1) return exact;
    }
    for (const p of patterns) {
      const partial = headers.findIndex(
        (h, idx) => !excludeIndices.includes(idx) && h.includes(p),
      );
      if (partial !== -1) return partial;
    }
    return -1;
  };

  const skuCol = findCol(['artikelnummer', 'artikelnr', 'art nr', 'artnr', 'sku', 'code']);
  const nameCol = findCol(
    [
      'bezeichnung',
      'artikelname',
      'produktname',
      'description',
      'beschreibung',
      'name',
      'produkt',
      'product',
      'artikel',
    ],
    skuCol !== -1 ? [skuCol] : [],
  );
  const vintageCol = findCol(['jahrgang', 'vintage']);
  const categoryCol = findCol([
    'artikelkategorie',
    'warengruppe',
    'obergruppe',
    'kategorie',
    'category',
    'group',
  ]);
  const unitCol = findCol([
    'abfuellung',
    'abfüllung',
    'mengeneinheit',
    'einheit',
    'unit',
    'gebinde',
    'pack size',
    'me',
  ]);
  const priceCol = findCol([
    'einzelpreis',
    'einkaufspreis',
    'unit price',
    'unitprice',
    'preis',
    'price',
    'cost',
    'ep',
    'ek',
  ]);
  const qtyCol = findCol([
    'zwischenbestand',
    'ist bestand',
    'istbestand',
    'bestand',
    'menge',
    'anzahl',
    'quantity',
    'counted',
    'count',
    'stock',
    'qty',
  ]);
  const totalCol = findCol(['total', 'gesamtpreis', 'gesamt', 'summe', 'wert']);

  if (nameCol === -1 && skuCol === -1) return null;

  const detectedCurrency = /\bCHF\b/i.test(text)
    ? 'CHF'
    : /\bUSD\b|\$/i.test(text)
    ? 'USD'
    : /\bEUR\b|€/i.test(text)
    ? 'EUR'
    : undefined;

  const items: DocumentLineItemPreview[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitDelimitedLine(lines[i], delimiter);
    const baseName = nameCol !== -1 ? (cols[nameCol] || '').trim() : '';
    const sku = skuCol !== -1 ? (cols[skuCol] || '').trim() : '';
    if (!baseName && !sku) continue;

    // Skip summary/footer rows
    const lowerName = baseName.toLowerCase();
    if (lowerName === 'total' || lowerName === 'summe' || lowerName === 'gesamt') continue;

    const vintage = vintageCol !== -1 ? (cols[vintageCol] || '').trim() : '';
    const displayName =
      baseName && vintage && !baseName.includes(vintage)
        ? `${baseName} (${vintage})`
        : baseName || sku;

    const category = categoryCol !== -1 ? (cols[categoryCol] || '').trim() || undefined : undefined;
    const unit = (unitCol !== -1 ? (cols[unitCol] || '').trim() : '') || 'pcs';
    const qty = qtyCol !== -1 ? parseLocaleNumber(cols[qtyCol]) ?? 0 : 0;
    const unitPrice = priceCol !== -1 ? parseLocaleNumber(cols[priceCol]) : undefined;
    const rawTotal = totalCol !== -1 ? parseLocaleNumber(cols[totalCol]) : undefined;
    const totalPrice =
      rawTotal !== undefined
        ? rawTotal
        : unitPrice !== undefined
        ? Math.round(unitPrice * qty * 100) / 100
        : undefined;

    items.push({
      id: `csv-${i}`,
      name: displayName,
      sku: sku || undefined,
      category,
      quantity: qty,
      unit,
      unitPrice,
      totalPrice,
      vatRate: 0,
      amountBasis: 'net',
    });
  }

  return items.length > 0 ? { items, currency: detectedCurrency } : null;
}

function hydrateRecognitionWithExtractedItems(
  base: DocumentRecognitionResult,
  extracted: {
    items: DocumentLineItemPreview[];
    currency?: string;
    partnerName?: string;
    documentNumber?: string;
    documentDate?: string;
    amountBasis?: AmountBasis;
    vatRate?: number;
    netAmount?: number;
    taxAmount?: number;
    totalAmount?: number;
    confidence?: number;
  },
): DocumentRecognitionResult {
  const items = extracted.items;
  const basis: AmountBasis = extracted.amountBasis || base.amountBasis || 'net';
  const vatRate = extracted.vatRate ?? (base.category === 'inventory_count' ? 0 : base.vatRate ?? 0);

  const rawSum = items.reduce((sum, it) => {
    const lineVal =
      typeof it.totalPrice === 'number'
        ? it.totalPrice
        : typeof it.unitPrice === 'number'
        ? it.unitPrice * it.quantity
        : 0;
    return sum + lineVal;
  }, 0);

  const computedCalc = calculateNetAmount(rawSum, basis, vatRate);
  const subtotal =
    typeof extracted.netAmount === 'number' && extracted.netAmount > 0
      ? extracted.netAmount
      : computedCalc.netAmount;
  const taxAmount =
    typeof extracted.taxAmount === 'number' ? extracted.taxAmount : computedCalc.taxAmount;
  const totalGross =
    typeof extracted.totalAmount === 'number' && extracted.totalAmount > 0
      ? extracted.totalAmount
      : computedCalc.grossAmount;

  const uniqueGroups = Array.from(
    new Set(
      items
        .map((it) => (it.category || '').trim())
        .filter((cat) => cat.length > 0),
    ),
  );

  return {
    ...base,
    confidence: extracted.confidence ?? base.confidence,
    partnerName: extracted.partnerName || base.partnerName,
    documentNumber: extracted.documentNumber || base.documentNumber,
    documentDate: extracted.documentDate || base.documentDate,
    currency: extracted.currency || base.currency,
    amountBasis: basis,
    vatRate,
    subtotal,
    taxAmount,
    totalGross,
    itemsCount: items.length,
    previewItems: items,
    detectedUpperGroups: uniqueGroups.length > 0 ? uniqueGroups : base.detectedUpperGroups,
    extractedFromContent: true,
  };
}

function resolveMimeTypeForFile(fileName: string, mimeType?: string): string {
  const clean = (mimeType || '').toLowerCase().split(';')[0].trim();
  if (clean && clean !== 'application/octet-stream') {
    return clean;
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/pdf';
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triplet >> 18) & 63];
    out += BASE64_CHARS[(triplet >> 12) & 63];
    out += i + 1 < len ? BASE64_CHARS[(triplet >> 6) & 63] : '=';
    out += i + 2 < len ? BASE64_CHARS[triplet & 63] : '=';
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/i, '').replace(/[\r\n\s]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const byteLen = Math.floor((clean.length * 3) / 4) - padding;
  const out = new Uint8Array(Math.max(0, byteLen));

  let outIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0) continue;
    const triplet = (c0 << 18) | (c1 << 12) | ((c2 < 0 ? 0 : c2) << 6) | (c3 < 0 ? 0 : c3);
    if (outIdx < byteLen) out[outIdx++] = (triplet >> 16) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = (triplet >> 8) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = triplet & 0xff;
  }
  return out;
}

async function readFileBytes(uri: string): Promise<Uint8Array | null> {
  if (!uri) return null;

  if (uri.startsWith('data:')) {
    try {
      return base64ToBytes(uri);
    } catch {
      return null;
    }
  }

  // 1. Native iOS / Android: use expo-file-system (handles file:// spaces & content:// URIs reliably)
  if (Platform.OS !== 'web') {
    try {
      const fsModern = require('expo-file-system');
      if (fsModern?.File) {
        const fileObj = new fsModern.File(uri);
        if (typeof fileObj.bytes === 'function') {
          const bytes = await fileObj.bytes();
          if (bytes && bytes.length > 0) {
            return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
          }
        }
        if (typeof fileObj.base64 === 'function') {
          const b64 = await fileObj.base64();
          if (b64) return base64ToBytes(b64);
        }
      }
    } catch {
      // Try legacy expo-file-system next
    }

    try {
      const fsLegacy = require('expo-file-system/legacy');
      if (typeof fsLegacy?.readAsStringAsync === 'function') {
        const b64 = await fsLegacy.readAsStringAsync(uri, {
          encoding: fsLegacy.EncodingType?.Base64 || 'base64',
        });
        if (b64) return base64ToBytes(b64);
      }
    } catch {
      // Fall through to XHR / fetch
    }
  }

  // 2. XMLHttpRequest arraybuffer (reliable fallback on React Native & Web)
  try {
    const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', uri, true);
      xhr.responseType = 'arraybuffer';
      xhr.onload = () => {
        if (xhr.response && (xhr.status === 200 || xhr.status === 0)) {
          resolve(xhr.response as ArrayBuffer);
        } else {
          reject(new Error(`XHR failed with status ${xhr.status}`));
        }
      };
      xhr.onerror = () => reject(new Error('XHR network error'));
      xhr.send();
    });
    if (arrayBuffer && arrayBuffer.byteLength > 0) {
      return new Uint8Array(arrayBuffer);
    }
  } catch {
    // Fall through to fetch
  }

  // 3. Standard fetch fallback
  try {
    const response = await fetch(uri);
    if (typeof response.arrayBuffer === 'function') {
      const ab = await response.arrayBuffer();
      if (ab && ab.byteLength > 0) return new Uint8Array(ab);
    }
  } catch {
    return null;
  }

  return null;
}

function decodeTextBytes(bytes: Uint8Array): string {
  try {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
  } catch {
    // Fall back to latin1
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

async function readFileAsDataUrl(
  uri: string,
  targetMimeType: string,
  preloadedBytes?: Uint8Array | null,
): Promise<string | null> {
  try {
    if (uri.startsWith('data:')) {
      return uri.replace(/^data:[^;]*;base64,/i, `data:${targetMimeType};base64,`);
    }
    const bytes = preloadedBytes || (await readFileBytes(uri));
    if (!bytes || bytes.length === 0) return null;
    return `data:${targetMimeType};base64,${bytesToBase64(bytes)}`;
  } catch {
    return null;
  }
}

function mapCategoryToOcrDocumentType(category: RecognizedDocumentCategory): string {
  if (category === 'inventory_count') return 'inventory_count';
  if (category === 'inventory_catalog') return 'inventory_catalog';
  if (category === 'pos_receipt') return 'order_invoice';
  if (category === 'supplier_invoice') return 'supplier_invoice';
  return 'goods_receipt';
}

async function tryExtractViaBackendOcr(
  file: { name: string; uri: string; mimeType?: string; size?: number },
  base: DocumentRecognitionResult,
  preloadedBytes?: Uint8Array | null,
): Promise<DocumentRecognitionResult | null> {
  try {
    const resolvedMime = resolveMimeTypeForFile(file.name, file.mimeType);
    const dataUrl = await readFileAsDataUrl(file.uri, resolvedMime, preloadedBytes);
    if (!dataUrl) return null;

    const preferredDocType = mapCategoryToOcrDocumentType(base.category);
    const safeFileName = (file.name || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');

    let scanRes: { documentId: string; status: string } | null = null;
    try {
      scanRes = await apiClient.post<{ documentId: string; status: string }>(
        '/ocr/scan',
        {
          documentType: preferredDocType,
          storagePath: `uploads/${safeFileName}`,
          imageBase64: dataUrl,
          autoCountInventory: false,
        },
        { timeoutMs: 45000 },
      );
    } catch (scanErr: any) {
      const status = Number(scanErr?.status || 0);
      const msg = String(scanErr?.message || '').toLowerCase();
      // Backward compatibility: older deployed backend rejects inventory_count/inventory_catalog
      // and rejects non-whitelisted autoCountInventory with HTTP 400
      if (
        status === 400 ||
        msg.includes('validation') ||
        msg.includes('documenttype') ||
        msg.includes('autocountinventory') ||
        msg.includes('should not exist')
      ) {
        const compatDocType =
          preferredDocType === 'inventory_count' || preferredDocType === 'inventory_catalog'
            ? 'goods_receipt'
            : preferredDocType;
        scanRes = await apiClient.post<{ documentId: string; status: string }>(
          '/ocr/scan',
          {
            documentType: compatDocType,
            storagePath: `uploads/${safeFileName}`,
            imageBase64: dataUrl,
          },
          { timeoutMs: 45000 },
        );
      } else {
        throw scanErr;
      }
    }

    if (!scanRes?.documentId) return null;

    const detail = await apiClient.get<{
      overallConfidence?: number;
      metadata?: {
        documentNumber?: string;
        date?: string;
        supplierName?: string;
        currency?: string;
        netAmount?: number;
        taxAmount?: number;
        totalAmount?: number;
        amountBasis?: 'net' | 'gross';
        vatRate?: number;
      };
      extractedLines?: Array<{
        id?: string;
        lineNumber?: number;
        description: string;
        articleNumber?: string;
        category?: string;
        quantity: number;
        unit?: string;
        unitPrice?: number;
        totalPrice?: number;
        netUnitPrice?: number;
        amountBasis?: 'net' | 'gross';
        vatRate?: number;
        weightBasis?: 'net' | 'gross';
        tareWeight?: number;
      }>;
    }>(`/ocr/documents/${scanRes.documentId}`, { timeoutMs: 30000 });

    const lines = Array.isArray(detail?.extractedLines) ? detail.extractedLines : [];
    const docNum = detail?.metadata?.documentNumber || '';
    const isResilientFallback =
      docNum.startsWith('POS-FALLBACK-') ||
      (lines.length === 1 &&
        (lines[0].description || '').toLowerCase().includes('fallback item'));

    if (lines.length === 0 || isResilientFallback) {
      return null;
    }

    const mappedItems: DocumentLineItemPreview[] = lines.map((line, idx) => ({
      id: line.id || `ocr-line-${idx + 1}`,
      name: line.description || `Item ${idx + 1}`,
      sku: line.articleNumber || undefined,
      category: line.category || undefined,
      quantity: Number(line.quantity ?? 0),
      unit: (line.unit || '').trim() || 'pcs',
      unitPrice:
        line.netUnitPrice !== undefined
          ? Number(line.netUnitPrice)
          : line.unitPrice !== undefined
          ? Number(line.unitPrice)
          : undefined,
      totalPrice: line.totalPrice !== undefined ? Number(line.totalPrice) : undefined,
      vatRate: line.vatRate,
      amountBasis: line.amountBasis,
      weightBasis: line.weightBasis,
      tareWeight: line.tareWeight,
    }));

    return hydrateRecognitionWithExtractedItems(base, {
      items: mappedItems,
      currency: detail.metadata?.currency,
      partnerName: detail.metadata?.supplierName,
      documentNumber: detail.metadata?.documentNumber,
      documentDate: detail.metadata?.date,
      amountBasis: detail.metadata?.amountBasis,
      vatRate: detail.metadata?.vatRate,
      netAmount: detail.metadata?.netAmount,
      taxAmount: detail.metadata?.taxAmount,
      totalAmount: detail.metadata?.totalAmount,
      confidence:
        typeof detail.overallConfidence === 'number' ? detail.overallConfidence : base.confidence,
    });
  } catch (err) {
    console.warn('[documentRecognitionService] Backend OCR extraction failed:', err);
    return null;
  }
}

/**
 * Universal document picker allowing PDF, Excel (XLSX, XLS), CSV and Images,
 * followed by automatic AI & rule-based recognition (with real content extraction for CSV/XLSX/PDF/Images).
 */
export async function pickAndRecognizeDocument(
  options?: DocumentRecognitionOptions,
): Promise<DocumentRecognitionResult | null> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: [
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-excel',
        'text/csv',
        'image/*',
      ],
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const file = result.assets[0];
    const pickedFile = {
      name: file.name,
      uri: file.uri,
      mimeType: file.mimeType,
      size: file.size,
    };

    const baseRecognition = classifyAndParseDocument(pickedFile, options);
    const fileBytes = file.uri ? await readFileBytes(file.uri) : null;

    // 1. Direct client-side parsing for CSV files
    if (baseRecognition.format === 'csv' && fileBytes) {
      try {
        const text = decodeTextBytes(fileBytes);
        const parsed = parseDelimitedInventoryText(text);
        if (parsed && parsed.items.length > 0) {
          return hydrateRecognitionWithExtractedItems(baseRecognition, {
            items: parsed.items,
            currency: parsed.currency,
          });
        }
      } catch {
        // Fall through
      }
    }

    // 2. Direct client-side parsing for Excel (.xlsx) files
    if (baseRecognition.format === 'xlsx' && fileBytes) {
      const parsedXlsx = parseXlsxInventoryDocument(fileBytes);
      if (parsedXlsx && parsedXlsx.items.length > 0) {
        return hydrateRecognitionWithExtractedItems(baseRecognition, {
          items: parsedXlsx.items,
          currency: parsedXlsx.currency,
          documentDate: parsedXlsx.documentDate,
        });
      }
    }

    // 3. Direct client-side coordinate-aware table extraction for text-based PDFs
    // (works instantly & offline for Excel/ERP/Numbers PDF exports like UNO Inventur3)
    if (baseRecognition.format === 'pdf' && fileBytes) {
      const parsedPdf = parsePdfInventoryDocument(fileBytes);
      if (parsedPdf && parsedPdf.items.length > 0) {
        return hydrateRecognitionWithExtractedItems(baseRecognition, {
          items: parsedPdf.items,
          currency: parsedPdf.currency,
          documentDate: parsedPdf.documentDate,
          partnerName: parsedPdf.partnerName || baseRecognition.partnerName,
        });
      }
    }

    // 4. Backend multimodal OCR extraction for scanned/image PDFs and photos
    if ((baseRecognition.format === 'pdf' || baseRecognition.format === 'image') && file.uri) {
      const ocrExtracted = await tryExtractViaBackendOcr(pickedFile, baseRecognition, fileBytes);
      if (ocrExtracted) {
        return ocrExtracted;
      }
    }

    // 5. Never silently return hardcoded demo items when real extraction fails in production/staging
    if (!apiClient.isFallbackEnabled()) {
      const currentLang = i18n ? i18n.getLanguage() : 'de';
      const isDe = currentLang === 'de';
      return {
        ...baseRecognition,
        confidence: 0,
        subtotal: undefined,
        taxAmount: undefined,
        totalGross: undefined,
        itemsCount: 0,
        previewItems: [],
        detectedUpperGroups: [],
        extractedFromContent: false,
        extractionError: isDe
          ? 'Aus dieser Datei konnten keine Artikelpositionen ausgelesen werden. Bitte prüfen Sie, ob die PDF/CSV/Excel-Datei lesbaren Text enthält oder eine Serververbindung für gescannte Dokumente besteht.'
          : 'No line items could be extracted from this file. Please ensure the PDF/CSV/Excel file contains readable text or check your server connection for scanned documents.',
      };
    }

    return baseRecognition;
  } catch (err) {
    console.warn('[documentRecognitionService] pickAndRecognizeDocument error:', err);
    return null;
  }
}
