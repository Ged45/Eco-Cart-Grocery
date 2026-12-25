import {
  BadRequestException,
  Controller,
  Headers,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PaymentService } from './payment.service';

@Controller('payments')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post(':merchantReference/verify')
  @UseGuards(JwtAuthGuard)
  verify(
    @CurrentUser() userId: string,
    @Param('merchantReference') merchantReference: string,
  ) {
    return this.paymentService.verifyForUser(userId, merchantReference);
  }

  @Post('chapa/webhook')
  chapaWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-chapa-signature') signature: string | undefined,
  ) {
    if (!request.rawBody) {
      throw new BadRequestException(
        'Raw request body is required to validate Chapa webhook signatures.',
      );
    }
    return this.paymentService.handleWebhook(request.rawBody, signature);
  }
}
