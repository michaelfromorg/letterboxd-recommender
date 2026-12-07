# Letterboxd Recommender

Get film recommendations based on your recent Letterboxd diary.

## How it works

A SvelteKit app deployed on Vercel. `GET /api/recommend?username=...&genre=...`:

1. Reads the user's public RSS feed (`letterboxd.com/<user>/rss/`): their ~50 most recent diary entries with ratings, likes and reviews.
2. Asks Claude for recommendations as structured output, then drops any the user has already logged.
3. Looks each one up on TMDB for a poster and a `letterboxd.com/tmdb/<id>/` link.

Instead of a username, visitors can upload their Letterboxd export (.zip from Settings -> Data) to use their whole history. The browser unzips and parses it, picks up to 150 entries for the prompt (the most recent half, then the strongest opinions), and POSTs those plus every logged film, which the server uses to drop recommendations they've already seen.

Requests run on the site's Anthropic key, limited to 5 per IP per day (Upstash Redis). Visitors can add their own Anthropic or OpenAI key, sent as `x-llm-provider` / `x-llm-api-key` headers, which skips the limit; the key is kept in their browser and never stored server-side.

## Development

```sh
cd client
cp .env.example .env   # fill in ANTHROPIC_API_KEY, and TMDB_API_KEY for posters
npm install
npm run dev
npm test
```

Get a TMDB key (free) under Settings -> API on themoviedb.org.
