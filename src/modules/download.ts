import { registerAction } from '../app/actions';
import type { PfdModule } from '../core/types';
import { t } from '../i18n';
import { onlyNewWanted, runSource, typingTarget } from './shared';

/** Download behaviour shared by every source. Locked: there is nothing to turn off here. */
export const downloadModule: PfdModule = {
  id: 'download',
  name: 'Downloading',
  description: 'How files are saved and how fast Fanbox is asked for data.',
  group: 'core',
  section: 'download',
  pages: 'any',
  locked: true,
  settings: [
    {
      key: 'mode',
      type: 'select',
      default: 'zip',
      label: 'Save as',
      hint: 'The panel also has buttons for the other way and for only listing the posts first.',
      optionHints: {
        zip: 'Example: "fanbox Artist 2026-12-04 15-30.zip" with fanbox/Artist/2026-11-27-Post title/… inside.',
        files: 'Example: Downloads/fanbox/Artist/2026-11-27-Post title/… — one folder per post.',
      },
      options: [
        { value: 'zip', label: 'One archive per task' },
        { value: 'files', label: 'Files in folders' },
      ],
    },
    {
      key: 'archiveStream',
      type: 'boolean',
      default: true,
      label: 'Ask where to save the archive',
      hint: 'Chrome and Edge write it straight to disk while downloading: any size, little memory. Elsewhere the archive is saved in parts.',
      visibleIf: (get) => get('mode') === 'zip',
    },
    {
      key: 'archivePartMB',
      type: 'number',
      default: 1024,
      min: 100,
      max: 4000,
      step: 100,
      unit: 'MB',
      label: 'Archive part size',
      hint: 'Used when the archive is kept in memory: it is saved in parts of this size.',
      visibleIf: (get) => get('mode') === 'zip',
    },
    {
      key: 'imageSize',
      type: 'select',
      default: 'original',
      label: 'Image size',
      optionHints: {
        original: 'The picture as the creator uploaded it: full resolution, often several MB.',
        thumbnail: 'Long side about 1200 px, a few hundred KB: faster and smaller, less detail.',
      },
      options: [
        { value: 'original', label: 'Original' },
        { value: 'thumbnail', label: 'Thumbnail (1200 px)' },
      ],
    },
    {
      key: 'zipPerPost',
      type: 'select',
      default: 'auto',
      label: 'One ZIP per post',
      hint: 'For files in folders. Auto packs posts into ZIP only where the download method cannot create folders.',
      optionHints: {
        auto: 'Folders where they can be made; elsewhere "2026-11-27-Post title.zip".',
        always: 'Every post is saved as one "2026-11-27-Post title.zip".',
        never: 'Always separate files, never packed.',
      },
      options: [
        { value: 'auto', label: 'Auto' },
        { value: 'always', label: 'Always' },
        { value: 'never', label: 'Never' },
      ],
    },
    {
      key: 'conflict',
      type: 'select',
      default: 'uniquify',
      label: 'When a file already exists',
      optionHints: {
        uniquify: 'photo.png is already there: the new one is saved as "photo (1).png".',
        overwrite: 'photo.png is replaced by the new file.',
        prompt: 'The browser asks where to save each such file.',
      },
      options: [
        { value: 'uniquify', label: 'Keep both (add a number)' },
        { value: 'overwrite', label: 'Overwrite' },
        { value: 'prompt', label: 'Ask every time' },
      ],
    },
    { key: 'threads', type: 'number', default: 2, min: 1, max: 3, label: 'Parallel file downloads', hint: 'Files come from the CDN; at most 3.' },
    { key: 'downloadInterval', type: 'number', default: 1, min: 0, max: 30, step: 0.1, unit: 's', label: 'Pause between file downloads' },
    {
      key: 'crawlInterval',
      type: 'number',
      default: 1,
      min: 1,
      max: 30,
      step: 0.5,
      unit: 's',
      advanced: true,
      label: 'Pause between Fanbox API requests',
      hint: 'Requests go one at a time. Fanbox answers too many with errors and may limit the account.',
    },
    {
      key: 'fastMode',
      type: 'boolean',
      default: false,
      advanced: true,
      label: 'Faster API requests (0.3 s)',
      hint: 'Risky: frequent requests can get your account rate-limited or flagged. Use only for small tasks.',
    },
  ],
};

/** This post (on a post page), with Alt+Q. */
export const downloadPostModule: PfdModule = {
  id: 'download.post',
  name: 'Download this post',
  description: 'Button on post pages, and the Alt+Q shortcut.',
  group: 'download',
  pages: ['post'],
  setup() {
    registerAction({
      id: 'post',
      moduleId: 'download.post',
      pages: ['post'],
      order: 10,
      icon: 'download',
      style: 'primary',
      title: () => t('action.post.title'),
      description: () => t('action.post.description'),
      run: (page, mode) => runSource({ kind: 'post', postId: page.postId! }, t('label.post', { id: page.postId! }), false, mode),
    });
  },
  mount(ctx) {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.code !== 'KeyQ' || typingTarget(event)) return;
      event.preventDefault();
      const { postId } = ctx.page;
      if (postId) void runSource({ kind: 'post', postId }, t('label.post', { id: postId }), false);
    };
    window.addEventListener('keydown', onKey);
    ctx.onCleanup(() => window.removeEventListener('keydown', onKey));
  },
};

/** Every post of the creator whose page this is. */
export const downloadCreatorModule: PfdModule = {
  id: 'download.creator',
  name: 'Download a creator',
  description: 'All posts of a creator, or only the new ones. Selected cards can be downloaded on their own.',
  group: 'download',
  pages: ['creator', 'posts', 'post'],
  setup() {
    registerAction({
      id: 'creator',
      scoped: true,
      moduleId: 'download.creator',
      pages: ['creator', 'posts', 'post'],
      order: 20,
      icon: 'images',
      style: 'primary',
      available: (page) => !!page.creatorId,
      title: () => (onlyNewWanted() ? t('action.creator.titleNew') : t('action.creator.title')),
      description: (page) => t('action.creator.description', { creator: page.creatorId ?? '' }),
      run: (page, mode) => runSource({ kind: 'creator', creatorId: page.creatorId! }, t('label.creator', { creator: page.creatorId! }), onlyNewWanted(), mode),
    });
  },
};

export const downloadTagModule: PfdModule = {
  id: 'download.tag',
  name: 'Download a tag',
  description: 'Posts of a creator with one tag.',
  group: 'download',
  pages: ['tag'],
  setup() {
    registerAction({
      id: 'tag',
      scoped: true,
      moduleId: 'download.tag',
      pages: ['tag'],
      order: 15,
      icon: 'tag',
      style: 'primary',
      available: (page) => !!page.creatorId && !!page.tag,
      title: () => t('action.tag.title'),
      description: (page) => t('action.tag.description', { tag: page.tag ?? '' }),
      run: (page, mode) =>
        runSource({ kind: 'tag', creatorId: page.creatorId!, tag: page.tag! }, t('label.tag', { creator: page.creatorId!, tag: page.tag! }), onlyNewWanted(), mode),
    });
  },
};

export const downloadSupportingModule: PfdModule = {
  id: 'download.supporting',
  name: 'Download supported creators',
  description: 'The feed of creators you support.',
  group: 'download',
  pages: ['home', 'supporting'],
  setup() {
    registerAction({
      id: 'supporting',
      scoped: true,
      moduleId: 'download.supporting',
      pages: ['home', 'supporting'],
      order: 30,
      icon: 'heart',
      style: 'primary',
      title: () => t('action.supporting.title'),
      description: () => t('action.supporting.description'),
      run: (_page, mode) => runSource({ kind: 'supporting' }, t('label.supporting'), onlyNewWanted(), mode),
    });
  },
};

export const downloadFollowingModule: PfdModule = {
  id: 'download.following',
  name: 'Download followed creators',
  description: 'Every creator you follow, one after another. Big: hold the button to start.',
  group: 'download',
  pages: ['home', 'following', 'supporting'],
  defaultEnabled: true,
  setup() {
    registerAction({
      id: 'following',
      scoped: true,
      moduleId: 'download.following',
      pages: ['home', 'following', 'supporting'],
      order: 40,
      icon: 'user',
      style: 'hold',
      title: () => t('action.following.title'),
      description: () => t('action.following.description'),
      run: (_page, mode) => runSource({ kind: 'following' }, t('label.following'), onlyNewWanted(), mode),
    });
  },
};
