import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	buildUserMessage,
	InvalidApiKeyError,
	NoRecommendationsError,
	pickUnseen,
	recommendFilms
} from './recommend.js';
import type { DiaryEntry, RecommendedFilm } from '#lib/types.ts';

function entry(overrides: Partial<DiaryEntry>): DiaryEntry {
	return { title: 'Arrival', year: '2016', liked: false, rewatch: false, ...overrides };
}

function film(name: string, year: string): RecommendedFilm {
	return { name, year, reason: 'A reason.' };
}

describe('pickUnseen', () => {
	it('drops a film the user has logged, ignoring case and punctuation', () => {
		const history = [entry({ title: 'Mission: Impossible', year: '1996' })];
		const candidates = [film('mission impossible', '1996'), film('Ronin', '1998')];

		const picked = pickUnseen(candidates, history, 4);

		expect(picked.map((f) => f.name)).toEqual(['Ronin']);
	});

	it('drops a logged film whose title differs only by accents', () => {
		const history = [entry({ title: 'Amélie', year: '2001' })];

		const picked = pickUnseen([film('Amelie', '2001')], history, 4);

		expect(picked).toEqual([]);
	});

	it('keeps a remake of a logged film', () => {
		const history = [entry({ title: 'Dune', year: '2021' })];

		const picked = pickUnseen([film('Dune', '1984')], history, 4);

		expect(picked.map((f) => `${f.name} (${f.year})`)).toEqual(['Dune (1984)']);
	});

	it('returns at most count films, keeping the model order', () => {
		const candidates = [film('A', '2001'), film('B', '2002'), film('C', '2003')];

		const picked = pickUnseen(candidates, [], 2);

		expect(picked.map((f) => f.name)).toEqual(['A', 'B']);
	});
});

describe('buildUserMessage', () => {
	it('lists each entry with its rating, flags and review', () => {
		const history = [
			entry({
				title: 'Perfect Days',
				year: '2023',
				rating: 5,
				liked: true,
				review: 'Masterpiece.'
			}),
			entry({ title: 'Everest', year: '2015', rewatch: true })
		];

		const message = buildUserMessage(history);

		expect(message).toBe(
			'<diary>\n' +
				'- Perfect Days (2023): 5/5, liked\n' +
				'  Review: Masterpiece.\n' +
				'- Everest (2015): unrated, rewatch\n' +
				'</diary>\n\n' +
				'Recommend films in any genre.'
		);
	});

	it('asks for the chosen genre', () => {
		const message = buildUserMessage([entry({})], 'Horror');

		expect(message.endsWith('Recommend Horror films.')).toBe(true);
	});
});

describe('recommendFilms', () => {
	const RONIN = { title: 'Ronin', year: 1998, reason: 'You liked Heat.' };

	// Stubs the network so the real SDKs build the request and parse the reply.
	function stubReply(status: number, body: unknown) {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(body, { status }))
		);
	}

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("parses films out of Claude's structured reply", async () => {
		stubReply(200, {
			type: 'message',
			role: 'assistant',
			stop_reason: 'end_turn',
			content: [{ type: 'text', text: JSON.stringify({ recommendations: [RONIN] }) }]
		});

		const films = await recommendFilms({ provider: 'anthropic', apiKey: 'key' }, [entry({})], []);

		expect(films).toEqual([{ name: 'Ronin', year: '1998', reason: 'You liked Heat.' }]);
	});

	it("parses films out of OpenAI's structured reply", async () => {
		stubReply(200, {
			object: 'response',
			status: 'completed',
			output: [
				{
					type: 'message',
					role: 'assistant',
					status: 'completed',
					content: [
						{
							type: 'output_text',
							text: JSON.stringify({ recommendations: [RONIN] }),
							annotations: []
						}
					]
				}
			]
		});

		const films = await recommendFilms({ provider: 'openai', apiKey: 'key' }, [entry({})], []);

		expect(films).toEqual([{ name: 'Ronin', year: '1998', reason: 'You liked Heat.' }]);
	});

	it('reports a refusal from Claude as no recommendations', async () => {
		stubReply(200, { type: 'message', role: 'assistant', stop_reason: 'refusal', content: [] });

		const result = recommendFilms({ provider: 'anthropic', apiKey: 'key' }, [entry({})], []);

		await expect(result).rejects.toThrow(NoRecommendationsError);
	});

	it('reports a key Anthropic rejects as invalid', async () => {
		stubReply(401, { type: 'error', error: { type: 'authentication_error', message: 'no' } });

		const result = recommendFilms({ provider: 'anthropic', apiKey: 'bad' }, [entry({})], []);

		await expect(result).rejects.toThrow(InvalidApiKeyError);
	});

	it('reports a key OpenAI rejects as invalid', async () => {
		stubReply(401, { error: { type: 'invalid_request_error', message: 'no' } });

		const result = recommendFilms({ provider: 'openai', apiKey: 'bad' }, [entry({})], []);

		await expect(result).rejects.toThrow(InvalidApiKeyError);
	});
});
