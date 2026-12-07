import { describe, expect, it } from 'vitest';

import { buildUserMessage, pickUnseen } from './recommend.js';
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
