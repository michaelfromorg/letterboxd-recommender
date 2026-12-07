import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

import type { DiaryEntry, RecommendedFilm } from './types.js';

export const RECOMMENDATION_COUNT = 4;

// Ask for extra candidates so dropping ones the user has already logged still
// leaves enough, instead of re-prompting.
const CANDIDATE_COUNT = RECOMMENDATION_COUNT + 4;

const SYSTEM_PROMPT = `You recommend films to Letterboxd users based on their recent diary: what they watched, how they rated it, whether they liked it, and what they wrote.

Recommend ${CANDIDATE_COUNT} films the user has not logged. Order them best match first. Favour films that connect to specific entries, especially high ratings, likes and reviews, and avoid the obvious crowd-pleasers they have probably already seen unless the diary points straight at them. Give each film's original release year.

Each reason is one or two sentences addressed to the user ("you"), naming the diary entries it connects to.`;

const RecommendationsSchema = z.object({
	recommendations: z.array(
		z.object({
			title: z.string(),
			year: z.number().int(),
			reason: z.string()
		})
	)
});

export class RecommendationRefusedError extends Error {}

export async function recommendFilms(
	client: Anthropic,
	history: DiaryEntry[],
	genre?: string
): Promise<RecommendedFilm[]> {
	const response = await client.beta.messages.parse({
		model: 'claude-opus-5-5',
		max_tokens: 16000,
		output_config: {
			effort: 'low',
			format: betaZodOutputFormat(RecommendationsSchema)
		},
		betas: ['server-side-fallback-2026-07-01'],
		fallbacks: 'default',
		system: SYSTEM_PROMPT,
		messages: [{ role: 'user', content: buildUserMessage(history, genre) }]
	});

	if (response.stop_reason === 'refusal' || !response.parsed_output) {
		throw new RecommendationRefusedError(
			`No recommendations (stop_reason: ${response.stop_reason})`
		);
	}

	const candidates = response.parsed_output.recommendations.map((film) => ({
		name: film.title,
		year: String(film.year),
		reason: film.reason
	}));
	return pickUnseen(candidates, history, RECOMMENDATION_COUNT);
}

export function buildUserMessage(history: DiaryEntry[], genre?: string): string {
	const diary = history
		.map((entry) => {
			const details = [
				entry.rating ? `${entry.rating}/5` : 'unrated',
				entry.liked && 'liked',
				entry.rewatch && 'rewatch'
			].filter(Boolean);
			const review = entry.review ? `\n  Review: ${entry.review}` : '';
			return `- ${entry.title} (${entry.year}): ${details.join(', ')}${review}`;
		})
		.join('\n');

	const request = genre ? `Recommend ${genre} films.` : 'Recommend films in any genre.';

	return `<diary>\n${diary}\n</diary>\n\n${request}`;
}

/**
 * Drop candidates the user has already logged, matching on title and year so a
 * remake isn't mistaken for the original.
 */
export function pickUnseen(
	candidates: RecommendedFilm[],
	history: DiaryEntry[],
	count: number
): RecommendedFilm[] {
	const seen = new Set(history.map((entry) => filmKey(entry.title, entry.year)));
	return candidates.filter((film) => !seen.has(filmKey(film.name, film.year))).slice(0, count);
}

function filmKey(title: string, year: string): string {
	const normalizedTitle = title
		.toLowerCase()
		.normalize('NFKD')
		.replace(/\p{Diacritic}/gu, '')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
	return `${normalizedTitle}|${year}`;
}
