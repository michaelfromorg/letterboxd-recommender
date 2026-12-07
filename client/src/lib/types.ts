export interface DiaryEntry {
	title: string;
	year: string;
	rating?: number; // 0.5 to 5 stars
	liked: boolean;
	rewatch: boolean;
	watchedDate?: string; // YYYY-MM-DD
	review?: string;
	tmdbId?: number;
}

export interface RecommendedFilm {
	name: string;
	year: string;
	reason: string;

	tmdbPosterUrl?: string;
	letterboxdUrl?: string;
}

export interface SeenFilm {
	title: string;
	year: string;
}
