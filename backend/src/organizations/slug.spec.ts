import { isValidTimeZone, slugify } from './slug';

describe('slugify', () => {
  it('removes Vietnamese diacritics and lowercases', () => {
    expect(slugify('Cửa hàng Minh')).toBe('cua-hang-minh');
    expect(slugify('Đồng Hồ')).toBe('dong-ho');
  });

  it('collapses spaces and symbols into single hyphens', () => {
    expect(slugify('  Hello   World!! ')).toBe('hello-world');
  });

  it('falls back to "org" when nothing usable remains', () => {
    expect(slugify('!!!')).toBe('org');
    expect(slugify('日本')).toBe('org');
  });

  it('limits the length and never ends with a hyphen', () => {
    expect(slugify('a'.repeat(100))).toHaveLength(40);
    const cut = slugify(`${'a'.repeat(39)} b`);
    expect(cut).toBe('a'.repeat(39));
    expect(cut.endsWith('-')).toBe(false);
  });
});

describe('isValidTimeZone', () => {
  it('accepts real IANA time zones', () => {
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Asia/Ho_Chi_Minh')).toBe(true);
  });

  it('rejects unknown time zones', () => {
    expect(isValidTimeZone('Mars/Phobos')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});
