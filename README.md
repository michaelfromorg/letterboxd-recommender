# Letterboxd Recommender

Get film recommendations based on your recent Letterboxd diary.

## How it works

A SvelteKit app deployed on Vercel. `GET /api/recommend?username=...&genre=...`:

1. Reads the user's public RSS feed (`letterboxd.com/<user>/rss/`): their ~50 most recent diary entries with ratings, likes and reviews.
2. Asks Claude for recommendations as structured output, then drops any the user has already logged.
3. Looks each one up on TMDB for a poster and a `letterboxd.com/tmdb/<id>/` link.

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
