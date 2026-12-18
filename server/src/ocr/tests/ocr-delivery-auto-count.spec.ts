import { Test, TestingModule } from '@nestjs/testing';
import { OcrRepository } from '../ocr.repository';
import { OcrService } from '../ocr.service';
import { OcrProviderFactory } from '../providers/ocr-provider.factory';

describe('OcrService - Delivery Receipt Auto-Count & Net Enforcement', () => {
  let service: OcrService;
  let mockRepo: any;

  beforeEach(async () => {
    mockRepo = {
      createDocument: jest.fn().mockResolvedValue({
        id: 'doc-delivery-1',
        storeId: 'store-01',
        documentType: 'goods_receipt',
        status: 'processing',
      }),
      saveExtractionResults: jest.fn().mockResolvedValue(undefined),
      findDocumentById: jest.fn().mockResolvedValue({
        id: 'doc-delivery-1',
        storeId: 'store-01',
        documentType: 'goods_receipt',
        fileName: 'lieferschein.jpg',
        storagePath: 'stores/store-01/ocr/lieferschein.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 100000,
        status: 'review_pending',
        metadata: {
          documentNumber: 'LS-9901',
          amountBasis: 'gross',
          vatRate: 7,
        },
        extractedLines: [
          {
            id: 'line-1',
            lineNumber: 1,
            rawText: '20 kg Chicken Breast 5.14 Brutto',
            description: 'Chicken Breast',
            quantity: 20,
            unitPrice: 5.14,
            totalPrice: 102.8,
            confidence: 0.98,
            matchStatus: 'UNMATCHED',
            needsReview: false,
          },
        ],
        bomPreview: [],
      }),
      applyGoodsReceiptStock: jest.fn().mockResolvedValue([
        {
          itemId: 'inv-chk-1',
          itemName: 'Chicken Breast',
          delta: 20,
          unit: 'kg',
          costEur: 96.0,
          netUnitPrice: 4.8,
          theoreticalBefore: 10,
          theoreticalAfter: 30,
        },
      ]),
      markDocumentConfirmed: jest.fn().mockResolvedValue(undefined),
      markDocumentFailed: jest.fn().mockResolvedValue(undefined),
    };

    const mockProvider = {
      providerId: 'gemini_vision',
      providerName: 'Gemini Vision',
      processDocument: jest.fn().mockResolvedValue({
        providerId: 'gemini_vision',
        processingDurationMs: 120,
        overallConfidence: 0.98,
        metadata: { documentNumber: 'LS-9901', amountBasis: 'gross', vatRate: 7 },
        lineItems: [
          {
            lineNumber: 1,
            rawText: '20 kg Chicken Breast 5.14 Brutto',
            description: 'Chicken Breast',
            quantity: 20,
            unitPrice: 5.14,
            confidence: 0.98,
          },
        ],
      }),
      healthCheck: jest.fn().mockResolvedValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OcrService,
        { provide: OcrRepository, useValue: mockRepo },
        {
          provide: OcrProviderFactory,
          useValue: { getProvider: jest.fn().mockReturnValue(mockProvider) },
        },
      ],
    }).compile();

    service = module.get<OcrService>(OcrService);
  });

  it('automatically counts scanned delivery receipts (goods_receipt) into inventory', async () => {
    const res = await service.triggerScan(
      {
        documentType: 'goods_receipt',
        imageBase64: Buffer.from('fake-jpeg-bytes').toString('base64'),
      },
      'store-01',
      'actor-01',
    );

    expect(res.inventoryAutoCounted).toBe(true);
    expect(res.status).toBe('confirmed');
    expect(res.countedItems).toHaveLength(1);
    expect(res.countedItems![0].delta).toBe(20);
    expect(mockRepo.applyGoodsReceiptStock).toHaveBeenCalledWith(
      'store-01',
      'doc-delivery-1',
      'actor-01',
      [
        expect.objectContaining({
          description: 'Chicken Breast',
          quantity: 20,
          amountBasis: 'gross',
          vatRate: 7,
        }),
      ],
    );
    expect(mockRepo.markDocumentConfirmed).toHaveBeenCalledTimes(1);
  });

  it('respects autoCountInventory: false when manual review is explicitly requested', async () => {
    const res = await service.triggerScan(
      {
        documentType: 'goods_receipt',
        imageBase64: Buffer.from('fake-jpeg-bytes').toString('base64'),
        autoCountInventory: false,
      },
      'store-01',
      'actor-01',
    );

    expect(res.inventoryAutoCounted).toBe(false);
    expect(res.status).toBe('review_pending');
    expect(mockRepo.applyGoodsReceiptStock).not.toHaveBeenCalled();
  });
});
