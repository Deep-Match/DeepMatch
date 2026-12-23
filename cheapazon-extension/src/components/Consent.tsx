import type { ReactNode } from 'react';
import { giveConsent } from '../utils/consent';

const PRIVACY_URL = 'https://deep-match.github.io/DeepMatch/privacy.html';

const Point = ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-gray-600">{children}</p>
    </div>
);

/** Shown before the first use. Chrome Web Store policy asks for this inside the extension, not only in the listing. */
const Consent = ({ onAgree }: { onAgree: () => void }) => (
    <div>
        <h2 className="text-base font-semibold text-gray-900">Before you start</h2>
        <p className="mt-1 text-xs leading-relaxed text-gray-600">
            Deep Match looks for a similar item that costs less when you open a product page on Amazon.
        </p>
        <div className="mt-3 space-y-3">
            <Point title="What is sent">
                On Amazon product pages only: the product&apos;s title, price, ID and image address. They go to our server
                automatically each time you open a product. Your name, account, orders and other pages are never sent.
            </Point>
            <Point title="Who receives it">
                Our server keeps these product details to answer faster, without anything about you. Search words from the
                title go to our partner marketplace.{' '}
                <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: '#284677' }}>
                    Partner name and privacy policy
                </a>
            </Point>
            <Point title="How we earn">
                Links to the items we find are affiliate links. We may earn a commission if you buy through them, at no extra
                cost to you.
            </Point>
        </div>
        <button
            onClick={() => giveConsent().then(onAgree)}
            className="mt-4 w-full rounded-lg py-2.5 text-sm font-semibold text-white hover:opacity-90"
            style={{ backgroundColor: '#284677' }}
        >
            Agree and turn on
        </button>
        <p className="mt-2 text-center text-xs text-gray-500">Until you agree, Deep Match does nothing.</p>
    </div>
);

export default Consent;
