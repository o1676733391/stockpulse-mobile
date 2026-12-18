import { InboundEmailConfig, InboundEmailMessage } from '@/types/inboundEmail';
import { AmountBasis, calculateNetAmount } from '@/utils/netGrossCalculator';
import * as SecureStore from 'expo-secure-store';
import { apiClient, getActiveStoreId, logDebugFallback } from './apiClient';
import { deliveryNoteService } from './deliveryNoteService';
import { inventoryService } from './inventoryService';
import { invoiceService } from './invoiceService';

const CONFIG_STORAGE_PREFIX = 'stockpulse_inbound_email_cfg_';
const MESSAGES_STORAGE_PREFIX = 'stockpulse_inbound_email_msgs_';

const DEFAULT_WEBHOOK_URL =
  'https://stockpulse-backend-staging-847107251833.europe-west3.run.app/api/v1/inbound-email/webhook';

function buildDefaultConfig(storeId: string): InboundEmailConfig {
  return {
    storeId: storeId || 'default',
    inboundEmail: 'invoice@test2.com',
    enabled: true,
    autoCountDeliveryReceipts: true,
    alwaysUseNetAmount: true,
    defaultVatRate: 7,
    allowedSenders: [],
    webhookUrl: DEFAULT_WEBHOOK_URL,
    updatedAt: new Date().toISOString(),
  };
}

class InboundEmailService {
  private localConfigCache: Record<string, InboundEmailConfig> = {};
  private localMessagesCache: Record<string, InboundEmailMessage[]> = {};

  private getStoreKey(): string {
    return getActiveStoreId() || 'default';
  }

  private async loadLocalConfig(storeId: string): Promise<InboundEmailConfig | null> {
    if (this.localConfigCache[storeId]) return this.localConfigCache[storeId];
    try {
      const raw = await SecureStore.getItemAsync(`${CONFIG_STORAGE_PREFIX}${storeId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as InboundEmailConfig;
        this.localConfigCache[storeId] = parsed;
        return parsed;
      }
    } catch {
      // Non-blocking
    }
    return null;
  }

  private async saveLocalConfig(storeId: string, cfg: InboundEmailConfig): Promise<void> {
    this.localConfigCache[storeId] = cfg;
    try {
      await SecureStore.setItemAsync(`${CONFIG_STORAGE_PREFIX}${storeId}`, JSON.stringify(cfg));
    } catch {
      // Non-blocking
    }
  }

  private async loadLocalMessages(storeId: string): Promise<InboundEmailMessage[]> {
    if (this.localMessagesCache[storeId]) return this.localMessagesCache[storeId];
    try {
      const raw = await SecureStore.getItemAsync(`${MESSAGES_STORAGE_PREFIX}${storeId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as InboundEmailMessage[];
        if (Array.isArray(parsed)) {
          this.localMessagesCache[storeId] = parsed;
          return parsed;
        }
      }
    } catch {
      // Non-blocking
    }
    return [];
  }

  private async saveLocalMessages(storeId: string, messages: InboundEmailMessage[]): Promise<void> {
    this.localMessagesCache[storeId] = messages;
    try {
      await SecureStore.setItemAsync(
        `${MESSAGES_STORAGE_PREFIX}${storeId}`,
        JSON.stringify(messages.slice(0, 30)),
      );
    } catch {
      // Non-blocking
    }
  }

  async getConfig(): Promise<InboundEmailConfig> {
    const storeId = this.getStoreKey();
    const cached = await this.loadLocalConfig(storeId);
    try {
      const res = await apiClient.get<InboundEmailConfig>('/inbound-email/config');
      if (res && res.inboundEmail) {
        const merged: InboundEmailConfig = {
          ...res,
          inboundEmail: cached?.inboundEmail || res.inboundEmail,
        };
        await this.saveLocalConfig(storeId, merged);
        return merged;
      }
    } catch (err) {
      logDebugFallback('InboundEmailService', '/inbound-email/config [GET]', err);
    }
    return cached || buildDefaultConfig(storeId);
  }

  async updateConfig(partial: Partial<InboundEmailConfig>): Promise<InboundEmailConfig> {
    const storeId = this.getStoreKey();
    const current = await this.getConfig();
    const next: InboundEmailConfig = {
      ...current,
      ...partial,
      inboundEmail: (partial.inboundEmail ?? current.inboundEmail).trim().toLowerCase(),
      updatedAt: new Date().toISOString(),
    };

    await this.saveLocalConfig(storeId, next);

    try {
      const res = await apiClient.patch<InboundEmailConfig>('/inbound-email/config', {
        inboundEmail: next.inboundEmail,
        enabled: next.enabled,
        autoCountDeliveryReceipts: next.autoCountDeliveryReceipts,
        alwaysUseNetAmount: next.alwaysUseNetAmount,
        defaultVatRate: next.defaultVatRate,
        allowedSenders: next.allowedSenders,
      });
      if (res && res.inboundEmail) {
        await this.saveLocalConfig(storeId, res);
        return res;
      }
    } catch (err) {
      logDebugFallback('InboundEmailService', '/inbound-email/config [PATCH]', err);
    }

    return next;
  }

  async getMessages(
    documentType?: 'supplier_invoice' | 'delivery_note',
  ): Promise<InboundEmailMessage[]> {
    const storeId = this.getStoreKey();
    const localMsgs = await this.loadLocalMessages(storeId);

    try {
      const qs = documentType ? `?documentType=${encodeURIComponent(documentType)}` : '';
      const res = await apiClient.get<{ data: InboundEmailMessage[]; total: number }>(
        `/inbound-email/messages${qs}`,
      );
      const remoteList = Array.isArray(res?.data) ? res.data : [];
      const seen = new Set(remoteList.map((m) => m.id));
      const merged = [
        ...remoteList,
        ...localMsgs.filter(
          (m) => !seen.has(m.id) && (!documentType || m.documentType === documentType),
        ),
      ];
      return merged;
    } catch (err) {
      logDebugFallback('InboundEmailService', '/inbound-email/messages [GET]', err);
      return documentType
        ? localMsgs.filter((m) => m.documentType === documentType)
        : localMsgs;
    }
  }

  /**
   * Simulates receiving a direct supplier email (invoice or delivery note) to the store's address
   * (e.g. invoice@test2.com), enforcing Net amounts and auto-counting delivery notes into inventory.
   */
  async simulateIncomingEmail(params: {
    documentType: 'supplier_invoice' | 'delivery_note';
    supplierName?: string;
    senderEmail?: string;
    amountBasis?: AmountBasis;
    vatRate?: number;
  }): Promise<InboundEmailMessage> {
    const storeId = this.getStoreKey();
    const config = await this.getConfig();
    const basis: AmountBasis = params.amountBasis || 'gross';
    const vatRate = params.vatRate ?? config.defaultVatRate ?? 7;
    const supplierName = params.supplierName || 'Metro Foods GmbH';
    const senderEmail = params.senderEmail || 'billing@metro-foods.de';

    let message: InboundEmailMessage | null = null;

    try {
      message = await apiClient.post<InboundEmailMessage>('/inbound-email/simulate', {
        documentType: params.documentType,
        supplierName,
        senderEmail,
        recipientEmail: config.inboundEmail,
        amountBasis: basis,
        vatRate,
      });
    } catch (err) {
      logDebugFallback('InboundEmailService', '/inbound-email/simulate [POST]', err);
    }

    if (!message) {
      const isDelivery = params.documentType === 'delivery_note';
      const rawItems = isDelivery
        ? [
            { description: 'Chicken Breast Fillet', quantity: 20, unit: 'kg', rawPrice: basis === 'gross' ? 5.14 : 4.8 },
            { description: 'Whole Fresh Milk 3.5%', quantity: 25, unit: 'L', rawPrice: basis === 'gross' ? 1.18 : 1.1 },
            { description: 'Gouda Cheese Aged', quantity: 10, unit: 'kg', rawPrice: basis === 'gross' ? 9.1 : 8.5 },
          ]
        : [
            { description: 'Potatoes Agria 25kg', quantity: 15, unit: 'kg', rawPrice: basis === 'gross' ? 1.28 : 1.2 },
            { description: 'Rapeseed Cooking Oil', quantity: 12, unit: 'L', rawPrice: basis === 'gross' ? 2.57 : 2.4 },
          ];

      const items = rawItems.map((r) => {
        const calc = calculateNetAmount(r.rawPrice, basis, vatRate);
        return {
          description: r.description,
          quantity: r.quantity,
          unit: r.unit,
          unitPriceNet: calc.netAmount,
          unitPriceGross: calc.grossAmount,
          totalNet: Math.round(calc.netAmount * r.quantity * 100) / 100,
          vatRate,
        };
      });

      const netSum = Math.round(items.reduce((sum, it) => sum + it.totalNet, 0) * 100) / 100;
      const totals = calculateNetAmount(netSum, 'net', vatRate);
      const docNum = `${isDelivery ? 'LS' : 'RE'}-${Date.now().toString().slice(-5)}`;

      message = {
        id: `eml-${Date.now().toString(36)}`,
        storeId,
        recipientEmail: config.inboundEmail,
        senderEmail,
        supplierName,
        subject: isDelivery
          ? `Lieferschein #${docNum} - ${supplierName}`
          : `Rechnung #${docNum} - ${supplierName}`,
        documentType: params.documentType,
        documentNumber: docNum,
        amountBasis: basis,
        vatRate,
        netAmount: totals.netAmount,
        taxAmount: totals.taxAmount,
        grossAmount: totals.grossAmount,
        currency: 'EUR',
        status: 'processed',
        inventoryAutoCounted: isDelivery && config.autoCountDeliveryReceipts,
        countedItemsCount: isDelivery && config.autoCountDeliveryReceipts ? items.length : 0,
        attachmentName: `${docNum}.pdf`,
        items,
        receivedAt: new Date().toISOString(),
      };
    }

    // Mirror directly into Invoices / Delivery Notes / Inventory on client state
    await this.mirrorMessageToAppModules(message, config);

    const existing = await this.loadLocalMessages(storeId);
    const updated = [message, ...existing.filter((m) => m.id !== message!.id)];
    await this.saveLocalMessages(storeId, updated);

    return message;
  }

  private async mirrorMessageToAppModules(
    msg: InboundEmailMessage,
    config: InboundEmailConfig,
  ): Promise<void> {
    if (msg.documentType === 'delivery_note') {
      if (config.autoCountDeliveryReceipts) {
        const existingInv = await inventoryService.getItems().catch(() => []);
        for (const it of msg.items) {
          const match = existingInv.find(
            (inv) => inv.name.toLowerCase().trim() === it.description.toLowerCase().trim(),
          );
          if (match) {
            await inventoryService
              .adjustStock(
                match.id,
                it.quantity,
                'Supplier Email Delivery Auto-Count (NET)',
                `Direct email to ${msg.recipientEmail} (#${msg.documentNumber})`,
              )
              .catch(() => {});
          } else {
            await inventoryService
              .createItem({
                name: it.description,
                sku: `EML-${Date.now().toString().slice(-4)}`,
                category: 'General',
                unit: it.unit || 'kg',
                physicalStock: it.quantity,
                theoreticalStock: it.quantity,
                targetStock: Math.max(10, Math.round(it.quantity * 1.5)),
                safetyStock: Math.max(2, Math.round(it.quantity * 0.25)),
                costPerUnit: it.unitPriceNet,
                costBasis: 'net',
              })
              .catch(() => {});
          }
        }
      }

      await deliveryNoteService
        .createDeliveryNote({
          deliveryNoteNumber: msg.documentNumber,
          supplierName: msg.supplierName,
          deliveryDate: msg.receivedAt.slice(0, 10),
          status: 'received',
          totalValue: msg.netAmount,
          notes: `Received directly via ${msg.recipientEmail} from ${msg.senderEmail} (NET).`,
          items: msg.items.map((it, idx) => ({
            id: `dni-eml-${Date.now()}-${idx}`,
            itemName: it.description,
            orderedQuantity: it.quantity,
            receivedQuantity: it.quantity,
            unit: it.unit,
            bbd: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
            batchNumber: `B-${Date.now().toString().slice(-4)}`,
            pricePerUnit: it.unitPriceNet,
            discrepancyQuantity: 0,
            condition: 'good',
          })),
        })
        .catch(() => {});
    } else {
      await invoiceService
        .createInvoice({
          invoiceNumber: msg.documentNumber,
          type: 'supplier_delivery',
          supplierName: msg.supplierName,
          date: msg.receivedAt.slice(0, 10),
          status: 'verified',
          subtotal: msg.netAmount,
          taxAmount: msg.taxAmount,
          totalAmount: msg.grossAmount,
          netPayableAmount: msg.grossAmount,
          currency: msg.currency || 'EUR',
          itemCount: msg.items.length,
          paymentStatus: 'unpaid',
          notes: `Received directly via ${msg.recipientEmail} from ${msg.senderEmail} (Inventory valued at NET).`,
          items: msg.items.map((it, idx) => ({
            id: `inv-eml-${Date.now()}-${idx}`,
            description: it.description,
            quantity: it.quantity,
            unit: it.unit,
            unitPrice: it.unitPriceNet,
            totalPrice: it.totalNet,
          })),
        })
        .catch(() => {});
    }
  }
}

export const inboundEmailService = new InboundEmailService();
