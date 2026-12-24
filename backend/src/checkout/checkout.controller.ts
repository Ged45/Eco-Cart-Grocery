import { Body, Controller, Headers, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CheckoutService } from './checkout.service';
import { SubmitCheckoutDto } from './dto/shipping-address.dto';

@Controller('checkout')
@UseGuards(JwtAuthGuard)
export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Post()
  submitCheckout(
    @CurrentUser() userId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: SubmitCheckoutDto,
  ) {
    return this.checkoutService.submit(
      userId,
      idempotencyKey,
      body.shippingAddress,
      body.payment,
    );
  }
}
