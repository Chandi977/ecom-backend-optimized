import {
  extractComboImageKeys,
  parseComboContentValue,
  serializeComboContentValue,
  validateComboContentFields,
} from './combo-content';

describe('combo content metadata', () => {
  it('round-trips quantity and a persisted image key', () => {
    const value = serializeComboContentValue({ quantity: 20, imageKey: 'combo-content/polybag.webp' });
    expect(parseComboContentValue(value)).toEqual({
      quantity: 20,
      imageKey: 'combo-content/polybag.webp',
    });
  });

  it('accepts legacy quantity text without exposing it as image metadata', () => {
    expect(parseComboContentValue('1 item')).toEqual({ quantity: 1 });
  });

  it.each(['blob:https://example.test/id', 'data:image/png;base64,abc', 'https://example.test/image.jpg'])(
    'rejects non-persisted image reference %s',
    (imageKey) => {
      expect(parseComboContentValue(JSON.stringify({ quantity: 1, imageKey }))).toBeNull();
    },
  );

  it('finds image keys and reports duplicate combo keys', () => {
    const rows = [
      { key: 'combo-content-a', label: 'A', value: serializeComboContentValue({ quantity: 1, imageKey: 'combo-content/a.webp' }), visible: true },
      { key: 'combo-content-a', label: 'B', value: serializeComboContentValue({ quantity: 2 }), visible: true },
      { key: 'material', label: 'Material', value: 'Paper', visible: true },
    ];
    expect(extractComboImageKeys(rows)).toEqual(['combo-content/a.webp']);
    expect(validateComboContentFields(rows)).toEqual([
      { index: 1, field: 'key', message: 'Combo content keys must be unique and stable' },
    ]);
  });
});
