import { registerModule } from '../core/registry';
import type { PfdModule } from '../core/types';
import {
  commentsModule,
  coreModule,
  coverModule,
  filtersModule,
  scopeModule,
  historyModule,
  limitsModule,
  linksModule,
  lookModule,
  namingModule,
  textModule,
} from './basic';
import {
  downloadCreatorModule,
  downloadFollowingModule,
  downloadModule,
  downloadPostModule,
  downloadSupportingModule,
  downloadTagModule,
} from './download';
import { fanCardModule, notifyModule, resumeModule } from './extras';
import { selectionModule } from './selection';
import { siteThemeModule } from './theme';
import { unifiedUrlModule, welcomeModule } from './qol';

/** Every module, in the order they set up (core first: it mounts the dock). */
export const MODULES: PfdModule[] = [
  coreModule,
  lookModule,
  downloadModule,
  namingModule,
  downloadPostModule,
  downloadCreatorModule,
  selectionModule,
  downloadTagModule,
  downloadSupportingModule,
  downloadFollowingModule,
  scopeModule,
  filtersModule,
  textModule,
  linksModule,
  commentsModule,
  coverModule,
  historyModule,
  resumeModule,
  limitsModule,
  fanCardModule,
  notifyModule,
  siteThemeModule,
  unifiedUrlModule,
  welcomeModule,
];

export function registerAllModules(): void {
  for (const module of MODULES) registerModule(module);
}
