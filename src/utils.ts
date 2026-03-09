/**
 * Convert HTML to markdown for LLM-friendly output.
 * Handles the subset of HTML that HN uses: <p>, <a>, <i>, <code>, <pre>.
 */
export function htmlToMarkdown(html: string | undefined): string {
    if (!html) return '';

    let md = html;

    // Normalize line breaks
    md = md.replace(/\r\n/g, '\n');

    // <p> tags to double newlines
    md = md.replace(/<p>/gi, '\n\n');
    md = md.replace(/<\/p>/gi, '');

    // <br> to newlines
    md = md.replace(/<br\s*\/?>/gi, '\n');

    // <a href="url">text</a> to [text](url)
    md = md.replace(/<a\s+href="([^"]*)"[^>]*>(.*?)<\/a>/gi, '[$2]($1)');

    // <pre><code>...</code></pre> to fenced code blocks
    md = md.replace(/<pre><code>([\s\S]*?)<\/code><\/pre>/gi, '\n```\n$1\n```\n');

    // <code>...</code> to inline code
    md = md.replace(/<code>(.*?)<\/code>/gi, '`$1`');

    // <i>...</i> and <em>...</em> to italic
    md = md.replace(/<(?:i|em)>(.*?)<\/(?:i|em)>/gi, '*$1*');

    // <b>...</b> and <strong>...</strong> to bold
    md = md.replace(/<(?:b|strong)>(.*?)<\/(?:b|strong)>/gi, '**$1**');

    // Strip remaining HTML tags
    md = md.replace(/<[^>]+>/g, '');

    // Decode HTML entities
    md = decodeHtmlEntities(md);

    // Clean up excessive newlines
    md = md.replace(/\n{3,}/g, '\n\n');

    return md.trim();
}

/**
 * Decode common HTML entities.
 */
function decodeHtmlEntities(text: string): string {
    const entities: Record<string, string> = {
        '&amp;': '&',
        '&lt;': '<',
        '&gt;': '>',
        '&quot;': '"',
        '&#39;': "'",
        '&apos;': "'",
        '&#x27;': "'",
        '&#x2F;': '/',
        '&nbsp;': ' ',
        '&#8211;': '–',
        '&#8212;': '—',
        '&#8216;': '\u2018',
        '&#8217;': '\u2019',
        '&#8220;': '\u201c',
        '&#8221;': '\u201d',
        '&#8230;': '…',
    };

    let result = text;
    for (const [entity, char] of Object.entries(entities)) {
        result = result.replace(new RegExp(entity, 'g'), char);
    }

    // Handle numeric entities
    result = result.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)));
    result = result.replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)));

    return result;
}

/**
 * Convert a Unix timestamp to ISO 8601 string.
 */
export function unixToISO(timestamp: number | undefined): string {
    if (!timestamp) return '';
    return new Date(timestamp * 1000).toISOString();
}

/**
 * Build HN URL for an item.
 */
export function hnItemUrl(id: number): string {
    return `https://news.ycombinator.com/item?id=${id}`;
}

/**
 * Build HN URL for a user.
 */
export function hnUserUrl(username: string): string {
    return `https://news.ycombinator.com/user?id=${encodeURIComponent(username)}`;
}
