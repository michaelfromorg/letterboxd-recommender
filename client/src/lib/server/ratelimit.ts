import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

// Requests per IP per day that run on the site's own API key. Requests with
// the visitor's own key don't count.
export const FREE_REQUESTS_PER_DAY = 5;

let limiter: Ratelimit | undefined;

/**
 * Spend one of this IP's free requests; false once today's are used up.
 *
 * Without Redis configured (local dev) there's no limit.
 */
export async function takeFreeRequest(ip: string): Promise<boolean> {
	if (!process.env.UPSTASH_REDIS_REST_URL && !process.env.KV_REST_API_URL) {
		return true;
	}

	limiter ??= new Ratelimit({
		redis: Redis.fromEnv(),
		limiter: Ratelimit.slidingWindow(FREE_REQUESTS_PER_DAY, '1 d'),
		prefix: 'letterboxd-recommender:free'
	});
	const { success } = await limiter.limit(ip);
	return success;
}
