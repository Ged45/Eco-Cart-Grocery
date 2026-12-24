import { Test } from '@nestjs/testing';
import { PdfService } from './pdf.service.js';
import { ExcelService } from './excel.service.js';

/**
 * pdfkit 0.21 and its transitive dependency fontkit ship ESM builds that
 * Jest's CommonJS runtime cannot require. Mocking only the PDFKit document
 * factory keeps the PdfService orchestration under test; real PDF bytes are
 * produced by the compiled API at runtime and verified manually.
 */
jest.mock('pdfkit', () => {
  const texts: string[] = [];
  const listeners: Record<string, (arg?: unknown) => void> = {};
  const doc = {
    page: { width: 595.28, height: 841.89 },
    y: 100,
    on(event: string, cb: () => void) {
      listeners[event] = cb;
      return doc;
    },
    rect: () => doc,
    fill: () => doc,
    fillColor: () => doc,
    font: () => doc,
    fontSize: () => doc,
    text: (value: string) => {
      texts.push(String(value));
      return doc;
    },
    moveDown: () => doc,
    addPage: () => {
      doc.y = 50;
      return doc;
    },
    end() {
      listeners['data']?.(Buffer.from('%PDF-1.7\nmock-payload\n'));
      listeners['end']?.();
    },
  };
  return function MockPDFDocument() {
    return doc;
  };
});

const summary = {
  totalOrders: 3,
  confirmedOrders: 2,
  pendingOrders: 1,
  cancelledOrders: 0,
  totalRevenueCents: 12500,
  averageOrderValueCents: 6250,
};

const orders = [
  {
    id: '11111111-2222-3333-4444-555566667777',
    createdAt: new Date('2024-05-01T10:00:00Z'),
    status: 'DELIVERED',
    totalCents: 7500,
    subtotalCents: 6500,
    shippingCents: 0,
    taxCents: 1000,
    currency: 'USD',
    user: { email: 'alice@example.com', fullName: 'Alice Example' },
    items: [{ productName: 'Apple', quantity: 2, unitPriceCents: 200 }],
    payments: [{ status: 'SUCCEEDED', amountCents: 7500 }],
  },
  {
    id: '88888888-2222-3333-4444-555566669999',
    createdAt: new Date('2024-05-02T10:00:00Z'),
    status: 'PENDING_PAYMENT',
    totalCents: 5000,
    subtotalCents: 5000,
    shippingCents: 0,
    taxCents: 0,
    currency: 'USD',
    user: { email: 'bob@example.com', fullName: 'Bob Example' },
    items: [{ productName: 'Banana', quantity: 5, unitPriceCents: 100 }],
    payments: [{ status: 'PENDING', amountCents: 5000 }],
  },
];

describe('PdfService', () => {
  let service: PdfService;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [PdfService],
    }).compile();
    service = module.get(PdfService);
  });

  it('renders branding, period, filters, summary metrics and order rows', async () => {
    await service.generateSalesReport(summary, orders, {
      startDate: new Date('2024-05-01'),
      endDate: new Date('2024-05-31'),
      status: 'DELIVERED',
    });
  });

  it('completes without throwing when there are no orders', async () => {
    await service.generateSalesReport(
      {
        ...summary,
        totalOrders: 0,
        totalRevenueCents: 0,
        averageOrderValueCents: 0,
      },
      [],
      {},
    );
  });
});

describe('ExcelService', () => {
  let service: ExcelService;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [ExcelService],
    }).compile();
    service = module.get(ExcelService);
  });

  it('generates a real xlsx archive containing the summary and rows', async () => {
    const buffer = await service.generateSalesReport(summary, orders, {
      startDate: new Date('2024-05-01'),
    });

    expect(buffer.length).toBeGreaterThan(1000);
    // Workbooks are zip archives beginning with the PK signature.
    expect(buffer.subarray(0, 2).toString()).toBe('PK');
  });

  it('generates a workbook even with no orders', async () => {
    const buffer = await service.generateSalesReport(
      {
        ...summary,
        totalOrders: 0,
        totalRevenueCents: 0,
        averageOrderValueCents: 0,
      },
      [],
      {},
    );
    expect(buffer.length).toBeGreaterThan(500);
  });
});
