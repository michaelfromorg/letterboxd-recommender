import type { LlmCredentials } from './recommend.js';

export const API_KEY_HEADER = 'x-llm-api-key';
export const PROVIDER_HEADER = 'x-llm-provider';

export class InvalidProviderError extends Error {}

/**
 * The visitor's own key if they sent one, otherwise the site's Anthropic key.
 */
export function resolveCredentials(
	headers: Headers,
	siteApiKey: string
): { credentials: LlmCredentials; usesSiteKey: boolean } {
	const apiKey = headers.get(API_KEY_HEADER)?.trim();
	if (!apiKey) {
		return { credentials: { provider: 'anthropic', apiKey: siteApiKey }, usesSiteKey: true };
	}

	const provider = headers.get(PROVIDER_HEADER);
	if (provider !== 'anthropic' && provider !== 'openai') {
		throw new InvalidProviderError(`Unknown provider: ${provider}`);
	}
	return { credentials: { provider, apiKey }, usesSiteKey: false };
}
