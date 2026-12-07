import { dev } from '$app/environment';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

// Requests per IP per day that run on the site's own API key. Requests with
// the visitor's own key don't count.
export const FREE_REQUESTS_PER_DAY = 5;

export class RateLimiterUnavailableError extends Error {}

let limiter: Ratelimit | undefined;

/**
 * Spend one of this IP's free requests; false once today's are used up.
 *
 * Local dev runs without a limit. Anywhere else, missing Redis config throws
 * rather than silently leaving the site's key unlimited.
 */
export async function takeFreeRequest(ip: string): Promise<boolean> {
	const configured = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
	if (!configured) {
		if (dev) {
			return true;
		}
		throw new RateLimiterUnavailableError(
			'Rate limiter not configured: set UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN'
		);
	}

	limiter ??= new Ratelimit({
		redis: Redis.fromEnv(),
		limiter: Ratelimit.slidingWindow(FREE_REQUESTS_PER_DAY, '1 d'),
		prefix: 'letterboxd-recommender:free'
	});
	const { success } = await limiter.limit(ip);
	return success;
}
