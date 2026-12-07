import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import {
	parseLetterboxdExport,
	readLetterboxdExportZip,
	selectForPrompt
} from './letterboxdExport.js';
import type { DiaryEntry } from './types.js';

describe('parseLetterboxdExport', () => {
	it('merges a film across diary, review, rating and like files', () => {
		const result = parseLetterboxdExport({
			diary:
				'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n' +
				'2026-09-30,Perfect Days,2023,https://boxd.it/a,4.5,,,2026-09-29\n',
			reviews:
				'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n' +
				'2026-09-30,Perfect Days,2023,https://boxd.it/b,4.5,,"Masterpiece, truly.",,2026-09-29\n',
			ratings:
				'Date,Name,Year,Letterboxd URI,Rating\n2026-10-01,Perfect Days,2023,https://boxd.it/c,5\n',
			likedFilms: 'Date,Name,Year,Letterboxd URI\n2026-10-01,Perfect Days,2023,https://boxd.it/c\n'
		});

		expect(result.entries).toEqual([
			{
				title: 'Perfect Days',
				year: '2023',
				rating: 5,
				liked: true,
				rewatch: false,
				watchedDate: '2026-09-29',
				review: 'Masterpiece, truly.'
			}
		]);
	});

	it('keeps the latest watch date and marks a rewatch from the diary', () => {
		const result = parseLetterboxdExport({
			diary:
				'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n' +
				'2020-01-02,Arrival,2016,https://boxd.it/a,4,,,2020-01-01\n' +
				'2024-06-02,Arrival,2016,https://boxd.it/b,4.5,Yes,,2024-06-01\n'
		});

		const [entry] = result.entries;

		expect([entry.watchedDate, entry.rewatch]).toEqual(['2024-06-01', true]);
	});

	it('reads a review that spans several lines', () => {
		const result = parseLetterboxdExport({
			reviews:
				'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n' +
				'2026-10-22,You Can See Everything,2026,https://boxd.it/a,4.5,,"First line.\n\nShout out to the ""horse"".",,2026-10-22\n'
		});

		expect(result.entries[0].review).toBe('First line.\n\nShout out to the "horse".');
	});

	it('counts watched-only films as seen but not as taste signal', () => {
		const result = parseLetterboxdExport({
			watched:
				'Date,Name,Year,Letterboxd URI\n' +
				'2019-01-01,Jaws,1975,https://boxd.it/a\n' +
				'2019-01-02,Alien,1979,https://boxd.it/b\n',
			ratings: 'Date,Name,Year,Letterboxd URI,Rating\n2019-01-03,Alien,1979,https://boxd.it/b,4\n'
		});

		expect([result.entries.map((e) => e.title), result.seen.map((f) => f.title)]).toEqual([
			['Alien'],
			['Jaws', 'Alien']
		]);
	});

	it('returns nothing for an export with no files', () => {
		const result = parseLetterboxdExport({});

		expect(result).toEqual({ entries: [], seen: [] });
	});
});

describe('readLetterboxdExportZip', () => {
	it('finds the CSVs inside the export zip, including likes/films.csv', () => {
		const zip = zipSync({
			'ratings.csv': strToU8('Date,Name,Year,Letterboxd URI,Rating\n2026-01-01,Meru,2015,u,4\n'),
			'likes/films.csv': strToU8('Date,Name,Year,Letterboxd URI\n2026-01-01,Meru,2015,u\n')
		});

		const result = readLetterboxdExportZip(zip);

		expect(result.entries).toEqual([
			{ title: 'Meru', year: '2015', rating: 4, liked: true, rewatch: false }
		]);
	});
});

function entry(title: string, overrides: Partial<DiaryEntry> = {}): DiaryEntry {
	return { title, year: '2000', liked: false, rewatch: false, ...overrides };
}

describe('selectForPrompt', () => {
	it('keeps the most recent half, then the strongest opinions, newest first', () => {
		const entries = [
			entry('Newest', { watchedDate: '2026-03-01', rating: 3 }),
			entry('Recent', { watchedDate: '2026-02-01', rating: 3 }),
			entry('Old and loved', { watchedDate: '2010-01-01', rating: 5, liked: true, review: 'Yes.' }),
			entry('Old and hated', { watchedDate: '2011-01-01', rating: 0.5, review: 'No.' }),
			entry('Old and meh', { watchedDate: '2012-01-01', rating: 3 })
		];

		const selected = selectForPrompt(entries, 4);

		expect(selected.map((e) => e.title)).toEqual([
			'Newest',
			'Recent',
			'Old and hated',
			'Old and loved'
		]);
	});

	it('returns everything when there are fewer entries than the limit', () => {
		const entries = [entry('A', { rating: 4 }), entry('B', { rating: 2 })];

		const selected = selectForPrompt(entries, 10);

		expect(selected).toHaveLength(2);
	});
});
