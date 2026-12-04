/** Styles of our own screens (dock, panel, widgets), added to the kit shadow root. Kit tokens only. */
export const appStyles = String.raw`
:host { font-family: var(--pfd-font); }

/* ---- dock ---- */
.pfd-dock { position: fixed; bottom: 24px; right: 24px; z-index: 90; width: var(--pfd-dock-size, 52px); height: var(--pfd-dock-size, 52px); border-radius: 999px;
  display: grid; place-items: center; cursor: pointer; border: 1px solid var(--pfd-border);
  background: var(--pfd-dock-bg, var(--pfd-primary)); color: var(--pfd-dock-fg, var(--pfd-primary-foreground)); box-shadow: 0 8px 24px -6px rgba(0,0,0,.45);
  transition: transform .2s cubic-bezier(.34,1.56,.64,1), box-shadow .2s; }
.pfd-dock[data-side="left"] { right: auto; left: 24px; }
.pfd-dock { touch-action: none; }
.pfd-dock-gear { position: fixed; z-index: 91; width: 34px; height: 34px; display: grid; place-items: center; padding: 0; border-radius: 999px; cursor: pointer;
  border: 1px solid var(--pfd-border); background: var(--pfd-card); color: var(--pfd-foreground); box-shadow: 0 6px 18px -6px rgba(0,0,0,.45);
  opacity: 0; transform: scale(.6); pointer-events: none; transition: opacity .15s, transform .2s cubic-bezier(.34,1.56,.64,1), background .15s; }
.pfd-dock-gear[data-show] { opacity: 1; transform: scale(1); pointer-events: auto; }
.pfd-dock-gear:hover { background: var(--pfd-accent); color: var(--pfd-accent-foreground); }
.pfd-dock-gear:hover .pfd-ui-icon { transform: rotate(60deg); }
.pfd-dock-gear .pfd-ui-icon { width: 17px; height: 17px; transition: transform .3s; }
.pfd-dock-gear:focus-visible { outline: 2px solid var(--pfd-ring); outline-offset: 2px; }
.pfd-dock[data-moved] { right: auto; bottom: auto; }
.pfd-dock[data-dragging] { cursor: grabbing; transition: box-shadow .2s; }
.pfd-dock:hover { transform: translateY(-2px) scale(1.04); box-shadow: 0 12px 28px -6px rgba(0,0,0,.5); }
.pfd-dock:active { transform: scale(.94); }
.pfd-dock:focus-visible { outline: 2px solid var(--pfd-ring); outline-offset: 3px; }
.pfd-dock .pfd-ui-icon { width: calc(var(--pfd-dock-size, 52px) * .42); height: calc(var(--pfd-dock-size, 52px) * .42); }
.pfd-dock__badge { position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px;
  background: var(--pfd-success); color: #fff; font: 600 11px/20px var(--pfd-font); text-align: center; box-shadow: 0 0 0 2px var(--pfd-background); }
.pfd-dock__badge:empty { display: none; }
.pfd-w-ring { position: absolute; inset: -5px; width: calc(var(--pfd-dock-size, 52px) + 10px); height: calc(var(--pfd-dock-size, 52px) + 10px); transform: rotate(-90deg); pointer-events: none; opacity: 0; transition: opacity .2s; }
.pfd-w-ring[data-active="true"] { opacity: 1; }
.pfd-w-ring__track { stroke: transparent; }
.pfd-w-ring__bar { stroke: var(--pfd-success); stroke-linecap: round; transition: stroke-dashoffset .4s cubic-bezier(.22,1,.36,1); }

/* ---- panel ---- */
.pfd-panel { position: fixed; bottom: calc(var(--pfd-dock-size, 52px) + 36px); right: 24px; z-index: 95; width: min(400px, calc(100vw - 32px)); max-height: min(78vh, 720px);
  display: flex; flex-direction: column; overflow: hidden; border-radius: calc(var(--pfd-radius) + 6px);
  background: var(--pfd-background); color: var(--pfd-foreground); border: 1px solid var(--pfd-border);
  box-shadow: 0 24px 48px -12px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.02); }
.pfd-panel[data-side="left"] { right: auto; left: 24px; }
.pfd-panel__head { display: flex; align-items: center; gap: 10px; padding: 14px 14px 12px 16px; border-bottom: 1px solid var(--pfd-border); cursor: grab; user-select: none; touch-action: none; }
.pfd-panel[data-dragging] .pfd-panel__head { cursor: grabbing; }
.pfd-panel[data-moved] { bottom: auto; right: auto; }
.pfd-panel__logo { width: 32px; height: 32px; border-radius: 9px; display: grid; place-items: center; background: var(--pfd-secondary); flex: none; }
.pfd-panel__logo .pfd-ui-icon { width: 17px; height: 17px; }
.pfd-panel__titles { flex: 1; min-width: 0; }
.pfd-panel__title { font-size: 14px; font-weight: 600; line-height: 1.2; }
.pfd-panel__context { font-size: 12px; color: var(--pfd-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.pfd-panel__body { overflow-y: auto; overscroll-behavior: contain; padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 14px; }
.pfd-panel__section-title { font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--pfd-muted-foreground); margin: 2px 0 -4px; }
.pfd-panel__note { font-size: 12px; color: var(--pfd-muted-foreground); line-height: 1.5; }

/* ---- action cards ---- */
.pfd-actions { display: flex; flex-direction: column; gap: 8px; }
.pfd-action { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: calc(var(--pfd-radius) + 2px);
  border: 1px solid var(--pfd-border); background: var(--pfd-card); transition: border-color .15s, background-color .15s; }
.pfd-action:hover { border-color: color-mix(in srgb, var(--pfd-foreground) 22%, var(--pfd-border)); }
.pfd-action__icon { width: 36px; height: 36px; flex: none; border-radius: 10px; display: grid; place-items: center; background: var(--pfd-secondary); }
.pfd-action__icon .pfd-ui-icon { width: 18px; height: 18px; }
.pfd-action__text { flex: 1; min-width: 0; }
.pfd-action__title { font-size: 13px; font-weight: 600; }
.pfd-action__controls { display: flex; align-items: center; gap: 2px; flex: none; }
.pfd-action__desc { font-size: 12px; color: var(--pfd-muted-foreground); margin-top: 2px; line-height: 1.4; }
.pfd-option { display: flex; align-items: center; gap: 10px; font-size: 13px; padding: 2px 2px; cursor: pointer; user-select: none; }
.pfd-option small { display: block; color: var(--pfd-muted-foreground); font-size: 12px; }

/* ---- animated buttons ---- */
.pfd-w-act { position: relative; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none;
  height: 34px; padding: 0 14px; border-radius: var(--pfd-radius); border: 1px solid transparent; cursor: pointer;
  font: 500 13px/1 var(--pfd-font); transition: background-color .15s, color .15s, border-color .15s, opacity .15s; white-space: nowrap; }
.pfd-w-act:focus-visible { outline: 2px solid var(--pfd-ring); outline-offset: 2px; }
.pfd-w-act:disabled { opacity: .55; cursor: default; }
.pfd-w-act--primary { background: var(--pfd-primary); color: var(--pfd-primary-foreground); }
.pfd-w-act--primary:hover:not(:disabled) { background: color-mix(in srgb, var(--pfd-primary) 88%, transparent); }
.pfd-w-act--secondary { background: var(--pfd-secondary); color: var(--pfd-secondary-foreground); }
.pfd-w-act--secondary:hover:not(:disabled) { background: color-mix(in srgb, var(--pfd-secondary) 80%, var(--pfd-foreground) 8%); }
.pfd-w-act--outline { background: transparent; color: var(--pfd-foreground); border-color: var(--pfd-border); }
.pfd-w-act--outline:hover:not(:disabled) { background: var(--pfd-accent); }
.pfd-w-act--danger { background: var(--pfd-secondary); color: var(--pfd-foreground); }
.pfd-w-act[data-state="success"] { background: var(--pfd-success); color: #fff; }
.pfd-w-act[data-state="error"] { background: var(--pfd-destructive); color: var(--pfd-destructive-foreground); }
.pfd-w-act__glyph { display: inline-grid; place-items: center; position: relative; z-index: 1; }
.pfd-w-act__glyph .pfd-ui-icon { width: 15px; height: 15px; }
.pfd-w-act__label { position: relative; z-index: 1; }
.pfd-w-hold__fill { position: absolute; inset: 0; background: color-mix(in srgb, var(--pfd-danger) 55%, transparent); transform: scaleX(0); transform-origin: left; }
.pfd-row { display: flex; gap: 8px; flex-wrap: wrap; }
.pfd-row > .pfd-w-act { flex: 1 1 auto; }

/* ---- task ---- */
.pfd-job { display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: calc(var(--pfd-radius) + 2px); border: 1px solid var(--pfd-border); background: var(--pfd-card); }
.pfd-job__head { display: flex; align-items: center; gap: 8px; }
.pfd-job__label { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pfd-w-steps { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); list-style: none; margin: 0; padding: 0; }
.pfd-w-steps__track { position: absolute; top: 11px; left: 16.66%; right: 16.66%; height: 2px; background: var(--pfd-border); border-radius: 2px; overflow: hidden; }
.pfd-w-steps__bar { position: absolute; inset: 0; background: var(--pfd-success); transform: scaleX(0); transform-origin: left; transition: transform .5s cubic-bezier(.22,1,.36,1); }
.pfd-w-steps__step { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; }
.pfd-w-steps__dot { width: 24px; height: 24px; border-radius: 999px; display: grid; place-items: center; background: var(--pfd-background);
  border: 2px solid var(--pfd-border); color: var(--pfd-muted-foreground); font: 600 11px/1 var(--pfd-font); transition: background-color .25s, border-color .25s, color .25s; }
.pfd-w-steps__dot .pfd-ui-icon { width: 13px; height: 13px; }
.pfd-w-steps__step[data-state="active"] .pfd-w-steps__dot { border-color: var(--pfd-foreground); color: var(--pfd-foreground); box-shadow: 0 0 0 4px color-mix(in srgb, var(--pfd-foreground) 12%, transparent); }
.pfd-w-steps__step[data-state="done"] .pfd-w-steps__dot { background: var(--pfd-success); border-color: var(--pfd-success); color: #fff; }
.pfd-w-steps__label { font-size: 11px; color: var(--pfd-muted-foreground); }
.pfd-w-steps__step[data-state="active"] .pfd-w-steps__label { color: var(--pfd-foreground); font-weight: 500; }
.pfd-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.pfd-w-stat { display: flex; flex-direction: column; gap: 2px; padding: 8px; border-radius: var(--pfd-radius); background: var(--pfd-secondary); min-width: 0; }
.pfd-w-stat__clip { overflow: hidden; height: 20px; }
.pfd-w-stat__value { display: block; font: 600 15px/20px var(--pfd-font); font-variant-numeric: tabular-nums; }
.pfd-w-stat[data-tone="success"] .pfd-w-stat__value { color: var(--pfd-success); }
.pfd-w-stat[data-tone="warning"] .pfd-w-stat__value { color: var(--pfd-warning); }
.pfd-w-stat[data-tone="danger"] .pfd-w-stat__value { color: var(--pfd-danger); }
.pfd-w-stat__label { font-size: 11px; color: var(--pfd-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pfd-job__progress-line { display: flex; justify-content: space-between; font-size: 12px; color: var(--pfd-muted-foreground); font-variant-numeric: tabular-nums; margin-top: 6px; }
.pfd-job__current { font-size: 12px; color: var(--pfd-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 16px; }
.pfd-banner { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border-radius: var(--pfd-radius); font-size: 12px; line-height: 1.45;
  background: color-mix(in srgb, var(--pfd-warning) 14%, transparent); border: 1px solid color-mix(in srgb, var(--pfd-warning) 40%, transparent); }
.pfd-banner .pfd-ui-icon { width: 16px; height: 16px; flex: none; color: var(--pfd-warning); margin-top: 1px; }
.pfd-banner[hidden] { display: none; }

/* ---- activity (notification stack) ---- */
.pfd-feed { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto; }
.pfd-feed__item { display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border-radius: var(--pfd-radius); background: var(--pfd-secondary); font-size: 12px; line-height: 1.4; }
.pfd-feed__item .pfd-ui-icon { width: 14px; height: 14px; flex: none; margin-top: 1px; color: var(--pfd-muted-foreground); }
.pfd-feed__item[data-level="success"] .pfd-ui-icon { color: var(--pfd-success); }
.pfd-feed__item[data-level="warn"] .pfd-ui-icon { color: var(--pfd-warning); }
.pfd-feed__item[data-level="error"] .pfd-ui-icon { color: var(--pfd-danger); }
.pfd-feed__text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.pfd-feed__time { color: var(--pfd-muted-foreground); font-variant-numeric: tabular-nums; flex: none; }
.pfd-feed__item:nth-child(n+4) { opacity: .75; }
.pfd-feed__item:nth-child(n+7) { opacity: .5; }

/* ---- selection bar (creator pages) ---- */
.pfd-selbar { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 92; display: flex; align-items: center; gap: 10px;
  padding: 8px 8px 8px 16px; border-radius: 999px; background: var(--pfd-background); color: var(--pfd-foreground); border: 1px solid var(--pfd-border);
  box-shadow: 0 16px 36px -10px rgba(0,0,0,.5); font-size: 13px; }
.pfd-selbar .pfd-w-act { height: 32px; border-radius: 999px; }
.pfd-selbar__count { font-weight: 600; font-variant-numeric: tabular-nums; }

/* ---- settings ---- */
.pfd-settings { display: flex; flex-direction: column; gap: 12px; min-height: 0; padding-bottom: 16px; }
.pfd-settings__search { position: relative; }
.pfd-settings__search .pfd-ui-icon { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); width: 15px; height: 15px; color: var(--pfd-muted-foreground); pointer-events: none; }
.pfd-settings__search input { padding-left: 32px; }
.pfd-settings__list { display: flex; flex-direction: column; gap: 4px; }
.pfd-set { display: grid; grid-template-columns: 1fr auto; gap: 4px 16px; align-items: center; padding: 10px 2px; border-bottom: 1px solid var(--pfd-border); }
.pfd-set:last-child { border-bottom: 0; }
.pfd-set--stack { grid-template-columns: 1fr; }
.pfd-preload-steps { grid-column: 1 / -1; font-size: 12.5px; line-height: 1.5; color: var(--pfd-foreground); }
.pfd-preload-steps ol { margin: 0; padding-left: 20px; display: grid; gap: 4px; }
.pfd-preload-steps p { margin: 0; }
.pfd-preload-steps b { font-weight: 600; }
.pfd-set__example { grid-column: 1 / -1; font-size: 12px; line-height: 1.45; color: var(--pfd-foreground); opacity: .78; padding: 6px 8px; border-radius: var(--pfd-radius);
  background: var(--pfd-muted); font-variant-numeric: tabular-nums; }

/* ---- option tiles ---- */
.pfd-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 6px; width: 100%; }
.pfd-tile { display: flex; flex-direction: column; align-items: stretch; gap: 5px; padding: 6px; border-radius: calc(var(--pfd-radius) + 2px); cursor: pointer;
  border: 1px solid var(--pfd-border); background: var(--pfd-card); color: var(--pfd-foreground); font: 500 11px/1.25 var(--pfd-font); text-align: left;
  transition: border-color .15s, box-shadow .15s, transform .15s; }
.pfd-tile:hover { border-color: color-mix(in srgb, var(--pfd-foreground) 30%, var(--pfd-border)); }
.pfd-tile:active { transform: scale(.97); }
.pfd-tile[aria-checked="true"] { border-color: var(--pfd-primary); box-shadow: 0 0 0 1px var(--pfd-primary); }
.pfd-tile:focus-visible { outline: 2px solid var(--pfd-ring); outline-offset: 2px; }
.pfd-tile__sample { display: grid; place-items: center; height: 38px; border-radius: var(--pfd-radius); overflow: hidden; background: var(--pfd-muted); }
.pfd-tile__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pfd-sw { display: block; width: 100%; height: 100%; }
.pfd-sw-dot { display: block; width: 18px; height: 18px; border-radius: 999px; box-shadow: 0 0 0 2px rgba(255,255,255,.18), 0 1px 3px rgba(0,0,0,.3); }
.pfd-sw-text { font-size: 18px; color: var(--pfd-muted-foreground); }

/* ---- live previews ---- */
.pfd-mock { border: 1px solid var(--pfd-border); border-radius: calc(var(--pfd-radius) + 4px); overflow: hidden; }
.pfd-sw-dot--none { background: transparent; border: 1.5px dashed var(--pfd-muted-foreground); box-shadow: none; }
.pfd-sw-corner { display: block; width: 26px; height: 26px; background: var(--pfd-primary); opacity: .85; }
.pfd-sw-dock { display: grid; place-items: center; border-radius: 999px; background: var(--pfd-primary); color: var(--pfd-primary-foreground); box-shadow: 0 3px 8px -2px rgba(0,0,0,.4); }
.pfd-sw-dock .pfd-ui-icon { width: 46%; height: 46%; }
.pfd-sw-screen { position: relative; display: block; width: 46px; height: 30px; border-radius: 4px; border: 1.5px solid var(--pfd-muted-foreground); opacity: .9; }
.pfd-sw-screen__dot { position: absolute; bottom: 3px; width: 8px; height: 8px; border-radius: 999px; background: var(--pfd-primary); }
.pfd-sw-screen__dot--right { right: 3px; } .pfd-sw-screen__dot--left { left: 3px; }
.pfd-sw-backdrop { display: grid; place-items: center; color: var(--pfd-t-text); }
.pfd-sw-backdrop .pfd-ui-icon { width: 18px; height: 18px; opacity: .7; }

.pfd-lookpv { position: relative; min-height: 168px; padding: 12px; background: repeating-linear-gradient(45deg, var(--pfd-muted) 0 10px, transparent 10px 20px); }
.pfd-lookpv__panel { width: min(250px, 72%); display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; background: var(--pfd-card); color: var(--pfd-card-foreground);
  border: 1px solid var(--pfd-border); border-radius: calc(var(--pfd-radius) + 4px); box-shadow: 0 10px 30px -10px rgba(0,0,0,.45); font-size: 12px; }
.pfd-lookpv__head { display: flex; align-items: center; justify-content: space-between; font-size: 13px; }
.pfd-lookpv__head .pfd-ui-icon { width: 14px; height: 14px; opacity: .6; }
.pfd-lookpv__line { color: var(--pfd-muted-foreground); }
.pfd-lookpv__actions { display: flex; gap: 6px; pointer-events: none; }
.pfd-lookpv__dock { position: absolute; right: 14px; bottom: 14px; display: grid; place-items: center; width: var(--pfd-dock-size, 52px); height: var(--pfd-dock-size, 52px); border-radius: 999px;
  border: 1px solid var(--pfd-border); background: var(--pfd-dock-bg, var(--pfd-primary)); color: var(--pfd-dock-fg, var(--pfd-primary-foreground)); box-shadow: 0 8px 24px -6px rgba(0,0,0,.45); }
.pfd-lookpv__dock .pfd-ui-icon { width: calc(var(--pfd-dock-size, 52px) * .42); height: calc(var(--pfd-dock-size, 52px) * .42); }

.pfd-sitepv { position: relative; isolation: isolate; overflow: hidden; padding: 0 12px 12px; color: var(--pfd-t-text); font-size: 12px; background: var(--pfd-t-bg); }
.pfd-sitepv__back { position: absolute; inset: 0; z-index: -1; }
.pfd-sitepv__bar { display: flex; align-items: center; gap: 8px; height: 30px; margin: 0 -12px 10px; padding: 0 12px; background: var(--pfd-t-surface); border-bottom: 1px solid var(--pfd-t-border); }
.pfd-sitepv__logo { width: 16px; height: 16px; border-radius: 4px; background: var(--pfd-t-accent); }
.pfd-sitepv__avatar { width: 16px; height: 16px; margin-left: auto; border-radius: 999px; background: var(--pfd-t-surface3); }
.pfd-sitepv__card { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 8px; background: var(--pfd-t-surface); border: 1px solid var(--pfd-t-border); }
.pfd-sitepv__title { font-weight: 700; font-size: 13px; }
.pfd-sitepv__meta { color: var(--pfd-t-muted); font-size: 11px; }
.pfd-sitepv__image { height: 34px; border-radius: 6px; background: linear-gradient(120deg, var(--pfd-t-surface3), var(--pfd-t-surface2)); }
.pfd-sitepv__line { display: block; height: 6px; border-radius: 3px; background: color-mix(in srgb, var(--pfd-t-text) 55%, transparent); }
.pfd-sitepv__line--muted { background: var(--pfd-t-border-strong); }
.pfd-sitepv__actions { display: flex; align-items: center; gap: 10px; margin-top: 2px; }
.pfd-sitepv__btn { padding: 3px 10px; border-radius: 999px; background: var(--pfd-t-accent); color: var(--pfd-t-accent-text); font-weight: 600; font-size: 11px; }
.pfd-sitepv__link { color: var(--pfd-t-accent); text-decoration: underline; font-size: 11px; }
.pfd-mock__caption { font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--pfd-muted-foreground); margin-bottom: 6px; }
.pfd-set__label { font-size: 13px; font-weight: 500; }
.pfd-set__hint { font-size: 12px; color: var(--pfd-muted-foreground); line-height: 1.45; grid-column: 1 / -1; }
.pfd-set__control { display: flex; align-items: center; gap: 6px; justify-content: flex-end; }
.pfd-set--stack .pfd-set__control { justify-content: stretch; }
.pfd-set__control input[type="number"] { width: 96px; }
.pfd-cp-trigger { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px 0 4px; border: 1px solid var(--pfd-border); border-radius: var(--pfd-radius);
  background: var(--pfd-card); color: var(--pfd-foreground); font: 500 12px/1 ui-monospace, SFMono-Regular, Consolas, monospace; cursor: pointer; transition: border-color .15s; }
.pfd-cp-trigger:hover, .pfd-cp-trigger[aria-expanded="true"] { border-color: var(--pfd-ring); }
.pfd-cp-trigger:focus-visible { outline: 2px solid var(--pfd-ring); outline-offset: 2px; }
.pfd-cp-chip { width: 24px; height: 24px; border-radius: calc(var(--pfd-radius) - 2px); box-shadow: inset 0 0 0 1px rgba(127,127,127,.35); }
.pfd-ui-popover.pfd-cp { width: 248px; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.pfd-cp-sv { position: relative; height: 150px; border-radius: calc(var(--pfd-radius) - 2px); cursor: crosshair; touch-action: none;
  background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, var(--pfd-cp-hue, red)); }
.pfd-cp-hue { position: relative; height: 12px; border-radius: 999px; cursor: pointer; touch-action: none; margin: 0 6px;
  background: linear-gradient(to right, #f00, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00); }
.pfd-cp-thumb { position: absolute; width: 16px; height: 16px; border-radius: 999px; transform: translate(-50%, -50%); top: 50%;
  border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.35), 0 2px 6px rgba(0,0,0,.35); outline: none; }
.pfd-cp-thumb:focus-visible { box-shadow: 0 0 0 1px rgba(0,0,0,.35), 0 0 0 4px var(--pfd-ring); }
.pfd-cp-row { display: flex; align-items: center; gap: 8px; }
.pfd-cp-preview { flex: none; width: 32px; height: 32px; border-radius: var(--pfd-radius); box-shadow: inset 0 0 0 1px rgba(127,127,127,.35); }
.pfd-cp-hex { flex: 1 1 auto; min-width: 0; height: 32px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; text-transform: lowercase; }
.pfd-cp-swatches { display: grid; grid-template-columns: repeat(9, 1fr); gap: 5px; padding-top: 2px; border-top: 1px solid var(--pfd-border); padding-top: 10px; }
.pfd-cp-swatch { aspect-ratio: 1; border: 0; border-radius: 999px; cursor: pointer; box-shadow: inset 0 0 0 1px rgba(127,127,127,.35); transition: transform .12s; }
.pfd-cp-swatch:hover { transform: scale(1.15); }
.pfd-cp-swatch:focus-visible { outline: 2px solid var(--pfd-ring); outline-offset: 2px; }
.pfd-set__code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; tab-size: 2; }
.pfd-row--wrap { flex-wrap: wrap; }
.pfd-saved { display: flex; flex-direction: column; gap: 4px; }
.pfd-saved__row { display: flex; align-items: center; gap: 4px; }
.pfd-saved__use { flex: 1; min-width: 0; text-align: left; display: flex; flex-direction: column; gap: 1px; padding: 6px 8px; border-radius: var(--pfd-radius);
  border: 1px solid var(--pfd-border); background: transparent; color: inherit; font: 12px ui-monospace, Consolas, monospace; cursor: pointer; }
.pfd-saved__use:hover { background: var(--pfd-secondary); }
.pfd-saved__use span, .pfd-saved__use small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pfd-saved__use small { color: var(--pfd-muted-foreground); }
.pfd-days { display: flex; flex-direction: column; gap: 2px; font-size: 12px; max-height: 180px; overflow: auto; }
.pfd-days__head { font-weight: 600; margin-bottom: 4px; }
.pfd-days__row { display: flex; justify-content: space-between; color: var(--pfd-muted-foreground); font-variant-numeric: tabular-nums; }

/* ---- crawl range ---- */
.pfd-scope { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: calc(var(--pfd-radius) + 2px); border: 1px solid var(--pfd-border); background: var(--pfd-card); }
.pfd-seg { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; padding: 3px; border-radius: var(--pfd-radius); background: var(--pfd-muted); }
.pfd-seg__item { height: 28px; border: 0; border-radius: calc(var(--pfd-radius) - 2px); background: transparent; color: var(--pfd-muted-foreground);
  font: 500 12px/1 var(--pfd-font); cursor: pointer; transition: background-color .15s, color .15s, box-shadow .15s; white-space: nowrap; }
.pfd-seg__item:hover { color: var(--pfd-foreground); }
.pfd-seg__item[aria-pressed="true"] { background: var(--pfd-background); color: var(--pfd-foreground); box-shadow: 0 1px 3px rgba(0,0,0,.18); }
.pfd-seg__item:focus-visible { outline: 2px solid var(--pfd-ring); outline-offset: 1px; }
.pfd-scope__row { display: flex; align-items: center; gap: 6px; }
.pfd-scope__row .pfd-ui-input { flex: 1; min-width: 0; height: 32px; }
.pfd-scope__row > span { color: var(--pfd-muted-foreground); font-size: 12px; }
.pfd-scope__unit { flex: 1.4; }
.pfd-scope__chips { display: flex; flex-wrap: wrap; gap: 4px; }
.pfd-chip { height: 24px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--pfd-border); background: transparent; color: var(--pfd-foreground);
  font: 500 12px/1 var(--pfd-font); cursor: pointer; transition: background-color .15s, border-color .15s; }
.pfd-chip:hover { background: var(--pfd-accent); }
.pfd-scope__foot { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 12px; color: var(--pfd-muted-foreground); line-height: 1.4; }
.pfd-link { border: 0; background: none; padding: 0; color: var(--pfd-primary); font: 500 12px/1.4 var(--pfd-font); cursor: pointer; white-space: nowrap; text-decoration: underline; text-underline-offset: 2px; }

/* ---- listed posts ---- */
.pfd-listed { display: flex; flex-direction: column; gap: 6px; }
.pfd-listed__head { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.pfd-listed__count { flex: 1; color: var(--pfd-muted-foreground); font-variant-numeric: tabular-nums; }
.pfd-listed > .pfd-ui-input { height: 30px; }
.pfd-listed__list { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow-y: auto; border: 1px solid var(--pfd-border); border-radius: var(--pfd-radius); }
.pfd-listed__row + .pfd-listed__row { border-top: 1px solid var(--pfd-border); }
.pfd-listed__row label { display: grid; grid-template-columns: auto 1fr; column-gap: 8px; align-items: center; padding: 6px 8px; cursor: pointer; }
.pfd-listed__row label:hover { background: var(--pfd-accent); }
.pfd-listed__row input { grid-row: span 2; }
.pfd-listed__title { font-size: 12px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pfd-listed__meta { font-size: 11px; color: var(--pfd-muted-foreground); font-variant-numeric: tabular-nums; }
.pfd-listed__row[data-off="true"] .pfd-listed__title { color: var(--pfd-muted-foreground); text-decoration: line-through; }
.pfd-set__control .pfd-ui-select { min-width: 150px; }
.pfd-set__unit { font-size: 12px; color: var(--pfd-muted-foreground); }
.pfd-set[data-advanced] .pfd-set__label::after { content: attr(data-advanced); margin-left: 8px; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: var(--pfd-warning); }
.pfd-group { padding: 12px 14px; border: 1px solid var(--pfd-border); border-radius: calc(var(--pfd-radius) + 2px); background: var(--pfd-card); }
.pfd-group + .pfd-group { margin-top: 10px; }
.pfd-group__head { display: flex; align-items: center; gap: 10px; }
.pfd-group__title { flex: 1; font-size: 14px; font-weight: 600; }
.pfd-group__desc { font-size: 12px; color: var(--pfd-muted-foreground); margin-top: 4px; line-height: 1.45; }
.pfd-group[data-off="true"] .pfd-settings__list { opacity: .45; pointer-events: none; }
.pfd-group .pfd-settings__list { margin-top: 6px; }
.pfd-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.pfd-chip { border: 1px solid var(--pfd-border); background: var(--pfd-secondary); color: var(--pfd-foreground); border-radius: 999px; padding: 3px 10px; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; cursor: pointer; }
.pfd-chip:hover { border-color: var(--pfd-ring); }
.pfd-chip--sep { font-family: var(--pfd-font); color: var(--pfd-primary); border-style: dashed; }
.pfd-tf { display: flex; align-items: flex-start; gap: 4px; width: 100%; }
.pfd-tf__row { flex: 1; min-width: 0; min-height: 36px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 4px 6px;
  border: 1px solid var(--pfd-input, var(--pfd-border)); border-radius: calc(var(--pfd-radius) - 2px); cursor: text; transition: border-color .15s, box-shadow .15s; }
.pfd-tf__row:focus-within { border-color: var(--pfd-ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--pfd-ring) 25%, transparent); }
.pfd-tf__item { position: relative; display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: 6px; font: 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
  white-space: pre; cursor: grab; user-select: none; touch-action: none; outline: none; transition: opacity .15s, box-shadow .15s; }
.pfd-tf__item--token { background: color-mix(in srgb, var(--pfd-primary) 16%, transparent); color: var(--pfd-foreground); border: 1px solid color-mix(in srgb, var(--pfd-primary) 40%, transparent); }
.pfd-tf__item--token[data-part="file"] { background: color-mix(in srgb, var(--pfd-success) 16%, transparent); border-color: color-mix(in srgb, var(--pfd-success) 40%, transparent); }
.pfd-tf__item--text { background: var(--pfd-secondary); color: var(--pfd-foreground); border: 1px dashed var(--pfd-border); }
.pfd-tf__item--sep { padding: 0 6px; color: var(--pfd-primary); font-weight: 700; font-size: 14px; }
.pfd-tf__item:focus-visible { box-shadow: 0 0 0 2px var(--pfd-ring); }
.pfd-tf__item--dragging { opacity: .3; }
.pfd-tf--dragging, .pfd-tf--dragging * { cursor: grabbing !important; }
.pfd-tf__remove { display: none; position: absolute; top: -7px; right: -7px; width: 16px; height: 16px; padding: 0; border: 0; border-radius: 50%;
  align-items: center; justify-content: center; background: var(--pfd-foreground); color: var(--pfd-background); cursor: pointer; }
.pfd-tf__remove svg { width: 10px; height: 10px; }
.pfd-tf:not(.pfd-tf--dragging) .pfd-tf__item:hover .pfd-tf__remove, .pfd-tf__item:focus-visible .pfd-tf__remove { display: inline-flex; }
.pfd-tf__caret, .pfd-tf__edit { min-width: 0; height: 24px; padding: 0 4px; border: 0; outline: none; background: transparent; color: var(--pfd-foreground); font: 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }
.pfd-tf__caret { flex: 1 0 auto; }
.pfd-tf__caret::placeholder { color: var(--pfd-muted-foreground); opacity: .6; }
.pfd-tf__edit { border-radius: 6px; box-shadow: 0 0 0 2px var(--pfd-ring); }
.pfd-tf__marker { width: 2px; height: 22px; margin: 0 -3px; border-radius: 1px; background: var(--pfd-primary); }
.pfd-tf__raw { display: none; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.pfd-tf--raw .pfd-tf__row { display: none; }
.pfd-tf--raw .pfd-tf__raw { display: flex; }
.pfd-tf__toggle { flex: none; }
.pfd-tf__ghost { position: fixed; z-index: 2147483647; pointer-events: none; margin: 0; opacity: .95; box-shadow: 0 6px 18px rgba(0,0,0,.3); cursor: grabbing; }
.pfd-tf__ghost .pfd-tf__remove { display: none !important; }
.pfd-preview { font: 12px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; padding: 10px 12px; border-radius: var(--pfd-radius); background: var(--pfd-secondary); overflow-wrap: anywhere; }
.pfd-preview span { color: var(--pfd-muted-foreground); }
.pfd-empty-search { padding: 32px 0; text-align: center; color: var(--pfd-muted-foreground); font-size: 13px; }
.pfd-ui-dialog.pfd-settings-dialog { width: min(760px, calc(100vw - 32px)); max-width: none; }
.pfd-settings-dialog .pfd-ui-dialog__body { max-height: min(70vh, 640px); overflow-y: auto; }
.pfd-about { display: flex; flex-direction: column; gap: 10px; font-size: 13px; line-height: 1.55; }
.pfd-about a { color: inherit; }
`;

/** Styles for widgets inside the page (card checkboxes), light DOM, under .pfd-scope. */
export const pageStyles = String.raw`
.pfd-card-check { position: absolute; top: 8px; left: 8px; z-index: 5; width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center;
  background: rgba(9,9,11,.72); backdrop-filter: blur(6px); border: 1px solid rgba(255,255,255,.18); cursor: pointer; opacity: 0;
  transition: opacity .15s, transform .2s cubic-bezier(.34,1.56,.64,1), background-color .15s; }
[data-pfd-card]:hover .pfd-card-check, .pfd-card-check[data-checked="true"], body[data-pfd-selecting] .pfd-card-check { opacity: 1; }
.pfd-card-check:hover { transform: scale(1.08); }
.pfd-card-check[data-checked="true"] { background: #22c55e; border-color: #22c55e; }
.pfd-card-check svg { width: 16px; height: 16px; color: #fff; opacity: 0; transform: scale(.5); transition: opacity .15s, transform .2s cubic-bezier(.34,1.56,.64,1); }
.pfd-card-check[data-checked="true"] svg { opacity: 1; transform: none; }
[data-pfd-card][data-pfd-selected="true"] { outline: 2px solid #22c55e; outline-offset: 2px; border-radius: 8px; }
@media (prefers-reduced-motion: reduce) { .pfd-card-check, .pfd-card-check svg { transition: none; } }
`;
