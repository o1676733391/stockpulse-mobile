import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { SupabaseService } from '../database/supabase.service';
import { OcrRepository } from '../ocr/ocr.repository';
import { OcrProviderFactory } from '../ocr/providers/ocr-provider.factory';
import { InboundEmailService } from './inbound-email.service';

describe('InboundEmailService (Direct Supplier Email Ingestion)', () => {
  let service: InboundEmailService;
  let mockOcrRepo: any;
  let mockConfigValues: Record<string, string | undefined>;

  beforeEach(async () => {
    mockConfigValues = {};
    mockOcrRepo = {
      createDocument: jest.fn().mockResolvedValue({ id: 'ocr-doc-email-1' }),
      saveExtractionResults: jest.fn().mockResolvedValue(undefined),
      applyGoodsReceiptStock: jest.fn().mockResolvedValue([
        {
          itemId: 'inv-1',
          itemName: 'Chicken Breast Fillet',
          delta: 20,
          unit: 'kg',
          costEur: 96,
          netUnitPrice: 4.8,
          theoreticalBefore: 10,
          theoreticalAfter: 30,
        },
      ]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InboundEmailService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => mockConfigValues[key]),
          },
        },
        {
          provide: SupabaseService,
          useValue: {
            getAdminClient: jest.fn().mockReturnValue(null),
          },
        },
        {
          provide: OcrProviderFactory,
          useValue: {
            getProvider: jest.fn(),
          },
        },
        {
          provide: OcrRepository,
          useValue: mockOcrRepo,
        },
      ],
    }).compile();

    service = module.get<InboundEmailService>(InboundEmailService);
  });

  it('configures custom store supplier email (e.g. invoice@test2.com) and resolves store by recipient', async () => {
    const storeId = 'store-custom-123';
    const updated = await service.updateConfig(storeId, {
      inboundEmail: 'invoice@test2.com',
      autoCountDeliveryReceipts: true,
      alwaysUseNetAmount: true,
    });

    expect(updated.inboundEmail).toBe('invoice@test2.com');
    const resolved = await service.resolveStoreByRecipientEmail('Invoices <invoice@test2.com>');
    expect(resolved).toBe(storeId);
  });

  it('ingests a supplier delivery note sent to invoice@test2.com, converts Gross to Net, and auto-counts into inventory', async () => {
    const storeId = 'store-custom-123';
    await service.updateConfig(storeId, {
      inboundEmail: 'invoice@test2.com',
      autoCountDeliveryReceipts: true,
      alwaysUseNetAmount: true,
      defaultVatRate: 7,
    });

    const result = await service.processInboundWebhook({
      to: 'invoice@test2.com',
      from: 'Metro Foods GmbH <dispatch@metro-foods.de>',
      subject: 'Lieferschein #LS-2026-88492 (Brutto inkl. 7% MwSt)',
      text: '20 kg Chicken Breast Fillet @ 5.14\n10 kg Gouda Cheese @ 9.10',
    });

    expect(result.storeId).toBe(storeId);
    expect(result.recipientEmail).toBe('invoice@test2.com');
    expect(result.documentType).toBe('delivery_note');
    expect(result.amountBasis).toBe('gross');
    expect(result.vatRate).toBe(7);
    expect(result.items).toHaveLength(2);
    // 5.14 / 1.07 = 4.80 Net
    expect(result.items[0].unitPriceNet).toBe(4.8);
    expect(result.inventoryAutoCounted).toBe(true);
    expect(mockOcrRepo.applyGoodsReceiptStock).toHaveBeenCalledTimes(1);
    expect(mockOcrRepo.applyGoodsReceiptStock).toHaveBeenCalledWith(
      storeId,
      expect.any(String),
      'inbound-email-bot',
      expect.arrayContaining([
        expect.objectContaining({
          description: 'Chicken Breast Fillet',
          quantity: 20,
          unitPrice: 4.8,
          amountBasis: 'net',
        }),
      ]),
    );

    const messages = await service.listMessages(storeId);
    expect(messages).toHaveLength(1);
    expect(messages[0].documentNumber).toContain('LS-2026-88492');
  });

  it('ingests a supplier invoice sent to invoice@test2.com without triggering delivery auto-count', async () => {
    const storeId = 'store-custom-456';
    await service.updateConfig(storeId, { inboundEmail: 'invoice@test2.com' });

    const result = await service.processInboundWebhook({
      to: 'invoice@test2.com',
      from: 'Alpine Dairy <billing@alpine-dairy.de>',
      subject: 'Rechnung #RE-2026-5001 (Netto zzgl. 7% MwSt)',
      text: '40 L Whole Milk @ 1.10',
    });

    expect(result.documentType).toBe('supplier_invoice');
    expect(result.amountBasis).toBe('net');
    expect(result.netAmount).toBe(44);
    expect(result.inventoryAutoCounted).toBe(false);
    expect(mockOcrRepo.applyGoodsReceiptStock).not.toHaveBeenCalled();
  });

  it('rejects webhook calls with invalid secret when INBOUND_EMAIL_WEBHOOK_SECRET is configured', async () => {
    mockConfigValues['INBOUND_EMAIL_WEBHOOK_SECRET'] = 'super-secret-key';

    await expect(
      service.processInboundWebhook(
        { to: 'invoice@test2.com', from: 'bad@actor.com', subject: 'Invoice' },
        'wrong-secret',
      ),
    ).rejects.toThrow(UnauthorizedException);
  });
});
