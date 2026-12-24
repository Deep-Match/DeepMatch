import { describe, it, expect } from 'vitest';
import { cleanTitle, getAsin, parsePrice } from './scraper';
import { isSupportedSite } from './currency';

describe('cleanTitle', () => {
    it('keeps what the backend needs to read sizes', () => {
        expect(cleanTitle('  ARZOPA Monitor,  15.6\'\' 1080P\n (USB-C) ')).toBe('ARZOPA Monitor, 15.6\'\' 1080P (USB-C)');
    });
    it('does not cut "New" out of words', () => {
        expect(cleanTitle('Newborn Baby Swaddle')).toBe('Newborn Baby Swaddle');
    });
});

describe('getAsin', () => {
    it('reads the product addresses Amazon uses', () => {
        expect(getAsin('/Some-Name/dp/B0ABCDEFGH/ref=sr_1_1')).toBe('B0ABCDEFGH');
        expect(getAsin('/gp/product/B0ABCDEFGH')).toBe('B0ABCDEFGH');
        expect(getAsin('/gp/aw/d/B0ABCDEFGH')).toBe('B0ABCDEFGH');
        expect(getAsin('/s')).toBe('');
    });
});

describe('parsePrice', () => {
    it('reads amounts and uses the site currency for a plain dollar sign', () => {
        expect(parsePrice('$1,299.99', 'USD')).toEqual({ price: 1299.99, currency: 'USD' });
        expect(parsePrice('$20.00', 'CAD')).toEqual({ price: 20, currency: 'CAD' });
    });
    it('follows the display currency and refuses the ones we do not compare', () => {
        expect(parsePrice('CAD 20.00', 'USD')).toEqual({ price: 20, currency: 'CAD' });
        expect(parsePrice('KRW 45,000', 'USD')).toBeNull();
        expect(parsePrice('€20.00', 'USD')).toBeNull();
    });
    it('reads the French notation of Amazon.ca, where a comma stands before the cents', () => {
        expect(parsePrice('49,99 $', 'CAD')).toEqual({ price: 49.99, currency: 'CAD' });
        expect(parsePrice('49,99\u00a0$', 'CAD')).toEqual({ price: 49.99, currency: 'CAD' });
        expect(parsePrice('1\u00a0299,99\u00a0$', 'CAD')).toEqual({ price: 1299.99, currency: 'CAD' });
        expect(parsePrice('1\u202f299 $', 'CAD')).toEqual({ price: 1299, currency: 'CAD' });
        expect(parsePrice('49,99 $ US', 'CAD')).toEqual({ price: 49.99, currency: 'USD' });
    });
    it('keeps thousands and cents apart in the English notation', () => {
        expect(parsePrice('$1,299', 'USD')).toEqual({ price: 1299, currency: 'USD' });
        expect(parsePrice('$12,345.60', 'USD')).toEqual({ price: 12345.6, currency: 'USD' });
        expect(parsePrice('$0.99', 'USD')).toEqual({ price: 0.99, currency: 'USD' });
        expect(parsePrice('$49 99', 'USD')).toEqual({ price: 49, currency: 'USD' });
    });
    it('returns nothing for text without an amount', () => {
        expect(parsePrice(' ', 'USD')).toBeNull();
        expect(parsePrice('Currently unavailable', 'USD')).toBeNull();
    });
});

describe('isSupportedSite', () => {
    it('does not take amazon.com.au for amazon.com', () => {
        expect(isSupportedSite('www.amazon.com')).toBe(true);
        expect(isSupportedSite('www.amazon.ca')).toBe(true);
        expect(isSupportedSite('www.amazon.com.au')).toBe(false);
    });
});
