/**
 * Rule-based product matching. No LLM or paid API is involved.
 *
 * 1. parseTitle()      Amazon title  -> product noun, search query, descriptive tokens
 * 2. scoreCandidate()  AliExpress title -> 0..1, or a rejection reason
 */

/** Words that mean the same product. The first entry is the canonical name. */
const PRODUCT_NOUNS: string[][] = [
    ['keyboard'], ['mouse', 'mice'], ['mouse pad', 'mousepad', 'desk mat', 'desk pad'],
    ['monitor', 'display screen'], ['projector'], ['projector screen', 'projection screen'],
    ['earbuds', 'earphones', 'earphone', 'headphones', 'headphone', 'headset', 'earbud', 'earpods'],
    ['speaker', 'speakers', 'soundbar', 'sound bar'], ['microphone', 'mic'], ['webcam', 'web camera'],
    ['dash cam', 'dash camera', 'dashcam', 'car dvr', 'driving recorder', 'dvr'],
    ['doorbell'], ['baby monitor'], ['camera', 'cam', 'camcorder'],
    ['smart watch', 'smartwatch', 'fitness tracker', 'smart bracelet', 'watch'], ['smart ring'],
    ['robot vacuum', 'robotic vacuum', 'vacuum robot', 'robot cleaner', 'sweeping robot'],
    ['vacuum', 'vacuum cleaner'], ['steam cleaner', 'steam mop'], ['spin scrubber', 'cleaning brush', 'scrubber', 'electric brush'], ['mop'],
    ['tire inflator', 'air compressor', 'tire pump', 'air pump', 'inflator', 'inflatable pump', 'tyre inflator'],
    ['jump starter'], ['car charger'], ['power bank', 'powerbank', 'portable charger'],
    ['charging station', 'wireless charger', 'charger'], ['power strip', 'surge protector'], ['cable', 'cord'],
    ['usb hub', 'usb c hub', 'hub', 'docking station', 'dock'], ['adapter', 'converter', 'dongle'],
    ['phone holder', 'phone mount', 'car mount', 'phone stand', 'car holder', 'car phone', 'mobile holder'],
    ['laptop stand', 'notebook stand', 'computer stand', 'laptop holder', 'notebook holder', 'laptop riser'],
    ['monitor arm', 'monitor mount', 'monitor stand'], ['tablet stand', 'tablet holder'],
    ['router'], ['ssd', 'solid state drive'], ['flash drive', 'usb drive', 'usb stick', 'thumb drive'], ['memory card', 'sd card'],
    ['tablet'], ['e reader', 'ereader'], ['drone', 'quadcopter'], ['gimbal'], ['tripod', 'selfie stick'], ['ring light'],
    ['strip lights', 'strip light', 'led strip', 'light strip', 'tape light'], ['string lights', 'fairy lights', 'string light'],
    ['desk lamp', 'table lamp', 'reading lamp', 'lamp', 'desk light', 'night light', 'reading light', 'floor lamp'],
    ['lantern', 'tent light', 'camping light', 'camping lamp'], ['flashlight', 'torch'], ['headlamp', 'head lamp'], ['light bulb', 'bulb'], ['solar lights', 'solar light'],
    ['massage gun', 'fascia gun', 'muscle massager', 'massager', 'percussion massager'],
    ['toothbrush'], ['water flosser', 'oral irrigator', 'dental flosser'],
    ['hair dryer brush', 'hot air brush', 'blow dryer brush', 'hot air comb', 'hair styler', 'hot comb', 'air styler'], ['hair dryer', 'blow dryer', 'hairdryer'],
    ['hair straightener', 'flat iron'], ['curling iron', 'hair curler', 'curling wand'], ['hair clipper', 'hair clippers', 'hair trimmer', 'trimmer', 'clippers'], ['shaver', 'electric razor', 'razor'],
    ['nail lamp', 'nail dryer'], ['nail drill'], ['makeup mirror', 'vanity mirror', 'mirror'], ['makeup brush', 'makeup brushes'],
    ['coffee grinder', 'bean grinder', 'grinder', 'coffee mill'], ['milk frother', 'frother'], ['espresso machine', 'coffee machine', 'coffee maker'], ['kettle'],
    ['air fryer'], ['blender', 'juicer'], ['food scale', 'kitchen scale', 'scale'], ['meat thermometer', 'food thermometer', 'thermometer'],
    ['vacuum sealer', 'food sealer'], ['knife sharpener', 'sharpener'], ['knife set', 'knives', 'knife'], ['cutting board', 'chopping board'], ['garlic press', 'garlic crusher', 'garlic mincer'], ['vegetable chopper', 'chopper', 'mandoline', 'vegetable cutter'],
    ['water bottle', 'tumbler', 'thermos'], ['lunch box', 'bento box'], ['ice maker'], ['soap dispenser'], ['trash can', 'garbage can'], ['shower head', 'showerhead'], ['faucet'],
    ['humidifier'], ['diffuser'], ['air purifier'], ['heater'], ['fan'], ['dehumidifier'],
    ['resistance bands', 'resistance band', 'exercise bands', 'resistance tubes', 'pull rope'], ['yoga mat', 'exercise mat'], ['dumbbell', 'dumbbells'], ['jump rope', 'skipping rope'], ['ab roller', 'ab wheel'], ['foam roller'], ['massage chair'],
    ['backpack'], ['crossbody bag', 'shoulder bag', 'handbag', 'sling bag', 'chest bag'], ['wallet'], ['luggage', 'suitcase'], ['packing cubes'], ['umbrella'], ['sunglasses'],
    ['sleeping bag'], ['tent'], ['camping chair', 'folding chair'], ['hammock'], ['cooler'],
    ['standing desk', 'desk converter', 'desk riser'], ['office chair', 'gaming chair', 'chair'], ['seat cushion', 'cushion'], ['pillow'], ['blanket'], ['curtains', 'curtain'], ['bed sheets', 'sheet set'], ['rug', 'carpet'], ['shoe rack'], ['storage bins', 'storage box', 'organizer'],
    ['swaddle', 'sleep sack', 'sleeping sack'], ['stroller'], ['baby carrier'],
    ['cat litter box', 'litter box'], ['pet feeder', 'cat feeder', 'dog feeder', 'automatic feeder'], ['water fountain', 'pet fountain', 'cat fountain'], ['dog bed', 'cat bed', 'pet bed'], ['dog harness', 'harness'], ['cat tree', 'cat tower'],
    ['drill', 'screwdriver'], ['impact wrench'], ['multimeter'], ['laser level'], ['soldering iron'], ['garden hose', 'water hose', 'hose'], ['pressure washer', 'water gun'], ['chainsaw'], ['tool set', 'tool kit'],
    ['game controller', 'controller', 'gamepad', 'joystick'], ['3d printer'], ['3d pen'], ['label maker', 'label printer', 'printer'], ['walkie talkie', 'walkie talkies'], ['smart plug'], ['smart lock', 'door lock'], ['alarm clock', 'clock'], ['karaoke machine'], ['telescope'], ['binoculars'], ['magnifying glass', 'magnifier'],
    ['obd2 scanner', 'code reader', 'obd2'], ['car seat cover', 'seat covers'], ['trunk organizer'], ['ear cleaner', 'otoscope', 'ear wax removal'], ['blood pressure monitor'], ['heating pad'], ['posture corrector'], ['knee brace', 'knee sleeve'], ['phone case'], ['screen protector', 'tempered glass'], ['watch band', 'watch strap'],
];

/** A product with one of these in its name is an accessory, unless the Amazon item is one too. */
const ACCESSORY_WORDS = new Set([
    'case', 'cover', 'covers', 'sleeve', 'skin', 'sticker', 'stickers', 'decal', 'protector', 'film', 'strap', 'straps',
    'keycap', 'keycaps', 'switches', 'replacement', 'replace', 'replaceable', 'spare', 'parts', 'part', 'refill', 'refills', 'accessories', 'accessory',
    'pcb', 'keychain', 'toy', 'toys', 'diy', 'pouch', 'puller', 'housing', 'shell', 'repair',
]);

/** These only make an accessory when they directly follow the product noun ("monitor stand"). */
const TRAILING_ACCESSORY = new Set([
    'stand', 'holder', 'mount', 'bracket', 'arm', 'battery', 'batteries', 'band', 'bands', 'filter', 'filters', 'bag', 'box', 'pad', 'pads',
    'cable', 'cord', 'charger', 'adapter', 'head', 'heads', 'brush', 'screen', 'glass', 'lens', 'switch', 'switches', 'kit', 'hose', 'nozzle',
    'base', 'motor', 'pump', 'stylus', 'light', 'lights', 'board', 'plate', 'tips', 'eartips', 'hook', 'cap', 'caps', 'mat', 'wheel', 'remote', 'connector', 'splitter', 'shelf',
]);

/** People buy these for the name, so another brand is not "the same thing for less". */
const NAME_BRANDS = new Set([
    'apple', 'samsung', 'sony', 'bose', 'google', 'microsoft', 'nintendo', 'playstation', 'xbox', 'beats', 'jbl', 'sennheiser', 'marshall', 'sonos',
    'lego', 'dyson', 'nike', 'adidas', 'garmin', 'fitbit', 'gopro', 'dji', 'canon', 'nikon', 'fujifilm', 'kindle', 'logitech', 'razer', 'steelseries', 'corsair',
    'nespresso', 'keurig', 'kitchenaid', 'philips', 'braun', 'dewalt', 'makita', 'milwaukee', 'bosch', 'stanley', 'yeti', 'owala', 'crocs', 'shark', 'irobot', 'roomba',
    'lenovo', 'dell', 'hp', 'asus', 'acer', 'lg', 'intel', 'amd', 'nvidia', 'sandisk', 'seagate', 'crucial', 'kingston', 'anker', 'ugreen', 'xiaomi',
]);

const STOP_WORDS = new Set([
    'a', 'an', 'and', 'or', 'the', 'of', 'in', 'on', 'to', 'by', 'from', 'with', 'for', 'w', 'all', 'any', 'your', 'is', 'as', 'at', 'up', 'one', 'plus',
    'new', 'latest', 'model', 'upgraded', 'premium', 'professional', 'pro', 'best', 'gift', 'gifts', 'ideal', 'perfect', 'great', 'super', 'ultra', 'free',
    'men', 'women', 'mens', 'womens', 'kids', 'adults', 'adult', 'boys', 'girls', 'home', 'office', 'pack', 'pcs', 'piece', 'pieces', 'count',
    'quality', 'high', 'strong', 'strongest', 'supported', 'support', 'compatible', 'fits', 'includes', 'included', 'design', 'style', 'color', 'colors', 'black', 'white', 'grey', 'gray', 'blue', 'red', 'pink', 'green', 'modes', 'mode',
]);

/** Pairs that describe opposite products. */
const CONTRADICTIONS: [RegExp, RegExp][] = [
    [/\b(touch ?screen|touchscreen|amoled|\d(\.\d+)? inch)\b/, /\b(screenless|no screen|without screen)\b/],
    [/\b(wireless|cordless|tri mode|bluetooth)\b/, /\bwired\b/],
    [/\b(electric|rechargeable|cordless|automatic)\b/, /\b(manual|hand crank|hand held crank)\b/],
];

export interface ParsedTitle {
    /** Accepted names for the product, canonical first. Empty when nothing was recognised. */
    nouns: string[];
    /** Set when the title opens with a well-known brand. A match has to be that brand. */
    brand: string | null;
    /** Text to send to the AliExpress search. */
    query: string;
    /** Searches to try in order. Each one is broader than the one before. */
    queries: string[];
    /** What the product is for (car, dog, baby...). A match has to be for the same thing. */
    context: string[];
    /** The part of the title that names the product (before "with"/"for"). */
    head: string;
    /** Descriptive words used for scoring. */
    tokens: string[];
    normalized: string;
}

/** Uses that change which product it is, with the words sellers write for them. */
const CONTEXTS: Record<string, string[]> = {
    car: ['car', 'auto', 'vehicle', 'automotive', 'dashboard', 'truck', 'suv'],
    dog: ['dog', 'dogs', 'puppy', 'pet', 'pets'],
    cat: ['cat', 'cats', 'kitten', 'pet', 'pets'],
    baby: ['baby', 'newborn', 'infant', 'toddler', 'kids'],
    bike: ['bike', 'bicycle', 'motorcycle', 'cycling', 'mtb'],
};

export type MatchVerdict = { ok: true; score: number } | { ok: false; score: number; reason: string };

export function normalizeTitle(title: string): string {
    return title
        .toLowerCase()
        .replace(/[\[(【][^\])】]*[\])】]/g, ' ')
        .replace(/(\d+)[\s,](\d{3})(?=\s?(pa|mah|dpi|lm|lumens|rpm)\b)/g, '$1$2')
        .replace(/(\d+(?:\.\d+)?)\s*(?:''|"|”|″|-?\s?inch(?:es)?\b)/g, '$1 inch ')
        .replace(/\bw\//g, ' with ')
        .replace(/\btype[\s-]?c\b/g, 'usb c')
        .replace(/[^a-z0-9.,|;&+\s]/g, ' ')
        .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
        .replace(/,(?=\S)/g, ', ')
        .replace(/\s+/g, ' ')
        .trim();
}

const words = (text: string) => text.split(/[\s,|;&+]+/).filter(Boolean);

/** Drops everything after the point where a title starts describing what the product goes with. */
const productPart = (text: string) => {
    const cut = text.search(/\b(for|with|compatible|fits?|suitable)\b/);
    return cut > 0 ? text.slice(0, cut) : text;
};

const indexOfPhrase = (text: string, phrase: string) => ` ${words(text).join(' ')} `.indexOf(` ${phrase} `);

function findNoun(text: string): { group: string[]; name: string; index: number } | null {
    let best: { group: string[]; name: string; index: number } | null = null;
    for (const group of PRODUCT_NOUNS) {
        for (const name of group) {
            const index = indexOfPhrase(text, name);
            if (index < 0) continue;
            // Prefer the phrase that ends first; on a tie the longer one ("robot vacuum" over "vacuum").
            const end = index + name.length;
            const bestEnd = best ? best.index + best.name.length : Infinity;
            if (!best || end < bestEnd || (end === bestEnd && name.length > best.name.length)) best = { group, name, index };
        }
    }
    if (!best) return null;
    // "phone holder", "hair dryer brush": a longer name that starts at or before the match and extends it wins.
    for (const group of PRODUCT_NOUNS) {
        for (const name of group) {
            const index = indexOfPhrase(text, name);
            if (index >= 0 && index <= best.index && index + name.length > best.index + best.name.length && name.includes(best.name)) {
                best = { group, name, index };
            }
        }
    }
    return best;
}

export function parseTitle(title: string): ParsedTitle {
    const normalized = normalizeTitle(title);
    const head = productPart(normalized);
    const firstSegment = head.split(/[,|;]/)[0];
    const noun = findNoun(firstSegment) ?? findNoun(head) ?? findNoun(normalized);

    const all = words(normalized);
    const informative = (w: string) => !STOP_WORDS.has(w) && w.length > 1 && !/^\d+$/.test(w);
    const tokens = [...new Set(all.filter(informative))];

    const headWords = words(head).filter(informative);
    const opening = words(normalized).slice(0, 9);
    const context = Object.keys(CONTEXTS).filter(c => CONTEXTS[c].slice(0, 2).some(w => opening.includes(w)));

    let queryWords: string[];
    let broadWords: string[];
    if (noun) {
        const nounWords = noun.name.split(' ');
        const nounStems = new Set(noun.group.flatMap(n => n.split(' ')).map(stem));
        // Up to three describing words, skipping brand/model codes, sizes and other names for the product itself.
        const describing = headWords.filter(
            w => !nounStems.has(stem(w)) && !looksLikeBrandOrModel(w, title) && !/^\d+(\.\d+)?(ft|lb|lbs|oz|g|kg|cm|mm|m|pcs)?$/.test(w) && w !== 'inch' && w !== 'set',
        );
        const contextWords = context.filter(c => !nounWords.includes(c) && !describing.slice(0, 3).includes(c));
        queryWords = [...contextWords, ...describing.slice(0, 3), ...nounWords];
        broadWords = [...contextWords, ...describing.slice(0, 1), ...nounWords];
    } else {
        queryWords = headWords.filter(w => !looksLikeBrandOrModel(w, title)).slice(0, 5);
        if (queryWords.length < 2) queryWords = headWords.slice(0, 5);
        broadWords = queryWords.slice(0, 3);
    }
    const join = (list: string[]) => [...new Set(list)].join(' ');
    const brand = words(normalized).slice(0, 2).find(w => NAME_BRANDS.has(w)) ?? null;
    const withBrand = (list: string[]) => join(brand ? [brand, ...list] : list);
    const query = withBrand(queryWords);
    const nameOnly = noun ? withBrand([...context.filter(c => !noun.name.includes(c)), ...noun.name.split(' ')]) : '';
    const queries = [...new Set([query, withBrand(broadWords), nameOnly])].filter(Boolean);
    return { nouns: noun ? noun.group : [], brand, query, queries, context, head, tokens, normalized };
}

/** Model codes (K617, C20) and the leading word when it is written like a brand. */
function looksLikeBrandOrModel(word: string, original: string): boolean {
    if (/^(?=.*[a-z])(?=.*\d)[a-z]+\d+[a-z0-9]*$/.test(word) && !/^(usb|wifi|bt|ip|ps|obd)\d/.test(word)) return true;
    const first = original.trim().split(/[\s,]+/)[0] ?? '';
    if (first.toLowerCase().replace(/[^a-z0-9]/g, '') !== word) return false;
    const mixedCase = /^[a-z]/.test(first) || /[a-z][A-Z]/.test(first) || (/^[A-Z]{4,}$/.test(first));
    return mixedCase || !COMMON_FIRST_WORDS.has(word);
}

/** Ordinary words that open an Amazon title when the seller leaves the brand out. */
const COMMON_FIRST_WORDS = new Set([
    'wireless', 'portable', 'mini', 'electric', 'smart', 'cordless', 'magnetic', 'digital', 'handheld', 'mechanical', 'gaming', 'bluetooth', 'led', 'usb',
    'security', 'massage', 'dash', 'hair', 'laptop', 'phone', 'car', 'resistance', 'newborn', 'baby', 'kitchen', 'rechargeable', 'waterproof', 'solar',
    'adjustable', 'foldable', 'folding', 'stainless', 'large', 'small', 'heavy', 'automatic', 'cat', 'dog', 'pet', 'robot', 'outdoor', 'indoor', 'camping',
    'travel', 'yoga', 'desk', 'table', 'night', 'wall', 'shower', 'garden', 'tool', 'air', 'water', 'coffee', 'food', 'meat', 'knife', 'vegetable', 'silicone',
    'fast', 'charging', 'power', 'noise', 'true', 'open', 'over', 'sleep', 'ring', 'video', 'wifi', 'hd', '4k', '2k', '1080p', 'tire', 'jump', 'insulated', 'nail', 'makeup', 'neck', 'foot', 'back', 'ergonomic', 'memory', 'weighted', 'blackout', 'ultrasonic', 'cool', 'essential', 'gym', 'womens', 'mens', 'kids', 'toddler',
]);

export function scoreCandidate(amazon: ParsedTitle, aliTitle: string): MatchVerdict {
    const normalized = normalizeTitle(aliTitle);
    const part = productPart(normalized);
    const partWords = words(part);
    const amazonHead = new Set(words(amazon.head));

    if (amazon.brand && !partWords.includes(amazon.brand)) {
        return { ok: false, score: 0, reason: `not ${amazon.brand}` };
    }

    if (amazon.nouns.length) {
        const name = amazon.nouns
            .filter(n => indexOfPhrase(part, n) >= 0)
            .sort((a, b) => b.length - a.length)[0];
        if (!name) return { ok: false, score: 0, reason: 'different product' };

        const nounWords = name.split(' ');
        const at = partWords.findIndex((_, i) => nounWords.every((w, j) => partWords[i + j] === w));
        const next = partWords[at + nounWords.length];
        if (next && TRAILING_ACCESSORY.has(next) && !amazonHead.has(next)) {
            return { ok: false, score: 0, reason: `accessory (${name} ${next})` };
        }
    }

    const accessory = partWords.find(w => ACCESSORY_WORDS.has(w) && !amazonHead.has(w));
    if (accessory) return { ok: false, score: 0, reason: `accessory (${accessory})` };

    for (const [a, b] of CONTRADICTIONS) {
        if ((a.test(amazon.normalized) && !b.test(amazon.normalized) && b.test(normalized) && !a.test(normalized)) ||
            (b.test(amazon.normalized) && !a.test(amazon.normalized) && a.test(normalized) && !b.test(normalized))) {
            return { ok: false, score: 0, reason: 'opposite feature' };
        }
    }

    const aliWords = words(normalized);
    if (!amazon.context.every(c => CONTEXTS[c].some(w => aliWords.includes(w)))) {
        return { ok: false, score: 0, reason: `not for ${amazon.context.join('/')}` };
    }

    const ali = new Set(aliWords.map(stem));
    const share = (list: string[]) => (list.length ? list.filter(w => ali.has(stem(w))).length / list.length : 0);
    // Titles rarely share more than half of their wording even for the same item, hence the uneven weights.
    const score = 0.45 * share(amazon.query.split(' ')) + 0.9 * share(amazon.tokens);
    return { ok: true, score: Math.min(1, score) };
}

const stem = (w: string) => (w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);
