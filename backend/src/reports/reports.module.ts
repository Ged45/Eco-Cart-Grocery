import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { PdfService } from './pdf.service.js';
import { ExcelService } from './excel.service.js';

@Module({
  providers: [ReportsService, PdfService, ExcelService],
  controllers: [ReportsController],
})
export class ReportsModule {}
