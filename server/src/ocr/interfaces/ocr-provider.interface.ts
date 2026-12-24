export type OcrProviderType =
  | 'google_document_ai'
  | 'gemini_vision'
  | 'azure_document_intelligence'
  | 'aws_textract'
  | 'mock_provider';

export interface RawOcrLineItem {
  lineNumber: number;
  rawText: string;
  description: string;
  articleNumber?: string;
  category?: string;
  quantity: number;
  unit?: string;
  unitPrice?: number;
  totalPrice?: number;
  confidence: number;
  amountBasis?: 'net' | 'gross';
  vatRate?: number;
  netUnitPrice?: number;
  grossUnitPrice?: number;
  weightBasis?: 'net' | 'gross';
  grossQuantity?: number;
  tareWeight?: number;
  netQuantity?: number;
}

export interface RawOcrMetadata {
  documentNumber?: string;
  date?: string;
  supplierName?: string;
  currency?: string;
  netAmount?: number;
  taxAmount?: number;
  totalAmount?: number;
  amountBasis?: 'net' | 'gross';
  vatRate?: number;
  amountBasisReason?: string;
  inventoryAutoCounted?: boolean;
  autoCountedAt?: string;
  sourceChannel?: 'mobile_scan' | 'email_inbound' | 'document_import';
  senderEmail?: string;
  recipientEmail?: string;
}

export interface RawOcrExtractionResult {
  providerId: OcrProviderType;
  processingDurationMs: number;
  overallConfidence: number;
  metadata: RawOcrMetadata;
  lineItems: RawOcrLineItem[];
  rawResponse?: Record<string, unknown>;
}

export interface OcrProcessOptions {
  languageHints?: string[];
  documentType?: string;
  expectedCurrency?: string;
}

/**
 * Core OCR Provider abstraction interface.
 * Decouples all OCR consumers and business logic from specific cloud vendor APIs.
 */
export interface OCRProvider {
  readonly providerId: OcrProviderType;
  readonly providerName: string;

  processDocument(
    content: Buffer,
    mimeType: string,
    options?: OcrProcessOptions,
  ): Promise<RawOcrExtractionResult>;

  healthCheck(): Promise<boolean>;
}

// Alias for clean naming consistency
export type IOcrProvider = OCRProvider;
