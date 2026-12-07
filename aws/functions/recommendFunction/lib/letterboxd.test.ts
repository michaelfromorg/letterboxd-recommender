import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fetchLetterboxdHistory,
  LetterboxdUserNotFoundError,
  parseLetterboxdRss,
} from "./letterboxd.js";

function feed(...items: string[]): string {
  return `<?xml version='1.0' encoding='utf-8'?>
<rss version="2.0" xmlns:letterboxd="https://letterboxd.com" xmlns:tmdb="https://themoviedb.org" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Letterboxd - Test User</title>
    ${items.join("\n")}
  </channel>
</rss>`;
}

describe("parseLetterboxdRss", () => {
  it("parses a review entry", () => {
    const xml = feed(`
      <item>
        <title>Perfect Days, 2023 - ★★★★★</title>
        <guid isPermaLink="false">letterboxd-review-1</guid>
        <letterboxd:watchedDate>2026-11-01</letterboxd:watchedDate>
        <letterboxd:rewatch>No</letterboxd:rewatch>
        <letterboxd:filmTitle>Perfect Days</letterboxd:filmTitle>
        <letterboxd:filmYear>2023</letterboxd:filmYear>
        <letterboxd:memberRating>5.0</letterboxd:memberRating>
        <letterboxd:memberLike>Yes</letterboxd:memberLike>
        <tmdb:movieId>976893</tmdb:movieId>
        <description><![CDATA[ <p><img src="https://a.ltrbxd.com/poster.jpg"/></p> <p>Masterpiece.</p> ]]></description>
      </item>`);

    const entries = parseLetterboxdRss(xml);

    expect(entries).toEqual([
      {
        title: "Perfect Days",
        year: "2023",
        rating: 5,
        liked: true,
        rewatch: false,
        watchedDate: "2026-11-01",
        review: "Masterpiece.",
        tmdbId: 976893,
      },
    ]);
  });

  it("leaves out the 'Watched on' boilerplate of a watch-only entry", () => {
    const xml = feed(`
      <item>
        <guid isPermaLink="false">letterboxd-watch-2</guid>
        <letterboxd:rewatch>Yes</letterboxd:rewatch>
        <letterboxd:filmTitle>14 Peaks: Nothing Is Impossible</letterboxd:filmTitle>
        <letterboxd:filmYear>2021</letterboxd:filmYear>
        <letterboxd:memberRating>3.5</letterboxd:memberRating>
        <letterboxd:memberLike>No</letterboxd:memberLike>
        <description><![CDATA[ <p><img src="https://a.ltrbxd.com/poster.jpg"/></p> <p>Watched on Monday October 19, 2026.</p> ]]></description>
      </item>`);

    const [entry] = parseLetterboxdRss(xml);

    expect(entry.review).toBeUndefined();
  });

  it("marks a rewatch", () => {
    const xml = feed(`
      <item>
        <guid isPermaLink="false">letterboxd-watch-2</guid>
        <letterboxd:rewatch>Yes</letterboxd:rewatch>
        <letterboxd:filmTitle>Arrival</letterboxd:filmTitle>
        <letterboxd:filmYear>2016</letterboxd:filmYear>
      </item>`);

    const [entry] = parseLetterboxdRss(xml);

    expect(entry.rewatch).toBe(true);
  });

  it("joins review paragraphs and decodes entities", () => {
    const xml = feed(`
      <item>
        <guid isPermaLink="false">letterboxd-review-3</guid>
        <letterboxd:filmTitle>Everest</letterboxd:filmTitle>
        <letterboxd:filmYear>2015</letterboxd:filmYear>
        <description><![CDATA[ <p><img src="https://a.ltrbxd.com/poster.jpg"/></p> <p>Rock &amp; ice.</p><p>The book was <em>better</em>.</p> ]]></description>
      </item>`);

    const [entry] = parseLetterboxdRss(xml);

    expect(entry.review).toBe("Rock & ice.\n\nThe book was better.");
  });

  it("leaves rating unset for an unrated entry", () => {
    const xml = feed(`
      <item>
        <guid isPermaLink="false">letterboxd-watch-4</guid>
        <letterboxd:filmTitle>Tenzing</letterboxd:filmTitle>
        <letterboxd:filmYear>2026</letterboxd:filmYear>
      </item>`);

    const [entry] = parseLetterboxdRss(xml);

    expect(entry.rating).toBeUndefined();
  });

  it("keeps a numeric-looking title as text", () => {
    const xml = feed(`
      <item>
        <guid isPermaLink="false">letterboxd-watch-5</guid>
        <letterboxd:filmTitle>1917</letterboxd:filmTitle>
        <letterboxd:filmYear>2019</letterboxd:filmYear>
      </item>`);

    const [entry] = parseLetterboxdRss(xml);

    expect(entry.title).toBe("1917");
  });

  it("skips list items, which have no film", () => {
    const xml = feed(
      `<item>
        <guid isPermaLink="false">letterboxd-list-6</guid>
        <title>Mountaineering films</title>
        <description><![CDATA[ <p>A list.</p> ]]></description>
      </item>`,
      `<item>
        <guid isPermaLink="false">letterboxd-watch-7</guid>
        <letterboxd:filmTitle>Meru</letterboxd:filmTitle>
        <letterboxd:filmYear>2015</letterboxd:filmYear>
      </item>`
    );

    const titles = parseLetterboxdRss(xml).map((entry) => entry.title);

    expect(titles).toEqual(["Meru"]);
  });

  it("returns no entries for a feed with no items", () => {
    const entries = parseLetterboxdRss(feed());

    expect(entries).toEqual([]);
  });
});

describe("fetchLetterboxdHistory", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws LetterboxdUserNotFoundError when the feed is a 404", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));

    const result = fetchLetterboxdHistory("no-such-user");

    await expect(result).rejects.toBeInstanceOf(LetterboxdUserNotFoundError);
  });
});
