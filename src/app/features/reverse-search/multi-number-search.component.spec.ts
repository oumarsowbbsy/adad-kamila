import {parseNumbers, parseSingleNumber} from './multi-number-search.component';

describe('parseNumbers', () => {
  it('reads numbers separated by commas, spaces or semicolons, without duplicates', () => {
    expect(parseNumbers('644, 786 92;644')).toEqual([644, 786, 92]);
  });
  it('accepts Arabic commas and Arabic-Indic digits', () => {
    expect(parseNumbers('٦٤٤، ٧٨٦')).toEqual([644, 786]);
  });
  it('rejects anything that is not a positive whole number', () => {
    expect(parseNumbers('644, -2')).toBeNull();
    expect(parseNumbers('644, 3.5')).toBeNull();
    expect(parseNumbers('644, abc')).toBeNull();
    expect(parseNumbers('0, 12')).toBeNull();
  });
  it('returns an empty list for an empty entry', () => {
    expect(parseNumbers('  ')).toEqual([]);
  });
});

describe('parseSingleNumber', () => {
  it('reads one number typed with Latin, Arabic or Persian digits', () => {
    expect(parseSingleNumber('644')).toBe(644);
    expect(parseSingleNumber(' ٦٤٤ ')).toBe(644);
    expect(parseSingleNumber('۷۸۶')).toBe(786);
  });
  it('returns null for an empty field, text or several numbers', () => {
    expect(parseSingleNumber('')).toBeNull();
    expect(parseSingleNumber('abc')).toBeNull();
    expect(parseSingleNumber('644 786')).toBeNull();
    expect(parseSingleNumber('0')).toBeNull();
  });
});
