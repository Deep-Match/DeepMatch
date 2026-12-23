const API_URL = 'https://make-it-cheaper.vercel.app/api/compare';
const TIMEOUT_MS = 25000;

type SearchResult =
    | { success: true; data: unknown }
    | { success: false; reason: 'unreadable' | 'unavailable' };

async function search(payload: unknown): Promise<SearchResult> {
    try {
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.status === 400) return { success: false, reason: 'unreadable' };
        if (!response.ok) return { success: false, reason: 'unavailable' };
        return { success: true, data: await response.json() };
    } catch (error) {
        console.warn('[Deep Match] Price search failed:', error);
        return { success: false, reason: 'unavailable' };
    }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type !== 'SEARCH_ALI') return;
    search(message.payload).then(sendResponse);
    return true; // Keep the channel open for the async response
});
