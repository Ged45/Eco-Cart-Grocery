import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SubmitCheckoutDto } from './shipping-address.dto';

const validPayload = {
  shippingAddress: {
    fullName: 'Customer',
    email: 'customer@example.com',
    phone: '+251 911 123 456',
    address: '1 Market Street',
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    postalCode: '1000',
    country: 'Ethiopia',
  },
  payment: {
    provider: 'chapa',
    currency: 'USD',
    customer: {
      email: 'customer@example.com',
      firstName: 'First',
      lastName: 'Customer',
      phoneNumber: '+251 911 123 456',
    },
  },
};

describe('SubmitCheckoutDto', () => {
  it('accepts international shipping values and the agreed Chapa request shape', async () => {
    const dto = plainToInstance(SubmitCheckoutDto, validPayload);
    await expect(
      validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    ).resolves.toHaveLength(0);
  });

  it('rejects browser-supplied payment outcomes, amounts, and card data', async () => {
    const dto = plainToInstance(SubmitCheckoutDto, {
      ...validPayload,
      totalCents: 1,
      payment: {
        ...validPayload.payment,
        amountCents: 1,
        outcome: 'SUCCESS',
        customer: {
          ...validPayload.payment.customer,
          cardNumber: '4111111111111111',
          cvv: '123',
        },
      },
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors.length).toBeGreaterThan(0);
  });
});
