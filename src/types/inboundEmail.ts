import { AmountBasis } from '@/utils/netGrossCalculator';

export interface InboundEmailConfig {
  storeId: string;
  inboundEmail: string;
  enabled: boolean;
  autoCountDeliveryReceipts: boolean;
  alwaysUseNetAmount: boolean;
  defaultVatRate: number;
  allowedSenders: string[];
  webhookUrl: string;
  updatedAt: string;
}

export interface InboundEmailLineItem {
  description: string;
  quantity: number;
  unit: string;
  unitPriceNet: number;
  unitPriceGross: number;
  totalNet: number;
  vatRate: number;
}

export interface InboundEmailMessage {
  id: string;
  storeId: string;
  recipientEmail: string;
  senderEmail: string;
  supplierName: string;
  subject: string;
  documentType: 'supplier_invoice' | 'delivery_note';
  documentNumber: string;
  amountBasis: AmountBasis;
  vatRate: number;
  netAmount: number;
  taxAmount: number;
  grossAmount: number;
  currency: string;
  status: 'processed' | 'needs_review' | 'failed';
  inventoryAutoCounted: boolean;
  countedItemsCount: number;
  attachmentName?: string;
  ocrDocumentId?: string;
  items: InboundEmailLineItem[];
  receivedAt: string;
}
