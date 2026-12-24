import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { ReportFilters } from './reports.service.js';

export interface ReportSummary {
  totalOrders: number;
  confirmedOrders: number;
  pendingOrders: number;
  cancelledOrders: number;
  totalRevenueCents: number;
  averageOrderValueCents: number;
}

export interface OrderRow {
  id: string;
  createdAt: Date;
  status: string;
  totalCents: number;
  subtotalCents?: number;
  shippingCents?: number;
  taxCents?: number;
  currency: string;
  user: { email: string; fullName: string };
  items: Array<{ productName: string; quantity: number; unitPriceCents: number }>;
  payments: Array<{ status: string; amountCents: number }>;
}

@Injectable()
export class PdfService {
  private formatCents(cents: number, currency = 'USD'): string {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }

  async generateSalesReport(
    summary: ReportSummary,
    orders: OrderRow[],
    filters: ReportFilters,
  ): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const GREEN = '#16a34a';
      const GRAY = '#6b7280';
      const LIGHT = '#f9fafb';
      const now = new Date();

      // ── Header banner ─────────────────────────────────────────────────
      doc.rect(0, 0, doc.page.width, 72).fill(GREEN);
      doc
        .fillColor('white')
        .font('Helvetica-Bold')
        .fontSize(20)
        .text('Eco-Cart Grocery', 50, 18);
      doc
        .font('Helvetica')
        .fontSize(11)
        .text('Sales Report', 50, 44);
      doc.fillColor('black');

      // ── Report metadata ───────────────────────────────────────────────
      let y = 90;
      doc.font('Helvetica').fontSize(9).fillColor(GRAY);
      doc.text(
        `Generated: ${now.toUTCString()}`,
        50,
        y,
        { align: 'right', width: doc.page.width - 100 },
      );
      y += 14;

      if (filters.startDate || filters.endDate) {
        const from = filters.startDate
          ? filters.startDate.toDateString()
          : 'All time';
        const to = filters.endDate
          ? filters.endDate.toDateString()
          : 'Present';
        doc.text(`Period: ${from} – ${to}`, 50, y);
        y += 14;
      }
      if (filters.status) {
        doc.text(`Status filter: ${filters.status}`, 50, y);
        y += 14;
      }
      doc.fillColor('black');

      y += 10;

      // ── Summary section ───────────────────────────────────────────────
      doc.font('Helvetica-Bold').fontSize(13).text('Summary', 50, y);
      y += 20;

      const summaryRows: [string, string][] = [
        ['Total Orders', summary.totalOrders.toString()],
        ['Confirmed / Active', summary.confirmedOrders.toString()],
        ['Pending', summary.pendingOrders.toString()],
        ['Cancelled', summary.cancelledOrders.toString()],
        ['Total Paid Revenue', this.formatCents(summary.totalRevenueCents)],
        ['Average Order Value', this.formatCents(summary.averageOrderValueCents)],
      ];

      doc.font('Helvetica').fontSize(10);
      for (const [label, value] of summaryRows) {
        doc.rect(50, y, 240, 18).fill(LIGHT);
        doc.rect(290, y, 160, 18).fill('#fff');
        doc.fillColor(GRAY).text(label, 56, y + 4, { width: 228 });
        doc.fillColor('black').text(value, 296, y + 4, { width: 148 });
        y += 20;
      }

      y += 16;

      // ── Orders table ──────────────────────────────────────────────────
      if (orders.length > 0) {
        doc.font('Helvetica-Bold').fontSize(13).text('Order Details', 50, y);
        y += 20;

        const headers = ['Order ID', 'Date', 'Customer', 'Status', 'Total'];
        const colW = [90, 72, 150, 90, 78];
        const totalW = colW.reduce((a, b) => a + b, 0);

        // Table header
        doc.rect(50, y, totalW, 18).fill(GREEN);
        doc.fillColor('white').font('Helvetica-Bold').fontSize(8);
        let x = 55;
        for (let i = 0; i < headers.length; i++) {
          doc.text(headers[i], x, y + 4, { width: colW[i] - 5 });
          x += colW[i];
        }
        y += 20;

        doc.font('Helvetica').fontSize(8);
        let rowNum = 0;
        for (const order of orders.slice(0, 200)) {
          if (y > doc.page.height - 70) {
            doc.addPage();
            y = 50;
          }
          const bg = rowNum % 2 === 0 ? '#fff' : LIGHT;
          doc.rect(50, y, totalW, 16).fill(bg);
          doc.fillColor('black');
          x = 55;
          const cols = [
            `#${order.id.slice(-8).toUpperCase()}`,
            new Date(order.createdAt).toLocaleDateString('en-US'),
            order.user.fullName.slice(0, 22),
            order.status,
            this.formatCents(order.totalCents, order.currency),
          ];
          for (let i = 0; i < cols.length; i++) {
            doc.text(cols[i], x, y + 3, { width: colW[i] - 5 });
            x += colW[i];
          }
          y += 18;
          rowNum++;
        }

        // Financial total row
        y += 4;
        doc.font('Helvetica-Bold').fontSize(9).fillColor(GREEN);
        doc.text(
          `Total Paid Revenue: ${this.formatCents(summary.totalRevenueCents)}`,
          50,
          y,
        );
      }

      doc.end();
    });
  }
}
