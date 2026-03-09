/**
 * HN Firebase API item response
 * https://github.com/HackerNews/API
 */
export interface HNFirebaseItem {
    id: number;
    type: 'story' | 'comment' | 'job' | 'poll' | 'pollopt';
    by?: string;
    time?: number;
    text?: string;
    url?: string;
    title?: string;
    score?: number;
    descendants?: number;
    kids?: number[];
    parent?: number;
    parts?: number[];  // poll options
    dead?: boolean;
    deleted?: boolean;
}

/**
 * HN Firebase API user response
 */
export interface HNFirebaseUser {
    id: string;
    created: number;
    karma: number;
    about?: string;
    submitted?: number[];
    delay?: number;
}

/**
 * Algolia HN Search API hit
 */
export interface AlgoliaHit {
    objectID: string;
    title?: string;
    url?: string;
    author: string;
    points: number | null;
    story_text?: string | null;
    comment_text?: string | null;
    num_comments: number | null;
    created_at: string;
    created_at_i: number;
    story_id?: number;
    parent_id?: number;
    _tags: string[];
}

/**
 * Algolia HN Search API response
 */
export interface AlgoliaSearchResponse {
    hits: AlgoliaHit[];
    nbHits: number;
    page: number;
    nbPages: number;
    hitsPerPage: number;
}

/**
 * Processed comment with nested replies
 */
export interface ProcessedComment {
    id: number;
    type: 'comment';
    by: string;
    text: string;
    textMarkdown: string;
    time: number;
    timeISO: string;
    parent: number;
    dead: boolean;
    deleted: boolean;
    replies: ProcessedComment[];
    hnUrl: string;
}

/**
 * Processed story/item output
 */
export interface ProcessedItem {
    id: number;
    type: string;
    title?: string;
    url?: string;
    text?: string;
    textMarkdown?: string;
    by?: string;
    score?: number;
    time?: number;
    timeISO?: string;
    descendants?: number;
    comments?: ProcessedComment[];
    hnUrl: string;
    parts?: ProcessedPollOption[];
}

/**
 * Processed poll option
 */
export interface ProcessedPollOption {
    id: number;
    type: 'pollopt';
    text?: string;
    textMarkdown?: string;
    by?: string;
    score?: number;
    time?: number;
    timeISO?: string;
    hnUrl: string;
}

/**
 * Processed user profile output
 */
export interface ProcessedUser {
    id: string;
    type: 'user';
    karma: number;
    created: number;
    createdISO: string;
    about?: string;
    aboutMarkdown?: string;
    submitted?: number[];
    hnUrl: string;
}

/**
 * Actor input schema
 */
export interface ActorInput {
    scrapeType: 'topStories' | 'newStories' | 'bestStories' | 'askStories' | 'showStories' | 'jobStories' | 'search' | 'user' | 'item';
    maxItems: number;
    includeComments: boolean;
    maxCommentsPerItem: number;
    commentDepth: number;
    searchQuery?: string;
    searchTags?: 'story' | 'comment' | 'poll' | 'job';
    usernames?: string[];
    itemIds?: number[];
    minScore?: number;
    minComments?: number;
    sortBy: 'score' | 'date' | 'comments';
}
