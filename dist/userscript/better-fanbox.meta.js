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
// @downloadURL     https://github.com/bropines/BetterFanbox/raw/complex-rework/dist/userscript/better-fanbox.user.js
// @updateURL       https://github.com/bropines/BetterFanbox/raw/complex-rework/dist/userscript/better-fanbox.meta.js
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