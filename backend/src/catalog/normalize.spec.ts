import { normalizeName, toNameKey } from './normalize';

describe('normalizeName', () => {
  it('trims and collapses inner whitespace', () => {
    expect(normalizeName('  Fashion   Style \t')).toBe('Fashion Style');
  });

  it('keeps the original capitalization', () => {
    expect(normalizeName('  Fashion ')).toBe('Fashion');
  });
});

describe('toNameKey', () => {
  it('lowercases so names are unique regardless of case', () => {
    expect(toNameKey('Fashion')).toBe(toNameKey('FASHION'));
    expect(toNameKey('Fashion')).toBe('fashion');
  });

  it('lowercases Vietnamese letters', () => {
    expect(toNameKey('Đồ Uống')).toBe('đồ uống');
  });
});
