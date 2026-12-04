// Shapes of the api.fanbox.cc answers we use (checked against live answers, December 2026).

export interface FanboxUser {
  userId: string;
  name: string;
  iconUrl: string;
}

export interface CommentData {
  id: string;
  parentCommentId: string;
  rootCommentId: string;
  body: string;
  createdDatetime: string;
  likeCount: number;
  /** null when the account was deleted */
  user: FanboxUser | null;
  replies: CommentData[];
}

/** An item of post.listCreator / listSupporting / listTagged. Lists carry no body and no type. */
export interface PostListItem {
  id: string;
  title: string;
  feeRequired: number;
  publishedDatetime: string;
  updatedDatetime: string;
  tags: string[];
  commentCount: number;
  /** true: the viewer's plan does not unlock it (post.info would return body: null). */
  isRestricted: boolean;
  /** Pinned by the creator: creator lists put it first, whatever its date. */
  isPinned?: boolean;
  user: FanboxUser;
  creatorId: string;
  hasAdultContent: boolean;
  cover?: { type: string; url: string } | null;
  excerpt?: string | null;
}

export interface ImageData {
  id: string;
  extension: string;
  width: number;
  height: number;
  originalUrl: string;
  thumbnailUrl: string;
}

export interface FileData {
  id: string;
  name: string;
  extension: string;
  size: number;
  url: string;
}

export type ServiceProvider = 'youtube' | 'fanbox' | 'twitter' | 'vimeo' | 'soundcloud' | 'google_forms' | 'gist';

export interface TextBlock {
  type: 'p' | 'header';
  text: string;
  styles?: { type: 'bold'; offset: number; length: number }[];
  links?: { offset: number; length: number; url: string }[];
}
export type ArticleBlock =
  | TextBlock
  | { type: 'image'; imageId: string }
  | { type: 'file'; fileId: string }
  | { type: 'embed'; embedId: string }
  | { type: 'url_embed'; urlEmbedId: string };

export interface EmbedData {
  id: string;
  serviceProvider: ServiceProvider;
  contentId: string;
}

export type UrlEmbed =
  | { id: string; type: 'default'; url: string; host: string }
  | { id: string; type: 'html' | 'html.card'; html: string }
  | { id: string; type: 'fanbox.post'; postInfo: { id: string; title: string; creatorId: string } }
  | { id: string; type: string; [key: string]: unknown };

interface PostCommon extends Omit<PostListItem, 'cover'> {
  coverImageUrl: string | null;
  /** Filled by us when the comments module is on (post.info has no comments any more). */
  comments?: CommentData[];
}

export type PostBody =
  | (PostCommon & {
      type: 'article';
      body: null | {
        blocks: ArticleBlock[];
        imageMap: Record<string, ImageData>;
        fileMap: Record<string, FileData>;
        embedMap: Record<string, EmbedData>;
        urlEmbedMap: Record<string, UrlEmbed>;
      };
    })
  | (PostCommon & { type: 'image'; body: null | { text: string; images: ImageData[] } })
  | (PostCommon & { type: 'file'; body: null | { text: string; files: FileData[] } })
  | (PostCommon & { type: 'text'; body: null | { text: string } })
  | (PostCommon & {
      type: 'video';
      body: null | { text: string; video: { serviceProvider: 'youtube' | 'vimeo' | 'soundcloud'; videoId: string } };
    })
  | (PostCommon & { type: 'entry'; body: null | { html: string } });

export interface Plan {
  id: string;
  title: string;
  fee: number;
  description: string;
  coverImageUrl: string | null;
  creatorId: string;
  user: FanboxUser;
}

export interface SupportInfo {
  plan: Plan;
  supportStartDatetime: string;
  supporterCardImageUrl: string;
  supportTransactions: { supporter: FanboxUser }[];
}

export interface FollowingCreator {
  creatorId: string;
  user: FanboxUser;
}
