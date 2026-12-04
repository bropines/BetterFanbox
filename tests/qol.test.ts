import { describe, expect, it } from 'vitest';
import { unifiedUrl } from '../src/modules/qol';

const loc = (hostname: string, pathname = '/', search = '', hash = '') => ({ hostname, pathname, search, hash });

describe('unified creator URLs', () => {
  it('moves creator subdomains to www.fanbox.cc/@creator', () => {
    expect(unifiedUrl(loc('artist.fanbox.cc', '/posts/123'))).toBe('https://www.fanbox.cc/@artist/posts/123');
    expect(unifiedUrl(loc('artist.fanbox.cc', '/', '?a=1', '#x'))).toBe('https://www.fanbox.cc/@artist?a=1#x');
  });

  it('leaves www, api, downloads and other sites alone', () => {
    expect(unifiedUrl(loc('www.fanbox.cc', '/@artist'))).toBeNull();
    expect(unifiedUrl(loc('api.fanbox.cc'))).toBeNull();
    expect(unifiedUrl(loc('downloads.fanbox.cc'))).toBeNull();
    expect(unifiedUrl(loc('example.com'))).toBeNull();
  });
});
