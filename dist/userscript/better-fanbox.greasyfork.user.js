// ==UserScript==
// @name            BetterFanbox
// @namespace       https://github.com/bropines/BetterFanbox
// @version         6.1.15
// @author          bropines (rework), xuejianxianzun (original)
// @description     pixivFANBOX, better: download posts, images and files (one post, a creator, supported creators, a tag) as an archive or folders; site themes.
// @description:ru  pixivFANBOX, только лучше: скачивание постов, картинок и файлов (пост, автор, поддерживаемые, тег) архивом или по папкам; темы сайта.
// @license         GPL-3.0-or-later
// @icon            https://www.fanbox.cc/favicon.ico
// @homepage        https://github.com/bropines/BetterFanbox
// @source          https://github.com/bropines/BetterFanbox
// @supportURL      https://github.com/bropines/BetterFanbox/issues
// @match           https://*.fanbox.cc/*
// @exclude         https://api.fanbox.cc/*
// @exclude         https://downloads.fanbox.cc/*
// @connect         downloads.fanbox.cc
// @connect         pixiv.pximg.net
// @connect         api.fanbox.cc
// @connect         raw.githubusercontent.com
// @grant           GM_deleteValue
// @grant           GM_download
// @grant           GM_getValue
// @grant           GM_info
// @grant           GM_notification
// @grant           GM_registerMenuCommand
// @grant           GM_setValue
// @grant           GM_xmlhttpRequest
// @run-at          document-start
// @noframes
// ==/UserScript==

(function() {
	"use strict";
	var current$1 = null;
	function setPlatform(platform) {
		current$1 = platform;
	}
	function getPlatform() {
		if (!current$1) throw new Error("[PFD] platform is not set");
		return current$1;
	}
	var STORAGE_KEY = "pfd.settings";
	var SAVE_DELAY = 300;
	var values = {};
	var saveTimer = null;
	var listeners$2 = new Map();
	var anyListeners = new Set();
	async function loadSettings() {
		const stored = await getPlatform().storage.get(STORAGE_KEY);
		values = stored && typeof stored === "object" ? stored : {};
	}
	function readRaw(key) {
		return values[key];
	}
	function scheduleSave() {
		if (saveTimer) return;
		saveTimer = setTimeout(() => {
			saveTimer = null;
			getPlatform().storage.set(STORAGE_KEY, values);
		}, SAVE_DELAY);
	}
	async function flushSettings() {
		if (saveTimer) clearTimeout(saveTimer);
		saveTimer = null;
		await getPlatform().storage.set(STORAGE_KEY, values);
	}
	function writeRaw(key, value) {
		const before = values[key];
		if (value === void 0) delete values[key];
		else values[key] = value;
		scheduleSave();
		if (JSON.stringify(before) === JSON.stringify(value)) return;
		const current = values[key];
		if (current === void 0) return;
		[...listeners$2.get(key) ?? []].forEach((fn) => fn(current));
		[...anyListeners].forEach((fn) => fn(key, current));
	}
	function onRawChange(key, fn) {
		let set = listeners$2.get(key);
		if (!set) listeners$2.set(key, set = new Set());
		set.add(fn);
		return () => set.delete(fn);
	}
	function exportSettings() {
		return structuredClone(values);
	}
	function replaceSettings(next) {
		const keys = new Set([...Object.keys(values), ...Object.keys(next)]);
		const before = values;
		values = structuredClone(next);
		scheduleSave();
		for (const key of keys) {
			if (JSON.stringify(before[key]) === JSON.stringify(values[key])) continue;
			const value = values[key];
			if (value === void 0) continue;
			[...listeners$2.get(key) ?? []].forEach((fn) => fn(value));
			[...anyListeners].forEach((fn) => fn(key, value));
		}
	}
	var RESERVED_SUBDOMAINS = new Set([
		"www",
		"api",
		"downloads"
	]);
	function pageFromUrl(href) {
		let url;
		try {
			url = new URL(href);
		} catch {
			return {
				kind: "other",
				url: href
			};
		}
		const host = url.hostname;
		const path = url.pathname.replace(/\/+$/, "") || "/";
		if (!host.endsWith("fanbox.cc")) return {
			kind: "other",
			url: href
		};
		const sub = host === "fanbox.cc" ? "www" : host.slice(0, -10);
		let creatorId;
		let rest = path;
		if (!RESERVED_SUBDOMAINS.has(sub)) creatorId = sub;
		else {
			const at = path.match(/^\/@([^/]+)(\/.*)?$/);
			if (at) {
				creatorId = decodeURIComponent(at[1]);
				rest = at[2] || "/";
			}
		}
		if (!creatorId) {
			if (path === "/") return {
				kind: "home",
				url: href
			};
			if (path === "/home/supporting" || path === "/creators/supporting") return {
				kind: "supporting",
				url: href
			};
			if (path === "/creators/following") return {
				kind: "following",
				url: href
			};
			return {
				kind: "other",
				url: href
			};
		}
		if (rest === "/") return {
			kind: "creator",
			creatorId,
			url: href
		};
		if (rest === "/posts") return {
			kind: "posts",
			creatorId,
			url: href
		};
		const post = rest.match(/^\/posts\/(\d+)$/);
		if (post) return {
			kind: "post",
			creatorId,
			postId: post[1],
			url: href
		};
		const tag = rest.match(/^\/tags\/([^/]+)$/);
		if (tag) return {
			kind: "tag",
			creatorId,
			tag: decodeURIComponent(tag[1]),
			url: href
		};
		return {
			kind: "other",
			creatorId,
			url: href
		};
	}
	function keepInHead(node) {
		node.setAttribute("data-pfd", "");
		return node;
	}
	function postUrl(creatorId, postId) {
		return `https://www.fanbox.cc/@${encodeURIComponent(creatorId)}/posts/${postId}`;
	}
	var HOST_Z_INDEX = 2147483e3;
	var LAYERS = {
		base: 1,
		overlay: 100,
		modal: 110,
		popover: 120,
		toast: 200,
		tooltip: 300
	};
	function css(rules) {
		let cssString = "";
		for (const [selector, properties] of Object.entries(rules)) if (selector.startsWith("@media") || selector.startsWith("@supports")) {
			cssString += `${selector} {\n`;
			for (const [subSelector, subProps] of Object.entries(properties)) {
				cssString += `  ${subSelector} {\n`;
				for (const [prop, value] of Object.entries(subProps)) {
					const kebabProp = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
					cssString += `    ${kebabProp}: ${value};\n`;
				}
				cssString += `  }\n`;
			}
			cssString += `}\n`;
		} else if (selector.startsWith("@keyframes")) {
			cssString += `${selector} {\n`;
			for (const [step, stepProps] of Object.entries(properties)) {
				cssString += `  ${step} {\n`;
				for (const [prop, value] of Object.entries(stepProps)) {
					const kebabProp = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
					cssString += `    ${kebabProp}: ${value};\n`;
				}
				cssString += `  }\n`;
			}
			cssString += `}\n`;
		} else {
			cssString += `${selector} {\n`;
			for (const [prop, value] of Object.entries(properties)) {
				const kebabProp = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
				cssString += `  ${kebabProp}: ${value};\n`;
			}
			cssString += `}\n`;
		}
		return cssString;
	}
	var svgUrl = (inner, stroke, width = 2) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`)}")`;
	var CHEVRON = "<path d=\"m6 9 6 6 6-6\"/>";
	var CHECK = "<path d=\"M20 6 9 17l-5-5\"/>";
	var DASH = "<path d=\"M5 12h14\"/>";
	var FONT$1 = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', sans-serif";
	var dark = {
		"--pfd-background": "#09090b",
		"--pfd-foreground": "#fafafa",
		"--pfd-card": "#09090b",
		"--pfd-card-foreground": "#fafafa",
		"--pfd-popover": "#09090b",
		"--pfd-popover-foreground": "#fafafa",
		"--pfd-primary": "#fafafa",
		"--pfd-primary-foreground": "#18181b",
		"--pfd-secondary": "#27272a",
		"--pfd-secondary-foreground": "#fafafa",
		"--pfd-muted": "#27272a",
		"--pfd-muted-foreground": "#a1a1aa",
		"--pfd-accent": "#27272a",
		"--pfd-accent-foreground": "#fafafa",
		"--pfd-destructive": "#7f1d1d",
		"--pfd-destructive-foreground": "#fafafa",
		"--pfd-danger": "#f87171",
		"--pfd-success": "#22c55e",
		"--pfd-warning": "#f59e0b",
		"--pfd-border": "#27272a",
		"--pfd-input": "#27272a",
		"--pfd-ring": "#d4d4d8",
		"--pfd-overlay": "rgba(0, 0, 0, 0.8)",
		"--pfd-shadow": "0 10px 15px -3px rgba(0,0,0,0.4), 0 4px 6px -4px rgba(0,0,0,0.4)",
		"--pfd-chevron": svgUrl(CHEVRON, "#a1a1aa"),
		"--pfd-check": svgUrl(CHECK, "#18181b", 3),
		"--pfd-dash": svgUrl(DASH, "#18181b", 3),
		colorScheme: "dark"
	};
	var light = {
		"--pfd-background": "#ffffff",
		"--pfd-foreground": "#09090b",
		"--pfd-card": "#ffffff",
		"--pfd-card-foreground": "#09090b",
		"--pfd-popover": "#ffffff",
		"--pfd-popover-foreground": "#09090b",
		"--pfd-primary": "#18181b",
		"--pfd-primary-foreground": "#fafafa",
		"--pfd-secondary": "#f4f4f5",
		"--pfd-secondary-foreground": "#18181b",
		"--pfd-muted": "#f4f4f5",
		"--pfd-muted-foreground": "#71717a",
		"--pfd-accent": "#f4f4f5",
		"--pfd-accent-foreground": "#18181b",
		"--pfd-destructive": "#ef4444",
		"--pfd-destructive-foreground": "#fafafa",
		"--pfd-danger": "#dc2626",
		"--pfd-success": "#16a34a",
		"--pfd-warning": "#d97706",
		"--pfd-border": "#e4e4e7",
		"--pfd-input": "#e4e4e7",
		"--pfd-ring": "#18181b",
		"--pfd-overlay": "rgba(0, 0, 0, 0.5)",
		"--pfd-shadow": "0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)",
		"--pfd-chevron": svgUrl(CHEVRON, "#71717a"),
		"--pfd-check": svgUrl(CHECK, "#fafafa", 3),
		"--pfd-dash": svgUrl(DASH, "#fafafa", 3),
		colorScheme: "light"
	};
	function kitIconTokens(onPrimary, muted) {
		return {
			"--pfd-chevron": svgUrl(CHEVRON, muted),
			"--pfd-check": svgUrl(CHECK, onPrimary, 3),
			"--pfd-dash": svgUrl(DASH, onPrimary, 3)
		};
	}
	var tokenStyles = css({
		":host, .pfd-scope, .pfd-tokens": {
			...dark,
			"--pfd-radius": "0.5rem",
			"--pfd-font": FONT$1
		},
		":host([data-theme=\"light\"]), :is(.pfd-scope, .pfd-tokens):is([data-theme=\"light\"], .pfd-theme-light)": light,
		":is(.pfd-scope, .pfd-tokens):is([data-theme=\"dark\"], .pfd-theme-dark)": dark
	});
	var scoped = (sel) => `:host ${sel}, .pfd-scope ${sel}`;
	var ALL = `${scoped("*")}, ${scoped("*::before")}, ${scoped("*::after")}`;
	var baseStyles = css({
		":host": { all: "initial" },
		":host, .pfd-scope": {
			fontFamily: "var(--pfd-font)",
			fontSize: "14px",
			fontWeight: 400,
			lineHeight: 1.5,
			letterSpacing: "normal",
			textAlign: "left",
			textTransform: "none",
			color: "var(--pfd-foreground)",
			WebkitFontSmoothing: "antialiased",
			MozOsxFontSmoothing: "grayscale"
		},
		[ALL]: {
			boxSizing: "border-box",
			borderWidth: 0,
			borderStyle: "solid",
			borderColor: "var(--pfd-border)"
		},
		[scoped("*")]: {
			scrollbarWidth: "thin",
			scrollbarColor: "var(--pfd-border) transparent"
		},
		[scoped("*::-webkit-scrollbar")]: {
			width: "10px",
			height: "10px"
		},
		[scoped("*::-webkit-scrollbar-track")]: { background: "transparent" },
		[scoped("*::-webkit-scrollbar-button")]: { display: "none" },
		[scoped("*::-webkit-scrollbar-thumb")]: {
			background: "var(--pfd-border)",
			borderRadius: "9999px",
			border: "3px solid transparent",
			backgroundClip: "padding-box"
		},
		[scoped("*::-webkit-scrollbar-thumb:hover")]: { backgroundColor: "var(--pfd-muted-foreground)" },
		[scoped(":where(button, input, select, textarea)")]: {
			font: "inherit",
			color: "inherit",
			letterSpacing: "inherit",
			textTransform: "none",
			textShadow: "none",
			boxShadow: "none",
			margin: 0,
			padding: 0,
			background: "transparent",
			minWidth: 0,
			minHeight: 0,
			maxWidth: "none",
			float: "none"
		},
		[scoped(":where(button)")]: {
			cursor: "pointer",
			lineHeight: "inherit"
		},
		[scoped(":where(h1, h2, h3, h4, h5, h6, p, ul, ol, figure)")]: {
			margin: 0,
			padding: 0,
			font: "inherit"
		},
		[scoped(":where(a)")]: {
			color: "inherit",
			textDecoration: "inherit"
		},
		[scoped(":focus-visible")]: {
			outline: "2px solid var(--pfd-ring)",
			outlineOffset: "2px"
		},
		[scoped(":focus:not(:focus-visible)")]: { outline: "none" },
		[scoped("svg.pfd-ui-icon")]: {
			display: "inline-block",
			width: "16px",
			height: "16px",
			flexShrink: 0,
			fill: "none",
			stroke: "currentColor",
			pointerEvents: "none"
		},
		[scoped(".pfd-ui-spin")]: { animation: "pfd-ui-spin 1s linear infinite" },
		[scoped(".pfd-ui-sr-only")]: {
			position: "absolute",
			width: "1px",
			height: "1px",
			padding: 0,
			margin: "-1px",
			overflow: "hidden",
			clip: "rect(0, 0, 0, 0)",
			whiteSpace: "nowrap"
		},
		[scoped(".pfd-ui-muted")]: { color: "var(--pfd-muted-foreground)" },
		[scoped(".pfd-ui-stack")]: {
			display: "flex",
			flexDirection: "column",
			gap: "16px"
		},
		[scoped(".pfd-ui-row")]: {
			display: "flex",
			alignItems: "center",
			flexWrap: "wrap",
			gap: "8px"
		},
		"@keyframes pfd-ui-spin": { to: { transform: "rotate(360deg)" } },
		"@keyframes pfd-ui-fade-in": {
			from: { opacity: 0 },
			to: { opacity: 1 }
		},
		"@keyframes pfd-ui-pop-in": {
			from: {
				opacity: 0,
				transform: "scale(0.96)"
			},
			to: {
				opacity: 1,
				transform: "scale(1)"
			}
		},
		"@keyframes pfd-ui-slide-up": {
			from: {
				opacity: 0,
				transform: "translateY(16px)"
			},
			to: {
				opacity: 1,
				transform: "translateY(0)"
			}
		},
		"@media (prefers-reduced-motion: reduce)": { [ALL]: {
			animationDuration: "0.01ms !important",
			transitionDuration: "0.01ms !important"
		} }
	});
	var mix = (color, pct) => `color-mix(in srgb, var(${color}) ${pct}%, transparent)`;
	var buttonStyles = css({
		".pfd-ui-btn": {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			gap: "8px",
			height: "36px",
			padding: "0 16px",
			borderRadius: "calc(var(--pfd-radius) - 2px)",
			border: "1px solid transparent",
			fontSize: "14px",
			fontWeight: 500,
			lineHeight: 1,
			whiteSpace: "nowrap",
			textDecoration: "none",
			userSelect: "none",
			cursor: "pointer",
			transition: "background-color 0.15s, color 0.15s, border-color 0.15s, opacity 0.15s"
		},
		".pfd-ui-btn:disabled, .pfd-ui-btn[aria-disabled=\"true\"]": {
			opacity: .5,
			pointerEvents: "none"
		},
		".pfd-ui-btn[data-loading]": { opacity: .7 },
		".pfd-ui-btn--default": {
			background: "var(--pfd-primary)",
			color: "var(--pfd-primary-foreground)",
			boxShadow: "0 1px 2px rgba(0,0,0,0.1)"
		},
		".pfd-ui-btn--default:hover": { background: mix("--pfd-primary", 90) },
		".pfd-ui-btn--secondary": {
			background: "var(--pfd-secondary)",
			color: "var(--pfd-secondary-foreground)"
		},
		".pfd-ui-btn--secondary:hover": { background: mix("--pfd-secondary", 80) },
		".pfd-ui-btn--outline": {
			background: "var(--pfd-background)",
			color: "var(--pfd-foreground)",
			borderColor: "var(--pfd-input)",
			boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
		},
		".pfd-ui-btn--outline:hover, .pfd-ui-btn--ghost:hover": {
			background: "var(--pfd-accent)",
			color: "var(--pfd-accent-foreground)"
		},
		".pfd-ui-btn--ghost": {
			background: "transparent",
			color: "var(--pfd-foreground)"
		},
		".pfd-ui-btn--destructive": {
			background: "var(--pfd-destructive)",
			color: "var(--pfd-destructive-foreground)"
		},
		".pfd-ui-btn--destructive:hover": { background: mix("--pfd-destructive", 90) },
		".pfd-ui-btn--link": {
			background: "transparent",
			color: "var(--pfd-primary)",
			textUnderlineOffset: "4px",
			padding: "0 4px"
		},
		".pfd-ui-btn--link:hover": { textDecoration: "underline" },
		".pfd-ui-btn--size-sm": {
			height: "32px",
			padding: "0 12px",
			fontSize: "13px",
			gap: "6px"
		},
		".pfd-ui-btn--size-lg": {
			height: "40px",
			padding: "0 32px"
		},
		".pfd-ui-btn--size-icon": {
			width: "36px",
			padding: 0
		},
		".pfd-ui-btn__spinner + .pfd-ui-icon": { display: "none" }
	});
	var controlBase = {
		display: "flex",
		width: "100%",
		height: "36px",
		padding: "4px 12px",
		border: "1px solid var(--pfd-input)",
		borderRadius: "calc(var(--pfd-radius) - 2px)",
		background: "transparent",
		color: "var(--pfd-foreground)",
		fontSize: "14px",
		lineHeight: "20px",
		boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
		outline: "none",
		transition: "border-color 0.15s, box-shadow 0.15s"
	};
	var controlStates = (sel) => ({
		[`${sel}::placeholder`]: {
			color: "var(--pfd-muted-foreground)",
			opacity: 1
		},
		[`${sel}:focus-visible`]: {
			outline: "none",
			borderColor: "var(--pfd-ring)",
			boxShadow: "0 0 0 1px var(--pfd-ring)"
		},
		[`${sel}:disabled`]: {
			cursor: "not-allowed",
			opacity: .5
		},
		[`${sel}[aria-invalid="true"]`]: { borderColor: "var(--pfd-danger)" },
		[`${sel}[aria-invalid="true"]:focus-visible`]: { boxShadow: "0 0 0 1px var(--pfd-danger)" }
	});
	var inputStyles = css({
		".pfd-ui-input": controlBase,
		...controlStates(".pfd-ui-input"),
		".pfd-ui-input[type=\"file\"]": {
			padding: "6px 12px",
			fontSize: "13px"
		},
		".pfd-ui-input::file-selector-button": {
			border: 0,
			background: "transparent",
			color: "var(--pfd-foreground)",
			fontWeight: 500,
			marginRight: "8px"
		}
	});
	var textareaStyles = css({
		".pfd-ui-textarea": {
			...controlBase,
			height: "auto",
			minHeight: "60px",
			padding: "8px 12px",
			resize: "vertical",
			fontFamily: "inherit"
		},
		...controlStates(".pfd-ui-textarea")
	});
	var selectStyles = css({
		".pfd-ui-select": {
			...controlBase,
			appearance: "none",
			WebkitAppearance: "none",
			paddingRight: "32px",
			backgroundImage: "var(--pfd-chevron)",
			backgroundRepeat: "no-repeat",
			backgroundPosition: "right 10px center",
			backgroundSize: "16px",
			cursor: "pointer",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap",
			overflow: "hidden",
			minWidth: 0
		},
		...controlStates(".pfd-ui-select"),
		".pfd-ui-select option": {
			background: "var(--pfd-popover)",
			color: "var(--pfd-popover-foreground)"
		},
		"@supports (appearance: base-select)": {
			".pfd-ui-select, .pfd-ui-select::picker(select)": { appearance: "base-select" },
			".pfd-ui-select": {
				display: "flex",
				alignItems: "center"
			},
			".pfd-ui-select selectedcontent, .pfd-ui-select > button": {
				display: "block",
				minWidth: 0,
				overflow: "hidden",
				textOverflow: "ellipsis",
				whiteSpace: "nowrap"
			},
			".pfd-ui-select::picker-icon": { display: "none" },
			".pfd-ui-select::picker(select)": {
				marginBlock: "4px",
				padding: "4px",
				border: "1px solid var(--pfd-border)",
				borderRadius: "var(--pfd-radius)",
				background: "var(--pfd-popover)",
				color: "var(--pfd-popover-foreground)",
				boxShadow: "var(--pfd-shadow)",
				maxHeight: "min(320px, calc(60 * var(--pfd-vh, 1vh)))",
				overflowY: "auto",
				scrollbarWidth: "thin"
			},
			".pfd-ui-select option": {
				display: "flex",
				alignItems: "center",
				gap: "8px",
				minHeight: "32px",
				padding: "6px 8px",
				borderRadius: "calc(var(--pfd-radius) - 2px)",
				background: "transparent",
				fontSize: "14px",
				cursor: "pointer"
			},
			".pfd-ui-select option:is(:hover, :focus-visible)": {
				background: "var(--pfd-accent)",
				color: "var(--pfd-accent-foreground)",
				outline: "none"
			},
			".pfd-ui-select option:checked": { fontWeight: 500 },
			".pfd-ui-select option::checkmark": {
				order: 1,
				marginLeft: "auto",
				color: "var(--pfd-primary)"
			},
			".pfd-ui-select option:disabled": {
				opacity: .5,
				cursor: "default"
			}
		}
	});
	var checkboxStyles = css({
		".pfd-ui-checkbox": {
			appearance: "none",
			WebkitAppearance: "none",
			flexShrink: 0,
			width: "16px",
			height: "16px",
			margin: 0,
			border: "1px solid var(--pfd-primary)",
			borderRadius: "4px",
			background: "transparent",
			backgroundRepeat: "no-repeat",
			backgroundPosition: "center",
			backgroundSize: "12px",
			boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
			cursor: "pointer",
			transition: "background-color 0.15s"
		},
		".pfd-ui-checkbox:checked, .pfd-ui-checkbox:indeterminate": {
			background: "var(--pfd-primary)",
			backgroundRepeat: "no-repeat",
			backgroundPosition: "center",
			backgroundSize: "12px"
		},
		".pfd-ui-checkbox:checked": { backgroundImage: "var(--pfd-check)" },
		".pfd-ui-checkbox:indeterminate": { backgroundImage: "var(--pfd-dash)" },
		".pfd-ui-checkbox:disabled": {
			cursor: "not-allowed",
			opacity: .5
		}
	});
	var switchStyles = css({
		".pfd-ui-switch": {
			display: "inline-flex",
			alignItems: "center",
			flexShrink: 0,
			width: "36px",
			height: "20px",
			border: "2px solid transparent",
			borderRadius: "9999px",
			background: "var(--pfd-input)",
			boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
			cursor: "pointer",
			transition: "background-color 0.15s"
		},
		".pfd-ui-switch[aria-checked=\"true\"]": { background: "var(--pfd-primary)" },
		".pfd-ui-switch:disabled": {
			cursor: "not-allowed",
			opacity: .5
		},
		".pfd-ui-switch__thumb": {
			display: "block",
			width: "16px",
			height: "16px",
			borderRadius: "9999px",
			background: "var(--pfd-background)",
			boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
			pointerEvents: "none",
			transition: "transform 0.15s"
		},
		".pfd-ui-switch[aria-checked=\"true\"] .pfd-ui-switch__thumb": { transform: "translateX(16px)" }
	});
	var track = {
		height: "6px",
		borderRadius: "9999px",
		background: "linear-gradient(to right, var(--pfd-primary) var(--pfd-ui-fill, 0%), var(--pfd-secondary) var(--pfd-ui-fill, 0%))"
	};
	var thumb = {
		width: "16px",
		height: "16px",
		border: "1px solid var(--pfd-primary)",
		borderRadius: "9999px",
		background: "var(--pfd-background)",
		boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
		cursor: "pointer"
	};
	var sliderStyles = css({
		".pfd-ui-slider": {
			display: "flex",
			alignItems: "center",
			gap: "12px",
			width: "100%"
		},
		".pfd-ui-slider__input": {
			appearance: "none",
			WebkitAppearance: "none",
			flex: 1,
			width: "100%",
			height: "16px",
			margin: 0,
			background: "transparent",
			cursor: "pointer"
		},
		".pfd-ui-slider__input:disabled": {
			opacity: .5,
			cursor: "not-allowed"
		},
		".pfd-ui-slider__input::-webkit-slider-runnable-track": track,
		".pfd-ui-slider__input::-webkit-slider-thumb": {
			...thumb,
			WebkitAppearance: "none",
			marginTop: "-5px"
		},
		".pfd-ui-slider__input::-moz-range-track": track,
		".pfd-ui-slider__input::-moz-range-thumb": thumb,
		".pfd-ui-slider__value": {
			minWidth: "36px",
			textAlign: "right",
			fontSize: "13px",
			fontVariantNumeric: "tabular-nums",
			color: "var(--pfd-muted-foreground)"
		}
	});
	var fieldStyles = css({
		".pfd-ui-label": {
			display: "inline-block",
			fontSize: "14px",
			fontWeight: 500,
			lineHeight: 1,
			color: "var(--pfd-foreground)",
			cursor: "default"
		},
		".pfd-ui-label[for]": { cursor: "pointer" },
		".pfd-ui-label__required": { color: "var(--pfd-danger)" },
		".pfd-ui-field": {
			display: "flex",
			flexDirection: "column",
			gap: "8px"
		},
		".pfd-ui-field--horizontal": {
			flexDirection: "row",
			alignItems: "flex-start",
			gap: "12px"
		},
		".pfd-ui-field--horizontal > .pfd-ui-checkbox": { marginTop: "1px" },
		".pfd-ui-field__text": {
			display: "flex",
			flexDirection: "column",
			gap: "6px",
			minWidth: 0,
			paddingTop: "1px"
		},
		".pfd-ui-field__description": {
			fontSize: "13px",
			lineHeight: 1.4,
			color: "var(--pfd-muted-foreground)"
		},
		".pfd-ui-field__error": {
			fontSize: "13px",
			fontWeight: 500,
			lineHeight: 1.4,
			color: "var(--pfd-danger)"
		},
		".pfd-ui-field__error[hidden]": { display: "none" }
	});
	var cardStyles = css({
		".pfd-ui-card": {
			display: "flex",
			flexDirection: "column",
			border: "1px solid var(--pfd-border)",
			borderRadius: "calc(var(--pfd-radius) + 4px)",
			background: "var(--pfd-card)",
			color: "var(--pfd-card-foreground)",
			boxShadow: "0 1px 3px rgba(0,0,0,0.1)"
		},
		".pfd-ui-card__header": {
			display: "flex",
			alignItems: "flex-start",
			justifyContent: "space-between",
			gap: "12px",
			padding: "24px"
		},
		".pfd-ui-card__heading": {
			display: "flex",
			flexDirection: "column",
			gap: "6px",
			minWidth: 0
		},
		".pfd-ui-card__title": {
			fontSize: "16px",
			fontWeight: 600,
			lineHeight: 1.2,
			letterSpacing: "-0.01em"
		},
		".pfd-ui-card__description": {
			fontSize: "14px",
			color: "var(--pfd-muted-foreground)"
		},
		".pfd-ui-card__content": { padding: "0 24px 24px" },
		".pfd-ui-card__footer": {
			display: "flex",
			alignItems: "center",
			gap: "8px",
			padding: "0 24px 24px"
		},
		".pfd-ui-card > .pfd-ui-card__content:first-child": { paddingTop: "24px" }
	});
	var tint$1 = (color) => ({
		background: `color-mix(in srgb, var(${color}) 15%, transparent)`,
		color: `var(${color})`,
		borderColor: `color-mix(in srgb, var(${color}) 30%, transparent)`
	});
	var badgeStyles = css({
		".pfd-ui-badge": {
			display: "inline-flex",
			alignItems: "center",
			gap: "4px",
			padding: "2px 10px",
			border: "1px solid transparent",
			borderRadius: "calc(var(--pfd-radius) - 2px)",
			fontSize: "12px",
			fontWeight: 600,
			lineHeight: "16px",
			whiteSpace: "nowrap"
		},
		".pfd-ui-badge svg.pfd-ui-icon": {
			width: "12px",
			height: "12px"
		},
		".pfd-ui-badge--default": {
			background: "var(--pfd-primary)",
			color: "var(--pfd-primary-foreground)"
		},
		".pfd-ui-badge--secondary": {
			background: "var(--pfd-secondary)",
			color: "var(--pfd-secondary-foreground)"
		},
		".pfd-ui-badge--outline": {
			borderColor: "var(--pfd-border)",
			color: "var(--pfd-foreground)"
		},
		".pfd-ui-badge--destructive": {
			background: "var(--pfd-destructive)",
			color: "var(--pfd-destructive-foreground)"
		},
		".pfd-ui-badge--success": tint$1("--pfd-success"),
		".pfd-ui-badge--warning": tint$1("--pfd-warning")
	});
	var separatorStyles = css({
		".pfd-ui-separator": {
			flexShrink: 0,
			background: "var(--pfd-border)"
		},
		".pfd-ui-separator--horizontal": {
			width: "100%",
			height: "1px"
		},
		".pfd-ui-separator--vertical": {
			width: "1px",
			alignSelf: "stretch",
			minHeight: "16px"
		}
	});
	var tabsStyles = css({
		".pfd-ui-tabs": {
			display: "flex",
			flexDirection: "column",
			gap: "8px"
		},
		".pfd-ui-tabs__list": {
			display: "inline-flex",
			alignItems: "center",
			alignSelf: "flex-start",
			maxWidth: "100%",
			overflowX: "auto",
			height: "36px",
			padding: "4px",
			borderRadius: "var(--pfd-radius)",
			background: "var(--pfd-muted)",
			color: "var(--pfd-muted-foreground)"
		},
		".pfd-ui-tabs__trigger": {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			height: "100%",
			padding: "0 12px",
			borderRadius: "calc(var(--pfd-radius) - 2px)",
			fontSize: "14px",
			fontWeight: 500,
			whiteSpace: "nowrap",
			transition: "background-color 0.15s, color 0.15s"
		},
		".pfd-ui-tabs__trigger:hover": { color: "var(--pfd-foreground)" },
		".pfd-ui-tabs__trigger[aria-selected=\"true\"]": {
			background: "var(--pfd-background)",
			color: "var(--pfd-foreground)",
			boxShadow: "0 1px 3px rgba(0,0,0,0.2)"
		},
		".pfd-ui-tabs__trigger:disabled": {
			opacity: .5,
			pointerEvents: "none"
		},
		".pfd-ui-tabs__panel": { outline: "none" },
		".pfd-ui-tabs__panel:focus-visible": {
			outline: "2px solid var(--pfd-ring)",
			outlineOffset: "2px"
		},
		".pfd-ui-tabs__panel[hidden]": { display: "none" }
	});
	var dialogStyles = css({
		".pfd-ui-overlay": {
			position: "fixed",
			inset: 0,
			zIndex: LAYERS.overlay,
			background: "var(--pfd-overlay)",
			animation: "pfd-ui-fade-in 0.15s ease-out"
		},
		".pfd-ui-dialog": {
			position: "fixed",
			inset: 0,
			zIndex: LAYERS.modal,
			display: "flex",
			flexDirection: "column",
			gap: "16px",
			width: "calc(100% - 32px)",
			height: "fit-content",
			maxHeight: "calc(calc(100 * var(--pfd-vh, 1vh)) - 32px)",
			margin: "auto",
			padding: "24px",
			border: "1px solid var(--pfd-border)",
			borderRadius: "var(--pfd-radius)",
			background: "var(--pfd-background)",
			color: "var(--pfd-foreground)",
			boxShadow: "var(--pfd-shadow)",
			outline: "none",
			animation: "pfd-ui-pop-in 0.15s ease-out"
		},
		".pfd-ui-dialog--sm": { maxWidth: "400px" },
		".pfd-ui-dialog--md": { maxWidth: "512px" },
		".pfd-ui-dialog--lg": { maxWidth: "720px" },
		".pfd-ui-dialog--xl": { maxWidth: "960px" },
		".pfd-ui-dialog__header": {
			display: "flex",
			flexDirection: "column",
			gap: "6px",
			paddingRight: "24px"
		},
		".pfd-ui-dialog__title": {
			fontSize: "18px",
			fontWeight: 600,
			lineHeight: 1.2,
			letterSpacing: "-0.01em"
		},
		".pfd-ui-dialog__description": {
			fontSize: "14px",
			color: "var(--pfd-muted-foreground)"
		},
		".pfd-ui-dialog__body": {
			flex: "1 1 auto",
			minHeight: 0,
			overflowY: "auto",
			margin: "0 -4px",
			padding: "0 4px"
		},
		".pfd-ui-dialog__footer": {
			display: "flex",
			flexWrap: "wrap",
			justifyContent: "flex-end",
			gap: "8px"
		},
		".pfd-ui-dialog__footer[hidden]": { display: "none" },
		".pfd-ui-dialog__close": {
			position: "absolute",
			top: "16px",
			right: "16px",
			display: "inline-flex",
			padding: "2px",
			borderRadius: "4px",
			color: "var(--pfd-foreground)",
			opacity: .7,
			transition: "opacity 0.15s"
		},
		".pfd-ui-dialog__close:hover": { opacity: 1 },
		"@media (max-width: 640px)": { ".pfd-ui-dialog__footer": {
			flexDirection: "column-reverse",
			alignItems: "stretch"
		} }
	});
	var slide = (name, from) => ({ [`@keyframes ${name}`]: {
		from: { transform: from },
		to: { transform: "none" }
	} });
	var kitStyles = [
		`:host, :root { --pfd-vh: 1vh; }
@supports (height: 1dvh) {
  :host, :root { --pfd-vh: 1dvh; }
}
`,
		tokenStyles,
		baseStyles,
		buttonStyles,
		inputStyles,
		textareaStyles,
		selectStyles,
		checkboxStyles,
		switchStyles,
		sliderStyles,
		fieldStyles,
		cardStyles,
		badgeStyles,
		separatorStyles,
		tabsStyles,
		dialogStyles,
		css({
			".pfd-ui-sheet": {
				position: "fixed",
				zIndex: LAYERS.modal,
				display: "flex",
				flexDirection: "column",
				gap: "16px",
				padding: "24px",
				background: "var(--pfd-background)",
				color: "var(--pfd-foreground)",
				boxShadow: "var(--pfd-shadow)",
				outline: "none",
				animationDuration: "0.25s",
				animationTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)"
			},
			".pfd-ui-sheet--left, .pfd-ui-sheet--right": {
				top: 0,
				bottom: 0,
				width: "75%",
				maxWidth: "384px"
			},
			".pfd-ui-sheet--left": {
				left: 0,
				borderRight: "1px solid var(--pfd-border)",
				animationName: "pfd-ui-sheet-left"
			},
			".pfd-ui-sheet--right": {
				right: 0,
				borderLeft: "1px solid var(--pfd-border)",
				animationName: "pfd-ui-sheet-right"
			},
			".pfd-ui-sheet--top, .pfd-ui-sheet--bottom": {
				left: 0,
				right: 0,
				maxHeight: "calc(85 * var(--pfd-vh, 1vh))"
			},
			".pfd-ui-sheet--top": {
				top: 0,
				borderBottom: "1px solid var(--pfd-border)",
				animationName: "pfd-ui-sheet-top"
			},
			".pfd-ui-sheet--bottom": {
				bottom: 0,
				borderTop: "1px solid var(--pfd-border)",
				borderRadius: "var(--pfd-radius) var(--pfd-radius) 0 0",
				animationName: "pfd-ui-sheet-bottom"
			},
			...slide("pfd-ui-sheet-left", "translateX(-100%)"),
			...slide("pfd-ui-sheet-right", "translateX(100%)"),
			...slide("pfd-ui-sheet-top", "translateY(-100%)"),
			...slide("pfd-ui-sheet-bottom", "translateY(100%)")
		}),
		css({ ".pfd-ui-popover": {
			position: "fixed",
			zIndex: LAYERS.popover,
			width: "288px",
			maxWidth: "calc(100vw - 16px)",
			maxHeight: "calc(calc(100 * var(--pfd-vh, 1vh)) - 16px)",
			overflowY: "auto",
			padding: "16px",
			border: "1px solid var(--pfd-border)",
			borderRadius: "calc(var(--pfd-radius) - 2px)",
			background: "var(--pfd-popover)",
			color: "var(--pfd-popover-foreground)",
			boxShadow: "var(--pfd-shadow)",
			outline: "none",
			animation: "pfd-ui-pop-in 0.12s ease-out"
		} }),
		css({ ".pfd-ui-tooltip": {
			position: "fixed",
			zIndex: LAYERS.tooltip,
			maxWidth: "280px",
			padding: "6px 12px",
			borderRadius: "calc(var(--pfd-radius) - 2px)",
			background: "var(--pfd-primary)",
			color: "var(--pfd-primary-foreground)",
			fontSize: "12px",
			lineHeight: 1.4,
			pointerEvents: "none",
			overflowWrap: "break-word",
			animation: "pfd-ui-fade-in 0.1s ease-out"
		} }),
		css({
			".pfd-ui-toaster": {
				position: "fixed",
				right: "16px",
				bottom: "16px",
				zIndex: LAYERS.toast,
				display: "flex",
				flexDirection: "column",
				gap: "8px",
				width: "360px",
				maxWidth: "calc(100vw - 32px)",
				margin: 0,
				padding: 0,
				listStyle: "none",
				pointerEvents: "none"
			},
			".pfd-ui-toast": {
				position: "relative",
				display: "flex",
				alignItems: "flex-start",
				gap: "12px",
				padding: "14px 36px 14px 16px",
				border: "1px solid var(--pfd-border)",
				borderRadius: "var(--pfd-radius)",
				background: "var(--pfd-background)",
				color: "var(--pfd-foreground)",
				boxShadow: "var(--pfd-shadow)",
				pointerEvents: "auto",
				animation: "pfd-ui-slide-up 0.2s ease-out",
				transition: "opacity 0.15s, transform 0.15s"
			},
			".pfd-ui-toast[data-state=\"closed\"]": {
				opacity: 0,
				transform: "translateX(16px)"
			},
			".pfd-ui-toast--destructive": {
				background: "var(--pfd-destructive)",
				color: "var(--pfd-destructive-foreground)",
				borderColor: "var(--pfd-destructive)"
			},
			".pfd-ui-toast__icon": { marginTop: "2px" },
			".pfd-ui-toast--success .pfd-ui-toast__icon": { color: "var(--pfd-success)" },
			".pfd-ui-toast--warning .pfd-ui-toast__icon": { color: "var(--pfd-warning)" },
			".pfd-ui-toast__text": {
				display: "flex",
				flexDirection: "column",
				gap: "2px",
				flex: 1,
				minWidth: 0
			},
			".pfd-ui-toast__title": {
				fontSize: "14px",
				fontWeight: 600
			},
			".pfd-ui-toast__description": {
				fontSize: "13px",
				opacity: .85,
				overflowWrap: "anywhere"
			},
			".pfd-ui-toast__close": {
				position: "absolute",
				top: "8px",
				right: "8px",
				display: "inline-flex",
				padding: "2px",
				borderRadius: "4px",
				opacity: .6
			},
			".pfd-ui-toast__close:hover": { opacity: 1 },
			".pfd-ui-toast__close svg.pfd-ui-icon": {
				width: "14px",
				height: "14px"
			},
			"@media (max-width: 640px)": { ".pfd-ui-toaster": {
				left: "16px",
				right: "16px",
				width: "auto"
			} }
		}),
		css({
			".pfd-ui-progress": {
				position: "relative",
				width: "100%",
				height: "8px",
				overflow: "hidden",
				borderRadius: "9999px",
				background: "color-mix(in srgb, var(--pfd-primary) 20%, transparent)"
			},
			".pfd-ui-progress__indicator": {
				width: "100%",
				height: "100%",
				background: "var(--pfd-primary)",
				transition: "transform 0.3s ease"
			},
			".pfd-ui-progress[data-state=\"indeterminate\"] .pfd-ui-progress__indicator": {
				width: "40%",
				animation: "pfd-ui-progress-slide 1.2s ease-in-out infinite"
			},
			"@keyframes pfd-ui-progress-slide": {
				from: { transform: "translateX(-100%)" },
				to: { transform: "translateX(250%)" }
			}
		}),
		css({
			".pfd-ui-scroll": {
				position: "relative",
				overflow: "hidden",
				scrollbarWidth: "thin",
				scrollbarColor: "var(--pfd-border) transparent",
				overscrollBehavior: "contain"
			},
			".pfd-ui-scroll--vertical": { overflowY: "auto" },
			".pfd-ui-scroll--horizontal": { overflowX: "auto" },
			".pfd-ui-scroll--both": { overflow: "auto" },
			".pfd-ui-scroll::-webkit-scrollbar": {
				width: "10px",
				height: "10px"
			},
			".pfd-ui-scroll::-webkit-scrollbar-track": { background: "transparent" },
			".pfd-ui-scroll::-webkit-scrollbar-thumb": {
				background: "var(--pfd-border)",
				borderRadius: "9999px",
				border: "3px solid transparent",
				backgroundClip: "padding-box"
			},
			".pfd-ui-scroll::-webkit-scrollbar-thumb:hover": { backgroundColor: "var(--pfd-muted-foreground)" }
		}),
		css({
			".pfd-ui-kbd-group": {
				display: "inline-flex",
				alignItems: "center",
				gap: "4px",
				font: "inherit"
			},
			".pfd-ui-kbd": {
				display: "inline-flex",
				alignItems: "center",
				justifyContent: "center",
				minWidth: "20px",
				height: "20px",
				padding: "0 4px",
				border: "1px solid var(--pfd-border)",
				borderRadius: "4px",
				background: "var(--pfd-muted)",
				color: "var(--pfd-muted-foreground)",
				fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
				fontSize: "11px",
				fontWeight: 500,
				lineHeight: 1,
				userSelect: "none"
			}
		}),
		css({
			".pfd-ui-empty": {
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				gap: "8px",
				padding: "32px 24px",
				border: "1px dashed var(--pfd-border)",
				borderRadius: "var(--pfd-radius)",
				textAlign: "center"
			},
			".pfd-ui-empty__icon": {
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				width: "48px",
				height: "48px",
				marginBottom: "8px",
				borderRadius: "9999px",
				background: "var(--pfd-muted)",
				color: "var(--pfd-muted-foreground)"
			},
			".pfd-ui-empty__icon svg.pfd-ui-icon": {
				width: "24px",
				height: "24px"
			},
			".pfd-ui-empty__title": {
				fontSize: "16px",
				fontWeight: 600
			},
			".pfd-ui-empty__description": {
				maxWidth: "360px",
				fontSize: "14px",
				color: "var(--pfd-muted-foreground)"
			},
			".pfd-ui-empty__action": { marginTop: "8px" }
		}),
		css({
			".pfd-ui-skeleton": {
				display: "block",
				flex: "0 0 auto",
				borderRadius: "var(--pfd-radius)",
				background: "linear-gradient(90deg, var(--pfd-muted) 0%, color-mix(in srgb, var(--pfd-muted) 55%, var(--pfd-foreground) 8%) 50%, var(--pfd-muted) 100%) 0 0 / 200% 100%",
				animation: "pfd-ui-skeleton-shimmer 1.4s ease-in-out infinite"
			},
			".pfd-ui-skeleton--pill": { borderRadius: "9999px" },
			"@keyframes pfd-ui-skeleton-shimmer": {
				from: { backgroundPosition: "100% 0" },
				to: { backgroundPosition: "-100% 0" }
			},
			"@media (prefers-reduced-motion: reduce)": { ".pfd-ui-skeleton": { animation: "none" } }
		})
	].join("\n");
	function splitSelectors(list) {
		const parts = [];
		let depth = 0;
		let start = 0;
		for (let i = 0; i < list.length; i++) {
			const ch = list[i];
			if (ch === "(") depth++;
			else if (ch === ")") depth--;
			else if (ch === "," && depth === 0) {
				parts.push(list.slice(start, i).trim());
				start = i + 1;
			}
		}
		parts.push(list.slice(start).trim());
		return parts;
	}
	var IN_SCOPE = ":is(.pfd-scope, .pfd-scope *)";
	var lightDomKitStyles = kitStyles.replace(/^(\s*)([^@\s{}][^{}]*?) \{$/gm, (line, indent, list) => {
		if (!list.includes(".pfd-ui-")) return line;
		return `${indent}${splitSelectors(list).map((sel) => sel.startsWith(".pfd-ui-") ? sel.replace(/^\.[\w-]+/, (cls) => cls + IN_SCOPE) : sel).join(", ")} {`;
	});
	var KIT_ROOT_ID = "pfd-root";
	var SHADOW_STYLE_ID = "pfd-kit-shadow-styles";
	var host = null;
	var theme = null;
	var extraStyles = new Map();
	function addStyle(root, id, cssText, first = false) {
		if (root.getElementById(id)) return;
		const style = document.createElement("style");
		style.id = id;
		style.textContent = cssText;
		if (first) root.prepend(style);
		else root.appendChild(style);
	}
	function createHost() {
		const node = document.createElement("div");
		node.id = KIT_ROOT_ID;
		Object.assign(node.style, {
			position: "fixed",
			top: "0",
			left: "0",
			width: "0",
			height: "0",
			overflow: "visible",
			zIndex: String(HOST_Z_INDEX)
		});
		return node;
	}
	function getKitRoot() {
		const current = document.getElementById(KIT_ROOT_ID);
		if (current && current !== host && current.shadowRoot) host = current;
		else if (current && current !== host) current.remove();
		if (!host) host = createHost();
		if (!host.isConnected) document.body.appendChild(host);
		const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
		addStyle(root, SHADOW_STYLE_ID, kitStyles, true);
		extraStyles.forEach((cssText, id) => addStyle(root, id, cssText));
		if (theme && host.dataset.theme !== theme) host.dataset.theme = theme;
		return root;
	}
	function addKitStyles(id, cssText) {
		extraStyles.set(id, cssText);
		return getKitRoot();
	}
	function portal(element) {
		getKitRoot().appendChild(element);
		return element;
	}
	function setKitTheme(next) {
		theme = next;
		getKitRoot().host.dataset.theme = next;
	}
	var records = new Map();
	var registryListeners = new Set();
	var currentPage = null;
	var settingKey = (id, key) => `mod.${id}.${key}`;
	function emit(event) {
		[...registryListeners].forEach((fn) => {
			try {
				fn(event);
			} catch (error) {
				console.error("[PFD] registry listener failed:", error);
			}
		});
	}
	function onRegistryChange(fn) {
		registryListeners.add(fn);
		return () => registryListeners.delete(fn);
	}
	function registerModule(def) {
		if (records.has(def.id)) throw new Error(`[PFD] module "${def.id}" registered twice`);
		records.set(def.id, {
			def,
			setupDone: false,
			mounted: false,
			ctx: null,
			cleanups: []
		});
	}
	function getModules() {
		return Array.from(records.values(), (r) => r.def);
	}
	function findDef(id, key) {
		return records.get(id)?.def.settings?.find((s) => s.key === key);
	}
	function coerce(def, value) {
		switch (def.type) {
			case "boolean": return typeof value === "boolean" ? value : Boolean(def.default);
			case "number": {
				let n = typeof value === "number" ? value : Number(value);
				if (!Number.isFinite(n)) n = def.default;
				if (def.min !== void 0) n = Math.max(def.min, n);
				if (def.max !== void 0) n = Math.min(def.max, n);
				return n;
			}
			case "select": return def.options?.some((o) => o.value === value) ? value : def.default;
			case "list": return Array.isArray(value) ? value.map(String).filter(Boolean) : def.default;
			case "color": return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : String(def.default);
			case "date":
			case "text":
			case "code":
			case "template": return typeof value === "string" ? value : String(def.default);
		}
	}
	function getModuleSetting(id, key) {
		const def = findDef(id, key);
		const raw = readRaw(settingKey(id, key));
		if (!def) return raw;
		return raw === void 0 ? def.default : coerce(def, raw);
	}
	function setModuleSetting(id, key, value) {
		const def = findDef(id, key);
		const next = def ? coerce(def, value) : value;
		writeRaw(settingKey(id, key), next);
		emit({
			type: "setting",
			id,
			key,
			value: next
		});
	}
	function isModuleEnabled(id) {
		const record = records.get(id);
		if (!record) return false;
		if (record.def.locked) return true;
		const raw = readRaw(settingKey(id, "enabled"));
		return (typeof raw === "boolean" ? raw : record.def.defaultEnabled !== false) && (record.def.requires ?? []).every(isModuleEnabled);
	}
	function setModuleEnabled(id, on) {
		const record = records.get(id);
		if (!record || record.def.locked) return;
		writeRaw(settingKey(id, "enabled"), on);
		emit({
			type: on ? "enabled" : "disabled",
			id
		});
		syncModules();
	}
	function matches(def, page) {
		return def.pages === "any" || def.pages.includes(page.kind);
	}
	function makeContext(record, page) {
		const id = record.def.id;
		return {
			id,
			page,
			settings: {
				get: (key) => getModuleSetting(id, key),
				set: (key, value) => setModuleSetting(id, key, value),
				onChange: (key, fn) => {
					const off = onRawChange(settingKey(id, key), () => fn(getModuleSetting(id, key)));
					record.cleanups.push(off);
					return off;
				}
			},
			onCleanup: (fn) => void record.cleanups.push(fn)
		};
	}
	function run(record, phase) {
		const fn = record.def[phase];
		if (!fn || !record.ctx) return;
		try {
			fn.call(record.def, record.ctx);
		} catch (error) {
			console.error(`[PFD:${record.def.id}] ${phase} failed:`, error);
		}
	}
	function mount(record, page) {
		record.ctx = makeContext(record, page);
		if (record.def.styles) addKitStyles(`pfd-mod-${record.def.id}`, record.def.styles);
		if (!record.setupDone) {
			record.setupDone = true;
			run(record, "setup");
		}
		run(record, "mount");
		record.mounted = true;
		emit({
			type: "mounted",
			id: record.def.id
		});
	}
	function unmount(record) {
		if (!record.mounted) return;
		run(record, "unmount");
		record.cleanups.splice(0).forEach((fn) => {
			try {
				fn();
			} catch (error) {
				console.error(`[PFD:${record.def.id}] cleanup failed:`, error);
			}
		});
		record.mounted = false;
		record.ctx = null;
		emit({
			type: "unmounted",
			id: record.def.id
		});
	}
	function syncModules(page = currentPage) {
		if (!page) return;
		const changed = currentPage?.url !== page.url;
		currentPage = page;
		for (const record of records.values()) {
			const want = isModuleEnabled(record.def.id) && matches(record.def, page);
			if (record.mounted && (!want || changed && record.def.pages !== "any")) unmount(record);
			if (want && !record.mounted) mount(record, page);
			else if (want && record.ctx) record.ctx.page = page;
		}
	}
	function updateModules() {
		for (const record of records.values()) if (record.mounted) run(record, "update");
	}
	function getCurrentPage() {
		return currentPage;
	}
	var DEBOUNCE = 120;
	var MAX_WAIT = 600;
	var lastHref = "";
	var timer$2 = null;
	var firstQueued = 0;
	var pageListeners = new Set();
	function onPageChange(fn) {
		pageListeners.add(fn);
		return () => pageListeners.delete(fn);
	}
	function reconcile() {
		timer$2 = null;
		firstQueued = 0;
		const href = location.href;
		if (href !== lastHref) {
			lastHref = href;
			const page = pageFromUrl(href);
			[...pageListeners].forEach((fn) => fn(page));
			syncModules(page);
		}
		updateModules();
	}
	function schedule() {
		const now = Date.now();
		if (!firstQueued) firstQueued = now;
		if (timer$2) clearTimeout(timer$2);
		const wait = now - firstQueued >= MAX_WAIT ? 0 : DEBOUNCE;
		timer$2 = setTimeout(() => requestAnimationFrame(reconcile), wait);
	}
	function isOwn(node) {
		return !!(node instanceof Element ? node : node.parentElement)?.closest("[data-pfd], #pfd-root");
	}
	function startRouter() {
		new MutationObserver((mutations) => {
			for (const m of mutations) {
				if (isOwn(m.target)) continue;
				const nodes = [...m.addedNodes, ...m.removedNodes];
				if (nodes.length && nodes.every(isOwn)) continue;
				schedule();
				return;
			}
		}).observe(document.body, {
			childList: true,
			subtree: true
		});
		window.addEventListener("popstate", schedule);
		reconcile();
	}
	var ja_default = {
		code: "ja",
		name: "日本語",
		ui: JSON.parse("{\"common.close\":\"閉じる\",\"common.dismiss\":\"閉じる\",\"common.notifications\":\"通知\",\"dock.label\":\"Fanbox ダウンローダー\",\"dock.title\":\"Fanbox ダウンローダー (Alt+X)\",\"panel.context.post\":\"{creator} の投稿 {id}\",\"panel.context.creator\":\"クリエイター {creator}\",\"panel.context.tag\":\"{creator} のタグ「{tag}」\",\"panel.context.home\":\"ホーム\",\"panel.context.supporting\":\"支援中のクリエイター\",\"panel.context.following\":\"フォロー中のクリエイター\",\"panel.context.other\":\"このページにはダウンロードできるものがありません\",\"panel.actions\":\"ダウンロード\",\"panel.onlyNew\":\"新しい投稿のみ\",\"panel.onlyNewHint\":\"取得済みの投稿に達したら停止\",\"panel.busy\":\"タスクが実行中です。完了を待つか、先に停止してください。\",\"panel.nothingHere\":\"ダウンロードするには、クリエイターページ、投稿、または支援中フィードを開いてください。\",\"panel.settings\":\"設定\",\"action.start\":\"開始\",\"action.hold\":\"長押しして開始…\",\"action.post.title\":\"この投稿\",\"action.post.description\":\"開いている投稿のファイル (Alt+Q)\",\"action.creator.title\":\"クリエイターのすべての投稿\",\"action.creator.titleNew\":\"クリエイターの新しい投稿\",\"action.creator.description\":\"閲覧できる {creator} のすべての投稿\",\"action.tag.title\":\"このタグの投稿\",\"action.tag.description\":\"タグ「{tag}」が付いた投稿\",\"action.supporting.title\":\"支援中のフィード\",\"action.supporting.description\":\"支援中のクリエイターの新しい投稿\",\"action.following.title\":\"フォロー中のすべてのクリエイター\",\"action.following.description\":\"フォロー中のクリエイターを順番に取得します。時間がかかります。\",\"action.fanCard.title\":\"ファンのカード\",\"action.fanCard.description\":\"このクリエイターの支援者カードを保存\",\"action.fanCards.title\":\"すべてのファンのカード\",\"action.fanCards.description\":\"支援中の全クリエイターの支援者カードを保存\",\"label.post\":\"投稿 {id}\",\"label.creator\":\"クリエイター {creator}\",\"label.tag\":\"{creator}：タグ {tag}\",\"label.supporting\":\"支援中のフィード\",\"label.following\":\"フォロー中のクリエイター\",\"label.selection\":\"{count, plural, other{選択した投稿 # 件}}\",\"select.card\":\"投稿を選択\",\"select.count\":\"{count, plural, other{# 件の投稿}}\",\"select.all\":\"すべて選択\",\"select.clear\":\"クリア\",\"select.download\":\"ダウンロード\",\"job.step.crawl\":\"投稿を読み込み中\",\"job.step.download\":\"ダウンロード中\",\"job.step.done\":\"完了\",\"job.stat.posts\":\"投稿\",\"job.stat.files\":\"保存済み\",\"job.stat.skipped\":\"スキップ\",\"job.stat.failed\":\"失敗\",\"job.progress\":\"進捗\",\"job.filesOf\":\"{done} / {total} ファイル\",\"job.looking\":\"ファイルを検索中…\",\"job.waitBanner\":\"FANBOX から速度制限を求められました。次のリクエストまで {time}。\",\"job.cancel\":\"キャンセル\",\"job.resume\":\"再開\",\"job.stop\":\"停止\",\"job.pause\":\"一時停止\",\"job.close\":\"閉じる\",\"job.started\":\"開始：{label}\",\"job.rateLimited\":\"FANBOX がリクエストを制限しています。{seconds} 秒待機します。\",\"job.crawlFailed\":\"投稿を読み込めませんでした：{error}\",\"job.crawlDone\":\"{read, plural, other{# 件の投稿を読み込み}}、{files, plural, other{# 件のファイル}}を検出、{skipped} 件をスキップ。\",\"job.restricted\":\"{count, plural, other{# 件の投稿}}は上位プラン限定のため、表紙画像のみ取得しました。\",\"job.finished\":\"完了：保存 {done} 件、スキップ {skipped} 件、失敗 {failed} 件。\",\"job.stopped\":\"停止しました。\",\"job.nothing\":\"ダウンロードするものがありません。\",\"job.following\":\"{count, plural, other{フォロー中のクリエイター # 人}}。\",\"job.creatorFailed\":\"{creator} を読み込めませんでした：{error}\",\"job.commentsFailed\":\"「{title}」のコメントを読み込めませんでした。\",\"job.postGone\":\"投稿 {id} は存在しません。\",\"job.postForbidden\":\"投稿 {id} にはアクセスできません。\",\"job.postFailed\":\"投稿 {id} を読み込めませんでした：{error}\",\"job.postQueued\":\"「{title}」：{count, plural, other{# 件のファイル}}\",\"job.fileFailed\":\"失敗：{name} {error}\",\"text.links\":\"リンク\",\"text.comments\":\"コメント\",\"text.source\":\"ソース\",\"text.restricted\":\"この投稿は上位プラン限定のため、本文は取得できません。\",\"limits.reached\":\"1日のダウンロード上限に達しました。明日再開するか、設定で上限を引き上げてください。\",\"resume.title\":\"中断されたダウンロードがあります\",\"resume.continue\":\"続行\",\"notify.done\":\"FANBOX のダウンロードが完了しました\",\"fanCard.busy\":\"ファンのカードはすでに保存中です。\",\"fanCard.working\":\"ファンのカードを保存中…\",\"fanCard.none\":\"支援中のクリエイターがいないため、ファンのカードはありません。\",\"fanCard.notSupporter\":\"あなたは {creator} のサポーターではありません。\",\"fanCard.failed\":\"{creator} のファンのカードを作成できませんでした。\",\"fanCard.done\":\"{count, plural, other{# 枚のファンのカードを保存しました}}\",\"fanCard.failedCount\":\"{count} 件失敗\",\"fanCard.listFailed\":\"支援中のクリエイター一覧を取得できませんでした。\",\"settings.title\":\"設定\",\"settings.description\":\"変更はすぐに適用され、すべての fanbox.cc ページで共有されます。\",\"settings.search\":\"設定を検索\",\"settings.noResults\":\"「{query}」に一致する設定が見つかりません。\",\"settings.listPlaceholder\":\"1行に1件入力\",\"settings.advancedBadge\":\"詳細\",\"settings.tab.general\":\"一般\",\"settings.tab.download\":\"ダウンロード\",\"settings.tab.content\":\"コンテンツ\",\"settings.tab.naming\":\"命名\",\"settings.tab.filters\":\"フィルター\",\"settings.tab.history\":\"履歴\",\"settings.tab.interface\":\"画面\",\"settings.tab.modules\":\"モジュール\",\"settings.tab.about\":\"情報\",\"modules.group.core\":\"コア\",\"modules.group.download\":\"ダウンロード\",\"modules.group.content\":\"コンテンツ\",\"modules.group.tools\":\"ツール\",\"modules.group.interface\":\"画面\",\"modules.always\":\"常時オン\",\"modules.requires\":\"必須：{list}\",\"naming.tokens\":\"トークン\",\"naming.tokensHint\":\"トークンをクリックしてコピーします。\",\"naming.preview\":\"プレビュー\",\"naming.copied\":\"{token} をコピーしました\",\"naming.sampleTitle\":\"夏のイラスト\",\"naming.sampleUser\":\"クリエイター\",\"naming.token.user\":\"クリエイターの名前\",\"naming.token.creator_id\":\"クリエイター ID（サブドメイン）\",\"naming.token.user_id\":\"クリエイターのユーザー ID\",\"naming.token.postid\":\"投稿 ID\",\"naming.token.title\":\"投稿のタイトル\",\"naming.token.date\":\"公開日\",\"naming.token.task_date\":\"ダウンロード日\",\"naming.token.index\":\"投稿内のファイル連番\",\"naming.token.name\":\"元のファイル名\",\"naming.token.ext\":\"拡張子\",\"naming.token.tags\":\"投稿のタグ\",\"naming.token.fee\":\"プラン価格\",\"naming.token.PVA\":\"画像・動画・音声の数\",\"history.data\":\"保存データ\",\"history.stats\":\"{files} 件のファイルと {posts} 件の投稿を記録済み、{cache} 件の投稿をキャッシュ済み。\",\"history.export\":\"エクスポート\",\"history.import\":\"インポート\",\"history.imported\":\"{count, plural, other{# 件を追加しました}}\",\"history.importFailed\":\"このファイルはダウンロード履歴ではありません。\",\"history.clear\":\"クリア\",\"history.clearConfirm\":\"ダウンロード済みのファイルと投稿の記録をすべて消去しますか？\",\"history.cleared\":\"履歴をクリアしました。\",\"history.clearCache\":\"投稿キャッシュをクリア\",\"about.extension\":\"拡張機能\",\"about.userscript\":\"ユーザースクリプト\",\"about.text\":\"pixiv FANBOX の投稿、ファイル、ファンのカードを、間隔を空けながら1件ずつ API リクエストして穏やかにダウンロードします。\",\"about.credits\":\"xuejianxianzun 氏によるオリジナル版をベースにしています：\",\"about.exportSettings\":\"設定をエクスポート\",\"about.importSettings\":\"設定をインポート\",\"about.imported\":\"設定をインポートしました。\",\"about.importFailed\":\"このファイルは設定のエクスポートファイルではありません。\",\"about.reset\":\"設定をリセット\",\"about.resetConfirm\":\"すべての設定を初期値に戻しますか？\",\"about.resetDone\":\"設定をリセットしました。\",\"unit.s\":\"秒\",\"unit.GiB\":\"GiB\",\"unit.JPY\":\"円\",\"mod.core.name\":\"一般\",\"mod.core.description\":\"言語、外観、ダウンロードボタンの配置。\",\"mod.core.setting.lang\":\"言語\",\"mod.core.setting.lang.option.auto\":\"自動（ブラウザの言語）\",\"mod.core.setting.showAdvanced\":\"詳細設定を表示\",\"mod.download.name\":\"ダウンロード\",\"mod.download.description\":\"ファイルの保存方法と FANBOX へのリクエスト速度。\",\"mod.download.setting.imageSize\":\"画像サイズ\",\"mod.download.setting.imageSize.option.original\":\"オリジナル\",\"mod.download.setting.imageSize.option.thumbnail\":\"サムネイル (1200 px)\",\"mod.download.setting.zipPerPost\":\"投稿ごとに ZIP にまとめる\",\"mod.download.setting.zipPerPost.hint\":\"「自動」では、フォルダーを作成できないダウンロード方式の場合のみ ZIP にまとめます。\",\"mod.download.setting.zipPerPost.option.auto\":\"自動\",\"mod.download.setting.zipPerPost.option.always\":\"常に\",\"mod.download.setting.zipPerPost.option.never\":\"しない\",\"mod.download.setting.conflict\":\"ファイルがすでに存在する場合\",\"mod.download.setting.conflict.option.uniquify\":\"両方保持（連番を付ける）\",\"mod.download.setting.conflict.option.overwrite\":\"上書き\",\"mod.download.setting.threads\":\"同時ダウンロード数\",\"mod.download.setting.threads.hint\":\"CDN からのファイル取得数。最大 3。\",\"mod.download.setting.downloadInterval\":\"ファイルダウンロード間隔\",\"mod.download.setting.crawlInterval\":\"FANBOX API リクエスト間隔\",\"mod.download.setting.crawlInterval.hint\":\"リクエストは1件ずつ送信されます。頻繁すぎるとエラーやアカウント制限の原因になります。\",\"mod.download.setting.fastMode\":\"高速 API リクエスト (0.3 秒)\",\"mod.download.setting.fastMode.hint\":\"注意：頻繁なリクエストにより制限やフラグが立つ可能性があります。小規模なタスクにのみ使用してください。\",\"mod.naming.name\":\"ファイル名\",\"mod.naming.description\":\"保存パスのテンプレート。「/」でフォルダーを作成できます。\",\"mod.naming.setting.imageTemplate\":\"画像\",\"mod.naming.setting.fileTemplate\":\"その他のファイル\",\"mod.naming.setting.dateFormat\":\"日付の書式\",\"mod.naming.setting.dateFormat.hint\":\"YYYY MM DD hh mm ss\",\"mod.naming.setting.zeroPadding\":\"連番をゼロ埋めする\",\"mod.naming.setting.zeroPaddingLength\":\"桁数\",\"mod.download.post.name\":\"この投稿をダウンロード\",\"mod.download.post.description\":\"投稿ページのボタンと Alt+Q ショートカット。\",\"mod.download.creator.name\":\"クリエイターをダウンロード\",\"mod.download.creator.description\":\"クリエイターの全投稿または新しい投稿のみを取得。選択したカードだけのダウンロードも可能。\",\"mod.download.selection.name\":\"投稿を選択\",\"mod.download.selection.description\":\"投稿カードにチェックボックスを表示。Shift+クリックで範囲選択、Ctrl+クリックで単体選択。\",\"mod.download.tag.name\":\"タグをダウンロード\",\"mod.download.tag.description\":\"クリエイターの特定タグの投稿をダウンロード。\",\"mod.download.supporting.name\":\"支援中のクリエイターをダウンロード\",\"mod.download.supporting.description\":\"支援中のクリエイターのフィードから取得。\",\"mod.download.following.name\":\"フォロー中のクリエイターをダウンロード\",\"mod.download.following.description\":\"フォロー中のクリエイターを順番に取得します。件数が多いため長押しで開始します。\",\"mod.filters.name\":\"フィルター\",\"mod.filters.description\":\"取得する投稿やファイルを絞り込みます。オフの場合はすべて対象です。\",\"mod.filters.setting.type.image\":\"画像\",\"mod.filters.setting.type.music\":\"音楽\",\"mod.filters.setting.type.video\":\"動画\",\"mod.filters.setting.type.compressed\":\"圧縮ファイル\",\"mod.filters.setting.type.ps\":\"Photoshop ファイル\",\"mod.filters.setting.type.other\":\"その他のファイル\",\"mod.filters.setting.free\":\"無料投稿\",\"mod.filters.setting.paid\":\"有償投稿\",\"mod.filters.setting.feeMode\":\"プラン価格\",\"mod.filters.setting.feeMode.option.off\":\"指定なし\",\"mod.filters.setting.feeMode.option.>=\":\"以上\",\"mod.filters.setting.feeMode.option.=\":\"一致\",\"mod.filters.setting.feeMode.option.<=\":\"以下\",\"mod.filters.setting.fee\":\"価格\",\"mod.filters.setting.titleMust\":\"タイトルに含める語句\",\"mod.filters.setting.titleMust.hint\":\"1行に1語入力。空欄の場合はすべて対象。\",\"mod.filters.setting.titleNot\":\"タイトルから除外する語句\",\"mod.filters.setting.nameMust\":\"ファイル名に含める語句\",\"mod.filters.setting.nameNot\":\"ファイル名から除外する語句\",\"mod.content.text.name\":\"投稿の本文を保存\",\"mod.content.text.description\":\"投稿の本文をファイルと一緒にプレーンテキストまたは単独の HTML ページとして保存します。\",\"mod.content.text.setting.format\":\"形式\",\"mod.content.text.setting.format.option.txt\":\"テキスト (.txt)\",\"mod.content.text.setting.format.option.html\":\"Web ページ (.html)\",\"mod.content.links.name\":\"外部リンクを保存\",\"mod.content.links.description\":\"投稿内のリンク（Google Drive、MEGA、埋め込みなど）をテキストファイルに保存します。\",\"mod.content.comments.name\":\"コメントを保存\",\"mod.content.comments.description\":\"投稿のテキストファイルにコメントを保存します。投稿ごとに追加の API リクエストが発生します。\",\"mod.content.cover.name\":\"表紙画像を保存\",\"mod.content.cover.description\":\"閲覧権限のない投稿も含め、投稿の表紙画像を保存します。\",\"mod.history.name\":\"ダウンロード履歴\",\"mod.history.description\":\"保存済みのファイルと投稿を記録し、重複スキップや新しい投稿のみの取得に使います。\",\"mod.history.setting.dedup\":\"重複するファイルをスキップ\",\"mod.history.setting.onlyNew\":\"新しい投稿のみ\",\"mod.history.setting.onlyNew.hint\":\"クリエイターの取得時、すでに保存済みの投稿が見つかった時点で停止します。\",\"mod.resume.name\":\"中断したタスクの再開\",\"mod.resume.description\":\"ページを閉じたり再読み込みしたりして中断したタスクの続行を提案します。\",\"mod.limits.name\":\"1日の上限\",\"mod.limits.description\":\"FANBOX への負荷を抑えるため、1日のダウンロード量が上限に達すると一時停止します。\",\"mod.limits.setting.dailyGiB\":\"1日の上限\",\"mod.fanCard.name\":\"ファンのカード\",\"mod.fanCard.description\":\"支援中のクリエイターの支援者カードを FANBOX の表示どおりに保存します。\",\"mod.fanCard.setting.showName\":\"カードに自分のユーザー名を表示\",\"mod.notify.name\":\"通知\",\"mod.notify.description\":\"タスク完了時のデスクトップ通知と、タブタイトルでの進捗表示。\",\"mod.notify.setting.desktop\":\"タスク完了時にデスクトップ通知を表示\",\"mod.notify.setting.onlyHidden\":\"タブがバックグラウンドにあるときのみ\",\"mod.notify.setting.title\":\"タブタイトルに進捗を表示\",\"mod.scope.setting.dateFrom\":\"公開日（開始）\",\"mod.scope.setting.dateTo\":\"公開日（終了）\",\"mod.look.setting.theme\":\"カラーテーマ\",\"mod.look.setting.theme.option.auto\":\"システムに合わせる\",\"mod.look.setting.theme.option.light\":\"ライト\",\"mod.look.setting.theme.option.dark\":\"ダーク\",\"mod.look.setting.motion\":\"アニメーション\",\"mod.look.setting.motion.option.auto\":\"システムに合わせる\",\"mod.look.setting.motion.option.on\":\"オン\",\"mod.look.setting.motion.option.off\":\"オフ\",\"mod.look.setting.dockSide\":\"ダウンロードボタンの位置\",\"mod.look.setting.dockSide.option.right\":\"右下\",\"mod.look.setting.dockSide.option.left\":\"左下\"}")
	};
	var ko_default = {
		code: "ko",
		name: "한국어",
		ui: JSON.parse("{\"common.close\":\"닫기\",\"common.dismiss\":\"닫기\",\"common.notifications\":\"알림\",\"dock.label\":\"Fanbox 다운로더\",\"dock.title\":\"Fanbox 다운로더 (Alt+X)\",\"panel.context.post\":\"{creator}의 게시물 {id}\",\"panel.context.creator\":\"크리에이터 {creator}\",\"panel.context.tag\":\"{creator}의 태그 “{tag}”\",\"panel.context.home\":\"홈\",\"panel.context.supporting\":\"후원 중인 크리에이터\",\"panel.context.following\":\"팔로우 중인 크리에이터\",\"panel.context.other\":\"이 페이지에는 다운로드할 항목이 없습니다\",\"panel.actions\":\"다운로드\",\"panel.onlyNew\":\"새 게시물만\",\"panel.onlyNewHint\":\"이미 받은 게시물을 만나면 중지\",\"panel.busy\":\"이미 작업이 실행 중입니다. 완료될 때까지 기다리거나 먼저 중지하세요.\",\"panel.nothingHere\":\"다운로드하려면 크리에이터 페이지, 게시물 또는 후원 피드를 여세요.\",\"panel.settings\":\"설정\",\"action.start\":\"시작\",\"action.hold\":\"길게 눌러 시작…\",\"action.post.title\":\"이 게시물\",\"action.post.description\":\"열려 있는 게시물의 파일 (Alt+Q)\",\"action.creator.title\":\"크리에이터의 모든 게시물\",\"action.creator.titleNew\":\"크리에이터의 새 게시물\",\"action.creator.description\":\"열람할 수 있는 {creator}의 모든 게시물\",\"action.tag.title\":\"이 태그의 게시물\",\"action.tag.description\":\"“{tag}” 태그가 달린 게시물\",\"action.supporting.title\":\"후원 피드\",\"action.supporting.description\":\"후원 중인 크리에이터의 새 게시물\",\"action.following.title\":\"팔로우 중인 모든 크리에이터\",\"action.following.description\":\"팔로우 중인 크리에이터를 차례대로 가져옵니다. 시간이 오래 걸립니다.\",\"action.fanCard.title\":\"팬 카드\",\"action.fanCard.description\":\"이 크리에이터의 후원자 카드 저장\",\"action.fanCards.title\":\"모든 팬 카드\",\"action.fanCards.description\":\"후원 중인 모든 크리에이터의 후원자 카드 저장\",\"label.post\":\"게시물 {id}\",\"label.creator\":\"크리에이터 {creator}\",\"label.tag\":\"{creator}: 태그 {tag}\",\"label.supporting\":\"후원 피드\",\"label.following\":\"팔로우 중인 크리에이터\",\"label.selection\":\"{count, plural, other{선택한 게시물 #개}}\",\"select.card\":\"게시물 선택\",\"select.count\":\"{count, plural, other{게시물 #개}}\",\"select.all\":\"전체 선택\",\"select.clear\":\"선택 해제\",\"select.download\":\"다운로드\",\"job.step.crawl\":\"게시물 읽는 중\",\"job.step.download\":\"다운로드 중\",\"job.step.done\":\"완료\",\"job.stat.posts\":\"게시물\",\"job.stat.files\":\"저장됨\",\"job.stat.skipped\":\"건너뜀\",\"job.stat.failed\":\"실패\",\"job.progress\":\"진행률\",\"job.filesOf\":\"{done} / {total}개 파일\",\"job.looking\":\"파일 찾는 중…\",\"job.waitBanner\":\"FANBOX에서 요청 속도 조절을 요구했습니다. {time} 후 다음 요청을 보냅니다.\",\"job.cancel\":\"취소\",\"job.resume\":\"재개\",\"job.stop\":\"중지\",\"job.pause\":\"일시중지\",\"job.close\":\"닫기\",\"job.started\":\"시작됨: {label}\",\"job.rateLimited\":\"FANBOX 요청이 제한되었습니다. {seconds}초 대기합니다.\",\"job.crawlFailed\":\"게시물을 읽을 수 없습니다: {error}\",\"job.crawlDone\":\"{read, plural, other{게시물 #개 읽음}}, {files, plural, other{파일 #개}} 발견, {skipped}개 건너뜀.\",\"job.restricted\":\"{count, plural, other{게시물 #개}}는 상위 플랜 전용이므로 표지만 가져왔습니다.\",\"job.finished\":\"완료: {done}개 저장, {skipped}개 건너뜀, {failed}개 실패.\",\"job.stopped\":\"중지되었습니다.\",\"job.nothing\":\"다운로드할 항목이 없습니다.\",\"job.following\":\"{count, plural, other{팔로우 중인 크리에이터 #명}}.\",\"job.creatorFailed\":\"{creator}을(를) 읽을 수 없습니다: {error}\",\"job.commentsFailed\":\"“{title}”의 댓글을 읽을 수 없습니다.\",\"job.postGone\":\"게시물 {id}이(가) 더 이상 존재하지 않습니다.\",\"job.postForbidden\":\"게시물 {id}에 접근할 수 없습니다.\",\"job.postFailed\":\"게시물 {id}을(를) 읽을 수 없습니다: {error}\",\"job.postQueued\":\"“{title}”: {count, plural, other{파일 #개}}\",\"job.fileFailed\":\"실패: {name} {error}\",\"text.links\":\"링크\",\"text.comments\":\"댓글\",\"text.source\":\"출처\",\"text.restricted\":\"이 게시물은 상위 플랜 전용이므로 본문을 가져올 수 없습니다.\",\"limits.reached\":\"일일 다운로드 한도에 도달했습니다. 내일 이어서 다운로드하거나 설정에서 한도를 높이세요.\",\"resume.title\":\"중단된 다운로드가 있습니다\",\"resume.continue\":\"계속하기\",\"notify.done\":\"FANBOX 다운로드 완료\",\"fanCard.busy\":\"이미 팬 카드를 저장하고 있습니다.\",\"fanCard.working\":\"팬 카드 저장 중…\",\"fanCard.none\":\"후원 중인 크리에이터가 없어 팬 카드가 없습니다.\",\"fanCard.notSupporter\":\"{creator}의 후원자가 아닙니다.\",\"fanCard.failed\":\"{creator}의 팬 카드를 생성할 수 없습니다.\",\"fanCard.done\":\"{count, plural, other{팬 카드 #개 저장됨}}\",\"fanCard.failedCount\":\"{count}개 실패\",\"fanCard.listFailed\":\"후원 중인 크리에이터 목록을 가져올 수 없습니다.\",\"settings.title\":\"설정\",\"settings.description\":\"변경 사항은 즉시 적용되며 모든 fanbox.cc 페이지에 공유됩니다.\",\"settings.search\":\"설정 검색\",\"settings.noResults\":\"“{query}”에 대한 검색 결과가 없습니다.\",\"settings.listPlaceholder\":\"한 줄에 하나씩 입력\",\"settings.advancedBadge\":\"고급\",\"settings.tab.general\":\"일반\",\"settings.tab.download\":\"다운로드\",\"settings.tab.content\":\"콘텐츠\",\"settings.tab.naming\":\"파일명\",\"settings.tab.filters\":\"필터\",\"settings.tab.history\":\"기록\",\"settings.tab.interface\":\"인터페이스\",\"settings.tab.modules\":\"모듈\",\"settings.tab.about\":\"정보\",\"modules.group.core\":\"핵심\",\"modules.group.download\":\"다운로드\",\"modules.group.content\":\"콘텐츠\",\"modules.group.tools\":\"도구\",\"modules.group.interface\":\"인터페이스\",\"modules.always\":\"항상 켜짐\",\"modules.requires\":\"필요: {list}\",\"naming.tokens\":\"토큰\",\"naming.tokensHint\":\"토큰을 클릭해 복사하세요.\",\"naming.preview\":\"미리보기\",\"naming.copied\":\"{token} 복사됨\",\"naming.sampleTitle\":\"여름 일러스트\",\"naming.sampleUser\":\"작가\",\"naming.token.user\":\"크리에이터 이름\",\"naming.token.creator_id\":\"크리에이터 ID (하위 도메인)\",\"naming.token.user_id\":\"크리에이터 사용자 ID\",\"naming.token.postid\":\"게시물 ID\",\"naming.token.title\":\"게시물 제목\",\"naming.token.date\":\"게시일\",\"naming.token.task_date\":\"다운로드 날짜\",\"naming.token.index\":\"게시물 내 파일 순번\",\"naming.token.name\":\"원본 파일 이름\",\"naming.token.ext\":\"확장자\",\"naming.token.tags\":\"게시물 태그\",\"naming.token.fee\":\"플랜 가격\",\"naming.token.PVA\":\"이미지, 동영상, 오디오 개수\",\"history.data\":\"저장된 데이터\",\"history.stats\":\"파일 {files}개와 게시물 {posts}개 기록됨, 게시물 {cache}개 캐시됨.\",\"history.export\":\"내보내기\",\"history.import\":\"가져오기\",\"history.imported\":\"{count, plural, other{항목 #개 추가됨}}\",\"history.importFailed\":\"올바른 다운로드 기록 파일이 아닙니다.\",\"history.clear\":\"비우기\",\"history.clearConfirm\":\"다운로드한 파일과 게시물 기록을 모두 지우시겠습니까?\",\"history.cleared\":\"기록을 비웠습니다.\",\"history.clearCache\":\"게시물 캐시 비우기\",\"about.extension\":\"확장 프로그램\",\"about.userscript\":\"유저스크립트\",\"about.text\":\"pixiv FANBOX의 게시물, 파일, 팬 카드를 간격을 두고 한 번에 하나씩 API 요청하여 부담 없이 다운로드합니다.\",\"about.credits\":\"xuejianxianzun의 원본 프로젝트 기반:\",\"about.exportSettings\":\"설정 내보내기\",\"about.importSettings\":\"설정 가져오기\",\"about.imported\":\"설정을 가져왔습니다.\",\"about.importFailed\":\"올바른 설정 내보내기 파일이 아닙니다.\",\"about.reset\":\"설정 초기화\",\"about.resetConfirm\":\"모든 설정을 기본값으로 초기화하시겠습니까?\",\"about.resetDone\":\"설정이 초기화되었습니다.\",\"unit.s\":\"초\",\"unit.GiB\":\"GiB\",\"unit.JPY\":\"JPY\",\"mod.core.name\":\"일반\",\"mod.core.description\":\"언어, 테마 및 다운로드 버튼 위치.\",\"mod.core.setting.lang\":\"언어\",\"mod.core.setting.lang.option.auto\":\"자동 (브라우저 언어)\",\"mod.core.setting.showAdvanced\":\"고급 설정 표시\",\"mod.download.name\":\"다운로드\",\"mod.download.description\":\"파일 저장 방식과 FANBOX 데이터 요청 속도.\",\"mod.download.setting.imageSize\":\"이미지 크기\",\"mod.download.setting.imageSize.option.original\":\"원본\",\"mod.download.setting.imageSize.option.thumbnail\":\"썸네일 (1200 px)\",\"mod.download.setting.zipPerPost\":\"게시물당 하나의 ZIP으로 묶기\",\"mod.download.setting.zipPerPost.hint\":\"자동 모드는 폴더를 만들 수 없는 다운로드 방식에서만 게시물을 ZIP으로 묶습니다.\",\"mod.download.setting.zipPerPost.option.auto\":\"자동\",\"mod.download.setting.zipPerPost.option.always\":\"항상\",\"mod.download.setting.zipPerPost.option.never\":\"사용 안 함\",\"mod.download.setting.conflict\":\"파일이 이미 있을 때\",\"mod.download.setting.conflict.option.uniquify\":\"모두 유지 (번호 추가)\",\"mod.download.setting.conflict.option.overwrite\":\"덮어쓰기\",\"mod.download.setting.threads\":\"동시 파일 다운로드 수\",\"mod.download.setting.threads.hint\":\"CDN에서 파일을 받으며 최대 3개까지 가능합니다.\",\"mod.download.setting.downloadInterval\":\"파일 다운로드 간격\",\"mod.download.setting.crawlInterval\":\"FANBOX API 요청 간격\",\"mod.download.setting.crawlInterval.hint\":\"요청은 한 번에 하나씩 전송됩니다. 요청이 너무 많으면 오류가 발생하거나 계정이 제한될 수 있습니다.\",\"mod.download.setting.fastMode\":\"빠른 API 요청 (0.3초)\",\"mod.download.setting.fastMode.hint\":\"주의: 잦은 요청으로 계정이 속도 제한되거나 제재 대상이 될 수 있습니다. 소규모 작업에만 사용하세요.\",\"mod.naming.name\":\"파일 이름\",\"mod.naming.description\":\"저장 경로 템플릿. “/”로 폴더를 만듭니다.\",\"mod.naming.setting.imageTemplate\":\"이미지\",\"mod.naming.setting.fileTemplate\":\"기타 파일\",\"mod.naming.setting.dateFormat\":\"날짜 형식\",\"mod.naming.setting.dateFormat.hint\":\"YYYY MM DD hh mm ss\",\"mod.naming.setting.zeroPadding\":\"번호 앞 0 채우기\",\"mod.naming.setting.zeroPaddingLength\":\"자릿수\",\"mod.download.post.name\":\"이 게시물 다운로드\",\"mod.download.post.description\":\"게시물 페이지의 버튼 및 Alt+Q 단축키.\",\"mod.download.creator.name\":\"크리에이터 다운로드\",\"mod.download.creator.description\":\"크리에이터의 모든 게시물 또는 새 게시물만 다운로드합니다. 선택한 카드만 따로 받을 수도 있습니다.\",\"mod.download.selection.name\":\"게시물 선택\",\"mod.download.selection.description\":\"게시물 카드에 체크박스를 표시합니다. Shift+클릭으로 범위 선택, Ctrl+클릭으로 개별 선택.\",\"mod.download.tag.name\":\"태그 다운로드\",\"mod.download.tag.description\":\"크리에이터의 특정 태그가 달린 게시물.\",\"mod.download.supporting.name\":\"후원 중인 크리에이터 다운로드\",\"mod.download.supporting.description\":\"후원 중인 크리에이터의 피드.\",\"mod.download.following.name\":\"팔로우 중인 크리에이터 다운로드\",\"mod.download.following.description\":\"팔로우 중인 크리에이터를 차례대로 다운로드합니다. 작업량이 많아 버튼을 길게 눌러 시작합니다.\",\"mod.filters.name\":\"필터\",\"mod.filters.description\":\"가져올 게시물과 파일을 선택합니다. 끄면 모두 다운로드합니다.\",\"mod.filters.setting.type.image\":\"이미지\",\"mod.filters.setting.type.music\":\"음악\",\"mod.filters.setting.type.video\":\"동영상\",\"mod.filters.setting.type.compressed\":\"압축 파일\",\"mod.filters.setting.type.ps\":\"Photoshop 파일\",\"mod.filters.setting.type.other\":\"기타 파일\",\"mod.filters.setting.free\":\"무료 게시물\",\"mod.filters.setting.paid\":\"유료 게시물\",\"mod.filters.setting.feeMode\":\"플랜 가격\",\"mod.filters.setting.feeMode.option.off\":\"제한 없음\",\"mod.filters.setting.feeMode.option.>=\":\"이상\",\"mod.filters.setting.feeMode.option.=\":\"일치\",\"mod.filters.setting.feeMode.option.<=\":\"이하\",\"mod.filters.setting.fee\":\"가격\",\"mod.filters.setting.titleMust\":\"제목에 다음 중 하나 포함\",\"mod.filters.setting.titleMust.hint\":\"한 줄에 한 단어. 비워 두면 모든 제목 허용.\",\"mod.filters.setting.titleNot\":\"제목에 다음 항목 제외\",\"mod.filters.setting.nameMust\":\"파일 이름에 다음 중 하나 포함\",\"mod.filters.setting.nameNot\":\"파일 이름에 다음 항목 제외\",\"mod.content.text.name\":\"게시물 텍스트 저장\",\"mod.content.text.description\":\"게시물 본문을 파일 옆에 일반 텍스트 또는 단독 HTML 페이지로 저장합니다.\",\"mod.content.text.setting.format\":\"형식\",\"mod.content.text.setting.format.option.txt\":\"텍스트 (.txt)\",\"mod.content.text.setting.format.option.html\":\"웹 페이지 (.html)\",\"mod.content.links.name\":\"외부 링크 저장\",\"mod.content.links.description\":\"게시물의 링크(Google Drive, MEGA, 임베드)를 텍스트 파일에 저장합니다.\",\"mod.content.comments.name\":\"댓글 저장\",\"mod.content.comments.description\":\"댓글을 게시물 텍스트 파일에 함께 저장합니다. 게시물마다 추가 API 요청이 발생합니다.\",\"mod.content.cover.name\":\"표지 이미지 저장\",\"mod.content.cover.description\":\"열람할 수 없는 게시물을 포함해 게시물의 표지 이미지를 저장합니다.\",\"mod.history.name\":\"다운로드 기록\",\"mod.history.description\":\"저장된 파일과 게시물을 기억해 중복을 건너뛰거나 새 게시물만 가져옵니다.\",\"mod.history.setting.dedup\":\"이미 다운로드한 파일 건너뛰기\",\"mod.history.setting.onlyNew\":\"새 게시물만\",\"mod.history.setting.onlyNew.hint\":\"크리에이터를 읽을 때 이미 받은 첫 게시물을 만나면 중지합니다.\",\"mod.resume.name\":\"중단된 작업 이어하기\",\"mod.resume.description\":\"페이지가 닫히거나 새로고침되어 중단된 작업을 이어서 진행할 수 있도록 안내합니다.\",\"mod.limits.name\":\"일일 한도\",\"mod.limits.description\":\"FANBOX에 부담을 주지 않도록 하루 다운로드량이 한도에 도달하면 일시중지합니다.\",\"mod.limits.setting.dailyGiB\":\"하루 한도\",\"mod.fanCard.name\":\"팬 카드\",\"mod.fanCard.description\":\"후원 중인 크리에이터의 후원자 카드를 FANBOX에 표시되는 모습 그대로 저장합니다.\",\"mod.fanCard.setting.showName\":\"카드에 내 이름 표시\",\"mod.notify.name\":\"알림\",\"mod.notify.description\":\"작업 완료 시 데스크톱 알림을 표시하고 탭 제목에 진행률을 표시합니다.\",\"mod.notify.setting.desktop\":\"작업 완료 시 데스크톱 알림\",\"mod.notify.setting.onlyHidden\":\"탭이 백그라운드에 있을 때만\",\"mod.notify.setting.title\":\"탭 제목에 진행률 표시\",\"mod.scope.setting.dateFrom\":\"게시 시작일\",\"mod.scope.setting.dateTo\":\"게시 종료일\",\"mod.look.setting.theme\":\"테마\",\"mod.look.setting.theme.option.auto\":\"시스템 설정 따름\",\"mod.look.setting.theme.option.light\":\"라이트\",\"mod.look.setting.theme.option.dark\":\"다크\",\"mod.look.setting.motion\":\"애니메이션\",\"mod.look.setting.motion.option.auto\":\"시스템 설정 따름\",\"mod.look.setting.motion.option.on\":\"켜기\",\"mod.look.setting.motion.option.off\":\"끄기\",\"mod.look.setting.dockSide\":\"다운로드 버튼 위치\",\"mod.look.setting.dockSide.option.right\":\"오른쪽 아래\",\"mod.look.setting.dockSide.option.left\":\"왼쪽 아래\"}")
	};
	var ru_default = {
		code: "ru",
		name: "Русский",
		ui: JSON.parse("{\"common.close\":\"Закрыть\",\"common.dismiss\":\"Скрыть\",\"common.notifications\":\"Уведомления\",\"dock.label\":\"BetterFanbox\",\"dock.title\":\"BetterFanbox (Alt+X). Перетащите, чтобы сдвинуть\",\"panel.context.post\":\"Пост {id} автора {creator}\",\"panel.context.creator\":\"Автор {creator}\",\"panel.context.tag\":\"Тег «{tag}» автора {creator}\",\"panel.context.home\":\"Главная\",\"panel.context.supporting\":\"Поддерживаемые авторы\",\"panel.context.following\":\"Отслеживаемые авторы\",\"panel.context.other\":\"На этой странице нечего скачать\",\"panel.actions\":\"Скачать\",\"panel.onlyNew\":\"Только новые посты\",\"panel.onlyNewHint\":\"Остановиться на первом посте, который уже есть\",\"panel.busy\":\"Уже идёт задача. Дождитесь её или остановите.\",\"panel.nothingHere\":\"Откройте автора, пост или ленту поддержки, чтобы скачать.\",\"panel.settings\":\"Настройки\",\"action.start\":\"Начать\",\"action.download\":\"Скачать\",\"action.asZip\":\"Скачать одним архивом\",\"action.asFiles\":\"Скачать файлами в папки\",\"action.collect\":\"Только собрать список постов, а как сохранить — выбрать потом\",\"action.hold\":\"Удерживайте…\",\"action.post.title\":\"Этот пост\",\"action.post.description\":\"Файлы открытого поста (Alt+Q)\",\"action.creator.title\":\"Все посты автора\",\"action.creator.titleNew\":\"Новые посты автора\",\"action.creator.description\":\"Все посты {creator}, которые вам доступны\",\"action.tag.title\":\"Посты с этим тегом\",\"action.tag.description\":\"Посты с тегом «{tag}»\",\"action.supporting.title\":\"Лента поддержки\",\"action.supporting.description\":\"Новые посты авторов, которых вы поддерживаете\",\"action.following.title\":\"Все отслеживаемые авторы\",\"action.following.description\":\"Все авторы, на которых вы подписаны, по очереди. Это долго.\",\"action.fanCard.title\":\"Карточка фаната\",\"action.fanCard.description\":\"Сохранить вашу карточку поддержки этого автора\",\"action.fanCards.title\":\"Все карточки фаната\",\"action.fanCards.description\":\"Карточки всех авторов, которых вы поддерживаете\",\"label.post\":\"Пост {id}\",\"label.creator\":\"Автор {creator}\",\"label.tag\":\"{creator}: тег {tag}\",\"label.supporting\":\"Лента поддержки\",\"label.following\":\"Отслеживаемые авторы\",\"label.selection\":\"{count, plural, one{# выбранный пост} few{# выбранных поста} many{# выбранных постов} other{# выбранного поста}}\",\"label.retry\":\"{label}: неудачные файлы ещё раз\",\"select.card\":\"Выбрать пост\",\"select.count\":\"{count, plural, one{# пост} few{# поста} many{# постов} other{# поста}}\",\"select.all\":\"Все\",\"select.clear\":\"Сбросить\",\"select.download\":\"Скачать\",\"job.step.crawl\":\"Чтение постов\",\"job.step.download\":\"Скачивание\",\"job.step.done\":\"Готово\",\"job.stat.posts\":\"Посты\",\"job.stat.files\":\"Сохранено\",\"job.stat.skipped\":\"Пропущено\",\"job.stat.failed\":\"Ошибки\",\"job.progress\":\"Прогресс\",\"job.filesOf\":\"{done} из {total} файлов\",\"job.looking\":\"Ищу файлы…\",\"job.waitBanner\":\"Fanbox просит притормозить. Следующий запрос через {time}.\",\"job.cancel\":\"Отмена\",\"job.saveZip\":\"Одним архивом\",\"job.saveFiles\":\"Файлами в папки\",\"job.resume\":\"Продолжить\",\"job.stop\":\"Стоп\",\"job.pause\":\"Пауза\",\"job.close\":\"Закрыть\",\"job.retryFailed\":\"Повторить неудачные ({count})\",\"job.saveFailedList\":\"Сохранить список неудачных файлов\",\"job.started\":\"Начато: {label}\",\"job.rateLimited\":\"Fanbox ограничивает запросы, жду {seconds} с.\",\"job.crawlFailed\":\"Не удалось прочитать посты: {error}\",\"job.crawlDone\":\"{read, plural, one{Прочитан # пост} few{Прочитано # поста} many{Прочитано # постов} other{Прочитано # поста}}, {files, plural, one{найден # файл} few{найдено # файла} many{найдено # файлов} other{найдено # файла}}, пропущено {skipped}.\",\"job.restricted\":\"{count, plural, one{# пост доступен} few{# поста доступны} many{# постов доступны} other{# поста доступны}} только на старшем плане; взяты только обложки.\",\"job.finished\":\"Готово: сохранено {done}, пропущено {skipped}, ошибок {failed}.\",\"job.stopped\":\"Остановлено.\",\"job.nothing\":\"Скачивать нечего.\",\"job.following\":\"{count, plural, one{# отслеживаемый автор} few{# отслеживаемых автора} many{# отслеживаемых авторов} other{# отслеживаемого автора}}.\",\"job.creatorFailed\":\"Не удалось прочитать {creator}: {error}\",\"job.commentsFailed\":\"Не удалось прочитать комментарии к «{title}».\",\"job.postGone\":\"Поста {id} больше нет.\",\"job.postForbidden\":\"Пост {id} вам недоступен.\",\"job.postFailed\":\"Не удалось прочитать пост {id}: {error}\",\"job.postQueued\":\"«{title}»: {count, plural, one{# файл} few{# файла} many{# файлов} other{# файла}}\",\"job.fileFailed\":\"Ошибка: {name} {error}\",\"job.postListed\":\"«{title}»: {count, plural, one{# файл} few{# файла} many{# файлов} other{# файла}} в списке\",\"job.packing\":\"Дописываю архив…\",\"job.archiveStream\":\"Архив пишется в выбранный файл.\",\"job.archiveParts\":\"Архив «{name}» собирается в памяти и сохраняется частями.\",\"job.archiveSaved\":\"Сохранено: {name}\",\"job.archiveFailed\":\"Не удалось сохранить архив: {error}\",\"job.archiveCancelled\":\"Файл для архива не выбран.\",\"text.links\":\"Ссылки\",\"text.comments\":\"Комментарии\",\"text.source\":\"Источник\",\"text.restricted\":\"Пост для старшего плана, его текст недоступен.\",\"limits.reached\":\"Дневной лимит скачивания исчерпан. Скачивание продолжится завтра, или поднимите лимит в настройках.\",\"limits.history\":\"За последние 30 дней: {total}\",\"limits.noHistory\":\"За последние 30 дней ничего не скачано.\",\"resume.title\":\"Скачивание было прервано\",\"resume.continue\":\"Продолжить\",\"notify.done\":\"Скачивание с Fanbox завершено\",\"fanCard.busy\":\"Карточки уже сохраняются.\",\"fanCard.working\":\"Сохраняю карточки фаната…\",\"fanCard.none\":\"Вы никого не поддерживаете, карточек нет.\",\"fanCard.notSupporter\":\"Вы не поддерживаете {creator}.\",\"fanCard.failed\":\"Не удалось сделать карточку {creator}.\",\"fanCard.done\":\"{count, plural, one{Сохранена # карточка} few{Сохранено # карточки} many{Сохранено # карточек} other{Сохранено # карточки}}\",\"fanCard.failedCount\":\"ошибок: {count}\",\"fanCard.listFailed\":\"Не удалось получить список поддерживаемых авторов.\",\"settings.title\":\"Настройки\",\"settings.description\":\"Изменения применяются сразу и общие для всех страниц fanbox.cc.\",\"settings.search\":\"Поиск по настройкам\",\"settings.noResults\":\"По запросу «{query}» ничего не найдено.\",\"settings.listPlaceholder\":\"По одному на строку\",\"settings.advancedBadge\":\"Расширенная\",\"settings.tab.general\":\"Общие\",\"settings.tab.download\":\"Скачивание\",\"settings.tab.content\":\"Содержимое\",\"settings.tab.naming\":\"Имена\",\"settings.tab.filters\":\"Фильтры\",\"settings.tab.history\":\"История\",\"settings.tab.interface\":\"Интерфейс\",\"settings.tab.modules\":\"Модули\",\"settings.tab.about\":\"О программе\",\"modules.group.core\":\"Основа\",\"modules.group.download\":\"Скачивание\",\"modules.group.content\":\"Содержимое\",\"modules.group.tools\":\"Инструменты\",\"modules.group.interface\":\"Интерфейс\",\"modules.always\":\"Всегда включён\",\"modules.requires\":\"Нужен: {list}\",\"naming.tokens\":\"Метки\",\"naming.tokensHint\":\"Нажмите на метку, и она встанет туда, где курсор, в шаблоне, который вы трогали последним; Ctrl+клик копирует. В шаблоне блоки можно перетаскивать, текст меняется двойным кликом, новый текст просто печатайте. «/» начинает новую папку.\",\"template.separator\":\"разделитель папок\",\"template.separatorChip\":\"/ папка\",\"template.separatorHint\":\"Начинает новую папку\",\"template.remove\":\"Убрать\",\"template.addText\":\"текст…\",\"template.asText\":\"Править текстом\",\"template.asBlocks\":\"Править блоками\",\"naming.preview\":\"Пример\",\"naming.copied\":\"Скопировано: {token}\",\"naming.sampleTitle\":\"Летняя иллюстрация\",\"naming.sampleUser\":\"Художник\",\"naming.token.user\":\"Имя автора\",\"naming.token.creator_id\":\"ID автора (поддомен)\",\"naming.token.user_id\":\"Пользовательский ID автора\",\"naming.token.postid\":\"ID поста\",\"naming.token.title\":\"Название поста\",\"naming.token.date\":\"Дата публикации\",\"naming.token.task_date\":\"Дата скачивания\",\"naming.token.index\":\"Номер файла в посте\",\"naming.token.name\":\"Исходное имя файла\",\"naming.token.ext\":\"Расширение\",\"naming.token.tags\":\"Теги поста\",\"naming.token.fee\":\"Цена плана\",\"naming.token.PVA\":\"Число картинок, видео и аудио\",\"history.data\":\"Сохранённые данные\",\"history.stats\":\"Запомнено файлов: {files}, постов: {posts}; в кэше постов: {cache}.\",\"history.export\":\"Экспорт\",\"history.import\":\"Импорт\",\"history.imported\":\"{count, plural, one{Добавлена # запись} few{Добавлено # записи} many{Добавлено # записей} other{Добавлено # записи}}\",\"history.importFailed\":\"Это не файл истории скачиваний.\",\"history.clear\":\"Очистить\",\"history.clearConfirm\":\"Забыть все скачанные файлы и посты?\",\"history.cleared\":\"История очищена.\",\"history.clearCache\":\"Очистить кэш постов\",\"about.extension\":\"Расширение\",\"about.userscript\":\"Userscript\",\"about.text\":\"Скачивает посты, файлы и карточки фаната с pixiv FANBOX бережно: по одному запросу к API, с паузами.\",\"about.credits\":\"Основано на оригинале xuejianxianzun:\",\"about.exportSettings\":\"Экспорт настроек\",\"about.importSettings\":\"Импорт настроек\",\"about.imported\":\"Настройки импортированы.\",\"about.importFailed\":\"Это не файл с настройками.\",\"about.reset\":\"Сбросить настройки\",\"about.resetConfirm\":\"Вернуть все настройки по умолчанию?\",\"about.resetDone\":\"Настройки сброшены.\",\"unit.s\":\"с\",\"unit.GiB\":\"ГиБ\",\"unit.MB\":\"МБ\",\"unit.JPY\":\"иен\",\"mod.core.name\":\"Общие\",\"mod.core.description\":\"Язык и расширенные настройки. Вид панели — во вкладке «Интерфейс».\",\"mod.core.setting.lang\":\"Язык\",\"mod.core.setting.lang.option.auto\":\"Авто (язык браузера)\",\"mod.core.setting.showAdvanced\":\"Показывать расширенные настройки\",\"mod.download.name\":\"Скачивание\",\"mod.download.description\":\"Как сохраняются файлы и как часто идут запросы к Fanbox.\",\"mod.download.setting.mode\":\"Сохранять\",\"mod.download.setting.mode.hint\":\"В панели есть кнопки для другого способа и для того, чтобы сначала только собрать список постов.\",\"mod.download.setting.mode.option.zip\":\"Одним архивом на задачу\",\"mod.download.setting.mode.option.files\":\"Файлами в папки\",\"mod.download.setting.archiveStream\":\"Спрашивать, куда сохранить архив\",\"mod.download.setting.archiveStream.hint\":\"Chrome и Edge пишут архив прямо на диск по ходу скачивания: любой размер, мало памяти. В других браузерах архив сохраняется частями.\",\"mod.download.setting.archivePartMB\":\"Размер части архива\",\"mod.download.setting.archivePartMB.hint\":\"Когда архив собирается в памяти, он сохраняется частями такого размера.\",\"mod.download.setting.imageSize\":\"Размер картинок\",\"mod.download.setting.imageSize.option.original\":\"Оригинал\",\"mod.download.setting.imageSize.option.thumbnail\":\"Уменьшенные (1200 px)\",\"mod.download.setting.zipPerPost\":\"Один ZIP на пост\",\"mod.download.setting.zipPerPost.hint\":\"Для режима «файлами в папки». «Авто» упаковывает посты в ZIP, только если способ скачивания не умеет создавать папки.\",\"mod.download.setting.zipPerPost.option.auto\":\"Авто\",\"mod.download.setting.zipPerPost.option.always\":\"Всегда\",\"mod.download.setting.zipPerPost.option.never\":\"Никогда\",\"mod.download.setting.conflict\":\"Если файл уже есть\",\"mod.download.setting.conflict.option.uniquify\":\"Оставить оба (добавить номер)\",\"mod.download.setting.conflict.option.overwrite\":\"Перезаписать\",\"mod.download.setting.conflict.option.prompt\":\"Спрашивать каждый раз\",\"mod.download.setting.threads\":\"Файлов одновременно\",\"mod.download.setting.threads.hint\":\"Файлы идут с CDN; не больше 3.\",\"mod.download.setting.downloadInterval\":\"Пауза между файлами\",\"mod.download.setting.crawlInterval\":\"Пауза между запросами к API Fanbox\",\"mod.download.setting.crawlInterval.hint\":\"Запросы идут по одному. На слишком частые Fanbox отвечает ошибками и может ограничить аккаунт.\",\"mod.download.setting.fastMode\":\"Ускоренные запросы к API (0,3 с)\",\"mod.download.setting.fastMode.hint\":\"Риск: частые запросы могут привести к ограничению или пометке аккаунта. Только для небольших задач.\",\"mod.naming.name\":\"Имена файлов\",\"mod.naming.description\":\"Шаблоны путей. «/» создаёт папки.\",\"mod.naming.setting.imageTemplate\":\"Картинки\",\"mod.naming.setting.fileTemplate\":\"Прочие файлы\",\"mod.naming.setting.dateFormat\":\"Формат даты\",\"mod.naming.setting.dateFormat.hint\":\"YYYY MM DD hh mm ss\",\"mod.naming.setting.zeroPadding\":\"Дополнять номера нулями\",\"mod.naming.setting.zeroPaddingLength\":\"Цифр\",\"mod.naming.setting.saved\":\"Сохранённые шаблоны\",\"mod.download.post.name\":\"Скачать этот пост\",\"mod.download.post.description\":\"Кнопка на странице поста и сочетание Alt+Q.\",\"mod.download.creator.name\":\"Скачать автора\",\"mod.download.creator.description\":\"Все посты автора или только новые. Выбранные карточки можно скачать отдельно.\",\"mod.download.selection.name\":\"Выбор постов\",\"mod.download.selection.description\":\"Галочки на карточках постов. Shift+клик выбирает диапазон, Ctrl+клик одну карточку.\",\"mod.download.tag.name\":\"Скачать тег\",\"mod.download.tag.description\":\"Посты автора с одним тегом.\",\"mod.download.supporting.name\":\"Скачать поддерживаемых авторов\",\"mod.download.supporting.description\":\"Лента авторов, которых вы поддерживаете.\",\"mod.download.following.name\":\"Скачать отслеживаемых авторов\",\"mod.download.following.description\":\"Все авторы, на которых вы подписаны, по очереди. Задача большая: чтобы начать, удерживайте кнопку.\",\"mod.filters.name\":\"Фильтры\",\"mod.filters.description\":\"Какие посты и файлы брать. Выключено: всё.\",\"mod.filters.setting.type.image\":\"Картинки\",\"mod.filters.setting.type.music\":\"Музыка\",\"mod.filters.setting.type.video\":\"Видео\",\"mod.filters.setting.type.compressed\":\"Архивы\",\"mod.filters.setting.type.ps\":\"Файлы Photoshop\",\"mod.filters.setting.type.other\":\"Прочие файлы\",\"mod.filters.setting.free\":\"Бесплатные посты\",\"mod.filters.setting.paid\":\"Платные посты\",\"mod.filters.setting.feeMode\":\"Цена плана\",\"mod.filters.setting.feeMode.option.off\":\"Любая\",\"mod.filters.setting.feeMode.option.>=\":\"Не меньше\",\"mod.filters.setting.feeMode.option.=\":\"Ровно\",\"mod.filters.setting.feeMode.option.<=\":\"Не больше\",\"mod.filters.setting.fee\":\"Цена\",\"mod.filters.setting.titleMust\":\"Название содержит одно из\",\"mod.filters.setting.titleMust.hint\":\"По одному слову на строку. Пусто: любое название.\",\"mod.filters.setting.titleNot\":\"Название не содержит\",\"mod.filters.setting.nameMust\":\"Имя файла содержит одно из\",\"mod.filters.setting.nameNot\":\"Имя файла не содержит\",\"mod.content.text.name\":\"Сохранять текст поста\",\"mod.content.text.description\":\"Текст поста рядом с файлами: обычным текстом или отдельной HTML-страницей.\",\"mod.content.text.setting.format\":\"Формат\",\"mod.content.text.setting.format.option.txt\":\"Текст (.txt)\",\"mod.content.text.setting.format.option.html\":\"Веб-страница (.html)\",\"mod.content.links.name\":\"Сохранять внешние ссылки\",\"mod.content.links.description\":\"Ссылки из поста (Google Drive, MEGA, встраивания) в текстовый файл.\",\"mod.content.comments.name\":\"Сохранять комментарии\",\"mod.content.comments.description\":\"Комментарии попадают в текстовый файл поста. Это лишние запросы к API на каждый пост.\",\"mod.content.cover.name\":\"Сохранять обложку\",\"mod.content.cover.description\":\"Обложка поста, в том числе у постов, которые вам недоступны.\",\"mod.history.name\":\"История скачиваний\",\"mod.history.description\":\"Запоминает сохранённые файлы и посты, чтобы пропускать их и брать только новые посты.\",\"mod.history.setting.dedup\":\"Пропускать уже скачанные файлы\",\"mod.history.setting.onlyNew\":\"Только новые посты\",\"mod.history.setting.onlyNew.hint\":\"Чтение автора останавливается на первом посте, который у вас уже есть.\",\"mod.resume.name\":\"Продолжение прерванных задач\",\"mod.resume.description\":\"Предлагает продолжить задачу или снова открыть собранный список постов, если страницу закрыли или перезагрузили.\",\"mod.limits.name\":\"Дневной лимит\",\"mod.limits.description\":\"Ставит скачивание на паузу после этого объёма за день, чтобы не нагружать Fanbox.\",\"mod.limits.setting.dailyGiB\":\"Лимит в день\",\"mod.fanCard.name\":\"Карточки фаната\",\"mod.fanCard.description\":\"Сохраняет карточку поддержки авторов, которых вы поддерживаете, как её рисует Fanbox.\",\"mod.fanCard.setting.showName\":\"Показывать моё имя на карточке\",\"mod.notify.name\":\"Уведомления\",\"mod.notify.description\":\"Уведомление на рабочем столе по окончании задачи и прогресс в заголовке вкладки.\",\"mod.notify.setting.desktop\":\"Уведомление, когда задача закончилась\",\"mod.notify.setting.onlyHidden\":\"Только если вкладка в фоне\",\"mod.notify.setting.title\":\"Прогресс в заголовке вкладки\",\"unit.px\":\"px\",\"unit.%\":\"%\",\"theme.pickPicture\":\"Картинка из файла…\",\"theme.pictureFailed\":\"Не удалось прочитать картинку\",\"theme.exportStylus\":\"Экспорт для Stylus\",\"theme.copyCss\":\"Скопировать CSS\",\"theme.copied\":\"CSS темы скопирован\",\"theme.copyFailed\":\"Не удалось скопировать в буфер обмена\",\"theme.exported\":\"Файл .user.css сохранён\",\"theme.exportFailed\":\"Не удалось сохранить файл\",\"theme.stylusHint\":\"Stylus установит экспортированный .user.css, если открыть файл в браузере (разрешите Stylus доступ к файлам), или вставьте скопированный CSS в новый стиль. Это снимок: Fanbox меняет имена классов при обновлениях, тогда экспортируйте заново.\",\"mod.site.theme.name\":\"Тема сайта\",\"mod.site.theme.description\":\"Перекрашивает Fanbox: тёмные и светлые палитры, цвет акцента, подложки, свой CSS. Экспорт в Stylus.\",\"mod.site.theme.setting.preset\":\"Палитра\",\"mod.site.theme.setting.preset.option.dark\":\"Тёмная\",\"mod.site.theme.setting.preset.option.midnight\":\"Полночь (чёрная для OLED)\",\"mod.site.theme.setting.preset.option.dim\":\"Приглушённая синяя\",\"mod.site.theme.setting.preset.option.nord\":\"Nord\",\"mod.site.theme.setting.preset.option.dusk\":\"Сумерки (фиолетовая)\",\"mod.site.theme.setting.preset.option.forest\":\"Лес\",\"mod.site.theme.setting.preset.option.rose\":\"Розовая\",\"mod.site.theme.setting.preset.option.coffee\":\"Кофе\",\"mod.site.theme.setting.preset.option.sepia\":\"Сепия (светлая)\",\"mod.site.theme.setting.preset.option.paper\":\"Мягкая светлая\",\"mod.site.theme.setting.preset.option.custom\":\"Свои цвета\",\"mod.site.theme.setting.when\":\"Когда\",\"mod.site.theme.setting.when.option.always\":\"Всегда\",\"mod.site.theme.setting.when.option.system\":\"Когда в системе тёмная тема\",\"mod.site.theme.setting.customBg\":\"Фон страницы\",\"mod.site.theme.setting.customSurface\":\"Карточки\",\"mod.site.theme.setting.customText\":\"Текст\",\"mod.site.theme.setting.accent\":\"Цвет акцента\",\"mod.site.theme.setting.accent.hint\":\"Заменяет синий цвет Fanbox на кнопках и ссылках.\",\"mod.site.theme.setting.accent.option.palette\":\"Из палитры\",\"mod.site.theme.setting.accent.option.keep\":\"Оставить синий Fanbox\",\"mod.site.theme.setting.accent.option.blue\":\"Синий\",\"mod.site.theme.setting.accent.option.cyan\":\"Бирюзовый\",\"mod.site.theme.setting.accent.option.green\":\"Зелёный\",\"mod.site.theme.setting.accent.option.yellow\":\"Жёлтый\",\"mod.site.theme.setting.accent.option.orange\":\"Оранжевый\",\"mod.site.theme.setting.accent.option.red\":\"Красный\",\"mod.site.theme.setting.accent.option.pink\":\"Розовый\",\"mod.site.theme.setting.accent.option.violet\":\"Фиолетовый\",\"mod.site.theme.setting.accent.option.custom\":\"Свой\",\"mod.site.theme.setting.accentColor\":\"Свой цвет акцента\",\"mod.site.theme.setting.backdrop\":\"Подложка\",\"mod.site.theme.setting.backdrop.option.none\":\"Нет\",\"mod.site.theme.setting.backdrop.option.aurora\":\"Сияние\",\"mod.site.theme.setting.backdrop.option.nebula\":\"Туманность\",\"mod.site.theme.setting.backdrop.option.sunset\":\"Закат\",\"mod.site.theme.setting.backdrop.option.ocean\":\"Океан\",\"mod.site.theme.setting.backdrop.option.dots\":\"Точки\",\"mod.site.theme.setting.backdrop.option.grid\":\"Сетка\",\"mod.site.theme.setting.backdrop.option.image\":\"Картинка\",\"mod.site.theme.setting.backdropImage\":\"Ссылка на картинку\",\"mod.site.theme.setting.backdropImage.hint\":\"Ссылка на картинку или файл (кнопка ниже).\",\"mod.site.theme.setting.backdropDim\":\"Затемнение картинки\",\"mod.site.theme.setting.backdropBlur\":\"Размытие картинки\",\"mod.site.theme.setting.surfaceOpacity\":\"Непрозрачность карточек поверх подложки\",\"mod.site.theme.setting.customCss\":\"Свой CSS\",\"mod.site.theme.setting.customCss.hint\":\"Добавляется после темы. Переменные палитры: --pfd-t-bg, --pfd-t-surface, --pfd-t-text, --pfd-t-muted, --pfd-t-border, --pfd-t-accent.\",\"mod.nav.unifiedUrl.name\":\"Один адрес для авторов\",\"mod.nav.unifiedUrl.description\":\"Открывает страницы author.fanbox.cc по адресу www.fanbox.cc/@author, чтобы настройки, история и вход были на одном сайте.\",\"mod.welcome.name\":\"Подсказки и новости\",\"mod.welcome.description\":\"Подсказка при первом запуске и заметка после обновления.\",\"naming.saved\":\"Сохранённые шаблоны\",\"naming.saveCurrent\":\"Сохранить текущие шаблоны\",\"naming.useSaved\":\"Использовать эти шаблоны\",\"naming.deleteSaved\":\"Удалить\",\"naming.noSaved\":\"Пока нет.\",\"welcome.title\":\"BetterFanbox готов\",\"welcome.text\":\"Кнопка справа внизу (Alt+X) открывает панель со скачиванием для текущей страницы. В настройках есть и палитры для самого сайта.\",\"welcome.open\":\"Открыть панель\",\"welcome.updated\":\"BetterFanbox обновлён до {version}\",\"welcome.whatsNew\":\"Что нового\",\"scope.title\":\"Какие посты\",\"scope.mode.all\":\"Все\",\"scope.mode.date\":\"По датам\",\"scope.mode.id\":\"По ID\",\"scope.mode.count\":\"Последние\",\"scope.from\":\"Опубликован с\",\"scope.to\":\"Опубликован до\",\"scope.idFrom\":\"С ID\",\"scope.idTo\":\"До ID\",\"scope.count\":\"Сколько последних постов\",\"scope.countUnit\":\"последних постов\",\"scope.preset.week\":\"Неделя\",\"scope.preset.month\":\"Месяц\",\"scope.preset.quarter\":\"3 месяца\",\"scope.preset.year\":\"Год\",\"scope.sum.all\":\"Все посты, включая старые страницы.\",\"scope.sum.dateBoth\":\"Посты с {from} по {to}. Более старые страницы не запрашиваются.\",\"scope.sum.dateFrom\":\"Посты с {from}. Более старые страницы не запрашиваются.\",\"scope.sum.dateTo\":\"Посты до {to}.\",\"scope.sum.idBoth\":\"ID постов от {from} до {to}.\",\"scope.sum.idFrom\":\"ID постов от {from}.\",\"scope.sum.idTo\":\"ID постов до {to}.\",\"scope.sum.count\":\"{count, plural, one{Последний # пост} few{Последние # поста} many{Последние # постов} other{Последние # поста}} (для подписок: у каждого автора).\",\"scope.filters\":\"{count, plural, one{+ # фильтр} few{+ # фильтра} many{+ # фильтров} other{+ # фильтра}}\",\"listed.search\":\"Найти в списке\",\"listed.all\":\"Выбрать все показанные\",\"listed.count\":\"{picked} из {total} постов · файлов: {files}\",\"listed.files\":\"{count, plural, one{# файл} few{# файла} many{# файлов} other{# файла}}\",\"listed.save\":\"Сохранить список (JSON)\",\"mod.scope.name\":\"Диапазон сбора\",\"mod.scope.description\":\"Все посты, по датам, по ID или последние. Это же выбирается в панели загрузки.\",\"mod.scope.setting.mode\":\"Брать\",\"mod.scope.setting.mode.option.all\":\"Все посты\",\"mod.scope.setting.mode.option.date\":\"По датам\",\"mod.scope.setting.mode.option.id\":\"По ID поста\",\"mod.scope.setting.mode.option.count\":\"Последние посты\",\"mod.scope.setting.dateFrom\":\"Опубликован с\",\"mod.scope.setting.dateTo\":\"Опубликован до\",\"mod.scope.setting.idFrom\":\"С ID поста\",\"mod.scope.setting.idTo\":\"До ID поста\",\"mod.scope.setting.idTo.hint\":\"0: без ограничения.\",\"mod.scope.setting.count\":\"Сколько\",\"mod.scope.setting.count.hint\":\"Для подписок считается у каждого автора.\",\"panel.dragHint\":\"Перетащите, чтобы сдвинуть панель вместе с кнопкой; двойной щелчок вернёт обе в угол\",\"job.listedPosts\":\"{count, plural, one{В списке # пост} few{В списке # поста} many{В списке # постов} other{В списке # поста}}\",\"job.scanPosts\":\"Чтение постов: {read} из {total}\",\"job.scanPages\":\"Чтение списка: страница {page} из {total}\",\"job.scanPage\":\"Чтение списка: страница {page}\",\"job.scanCreator\":\"Автор {n} из {total}: {name}\",\"listed.countPosts\":\"{picked} из {total} постов · файлы посчитаются при чтении\",\"listed.free\":\"бесплатно\",\"listed.locked\":\"не входит в ваш план (только обложка)\",\"resume.listTitle\":\"Собранный список ждёт\",\"resume.listDescription\":\"{label}: {count, plural, one{# пост} few{# поста} many{# постов} other{# поста}}\",\"resume.openList\":\"Открыть список\",\"mod.look.setting.theme\":\"Тема панели\",\"mod.look.setting.theme.option.auto\":\"Как в системе\",\"mod.look.setting.theme.option.light\":\"Светлая\",\"mod.look.setting.theme.option.dark\":\"Тёмная\",\"mod.look.setting.motion\":\"Анимации\",\"mod.look.setting.motion.option.auto\":\"Как в системе\",\"mod.look.setting.motion.option.on\":\"Включены\",\"mod.look.setting.motion.option.off\":\"Выключены\",\"mod.look.setting.dockSide\":\"Положение кнопки\",\"mod.look.setting.dockSide.option.right\":\"Справа внизу\",\"mod.look.setting.dockSide.option.left\":\"Слева внизу\",\"mod.look.setting.theme.option.site\":\"Как тема сайта\",\"mod.look.setting.theme.option.preset.dark\":\"Тёмная (графит)\",\"mod.look.setting.theme.option.preset.midnight\":\"Полночь (чёрная для OLED)\",\"mod.look.setting.theme.option.preset.dim\":\"Приглушённая синяя\",\"mod.look.setting.theme.option.preset.nord\":\"Nord\",\"mod.look.setting.theme.option.preset.dusk\":\"Сумерки (фиолетовая)\",\"mod.look.setting.theme.option.preset.forest\":\"Лес\",\"mod.look.setting.theme.option.preset.rose\":\"Розовая\",\"mod.look.setting.theme.option.preset.coffee\":\"Кофе\",\"mod.look.setting.theme.option.preset.sepia\":\"Сепия (светлая)\",\"mod.look.setting.theme.option.preset.paper\":\"Мягкая светлая\",\"mod.look.setting.accent\":\"Акцентный цвет\",\"mod.look.setting.accent.option.auto\":\"Из темы\",\"mod.look.setting.accent.option.site\":\"Как тема сайта\",\"mod.look.setting.accent.option.fanbox\":\"Синий Fanbox\",\"mod.look.setting.accent.option.blue\":\"Синий\",\"mod.look.setting.accent.option.cyan\":\"Бирюзовый\",\"mod.look.setting.accent.option.green\":\"Зелёный\",\"mod.look.setting.accent.option.yellow\":\"Жёлтый\",\"mod.look.setting.accent.option.orange\":\"Оранжевый\",\"mod.look.setting.accent.option.red\":\"Красный\",\"mod.look.setting.accent.option.pink\":\"Розовый\",\"mod.look.setting.accent.option.violet\":\"Фиолетовый\",\"mod.look.setting.radius\":\"Углы\",\"mod.look.setting.radius.option.square\":\"Острые\",\"mod.look.setting.radius.option.default\":\"Скруглённые\",\"mod.look.setting.radius.option.round\":\"Очень круглые\",\"mod.look.setting.dockSize\":\"Размер кнопки скачивания\",\"mod.look.setting.dockSize.option.small\":\"Маленькая\",\"mod.look.setting.dockSize.option.medium\":\"Средняя\",\"mod.look.setting.dockSize.option.large\":\"Большая\",\"mod.look.setting.dockColor\":\"Цвет кнопки скачивания\",\"mod.look.setting.dockColor.option.theme\":\"Как панель\",\"mod.look.setting.dockColor.option.accent\":\"Акцентный цвет\",\"mod.look.setting.dockColor.option.fanbox\":\"Синий Fanbox\",\"mod.look.setting.dockColor.option.custom\":\"Свой\",\"mod.look.setting.dockCustom\":\"Цвет кнопки\",\"mod.look.setting.panelPos\":\"Положение панели\",\"mod.look.name\":\"Панель и кнопка\",\"mod.look.description\":\"Тема, цвета и углы панели; размер, цвет и место кнопки скачивания.\",\"mod.look.setting.dockSide.hint\":\"Кнопку и панель можно и перетащить. Выбор угла здесь вернёт обе на место.\",\"mod.look.setting.dockPos\":\"Положение кнопки\",\"preview.title\":\"Как это выглядит\",\"preview.progress\":\"Пример прогресса\",\"preview.status\":\"Чтение постов: 8 из 12\",\"preview.download\":\"Скачать\",\"preview.list\":\"Только список\",\"preview.postTitle\":\"Название поста\",\"preview.files\":\"файлов\",\"preview.support\":\"Поддержать\",\"preview.link\":\"Ссылка\",\"mod.look.setting.motion.option.auto.hint\":\"Следует системной настройке «уменьшить движение».\",\"mod.look.setting.motion.option.on.hint\":\"Панель выезжает и проявляется, кнопка пружинит при нажатии.\",\"mod.look.setting.motion.option.off.hint\":\"Всё появляется сразу, без движения.\",\"mod.content.text.setting.format.option.txt.hint\":\"Только слова: абзацы строками, ссылки простыми адресами. Откроется где угодно.\",\"mod.content.text.setting.format.option.html.hint\":\"Страница, которая открывается в браузере и сохраняет заголовки, жирный текст и ссылки.\",\"mod.download.setting.mode.option.zip.hint\":\"Пример: «fanbox Artist 2026-12-04 15-30.zip», внутри fanbox/Artist/2026-11-27-Название поста/…\",\"mod.download.setting.mode.option.files.hint\":\"Пример: Загрузки/fanbox/Artist/2026-11-27-Название поста/… — по папке на пост.\",\"mod.download.setting.imageSize.option.original.hint\":\"Картинка такой, какой автор её загрузил: полное разрешение, часто несколько МБ.\",\"mod.download.setting.imageSize.option.thumbnail.hint\":\"Длинная сторона около 1200 px, несколько сотен КБ: быстрее и меньше, но детали теряются.\",\"mod.download.setting.zipPerPost.option.auto.hint\":\"Папки там, где их можно создать; иначе «2026-11-27-Название поста.zip».\",\"mod.download.setting.zipPerPost.option.always.hint\":\"Каждый пост сохраняется одним файлом «2026-11-27-Название поста.zip».\",\"mod.download.setting.zipPerPost.option.never.hint\":\"Всегда отдельные файлы, без упаковки.\",\"mod.download.setting.conflict.option.uniquify.hint\":\"photo.png уже есть: новый сохранится как «photo (1).png».\",\"mod.download.setting.conflict.option.overwrite.hint\":\"photo.png заменится новым файлом.\",\"mod.download.setting.conflict.option.prompt.hint\":\"Браузер спросит, куда сохранить каждый такой файл.\",\"mod.site.theme.setting.when.option.always.hint\":\"Fanbox в теме и днём, и ночью.\",\"mod.site.theme.setting.when.option.system.hint\":\"Тема только пока в системе тёмный режим; в светлом Fanbox выглядит как обычно.\",\"color.shade\":\"Насыщенность и яркость\",\"color.hue\":\"Оттенок\",\"color.pick\":\"Взять цвет с экрана\",\"preload.title\":\"Если страница всё же вспыхивает белым\",\"preload.description\":\"Скрипт сам красит страницу при открытии. Но менеджеры юзерскриптов иногда запускают его на миг позже. Тогда поможет маленький стиль для расширения Stylus: он срабатывает всегда первым.\",\"preload.install\":\"Установить стиль\",\"preload.update\":\"Обновить стиль\",\"preload.getStylus\":\"Скачать Stylus\",\"preload.installed\":\"Работает\",\"preload.installedHint\":\"Страницы сразу открываются в ваших цветах.\",\"preload.outdated\":\"Новая версия\",\"preload.outdatedHint\":\"Нажмите «Обновить стиль» и подтвердите в Stylus.\",\"preload.mismatch\":\"Не та палитра\",\"preload.mismatchHint\":\"В стиле выбрано «{style}», а ваша тема — «{theme}». В Stylus откройте настройки стиля (шестерёнка), выберите «{theme}» и нажмите «Сохранить».\",\"preload.stepStylus\":\"Установите расширение Stylus, если его ещё нет.\",\"preload.stepInstall\":\"Нажмите «Установить стиль» и подтвердите в Stylus.\",\"preload.stepDefault\":\"Всё: стиль уже настроен на вашу палитру.\",\"preload.stepPalette\":\"В настройках стиля (шестерёнка) выберите палитру «{palette}» и нажмите «Сохранить».\",\"preload.stepCustom\":\"В настройках стиля (шестерёнка) выберите «Custom colours» и задайте те же цвета фона, карточек и текста, что здесь.\",\"unit.chars\":\"симв.\",\"mod.naming.setting.pathLimit\":\"Укорачивать длинные пути\",\"mod.naming.setting.pathLimit.hint\":\"Windows не сохраняет файл, если полный путь вместе с C:\\\\Users\\\\…\\\\Downloads\\\\ длиннее 260 символов. Длинные названия обрезаются с «…», чтобы влезть.\",\"mod.naming.setting.pathLimit.option.auto\":\"В Windows\",\"mod.naming.setting.pathLimit.option.always\":\"Всегда\",\"mod.naming.setting.pathLimit.option.never\":\"Никогда\",\"mod.naming.setting.pathLimit.option.auto.hint\":\"Только в Windows. В других системах обрезаются лишь отдельные имена длиннее 255.\",\"mod.naming.setting.pathLimit.option.always.hint\":\"И в других системах: пригодится, если файлы потом скопируют на Windows.\",\"mod.naming.setting.pathLimit.option.never.hint\":\"Пути остаются какой длины получились. В Windows такие файлы не сохранятся.\",\"mod.naming.setting.maxPath\":\"Самый длинный путь\",\"mod.naming.setting.maxPath.hint\":\"Считается от папки загрузок: 260 минус длина пути к самой этой папке, с запасом.\"}")
	};
	var zh_CN_default = {
		code: "zh-CN",
		name: "简体中文",
		ui: JSON.parse("{\"common.close\":\"关闭\",\"common.dismiss\":\"忽略\",\"common.notifications\":\"通知\",\"dock.label\":\"Fanbox 下载器\",\"dock.title\":\"Fanbox 下载器 (Alt+X)\",\"panel.context.post\":\"{creator} 的投稿 {id}\",\"panel.context.creator\":\"创作者 {creator}\",\"panel.context.tag\":\"{creator} 的标签“{tag}”\",\"panel.context.home\":\"首页\",\"panel.context.supporting\":\"赞助的创作者\",\"panel.context.following\":\"关注的创作者\",\"panel.context.other\":\"此页面没有可下载的内容\",\"panel.actions\":\"下载\",\"panel.onlyNew\":\"仅下载新投稿\",\"panel.onlyNewHint\":\"遇到已下载过的投稿时自动停止\",\"panel.busy\":\"当前已有任务正在运行，请等待完成或先停止。\",\"panel.nothingHere\":\"请打开创作者主页、投稿页面或赞助动态页进行下载。\",\"panel.settings\":\"设置\",\"action.start\":\"开始\",\"action.hold\":\"长按以开始…\",\"action.post.title\":\"当前投稿\",\"action.post.description\":\"下载当前打开的投稿文件 (Alt+Q)\",\"action.creator.title\":\"该创作者的全部投稿\",\"action.creator.titleNew\":\"该创作者的新投稿\",\"action.creator.description\":\"下载 {creator} 所有可访问的投稿\",\"action.tag.title\":\"此标签的投稿\",\"action.tag.description\":\"带有标签“{tag}”的投稿\",\"action.supporting.title\":\"赞助动态\",\"action.supporting.description\":\"所赞助创作者的新投稿\",\"action.following.title\":\"所有关注的创作者\",\"action.following.description\":\"依次抓取所有关注的创作者，耗时较长。\",\"action.fanCard.title\":\"粉丝卡\",\"action.fanCard.description\":\"保存你对该创作者的粉丝卡\",\"action.fanCards.title\":\"所有粉丝卡\",\"action.fanCards.description\":\"保存所有已赞助创作者的粉丝卡\",\"label.post\":\"投稿 {id}\",\"label.creator\":\"创作者 {creator}\",\"label.tag\":\"{creator}：标签 {tag}\",\"label.supporting\":\"赞助动态\",\"label.following\":\"关注的创作者\",\"label.selection\":\"{count, plural, other{已选 # 篇投稿}}\",\"select.card\":\"选择投稿\",\"select.count\":\"{count, plural, other{# 篇投稿}}\",\"select.all\":\"全选\",\"select.clear\":\"清空\",\"select.download\":\"下载\",\"job.step.crawl\":\"正在读取投稿\",\"job.step.download\":\"正在下载\",\"job.step.done\":\"完成\",\"job.stat.posts\":\"投稿\",\"job.stat.files\":\"已保存\",\"job.stat.skipped\":\"已跳过\",\"job.stat.failed\":\"失败\",\"job.progress\":\"进度\",\"job.filesOf\":\"{done} / {total} 个文件\",\"job.looking\":\"正在查找文件…\",\"job.waitBanner\":\"FANBOX 要求降低请求频率，将在 {time} 后继续请求。\",\"job.cancel\":\"取消\",\"job.resume\":\"继续\",\"job.stop\":\"停止\",\"job.pause\":\"暂停\",\"job.close\":\"关闭\",\"job.started\":\"已开始：{label}\",\"job.rateLimited\":\"FANBOX 正在限制请求频率，等待 {seconds} 秒。\",\"job.crawlFailed\":\"无法读取投稿：{error}\",\"job.crawlDone\":\"{read, plural, other{已读取 # 篇投稿}}，找到 {files, plural, other{# 个文件}}，跳过 {skipped} 个。\",\"job.restricted\":\"{count, plural, other{# 篇投稿}}需要更高的赞助方案，仅保存了封面。\",\"job.finished\":\"已完成：保存 {done} 个，跳过 {skipped} 个，失败 {failed} 个。\",\"job.stopped\":\"已停止。\",\"job.nothing\":\"没有可下载的内容。\",\"job.following\":\"{count, plural, other{共 # 位关注的创作者}}。\",\"job.creatorFailed\":\"无法读取 {creator}：{error}\",\"job.commentsFailed\":\"无法读取“{title}”的评论。\",\"job.postGone\":\"投稿 {id} 已不存在。\",\"job.postForbidden\":\"你无权访问投稿 {id}。\",\"job.postFailed\":\"无法读取投稿 {id}：{error}\",\"job.postQueued\":\"“{title}”：{count, plural, other{# 个文件}}\",\"job.fileFailed\":\"失败：{name} {error}\",\"text.links\":\"外部链接\",\"text.comments\":\"评论\",\"text.source\":\"来源\",\"text.restricted\":\"此投稿需要更高的赞助方案，无法获取正文。\",\"limits.reached\":\"已达到每日下载上限。明天可继续下载，或在设置中调高上限。\",\"resume.title\":\"有下载任务已中断\",\"resume.continue\":\"继续\",\"notify.done\":\"FANBOX 下载完成\",\"fanCard.busy\":\"正在保存粉丝卡，请稍候。\",\"fanCard.working\":\"正在保存粉丝卡…\",\"fanCard.none\":\"你没有赞助任何创作者，因此没有粉丝卡。\",\"fanCard.notSupporter\":\"你不是 {creator} 的赞助者。\",\"fanCard.failed\":\"无法生成 {creator} 的粉丝卡。\",\"fanCard.done\":\"{count, plural, other{已保存 # 张粉丝卡}}\",\"fanCard.failedCount\":\"{count} 张失败\",\"fanCard.listFailed\":\"无法获取赞助的创作者列表。\",\"settings.title\":\"设置\",\"settings.description\":\"修改会立即生效，并在所有 fanbox.cc 页面之间共享。\",\"settings.search\":\"搜索设置\",\"settings.noResults\":\"未找到与“{query}”相关的设置。\",\"settings.listPlaceholder\":\"每行一项\",\"settings.advancedBadge\":\"高级\",\"settings.tab.general\":\"常规\",\"settings.tab.download\":\"下载\",\"settings.tab.content\":\"内容\",\"settings.tab.naming\":\"命名\",\"settings.tab.filters\":\"筛选\",\"settings.tab.history\":\"历史\",\"settings.tab.interface\":\"界面\",\"settings.tab.modules\":\"模块\",\"settings.tab.about\":\"关于\",\"modules.group.core\":\"核心\",\"modules.group.download\":\"下载\",\"modules.group.content\":\"内容\",\"modules.group.tools\":\"工具\",\"modules.group.interface\":\"界面\",\"modules.always\":\"始终启用\",\"modules.requires\":\"依赖：{list}\",\"naming.tokens\":\"命名标记\",\"naming.tokensHint\":\"点击标记即可复制。\",\"naming.preview\":\"预览\",\"naming.copied\":\"已复制 {token}\",\"naming.sampleTitle\":\"夏日插画\",\"naming.sampleUser\":\"画师\",\"naming.token.user\":\"创作者名字\",\"naming.token.creator_id\":\"创作者 ID（子域名）\",\"naming.token.user_id\":\"创作者的用户 ID\",\"naming.token.postid\":\"投稿 ID\",\"naming.token.title\":\"投稿标题\",\"naming.token.date\":\"发布日期\",\"naming.token.task_date\":\"下载日期\",\"naming.token.index\":\"文件在投稿里的序号\",\"naming.token.name\":\"原始文件名\",\"naming.token.ext\":\"扩展名\",\"naming.token.tags\":\"投稿标签\",\"naming.token.fee\":\"方案价格\",\"naming.token.PVA\":\"图片、视频和音频的数量\",\"history.data\":\"已保存数据\",\"history.stats\":\"已记录 {files} 个文件和 {posts} 篇投稿；已缓存 {cache} 篇投稿。\",\"history.export\":\"导出\",\"history.import\":\"导入\",\"history.imported\":\"{count, plural, other{已添加 # 条记录}}\",\"history.importFailed\":\"该文件不是有效的下载记录文件。\",\"history.clear\":\"清除\",\"history.clearConfirm\":\"确定要清除所有已下载文件和投稿的记录吗？\",\"history.cleared\":\"下载记录已清除。\",\"history.clearCache\":\"清除投稿缓存\",\"about.extension\":\"扩展程序\",\"about.userscript\":\"用户脚本\",\"about.text\":\"温和地从 pixiv FANBOX 下载投稿、文件和粉丝卡：每次仅发送一个 API 请求，并自动间隔停顿。\",\"about.credits\":\"基于 xuejianxianzun 的原版项目：\",\"about.exportSettings\":\"导出设置\",\"about.importSettings\":\"导入设置\",\"about.imported\":\"设置已导入。\",\"about.importFailed\":\"该文件不是有效的设置导出文件。\",\"about.reset\":\"重置设置\",\"about.resetConfirm\":\"确定要将所有设置恢复为默认值吗？\",\"about.resetDone\":\"设置已重置。\",\"unit.s\":\"秒\",\"unit.GiB\":\"GiB\",\"unit.JPY\":\"JPY\",\"mod.core.name\":\"常规\",\"mod.core.description\":\"语言、外观及下载按钮的位置。\",\"mod.core.setting.lang\":\"语言\",\"mod.core.setting.lang.option.auto\":\"自动（跟随浏览器语言）\",\"mod.core.setting.showAdvanced\":\"显示高级设置\",\"mod.download.name\":\"下载\",\"mod.download.description\":\"文件保存方式及向 FANBOX 请求数据的频率。\",\"mod.download.setting.imageSize\":\"图片尺寸\",\"mod.download.setting.imageSize.option.original\":\"原图\",\"mod.download.setting.imageSize.option.thumbnail\":\"缩略图 (1200 px)\",\"mod.download.setting.zipPerPost\":\"每篇投稿打包为一个 ZIP\",\"mod.download.setting.zipPerPost.hint\":\"自动模式仅在下载方式无法创建文件夹时将投稿打包为 ZIP。\",\"mod.download.setting.zipPerPost.option.auto\":\"自动\",\"mod.download.setting.zipPerPost.option.always\":\"始终\",\"mod.download.setting.zipPerPost.option.never\":\"从不\",\"mod.download.setting.conflict\":\"文件名重复时的处理方式\",\"mod.download.setting.conflict.option.uniquify\":\"同时保留（添加序号）\",\"mod.download.setting.conflict.option.overwrite\":\"覆盖\",\"mod.download.setting.threads\":\"同时下载数量\",\"mod.download.setting.threads.hint\":\"文件来自 CDN，最多同时下载 3 个。\",\"mod.download.setting.downloadInterval\":\"文件下载间隔\",\"mod.download.setting.crawlInterval\":\"FANBOX API 请求间隔\",\"mod.download.setting.crawlInterval.hint\":\"请求逐一发送。过于频繁会导致 FANBOX 返回错误，甚至限制账号。\",\"mod.download.setting.fastMode\":\"更快的 API 请求 (0.3 秒)\",\"mod.download.setting.fastMode.hint\":\"有风险：频繁请求可能导致账号被限流或标记，请仅用于小规模任务。\",\"mod.naming.name\":\"文件名\",\"mod.naming.description\":\"路径命名模板，“/”用于建立文件夹。\",\"mod.naming.setting.imageTemplate\":\"图片\",\"mod.naming.setting.fileTemplate\":\"其他文件\",\"mod.naming.setting.dateFormat\":\"日期格式\",\"mod.naming.setting.dateFormat.hint\":\"YYYY MM DD hh mm ss\",\"mod.naming.setting.zeroPadding\":\"在序号前面填充 0\",\"mod.naming.setting.zeroPaddingLength\":\"总位数\",\"mod.download.post.name\":\"下载当前投稿\",\"mod.download.post.description\":\"投稿页面上的下载按钮及 Alt+Q 快捷键。\",\"mod.download.creator.name\":\"下载创作者\",\"mod.download.creator.description\":\"下载创作者的全部投稿或仅下载新投稿，也可单独下载选中的卡片。\",\"mod.download.selection.name\":\"选择投稿\",\"mod.download.selection.description\":\"在投稿卡片上显示复选框。Shift+点击可范围选择，Ctrl+点击可单选。\",\"mod.download.tag.name\":\"下载标签\",\"mod.download.tag.description\":\"下载创作者带有指定标签的投稿。\",\"mod.download.supporting.name\":\"下载赞助的创作者\",\"mod.download.supporting.description\":\"下载你所赞助创作者的动态投稿。\",\"mod.download.following.name\":\"下载关注的创作者\",\"mod.download.following.description\":\"依次下载所有关注的创作者。任务较大，需长按按钮开始。\",\"mod.filters.name\":\"筛选条件\",\"mod.filters.description\":\"选择要抓取的投稿和文件，关闭则全部下载。\",\"mod.filters.setting.type.image\":\"图片\",\"mod.filters.setting.type.music\":\"音乐\",\"mod.filters.setting.type.video\":\"视频\",\"mod.filters.setting.type.compressed\":\"压缩文件\",\"mod.filters.setting.type.ps\":\"Photoshop 文件\",\"mod.filters.setting.type.other\":\"其他文件\",\"mod.filters.setting.free\":\"免费投稿\",\"mod.filters.setting.paid\":\"付费投稿\",\"mod.filters.setting.feeMode\":\"方案价格\",\"mod.filters.setting.feeMode.option.off\":\"不限\",\"mod.filters.setting.feeMode.option.>=\":\"不低于\",\"mod.filters.setting.feeMode.option.=\":\"等于\",\"mod.filters.setting.feeMode.option.<=\":\"不高于\",\"mod.filters.setting.fee\":\"价格\",\"mod.filters.setting.titleMust\":\"标题必须包含任一词\",\"mod.filters.setting.titleMust.hint\":\"每行一个关键词，留空则不限制标题。\",\"mod.filters.setting.titleNot\":\"标题不能包含以下词\",\"mod.filters.setting.nameMust\":\"文件名必须包含任一词\",\"mod.filters.setting.nameNot\":\"文件名不能包含以下词\",\"mod.content.text.name\":\"保存投稿文字\",\"mod.content.text.description\":\"将投稿正文保存在文件旁，支持纯文本或独立 HTML 网页格式。\",\"mod.content.text.setting.format\":\"格式\",\"mod.content.text.setting.format.option.txt\":\"纯文本 (.txt)\",\"mod.content.text.setting.format.option.html\":\"网页 (.html)\",\"mod.content.links.name\":\"保存外部链接\",\"mod.content.links.description\":\"将投稿中的外部链接（Google Drive、MEGA、嵌入内容）保存到文本文件。\",\"mod.content.comments.name\":\"保存评论\",\"mod.content.comments.description\":\"将评论写入投稿文本文件，每篇投稿会增加额外的 API 请求。\",\"mod.content.cover.name\":\"保存封面图片\",\"mod.content.cover.description\":\"保存投稿的封面图，包括无权查看正文的投稿。\",\"mod.history.name\":\"下载记录\",\"mod.history.description\":\"记住已保存的文件和投稿，用于跳过重复文件或仅获取新投稿。\",\"mod.history.setting.dedup\":\"不下载重复文件\",\"mod.history.setting.onlyNew\":\"仅下载新投稿\",\"mod.history.setting.onlyNew.hint\":\"读取创作者时，遇到第一篇已下载过的投稿即停止。\",\"mod.resume.name\":\"恢复中断的任务\",\"mod.resume.description\":\"当任务因页面关闭或刷新而中断时，提示继续下载。\",\"mod.limits.name\":\"每日上限\",\"mod.limits.description\":\"当日下载量达到上限后暂停下载，避免对 FANBOX 造成过大压力。\",\"mod.limits.setting.dailyGiB\":\"每日上限\",\"mod.fanCard.name\":\"粉丝卡\",\"mod.fanCard.description\":\"按 FANBOX 的展示样式保存你所赞助创作者的粉丝卡。\",\"mod.fanCard.setting.showName\":\"在粉丝卡上显示我的用户名\",\"mod.notify.name\":\"通知\",\"mod.notify.description\":\"任务结束时显示桌面通知，并在标签页标题中显示进度。\",\"mod.notify.setting.desktop\":\"任务结束时显示桌面通知\",\"mod.notify.setting.onlyHidden\":\"仅在标签页处于后台时通知\",\"mod.notify.setting.title\":\"在标签页标题中显示进度\",\"mod.scope.setting.dateFrom\":\"发布时间不早于\",\"mod.scope.setting.dateTo\":\"发布时间不晚于\",\"mod.look.setting.theme\":\"颜色主题\",\"mod.look.setting.theme.option.auto\":\"跟随系统\",\"mod.look.setting.theme.option.light\":\"浅色\",\"mod.look.setting.theme.option.dark\":\"深色\",\"mod.look.setting.motion\":\"动画效果\",\"mod.look.setting.motion.option.auto\":\"跟随系统\",\"mod.look.setting.motion.option.on\":\"开启\",\"mod.look.setting.motion.option.off\":\"关闭\",\"mod.look.setting.dockSide\":\"下载按钮位置\",\"mod.look.setting.dockSide.option.right\":\"右下角\",\"mod.look.setting.dockSide.option.left\":\"左下角\"}")
	};
	var zh_TW_default = {
		code: "zh-TW",
		name: "繁體中文",
		ui: JSON.parse("{\"common.close\":\"關閉\",\"common.dismiss\":\"略過\",\"common.notifications\":\"通知\",\"dock.label\":\"Fanbox 下載器\",\"dock.title\":\"Fanbox 下載器 (Alt+X)\",\"panel.context.post\":\"{creator} 的投稿 {id}\",\"panel.context.creator\":\"創作者 {creator}\",\"panel.context.tag\":\"{creator} 的標籤「{tag}」\",\"panel.context.home\":\"首頁\",\"panel.context.supporting\":\"贊助的創作者\",\"panel.context.following\":\"關注的創作者\",\"panel.context.other\":\"此頁面沒有可下載的內容\",\"panel.actions\":\"下載\",\"panel.onlyNew\":\"僅下載新投稿\",\"panel.onlyNewHint\":\"遇到已下載過的投稿時自動停止\",\"panel.busy\":\"目前已有任務正在執行，請等待完成或先停止。\",\"panel.nothingHere\":\"請開啟創作者主頁、投稿頁面或贊助動態頁以進行下載。\",\"panel.settings\":\"設定\",\"action.start\":\"開始\",\"action.hold\":\"長按以開始…\",\"action.post.title\":\"目前投稿\",\"action.post.description\":\"下載目前開啟的投稿檔案 (Alt+Q)\",\"action.creator.title\":\"該創作者的全部投稿\",\"action.creator.titleNew\":\"該創作者的新投稿\",\"action.creator.description\":\"下載 {creator} 所有可開啟的投稿\",\"action.tag.title\":\"此標籤的投稿\",\"action.tag.description\":\"帶有標籤「{tag}」的投稿\",\"action.supporting.title\":\"贊助動態\",\"action.supporting.description\":\"所贊助創作者的新投稿\",\"action.following.title\":\"所有關注的創作者\",\"action.following.description\":\"依序擷取所有關注的創作者，耗時較長。\",\"action.fanCard.title\":\"粉絲卡\",\"action.fanCard.description\":\"儲存你對該創作者的粉絲卡\",\"action.fanCards.title\":\"所有粉絲卡\",\"action.fanCards.description\":\"儲存所有已贊助創作者的粉絲卡\",\"label.post\":\"投稿 {id}\",\"label.creator\":\"創作者 {creator}\",\"label.tag\":\"{creator}：標籤 {tag}\",\"label.supporting\":\"贊助動態\",\"label.following\":\"關注的創作者\",\"label.selection\":\"{count, plural, other{已選 # 篇投稿}}\",\"select.card\":\"選擇投稿\",\"select.count\":\"{count, plural, other{# 篇投稿}}\",\"select.all\":\"全選\",\"select.clear\":\"清除\",\"select.download\":\"下載\",\"job.step.crawl\":\"正在讀取投稿\",\"job.step.download\":\"正在下載\",\"job.step.done\":\"完成\",\"job.stat.posts\":\"投稿\",\"job.stat.files\":\"已儲存\",\"job.stat.skipped\":\"已跳過\",\"job.stat.failed\":\"失敗\",\"job.progress\":\"進度\",\"job.filesOf\":\"{done} / {total} 個檔案\",\"job.looking\":\"正在尋找檔案…\",\"job.waitBanner\":\"FANBOX 要求降低請求頻率，將於 {time} 後繼續請求。\",\"job.cancel\":\"取消\",\"job.resume\":\"繼續\",\"job.stop\":\"停止\",\"job.pause\":\"暫停\",\"job.close\":\"關閉\",\"job.started\":\"已開始：{label}\",\"job.rateLimited\":\"FANBOX 正在限制請求頻率，等待 {seconds} 秒。\",\"job.crawlFailed\":\"無法讀取投稿：{error}\",\"job.crawlDone\":\"{read, plural, other{已讀取 # 篇投稿}}，找到 {files, plural, other{# 個檔案}}，跳過 {skipped} 個。\",\"job.restricted\":\"{count, plural, other{# 篇投稿}}需要更高的贊助方案，僅儲存了封面。\",\"job.finished\":\"已完成：儲存 {done} 個，跳過 {skipped} 個，失敗 {failed} 個。\",\"job.stopped\":\"已停止。\",\"job.nothing\":\"沒有可下載的內容。\",\"job.following\":\"{count, plural, other{共 # 位關注的創作者}}。\",\"job.creatorFailed\":\"無法讀取 {creator}：{error}\",\"job.commentsFailed\":\"無法讀取「{title}」的評論。\",\"job.postGone\":\"投稿 {id} 已不存在。\",\"job.postForbidden\":\"你無權存取投稿 {id}。\",\"job.postFailed\":\"無法讀取投稿 {id}：{error}\",\"job.postQueued\":\"「{title}」：{count, plural, other{# 個檔案}}\",\"job.fileFailed\":\"失敗：{name} {error}\",\"text.links\":\"外部連結\",\"text.comments\":\"評論\",\"text.source\":\"來源\",\"text.restricted\":\"此投稿需要更高的贊助方案，無法取得正文。\",\"limits.reached\":\"已達到每日下載上限。明天可繼續下載，或在設定中調高上限。\",\"resume.title\":\"有下載任務已中斷\",\"resume.continue\":\"繼續\",\"notify.done\":\"FANBOX 下載完成\",\"fanCard.busy\":\"正在儲存粉絲卡，請稍候。\",\"fanCard.working\":\"正在儲存粉絲卡…\",\"fanCard.none\":\"你沒有贊助任何創作者，因此沒有粉絲卡。\",\"fanCard.notSupporter\":\"你不是 {creator} 的贊助者。\",\"fanCard.failed\":\"無法產生 {creator} 的粉絲卡。\",\"fanCard.done\":\"{count, plural, other{已儲存 # 張粉絲卡}}\",\"fanCard.failedCount\":\"{count} 張失敗\",\"fanCard.listFailed\":\"無法取得贊助的創作者清單。\",\"settings.title\":\"設定\",\"settings.description\":\"變更會立即套用，並在所有 fanbox.cc 頁面之間共用。\",\"settings.search\":\"搜尋設定\",\"settings.noResults\":\"找不到與「{query}」相關的設定。\",\"settings.listPlaceholder\":\"每行一項\",\"settings.advancedBadge\":\"進階\",\"settings.tab.general\":\"一般\",\"settings.tab.download\":\"下載\",\"settings.tab.content\":\"內容\",\"settings.tab.naming\":\"命名\",\"settings.tab.filters\":\"篩選\",\"settings.tab.history\":\"紀錄\",\"settings.tab.interface\":\"介面\",\"settings.tab.modules\":\"模組\",\"settings.tab.about\":\"關於\",\"modules.group.core\":\"核心\",\"modules.group.download\":\"下載\",\"modules.group.content\":\"內容\",\"modules.group.tools\":\"工具\",\"modules.group.interface\":\"介面\",\"modules.always\":\"一律啟用\",\"modules.requires\":\"相依：{list}\",\"naming.tokens\":\"命名標記\",\"naming.tokensHint\":\"點擊標記即可複製。\",\"naming.preview\":\"預覽\",\"naming.copied\":\"已複製 {token}\",\"naming.sampleTitle\":\"夏日插畫\",\"naming.sampleUser\":\"繪師\",\"naming.token.user\":\"創作者的名字\",\"naming.token.creator_id\":\"創作者 ID（子網域）\",\"naming.token.user_id\":\"創作者的使用者 ID\",\"naming.token.postid\":\"投稿 ID\",\"naming.token.title\":\"投稿標題\",\"naming.token.date\":\"發布日期\",\"naming.token.task_date\":\"下載日期\",\"naming.token.index\":\"檔案在投稿裡的序號\",\"naming.token.name\":\"原始檔名\",\"naming.token.ext\":\"副檔名\",\"naming.token.tags\":\"投稿標籤\",\"naming.token.fee\":\"方案價格\",\"naming.token.PVA\":\"圖片、影片和音訊的數量\",\"history.data\":\"已儲存資料\",\"history.stats\":\"已記錄 {files} 個檔案和 {posts} 篇投稿；已快取 {cache} 篇投稿。\",\"history.export\":\"匯出\",\"history.import\":\"匯入\",\"history.imported\":\"{count, plural, other{已新增 # 筆紀錄}}\",\"history.importFailed\":\"這個檔案不是有效的下載紀錄檔案。\",\"history.clear\":\"清除\",\"history.clearConfirm\":\"確定要清除所有已下載檔案和投稿的紀錄嗎？\",\"history.cleared\":\"下載紀錄已清除。\",\"history.clearCache\":\"清除投稿快取\",\"about.extension\":\"擴充功能\",\"about.userscript\":\"使用者腳本\",\"about.text\":\"溫和地從 pixiv FANBOX 下載投稿、檔案和粉絲卡：每次僅傳送一個 API 請求，並自動間隔停頓。\",\"about.credits\":\"改編自 xuejianxianzun 的原版專案：\",\"about.exportSettings\":\"匯出設定\",\"about.importSettings\":\"匯入設定\",\"about.imported\":\"設定已匯入。\",\"about.importFailed\":\"這個檔案不是有效的設定匯出檔案。\",\"about.reset\":\"重設設定\",\"about.resetConfirm\":\"確定要將所有設定重設為預設值嗎？\",\"about.resetDone\":\"設定已重設。\",\"unit.s\":\"秒\",\"unit.GiB\":\"GiB\",\"unit.JPY\":\"JPY\",\"mod.core.name\":\"一般\",\"mod.core.description\":\"語言、外觀以及下載按鈕的位置。\",\"mod.core.setting.lang\":\"語言\",\"mod.core.setting.lang.option.auto\":\"自動（瀏覽器語言）\",\"mod.core.setting.showAdvanced\":\"顯示進階設定\",\"mod.download.name\":\"下載\",\"mod.download.description\":\"檔案儲存方式以及向 FANBOX 請求資料的速度。\",\"mod.download.setting.imageSize\":\"圖片尺寸\",\"mod.download.setting.imageSize.option.original\":\"原圖\",\"mod.download.setting.imageSize.option.thumbnail\":\"縮圖 (1200 px)\",\"mod.download.setting.zipPerPost\":\"每篇投稿打包為一個 ZIP\",\"mod.download.setting.zipPerPost.hint\":\"自動模式僅在下載方式無法建立資料夾時將投稿打包為 ZIP。\",\"mod.download.setting.zipPerPost.option.auto\":\"自動\",\"mod.download.setting.zipPerPost.option.always\":\"一律\",\"mod.download.setting.zipPerPost.option.never\":\"永不\",\"mod.download.setting.conflict\":\"檔名重複時的處理方式\",\"mod.download.setting.conflict.option.uniquify\":\"同時保留（新增序號）\",\"mod.download.setting.conflict.option.overwrite\":\"覆寫\",\"mod.download.setting.threads\":\"同時下載數量\",\"mod.download.setting.threads.hint\":\"檔案來自 CDN，最多同時下載 3 個。\",\"mod.download.setting.downloadInterval\":\"檔案下載間隔\",\"mod.download.setting.crawlInterval\":\"FANBOX API 請求間隔\",\"mod.download.setting.crawlInterval.hint\":\"請求逐一傳送。過於頻繁會導致 FANBOX 回傳錯誤，甚至限制帳號。\",\"mod.download.setting.fastMode\":\"更快的 API 請求 (0.3 秒)\",\"mod.download.setting.fastMode.hint\":\"有風險：頻繁請求可能導致帳號遭到限流或標記，請僅用於小型任務。\",\"mod.naming.name\":\"檔案名稱\",\"mod.naming.description\":\"路徑命名範本，「/」用來建立資料夾。\",\"mod.naming.setting.imageTemplate\":\"圖片\",\"mod.naming.setting.fileTemplate\":\"其他檔案\",\"mod.naming.setting.dateFormat\":\"日期格式\",\"mod.naming.setting.dateFormat.hint\":\"YYYY MM DD hh mm ss\",\"mod.naming.setting.zeroPadding\":\"在序號前面填充 0\",\"mod.naming.setting.zeroPaddingLength\":\"總位數\",\"mod.download.post.name\":\"下載目前投稿\",\"mod.download.post.description\":\"投稿頁面上的下載按鈕及 Alt+Q 快捷鍵。\",\"mod.download.creator.name\":\"下載創作者\",\"mod.download.creator.description\":\"下載創作者的全部投稿或僅下載新投稿，也可單獨下載選取的卡片。\",\"mod.download.selection.name\":\"選擇投稿\",\"mod.download.selection.description\":\"在投稿卡片上顯示核取方塊。Shift+點擊可範圍選取，Ctrl+點擊可單選。\",\"mod.download.tag.name\":\"下載標籤\",\"mod.download.tag.description\":\"下載創作者帶有指定標籤的投稿。\",\"mod.download.supporting.name\":\"下載贊助的創作者\",\"mod.download.supporting.description\":\"下載你所贊助創作者的動態投稿。\",\"mod.download.following.name\":\"下載關注的創作者\",\"mod.download.following.description\":\"依序下載所有關注的創作者。任務較大，需長按按鈕開始。\",\"mod.filters.name\":\"篩選條件\",\"mod.filters.description\":\"選擇要擷取的投稿與檔案，關閉則全部下載。\",\"mod.filters.setting.type.image\":\"圖片\",\"mod.filters.setting.type.music\":\"音樂\",\"mod.filters.setting.type.video\":\"影片\",\"mod.filters.setting.type.compressed\":\"壓縮檔\",\"mod.filters.setting.type.ps\":\"Photoshop 檔案\",\"mod.filters.setting.type.other\":\"其他檔案\",\"mod.filters.setting.free\":\"免費投稿\",\"mod.filters.setting.paid\":\"付費投稿\",\"mod.filters.setting.feeMode\":\"方案價格\",\"mod.filters.setting.feeMode.option.off\":\"不限\",\"mod.filters.setting.feeMode.option.>=\":\"不低於\",\"mod.filters.setting.feeMode.option.=\":\"等於\",\"mod.filters.setting.feeMode.option.<=\":\"不高於\",\"mod.filters.setting.fee\":\"價格\",\"mod.filters.setting.titleMust\":\"標題必須包含任一詞\",\"mod.filters.setting.titleMust.hint\":\"每行一個關鍵字，留空則不限制標題。\",\"mod.filters.setting.titleNot\":\"標題不能包含以下詞\",\"mod.filters.setting.nameMust\":\"檔名必須包含任一詞\",\"mod.filters.setting.nameNot\":\"檔名不能包含以下詞\",\"mod.content.text.name\":\"儲存投稿文字\",\"mod.content.text.description\":\"將投稿正文儲存在檔案旁，支援純文字或獨立 HTML 網頁格式。\",\"mod.content.text.setting.format\":\"格式\",\"mod.content.text.setting.format.option.txt\":\"純文字 (.txt)\",\"mod.content.text.setting.format.option.html\":\"網頁 (.html)\",\"mod.content.links.name\":\"儲存外部連結\",\"mod.content.links.description\":\"將投稿中的外部連結（Google Drive、MEGA、嵌入內容）儲存到文字檔案。\",\"mod.content.comments.name\":\"儲存評論\",\"mod.content.comments.description\":\"將評論寫入投稿文字檔案，每篇投稿會增加額外的 API 請求。\",\"mod.content.cover.name\":\"儲存封面圖片\",\"mod.content.cover.description\":\"儲存投稿的封面圖，包含無權開啟的投稿。\",\"mod.history.name\":\"下載紀錄\",\"mod.history.description\":\"記住已儲存的檔案和投稿，用於跳過重複檔案或僅擷取新投稿。\",\"mod.history.setting.dedup\":\"不下載重複檔案\",\"mod.history.setting.onlyNew\":\"僅下載新投稿\",\"mod.history.setting.onlyNew.hint\":\"讀取創作者時，遇到第一篇已下載過的投稿即停止。\",\"mod.resume.name\":\"繼續中斷的任務\",\"mod.resume.description\":\"當任務因頁面關閉或重新整理而中斷時，提示繼續下載。\",\"mod.limits.name\":\"每日上限\",\"mod.limits.description\":\"當日下載量達到上限後暫停下載，避免對 FANBOX 造成過大負擔。\",\"mod.limits.setting.dailyGiB\":\"每日上限\",\"mod.fanCard.name\":\"粉絲卡\",\"mod.fanCard.description\":\"依照 FANBOX 的顯示樣式儲存你所贊助創作者的粉絲卡。\",\"mod.fanCard.setting.showName\":\"在粉絲卡上顯示我的使用者名稱\",\"mod.notify.name\":\"通知\",\"mod.notify.description\":\"任務結束時顯示桌面通知，並在分頁標題中顯示進度。\",\"mod.notify.setting.desktop\":\"任務結束時顯示桌面通知\",\"mod.notify.setting.onlyHidden\":\"僅在分頁位於背景時通知\",\"mod.notify.setting.title\":\"在分頁標題中顯示進度\",\"mod.scope.setting.dateFrom\":\"發布時間不早於\",\"mod.scope.setting.dateTo\":\"發布時間不晚於\",\"mod.look.setting.theme\":\"色彩主題\",\"mod.look.setting.theme.option.auto\":\"跟隨系統\",\"mod.look.setting.theme.option.light\":\"淺色\",\"mod.look.setting.theme.option.dark\":\"深色\",\"mod.look.setting.motion\":\"動畫效果\",\"mod.look.setting.motion.option.auto\":\"跟隨系統\",\"mod.look.setting.motion.option.on\":\"開啟\",\"mod.look.setting.motion.option.off\":\"關閉\",\"mod.look.setting.dockSide\":\"下載按鈕位置\",\"mod.look.setting.dockSide.option.right\":\"右下角\",\"mod.look.setting.dockSide.option.left\":\"左下角\"}")
	};
	var en = {
		"common.close": "Close",
		"common.dismiss": "Dismiss",
		"common.notifications": "Notifications",
		"dock.label": "BetterFanbox",
		"dock.title": "BetterFanbox (Alt+X). Drag to move",
		"panel.context.post": "Post {id} by {creator}",
		"panel.context.creator": "Creator {creator}",
		"panel.context.tag": "Tag “{tag}” by {creator}",
		"panel.context.home": "Home",
		"panel.context.supporting": "Supported creators",
		"panel.context.following": "Followed creators",
		"panel.context.other": "Nothing to download on this page",
		"panel.actions": "Download",
		"panel.onlyNew": "Only new posts",
		"panel.onlyNewHint": "Stop at the first post you already have",
		"panel.busy": "A task is already running. Wait for it or stop it first.",
		"panel.nothingHere": "Open a creator, a post or the supporting feed to download.",
		"panel.settings": "Settings",
		"action.start": "Start",
		"action.download": "Download",
		"action.asZip": "Download as one archive",
		"action.asFiles": "Download as files in folders",
		"action.collect": "Only list the posts, choose how to save afterwards",
		"action.hold": "Hold to start…",
		"action.post.title": "This post",
		"action.post.description": "Files of the open post (Alt+Q)",
		"action.creator.title": "All posts of the creator",
		"action.creator.titleNew": "New posts of the creator",
		"action.creator.description": "Every post of {creator} you can open",
		"action.tag.title": "Posts with this tag",
		"action.tag.description": "Posts tagged “{tag}”",
		"action.supporting.title": "Supporting feed",
		"action.supporting.description": "New posts of the creators you support",
		"action.following.title": "All followed creators",
		"action.following.description": "Every creator you follow, one after another. Takes long.",
		"action.fanCard.title": "Fan card",
		"action.fanCard.description": "Save your supporter card for this creator",
		"action.fanCards.title": "All fan cards",
		"action.fanCards.description": "Supporter cards of every creator you support",
		"label.post": "Post {id}",
		"label.creator": "Creator {creator}",
		"label.tag": "{creator}: tag {tag}",
		"label.supporting": "Supporting feed",
		"label.following": "Followed creators",
		"label.selection": "{count, plural, one{# selected post} other{# selected posts}}",
		"label.retry": "{label}: failed files again",
		"select.card": "Select post",
		"select.count": "{count, plural, one{# post} other{# posts}}",
		"select.all": "All",
		"select.clear": "Clear",
		"select.download": "Download",
		"job.step.crawl": "Reading posts",
		"job.step.download": "Downloading",
		"job.step.done": "Done",
		"job.stat.posts": "Posts",
		"job.stat.files": "Saved",
		"job.stat.skipped": "Skipped",
		"job.stat.failed": "Failed",
		"job.progress": "Progress",
		"job.filesOf": "{done} of {total} files",
		"job.looking": "Looking for files…",
		"job.waitBanner": "Fanbox asked to slow down. Next request in {time}.",
		"job.saveZip": "As one archive",
		"job.saveFiles": "Files in folders",
		"job.cancel": "Cancel",
		"job.resume": "Resume",
		"job.stop": "Stop",
		"job.pause": "Pause",
		"job.close": "Close",
		"job.retryFailed": "Retry failed ({count})",
		"job.saveFailedList": "Save the list of failed files",
		"job.started": "Started: {label}",
		"job.rateLimited": "Fanbox is limiting requests; waiting {seconds} s.",
		"job.crawlFailed": "Could not read the posts: {error}",
		"job.crawlDone": "{read, plural, one{# post read} other{# posts read}}, {files, plural, one{# file} other{# files}} found, {skipped} skipped.",
		"job.restricted": "{count, plural, one{# post is} other{# posts are}} for a higher plan; only covers were taken.",
		"job.finished": "Finished: {done} saved, {skipped} skipped, {failed} failed.",
		"job.stopped": "Stopped.",
		"job.nothing": "Nothing to download.",
		"job.following": "{count, plural, one{# followed creator} other{# followed creators}}.",
		"job.creatorFailed": "Could not read {creator}: {error}",
		"job.commentsFailed": "Could not read the comments of “{title}”.",
		"job.postGone": "Post {id} does not exist any more.",
		"job.postForbidden": "Post {id} is not available to you.",
		"job.postFailed": "Could not read post {id}: {error}",
		"job.postQueued": "“{title}”: {count, plural, one{# file} other{# files}}",
		"job.fileFailed": "Failed: {name} {error}",
		"job.postListed": "“{title}”: {count, plural, one{# file} other{# files}} listed",
		"job.packing": "Finishing the archive…",
		"job.archiveStream": "Writing the archive to the file you picked.",
		"job.archiveParts": "Building the archive “{name}” in memory; it is saved in parts.",
		"job.archiveSaved": "Saved {name}",
		"job.archiveFailed": "Could not save the archive: {error}",
		"job.archiveCancelled": "No file picked for the archive.",
		"text.links": "Links",
		"text.comments": "Comments",
		"text.source": "Source",
		"text.restricted": "This post is for a higher plan; its text is not available.",
		"limits.history": "Last 30 days: {total}",
		"limits.noHistory": "Nothing downloaded in the last 30 days.",
		"limits.reached": "Daily download limit reached. Downloads continue tomorrow, or raise the limit in the settings.",
		"resume.title": "A download was interrupted",
		"resume.continue": "Continue",
		"notify.done": "Fanbox download finished",
		"fanCard.busy": "Fan cards are being saved already.",
		"fanCard.working": "Saving fan cards…",
		"fanCard.none": "You do not support anyone, so there are no fan cards.",
		"fanCard.notSupporter": "You are not a supporter of {creator}.",
		"fanCard.failed": "Could not make the fan card of {creator}.",
		"fanCard.done": "{count, plural, one{# fan card saved} other{# fan cards saved}}",
		"fanCard.failedCount": "{count} failed",
		"fanCard.listFailed": "Could not get the list of supported creators.",
		"settings.title": "Settings",
		"settings.description": "Changes apply at once and are shared by every fanbox.cc page.",
		"settings.search": "Search settings",
		"settings.noResults": "Nothing found for “{query}”.",
		"settings.listPlaceholder": "One per line",
		"settings.advancedBadge": "Advanced",
		"settings.tab.general": "General",
		"settings.tab.download": "Download",
		"settings.tab.content": "Content",
		"settings.tab.naming": "Names",
		"settings.tab.filters": "Filters",
		"settings.tab.history": "History",
		"settings.tab.interface": "Interface",
		"settings.tab.modules": "Modules",
		"settings.tab.about": "About",
		"modules.group.core": "Core",
		"modules.group.download": "Download",
		"modules.group.content": "Content",
		"modules.group.tools": "Tools",
		"modules.group.interface": "Interface",
		"modules.always": "Always on",
		"modules.requires": "Needs: {list}",
		"naming.tokens": "Tokens",
		"naming.tokensHint": "Click a token to add it where the cursor is in the last template you touched; Ctrl+click copies it. In a template, drag blocks to reorder them, double-click text to change it, type to add text. \"/\" starts a new folder.",
		"template.separator": "folder divider",
		"template.separatorChip": "/ folder",
		"template.separatorHint": "Starts a new folder",
		"template.remove": "Remove",
		"template.addText": "text…",
		"template.asText": "Edit as text",
		"template.asBlocks": "Edit as blocks",
		"naming.saved": "Saved templates",
		"naming.saveCurrent": "Save the current templates",
		"naming.useSaved": "Use these templates",
		"naming.deleteSaved": "Delete",
		"naming.noSaved": "None yet.",
		"naming.preview": "Preview",
		"naming.copied": "Copied {token}",
		"naming.sampleTitle": "Summer illustration",
		"naming.sampleUser": "Artist",
		"naming.token.user": "Creator name",
		"naming.token.creator_id": "Creator ID (the subdomain)",
		"naming.token.user_id": "Creator user ID",
		"naming.token.postid": "Post ID",
		"naming.token.title": "Post title",
		"naming.token.date": "Publication date",
		"naming.token.task_date": "Date of the download",
		"naming.token.index": "Number of the file in the post",
		"naming.token.name": "Original file name",
		"naming.token.ext": "Extension",
		"naming.token.tags": "Post tags",
		"naming.token.fee": "Plan price",
		"naming.token.PVA": "Counts of pictures, videos and audio",
		"history.data": "Saved data",
		"history.stats": "{files} files and {posts} posts remembered; {cache} posts cached.",
		"history.export": "Export",
		"history.import": "Import",
		"history.imported": "{count, plural, one{# entry added} other{# entries added}}",
		"history.importFailed": "This file is not a download history.",
		"history.clear": "Clear",
		"history.clearConfirm": "Forget every downloaded file and post?",
		"history.cleared": "History cleared.",
		"history.clearCache": "Clear post cache",
		"about.extension": "Extension",
		"about.userscript": "Userscript",
		"about.text": "Downloads posts, files and fan cards from pixiv FANBOX, gently: one API request at a time, with pauses.",
		"about.credits": "Based on the original by xuejianxianzun:",
		"about.exportSettings": "Export settings",
		"about.importSettings": "Import settings",
		"about.imported": "Settings imported.",
		"about.importFailed": "This file is not a settings export.",
		"about.reset": "Reset settings",
		"about.resetConfirm": "Reset every setting to its default?",
		"about.resetDone": "Settings reset.",
		"unit.s": "s",
		"unit.GiB": "GiB",
		"unit.MB": "MB",
		"unit.JPY": "JPY",
		"unit.px": "px",
		"unit.chars": "chars",
		"unit.%": "%",
		"welcome.title": "BetterFanbox is ready",
		"welcome.text": "The button at the bottom right (Alt+X) opens the panel with downloads for the current page. Settings hold palettes for the site, too.",
		"welcome.open": "Open the panel",
		"welcome.updated": "BetterFanbox updated to {version}",
		"welcome.whatsNew": "What is new",
		"theme.pickPicture": "Picture from a file…",
		"theme.pictureFailed": "Could not read the picture",
		"theme.exportStylus": "Export for Stylus",
		"theme.copyCss": "Copy CSS",
		"theme.copied": "Theme CSS copied",
		"theme.copyFailed": "Could not copy to the clipboard",
		"theme.exported": "Saved the .user.css file",
		"theme.exportFailed": "Could not save the file",
		"theme.stylusHint": "Stylus installs the exported .user.css when you open the file in the browser (allow Stylus access to file URLs), or paste the copied CSS into a new style. It is a snapshot: Fanbox renames its classes on updates, export again then.",
		"scope.title": "Which posts",
		"scope.mode.all": "All",
		"scope.mode.date": "By date",
		"scope.mode.id": "By ID",
		"scope.mode.count": "Newest",
		"scope.from": "Published from",
		"scope.to": "Published until",
		"scope.idFrom": "From ID",
		"scope.idTo": "Up to ID",
		"scope.count": "Number of newest posts",
		"scope.countUnit": "newest posts",
		"scope.preset.week": "Week",
		"scope.preset.month": "Month",
		"scope.preset.quarter": "3 months",
		"scope.preset.year": "Year",
		"scope.sum.all": "Every post. Older pages are read too.",
		"scope.sum.dateBoth": "Posts from {from} to {to}. Older pages are not requested.",
		"scope.sum.dateFrom": "Posts since {from}. Older pages are not requested.",
		"scope.sum.dateTo": "Posts up to {to}.",
		"scope.sum.idBoth": "Post IDs {from} to {to}.",
		"scope.sum.idFrom": "Post IDs from {from}.",
		"scope.sum.idTo": "Post IDs up to {to}.",
		"scope.sum.count": "{count, plural, one{The newest post} other{The newest # posts}} (per creator for followed creators).",
		"scope.filters": "{count, plural, one{+ # filter} other{+ # filters}}",
		"listed.search": "Find in the list",
		"listed.all": "Select all shown",
		"listed.count": "{picked} of {total} posts · {files} files",
		"listed.files": "{count, plural, one{# file} other{# files}}",
		"listed.save": "Save the list (JSON)",
		"panel.dragHint": "Drag to move the panel together with the button; double-click puts both back in the corner",
		"job.listedPosts": "{count, plural, one{# post listed} other{# posts listed}}",
		"job.scanPosts": "Reading posts: {read} of {total}",
		"job.scanPages": "Reading the list: page {page} of {total}",
		"job.scanPage": "Reading the list: page {page}",
		"job.scanCreator": "Creator {n} of {total}: {name}",
		"listed.countPosts": "{picked} of {total} posts · files are counted when reading",
		"listed.free": "free",
		"listed.locked": "not in your plan (cover only)",
		"resume.listTitle": "A collected list is waiting",
		"resume.listDescription": "{label}: {count, plural, one{# post} other{# posts}}",
		"resume.openList": "Open the list",
		"preview.title": "Preview",
		"preview.progress": "Example progress",
		"preview.status": "Reading posts: 8 of 12",
		"preview.download": "Download",
		"preview.list": "List only",
		"preview.postTitle": "Post title",
		"preview.files": "files",
		"preview.support": "Support",
		"preview.link": "A link",
		"color.shade": "Saturation and brightness",
		"color.hue": "Hue",
		"color.pick": "Pick a colour from the screen",
		"preload.title": "If the page still flashes white",
		"preload.description": "The script paints the theme itself as the page opens. Userscript managers sometimes start it a moment late; then a small helper style for the Stylus extension, which always starts first, removes the white flash.",
		"preload.install": "Install the style",
		"preload.update": "Update the style",
		"preload.getStylus": "Get Stylus",
		"preload.installed": "Working",
		"preload.installedHint": "Pages open in your colours straight away.",
		"preload.outdated": "New version",
		"preload.outdatedHint": "Press “Update the style” and confirm in Stylus.",
		"preload.mismatch": "Wrong palette",
		"preload.mismatchHint": "The style is set to “{style}”, your theme is “{theme}”. In Stylus open the style’s options (gear icon), pick “{theme}” and press Save.",
		"preload.stepStylus": "Install the Stylus extension, if you do not have it.",
		"preload.stepInstall": "Press “Install the style” and confirm in Stylus.",
		"preload.stepDefault": "That is all: the style is already set to your palette.",
		"preload.stepPalette": "In the style’s options (gear icon) pick the palette “{palette}” and press Save.",
		"preload.stepCustom": "In the style’s options (gear icon) pick “Custom colours” and set the same background, cards and text colours as here."
	};
	var pluralRules = new Map();
	function pluralCategory(locale, n) {
		let rules = pluralRules.get(locale);
		if (!rules) {
			try {
				rules = new Intl.PluralRules(locale);
			} catch {
				rules = new Intl.PluralRules("en");
			}
			pluralRules.set(locale, rules);
		}
		return rules.select(n);
	}
	function matchingBrace(text, open) {
		let depth = 0;
		for (let i = open; i < text.length; i++) if (text[i] === "{") depth++;
		else if (text[i] === "}" && --depth === 0) return i;
		return -1;
	}
	function pluralOptions(spec) {
		const options = new Map();
		let i = 0;
		while (i < spec.length) {
			const match = /^\s*(=\d+|[a-z]+)\s*\{/.exec(spec.slice(i));
			if (!match) break;
			const open = i + match[0].length - 1;
			const close = matchingBrace(spec, open);
			if (close < 0) break;
			options.set(match[1], spec.slice(open + 1, close));
			i = close + 1;
		}
		return options;
	}
	function formatMessage(message, params, locale) {
		if (!params || message.indexOf("{") < 0) return message;
		let out = "";
		let i = 0;
		while (i < message.length) {
			const open = message.indexOf("{", i);
			if (open < 0) {
				out += message.slice(i);
				break;
			}
			out += message.slice(i, open);
			const close = matchingBrace(message, open);
			if (close < 0) {
				out += message.slice(open);
				break;
			}
			const inner = message.slice(open + 1, close);
			const plural = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
			if (plural && plural[1] in params) {
				const n = Number(params[plural[1]]);
				const options = pluralOptions(plural[2]);
				const body = options.get(`=${n}`) ?? options.get(pluralCategory(locale, n)) ?? options.get("other") ?? "";
				out += formatMessage(body.replace(/#/g, String(params[plural[1]])), params, locale);
			} else {
				const name = inner.trim();
				out += name in params ? String(params[name]) : message.slice(open, close + 1);
			}
			i = close + 1;
		}
		return out;
	}
	var LANG_SETTING = "mod.core.lang";
	var PACKS = {
		ru: ru_default,
		ja: ja_default,
		ko: ko_default,
		"zh-CN": zh_CN_default,
		"zh-TW": zh_TW_default
	};
	var LANGUAGES = [{
		code: "en",
		name: "English"
	}, ...Object.values(PACKS).map((p) => ({
		code: p.code,
		name: p.name
	}))];
	var active$1 = "en";
	var pack = null;
	var listeners$1 = new Set();
	function resolveLanguage(setting) {
		if (setting !== "auto" && (setting === "en" || PACKS[setting])) return setting;
		const wanted = (navigator.languages?.length ? navigator.languages : [navigator.language]).filter(Boolean);
		for (const tag of wanted) {
			const lower = tag.toLowerCase();
			if (lower.startsWith("zh")) return /tw|hk|mo|hant/.test(lower) ? "zh-TW" : "zh-CN";
			const base = lower.split("-")[0];
			if (base === "en") return "en";
			if (PACKS[base]) return base;
		}
		return "en";
	}
	function getLanguage() {
		return active$1;
	}
	function reloadLanguage() {
		const setting = readRaw(LANG_SETTING);
		const next = resolveLanguage(typeof setting === "string" ? setting : "auto");
		if (next === active$1 && (next === "en" || pack)) return;
		active$1 = next;
		pack = PACKS[next] ?? null;
		[...listeners$1].forEach((fn) => fn(active$1));
	}
	function onLanguageChange(fn) {
		listeners$1.add(fn);
		return () => listeners$1.delete(fn);
	}
	function t(key, params) {
		return formatMessage(pack?.ui[key] || en[key], params, active$1);
	}
	function tx(key, fallback, params) {
		return formatMessage(pack?.ui[key] || en[key] || fallback, params, active$1);
	}
	function formatNumber(n) {
		return n.toLocaleString(active$1);
	}
	var UNITS = [
		"B",
		"KB",
		"MB",
		"GB",
		"TB"
	];
	function formatBytes(bytes) {
		let value = bytes;
		let unit = 0;
		while (value >= 1024 && unit < UNITS.length - 1) {
			value /= 1024;
			unit++;
		}
		return `${value.toFixed(unit === 0 || value >= 100 ? 0 : 1)} ${UNITS[unit]}`;
	}
	var FILE_TYPES = {
		image: [
			"jpg",
			"jpeg",
			"png",
			"gif",
			"bmp",
			"webp"
		],
		music: [
			"wav",
			"mp3",
			"flac",
			"m4a",
			"ogg"
		],
		video: [
			"mp4",
			"mov",
			"avi",
			"webm"
		],
		compressed: [
			"zip",
			"rar",
			"7z"
		],
		ps: [
			"psd",
			"clip",
			"sai",
			"kra"
		],
		other: []
	};
	var FILE_TYPE_NAMES = Object.keys(FILE_TYPES);
	function fileTypeOf(ext) {
		const lower = ext.toLowerCase();
		for (const type of FILE_TYPE_NAMES) if (FILE_TYPES[type].includes(lower)) return type;
		return "other";
	}
	var OPEN_POST_FILTER = {
		free: true,
		paid: true,
		feeMode: "off",
		fee: 0,
		idMode: "off",
		id: 0,
		dateFrom: 0,
		dateTo: 0,
		titleMust: [],
		titleNot: []
	};
	var OPEN_FILE_FILTER = {
		types: {
			image: true,
			music: true,
			video: true,
			compressed: true,
			ps: true,
			other: true
		},
		nameMust: [],
		nameNot: []
	};
	var includesAny = (text, words) => {
		const lower = text.toLowerCase();
		return words.some((w) => w && lower.includes(w.toLowerCase()));
	};
	function postSkipReason(filter, post) {
		const fee = post.feeRequired;
		if (fee > 0 ? !filter.paid : !filter.free) return "feeType";
		if (filter.feeMode !== "off") {
			if (!(filter.feeMode === ">=" ? fee >= filter.fee : filter.feeMode === "<=" ? fee <= filter.fee : fee === filter.fee)) return "feeRange";
		}
		if (filter.idMode !== "off") {
			const id = Number(post.id);
			if (filter.idMode === ">" ? !(id > filter.id) : !(id < filter.id)) return "id";
		}
		if (filter.dateFrom || filter.dateTo) {
			const time = Date.parse(post.publishedDatetime);
			if (filter.dateFrom && time < filter.dateFrom || filter.dateTo && time > filter.dateTo) return "date";
		}
		const words = filter.titleMust.filter(Boolean);
		if (words.length && !includesAny(post.title, words)) return "titleMust";
		if (includesAny(post.title, filter.titleNot)) return "titleNot";
		return null;
	}
	function fileAllowed(filter, file) {
		if (!filter.types[fileTypeOf(file.ext)]) return false;
		const must = filter.nameMust.filter(Boolean);
		if (must.length && !includesAny(file.name, must)) return false;
		if (includesAny(file.name, filter.nameNot)) return false;
		return true;
	}
	function splitWords(value) {
		return (Array.isArray(value) ? value : value.split(/[,\n]/)).map((s) => s.trim()).filter(Boolean);
	}
	var MIN_PART = 12;
	var ELLIPSIS = "…";
	function isWindows(nav = globalThis.navigator ?? {}) {
		const platform = nav.userAgentData?.platform;
		return platform ? /windows/i.test(platform) : /Windows/i.test(nav.userAgent ?? "");
	}
	var utf8Length = (text) => new TextEncoder().encode(text).length;
	function cut(text, maxChars, maxBytes = 1e400) {
		if (text.length <= maxChars && utf8Length(text) <= maxBytes) return text;
		const chars = Array.from(text);
		let out = "";
		let bytes = utf8Length(ELLIPSIS);
		for (const ch of chars) {
			const b = utf8Length(ch);
			if (out.length + ch.length + 1 > maxChars || bytes + b > maxBytes) break;
			out += ch;
			bytes += b;
		}
		return out.replace(/[\s.．]+$/u, "") + ELLIPSIS;
	}
	var RESERVED$1 = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i;
	function fitPath(path, maxPath = 0) {
		const parts = path.split("/");
		const last = parts.length - 1;
		const fileExt = /(\.[A-Za-z0-9]{1,8})$/.exec(parts[last])?.[1] ?? "";
		const stems = parts.map((p, i) => i === last && fileExt ? p.slice(0, -fileExt.length) : p);
		const extOf = (i) => i === last ? fileExt : "";
		for (let i = 0; i < stems.length; i++) {
			if (RESERVED$1.test(stems[i] + extOf(i))) stems[i] = `${stems[i]}_`;
			stems[i] = cut(stems[i], 250 - extOf(i).length, 250 - utf8Length(extOf(i)));
		}
		const total = () => stems.reduce((n, s, i) => n + s.length + extOf(i).length, 0) + last;
		if (maxPath > 0) {
			let guard = 200;
			while (total() > maxPath && guard-- > 0) {
				let longest = -1;
				for (let i = 0; i < stems.length; i++) if (stems[i].length > MIN_PART && (longest < 0 || stems[i].length > stems[longest].length)) longest = i;
				if (longest < 0) break;
				const over = total() - maxPath;
				stems[longest] = cut(stems[longest], Math.max(MIN_PART, stems[longest].length - over));
			}
		}
		return stems.map((s, i) => s + extOf(i)).join("/");
	}
	var DEFAULT_IMAGE_TEMPLATE = "fanbox/{user}/{date}-{title}/{index}";
	var DEFAULT_FILE_TEMPLATE = "fanbox/{user}/{date}-{title}/{name}";
	var DEFAULT_NAMING = {
		dateFormat: "YYYY-MM-DD",
		zeroPadding: true,
		zeroPaddingLength: 3,
		pvaStyle: "en"
	};
	var TOKENS = [
		"{user}",
		"{creator_id}",
		"{user_id}",
		"{postid}",
		"{title}",
		"{date}",
		"{task_date}",
		"{index}",
		"{name}",
		"{ext}",
		"{tags}",
		"{fee}",
		"{PVA}"
	];
	var UNSAFE = /[\u0000-\u001f\u007f-\u009f ­؀-؅؜۝܏࣢᠎ -‏‪-  ⁠-⁤⁦-⁯﷐-﷯﻿￹-￻￾￿]/g;
	var FULL_WIDTH = {
		"\\": "＼",
		"/": "／",
		":": "：",
		"?": "？",
		"\"": "＂",
		"<": "＜",
		">": "＞",
		"*": "＊",
		"|": "｜",
		"~": "～"
	};
	function safeName(text) {
		return text.replace(UNSAFE, "").replace(/[\\/:?"<>*|~]/g, (c) => FULL_WIDTH[c]);
	}
	var MONTHS = [
		"Jan",
		"Feb",
		"Mar",
		"Apr",
		"May",
		"Jun",
		"Jul",
		"Aug",
		"Sept",
		"Oct",
		"Nov",
		"Dec"
	];
	var MONTHS_LONG = [
		"January",
		"February",
		"March",
		"April",
		"May",
		"June",
		"July",
		"August",
		"September",
		"October",
		"November",
		"December"
	];
	function formatDate(input, format) {
		const d = new Date(input);
		if (Number.isNaN(d.getTime())) return "";
		const pad = (n) => String(n).padStart(2, "0");
		const parts = {
			YYYY: String(d.getFullYear()),
			YY: String(d.getFullYear()).slice(-2),
			MMMM: MONTHS_LONG[d.getMonth()],
			MMM: MONTHS[d.getMonth()],
			MM: pad(d.getMonth() + 1),
			DD: pad(d.getDate()),
			hh: pad(d.getHours()),
			mm: pad(d.getMinutes()),
			ss: pad(d.getSeconds())
		};
		return format.replace(/YYYY|YY|MMMM|MMM|MM|DD|hh|mm|ss/g, (token) => parts[token]);
	}
	function pvaText(pva, style) {
		const parts = [
			pva.P && `${pva.P}P`,
			pva.V && `${pva.V}V`,
			pva.A && `${pva.A}A`
		].filter(Boolean);
		if (!parts.length) return "";
		return style === "cjk" ? `【${parts.join("")}】` : `[${parts.join("+")}]`;
	}
	var SEPARATORS = [
		"-",
		"_",
		" ",
		",",
		"&",
		"#"
	];
	function buildFileName(template, data, options = DEFAULT_NAMING) {
		const index = String(data.index);
		const values = {
			"{postid}": data.postId,
			"{post_id}": data.postId,
			"{title}": data.title,
			"{name}": data.name,
			"{ext}": data.ext,
			"{index}": options.zeroPadding ? index.padStart(options.zeroPaddingLength, "0") : index,
			"{tags}": data.tags.join(","),
			"{date}": formatDate(data.date, options.dateFormat),
			"{task_date}": formatDate(data.taskDate, options.dateFormat),
			"{fee}": String(data.fee),
			"{user}": data.user,
			"{create_id}": data.creatorId,
			"{creator_id}": data.creatorId,
			"{uid}": data.uid,
			"{user_id}": data.uid,
			"{PVA}": pvaText(data.pva, options.pvaStyle)
		};
		let result = safeName(template || "fanbox/{user}/{date}-{title}/{index}").replace(/／/g, "/");
		for (const [token, raw] of Object.entries(values)) {
			if (!result.includes(token)) continue;
			if (raw === "") for (const sep of SEPARATORS) result = result.split(sep + token).join("");
			result = result.split(token).join(safeName(raw));
		}
		const base = result.split("/").map((part) => part.trim().replace(/^\.+/, (m) => "．".repeat(m.length)).replace(/\.+$/, (m) => "．".repeat(m.length))).filter(Boolean).join("/") || data.name || data.postId;
		return fitPath(data.ext ? `${base}.${data.ext}` : base, options.maxPath);
	}
	function isImageExt(ext) {
		return [
			"jpg",
			"jpeg",
			"png",
			"gif",
			"bmp",
			"webp"
		].includes(ext.toLowerCase());
	}
	var FILES_KEY = "pfd.history.files";
	var POSTS_KEY = "pfd.history.posts";
	var FLUSH_DELAY = 3e3;
	var files = null;
	var posts = null;
	var loading = null;
	var dirty = false;
	var timer$1 = null;
	var listeners = new Set();
	function loadHistory() {
		if (!loading) loading = (async () => {
			const storage = getPlatform().storage;
			const [storedFiles, storedPosts] = await Promise.all([storage.get(FILES_KEY), storage.get(POSTS_KEY)]);
			files = new Set(Array.isArray(storedFiles) ? storedFiles : []);
			posts = new Map(storedPosts && typeof storedPosts === "object" ? Object.entries(storedPosts) : []);
		})();
		return loading;
	}
	function changed() {
		dirty = true;
		[...listeners].forEach((fn) => fn());
		if (!timer$1) timer$1 = setTimeout(() => void flushHistory(), FLUSH_DELAY);
	}
	async function flushHistory() {
		if (timer$1) clearTimeout(timer$1);
		timer$1 = null;
		if (!dirty || !files || !posts) return;
		dirty = false;
		const storage = getPlatform().storage;
		await Promise.all([storage.set(FILES_KEY, [...files]), storage.set(POSTS_KEY, Object.fromEntries(posts))]);
	}
	function hasFile(key) {
		return files?.has(key) ?? false;
	}
	function recordFile(key) {
		if (!files || files.has(key)) return;
		files.add(key);
		changed();
	}
	function recordPost(postId, updated) {
		if (!posts || posts.get(postId) === updated) return;
		posts.set(postId, updated);
		changed();
	}
	function isPostDone(postId, updated) {
		return posts?.get(postId) === updated;
	}
	function historyStats() {
		return {
			files: files?.size ?? 0,
			posts: posts?.size ?? 0
		};
	}
	async function clearHistory() {
		await loadHistory();
		files.clear();
		posts.clear();
		changed();
		await flushHistory();
	}
	async function exportHistory() {
		await loadHistory();
		return {
			format: "pfd-history",
			version: 1,
			files: [...files],
			posts: Object.fromEntries(posts)
		};
	}
	async function importHistory(data) {
		await loadHistory();
		let added = 0;
		const addKey = (key) => {
			if (typeof key !== "string" || !key) return;
			const clean = key.replace(/^https?:\/\/[^/]+\//, "");
			if (!files.has(clean)) {
				files.add(clean);
				added++;
			}
		};
		if (Array.isArray(data)) data.forEach((item) => addKey(item?.url));
		else if (data && typeof data === "object" && data.format === "pfd-history") {
			const value = data;
			value.files?.forEach(addKey);
			for (const [id, updated] of Object.entries(value.posts ?? {})) if (typeof updated === "string") posts.set(id, updated);
		} else throw new Error("unknown history format");
		changed();
		await flushHistory();
		return added;
	}
	var KEY$1 = "pfd.limits.daily";
	var days = null;
	var timer = null;
	var today = () => {
		const d = new Date();
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	};
	async function loadLimits() {
		if (days) return;
		const stored = await getPlatform().storage.get(KEY$1);
		days = stored && typeof stored === "object" ? stored : {};
	}
	async function dailyHistory() {
		await loadLimits();
		return Object.entries(days).map(([date, bytes]) => ({
			date,
			bytes
		})).sort((a, b) => b.date.localeCompare(a.date));
	}
	function bytesToday() {
		return days?.[today()] ?? 0;
	}
	function addBytes(bytes) {
		if (!days || !(bytes > 0)) return;
		const key = today();
		days[key] = (days[key] ?? 0) + bytes;
		if (!timer) timer = setTimeout(() => {
			timer = null;
			const keep = Object.keys(days).sort().slice(-30);
			days = Object.fromEntries(keep.map((k) => [k, days[k]]));
			getPlatform().storage.set(KEY$1, days);
		}, 2e3);
	}
	function el(tag, props = {}, children = []) {
		const element = document.createElement(tag);
		for (const [key, value] of Object.entries(props)) if (key === "style" && typeof value === "object" && value !== null) Object.assign(element.style, value);
		else if (key === "dataset" && typeof value === "object" && value !== null) for (const [dataKey, dataValue] of Object.entries(value)) element.dataset[dataKey] = String(dataValue);
		else if (key.startsWith("on") && typeof value === "function") {
			const eventName = key.slice(2).toLowerCase();
			element.addEventListener(eventName, value);
		} else element[key] = value;
		children.forEach((child) => {
			if (!child) return;
			if (typeof child === "string") element.appendChild(document.createTextNode(child));
			else element.appendChild(child);
		});
		return element;
	}
	var LUCIDE = {
		"archive": "<rect width=\"20\" height=\"5\" x=\"2\" y=\"3\" rx=\"1\"/><path d=\"M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8\"/><path d=\"M10 12h4\"/>",
		"check": "<path d=\"M20 6 9 17l-5-5\"/>",
		"chevron-down": "<path d=\"m6 9 6 6 6-6\"/>",
		"chevron-left": "<path d=\"m15 18-6-6 6-6\"/>",
		"chevron-right": "<path d=\"m9 18 6-6-6-6\"/>",
		"chevron-up": "<path d=\"m18 15-6-6-6 6\"/>",
		"circle-x": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m15 9-6 6\"/><path d=\"m9 9 6 6\"/>",
		"clipboard-check": "<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\"/><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\"/><path d=\"m9 14 2 2 4-4\"/>",
		"clipboard": "<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\"/><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\"/>",
		"copy": "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\"/><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\"/>",
		"download": "<path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><polyline points=\"7 10 12 15 17 10\"/><line x1=\"12\" x2=\"12\" y1=\"15\" y2=\"3\"/>",
		"external-link": "<path d=\"M15 3h6v6\"/><path d=\"M10 14 21 3\"/><path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\"/>",
		"eye-off": "<path d=\"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49\"/><path d=\"M14.084 14.158a3 3 0 0 1-4.242-4.242\"/><path d=\"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143\"/><path d=\"m2 2 20 20\"/>",
		"eye": "<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
		"file": "<path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path d=\"M14 2v4a2 2 0 0 0 2 2h4\"/>",
		"folder-open": "<path d=\"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2\"/>",
		"folder": "<path d=\"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z\"/>",
		"folders": "<path d=\"M20 17a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.9a2 2 0 0 1-1.69-.9l-.81-1.2a2 2 0 0 0-1.67-.9H8a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2Z\"/><path d=\"M2 8v11a2 2 0 0 0 2 2h14\"/>",
		"gallery-horizontal-end": "<path d=\"M2 7v10\"/><path d=\"M6 5v14\"/><rect width=\"12\" height=\"18\" x=\"10\" y=\"3\" rx=\"2\"/>",
		"history": "<path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\"/><path d=\"M3 3v5h5\"/><path d=\"M12 7v5l4 2\"/>",
		"pipette": "<path d=\"m12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12\"/><path d=\"m18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z\"/><path d=\"m2 22 .414-.414\"/>",
		"image": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"/><circle cx=\"9\" cy=\"9\" r=\"2\"/><path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\"/>",
		"images": "<path d=\"M18 22H4a2 2 0 0 1-2-2V6\"/><path d=\"m22 13-1.296-1.296a2.41 2.41 0 0 0-3.408 0L11 18\"/><circle cx=\"12\" cy=\"8\" r=\"2\"/><rect width=\"16\" height=\"16\" x=\"6\" y=\"2\" rx=\"2\"/>",
		"info": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 16v-4\"/><path d=\"M12 8h.01\"/>",
		"key-round": "<path d=\"M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z\"/><circle cx=\"16.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\"/>",
		"languages": "<path d=\"m5 8 6 6\"/><path d=\"m4 14 6-6 2-3\"/><path d=\"M2 5h12\"/><path d=\"M7 2h1\"/><path d=\"m22 22-5-10-5 10\"/><path d=\"M14 18h6\"/>",
		"layout-grid": "<rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\"/>",
		"layout-dashboard": "<rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1\"/>",
		"corner-down-right": "<polyline points=\"15 10 20 15 15 20\"/><path d=\"M4 4v7a4 4 0 0 0 4 4h12\"/>",
		"link": "<path d=\"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71\"/><path d=\"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71\"/>",
		"list": "<path d=\"M3 12h.01\"/><path d=\"M3 18h.01\"/><path d=\"M3 6h.01\"/><path d=\"M8 12h13\"/><path d=\"M8 18h13\"/><path d=\"M8 6h13\"/>",
		"loader-circle": "<path d=\"M21 12a9 9 0 1 1-6.219-8.56\"/>",
		clock: "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>",
		"lock": "<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\"/><path d=\"M7 11V7a5 5 0 0 1 10 0v4\"/>",
		"message-square": "<path d=\"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z\"/>",
		"package": "<path d=\"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z\"/><path d=\"M12 22V12\"/><path d=\"m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7\"/><path d=\"m7.5 4.27 9 5.15\"/>",
		"panel-left-close": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M9 3v18\"/><path d=\"m16 15-3-3 3-3\"/>",
		"panel-left-open": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M9 3v18\"/><path d=\"m14 9 3 3-3 3\"/>",
		"paperclip": "<path d=\"M13.234 20.252 21 12.3\"/><path d=\"m16 6-8.414 8.586a2 2 0 0 0 0 2.828 2 2 0 0 0 2.828 0l8.414-8.586a4 4 0 0 0 0-5.656 4 4 0 0 0-5.656 0l-8.415 8.585a6 6 0 1 0 8.486 8.486\"/>",
		"play": "<polygon points=\"6 3 20 12 6 21 6 3\"/>",
		"pause": "<rect x=\"14\" y=\"4\" width=\"4\" height=\"16\" rx=\"1\"/><rect x=\"6\" y=\"4\" width=\"4\" height=\"16\" rx=\"1\"/>",
		"pin": "<path d=\"M12 17v5\"/><path d=\"M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z\"/>",
		"refresh-cw": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>",
		"search": "<circle cx=\"11\" cy=\"11\" r=\"8\"/><path d=\"m21 21-4.3-4.3\"/>",
		"repeat": "<path d=\"m17 2 4 4-4 4\"/><path d=\"M3 11v-1a4 4 0 0 1 4-4h14\"/><path d=\"m7 22-4-4 4-4\"/><path d=\"M21 13v1a4 4 0 0 1-4 4H3\"/>",
		"rotate-ccw": "<path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\"/><path d=\"M3 3v5h5\"/>",
		"settings": "<path d=\"M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
		"share-2": "<circle cx=\"18\" cy=\"5\" r=\"3\"/><circle cx=\"6\" cy=\"12\" r=\"3\"/><circle cx=\"18\" cy=\"19\" r=\"3\"/><line x1=\"8.59\" x2=\"15.42\" y1=\"13.51\" y2=\"17.49\"/><line x1=\"15.41\" x2=\"8.59\" y1=\"6.51\" y2=\"10.49\"/>",
		"sliders-horizontal": "<line x1=\"21\" x2=\"14\" y1=\"4\" y2=\"4\"/><line x1=\"10\" x2=\"3\" y1=\"4\" y2=\"4\"/><line x1=\"21\" x2=\"12\" y1=\"12\" y2=\"12\"/><line x1=\"8\" x2=\"3\" y1=\"12\" y2=\"12\"/><line x1=\"21\" x2=\"16\" y1=\"20\" y2=\"20\"/><line x1=\"12\" x2=\"3\" y1=\"20\" y2=\"20\"/><line x1=\"14\" x2=\"14\" y1=\"2\" y2=\"6\"/><line x1=\"8\" x2=\"8\" y1=\"10\" y2=\"14\"/><line x1=\"16\" x2=\"16\" y1=\"18\" y2=\"22\"/>",
		"tag": "<path d=\"M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z\"/><circle cx=\"7.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\"/>",
		"star": "<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z\"/>",
		"triangle-alert": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"/><path d=\"M12 9v4\"/><path d=\"M12 17h.01\"/>",
		"undo-2": "<path d=\"M9 14 4 9l5-5\"/><path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11\"/>",
		"user": "<circle cx=\"12\" cy=\"8\" r=\"5\"/><path d=\"M20 21a8 8 0 0 0-16 0\"/>",
		"x": "<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>",
		"bug": "<path d=\"m8 2 1.88 1.88\"/><path d=\"M14.12 3.88 16 2\"/><path d=\"M9 7.13v-1a3.003 3.003 0 1 1 6 0v1\"/><path d=\"M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6\"/><path d=\"M12 20v-9\"/><path d=\"M6.53 9C4.6 8.8 3 7.1 3 5\"/><path d=\"M6 13H2\"/><path d=\"M3 21c0-2.1 1.7-3.9 3.8-4\"/><path d=\"M20.97 5c0 2.1-1.6 3.8-3.5 4\"/><path d=\"M22 13h-4\"/><path d=\"M17.2 17c2.1.1 3.8 1.9 3.8 4\"/>",
		"code": "<polyline points=\"16 18 22 12 16 6\"/><polyline points=\"8 6 2 12 8 18\"/>",
		"database": "<ellipse cx=\"12\" cy=\"5\" rx=\"9\" ry=\"3\"/><path d=\"M3 5V19A9 3 0 0 0 21 19V5\"/><path d=\"M3 12A9 3 0 0 0 21 12\"/>",
		"github": "<path d=\"M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4\"/><path d=\"M9 18c-4.51 2-5-2-8-2\"/>",
		"heart": "<path d=\"M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z\"/>",
		"log-out": "<path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\"/><polyline points=\"16 17 21 12 16 7\"/><line x1=\"21\" x2=\"9\" y1=\"12\" y2=\"12\"/>",
		"mail": "<rect width=\"20\" height=\"16\" x=\"2\" y=\"4\" rx=\"2\"/><path d=\"m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7\"/>",
		"scroll-text": "<path d=\"M15 12h-5\"/><path d=\"M15 8h-5\"/><path d=\"M19 17V5a2 2 0 0 0-2-2H4\"/><path d=\"M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3\"/>",
		"plus": "<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>",
		"pencil": "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/><path d=\"m15 5 4 4\"/>",
		"trash-2": "<path d=\"M3 6h18\"/><path d=\"M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6\"/><path d=\"M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2\"/><line x1=\"10\" x2=\"10\" y1=\"11\" y2=\"17\"/><line x1=\"14\" x2=\"14\" y1=\"11\" y2=\"17\"/>",
		"sparkles": "<path d=\"M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z\"/><path d=\"M20 3v4\"/><path d=\"M22 5h-4\"/><path d=\"M4 17v2\"/><path d=\"M5 18H3\"/>"
	};
	function iconSvg(name, className = "pfd-icon") {
		return `<svg class="${className}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LUCIDE[name]}</svg>`;
	}
	function icon(name, className) {
		const template = document.createElement("template");
		template.innerHTML = iconSvg(name, className);
		return template.content.firstElementChild;
	}
	iconSvg("download"), iconSvg("link"), iconSvg("x"), iconSvg("check");
	function cx(...classes) {
		return classes.filter(Boolean).join(" ");
	}
	var counter = 0;
	function uid(prefix = "pfd-ui") {
		return `${prefix}-${++counter}`;
	}
	function kitIcon(name, extra) {
		return icon(name, cx("pfd-ui-icon", extra));
	}
	function resolveContent(content) {
		const value = typeof content === "function" ? content() : content;
		return Array.isArray(value) ? value : [value];
	}
	function deepActiveElement() {
		let active = document.activeElement;
		while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
		return active;
	}
	var FOCUSABLE = [
		"a[href]",
		"button:not([disabled])",
		"input:not([disabled]):not([type=\"hidden\"])",
		"select:not([disabled])",
		"textarea:not([disabled])",
		"[tabindex]:not([tabindex=\"-1\"])"
	].join(",");
	function getFocusable(container) {
		return Array.from(container.querySelectorAll(FOCUSABLE)).filter((node) => node.getClientRects().length > 0 && !node.closest("[inert]"));
	}
	function trapFocus(container, options = {}) {
		const previous = deepActiveElement();
		const onKeyDown = (event) => {
			if (event.key !== "Tab") return;
			const items = getFocusable(container);
			if (!items.length) {
				event.preventDefault();
				container.focus();
				return;
			}
			const first = items[0];
			const last = items[items.length - 1];
			const active = deepActiveElement();
			const inside = !!active && container.contains(active);
			if (event.shiftKey && (active === first || !inside)) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && (active === last || !inside)) {
				event.preventDefault();
				first.focus();
			}
		};
		container.addEventListener("keydown", onKeyDown);
		if (!container.hasAttribute("tabindex")) container.tabIndex = -1;
		requestAnimationFrame(() => {
			(options.initialFocus ?? getFocusable(container)[0] ?? container).focus({ preventScroll: true });
		});
		return () => {
			container.removeEventListener("keydown", onKeyDown);
			if (options.restoreFocus !== false && previous?.isConnected) previous.focus({ preventScroll: true });
		};
	}
	var stack = [];
	var listening = false;
	function top() {
		return stack[stack.length - 1];
	}
	function onKeyDown(event) {
		const layer = top();
		if (!layer || event.key !== "Escape" || layer.escape === false) return;
		event.stopPropagation();
		event.preventDefault();
		layer.onDismiss("escape");
	}
	function onPointerDown(event) {
		const layer = top();
		if (!layer || layer.outside === false) return;
		const path = event.composedPath();
		const inside = [layer.element, ...layer.ignore ?? []].some((node) => node && path.includes(node));
		const exempt = path.some((node) => node instanceof Element && node.hasAttribute("data-pfd-dismiss-ignore"));
		if (!inside && !exempt) layer.onDismiss("outside");
	}
	function dismissable(element, options) {
		const layer = {
			element,
			...options
		};
		stack.push(layer);
		if (!listening) {
			document.addEventListener("keydown", onKeyDown, true);
			document.addEventListener("pointerdown", onPointerDown, true);
			listening = true;
		}
		return () => {
			const index = stack.indexOf(layer);
			if (index >= 0) stack.splice(index, 1);
			if (!stack.length && listening) {
				document.removeEventListener("keydown", onKeyDown, true);
				document.removeEventListener("pointerdown", onPointerDown, true);
				listening = false;
			}
		};
	}
	var OPPOSITE = {
		top: "bottom",
		bottom: "top",
		left: "right",
		right: "left"
	};
	function computePosition(anchor, floating, { side = "bottom", align = "center", offset = 6, padding = 8 } = {}) {
		const a = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
		const w = floating.offsetWidth;
		const h = floating.offsetHeight;
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const room = {
			top: a.top - padding,
			bottom: vh - a.bottom - padding,
			left: a.left - padding,
			right: vw - a.right - padding
		};
		const need = side === "top" || side === "bottom" ? h + offset : w + offset;
		const finalSide = room[side] < need && room[OPPOSITE[side]] > room[side] ? OPPOSITE[side] : side;
		const alignAxis = (start, size, length) => align === "start" ? start : align === "end" ? start + size - length : start + (size - length) / 2;
		let x;
		let y;
		if (finalSide === "top" || finalSide === "bottom") {
			y = finalSide === "top" ? a.top - offset - h : a.bottom + offset;
			x = alignAxis(a.left, a.width, w);
		} else {
			x = finalSide === "left" ? a.left - offset - w : a.right + offset;
			y = alignAxis(a.top, a.height, h);
		}
		const clamp = (value, size, max) => Math.max(padding, Math.min(value, max - size - padding));
		return {
			x: clamp(x, w, vw),
			y: clamp(y, h, vh),
			side: finalSide
		};
	}
	function autoPosition(anchor, floating, options = {}) {
		let frame = 0;
		const update = () => {
			frame = 0;
			const { x, y, side } = computePosition(anchor, floating, options);
			Object.assign(floating.style, {
				position: "fixed",
				left: `${x}px`,
				top: `${y}px`
			});
			floating.dataset.side = side;
		};
		const schedule = () => {
			if (!frame) frame = requestAnimationFrame(update);
		};
		update();
		window.addEventListener("scroll", schedule, true);
		window.addEventListener("resize", schedule);
		return () => {
			if (frame) cancelAnimationFrame(frame);
			window.removeEventListener("scroll", schedule, true);
			window.removeEventListener("resize", schedule);
		};
	}
	var scrollLocks = 0;
	var savedOverflow = "";
	function lockScroll(lock) {
		const html = document.documentElement;
		if (lock && scrollLocks++ === 0) {
			savedOverflow = html.style.overflow;
			html.style.overflow = "hidden";
		} else if (!lock && scrollLocks > 0 && --scrollLocks === 0) html.style.overflow = savedOverflow;
	}
	function createModal(panel, options = {}) {
		const overlay = el("div", { className: "pfd-ui-overlay" });
		overlay.setAttribute("aria-hidden", "true");
		let cleanup = [];
		let opened = false;
		const close = () => {
			if (!opened) return;
			opened = false;
			cleanup.forEach((fn) => fn());
			cleanup = [];
			overlay.remove();
			panel.remove();
			lockScroll(false);
			options.onClose?.();
		};
		const open = () => {
			if (opened) return;
			opened = true;
			portal(overlay);
			portal(panel);
			lockScroll(true);
			cleanup.push(trapFocus(panel, { initialFocus: options.initialFocus }), dismissable(panel, {
				escape: options.closeOnEscape !== false,
				outside: options.closeOnOverlay !== false,
				onDismiss: close
			}));
			options.onOpen?.();
		};
		return {
			open,
			close,
			isOpen: () => opened
		};
	}
	function button(options = {}) {
		const { variant = "default", size = "default" } = options;
		const className = cx("pfd-ui-btn", `pfd-ui-btn--${variant}`, `pfd-ui-btn--size-${size}`, options.className);
		let btn;
		if ("href" in options && options.href !== void 0) {
			const link = el("a", {
				href: options.href,
				className
			});
			if (options.target) link.target = options.target;
			if (options.target === "_blank") link.rel = "noopener noreferrer";
			if (options.download) link.setAttribute("download", options.download === true ? "" : options.download);
			if (options.disabled) link.setAttribute("aria-disabled", "true");
			btn = link;
		} else {
			const o = options;
			btn = el("button", {
				type: o.type ?? "button",
				className,
				disabled: !!o.disabled
			});
		}
		if (options.id) btn.id = options.id;
		if (options.title) btn.title = options.title;
		if (options.ariaLabel) btn.setAttribute("aria-label", options.ariaLabel);
		if (options.onClick) btn.addEventListener("click", options.onClick);
		if (options.icon) btn.append(typeof options.icon === "string" ? kitIcon(options.icon) : options.icon);
		if (options.label) btn.append(el("span", { textContent: options.label }));
		if (options.iconRight) btn.append(kitIcon(options.iconRight));
		if (btn instanceof HTMLButtonElement && options.loading) setButtonLoading(btn, true);
		return btn;
	}
	function setButtonLoading(btn, loading) {
		const spinner = btn.querySelector(":scope > .pfd-ui-btn__spinner");
		if (loading && !spinner) {
			btn.dataset.wasDisabled = String(btn.disabled);
			btn.prepend(kitIcon("loader-circle", "pfd-ui-spin pfd-ui-btn__spinner"));
			btn.disabled = true;
		} else if (!loading && spinner) {
			spinner.remove();
			btn.disabled = btn.dataset.wasDisabled === "true";
			delete btn.dataset.wasDisabled;
		}
		btn.toggleAttribute("data-loading", loading);
		btn.setAttribute("aria-busy", String(loading));
	}
	function applyControlOptions(node, o) {
		if (o.id) node.id = o.id;
		if (o.name) node.name = o.name;
		if (o.value !== void 0) node.value = o.value;
		if (o.disabled) node.disabled = true;
		if (o.required) node.required = true;
		if (o.readOnly && !(node instanceof HTMLSelectElement)) node.readOnly = true;
		if (o.placeholder && !(node instanceof HTMLSelectElement)) node.placeholder = o.placeholder;
		if (o.invalid) node.setAttribute("aria-invalid", "true");
		if (o.ariaLabel) node.setAttribute("aria-label", o.ariaLabel);
		if (o.onInput) node.addEventListener("input", (e) => o.onInput(node.value, e));
		if (o.onChange) node.addEventListener("change", (e) => o.onChange(node.value, e));
	}
	function input(options = {}) {
		const node = el("input", {
			type: options.type ?? "text",
			className: cx("pfd-ui-input", options.className)
		});
		if (options.min !== void 0) node.min = String(options.min);
		if (options.max !== void 0) node.max = String(options.max);
		if (options.step !== void 0) node.step = String(options.step);
		if (options.autocomplete) node.autocomplete = options.autocomplete;
		applyControlOptions(node, options);
		return node;
	}
	function textarea(options = {}) {
		const node = el("textarea", {
			className: cx("pfd-ui-textarea", options.className),
			rows: options.rows ?? 3
		});
		if (options.resize) node.style.resize = options.resize;
		applyControlOptions(node, options);
		return node;
	}
	function select(options) {
		const node = el("select", { className: cx("pfd-ui-select", options.className) }, options.options.map((opt) => {
			const o = typeof opt === "string" ? { value: opt } : opt;
			return el("option", {
				value: o.value,
				textContent: o.label ?? o.value,
				disabled: !!o.disabled
			});
		}));
		applyControlOptions(node, options);
		return node;
	}
	function checkbox(options = {}) {
		const node = el("input", {
			type: "checkbox",
			className: cx("pfd-ui-checkbox", options.className),
			checked: !!options.checked,
			disabled: !!options.disabled
		});
		node.indeterminate = !!options.indeterminate;
		if (options.id) node.id = options.id;
		if (options.name) node.name = options.name;
		if (options.ariaLabel) node.setAttribute("aria-label", options.ariaLabel);
		if (options.onChange) node.addEventListener("change", (e) => options.onChange(node.checked, e));
		return node;
	}
	function switchControl(options = {}) {
		const node = el("button", {
			type: "button",
			className: cx("pfd-ui-switch", options.className),
			disabled: !!options.disabled
		}, [el("span", { className: "pfd-ui-switch__thumb" })]);
		node.setAttribute("role", "switch");
		if (options.id) node.id = options.id;
		if (options.ariaLabel) node.setAttribute("aria-label", options.ariaLabel);
		setSwitch(node, !!options.checked);
		node.addEventListener("click", () => {
			setSwitch(node, !isSwitchOn(node));
			options.onChange?.(isSwitchOn(node));
		});
		return node;
	}
	function isSwitchOn(node) {
		return node.getAttribute("aria-checked") === "true";
	}
	function setSwitch(node, checked) {
		node.setAttribute("aria-checked", String(checked));
		node.dataset.state = checked ? "checked" : "unchecked";
	}
	function badge(options) {
		const node = el("span", { className: cx("pfd-ui-badge", `pfd-ui-badge--${options.variant ?? "default"}`, options.className) }, [options.icon ? kitIcon(options.icon, options.iconClassName) : null, options.text]);
		if (options.title) node.title = options.title;
		return node;
	}
	function tabs(options) {
		const base = uid("pfd-ui-tabs");
		const list = el("div", { className: "pfd-ui-tabs__list" });
		list.setAttribute("role", "tablist");
		if (options.ariaLabel) list.setAttribute("aria-label", options.ariaLabel);
		const root = el("div", { className: cx("pfd-ui-tabs", options.className) }, [list]);
		const entries = options.items.map((item, i) => {
			const tab = el("button", {
				type: "button",
				id: `${base}-tab-${i}`,
				className: "pfd-ui-tabs__trigger",
				textContent: item.label,
				disabled: !!item.disabled
			});
			const panel = el("div", {
				id: `${base}-panel-${i}`,
				className: "pfd-ui-tabs__panel",
				tabIndex: 0
			});
			tab.setAttribute("role", "tab");
			tab.setAttribute("aria-controls", panel.id);
			panel.setAttribute("role", "tabpanel");
			panel.setAttribute("aria-labelledby", tab.id);
			list.append(tab);
			root.append(panel);
			return {
				item,
				tab,
				panel,
				rendered: false
			};
		});
		const select = (value, focus = false, notify = true) => {
			for (const entry of entries) {
				const active = entry.item.value === value;
				entry.tab.setAttribute("aria-selected", String(active));
				entry.tab.tabIndex = active ? 0 : -1;
				entry.tab.dataset.state = active ? "active" : "inactive";
				entry.panel.hidden = !active;
				if (active && !entry.rendered) {
					entry.panel.append(...resolveContent(entry.item.content).filter((c) => !!c));
					entry.rendered = true;
				}
				if (active && focus) entry.tab.focus();
			}
			root.dataset.value = value;
			if (notify) options.onChange?.(value);
		};
		entries.forEach(({ item, tab }) => tab.addEventListener("click", () => select(item.value)));
		list.addEventListener("keydown", (event) => {
			const enabled = entries.filter((e) => !e.item.disabled);
			const current = enabled.findIndex((e) => e.tab === event.target);
			if (current < 0) return;
			const next = {
				ArrowRight: (current + 1) % enabled.length,
				ArrowLeft: (current - 1 + enabled.length) % enabled.length,
				Home: 0,
				End: enabled.length - 1
			};
			if (!(event.key in next)) return;
			event.preventDefault();
			select(enabled[next[event.key]].item.value, true);
		});
		const initial = options.value ?? options.items.find((i) => !i.disabled)?.value;
		if (initial !== void 0) select(initial, false, false);
		return root;
	}
	function buildPanel$1(panel, options, close) {
		const id = uid("pfd-ui-dialog");
		panel.setAttribute("role", "dialog");
		panel.setAttribute("aria-modal", "true");
		panel.setAttribute("aria-labelledby", `${id}-title`);
		const desc = options.description ? el("p", {
			id: `${id}-desc`,
			className: "pfd-ui-dialog__description",
			textContent: options.description
		}) : null;
		if (desc) panel.setAttribute("aria-describedby", desc.id);
		const body = el("div", { className: "pfd-ui-dialog__body" }, options.content ? resolveContent(options.content) : []);
		const footer = el("div", { className: "pfd-ui-dialog__footer" }, options.footer ?? []);
		if (!options.footer) footer.hidden = true;
		const closeBtn = options.showClose === false ? null : el("button", {
			type: "button",
			className: "pfd-ui-dialog__close",
			onClick: close
		}, [kitIcon("x")]);
		closeBtn?.setAttribute("aria-label", t("common.close"));
		panel.append(el("div", { className: "pfd-ui-dialog__header" }, [el("h2", {
			id: `${id}-title`,
			className: "pfd-ui-dialog__title",
			textContent: options.title
		}), desc]), body, footer, ...closeBtn ? [closeBtn] : []);
		return {
			body,
			footer
		};
	}
	function dialog(options) {
		const element = el("div", { className: cx("pfd-ui-dialog", `pfd-ui-dialog--${options.size ?? "md"}`, options.className) });
		const modal = createModal(element, options);
		const { body, footer } = buildPanel$1(element, options, modal.close);
		return {
			...modal,
			element,
			body,
			footer
		};
	}
	function popover(options) {
		const { trigger } = options;
		const element = el("div", {
			id: uid("pfd-ui-popover"),
			className: cx("pfd-ui-popover", options.className)
		});
		element.setAttribute("role", "dialog");
		element.tabIndex = -1;
		if (options.ariaLabel) element.setAttribute("aria-label", options.ariaLabel);
		trigger.setAttribute("aria-haspopup", "dialog");
		trigger.setAttribute("aria-expanded", "false");
		trigger.setAttribute("aria-controls", element.id);
		let rendered = false;
		let cleanup = [];
		const close = (restoreFocus = true) => {
			if (!cleanup.length) return;
			cleanup.forEach((fn) => fn());
			cleanup = [];
			element.remove();
			trigger.setAttribute("aria-expanded", "false");
			if (restoreFocus) trigger.focus({ preventScroll: true });
			options.onOpenChange?.(false);
		};
		const open = () => {
			if (cleanup.length) return;
			if (!rendered) {
				element.append(...resolveContent(options.content).filter((c) => !!c));
				rendered = true;
			}
			portal(element);
			trigger.setAttribute("aria-expanded", "true");
			cleanup.push(autoPosition(trigger, element, {
				side: "bottom",
				align: "center",
				...options
			}), dismissable(element, {
				ignore: [trigger],
				onDismiss: (reason) => close(reason === "escape")
			}));
			requestAnimationFrame(() => (getFocusable(element)[0] ?? element).focus({ preventScroll: true }));
			options.onOpenChange?.(true);
		};
		const toggle = () => cleanup.length ? close() : open();
		trigger.addEventListener("click", toggle);
		return {
			open,
			close: () => close(),
			toggle,
			isOpen: () => cleanup.length > 0,
			element
		};
	}
	var tips = new WeakMap();
	function tooltip(target, options) {
		const existing = tips.get(target);
		if (existing) {
			existing.textContent = options.text;
			return target;
		}
		const tip = el("div", {
			id: uid("pfd-ui-tooltip"),
			className: cx("pfd-ui-tooltip", options.className),
			textContent: options.text
		});
		tip.setAttribute("role", "tooltip");
		tips.set(target, tip);
		let timer = 0;
		let anchorObserver;
		const hide = () => {
			clearTimeout(timer);
			if (!anchorObserver) return;
			anchorObserver.disconnect();
			anchorObserver = void 0;
			tip.remove();
			const otherIds = target.getAttribute("aria-describedby")?.split(/\s+/).filter((id) => id && id !== tip.id);
			if (otherIds?.length) target.setAttribute("aria-describedby", otherIds.join(" "));
			else target.removeAttribute("aria-describedby");
			document.removeEventListener("keydown", onKey, true);
		};
		const onKey = (event) => {
			if (event.key === "Escape") hide();
		};
		const show = () => {
			if (anchorObserver || !target.isConnected || !tip.textContent || !target.getClientRects().length) return;
			portal(tip);
			const { x, y, side } = computePosition(target, tip, {
				side: "top",
				offset: 6,
				...options
			});
			Object.assign(tip.style, {
				left: `${x}px`,
				top: `${y}px`
			});
			tip.dataset.side = side;
			target.setAttribute("aria-describedby", [target.getAttribute("aria-describedby"), tip.id].filter(Boolean).join(" "));
			anchorObserver = new MutationObserver(() => {
				if (!target.isConnected || !tip.isConnected) hide();
			});
			anchorObserver.observe(document, {
				childList: true,
				subtree: true
			});
			const root = target.getRootNode();
			if (root !== document) anchorObserver.observe(root, {
				childList: true,
				subtree: true
			});
			document.addEventListener("keydown", onKey, true);
		};
		const showLater = () => {
			clearTimeout(timer);
			timer = window.setTimeout(show, options.delay ?? 400);
		};
		target.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && showLater());
		target.addEventListener("pointerleave", hide);
		target.addEventListener("focusin", () => target.matches(":focus-visible") && show());
		target.addEventListener("focusout", hide);
		target.addEventListener("pointerdown", hide);
		return target;
	}
	var MAX_VISIBLE = 4;
	var ICONS = {
		success: "check",
		destructive: "circle-x",
		warning: "triangle-alert",
		loading: "loader-circle"
	};
	var region = null;
	function getRegion() {
		if (region?.isConnected) return region;
		region = el("ol", { className: "pfd-ui-toaster" });
		region.setAttribute("aria-label", t("common.notifications"));
		region.setAttribute("data-pfd-dismiss-ignore", "");
		return portal(region);
	}
	function linkButton(link, onClick) {
		const anchor = el("a", {
			href: link.href,
			target: "_blank",
			rel: "noopener noreferrer",
			className: "pfd-ui-btn pfd-ui-btn--outline pfd-ui-btn--size-sm",
			textContent: link.label
		});
		anchor.addEventListener("click", onClick);
		return anchor;
	}
	function toast(options) {
		const list = getRegion();
		const element = el("li", { className: "pfd-ui-toast" });
		let current = { ...options };
		let timer = 0;
		let remaining = 0;
		let startedAt = 0;
		const dismiss = () => {
			clearTimeout(timer);
			if (!element.isConnected) return;
			element.dataset.state = "closed";
			setTimeout(() => element.remove(), 150);
		};
		const arm = (ms) => {
			clearTimeout(timer);
			remaining = ms;
			startedAt = Date.now();
			if (ms > 0) timer = window.setTimeout(dismiss, ms);
		};
		const render = () => {
			const variant = current.variant ?? "default";
			element.className = cx("pfd-ui-toast", `pfd-ui-toast--${variant}`, current.className);
			element.setAttribute("role", variant === "destructive" ? "alert" : "status");
			element.setAttribute("aria-live", variant === "destructive" ? "assertive" : "polite");
			const iconName = ICONS[variant];
			const closeBtn = el("button", {
				type: "button",
				className: "pfd-ui-toast__close",
				onClick: dismiss
			}, [kitIcon("x")]);
			closeBtn.setAttribute("aria-label", t("common.dismiss"));
			element.replaceChildren(...[
				iconName ? kitIcon(iconName, cx("pfd-ui-toast__icon", variant === "loading" && "pfd-ui-spin")) : null,
				el("div", { className: "pfd-ui-toast__text" }, [el("div", {
					className: "pfd-ui-toast__title",
					textContent: current.title
				}), current.description ? el("div", {
					className: "pfd-ui-toast__description",
					textContent: current.description
				}) : null]),
				current.action ? el("button", {
					type: "button",
					className: "pfd-ui-btn pfd-ui-btn--outline pfd-ui-btn--size-sm",
					textContent: current.action.label,
					onClick: () => {
						current.action.onClick();
						dismiss();
					}
				}) : null,
				current.link ? linkButton(current.link, dismiss) : null,
				closeBtn
			].filter((n) => !!n));
			const fallback = variant === "loading" ? 0 : variant === "destructive" ? 6e3 : 4e3;
			arm(current.duration ?? fallback);
		};
		element.addEventListener("mouseenter", () => {
			if (!remaining) return;
			clearTimeout(timer);
			remaining = Math.max(0, remaining - (Date.now() - startedAt));
		});
		element.addEventListener("mouseleave", () => remaining && arm(remaining));
		render();
		list.prepend(element);
		Array.from(list.children).slice(MAX_VISIBLE).forEach((old) => old.remove());
		return {
			element,
			dismiss,
			update: (next) => {
				current = {
					...current,
					...next
				};
				render();
			}
		};
	}
	function progress(options = {}) {
		const node = el("div", { className: cx("pfd-ui-progress", options.className) }, [el("div", { className: "pfd-ui-progress__indicator" })]);
		node.setAttribute("role", "progressbar");
		node.setAttribute("aria-valuemin", "0");
		node.setAttribute("aria-valuemax", String(options.max ?? 100));
		if (options.ariaLabel) node.setAttribute("aria-label", options.ariaLabel);
		setProgress(node, options.value ?? null);
		return node;
	}
	function setProgress(node, value) {
		const max = Number(node.getAttribute("aria-valuemax")) || 100;
		const indicator = node.firstElementChild;
		if (value === null) {
			node.removeAttribute("aria-valuenow");
			node.dataset.state = "indeterminate";
			if (indicator) indicator.style.transform = "";
			return;
		}
		const clamped = Math.max(0, Math.min(max, value));
		node.setAttribute("aria-valuenow", String(clamped));
		node.dataset.state = clamped >= max ? "complete" : "loading";
		if (indicator) indicator.style.transform = `translateX(-${100 - clamped / max * 100}%)`;
	}
	var LIGHT_STYLE_ID = "pfd-kit-styles";
	function ensureKit() {
		if (!document.getElementById(LIGHT_STYLE_ID)) {
			const style = keepInHead(document.createElement("style"));
			style.id = LIGHT_STYLE_ID;
			style.textContent = lightDomKitStyles;
			(document.head ?? document.documentElement).prepend(style);
		}
		return getKitRoot();
	}
	var PRESETS = [
		{
			id: "dark",
			label: "Dark",
			bg: "#111113",
			surface: "#1b1b1f",
			text: "#e6e6ea",
			accent: "#3ea6ff"
		},
		{
			id: "midnight",
			label: "Midnight (OLED black)",
			bg: "#000000",
			surface: "#0d0d0f",
			text: "#e4e4e7",
			accent: "#4cc2ff"
		},
		{
			id: "dim",
			label: "Dim blue",
			bg: "#15202b",
			surface: "#1c2a38",
			text: "#e1e8ed",
			accent: "#1d9bf0"
		},
		{
			id: "nord",
			label: "Nord",
			bg: "#2e3440",
			surface: "#3b4252",
			text: "#eceff4",
			accent: "#88c0d0"
		},
		{
			id: "dusk",
			label: "Dusk (violet)",
			bg: "#17141f",
			surface: "#221d2d",
			text: "#ece6f5",
			accent: "#c084fc"
		},
		{
			id: "forest",
			label: "Forest",
			bg: "#0f1712",
			surface: "#17221b",
			text: "#e3efe6",
			accent: "#4ade80"
		},
		{
			id: "rose",
			label: "Rose",
			bg: "#1a1215",
			surface: "#251a1e",
			text: "#f3e6ea",
			accent: "#fb7185"
		},
		{
			id: "coffee",
			label: "Coffee",
			bg: "#1c1714",
			surface: "#27201b",
			text: "#efe5da",
			accent: "#f0a35e"
		},
		{
			id: "sepia",
			label: "Sepia (light)",
			bg: "#efe6d6",
			surface: "#faf5eb",
			text: "#3d3326",
			accent: "#b5651d"
		},
		{
			id: "paper",
			label: "Soft light",
			bg: "#e9ecf0",
			surface: "#f6f7f9",
			text: "#1f2328",
			accent: "#0a7fd0"
		}
	];
	var ACCENTS = {
		fanbox: "#0096fa",
		blue: "#3b82f6",
		cyan: "#06b6d4",
		green: "#22c55e",
		yellow: "#eab308",
		orange: "#f97316",
		red: "#ef4444",
		pink: "#ec4899",
		violet: "#8b5cf6"
	};
	function parseHex(hex) {
		const m = /^#?([0-9a-f]{3,8})$/i.exec(hex.trim());
		if (!m) return null;
		let h = m[1];
		if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
		if (h.length !== 6 && h.length !== 8) return null;
		const n = (i) => parseInt(h.slice(i, i + 2), 16);
		return {
			r: n(0),
			g: n(2),
			b: n(4),
			a: h.length === 8 ? n(6) / 255 : 1
		};
	}
	function luminance({ r, g, b }) {
		const lin = (c) => {
			const v = c / 255;
			return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
		};
		return .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
	}
	function isDarkPalette(base) {
		const bg = parseHex(base.bg);
		return bg ? luminance(bg) < .3 : true;
	}
	function paletteVars(base, opts = {}) {
		const dark = isDarkPalette(base);
		const mix = (a, pa, b) => `color-mix(in srgb, ${a} ${pa}%, ${b})`;
		const t = "var(--pfd-t-text)";
		const s = "var(--pfd-t-surface-solid)";
		const op = Math.min(100, Math.max(30, opts.surfaceOpacity ?? 100));
		const glass = (v) => opts.backdrop && op < 100 ? mix(v, op, "transparent") : v;
		const vars = {
			"--pfd-t-bg": base.bg,
			"--pfd-t-surface-solid": base.surface,
			"--pfd-t-text": base.text,
			"--pfd-t-accent": base.accent,
			"--pfd-t-accent-text": luminance(parseHex(base.accent) ?? {
				r: 0,
				g: 150,
				b: 250,
				a: 1
			}) > .45 ? "#111" : "#fff",
			"--pfd-t-page": opts.backdrop ? "transparent" : "var(--pfd-t-bg)",
			"--pfd-t-surface": glass(s),
			"--pfd-t-surface2": glass(mix(s, dark ? 90 : 94, t)),
			"--pfd-t-surface3": glass(mix(s, dark ? 82 : 88, t)),
			"--pfd-t-border": mix(s, dark ? 84 : 86, t),
			"--pfd-t-border-strong": mix(s, dark ? 70 : 72, t),
			"--pfd-t-muted": mix(t, dark ? 68 : 72, s),
			"--pfd-t-subtle": mix(t, dark ? 48 : 52, s),
			"--pfd-t-hover": mix(t, dark ? 7 : 5, "transparent")
		};
		return `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v};`).join("")}color-scheme:${dark ? "dark" : "light"};}`;
	}
	var NAMED = {
		white: {
			r: 255,
			g: 255,
			b: 255,
			a: 1
		},
		black: {
			r: 0,
			g: 0,
			b: 0,
			a: 1
		}
	};
	var TOKEN$1 = /#[0-9a-f]{3,8}\b|rgba?\(\s*[\d.]+%?\s*[,\s]\s*[\d.]+%?\s*[,\s]\s*[\d.]+%?\s*(?:[,/]\s*(?:[^()]|\([^()]*\))*)?\)|\b(?:white|black)\b/gi;
	function parseColor(token) {
		const lower = token.toLowerCase();
		if (NAMED[lower]) return { ...NAMED[lower] };
		if (lower.startsWith("#")) return parseHex(lower);
		const m = /^rgba?\(\s*([\d.]+)(%?)\s*[,\s]\s*([\d.]+)(%?)\s*[,\s]\s*([\d.]+)(%?)\s*(?:[,/]\s*((?:[^()]|\([^()]*\))*))?\)$/.exec(lower);
		if (!m) return null;
		const ch = (v, pct) => Math.round(pct ? parseFloat(v) * 255 / 100 : parseFloat(v));
		let a = 1;
		const alpha = m[7]?.trim();
		if (alpha && !alpha.startsWith("var(")) a = alpha.endsWith("%") ? parseFloat(alpha) / 100 : parseFloat(alpha);
		if (!Number.isFinite(a)) a = 1;
		return {
			r: ch(m[1], m[2]),
			g: ch(m[3], m[4]),
			b: ch(m[5], m[6]),
			a
		};
	}
	function hsl({ r, g, b }) {
		const R = r / 255;
		const G = g / 255;
		const B = b / 255;
		const max = Math.max(R, G, B);
		const min = Math.min(R, G, B);
		const l = (max + min) / 2;
		const d = max - min;
		let h = 0;
		if (d) {
			if (max === R) h = (G - B) / d % 6;
			else if (max === G) h = (B - R) / d + 2;
			else h = (R - G) / d + 4;
			h *= 60;
			if (h < 0) h += 360;
		}
		const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
		return {
			h,
			s,
			l,
			chroma: d
		};
	}
	var PROPS = {
		color: "text",
		fill: "text",
		stroke: "text",
		"caret-color": "text",
		"text-decoration-color": "text",
		"-webkit-text-fill-color": "text",
		"background-color": "bg",
		"background-image": "bg",
		"border-top-color": "border",
		"border-right-color": "border",
		"border-bottom-color": "border",
		"border-left-color": "border",
		"outline-color": "border",
		"column-rule-color": "border",
		"box-shadow": "shadow"
	};
	var v = (name, alpha = 1) => alpha >= .995 ? `var(--pfd-t-${name})` : `color-mix(in srgb, var(--pfd-t-${name}) ${Math.round(alpha * 100)}%, transparent)`;
	function isFanboxBlue(h, s, l) {
		return h >= 192 && h <= 216 && s > .6 && l > .3 && l < .72;
	}
	function mapColor(c, role, opts) {
		if (c.a === 0) return null;
		const { h, s, l, chroma } = hsl(c);
		if (!(chroma < .1 || s < .12)) {
			if (opts.accent && isFanboxBlue(h, s, l)) return role === "text" && l > .9 ? null : v("accent", c.a);
			if (!opts.dark) return null;
			if (role === "bg" && l > .85) return `color-mix(in srgb, hsl(${Math.round(h)} 70% 50%) ${Math.round(14 * c.a)}%, var(--pfd-t-surface-solid))`;
			if (role === "text" && l < .4) return `hsl(${Math.round(h)} ${Math.round(Math.min(s, .8) * 100)}% 70%${c.a < 1 ? ` / ${c.a}` : ""})`;
			return null;
		}
		if (c.a < 1) {
			if (l < .25) {
				if (role === "bg") return c.a >= .35 ? null : opts.dark ? v("text", Math.min(1, c.a * 1.6)) : null;
				if (role === "shadow") return opts.dark ? `rgba(0,0,0,${Math.min(1, c.a * 2).toFixed(2)})` : null;
				if (role === "border") return opts.dark ? v("text", Math.min(1, c.a * 1.4)) : null;
				return v(l < .15 ? "text" : "muted", Math.max(c.a, .5));
			}
			if (l > .85) {
				if (role === "bg") return v("surface", c.a);
				if (role === "text") return null;
				return opts.dark ? v("border", c.a) : null;
			}
		}
		switch (role) {
			case "bg":
				if (l >= .985) return v("surface");
				if (l >= .94) return v("page");
				if (l >= .86) return v("surface2");
				if (l >= .6) return v("surface3");
				return null;
			case "text":
				if (l <= .3) return v("text", c.a);
				if (l <= .55) return v("muted", c.a);
				if (l <= .8) return v("subtle", c.a);
				return null;
			case "border":
				if (l >= .8) return v("border", c.a);
				if (l >= .55) return v("border-strong", c.a);
				return null;
			case "shadow":
				if (l >= .8) return v("border", c.a);
				return opts.dark && l < .25 ? `rgba(0,0,0,${Math.min(1, c.a * 2).toFixed(2)})` : null;
		}
	}
	function mapValue(value, role, opts) {
		let changed = false;
		const out = value.replace(TOKEN$1, (token) => {
			const color = parseColor(token);
			const next = color ? mapColor(color, role, opts) : null;
			if (next === null) return token;
			changed = true;
			return next;
		});
		return changed ? out : null;
	}
	var CSS_STYLE_RULE = 1;
	var CSS_MEDIA_RULE = 4;
	var CSS_SUPPORTS_RULE = 12;
	function themeRule(rule, opts, cache) {
		const cached = cache?.get(rule);
		if (cached !== void 0) return cached;
		let out = "";
		if (rule.type === CSS_STYLE_RULE && rule.style && rule.selectorText) {
			const style = rule.style;
			let body = "";
			for (let i = 0; i < style.length; i++) {
				const prop = style[i];
				const role = PROPS[prop];
				if (!role) continue;
				const mapped = mapValue(style.getPropertyValue(prop), role, opts);
				if (mapped) body += `${prop}:${mapped} !important;`;
			}
			if (body) out = `${rule.selectorText}{${body}}`;
		} else if ((rule.type === CSS_MEDIA_RULE || rule.type === CSS_SUPPORTS_RULE) && rule.cssRules) {
			let inner = "";
			for (const child of Array.from(rule.cssRules)) inner += themeRule(child, opts, cache);
			if (inner) out = `${rule.type === CSS_MEDIA_RULE ? "@media" : "@supports"} ${rule.conditionText ?? ""}{${inner}}`;
		}
		cache?.set(rule, out);
		return out;
	}
	function pageSheets(doc) {
		const sheets = [];
		for (const sheet of Array.from(doc.styleSheets)) {
			const owner = sheet.ownerNode;
			if (owner?.id?.startsWith("pfd-") || owner?.hasAttribute?.("data-pfd")) continue;
			try {
				sheet.cssRules;
				sheets.push(sheet);
			} catch {}
		}
		return sheets;
	}
	function sheetSignature(sheets) {
		let total = 0;
		for (const sheet of sheets) try {
			total += sheet.cssRules.length;
		} catch {}
		return `${sheets.length}:${total}`;
	}
	function themeSheetRules(sheets, opts, cache) {
		const out = [];
		for (const sheet of sheets) {
			let rules;
			try {
				rules = sheet.cssRules;
			} catch {
				continue;
			}
			for (const rule of Array.from(rules)) {
				const themed = themeRule(rule, opts, cache);
				if (themed) out.push(themed);
			}
		}
		return out;
	}
	function themeSheets(sheets, opts, cache) {
		let out = "";
		for (const sheet of sheets) {
			let rules;
			try {
				rules = sheet.cssRules;
			} catch {
				continue;
			}
			for (const rule of Array.from(rules)) out += themeRule(rule, opts, cache);
		}
		return out;
	}
	var BASE_CSS = `
html{background-color:var(--pfd-t-bg)!important;scrollbar-color:var(--pfd-t-border-strong) var(--pfd-t-bg);}
body{background-color:var(--pfd-t-page)!important;color:var(--pfd-t-text);}
::selection{background:color-mix(in srgb,var(--pfd-t-accent) 40%,transparent);}
input,textarea,select{background-color:var(--pfd-t-surface2);color:var(--pfd-t-text);border-color:var(--pfd-t-border);}
input::placeholder,textarea::placeholder{color:var(--pfd-t-subtle)!important;}
a{caret-color:var(--pfd-t-accent);}
`;
	var DARK_EXTRA_CSS = `
[class*="FanboxBrand-sc-"]{filter:invert(1) hue-rotate(180deg) brightness(1.15);}
`;
	var tint = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
	function safeImageUrl(url) {
		const u = url.trim();
		if (!/^(https?:\/\/|data:image\/(png|jpe?g|gif|webp|avif);base64,)/i.test(u)) return null;
		return `url("${u.replace(/["\\\n\r]/g, (ch) => encodeURIComponent(ch))}")`;
	}
	function backdropLayers(b) {
		switch (b.kind) {
			case "aurora": return [
				`radial-gradient(60% 50% at 12% 8%, ${tint("var(--pfd-t-accent)", 32)}, transparent 70%)`,
				`radial-gradient(45% 40% at 88% 18%, ${tint("#a855f7", 26)}, transparent 70%)`,
				`radial-gradient(60% 55% at 50% 105%, ${tint("#14b8a6", 22)}, transparent 70%)`
			].join(",");
			case "sunset": return `linear-gradient(165deg, ${tint("#f97316", 22)}, ${tint("#db2777", 16)} 45%, ${tint("#7c3aed", 18)})`;
			case "ocean": return `linear-gradient(180deg, ${tint("#0ea5e9", 18)}, ${tint("#1e3a8a", 24)})`;
			case "nebula": return [
				`radial-gradient(40% 35% at 75% 25%, ${tint("#ec4899", 24)}, transparent 70%)`,
				`radial-gradient(45% 40% at 20% 70%, ${tint("#6366f1", 26)}, transparent 70%)`,
				`radial-gradient(30% 30% at 55% 55%, ${tint("var(--pfd-t-accent)", 14)}, transparent 70%)`
			].join(",");
			case "dots": return `radial-gradient(${tint("var(--pfd-t-text)", 16)} 1px, transparent 1.6px) 0 0/22px 22px`;
			case "grid": return [`linear-gradient(${tint("var(--pfd-t-text)", 7)} 1px, transparent 1px) 0 0/32px 32px`, `linear-gradient(90deg, ${tint("var(--pfd-t-text)", 7)} 1px, transparent 1px) 0 0/32px 32px`].join(",");
			case "image": {
				const url = b.image ? safeImageUrl(b.image) : null;
				if (!url) return null;
				const veil = tint("var(--pfd-t-bg)", Math.min(90, Math.max(0, b.dim ?? 40)));
				return `linear-gradient(${veil}, ${veil}), ${url} center/cover no-repeat`;
			}
			default: return null;
		}
	}
	function backdropCss(b) {
		const layers = backdropLayers(b);
		if (!layers) return "";
		const blur = b.kind === "image" ? Math.min(40, Math.max(0, b.blur ?? 0)) : 0;
		return `html::before{content:"";position:fixed;inset:${blur ? `${-blur * 2}px` : "0"};z-index:-1;pointer-events:none;background:${layers};background-color:var(--pfd-t-bg);${blur ? `filter:blur(${blur}px);` : ""}}`;
	}
	function userCss(css, name, version) {
		return `/* ==UserStyle==
@name         Fanbox: ${name}
@namespace    github.com/bropines/BetterFanbox
@version      ${version}
@description  Site theme exported from BetterFanbox. Fanbox renames its classes on updates; export again then.
@license      GPL-3.0-or-later
==/UserStyle== */

@-moz-document domain("fanbox.cc") {
${css}
}
`;
	}
	var hex = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
	function mixHex(a, b, t) {
		const x = parseColor(a) ?? {
			r: 0,
			g: 0,
			b: 0
		};
		const y = parseColor(b) ?? {
			r: 0,
			g: 0,
			b: 0
		};
		return `#${hex(x.r + (y.r - x.r) * t)}${hex(x.g + (y.g - x.g) * t)}${hex(x.b + (y.b - x.b) * t)}`;
	}
	function readableOn(color) {
		const c = parseColor(color);
		if (!c) return "#ffffff";
		const lin = (v) => {
			const s = v / 255;
			return s <= .03928 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
		};
		return .2126 * lin(c.r) + .7152 * lin(c.g) + .0722 * lin(c.b) > .4 ? "#111111" : "#ffffff";
	}
	function accentTokens(accent, muted) {
		const on = readableOn(accent);
		return {
			"--pfd-primary": accent,
			"--pfd-primary-foreground": on,
			"--pfd-ring": accent,
			...kitIconTokens(on, muted)
		};
	}
	function paletteTokens(p) {
		const dark = isDarkPalette(p);
		const soft = mixHex(p.surface, p.text, dark ? .1 : .07);
		const border = mixHex(p.surface, p.text, dark ? .16 : .13);
		const muted = mixHex(p.text, p.bg, .38);
		return {
			"--pfd-background": p.bg,
			"--pfd-foreground": p.text,
			"--pfd-card": p.surface,
			"--pfd-card-foreground": p.text,
			"--pfd-popover": p.surface,
			"--pfd-popover-foreground": p.text,
			"--pfd-secondary": soft,
			"--pfd-secondary-foreground": p.text,
			"--pfd-muted": soft,
			"--pfd-muted-foreground": muted,
			"--pfd-accent": soft,
			"--pfd-accent-foreground": p.text,
			"--pfd-border": border,
			"--pfd-input": border,
			...accentTokens(p.accent, muted)
		};
	}
	var sitePalette = null;
	function setSitePalette(palette) {
		sitePalette = palette;
	}
	function getSitePalette() {
		return sitePalette;
	}
	var forced = "auto";
	function setMotionPreference(value) {
		forced = value;
	}
	function motionEnabled() {
		if (forced === "off") return false;
		if (forced === "on") return true;
		return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
	}
	var SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
	var EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
	var EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";
	function animate(el, keyframes, options) {
		if (!motionEnabled() || typeof el.animate !== "function") return Promise.resolve();
		const animation = el.animate(keyframes, options);
		const duration = typeof options.duration === "number" ? options.duration : 300;
		return new Promise((resolve) => {
			const done = () => {
				clearTimeout(timer);
				resolve();
			};
			const timer = setTimeout(done, duration + (Number(options.delay) || 0) + 80);
			animation.finished.then(done, done);
		});
	}
	function popIn(el, origin = "bottom right") {
		el.style.transformOrigin = origin;
		return animate(el, [{
			opacity: 0,
			transform: "translateY(8px) scale(0.94)"
		}, {
			opacity: 1,
			transform: "none"
		}], {
			duration: 320,
			easing: SPRING
		});
	}
	function popOut(el) {
		return animate(el, [{
			opacity: 1,
			transform: "none"
		}, {
			opacity: 0,
			transform: "translateY(6px) scale(0.96)"
		}], {
			duration: 160,
			easing: EASE_IN,
			fill: "forwards"
		});
	}
	function enterRow(el) {
		animate(el, [{
			opacity: 0,
			transform: "translateY(-10px) scale(0.98)",
			filter: "blur(2px)"
		}, {
			opacity: 1,
			transform: "none",
			filter: "none"
		}], {
			duration: 260,
			easing: EASE_OUT
		});
	}
	function rollNumber(el, value) {
		if (el.textContent === value) return;
		el.textContent = value;
		animate(el, [{
			transform: "translateY(35%)",
			opacity: .4
		}, {
			transform: "none",
			opacity: 1
		}], {
			duration: 180,
			easing: EASE_OUT
		});
	}
	function pressFeedback(el) {
		animate(el, [
			{ transform: "scale(1)" },
			{ transform: "scale(0.96)" },
			{ transform: "scale(1)" }
		], {
			duration: 180,
			easing: EASE_OUT
		});
	}
	function bump(el) {
		animate(el, [
			{ transform: "scale(1)" },
			{ transform: "scale(1.18)" },
			{ transform: "scale(1)" }
		], {
			duration: 360,
			easing: SPRING
		});
	}
	function paletteSwatch(p) {
		const node = el("span", { className: "pfd-sw pfd-sw-pal" });
		node.style.background = `linear-gradient(90deg, ${p.bg} 0 42%, ${p.surface} 42% 76%, ${p.accent} 76%)`;
		return node;
	}
	function splitSwatch(light, dark) {
		const node = el("span", { className: "pfd-sw" });
		node.style.background = `linear-gradient(135deg, ${light} 0 50%, ${dark} 50%)`;
		return node;
	}
	function colorDot(color) {
		const node = el("span", { className: "pfd-sw-dot" });
		if (color) node.style.background = color;
		else node.classList.add("pfd-sw-dot--none");
		return node;
	}
	function glyph(text) {
		return el("span", { className: "pfd-sw-text" }, [text]);
	}
	function cornerSample(radius) {
		const node = el("span", { className: "pfd-sw-corner" });
		node.style.borderRadius = radius;
		return node;
	}
	function dockSample(size, color, fg) {
		const px = Math.round(size * .5);
		const node = el("span", { className: "pfd-sw-dock" }, [kitIcon("download")]);
		node.style.width = node.style.height = `${px}px`;
		if (color) node.style.background = color;
		if (fg) node.style.color = fg;
		return node;
	}
	function cornerOfScreen(side) {
		return el("span", { className: "pfd-sw-screen" }, [el("span", { className: `pfd-sw-screen__dot pfd-sw-screen__dot--${side}` })]);
	}
	function setThemeVars(node, base, opts = {}) {
		const css = paletteVars(base, opts);
		node.style.cssText += css.slice(css.indexOf("{") + 1, css.lastIndexOf("}"));
	}
	function backdropSample(base, b) {
		const node = el("span", { className: "pfd-sw pfd-sw-backdrop" });
		setThemeVars(node, base);
		const layers = backdropLayers(b);
		node.style.background = layers ? b.kind === "image" ? `${layers}, ${base.bg}` : `${layers}, ${layers}, ${base.bg}` : base.bg;
		if (!layers && b.kind === "image") node.append(kitIcon("image"));
		return node;
	}
	function panelPreview() {
		const bar = progress({
			value: 62,
			ariaLabel: t("preview.progress")
		});
		const panel = el("div", { className: "pfd-lookpv__panel" }, [
			el("div", { className: "pfd-lookpv__head" }, [el("b", {}, ["BetterFanbox"]), kitIcon("x")]),
			el("div", { className: "pfd-lookpv__line" }, [t("preview.status")]),
			bar,
			el("div", { className: "pfd-lookpv__actions" }, [button({
				icon: "download",
				size: "sm",
				label: t("preview.download")
			}), button({
				variant: "outline",
				size: "sm",
				label: t("preview.list")
			})])
		]);
		for (const b of panel.querySelectorAll("button")) b.tabIndex = -1;
		const node = el("div", { className: "pfd-mock pfd-lookpv" }, [panel, el("span", { className: "pfd-lookpv__dock" }, [kitIcon("download")])]);
		node.setAttribute("aria-hidden", "true");
		return node;
	}
	function sitePreview(base, b, surfaceOpacity) {
		const layers = backdropLayers(b);
		const page = el("div", { className: "pfd-mock pfd-sitepv" });
		setThemeVars(page, base, {
			backdrop: !!layers,
			surfaceOpacity
		});
		const back = el("div", { className: "pfd-sitepv__back" });
		back.style.background = layers ? `${layers}, ${base.bg}` : base.bg;
		if (b.kind === "image" && b.blur) back.style.filter = `blur(${Math.min(40, b.blur) / 3}px)`;
		const line = (w, cls = "") => {
			const n = el("span", { className: `pfd-sitepv__line ${cls}` });
			n.style.width = `${w}%`;
			return n;
		};
		page.append(back, el("div", { className: "pfd-sitepv__bar" }, [
			el("span", { className: "pfd-sitepv__logo" }),
			line(28),
			el("span", { className: "pfd-sitepv__avatar" })
		]), el("div", { className: "pfd-sitepv__card" }, [
			el("div", { className: "pfd-sitepv__title" }, [t("preview.postTitle")]),
			el("div", { className: "pfd-sitepv__meta" }, ["2026-11-27 · 12 ", t("preview.files")]),
			el("div", { className: "pfd-sitepv__image" }),
			line(92),
			line(76),
			line(54, "pfd-sitepv__line--muted"),
			el("div", { className: "pfd-sitepv__actions" }, [el("span", { className: "pfd-sitepv__btn" }, [t("preview.support")]), el("span", { className: "pfd-sitepv__link" }, [t("preview.link")])])
		]));
		page.setAttribute("aria-hidden", "true");
		return page;
	}
	function previewBlock(content) {
		return el("div", { className: "pfd-set pfd-set--stack" }, [el("div", { className: "pfd-mock__caption" }, [t("preview.title")]), content]);
	}
	var Emitter = class {
		handlers = new Map();
		on(event, fn) {
			let set = this.handlers.get(event);
			if (!set) this.handlers.set(event, set = new Set());
			set.add(fn);
			return () => set.delete(fn);
		}
		emit(event, payload) {
			[...this.handlers.get(event) ?? []].forEach((fn) => {
				try {
					fn(payload);
				} catch (error) {
					console.error(`[PFD] ${String(event)} handler failed:`, error);
				}
			});
		}
	};
	var sleep = (ms, signal) => new Promise((resolve) => {
		if (signal?.aborted) return resolve();
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener("abort", () => {
			clearTimeout(timer);
			resolve();
		}, { once: true });
	});
	var actions = new Map();
	var actionEvents = new Emitter();
	function registerAction(action) {
		actions.set(action.id, action);
		actionEvents.emit("change", void 0);
	}
	function actionsFor(page) {
		return [...actions.values()].filter((a) => isModuleEnabled(a.moduleId) && a.pages.includes(page.kind) && (a.available?.(page) ?? true)).sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
	}
	var u8 = Uint8Array;
	var u16 = Uint16Array;
	var i32 = Int32Array;
	var fleb = new u8([
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		2,
		2,
		2,
		2,
		3,
		3,
		3,
		3,
		4,
		4,
		4,
		4,
		5,
		5,
		5,
		5,
		0,
		0,
		0,
		0
	]);
	var fdeb = new u8([
		0,
		0,
		0,
		0,
		1,
		1,
		2,
		2,
		3,
		3,
		4,
		4,
		5,
		5,
		6,
		6,
		7,
		7,
		8,
		8,
		9,
		9,
		10,
		10,
		11,
		11,
		12,
		12,
		13,
		13,
		0,
		0
	]);
	var clim = new u8([
		16,
		17,
		18,
		0,
		8,
		7,
		9,
		6,
		10,
		5,
		11,
		4,
		12,
		3,
		13,
		2,
		14,
		1,
		15
	]);
	var freb = function(eb, start) {
		var b = new u16(31);
		for (var i = 0; i < 31; ++i) b[i] = start += 1 << eb[i - 1];
		var r = new i32(b[30]);
		for (var i = 1; i < 30; ++i) for (var j = b[i]; j < b[i + 1]; ++j) r[j] = j - b[i] << 5 | i;
		return {
			b,
			r
		};
	};
	var _a = freb(fleb, 2);
	var fl = _a.b;
	var revfl = _a.r;
	fl[28] = 258, revfl[258] = 28;
	var _b = freb(fdeb, 0);
	_b.b;
	var revfd = _b.r;
	var rev = new u16(32768);
	for (var i = 0; i < 32768; ++i) {
		var x = (i & 43690) >> 1 | (i & 21845) << 1;
		x = (x & 52428) >> 2 | (x & 13107) << 2;
		x = (x & 61680) >> 4 | (x & 3855) << 4;
		rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
	}
	var hMap = (function(cd, mb, r) {
		var s = cd.length;
		var i = 0;
		var l = new u16(mb);
		for (; i < s; ++i) if (cd[i]) ++l[cd[i] - 1];
		var le = new u16(mb);
		for (i = 1; i < mb; ++i) le[i] = le[i - 1] + l[i - 1] << 1;
		var co;
		if (r) {
			co = new u16(1 << mb);
			var rvb = 15 - mb;
			for (i = 0; i < s; ++i) if (cd[i]) {
				var sv = i << 4 | cd[i];
				var r_1 = mb - cd[i];
				var v = le[cd[i] - 1]++ << r_1;
				for (var m = v | (1 << r_1) - 1; v <= m; ++v) co[rev[v] >> rvb] = sv;
			}
		} else {
			co = new u16(s);
			for (i = 0; i < s; ++i) if (cd[i]) co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
		}
		return co;
	});
	var flt = new u8(288);
	for (var i = 0; i < 144; ++i) flt[i] = 8;
	for (var i = 144; i < 256; ++i) flt[i] = 9;
	for (var i = 256; i < 280; ++i) flt[i] = 7;
	for (var i = 280; i < 288; ++i) flt[i] = 8;
	var fdt = new u8(32);
	for (var i = 0; i < 32; ++i) fdt[i] = 5;
	var flm = hMap(flt, 9, 0);
	var fdm = hMap(fdt, 5, 0);
	var shft = function(p) {
		return (p + 7) / 8 | 0;
	};
	var slc = function(v, s, e) {
		if (s == null || s < 0) s = 0;
		if (e == null || e > v.length) e = v.length;
		return new u8(v.subarray(s, e));
	};
	var ec = [
		"unexpected EOF",
		"invalid block type",
		"invalid length/literal",
		"invalid distance",
		"stream finished",
		"no stream handler",
		,
		"no callback",
		"invalid UTF-8 data",
		"extra field too long",
		"date not in range 1980-2099",
		"filename too long",
		"stream finishing",
		"invalid zip data"
	];
	var err = function(ind, msg, nt) {
		var e = new Error(msg || ec[ind]);
		e.code = ind;
		if (Error.captureStackTrace) Error.captureStackTrace(e, err);
		if (!nt) throw e;
		return e;
	};
	var wbits = function(d, p, v) {
		v <<= p & 7;
		var o = p / 8 | 0;
		d[o] |= v;
		d[o + 1] |= v >> 8;
	};
	var wbits16 = function(d, p, v) {
		v <<= p & 7;
		var o = p / 8 | 0;
		d[o] |= v;
		d[o + 1] |= v >> 8;
		d[o + 2] |= v >> 16;
	};
	var hTree = function(d, mb) {
		var t = [];
		for (var i = 0; i < d.length; ++i) if (d[i]) t.push({
			s: i,
			f: d[i]
		});
		var s = t.length;
		var t2 = t.slice();
		if (!s) return {
			t: et,
			l: 0
		};
		if (s == 1) {
			var v = new u8(t[0].s + 1);
			v[t[0].s] = 1;
			return {
				t: v,
				l: 1
			};
		}
		t.sort(function(a, b) {
			return a.f - b.f;
		});
		t.push({
			s: -1,
			f: 25001
		});
		var l = t[0], r = t[1], i0 = 0, i1 = 1, i2 = 2;
		t[0] = {
			s: -1,
			f: l.f + r.f,
			l,
			r
		};
		while (i1 != s - 1) {
			l = t[t[i0].f < t[i2].f ? i0++ : i2++];
			r = t[i0 != i1 && t[i0].f < t[i2].f ? i0++ : i2++];
			t[i1++] = {
				s: -1,
				f: l.f + r.f,
				l,
				r
			};
		}
		var maxSym = t2[0].s;
		for (var i = 1; i < s; ++i) if (t2[i].s > maxSym) maxSym = t2[i].s;
		var tr = new u16(maxSym + 1);
		var mbt = ln(t[i1 - 1], tr, 0);
		if (mbt > mb) {
			var i = 0, dt = 0;
			var lft = mbt - mb, cst = 1 << lft;
			t2.sort(function(a, b) {
				return tr[b.s] - tr[a.s] || a.f - b.f;
			});
			for (; i < s; ++i) {
				var i2_1 = t2[i].s;
				if (tr[i2_1] > mb) {
					dt += cst - (1 << mbt - tr[i2_1]);
					tr[i2_1] = mb;
				} else break;
			}
			dt >>= lft;
			while (dt > 0) {
				var i2_2 = t2[i].s;
				if (tr[i2_2] < mb) dt -= 1 << mb - tr[i2_2]++ - 1;
				else ++i;
			}
			for (; i >= 0 && dt; --i) {
				var i2_3 = t2[i].s;
				if (tr[i2_3] == mb) {
					--tr[i2_3];
					++dt;
				}
			}
			mbt = mb;
		}
		return {
			t: new u8(tr),
			l: mbt
		};
	};
	var ln = function(n, l, d) {
		return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
	};
	var lc = function(c) {
		var s = c.length;
		while (s && !c[--s]);
		var cl = new u16(++s);
		var cli = 0, cln = c[0], cls = 1;
		var w = function(v) {
			cl[cli++] = v;
		};
		for (var i = 1; i <= s; ++i) if (c[i] == cln && i != s) ++cls;
		else {
			if (!cln && cls > 2) {
				for (; cls > 138; cls -= 138) w(32754);
				if (cls > 2) {
					w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
					cls = 0;
				}
			} else if (cls > 3) {
				w(cln), --cls;
				for (; cls > 6; cls -= 6) w(8304);
				if (cls > 2) w(cls - 3 << 5 | 8208), cls = 0;
			}
			while (cls--) w(cln);
			cls = 1;
			cln = c[i];
		}
		return {
			c: cl.subarray(0, cli),
			n: s
		};
	};
	var clen = function(cf, cl) {
		var l = 0;
		for (var i = 0; i < cl.length; ++i) l += cf[i] * cl[i];
		return l;
	};
	var wfblk = function(out, pos, dat) {
		var s = dat.length;
		var o = shft(pos + 2);
		out[o] = s & 255;
		out[o + 1] = s >> 8;
		out[o + 2] = out[o] ^ 255;
		out[o + 3] = out[o + 1] ^ 255;
		for (var i = 0; i < s; ++i) out[o + i + 4] = dat[i];
		return (o + 4 + s) * 8;
	};
	var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
		wbits(out, p++, final);
		++lf[256];
		var _a = hTree(lf, 15), dlt = _a.t, mlb = _a.l;
		var _b = hTree(df, 15), ddt = _b.t, mdb = _b.l;
		var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
		var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
		var lcfreq = new u16(19);
		for (var i = 0; i < lclt.length; ++i) ++lcfreq[lclt[i] & 31];
		for (var i = 0; i < lcdt.length; ++i) ++lcfreq[lcdt[i] & 31];
		var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
		var nlcc = 19;
		for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc);
		var flen = bl + 5 << 3;
		var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
		var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
		if (bs >= 0 && flen <= ftlen && flen <= dtlen) return wfblk(out, p, dat.subarray(bs, bs + bl));
		var lm, ll, dm, dl;
		wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
		if (dtlen < ftlen) {
			lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
			var llm = hMap(lct, mlcb, 0);
			wbits(out, p, nlc - 257);
			wbits(out, p + 5, ndc - 1);
			wbits(out, p + 10, nlcc - 4);
			p += 14;
			for (var i = 0; i < nlcc; ++i) wbits(out, p + 3 * i, lct[clim[i]]);
			p += 3 * nlcc;
			var lcts = [lclt, lcdt];
			for (var it = 0; it < 2; ++it) {
				var clct = lcts[it];
				for (var i = 0; i < clct.length; ++i) {
					var len = clct[i] & 31;
					wbits(out, p, llm[len]), p += lct[len];
					if (len > 15) wbits(out, p, clct[i] >> 5 & 127), p += clct[i] >> 12;
				}
			}
		} else lm = flm, ll = flt, dm = fdm, dl = fdt;
		for (var i = 0; i < li; ++i) {
			var sym = syms[i];
			if (sym > 255) {
				var len = sym >> 18 & 31;
				wbits16(out, p, lm[len + 257]), p += ll[len + 257];
				if (len > 7) wbits(out, p, sym >> 23 & 31), p += fleb[len];
				var dst = sym & 31;
				wbits16(out, p, dm[dst]), p += dl[dst];
				if (dst > 3) wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
			} else wbits16(out, p, lm[sym]), p += ll[sym];
		}
		wbits16(out, p, lm[256]);
		return p + ll[256];
	};
	var deo = new i32([
		65540,
		131080,
		131088,
		131104,
		262176,
		1048704,
		1048832,
		2114560,
		2117632
	]);
	var et = new u8(0);
	var dflt = function(dat, lvl, plvl, pre, post, st) {
		var s = st.z || dat.length;
		var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
		var w = o.subarray(pre, o.length - post);
		var lst = st.l;
		var pos = (st.r || 0) & 7;
		if (lvl) {
			if (pos) w[0] = st.r >> 3;
			var opt = deo[lvl - 1];
			var n = opt >> 13, c = opt & 8191;
			var msk_1 = (1 << plvl) - 1;
			var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
			var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
			var hsh = function(i) {
				return (dat[i] ^ dat[i + 1] << bs1_1 ^ dat[i + 2] << bs2_1) & msk_1;
			};
			var syms = new i32(25e3);
			var lf = new u16(288), df = new u16(32);
			var lc_1 = 0, eb = 0, i = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
			for (; i + 2 < s; ++i) {
				var hv = hsh(i);
				var imod = i & 32767, pimod = head[hv];
				prev[imod] = pimod;
				head[hv] = imod;
				if (wi <= i) {
					var rem = s - i;
					if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
						pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i - bs, pos);
						li = lc_1 = eb = 0, bs = i;
						for (var j = 0; j < 286; ++j) lf[j] = 0;
						for (var j = 0; j < 30; ++j) df[j] = 0;
					}
					var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
					if (rem > 2 && hv == hsh(i - dif)) {
						var maxn = Math.min(n, rem) - 1;
						var maxd = Math.min(32767, i);
						var ml = Math.min(258, rem);
						while (dif <= maxd && --ch_1 && imod != pimod) {
							if (dat[i + l] == dat[i + l - dif]) {
								var nl = 0;
								for (; nl < ml && dat[i + nl] == dat[i + nl - dif]; ++nl);
								if (nl > l) {
									l = nl, d = dif;
									if (nl > maxn) break;
									var mmd = Math.min(dif, nl - 2);
									var md = 0;
									for (var j = 0; j < mmd; ++j) {
										var ti = i - dif + j & 32767;
										var cd = ti - prev[ti] & 32767;
										if (cd > md) md = cd, pimod = ti;
									}
								}
							}
							imod = pimod, pimod = prev[imod];
							dif += imod - pimod & 32767;
						}
					}
					if (d) {
						syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
						var lin = revfl[l] & 31, din = revfd[d] & 31;
						eb += fleb[lin] + fdeb[din];
						++lf[257 + lin];
						++df[din];
						wi = i + l;
						++lc_1;
					} else {
						syms[li++] = dat[i];
						++lf[dat[i]];
					}
				}
			}
			for (i = Math.max(i, wi); i < s; ++i) {
				syms[li++] = dat[i];
				++lf[dat[i]];
			}
			pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i - bs, pos);
			if (!lst) {
				st.r = pos & 7 | w[pos / 8 | 0] << 3;
				pos -= 7;
				st.h = head, st.p = prev, st.i = i, st.w = wi;
			}
		} else {
			for (var i = st.w || 0; i < s + lst; i += 65535) {
				var e = i + 65535;
				if (e >= s) {
					w[pos / 8 | 0] = lst;
					e = s;
				}
				pos = wfblk(w, pos + 1, dat.subarray(i, e));
			}
			st.i = s;
		}
		return slc(o, 0, pre + shft(pos) + post);
	};
	var crct = (function() {
		var t = new Int32Array(256);
		for (var i = 0; i < 256; ++i) {
			var c = i, k = 9;
			while (--k) c = (c & 1 && -306674912) ^ c >>> 1;
			t[i] = c;
		}
		return t;
	})();
	var crc = function() {
		var c = -1;
		return {
			p: function(d) {
				var cr = c;
				for (var i = 0; i < d.length; ++i) cr = crct[cr & 255 ^ d[i]] ^ cr >>> 8;
				c = cr;
			},
			d: function() {
				return ~c;
			}
		};
	};
	var dopt = function(dat, opt, pre, post, st) {
		if (!st) {
			st = { l: 1 };
			if (opt.dictionary) {
				var dict = opt.dictionary.subarray(-32768);
				var newDat = new u8(dict.length + dat.length);
				newDat.set(dict);
				newDat.set(dat, dict.length);
				dat = newDat;
				st.w = dict.length;
			}
		}
		return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
	};
	var mrg = function(a, b) {
		var o = {};
		for (var k in a) o[k] = a[k];
		for (var k in b) o[k] = b[k];
		return o;
	};
	var wbytes = function(d, b, v) {
		for (; v; ++b) d[b] = v, v >>>= 8;
	};
	function deflateSync(data, opts) {
		return dopt(data, opts || {}, 0, 0);
	}
	var fltn = function(d, p, t, o) {
		for (var k in d) {
			var val = d[k], n = p + k, op = o;
			if (Array.isArray(val)) op = mrg(o, val[1]), val = val[0];
			if (ArrayBuffer.isView(val)) t[n] = [val, op];
			else {
				t[n += "/"] = [new u8(0), op];
				fltn(val, n, t, o);
			}
		}
	};
	var te = typeof TextEncoder != "undefined" && new TextEncoder();
	var td = typeof TextDecoder != "undefined" && new TextDecoder();
	try {
		td.decode(et, { stream: true });
	} catch (e) {}
	function strToU8(str, latin1) {
		if (latin1) {
			var ar_1 = new u8(str.length);
			for (var i = 0; i < str.length; ++i) ar_1[i] = str.charCodeAt(i);
			return ar_1;
		}
		if (te) return te.encode(str);
		var l = str.length;
		var ar = new u8(str.length + (str.length >> 1));
		var ai = 0;
		var w = function(v) {
			ar[ai++] = v;
		};
		for (var i = 0; i < l; ++i) {
			if (ai + 5 > ar.length) {
				var n = new u8(ai + 8 + (l - i << 1));
				n.set(ar);
				ar = n;
			}
			var c = str.charCodeAt(i);
			if (c < 128 || latin1) w(c);
			else if (c < 2048) w(192 | c >> 6), w(128 | c & 63);
			else if (c > 55295 && c < 57344) c = 65536 + (c & 0xffc00) | str.charCodeAt(++i) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
			else w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
		}
		return slc(ar, 0, ai);
	}
	var exfl = function(ex) {
		var le = 0;
		if (ex) for (var k in ex) {
			var l = ex[k].length;
			if (l > 65535) err(9);
			le += l + 4;
		}
		return le;
	};
	var wzh = function(d, b, f, fn, u, c, ce, co) {
		var fl = fn.length, ex = f.extra, col = co && co.length;
		var exl = exfl(ex);
		wbytes(d, b, ce != null ? 33639248 : 67324752), b += 4;
		if (ce != null) d[b++] = 20, d[b++] = f.os;
		d[b] = 20, b += 2;
		d[b++] = f.flag << 1 | (c < 0 && 8), d[b++] = u && 8;
		d[b++] = f.compression & 255, d[b++] = f.compression >> 8;
		var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
		if (y < 0 || y > 119) err(10);
		wbytes(d, b, y << 25 | dt.getMonth() + 1 << 21 | dt.getDate() << 16 | dt.getHours() << 11 | dt.getMinutes() << 5 | dt.getSeconds() >> 1), b += 4;
		if (c != -1) {
			wbytes(d, b, f.crc);
			wbytes(d, b + 4, c < 0 ? -c - 2 : c);
			wbytes(d, b + 8, f.size);
		}
		wbytes(d, b + 12, fl);
		wbytes(d, b + 14, exl), b += 16;
		if (ce != null) {
			wbytes(d, b, col);
			wbytes(d, b + 6, f.attrs);
			wbytes(d, b + 10, ce), b += 14;
		}
		d.set(fn, b);
		b += fl;
		if (exl) for (var k in ex) {
			var exf = ex[k], l = exf.length;
			wbytes(d, b, +k);
			wbytes(d, b + 2, l);
			d.set(exf, b + 4), b += 4 + l;
		}
		if (col) d.set(co, b), b += col;
		return b;
	};
	var wzf = function(o, b, c, d, e) {
		wbytes(o, b, 0x6054b50);
		wbytes(o, b + 8, c);
		wbytes(o, b + 10, c);
		wbytes(o, b + 12, d);
		wbytes(o, b + 16, e);
	};
	var ZipPassThrough = function() {
		function ZipPassThrough(filename) {
			this.filename = filename;
			this.c = crc();
			this.size = 0;
			this.compression = 0;
		}
		ZipPassThrough.prototype.process = function(chunk, final) {
			this.ondata(null, chunk, final);
		};
		ZipPassThrough.prototype.push = function(chunk, final) {
			if (!this.ondata) err(5);
			this.c.p(chunk);
			this.size += chunk.length;
			if (final) this.crc = this.c.d();
			this.process(chunk, final || false);
		};
		return ZipPassThrough;
	}();
	var Zip = function() {
		function Zip(cb) {
			this.ondata = cb;
			this.u = [];
			this.d = 1;
		}
		Zip.prototype.add = function(file) {
			var _this = this;
			if (!this.ondata) err(5);
			if (this.d & 2) this.ondata(err(4 + (this.d & 1) * 8, 0, 1), null, false);
			else {
				var f = strToU8(file.filename), fl_1 = f.length;
				var com = file.comment, o = com && strToU8(com);
				var u = fl_1 != file.filename.length || o && com.length != o.length;
				var hl_1 = fl_1 + exfl(file.extra) + 30;
				if (fl_1 > 65535) this.ondata(err(11, 0, 1), null, false);
				var header = new u8(hl_1);
				wzh(header, 0, file, f, u, -1);
				var chks_1 = [header];
				var pAll_1 = function() {
					for (var _i = 0, chks_2 = chks_1; _i < chks_2.length; _i++) {
						var chk = chks_2[_i];
						_this.ondata(null, chk, false);
					}
					chks_1 = [];
				};
				var tr_1 = this.d;
				this.d = 0;
				var ind_1 = this.u.length;
				var uf_1 = mrg(file, {
					f,
					u,
					o,
					t: function() {
						if (file.terminate) file.terminate();
					},
					r: function() {
						pAll_1();
						if (tr_1) {
							var nxt = _this.u[ind_1 + 1];
							if (nxt) nxt.r();
							else _this.d = 1;
						}
						tr_1 = 1;
					}
				});
				var cl_1 = 0;
				file.ondata = function(err, dat, final) {
					if (err) {
						_this.ondata(err, dat, final);
						_this.terminate();
					} else {
						cl_1 += dat.length;
						chks_1.push(dat);
						if (final) {
							var dd = new u8(16);
							wbytes(dd, 0, 0x8074b50);
							wbytes(dd, 4, file.crc);
							wbytes(dd, 8, cl_1);
							wbytes(dd, 12, file.size);
							chks_1.push(dd);
							uf_1.c = cl_1, uf_1.b = hl_1 + cl_1 + 16, uf_1.crc = file.crc, uf_1.size = file.size;
							if (tr_1) uf_1.r();
							tr_1 = 1;
						} else if (tr_1) pAll_1();
					}
				};
				this.u.push(uf_1);
			}
		};
		Zip.prototype.end = function() {
			var _this = this;
			if (this.d & 2) {
				this.ondata(err(4 + (this.d & 1) * 8, 0, 1), null, true);
				return;
			}
			if (this.d) this.e();
			else this.u.push({
				r: function() {
					if (!(_this.d & 1)) return;
					_this.u.splice(-1, 1);
					_this.e();
				},
				t: function() {}
			});
			this.d = 3;
		};
		Zip.prototype.e = function() {
			var bt = 0, l = 0, tl = 0;
			for (var _i = 0, _a = this.u; _i < _a.length; _i++) {
				var f = _a[_i];
				tl += 46 + f.f.length + exfl(f.extra) + (f.o ? f.o.length : 0);
			}
			var out = new u8(tl + 22);
			for (var _b = 0, _c = this.u; _b < _c.length; _b++) {
				var f = _c[_b];
				wzh(out, bt, f, f.f, f.u, -f.c - 2, l, f.o);
				bt += 46 + f.f.length + exfl(f.extra) + (f.o ? f.o.length : 0), l += f.b;
			}
			wzf(out, bt, this.u.length, tl, l);
			this.ondata(null, out, true);
			this.d = 2;
		};
		Zip.prototype.terminate = function() {
			for (var _i = 0, _a = this.u; _i < _a.length; _i++) _a[_i].t();
			this.d = 2;
		};
		return Zip;
	}();
	function zipSync(data, opts) {
		if (!opts) opts = {};
		var r = {};
		var files = [];
		fltn(data, "", r, opts);
		var o = 0;
		var tot = 0;
		for (var fn in r) {
			var _a = r[fn], file = _a[0], p = _a[1];
			var compression = p.level == 0 ? 0 : 8;
			var f = strToU8(fn), s = f.length;
			var com = p.comment, m = com && strToU8(com), ms = m && m.length;
			var exl = exfl(p.extra);
			if (s > 65535) err(11);
			var d = compression ? deflateSync(file, p) : file, l = d.length;
			var c = crc();
			c.p(file);
			files.push(mrg(p, {
				size: file.length,
				crc: c.d(),
				c: d,
				f,
				m,
				u: s != fn.length || m && com.length != ms,
				o,
				compression
			}));
			o += 30 + s + exl + l;
			tot += 76 + 2 * (s + exl) + (ms || 0) + l;
		}
		var out = new u8(tot + 22), oe = o, cdl = tot - o;
		for (var i = 0; i < files.length; ++i) {
			var f = files[i];
			wzh(out, f.o, f, f.f, f.u, f.c.length);
			var badd = 30 + f.f.length + exfl(f.extra);
			out.set(f.c, f.o + badd);
			wzh(out, o, f, f.f, f.u, f.c.length, f.o, f.m), o += 16 + badd + (f.m ? f.m.length : 0);
		}
		wzf(out, o, files.length, cdl, oe);
		return out;
	}
	function canStreamArchive() {
		return typeof window.showSaveFilePicker === "function";
	}
	async function pickArchiveFile(name) {
		if (!canStreamArchive()) return "unavailable";
		try {
			return await (0, window.showSaveFilePicker)({
				suggestedName: `${name}.zip`,
				types: [{
					description: "ZIP",
					accept: { "application/zip": [".zip"] }
				}]
			});
		} catch (error) {
			return error?.name === "AbortError" ? "cancel" : "unavailable";
		}
	}
	var ArchiveWriter = class {
		opts;
		zip = null;
		writable = null;
		chunks = [];
		bytes = 0;
		part = 0;
		entries = [];
		names = new Set();
		tail = Promise.resolve();
		writing = Promise.resolve();
		ended = null;
		failed = null;
		closed = false;
		constructor(opts) {
			this.opts = opts;
		}
		get streaming() {
			return !!this.opts.handle;
		}
		async open() {
			if (this.opts.handle) this.writable = await this.opts.handle.createWritable();
			this.startZip();
		}
		startZip() {
			this.chunks = [];
			this.bytes = 0;
			this.names.clear();
			this.zip = new Zip((error, chunk, final) => {
				if (error) {
					this.failed = error;
					return;
				}
				if (this.writable) {
					const writable = this.writable;
					this.writing = this.writing.then(() => writable.write(chunk));
				} else {
					this.chunks.push(chunk);
					this.bytes += chunk.length;
				}
				if (final) this.ended?.();
			});
		}
		add(path, data, meta) {
			const run = this.tail.then(async () => {
				if (this.failed) throw this.failed;
				if (this.closed) throw new Error("archive closed");
				let name = path;
				for (let n = 2; this.names.has(name); n++) name = path.replace(/(\.[^./]+)?$/, ` (${n})$1`);
				this.names.add(name);
				const entry = new ZipPassThrough(name);
				entry.mtime = new Date();
				this.zip.add(entry);
				entry.push(data, true);
				this.entries.push(meta);
				if (this.writable) await this.writing;
				else if (this.bytes >= this.opts.partBytes) await this.flushPart(true);
			});
			this.tail = run.catch(() => void 0);
			return run;
		}
		endZip() {
			return new Promise((resolve) => {
				this.ended = resolve;
				this.zip.end();
			});
		}
		async flushPart(more) {
			await this.endZip();
			this.part++;
			const filename = !more && this.part === 1 ? `${this.opts.name}.zip` : `${this.opts.name} (part ${this.part}).zip`;
			const blob = new Blob(this.chunks, { type: "application/zip" });
			const entries = this.entries;
			this.entries = [];
			this.chunks = [];
			if (await this.opts.save(blob, filename)) this.opts.onCommit(entries);
			if (more) this.startZip();
		}
		async close() {
			await this.tail;
			if (this.closed) return;
			this.closed = true;
			if (this.writable) {
				await this.endZip();
				await this.writing;
				await this.writable.close();
				this.opts.onCommit(this.entries);
				this.entries = [];
			} else if (this.entries.length) await this.flushPart(false);
			if (this.failed) throw this.failed;
		}
		async abort() {
			this.closed = true;
			this.chunks = [];
			this.entries = [];
			await this.writable?.abort().catch(() => void 0);
		}
	};
	var ALL_POSTS = {
		dateFrom: 0,
		dateTo: 0,
		idFrom: 0,
		idTo: 0,
		limit: 0
	};
	var day = (value, endOfDay) => {
		if (!value) return 0;
		const ms = Date.parse(value + (endOfDay ? "T23:59:59.999" : "T00:00:00"));
		return Number.isFinite(ms) ? ms : 0;
	};
	function scopeFromSettings(s) {
		switch (s.mode) {
			case "date": return {
				...ALL_POSTS,
				dateFrom: day(s.dateFrom, false),
				dateTo: day(s.dateTo, true)
			};
			case "id": return {
				...ALL_POSTS,
				idFrom: Math.max(0, Math.floor(s.idFrom || 0)),
				idTo: Math.max(0, Math.floor(s.idTo || 0))
			};
			case "count": return {
				...ALL_POSTS,
				limit: Math.max(0, Math.floor(s.count || 0))
			};
			default: return ALL_POSTS;
		}
	}
	function outOfScope(scope, item) {
		if (scope.dateFrom || scope.dateTo) {
			const time = Date.parse(item.publishedDatetime);
			if (scope.dateFrom && time < scope.dateFrom) return true;
			if (scope.dateTo && time > scope.dateTo) return true;
		}
		if (scope.idFrom || scope.idTo) {
			const id = Number(item.id);
			if (scope.idFrom && id < scope.idFrom) return true;
			if (scope.idTo && id > scope.idTo) return true;
		}
		return false;
	}
	function pastScope(scope, items) {
		if (!scope.dateFrom || !items.length) return false;
		const last = Date.parse(items[items.length - 1].publishedDatetime);
		return Number.isFinite(last) && last < scope.dateFrom;
	}
	function isoDay(when) {
		const pad = (n) => String(n).padStart(2, "0");
		return `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
	}
	function daysAgo(days, now = new Date()) {
		const start = new Date(now);
		start.setDate(start.getDate() - days);
		return isoDay(start);
	}
	var req = (request) => new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
	var Idb = class {
		name;
		version;
		stores;
		db = null;
		constructor(name, version, stores) {
			this.name = name;
			this.version = version;
			this.stores = stores;
		}
		open() {
			if (!this.db) {
				this.db = new Promise((resolve, reject) => {
					const request = indexedDB.open(this.name, this.version);
					request.onupgradeneeded = () => {
						const db = request.result;
						for (const spec of this.stores) {
							if (db.objectStoreNames.contains(spec.name)) continue;
							const store = db.createObjectStore(spec.name, { keyPath: spec.keyPath });
							spec.indexes?.forEach((index) => store.createIndex(index, index));
						}
					};
					request.onsuccess = () => resolve(request.result);
					request.onerror = () => reject(request.error);
				});
				this.db.catch(() => this.db = null);
			}
			return this.db;
		}
		async get(store, key) {
			return req((await this.open()).transaction(store).objectStore(store).get(key));
		}
		async put(store, value) {
			await req((await this.open()).transaction(store, "readwrite").objectStore(store).put(value));
		}
		async delete(store, key) {
			await req((await this.open()).transaction(store, "readwrite").objectStore(store).delete(key));
		}
		async all(store) {
			return req((await this.open()).transaction(store).objectStore(store).getAll());
		}
		async count(store) {
			return req((await this.open()).transaction(store).objectStore(store).count());
		}
		async clear(store) {
			await req((await this.open()).transaction(store, "readwrite").objectStore(store).clear());
		}
		async deleteOldest(store, index, n) {
			if (n <= 0) return;
			const cursorRequest = (await this.open()).transaction(store, "readwrite").objectStore(store).index(index).openCursor();
			let left = n;
			await new Promise((resolve, reject) => {
				cursorRequest.onsuccess = () => {
					const cursor = cursorRequest.result;
					if (!cursor || left-- <= 0) return resolve();
					cursor.delete();
					cursor.continue();
				};
				cursorRequest.onerror = () => reject(cursorRequest.error);
			});
		}
	};
	var MAX_ENTRIES = 5e3;
	var db = new Idb("pfd-cache", 1, [{
		name: "posts",
		keyPath: "id",
		indexes: ["storedAt"]
	}]);
	var writes = 0;
	async function getCachedPost(id, updated) {
		try {
			const hit = await db.get("posts", id);
			return hit && hit.updated === updated ? hit.post : null;
		} catch {
			return null;
		}
	}
	async function cachePost(post) {
		if (!post.body) return;
		try {
			const { comments: _comments, ...rest } = post;
			await db.put("posts", {
				id: post.id,
				updated: post.updatedDatetime,
				storedAt: Date.now(),
				post: rest
			});
			if (++writes % 200 === 0) {
				const count = await db.count("posts");
				await db.deleteOldest("posts", "storedAt", count - MAX_ENTRIES);
			}
		} catch {}
	}
	async function clearPostCache() {
		await db.clear("posts");
	}
	async function postCacheSize() {
		try {
			return await db.count("posts");
		} catch {
			return 0;
		}
	}
	var ApiError = class extends Error {
		kind;
		status;
		retryAfterMs;
		constructor(message, kind, status, retryAfterMs) {
			super(message);
			this.kind = kind;
			this.status = status;
			this.retryAfterMs = retryAfterMs;
			this.name = "ApiError";
		}
	};
	function defaultSleep(ms, signal) {
		return new Promise((resolve, reject) => {
			if (signal?.aborted) return reject(new ApiError("aborted", "aborted"));
			const timer = setTimeout(() => {
				signal?.removeEventListener("abort", onAbort);
				resolve();
			}, ms);
			const onAbort = () => {
				clearTimeout(timer);
				reject(new ApiError("aborted", "aborted"));
			};
			signal?.addEventListener("abort", onAbort, { once: true });
		});
	}
	function parseRetryAfter(value, now) {
		if (!value) return void 0;
		const seconds = Number(value);
		if (Number.isFinite(seconds)) return Math.max(0, seconds * 1e3);
		const date = Date.parse(value);
		return Number.isFinite(date) ? Math.max(0, date - now) : void 0;
	}
	function classifyStatus(status) {
		if (status === 429 || status === 503) return "rate";
		if (status === 401 || status === 403) return "forbidden";
		if (status === 404 || status === 410) return "gone";
		if (status >= 500) return "server";
		return "other";
	}
	var RETRYABLE = new Set([
		"rate",
		"server",
		"network"
	]);
	var RequestGate = class {
		opts;
		lock = Promise.resolve();
		nextAt = 0;
		slowdown = 1;
		goodStreak = 0;
		constructor(options) {
			this.opts = {
				maxRetries: 4,
				rateBackoffMs: 6e4,
				rateBackoffMaxMs: 6e5,
				serverBackoffMs: 1e4,
				now: () => Date.now(),
				sleep: defaultSleep,
				random: Math.random,
				...options
			};
		}
		get factor() {
			return this.slowdown;
		}
		gap() {
			const jitter = .8 + this.opts.random() * .4;
			return Math.max(0, this.opts.interval()) * this.slowdown * jitter;
		}
		backoff(error, attempt) {
			if (error.retryAfterMs !== void 0) return Math.min(error.retryAfterMs, this.opts.rateBackoffMaxMs);
			if (error.kind === "server") return this.opts.serverBackoffMs * 2 ** attempt;
			return Math.min(this.opts.rateBackoffMs * 2 ** attempt, this.opts.rateBackoffMaxMs);
		}
		run(task, signal) {
			const result = this.lock.then(() => this.attempt(task, signal));
			this.lock = result.then(() => void 0, () => void 0);
			return result;
		}
		async attempt(task, signal) {
			for (let attempt = 0;; attempt++) {
				if (signal?.aborted) throw new ApiError("aborted", "aborted");
				const wait = this.nextAt - this.opts.now();
				if (wait > 0) await this.opts.sleep(wait, signal);
				try {
					const value = await task();
					this.nextAt = this.opts.now() + this.gap();
					if (++this.goodStreak >= 10 && this.slowdown > 1) {
						this.slowdown = Math.max(1, this.slowdown / 2);
						this.goodStreak = 0;
					}
					return value;
				} catch (raw) {
					const error = raw instanceof ApiError ? raw : new ApiError(String(raw?.message ?? raw), "network");
					this.goodStreak = 0;
					if (error.kind === "aborted" || signal?.aborted) throw new ApiError("aborted", "aborted");
					if (!RETRYABLE.has(error.kind) || attempt >= this.opts.maxRetries) {
						this.nextAt = this.opts.now() + this.gap();
						throw error;
					}
					if (error.kind !== "server") this.slowdown = Math.min(8, this.slowdown * 2);
					const ms = this.backoff(error, attempt);
					this.opts.onWait?.({
						ms,
						reason: error.kind === "server" ? "server" : "rate",
						attempt: attempt + 1
					});
					this.nextAt = this.opts.now() + ms;
				}
			}
		}
	};
	var DEFAULT_PARSE = {
		imageSize: "original",
		cover: false,
		links: false,
		text: false,
		fileFilter: OPEN_FILE_FILTER
	};
	var PROVIDERS = {
		youtube: "https://www.youtube.com/watch?v=",
		fanbox: "https://www.fanbox.cc/",
		gist: "https://gist.github.com/",
		soundcloud: "https://soundcloud.com/",
		vimeo: "https://player.vimeo.com/video/",
		twitter: "https://twitter.com/i/web/status/",
		google_forms: "https://docs.google.com/forms/d/e/"
	};
	function embedUrl(provider, id) {
		return (PROVIDERS[provider] ?? "") + id + (provider === "google_forms" ? "/viewform" : "");
	}
	var LINK_RE = /https?:\/\/[^\s<>"'）)\]】]+/g;
	var TAG_RE = /<[^<>]+>/g;
	function linksIn(text) {
		return text.match(LINK_RE) ?? [];
	}
	function unembedDrive(url) {
		return url.replace("preview?usp=embed_googleplus", "edit?usp=drive_link").replace("embeddedfolderview?id=", "drive/folders/").replace("#list", "?usp=drive_link");
	}
	function historyKey(url) {
		try {
			return new URL(url).pathname.replace(/^\//, "");
		} catch {
			return url;
		}
	}
	function urlNameExt(url) {
		const last = url.split("?")[0].split("/").pop() || "";
		const dot = last.lastIndexOf(".");
		return dot > 0 ? {
			name: last.slice(0, dot),
			ext: last.slice(dot + 1).toLowerCase()
		} : {
			name: last,
			ext: ""
		};
	}
	function metaOf(post) {
		return {
			postId: post.id,
			title: post.title,
			date: post.publishedDatetime,
			updated: post.updatedDatetime,
			fee: post.feeRequired,
			user: post.user?.name ?? "",
			uid: post.user?.userId ?? "",
			creatorId: post.creatorId,
			tags: post.tags ?? [],
			type: post.type
		};
	}
	function parsePost(post, options = DEFAULT_PARSE) {
		const files = [];
		const links = [];
		const paragraphs = [];
		let index = 0;
		const addImage = (image) => {
			index++;
			const file = {
				name: image.id,
				ext: image.extension.toLowerCase()
			};
			if (!fileAllowed(options.fileFilter, file)) return;
			const url = options.imageSize === "original" ? image.originalUrl : image.thumbnailUrl;
			files.push({
				key: historyKey(image.originalUrl),
				...file,
				index,
				url,
				...url !== image.thumbnailUrl ? { retryUrl: image.thumbnailUrl } : {}
			});
		};
		const addFile = (data) => {
			index++;
			const file = {
				name: data.name,
				ext: data.extension.toLowerCase()
			};
			if (!fileAllowed(options.fileFilter, file)) return;
			files.push({
				key: historyKey(data.url),
				...file,
				index,
				url: data.url,
				size: data.size
			});
		};
		const addText = (text) => {
			if (options.links) links.push(...linksIn(text));
			if (options.text && text.trim()) paragraphs.push(text.trim());
		};
		if (options.cover && post.coverImageUrl) {
			const url = post.coverImageUrl.replace(/\/c\/\d+x\d+[^/]*/, "");
			const { name, ext } = urlNameExt(url);
			if (fileAllowed(options.fileFilter, {
				name,
				ext
			})) files.push({
				key: historyKey(url),
				name,
				ext,
				index: 0,
				url,
				cover: true
			});
		}
		const body = post.body;
		if (body) switch (post.type) {
			case "article": {
				const b = body;
				let current = [];
				const flush = () => {
					if (current.length) addText(current.join("\n"));
					current = [];
				};
				for (const block of b.blocks) if (block.type === "p" || block.type === "header") {
					if (block.text) current.push(block.type === "header" ? `\n${block.text}\n` : block.text);
					else flush();
					if (options.links) block.links?.forEach((l) => links.push(l.url));
				} else if (block.type === "image") {
					flush();
					const image = b.imageMap[block.imageId];
					if (image) addImage(image);
				} else if (block.type === "file") {
					flush();
					const file = b.fileMap[block.fileId];
					if (file) addFile(file);
				}
				flush();
				if (options.links) {
					for (const embed of Object.values(b.embedMap ?? {})) links.push(embedUrl(embed.serviceProvider, embed.contentId));
					for (const embed of Object.values(b.urlEmbedMap ?? {})) if (embed.type === "default") links.push(String(embed.url));
					else if (embed.type === "html" || embed.type === "html.card") {
						const src = String(embed.html).match(/iframe src="(https?:[^"]+)"/);
						if (src) links.push(unembedDrive(src[1]));
					} else if (embed.type === "fanbox.post") {
						const info = embed.postInfo;
						links.push(`https://www.fanbox.cc/@${info.creatorId}/posts/${info.id}`);
					}
				}
				break;
			}
			case "image": {
				const b = body;
				addText(b.text ?? "");
				b.images?.forEach(addImage);
				break;
			}
			case "file": {
				const b = body;
				addText(b.text ?? "");
				b.files?.forEach(addFile);
				break;
			}
			case "text":
				addText(body.text ?? "");
				break;
			case "video": {
				const b = body;
				addText(b.text ?? "");
				if (options.links && b.video) links.push(embedUrl(b.video.serviceProvider, b.video.videoId));
				break;
			}
			case "entry": {
				const html = body.html ?? "";
				addText(html.replace(/<br\s*\/?>/gi, "\n").replace(TAG_RE, ""));
				for (const match of html.matchAll(/<a[^>]+href="(https:[^"]+\.(?:jpe?g|png|gif|bmp))"/gi)) {
					const url = match[1];
					const { name, ext } = urlNameExt(url);
					addImage({
						id: name,
						extension: ext,
						originalUrl: url,
						thumbnailUrl: url,
						width: 0,
						height: 0
					});
				}
				break;
			}
		}
		const pva = {
			P: 0,
			V: 0,
			A: 0
		};
		for (const file of files) {
			const type = fileTypeOf(file.ext);
			if (type === "image") pva.P++;
			else if (type === "video") pva.V++;
			else if (type === "music") pva.A++;
		}
		return {
			meta: metaOf(post),
			files,
			text: paragraphs.join("\n\n"),
			links: [...new Set(links)],
			restricted: !body,
			pva
		};
	}
	function archivePath(filename) {
		return filename.replace(/^fanbox\//, "") || filename;
	}
	async function makeZip(members, signal) {
		const platform = getPlatform();
		const files = {};
		for (const member of members) {
			if (signal.aborted) throw new DOMException("aborted", "AbortError");
			const data = member.text !== void 0 ? strToU8(member.text) : new Uint8Array(await (await platform.fetchBlob(member.url, signal)).arrayBuffer());
			let path = member.path;
			for (let n = 2; files[path]; n++) path = member.path.replace(/(\.[^./]+)?$/, ` (${n})$1`);
			files[path] = [data, { level: 0 }];
		}
		return new Blob([zipSync(files)], { type: "application/zip" });
	}
	var DownloadQueue = class extends Emitter {
		opts;
		items = [];
		active = 0;
		running = false;
		nextStart = 0;
		controller = new AbortController();
		held = null;
		constructor(opts) {
			super();
			this.opts = opts;
		}
		get pending() {
			return this.items.length;
		}
		get busy() {
			return this.active;
		}
		get holdReason() {
			return this.held;
		}
		remaining() {
			return [...this.items];
		}
		add(items) {
			this.items.push(...items);
			this.pump();
		}
		start() {
			if (this.running) return;
			this.running = true;
			this.held = null;
			if (this.controller.signal.aborted) this.controller = new AbortController();
			this.pump();
		}
		pause() {
			this.running = false;
		}
		stop() {
			this.running = false;
			this.items.length = 0;
			this.controller.abort();
		}
		get isRunning() {
			return this.running;
		}
		pump() {
			if (!this.running) return;
			while (this.active < Math.min(3, Math.max(1, this.opts.concurrency())) && this.items.length) {
				const reason = this.opts.gate?.() ?? null;
				if (reason) {
					this.held = reason;
					this.running = false;
					this.emit("idle", void 0);
					return;
				}
				const item = this.items.shift();
				this.active++;
				this.process(item).finally(() => {
					this.active--;
					if (!this.items.length && !this.active) this.emit("idle", void 0);
					this.pump();
				});
			}
		}
		async process(item) {
			if (this.opts.skip?.(item)) {
				this.emit("finish", {
					item,
					outcome: "skipped"
				});
				return;
			}
			const now = Date.now();
			const at = Math.max(now, this.nextStart);
			this.nextStart = at + Math.max(0, this.opts.interval());
			if (at > now) await sleep(at - now, this.controller.signal);
			const signal = this.controller.signal;
			if (signal.aborted) {
				this.emit("finish", {
					item,
					outcome: "canceled"
				});
				return;
			}
			this.emit("start", item);
			const maxAttempts = this.opts.maxAttempts ?? 3;
			let url = item.url;
			let last = { ok: false };
			for (let attempt = 1; attempt <= maxAttempts; attempt++) {
				try {
					last = await this.once(item, url, signal);
				} catch (error) {
					last = {
						ok: false,
						error: String(error?.message ?? error)
					};
				}
				if (last.ok) {
					this.emit("finish", {
						item,
						outcome: "done",
						bytes: last.bytes ?? item.size,
						...last.archived ? { archived: true } : {}
					});
					return;
				}
				if (last.canceled || signal.aborted) {
					this.emit("finish", {
						item,
						outcome: "canceled",
						error: last.error
					});
					return;
				}
				if (last.serverFailed && item.retryUrl && url !== item.retryUrl) url = item.retryUrl;
				if (attempt < maxAttempts) await sleep(2e3 * attempt, signal);
			}
			this.emit("finish", {
				item,
				outcome: "failed",
				error: last.error
			});
		}
		async once(item, url, signal) {
			const platform = getPlatform();
			const conflict = this.opts.conflict();
			const archive = this.opts.archive?.() ?? null;
			if (archive && !item.zip) {
				const result = await this.toArchive(archive, item, url, signal);
				if (result) return result;
			}
			if (item.zip) {
				const blob = await makeZip(item.zip, signal);
				return platform.download({
					blob,
					filename: item.filename,
					conflict,
					signal
				});
			}
			if (item.text) {
				const blob = new Blob([item.text.content], { type: item.text.mime });
				const result = await platform.download({
					blob,
					filename: item.filename,
					conflict,
					signal
				});
				return {
					...result,
					bytes: result.bytes ?? blob.size
				};
			}
			return platform.download({
				url,
				filename: item.filename,
				conflict,
				signal
			});
		}
		async toArchive(archive, item, url, signal) {
			let data;
			if (item.text) data = strToU8(item.text.content);
			else try {
				data = new Uint8Array(await (await getPlatform().fetchBlob(url, signal)).arrayBuffer());
			} catch (error) {
				if (signal.aborted) return {
					ok: false,
					canceled: true
				};
				const status = error.status;
				const message = String(error?.message ?? error);
				if (status !== void 0 || /HTTP \d{3}/.test(message)) return {
					ok: false,
					error: message,
					serverFailed: true
				};
				return null;
			}
			if (signal.aborted) return {
				ok: false,
				canceled: true
			};
			await archive.add(archivePath(item.filename), data, {
				...item.key ? { key: item.key } : {},
				postId: item.postId
			});
			return {
				ok: true,
				bytes: data.length,
				archived: true
			};
		}
	};
	var escape = (value) => value.replace(/[&<>"']/g, (c) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;"
	})[c]);
	var stripTags = (html) => html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^<>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");
	function commentTree(comments) {
		const byId = new Map();
		const walk = (list) => {
			for (const c of list) {
				if (!byId.has(c.id)) byId.set(c.id, {
					...c,
					replies: []
				});
				if (c.replies?.length) walk(c.replies);
			}
		};
		walk(comments);
		const roots = [];
		for (const c of byId.values()) {
			const parent = c.parentCommentId && c.parentCommentId !== c.id ? byId.get(c.parentCommentId) : void 0;
			if (parent) parent.replies.push(c);
			else roots.push(c);
		}
		const byDate = (a, b) => a.createdDatetime.localeCompare(b.createdDatetime);
		const sort = (list) => {
			list.sort(byDate);
			list.forEach((c) => sort(c.replies));
		};
		sort(roots);
		return roots;
	}
	function commentLines(comments, depth = 0, out = []) {
		for (const c of comments) {
			const indent = "  ".repeat(depth);
			out.push(`${indent}${c.user?.name ?? "—"} (${formatDate(c.createdDatetime, "YYYY-MM-DD hh:mm")})`);
			for (const line of stripTags(c.body || "").split(/\r?\n/)) out.push(indent + line);
			out.push("");
			commentLines(c.replies, depth + 1, out);
		}
		return out;
	}
	function buildText(result, comments, labels) {
		const { meta } = result;
		const out = [
			meta.title,
			`${labels.source}: ${postUrl(meta.creatorId, meta.postId)}`,
			""
		];
		if (result.restricted) out.push(labels.restricted, "");
		if (result.links.length) out.push(`${labels.links}:`, ...result.links, "");
		if (result.text) out.push(result.text, "");
		if (comments?.length) out.push(`${labels.comments}`, "---", ...commentLines(commentTree(comments)));
		return out.join("\r\n").trimEnd() + "\r\n";
	}
	function relativePath(from, to) {
		const a = from.split("/").slice(0, -1);
		const b = to.split("/");
		let i = 0;
		while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
		return [...Array(a.length - i).fill(".."), ...b.slice(i)].map(encodeURIComponent).join("/");
	}
	function linkify(text) {
		let html = escape(text);
		for (const link of new Set(linksIn(text))) {
			const safe = escape(link);
			html = html.split(safe).join(`<a href="${safe}" rel="noreferrer">${safe}</a>`);
		}
		return html.replace(/\n/g, "<br>");
	}
	function commentsHtml(comments) {
		return comments.map((c) => `<li><div class="c-head"><b>${escape(c.user?.name ?? "—")}</b> <time>${escape(formatDate(c.createdDatetime, "YYYY-MM-DD hh:mm"))}</time></div>
<div class="c-body">${linkify(stripTags(c.body || ""))}</div>${c.replies.length ? `<ul>${commentsHtml(c.replies)}</ul>` : ""}</li>`).join("\n");
	}
	function buildHtml(post, result, comments, labels, htmlPath, savedPaths) {
		const { meta } = result;
		const local = (url, fallback) => {
			const key = url.replace(/^https?:\/\/[^/]+\//, "");
			const saved = savedPaths.get(key);
			return saved ? relativePath(htmlPath, saved) : fallback;
		};
		const parts = [];
		const body = post.body;
		if (!body) parts.push(`<p class="muted">${escape(labels.restricted)}</p>`);
		else if (post.type === "article") {
			const b = body;
			for (const block of b.blocks) if (block.type === "p") parts.push(block.text ? `<p>${linkify(block.text)}</p>` : "<p class=\"gap\"></p>");
			else if (block.type === "header") parts.push(`<h2>${escape(block.text)}</h2>`);
			else if (block.type === "image") {
				const image = b.imageMap[block.imageId];
				if (image) parts.push(`<figure><img loading="lazy" src="${escape(local(image.originalUrl, image.thumbnailUrl))}" alt=""></figure>`);
			} else if (block.type === "file") {
				const file = b.fileMap[block.fileId];
				if (file) parts.push(`<p class="file"><a href="${escape(local(file.url, file.url))}">${escape(`${file.name}.${file.extension}`)}</a></p>`);
			} else if (block.type === "embed") {
				const embed = b.embedMap[block.embedId];
				if (embed) {
					const url = embedUrl(embed.serviceProvider, embed.contentId);
					parts.push(`<p class="embed"><a href="${escape(url)}" rel="noreferrer">${escape(url)}</a></p>`);
				}
			}
		} else {
			if (result.text) parts.push(`<p>${linkify(result.text)}</p>`);
			for (const file of result.files) {
				if (file.cover) continue;
				parts.push(/^(jpe?g|png|gif|bmp|webp)$/.test(file.ext) ? `<figure><img loading="lazy" src="${escape(local(file.url, file.url))}" alt=""></figure>` : `<p class="file"><a href="${escape(local(file.url, file.url))}">${escape(`${file.name}.${file.ext}`)}</a></p>`);
			}
		}
		if (result.links.length && post.type !== "article") parts.push(`<h3>${escape(labels.links)}</h3><ul>${result.links.map((l) => `<li><a href="${escape(l)}" rel="noreferrer">${escape(l)}</a></li>`).join("")}</ul>`);
		const url = postUrl(meta.creatorId, meta.postId);
		const tree = comments?.length ? commentTree(comments) : [];
		return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(meta.title)}</title>
<style>
:root{color-scheme:light dark;--fg:#18181b;--muted:#71717a;--bg:#fff;--card:#f4f4f5;--line:#e4e4e7}
@media (prefers-color-scheme:dark){:root{--fg:#fafafa;--muted:#a1a1aa;--bg:#09090b;--card:#18181b;--line:#27272a}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.75 system-ui,-apple-system,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif}
main{max-width:760px;margin:0 auto;padding:40px 20px 80px}
h1{font-size:28px;line-height:1.3;margin:0 0 8px}
.meta{color:var(--muted);font-size:14px;margin-bottom:32px}
.meta a{color:inherit}
p{margin:0 0 4px;overflow-wrap:anywhere}.gap{height:16px}
h2{font-size:21px;margin:28px 0 12px}
figure{margin:20px 0}img{max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto}
.file a,.embed a{display:inline-block;padding:8px 12px;border:1px solid var(--line);border-radius:8px;background:var(--card);text-decoration:none;color:inherit}
.muted{color:var(--muted)}a{color:#2563eb}
section.comments{margin-top:48px;border-top:1px solid var(--line);padding-top:24px}
section.comments ul{list-style:none;padding-left:20px;margin:0}section.comments>ul{padding:0}
section.comments li{margin:12px 0}.c-head{font-size:14px}.c-head time{color:var(--muted);margin-left:6px}
</style>
</head>
<body>
<main>
<h1>${escape(meta.title)}</h1>
<div class="meta">${escape(meta.user)} · ${escape(formatDate(meta.date, "YYYY-MM-DD hh:mm"))}${meta.fee ? ` · ¥${meta.fee}` : ""}${meta.tags.length ? ` · ${meta.tags.map(escape).join(", ")}` : ""}<br><a href="${escape(url)}">${escape(url)}</a></div>
${parts.join("\n")}
${tree.length ? `<section class="comments"><h3>${escape(labels.comments)}</h3><ul>${commentsHtml(tree)}</ul></section>` : ""}
</main>
</body>
</html>
`;
	}
	var activityId = 0;
	var Job = class extends Emitter {
		source;
		label;
		env;
		state = {
			phase: "crawling",
			crawlDone: false,
			posts: {
				seen: 0,
				read: 0,
				fromCache: 0,
				skippedFilter: 0,
				skippedRestricted: 0,
				skippedKnown: 0,
				failed: 0
			},
			crawl: {
				pages: 0,
				pagesTotal: 0,
				read: 0,
				toRead: 0,
				creators: 0,
				creatorsTotal: 0,
				creatorName: ""
			},
			files: {
				total: 0,
				done: 0,
				skipped: 0,
				failed: 0,
				bytes: 0
			},
			waitUntil: 0,
			holdReason: null,
			current: "",
			startedAt: Date.now(),
			finishedAt: 0
		};
		activity = [];
		failedItems = [];
		queue;
		controller = new AbortController();
		tracks = new Map();
		taskDate = new Date();
		finished = false;
		closing = false;
		mode;
		writer = null;
		collected = [];
		pending = [];
		listOnly;
		excluded = new Set();
		taken = 0;
		heldPinned = [];
		constructor(source, label, env) {
			super();
			this.source = source;
			this.label = label;
			this.env = env;
			this.mode = env.mode === "collect" ? null : env.mode;
			this.listOnly = !this.mode && [
				"creator",
				"tag",
				"supporting",
				"following",
				"listed"
			].includes(source.kind);
			this.queue = new DownloadQueue({
				...env.queue,
				skip: (item) => !!(env.dedup && item.key && hasFile(item.key)),
				archive: () => this.writer
			});
			this.queue.on("start", (item) => {
				this.state.current = item.filename;
				this.changed();
			});
			this.queue.on("finish", ({ item, outcome, bytes, error, archived }) => this.onFinish(item, outcome, bytes, error, archived));
			this.queue.on("idle", () => this.checkDone());
		}
		get downloadMode() {
			return this.mode;
		}
		get listed() {
			const fromList = this.pending.map((item) => ({
				id: item.id,
				title: item.title,
				date: item.publishedDatetime,
				creator: item.creatorId,
				files: null,
				fee: item.feeRequired,
				restricted: item.isRestricted,
				included: !this.excluded.has(item.id)
			}));
			const read = this.collected.map(({ post, items }) => ({
				id: post.id,
				title: post.title,
				date: post.publishedDatetime ?? "",
				creator: post.creatorId ?? "",
				files: items.length,
				fee: post.feeRequired ?? 0,
				restricted: false,
				included: !this.excluded.has(post.id)
			}));
			return [...fromList, ...read];
		}
		get pendingList() {
			return {
				items: this.pending,
				excluded: [...this.excluded]
			};
		}
		setIncluded(postIds, included) {
			if (this.mode) return;
			for (const id of postIds) {
				if (this.excluded.has(id) === !included) continue;
				const group = this.collected.find((g) => g.post.id === id);
				if (!group && !this.pending.some((i) => i.id === id)) continue;
				if (included) this.excluded.delete(id);
				else this.excluded.add(id);
				if (group) this.state.files.total += included ? group.items.length : -group.items.length;
			}
			this.changed();
			this.emit("listed", this.listed);
		}
		listedExport() {
			const link = (creator, id) => `https://www.fanbox.cc/@${creator}/posts/${id}`;
			const fromList = this.pending.filter((i) => !this.excluded.has(i.id)).map((i) => ({
				id: i.id,
				title: i.title,
				date: i.publishedDatetime,
				fee: i.feeRequired,
				url: link(i.creatorId, i.id)
			}));
			const read = this.collected.filter((g) => !this.excluded.has(g.post.id)).map(({ post, items }) => ({
				id: post.id,
				title: post.title,
				date: post.publishedDatetime ?? "",
				fee: post.feeRequired ?? 0,
				url: link(post.creatorId ?? "", post.id),
				files: items.map((i) => ({
					filename: i.filename,
					url: i.url ?? null
				}))
			}));
			return [...fromList, ...read];
		}
		get signal() {
			return this.controller.signal;
		}
		changed() {
			this.emit("change", this.state);
		}
		log(level, text) {
			const item = {
				id: ++activityId,
				time: Date.now(),
				level,
				text
			};
			this.activity.push(item);
			if (this.activity.length > 200) this.activity.shift();
			this.emit("activity", item);
		}
		noteWait(ms) {
			this.state.waitUntil = Date.now() + ms;
			this.log("warn", t("job.rateLimited", { seconds: Math.round(ms / 1e3) }));
			this.changed();
		}
		async run() {
			await loadHistory();
			this.log("info", t("job.started", { label: this.label }));
			if (this.mode === "zip" && !await this.openArchive()) return;
			if (this.mode) {
				this.state.phase = "crawling";
				this.queue.start();
			}
			this.changed();
			try {
				await this.crawl();
			} catch (error) {
				if (!this.signal.aborted) this.log("error", t("job.crawlFailed", { error: String(error?.message ?? error) }));
			}
			this.state.crawlDone = true;
			this.state.current = "";
			if (this.signal.aborted) return;
			const { posts } = this.state;
			this.log("info", t("job.crawlDone", {
				read: posts.read,
				files: this.state.files.total,
				skipped: posts.skippedFilter + posts.skippedKnown + posts.skippedRestricted
			}));
			if (posts.skippedRestricted) this.log("warn", t("job.restricted", { count: posts.skippedRestricted }));
			if (!this.mode && (this.state.files.total > 0 || this.pending.length > 0)) this.state.phase = "ready";
			this.changed();
			if (this.listOnly && this.pending.length) this.emit("listed", this.listed);
			this.checkDone();
		}
		async startDownloads(mode) {
			if (this.finished || this.closing) return false;
			if (!this.mode) {
				const chosen = mode ?? "zip";
				const groups = this.collected.filter((g) => !this.excluded.has(g.post.id));
				const toRead = this.pending.filter((i) => !this.excluded.has(i.id));
				if (!groups.length && !toRead.length) return false;
				if (chosen === "zip" && !await this.openArchive()) return false;
				this.mode = chosen;
				this.collected = [];
				this.pending = [];
				for (const group of groups) this.queueGroup(group, true);
				if (toRead.length) {
					this.state.crawlDone = false;
					this.state.phase = "crawling";
					this.queue.start();
					this.changed();
					this.readPicked(toRead);
					return true;
				}
			}
			this.state.phase = this.state.crawlDone ? "downloading" : "crawling";
			this.state.holdReason = null;
			this.queue.start();
			this.changed();
			this.checkDone();
			return true;
		}
		async readPicked(items) {
			try {
				await this.readItems(items);
			} catch (error) {
				if (!this.signal.aborted) this.log("error", t("job.crawlFailed", { error: String(error?.message ?? error) }));
			}
			this.state.crawlDone = true;
			this.state.current = "";
			if (this.signal.aborted) return;
			if (this.state.posts.skippedRestricted) this.log("warn", t("job.restricted", { count: this.state.posts.skippedRestricted }));
			this.changed();
			this.checkDone();
		}
		async openArchive() {
			const env = this.env.archive;
			let handle = env.handle ?? null;
			if (env.handle === void 0 && env.stream) {
				const picked = await pickArchiveFile(env.name);
				if (picked === "cancel") {
					this.log("warn", t("job.archiveCancelled"));
					if (this.state.phase === "crawling" && !this.state.crawlDone) this.stop();
					return false;
				}
				handle = picked === "unavailable" ? null : picked;
			}
			const platform = getPlatform();
			const writer = new ArchiveWriter({
				name: env.name,
				handle,
				partBytes: env.partBytes,
				save: async (blob, filename) => {
					const result = await platform.download({
						blob,
						filename,
						conflict: "uniquify"
					});
					if (result.ok) this.log("success", t("job.archiveSaved", { name: filename }));
					else this.log("error", t("job.archiveFailed", { error: result.error ?? "" }));
					return result.ok;
				},
				onCommit: (entries) => this.onCommit(entries)
			});
			try {
				await writer.open();
			} catch (error) {
				this.log("error", t("job.archiveFailed", { error: String(error?.message ?? error) }));
				if (!this.state.crawlDone) this.stop();
				return false;
			}
			this.writer = writer;
			this.log("info", t(handle ? "job.archiveStream" : "job.archiveParts", { name: env.name }));
			return true;
		}
		pause() {
			if (this.finished) return;
			this.queue.pause();
			this.state.phase = "paused";
			this.changed();
		}
		stop() {
			if (this.finished) return;
			this.controller.abort();
			this.queue.stop();
			this.writer?.abort();
			this.finish("stopped");
		}
		finish(phase) {
			if (this.finished) return;
			this.finished = true;
			this.state.phase = phase;
			this.state.finishedAt = Date.now();
			this.state.current = "";
			flushHistory();
			const f = this.state.files;
			if (phase === "done") this.log(f.failed ? "warn" : "success", t("job.finished", {
				done: f.done,
				skipped: f.skipped,
				failed: f.failed
			}));
			else this.log("warn", t("job.stopped"));
			this.changed();
			this.emit("finish", this.state);
		}
		checkDone() {
			if (this.finished || !this.state.crawlDone) return;
			if (this.queue.holdReason) {
				this.state.phase = "held";
				this.state.holdReason = this.queue.holdReason;
				this.changed();
				return;
			}
			if (!this.mode) return;
			if (this.queue.pending === 0 && this.queue.busy === 0) {
				if (this.state.files.total === 0) this.log("warn", t("job.nothing"));
				if (this.writer) this.closeArchive();
				else this.finish("done");
			} else if (this.queue.isRunning) {
				this.state.phase = "downloading";
				this.changed();
			}
		}
		async closeArchive() {
			if (this.closing) return;
			this.closing = true;
			this.state.phase = "packing";
			this.state.current = "";
			this.log("info", t("job.packing"));
			this.changed();
			try {
				await this.writer.close();
			} catch (error) {
				this.log("error", t("job.archiveFailed", { error: String(error?.message ?? error) }));
			}
			this.finish("done");
		}
		onCommit(entries) {
			for (const entry of entries) {
				if (this.env.recordHistory && entry.key) recordFile(entry.key);
				const track = this.tracks.get(entry.postId);
				if (!track) continue;
				track.uncommitted--;
				this.settleTrack(entry.postId, track);
			}
		}
		settleTrack(postId, track) {
			if (track.left > 0 || track.uncommitted > 0) return;
			this.tracks.delete(postId);
			if (!track.failed && this.env.recordHistory && track.updated) recordPost(postId, track.updated);
		}
		async crawl() {
			const { api } = this.env;
			const signal = this.signal;
			const source = this.source;
			switch (source.kind) {
				case "post":
					await this.readPost(source.postId, null);
					break;
				case "posts":
					this.state.crawl.toRead += source.postIds.length;
					for (const id of source.postIds) {
						if (signal.aborted) return;
						await this.readPost(id, null);
						this.state.crawl.read++;
					}
					break;
				case "creator":
					await this.crawlCreator(source.creatorId);
					break;
				case "listed":
					await this.takeListed(source.items);
					break;
				case "items": {
					const byPost = new Map();
					for (const item of source.items) byPost.set(item.postId, [...byPost.get(item.postId) ?? [], item]);
					for (const [postId, items] of byPost) {
						const post = {
							id: postId,
							title: items[0].filename.split("/").slice(-2, -1)[0] ?? postId,
							updatedDatetime: ""
						};
						if (this.mode) this.queueGroup({
							post,
							items
						}, false, true);
						else {
							this.collected.push({
								post,
								items
							});
							this.state.files.total += items.length;
						}
					}
					break;
				}
				case "supporting": {
					const found = [];
					let next = null;
					do {
						const page = await api.supporting(next, signal);
						this.state.crawl.pages++;
						const { accepted, allKnown, stop } = this.listItems(page.items);
						found.push(...accepted);
						next = page.nextUrl;
						if (stop || this.env.onlyNew && allKnown) break;
					} while (next && !signal.aborted);
					await this.takeListed(found);
					break;
				}
				case "following": {
					const creators = await api.following(signal);
					this.log("info", t("job.following", { count: creators.length }));
					this.state.crawl.creatorsTotal = creators.length;
					for (const creator of creators) {
						if (signal.aborted) return;
						this.state.crawl.creators++;
						this.state.crawl.creatorName = creator.user?.name ?? creator.creatorId;
						this.changed();
						await this.crawlCreator(creator.creatorId);
					}
					break;
				}
				case "tag": {
					const { user } = await api.creator(source.creatorId, signal);
					const found = [];
					let next = null;
					do {
						const page = await api.tagged(user.userId, source.tag, next, signal);
						this.state.crawl.pages++;
						const { accepted, stop } = this.listItems(page.items);
						found.push(...accepted);
						next = page.nextUrl;
						if (stop) break;
					} while (next && !signal.aborted);
					await this.takeListed(found);
					break;
				}
			}
		}
		async crawlCreator(creatorId) {
			const { api } = this.env;
			let urls;
			try {
				urls = await api.creatorListUrls(creatorId, this.signal);
			} catch (error) {
				if (error instanceof ApiError && error.kind === "aborted") throw error;
				this.log("error", t("job.creatorFailed", {
					creator: creatorId,
					error: String(error.message)
				}));
				return;
			}
			this.taken = 0;
			this.heldPinned = [];
			this.state.crawl.pagesTotal += urls.length;
			this.changed();
			const found = [];
			for (const url of urls) {
				if (this.signal.aborted) return;
				const items = await api.creatorList(url, this.signal);
				this.state.crawl.pages++;
				const { accepted, allKnown, stop } = this.listItems(items);
				found.push(...accepted);
				this.changed();
				if (stop || this.env.onlyNew && allKnown) break;
			}
			await this.takeListed(this.withPinned(found));
		}
		withPinned(found) {
			const limit = this.env.scope?.limit ?? 0;
			if (!this.heldPinned.length) return found;
			const all = [...this.heldPinned, ...found];
			this.heldPinned = [];
			if (!limit) return all;
			const time = (i) => Date.parse(i.publishedDatetime) || 0;
			const keep = new Set([...all].sort((a, b) => time(b) - time(a)).slice(0, limit).map((i) => i.id));
			return all.filter((i) => keep.has(i.id));
		}
		async takeListed(items) {
			if (this.listOnly) {
				this.pending.push(...items);
				if (items.length) this.log("info", t("job.listedPosts", { count: items.length }));
				this.changed();
				return;
			}
			await this.readItems(items);
		}
		async readItems(items) {
			this.state.crawl.toRead += items.length;
			this.changed();
			for (const item of items) {
				if (this.signal.aborted) return;
				if (item.isRestricted) {
					this.state.posts.skippedRestricted++;
					if (this.env.parse.cover && item.cover?.url) this.enqueuePost(restrictedStub(item), void 0);
				} else await this.readPost(item.id, item.updatedDatetime);
				this.state.crawl.read++;
				this.changed();
			}
		}
		listItems(items) {
			const scope = this.env.scope ?? ALL_POSTS;
			const accepted = [];
			let known = 0;
			for (const item of items) {
				if (scope.limit && this.taken >= scope.limit) return {
					accepted,
					allKnown: false,
					stop: true
				};
				this.state.posts.seen++;
				if (outOfScope(scope, item) || postSkipReason(this.env.postFilter, item)) {
					this.state.posts.skippedFilter++;
					continue;
				}
				if (this.env.onlyNew && isPostDone(item.id, item.updatedDatetime)) {
					this.taken += item.isPinned ? 0 : 1;
					this.state.posts.skippedKnown++;
					known++;
					continue;
				}
				if (item.isPinned && scope.limit) {
					this.heldPinned.push(item);
					continue;
				}
				this.taken++;
				accepted.push(item);
			}
			return {
				accepted,
				allKnown: items.length > 0 && known === items.length,
				stop: !!scope.limit && this.taken >= scope.limit || pastScope(scope, items)
			};
		}
		async readPost(postId, updated) {
			const { api } = this.env;
			let post = updated ? await getCachedPost(postId, updated) : null;
			try {
				if (post) this.state.posts.fromCache++;
				else {
					post = await api.post(postId, this.signal);
					cachePost(post);
				}
				this.state.posts.read++;
				this.state.current = post.title;
				this.changed();
				if (!updated && this.env.onlyNew && isPostDone(post.id, post.updatedDatetime)) {
					this.state.posts.skippedKnown++;
					return;
				}
				let comments;
				if (this.env.comments && post.commentCount > 0) try {
					comments = await api.comments(post.id, this.signal);
				} catch (error) {
					if (error instanceof ApiError && error.kind === "aborted") throw error;
					this.log("warn", t("job.commentsFailed", { title: post.title }));
				}
				this.enqueuePost(post, comments);
			} catch (error) {
				if (error instanceof ApiError && error.kind === "aborted") throw error;
				this.state.posts.failed++;
				const kind = error instanceof ApiError ? error.kind : "other";
				this.log("error", t(kind === "gone" ? "job.postGone" : kind === "forbidden" ? "job.postForbidden" : "job.postFailed", {
					id: postId,
					error: String(error?.message ?? error)
				}));
			}
		}
		nameFor(result, file) {
			const { meta } = result;
			return buildFileName(isImageExt(file.ext) ? this.env.naming.image : this.env.naming.file, {
				postId: meta.postId,
				title: meta.title,
				name: file.name,
				ext: file.ext,
				index: file.index,
				tags: meta.tags,
				date: meta.date,
				taskDate: this.taskDate,
				fee: meta.fee,
				user: meta.user,
				creatorId: meta.creatorId,
				uid: meta.uid,
				pva: result.pva
			}, this.env.naming.options);
		}
		enqueuePost(post, comments) {
			const result = parsePost(post, this.env.parse);
			const items = [];
			const saved = new Map();
			for (const file of result.files) {
				const filename = this.nameFor(result, file);
				saved.set(file.key, filename);
				items.push({
					id: `${post.id}:${file.key}`,
					postId: post.id,
					filename,
					url: file.url,
					...file.retryUrl ? { retryUrl: file.retryUrl } : {},
					key: file.key,
					...file.size ? { size: file.size } : {}
				});
			}
			const text = this.env.text;
			if (text && (result.text || result.links.length || comments?.length || text.format === "html" && !result.restricted)) {
				const ext = text.format;
				const filename = this.nameFor(result, {
					name: result.links.length ? `links-${post.id}` : post.id,
					ext,
					index: 0
				});
				const content = ext === "html" ? buildHtml(post, result, comments, text.labels, filename, saved) : buildText(result, comments, text.labels);
				items.push({
					id: `${post.id}:text`,
					postId: post.id,
					filename,
					key: `text/${post.id}/${post.updatedDatetime}.${ext}`,
					text: {
						content,
						mime: ext === "html" ? "text/html;charset=utf-8" : "text/plain;charset=utf-8"
					}
				});
			}
			if (!items.length) return;
			const group = {
				post,
				items
			};
			if (this.mode) this.queueGroup(group);
			else {
				this.collected.push(group);
				this.state.files.total += items.length;
				this.log("info", t("job.postListed", {
					title: post.title,
					count: items.length
				}));
				this.changed();
			}
		}
		queueGroup({ post, items }, listed = false, ready = false) {
			let queued = items;
			if (!ready && this.mode === "files" && this.env.zipPerPost && items.length > 1) {
				const folder = commonFolder(items.map((i) => i.filename)) || post.id;
				queued = [{
					id: `${post.id}:zip`,
					postId: post.id,
					filename: `${folder}.zip`,
					key: `zip/${post.id}/${post.updatedDatetime}`,
					zip: items.map((i) => ({
						path: i.filename.slice(folder.length).replace(/^\//, "") || i.filename,
						...i.url ? { url: i.url } : {},
						...i.text ? { text: i.text.content } : {}
					}))
				}];
			}
			this.tracks.set(post.id, {
				updated: post.updatedDatetime,
				left: queued.length,
				failed: false,
				uncommitted: 0
			});
			this.state.files.total += listed ? queued.length - items.length : queued.length;
			if (!listed) this.log("info", t("job.postQueued", {
				title: post.title,
				count: queued.length
			}));
			this.changed();
			this.queue.add(queued);
		}
		onFinish(item, outcome, bytes, error, archived) {
			const files = this.state.files;
			if (outcome === "done") {
				files.done++;
				if (bytes) {
					files.bytes += bytes;
					this.env.onBytes?.(bytes);
				}
				if (this.env.recordHistory && item.key && !archived) recordFile(item.key);
			} else if (outcome === "skipped") files.skipped++;
			else if (outcome === "failed") {
				files.failed++;
				this.failedItems.push({
					item,
					error: error ?? ""
				});
				this.log("error", t("job.fileFailed", {
					name: item.filename.split("/").pop() ?? item.filename,
					error: error ?? ""
				}));
			}
			const track = this.tracks.get(item.postId);
			if (track && outcome !== "canceled") {
				track.left--;
				if (outcome === "failed") track.failed = true;
				if (archived) track.uncommitted++;
				this.settleTrack(item.postId, track);
			}
			this.changed();
			this.checkDone();
		}
	};
	function restrictedStub(item) {
		return {
			...item,
			type: "image",
			body: null,
			coverImageUrl: item.cover?.url ?? null
		};
	}
	function commonFolder(paths) {
		const split = paths.map((p) => p.split("/").slice(0, -1));
		const first = split[0] ?? [];
		let n = 0;
		while (n < first.length && split.every((s) => s[n] === first[n])) n++;
		return first.slice(0, n).join("/");
	}
	var API = "https://api.fanbox.cc";
	var LIST_LIMIT = 300;
	var COMMENT_LIMIT = 50;
	var COMMENT_MAX_PAGES = 20;
	var FanboxApi = class {
		fetcher;
		gate;
		constructor(gate, fetcher = (...args) => fetch(...args)) {
			this.fetcher = fetcher;
			this.gate = gate instanceof RequestGate ? gate : new RequestGate(gate);
		}
		async get(url, signal) {
			return this.gate.run(async () => {
				let response;
				try {
					response = await this.fetcher(url, {
						credentials: "include",
						signal
					});
				} catch (error) {
					if (error?.name === "AbortError") throw new ApiError("aborted", "aborted");
					throw new ApiError(`network: ${error?.message ?? error}`, "network");
				}
				if (!response.ok) {
					const retryAfter = parseRetryAfter(response.headers.get("retry-after"), Date.now());
					throw new ApiError(`HTTP ${response.status}`, classifyStatus(response.status), response.status, retryAfter);
				}
				return JSON.parse(await response.text());
			}, signal);
		}
		async creator(creatorId, signal) {
			return (await this.get(`${API}/creator.get?creatorId=${encodeURIComponent(creatorId)}`, signal)).body;
		}
		async creatorListUrls(creatorId, signal) {
			const data = await this.get(`${API}/post.paginateCreator?creatorId=${encodeURIComponent(creatorId)}`, signal);
			const pages = Array.isArray(data.body) ? data.body : data.body.pageUrls ?? [];
			const step = LIST_LIMIT / 10;
			const urls = [];
			for (let i = 0; i < pages.length; i += step) urls.push(pages[i].replace(/([?&])limit=\d+/, `$1limit=${LIST_LIMIT}`));
			return urls;
		}
		async creatorList(url, signal) {
			const data = await this.get(url, signal);
			if (Array.isArray(data.body)) return data.body;
			return data.body.posts ?? data.body.items ?? [];
		}
		async supporting(nextUrl, signal) {
			const url = nextUrl ?? `${API}/post.listSupporting?limit=${LIST_LIMIT}`;
			const data = await this.get(url, signal);
			return {
				items: data.body.items ?? [],
				nextUrl: data.body.nextUrl ?? null
			};
		}
		async tagged(userId, tag, nextUrl, signal) {
			const url = nextUrl ?? `${API}/post.listTagged?tag=${encodeURIComponent(tag)}&userId=${encodeURIComponent(userId)}`;
			const data = await this.get(url, signal);
			return {
				items: data.body.items ?? [],
				nextUrl: data.body.nextUrl ?? null
			};
		}
		async following(signal) {
			const data = await this.get(`${API}/creator.listFollowing`, signal);
			return Array.isArray(data.body) ? data.body : data.body.creators ?? [];
		}
		async post(postId, signal) {
			const data = await this.get(`${API}/post.info?postId=${postId}`, signal);
			return "post" in data.body ? data.body.post : data.body;
		}
		async comments(postId, signal) {
			const seen = new Set();
			const all = [];
			let url = `${API}/post.getComments?postId=${postId}&offset=0&limit=${COMMENT_LIMIT}`;
			for (let page = 0; url && page < COMMENT_MAX_PAGES; page++) {
				const list = (await this.get(url, signal)).body.commentList;
				for (const comment of list.items ?? []) if (comment?.id && !seen.has(comment.id)) {
					seen.add(comment.id);
					all.push(comment);
				}
				url = list.nextUrl;
			}
			return all;
		}
		async supportingPlans(signal) {
			const data = await this.get(`${API}/plan.listSupporting`, signal);
			return Array.isArray(data.body) ? data.body : data.body.plans ?? [];
		}
		async supportInfo(creatorId, signal) {
			return (await this.get(`${API}/legacy/support/creator?creatorId=${encodeURIComponent(creatorId)}`, signal)).body;
		}
	};
	var apiEvents = new Emitter();
	function apiInterval() {
		const fast = getModuleSetting("download", "fastMode");
		const seconds = getModuleSetting("download", "crawlInterval");
		return Math.max(fast ? .3 : 1, seconds) * 1e3;
	}
	var api = null;
	function getApi() {
		if (!api) api = new FanboxApi({
			interval: apiInterval,
			onWait: ({ ms, reason }) => apiEvents.emit("wait", {
				ms,
				reason
			})
		});
		return api;
	}
	var jobEvents = new Emitter();
	var current = null;
	apiEvents.on("wait", ({ ms }) => current?.noteWait(ms));
	function currentJob() {
		return current;
	}
	function isBusy() {
		return !!current && current.state.phase !== "done" && current.state.phase !== "stopped";
	}
	function postFilterFromSettings() {
		if (!isModuleEnabled("filters")) return OPEN_POST_FILTER;
		const s = (key) => getModuleSetting("filters", key);
		return {
			free: s("free"),
			paid: s("paid"),
			feeMode: s("feeMode"),
			fee: s("fee"),
			idMode: "off",
			id: 0,
			dateFrom: 0,
			dateTo: 0,
			titleMust: splitWords(s("titleMust")),
			titleNot: splitWords(s("titleNot"))
		};
	}
	function scopeSettings() {
		const s = (key) => getModuleSetting("scope", key);
		return {
			mode: s("mode"),
			dateFrom: s("dateFrom"),
			dateTo: s("dateTo"),
			idFrom: s("idFrom"),
			idTo: s("idTo"),
			count: s("count")
		};
	}
	function fileFilterFromSettings() {
		if (!isModuleEnabled("filters")) return OPEN_FILE_FILTER;
		return {
			types: Object.fromEntries(FILE_TYPE_NAMES.map((type) => [type, getModuleSetting("filters", `type.${type}`)])),
			nameMust: splitWords(getModuleSetting("filters", "nameMust")),
			nameNot: splitWords(getModuleSetting("filters", "nameNot"))
		};
	}
	function maxPathSetting() {
		const mode = getModuleSetting("naming", "pathLimit");
		return mode === "always" || mode === "auto" && isWindows() ? getModuleSetting("naming", "maxPath") : 0;
	}
	function namingFromSettings() {
		return {
			image: getModuleSetting("naming", "imageTemplate") || "fanbox/{user}/{date}-{title}/{index}",
			file: getModuleSetting("naming", "fileTemplate") || "fanbox/{user}/{date}-{title}/{name}",
			options: {
				dateFormat: getModuleSetting("naming", "dateFormat") || "YYYY-MM-DD",
				zeroPadding: getModuleSetting("naming", "zeroPadding"),
				zeroPaddingLength: getModuleSetting("naming", "zeroPaddingLength"),
				pvaStyle: /^(zh|ja)/.test(getLanguage()) ? "cjk" : "en",
				maxPath: maxPathSetting()
			}
		};
	}
	function dailyLimitBytes() {
		if (!isModuleEnabled("limits")) return null;
		return getModuleSetting("limits", "dailyGiB") * 1024 ** 3;
	}
	function archiveName(label, when = new Date()) {
		const pad = (n) => String(n).padStart(2, "0");
		const stamp = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())} ${pad(when.getHours())}-${pad(when.getMinutes())}`;
		return `fanbox ${label.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100)} ${stamp}`.trim();
	}
	function defaultMode() {
		return getModuleSetting("download", "mode") === "files" ? "files" : "zip";
	}
	function streamArchiveWanted() {
		return getModuleSetting("download", "archiveStream") && canStreamArchive();
	}
	function buildEnv(options = {}, label = "") {
		const textOn = isModuleEnabled("content.text");
		const linksOn = isModuleEnabled("content.links");
		const history = isModuleEnabled("history");
		const platform = getPlatform();
		const zipSetting = getModuleSetting("download", "zipPerPost");
		return {
			api: getApi(),
			postFilter: postFilterFromSettings(),
			scope: scopeFromSettings(scopeSettings()),
			parse: {
				imageSize: getModuleSetting("download", "imageSize"),
				cover: isModuleEnabled("content.cover"),
				links: linksOn,
				text: textOn,
				fileFilter: fileFilterFromSettings()
			},
			naming: namingFromSettings(),
			text: textOn || linksOn ? {
				format: textOn ? getModuleSetting("content.text", "format") : "txt",
				labels: {
					links: t("text.links"),
					comments: t("text.comments"),
					source: t("text.source"),
					restricted: t("text.restricted")
				}
			} : null,
			comments: isModuleEnabled("content.comments"),
			dedup: history && (options.dedup ?? getModuleSetting("history", "dedup")),
			recordHistory: history,
			onlyNew: history && (options.onlyNew ?? false),
			mode: options.mode ?? defaultMode(),
			archive: {
				name: archiveName(label),
				stream: streamArchiveWanted(),
				partBytes: Math.max(100, getModuleSetting("download", "archivePartMB")) * 1024 * 1024,
				...options.handle !== void 0 ? { handle: options.handle } : {}
			},
			zipPerPost: zipSetting === "always" || zipSetting === "auto" && !platform.supportsFolders,
			queue: {
				concurrency: () => getModuleSetting("download", "threads"),
				interval: () => getModuleSetting("download", "downloadInterval") * 1e3,
				conflict: () => getModuleSetting("download", "conflict"),
				gate: () => {
					const limit = dailyLimitBytes();
					return limit !== null && bytesToday() >= limit ? t("limits.reached") : null;
				}
			},
			onBytes: addBytes
		};
	}
	async function startJob(source, label, options = {}) {
		if (isBusy()) return null;
		const mode = options.mode ?? defaultMode();
		let handle = options.handle;
		if (mode === "zip" && handle === void 0 && streamArchiveWanted()) {
			const picked = await pickArchiveFile(archiveName(label));
			if (picked === "cancel") return "cancelled";
			handle = picked === "unavailable" ? null : picked;
		}
		await loadLimits();
		const job = new Job(source, label, buildEnv({
			...options,
			mode,
			...handle !== void 0 ? { handle } : {}
		}, label));
		current = job;
		jobEvents.emit("job", job);
		job.run();
		return job;
	}
	function retryFailed(job) {
		return startJob({
			kind: "items",
			items: job.failedItems.map((f) => f.item)
		}, t("label.retry", { label: job.label }), {
			mode: job.downloadMode ?? defaultMode(),
			dedup: false
		});
	}
	function saveFailedList(job) {
		const lines = job.failedItems.flatMap(({ item, error }) => [
			item.filename,
			item.url ?? "",
			error,
			""
		]);
		const blob = new Blob([[
			job.label,
			"",
			...lines
		].join("\r\n")], { type: "text/plain;charset=utf-8" });
		const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");
		getPlatform().download({
			blob,
			filename: `fanbox/failed ${stamp}.txt`,
			conflict: "uniquify"
		});
	}
	function clearFinishedJob() {
		if (current && !isBusy()) {
			current = null;
			jobEvents.emit("job", null);
		}
	}
	var clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
	function normalizeHex(text) {
		const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
		if (!m) return null;
		return `#${(m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1]).toLowerCase()}`;
	}
	function hexToHsv(hex) {
		const n = normalizeHex(hex) ?? "#000000";
		const [r, g, b] = [
			1,
			3,
			5
		].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
		const max = Math.max(r, g, b);
		const d = max - Math.min(r, g, b);
		let h = 0;
		if (d) h = max === r ? (g - b) / d % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
		return {
			h: (h * 60 + 360) % 360,
			s: max ? d / max : 0,
			v: max
		};
	}
	function hsvToHex({ h, s, v }) {
		const f = (n) => {
			const k = (n + h / 60) % 6;
			return Math.round((v - v * s * clamp(Math.min(k, 4 - k))) * 255);
		};
		return `#${[
			f(5),
			f(3),
			f(1)
		].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
	}
	function dragArea(area, fn, done) {
		area.addEventListener("pointerdown", (event) => {
			if (event.button !== 0) return;
			event.preventDefault();
			area.setPointerCapture(event.pointerId);
			const at = (e) => {
				const r = area.getBoundingClientRect();
				fn(clamp((e.clientX - r.left) / (r.width || 1)), clamp((e.clientY - r.top) / (r.height || 1)));
			};
			at(event);
			area.querySelector("[role=slider]")?.focus({ preventScroll: true });
			const up = () => {
				area.removeEventListener("pointermove", at);
				area.removeEventListener("pointerup", up);
				area.removeEventListener("pointercancel", up);
				done();
			};
			area.addEventListener("pointermove", at);
			area.addEventListener("pointerup", up);
			area.addEventListener("pointercancel", up);
		});
	}
	function colorPicker(options) {
		let hex = normalizeHex(options.value) ?? "#000000";
		let hsv = hexToHsv(hex);
		let opened = hex;
		const chip = el("span", { className: "pfd-cp-chip" });
		const code = el("span", { className: "pfd-cp-code" });
		const trigger = el("button", {
			type: "button",
			className: "pfd-cp-trigger"
		}, [chip, code]);
		trigger.setAttribute("aria-label", options.ariaLabel);
		const svThumb = el("span", {
			className: "pfd-cp-thumb",
			role: "slider",
			tabIndex: 0
		});
		svThumb.setAttribute("aria-label", t("color.shade"));
		const sv = el("div", { className: "pfd-cp-sv" }, [svThumb]);
		const hueThumb = el("span", {
			className: "pfd-cp-thumb",
			role: "slider",
			tabIndex: 0
		});
		hueThumb.setAttribute("aria-label", t("color.hue"));
		hueThumb.setAttribute("aria-valuemin", "0");
		hueThumb.setAttribute("aria-valuemax", "360");
		const hue = el("div", { className: "pfd-cp-hue" }, [hueThumb]);
		const preview = el("span", { className: "pfd-cp-preview" });
		const field = el("input", {
			className: "pfd-ui-input pfd-cp-hex",
			type: "text",
			spellcheck: false,
			maxLength: 7
		});
		field.setAttribute("aria-label", "HEX");
		const Dropper = window.EyeDropper;
		const dropper = Dropper ? el("button", {
			type: "button",
			className: "pfd-ui-button pfd-ui-button--ghost pfd-ui-button--icon pfd-cp-dropper",
			title: t("color.pick")
		}, [kitIcon("pipette")]) : null;
		dropper?.setAttribute("aria-label", t("color.pick"));
		const swatches = el("div", { className: "pfd-cp-swatches" });
		for (const c of [...new Set((options.swatches ?? []).map((s) => normalizeHex(s)).filter((s) => !!s))]) {
			const b = el("button", {
				type: "button",
				className: "pfd-cp-swatch",
				title: c
			});
			b.style.background = c;
			b.setAttribute("aria-label", c);
			b.addEventListener("click", () => setHex(c));
			swatches.append(b);
		}
		function paint(fromField = false) {
			chip.style.background = preview.style.background = hex;
			code.textContent = hex;
			sv.style.setProperty("--pfd-cp-hue", `hsl(${hsv.h} 100% 50%)`);
			svThumb.style.left = `${hsv.s * 100}%`;
			svThumb.style.top = `${(1 - hsv.v) * 100}%`;
			svThumb.style.background = hex;
			svThumb.setAttribute("aria-valuetext", hex);
			hueThumb.style.left = `${hsv.h / 360 * 100}%`;
			hueThumb.style.background = `hsl(${hsv.h} 100% 50%)`;
			hueThumb.setAttribute("aria-valuenow", String(Math.round(hsv.h)));
			if (!fromField) field.value = hex;
		}
		function commitHsv(next) {
			hsv = next;
			hex = hsvToHex(hsv);
			paint();
			options.onInput?.(hex);
		}
		function setHex(next, fromField = false) {
			hex = next;
			hsv = hexToHsv(next);
			paint(fromField);
			options.onInput?.(hex);
		}
		dragArea(sv, (x, y) => commitHsv({
			...hsv,
			s: x,
			v: 1 - y
		}), () => {});
		dragArea(hue, (x) => commitHsv({
			...hsv,
			h: x * 360
		}), () => {});
		svThumb.addEventListener("keydown", (e) => {
			const step = e.shiftKey ? .1 : .02;
			const d = {
				ArrowLeft: [-step, 0],
				ArrowRight: [step, 0],
				ArrowUp: [0, step],
				ArrowDown: [0, -step]
			}[e.key];
			if (!d) return;
			e.preventDefault();
			commitHsv({
				...hsv,
				s: clamp(hsv.s + d[0]),
				v: clamp(hsv.v + d[1])
			});
		});
		hueThumb.addEventListener("keydown", (e) => {
			const step = e.shiftKey ? 15 : 3;
			const d = {
				ArrowLeft: -step,
				ArrowDown: -step,
				ArrowRight: step,
				ArrowUp: step
			}[e.key];
			if (d === void 0) return;
			e.preventDefault();
			commitHsv({
				...hsv,
				h: (hsv.h + d + 360) % 360
			});
		});
		field.addEventListener("input", () => {
			const n = normalizeHex(field.value);
			if (n) setHex(n, true);
		});
		field.addEventListener("blur", () => field.value = hex);
		field.addEventListener("keydown", (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				pop.close();
			}
		});
		dropper?.addEventListener("click", () => {
			new Dropper().open().then((r) => {
				const n = normalizeHex(r.sRGBHex);
				if (n) setHex(n);
			}).catch(() => {});
		});
		const pop = popover({
			trigger,
			ariaLabel: options.ariaLabel,
			className: "pfd-cp",
			side: "bottom",
			align: "start",
			content: () => [
				sv,
				hue,
				el("div", { className: "pfd-cp-row" }, [
					preview,
					field,
					dropper
				]),
				swatches.childElementCount ? swatches : null
			],
			onOpenChange: (open) => {
				if (open) {
					opened = hex;
					return;
				}
				if (hex !== opened) options.onChange?.(hex);
			}
		});
		paint();
		return trigger;
	}
	var TOKEN = /^\{[^{}/]+\}$/;
	function parseTemplate(value) {
		return value.split(/(\{[^{}/]+\}|\/)/).filter((part) => part !== "").map((part) => part === "/" ? { kind: "sep" } : TOKEN.test(part) ? {
			kind: "token",
			text: part
		} : {
			kind: "text",
			text: part
		});
	}
	function joinTemplate(pieces) {
		return pieces.map((p) => p.kind === "sep" ? "/" : p.text).join("");
	}
	function normalize(pieces) {
		const out = [];
		for (const p of pieces) {
			if (p.kind === "text" && !p.text) continue;
			const last = out.at(-1);
			if (p.kind === "text" && last?.kind === "text") out[out.length - 1] = {
				kind: "text",
				text: last.text + p.text
			};
			else out.push(p);
		}
		return out;
	}
	var fields = new Set();
	var lastActive = null;
	function activeTokenField() {
		for (const f of fields) if (!f.element.isConnected) fields.delete(f);
		if (lastActive?.element.isConnected) return lastActive;
		return fields.values().next().value ?? null;
	}
	var DRAG_START = 4;
	function tokenField(options) {
		let pieces = parseTemplate(options.value);
		let caret = pieces.length;
		let raw = false;
		const row = el("div", {
			className: "pfd-tf__row",
			role: "list"
		});
		row.setAttribute("aria-label", options.ariaLabel);
		const caretInput = el("input", {
			type: "text",
			className: "pfd-tf__caret",
			spellcheck: false,
			placeholder: options.labels.addText
		});
		caretInput.setAttribute("aria-label", options.labels.addText);
		const rawInput = el("input", {
			type: "text",
			className: "pfd-ui-input pfd-tf__raw",
			spellcheck: false
		});
		rawInput.setAttribute("aria-label", options.ariaLabel);
		const toggle = el("button", {
			type: "button",
			className: "pfd-ui-button pfd-ui-button--ghost pfd-ui-button--icon pfd-tf__toggle"
		});
		const element = el("div", { className: "pfd-tf" }, [
			row,
			rawInput,
			toggle
		]);
		const commit = () => {
			pieces = normalize(pieces);
			caret = Math.min(caret, pieces.length);
			options.onChange(joinTemplate(pieces));
		};
		function block(p, index, filePart) {
			const label = p.kind === "sep" ? "/" : p.text;
			const node = el("span", {
				className: `pfd-tf__item pfd-tf__item--${p.kind}`,
				role: "listitem",
				tabIndex: -1
			}, [el("span", { className: "pfd-tf__text" }, [label])]);
			node.dataset.index = String(index);
			if (filePart) node.dataset.part = "file";
			if (p.kind === "sep") node.setAttribute("aria-label", options.labels.separator);
			if (p.kind === "token" && options.describe) node.title = options.describe(p.text);
			const x = el("button", {
				type: "button",
				className: "pfd-tf__remove",
				tabIndex: -1,
				title: options.labels.remove
			}, [kitIcon("x")]);
			x.setAttribute("aria-label", `${options.labels.remove} ${label}`);
			x.addEventListener("click", (e) => {
				e.stopPropagation();
				removeAt(index);
			});
			node.append(x);
			node.addEventListener("dblclick", () => p.kind === "text" && editText(index));
			node.addEventListener("keydown", (e) => itemKey(e, index));
			node.addEventListener("pointerdown", (e) => startDrag(e, index, node));
			return node;
		}
		function render(focusIndex) {
			const lastSep = pieces.map((p) => p.kind).lastIndexOf("sep");
			const nodes = pieces.map((p, i) => block(p, i, i > lastSep));
			nodes.splice(caret, 0, caretInput);
			row.replaceChildren(...nodes);
			if (focusIndex === "caret") caretInput.focus();
			else if (focusIndex !== void 0) row.querySelector(`[data-index="${focusIndex}"]`)?.focus();
		}
		function insert(fragment) {
			if (raw) {
				const at = rawInput.selectionStart ?? rawInput.value.length;
				rawInput.value = rawInput.value.slice(0, at) + fragment + rawInput.value.slice(rawInput.selectionEnd ?? at);
				rawInput.setSelectionRange(at + fragment.length, at + fragment.length);
				pieces = parseTemplate(rawInput.value);
				commit();
				rawInput.focus();
				return;
			}
			const added = parseTemplate(fragment);
			pieces.splice(caret, 0, ...added);
			caret += added.length;
			const before = pieces.length;
			pieces = normalize(pieces);
			caret -= before - pieces.length;
			caret = Math.max(0, Math.min(caret, pieces.length));
			commit();
			render("caret");
		}
		function removeAt(index) {
			pieces.splice(index, 1);
			if (caret > index) caret--;
			commit();
			render(pieces.length ? Math.min(index, pieces.length - 1) : "caret");
		}
		function move(index, to) {
			if (to < 0 || to >= pieces.length || to === index) return;
			const [p] = pieces.splice(index, 1);
			pieces.splice(to, 0, p);
			commit();
			render(Math.min(to, pieces.length - 1));
		}
		function editText(index) {
			const p = pieces[index];
			if (p?.kind !== "text") return;
			const node = row.querySelector(`[data-index="${index}"]`);
			const edit = el("input", {
				type: "text",
				className: "pfd-tf__edit",
				spellcheck: false,
				value: p.text
			});
			edit.size = Math.max(2, p.text.length);
			let done = false;
			const finish = (save) => {
				if (done) return;
				done = true;
				if (save) {
					const added = parseTemplate(edit.value);
					pieces.splice(index, 1, ...added);
					if (caret > index) caret += added.length - 1;
					commit();
				}
				render(Math.min(index, pieces.length - 1));
			};
			edit.addEventListener("input", () => edit.size = Math.max(2, edit.value.length));
			edit.addEventListener("keydown", (e) => {
				e.stopPropagation();
				if (e.key === "Enter") finish(true);
				if (e.key === "Escape") {
					e.preventDefault();
					finish(false);
				}
			});
			edit.addEventListener("blur", () => finish(true));
			node?.replaceWith(edit);
			edit.focus();
			edit.select();
		}
		function itemKey(e, index) {
			const focusAt = (i) => {
				if (i >= pieces.length) {
					caret = pieces.length;
					render("caret");
				} else row.querySelector(`[data-index="${Math.max(0, i)}"]`)?.focus();
			};
			switch (e.key) {
				case "ArrowLeft":
				case "ArrowRight": {
					const d = e.key === "ArrowLeft" ? -1 : 1;
					if (e.altKey) move(index, index + d);
					else focusAt(index + d);
					break;
				}
				case "Home":
					focusAt(0);
					break;
				case "End":
					focusAt(pieces.length);
					break;
				case "Delete":
				case "Backspace":
					removeAt(index);
					break;
				case "Enter":
				case "F2":
					if (pieces[index]?.kind === "text") editText(index);
					break;
				default: return;
			}
			e.preventDefault();
		}
		caretInput.addEventListener("keydown", (e) => {
			const empty = caretInput.value === "";
			if (e.key === "Enter") {
				e.preventDefault();
				if (!empty) flushCaret();
				return;
			}
			if (!empty) return;
			if (e.key === "Backspace" && caret > 0) {
				e.preventDefault();
				pieces.splice(caret - 1, 1);
				caret--;
				commit();
				render("caret");
			} else if (e.key === "ArrowLeft" && caret > 0) {
				e.preventDefault();
				if (e.altKey) {
					caret--;
					render("caret");
				} else row.querySelector(`[data-index="${caret - 1}"]`)?.focus();
			} else if (e.key === "ArrowRight" && caret < pieces.length) {
				e.preventDefault();
				if (e.altKey) {
					caret++;
					render("caret");
				} else row.querySelector(`[data-index="${caret}"]`)?.focus();
			}
		});
		caretInput.addEventListener("input", () => {
			if (/[/}]/.test(caretInput.value)) flushCaret();
			caretInput.size = Math.max(4, caretInput.value.length + 1);
		});
		caretInput.addEventListener("blur", () => caretInput.value && flushCaret(false));
		function flushCaret(focus = true) {
			const text = caretInput.value;
			caretInput.value = "";
			caretInput.size = 4;
			if (!text) return;
			const added = parseTemplate(text);
			pieces.splice(caret, 0, ...added);
			caret += added.length;
			const before = pieces.length;
			pieces = normalize(pieces);
			caret = Math.max(0, Math.min(caret - (before - pieces.length), pieces.length));
			commit();
			render(focus ? "caret" : void 0);
		}
		row.addEventListener("pointerdown", (e) => {
			if (e.target !== row) return;
			e.preventDefault();
			caret = pieces.length;
			render("caret");
		});
		function startDrag(down, index, node) {
			if (down.button !== 0 || down.target.closest(".pfd-tf__remove")) return;
			const x0 = down.clientX;
			const y0 = down.clientY;
			let ghost = null;
			let target = index;
			const marker = el("span", { className: "pfd-tf__marker" });
			const drop = (e) => {
				const items = [...row.querySelectorAll(".pfd-tf__item")];
				let best = items.length;
				let bestDist = 1e400;
				items.forEach((item, i) => {
					const r = item.getBoundingClientRect();
					const dy = e.clientY < r.top ? r.top - e.clientY : e.clientY > r.bottom ? e.clientY - r.bottom : 0;
					for (const [edge, gap] of [[r.left, i], [r.right, i + 1]]) {
						const dist = dy * 4 + Math.abs(e.clientX - edge);
						if (dist < bestDist) {
							bestDist = dist;
							best = gap;
						}
					}
				});
				return best;
			};
			const moveFn = (e) => {
				if (!ghost) {
					if (Math.hypot(e.clientX - x0, e.clientY - y0) < DRAG_START) return;
					const r = node.getBoundingClientRect();
					ghost = portal(node.cloneNode(true));
					ghost.classList.add("pfd-tf__ghost");
					ghost.style.width = `${r.width}px`;
					ghost.dataset.dx = String(x0 - r.left);
					ghost.dataset.dy = String(y0 - r.top);
					node.classList.add("pfd-tf__item--dragging");
					element.classList.add("pfd-tf--dragging");
				}
				ghost.style.left = `${e.clientX - Number(ghost.dataset.dx)}px`;
				ghost.style.top = `${e.clientY - Number(ghost.dataset.dy)}px`;
				target = drop(e);
				const ref = row.querySelectorAll(".pfd-tf__item")[target];
				if (ref) row.insertBefore(marker, ref);
				else row.append(marker);
			};
			const up = () => {
				node.removeEventListener("pointermove", moveFn);
				node.removeEventListener("pointerup", up);
				node.removeEventListener("pointercancel", cancel);
				element.classList.remove("pfd-tf--dragging");
				if (!ghost) return;
				ghost.remove();
				marker.remove();
				const to = target > index ? target - 1 : target;
				if (to !== index) {
					const [p] = pieces.splice(index, 1);
					pieces.splice(to, 0, p);
					commit();
				}
				render(Math.min(to, pieces.length - 1));
			};
			const cancel = () => {
				target = index;
				up();
			};
			node.setPointerCapture(down.pointerId);
			node.addEventListener("pointermove", moveFn);
			node.addEventListener("pointerup", up);
			node.addEventListener("pointercancel", cancel);
		}
		function setRaw(next) {
			raw = next;
			element.classList.toggle("pfd-tf--raw", raw);
			toggle.replaceChildren(kitIcon(raw ? "layout-grid" : "code"));
			const label = raw ? options.labels.asBlocks : options.labels.asText;
			toggle.title = label;
			toggle.setAttribute("aria-label", label);
			toggle.setAttribute("aria-pressed", String(raw));
			if (raw) rawInput.value = joinTemplate(pieces);
			else {
				pieces = normalize(parseTemplate(rawInput.value));
				caret = pieces.length;
				render();
			}
		}
		toggle.addEventListener("click", () => {
			setRaw(!raw);
			if (raw) rawInput.focus();
			else caretInput.focus();
		});
		rawInput.addEventListener("input", () => {
			pieces = parseTemplate(rawInput.value);
			options.onChange(rawInput.value);
		});
		const handle = {
			element,
			insert,
			focus: () => (raw ? rawInput : caretInput).focus()
		};
		element.addEventListener("focusin", () => lastActive = handle);
		fields.add(handle);
		caretInput.size = 4;
		rawInput.value = joinTemplate(pieces);
		setRaw(false);
		return handle;
	}
	var SECTIONS = [
		"general",
		"download",
		"content",
		"naming",
		"filters",
		"history",
		"interface"
	];
	var GROUPS = [
		"core",
		"download",
		"content",
		"tools",
		"interface"
	];
	var modName = (m) => tx(`mod.${m.id}.name`, m.name);
	var modDesc = (m) => m.description ? tx(`mod.${m.id}.description`, m.description) : "";
	var COLOR_SWATCHES = [
		...Object.values(ACCENTS),
		"#ff6f91",
		...PRESETS.map((p) => p.accent),
		"#ffffff",
		"#000000"
	];
	var setLabel = (m, s) => tx(`mod.${m.id}.setting.${s.key}`, s.label);
	var setHint = (m, s) => s.hint ? tx(`mod.${m.id}.setting.${s.key}.hint`, s.hint) : "";
	var showAdvanced = () => getModuleSetting("core", "showAdvanced");
	function visible(m, s) {
		if (s.advanced && !showAdvanced()) return false;
		return s.visibleIf ? s.visibleIf((key) => getModuleSetting(m.id, key)) : true;
	}
	function control(m, s, rerender) {
		const value = getModuleSetting(m.id, s.key);
		const set = (v) => {
			setModuleSetting(m.id, s.key, v);
			if (m.settings?.some((o) => o.visibleIf || o.optionHints) || m.settingsExtra || s.key === "showAdvanced") rerender();
		};
		switch (s.type) {
			case "boolean": return switchControl({
				checked: value,
				ariaLabel: setLabel(m, s),
				onChange: (on) => set(on)
			});
			case "number": {
				const node = input({
					type: "number",
					value: String(value),
					...s.min !== void 0 ? { min: s.min } : {},
					...s.max !== void 0 ? { max: s.max } : {},
					step: s.step ?? 1,
					ariaLabel: setLabel(m, s),
					onChange: (v) => {
						set(Number(v));
						node.value = String(getModuleSetting(m.id, s.key));
					}
				});
				return node;
			}
			case "select":
				if (s.optionPreview) return optionTiles(m, s, value, set);
				return select({
					value,
					ariaLabel: setLabel(m, s),
					options: (s.options ?? []).map((o) => ({
						value: o.value,
						label: tx(`mod.${m.id}.setting.${s.key}.option.${o.value}`, o.label)
					})),
					onChange: (v) => set(v)
				});
			case "list": return textarea({
				value: value.join("\n"),
				rows: 3,
				placeholder: s.placeholder ?? t("settings.listPlaceholder"),
				ariaLabel: setLabel(m, s),
				onChange: (v) => set(v.split(/[\n,]/).map((x) => x.trim()).filter(Boolean))
			});
			case "color": return colorPicker({
				value: String(value),
				ariaLabel: setLabel(m, s),
				swatches: COLOR_SWATCHES,
				onInput: (hex) => setModuleSetting(m.id, s.key, hex),
				onChange: (hex) => set(hex)
			});
			case "code": {
				const node = textarea({
					value: String(value),
					rows: 6,
					placeholder: s.placeholder ?? "",
					ariaLabel: setLabel(m, s),
					onChange: (v) => set(v)
				});
				node.classList.add("pfd-set__code");
				node.spellcheck = false;
				return node;
			}
			case "date": {
				const node = input({
					value,
					ariaLabel: setLabel(m, s),
					onChange: (v) => set(v)
				});
				node.type = "date";
				return node;
			}
			case "template": return tokenField({
				value: String(value),
				ariaLabel: setLabel(m, s),
				labels: {
					separator: t("template.separator"),
					remove: t("template.remove"),
					addText: t("template.addText"),
					asText: t("template.asText"),
					asBlocks: t("template.asBlocks")
				},
				describe: (token) => tokenTitle(token),
				onChange: (v) => setModuleSetting(m.id, s.key, v)
			}).element;
			default: return input({
				value: String(value),
				placeholder: s.placeholder ?? "",
				ariaLabel: setLabel(m, s),
				onChange: (v) => set(v)
			});
		}
	}
	function optionTiles(m, s, value, set) {
		const group = el("div", {
			className: "pfd-tiles",
			role: "radiogroup"
		});
		group.setAttribute("aria-label", setLabel(m, s));
		for (const o of s.options ?? []) {
			const label = tx(`mod.${m.id}.setting.${s.key}.option.${o.value}`, o.label);
			const tile = el("button", {
				type: "button",
				className: "pfd-tile",
				role: "radio",
				title: label
			}, [el("span", { className: "pfd-tile__sample" }, [s.optionPreview(o.value)]), el("span", { className: "pfd-tile__label" }, [label])]);
			tile.setAttribute("aria-checked", String(o.value === value));
			tile.addEventListener("click", () => {
				for (const other of group.querySelectorAll(".pfd-tile")) other.setAttribute("aria-checked", String(other === tile));
				set(o.value);
			});
			group.append(tile);
		}
		return group;
	}
	function optionHint(m, s) {
		const value = String(getModuleSetting(m.id, s.key));
		const english = s.optionHints?.[value];
		return english ? tx(`mod.${m.id}.setting.${s.key}.option.${value}.hint`, english) : "";
	}
	function settingRow(m, s, rerender) {
		const stacked = s.type === "list" || s.type === "text" || s.type === "template" || s.type === "code" || !!s.optionPreview;
		const ctl = control(m, s, rerender);
		const hint = setHint(m, s);
		const example = optionHint(m, s);
		const row = el("div", { className: `pfd-set${stacked ? " pfd-set--stack" : ""}` }, [
			el("div", { className: "pfd-set__label" }, [setLabel(m, s)]),
			el("div", { className: "pfd-set__control" }, [ctl, s.unit ? el("span", { className: "pfd-set__unit" }, [tx(`unit.${s.unit}`, s.unit)]) : null]),
			hint ? el("div", { className: "pfd-set__hint" }, [hint]) : null,
			example ? el("div", { className: "pfd-set__example" }, [example]) : null
		]);
		if (s.advanced) row.dataset.advanced = t("settings.advancedBadge");
		return row;
	}
	function moduleGroup(m, rerender, extra) {
		const on = isModuleEnabled(m.id);
		const list = el("div", { className: "pfd-settings__list" });
		const fill = () => {
			list.replaceChildren(...(m.settings ?? []).filter((s) => visible(m, s)).map((s) => settingRow(m, s, fill)));
			const more = extra?.();
			if (more) list.append(more);
		};
		fill();
		const head = el("div", { className: "pfd-group__head" }, [el("div", { className: "pfd-group__title" }, [modName(m)])]);
		if (!m.locked) head.append(switchControl({
			checked: on,
			ariaLabel: modName(m),
			onChange: (checked) => {
				setModuleEnabled(m.id, checked);
				rerender();
			}
		}));
		const node = el("div", { className: "pfd-group" }, [head, modDesc(m) ? el("div", { className: "pfd-group__desc" }, [modDesc(m)]) : null]);
		if (list.childElementCount) node.append(list);
		node.dataset.off = String(!on);
		return node;
	}
	function savedTemplates(rerender) {
		const read = () => getModuleSetting("naming", "saved").map((entry) => {
			try {
				const [image, file] = JSON.parse(entry);
				return typeof image === "string" && typeof file === "string" ? {
					image,
					file,
					entry
				} : null;
			} catch {
				return null;
			}
		}).filter((x) => !!x);
		const list = el("div", { className: "pfd-saved" });
		const fill = () => {
			const items = read();
			list.replaceChildren(...items.map(({ image, file, entry }) => {
				const use = el("button", {
					type: "button",
					className: "pfd-saved__use",
					title: t("naming.useSaved")
				}, [el("span", {}, [image]), image !== file ? el("small", {}, [file]) : null]);
				use.addEventListener("click", () => {
					setModuleSetting("naming", "imageTemplate", image);
					setModuleSetting("naming", "fileTemplate", file);
					rerender();
				});
				return el("div", { className: "pfd-saved__row" }, [use, button({
					icon: "x",
					variant: "ghost",
					size: "icon",
					ariaLabel: t("naming.deleteSaved"),
					onClick: () => {
						setModuleSetting("naming", "saved", getModuleSetting("naming", "saved").filter((e) => e !== entry));
						fill();
					}
				})]);
			}));
			if (!items.length) list.append(el("div", { className: "pfd-set__hint" }, [t("naming.noSaved")]));
		};
		fill();
		const save = button({
			icon: "plus",
			variant: "outline",
			size: "sm",
			label: t("naming.saveCurrent"),
			onClick: () => {
				const naming = namingFromSettings();
				const entry = JSON.stringify([naming.image, naming.file]);
				const saved = getModuleSetting("naming", "saved");
				if (!saved.includes(entry)) setModuleSetting("naming", "saved", [...saved, entry].slice(-20));
				fill();
			}
		});
		return el("div", { className: "pfd-set pfd-set--stack" }, [
			el("div", { className: "pfd-set__label" }, [t("naming.saved")]),
			list,
			el("div", {}, [save])
		]);
	}
	function tokenTitle(token) {
		return tx(`naming.token.${token.slice(1, -1)}`, token);
	}
	function namingExtra(rerender) {
		const preview = el("div", { className: "pfd-preview" });
		const sample = (ext, name, index) => {
			const naming = namingFromSettings();
			return buildFileName(/^(jpe?g|png|gif)$/.test(ext) ? naming.image : naming.file, {
				postId: "1234567",
				title: t("naming.sampleTitle"),
				name,
				ext,
				index,
				tags: ["illust", "R-18"],
				date: "2026-08-07T19:30:00+09:00",
				taskDate: new Date(),
				fee: 500,
				user: t("naming.sampleUser"),
				creatorId: "artist",
				uid: "11223344",
				pva: {
					P: 12,
					V: 1,
					A: 0
				}
			}, naming.options);
		};
		const render = () => {
			const lines = [sample("png", "aP8yJclz1jQLd8EQspyKD6uZ", 1), sample("zip", "bonus_pack", 13)];
			preview.replaceChildren(...lines.flatMap((line, i) => {
				const parts = line.split("/");
				return [
					...parts.slice(0, -1).map((p) => el("span", {}, [p + "/"])),
					document.createTextNode(parts.at(-1) ?? ""),
					i < lines.length - 1 ? el("br") : null
				].filter((n) => !!n);
			}));
		};
		render();
		const off = onRegistryChange((e) => e.type === "setting" && e.id === "naming" && render());
		const chips = el("div", { className: "pfd-chips" }, ["/", ...TOKENS].map((token) => {
			const sep = token === "/";
			const chip = el("button", {
				type: "button",
				className: `pfd-chip${sep ? " pfd-chip--sep" : ""}`,
				title: sep ? t("template.separatorHint") : tokenTitle(token)
			}, [sep ? t("template.separatorChip") : token]);
			chip.addEventListener("pointerdown", (e) => e.preventDefault());
			chip.addEventListener("click", (e) => {
				const field = e.ctrlKey || e.metaKey ? null : activeTokenField();
				if (field) {
					field.insert(token);
					return;
				}
				navigator.clipboard?.writeText(token);
				toast({
					title: t("naming.copied", { token }),
					variant: "success",
					duration: 1500
				});
			});
			return chip;
		}));
		const root = el("div", { className: "pfd-set pfd-set--stack" }, [
			el("div", { className: "pfd-set__label" }, [t("naming.tokens")]),
			el("div", { className: "pfd-set__hint" }, [t("naming.tokensHint")]),
			chips,
			el("div", { className: "pfd-set__label" }, [t("naming.preview")]),
			preview,
			savedTemplates(rerender)
		]);
		new MutationObserver((_, obs) => {
			if (!root.isConnected) {
				off();
				obs.disconnect();
			}
		}).observe(document.body, { childList: true });
		return root;
	}
	function saveJson(data, filename) {
		const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
		getPlatform().download({
			blob,
			filename,
			conflict: "uniquify"
		});
	}
	function pickJson() {
		return new Promise((resolve, reject) => {
			const file = el("input", {
				type: "file",
				accept: ".json,application/json"
			});
			file.addEventListener("change", async () => {
				try {
					const text = await file.files?.[0]?.text();
					resolve(text ? JSON.parse(text) : null);
				} catch (error) {
					reject(error);
				}
			});
			file.click();
		});
	}
	var stamp = () => new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
	function historyExtra() {
		const stats = el("div", { className: "pfd-set__hint" });
		const refresh = async () => {
			await loadHistory();
			const s = historyStats();
			const cache = await postCacheSize();
			stats.textContent = t("history.stats", {
				files: formatNumber(s.files),
				posts: formatNumber(s.posts),
				cache: formatNumber(cache)
			});
		};
		refresh();
		const row = el("div", { className: "pfd-row" }, [
			button({
				label: t("history.export"),
				icon: "download",
				variant: "outline",
				size: "sm",
				onClick: async () => saveJson(await exportHistory(), `fanbox-history-${stamp()}.json`)
			}),
			button({
				label: t("history.import"),
				icon: "folder-open",
				variant: "outline",
				size: "sm",
				onClick: async () => {
					try {
						toast({
							title: t("history.imported", { count: await importHistory(await pickJson()) }),
							variant: "success"
						});
						refresh();
					} catch {
						toast({
							title: t("history.importFailed"),
							variant: "destructive"
						});
					}
				}
			}),
			button({
				label: t("history.clear"),
				icon: "trash-2",
				variant: "outline",
				size: "sm",
				onClick: async () => {
					if (!window.confirm(t("history.clearConfirm"))) return;
					await clearHistory();
					toast({
						title: t("history.cleared"),
						variant: "success"
					});
					refresh();
				}
			}),
			button({
				label: t("history.clearCache"),
				icon: "refresh-cw",
				variant: "ghost",
				size: "sm",
				onClick: async () => {
					await clearPostCache();
					refresh();
				}
			})
		]);
		return el("div", { className: "pfd-set pfd-set--stack" }, [
			el("div", { className: "pfd-set__label" }, [t("history.data")]),
			stats,
			row
		]);
	}
	function aboutTab() {
		const repo = "https://github.com/bropines/BetterFanbox";
		return el("div", { className: "pfd-about" }, [
			el("div", {}, [
				el("b", {}, ["BetterFanbox "]),
				badge({
					text: "6.1.15",
					variant: "secondary"
				}),
				" ",
				badge({
					text: getPlatform().kind === "extension" ? t("about.extension") : t("about.userscript"),
					variant: "outline"
				})
			]),
			el("p", {}, [t("about.text")]),
			el("p", {}, [
				t("about.credits"),
				" ",
				el("a", {
					href: "https://github.com/xuejianxianzun/PixivFanboxDownloader",
					target: "_blank",
					rel: "noreferrer"
				}, ["xuejianxianzun/PixivFanboxDownloader"])
			]),
			el("p", {}, [el("a", {
				href: repo,
				target: "_blank",
				rel: "noreferrer"
			}, [repo]), " · GPL-3.0-or-later"]),
			el("div", { className: "pfd-row" }, [
				button({
					label: t("about.exportSettings"),
					icon: "download",
					variant: "outline",
					size: "sm",
					onClick: () => saveJson(exportSettings(), `fanbox-settings-${stamp()}.json`)
				}),
				button({
					label: t("about.importSettings"),
					icon: "folder-open",
					variant: "outline",
					size: "sm",
					onClick: async () => {
						try {
							const data = await pickJson();
							if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("bad file");
							replaceSettings(data);
							toast({
								title: t("about.imported"),
								variant: "success"
							});
						} catch {
							toast({
								title: t("about.importFailed"),
								variant: "destructive"
							});
						}
					}
				}),
				button({
					label: t("about.reset"),
					icon: "rotate-ccw",
					variant: "ghost",
					size: "sm",
					onClick: () => {
						if (!window.confirm(t("about.resetConfirm"))) return;
						replaceSettings({});
						toast({
							title: t("about.resetDone"),
							variant: "success"
						});
					}
				})
			])
		]);
	}
	function modulesTab(rerender) {
		const root = el("div", {});
		for (const group of GROUPS) {
			const mods = getModules().filter((m) => m.group === group);
			if (!mods.length) continue;
			root.append(el("div", {
				className: "pfd-panel__section-title",
				style: { margin: "14px 0 8px" }
			}, [t(`modules.group.${group}`)]));
			for (const m of mods) {
				const node = el("div", { className: "pfd-group" }, [
					el("div", { className: "pfd-group__head" }, [el("div", { className: "pfd-group__title" }, [modName(m)]), m.locked ? badge({
						text: t("modules.always"),
						variant: "secondary"
					}) : switchControl({
						checked: isModuleEnabled(m.id),
						ariaLabel: modName(m),
						onChange: (on) => {
							setModuleEnabled(m.id, on);
							rerender();
						}
					})]),
					modDesc(m) ? el("div", { className: "pfd-group__desc" }, [modDesc(m)]) : null,
					m.requires?.length ? el("div", { className: "pfd-group__desc" }, [t("modules.requires", { list: m.requires.map((id) => modName(getModules().find((x) => x.id === id))).join(", ") })]) : null
				]);
				root.append(node);
			}
		}
		return root;
	}
	function sectionContent(section, rerender) {
		const root = el("div", {});
		for (const m of getModules().filter((x) => x.section === section)) {
			const extra = m.id === "naming" ? () => namingExtra(rerender) : m.id === "history" ? historyExtra : m.settingsExtra ? () => m.settingsExtra(rerender) : void 0;
			root.append(moduleGroup(m, rerender, extra));
		}
		return root;
	}
	function searchResults(query, rerender) {
		const q = query.toLowerCase();
		const root = el("div", {});
		for (const m of getModules()) {
			const name = modName(m);
			const hits = (m.settings ?? []).filter((s) => visible(m, s) && `${setLabel(m, s)} ${setHint(m, s)} ${name}`.toLowerCase().includes(q));
			const moduleHit = `${name} ${modDesc(m)}`.toLowerCase().includes(q);
			if (!hits.length && !moduleHit) continue;
			const group = moduleGroup(m, rerender);
			const list = group.querySelector(".pfd-settings__list");
			if (list && !moduleHit) list.replaceChildren(...hits.map((s) => settingRow(m, s, rerender)));
			root.append(group);
		}
		if (!root.childElementCount) root.append(el("div", { className: "pfd-empty-search" }, [t("settings.noResults", { query })]));
		return root;
	}
	var openDialog = null;
	function openSettings(tab = "general") {
		openDialog?.close();
		let currentTab = tab;
		let query = "";
		const holder = el("div", {});
		const search = input({
			type: "search",
			placeholder: t("settings.search"),
			ariaLabel: t("settings.search"),
			onInput: (v) => {
				query = v.trim();
				render();
			}
		});
		const render = () => {
			const scroll = holder.parentElement?.scrollTop ?? 0;
			if (query) {
				holder.replaceChildren(searchResults(query, render));
				return;
			}
			const items = [
				...SECTIONS.filter((s) => getModules().some((m) => m.section === s)).map((s) => ({
					value: s,
					label: t(`settings.tab.${s}`),
					content: () => sectionContent(s, render)
				})),
				{
					value: "modules",
					label: t("settings.tab.modules"),
					content: () => modulesTab(render)
				},
				{
					value: "about",
					label: t("settings.tab.about"),
					content: aboutTab
				}
			];
			holder.replaceChildren(tabs({
				items,
				value: currentTab,
				ariaLabel: t("settings.title"),
				onChange: (v) => currentTab = v
			}));
			if (holder.parentElement) holder.parentElement.scrollTop = scroll;
		};
		render();
		openDialog = dialog({
			title: t("settings.title"),
			description: t("settings.description"),
			className: "pfd-settings-dialog",
			content: [el("div", { className: "pfd-settings" }, [el("div", { className: "pfd-settings__search" }, [kitIcon("search"), search]), holder])],
			onClose: () => {
				offLanguage();
				openDialog = null;
			}
		});
		const dialogEl = openDialog.element;
		const offLanguage = onLanguageChange(() => {
			const title = dialogEl.querySelector(".pfd-ui-dialog__title");
			const desc = dialogEl.querySelector(".pfd-ui-dialog__description");
			if (title) title.textContent = t("settings.title");
			if (desc) desc.textContent = t("settings.description");
			dialogEl.querySelector(".pfd-ui-dialog__close")?.setAttribute("aria-label", t("common.close"));
			search.placeholder = t("settings.search");
			search.setAttribute("aria-label", t("settings.search"));
			render();
		});
		openDialog.open();
	}
	var MODES = [
		"all",
		"date",
		"id",
		"count"
	];
	var set = (key, value) => setModuleSetting("scope", key, value);
	function activeFilterCount() {
		if (!isModuleEnabled("filters")) return 0;
		const g = (key) => getModuleSetting("filters", key);
		let n = 0;
		for (const type of [
			"image",
			"music",
			"video",
			"compressed",
			"ps",
			"other"
		]) if (g(`type.${type}`) === false) n++;
		if (g("free") === false) n++;
		if (g("paid") === false) n++;
		if (g("feeMode") !== "off") n++;
		for (const key of [
			"titleMust",
			"titleNot",
			"nameMust",
			"nameNot"
		]) if (g(key)?.length) n++;
		return n;
	}
	function summary() {
		const s = scopeSettings();
		switch (s.mode) {
			case "date":
				if (s.dateFrom && s.dateTo) return t("scope.sum.dateBoth", {
					from: s.dateFrom,
					to: s.dateTo
				});
				if (s.dateFrom) return t("scope.sum.dateFrom", { from: s.dateFrom });
				if (s.dateTo) return t("scope.sum.dateTo", { to: s.dateTo });
				return t("scope.sum.all");
			case "id":
				if (s.idFrom && s.idTo) return t("scope.sum.idBoth", {
					from: s.idFrom,
					to: s.idTo
				});
				if (s.idFrom) return t("scope.sum.idFrom", { from: s.idFrom });
				if (s.idTo) return t("scope.sum.idTo", { to: s.idTo });
				return t("scope.sum.all");
			case "count": return t("scope.sum.count", { count: s.count });
			default: return t("scope.sum.all");
		}
	}
	function scopeBlock() {
		const root = el("div", { className: "pfd-scope" });
		const render = () => {
			const s = scopeSettings();
			const seg = el("div", {
				className: "pfd-seg",
				role: "group"
			}, MODES.map((mode) => {
				const b = el("button", {
					type: "button",
					className: "pfd-seg__item"
				}, [t(`scope.mode.${mode}`)]);
				b.setAttribute("aria-pressed", String(s.mode === mode));
				b.addEventListener("click", () => {
					set("mode", mode);
					render();
				});
				return b;
			}));
			seg.setAttribute("aria-label", t("scope.title"));
			const fields = [];
			if (s.mode === "date") {
				const date = (key, label) => {
					const node = input({
						value: s[key],
						ariaLabel: label,
						onChange: (v) => (set(key, v), render())
					});
					node.type = "date";
					return node;
				};
				fields.push(el("div", { className: "pfd-scope__row" }, [
					date("dateFrom", t("scope.from")),
					el("span", {}, ["—"]),
					date("dateTo", t("scope.to"))
				]), el("div", { className: "pfd-scope__chips" }, [
					[7, t("scope.preset.week")],
					[30, t("scope.preset.month")],
					[90, t("scope.preset.quarter")],
					[365, t("scope.preset.year")]
				].map(([days, label]) => {
					const chip = el("button", {
						type: "button",
						className: "pfd-chip"
					}, [String(label)]);
					chip.addEventListener("click", () => {
						set("dateFrom", daysAgo(days));
						set("dateTo", isoDay(new Date()));
						render();
					});
					return chip;
				})));
			} else if (s.mode === "id") {
				const id = (key, label) => input({
					type: "number",
					min: 0,
					value: s[key] ? String(s[key]) : "",
					placeholder: label,
					ariaLabel: label,
					onChange: (v) => (set(key, Number(v) || 0), render())
				});
				fields.push(el("div", { className: "pfd-scope__row" }, [
					id("idFrom", t("scope.idFrom")),
					el("span", {}, ["—"]),
					id("idTo", t("scope.idTo"))
				]));
			} else if (s.mode === "count") {
				const count = input({
					type: "number",
					min: 1,
					max: 1e4,
					value: String(s.count),
					ariaLabel: t("scope.count"),
					onChange: (v) => (set("count", Math.max(1, Number(v) || 1)), render())
				});
				fields.push(el("div", { className: "pfd-scope__row" }, [count, el("span", { className: "pfd-scope__unit" }, [t("scope.countUnit")])]));
			}
			const filters = activeFilterCount();
			const foot = el("div", { className: "pfd-scope__foot" }, [el("span", {}, [summary()])]);
			if (filters) {
				const link = el("button", {
					type: "button",
					className: "pfd-link"
				}, [t("scope.filters", { count: filters })]);
				link.addEventListener("click", () => openSettings("filters"));
				foot.append(link);
			}
			root.replaceChildren(seg, ...fields, foot);
		};
		render();
		return root;
	}
	var shortDate = (value) => value ? isoDay(new Date(value)) : "";
	function meta(p) {
		const parts = [shortDate(p.date)];
		if (p.files !== null) parts.push(t("listed.files", { count: p.files }));
		else parts.push(p.fee ? `${formatNumber(p.fee)} ¥` : t("listed.free"));
		if (p.restricted) parts.push(t("listed.locked"));
		return parts.join(" · ");
	}
	function listedView(job) {
		const root = el("div", { className: "pfd-listed" });
		let filter = "";
		const head = el("div", { className: "pfd-listed__head" });
		const list = el("ul", { className: "pfd-listed__list" });
		const search = input({
			type: "search",
			placeholder: t("listed.search"),
			ariaLabel: t("listed.search"),
			onInput: (v) => {
				filter = v.trim().toLowerCase();
				renderList();
			}
		});
		const visible = () => job.listed.filter((p) => !filter || p.title.toLowerCase().includes(filter) || p.id.includes(filter));
		const renderHead = () => {
			const posts = job.listed;
			const picked = posts.filter((p) => p.included);
			const all = checkbox({
				checked: picked.length === posts.length && posts.length > 0,
				indeterminate: picked.length > 0 && picked.length < posts.length,
				ariaLabel: t("listed.all"),
				onChange: (checked) => {
					job.setIncluded(visible().map((p) => p.id), checked);
					renderList();
				}
			});
			const save = button({
				icon: "file",
				variant: "ghost",
				size: "icon",
				ariaLabel: t("listed.save"),
				onClick: () => saveList(job)
			});
			head.replaceChildren(all, el("span", { className: "pfd-listed__count" }, [picked.every((p) => p.files !== null) ? t("listed.count", {
				picked: formatNumber(picked.length),
				total: formatNumber(posts.length),
				files: formatNumber(picked.reduce((n, p) => n + (p.files ?? 0), 0))
			}) : t("listed.countPosts", {
				picked: formatNumber(picked.length),
				total: formatNumber(posts.length)
			})]), tooltip(save, { text: t("listed.save") }));
		};
		const renderList = () => {
			renderHead();
			const rows = visible().slice(0, 500).map((p) => {
				const box = checkbox({
					checked: p.included,
					ariaLabel: p.title,
					onChange: (checked) => {
						job.setIncluded([p.id], checked);
						const li = box.closest("li");
						if (li) li.dataset.off = String(!checked);
						renderHead();
					}
				});
				const row = el("li", { className: "pfd-listed__row" }, [el("label", {}, [
					box,
					el("span", { className: "pfd-listed__title" }, [p.title || p.id]),
					el("span", { className: "pfd-listed__meta" }, [meta(p)])
				])]);
				if (!p.included) row.dataset.off = "true";
				return row;
			});
			list.replaceChildren(...rows);
		};
		root.refresh = () => renderList();
		root.append(head, search, list);
		renderList();
		return root;
	}
	function saveList(job) {
		const data = {
			label: job.label,
			savedAt: new Date().toISOString(),
			posts: job.listedExport()
		};
		const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
		const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");
		getPlatform().download({
			blob,
			filename: `fanbox/list ${stamp}.json`,
			conflict: "uniquify"
		});
	}
	var appStyles = String.raw`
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
	var pageStyles = String.raw`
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
	function actionButton(options) {
		const glyph = el("span", { className: "pfd-w-act__glyph" }, [kitIcon(options.icon)]);
		const text = el("span", { className: "pfd-w-act__label" }, [options.label]);
		const button = el("button", {
			type: "button",
			className: `pfd-w-act pfd-w-act--${options.variant ?? "primary"}`
		}, [glyph, text]);
		if (options.ariaLabel) button.setAttribute("aria-label", options.ariaLabel);
		let state = "idle";
		button.setState = (next, label) => {
			if (next === state && !label) return;
			state = next;
			button.dataset.state = next;
			const name = next === "loading" ? "loader-circle" : next === "success" ? "check" : next === "error" ? "circle-x" : options.icon;
			glyph.replaceChildren(kitIcon(name, next === "loading" ? "pfd-ui-spin" : void 0));
			text.textContent = label ?? options.label;
			button.disabled = next === "loading";
			animate(glyph, [{
				transform: "scale(0.4) rotate(-30deg)",
				opacity: 0
			}, {
				transform: "none",
				opacity: 1
			}], {
				duration: 260,
				easing: SPRING
			});
		};
		button.addEventListener("click", async () => {
			if (state === "loading") return;
			pressFeedback(button);
			await options.onClick();
		});
		return button;
	}
	function holdButton(options) {
		const duration = options.duration ?? 1200;
		const fill = el("span", { className: "pfd-w-hold__fill" });
		const text = el("span", { className: "pfd-w-act__label" }, [options.label]);
		const button = el("button", {
			type: "button",
			className: "pfd-w-act pfd-w-act--danger pfd-w-hold"
		}, [
			fill,
			el("span", { className: "pfd-w-act__glyph" }, [kitIcon(options.icon)]),
			text
		]);
		let timer = null;
		let anim = null;
		const start = () => {
			if (timer) return;
			text.textContent = options.holdLabel;
			if (motionEnabled() && typeof fill.animate === "function") anim = fill.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
				duration,
				easing: "linear",
				fill: "forwards"
			});
			else fill.style.transform = "scaleX(0.5)";
			timer = setTimeout(() => {
				timer = null;
				text.textContent = options.label;
				anim?.cancel();
				fill.style.transform = "";
				options.onConfirm();
			}, duration);
		};
		const cancel = () => {
			if (!timer) return;
			clearTimeout(timer);
			timer = null;
			text.textContent = options.label;
			if (anim) anim.reverse();
			else fill.style.transform = "";
		};
		button.addEventListener("pointerdown", (e) => {
			if (e.button === 0) start();
		});
		[
			"pointerup",
			"pointerleave",
			"pointercancel",
			"blur"
		].forEach((ev) => button.addEventListener(ev, cancel));
		button.addEventListener("keydown", (e) => {
			if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
				e.preventDefault();
				start();
			}
		});
		button.addEventListener("keyup", (e) => {
			if (e.key === "Enter" || e.key === " ") cancel();
		});
		return button;
	}
	function stepProgress(labels) {
		const steps = labels.map((label, i) => el("li", { className: "pfd-w-steps__step" }, [el("span", { className: "pfd-w-steps__dot" }, [el("span", { className: "pfd-w-steps__num" }, [String(i + 1)])]), el("span", { className: "pfd-w-steps__label" }, [label])]));
		const bar = el("span", { className: "pfd-w-steps__bar" });
		const root = el("ol", { className: "pfd-w-steps" }, [el("span", { className: "pfd-w-steps__track" }, [bar]), ...steps]);
		let current = -1;
		root.setStep = (index, done = false) => {
			const key = index + (done ? .5 : 0);
			if (key === current) return;
			current = key;
			steps.forEach((step, i) => {
				const complete = i < index || done && i === index;
				step.dataset.state = complete ? "done" : i === index ? "active" : "todo";
				const dot = step.querySelector(".pfd-w-steps__dot");
				dot.replaceChildren(complete ? icon("check", "pfd-ui-icon") : el("span", { className: "pfd-w-steps__num" }, [String(i + 1)]));
				if (i === index && !done) animate(dot, [{ transform: "scale(0.7)" }, { transform: "scale(1)" }], {
					duration: 300,
					easing: SPRING
				});
			});
			const ratio = labels.length > 1 ? Math.min(1, (index + (done ? 1 : 0)) / (labels.length - 1)) : 1;
			bar.style.transform = `scaleX(${ratio})`;
		};
		return root;
	}
	function ring() {
		const ns = "http://www.w3.org/2000/svg";
		const svg = document.createElementNS(ns, "svg");
		svg.setAttribute("viewBox", "0 0 48 48");
		svg.setAttribute("class", "pfd-w-ring");
		const track = document.createElementNS(ns, "circle");
		const bar = document.createElementNS(ns, "circle");
		for (const c of [track, bar]) {
			c.setAttribute("cx", "24");
			c.setAttribute("cy", "24");
			c.setAttribute("r", "22");
			c.setAttribute("fill", "none");
			c.setAttribute("stroke-width", "3");
		}
		track.setAttribute("class", "pfd-w-ring__track");
		bar.setAttribute("class", "pfd-w-ring__bar");
		const length = 2 * Math.PI * 22;
		bar.style.strokeDasharray = String(length);
		bar.style.strokeDashoffset = String(length);
		svg.append(track, bar);
		svg.setValue = (ratio) => {
			svg.dataset.active = ratio === null ? "false" : "true";
			bar.style.strokeDashoffset = String(length * (1 - Math.max(0, Math.min(1, ratio ?? 0))));
		};
		return svg;
	}
	function stat(label) {
		const value = el("span", { className: "pfd-w-stat__value" }, ["0"]);
		const root = el("div", { className: "pfd-w-stat" }, [el("span", { className: "pfd-w-stat__clip" }, [value]), el("span", { className: "pfd-w-stat__label" }, [label])]);
		root.set = (text, tone = "default") => {
			root.dataset.tone = tone;
			if (value.textContent === text) return;
			value.textContent = text;
			animate(value, [{
				transform: "translateY(40%)",
				opacity: .3
			}, {
				transform: "none",
				opacity: 1
			}], {
				duration: 200,
				easing: EASE_OUT
			});
		};
		return root;
	}
	var dock = null;
	var dockRing = null;
	var dockBadge = null;
	var dockGear = null;
	var panel = null;
	var panelOpen = false;
	var jobView = null;
	function side() {
		return getModuleSetting("look", "dockSide");
	}
	function pageContext(page) {
		switch (page.kind) {
			case "post": return t("panel.context.post", {
				creator: page.creatorId ?? "",
				id: page.postId ?? ""
			});
			case "creator":
			case "posts": return t("panel.context.creator", { creator: page.creatorId ?? "" });
			case "tag": return t("panel.context.tag", {
				creator: page.creatorId ?? "",
				tag: page.tag ?? ""
			});
			case "home": return t("panel.context.home");
			case "supporting": return t("panel.context.supporting");
			case "following": return t("panel.context.following");
			default: return t("panel.context.other");
		}
	}
	var JobView = class {
		job;
		root;
		steps = stepProgress([
			t("job.step.crawl"),
			t("job.step.download"),
			t("job.step.done")
		]);
		sPosts = stat(t("job.stat.posts"));
		sFiles = stat(t("job.stat.files"));
		sSkipped = stat(t("job.stat.skipped"));
		sFailed = stat(t("job.stat.failed"));
		bar = progress({
			value: null,
			ariaLabel: t("job.progress")
		});
		line = el("div", { className: "pfd-job__progress-line" });
		current = el("div", { className: "pfd-job__current" });
		banner = el("div", {
			className: "pfd-banner",
			hidden: true
		});
		controls = el("div", { className: "pfd-row" });
		feed = el("ul", {
			className: "pfd-feed",
			ariaLive: "polite"
		});
		label = el("div", { className: "pfd-job__label" });
		listedSlot = el("div", {});
		frame = 0;
		waitTimer = null;
		offs = [];
		controlsKey = "";
		listed = null;
		listedSize = -1;
		constructor(job) {
			this.job = job;
			this.label.textContent = job.label;
			this.root = el("section", { className: "pfd-job" }, [
				el("div", { className: "pfd-job__head" }, [this.label]),
				this.steps,
				el("div", { className: "pfd-stats" }, [
					this.sPosts,
					this.sFiles,
					this.sSkipped,
					this.sFailed
				]),
				el("div", {}, [this.bar, this.line]),
				this.current,
				this.banner,
				this.controls,
				this.feed
			]);
			this.root.insertBefore(this.listedSlot, this.controls);
			job.activity.slice(-30).forEach((item) => this.addActivity(item, false));
			this.offs.push(job.on("change", () => this.schedule()), job.on("activity", (item) => this.addActivity(item, true)));
			this.render();
		}
		destroy() {
			this.offs.forEach((off) => off());
			if (this.waitTimer) clearInterval(this.waitTimer);
			cancelAnimationFrame(this.frame);
		}
		schedule() {
			if (this.frame) return;
			this.frame = requestAnimationFrame(() => {
				this.frame = 0;
				this.render();
			});
		}
		addActivity(item, animated) {
			const iconName = item.level === "success" ? "check" : item.level === "warn" ? "triangle-alert" : item.level === "error" ? "circle-x" : "info";
			const time = new Date(item.time);
			const row = el("li", { className: "pfd-feed__item" }, [
				kitIcon(iconName),
				el("span", { className: "pfd-feed__text" }, [item.text]),
				el("span", { className: "pfd-feed__time" }, [`${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`])
			]);
			row.dataset.level = item.level;
			this.feed.prepend(row);
			while (this.feed.children.length > 30) this.feed.lastElementChild?.remove();
			if (animated) enterRow(row);
		}
		render() {
			const { state } = this.job;
			const { files, posts } = state;
			const finished = state.phase === "done" || state.phase === "stopped";
			const handled = files.done + files.skipped + files.failed;
			if (finished) this.steps.setStep(2, state.phase === "done");
			else if (!state.crawlDone) this.steps.setStep(0);
			else this.steps.setStep(1);
			this.sPosts.set(formatNumber(posts.read + posts.fromCache));
			this.sFiles.set(`${formatNumber(files.done)}`, files.done ? "success" : "default");
			this.sSkipped.set(formatNumber(files.skipped + posts.skippedFilter + posts.skippedKnown + posts.skippedRestricted));
			this.sFailed.set(formatNumber(files.failed + posts.failed), files.failed + posts.failed ? "danger" : "default");
			const total = files.total;
			const c = state.crawl;
			const filesText = total ? t("job.filesOf", {
				done: formatNumber(handled),
				total: formatNumber(total)
			}) : "";
			if (!state.crawlDone && !finished) {
				const ratio = c.toRead ? c.read / c.toRead : c.pagesTotal ? c.pages / c.pagesTotal : null;
				setProgress(this.bar, ratio === null ? null : ratio * 100);
				const scan = c.toRead ? t("job.scanPosts", {
					read: formatNumber(c.read),
					total: formatNumber(c.toRead)
				}) : c.pagesTotal ? t("job.scanPages", {
					page: formatNumber(c.pages),
					total: formatNumber(c.pagesTotal)
				}) : c.pages ? t("job.scanPage", { page: formatNumber(c.pages) }) : t("job.looking");
				this.line.replaceChildren(el("span", {}, [scan]), el("span", {}, [filesText || formatBytes(files.bytes)]));
			} else {
				setProgress(this.bar, total ? handled / total * 100 : state.crawlDone ? 100 : null);
				const idle = this.job.downloadMode === null ? t("job.listedPosts", { count: this.job.listed.length }) : finished ? "" : t("job.looking");
				this.line.replaceChildren(el("span", {}, [filesText || idle]), el("span", {}, [formatBytes(files.bytes)]));
			}
			const creator = c.creatorsTotal && !state.crawlDone ? t("job.scanCreator", {
				n: c.creators,
				total: c.creatorsTotal,
				name: c.creatorName
			}) : "";
			this.current.textContent = finished ? "" : [creator, state.current].filter(Boolean).join(" · ");
			const waiting = state.waitUntil > Date.now();
			if (state.phase === "held" && state.holdReason) this.showBanner(state.holdReason);
			else if (waiting && !finished) {
				this.showBanner(t("job.waitBanner", { time: this.countdown(state.waitUntil) }));
				if (!this.waitTimer) this.waitTimer = setInterval(() => {
					if (this.job.state.waitUntil <= Date.now()) {
						clearInterval(this.waitTimer);
						this.waitTimer = null;
					}
					this.render();
				}, 1e3);
			} else this.banner.hidden = true;
			this.renderListed(finished);
			this.renderControls();
		}
		renderListed(finished) {
			if (!(!finished && this.job.downloadMode === null)) {
				if (this.listed) {
					this.listedSlot.replaceChildren();
					this.listed = null;
				}
				return;
			}
			if (!this.listed) {
				this.listed = listedView(this.job);
				this.listedSlot.replaceChildren(this.listed);
				this.listedSize = this.job.listed.length;
			} else if (this.job.listed.length !== this.listedSize) {
				this.listedSize = this.job.listed.length;
				this.listed.refresh();
			}
		}
		countdown(until) {
			const s = Math.max(0, Math.ceil((until - Date.now()) / 1e3));
			return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
		}
		showBanner(text) {
			this.banner.hidden = false;
			this.banner.replaceChildren(kitIcon("clock"), el("span", {}, [text]));
		}
		renderControls() {
			const { phase } = this.job.state;
			if (phase === this.controlsKey) return;
			this.controlsKey = phase;
			const job = this.job;
			const nodes = [];
			if (phase === "ready") {
				const zipFirst = defaultMode() === "zip";
				const asZip = actionButton({
					label: t("job.saveZip"),
					icon: "archive",
					variant: zipFirst ? "primary" : "secondary",
					onClick: () => job.startDownloads("zip")
				});
				const asFiles = actionButton({
					label: t("job.saveFiles"),
					icon: "folders",
					variant: zipFirst ? "secondary" : "primary",
					onClick: () => job.startDownloads("files")
				});
				nodes.push(...zipFirst ? [asZip, asFiles] : [asFiles, asZip]);
				nodes.push(actionButton({
					label: t("job.cancel"),
					icon: "x",
					variant: "outline",
					onClick: () => job.stop()
				}));
			} else if (phase === "packing") nodes.push(el("div", { className: "pfd-panel__note" }, [t("job.packing")]));
			else if (phase === "paused" || phase === "held") {
				nodes.push(actionButton({
					label: t("job.resume"),
					icon: "play",
					onClick: () => job.startDownloads()
				}));
				nodes.push(actionButton({
					label: t("job.stop"),
					icon: "x",
					variant: "outline",
					onClick: () => job.stop()
				}));
			} else if (phase === "crawling" || phase === "downloading") {
				nodes.push(actionButton({
					label: t("job.pause"),
					icon: "pause",
					variant: "secondary",
					onClick: () => job.pause()
				}));
				nodes.push(actionButton({
					label: t("job.stop"),
					icon: "x",
					variant: "outline",
					onClick: () => job.stop()
				}));
			} else {
				if (job.failedItems.length) {
					nodes.push(actionButton({
						label: t("job.retryFailed", { count: job.failedItems.length }),
						icon: "refresh-cw",
						onClick: async () => {
							clearFinishedJob();
							await retryFailed(job);
						}
					}));
					const list = button({
						icon: "file",
						variant: "ghost",
						size: "icon",
						ariaLabel: t("job.saveFailedList"),
						onClick: () => saveFailedList(job)
					});
					nodes.push(tooltip(list, { text: t("job.saveFailedList") }));
				}
				nodes.push(actionButton({
					label: t("job.close"),
					icon: "check",
					variant: "secondary",
					onClick: () => clearFinishedJob()
				}));
			}
			this.controls.replaceChildren(...nodes);
		}
	};
	function actionCard(action, page, busy) {
		const run = async (mode) => {
			if (busy) return;
			await action.run(page, mode);
		};
		const modes = action.modes !== false;
		const zip = modes && defaultMode() === "zip";
		const label = modes ? t("action.download") : t("action.start");
		const main = action.style === "hold" ? holdButton({
			label,
			holdLabel: t("action.hold"),
			icon: action.icon,
			onConfirm: () => void run()
		}) : actionButton({
			label,
			icon: zip ? "archive" : "download",
			variant: action.style === "secondary" ? "secondary" : "primary",
			onClick: () => run()
		});
		const variant = (mode, icon, text) => {
			return tooltip(button({
				icon,
				variant: "ghost",
				size: "icon",
				ariaLabel: text,
				disabled: busy,
				onClick: () => void run(mode)
			}), { text });
		};
		const extra = !modes ? [] : [zip ? variant("files", "folders", t("action.asFiles")) : variant("zip", "archive", t("action.asZip")), variant("collect", "list", t("action.collect"))];
		if (busy) main.disabled = true;
		const control = el("div", { className: "pfd-action__controls" }, [...extra, main]);
		return el("div", { className: "pfd-action" }, [
			el("div", { className: "pfd-action__icon" }, [kitIcon(action.icon)]),
			el("div", { className: "pfd-action__text" }, [el("div", { className: "pfd-action__title" }, [action.title()]), action.description ? el("div", { className: "pfd-action__desc" }, [action.description(page)]) : null]),
			control
		]);
	}
	function onlyNewOption() {
		if (!isModuleEnabled("history")) return null;
		return el("label", { className: "pfd-option" }, [checkbox({
			checked: getModuleSetting("history", "onlyNew"),
			onChange: (checked) => setModuleSetting("history", "onlyNew", checked)
		}), el("span", {}, [t("panel.onlyNew"), el("small", {}, [t("panel.onlyNewHint")])])]);
	}
	function renderBody() {
		if (!panel) return;
		const page = getCurrentPage();
		const body = panel.querySelector(".pfd-panel__body");
		panel.querySelector(".pfd-panel__context").textContent = page ? pageContext(page) : "";
		const job = currentJob();
		const busy = isBusy();
		const parts = [];
		if (job) {
			if (jobView?.job !== job) {
				jobView?.destroy();
				jobView = new JobView(job);
			}
			parts.push(jobView.root);
		} else {
			jobView?.destroy();
			jobView = null;
		}
		const actions = page ? actionsFor(page) : [];
		if (actions.some((a) => a.scoped) && !busy) {
			parts.push(el("div", { className: "pfd-panel__section-title" }, [t("scope.title")]));
			parts.push(scopeBlock());
		}
		if (actions.length) {
			parts.push(el("div", { className: "pfd-panel__section-title" }, [t("panel.actions")]));
			parts.push(onlyNewOption());
			parts.push(el("div", { className: "pfd-actions" }, actions.map((a) => actionCard(a, page, busy))));
			if (busy) parts.push(el("div", { className: "pfd-panel__note" }, [t("panel.busy")]));
		} else if (!job) parts.push(el("div", { className: "pfd-panel__note" }, [t("panel.nothingHere")]));
		body.replaceChildren(...parts.filter((p) => !!p));
	}
	function buildPanel() {
		const close = button({
			icon: "x",
			variant: "ghost",
			size: "icon",
			ariaLabel: t("common.close"),
			onClick: () => togglePanel(false)
		});
		const settings = button({
			icon: "settings",
			variant: "ghost",
			size: "icon",
			ariaLabel: t("panel.settings"),
			onClick: () => openSettings()
		});
		const node = el("div", {
			className: "pfd-panel",
			role: "dialog"
		}, [el("div", { className: "pfd-panel__head" }, [
			el("div", { className: "pfd-panel__logo" }, [kitIcon("download")]),
			el("div", { className: "pfd-panel__titles" }, [el("div", { className: "pfd-panel__title" }, ["BetterFanbox"]), el("div", { className: "pfd-panel__context" })]),
			settings,
			close
		]), el("div", { className: "pfd-panel__body" })]);
		node.setAttribute("aria-label", "BetterFanbox");
		node.dataset.side = side();
		makeDraggable(node, node.querySelector(".pfd-panel__head"));
		node.addEventListener("keydown", (e) => {
			if (e.key === "Escape") {
				e.stopPropagation();
				togglePanel(false);
			}
		});
		return node;
	}
	var GAP = 12;
	var EDGE = 8;
	function placeNearDock(node) {
		if (!dock) return;
		const d = dock.getBoundingClientRect();
		const width = node.getBoundingClientRect().width || Math.min(400, window.innerWidth - 32);
		const rightHalf = d.left + d.width / 2 > window.innerWidth / 2;
		const x = Math.min(Math.max(EDGE, rightHalf ? d.right - width : d.left), Math.max(EDGE, window.innerWidth - width - EDGE));
		const above = d.top - EDGE >= window.innerHeight - d.bottom - EDGE;
		node.style.left = `${Math.round(x)}px`;
		if (above) {
			node.style.top = "auto";
			node.style.bottom = `${Math.round(window.innerHeight - d.top + GAP)}px`;
			node.style.maxHeight = `min(78vh, ${Math.max(160, Math.round(d.top - GAP - EDGE))}px)`;
		} else {
			node.style.bottom = "auto";
			node.style.top = `${Math.round(d.bottom + GAP)}px`;
			node.style.maxHeight = `min(78vh, ${Math.max(160, Math.round(window.innerHeight - d.bottom - GAP - EDGE))}px)`;
		}
		node.dataset.moved = "";
	}
	function panelOrigin(node) {
		const d = dock?.getBoundingClientRect();
		const right = d ? d.left + d.width / 2 > window.innerWidth / 2 : side() !== "left";
		return `${node.style.top === "auto" ? "bottom" : "top"} ${right ? "right" : "left"}`;
	}
	function placeDock(x, y) {
		if (!dock) return;
		const size = dock.offsetWidth || 52;
		dock.style.left = `${Math.round(Math.min(Math.max(EDGE, x), window.innerWidth - size - EDGE))}px`;
		dock.style.top = `${Math.round(Math.min(Math.max(EDGE, y), window.innerHeight - size - EDGE))}px`;
		dock.dataset.moved = "";
	}
	function saveDockPosition() {
		if (dock && "moved" in dock.dataset) setModuleSetting("look", "dockPos", `${parseInt(dock.style.left, 10)},${parseInt(dock.style.top, 10)}`);
	}
	function applyDockPosition() {
		if (!dock) return;
		const m = /^(-?d+),(-?d+)$/.exec(getModuleSetting("look", "dockPos") || "");
		if (m) placeDock(Number(m[1]), Number(m[2]));
		else {
			dock.style.left = dock.style.top = "";
			delete dock.dataset.moved;
		}
	}
	function resetPosition() {
		setModuleSetting("look", "dockPos", "");
		setModuleSetting("look", "panelPos", "");
		applyDockPosition();
		if (panel) placeNearDock(panel);
	}
	function makeDraggable(node, handle) {
		handle.title = t("panel.dragHint");
		handle.addEventListener("pointerdown", (event) => {
			if (event.button !== 0 || !dock || event.target.closest("button")) return;
			const d = dock.getBoundingClientRect();
			const startX = event.clientX;
			const startY = event.clientY;
			handle.setPointerCapture(event.pointerId);
			node.dataset.dragging = "";
			const move = (e) => {
				placeDock(d.left + e.clientX - startX, d.top + e.clientY - startY);
				placeNearDock(node);
			};
			const up = () => {
				handle.removeEventListener("pointermove", move);
				handle.removeEventListener("pointerup", up);
				handle.removeEventListener("pointercancel", up);
				delete node.dataset.dragging;
				saveDockPosition();
			};
			handle.addEventListener("pointermove", move);
			handle.addEventListener("pointerup", up);
			handle.addEventListener("pointercancel", up);
		});
		handle.addEventListener("dblclick", (event) => {
			if (!event.target.closest("button")) resetPosition();
		});
	}
	window.addEventListener("resize", () => {
		if (dock && "moved" in dock.dataset) placeDock(parseInt(dock.style.left, 10), parseInt(dock.style.top, 10));
		if (panel) placeNearDock(panel);
	});
	var dragged = false;
	function makeDockDraggable(button) {
		button.addEventListener("pointerdown", (event) => {
			if (event.button !== 0) return;
			const rect = button.getBoundingClientRect();
			const startX = event.clientX;
			const startY = event.clientY;
			dragged = false;
			button.setPointerCapture(event.pointerId);
			const move = (e) => {
				if (!dragged && Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
				if (!dragged) {
					dragged = true;
					button.dataset.dragging = "";
				}
				placeDock(rect.left + e.clientX - startX, rect.top + e.clientY - startY);
				if (panel) placeNearDock(panel);
			};
			const up = () => {
				button.removeEventListener("pointermove", move);
				button.removeEventListener("pointerup", up);
				button.removeEventListener("pointercancel", up);
				delete button.dataset.dragging;
				if (dragged) saveDockPosition();
			};
			button.addEventListener("pointermove", move);
			button.addEventListener("pointerup", up);
			button.addEventListener("pointercancel", up);
		});
	}
	function togglePanel(force) {
		const open = force ?? !panelOpen;
		if (open === panelOpen) return;
		panelOpen = open;
		if (open) {
			panel = buildPanel();
			portal(panel);
			renderBody();
			placeNearDock(panel);
			popIn(panel, panelOrigin(panel));
			panel.querySelector(".pfd-w-act, button")?.focus({ preventScroll: true });
		} else if (panel) {
			const node = panel;
			panel = null;
			jobView?.destroy();
			jobView = null;
			popOut(node).then(() => node.remove());
			dock?.focus({ preventScroll: true });
		}
	}
	function updateDock() {
		if (!dock || !dockRing || !dockBadge) return;
		const job = currentJob();
		dock.dataset.side = side();
		if (!job || !isBusy()) {
			dockRing.setValue(null);
			dockBadge.textContent = job?.state.phase === "done" && job.state.files.done ? "✓" : "";
			return;
		}
		const { files } = job.state;
		const handled = files.done + files.skipped + files.failed;
		dockRing.setValue(files.total ? handled / files.total : .02);
		const left = files.total - handled;
		dockBadge.textContent = left > 0 ? left > 999 ? "999+" : String(left) : "";
	}
	var gearTimer = 0;
	function placeGear() {
		if (!dock || !dockGear) return;
		const d = dock.getBoundingClientRect();
		const size = dockGear.offsetWidth || 34;
		const toLeft = d.left + d.width / 2 > window.innerWidth / 2;
		dockGear.style.left = `${Math.round(toLeft ? d.left - size - 8 : d.right + 8)}px`;
		dockGear.style.top = `${Math.round(d.top + (d.height - size) / 2)}px`;
	}
	function showGear() {
		if (!dockGear || !dock || "dragging" in dock.dataset) return;
		clearTimeout(gearTimer);
		placeGear();
		dockGear.dataset.show = "";
	}
	function hideGear(now = false) {
		clearTimeout(gearTimer);
		const hide = () => {
			if (dockGear) delete dockGear.dataset.show;
		};
		if (now) hide();
		else gearTimer = window.setTimeout(hide, 280);
	}
	function mountGear() {
		if (!dock) return;
		dockGear = el("button", {
			type: "button",
			className: "pfd-dock-gear",
			title: t("panel.settings")
		}, [kitIcon("settings")]);
		dockGear.setAttribute("aria-label", t("panel.settings"));
		dockGear.addEventListener("click", () => {
			hideGear(true);
			openSettings();
		});
		for (const node of [dock, dockGear]) {
			node.addEventListener("pointerenter", (e) => {
				if (e.pointerType !== "touch") showGear();
			});
			node.addEventListener("pointerleave", () => hideGear());
		}
		dock.addEventListener("focus", () => dock?.matches(":focus-visible") && showGear());
		dockGear.addEventListener("focus", showGear);
		dockGear.addEventListener("blur", () => hideGear());
		dock.addEventListener("pointerdown", () => hideGear(true));
		portal(dockGear);
		onLanguageChange(() => {
			if (!dockGear) return;
			dockGear.title = t("panel.settings");
			dockGear.setAttribute("aria-label", t("panel.settings"));
		});
	}
	var dockFrame = 0;
	var scheduleDock = () => {
		if (dockFrame) return;
		dockFrame = requestAnimationFrame(() => {
			dockFrame = 0;
			updateDock();
		});
	};
	function mountUi() {
		addKitStyles("pfd-app", appStyles);
		dockRing = ring();
		dockBadge = el("span", { className: "pfd-dock__badge" });
		dock = el("button", {
			type: "button",
			className: "pfd-dock"
		}, [
			kitIcon("download"),
			dockRing,
			dockBadge
		]);
		dock.setAttribute("aria-label", t("dock.label"));
		dock.title = t("dock.title");
		dock.addEventListener("click", () => {
			if (dragged) {
				dragged = false;
				return;
			}
			togglePanel();
		});
		makeDockDraggable(dock);
		portal(dock);
		mountGear();
		applyDockPosition();
		updateDock();
		let jobOff = null;
		jobEvents.on("job", (job) => {
			jobOff?.();
			jobOff = job ? (() => {
				const a = job.on("change", scheduleDock);
				const b = job.on("finish", () => {
					if (dock) bump(dock);
					renderBody();
				});
				return () => {
					a();
					b();
				};
			})() : null;
			updateDock();
			if (job) togglePanel(true);
			renderBody();
		});
		actionEvents.on("change", () => renderBody());
		onPageChange(() => queueMicrotask(renderBody));
		onLanguageChange(() => {
			if (dock) dock.setAttribute("aria-label", t("dock.label"));
			jobView?.destroy();
			jobView = null;
			renderBody();
		});
		window.addEventListener("keydown", (e) => {
			if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyX") {
				e.preventDefault();
				togglePanel();
				return;
			}
			if (e.key === "Escape" && panelOpen && !e.defaultPrevented) {
				const active = document.activeElement;
				if (!(active && active !== document.body && active.id !== "pfd-root") && !getKitRoot().querySelector(".pfd-ui-dialog")) togglePanel(false);
			}
		});
	}
	function refreshPanel() {
		applyDockPosition();
		if (panel) {
			panel.dataset.side = side();
			placeNearDock(panel);
		}
		updateDock();
		renderBody();
	}
	var ACCENT_LABELS = {
		fanbox: "Fanbox blue",
		blue: "Blue",
		cyan: "Cyan",
		green: "Green",
		yellow: "Yellow",
		orange: "Orange",
		red: "Red",
		pink: "Pink",
		violet: "Violet"
	};
	var DOCK_SIZES = {
		small: 42,
		medium: 52,
		large: 64
	};
	var RADII = {
		square: "0.25rem",
		default: "0.5rem",
		round: "0.9rem"
	};
	var appliedVars = [];
	function themePalette(theme) {
		if (theme === "site") return getSitePalette();
		return theme?.startsWith("preset.") ? PRESETS.find((p) => `preset.${p.id}` === theme) ?? null : null;
	}
	function lookAccent() {
		const key = getModuleSetting(LOOK, "accent");
		return key === "site" ? getSitePalette()?.accent : ACCENTS[key];
	}
	function dockColorFor(choice) {
		if (choice === "custom") return getModuleSetting(LOOK, "dockCustom");
		if (choice === "fanbox") return ACCENTS.fanbox;
		if (choice === "accent") return lookAccent() ?? themePalette(getModuleSetting(LOOK, "theme"))?.accent ?? getSitePalette()?.accent ?? ACCENTS.fanbox;
		return null;
	}
	function applyAppearance() {
		const g = (key) => getModuleSetting(LOOK, key);
		const theme = g("theme");
		const palette = themePalette(theme);
		const site = document.documentElement.dataset.pfdSiteTheme;
		const dark = palette ? isDarkPalette(palette) : theme === "light" || theme === "dark" ? theme === "dark" : site ? site === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
		setKitTheme(dark ? "dark" : "light");
		const vars = palette ? paletteTokens(palette) : {};
		const accent = lookAccent();
		if (accent) Object.assign(vars, accentTokens(accent, vars["--pfd-muted-foreground"] ?? (dark ? "#a1a1aa" : "#71717a")));
		vars["--pfd-radius"] = RADII[g("radius")] ?? RADII.default;
		vars["--pfd-dock-size"] = `${DOCK_SIZES[g("dockSize")] ?? DOCK_SIZES.medium}px`;
		const dockBg = dockColorFor(g("dockColor"));
		if (dockBg) {
			vars["--pfd-dock-bg"] = dockBg;
			vars["--pfd-dock-fg"] = readableOn(dockBg);
		}
		const host = getKitRoot().host;
		for (const name of appliedVars) if (!(name in vars)) host.style.removeProperty(name);
		for (const [name, value] of Object.entries(vars)) host.style.setProperty(name, value);
		appliedVars = Object.keys(vars);
	}
	function applyKitTheme() {
		applyAppearance();
	}
	var LOOK = "look";
	var APPEARANCE_KEYS = [
		"theme",
		"accent",
		"radius",
		"dockSize",
		"dockColor",
		"dockCustom"
	];
	var MOVED_KEYS = [
		...APPEARANCE_KEYS,
		"motion",
		"dockSide",
		"panelPos"
	];
	function moveOldLookSettings() {
		for (const key of MOVED_KEYS) {
			const old = readRaw(`mod.core.${key}`);
			if (old === void 0) continue;
			if (readRaw(`mod.${LOOK}.${key}`) === void 0) writeRaw(`mod.${LOOK}.${key}`, old);
			writeRaw(`mod.core.${key}`, void 0);
		}
	}
	var coreModule = {
		id: "core",
		name: "General",
		description: "Language and advanced settings. The look of the panel is under Interface.",
		group: "core",
		section: "general",
		pages: "any",
		locked: true,
		settings: [{
			key: "lang",
			type: "select",
			default: "auto",
			label: "Language",
			options: [{
				value: "auto",
				label: "Auto (browser language)"
			}, ...LANGUAGES.map((l) => ({
				value: l.code,
				label: l.name
			}))]
		}, {
			key: "showAdvanced",
			type: "boolean",
			default: false,
			label: "Show advanced settings"
		}],
		setup(ctx) {
			moveOldLookSettings();
			applyAppearance();
			setMotionPreference(getModuleSetting(LOOK, "motion"));
			ctx.settings.onChange("lang", () => reloadLanguage());
			mountUi();
		}
	};
	var lookModule = {
		id: LOOK,
		name: "Panel and button",
		description: "Theme, colours and corners of the panel; size, colour and place of the download button.",
		group: "interface",
		section: "interface",
		pages: "any",
		locked: true,
		settings: [
			{
				key: "theme",
				type: "select",
				default: "auto",
				label: "Panel theme",
				optionPreview: (v) => {
					if (v === "auto") return splitSwatch("#f4f4f5", "#18181b");
					if (v === "light") return paletteSwatch({
						bg: "#ffffff",
						surface: "#f4f4f5",
						accent: "#18181b"
					});
					if (v === "dark") return paletteSwatch({
						bg: "#09090b",
						surface: "#27272a",
						accent: "#fafafa"
					});
					const p = themePalette(v);
					return p ? paletteSwatch(p) : glyph("—");
				},
				options: [
					{
						value: "auto",
						label: "Like the system"
					},
					{
						value: "light",
						label: "Light"
					},
					{
						value: "dark",
						label: "Dark"
					},
					{
						value: "site",
						label: "Like the site theme"
					},
					...PRESETS.map((p) => ({
						value: `preset.${p.id}`,
						label: p.label
					}))
				]
			},
			{
				key: "accent",
				type: "select",
				default: "auto",
				label: "Accent colour",
				optionPreview: (v) => v === "auto" ? glyph("◐") : colorDot(v === "site" ? getSitePalette()?.accent : ACCENTS[v]),
				options: [
					{
						value: "auto",
						label: "From the theme"
					},
					{
						value: "site",
						label: "Like the site theme"
					},
					...Object.keys(ACCENTS).map((id) => ({
						value: id,
						label: ACCENT_LABELS[id] ?? id
					}))
				]
			},
			{
				key: "radius",
				type: "select",
				default: "default",
				label: "Corners",
				optionPreview: (v) => cornerSample(RADII[v] ?? RADII.default),
				options: [
					{
						value: "square",
						label: "Sharp"
					},
					{
						value: "default",
						label: "Rounded"
					},
					{
						value: "round",
						label: "Very round"
					}
				]
			},
			{
				key: "motion",
				type: "select",
				default: "auto",
				label: "Animations",
				optionHints: {
					auto: "Follows the system \"reduce motion\" setting.",
					on: "The panel slides and fades in, the button springs when pressed.",
					off: "Everything appears at once, without movement."
				},
				options: [
					{
						value: "auto",
						label: "Like the system"
					},
					{
						value: "on",
						label: "On"
					},
					{
						value: "off",
						label: "Off"
					}
				]
			},
			{
				key: "dockSide",
				type: "select",
				default: "right",
				label: "Download button position",
				hint: "You can also drag the button and the panel. Choosing a corner here puts both back.",
				optionPreview: (v) => cornerOfScreen(v === "left" ? "left" : "right"),
				options: [{
					value: "right",
					label: "Bottom right"
				}, {
					value: "left",
					label: "Bottom left"
				}]
			},
			{
				key: "dockSize",
				type: "select",
				default: "medium",
				label: "Download button size",
				optionPreview: (v) => dockSample(DOCK_SIZES[v] ?? 52),
				options: [
					{
						value: "small",
						label: "Small"
					},
					{
						value: "medium",
						label: "Medium"
					},
					{
						value: "large",
						label: "Large"
					}
				]
			},
			{
				key: "dockColor",
				type: "select",
				default: "theme",
				label: "Download button colour",
				optionPreview: (v) => {
					const bg = dockColorFor(v);
					return dockSample(52, bg ?? void 0, bg ? readableOn(bg) : void 0);
				},
				options: [
					{
						value: "theme",
						label: "Like the panel"
					},
					{
						value: "accent",
						label: "Accent colour"
					},
					{
						value: "fanbox",
						label: "Fanbox blue"
					},
					{
						value: "custom",
						label: "Custom"
					}
				]
			},
			{
				key: "dockCustom",
				type: "color",
				default: "#ff6f91",
				label: "Button colour",
				visibleIf: (get) => get("dockColor") === "custom"
			},
			{
				key: "panelPos",
				type: "text",
				default: "",
				label: "Panel position",
				visibleIf: () => false
			},
			{
				key: "dockPos",
				type: "text",
				default: "",
				label: "Button position",
				visibleIf: () => false
			}
		],
		settingsExtra: () => previewBlock(panelPreview()),
		setup(ctx) {
			window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyAppearance());
			for (const key of APPEARANCE_KEYS) ctx.settings.onChange(key, () => applyAppearance());
			ctx.settings.onChange("motion", (v) => setMotionPreference(v));
			ctx.settings.onChange("dockSide", () => {
				ctx.settings.set("dockPos", "");
				ctx.settings.set("panelPos", "");
				refreshPanel();
			});
		}
	};
	var FILE_TYPE_LABELS = {
		image: "Images",
		music: "Music",
		video: "Video",
		compressed: "Archives",
		ps: "Photoshop files",
		other: "Other files"
	};
	var filtersModule = {
		id: "filters",
		name: "Filters",
		description: "Which posts and files to take. Off: everything.",
		group: "tools",
		section: "filters",
		pages: "any",
		settings: [
			...FILE_TYPE_NAMES.map((type) => ({
				key: `type.${type}`,
				type: "boolean",
				default: true,
				label: FILE_TYPE_LABELS[type] ?? type
			})),
			{
				key: "free",
				type: "boolean",
				default: true,
				label: "Free posts"
			},
			{
				key: "paid",
				type: "boolean",
				default: true,
				label: "Paid posts"
			},
			{
				key: "feeMode",
				type: "select",
				default: "off",
				label: "Plan price",
				options: [
					{
						value: "off",
						label: "Any"
					},
					{
						value: ">=",
						label: "At least"
					},
					{
						value: "=",
						label: "Exactly"
					},
					{
						value: "<=",
						label: "At most"
					}
				]
			},
			{
				key: "fee",
				type: "number",
				default: 500,
				min: 0,
				step: 100,
				unit: "JPY",
				label: "Price",
				visibleIf: (get) => get("feeMode") !== "off"
			},
			{
				key: "titleMust",
				type: "list",
				default: [],
				label: "Title contains one of",
				hint: "One word per line. Empty: any title."
			},
			{
				key: "titleNot",
				type: "list",
				default: [],
				label: "Title contains none of"
			},
			{
				key: "nameMust",
				type: "list",
				default: [],
				label: "File name contains one of"
			},
			{
				key: "nameNot",
				type: "list",
				default: [],
				label: "File name contains none of"
			}
		]
	};
	var scopeModule = {
		id: "scope",
		name: "Crawl range",
		description: "All posts, a date range, an ID range or the newest posts. Also set in the download panel.",
		group: "core",
		section: "filters",
		pages: "any",
		locked: true,
		settings: [
			{
				key: "mode",
				type: "select",
				default: "all",
				label: "Take",
				options: [
					{
						value: "all",
						label: "All posts"
					},
					{
						value: "date",
						label: "By date"
					},
					{
						value: "id",
						label: "By post ID"
					},
					{
						value: "count",
						label: "Newest posts"
					}
				]
			},
			{
				key: "dateFrom",
				type: "date",
				default: "",
				label: "Published from",
				visibleIf: (get) => get("mode") === "date"
			},
			{
				key: "dateTo",
				type: "date",
				default: "",
				label: "Published until",
				visibleIf: (get) => get("mode") === "date"
			},
			{
				key: "idFrom",
				type: "number",
				default: 0,
				min: 0,
				label: "From post ID",
				visibleIf: (get) => get("mode") === "id"
			},
			{
				key: "idTo",
				type: "number",
				default: 0,
				min: 0,
				label: "Up to post ID",
				hint: "0: no bound.",
				visibleIf: (get) => get("mode") === "id"
			},
			{
				key: "count",
				type: "number",
				default: 20,
				min: 1,
				max: 1e4,
				label: "How many",
				hint: "Per creator when downloading followed creators.",
				visibleIf: (get) => get("mode") === "count"
			}
		],
		setup() {
			const old = (key) => readRaw(`mod.filters.${key}`);
			const from = old("dateFrom");
			const to = old("dateTo");
			const idMode = old("idMode");
			const id = Number(old("id") ?? 0);
			if (from === void 0 && to === void 0 && idMode === void 0) return;
			if (isModuleEnabled("filters")) {
				if (from || to) {
					setModuleSetting("scope", "mode", "date");
					setModuleSetting("scope", "dateFrom", String(from ?? ""));
					setModuleSetting("scope", "dateTo", String(to ?? ""));
				} else if (idMode === ">" || idMode === "<") {
					setModuleSetting("scope", "mode", "id");
					setModuleSetting("scope", idMode === ">" ? "idFrom" : "idTo", Math.max(0, idMode === ">" ? id + 1 : id - 1));
				}
			}
			for (const key of [
				"dateFrom",
				"dateTo",
				"idMode",
				"id"
			]) writeRaw(`mod.filters.${key}`, void 0);
		}
	};
	var textModule = {
		id: "content.text",
		name: "Save post text",
		description: "The post body next to its files, as plain text or a standalone HTML page.",
		group: "content",
		section: "content",
		pages: "any",
		defaultEnabled: false,
		settings: [{
			key: "format",
			type: "select",
			default: "txt",
			label: "Format",
			optionHints: {
				txt: "Only the words: paragraphs as lines, links as plain addresses. Opens anywhere.",
				html: "A page that opens in the browser and keeps headings, bold text and links."
			},
			options: [{
				value: "txt",
				label: "Text (.txt)"
			}, {
				value: "html",
				label: "Web page (.html)"
			}]
		}]
	};
	var linksModule = {
		id: "content.links",
		name: "Save external links",
		description: "Links from the post (Google Drive, MEGA, embeds) into a text file.",
		group: "content",
		section: "content",
		pages: "any"
	};
	var commentsModule = {
		id: "content.comments",
		name: "Save comments",
		description: "Comments go into the post text file. Costs extra API requests per post.",
		group: "content",
		section: "content",
		pages: "any",
		defaultEnabled: false,
		requires: ["content.text"]
	};
	var coverModule = {
		id: "content.cover",
		name: "Save cover image",
		description: "The post cover, also for posts you cannot open.",
		group: "content",
		section: "content",
		pages: "any"
	};
	var namingModule = {
		id: "naming",
		name: "File names",
		description: "Templates for paths. \"/\" makes folders.",
		group: "core",
		section: "naming",
		pages: "any",
		locked: true,
		settings: [
			{
				key: "imageTemplate",
				type: "template",
				default: DEFAULT_IMAGE_TEMPLATE,
				label: "Images",
				placeholder: DEFAULT_IMAGE_TEMPLATE
			},
			{
				key: "fileTemplate",
				type: "template",
				default: DEFAULT_FILE_TEMPLATE,
				label: "Other files",
				placeholder: DEFAULT_FILE_TEMPLATE
			},
			{
				key: "dateFormat",
				type: "text",
				default: "YYYY-MM-DD",
				label: "Date format",
				hint: "YYYY MM DD hh mm ss"
			},
			{
				key: "zeroPadding",
				type: "boolean",
				default: false,
				label: "Pad numbers with zeros"
			},
			{
				key: "zeroPaddingLength",
				type: "number",
				default: 3,
				min: 2,
				max: 9,
				label: "Digits",
				visibleIf: (get) => get("zeroPadding") === true
			},
			{
				key: "pathLimit",
				type: "select",
				default: "auto",
				label: "Shorten long paths",
				hint: "Windows cannot save a file whose full path, with C:\\Users\\…\\Downloads\\, is over 260 characters. Long titles are cut with \"…\" to fit.",
				optionHints: {
					auto: "Only on Windows. Elsewhere only single names over 255 are cut.",
					always: "Also on other systems: handy if the files will be copied to Windows.",
					never: "Paths stay as long as they come out. On Windows such files fail to save."
				},
				options: [
					{
						value: "auto",
						label: "On Windows"
					},
					{
						value: "always",
						label: "Always"
					},
					{
						value: "never",
						label: "Never"
					}
				]
			},
			{
				key: "maxPath",
				type: "number",
				default: 180,
				min: 60,
				max: 400,
				step: 10,
				unit: "chars",
				label: "Longest path",
				hint: "Counted from the downloads folder. 260 minus the length of that folder's own path, with room to spare.",
				visibleIf: (get) => get("pathLimit") !== "never"
			},
			{
				key: "saved",
				type: "list",
				default: [],
				label: "Saved templates",
				visibleIf: () => false
			}
		]
	};
	var historyModule = {
		id: "history",
		name: "Download history",
		description: "Remembers saved files and posts, to skip them and to fetch only new posts.",
		group: "tools",
		section: "history",
		pages: "any",
		settings: [{
			key: "dedup",
			type: "boolean",
			default: true,
			label: "Skip files that were downloaded before"
		}, {
			key: "onlyNew",
			type: "boolean",
			default: false,
			label: "Only new posts",
			hint: "Stops reading a creator at the first post you already have."
		}],
		setup() {
			loadHistory();
		}
	};
	var limitsModule = {
		id: "limits",
		name: "Daily limit",
		description: "Pauses downloads after this much in a day, to stay gentle with Fanbox.",
		group: "tools",
		section: "download",
		pages: "any",
		settings: [{
			key: "dailyGiB",
			type: "number",
			default: 10,
			min: 1,
			max: 1e3,
			unit: "GiB",
			label: "Limit per day"
		}],
		settingsExtra: () => {
			const list = el("div", { className: "pfd-days" });
			dailyHistory().then((rows) => {
				if (!rows.length) {
					list.append(el("div", { className: "pfd-set__hint" }, [t("limits.noHistory")]));
					return;
				}
				const total = rows.reduce((sum, r) => sum + r.bytes, 0);
				list.append(el("div", { className: "pfd-days__head" }, [t("limits.history", { total: formatBytes(total) })]), ...rows.map((r) => el("div", { className: "pfd-days__row" }, [el("span", {}, [r.date]), el("span", {}, [formatBytes(r.bytes)])])));
			});
			return el("div", { className: "pfd-set pfd-set--stack" }, [list]);
		},
		setup() {
			loadLimits();
		}
	};
	function onlyNewWanted() {
		return isModuleEnabled("history") && getModuleSetting("history", "onlyNew");
	}
	async function runSource(source, label, onlyNew = onlyNewWanted(), mode) {
		const job = await startJob(source, label, {
			onlyNew,
			...mode ? { mode } : {}
		});
		if (job === "cancelled") return false;
		if (!job) {
			toast({
				title: t("panel.busy"),
				variant: "warning"
			});
			togglePanel(true);
			return false;
		}
		return true;
	}
	function typingTarget(event) {
		const target = event.composedPath()[0];
		if (!target || !(target instanceof HTMLElement)) return false;
		return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
	}
	var downloadModule = {
		id: "download",
		name: "Downloading",
		description: "How files are saved and how fast Fanbox is asked for data.",
		group: "core",
		section: "download",
		pages: "any",
		locked: true,
		settings: [
			{
				key: "mode",
				type: "select",
				default: "zip",
				label: "Save as",
				hint: "The panel also has buttons for the other way and for only listing the posts first.",
				optionHints: {
					zip: "Example: \"fanbox Artist 2026-12-04 15-30.zip\" with fanbox/Artist/2026-11-27-Post title/… inside.",
					files: "Example: Downloads/fanbox/Artist/2026-11-27-Post title/… — one folder per post."
				},
				options: [{
					value: "zip",
					label: "One archive per task"
				}, {
					value: "files",
					label: "Files in folders"
				}]
			},
			{
				key: "archiveStream",
				type: "boolean",
				default: true,
				label: "Ask where to save the archive",
				hint: "Chrome and Edge write it straight to disk while downloading: any size, little memory. Elsewhere the archive is saved in parts.",
				visibleIf: (get) => get("mode") === "zip"
			},
			{
				key: "archivePartMB",
				type: "number",
				default: 1024,
				min: 100,
				max: 4e3,
				step: 100,
				unit: "MB",
				label: "Archive part size",
				hint: "Used when the archive is kept in memory: it is saved in parts of this size.",
				visibleIf: (get) => get("mode") === "zip"
			},
			{
				key: "imageSize",
				type: "select",
				default: "original",
				label: "Image size",
				optionHints: {
					original: "The picture as the creator uploaded it: full resolution, often several MB.",
					thumbnail: "Long side about 1200 px, a few hundred KB: faster and smaller, less detail."
				},
				options: [{
					value: "original",
					label: "Original"
				}, {
					value: "thumbnail",
					label: "Thumbnail (1200 px)"
				}]
			},
			{
				key: "zipPerPost",
				type: "select",
				default: "auto",
				label: "One ZIP per post",
				hint: "For files in folders. Auto packs posts into ZIP only where the download method cannot create folders.",
				optionHints: {
					auto: "Folders where they can be made; elsewhere \"2026-11-27-Post title.zip\".",
					always: "Every post is saved as one \"2026-11-27-Post title.zip\".",
					never: "Always separate files, never packed."
				},
				options: [
					{
						value: "auto",
						label: "Auto"
					},
					{
						value: "always",
						label: "Always"
					},
					{
						value: "never",
						label: "Never"
					}
				]
			},
			{
				key: "conflict",
				type: "select",
				default: "uniquify",
				label: "When a file already exists",
				optionHints: {
					uniquify: "photo.png is already there: the new one is saved as \"photo (1).png\".",
					overwrite: "photo.png is replaced by the new file.",
					prompt: "The browser asks where to save each such file."
				},
				options: [
					{
						value: "uniquify",
						label: "Keep both (add a number)"
					},
					{
						value: "overwrite",
						label: "Overwrite"
					},
					{
						value: "prompt",
						label: "Ask every time"
					}
				]
			},
			{
				key: "threads",
				type: "number",
				default: 2,
				min: 1,
				max: 3,
				label: "Parallel file downloads",
				hint: "Files come from the CDN; at most 3."
			},
			{
				key: "downloadInterval",
				type: "number",
				default: 1,
				min: 0,
				max: 30,
				step: .1,
				unit: "s",
				label: "Pause between file downloads"
			},
			{
				key: "crawlInterval",
				type: "number",
				default: 1,
				min: 1,
				max: 30,
				step: .5,
				unit: "s",
				advanced: true,
				label: "Pause between Fanbox API requests",
				hint: "Requests go one at a time. Fanbox answers too many with errors and may limit the account."
			},
			{
				key: "fastMode",
				type: "boolean",
				default: false,
				advanced: true,
				label: "Faster API requests (0.3 s)",
				hint: "Risky: frequent requests can get your account rate-limited or flagged. Use only for small tasks."
			}
		]
	};
	var downloadPostModule = {
		id: "download.post",
		name: "Download this post",
		description: "Button on post pages, and the Alt+Q shortcut.",
		group: "download",
		pages: ["post"],
		setup() {
			registerAction({
				id: "post",
				moduleId: "download.post",
				pages: ["post"],
				order: 10,
				icon: "download",
				style: "primary",
				title: () => t("action.post.title"),
				description: () => t("action.post.description"),
				run: (page, mode) => runSource({
					kind: "post",
					postId: page.postId
				}, t("label.post", { id: page.postId }), false, mode)
			});
		},
		mount(ctx) {
			const onKey = (event) => {
				if (!event.altKey || event.ctrlKey || event.metaKey || event.code !== "KeyQ" || typingTarget(event)) return;
				event.preventDefault();
				const { postId } = ctx.page;
				if (postId) runSource({
					kind: "post",
					postId
				}, t("label.post", { id: postId }), false);
			};
			window.addEventListener("keydown", onKey);
			ctx.onCleanup(() => window.removeEventListener("keydown", onKey));
		}
	};
	var downloadCreatorModule = {
		id: "download.creator",
		name: "Download a creator",
		description: "All posts of a creator, or only the new ones. Selected cards can be downloaded on their own.",
		group: "download",
		pages: [
			"creator",
			"posts",
			"post"
		],
		setup() {
			registerAction({
				id: "creator",
				scoped: true,
				moduleId: "download.creator",
				pages: [
					"creator",
					"posts",
					"post"
				],
				order: 20,
				icon: "images",
				style: "primary",
				available: (page) => !!page.creatorId,
				title: () => onlyNewWanted() ? t("action.creator.titleNew") : t("action.creator.title"),
				description: (page) => t("action.creator.description", { creator: page.creatorId ?? "" }),
				run: (page, mode) => runSource({
					kind: "creator",
					creatorId: page.creatorId
				}, t("label.creator", { creator: page.creatorId }), onlyNewWanted(), mode)
			});
		}
	};
	var downloadTagModule = {
		id: "download.tag",
		name: "Download a tag",
		description: "Posts of a creator with one tag.",
		group: "download",
		pages: ["tag"],
		setup() {
			registerAction({
				id: "tag",
				scoped: true,
				moduleId: "download.tag",
				pages: ["tag"],
				order: 15,
				icon: "tag",
				style: "primary",
				available: (page) => !!page.creatorId && !!page.tag,
				title: () => t("action.tag.title"),
				description: (page) => t("action.tag.description", { tag: page.tag ?? "" }),
				run: (page, mode) => runSource({
					kind: "tag",
					creatorId: page.creatorId,
					tag: page.tag
				}, t("label.tag", {
					creator: page.creatorId,
					tag: page.tag
				}), onlyNewWanted(), mode)
			});
		}
	};
	var downloadSupportingModule = {
		id: "download.supporting",
		name: "Download supported creators",
		description: "The feed of creators you support.",
		group: "download",
		pages: ["home", "supporting"],
		setup() {
			registerAction({
				id: "supporting",
				scoped: true,
				moduleId: "download.supporting",
				pages: ["home", "supporting"],
				order: 30,
				icon: "heart",
				style: "primary",
				title: () => t("action.supporting.title"),
				description: () => t("action.supporting.description"),
				run: (_page, mode) => runSource({ kind: "supporting" }, t("label.supporting"), onlyNewWanted(), mode)
			});
		}
	};
	var downloadFollowingModule = {
		id: "download.following",
		name: "Download followed creators",
		description: "Every creator you follow, one after another. Big: hold the button to start.",
		group: "download",
		pages: [
			"home",
			"following",
			"supporting"
		],
		defaultEnabled: true,
		setup() {
			registerAction({
				id: "following",
				scoped: true,
				moduleId: "download.following",
				pages: [
					"home",
					"following",
					"supporting"
				],
				order: 40,
				icon: "user",
				style: "hold",
				title: () => t("action.following.title"),
				description: () => t("action.following.description"),
				run: (_page, mode) => runSource({ kind: "following" }, t("label.following"), onlyNewWanted(), mode)
			});
		}
	};
	var LOGO_DARK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASQAAAAoCAYAAABXTIcjAAAPPUlEQVR4Xu1d7bXbNhIFpALWrmDtCiKTBcSpIEkFa1cQuwI7FcRbQeIK1qlgXwoQ87aCOBXELoDEntEB34EozNwLENJ7yrH+igTxNRd3LgYD7778vvTAlx742/TAbrd7tN1uvw0hPPHeP08bFkK49d5/HMfx19vb248PsdG+7/tQWrEQwkdpWAjhZpomadwtWwb6Xgjhx2EY3qbl9X3/i3Pun9Y3xnF8iTq567qfvfdPtHJCCP8bhuFV+n/XdTfe+6+tb+/3ez//33XdO+/9D6g/0nesZ5nvO+fe7/f7F+ib6f+73W633W5/KnlHe3a/339jlRPH71/Mt0IIL4dhkPGmfrvd7vl2u/0vengcx29ub29vtOdQObn30TtGnaQen5xzN+M4/lZiP0b9n2w2mzfee3YeyLd/tPpEvtV13Svv/bfA9lqV87IKkDKVux3H8TVqnLxXA0hd173w3v9sdUoI4fUwDO+MARMD/B2UcWIMDCCk4NL3/XfOuf+sNZD5fdRf8lypEcs7K4zppGkIXLuu+8NaCBYFFoFrQTvMcne73ZPtdvuHNm6NAWn5GQoctLr1ff9DCOGt9/4RmnfL/0MI76ZpEkARgDz5oX6JL/y63+9l3qu/ruv+suoXQvhtGIbnrQDpUBFp3DAMr62KIQPLMaQIZNJh/9DKFtY2DMNTY9Bk1VVX6RDCn8MwnLCnUkCKlPkvNDEYECEngxvH8Slih8v6FBgyaoqzAIltw/wRNI617QghfJqmSfopa3hxjqnewpkBabaft8Mw/Ag7PHkgsn6WFWlFC6EQBpntm77vPzjnEEtS5yBDKOb+bQpIEZR+GYbhpQEMpouoAVLXdbICvLEGS6PlAhKbzUZWaXUF0QCiFJCkfl3Xia/+lVXXEMK/l+5hjbFpQIom9aUAiZmMy7qWAGxJO9AiYC2WlwCkaD8nkoU2lo3AaC5eBSWmjzW7jUAvLvWRnpW2KZ3DzQEJdWotQ4rMQ4Q4lSVpWgoyCsuoKwEJ6kgzRbWAgwHhGv1IvslMMgRq8/8WQyrRjxKWROtIhe24sfSuhwBI0gfjOD5DuhI5N9ghnJ9T+wfZgcZsGYacLhRnAaTYqVkKVwtIkXkwLOnxknoiDcNaOdFASL2WBsnqSEh7YagyWvW1GVloyObEBoAkut2u0DJoHam0HRb7eiiAJGK3BZxxQ8LUQwv7++5xbT6R/fz9fr8X9+7uhxakJRk4GyA557JC1xpAYljSUtwmOvLzfr9XXbkaQGJ1JOSa9H0PjRmVcZ+AxPbDso4lOhIxvkfFA9fiXjWktKIAOE0XqBaMonfzcZomYWgnehJhC0c2XyOVMID0fhzHu23YzWYjvqDsepnb8BpLWgNIDEtaTmYCoU2fnRiErKjbdZ2ERqA+OllRFqsL0tuyQjwzIUsN2SpTY0gsU8yVzQJtaTsssGvNkJZuubgv0X6E6aMwlmyYQkl7JYwlhufIgitxSWg+HoZC27Fmvp2OW41UAgEpt6JE5PuA4nOcczkKh4zMBAjGJ50FSOLZz+M4PrF2XmoBCQFhHHi1rczg1+pH8m2mfBS7g4DPiskSY3HOPTKMxATr+dtMO5b11Np1bkBK6iybLLLxoQKEBgrMvHLOybz+Lg3DiTYrMUXmxtDMkrQda7TQpnhBSCUnoTpVgBQntBm3oRncWoYk5RKDctAgkPBn0fd58tQCElodYv8cYi9yhk2+T4u/y28whrwWkIDL+V4ASdtOZnYhWWDN9G9Wo7oUIEWmb8bWGbvNZjxP9ExUURzZxNxXmrCO5uXMQIn5lSUD1YAUO9WMYlairlcxJBYMx3F8vNlsfjcC8iA7Ytooz+RcFoKdCTVWY6eYiG/WrckBHjFhZLfHjG62GBLSj4QBRIakrdi3+/3+GWJhTDuWZWgxSZcEJFRvxXaYoFsUACpHS9ButcxNNSwFsSTxjJxzUlcr7i/rHawCJLQLdC5AIlmShOdbsQ9UvEctQ4pgBnUkAc4aAbE2/qjE1VkDSEg/krKlLtaxD61vUoBBhq0BWm436SEBUq7vGXZDhgysCktBLEl2CS3biy5lViq5WkBiGIi1urLsYg0gEa6lykJQqP0a/Yh1ddYAEmJ4wiqJMYQ6Ui0g5bbWLwlIyKhzwEIQAGqTgw0bsMI5CJakmp8llawCJGSsOWGuhYY0t5QxeKVX6DgX1EbNZWN0Ak1nIwy16vxaKbNYCUiqOx8PMR9ik/q+V48EMTrSCkA6OXJzSUDq+17dujeOMaEzgfS8RnZIaFHwfKlie6ZUUg1ISCOIDTrRIFBHMEJziduR6xSWHa3RkFitK8d0GCMracN9aEhgnO8MBwA+1JGIvvqsRfcv59olACnJsmDJCdmD4oTtmAfM03nALLTWgsTEBNaQgWpAYs7R5DQAolMpbWduLNOxi46hV5G1gIQYQKzXidEhrWCtfsS6bCEEiT8z8+ZM0/R+ebAXgUTKnJFrh3Qk5lve+2yalUzMWtPASBHPvfd3qXlCCDt0Ij9lj+dktMj909j7AtTgyYklKKGFtBiQYjzDTyjvinZWqzUgoQlZ2iHL5xnAA0cn4EnpzNETMzPBWv2IBSRVBEj+qBFf03cILWVtHqOnVlqRNFauNUNi+i99RsBomqbnuU0OZp6XuNho0WMAqYIlQTLAANIhGVvScSrVXHRuNkamNSCxLCbWDeZtaQ1IMcGVmQhtOZHQkZHa82ulKy5jUAogmeEgKetBAity4ZGhCtgDNnBnJPcJSLKAT9MkwYxaXiKYiA6djSxlN6jvo+3RLAmxIykPAhIzKZfPWC7FOQCJFbcZkbQ1ICGDiyvREXijPmIGFo0bMmT0/vx/DpCs+ufmBnheDR5lmF4EJDN+ZwbI+wKk6Nq9HcdR3N9rAyRK3JY2DsPwGM2rswCSRR2RsTGovFjpJdALJkSLhg+TdLUGJCnP2kmK9boLQkMA1kI/YgwZTRwNkAigO2GpKH8USABnMof5XbCbd1gQ7guQ5r6MwPRyeWKeHa/7YEiIzTNeU/pMc0BC7kRrQGJ84UWn0DsRrDuIJgISEFO9DWkqLfQjdoIzoLRcfNB4GDnT1ahesNtDARIQzw8bC/cNSAkwncgdBNCbmTszCy10tRA5YOq0sD0zq2tzlw2BUWQLq4+OzI1k0htk3EnYKek7a0XtCGpyqNHUkWZQIwy6+vzagllCTaIGkBD41ojglmEgo0gOWps51cUNPkNO7c9y08cRAwAXRiTM8+g8GmqnvHdpUduKpdLmDsKIJgwp7g68QFnuWgMSMt7aTmkNSMgNi5PpkNAOAWAL/ejMDMk8/JnbxkfGZmXXRO8udvTU1MKiL1q3xdSksM3VOy6iorugG1+OkrShdpYCElo4og2okfJMfXL2h3JdVQNSTB8h1yB9YG4bmSvXymWrYUcJJaZZEgIIKRO5bAwQz9vP4MiImUyOYTQJu4QMqWTFjSBnshBN/2KCbLU+RoaxACSVqcarvdQrsloB0tz/5O7rEUsibIeWI5h5bZ2Lq2FHCftTQzkYQDpK0CaBcqU3XKSGQnQqFRhJaC2mfSLqmEyconvZtI+iCSBuyTRN74BAXxy2oNUHGXLpisu4pmL0zrnsnWve+6O7+Jb11owDtSMFEgb4tP5qDUixv8zD10tXlTg/BuN8WGJgLbTM0SawOKopeiEgIWGrZFVmmAL7PSL5058gQ56Zt/gMgGSKiDEO5a11+h3dPVcyFsiQawCJdANKqnn3bG0Ww0yMFwo6zdbvTIAE50SaLwv1L3KHEnbM3FEol6Zmc6GjMBthwig7pca+rxKQEDuSDpEgM3QxJOOSIGbDumwIACJ7EB1D1RaY1BKstaP61AASkaGArV7uuSw7RO3IABKTU+jk+2cCJHOzY6lBMZopM0fQcR1pvBazx7CjuEEgYr51Q1CWEFwrIJmnnmeWRYAJZElEGZSGxLBD55wcM9FuAG2mH0ldkCGXAhIj3K9BIy2wDrVD2dWDeaoyLuOJ7oG+ja66QgCzfB/lmIp1hgna0B2FsZysoE2wo0MgK2pbnF8nNxNdHSAhdpQ2lHzWvAOrJSAxZRlG20w/OgcgMSLtGkCK43oyVggUFECCCcouBEjF6USQBqv1UyJBwPijWMZJ4kCGHc3aLPNsLqbu6gCJiAw9WiFQlDQKNGRAhNllk0FmVg3NaFvqR+cAJLRyrgWj6Eac7CLVABJpLEdVbu2yMXOhJog09pOcSPh+ufvddd0btHkQG51d/JCrt9xFRZpXjiVdFSChyZdzM1AnatQxWVGa7LKxIKAZLqMNlBh9TV9a5aNNhpK6lbBE1A5NJ0THVc7FkJ49e/b1ZrN5Zbjmd5/OjTlq76LeNyEESScrP4l9UsMa0vcU8GWuoz/aIa9xMa8KkFDsQy7OhVwNVb+7JUNase3cVD9iwZER/WNZzA00MMIcgUROR0IGagASdSh0NtQahrQGhNde7177bU33YhhdLmiXCFWQCPM79/BqAAlNvEhVtZQnMCeRFgHdEpCi26ZGC5cwg9oJN7/H9CcLSKRWl71aPW1HDZtF7dDaUJrL5x4ASQ1yRG1eMzdq2ZEmfTDaYuqaXg0gIXZk3WTAUEfjHqxmLlsEpGJBtbV+1JohEfoRxfDIcTpadJBxgswTdEzSJQFJyxpZCt4VwKRpR1AIB8BvZuNIr6W6CkBa63ZFIEBRsdnUJK0ZEmN0Gf3C3AmsmHhNt/0J/YjaIawZ5zWAhN4ldBV4/KZibCQJvmSNPDqUmysHubgl346xezvlSi4UZmPedkIsWBL3dNCfrgKQmAYh0beUOs6D2RqQKnQkil2UTL6WDIkBETb6nlw4js4hIlBBbiejcUi9LsSQaDCKYyhCszD4r0rHf/G8+l3GHUcMHo1RlFsOCdwePCCRE97MKjgPHkrklrvRtDUgVehIFLsonZDMJEHGLN9kGB9Tzlz/0q1i1A70bUasvRAgyZnRtzXnRBntTZsfKHUuwX7ZG6ChdioxTA8ekBh2xB6UrSnrTIBE60ho9SkFotaiNmMMbJxWBGuYOyod77WAxCx45wAkAQLJVS/b8jFjRjZ1LTu+0g+bzUbmFcWWRKeSmKRcdsrEO2B2IqkDvSTT+ujZBv8dnpPJ55xDsRifGP/92vtDXEc5QQLaIV2xylCuvZ+urf5yhGez2byQsfXey/jO58nmZHEfpmm6ufQcJ+eb+z8OR7gT9SZ7mwAAAABJRU5ErkJggg==";
	var LOGO_LIGHT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASQAAAAoCAYAAABXTIcjAAAOXUlEQVR4Xu1d7bEltRGVIsBEYIgAiMBLBIYIYCPAROAlAkMEZiMAR2CIAIjASwRABHKdKWlqrkbd5+hj7nuX2qna2h9v7ow+uo9OH7V6Ynh7vR2BtyPwpxmBlNJfQgh/DyG8F0J4UXXs5xDCmxDCf2KM+P/ZXTGllAZahc7g3w+5c+iodAnv+yrG+Or4sJTStyGEv5IXvGSDnFL6d54o61G/xBj/Ub0bffyb9+4YYyx/Tyl9HUL4gg3G8TfevSkl+v4QwusY4+fsnVW/Pgwh/KvnN9a9McaPSR8wf5+J78I84n7pSinB6f4r3PxxjBFj2byE55x+L/zGeh3a8Xv2nx9jjLL/OO0HAP0zhKDaAdoAXzPHBO9KKcEfAHDeteo5L0cBqW4cBvRL1rncQQaALUDCIANMvAvvBxhYBgcH/Ik84+QMCiBUgPRJCOG7WQcpvxcAHLd2OXGeB9WRaVcYuKaU/kcWguM7usC1AxTc56aU4NBop3WtBKT6HRI4OLaNBRCLONhR7wWfgc8BIE+XMC74DRgX7N68Ukq/kfYBmF+sAqTSkK9jjF+ShnUDUnYgDNg7zrPfxBjfdyaNrdK/xhhhlDfXACDBKDD47KIgIhoD3vM+Y4eNft0FkDr6UJrozuNEP2A/GKem42Ub82zzSkAq3XoVY/yKGc7x75n1q6zIejQIBfpngdL3AksybTClpBCKbXxXAxI6/G2M8aUDDKOAhBUAlNS7mrQ8x9VY/bwVpAkQvYCUDRsT/AFp6zd1eDjobE0gZUbdwSzYo4LHkERjrN8hA2xnP9xFgLDRewASxuEUITi+hKhhFozK401QEsfYbHdKCSF1rWcdu7Xb8BWA5A6qEII0O5ZBBbqVx5KatFxwCtOpBwFJ0ZE2iup5e0pJAeGuEKe8TzQyCka4gQASY6atd1D2ONiPHzy965kAErr2EdOVRNuQ5u9wkzk+gh80ma3IkPf5vgqQ0MfmKjcKSJl5KA76bk09BQ3DdABhIk4OmVKSdCRBe1Gosuy8FdW/V8gG3Q76Xc8lg+wAsHqhxVOHbGWMGHAqemjPeB/vtSIFxV4+jTHCZvcrb0h5Gxo3ZOBKQGoKXZOAhJCLsaQbcVsw2D9ijGYoNwhIqo7khiYpJcWZ5fDm3oCUWa2ip9XOI+tIwvzWz/ZCi+cCSOaCnhdmFgKNghF+B/8CQzvpSYIv3Pj8iFSiANJr6EKHHgIpEbeybfjmoM4AksiSboxZQGg3ZhcmoRmypJQwsWyMTitKBRpMbxvSj/I4KiueZNgW01OZovESCWgHAMkEuwtCtpuwPIcvGHcwfWYblh7aM2+/ZIDBAokNG/bOMhXNHWtxrPd5G5FKFEBqbcOjg6Bmbn5OCKFF4ZiTMYBg27MY1G0yhfj1D0wU2XmheUAthxSAEO30VmvF8OTQpnZ60bjc3B2GViQnC84CO7KcxAXr8m6xH3VTLWdfzZCaOmFmDhCRPYCwQEHR5GDXnxzTcPI7kVPENoY2lmTtWAsL7W7TglRy6uMQIOUVVgGGFphNAVJ+N5uUzVEF4Y/uaEwwJGWr0xS2hdUFQzGkH3UwpFlA8kJOMO+SVdzCNroL2dGP+vnW5sddACm3m9mHtbnD8nnweFMUF3yijFXzGYJdbmAmLBRNMjAMSHlQGXu4CpAUMHw3J0KecovyiFN2JPbRCtmUNnorkbJTJ4U1LW8XDGZnmowJGc9nOhry1XCPtWL/HGP8iL1b7Ef9mGZO0tUhWxWOMwbc8h1ls4QlgCo6LJpqLggCS/oUDI1k5zcBdxaQ2C7QJYAksiSApbetTtnRDCDl3yo60mlXUHzvsH7UwSyGGZKgH5XjJt6xj+bYdDq2hWmtrPx7MiQGSK28J2WXWUkZUBa7GfbOfM8kA48MSAoD8RZYiV2MhmwiaJosREi1H9aP7gRIrtFDdxM0PqojDTIkDMFpa/3ODImFbCdgSSkxAiAtUiklKW2A5Jcpi63lfyYZmAUkFrKdRKvZXbZqdWRakjUgsjNPAhIzOrSvxSIVsB3Wj+4ESJ5t4BDzlpuUUvKOBFEdaQKQ8PqbRenOgORt3VvHmNiZwB67Zlou06IU2275nyuVDAOSmGPSop1sIKRQqsOpWoMisSMxdDIzlQUGgFecjEh0MrkPhsbDQgaTvTFdJ4+bN897nwngUx1JGCs4gJXdf2Nr9wCkzE5QZcGTE6wdNuY77gHzajFnZMKdf/HkRMtUXNCcASTlHE0ra5oNqgxIKmBUoyKvIurzCbVlh4JPTifshEjU3AMOwZHxczBQVjcH43lzj/Ds3XGEci2ujqS8yymzUuesrdaQMPfH0iJghexE/s4eB7QyWfMTwr8me6/apGhatRm6C2k3IGVkBMKzQ31WDsZqQFJW+uOgdDGLmZAtAxqL+1tHT1go2gWqEwxJIUMj4uv+G2EbebaOESpAeGVFdp3qAoakjN/xHuRmvTCypBU77wEkBUxYTqC6Y1f6SO1WAaRSjK081D0Qehhd60zMUkBSWUxuF63bUlvQAkBCMhorhHZjSMKRkSn9aDLcrYeoBUgsHNhZjyCwMqdwHTWL596icAwfVzOkHkD6MSczWiVAKCCxs5ED7IZGKwKb7yIDCiD1DGq51zs9fwUgMUZR2kVF0gsASdnRuAEYQfjvYnlPwJC8OT7ZBumvWxWBhWwZkFj+zgaQT8iQAEJgLADHRwMkVdz+PcaI3ED3ugqQTOooOBtF5QrpWQLe8XZapGs1IGU2wnSkHSgFxjCtH13JkBhAtKoLppTc+lFEo6MMSZiDbUF4QkAqZgc7QVtuTsyr8/VEDEk5AF76R5n9FYA0UwQLDe8FJCUWPuKMvBOhhoPMEAQBcWcBgqZC43C2CqkGrjynnBss9woU3qqZ7pWo8BY4FZC8vKhtY+EZAJLpuALQu3WpGgut4jdT4XLDfmgVh9WARBFwJUMSyxvU40IHpWJgTA+hhpALpbs6UgE1waHpGCtAohi48pwGIDERf0QEnzmEXA5as9CZid8jFSORclAX8GcH0suw3yRGivN1b1F7pAyKa7+rAAm7A5+zKnd5ZV6mIQnOa/mU7NSzonbuM3MG3LbpQsL7pvWjixkSO/zZSgVhgq13jIH99rij54WG35CvxYwA0qndeRGF7sI2Om4yyS8AJLZwwEzMTHmxPS3/cwnBDCABhMAevle+NnKg9EsAaZAdlWbILEkACMqQRCDeJp8cGXGLyYmMZrtNNCh5xRWB18pApjqgU3OpB5C8HU/sJlsHsdG9JYB08ANl97VmScx3ZDlCsWtSNWCEHZXum3alAFJdoA3OzJLlTN9YFbIJWgvzT4klKRPHNCRRi8LXJqBzeBUWu9MWrEG4CJCYk8FurG+u3XyLr9FuqxxGDyBR4HOMZikgZZtg58HqTHJ2v6wvCn44ewLB8z+zRK8CSF0iM0MBYSCk9wnFn34lBbDcusWHlWxaQ8rGx0RE5KHgHu/0u7wCCvPAHLnJCrznCuI9a5b399EqhnWOl5oiUrflCkCiNnH8EIQwvhLzF3Zy0fdmxni2ZTaGzPdM23pIQBLYEQYEuSfsw5A0JFnIkBgAYPWDjuFpC7S0hOrxFzEkph+pzWvdZ9VoZ+NaAxLLSbLaeAUgMUZZl8BlAIa2UxsRjuvgOc2cPfF8JjYIoNd5XwhqEoJHBSR26nljWQKYUJYkPEPSkPLKwjQACI3WF0CX6UdXaEjiqjsDSM3EOgFYW0DCQp9WO68AJAYwNSApYKoUaGPfKET/m4K2UJp5a7O44XTaoHk4QBLYEQaz7FgpWaTuirIYkGj453jsMv3oIkBiq/0MGJXftmoEdTGk3HelQNk9Qja2sLYqQbBFzWVJIlDgGa3dULksjsikTv17REBimaE3nST1djDwbEWhIKKI2qKO1K2hjHq5wCy6NCRh5Rxt6vF3rfpaI4CkONalgCQCw0gSKdqNjG8wHNjufqWUUC6YbR7gfis8ZkB+s4sqaF47eSiNfChAGnEiMV72Ph64EpCY83hOS7WBHo8fGUvv+cImQ0/zrHtPjiL0w/rCiPK582M7loRsKSUkRoJNWqH58Z0jjPD4e9huASVEC15aA+srdihZqFfvCnaHmI8GSCz3oXVwU1kNTZa0OGQb3XZeqh+tDtlEek7TLNiZNqz89QHNCUBSwnnmpDMLDAPoqc+7s4c7f7fKBjG968R2sp0pet0eHj4MIAmGh/5bJU+UrFTr09/LGFKeoN6V2aTQE0a3NDGyR9cjLIuFBCejF+zCYki9tXxGGNLMFJkpHkKfZ97b6qfCjqxPSyna4s6sHgmQGDsya/UKX8DABFrfwVoNSIrT1Qa1LP+oPFg0apoWkUGW5aVIDE+cp7pUC2Mp3sFc1u6nYkhmDtBh/kbsiAGVpR0p7MgDfvY59b0Kx0MAkhgSMHGaUUfrW12rAUmJq2vDWaofXRCysd0iaYdwZJ4FYB2uFFBNwr0YEhZWVI2sD+WewEQIcRkAHf+O3L0PjWqVbH7dkjjihsdGCB4FkJSVjG3fd1HHw0q0GpB6dSSJXfRY3kpAEkFEyr4XNYe6DvYwQxLfV4b2HoAkg1FuO2wJ9vlB7/xX95vvFcNxl8ELiwaas+mDzx6QRIN3qwoeJk+mjlcB0oCOJLGLXoMUjYSGbGKYRZ9zGO8uvU/oh/tucfsdzbsakHBm9NXIOVFxJ9kyEVY6l7Ej9QvQinb68hEASWFHdAdH1DpwW61RLGVIuR098f9y/WgxQ6J9UfO0crsUJrvP0QJAUnZhrwAkAAFkhFIxo1m6Vl1o8jhgLlS2hGodAMBTdcrD4qDsREoHekWm9SaqHf4z3JfZFsvFAHWk8fujj0cu37J9rNG5UElxylEefZwerf35CA+ABHOLf+U8WSkWBwDCkam72rhob+H/WrvKYRGXdawAAAAASUVORK5CYII=";
	var RESUME_KEY = "pfd.resume";
	function slim(items) {
		return items.map((i) => ({
			id: i.id,
			title: i.title,
			feeRequired: i.feeRequired,
			publishedDatetime: i.publishedDatetime,
			updatedDatetime: i.updatedDatetime,
			tags: i.tags,
			commentCount: i.commentCount,
			isRestricted: i.isRestricted,
			user: {
				userId: i.user?.userId,
				name: i.user?.name
			},
			creatorId: i.creatorId,
			hasAdultContent: i.hasAdultContent,
			cover: i.cover ?? null
		}));
	}
	var resumeModule = {
		id: "resume",
		name: "Resume interrupted tasks",
		description: "Offers to continue a task, or to reopen a collected post list, after the page was closed or reloaded.",
		group: "tools",
		section: "history",
		pages: "any",
		requires: ["history"],
		setup() {
			const storage = getPlatform().storage;
			let offered = false;
			jobEvents.on("job", (job) => {
				if (!job) return;
				storage.set(RESUME_KEY, {
					source: job.source,
					label: job.label,
					at: Date.now()
				});
				job.on("listed", () => {
					const { items, excluded } = job.pendingList;
					if (!items.length) return;
					const record = {
						source: {
							kind: "listed",
							items: slim(items)
						},
						label: job.label,
						at: Date.now(),
						mode: "collect",
						excluded
					};
					storage.set(RESUME_KEY, record);
				});
				job.on("finish", () => void storage.remove(RESUME_KEY));
			});
			storage.get(RESUME_KEY).then((record) => {
				if (!record || offered || isBusy()) return;
				offered = true;
				if (Date.now() - record.at > 6048e5) return void storage.remove(RESUME_KEY);
				const isList = record.mode === "collect" && record.source.kind === "listed";
				toast({
					title: isList ? t("resume.listTitle") : t("resume.title"),
					description: isList && record.source.kind === "listed" ? t("resume.listDescription", {
						label: record.label,
						count: record.source.items.length
					}) : record.label,
					duration: 0,
					action: {
						label: isList ? t("resume.openList") : t("resume.continue"),
						onClick: () => void startJob(record.source, record.label, {
							onlyNew: false,
							dedup: true,
							...isList ? { mode: "collect" } : {}
						}).then((job) => {
							if (!job || job === "cancelled" || !record.excluded?.length) return;
							const excluded = record.excluded;
							let applied = false;
							job.on("listed", () => {
								if (applied) return;
								applied = true;
								job.setIncluded(excluded, false);
							});
						})
					}
				});
			});
		}
	};
	var TITLE_PREFIX = /^\[↓[^\]]*\] /;
	var notifyModule = {
		id: "notify",
		name: "Notifications",
		description: "A desktop notification when a task ends, and progress in the tab title.",
		group: "interface",
		section: "interface",
		pages: "any",
		settings: [
			{
				key: "desktop",
				type: "boolean",
				default: true,
				label: "Desktop notification when a task ends"
			},
			{
				key: "onlyHidden",
				type: "boolean",
				default: true,
				label: "Only when the tab is in the background",
				visibleIf: (get) => get("desktop") === true
			},
			{
				key: "title",
				type: "boolean",
				default: true,
				label: "Progress in the tab title"
			}
		],
		setup(ctx) {
			let off = null;
			let frame = 0;
			const paintTitle = (job) => {
				const clean = document.title.replace(TITLE_PREFIX, "");
				if (!job || !isBusy() || !ctx.settings.get("title")) {
					if (clean !== document.title) document.title = clean;
					return;
				}
				const f = job.state.files;
				const prefix = `[↓ ${f.done + f.skipped + f.failed}/${f.total}] `;
				if (document.title !== prefix + clean) document.title = prefix + clean;
			};
			jobEvents.on("job", (job) => {
				off?.();
				off = null;
				paintTitle(job);
				if (!job) return;
				const a = job.on("change", () => {
					if (frame) return;
					frame = window.setTimeout(() => {
						frame = 0;
						paintTitle(currentJob());
					}, 500);
				});
				const b = job.on("finish", (state) => {
					paintTitle(null);
					if (!ctx.settings.get("desktop") || ctx.settings.get("onlyHidden") && !document.hidden) return;
					if (state.phase !== "done") return;
					getPlatform().notify(t("notify.done"), t("job.finished", {
						done: state.files.done,
						skipped: state.files.skipped,
						failed: state.files.failed
					}));
				});
				off = () => {
					a();
					b();
				};
			});
			new MutationObserver(() => paintTitle(currentJob())).observe(document.querySelector("title") ?? document.head, {
				childList: true,
				characterData: true,
				subtree: true
			});
		}
	};
	var W = 1280;
	var H = 800;
	var FONT = "Arial, BlinkMacSystemFont, Segoe UI, Roboto, Oxygen, Ubuntu, Cantarell, Droid Sans, Helvetica Neue, Hiragino Kaku Gothic ProN, Meiryo, sans-serif";
	async function loadImage(source) {
		const url = typeof source === "string" ? source : URL.createObjectURL(source);
		try {
			return await new Promise((resolve, reject) => {
				const img = new Image();
				img.onload = () => resolve(img);
				img.onerror = () => reject(new Error("image failed to load"));
				img.src = url;
			});
		} finally {
			if (typeof source !== "string") setTimeout(() => URL.revokeObjectURL(url), 1e3);
		}
	}
	function truncate(ctx, text, size, max) {
		ctx.font = `${size}px ${FONT}`;
		if (ctx.measureText(text).width <= max) return text;
		let cut = text;
		while (cut.length > 1 && ctx.measureText(cut + "...").width > max) cut = cut.slice(0, -1);
		return cut + "...";
	}
	function outlined(ctx, text, x, y, size, align, weight = "normal") {
		ctx.textAlign = align;
		ctx.font = `${weight} ${size}px ${FONT}`;
		ctx.globalCompositeOperation = "multiply";
		ctx.lineJoin = "round";
		ctx.lineWidth = 5;
		ctx.strokeStyle = "#bbb";
		ctx.strokeText(text, x, y);
		ctx.lineWidth = 4;
		ctx.strokeText(text, x + 2, y + 2);
		ctx.globalCompositeOperation = "source-over";
		ctx.fillStyle = "#fff";
		ctx.fillText(text, x, y);
		return ctx.measureText(text).width;
	}
	function cover(ctx, img) {
		const ratio = W / H;
		let sx = 0;
		let sy = 0;
		let sw = img.width;
		let sh = img.height;
		if (img.width / img.height > ratio) {
			sw = img.height * ratio;
			sx = (img.width - sw) / 2;
		} else {
			sh = img.width / ratio;
			sy = (img.height - sh) / 2;
		}
		ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
	}
	async function drawCard(data, showName) {
		const platform = getPlatform();
		const [mask, light, dark, bg] = await Promise.all([
			platform.fetchBlob(platform.assetUrl("images/cardMask.png")).then(loadImage),
			loadImage(LOGO_LIGHT),
			loadImage(LOGO_DARK),
			platform.fetchBlob(data.background).then(loadImage)
		]);
		const canvas = document.createElement("canvas");
		canvas.width = W;
		canvas.height = H;
		const ctx = canvas.getContext("2d");
		ctx.fillStyle = "#fff";
		ctx.fillRect(0, 0, W, H);
		cover(ctx, bg);
		const right = 1184;
		let y = 96;
		outlined(ctx, truncate(ctx, data.title, 32, right - W / 3), right, y, 32, "right", "bold");
		y += 64;
		let x = right;
		x -= outlined(ctx, "month", x, y, 40, "right") + 8;
		x -= outlined(ctx, "/", x, y, 40, "right") + 8;
		x -= outlined(ctx, "JPY", x, y, 40, "right") + 16;
		outlined(ctx, new Intl.NumberFormat("ja-JP").format(data.fee), x, y, 56, "right");
		const left = 96;
		y = 736;
		outlined(ctx, new Date(data.since).toLocaleDateString("ja-JP", {
			year: "numeric",
			month: "2-digit",
			day: "2-digit"
		}).replace(/\//g, "."), left, y, 48, "left");
		outlined(ctx, "SINCE", left, y - 56, 32, "left");
		y -= 80;
		outlined(ctx, truncate(ctx, showName ? data.name : "＊＊＊＊", 48, W / 2 - left), left, y - 56, 48, "left");
		outlined(ctx, "NAME", left, y - 112, 32, "left");
		const lx = 816;
		const ly = 682;
		const pixels = ctx.getImageData(lx, ly, 400, 54).data;
		let sum = 0;
		let count = 0;
		for (let i = 0; i + 3 < pixels.length; i += 16) {
			sum += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
			count++;
		}
		ctx.drawImage(sum / count > 210 ? dark : light, lx, ly, 400, 54);
		ctx.globalCompositeOperation = "destination-in";
		ctx.drawImage(mask, 0, 0, W, H);
		return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("canvas")), "image/png"));
	}
	var cardBusy = false;
	async function saveCards(creatorIds) {
		if (cardBusy) return void toast({
			title: t("fanCard.busy"),
			variant: "warning"
		});
		cardBusy = true;
		const api = getApi();
		const showName = getModuleSetting("fanCard", "showName");
		const progress = toast({
			title: t("fanCard.working"),
			variant: "loading",
			duration: 0
		});
		let saved = 0;
		let failed = 0;
		try {
			const ids = creatorIds ?? (await api.supportingPlans()).map((plan) => plan.creatorId);
			if (!ids.length) {
				progress.update({
					title: t("fanCard.none"),
					variant: "warning",
					duration: 5e3
				});
				return;
			}
			for (const [i, creatorId] of ids.entries()) {
				progress.update({ description: `${i + 1} / ${ids.length} · ${creatorId}` });
				try {
					const info = await api.supportInfo(creatorId);
					const data = {
						background: info.plan.coverImageUrl || info.supporterCardImageUrl,
						title: info.plan.title,
						fee: info.plan.fee,
						creator: info.plan.user.name,
						name: info.supportTransactions[0]?.supporter.name ?? "",
						since: info.supportStartDatetime
					};
					const blob = await drawCard(data, showName);
					const creator = safeName(data.creator);
					if ((await getPlatform().download({
						blob,
						filename: `fanbox/${creator}/fancard-${creator}.png`,
						conflict: "uniquify"
					})).ok) saved++;
					else failed++;
				} catch (error) {
					failed++;
					toast({
						title: error instanceof ApiError && error.kind === "gone" ? t("fanCard.notSupporter", { creator: creatorId }) : t("fanCard.failed", { creator: creatorId }),
						variant: "destructive"
					});
				}
				if (i < ids.length - 1) await sleep(300);
			}
			progress.update({
				title: t("fanCard.done", { count: saved }),
				description: failed ? t("fanCard.failedCount", { count: failed }) : "",
				variant: failed && !saved ? "destructive" : "success",
				duration: 6e3
			});
		} catch {
			progress.update({
				title: t("fanCard.listFailed"),
				variant: "destructive",
				duration: 6e3
			});
		} finally {
			cardBusy = false;
		}
	}
	var fanCardModule = {
		id: "fanCard",
		name: "Fan cards",
		description: "Saves the supporter card of creators you support, as Fanbox shows it.",
		group: "tools",
		section: "content",
		pages: [
			"creator",
			"posts",
			"post",
			"tag",
			"home",
			"supporting",
			"other"
		],
		settings: [{
			key: "showName",
			type: "boolean",
			default: true,
			label: "Show my name on the card"
		}],
		setup() {
			registerAction({
				id: "fanCard",
				modes: false,
				moduleId: "fanCard",
				pages: [
					"creator",
					"posts",
					"post",
					"tag",
					"other"
				],
				order: 70,
				icon: "star",
				style: "secondary",
				available: (page) => !!page.creatorId,
				title: () => t("action.fanCard.title"),
				description: () => t("action.fanCard.description"),
				run: (page) => saveCards([page.creatorId])
			});
			registerAction({
				id: "fanCards",
				modes: false,
				moduleId: "fanCard",
				pages: ["home", "supporting"],
				order: 70,
				icon: "star",
				style: "secondary",
				title: () => t("action.fanCards.title"),
				description: () => t("action.fanCards.description"),
				run: () => {
					togglePanel(false);
					return saveCards(null);
				}
			});
		}
	};
	var POST_HREF = /\/posts\/(\d+)(?:[?#].*)?$/;
	var selected = new Set();
	var anchor = null;
	var bar = null;
	function cards() {
		return [...document.querySelectorAll("a[data-pfd-card]")];
	}
	function idOf(card) {
		return card.dataset.pfdCard ?? "";
	}
	function paint(card) {
		const on = selected.has(idOf(card));
		card.dataset.pfdSelected = String(on);
		const box = card.querySelector(":scope > .pfd-card-check");
		if (box) {
			box.dataset.checked = String(on);
			box.setAttribute("aria-checked", String(on));
		}
	}
	function refresh() {
		for (const card of cards()) paint(card);
		if (selected.size) document.body.dataset.pfdSelecting = "";
		else delete document.body.dataset.pfdSelecting;
		renderBar();
	}
	function toggle(card, range) {
		const id = idOf(card);
		if (range && anchor && anchor !== id) {
			const list = cards().map(idOf);
			const a = list.indexOf(anchor);
			const b = list.indexOf(id);
			if (a >= 0 && b >= 0) {
				const on = !selected.has(id);
				for (const x of list.slice(Math.min(a, b), Math.max(a, b) + 1)) if (on) selected.add(x);
				else selected.delete(x);
				anchor = id;
				refresh();
				return;
			}
		}
		if (selected.has(id)) selected.delete(id);
		else selected.add(id);
		anchor = id;
		refresh();
	}
	function decorate() {
		for (const link of document.querySelectorAll("a[href*=\"/posts/\"]:not([data-pfd-card])")) {
			const match = link.getAttribute("href")?.match(POST_HREF);
			if (!match || link.closest("[data-pfd], #pfd-root, article")) continue;
			if (link.parentElement?.closest("a[href*=\"/posts/\"]")) continue;
			if (link.offsetWidth < 120 || link.offsetHeight < 80) continue;
			link.dataset.pfdCard = match[1];
			if (getComputedStyle(link).position === "static") link.style.position = "relative";
			const box = el("span", {
				className: "pfd-card-check",
				tabIndex: 0
			}, [icon("check")]);
			box.setAttribute("role", "checkbox");
			box.setAttribute("aria-label", t("select.card"));
			box.dataset.pfd = "";
			const onPick = (event) => {
				event.preventDefault();
				event.stopPropagation();
				toggle(link, event.shiftKey);
			};
			box.addEventListener("click", onPick);
			box.addEventListener("keydown", (event) => {
				if (event.key === " " || event.key === "Enter") onPick(event);
			});
			link.append(box);
			paint(link);
		}
	}
	function onCardClick(event) {
		const card = event.target?.closest?.("a[data-pfd-card]");
		if (!card) return;
		if (!(event.ctrlKey || event.metaKey || event.shiftKey) || !selected.size && !event.ctrlKey && !event.metaKey) return;
		event.preventDefault();
		event.stopPropagation();
		toggle(card, event.shiftKey);
	}
	function renderBar(animate = true) {
		if (!selected.size) {
			bar?.remove();
			bar = null;
			return;
		}
		if (!bar) {
			const count = el("span", { className: "pfd-selbar__count" });
			const start = async (mode) => {
				const ids = [...selected];
				if (await runSource({
					kind: "posts",
					postIds: ids
				}, t("label.selection", { count: ids.length }), false, mode)) clear();
			};
			const go = actionButton({
				label: t("select.download"),
				icon: defaultMode() === "zip" ? "archive" : "download",
				onClick: () => start()
			});
			const other = defaultMode() === "zip" ? [
				"files",
				"folders",
				t("action.asFiles")
			] : [
				"zip",
				"archive",
				t("action.asZip")
			];
			const alt = tooltip(button({
				icon: other[1],
				variant: "ghost",
				size: "icon",
				ariaLabel: other[2],
				onClick: () => void start(other[0])
			}), { text: other[2] });
			const list = tooltip(button({
				icon: "list",
				variant: "ghost",
				size: "icon",
				ariaLabel: t("action.collect"),
				onClick: () => void start("collect")
			}), { text: t("action.collect") });
			bar = el("div", { className: "pfd-selbar" }, [
				count,
				actionButton({
					label: t("select.all"),
					icon: "check",
					variant: "outline",
					onClick: () => selectAll()
				}),
				actionButton({
					label: t("select.clear"),
					icon: "x",
					variant: "outline",
					onClick: () => clear()
				}),
				alt,
				list,
				go
			]);
			bar.count = count;
			bar.setAttribute("role", "toolbar");
			portal(bar);
			if (animate) popIn(bar, "bottom center");
		}
		if (bar.count) rollNumber(bar.count, t("select.count", { count: selected.size }));
	}
	function selectAll() {
		for (const card of cards()) selected.add(idOf(card));
		refresh();
	}
	function clear() {
		selected.clear();
		anchor = null;
		refresh();
	}
	var selectionModule = {
		id: "download.selection",
		name: "Select posts",
		description: "Checkboxes on post cards. Shift+click selects a range, Ctrl+click a single card.",
		group: "download",
		pages: [
			"creator",
			"posts",
			"tag"
		],
		requires: ["download.creator"],
		mount(ctx) {
			decorate();
			document.addEventListener("click", onCardClick, true);
			const onKey = (event) => {
				if (event.key === "Escape" && selected.size) clear();
			};
			window.addEventListener("keydown", onKey);
			const onVisible = () => !document.hidden && decorate();
			document.addEventListener("visibilitychange", onVisible);
			const offLanguage = onLanguageChange(() => {
				for (const card of cards()) card.querySelector(":scope > .pfd-card-check")?.setAttribute("aria-label", t("select.card"));
				bar?.remove();
				bar = null;
				renderBar(false);
			});
			ctx.onCleanup(() => {
				offLanguage();
				document.removeEventListener("click", onCardClick, true);
				document.removeEventListener("visibilitychange", onVisible);
				window.removeEventListener("keydown", onKey);
				clear();
				for (const card of cards()) {
					card.querySelector(":scope > .pfd-card-check")?.remove();
					delete card.dataset.pfdCard;
					delete card.dataset.pfdSelected;
				}
			});
		},
		update() {
			decorate();
		}
	};
	var KEY = "pfd.earlyTheme";
	var RULES_KEY = "pfd.earlyRules";
	var EARLY_STYLE_ID = "pfd-site-theme-early";
	function saveEarlyTheme(css) {
		try {
			if (css && css.length <= 8e5) localStorage.setItem(KEY, css);
			else localStorage.removeItem(KEY);
		} catch {}
	}
	function paintEarlyTheme() {
		try {
			const css = localStorage.getItem(KEY);
			if (!css || document.getElementById("pfd-site-theme-early")) return;
			const style = document.createElement("style");
			style.id = EARLY_STYLE_ID;
			style.setAttribute("data-pfd", "");
			style.textContent = css;
			(document.head ?? document.documentElement).append(style);
		} catch {}
	}
	function dropEarlyTheme() {
		document.getElementById(EARLY_STYLE_ID)?.remove();
	}
	function loadEarlyRules(key) {
		try {
			const data = JSON.parse(localStorage.getItem(RULES_KEY) ?? "null");
			return data?.key === key && Array.isArray(data.rules) ? data.rules.filter((r) => typeof r === "string") : [];
		} catch {
			return [];
		}
	}
	function saveEarlyRules(key, rules) {
		try {
			if (rules) localStorage.setItem(RULES_KEY, JSON.stringify({
				key,
				rules
			}));
			else localStorage.removeItem(RULES_KEY);
		} catch {}
	}
	var PRELOAD_STYLE_URL = "https://raw.githubusercontent.com/bropines/BetterFanbox/complex-rework/extras/pfd-preload.user.css";
	var STYLUS_URL = "https://github.com/openstyles/stylus#readme";
	var READY_ATTR = "data-pfd-ready";
	function installedPreload(doc = document) {
		const css = getComputedStyle(doc.documentElement);
		const revision = Number(css.getPropertyValue("--pfd-preload").trim());
		return {
			revision: Number.isFinite(revision) && revision > 0 ? revision : 0,
			palette: css.getPropertyValue("--pfd-preload-palette").trim().replace(/^["']|["']$/g, "")
		};
	}
	var CUSTOM_LABEL = "Custom colours";
	function preloadOptionLabel(id) {
		return id === "custom" ? CUSTOM_LABEL : PRESETS.find((p) => p.id === id)?.label ?? id;
	}
	var ID = "site.theme";
	var STYLE_ID = "pfd-site-theme";
	var IMAGE_KEY = "pfd.themeImage";
	var FILE_PREFIX = "file:";
	var get = (key) => getModuleSetting(ID, key);
	var styleEl = null;
	var customEl = null;
	var cache = new WeakMap();
	var cacheKey = "";
	var signature = "";
	var imageData = "";
	var darkQuery = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
	var known = new Set();
	var ruleList = [];
	var ruleKey = "";
	function palette() {
		const preset = get("preset");
		const found = PRESETS.find((p) => p.id === preset);
		const base = found ? {
			bg: found.bg,
			surface: found.surface,
			text: found.text,
			accent: found.accent
		} : {
			bg: get("customBg"),
			surface: get("customSurface"),
			text: get("customText"),
			accent: "#0096fa"
		};
		const accent = get("accent");
		if (accent === "custom") base.accent = get("accentColor") || base.accent;
		else if (ACCENTS[accent]) base.accent = ACCENTS[accent];
		return base;
	}
	function backdropImage() {
		const value = get("backdropImage");
		return value.startsWith(FILE_PREFIX) ? imageData : value;
	}
	function active() {
		return get("when") !== "system" || !!darkQuery?.matches;
	}
	function mapOptions() {
		return {
			dark: isDarkPalette(palette()),
			accent: get("accent") !== "keep"
		};
	}
	function useKey(opts) {
		const key = `${opts.dark}|${opts.accent}`;
		if (key !== cacheKey) {
			cache = new WeakMap();
			cacheKey = key;
		}
		return key;
	}
	function themeHead(withBackdrop = true) {
		const base = palette();
		const backdrop = backdropCss({
			kind: get("backdrop"),
			image: backdropImage(),
			blur: get("backdropBlur"),
			dim: get("backdropDim")
		});
		return [
			paletteVars(base, {
				backdrop: !!backdrop,
				surfaceOpacity: get("surfaceOpacity")
			}),
			BASE_CSS,
			isDarkPalette(base) ? DARK_EXTRA_CSS : "",
			withBackdrop ? backdrop : ""
		].join("\n");
	}
	function buildThemeCss(useCache = true) {
		const opts = mapOptions();
		useKey(opts);
		return [
			themeHead(),
			themeSheets(pageSheets(document), opts, useCache ? cache : void 0),
			get("customCss")
		].join("\n");
	}
	function collectRules() {
		const opts = mapOptions();
		const key = useKey(opts);
		if (key !== ruleKey) {
			const seed = loadEarlyRules(key);
			ruleList = seed;
			known = new Set(seed);
			ruleKey = key;
		}
		const sheets = pageSheets(document);
		signature = sheetSignature(sheets);
		const added = [];
		for (const rule of themeSheetRules(sheets, opts, cache)) {
			if (known.has(rule)) continue;
			known.add(rule);
			ruleList.push(rule);
			added.push(rule);
		}
		return added;
	}
	function ensureStyles() {
		const parent = document.head ?? document.documentElement;
		if (!styleEl || !styleEl.isConnected) {
			styleEl = document.createElement("style");
			styleEl.id = STYLE_ID;
			styleEl.dataset.pfd = "";
			parent.append(styleEl);
		}
		if (!customEl || !customEl.isConnected) {
			customEl = document.createElement("style");
			customEl.id = `${STYLE_ID}-custom`;
			customEl.dataset.pfd = "";
		}
		styleEl.after(customEl);
	}
	function apply() {
		if (!active()) {
			remove();
			return;
		}
		ensureStyles();
		collectRules();
		styleEl.textContent = `${themeHead()}\n${ruleList.join("")}`;
		customEl.textContent = get("customCss");
		dropEarlyTheme();
		cacheEarly();
		const base = palette();
		document.documentElement.dataset.pfdSiteTheme = isDarkPalette(base) ? "dark" : "light";
		setSitePalette(base);
		applyKitTheme();
	}
	function rescan() {
		if (!styleEl?.isConnected) return;
		if (sheetSignature(pageSheets(document)) === signature) return;
		const added = collectRules();
		if (!added.length) return;
		const sheet = styleEl.sheet;
		if (!sheet) return apply();
		for (const rule of added) try {
			sheet.insertRule(rule, sheet.cssRules.length);
		} catch {
			return apply();
		}
		cacheEarly();
	}
	var cacheTimer = 0;
	function cacheEarly() {
		clearTimeout(cacheTimer);
		cacheTimer = window.setTimeout(() => {
			let head = themeHead();
			const custom = get("customCss");
			if (head.length > 2e5) head = themeHead(false);
			let rules = ruleList;
			let size = rules.reduce((n, r) => n + r.length, head.length + custom.length);
			let drop = 0;
			while (size > 8e5 && drop < rules.length) size -= rules[drop++].length;
			if (drop) rules = rules.slice(drop);
			saveEarlyRules(ruleKey, rules);
			const css = `${head}\n${rules.join("")}\n${custom}`;
			saveEarlyTheme(get("when") === "system" ? `@media (prefers-color-scheme: dark){${css}}` : css);
		}, 600);
	}
	function remove() {
		dropEarlyTheme();
		styleEl?.remove();
		customEl?.remove();
		styleEl = customEl = null;
		delete document.documentElement.dataset.pfdSiteTheme;
		setSitePalette(null);
		applyKitTheme();
	}
	async function readPicture(file) {
		const bitmap = await createImageBitmap(file);
		const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(bitmap.width * scale);
		canvas.height = Math.round(bitmap.height * scale);
		canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		bitmap.close();
		return canvas.toDataURL("image/jpeg", .85);
	}
	function pickPicture(rerender) {
		const input = document.createElement("input");
		input.type = "file";
		input.accept = "image/*";
		input.addEventListener("change", async () => {
			const file = input.files?.[0];
			if (!file) return;
			try {
				imageData = await readPicture(file);
				await getPlatform().storage.set(IMAGE_KEY, imageData);
				setModuleSetting(ID, "backdropImage", FILE_PREFIX + file.name);
				if (getModuleSetting(ID, "backdrop") !== "image") setModuleSetting(ID, "backdrop", "image");
				rerender();
			} catch (error) {
				toast({
					title: t("theme.pictureFailed"),
					description: String(error?.message ?? error),
					variant: "destructive"
				});
			}
		});
		input.click();
	}
	function exportStylus() {
		const preset = get("preset");
		const name = PRESETS.find((p) => p.id === preset)?.label ?? "Custom";
		const now = new Date();
		const version = `1.${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}.${now.getHours() * 60 + now.getMinutes()}`;
		const blob = new Blob([userCss(buildThemeCss(false), name, version)], { type: "text/css" });
		getPlatform().download({
			blob,
			filename: `fanbox-theme-${preset}.user.css`,
			conflict: "uniquify"
		}).then((result) => toast({
			title: result.ok ? t("theme.exported") : t("theme.exportFailed"),
			variant: result.ok ? "success" : "destructive"
		}));
	}
	async function copyCss() {
		try {
			await navigator.clipboard.writeText(buildThemeCss(false));
			toast({
				title: t("theme.copied"),
				variant: "success"
			});
		} catch {
			toast({
				title: t("theme.copyFailed"),
				variant: "destructive"
			});
		}
	}
	function currentBackdrop(kind = get("backdrop")) {
		return {
			kind,
			image: backdropImage(),
			blur: get("backdropBlur"),
			dim: get("backdropDim")
		};
	}
	function preloadBlock() {
		const status = el("div", { className: "pfd-set__control pfd-row pfd-row--wrap" });
		const note = el("div", { className: "pfd-preload-steps" });
		const render = () => {
			const { revision, palette: picked } = installedPreload();
			const preset = get("preset");
			const inStylus = (id) => preloadOptionLabel(id);
			const install = (label, icon) => button({
				icon,
				variant: "secondary",
				size: "sm",
				label,
				href: PRELOAD_STYLE_URL,
				target: "_blank"
			});
			const lines = (...texts) => note.replaceChildren(...texts.map((text) => el("p", {}, [text])));
			const steps = (...texts) => note.replaceChildren(el("ol", {}, texts.map((text) => el("li", {}, [text]))));
			const pickStep = preset === "custom" ? t("preload.stepCustom") : preset === "dark" ? t("preload.stepDefault") : t("preload.stepPalette", { palette: inStylus(preset) });
			if (!revision) {
				status.replaceChildren(install(t("preload.install"), "download"), button({
					icon: "external-link",
					variant: "ghost",
					size: "sm",
					label: t("preload.getStylus"),
					href: STYLUS_URL,
					target: "_blank"
				}));
				steps(t("preload.stepStylus"), t("preload.stepInstall"), pickStep);
			} else if (revision < 2) {
				status.replaceChildren(badge({
					text: t("preload.outdated"),
					icon: "triangle-alert",
					variant: "outline"
				}), install(t("preload.update"), "refresh-cw"));
				lines(t("preload.outdatedHint"));
			} else if (picked && picked !== preset) {
				status.replaceChildren(badge({
					text: t("preload.mismatch"),
					icon: "triangle-alert",
					variant: "outline"
				}));
				lines(t("preload.mismatchHint", {
					style: inStylus(picked),
					theme: inStylus(preset)
				}));
			} else {
				status.replaceChildren(badge({
					text: t("preload.installed"),
					icon: "check",
					variant: "secondary"
				}));
				lines(t("preload.installedHint"));
			}
		};
		render();
		const recheck = () => {
			if (!status.isConnected) {
				window.removeEventListener("focus", recheck);
				document.removeEventListener("visibilitychange", recheck);
			} else if (document.visibilityState === "visible") render();
		};
		window.addEventListener("focus", recheck);
		document.addEventListener("visibilitychange", recheck);
		return el("div", { className: "pfd-set pfd-set--stack" }, [
			el("div", { className: "pfd-set__label" }, [t("preload.title")]),
			el("div", { className: "pfd-set__hint" }, [t("preload.description")]),
			status,
			note
		]);
	}
	function settingsExtra(rerender) {
		const buttons = [
			button({
				icon: "image",
				variant: "outline",
				size: "sm",
				label: t("theme.pickPicture"),
				onClick: () => pickPicture(rerender)
			}),
			button({
				icon: "download",
				variant: "outline",
				size: "sm",
				label: t("theme.exportStylus"),
				onClick: exportStylus
			}),
			button({
				icon: "copy",
				variant: "outline",
				size: "sm",
				label: t("theme.copyCss"),
				onClick: () => void copyCss()
			})
		];
		return el("div", {}, [
			previewBlock(sitePreview(palette(), currentBackdrop(), get("surfaceOpacity"))),
			el("div", { className: "pfd-set pfd-set--stack" }, [el("div", { className: "pfd-set__control pfd-row pfd-row--wrap" }, buttons), el("div", { className: "pfd-set__hint" }, [t("theme.stylusHint")])]),
			getPlatform().kind === "extension" ? null : preloadBlock()
		]);
	}
	var opt = (value, label) => ({
		value,
		label
	});
	var SETTINGS = [
		{
			key: "preset",
			type: "select",
			default: "dark",
			label: "Palette",
			optionPreview: (v) => {
				return paletteSwatch(PRESETS.find((x) => x.id === v) ?? {
					bg: get("customBg"),
					surface: get("customSurface"),
					accent: palette().accent
				});
			},
			options: [...PRESETS.map((p) => opt(p.id, p.label)), opt("custom", "Custom colours")]
		},
		{
			key: "when",
			type: "select",
			default: "always",
			label: "When",
			optionHints: {
				always: "Fanbox is themed day and night.",
				system: "Themed only while the system is in dark mode; in light mode Fanbox looks as usual."
			},
			options: [opt("always", "Always"), opt("system", "When the system is dark")]
		},
		{
			key: "customBg",
			type: "color",
			default: "#141418",
			label: "Page background",
			visibleIf: (g) => g("preset") === "custom"
		},
		{
			key: "customSurface",
			type: "color",
			default: "#1e1e24",
			label: "Cards",
			visibleIf: (g) => g("preset") === "custom"
		},
		{
			key: "customText",
			type: "color",
			default: "#e8e8ec",
			label: "Text",
			visibleIf: (g) => g("preset") === "custom"
		},
		{
			key: "accent",
			type: "select",
			default: "palette",
			label: "Accent colour",
			hint: "Replaces Fanbox blue on buttons and links.",
			optionPreview: (v) => {
				if (v === "palette") return colorDot(PRESETS.find((x) => x.id === get("preset"))?.accent ?? ACCENTS.fanbox);
				if (v === "keep") return colorDot(ACCENTS.fanbox);
				if (v === "custom") return colorDot(get("accentColor"));
				return ACCENTS[v] ? colorDot(ACCENTS[v]) : glyph("?");
			},
			options: [
				opt("palette", "From the palette"),
				opt("keep", "Keep Fanbox blue"),
				...Object.keys(ACCENTS).filter((k) => k !== "fanbox").map((k) => opt(k, k[0].toUpperCase() + k.slice(1))),
				opt("custom", "Custom")
			]
		},
		{
			key: "accentColor",
			type: "color",
			default: "#ff6f91",
			label: "Custom accent",
			visibleIf: (g) => g("accent") === "custom"
		},
		{
			key: "backdrop",
			type: "select",
			default: "none",
			label: "Backdrop",
			optionPreview: (v) => backdropSample(palette(), currentBackdrop(v)),
			options: [
				opt("none", "None"),
				opt("aurora", "Aurora"),
				opt("nebula", "Nebula"),
				opt("sunset", "Sunset"),
				opt("ocean", "Ocean"),
				opt("dots", "Dots"),
				opt("grid", "Grid"),
				opt("image", "Picture")
			]
		},
		{
			key: "backdropImage",
			type: "text",
			default: "",
			label: "Picture URL",
			placeholder: "https://…",
			hint: "A link to a picture, or pick a file below.",
			visibleIf: (g) => g("backdrop") === "image"
		},
		{
			key: "backdropDim",
			type: "number",
			default: 55,
			min: 0,
			max: 90,
			step: 5,
			unit: "%",
			label: "Dim the picture",
			visibleIf: (g) => g("backdrop") === "image"
		},
		{
			key: "backdropBlur",
			type: "number",
			default: 0,
			min: 0,
			max: 40,
			unit: "px",
			label: "Blur the picture",
			visibleIf: (g) => g("backdrop") === "image"
		},
		{
			key: "surfaceOpacity",
			type: "number",
			default: 88,
			min: 30,
			max: 100,
			step: 2,
			unit: "%",
			label: "Card opacity over the backdrop",
			visibleIf: (g) => g("backdrop") !== "none"
		},
		{
			key: "customCss",
			type: "code",
			default: "",
			label: "Extra CSS",
			hint: "Added after the theme. Palette variables: --pfd-t-bg, --pfd-t-surface, --pfd-t-text, --pfd-t-muted, --pfd-t-border, --pfd-t-accent.",
			placeholder: "/* e.g. */ article { font-size: 16px; }"
		}
	];
	var siteThemeModule = {
		id: ID,
		name: "Site theme",
		description: "Recolours Fanbox: dark and light palettes, accent colour, backdrops, extra CSS. Exports to Stylus.",
		group: "interface",
		section: "interface",
		pages: "any",
		defaultEnabled: false,
		settings: SETTINGS,
		settingsExtra,
		setup() {
			getPlatform().storage.get(IMAGE_KEY).then((data) => {
				imageData = data ?? "";
				if (imageData && styleEl && get("backdropImage").startsWith(FILE_PREFIX)) apply();
			});
		},
		mount(ctx) {
			apply();
			for (const s of SETTINGS) ctx.onCleanup(ctx.settings.onChange(s.key, () => apply()));
			const onScheme = () => apply();
			darkQuery?.addEventListener("change", onScheme);
			document.addEventListener("visibilitychange", rescan);
			const observer = new MutationObserver(rescan);
			observer.observe(document.documentElement, {
				childList: true,
				subtree: true
			});
			ctx.onCleanup(() => observer.disconnect());
			ctx.onCleanup(() => {
				darkQuery?.removeEventListener("change", onScheme);
				document.removeEventListener("visibilitychange", rescan);
				remove();
				clearTimeout(cacheTimer);
				saveEarlyTheme(null);
			});
		},
		update() {
			rescan();
		}
	};
	var RESERVED = new Set([
		"www",
		"api",
		"downloads"
	]);
	function unifiedUrl(location) {
		const m = /^([a-z0-9_-]+)\.fanbox\.cc$/i.exec(location.hostname);
		if (!m || RESERVED.has(m[1].toLowerCase())) return null;
		const path = location.pathname.replace(/\/+$/, "");
		return `https://www.fanbox.cc/@${m[1]}${path}${location.search}${location.hash}`;
	}
	function signedIn() {
		const meta = document.querySelector("meta#metadata")?.getAttribute("content");
		if (!meta) return true;
		try {
			return JSON.parse(meta).context?.user?.userId != null;
		} catch {
			return true;
		}
	}
	var unifiedUrlModule = {
		id: "nav.unifiedUrl",
		name: "One address for creators",
		description: "Opens creator.fanbox.cc pages at www.fanbox.cc/@creator, so settings, history and logins stay on one site.",
		group: "interface",
		section: "interface",
		pages: "any",
		defaultEnabled: false,
		mount() {
			const target = unifiedUrl(location);
			if (target && signedIn()) location.replace(target);
		}
	};
	var SEEN_KEY = "pfd.seenVersion";
	var CHANGELOG = "https://github.com/bropines/BetterFanbox/blob/complex-rework/CHANGELOG.md";
	var MODULES = [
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
		{
			id: "welcome",
			name: "Tips and what is new",
			description: "A tip on first start and a note after an update.",
			group: "interface",
			section: "interface",
			pages: "any",
			setup() {
				const storage = getPlatform().storage;
				storage.get(SEEN_KEY).then((seen) => {
					if (seen === "6.1.15") return;
					storage.set(SEEN_KEY, "6.1.15");
					if (!seen) toast({
						title: t("welcome.title"),
						description: t("welcome.text"),
						duration: 12e3,
						action: {
							label: t("welcome.open"),
							onClick: () => togglePanel(true)
						}
					});
					else toast({
						title: t("welcome.updated", { version: "6.1.15" }),
						duration: 1e4,
						link: {
							label: t("welcome.whatsNew"),
							href: CHANGELOG
						}
					});
				});
			}
		}
	];
	function registerAllModules() {
		for (const module of MODULES) registerModule(module);
	}
	async function boot(platform) {
		if (window.__pfdBooted) return;
		window.__pfdBooted = true;
		paintEarlyTheme();
		setPlatform(platform);
		await loadSettings();
		reloadLanguage();
		if (!document.body) await new Promise((resolve) => document.addEventListener("DOMContentLoaded", resolve, { once: true }));
		ensureKit();
		const style = keepInHead(document.createElement("style"));
		style.id = "pfd-page-styles";
		style.textContent = pageStyles;
		document.head.append(style);
		registerAllModules();
		startRouter();
		document.documentElement.setAttribute(READY_ATTR, "");
		dropEarlyTheme();
		platform.onOpenRequest(() => togglePanel());
		const flush = () => {
			flushSettings();
			flushHistory();
		};
		window.addEventListener("pagehide", flush);
		document.addEventListener("visibilitychange", () => document.hidden && flush());
	}
	var _GM_deleteValue = (() => typeof GM_deleteValue != "undefined" ? GM_deleteValue : void 0)();
	var _GM_download = (() => typeof GM_download != "undefined" ? GM_download : void 0)();
	var _GM_getValue = (() => typeof GM_getValue != "undefined" ? GM_getValue : void 0)();
	var _GM_info = (() => typeof GM_info != "undefined" ? GM_info : void 0)();
	var _GM_notification = (() => typeof GM_notification != "undefined" ? GM_notification : void 0)();
	var _GM_registerMenuCommand = (() => typeof GM_registerMenuCommand != "undefined" ? GM_registerMenuCommand : void 0)();
	var _GM_setValue = (() => typeof GM_setValue != "undefined" ? GM_setValue : void 0)();
	var _GM_xmlhttpRequest = (() => typeof GM_xmlhttpRequest != "undefined" ? GM_xmlhttpRequest : void 0)();
	var ASSET_BASE = "https://raw.githubusercontent.com/bropines/BetterFanbox/complex-rework/public/";
	var REFERER = "https://www.fanbox.cc/";
	var handler = (() => {
		try {
			return _GM_info?.scriptHandler ?? "";
		} catch {
			return "";
		}
	})();
	var hasGmDownload = typeof _GM_download === "function";
	var folders = hasGmDownload && /tampermonkey|scriptcat/i.test(handler);
	var storage = {
		get: async (key) => {
			const raw = _GM_getValue(key, void 0);
			if (raw === void 0 || raw === null) return void 0;
			try {
				return typeof raw === "string" ? JSON.parse(raw) : raw;
			} catch {
				return;
			}
		},
		set: async (key, value) => _GM_setValue(key, JSON.stringify(value)),
		remove: async (key) => _GM_deleteValue(key)
	};
	function fetchBlob(url, signal) {
		return new Promise((resolve, reject) => {
			const control = _GM_xmlhttpRequest({
				method: "GET",
				url,
				responseType: "blob",
				headers: { Referer: REFERER },
				onload: (response) => {
					if (response.status < 200 || response.status >= 300) {
						reject(Object.assign(new Error(`HTTP ${response.status}`), { status: response.status }));
						return;
					}
					const body = response.response;
					if (body instanceof Blob) resolve(body);
					else if (body instanceof ArrayBuffer) resolve(new Blob([body]));
					else reject(new Error("the userscript manager returned no binary data"));
				},
				onerror: () => reject(new Error("network error")),
				ontimeout: () => reject(new Error("timeout")),
				onabort: () => reject(new DOMException("aborted", "AbortError"))
			});
			signal?.addEventListener("abort", () => control?.abort?.(), { once: true });
		});
	}
	function anchorSave(blob, filename) {
		const href = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = href;
		a.download = filename.split("/").pop() || "file";
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(href), 6e4);
	}
	function gmDownload(request, url) {
		return new Promise((resolve) => {
			let bytes;
			const control = _GM_download({
				url,
				name: folders ? request.filename : fitPath(request.filename.replace(/\//g, " - ")),
				saveAs: false,
				conflictAction: request.conflict,
				headers: { Referer: REFERER },
				onprogress: (event) => {
					const size = Number(event?.total || event?.loaded || 0);
					if (size > 0) bytes = size;
				},
				onload: () => resolve({
					ok: true,
					bytes
				}),
				onerror: (event) => {
					const error = String(event?.error ?? "download failed");
					resolve({
						ok: false,
						error,
						canceled: /cancel|abort/i.test(error),
						serverFailed: /server|network|xhr_failed|404|403/i.test(error)
					});
				},
				ontimeout: () => resolve({
					ok: false,
					error: "timeout",
					serverFailed: true
				})
			});
			request.signal?.addEventListener("abort", () => {
				control?.abort?.();
				resolve({
					ok: false,
					canceled: true
				});
			}, { once: true });
		});
	}
	async function download(request) {
		if (request.signal?.aborted) return {
			ok: false,
			canceled: true
		};
		if (hasGmDownload) {
			if (request.blob) {
				const href = URL.createObjectURL(request.blob);
				try {
					return {
						...await gmDownload(request, href),
						bytes: request.blob.size
					};
				} finally {
					setTimeout(() => URL.revokeObjectURL(href), 6e4);
				}
			}
			return gmDownload(request, request.url);
		}
		try {
			const blob = request.blob ?? await fetchBlob(request.url, request.signal);
			anchorSave(blob, request.filename);
			return {
				ok: true,
				bytes: blob.size
			};
		} catch (error) {
			const status = error.status;
			return {
				ok: false,
				error: String(error.message),
				serverFailed: status !== void 0 && status >= 500
			};
		}
	}
	boot({
		kind: "userscript",
		storage,
		download,
		fetchBlob,
		supportsFolders: folders,
		notify: (title, text) => {
			if (typeof _GM_notification === "function") _GM_notification({
				title,
				text,
				timeout: 6e3
			});
			else if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body: text });
		},
		onOpenRequest: (fn) => {
			if (typeof _GM_registerMenuCommand === "function") _GM_registerMenuCommand("BetterFanbox", fn);
		},
		assetUrl: (path) => ASSET_BASE + path
	});
})();
