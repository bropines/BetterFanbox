import { describe, expect, it } from 'vitest';
import { fileAllowed, fileTypeOf, OPEN_FILE_FILTER, OPEN_POST_FILTER, postSkipReason, splitWords } from '../src/services/filters';

const post = { id: '100', feeRequired: 500, publishedDatetime: '2024-06-01T00:00:00+09:00', title: 'Summer Pack (Vol.2)' };

describe('postSkipReason', () => {
  it('passes everything with the open filter', () => {
    expect(postSkipReason(OPEN_POST_FILTER, post)).toBeNull();
  });
  it('filters free / paid', () => {
    expect(postSkipReason({ ...OPEN_POST_FILTER, paid: false }, post)).toBe('feeType');
    expect(postSkipReason({ ...OPEN_POST_FILTER, free: false }, { ...post, feeRequired: 0 })).toBe('feeType');
  });
  it('filters by fee range', () => {
    expect(postSkipReason({ ...OPEN_POST_FILTER, feeMode: '>=', fee: 1000 }, post)).toBe('feeRange');
    expect(postSkipReason({ ...OPEN_POST_FILTER, feeMode: '<=', fee: 1000 }, post)).toBeNull();
    expect(postSkipReason({ ...OPEN_POST_FILTER, feeMode: '=', fee: 500 }, post)).toBeNull();
  });
  it('filters by id', () => {
    expect(postSkipReason({ ...OPEN_POST_FILTER, idMode: '>', id: 100 }, post)).toBe('id');
    expect(postSkipReason({ ...OPEN_POST_FILTER, idMode: '<', id: 101 }, post)).toBeNull();
  });
  it('filters by date', () => {
    const from = Date.parse('2024-07-01T00:00:00Z');
    expect(postSkipReason({ ...OPEN_POST_FILTER, dateFrom: from }, post)).toBe('date');
    expect(postSkipReason({ ...OPEN_POST_FILTER, dateTo: from }, post)).toBeNull();
  });
  it('filters titles case-insensitively', () => {
    expect(postSkipReason({ ...OPEN_POST_FILTER, titleMust: ['winter'] }, post)).toBe('titleMust');
    expect(postSkipReason({ ...OPEN_POST_FILTER, titleMust: ['SUMMER', 'winter'] }, post)).toBeNull();
    expect(postSkipReason({ ...OPEN_POST_FILTER, titleNot: ['vol.2'] }, post)).toBe('titleNot');
  });
});

describe('fileAllowed', () => {
  it('maps extensions to types, unknown to other', () => {
    expect(fileTypeOf('JPEG')).toBe('image');
    expect(fileTypeOf('clip')).toBe('ps');
    expect(fileTypeOf('xyz')).toBe('other');
  });
  it('filters by type and name', () => {
    const noImages = { ...OPEN_FILE_FILTER, types: { ...OPEN_FILE_FILTER.types, image: false } };
    expect(fileAllowed(noImages, { ext: 'png', name: 'a' })).toBe(false);
    expect(fileAllowed(noImages, { ext: 'zip', name: 'a' })).toBe(true);
    expect(fileAllowed({ ...OPEN_FILE_FILTER, nameMust: ['psd'] }, { ext: 'zip', name: 'pack_psd' })).toBe(true);
    expect(fileAllowed({ ...OPEN_FILE_FILTER, nameNot: ['low'] }, { ext: 'zip', name: 'LowRes' })).toBe(false);
  });
});

describe('splitWords', () => {
  it('splits on commas and lines', () => {
    expect(splitWords('a, b\nc,,')).toEqual(['a', 'b', 'c']);
  });
});
