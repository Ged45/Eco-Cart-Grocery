import {
  BadRequestException,
  Controller,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { PaymentTestScenario } from './payment-gateway';
import { PaymentService } from './payment.service';

@Controller('payments')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post(':merchantReference/verify')
  @UseGuards(JwtAuthGuard)
  verify(
    @CurrentUser() userId: string,
    @Param('merchantReference') merchantReference: string,
    @Query('scenario') scenario?: string,
  ) {
    if (
      scenario !== undefined &&
      !['success', 'failure', 'pending'].includes(scenario)
    ) {
      throw new BadRequestException(
        'scenario must be one of success, failure, pending.',
      );
    }
    return this.paymentService.verifyForUser(
      userId,
      merchantReference,
      scenario as PaymentTestScenario | undefined,
    );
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
