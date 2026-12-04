export type PageKind = 'home' | 'supporting' | 'following' | 'creator' | 'posts' | 'post' | 'tag' | 'other';

export interface PageInfo {
  kind: PageKind;
  /** Creator handle (`@name` or the subdomain), on creator, posts, post and tag pages. */
  creatorId?: string;
  postId?: string;
  tag?: string;
  url: string;
}

export type SettingValue = boolean | number | string | string[];

/** Where a module's settings are shown in the settings dialog. */
export type SectionId = 'general' | 'download' | 'content' | 'naming' | 'filters' | 'history' | 'interface';

export interface SettingOption {
  value: string;
  /** English fallback; translated through `mod.<id>.setting.<key>.option.<value>`. */
  label: string;
}

export interface SettingDef {
  key: string;
  type: 'boolean' | 'number' | 'select' | 'text' | 'list' | 'date' | 'color' | 'code' | 'template';
  default: SettingValue;
  /** English fallback; translated through `mod.<id>.setting.<key>`. */
  label: string;
  /** English fallback; translated through `mod.<id>.setting.<key>.hint`. */
  hint?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: SettingOption[];
  /** Shown only with "Show advanced settings". */
  advanced?: boolean;
  /** Shown only when this returns true (other settings of the same module). */
  visibleIf?: (get: (key: string) => SettingValue) => boolean;
  placeholder?: string;
  /**
   * Selects only: an example of what each option gives (a colour tile, a size, a corner). With it the
   * options show as tiles instead of a dropdown.
   */
  optionPreview?: (value: string) => HTMLElement | null;
  /** Selects only: an example for each option, shown under the control for the chosen one. */
  optionHints?: Record<string, string>;
}

export type ModuleGroup = 'core' | 'download' | 'content' | 'tools' | 'interface';

export interface ModuleSettingsApi {
  get<T extends SettingValue = SettingValue>(key: string): T;
  set(key: string, value: SettingValue): void;
  onChange(key: string, fn: (value: SettingValue) => void): () => void;
}

export interface ModuleContext {
  id: string;
  page: PageInfo;
  settings: ModuleSettingsApi;
  /** Runs on unmount (navigation away or a runtime disable). */
  onCleanup(fn: () => void): void;
}

export interface PfdModule {
  id: string;
  /** English fallback; translated through `mod.<id>.name`. */
  name: string;
  /** English fallback; translated through `mod.<id>.description`. */
  description?: string;
  group: ModuleGroup;
  /** Settings dialog section for this module's settings. */
  section?: SectionId;
  pages: PageKind[] | 'any';
  defaultEnabled?: boolean;
  /** Cannot be switched off. */
  locked?: boolean;
  /** Modules that must be on for this one to work; switching one of them off switches this off too. */
  requires?: string[];
  settings?: SettingDef[];
  /** Extra controls shown under the module's settings (buttons, previews). */
  settingsExtra?: (rerender: () => void) => HTMLElement | null;
  /** CSS added to the kit shadow root while the module is enabled. */
  styles?: string;
  /** Once, before the first mount. */
  setup?(ctx: ModuleContext): void;
  mount?(ctx: ModuleContext): void;
  /** After batched DOM changes on a page where the module is mounted. Must be idempotent. */
  update?(ctx: ModuleContext): void;
  unmount?(ctx: ModuleContext): void;
}

export type RegistryEvent =
  | { type: 'enabled' | 'disabled' | 'mounted' | 'unmounted'; id: string }
  | { type: 'setting'; id: string; key: string; value: SettingValue };
