import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';

import type { DiaryEntry, RecommendedFilm, SeenFilm } from '#lib/types.ts';

export const RECOMMENDATION_COUNT = 4;

// Ask for extra candidates so dropping ones the user has already logged still
// leaves enough, instead of re-prompting.
const CANDIDATE_COUNT = RECOMMENDATION_COUNT + 4;

const SYSTEM_PROMPT = `You recommend films to Letterboxd users based on their Letterboxd diary: what they watched, how they rated it, whether they liked it, and what they wrote.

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

export type LlmProvider = 'anthropic' | 'openai';

export interface LlmCredentials {
	provider: LlmProvider;
	apiKey: string;
}

export class InvalidApiKeyError extends Error {}

export class NoRecommendationsError extends Error {}

type Candidates = z.infer<typeof RecommendationsSchema>['recommendations'];

export async function recommendFilms(
	credentials: LlmCredentials,
	history: DiaryEntry[],
	seen: SeenFilm[],
	genre?: string
): Promise<RecommendedFilm[]> {
	const userMessage = buildUserMessage(history, genre);

	let candidates: Candidates;
	try {
		candidates =
			credentials.provider === 'openai'
				? await askOpenAI(credentials.apiKey, userMessage)
				: await askClaude(credentials.apiKey, userMessage);
	} catch (err) {
		if (err instanceof Anthropic.AuthenticationError || err instanceof OpenAI.AuthenticationError) {
			throw new InvalidApiKeyError(`The ${credentials.provider} API key was rejected`);
		}
		throw err;
	}

	const films = candidates.map((film) => ({
		name: film.title,
		year: String(film.year),
		reason: film.reason
	}));
	return pickUnseen(films, seen, RECOMMENDATION_COUNT);
}

async function askClaude(apiKey: string, userMessage: string): Promise<Candidates> {
	const client = new Anthropic({ apiKey });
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
		messages: [{ role: 'user', content: userMessage }]
	});

	if (response.stop_reason === 'refusal' || !response.parsed_output) {
		throw new NoRecommendationsError(
			`Claude returned no recommendations (${response.stop_reason})`
		);
	}
	return response.parsed_output.recommendations;
}

async function askOpenAI(apiKey: string, userMessage: string): Promise<Candidates> {
	const client = new OpenAI({ apiKey });
	const response = await client.responses.parse({
		model: 'gpt-6.2-astra',
		reasoning: { effort: 'low' },
		instructions: SYSTEM_PROMPT,
		input: userMessage,
		text: { format: zodTextFormat(RecommendationsSchema, 'recommendations') }
	});

	if (!response.output_parsed) {
		throw new NoRecommendationsError('OpenAI returned no recommendations');
	}
	return response.output_parsed.recommendations;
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
	seen: SeenFilm[],
	count: number
): RecommendedFilm[] {
	const seenKeys = new Set(seen.map((film) => filmKey(film.title, film.year)));
	return candidates.filter((film) => !seenKeys.has(filmKey(film.name, film.year))).slice(0, count);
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
