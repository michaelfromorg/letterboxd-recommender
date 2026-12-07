import { strFromU8, unzipSync } from 'fflate';
import Papa from 'papaparse';

import type { DiaryEntry, SeenFilm } from '#lib/types.ts';

/**
 * Most entries sent for the prompt. A full export can hold thousands of films;
 * the server rejects more than this.
 */
export const MAX_PROMPT_ENTRIES = 150;
export const MAX_REVIEW_LENGTH = 1500;

export interface LetterboxdExport {
	/** Films the user rated, reviewed or liked: the signal for recommendations. */
	entries: DiaryEntry[];
	/** Every film the user has logged, to filter out of recommendations. */
	seen: SeenFilm[];
}

export interface ExportFiles {
	diary?: string;
	ratings?: string;
	reviews?: string;
	watched?: string;
	likedFilms?: string;
}

/** Read the .zip from Letterboxd's Settings -> Data -> Export your data. */
export function readLetterboxdExportZip(zip: Uint8Array): LetterboxdExport {
	const unzipped = unzipSync(zip);
	const file = (path: string) => {
		const name = Object.keys(unzipped).find(
			(entry) => entry === path || entry.endsWith(`/${path}`)
		);
		return name ? strFromU8(unzipped[name]) : undefined;
	};

	return parseLetterboxdExport({
		diary: file('diary.csv'),
		ratings: file('ratings.csv'),
		reviews: file('reviews.csv'),
		watched: file('watched.csv'),
		likedFilms: file('likes/films.csv')
	});
}

type Row = Record<string, string | undefined>;

export function parseLetterboxdExport(files: ExportFiles): LetterboxdExport {
	const films = new Map<string, DiaryEntry>();
	const seen = new Map<string, SeenFilm>();

	// Diary entry URIs point at the entry, not the film, so films are keyed by
	// title and year.
	const film = (row: Row): DiaryEntry | undefined => {
		const title = row['Name']?.trim();
		if (!title) {
			return undefined;
		}
		const year = row['Year']?.trim() ?? '';
		const key = `${title}|${year}`;
		seen.set(key, { title, year });

		let entry = films.get(key);
		if (!entry) {
			entry = { title, year, liked: false, rewatch: false };
			films.set(key, entry);
		}
		return entry;
	};

	for (const row of parseCsv(files.watched)) {
		film(row);
	}

	for (const row of [...parseCsv(files.diary), ...parseCsv(files.reviews)]) {
		const entry = film(row);
		if (!entry) continue;

		const watchedDate = row['Watched Date'] || row['Date'];
		if (watchedDate && (!entry.watchedDate || watchedDate > entry.watchedDate)) {
			entry.watchedDate = watchedDate;
		}
		if (row['Rewatch'] === 'Yes') {
			entry.rewatch = true;
		}
		const review = row['Review']?.trim();
		if (review) {
			entry.review = review.slice(0, MAX_REVIEW_LENGTH);
		}
	}

	// ratings.csv holds each film's current rating, so it wins over diary rows.
	for (const row of [...parseCsv(files.diary), ...parseCsv(files.ratings)]) {
		const entry = film(row);
		const rating = Number(row['Rating']);
		if (entry && rating > 0) {
			entry.rating = rating;
		}
	}

	for (const row of parseCsv(files.likedFilms)) {
		const entry = film(row);
		if (entry) {
			entry.liked = true;
		}
	}

	const entries = [...films.values()].filter(
		(entry) => entry.rating !== undefined || entry.review || entry.liked
	);
	return { entries, seen: [...seen.values()] };
}

function parseCsv(text: string | undefined): Row[] {
	if (!text) {
		return [];
	}
	return Papa.parse<Row>(text, { header: true, skipEmptyLines: true }).data;
}

/**
 * Pick the entries that say the most about the user's taste: their most recent
 * half, then the strongest opinions (reviews, likes, very high or low ratings)
 * from the rest. Newest first.
 */
export function selectForPrompt(entries: DiaryEntry[], limit = MAX_PROMPT_ENTRIES): DiaryEntry[] {
	const byDate = [...entries].sort((a, b) =>
		(b.watchedDate ?? '').localeCompare(a.watchedDate ?? '')
	);
	const recent = byDate.slice(0, Math.ceil(limit / 2));

	const strength = (entry: DiaryEntry) =>
		(entry.review ? 1 : 0) +
		(entry.liked ? 1 : 0) +
		(entry.rating === undefined ? 0 : Math.abs(entry.rating - 2.75));
	const strongest = byDate
		.slice(recent.length)
		.sort((a, b) => strength(b) - strength(a))
		.slice(0, limit - recent.length);

	return [...recent, ...strongest].sort((a, b) =>
		(b.watchedDate ?? '').localeCompare(a.watchedDate ?? '')
	);
}
