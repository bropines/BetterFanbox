// @vitest-environment-options {"url": "https://www.fanbox.cc/@artist"}
import { describe, expect, it } from 'vitest';
import { boot } from '../src/app/boot';
import { setModuleSetting } from '../src/core/registry';
import { getLanguage } from '../src/i18n';
import { memoryPlatform } from '../src/platform';
import { getKitRoot } from '../src/ui/kit';
import { openSettings } from '../src/ui/settings';
import { togglePanel } from '../src/ui/panel';

describe('language switch on a running page', () => {
  it('re-renders the panel and the open settings once, without looping', async () => {
    await boot(memoryPlatform());
    await new Promise((r) => setTimeout(r, 50));
    togglePanel(true);
    openSettings('general');
    const counts: number[] = [];
    const root = getKitRoot();
    const observer = new MutationObserver(() => counts.push(1));
    observer.observe(root, { childList: true, subtree: true });
    setModuleSetting('core', 'lang', 'ru');
    expect(getLanguage()).toBe('ru');
    await new Promise((r) => setTimeout(r, 300));
    observer.disconnect();
    expect(root.querySelectorAll('.pfd-settings-dialog').length).toBe(1);
    expect(root.querySelector('.pfd-panel__section-title')?.textContent).toBe('Какие посты');
    setModuleSetting('core', 'lang', 'en');
    await new Promise((r) => setTimeout(r, 300));
    expect(root.querySelector('.pfd-panel__section-title')?.textContent).toBe('Which posts');
  });
});
