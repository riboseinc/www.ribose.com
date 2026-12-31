// JSON Feed 1.1 serialisation for the hub's news stream (#299). The JSON
// sibling of the Atom feed (atom.ts): the same newest-50 articles, in the
// format feed readers consume (/news/feed.json). The IPTC ninjs feed at
// /news-data/feed.json is a different, newsroom-facing projection.
import { xmlDate } from './xml'

export const JSON_FEED_VERSION = 'https://jsonfeed.org/version/1.1'

export interface JsonFeedAuthor {
  name: string
}

export interface JsonFeedItemInput {
  /** stable item identifier (the story URN) */
  id: string
  /** absolute URL of the article page on the hub */
  url: string
  title: string
  summary: string
  /** ISO date (YYYY-MM-DD) or datetime */
  datePublished: string
  authors: JsonFeedAuthor[]
  /** origin label, e.g. "Expressir" */
  tags: string[]
  /** article body as HTML, with absolute URLs (JSON Feed requires one of
   * content_html / content_text, so the body is the content) */
  contentHtml: string
}

export interface JsonFeedInput {
  title: string
  /** absolute URL of the page the feed describes */
  homePageUrl: string
  /** absolute URL of the feed itself */
  feedUrl: string
  description: string
  language?: string
  authors?: JsonFeedAuthor[]
  items: JsonFeedItemInput[]
}

export interface JsonFeedItem {
  id: string
  url: string
  title: string
  summary: string
  date_published: string
  authors: JsonFeedAuthor[]
  tags: string[]
  content_html: string
}

export interface JsonFeed {
  version: typeof JSON_FEED_VERSION
  title: string
  home_page_url: string
  feed_url: string
  description: string
  language: string
  authors?: JsonFeedAuthor[]
  items: JsonFeedItem[]
}

export const buildJsonFeed = (feed: JsonFeedInput): JsonFeed => ({
  version: JSON_FEED_VERSION,
  title: feed.title,
  home_page_url: feed.homePageUrl,
  feed_url: feed.feedUrl,
  description: feed.description,
  language: feed.language ?? 'en',
  ...(feed.authors?.length ? { authors: feed.authors } : {}),
  items: feed.items.map((item) => ({
    id: item.id,
    url: item.url,
    title: item.title,
    summary: item.summary,
    date_published: xmlDate(item.datePublished),
    authors: item.authors,
    tags: item.tags,
    content_html: item.contentHtml,
  })),
})
