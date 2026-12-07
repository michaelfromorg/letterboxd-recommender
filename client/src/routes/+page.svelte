<script lang="ts">
	import { onMount } from 'svelte';

	import letterboxdLogo from '../assets/letterboxd.svg';
	import {
		readLetterboxdExportZip,
		selectForPrompt,
		type LetterboxdExport
	} from '#lib/letterboxdExport.ts';

	// types
	interface Movie {
		name: string;
		year: string;
		reason: string;

		tmdbPosterUrl?: string;
		letterboxdUrl?: string;
	}

	// form inputs
	let username = $state('');
	let genre = $state('');

	// optional: a Letterboxd export (.zip) for the full history instead of RSS
	let letterboxdExport: LetterboxdExport | null = $state(null);
	let exportError: string | null = $state(null);

	// optional: the visitor's own LLM key, kept in this browser only
	type Provider = 'anthropic' | 'openai';
	let ownKeyProvider: Provider = $state('anthropic');
	let ownKey = $state('');
	const OWN_KEY_STORAGE = 'letterboxd-recommender:own-key';

	const accentColors = ['#00E054', '#40BCF4', '#FF8000'];

	// page content
	let recommendations: Movie[] = $state([]);
	let loading = $state(false);
	let error: string | null = $state(null);
	let accentColor = $state(accentColors[0]);

	// static data
	const genres: string[] = [
		'Action',
		'Adventure',
		'Animation',
		'Comedy',
		'Crime',
		'Documentary',
		'Drama',
		'Family',
		'Fantasy',
		'History',
		'Horror',
		'Music',
		'Mystery',
		'Romance',
		'Science Fiction',
		'Thriller',
		'War',
		'Western'
	];

	async function getRecommendations(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		loading = true;
		error = null;

		try {
			const headers: Record<string, string> = ownKey.trim()
				? { 'x-llm-provider': ownKeyProvider, 'x-llm-api-key': ownKey.trim() }
				: {};
			const response = letterboxdExport
				? await fetch('/api/recommend', {
						method: 'POST',
						headers: { ...headers, 'content-type': 'application/json' },
						body: JSON.stringify({
							genre: genre || undefined,
							entries: selectForPrompt(letterboxdExport.entries),
							seen: letterboxdExport.seen
						})
					})
				: await fetch(`/api/recommend?${new URLSearchParams({ username, genre })}`, { headers });
			if (!response.ok) {
				const body = await response.json().catch(() => null);
				throw new Error(body?.message ?? 'Failed to fetch recommendations.');
			}
			recommendations = await response.json();
		} catch (err) {
			if (err instanceof Error) {
				error = err.message;
			} else {
				error = 'An unknown error occurred';
			}
		} finally {
			loading = false;
		}
	}

	async function loadExport(event: Event): Promise<void> {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		letterboxdExport = null;
		exportError = null;
		if (!file) {
			return;
		}

		try {
			const parsed = readLetterboxdExportZip(new Uint8Array(await file.arrayBuffer()));
			if (parsed.entries.length === 0) {
				exportError = 'No rated, reviewed or liked films found in that file.';
			} else {
				letterboxdExport = parsed;
			}
		} catch {
			exportError = "That doesn't look like a Letterboxd export .zip.";
		}
	}

	function clearExport(): void {
		letterboxdExport = null;
		exportError = null;
	}

	function resetForm(): void {
		recommendations = [];
		error = null;
	}

	onMount(() => {
		document.body.classList.add('font-inter');
		accentColor = accentColors[Math.floor(Math.random() * accentColors.length)];

		const saved = localStorage.getItem(OWN_KEY_STORAGE);
		if (saved) {
			({ provider: ownKeyProvider, key: ownKey } = JSON.parse(saved));
		}
	});

	function saveOwnKey(): void {
		if (ownKey.trim()) {
			localStorage.setItem(
				OWN_KEY_STORAGE,
				JSON.stringify({ provider: ownKeyProvider, key: ownKey.trim() })
			);
		} else {
			localStorage.removeItem(OWN_KEY_STORAGE);
		}
	}
</script>

<svelte:head>
	<title>Letterboxd Recommender</title>
	<meta
		name="description"
		content="Get personalized movie recommendations based on your Letterboxd profile"
	/>
	<link
		href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
		rel="stylesheet"
	/>
</svelte:head>

<main
	class="min-h-screen bg-[#14181c] text-white font-inter flex justify-center items-start pt-0 sm:pt-0"
>
	<div class="w-full max-w-4xl px-4 py-4 sm:py-12">
		<div class="flex flex-col items-center mb-8">
			<img
				src={letterboxdLogo}
				alt="Letterboxd Logo"
				class="w-12 h-12 mb-4"
				style="filter: drop-shadow(0 0 0.75rem {accentColor});"
			/>
			<h1 class="text-2xl sm:text-3xl md:text-4xl font-bold text-center">
				<span style="color: {accentColor};" class="block xs:inline">Letterboxd</span><span
					class="block xs:inline"
				>
					Recommender
				</span>
			</h1>
		</div>

		{#if !recommendations.length && !loading && !error}
			<div class="w-full bg-[#1c2228] p-4 sm:p-8 rounded-lg shadow-lg">
				<form onsubmit={getRecommendations} class="space-y-6 sm:space-y-8">
					<div
						class="text-lg sm:text-xl text-gray-300 leading-relaxed flex flex-col items-center justify-center space-y-4"
					>
						<span class="text-center">I want movie recommendations for</span>
						{#if letterboxdExport}
							<p class="text-center text-base">
								my Letterboxd export ({letterboxdExport.seen.length} films logged,
								{letterboxdExport.entries.length} rated, reviewed or liked)
								<button
									type="button"
									onclick={clearExport}
									class="underline text-sm text-gray-400 ml-1"
								>
									use a username instead
								</button>
							</p>
						{:else}
							<input
								type="text"
								bind:value={username}
								class="text-center inline-input w-full max-w-xs"
								required
								placeholder="(some Letterboxd username)"
								style="--accent-color: {accentColor};"
							/>
							<p class="text-sm text-gray-400 text-center">
								or
								<label class="underline cursor-pointer">
									upload your Letterboxd export
									<input type="file" accept=".zip" onchange={loadExport} class="sr-only" />
								</label>
								(the .zip from
								<a href="https://letterboxd.com/settings/data/" target="_blank" class="underline">
									Settings -> Data
								</a>) to use your whole history
							</p>
							{#if exportError}
								<p class="text-sm text-red-500">{exportError}</p>
							{/if}
						{/if}
						<span class="text-center">in the genre of</span>
						<select
							bind:value={genre}
							class="custom-select w-full max-w-xs"
							style="--accent-color: {accentColor};"
						>
							<option value="">Any genre</option>
							{#each genres as genreOption (genreOption)}
								<option value={genreOption}>{genreOption}</option>
							{/each}
						</select>
					</div>
					<details class="text-sm text-gray-400 max-w-xs mx-auto">
						<summary class="cursor-pointer text-center">Use your own API key</summary>
						<div class="mt-3 space-y-3">
							<p>
								The site's key allows a few free recommendations per day. With your own key there's
								no limit. It's kept in this browser and sent with each request, never stored on the
								server.
							</p>
							<select
								bind:value={ownKeyProvider}
								onchange={saveOwnKey}
								class="custom-select w-full"
								style="--accent-color: {accentColor};"
							>
								<option value="anthropic">Anthropic (Claude)</option>
								<option value="openai">OpenAI</option>
							</select>
							<input
								type="password"
								bind:value={ownKey}
								onchange={saveOwnKey}
								autocomplete="off"
								placeholder={ownKeyProvider === 'openai' ? 'sk-...' : 'sk-ant-...'}
								class="text-center inline-input w-full"
								style="--accent-color: {accentColor};"
							/>
						</div>
					</details>
					<div class="flex justify-center">
						<button
							type="submit"
							class="btn-primary w-full max-w-xs"
							style="--accent-color: {accentColor};"
						>
							Go!
						</button>
					</div>
				</form>
			</div>
		{/if}

		{#if loading && !error}
			<div class="flex justify-center items-center h-48 sm:h-64">
				<div class="loader" style="--accent-color: {accentColor};"></div>
			</div>
		{/if}

		{#if error}
			<div class="max-w-md mx-auto bg-[#1c2228] p-6 sm:p-8 rounded-lg shadow-lg text-center">
				<p class="text-red-500 mb-4">{error}</p>
				<button onclick={resetForm} class="btn-secondary" style="--accent-color: {accentColor};">
					Try Again
				</button>
			</div>
		{/if}

		{#if recommendations.length}
			<div
				class="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6 mt-8 sm:mt-12"
			>
				{#each recommendations as movie (`${movie.name} ${movie.year}`)}
					<div class="movie-card group" style="--accent-color: {accentColor};">
						<a href={movie.letterboxdUrl} target="_blank">
							{#if movie.tmdbPosterUrl}
								<img
									src={movie.tmdbPosterUrl}
									alt={movie.name}
									class="w-full h-auto rounded-t-lg"
								/>
							{:else}
								<div
									class="w-full aspect-[2/3] rounded-t-lg bg-[#2c3440] flex items-center justify-center p-4 text-center text-gray-400"
								>
									{movie.name}
								</div>
							{/if}
						</a>
						<div class="p-4 bg-[#1c2228] rounded-b-lg">
							<h3
								class="text-base sm:text-lg font-semibold mb-2 group-hover:text-[var(--accent-color)] transition-colors"
							>
								<a href={movie.letterboxdUrl} target="_blank">
									{movie.name} ({movie.year})
								</a>
							</h3>
							<p class="text-xs sm:text-sm text-gray-400">{movie.reason}</p>
						</div>
					</div>
				{/each}
			</div>

			<div class="text-center mt-8 sm:mt-12">
				<button onclick={resetForm} class="btn-primary" style="--accent-color: {accentColor};">
					Go again
				</button>
			</div>
		{/if}

		<footer class="text-white text-center py-6 mt-8 sm:mt-12">
			<div class="container mx-auto">
				<p class="text-sm sm:text-base">
					Made with ☕ by <a
						href="https://github.com/michaelfromyeg"
						target="_blank"
						class="underline hover:text-[var(--accent-color)] transition-colors"
					>
						Michael DeMarco
					</a>
				</p>
				<p class="text-xs sm:text-sm mt-2">
					© {new Date().getFullYear()} Letterboxd Recommender. All rights reserved.
				</p>
			</div>
		</footer>
	</div>
</main>

<style lang="postcss">
	@reference "../app.css";

	:global(body) {
		@apply bg-[#14181c] text-white font-inter;
	}

	.inline-input {
		@apply px-2 py-1 text-white bg-transparent border-b-2 border-gray-700 focus:outline-none transition duration-300 ease-in-out;
		min-width: 150px;
	}

	.inline-input:focus {
		border-color: var(--accent-color);
	}

	.custom-select {
		@apply block w-full px-3 py-2 text-white bg-[#2c3440] border border-gray-700 rounded-md shadow-sm appearance-none cursor-pointer;
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='currentColor'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'%3E%3C/path%3E%3C/svg%3E");
		background-repeat: no-repeat;
		background-position: right 0.75rem center;
		background-size: 1em 1em;
		padding-right: 2.5rem;
	}

	.custom-select:focus {
		outline: none;
		box-shadow: 0 0 0 2px var(--accent-color);
		border-color: var(--accent-color);
	}

	.custom-select option {
		@apply bg-[#2c3440] text-white;
	}

	.btn-primary {
		@apply px-4 sm:px-6 py-2 sm:py-3 rounded-md font-semibold focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#14181c] transition duration-300 ease-in-out;
		background-color: var(--accent-color);
		color: #1c2228;
	}

	.btn-primary:hover {
		filter: brightness(90%);
	}

	.btn-secondary {
		@apply bg-gray-700 text-white px-4 sm:px-6 py-2 sm:py-3 rounded-md font-semibold hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#14181c] transition duration-300 ease-in-out;
	}

	.movie-card {
		@apply bg-[#1c2228] rounded-lg overflow-hidden shadow-lg transform hover:-translate-y-1 transition duration-300 ease-in-out;
	}

	.movie-card:hover {
		box-shadow:
			0 0 2px var(--accent-color),
			0 0 4px var(--accent-color);
	}

	.loader {
		@apply border-4 border-gray-700 rounded-full w-10 h-10 sm:w-12 sm:h-12 animate-spin;
		border-top-color: var(--accent-color);
	}

	footer a {
		@apply text-white;
	}
	footer a:hover {
		filter: brightness(90%);
	}
</style>
