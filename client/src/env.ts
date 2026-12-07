import { defineEnvVars } from '@sveltejs/kit/env';

// Both are optional: without ANTHROPIC_API_KEY only visitors' own keys work,
// and without TMDB_API_KEY recommendations have no posters or links.
export const variables = defineEnvVars({
	ANTHROPIC_API_KEY: { schema: (input) => input },
	TMDB_API_KEY: { schema: (input) => input }
});
