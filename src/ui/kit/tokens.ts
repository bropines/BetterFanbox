import { css } from '../../utils/cssBuilder';

const svgUrl = (inner: string, stroke: string, width = 2) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`
  )}")`;
const CHEVRON = '<path d="m6 9 6 6 6-6"/>';
const CHECK = '<path d="M20 6 9 17l-5-5"/>';
const DASH = '<path d="M5 12h14"/>';

const FONT =
  "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', sans-serif";

/** shadcn zinc palette, dark. */
const dark = {
  '--pfd-background': '#09090b',
  '--pfd-foreground': '#fafafa',
  '--pfd-card': '#09090b',
  '--pfd-card-foreground': '#fafafa',
  '--pfd-popover': '#09090b',
  '--pfd-popover-foreground': '#fafafa',
  '--pfd-primary': '#fafafa',
  '--pfd-primary-foreground': '#18181b',
  '--pfd-secondary': '#27272a',
  '--pfd-secondary-foreground': '#fafafa',
  '--pfd-muted': '#27272a',
  '--pfd-muted-foreground': '#a1a1aa',
  '--pfd-accent': '#27272a',
  '--pfd-accent-foreground': '#fafafa',
  '--pfd-destructive': '#7f1d1d',
  '--pfd-destructive-foreground': '#fafafa',
  '--pfd-danger': '#f87171',
  '--pfd-success': '#22c55e',
  '--pfd-warning': '#f59e0b',
  '--pfd-border': '#27272a',
  '--pfd-input': '#27272a',
  '--pfd-ring': '#d4d4d8',
  '--pfd-overlay': 'rgba(0, 0, 0, 0.8)',
  '--pfd-shadow': '0 10px 15px -3px rgba(0,0,0,0.4), 0 4px 6px -4px rgba(0,0,0,0.4)',
  '--pfd-chevron': svgUrl(CHEVRON, '#a1a1aa'),
  '--pfd-check': svgUrl(CHECK, '#18181b', 3),
  '--pfd-dash': svgUrl(DASH, '#18181b', 3),
  colorScheme: 'dark',
};

/** shadcn zinc palette, light. */
const light = {
  '--pfd-background': '#ffffff',
  '--pfd-foreground': '#09090b',
  '--pfd-card': '#ffffff',
  '--pfd-card-foreground': '#09090b',
  '--pfd-popover': '#ffffff',
  '--pfd-popover-foreground': '#09090b',
  '--pfd-primary': '#18181b',
  '--pfd-primary-foreground': '#fafafa',
  '--pfd-secondary': '#f4f4f5',
  '--pfd-secondary-foreground': '#18181b',
  '--pfd-muted': '#f4f4f5',
  '--pfd-muted-foreground': '#71717a',
  '--pfd-accent': '#f4f4f5',
  '--pfd-accent-foreground': '#18181b',
  '--pfd-destructive': '#ef4444',
  '--pfd-destructive-foreground': '#fafafa',
  '--pfd-danger': '#dc2626',
  '--pfd-success': '#16a34a',
  '--pfd-warning': '#d97706',
  '--pfd-border': '#e4e4e7',
  '--pfd-input': '#e4e4e7',
  '--pfd-ring': '#18181b',
  '--pfd-overlay': 'rgba(0, 0, 0, 0.5)',
  '--pfd-shadow': '0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)',
  '--pfd-chevron': svgUrl(CHEVRON, '#71717a'),
  '--pfd-check': svgUrl(CHECK, '#fafafa', 3),
  '--pfd-dash': svgUrl(DASH, '#fafafa', 3),
  colorScheme: 'light',
};

export type KitTheme = 'dark' | 'light';

/** The dark palette and font, for code that maps them onto non-kit markup (the shadcn site skin) */
export const KIT_DARK_TOKENS: Readonly<Record<string, string>> = dark;
export const KIT_FONT = FONT;

/** The icon tokens drawn in a given colour: the check/dash sit on --pfd-primary, the chevron is muted */
export function kitIconTokens(onPrimary: string, muted: string): Record<string, string> {
  return {
    '--pfd-chevron': svgUrl(CHEVRON, muted),
    '--pfd-check': svgUrl(CHECK, onPrimary, 3),
    '--pfd-dash': svgUrl(DASH, onPrimary, 3),
  };
}

/**
 * Theme variables: dark on :host / .pfd-scope / .pfd-tokens; light with data-theme="light" or .pfd-theme-light.
 * `.pfd-tokens` carries only these variables (no reset), for third-party markup such as Plyr.
 */
export const tokenStyles = css({
  ':host, .pfd-scope, .pfd-tokens': {
    ...dark,
    '--pfd-radius': '0.5rem',
    '--pfd-font': FONT,
  },
  ':host([data-theme="light"]), :is(.pfd-scope, .pfd-tokens):is([data-theme="light"], .pfd-theme-light)': light,
  ':is(.pfd-scope, .pfd-tokens):is([data-theme="dark"], .pfd-theme-dark)': dark,
});
