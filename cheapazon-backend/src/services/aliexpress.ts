import axios from 'axios';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { AmazonProduct, AliExpressProduct } from '../types';
import { isTrustedStore, mayHaveResult, parseTitle, scoreCandidate } from './matching';
import { calculateImageScore } from './scoring';
dotenv.config();

const API_GATEWAY = process.env.ALI_API_GATEWAY || 'https://api-sg.aliexpress.com/sync';
const REQUEST_TIMEOUT_MS = 8000;

/** Below this share of the Amazon price a result is almost always a part or a different product. */
const MIN_PRICE_RATIO = 0.2;
/** A deal has to save at least this share of the Amazon price to be worth showing. */
export const MIN_SAVINGS_RATIO = 0.05;
/** Minimum title score (0..1) from scoreCandidate(). */
const MIN_TITLE_SCORE = 0.45;
/** Broaden the search until at least this many products pass the title check. */
const ENOUGH_CANDIDATES = 5;
/** Share of the stated specs that makes the first, most specific search good enough on its own. */
const GOOD_SPEC_FIT = 0.75;
/** Only the best titles get an image comparison, because each one is a download. */
const IMAGE_CHECK_LIMIT = 8;

interface RawProduct {
    product_id: string | number;
    product_title: string;
    product_main_image_url: string;
    promotion_link?: string;
    target_sale_price: string;
    target_sale_price_currency: string;
    lastest_volume?: string | number;
    shop_name?: string;
}

/** AliExpress prices depend on where the parcel goes, so always ask for the shopper's country. */
const shipToCountry = (currency: string) => (currency === 'CAD' ? 'CA' : 'US');

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const sign = (params: Record<string, string>, secret: string) => {
    const text = Object.keys(params).sort().map(key => key + params[key]).join('');
    return crypto.createHmac('sha256', secret).update(text).digest('hex').toUpperCase();
};

async function callAliExpress(method: string, extra: Record<string, string>, retry = true): Promise<RawProduct[]> {
    const { ALI_APP_KEY, ALI_APP_SECRET, ALI_TRACKING_ID } = process.env;
    if (!ALI_APP_KEY || !ALI_APP_SECRET || !ALI_TRACKING_ID) {
        throw new Error('AliExpress API credentials are missing');
    }

    const params: Record<string, string> = {
        app_key: ALI_APP_KEY,
        timestamp: Date.now().toString(),
        sign_method: 'sha256',
        method,
        v: '2.0',
        target_language: 'EN',
        tracking_id: ALI_TRACKING_ID,
        ...extra,
    };
    params.sign = sign(params, ALI_APP_SECRET);

    const { data } = await axios.post(API_GATEWAY, new URLSearchParams(params), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
        timeout: REQUEST_TIMEOUT_MS,
    });

    if (data.error_response) {
        const { code, msg } = data.error_response;
        // The rate limit lifts after one second.
        if (code === 'ApiCallLimit' && retry) {
            await sleep(1100);
            return callAliExpress(method, extra, false);
        }
        throw new Error(`AliExpress API error ${code}: ${msg}`);
    }

    const response: any = Object.values(data).find((value: any) => value?.resp_result);
    return response?.resp_result?.result?.products?.product ?? [];
}

const toProduct = (raw: RawProduct, amazonPrice: number): AliExpressProduct => {
    const aliPrice = parseFloat(raw.target_sale_price);
    return {
        aliTitle: raw.product_title,
        aliPrice,
        shipping: 0,
        currency: raw.target_sale_price_currency as 'USD' | 'CAD',
        savings: Math.round((amazonPrice - aliPrice) * 100) / 100,
        affiliateUrl: raw.promotion_link as string,
        imageUrl: raw.product_main_image_url,
        aliProductId: String(raw.product_id),
    };
};

/** Current price of a product we matched before. Null when it is gone or has no affiliate link. */
export const getAliExpressProductDetails = async (aliProductId: string, product: AmazonProduct): Promise<AliExpressProduct | null> => {
    const [raw] = await callAliExpress('aliexpress.affiliate.productdetail.get', {
        product_ids: aliProductId,
        target_currency: product.currency,
        country: shipToCountry(product.currency),
        ship_to_country: shipToCountry(product.currency),
    });
    if (!raw?.promotion_link || !(parseFloat(raw.target_sale_price) > 0)) return null;
    if (!isTrustedStore(parseTitle(product.title), raw.shop_name)) return null;
    return toProduct(raw, product.price);
};

/** Finds a cheaper equivalent. Null means nothing suitable; it throws when AliExpress cannot be reached. */
export const searchAliExpress = async (product: AmazonProduct): Promise<AliExpressProduct | null> => {
    const parsed = parseTitle(product.title);
    if (!mayHaveResult(parsed)) {
        console.log(`[Match] no search for brand "${parsed.brand}"`);
        return null;
    }
    const maxPrice = product.price * (1 - MIN_SAVINGS_RATIO);
    const minPrice = product.price * MIN_PRICE_RATIO;

    const seen = new Set<string>();
    const candidates: { raw: RawProduct; rank: number; fit: number }[] = [];
    const otherStores = new Set<string>();
    let searches = 0;

    for (const keywords of parsed.queries) {
        const results = await callAliExpress('aliexpress.affiliate.product.query', {
            keywords,
            target_currency: product.currency,
            ship_to_country: shipToCountry(product.currency),
            // In cents.
            min_sale_price: String(Math.round(minPrice * 100)),
            max_sale_price: String(Math.round(maxPrice * 100)),
            sort: 'LAST_VOLUME_DESC',
            page_size: '40',
        });

        for (const raw of results) {
            const id = String(raw.product_id);
            const price = parseFloat(raw.target_sale_price);
            if (seen.has(id)) continue;
            seen.add(id);
            // The price filter of the API is only approximate, so check again.
            if (!raw.promotion_link || !(price >= minPrice && price <= maxPrice)) continue;

            if (!isTrustedStore(parsed, raw.shop_name)) {
                otherStores.add(raw.shop_name ?? 'no store name');
                continue;
            }
            const verdict = scoreCandidate(parsed, raw.product_title);
            if (!verdict.ok || verdict.score < MIN_TITLE_SCORE) continue;
            const popularity = Math.min(1, Math.log10(1 + Number(raw.lastest_volume || 0)) / 3);
            candidates.push({ raw, fit: verdict.fit, rank: 0.7 * verdict.score + 0.6 * verdict.fit + 0.15 * popularity });
        }
        searches += 1;
        if (candidates.length >= ENOUGH_CANDIDATES && (searches >= 2 || candidates.some(c => c.fit >= GOOD_SPEC_FIT))) break;
    }

    console.log(`[Match] "${parsed.query}" -> ${candidates.length} of ${seen.size} products passed`);
    if (otherStores.size) console.log(`[Match] skipped stores for ${parsed.brand}: ${[...otherStores].slice(0, 8).join(' | ')}`);
    if (candidates.length === 0) return null;

    candidates.sort((a, b) => b.rank - a.rank);
    const finalists = candidates.slice(0, IMAGE_CHECK_LIMIT);
    if (product.imageUrl) {
        await Promise.all(finalists.map(async candidate => {
            const similarity = await calculateImageScore(product.imageUrl as string, candidate.raw.product_main_image_url);
            // 0.5 is what two unrelated pictures score, so only count what is above it.
            candidate.rank += 0.4 * Math.max(0, similarity - 0.5);
        }));
        finalists.sort((a, b) => b.rank - a.rank);
    }

    return toProduct(finalists[0].raw, product.price);
};
