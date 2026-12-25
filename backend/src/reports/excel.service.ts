import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import type { ReportFilters } from './reports.service.js';
import type { ReportSummary, OrderRow } from './pdf.service.js';

const GREEN_ARGB = 'FF16a34a';
const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FFFFFFFF' },
  size: 11,
};
const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: GREEN_ARGB },
};

@Injectable()
export class ExcelService {
  private fmt(cents: number): string {
    return (cents / 100).toFixed(2);
  }

  async generateSalesReport(
    summary: ReportSummary,
    orders: OrderRow[],
    filters: ReportFilters,
  ): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Eco-Cart Grocery';
    wb.created = new Date();

    // ── Summary sheet ─────────────────────────────────────────────────
    const ss = wb.addWorksheet('Summary');
    ss.columns = [
      { key: 'metric', width: 32 },
      { key: 'value', width: 22 },
    ];

    ss.mergeCells('A1:B1');
    const titleCell = ss.getCell('A1');
    titleCell.value = 'Eco-Cart Grocery — Sales Report';
    titleCell.font = { bold: true, size: 14, color: { argb: `FF16a34a` } };
    titleCell.alignment = { horizontal: 'center' };

    ss.getCell('A2').value = `Generated: ${new Date().toISOString()}`;
    ss.getCell('A3').value = filters.startDate
      ? `Period from: ${filters.startDate.toDateString()}`
      : 'Period: All time';
    ss.getCell('A4').value = filters.endDate
      ? `Period to: ${filters.endDate.toDateString()}`
      : '';
    if (filters.status) {
      ss.getCell('A5').value = `Status filter: ${filters.status}`;
    }

    ss.addRow([]);
    const hdr = ss.addRow(['Metric', 'Value']);
    hdr.eachCell((c) => {
      c.fill = HEADER_FILL;
      c.font = HEADER_FONT;
    });

    const metricRows: [string, string | number][] = [
      ['Total Orders', summary.totalOrders],
      ['Confirmed / Active Orders', summary.confirmedOrders],
      ['Pending Orders', summary.pendingOrders],
      ['Cancelled Orders', summary.cancelledOrders],
      ['Total Paid Revenue (USD)', this.fmt(summary.totalRevenueCents)],
      ['Average Order Value (USD)', this.fmt(summary.averageOrderValueCents)],
    ];
    for (const r of metricRows) ss.addRow(r);

    // ── Orders sheet ──────────────────────────────────────────────────
    const os = wb.addWorksheet('Orders');
    os.columns = [
      { header: 'Order ID', key: 'orderId', width: 14 },
      { header: 'Date', key: 'date', width: 14 },
      { header: 'Customer Name', key: 'customerName', width: 26 },
      { header: 'Customer Email', key: 'customerEmail', width: 32 },
      { header: 'Status', key: 'status', width: 18 },
      { header: 'Payment', key: 'paymentStatus', width: 14 },
      { header: 'Subtotal (USD)', key: 'subtotal', width: 15 },
      { header: 'Shipping (USD)', key: 'shipping', width: 15 },
      { header: 'Tax (USD)', key: 'tax', width: 12 },
      { header: 'Total (USD)', key: 'total', width: 15 },
      { header: 'Products', key: 'products', width: 55 },
    ];

    // Style header row
    os.getRow(1).eachCell((c) => {
      c.fill = HEADER_FILL;
      c.font = HEADER_FONT;
    });

    for (const order of orders) {
      const paidPayment = order.payments.find((p) => p.status === 'SUCCEEDED');
      os.addRow({
        orderId: order.id.slice(-8).toUpperCase(),
        date: new Date(order.createdAt).toLocaleDateString('en-US'),
        customerName: order.user.fullName,
        customerEmail: order.user.email,
        status: order.status,
        paymentStatus: paidPayment ? 'SUCCEEDED' : (order.payments[0]?.status ?? 'NONE'),
        subtotal: this.fmt((order as unknown as { subtotalCents?: number }).subtotalCents ?? 0),
        shipping: this.fmt((order as unknown as { shippingCents?: number }).shippingCents ?? 0),
        tax: this.fmt((order as unknown as { taxCents?: number }).taxCents ?? 0),
        total: this.fmt(order.totalCents),
        products: order.items
          .map((i) => `${i.productName} ×${i.quantity}`)
          .join('; '),
      });
    }

    // Totals row
    if (orders.length > 0) {
      const totalRow = os.addRow({
        orderId: 'TOTAL',
        total: this.fmt(summary.totalRevenueCents),
      });
      totalRow.font = { bold: true };
    }

    // ── Product breakdown sheet ───────────────────────────────────────
    const ps = wb.addWorksheet('Products');
    ps.columns = [
      { header: 'Product', key: 'name', width: 36 },
      { header: 'Units Sold', key: 'qty', width: 14 },
      { header: 'Revenue (USD)', key: 'rev', width: 18 },
    ];
    ps.getRow(1).eachCell((c) => {
      c.fill = HEADER_FILL;
      c.font = HEADER_FONT;
    });

    // Aggregate products from the order rows
    const prodMap = new Map<
      string,
      { name: string; qty: number; revCents: number }
    >();
    for (const order of orders) {
      for (const item of order.items) {
        const e = prodMap.get(item.productName) ?? {
          name: item.productName,
          qty: 0,
          revCents: 0,
        };
        e.qty += item.quantity;
        e.revCents += item.unitPriceCents * item.quantity;
        prodMap.set(item.productName, e);
      }
    }
    const prodRows = Array.from(prodMap.values()).sort(
      (a, b) => b.revCents - a.revCents,
    );
    for (const p of prodRows) {
      ps.addRow({ name: p.name, qty: p.qty, rev: this.fmt(p.revCents) });
    }

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }
}
