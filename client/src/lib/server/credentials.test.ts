import { describe, expect, it } from 'vitest';

import { InvalidProviderError, resolveCredentials } from './credentials.js';

describe('resolveCredentials', () => {
	it("uses the site's Anthropic key when the visitor sends none", () => {
		const resolved = resolveCredentials(new Headers(), 'site-key');

		expect(resolved).toEqual({
			credentials: { provider: 'anthropic', apiKey: 'site-key' },
			usesSiteKey: true
		});
	});

	it("uses the visitor's key and provider when sent", () => {
		const headers = new Headers({ 'x-llm-api-key': 'visitor-key', 'x-llm-provider': 'openai' });

		const resolved = resolveCredentials(headers, 'site-key');

		expect(resolved).toEqual({
			credentials: { provider: 'openai', apiKey: 'visitor-key' },
			usesSiteKey: false
		});
	});

	it('treats a blank visitor key as no key', () => {
		const headers = new Headers({ 'x-llm-api-key': '   ', 'x-llm-provider': 'openai' });

		const resolved = resolveCredentials(headers, 'site-key');

		expect(resolved.usesSiteKey).toBe(true);
	});

	it('rejects an unknown provider', () => {
		const headers = new Headers({ 'x-llm-api-key': 'visitor-key', 'x-llm-provider': 'gemini' });

		expect(() => resolveCredentials(headers, 'site-key')).toThrow(InvalidProviderError);
	});
});
