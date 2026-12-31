import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AddCartItemDto } from './dto/add-cart-item.dto';
import { UpdateCartItemDto } from './dto/update-cart-item.dto';
import { CartService } from './cart.service';

@Controller('cart')
@UseGuards(JwtAuthGuard)
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  getCart(@CurrentUser() userId: string) {
    return this.cartService.getCart(userId);
  }

  @Get('quote')
  getQuote(@CurrentUser() userId: string) {
    return this.cartService.getQuote(userId);
  }

  @Post('items')
  addItem(@CurrentUser() userId: string, @Body() body: AddCartItemDto) {
    return this.cartService.addItem(userId, body.productId, body.quantity);
  }

  @Patch('items/:itemId')
  updateItem(
    @CurrentUser() userId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: UpdateCartItemDto,
  ) {
    return this.cartService.updateItem(userId, itemId, body.quantity);
  }

  @Delete('items/:itemId')
  removeItem(
    @CurrentUser() userId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.cartService.removeItem(userId, itemId);
  }
}
