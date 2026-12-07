import { error } from '@sveltejs/kit';
import { z } from 'zod';

import { ANTHROPIC_API_KEY, TMDB_API_KEY } from '$app/env/private';
import { MAX_PROMPT_ENTRIES, MAX_REVIEW_LENGTH } from '#lib/letterboxdExport.ts';
import { InvalidProviderError, resolveCredentials } from '#lib/server/credentials.ts';
import { fetchLetterboxdHistory, LetterboxdUserNotFoundError } from '#lib/server/letterboxd.ts';
import {
	FREE_REQUESTS_PER_DAY,
	RateLimiterUnavailableError,
	takeFreeRequest
} from '#lib/server/ratelimit.ts';
import {
	InvalidApiKeyError,
	NoRecommendationsError,
	recommendFilms
} from '#lib/server/recommend.ts';
import { addTmdbDetails } from '#lib/server/tmdb.ts';
import type { DiaryEntry, SeenFilm } from '#lib/types.ts';

import type { RequestHandler } from './$types';

/** Recommend from a username's public RSS feed (their ~50 most recent entries). */
export const GET: RequestHandler = async ({ url, request, getClientAddress }) => {
	const username = url.searchParams.get('username')?.trim();
	const genre = url.searchParams.get('genre') || undefined;
	if (!username) {
		error(400, 'Enter a Letterboxd username.');
	}

	const credentials = resolveRequestCredentials(request);

	let history;
	try {
		history = await fetchLetterboxdHistory(username);
	} catch (err) {
		if (err instanceof LetterboxdUserNotFoundError) {
			error(404, `Couldn't find a Letterboxd user called "${username}".`);
		}
		throw err;
	}
	if (history.length === 0) {
		error(422, `${username} hasn't logged any films recently.`);
	}

	return recommend({ history, seen: history, genre, credentials, ip: getClientAddress() });
};

const ExportRequestSchema = z.object({
	genre: z.string().max(50).optional(),
	entries: z
		.array(
			z.object({
				title: z.string().max(300),
				year: z.string().max(10),
				rating: z.number().min(0).max(5).optional(),
				liked: z.boolean(),
				rewatch: z.boolean(),
				watchedDate: z.string().max(20).optional(),
				review: z.string().max(MAX_REVIEW_LENGTH).optional()
			})
		)
		.min(1)
		.max(MAX_PROMPT_ENTRIES),
	seen: z.array(z.object({ title: z.string().max(300), year: z.string().max(10) })).max(50_000)
});

/**
 * Recommend from an uploaded Letterboxd export, parsed in the browser: a
 * selection of entries for the prompt, plus every logged film to filter out.
 */
export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	const credentials = resolveRequestCredentials(request);

	const body = ExportRequestSchema.safeParse(await request.json().catch(() => null));
	if (!body.success) {
		error(400, "That export couldn't be read. Make sure it's the .zip from Letterboxd.");
	}

	const { entries, seen, genre } = body.data;
	return recommend({ history: entries, seen, genre, credentials, ip: getClientAddress() });
};

function resolveRequestCredentials(request: Request) {
	let resolved;
	try {
		resolved = resolveCredentials(request.headers, ANTHROPIC_API_KEY ?? '');
	} catch (err) {
		if (err instanceof InvalidProviderError) {
			error(400, err.message);
		}
		throw err;
	}

	if (resolved.usesSiteKey && !ANTHROPIC_API_KEY) {
		error(503, "This site doesn't have an API key set up. Add your own to use it.");
	}
	return resolved;
}

async function recommend({
	history,
	seen,
	genre,
	credentials: resolved,
	ip
}: {
	history: DiaryEntry[];
	seen: SeenFilm[];
	genre?: string;
	credentials: ReturnType<typeof resolveRequestCredentials>;
	ip: string;
}): Promise<Response> {
	// Taken only once the input is valid, so a typo doesn't use up a free request.
	if (resolved.usesSiteKey) {
		let allowed;
		try {
			allowed = await takeFreeRequest(ip);
		} catch (err) {
			if (err instanceof RateLimiterUnavailableError) {
				console.error(err.message);
				error(
					503,
					'Free recommendations are unavailable right now. Add your own API key to use the site.'
				);
			}
			throw err;
		}
		if (!allowed) {
			error(
				429,
				`That's all ${FREE_REQUESTS_PER_DAY} free recommendations for today. Add your own API key to keep going.`
			);
		}
	}

	let films;
	try {
		films = await recommendFilms(resolved.credentials, history, seen, genre);
	} catch (err) {
		if (err instanceof InvalidApiKeyError && !resolved.usesSiteKey) {
			error(401, 'That API key was rejected. Check it and try again.');
		}
		if (err instanceof NoRecommendationsError) {
			error(502, "Couldn't come up with recommendations this time. Try again.");
		}
		throw err;
	}

	if (TMDB_API_KEY) {
		await addTmdbDetails(films, TMDB_API_KEY);
	}
	return Response.json(films);
}
