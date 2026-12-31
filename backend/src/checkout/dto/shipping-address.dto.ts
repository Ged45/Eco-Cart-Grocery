import { Type } from 'class-transformer';
import {
  Equals,
  IsIn,
  IsDefined,
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class ShippingAddressDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(120)
  fullName!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(32)
  phone!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(200)
  address!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(100)
  city!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(100)
  region!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(32)
  postalCode!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(100)
  country!: string;
}

export class CheckoutPaymentCustomerDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(100)
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(100)
  lastName!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(32)
  phoneNumber!: string;
}

export class CheckoutPaymentDto {
  @Equals('chapa')
  provider!: 'chapa';

  @IsIn(['USD', 'ETB'])
  currency!: 'USD' | 'ETB';

  @IsDefined()
  @ValidateNested()
  @Type(() => CheckoutPaymentCustomerDto)
  customer!: CheckoutPaymentCustomerDto;
}

export class SubmitCheckoutDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => ShippingAddressDto)
  shippingAddress!: ShippingAddressDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => CheckoutPaymentDto)
  payment!: CheckoutPaymentDto;
}
