import { type Currency, getCurrencyFromDomain } from './currency';

export interface ProductDetails {
    asin: string;
    title: string;
    /** 0 when the page shows no price we can trust. */
    price: number;
    currency: Currency;
    imageUrl: string;
}

/** The backend parses the title, and it needs the commas, decimals and inch marks to do that. */
export const cleanTitle = (title: string): string => title.replace(/\s+/g, ' ').trim();

export const getAsin = (pathname: string): string =>
    pathname.match(/(?:\/dp\/|\/gp\/aw\/d\/|\/product\/)([A-Z0-9]{10})(?=[/?]|$)/)?.[1] ?? '';

/** Boxes that hold the price of the product itself, most specific first. */
const PRICE_BOXES = [
    '#corePriceDisplay_desktop_feature_div',
    '#corePrice_feature_div',
    '#corePrice_desktop',
    '#apex_desktop',
    '#corePriceDisplay_mobile_feature_div',
    '#price_inside_buybox',
    '#newBuyBoxPrice',
    '#priceblock_dealprice',
    '#priceblock_ourprice',
    '#centerCol',
    '#desktop_buybox',
    '#buybox',
];

/** Other products, unit prices and crossed-out list prices. */
const NOT_THE_PRICE = '.a-text-price, .pricePerUnit, .a-carousel, [id*="sponsored" i], [id*="sims" i], [id*="similar" i], [class*="sponsored" i], [id*="used" i]';

/** An amount in English ("1,299.99") or French ("1 299,99", on Amazon.ca) notation. */
const AMOUNT = /\d{1,3}(?:[,.\s]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?!\d)/;

const toNumber = (amount: string): number => {
    // One or two digits after the last separator are cents. Every other separator groups thousands.
    const cents = amount.match(/[.,](\d{1,2})$/)?.[1] ?? '';
    const whole = cents ? amount.slice(0, -cents.length - 1) : amount;
    return Number(`${whole.replace(/\D/g, '')}.${cents || 0}`);
};

/** Reads "$1,299.99" and "1 299,99 $". Null when the amount is in a currency we do not compare. */
export const parsePrice = (text: string, siteCurrency: Currency): { price: number; currency: Currency } | null => {
    const amount = text.match(AMOUNT);
    if (!amount) return null;
    const price = toNumber(amount[0]);
    if (!(price > 0)) return null;

    // Shoppers can switch the display currency, for example to "KRW 45,000" or "CA$ 20.00".
    const unit = text.replace(/[\d.,\s\u00a0]/g, '').toUpperCase();
    if (/CAD|CA\$|C\$|\$CA/.test(unit)) return { price, currency: 'CAD' };
    if (/USD|US\$|\$US/.test(unit)) return { price, currency: 'USD' };
    if (unit === '' || /^-?\$/.test(unit)) return { price, currency: siteCurrency };
    return null;
};

/** The hidden text is sometimes blank, in which case the visible digits are put together instead. */
const priceText = (element: Element): string => {
    const hidden = element.querySelector('.a-offscreen')?.textContent?.trim();
    if (hidden && /\d/.test(hidden)) return hidden;

    const whole = element.querySelector('.a-price-whole')?.textContent?.replace(/\D/g, '');
    if (whole) {
        const symbol = element.querySelector('.a-price-symbol')?.textContent?.trim() ?? '';
        const fraction = element.querySelector('.a-price-fraction')?.textContent?.replace(/\D/g, '') || '00';
        return `${symbol}${whole}.${fraction}`;
    }
    return element.children.length === 0 ? element.textContent?.trim() ?? '' : '';
};

export const readPrice = (doc: Document, siteCurrency: Currency): { price: number; currency: Currency } | null => {
    for (const selector of PRICE_BOXES) {
        const box = doc.querySelector(selector);
        if (!box) continue;
        const prices = [...box.querySelectorAll('.a-price')];
        for (const element of prices.length ? prices : [box]) {
            if (element.closest(NOT_THE_PRICE)) continue;
            const text = priceText(element);
            if (!/\d/.test(text)) continue;
            // The first price in the box is the product's. If its currency is not supported, stop here.
            return parsePrice(text, siteCurrency);
        }
    }
    return null;
};

export const getProductDetails = (doc: Document = document, location: Pick<Location, 'hostname' | 'pathname'> = window.location): ProductDetails | null => {
    const asin = getAsin(location.pathname);
    if (!asin) return null;

    const siteCurrency = getCurrencyFromDomain(location.hostname);
    const price = readPrice(doc, siteCurrency);
    const image = doc.querySelector<HTMLImageElement>('#landingImage, #imgBlkFront, #main-image');
    const imageUrl = [image?.dataset.oldHires, image?.src].find(url => url?.startsWith('https://')) ?? '';

    return {
        asin,
        title: cleanTitle(doc.getElementById('productTitle')?.textContent ?? doc.getElementById('title')?.textContent ?? ''),
        price: price?.price ?? 0,
        currency: price?.currency ?? siteCurrency,
        imageUrl,
    };
};
