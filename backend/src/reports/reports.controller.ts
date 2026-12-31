import {
  BadRequestException,
  Controller,
  DefaultValuePipe,
  Get,
  ParseIntPipe,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ReportsService, type ReportFilters } from './reports.service';
import { PdfService } from './pdf.service';
import { ExcelService } from './excel.service';
import type { OrderStatus } from '@prisma/client';

function parseFilters(
  query: Record<string, string | undefined>,
): ReportFilters {
  const parseDate = (value: string | undefined, field: string) => {
    if (!value) return undefined;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(`${field} must be a valid ISO date.`);
    }
    return date;
  };
  return {
    startDate: parseDate(query['startDate'], 'startDate'),
    endDate: parseDate(query['endDate'], 'endDate'),
    status: query['status'] as OrderStatus | undefined,
    productId: query['productId'],
    categoryId: query['categoryId'],
    userId: query['userId'],
  };
}

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly pdf: PdfService,
    private readonly excel: ExcelService,
  ) {}

  @Get('summary')
  @ApiOperation({ summary: 'Admin — sales summary with optional filters' })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'userId', required: false })
  getSummary(@Query() query: Record<string, string>) {
    return this.reports.getSummary(parseFilters(query));
  }

  @Get('sales-by-product')
  @ApiOperation({ summary: 'Admin — revenue aggregated by product' })
  getSalesByProduct(
    @Query() query: Record<string, string>,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.reports.getSalesByProduct(parseFilters(query), page, limit);
  }

  @Get('sales-by-category')
  @ApiOperation({ summary: 'Admin — revenue aggregated by category' })
  getSalesByCategory(@Query() query: Record<string, string>) {
    return this.reports.getSalesByCategory(parseFilters(query));
  }

  @Get('payments')
  @ApiOperation({ summary: 'Admin — payment success and failure report' })
  getPaymentReport(@Query() query: Record<string, string>) {
    return this.reports.getPaymentReport(parseFilters(query));
  }

  @Get('orders')
  @ApiOperation({ summary: 'Admin — paginated order records for reports' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  getDetailedOrders(
    @Query() query: Record<string, string>,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ) {
    return this.reports.getDetailedOrders(parseFilters(query), page, limit);
  }

  @Get('export/pdf')
  @ApiOperation({ summary: 'Admin — download sales report as PDF' })
  async exportPdf(
    @Query() query: Record<string, string>,
    @Res() res: Response,
  ) {
    const filters = parseFilters(query);
    const [summary, { orders }] = await Promise.all([
      this.reports.getSummary(filters),
      this.reports.getDetailedOrders(filters, 1, 500),
    ]);
    const buffer = await this.pdf.generateSalesReport(
      summary,
      orders as Parameters<PdfService['generateSalesReport']>[1],
      filters,
    );
    const filename = `eco-cart-report-${new Date().toISOString().split('T')[0]}.pdf`;
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length.toString(),
    });
    res.end(buffer);
  }

  @Get('export/excel')
  @ApiOperation({ summary: 'Admin — download sales report as Excel (.xlsx)' })
  async exportExcel(
    @Query() query: Record<string, string>,
    @Res() res: Response,
  ) {
    const filters = parseFilters(query);
    const [summary, { orders }] = await Promise.all([
      this.reports.getSummary(filters),
      this.reports.getDetailedOrders(filters, 1, 500),
    ]);
    const buffer = await this.excel.generateSalesReport(
      summary,
      orders as Parameters<ExcelService['generateSalesReport']>[1],
      filters,
    );
    const filename = `eco-cart-report-${new Date().toISOString().split('T')[0]}.xlsx`;
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length.toString(),
    });
    res.end(buffer);
  }
}
