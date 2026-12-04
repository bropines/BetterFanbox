import { describe, expect, it } from 'vitest';
import { buildFileName, DEFAULT_NAMING, formatDate, safeName, type NameData } from '../src/services/naming';

const data = (over: Partial<NameData> = {}): NameData => ({
  postId: '12345',
  title: 'Hello: world?',
  name: 'abcDEF',
  ext: 'png',
  index: 7,
  tags: ['a', 'b'],
  date: '2024-03-05T10:20:30+09:00',
  taskDate: new Date(2026, 11, 4, 1, 2, 3),
  fee: 500,
  user: 'Artist',
  creatorId: 'artist',
  uid: '999',
  pva: { P: 15, V: 1, A: 0 },
  ...over,
});

describe('buildFileName', () => {
  it('fills tokens, pads the index and adds the extension', () => {
    const date = formatDate('2024-03-05T10:20:30+09:00', 'YYYY-MM-DD');
    expect(buildFileName('fanbox/{user}/{date}-{title}/{index}', data())).toBe(`fanbox/Artist/${date}-Hello： world？/007.png`);
  });

  it('keeps old token names working', () => {
    expect(buildFileName('{create_id}-{post_id}-{uid}', data())).toBe('artist-12345-999.png');
  });

  it('makes values safe but keeps folders from the template', () => {
    expect(buildFileName('{user}/{title}', data({ user: 'a/b', title: 'x|y' }))).toBe('a／b/x｜y.png');
  });

  it('drops the separator in front of an empty token', () => {
    expect(buildFileName('{postid}-{tags}', data({ tags: [] }))).toBe('12345.png');
    expect(buildFileName('{postid} {PVA}', data({ pva: { P: 0, V: 0, A: 0 } }))).toBe('12345.png');
  });

  it('writes {PVA} in both styles', () => {
    expect(buildFileName('{PVA}', data())).toBe('[15P+1V].png');
    expect(buildFileName('{PVA}', data(), { ...DEFAULT_NAMING, pvaStyle: 'cjk' })).toBe('【15P1V】.png');
  });

  it('collapses empty folders everywhere and trims dots', () => {
    expect(buildFileName('{tags}//{tags}//{title}', data({ tags: [], title: '.hidden.' }))).toBe('．hidden．.png');
  });

  it('does not eat the word "undefined" in titles', () => {
    expect(buildFileName('{title}', data({ title: 'undefined behaviour' }))).toBe('undefined behaviour.png');
  });

  it('can turn padding off', () => {
    expect(buildFileName('{index}', data(), { ...DEFAULT_NAMING, zeroPadding: false })).toBe('7.png');
  });

  it('falls back to the original name when the template gives nothing', () => {
    expect(buildFileName('{tags}', data({ tags: [] }))).toBe('abcDEF.png');
  });
});

describe('formatDate / safeName', () => {
  it('formats every token once', () => {
    expect(formatDate(new Date(2024, 0, 2, 3, 4, 5), 'YYYY YY MMMM MMM MM DD hh mm ss')).toBe('2024 24 January Jan 01 02 03 04 05');
  });
  it('removes control characters', () => {
    expect(safeName('a\u0000b​c*')).toBe('abc＊');
  });
});
