import { error, json } from '@sveltejs/kit';

import { env } from '$env/dynamic/private';
import { InvalidProviderError, resolveCredentials } from '$lib/server/credentials';
import { fetchLetterboxdHistory, LetterboxdUserNotFoundError } from '$lib/server/letterboxd';
import {
	FREE_REQUESTS_PER_DAY,
	RateLimiterUnavailableError,
	takeFreeRequest
} from '$lib/server/ratelimit';
import { InvalidApiKeyError, NoRecommendationsError, recommendFilms } from '$lib/server/recommend';
import { addTmdbDetails } from '$lib/server/tmdb';

import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, request, getClientAddress }) => {
	const username = url.searchParams.get('username')?.trim();
	const genre = url.searchParams.get('genre') || undefined;
	if (!username) {
		error(400, 'Enter a Letterboxd username.');
	}

	let resolved;
	try {
		resolved = resolveCredentials(request.headers, env.ANTHROPIC_API_KEY ?? '');
	} catch (err) {
		if (err instanceof InvalidProviderError) {
			error(400, err.message);
		}
		throw err;
	}

	if (resolved.usesSiteKey && !env.ANTHROPIC_API_KEY) {
		error(503, "This site doesn't have an API key set up. Add your own to use it.");
	}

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

	// Checked after the username so a typo doesn't use up a free request.
	if (resolved.usesSiteKey) {
		let allowed;
		try {
			allowed = await takeFreeRequest(getClientAddress());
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
		films = await recommendFilms(resolved.credentials, history, genre);
	} catch (err) {
		if (err instanceof InvalidApiKeyError && !resolved.usesSiteKey) {
			error(401, 'That API key was rejected. Check it and try again.');
		}
		if (err instanceof NoRecommendationsError) {
			error(502, "Couldn't come up with recommendations this time. Try again.");
		}
		throw err;
	}

	if (env.TMDB_API_KEY) {
		await addTmdbDetails(films, env.TMDB_API_KEY);
	}
	return json(films);
};
