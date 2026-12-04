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

describe('fitPath (Windows and long names)', async () => {
  const { fitPath, isWindows, MAX_NAME_BYTES } = await import('../src/services/naming');
  const bytes = (s: string) => new TextEncoder().encode(s).length;

  it('leaves short paths alone', () => {
    expect(fitPath('fanbox/artist/2026-01-01-title/001.png', 180)).toBe('fanbox/artist/2026-01-01-title/001.png');
  });

  it('renames reserved Windows names, with or without an extension', () => {
    expect(fitPath('fanbox/CON/aux.png')).toBe('fanbox/CON_/aux_.png');
    expect(fitPath('fanbox/console/nul1.png')).toBe('fanbox/console/nul1.png');
    expect(fitPath('fanbox/lpt1')).toBe('fanbox/lpt1_');
  });

  it('cuts one name to 250 bytes, keeping the extension and whole characters', () => {
    const out = fitPath(`fanbox/${'あ'.repeat(200)}.png`);
    const name = out.split('/')[1]!;
    expect(bytes(name)).toBeLessThanOrEqual(MAX_NAME_BYTES);
    expect(name.endsWith('….png')).toBe(true);
    expect(name).not.toMatch(/�/);
  });

  it('shortens the whole path, longest name first, and is stable', () => {
    const title = 'A very long post title that goes on and on about many things '.repeat(3).trim();
    const path = `fanbox/Some Artist/2026-08-07-${title}/001.png`;
    const out = fitPath(path, 100);
    expect(out.length).toBeLessThanOrEqual(100);
    const [root, user, folder, file] = out.split('/');
    expect([root, user, file]).toEqual(['fanbox', 'Some Artist', '001.png']);
    expect(folder!.startsWith('2026-08-07-A very')).toBe(true);
    expect(folder!.endsWith('…')).toBe(true);
    expect(fitPath(path, 100)).toBe(out);
  });

  it('never cuts names below a usable length, even if the limit cannot be met', () => {
    const out = fitPath(`${'a'.repeat(40)}/${'b'.repeat(40)}/${'c'.repeat(40)}.jpg`, 20);
    for (const part of out.split('/')) expect(part.replace('.jpg', '').length).toBeGreaterThanOrEqual(12);
  });

  it('detects Windows', () => {
    expect(isWindows({ userAgentData: { platform: 'Windows' } })).toBe(true);
    expect(isWindows({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })).toBe(true);
    expect(isWindows({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)' })).toBe(false);
    expect(isWindows({ userAgentData: { platform: 'Linux' }, userAgent: 'Windows' })).toBe(false);
  });
});
