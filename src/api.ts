import { log } from 'crawlee';
import type { HNFirebaseItem, HNFirebaseUser, AlgoliaSearchResponse, ProcessedComment } from './types.js';
import { htmlToMarkdown, unixToISO, hnItemUrl } from './utils.js';

const HN_API_BASE = 'https://hacker-news.firebaseio.com/v0';
const ALGOLIA_API_BASE = 'http://hn.algolia.com/api/v1';

// Rate limiting: simple delay between requests
let lastRequestTime = 0;
const MIN_REQUEST_INTERVAL = 100; // 100ms between HN API requests

async function rateLimitedFetch(url: string): Promise<Response> {
    const now = Date.now();
    const elapsed = now - lastRequestTime;
    if (elapsed < MIN_REQUEST_INTERVAL) {
        await new Promise((resolve) => setTimeout(resolve, MIN_REQUEST_INTERVAL - elapsed));
    }
    lastRequestTime = Date.now();

    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`);
    }
    return response;
}

/**
 * Fetch a single item from the HN Firebase API.
 */
export async function fetchItem(id: number): Promise<HNFirebaseItem | null> {
    try {
        const response = await rateLimitedFetch(`${HN_API_BASE}/item/${id}.json`);
        const data = await response.json() as HNFirebaseItem | null;
        return data;
    } catch (error) {
        log.warning(`Failed to fetch item ${id}: ${error}`);
        return null;
    }
}

/**
 * Fetch a user profile from the HN Firebase API.
 */
export async function fetchUser(username: string): Promise<HNFirebaseUser | null> {
    try {
        const response = await rateLimitedFetch(`${HN_API_BASE}/user/${encodeURIComponent(username)}.json`);
        const data = await response.json() as HNFirebaseUser | null;
        return data;
    } catch (error) {
        log.warning(`Failed to fetch user ${username}: ${error}`);
        return null;
    }
}

/**
 * Fetch story IDs for a given feed type.
 */
export async function fetchStoryIds(
    feedType: 'topstories' | 'newstories' | 'beststories' | 'askstories' | 'showstories' | 'jobstories'
): Promise<number[]> {
    try {
        const response = await rateLimitedFetch(`${HN_API_BASE}/${feedType}.json`);
        const data = await response.json() as number[];
        return data ?? [];
    } catch (error) {
        log.error(`Failed to fetch ${feedType}: ${error}`);
        return [];
    }
}

/**
 * Search HN via the Algolia API.
 */
export async function searchAlgolia(
    query: string,
    options: {
        tags?: string;
        page?: number;
        hitsPerPage?: number;
    } = {}
): Promise<AlgoliaSearchResponse> {
    const params = new URLSearchParams({
        query,
        hitsPerPage: String(options.hitsPerPage ?? 20),
        page: String(options.page ?? 0),
    });

    if (options.tags) {
        params.set('tags', options.tags);
    }

    try {
        const response = await fetch(`${ALGOLIA_API_BASE}/search?${params.toString()}`);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        return await response.json() as AlgoliaSearchResponse;
    } catch (error) {
        log.error(`Algolia search failed: ${error}`);
        return { hits: [], nbHits: 0, page: 0, nbPages: 0, hitsPerPage: 20 };
    }
}

/**
 * Recursively fetch comments for an item.
 * Returns a tree of ProcessedComment objects.
 */
export async function fetchCommentTree(
    kidIds: number[],
    maxComments: number,
    maxDepth: number,
    currentDepth: number = 1,
    fetchedCount: { count: number } = { count: 0 }
): Promise<ProcessedComment[]> {
    if (currentDepth > maxDepth || fetchedCount.count >= maxComments || kidIds.length === 0) {
        return [];
    }

    const comments: ProcessedComment[] = [];

    // Fetch kids in batches of 10 for some parallelism without overwhelming the API
    const batchSize = 10;
    for (let i = 0; i < kidIds.length && fetchedCount.count < maxComments; i += batchSize) {
        const batch = kidIds.slice(i, i + batchSize);
        const items = await Promise.all(batch.map((id) => fetchItem(id)));

        for (const item of items) {
            if (fetchedCount.count >= maxComments) break;
            if (!item || item.deleted || item.dead) continue;
            if (item.type !== 'comment') continue;

            fetchedCount.count++;

            const replies = item.kids?.length
                ? await fetchCommentTree(item.kids, maxComments, maxDepth, currentDepth + 1, fetchedCount)
                : [];

            comments.push({
                id: item.id,
                type: 'comment',
                by: item.by ?? '[deleted]',
                text: item.text ?? '',
                textMarkdown: htmlToMarkdown(item.text),
                time: item.time ?? 0,
                timeISO: unixToISO(item.time),
                parent: item.parent ?? 0,
                dead: item.dead ?? false,
                deleted: item.deleted ?? false,
                replies,
                hnUrl: hnItemUrl(item.id),
            });
        }
    }

    return comments;
}
