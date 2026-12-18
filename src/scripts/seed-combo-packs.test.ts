import { buildComboOverviewFields, COMBO_PACKS } from './seed-combo-packs';

describe('Combo Packs seed catalogue', () => {
  it('contains the four approved SKUs with one sellable combo tier contract', () => {
    expect(COMBO_PACKS.map(({ sku, price }) => ({ sku, price }))).toEqual([
      { sku: 'COMBO-001', price: 599 },
      { sku: 'COMBO-002', price: 299 },
      { sku: 'COMBO-003', price: 599 },
      { sku: 'COMBO-004', price: 499 },
    ]);
  });

  it.each(COMBO_PACKS)('$sku has stable combo-content keys and an accurate constituent total', (combo) => {
    const rows = buildComboOverviewFields(combo);
    expect(rows).toHaveLength(combo.items.length);
    expect(rows.every((row) => row.key.startsWith(`combo-content-${combo.sku.toLowerCase()}-`))).toBe(true);
    expect(combo.items.reduce((sum, item) => sum + item.quantity, 0)).toBe(combo.totalConstituentQuantity);
  });
});
