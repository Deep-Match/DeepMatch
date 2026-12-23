export type Currency = 'USD' | 'CAD';

/** True for amazon.com and amazon.ca only, not amazon.com.au or amazon.com.mx. */
export const isSupportedSite = (hostname: string): boolean => /(^|\.)amazon\.(com|ca)$/.test(hostname);

export const getCurrencyFromDomain = (hostname: string): Currency => (hostname.endsWith('amazon.ca') ? 'CAD' : 'USD');
