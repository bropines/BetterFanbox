// ==UserScript==
// @name            Pixiv Fanbox Downloader
// @namespace       https://github.com/bropines/PixivFanboxDownloader
// @version         6.0.0
// @author          bropines (rework), xuejianxianzun (original)
// @description     Download posts, images and files from pixivFANBOX: one post, a creator, your supported creators or a tag.
// @description:ru  Скачивание постов, картинок и файлов с pixivFANBOX: один пост, автор, все поддерживаемые авторы или тег.
// @license         GPL-3.0-or-later
// @icon            https://www.fanbox.cc/favicon.ico
// @homepage        https://github.com/bropines/PixivFanboxDownloader
// @source          https://github.com/bropines/PixivFanboxDownloader
// @supportURL      https://github.com/bropines/PixivFanboxDownloader/issues
// @downloadURL     https://github.com/bropines/PixivFanboxDownloader/raw/complex-rework/dist/userscript/pixiv-fanbox-downloader.user.js
// @updateURL       https://github.com/bropines/PixivFanboxDownloader/raw/complex-rework/dist/userscript/pixiv-fanbox-downloader.meta.js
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
// @run-at          document-idle
// @noframes
// ==/UserScript==