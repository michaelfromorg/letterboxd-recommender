import { XMLParser } from "fast-xml-parser";

import { DiaryEntry } from "./types.js";

export class LetterboxdUserNotFoundError extends Error {
  constructor(username: string) {
    super(`Letterboxd user "${username}" not found`);
  }
}

/**
 * Fetch a user's recent diary entries and reviews from their public RSS feed.
 *
 * The feed holds roughly the 50 most recent activity items. Letterboxd's HTML
 * pages sit behind Cloudflare and its terms disallow scraping; the RSS feed is
 * the public, fetchable source.
 */
export async function fetchLetterboxdHistory(
  username: string
): Promise<DiaryEntry[]> {
  const url = `https://letterboxd.com/${encodeURIComponent(username)}/rss/`;
  const response = await fetch(url);

  if (response.status === 404) {
    throw new LetterboxdUserNotFoundError(username);
  }
  if (!response.ok) {
    throw new Error(`Letterboxd RSS request failed: ${response.status}`);
  }

  return parseLetterboxdRss(await response.text());
}

const parser = new XMLParser({
  // keep "2021" and "3.0" as strings; we convert the fields we need ourselves
  parseTagValue: false,
  isArray: (name) => name === "item",
});

export function parseLetterboxdRss(xml: string): DiaryEntry[] {
  const items: RssItem[] = parser.parse(xml)?.rss?.channel?.item ?? [];

  // list items have no film title; skip them
  return items
    .filter((item) => item["letterboxd:filmTitle"])
    .map((item) => {
      const rating = item["letterboxd:memberRating"];
      const tmdbId = item["tmdb:movieId"];
      return {
        title: item["letterboxd:filmTitle"]!,
        year: item["letterboxd:filmYear"] ?? "",
        rating: rating ? Number(rating) : undefined,
        liked: item["letterboxd:memberLike"] === "Yes",
        rewatch: item["letterboxd:rewatch"] === "Yes",
        watchedDate: item["letterboxd:watchedDate"],
        review: isReview(item) ? extractReviewText(item.description) : undefined,
        tmdbId: tmdbId ? Number(tmdbId) : undefined,
      };
    });
}

interface RssItem {
  guid?: string;
  description?: string;
  "letterboxd:filmTitle"?: string;
  "letterboxd:filmYear"?: string;
  "letterboxd:memberRating"?: string;
  "letterboxd:memberLike"?: string;
  "letterboxd:rewatch"?: string;
  "letterboxd:watchedDate"?: string;
  "tmdb:movieId"?: string;
}

// Watch-only entries ("letterboxd-watch-...") carry boilerplate like
// "Watched on Monday October 19, 2026." instead of a review.
function isReview(item: RssItem): boolean {
  return item.guid?.startsWith("letterboxd-review-") ?? false;
}

function extractReviewText(html: string | undefined): string | undefined {
  if (!html) {
    return undefined;
  }

  const text = html
    .replace(/<img[^>]*>/g, "")
    .replace(/<\/p>\s*<p>/g, "\n\n")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .trim();

  return text || undefined;
}
