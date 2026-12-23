/** Raise this when the extension starts sending or sharing something new, so people are asked again. */
const CONSENT_VERSION = 1;
export const CONSENT_KEY = 'consentVersion';

/** Nothing is read from a page or sent anywhere until the person has agreed. */
export const hasConsent = async (): Promise<boolean> =>
    Number((await chrome.storage.local.get([CONSENT_KEY]))[CONSENT_KEY]) >= CONSENT_VERSION;

export const giveConsent = (): Promise<void> => chrome.storage.local.set({ [CONSENT_KEY]: CONSENT_VERSION });
