/** Reasons to show nothing, or to drop a candidate that looks right by its words but is not what the shopper wants. */
import type { ParsedTitle } from './matching';
import { largest, plainTitle, readPack, readPieces, readSpecs, words } from './titleText';

type Amazon = Pick<ParsedTitle, 'title' | 'normalized' | 'nouns'>;

// ---------------------------------------------------------------------------------------------------------------
// Products that never get a result

/** Eaten, taken or put on the body, or used up in the house: a stand-in from an unknown seller is not "the same for less". */
const CONSUMABLE = /\b\d+ ?(mg|mcg|iu)\b|\b(vitamins?|multivitamins?|supplements?|softgels?|probiotics?|collagen|creatine|whey|protein (bars?|powder|shakes?)|gummy|gummies|melatonin|ibuprofen|acetaminophen|aspirin|(whole bean|ground|instant|roast) coffee|coffee (beans?|pods?)|tea bags|snacks|candy bars?|chocolates|cookies|cereal|baby (food|formula)|infant formula|(dog|cat|pet) (food|treats?)|cat litter|detergent|fabric softener|dishwasher (pods|tablets)|toilet paper|paper towels?|facial tissues?|diapers?|(baby|cleaning|disinfecting|wet) wipes|shampoo|(?<!air )conditioner|toothpaste|deodorant|sunscreen|moisturizer|face serum|lotion|perfume|cologne|lipsticks?|lip gloss|mascara|hair dye)\b/;
/** A box, bowl or machine for one of those is an ordinary product. */
const FOR_CONSUMABLES = /\b(containers?|storage|organizers?|dispensers?|dispensing|holders?|feeders?|bowls?|box|boxes|jars?|canisters?|bins?|pails?|bags|backpack|pouch|(diaper|lunch|travel) bag|(empty|travel|pump|spray) bottles?|atomizer|applicators?|infuser|machines?|makers?|grinders?|mixers?|scoops?|scooper|mats?|molds?|cutters?|clips?|racks?|stands?|covers?|warmers?|reusable|refillable|filters?|brush(es)?|toys?|squeezers?|mills?|scales?|cameras?|launcher|caddy|cart|wagon|crusher|trays?)\b/;
/** "Mario Kart - Nintendo Switch", "Inception [Blu-ray]", gift cards. */
const MEDIA = /[-–|(] ?(nintendo switch( 2)?|playstation [45]|ps[45]|xbox (one|series)[\w |/]*)\)?\s*$|\[(blu-?ray|dvd|4k uhd|vinyl)[^\]]*\]|\be?gift ?cards?\b(?!.*\b(holders?|box|boxes|envelopes?)\b)/i;

export const neverShown = (title: string): boolean => {
    const plain = plainTitle(title);
    return MEDIA.test(title) || (CONSUMABLE.test(plain) && !FOR_CONSUMABLES.test(plain));
};

/** Books have an ISBN where other products have an ASIN that starts with B. Cheap copies of books are often pirated. */
export const isBook = (asin: string): boolean => /^\d{9}[\dX]$/.test(asin);

// ---------------------------------------------------------------------------------------------------------------
// Accessories that fit one device

/** Words for the same kind of accessory. */
const FITTED_KINDS = [
    ['case', 'cases', 'cover', 'covers', 'shell', 'sleeve', 'skin'], ['protector', 'protectors', 'glass', 'film'], ['band', 'bands', 'strap', 'straps', 'bracelet'],
    ['battery', 'batteries'], ['filter', 'filters'], ['cartridge', 'cartridges', 'ink', 'toner'], ['head', 'heads'], ['mat', 'mats', 'liner', 'liners'], ['cap', 'caps'],
];
const CARS = new Set([
    'tesla', 'toyota', 'honda', 'ford', 'chevrolet', 'chevy', 'gmc', 'jeep', 'dodge', 'cadillac', 'nissan', 'infiniti', 'mazda', 'subaru', 'mitsubishi', 'suzuki', 'lexus', 'acura',
    'hyundai', 'kia', 'bmw', 'audi', 'benz', 'mercedes', 'volkswagen', 'vw', 'volvo', 'porsche', 'fiat', 'peugeot', 'renault', 'citroen', 'opel', 'skoda', 'byd', 'haval', 'lada',
]);
const DEVICES = new Set([
    ...CARS, 'iphone', 'ipad', 'macbook', 'airpods', 'applewatch', 'samsung', 'pixel', 'motorola', 'moto', 'oneplus', 'xiaomi', 'redmi', 'huawei', 'kindle', 'surface', 'thinkpad', 'chromebook',
    'fitbit', 'garmin', 'nintendo', 'ps4', 'ps5', 'xbox', 'gopro', 'dji', 'canon', 'nikon', 'sony', 'fujifilm', 'hp', 'epson', 'brother', 'lexmark',
    'dyson', 'shark', 'bissell', 'hoover', 'eureka', 'irobot', 'roomba', 'roborock', 'ecovacs', 'eufy', 'dreame', 'tineco', 'levoit', 'honeywell', 'winix', 'coway', 'blueair',
    'keurig', 'nespresso', 'ninja', 'instantpot', 'kitchenaid', 'brita', 'whirlpool', 'frigidaire', 'lg', 'philips', 'sonicare', 'oralb', 'waterpik', 'dewalt', 'makita', 'milwaukee', 'ryobi', 'bosch',
]);
/** Model names without a digit of their own. */
const MODEL_WORD = /^(xr|xs|se|model[3ysx])$/;
/** Numbers in the name of a device that say something else: "65w", "20v". */
const NOT_A_MODEL = /^\d+(\.\d+)?(mah|w|v|wh|ah|ft|gb|tb|k|hz|ml|l|oz|lb|pcs|pack|in1)$/;

/** Also "for iPhone 15", but not a case, band or filter. Counts when it comes before the word for the accessory. */
const OTHER_PRODUCT = /\b(car (mount|holder)|phone (holder|mount|stand)|charger|charging (station|dock|cable|pad|stand)|power bank|cable|tripod|earbuds|earphones|headphones|speaker)\b/;

/** Lower-case words with every device written one way, and "11-13" as 11 12 13. */
const deviceWords = (text: string): string[] =>
    text
        .toLowerCase()
        .replace(/\b(\d{1,4})\s?[-~]\s?(\d{1,4})\b/g, (range, a, b) => {
            const [from, to] = [Number(a), Number(b)];
            return to > from && to - from <= 15 ? Array.from({ length: to - from + 1 }, (_, i) => from + i).join(' ') : range;
        })
        .replace(/\b\d+[\s-]?(pack|pcs|pieces?|count|in[\s-]?1)\b/g, ' ')
        // "iPhone15ProMax", "F-150"
        .replace(/\b(iphone|ipad|watch)(\d)/g, '$1 $2')
        .replace(/(\d)(pro|plus|max|mini|ultra|fe)/g, '$1 $2')
        .replace(/\b([b-z])-(\d{2,4})\b/g, '$1$2')
        .replace(/[^a-z0-9.]+/g, ' ')
        .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
        .replace(/\bapple watch(es)?\b|\biwatch\b/g, 'applewatch')
        .replace(/\bgalaxy\b/g, 'samsung')
        .replace(/\bmodel ([3ysx])\b/g, 'model$1')
        .replace(/\b(?:ps|playstation) ([45])\b/g, 'ps$1')
        .replace(/\boral b\b/g, 'oralb')
        .replace(/\binstant pot\b/g, 'instantpot')
        .replace(/\b(\d+) xl\b/g, '$1xl')
        .replace(/\b(fold|flip) (\d)\b/g, '$1$2')
        .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, '$1')
        .split(' ')
        .filter(Boolean);

/** The device an accessory is made for, from "Case for iPhone 15 Pro" or "MacBook Air Case". Null for anything else. */
function madeFor(title: string): { device: string; models: string[]; years: string[]; kind: string[] } | null {
    const kindIn = (text: string) => FITTED_KINDS.find(kind => deviceWords(text).some(w => kind.includes(w)));
    const parts: { text: string; kind?: string[] }[] = [];
    for (const match of title.matchAll(/\b(?:for|fits?|compatible with|replaces)\b([^,;|–]*)/gi)) parts.push({ text: match[1], kind: kindIn(title.slice(0, match.index)) });
    const opening = title.split(/[,;|–]/)[0];
    if (DEVICES.has(deviceWords(opening)[0])) parts.unshift({ text: opening, kind: kindIn(opening) });

    for (const { text, kind } of parts) {
        const list = deviceWords(text);
        const at = list.findIndex(w => DEVICES.has(w));
        if (at < 0 || !kind) continue;
        const isYear = (w: string) => /^(19|20)\d\d$/.test(w);
        const models = list.filter(w => MODEL_WORD.test(w) || (/\d/.test(w) && !isYear(w) && !NOT_A_MODEL.test(w)));
        // "Honda Civic": the word after a car maker is the model.
        const next = list[at + 1];
        if (CARS.has(list[at]) && next && /^[a-z]{3,}$/.test(next) && !models.length) models.push(next);
        return { device: list[at], models, years: list.filter(isYear), kind };
    }
    return null;
}

/** Why an accessory for one device does not fit the device of the Amazon item, or null when it does. */
function wrongFit(amazonTitle: string, aliTitle: string): string | null {
    const theirs = new Set(deviceWords(aliTitle));
    const ours = new Set(deviceWords(amazonTitle));
    const fit = madeFor(amazonTitle);
    if (fit) {
        if (!theirs.has(fit.device)) return `not for ${fit.device}`;
        if (fit.models.length && !fit.models.some(m => theirs.has(m))) return `for another ${fit.device}`;
        const years = [...theirs].filter(w => /^20\d\d$/.test(w));
        if (fit.years.length && years.length && !fit.years.some(y => theirs.has(y))) return 'for another year';
        const plain = plainTitle(aliTitle);
        const kindAt = plain.search(new RegExp(`\\b(${fit.kind.join('|')})\\b`));
        const otherAt = plain.search(OTHER_PRODUCT);
        if (kindAt < 0 || (otherAt >= 0 && otherAt < kindAt)) return 'another kind of accessory';
    }
    const cars = [...theirs].filter(w => CARS.has(w));
    if (cars.length && !cars.some(c => ours.has(c))) return 'made for one car';
    const apple = (list: Set<string>) => ['iphone', 'ipad', 'airpods', 'applewatch', 'macbook', 'magsafe'].some(w => list.has(w));
    if (apple(ours) !== ours.has('samsung') && apple(theirs) !== theirs.has('samsung') && apple(ours) !== apple(theirs)) return 'for another make of phone';
    return null;
}

/** An accessory for one device. Sellers open the titles of those with "For iPhone ...". */
export const isFitted = (title: string): boolean => madeFor(title) !== null;

// ---------------------------------------------------------------------------------------------------------------
// Everything else

/** Second-hand goods. Shown only when the Amazon item is second-hand too. */
const NOT_NEW = /\b(refurbished|refurb|renewed|reconditioned|second ?hand|pre ?owned|open box|for parts|9\d new)\b|^used (?!for|in|on|as|to|with|by)/;
/** Personal products that must not turn up for an ordinary one. */
const INTIMATE = /\b(groin|pubic|bikini|genitals?|intimate|private (parts?|areas?)|sex|sexy|erotic)\b/;
/** Spare parts, also when the word comes after "compatible with". */
const SPARE_PARTS = /\b(spare|replacement|cleaner|vacuum|machine|repair) parts?\b/;

/** Sold for 220 V outlets only. Homes in the US and Canada have 110 to 120 V. */
const NEEDS_220V = /\b(ac ?)?2[234]0 ?v\b|\b(eu|uk|au|european) (plug|standard|version)\b/;
const WORKS_ON_110V = /\b(ac ?)?1[0-2]\d ?v\b|\b(ac ?)?([89]\d|1[0-2]\d) (to )?2[0-4]\d ?v\b|\bus( \w+){0,2} (plug|standard|version)\b/;
/** A normal outlet there gives at most about 1,800 W, so a stronger one of these is a 220 V model. */
const MAX_WATTS = 1900;
const PLUGGED_IN = new Set(['kettle', 'heater', 'hair dryer', 'hair dryer brush', 'air fryer', 'steam iron', 'garment steamer', 'steam cleaner', 'espresso machine', 'vacuum', 'blender', 'pressure washer']);

/** What the Amazon item promises, and what the title of a match has to say about it. */
const MUST_HAVE: [string, RegExp, RegExp][] = [
    ['two screens', /\b(dual|double|twin|two|2) (monitors?|screens?|displays?|arms?)\b/, /\b(dual|double|twin|two|triple|three)\b|\b[23] (monitors?|screens?|displays?|arms?)\b/],
    ['rear camera', /\bfront (and |& |\+ )?(rear|back|inside|cabin)\b|\b(dual|triple|two|three|[23]) (channel|lens|dash)\b/, /\b(rear|back|dual|double|triple|two|three|360)\b|\b[234] ?(ch|channels?|lens|cam\w*)\b/],
    ['a camera', /\bwith (a |built in |hd )?(camera|cam)\b/, /\b(camera|cam|video)\b/],
    ['two baskets', /\b(dual|double|two|2) (baskets?|zones?|drawers?)\b/, /\b(dual|double|twin|two|2)\b/],
    ['5 GHz', /\b(extender|repeater|booster|router|mesh|adapter)\b.*\b(dual band|5 ?ghz)\b|\b(dual band|5 ?ghz)\b.*\b(extender|repeater|booster|router|mesh|adapter)\b/, /\b(dual band|tri band|5(\.8)? ?g(hz)?|wifi ?[567]|(ac|ax) ?\d{3,4}|\d{4} ?mbps)\b/],
    ['beard or hair clipper', /^(?!.*\b(dogs?|cats?|pets?)\b).*\b(beard (trimmer|shaver|grooming|kit)|hair clippers?)\b/, /\b(beard|barber|hair ?cut\w*|(hair|cordless|electric|professional) clippers?)\b/],
];

/** The small version of a product is no match for the full-size one. Full size is a word or a stated size. */
const SMALL_VERSIONS: { nouns: string[]; full: RegExp; from?: [unit: string, size: number]; small: RegExp }[] = [
    { nouns: ['humidifier', 'diffuser', 'air purifier', 'dehumidifier'], full: /\b(large|tower|whole house)\b/, from: ['ml', 1500], small: /\b(mini|usb|desktop|portable|car)\b/ },
    { nouns: ['fan', 'heater'], full: /\b(large|tower|pedestal|standing|ceiling|box fan)\b/, small: /\b(mini|usb|desktop|desk|handheld|neck|clip|car)\b/ },
    { nouns: ['vacuum'], full: /\b(stick|upright|hardwood|(hard ?)?floors?|carpets?)\b/, small: /\b(mini|car|handheld|hand held|desktop)\b/ },
    { nouns: ['tripod'], full: /\b(tall|floor)\b/, from: ['inch', 40], small: /\b(mini|desktop|tabletop|octopus)\b/ },
    { nouns: ['yoga mat'], full: /\bthick\b/, small: /\b(travel|thin|fold(able|ing))\b/ },
    { nouns: ['blender'], full: /\b(countertop|full size)\b/, from: ['ml', 1000], small: /\b(mini|portable|personal|usb)\b/ },
];

/** Products that are sold by capacity, so half of it is another product. */
const SOLD_BY: Record<string, string> = { 'ssd': 'gb', 'flash drive': 'gb', 'memory card': 'gb', 'power bank': 'mah' };

/** Why the candidate is out, or null. `ali` is its normalized title, in the same units as `amazon.normalized`. */
export function ruledOut(amazon: Amazon, ali: string, aliTitle: string): string | null {
    const [amazonPlain, aliPlain] = [amazon.title, aliTitle].map(plainTitle);
    const isA = (nouns: Iterable<string>) => [...nouns].some(n => amazon.nouns.includes(n));

    if (NOT_NEW.test(aliPlain) && !NOT_NEW.test(amazonPlain)) return 'not new';
    if (INTIMATE.test(aliPlain) && !INTIMATE.test(amazonPlain)) return 'personal product';
    if (SPARE_PARTS.test(aliPlain) && !/\b(parts?|replacement)\b/.test(amazonPlain)) return 'spare part';
    if (NEEDS_220V.test(aliPlain) && !WORKS_ON_110V.test(aliPlain) && !NEEDS_220V.test(amazonPlain)) return 'needs 220 V';
    if (isA(PLUGGED_IN) && (readSpecs(ali).get('w') ?? []).some(w => w >= MAX_WATTS)) return 'needs 220 V';

    const misfit = wrongFit(amazon.title, aliTitle);
    if (misfit) return misfit;
    const missing = MUST_HAVE.find(([, wanted, offered]) => wanted.test(amazon.normalized) && !offered.test(ali));
    if (missing) return `without ${missing[0]}`;

    for (const { nouns, full, from, small } of SMALL_VERSIONS) {
        const isFull = (text: string) => full.test(text) || (from !== undefined && (readSpecs(text).get(from[0]) ?? []).some(v => v >= from[1]));
        if (isA(nouns) && isFull(amazon.normalized) && !small.test(amazon.normalized) && small.test(ali) && !isFull(ali)) return 'small version';
    }
    if (isA(['binoculars', 'telescope'])) {
        const zoom = (text: string) => text.match(/\b(\d{1,2}) ?x ?(\d{2,3})\b/)?.slice(1).map(Number);
        const [want, have] = [zoom(amazon.normalized), zoom(ali)];
        if (want && have && want.some((v, i) => Math.abs(v - have[i]) > 0.3 * Math.max(v, have[i]))) return 'different magnification';
    }
    if (isA(['tent'])) {
        const people = (text: string) => largest(text, /\b(\d{1,2}) ?(?:persons?|people|man)\b/g);
        if (people(aliPlain) > 0 && people(aliPlain) < people(amazonPlain) * 0.75) return 'smaller tent';
    }
    if (isA(['watch band'])) {
        const widths = (text: string) => words(text).filter(w => /^\d\dmm$/.test(w));
        if (widths(aliPlain).length && widths(amazonPlain).length && !widths(amazonPlain).some(w => widths(aliPlain).includes(w))) return 'different width';
    }

    // The price of one is not comparable to the price of a pack, so a pack needs a match that says how many it has.
    const pieces = readPieces(aliPlain);
    if (pieces < readPack(amazonPlain) * 0.75) return 'not a pack of as many';
    if (pieces > 0 && pieces < readPieces(amazonPlain) * 0.6) return 'fewer pieces';

    for (const noun of amazon.nouns) {
        const wanted = readSpecs(amazon.normalized).get(SOLD_BY[noun]);
        const offered = readSpecs(ali).get(SOLD_BY[noun]);
        // "128GB 64GB 32GB" is one listing with several sizes, priced from its smallest.
        if (wanted && offered && Math.min(...offered) < Math.max(...wanted) * 0.75) return 'smaller capacity';
    }
    return null;
}
