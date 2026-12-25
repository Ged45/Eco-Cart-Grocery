import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ShippingAddressDto } from './shipping-address.dto';

const validInternationalAddress = {
  fullName: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: '+44 20 7946 0958',
  address: '12 St James Square',
  city: 'London',
  region: 'Greater London',
  postalCode: 'SW1Y 4LB',
  country: 'United Kingdom',
};

describe('ShippingAddressDto', () => {
  it('accepts international postal codes without US-specific assumptions', () => {
    const address = plainToInstance(
      ShippingAddressDto,
      validInternationalAddress,
    );

    expect(validateSync(address)).toHaveLength(0);
  });

  it('rejects invalid email and missing required address fields', () => {
    const address = plainToInstance(ShippingAddressDto, {
      ...validInternationalAddress,
      email: 'not-an-email',
      postalCode: ' ',
      country: '',
    });

    const errors = validateSync(address);
    const invalidFields = errors.map((error) => error.property);

    expect(invalidFields).toEqual(
      expect.arrayContaining(['email', 'postalCode', 'country']),
    );
  });

  it('enforces field length limits', () => {
    const address = plainToInstance(ShippingAddressDto, {
      ...validInternationalAddress,
      fullName: 'A'.repeat(121),
    });

    expect(validateSync(address).map((error) => error.property)).toContain(
      'fullName',
    );
  });
});
