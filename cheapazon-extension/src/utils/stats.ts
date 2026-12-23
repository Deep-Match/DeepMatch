import type { Currency } from './currency';

const MAX_REMEMBERED = 500;

/** Counts a cheaper alternative once per product. Everything stays in this browser. */
export async function recordDeal(asin: string, currency: Currency, savings: number): Promise<void> {
    const key = currency === 'CAD' ? 'totalSavingsCAD' : 'totalSavingsUSD';
    const stored = await chrome.storage.local.get(['countedDeals', 'dealsFound', key]);
    const counted = Array.isArray(stored.countedDeals) ? (stored.countedDeals as string[]) : [];
    const id = `${asin}-${currency}`;
    if (counted.includes(id)) return;
    await chrome.storage.local.set({
        countedDeals: [...counted, id].slice(-MAX_REMEMBERED),
        dealsFound: (Number(stored.dealsFound) || 0) + 1,
        [key]: Math.round(((Number(stored[key]) || 0) + savings) * 100) / 100,
    });
}
