import {
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AmountBasis,
  calculateNetAmount,
  detectAmountBasis,
} from '../common/utils/net-gross.util';
import { SupabaseService } from '../database/supabase.service';
import { OcrRepository } from '../ocr/ocr.repository';
import { OcrProviderFactory } from '../ocr/providers/ocr-provider.factory';
import {
  InboundEmailWebhookDto,
  SimulateInboundEmailDto,
  UpdateInboundEmailConfigDto,
} from './dto/inbound-email.dto';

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

export interface InboundEmailMessageRecord {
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

const DEFAULT_STORE_ID = '01915dfa-9012-7000-8000-000000000002';

@Injectable()
export class InboundEmailService {
  private readonly logger = new Logger(InboundEmailService.name);
  private readonly configStore = new Map<string, InboundEmailConfig>();
  private readonly emailToStoreIndex = new Map<string, string>();
  private readonly messageStore = new Map<string, InboundEmailMessageRecord[]>();

  constructor(
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
    private readonly ocrProviderFactory: OcrProviderFactory,
    private readonly ocrRepository: OcrRepository,
  ) {}

  private buildWebhookUrl(): string {
    const base =
      this.configService.get<string>('APP_PUBLIC_URL') ||
      process.env.APP_PUBLIC_URL ||
      'https://stockpulse-backend-staging-847107251833.europe-west3.run.app';
    return `${base.replace(/\/$/, '')}/api/v1/inbound-email/webhook`;
  }

  private extractEmailAddress(raw?: string): string {
    if (!raw) return '';
    const angleMatch = raw.match(/<([^>]+)>/);
    const extracted = angleMatch ? angleMatch[1] : raw;
    return extracted.trim().toLowerCase();
  }

  private extractSenderName(rawFrom?: string, fallbackEmail?: string): string {
    if (rawFrom && rawFrom.includes('<')) {
      const display = rawFrom.split('<')[0].replace(/["']/g, '').trim();
      if (display) return display;
    }
    const email = fallbackEmail || this.extractEmailAddress(rawFrom);
    if (email && email.includes('@')) {
      const domain = email.split('@')[1].split('.')[0];
      return domain.charAt(0).toUpperCase() + domain.slice(1);
    }
    return 'Supplier';
  }

  private defaultConfigForStore(storeId: string): InboundEmailConfig {
    const shortSlug = storeId.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase() || 'store';
    const defaultEmail =
      process.env.DEFAULT_INBOUND_INVOICE_EMAIL || `invoice@${shortSlug}.stockpulse.app`;
    return {
      storeId,
      inboundEmail: defaultEmail,
      enabled: true,
      autoCountDeliveryReceipts: true,
      alwaysUseNetAmount: true,
      defaultVatRate: 7,
      allowedSenders: [],
      webhookUrl: this.buildWebhookUrl(),
      updatedAt: new Date().toISOString(),
    };
  }

  async getConfig(storeId: string): Promise<InboundEmailConfig> {
    const cached = this.configStore.get(storeId);
    if (cached) {
      return cached;
    }

    const client = this.supabaseService.getAdminClient();
    if (client) {
      try {
        const { data } = await client
          .from('store_inbound_email_configs')
          .select('*')
          .eq('store_id', storeId)
          .single();

        if (data) {
          const loaded: InboundEmailConfig = {
            storeId,
            inboundEmail: data.inbound_email,
            enabled: data.enabled !== false,
            autoCountDeliveryReceipts: data.auto_count_delivery_receipts !== false,
            alwaysUseNetAmount: data.always_use_net_amount !== false,
            defaultVatRate: Number(data.default_vat_rate ?? 7),
            allowedSenders: Array.isArray(data.allowed_senders) ? data.allowed_senders : [],
            webhookUrl: this.buildWebhookUrl(),
            updatedAt: data.updated_at || new Date().toISOString(),
          };
          this.configStore.set(storeId, loaded);
          this.emailToStoreIndex.set(loaded.inboundEmail.toLowerCase(), storeId);
          return loaded;
        }
      } catch {
        // Table may not be migrated yet; safely use in-memory defaults
      }
    }

    const fallback = this.defaultConfigForStore(storeId);
    this.configStore.set(storeId, fallback);
    this.emailToStoreIndex.set(fallback.inboundEmail.toLowerCase(), storeId);
    return fallback;
  }

  async updateConfig(
    storeId: string,
    dto: UpdateInboundEmailConfigDto,
  ): Promise<InboundEmailConfig> {
    const existing = await this.getConfig(storeId);
    const oldEmail = existing.inboundEmail.toLowerCase();

    const updated: InboundEmailConfig = {
      ...existing,
      inboundEmail: dto.inboundEmail ? dto.inboundEmail.trim().toLowerCase() : existing.inboundEmail,
      enabled: dto.enabled !== undefined ? dto.enabled : existing.enabled,
      autoCountDeliveryReceipts:
        dto.autoCountDeliveryReceipts !== undefined
          ? dto.autoCountDeliveryReceipts
          : existing.autoCountDeliveryReceipts,
      alwaysUseNetAmount:
        dto.alwaysUseNetAmount !== undefined ? dto.alwaysUseNetAmount : existing.alwaysUseNetAmount,
      defaultVatRate: dto.defaultVatRate !== undefined ? dto.defaultVatRate : existing.defaultVatRate,
      allowedSenders: dto.allowedSenders !== undefined ? dto.allowedSenders : existing.allowedSenders,
      webhookUrl: this.buildWebhookUrl(),
      updatedAt: new Date().toISOString(),
    };

    if (oldEmail !== updated.inboundEmail.toLowerCase()) {
      this.emailToStoreIndex.delete(oldEmail);
    }
    this.configStore.set(storeId, updated);
    this.emailToStoreIndex.set(updated.inboundEmail.toLowerCase(), storeId);

    const client = this.supabaseService.getAdminClient();
    if (client) {
      try {
        await client.from('store_inbound_email_configs').upsert(
          {
            store_id: storeId,
            inbound_email: updated.inboundEmail,
            enabled: updated.enabled,
            auto_count_delivery_receipts: updated.autoCountDeliveryReceipts,
            always_use_net_amount: updated.alwaysUseNetAmount,
            default_vat_rate: updated.defaultVatRate,
            allowed_senders: updated.allowedSenders,
            updated_at: updated.updatedAt,
          },
          { onConflict: 'store_id' },
        );
      } catch (err: any) {
        this.logger.warn(`Persisting inbound email config skipped (table may be pending): ${err?.message}`);
      }
    }

    return updated;
  }

  async resolveStoreByRecipientEmail(recipientEmail: string, explicitStoreId?: string): Promise<string> {
    if (explicitStoreId) return explicitStoreId;
    const normalized = this.extractEmailAddress(recipientEmail);
    if (!normalized) return DEFAULT_STORE_ID;

    const indexed = this.emailToStoreIndex.get(normalized);
    if (indexed) return indexed;

    const client = this.supabaseService.getAdminClient();
    if (client) {
      try {
        const { data } = await client
          .from('store_inbound_email_configs')
          .select('store_id')
          .ilike('inbound_email', normalized)
          .limit(1);
        if (data && data.length > 0 && data[0].store_id) {
          this.emailToStoreIndex.set(normalized, data[0].store_id);
          return data[0].store_id;
        }
      } catch {
        // Ignore if table does not exist yet
      }
    }

    return DEFAULT_STORE_ID;
  }

  /**
   * Classifies whether an incoming supplier email represents a Delivery Note or Supplier Invoice.
   */
  classifyEmailDocumentType(subject: string, body: string, attachmentName?: string): 'supplier_invoice' | 'delivery_note' {
    const combined = `${subject} ${body} ${attachmentName || ''}`.toLowerCase();
    const deliveryKeywords = [
      'lieferschein',
      'delivery note',
      'delivery receipt',
      'goods receipt',
      'wareneingang',
      'pakbon',
      'bon de livraison',
      'albaran',
      'bolla di consegna',
    ];
    if (deliveryKeywords.some((kw) => combined.includes(kw))) {
      return 'delivery_note';
    }
    return 'supplier_invoice';
  }

  /**
   * Parses structured item lines from plain-text supplier email bodies.
   * Supports lines like: "20 kg Chicken Breast @ 4.80" or "Chicken Breast - 20 kg - 4.80 EUR"
   */
  parseTextBodyLines(
    bodyText: string,
    basis: AmountBasis,
    vatRate: number,
  ): InboundEmailLineItem[] {
    const items: InboundEmailLineItem[] = [];
    const lines = (bodyText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      // Pattern 1: "20 kg Chicken Breast @ 4.80" or "20x Milk 1.10"
      const m1 = line.match(
        /^(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|pcs|stk|fl|kiste|crate|pack|box|can|bottle|x)?\s+([a-zA-Z0-9äöüÄÖÜß\s.,%/-]{2,60}?)\s*(?:@|à|x|-|:)\s*€?\s*(\d+(?:[.,]\d+)?)/i,
      );
      if (m1) {
        const qty = parseFloat(m1[1].replace(',', '.'));
        const rawUnit = (m1[2] || 'pcs').toLowerCase();
        const unit = rawUnit === 'x' || rawUnit === 'stk' ? 'pcs' : rawUnit === 'l' ? 'L' : rawUnit;
        const description = m1[3].trim();
        const rawUnitPrice = parseFloat(m1[4].replace(',', '.'));
        if (!isNaN(qty) && qty > 0 && !isNaN(rawUnitPrice)) {
          const calc = calculateNetAmount(rawUnitPrice, basis, vatRate);
          items.push({
            description,
            quantity: qty,
            unit,
            unitPriceNet: calc.netAmount,
            unitPriceGross: calc.grossAmount,
            totalNet: Math.round(calc.netAmount * qty * 100) / 100,
            vatRate,
          });
        }
      }
    }

    return items;
  }

  /**
   * Processes an inbound supplier email webhook (SendGrid / Mailgun / Postmark / Resend / generic).
   */
  async processInboundWebhook(
    dto: InboundEmailWebhookDto,
    webhookSecretHeader?: string,
  ): Promise<InboundEmailMessageRecord> {
    const configuredSecret =
      this.configService.get<string>('INBOUND_EMAIL_WEBHOOK_SECRET') ||
      process.env.INBOUND_EMAIL_WEBHOOK_SECRET;
    if (configuredSecret && webhookSecretHeader !== configuredSecret) {
      throw new UnauthorizedException('Invalid inbound email webhook secret');
    }

    const recipientEmail = this.extractEmailAddress(dto.to || dto.recipient || 'invoice@test2.com');
    const rawFrom = dto.from || dto.sender || 'supplier@example.com';
    const senderEmail = this.extractEmailAddress(rawFrom);
    const supplierName = this.extractSenderName(rawFrom, senderEmail);
    const subject = dto.subject || 'Supplier Document';
    const bodyText = dto.text || dto.bodyPlain || '';
    const firstAttachment = Array.isArray(dto.attachments) ? dto.attachments[0] : undefined;

    const storeId = await this.resolveStoreByRecipientEmail(recipientEmail, dto.storeId);
    const config = await this.getConfig(storeId);
    const documentType = this.classifyEmailDocumentType(
      subject,
      bodyText,
      firstAttachment?.filename,
    );

    const basisDetection = detectAmountBasis({
      rawText: `${subject} ${bodyText}`,
      defaultVatRatePct: config.defaultVatRate,
    });

    let extractedItems: InboundEmailLineItem[] = [];
    let ocrDocumentId: string | undefined;
    let docNumber =
      subject.match(/(?:RE|INV|LS|DN|NR|#)[-\s#:]*([A-Z0-9-]{3,20})/i)?.[0]?.replace(/^#/, '') ||
      `${documentType === 'delivery_note' ? 'LS' : 'INV'}-${Date.now().toString().slice(-6)}`;
    let effectiveBasis: AmountBasis = basisDetection.basis;
    let effectiveVat = basisDetection.vatRatePct;

    // 1. If an image or PDF attachment is present, run OCR extraction
    if (firstAttachment?.contentBase64) {
      try {
        const buffer = Buffer.from(
          firstAttachment.contentBase64.replace(/^data:[^;]+;base64,/, ''),
          'base64',
        );
        const provider = this.ocrProviderFactory.getProvider();
        const ocrDoc = await this.ocrRepository.createDocument({
          storeId,
          documentType: documentType === 'delivery_note' ? 'goods_receipt' : 'supplier_invoice',
          fileName: firstAttachment.filename || 'email_attachment.pdf',
          storagePath: `stores/${storeId}/inbound-email/${Date.now()}_${firstAttachment.filename || 'doc.pdf'}`,
          mimeType: firstAttachment.contentType || 'application/pdf',
          fileSizeBytes: buffer.length,
        });
        ocrDocumentId = ocrDoc.id;

        const extraction = await provider.processDocument(
          buffer,
          firstAttachment.contentType || 'application/pdf',
          { documentType: documentType === 'delivery_note' ? 'goods_receipt' : 'supplier_invoice' },
        );
        await this.ocrRepository.saveExtractionResults(ocrDoc.id, storeId, extraction);

        effectiveBasis = extraction.metadata.amountBasis || effectiveBasis;
        effectiveVat = extraction.metadata.vatRate ?? effectiveVat;
        if (extraction.metadata.documentNumber) {
          docNumber = extraction.metadata.documentNumber;
        }

        extractedItems = extraction.lineItems.map((l) => {
          const calc = calculateNetAmount(
            l.netUnitPrice ?? l.unitPrice ?? 0,
            l.netUnitPrice !== undefined ? 'net' : effectiveBasis,
            l.vatRate ?? effectiveVat,
          );
          return {
            description: l.description,
            quantity: l.quantity,
            unit: l.unit || 'kg',
            unitPriceNet: calc.netAmount,
            unitPriceGross: calc.grossAmount,
            totalNet: Math.round(calc.netAmount * l.quantity * 100) / 100,
            vatRate: l.vatRate ?? effectiveVat,
          };
        });
      } catch (err: any) {
        this.logger.warn(`Inbound email OCR attachment extraction fallback: ${err?.message}`);
      }
    }

    // 2. Fallback to parsing plain-text email body lines
    if (extractedItems.length === 0) {
      extractedItems = this.parseTextBodyLines(bodyText, effectiveBasis, effectiveVat);
    }

    // 3. Auto-count delivered items into inventory if this is a Delivery Note and auto-count is enabled
    let inventoryAutoCounted = false;
    let countedItemsCount = 0;

    if (
      documentType === 'delivery_note' &&
      config.autoCountDeliveryReceipts &&
      extractedItems.length > 0 &&
      typeof this.ocrRepository.applyGoodsReceiptStock === 'function'
    ) {
      const counted = await this.ocrRepository.applyGoodsReceiptStock(
        storeId,
        ocrDocumentId || `email-${Date.now()}`,
        'inbound-email-bot',
        extractedItems.map((it) => ({
          description: it.description,
          quantity: it.quantity,
          unit: it.unit,
          unitPrice: it.unitPriceNet,
          amountBasis: 'net',
          vatRate: it.vatRate,
        })),
      );
      inventoryAutoCounted = true;
      countedItemsCount = counted.length || extractedItems.length;
    }

    const netAmount =
      Math.round(extractedItems.reduce((sum, it) => sum + it.totalNet, 0) * 100) / 100;
    const totalCalc = calculateNetAmount(netAmount, 'net', effectiveVat);

    const record: InboundEmailMessageRecord = {
      id: `eml-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      storeId,
      recipientEmail,
      senderEmail,
      supplierName,
      subject,
      documentType,
      documentNumber: docNumber,
      amountBasis: effectiveBasis,
      vatRate: effectiveVat,
      netAmount: totalCalc.netAmount,
      taxAmount: totalCalc.taxAmount,
      grossAmount: totalCalc.grossAmount,
      currency: 'EUR',
      status: 'processed',
      inventoryAutoCounted,
      countedItemsCount,
      attachmentName: firstAttachment?.filename,
      ocrDocumentId,
      items: extractedItems,
      receivedAt: new Date().toISOString(),
    };

    const existingList = this.messageStore.get(storeId) || [];
    existingList.unshift(record);
    this.messageStore.set(storeId, existingList);

    const client = this.supabaseService.getAdminClient();
    if (client) {
      try {
        await client.from('inbound_email_messages').insert({
          id: record.id,
          store_id: storeId,
          recipient_email: record.recipientEmail,
          sender_email: record.senderEmail,
          supplier_name: record.supplierName,
          subject: record.subject,
          document_type: record.documentType,
          document_number: record.documentNumber,
          amount_basis: record.amountBasis,
          vat_rate: record.vatRate,
          net_amount: record.netAmount,
          tax_amount: record.taxAmount,
          gross_amount: record.grossAmount,
          currency: record.currency,
          status: record.status,
          inventory_auto_counted: record.inventoryAutoCounted,
          counted_items_count: record.countedItemsCount,
          attachment_name: record.attachmentName || null,
          ocr_document_id: record.ocrDocumentId || null,
          items_json: record.items,
          received_at: record.receivedAt,
        });
      } catch (err: any) {
        this.logger.warn(`Persisting inbound email message skipped: ${err?.message}`);
      }
    }

    return record;
  }

  async listMessages(
    storeId: string,
    documentType?: 'supplier_invoice' | 'delivery_note',
  ): Promise<InboundEmailMessageRecord[]> {
    const memoryList = this.messageStore.get(storeId) || [];
    const client = this.supabaseService.getAdminClient();

    if (client) {
      try {
        let query = client
          .from('inbound_email_messages')
          .select('*')
          .eq('store_id', storeId)
          .order('received_at', { ascending: false })
          .limit(50);

        if (documentType) {
          query = query.eq('document_type', documentType);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          const dbRecords: InboundEmailMessageRecord[] = data.map((row: any) => ({
            id: row.id,
            storeId: row.store_id,
            recipientEmail: row.recipient_email,
            senderEmail: row.sender_email,
            supplierName: row.supplier_name,
            subject: row.subject,
            documentType: row.document_type,
            documentNumber: row.document_number,
            amountBasis: row.amount_basis || 'net',
            vatRate: Number(row.vat_rate ?? 7),
            netAmount: Number(row.net_amount ?? 0),
            taxAmount: Number(row.tax_amount ?? 0),
            grossAmount: Number(row.gross_amount ?? 0),
            currency: row.currency || 'EUR',
            status: row.status || 'processed',
            inventoryAutoCounted: Boolean(row.inventory_auto_counted),
            countedItemsCount: Number(row.counted_items_count ?? 0),
            attachmentName: row.attachment_name || undefined,
            ocrDocumentId: row.ocr_document_id || undefined,
            items: Array.isArray(row.items_json) ? row.items_json : [],
            receivedAt: row.received_at,
          }));

          const seen = new Set(dbRecords.map((r) => r.id));
          const merged = [
            ...memoryList.filter((m) => !seen.has(m.id) && (!documentType || m.documentType === documentType)),
            ...dbRecords,
          ];
          return merged;
        }
      } catch {
        // Fallback to in-memory list if table is not migrated yet
      }
    }

    return documentType
      ? memoryList.filter((m) => m.documentType === documentType)
      : memoryList;
  }

  async simulateInboundEmail(
    storeId: string,
    dto: SimulateInboundEmailDto,
  ): Promise<InboundEmailMessageRecord> {
    const config = await this.getConfig(storeId);
    const recipient = dto.recipientEmail || config.inboundEmail;
    const isDelivery = dto.documentType === 'delivery_note';
    const basis = dto.amountBasis || 'gross';
    const vat = dto.vatRate ?? config.defaultVatRate ?? 7;

    const sampleBody = isDelivery
      ? `Lieferschein (${basis === 'gross' ? `Brutto inkl. ${vat}% MwSt` : `Netto zzgl. ${vat}% MwSt`})\n20 kg Chicken Breast Fillet @ ${basis === 'gross' ? '5.14' : '4.80'}\n25 L Whole Milk 3.5% @ ${basis === 'gross' ? '1.18' : '1.10'}\n10 kg Gouda Cheese @ ${basis === 'gross' ? '9.10' : '8.50'}`
      : `Lieferantenrechnung (${basis === 'gross' ? `Brutto inkl. ${vat}% MwSt` : `Netto zzgl. ${vat}% MwSt`})\n15 kg Potatoes Agria @ ${basis === 'gross' ? '1.28' : '1.20'}\n12 L Rapeseed Oil @ ${basis === 'gross' ? '2.57' : '2.40'}`;

    return this.processInboundWebhook({
      to: recipient,
      from: `${dto.supplierName || 'Metro Foods GmbH'} <${dto.senderEmail || 'invoices@metro-foods.de'}>`,
      subject:
        dto.subject ||
        (isDelivery
          ? `Lieferschein #LS-${Date.now().toString().slice(-5)} - ${dto.supplierName || 'Metro Foods GmbH'}`
          : `Rechnung #RE-${Date.now().toString().slice(-5)} - ${dto.supplierName || 'Metro Foods GmbH'}`),
      text: sampleBody,
      storeId,
    });
  }
}
