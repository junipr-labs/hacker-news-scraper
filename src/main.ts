import { Actor } from 'apify';
import { log } from 'crawlee';
import { fetchItem, fetchUser, fetchStoryIds, searchAlgolia, fetchCommentTree } from './api.js';
import type { ActorInput, ProcessedItem, ProcessedUser, ProcessedPollOption } from './types.js';
import { htmlToMarkdown, unixToISO, hnItemUrl, hnUserUrl } from './utils.js';

await Actor.init();

const input = await Actor.getInput<ActorInput>() ?? {} as ActorInput;

const {
    scrapeType = 'topStories',
    maxItems = 30,
    includeComments = true,
    maxCommentsPerItem = 50,
    commentDepth = 5,
    searchQuery,
    searchTags,
    usernames,
    itemIds,
    minScore,
    minComments,
    sortBy = 'score',
} = input;

log.info(`Starting Hacker News Scraper — type: ${scrapeType}, maxItems: ${maxItems}`);

try {
    switch (scrapeType) {
        case 'topStories':
        case 'newStories':
        case 'bestStories':
        case 'askStories':
        case 'showStories':
        case 'jobStories':
            await scrapeStoryFeed(scrapeType);
            break;
        case 'search':
            await scrapeSearch();
            break;
        case 'user':
            await scrapeUsers();
            break;
        case 'item':
            await scrapeItems();
            break;
        default:
            throw new Error(`Unknown scrapeType: ${scrapeType}`);
    }
} catch (error) {
    log.error(`Scraper failed: ${error}`);
    throw error;
}

await Actor.exit();

// ─── Story Feed Scraping ───────────────────────────────────────────────

async function scrapeStoryFeed(type: string) {
    const feedMap: Record<string, 'topstories' | 'newstories' | 'beststories' | 'askstories' | 'showstories' | 'jobstories'> = {
        topStories: 'topstories',
        newStories: 'newstories',
        bestStories: 'beststories',
        askStories: 'askstories',
        showStories: 'showstories',
        jobStories: 'jobstories',
    };

    const feed = feedMap[type];
    if (!feed) throw new Error(`Invalid feed type: ${type}`);

    log.info(`Fetching ${feed} IDs...`);
    const storyIds = await fetchStoryIds(feed);
    const limitedIds = storyIds.slice(0, maxItems);
    log.info(`Got ${storyIds.length} IDs, processing ${limitedIds.length}`);

    const results: ProcessedItem[] = [];

    for (let i = 0; i < limitedIds.length; i++) {
        const item = await fetchItem(limitedIds[i]);
        if (!item || item.deleted || item.dead) continue;

        // Apply filters
        if (minScore !== undefined && (item.score ?? 0) < minScore) continue;
        if (minComments !== undefined && (item.descendants ?? 0) < minComments) continue;

        const processed = await processItem(item);
        results.push(processed);

        if ((i + 1) % 10 === 0) {
            log.info(`Processed ${i + 1}/${limitedIds.length} stories`);
        }
    }

    const sorted = sortResults(results);
    await pushResults(sorted);
}

// ─── Search ────────────────────────────────────────────────────────────

async function scrapeSearch() {
    if (!searchQuery) {
        throw new Error('searchQuery is required when scrapeType is "search"');
    }

    log.info(`Searching for: "${searchQuery}" (tags: ${searchTags ?? 'all'})`);

    const results: ProcessedItem[] = [];
    let page = 0;
    const hitsPerPage = Math.min(maxItems, 20);

    while (results.length < maxItems) {
        const response = await searchAlgolia(searchQuery, {
            tags: searchTags,
            page,
            hitsPerPage,
        });

        if (response.hits.length === 0) break;

        for (const hit of response.hits) {
            if (results.length >= maxItems) break;

            const itemId = parseInt(hit.objectID, 10);
            if (isNaN(itemId)) continue;

            // Fetch full item from Firebase for complete data
            const item = await fetchItem(itemId);
            if (!item || item.deleted || item.dead) continue;

            // Apply filters
            if (minScore !== undefined && (item.score ?? 0) < minScore) continue;
            if (minComments !== undefined && (item.descendants ?? 0) < minComments) continue;

            const processed = await processItem(item);
            results.push(processed);
        }

        page++;
        if (page >= response.nbPages) break;
    }

    const sorted = sortResults(results);
    await pushResults(sorted);
}

// ─── User Profiles ─────────────────────────────────────────────────────

async function scrapeUsers() {
    if (!usernames?.length) {
        throw new Error('usernames is required when scrapeType is "user"');
    }

    log.info(`Fetching ${usernames.length} user profiles...`);

    for (const username of usernames) {
        const user = await fetchUser(username);
        if (!user) {
            log.warning(`User not found: ${username}`);
            continue;
        }

        const processed: ProcessedUser = {
            id: user.id,
            type: 'user',
            karma: user.karma,
            created: user.created,
            createdISO: unixToISO(user.created),
            about: user.about,
            aboutMarkdown: htmlToMarkdown(user.about),
            submitted: user.submitted?.slice(0, maxItems),
            hnUrl: hnUserUrl(user.id),
        };

        await Actor.pushData(processed);
        await Actor.charge({ eventName: 'item-scraped', count: 1 });
        log.info(`Saved user: ${username} (karma: ${user.karma})`);
    }
}

// ─── Specific Items ────────────────────────────────────────────────────

async function scrapeItems() {
    if (!itemIds?.length) {
        throw new Error('itemIds is required when scrapeType is "item"');
    }

    log.info(`Fetching ${itemIds.length} specific items...`);

    const results: ProcessedItem[] = [];

    for (const id of itemIds) {
        const item = await fetchItem(id);
        if (!item) {
            log.warning(`Item not found: ${id}`);
            continue;
        }

        const processed = await processItem(item);
        results.push(processed);
    }

    await pushResults(results);
}

// ─── Helpers ───────────────────────────────────────────────────────────

async function processItem(item: import('./types.js').HNFirebaseItem): Promise<ProcessedItem> {
    const processed: ProcessedItem = {
        id: item.id,
        type: item.type,
        title: item.title,
        url: item.url,
        text: item.text,
        textMarkdown: htmlToMarkdown(item.text),
        by: item.by,
        score: item.score,
        time: item.time,
        timeISO: unixToISO(item.time),
        descendants: item.descendants,
        hnUrl: hnItemUrl(item.id),
    };

    // Fetch comments if requested and item has kids
    if (includeComments && item.kids?.length) {
        log.debug(`Fetching comments for item ${item.id} (${item.kids.length} top-level)`);
        processed.comments = await fetchCommentTree(
            item.kids,
            maxCommentsPerItem,
            commentDepth
        );
    }

    // Fetch poll options if it's a poll
    if (item.type === 'poll' && item.parts?.length) {
        const pollOptions: ProcessedPollOption[] = [];
        for (const partId of item.parts) {
            const part = await fetchItem(partId);
            if (!part) continue;
            pollOptions.push({
                id: part.id,
                type: 'pollopt',
                text: part.text,
                textMarkdown: htmlToMarkdown(part.text),
                by: part.by,
                score: part.score,
                time: part.time,
                timeISO: unixToISO(part.time),
                hnUrl: hnItemUrl(part.id),
            });
        }
        processed.parts = pollOptions;
    }

    return processed;
}

function sortResults(items: ProcessedItem[]): ProcessedItem[] {
    return [...items].sort((a, b) => {
        switch (sortBy) {
            case 'score':
                return (b.score ?? 0) - (a.score ?? 0);
            case 'date':
                return (b.time ?? 0) - (a.time ?? 0);
            case 'comments':
                return (b.descendants ?? 0) - (a.descendants ?? 0);
            default:
                return 0;
        }
    });
}

async function pushResults(items: ProcessedItem[]) {
    for (const item of items) {
        await Actor.pushData(item);
    }

    if (items.length > 0) {
        await Actor.charge({ eventName: 'item-scraped', count: items.length });
    }

    log.info(`Saved ${items.length} items to dataset`);
}
