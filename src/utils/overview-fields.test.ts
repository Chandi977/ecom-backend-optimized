import { sanitizeOverviewFields } from './overview-fields';

describe('sanitizeOverviewFields', () => {
  it('preserves Combo Pack keys, values, order, and visibility', () => {
    const rows = [
      { key: 'combo-content-boxes', label: ' Corrugated boxes ', value: ' 10 pcs · 12 x 10 in ', visible: true },
      { key: 'combo-content-tape', label: 'Packing tape', value: '2 rolls · 48 mm', visible: false },
    ];

    expect(sanitizeOverviewFields(rows, { includeValue: true })).toEqual([
      { key: 'combo-content-boxes', label: 'Corrugated boxes', value: '10 pcs · 12 x 10 in', visible: true },
      { key: 'combo-content-tape', label: 'Packing tape', value: '2 rolls · 48 mm', visible: false },
    ]);
  });
});
