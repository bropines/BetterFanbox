import type { PfdModule } from '../core/types';
import { t } from '../i18n';
import { getPlatform } from '../platform';
import { toast } from '../ui/kit';
import { togglePanel } from '../ui/panel';

/** Small conveniences that are not about downloading. */

const RESERVED = new Set(['www', 'api', 'downloads']);

/** creator.fanbox.cc/posts/1 → www.fanbox.cc/@creator/posts/1, or null to stay. */
export function unifiedUrl(location: { hostname: string; pathname: string; search: string; hash: string }): string | null {
  const m = /^([a-z0-9_-]+)\.fanbox\.cc$/i.exec(location.hostname);
  if (!m || RESERVED.has(m[1]!.toLowerCase())) return null;
  // With the name after the host the path must not end with a slash (Fanbox answers 404)
  const path = location.pathname.replace(/\/+$/, '');
  return `https://www.fanbox.cc/@${m[1]}${path}${location.search}${location.hash}`;
}

/** Fanbox forces creator.fanbox.cc for visitors who are not signed in: do not fight it then. */
function signedIn(): boolean {
  const meta = document.querySelector('meta#metadata')?.getAttribute('content');
  if (!meta) return true;
  try {
    return (JSON.parse(meta) as { context?: { user?: { userId?: string | null } } }).context?.user?.userId != null;
  } catch {
    return true;
  }
}

export const unifiedUrlModule: PfdModule = {
  id: 'nav.unifiedUrl',
  name: 'One address for creators',
  description: 'Opens creator.fanbox.cc pages at www.fanbox.cc/@creator, so settings, history and logins stay on one site.',
  group: 'interface',
  section: 'interface',
  pages: 'any',
  defaultEnabled: false,
  mount() {
    const target = unifiedUrl(location);
    if (target && signedIn()) location.replace(target);
  },
};

const SEEN_KEY = 'pfd.seenVersion';
const CHANGELOG = 'https://github.com/bropines/PixivFanboxDownloader/blob/complex-rework/CHANGELOG.md';

export const welcomeModule: PfdModule = {
  id: 'welcome',
  name: 'Tips and what is new',
  description: 'A tip on first start and a note after an update.',
  group: 'interface',
  section: 'interface',
  pages: 'any',
  setup() {
    const storage = getPlatform().storage;
    void storage.get<string>(SEEN_KEY).then((seen) => {
      if (seen === __PFD_VERSION__) return;
      void storage.set(SEEN_KEY, __PFD_VERSION__);
      if (!seen) {
        toast({
          title: t('welcome.title'),
          description: t('welcome.text'),
          duration: 12000,
          action: { label: t('welcome.open'), onClick: () => togglePanel(true) },
        });
      } else {
        toast({
          title: t('welcome.updated', { version: __PFD_VERSION__ }),
          duration: 10000,
          link: { label: t('welcome.whatsNew'), href: CHANGELOG },
        });
      }
    });
  },
};
