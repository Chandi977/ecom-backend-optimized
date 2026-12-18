import {
  createProductSchema,
  filterProductsSchema,
} from './zod-schemas';
import { serializeComboContentValue } from '../combo-content';

describe('filterProductsSchema', () => {
  it('accepts catalog filter payloads used by SSR and infinite scroll', () => {
    const result = filterProductsSchema.safeParse({
      category: ['aaaaaaaaaaaaaaaaaaaaaaaa'],
      brand: ['bbbbbbbbbbbbbbbbbbbbbbbb'],
      subcategory: 'cccccccccccccccccccccccc',
      length: { min: 0, max: 20 },
      breadth: { min: 0, max: 20 },
      height: { min: 0, max: 20 },
      skip: 0,
      limit: 20,
      includeMeta: true,
    });

    expect(result.success).toBe(true);
  });
});

describe('combo overview field validation', () => {
  it('accepts valid serialized combo metadata', () => {
    const result = createProductSchema.safeParse({
      name: 'The Startup Pack',
      overview_fields: [{
        key: 'combo-content-startup-01',
        label: 'DT_4x6_250',
        value: serializeComboContentValue({ quantity: 1, imageKey: 'combo-content/label.webp' }),
        visible: true,
      }],
    });
    expect(result.success).toBe(true);
  });

  it('rejects duplicate stable keys and temporary image references', () => {
    const result = createProductSchema.safeParse({
      name: 'The Startup Pack',
      overview_fields: [
        { key: 'combo-content-startup-01', label: 'Label', value: '{"quantity":1,"imageKey":"blob:temporary"}' },
        { key: 'combo-content-startup-01', label: 'Tape', value: '{"quantity":1}' },
      ],
    });
    expect(result.success).toBe(false);
  });
});
