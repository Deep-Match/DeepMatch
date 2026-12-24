import express, { Request, Response } from 'express';
import { searchAliExpress, getAliExpressProductDetails, MIN_SAVINGS_RATIO } from '../services/aliexpress';
import { AliExpressProduct, AmazonProduct, ComparisonResponse } from '../types';
import prisma from '../lib/prisma';
import { mayHaveResult, parseTitle } from '../services/matching';
import { isBook } from '../services/mismatch';

const router = express.Router();

const HOUR = 60 * 60 * 1000;
const NO_MATCH_TTL = 24 * HOUR;
const PRICE_TTL = 12 * HOUR;
/** After this long, search again instead of only refreshing the price of the old match. */
const MATCH_TTL = 7 * 24 * HOUR;

/** Matches stored before this were chosen by older matching rules, so search again. Move it when the rules change. */
const RULES_SINCE = new Date('2026-12-26T08:00:00Z');

/** The database is only a cache. If it is down, log it and carry on without it. */
async function tryDb<T>(label: string, action: () => Promise<T>): Promise<T | null> {
    try {
        return await action();
    } catch (error) {
        console.error(`[DB] ${label} failed, continuing without cache:`, error instanceof Error ? error.message.replace(/\s+/g, ' ').trim() : error);
        return null;
    }
}

const age = (date: Date) => Date.now() - new Date(date).getTime();

/** The Amazon price may have changed since the match was stored, so work out the saving again. */
function toResponse(match: AliExpressProduct | null, amazonPrice: number): ComparisonResponse {
    if (!match) return { found: false };
    const savings = Math.round((amazonPrice - match.aliPrice) * 100) / 100;
    if (savings < amazonPrice * MIN_SAVINGS_RATIO) return { found: false };
    return { found: true, match: { ...match, savings } };
}

async function lookup(product: AmazonProduct): Promise<ComparisonResponse> {
    if (isBook(product.asin) || !mayHaveResult(parseTitle(product.title))) return { found: false };

    const where = { asin_currency: { asin: product.asin, currency: product.currency } };
    const cached = product.asin
        ? await tryDb('read', () => prisma.sourceProduct.findUnique({ where, include: { matchResult: true } }))
        : null;

    if (cached && !cached.matchResult && age(cached.updatedAt) < NO_MATCH_TTL) {
        return { found: false };
    }

    // A match chosen by older rules must not come back.
    const old = cached && new Date(cached.updatedAt) >= RULES_SINCE ? cached.matchResult : null;
    if (cached && old) {
        if (age(old.lastChecked) < PRICE_TTL) {
            return toResponse({
                aliTitle: old.aliTitle,
                aliPrice: old.aliPrice,
                shipping: 0,
                currency: old.currency as 'USD' | 'CAD',
                savings: old.savings,
                affiliateUrl: old.aliUrl,
                imageUrl: old.aliImageUrl,
                aliProductId: old.aliProductId || undefined,
            }, product.price);
        }

        if (old.aliProductId && age(cached.updatedAt) < MATCH_TTL) {
            const refreshed = await getAliExpressProductDetails(old.aliProductId, product).catch(error => {
                console.warn('[Cache Refresh] Failed, searching again:', error instanceof Error ? error.message : error);
                return null;
            });
            if (refreshed && toResponse(refreshed, product.price).found) {
                await tryDb('price refresh', () => prisma.matchResult.update({
                    where: { sourceProductId: cached.id },
                    data: {
                        aliTitle: refreshed.aliTitle,
                        aliPrice: refreshed.aliPrice,
                        aliUrl: refreshed.affiliateUrl,
                        currency: refreshed.currency,
                        savings: refreshed.savings,
                        lastChecked: new Date(),
                    },
                }));
                return toResponse(refreshed, product.price);
            }
        }
    }

    const match = await searchAliExpress(product);
    if (product.asin) await tryDb('write', () => save(product, match));
    return toResponse(match, product.price);
}

async function save(product: AmazonProduct, match: AliExpressProduct | null) {
    const where = { asin_currency: { asin: product.asin, currency: product.currency } };
    const source = await prisma.sourceProduct.upsert({
        where,
        update: { title: product.title, price: product.price, updatedAt: new Date() },
        create: {
            asin: product.asin,
            title: product.title,
            price: product.price,
            currency: product.currency,
            imageUrl: product.imageUrl,
        },
    });

    if (!match) {
        // Otherwise the old match would come back on the next visit.
        await prisma.matchResult.deleteMany({ where: { sourceProductId: source.id } });
        return;
    }

    const data = {
        aliTitle: match.aliTitle,
        aliPrice: match.aliPrice,
        aliUrl: match.affiliateUrl,
        aliImageUrl: match.imageUrl,
        savings: match.savings,
        currency: match.currency,
        aliProductId: match.aliProductId ?? null,
        lastChecked: new Date(),
    };
    await prisma.matchResult.upsert({
        where: { sourceProductId: source.id },
        update: data,
        create: { ...data, sourceProductId: source.id },
    });
}

/** The server downloads this URL, so accept nothing but Amazon's image hosts. */
const isAmazonImage = (url: unknown): url is string =>
    typeof url === 'string' && /^https:\/\/([a-z0-9-]+\.)*(media-amazon|ssl-images-amazon)\.com\//i.test(url);

router.post('/', async (req: Request, res: Response) => {
    const body = req.body ?? {};
    const price = Number(body.price);
    if (typeof body.title !== 'string' || !body.title.trim() || !(price > 0)) {
        // Shows up in the logs when the extension fails to read a product page.
        console.warn(`[Compare] Unreadable product: asin=${body.asin} price=${body.price} title=${body.title ? 'yes' : 'no'}`);
        res.status(400).json({ error: 'Invalid product data' });
        return;
    }

    const product: AmazonProduct = {
        asin: typeof body.asin === 'string' ? body.asin.slice(0, 20) : '',
        title: body.title.slice(0, 500),
        price,
        currency: body.currency === 'CAD' ? 'CAD' : 'USD',
        domain: body.currency === 'CAD' ? 'amazon.ca' : 'amazon.com',
        imageUrl: isAmazonImage(body.imageUrl) ? body.imageUrl : undefined,
    };

    try {
        res.json(await lookup(product));
    } catch (error) {
        console.error('[Compare] Failed:', error instanceof Error ? error.message : error);
        res.status(502).json({ error: 'Price search is unavailable' });
    }
});

export default router;
