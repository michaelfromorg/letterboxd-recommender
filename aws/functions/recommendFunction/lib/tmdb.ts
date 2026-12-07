import { RecommendedFilm } from "./types.js";

const TMDB_API_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_POSTER_BASE_URL = "https://image.tmdb.org/t/p/w500";

/**
 * Look each film up on TMDB to fill in its poster and Letterboxd link.
 *
 * Letterboxd redirects /tmdb/<id>/ to the film's page, so the TMDB id is all
 * we need for the link. A film TMDB can't match keeps neither field.
 */
export async function addTmdbDetails(
  films: RecommendedFilm[],
  apiKey: string
): Promise<void> {
  await Promise.all(
    films.map(async (film) => {
      const movie = await searchTmdbMovie(film.name, film.year, apiKey);
      if (!movie) {
        console.warn(`No TMDB match for ${film.name} (${film.year})`);
        return;
      }

      film.letterboxdUrl = `https://letterboxd.com/tmdb/${movie.id}/`;
      if (movie.poster_path) {
        film.tmdbPosterUrl = `${TMDB_POSTER_BASE_URL}${movie.poster_path}`;
      }
    })
  );
}

interface TmdbMovie {
  id: number;
  title: string;
  release_date?: string;
  poster_path?: string | null;
}

async function searchTmdbMovie(
  name: string,
  year: string,
  apiKey: string
): Promise<TmdbMovie | undefined> {
  const params = new URLSearchParams({ api_key: apiKey, query: name, year });
  try {
    const response = await fetch(`${TMDB_API_BASE_URL}/search/movie?${params}`);
    if (!response.ok) {
      console.error(`TMDB search for ${name} failed: ${response.status}`);
      return undefined;
    }

    const { results } = (await response.json()) as { results: TmdbMovie[] };
    return (
      results.find(
        (movie) =>
          movie.title.toLowerCase() === name.toLowerCase() &&
          movie.release_date?.startsWith(year)
      ) ?? results[0]
    );
  } catch (error) {
    console.error(`TMDB search for ${name} failed`, error);
    return undefined;
  }
}
