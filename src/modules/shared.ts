import { getModuleSetting, isModuleEnabled } from '../core/registry';
import { startJob } from '../app/jobs';
import { t } from '../i18n';
import type { DownloadMode, JobSource } from '../services/job';
import { toast } from '../ui/kit';
import { togglePanel } from '../ui/panel';

/** "Only new" as the panel shows it: needs the history module. */
export function onlyNewWanted(): boolean {
  return isModuleEnabled('history') && getModuleSetting<boolean>('history', 'onlyNew');
}

/** Starts a task from an action; tells the user when another one is running. */
export async function runSource(source: JobSource, label: string, onlyNew = onlyNewWanted(), mode?: DownloadMode): Promise<boolean> {
  const job = await startJob(source, label, { onlyNew, ...(mode ? { mode } : {}) });
  if (job === 'cancelled') return false;
  if (!job) {
    toast({ title: t('panel.busy'), variant: 'warning' });
    togglePanel(true);
    return false;
  }
  return true;
}

/** True when focus is in a text field (shortcuts must not fire there). */
export function typingTarget(event: KeyboardEvent): boolean {
  const target = event.composedPath()[0] as HTMLElement | undefined;
  if (!target || !(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}
