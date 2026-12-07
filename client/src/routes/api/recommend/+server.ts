import Anthropic from '@anthropic-ai/sdk';
import { error, json } from '@sveltejs/kit';

import { env } from '$env/dynamic/private';
import { fetchLetterboxdHistory, LetterboxdUserNotFoundError } from '$lib/server/letterboxd';
import { RecommendationRefusedError, recommendFilms } from '$lib/server/recommend';
import { addTmdbDetails } from '$lib/server/tmdb';

import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const username = url.searchParams.get('username')?.trim();
	const genre = url.searchParams.get('genre') || undefined;
	if (!username) {
		error(400, 'Enter a Letterboxd username.');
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

	let films;
	try {
		films = await recommendFilms(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), history, genre);
	} catch (err) {
		if (err instanceof RecommendationRefusedError) {
			error(502, "Couldn't come up with recommendations this time. Try again.");
		}
		throw err;
	}

	if (env.TMDB_API_KEY) {
		await addTmdbDetails(films, env.TMDB_API_KEY);
	}
	return json(films);
};
