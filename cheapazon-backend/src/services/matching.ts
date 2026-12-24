/**
 * Rule-based product matching. No LLM or paid API is involved.
 *
 * 1. parseTitle()      Amazon title  -> product noun, search query, descriptive tokens
 * 2. scoreCandidate()  AliExpress title -> 0..1, or a rejection reason
 */

import { isFitted, neverShown, ruledOut } from './mismatch';
import { near, normalizeTitle, plainTitle, readDimensions, readPack, readSpecs, smallestOption, words } from './titleText';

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
    ['router'], ['wifi extender', 'wifi repeater', 'wifi booster', 'wifi range extender', 'range extender', 'signal extender', 'signal booster', 'range repeater', 'wireless repeater', 'wifi amplifier'],
    ['ssd', 'solid state drive'], ['flash drive', 'usb drive', 'usb stick', 'thumb drive'], ['memory card', 'sd card'],
    ['tablet'], ['e reader', 'ereader'], ['drone', 'quadcopter'], ['gimbal'], ['tripod', 'selfie stick'], ['ring light'],
    ['strip lights', 'strip light', 'led strip', 'light strip', 'tape light'], ['string lights', 'fairy lights', 'string light'],
    ['desk lamp', 'table lamp', 'desk light', 'table light'], ['bedside lamp', 'nightstand lamp', 'bedside light', 'table lamp'], ['floor lamp', 'standing lamp'],
    ['book light', 'reading light', 'reading lamp', 'clip light', 'clip on light'], ['night light', 'nightlight'], ['lamp'],
    ['lantern', 'tent light', 'camping light', 'camping lamp'], ['flashlight', 'torch'], ['headlamp', 'head lamp'], ['light bulb', 'bulb'], ['solar lights', 'solar light'],
    ['massage gun', 'fascia gun', 'muscle massager', 'massager', 'percussion massager'],
    ['toothbrush'], ['water flosser', 'oral irrigator', 'dental flosser'],
    ['hair dryer brush', 'hot air brush', 'blow dryer brush', 'hot air comb', 'hair styler', 'hot comb', 'air styler'], ['hair dryer', 'blow dryer', 'hairdryer'],
    ['hair straightener', 'flat iron'], ['curling iron', 'hair curler', 'curling wand'], ['hair clipper', 'hair clippers', 'hair trimmer', 'trimmer', 'clippers'], ['shaver', 'electric razor', 'razor'], ['epilator', 'hair remover'], ['photo frame', 'picture frame'], ['garment steamer', 'clothes steamer', 'fabric steamer', 'steamer'], ['jump rope'], ['cabinet lights', 'cabinet light', 'cabinet lighting', 'closet light', 'closet lights'], ['bike light', 'bicycle light', 'bike lights'], ['steam iron', 'iron'], ['microscope'], ['pet clipper', 'dog clipper', 'dog grooming kit', 'pet grooming kit'],
    ['nail lamp', 'nail dryer'], ['nail drill'], ['nail grinder', 'nail trimmer', 'nail clipper', 'nail file'], ['makeup mirror', 'vanity mirror', 'mirror'], ['makeup brush', 'makeup brushes'],
    ['pepper grinder', 'salt grinder', 'spice grinder', 'pepper mill', 'pepper salt grinder', 'spices grinder'], ['coffee grinder', 'bean grinder', 'grinder', 'coffee mill'], ['milk frother', 'frother'], ['espresso machine', 'coffee machine', 'coffee maker'], ['kettle'],
    ['air fryer'], ['blender', 'juicer'], ['food scale', 'kitchen scale', 'scale'], ['meat thermometer', 'food thermometer', 'thermometer'],
    ['vacuum sealer', 'food sealer'], ['knife sharpener', 'sharpener'], ['knife set', 'knives', 'knife'], ['cutting board', 'chopping board'], ['garlic press', 'garlic crusher', 'garlic mincer'], ['vegetable chopper', 'chopper', 'mandoline', 'vegetable cutter'],
    ['water bottle', 'tumbler', 'thermos'], ['lunch box', 'bento box'], ['ice maker'], ['soap dispenser'], ['trash can', 'garbage can'], ['shower head', 'showerhead'], ['faucet'],
    ['humidifier'], ['diffuser'], ['air purifier'], ['heater'], ['fan'], ['dehumidifier'],
    ['resistance bands', 'resistance band', 'exercise bands', 'resistance tubes', 'pull rope'], ['yoga mat', 'exercise mat'], ['dumbbell', 'dumbbells'], ['jump rope', 'skipping rope'], ['ab roller', 'ab wheel'], ['foam roller'], ['massage chair'],
    ['backpack'], ['crossbody bag', 'shoulder bag', 'handbag', 'sling bag', 'chest bag'], ['wallet'], ['necklace'], ['earrings', 'earring', 'ear studs'], ['bracelet', 'bangle'], ['luggage', 'suitcase'], ['packing cubes'], ['umbrella'], ['sunglasses'],
    ['sleeping bag'], ['tent'], ['camping chair', 'folding chair'], ['hammock'], ['cooler'],
    ['standing desk converter', 'desk converter', 'desk riser', 'sit stand desk riser', 'standing converter'], ['standing desk', 'sit stand desk', 'electric desk'], ['office chair', 'gaming chair', 'chair'], ['seat cushion', 'cushion'], ['pillow'], ['blanket'], ['curtains', 'curtain'], ['bed sheets', 'sheet set'], ['rug', 'carpet'], ['carpet cleaner'], ['shoe rack'], ['storage bins', 'storage box', 'organizer'],
    ['swaddle', 'sleep sack', 'sleeping sack'], ['stroller'], ['baby carrier'],
    ['cat litter box', 'litter box'], ['pet feeder', 'cat feeder', 'dog feeder', 'automatic feeder'], ['water fountain', 'pet fountain', 'cat fountain'], ['dog bed', 'cat bed', 'pet bed'], ['dog harness', 'harness'], ['cat tree', 'cat tower'],
    ['drill', 'screwdriver'], ['impact wrench'], ['multimeter'], ['laser level'], ['soldering iron'], ['garden hose', 'water hose', 'hose'], ['pressure washer', 'water gun'], ['chainsaw'], ['tool set', 'tool kit'],
    ['game controller', 'controller', 'gamepad', 'joystick'], ['rc car', 'remote control car', 'rc truck', 'remote control truck', 'rc drift car', 'rc crawler'], ['3d printer'], ['3d pen'], ['printer paper', 'copy paper'], ['label maker', 'label printer', 'printer'], ['walkie talkie', 'walkie talkies'], ['smart plug'], ['smart lock', 'door lock'], ['alarm clock', 'clock'], ['karaoke machine'], ['telescope'], ['binoculars'], ['magnifying glass', 'magnifier'],
    ['obd2 scanner', 'code reader', 'obd2'], ['car seat cover', 'seat covers'], ['trunk organizer'], ['ear cleaner', 'otoscope', 'ear wax removal'], ['blood pressure monitor'], ['heating pad'], ['posture corrector'], ['knee brace', 'knee sleeve'], ['phone case'], ['screen protector', 'tempered glass'], ['watch band', 'watch strap'],
];

/** A product with one of these in its name is an accessory, unless the Amazon item is one too. */
const ACCESSORY_WORDS = new Set([
    'case', 'cover', 'covers', 'sleeve', 'skin', 'sticker', 'stickers', 'decal', 'protector', 'film', 'strap', 'straps',
    'keycap', 'keycaps', 'switches', 'replacement', 'replace', 'replaceable', 'spare', 'parts', 'part', 'refill', 'refills', 'accessories', 'accessory',
    'pcb', 'poster', 'wallpaper', 'sign', 'figurine', 'gasket', 'liner', 'liners', 'keychain', 'toy', 'toys', 'diy', 'pouch', 'puller', 'housing', 'shell', 'repair',
]);

/** These only make an accessory when they directly follow the product noun ("monitor stand"). */
const TRAILING_ACCESSORY = new Set([
    'stand', 'holder', 'mount', 'bracket', 'arm', 'battery', 'batteries', 'band', 'bands', 'filter', 'filters', 'bag', 'box', 'pad', 'pads',
    'cable', 'cord', 'charger', 'adapter', 'head', 'heads', 'brush', 'screen', 'glass', 'lens', 'switch', 'switches', 'kit', 'hose', 'nozzle',
    'base', 'motor', 'pump', 'stylus', 'light', 'lights', 'board', 'plate', 'tips', 'eartips', 'hook', 'cap', 'caps', 'mat', 'wheel', 'remote', 'connector', 'splitter', 'shelf', 'converter', 'riser',
]);

/** Parts that sellers also write one word later ("blender sip lid"). */
const PARTS = new Set(['lid', 'lids', 'blade', 'blades', 'cutter', 'tray', 'rack', 'seal']);

/** People buy these for the name, so another brand is not "the same thing for less". */
const NAME_BRANDS = new Set([
    'apple', 'samsung', 'sony', 'bose', 'google', 'microsoft', 'nintendo', 'playstation', 'xbox', 'beats', 'jbl', 'sennheiser', 'marshall', 'sonos',
    'lego', 'dyson', 'nike', 'adidas', 'garmin', 'fitbit', 'gopro', 'dji', 'canon', 'nikon', 'fujifilm', 'kindle', 'logitech', 'razer', 'steelseries', 'corsair',
    'ninja', 'nutribullet', 'blendjet', 'vitamix', 'cuisinart', 'breville', 'oster', 'hoover', 'bissell', 'noco', 'ryobi', 'craftsman', 'weber', 'coleman', 'graco',
    'nespresso', 'keurig', 'kitchenaid', 'philips', 'braun', 'dewalt', 'makita', 'milwaukee', 'bosch', 'stanley', 'yeti', 'owala', 'crocs', 'shark', 'irobot', 'roomba',
    'lenovo', 'dell', 'hp', 'asus', 'acer', 'lg', 'intel', 'amd', 'nvidia', 'sandisk', 'seagate', 'crucial', 'kingston', 'anker', 'ugreen', 'xiaomi',
    'hitachi', 'metabo', 'worx', 'greenworks', 'skil', 'waterpik', 'brita', 'contigo', 'delonghi', 'theragun', 'hyperice', 'casio', 'seiko', 'rolex',
    'gucci', 'puma', 'lululemon', 'carhartt', 'oakley', 'disney', 'pokemon', 'barbie', 'nerf', 'sonicare', 'foreo', 'revlon', 'conair', 'wahl', 'gillette', 'airpods',
]);

/**
 * The only well-known brands that get a result, and only from the brand's own AliExpress store.
 * A title and a price cannot tell a genuine product from a copy, so every other brand gets none.
 * Add a brand here after the brand itself confirms the store.
 */
const OFFICIAL_STORES: Record<string, RegExp> = {
    anker: /^anker official store$/i,
    ugreen: /^ugreen official store$/i,
};

/** Often named only for compatibility or as a chip, or an ordinary word: these count as the maker only when they open the title. */
const OPENING_ONLY = new Set([
    'apple', 'samsung', 'sony', 'google', 'microsoft', 'nintendo', 'playstation', 'xbox', 'garmin', 'fitbit', 'gopro', 'dji', 'canon', 'nikon', 'fujifilm', 'kindle',
    'lenovo', 'dell', 'hp', 'asus', 'acer', 'lg', 'intel', 'amd', 'nvidia', 'sandisk', 'seagate', 'crucial', 'kingston', 'xiaomi', 'airpods', 'beats', 'marshall', 'shark', 'ninja', 'stanley', 'weber',
]);

/** Units that decide the size of the product: a different value is a different product. */
const SIZE_UNITS = new Set(['inch', 'cm', 'g', 'ml', 'gb', 'in1', 'heads']);
/** Units that describe how strong it is: much less than the Amazon item is a cheaper grade. */
const POWER_UNITS = new Set(['mah', 'dpi', 'pa', 'psi', 'w', 'lm', 'mbps']);

/** Things a buyer would miss if the cheaper item did not have them. */
const FEATURES: [string, RegExp][] = [
    ['wireless charger', /\bwireless(ly)? charg/], ['gps', /\bgps\b/], ['fm radio', /\bfm\b/], ['rgb', /\brgb(ic)?\b/], ['rgbic', /\brgbic\b/], ['hot swap', /\bhot ?swap/],
    ['noise cancelling', /\b(noise cancel|anc)\w*/], ['temperature control', /\b(temperature control|constant temperature|variable temperature)/],
    ['led display', /\b(led|lcd|digital) (display|screen)\b/], ['auto keystone', /\bkeystone\b/], ['self emptying', /\b(self|auto) ?(empty|dust|clean)/],
    ['tri mode', /\btri(ple)? mode|\b3 mode/], ['conical burr', /\bburr\b/], ['heated', /\bheat(ed|ing)\b/], ['solar', /\bsolar\b/], ['foldable', /\b(fold(able|ing)?|collapsible)\b/],
    ['touch screen', /\btouch ?screen\b/], ['night vision', /\bnight vision\b/], ['heart rate', /\bheart rate\b/], ['remote control', /\bremote\b/], ['timer', /\btimer\b/],
    ['usb c', /\busb c\b/], ['magnetic', /\b(magnetic|magnet|magsafe)\b/], ['waterproof', /\b(waterproof|ip ?x?\d+)\b/], ['app control', /\bapp\b/], ['oled', /\b(amoled|oled)\b/],
];
/** Kinds of the same product that buyers do not swap for each other. */
const VARIANTS: RegExp[] = [/\b(open ear|ear hooks?|ear clip|bone conduction|air conduction)\b/, /\b(sim card|4g|lte)\b/, /\bneckband\b/, /\bover ear\b/, /\b(rotary hammer|hammer drill|(electric|impact) hammers?)\b/,
    /\b(clamp meter|current clamp)\b/, /\bcd (slot|player|phone|mount|holder)\b/, /\bprecision\b.*\bscrewdriver\b/, /\bmonitor\b.*\b(riser|drawers?)\b/, /\bmonitor\b.*\b(gas spring|vesa)\b/, /\b(lcd|doodle) (writing|drawing)\b/];

/** For these, "24 oz" is a volume. */
const HOLDS_LIQUID = new Set(['water bottle', 'blender', 'kettle', 'humidifier', 'diffuser', 'soap dispenser', 'water fountain', 'lunch box']);

/** 0..1 for how much of the Amazon item's stated specs and features the candidate also states, or a rejection. */
function compareSpecs(amazon: string, ali: string): { fit: number; count: number } | { reason: string } {
    if (VARIANTS.some(v => v.test(ali) !== v.test(amazon) && v.test(ali))) return { reason: 'different variant' };
    const sizes = readDimensions(amazon);
    const offeredSizes = readDimensions(ali);
    if (sizes.length && offeredSizes.length && !sizes.some(want => offeredSizes.some(have => want.every((side, i) => near(side, have[i]))))) {
        return { reason: 'different size (width x length)' };
    }
    const want = readSpecs(amazon);
    const have = readSpecs(ali);
    let total = 0;
    let got = 0;
    for (const [unit, values] of want) {
        // Sellers give the size of anything but a screen in cm.
        const offered = have.get(unit) ?? (unit === 'inch' ? have.get('cm')?.map(v => v / 2.54) : undefined);
        const matches = offered?.some(o => values.some(v => near(v, o))) ?? false;
        const weight = SIZE_UNITS.has(unit) ? 2 : 1;
        total += weight;
        if (matches) got += weight;
        else if (offered && (unit === 'inch' || unit === 'cm' || unit === 'g' || unit === 'ml')) return { reason: `different size (${unit})` };
        else if (offered && POWER_UNITS.has(unit)) {
            const best = Math.max(...offered);
            const needed = Math.max(...values);
            if (best > needed) got += weight;
            else if (best < needed * 0.5 && unit === 'mbps') return { reason: 'much slower' };
            else if (best < needed * 0.5) got -= weight;
        }
    }
    for (const [, pattern] of FEATURES) {
        if (!pattern.test(amazon)) continue;
        total += 1;
        if (pattern.test(ali)) got += 1;
    }
    for (const code of new Set(amazon.match(/\b(1080p|720p|2k|4k|8k|paw\d+|obd2|ip ?x?\d+|wifi ?6|android \d+)\b/g) ?? [])) {
        total += 1;
        if (ali.replace(/fhd|full hd/g, '1080p').includes(code)) got += 1;
    }
    return { fit: total ? Math.max(0, got / total) : 0.5, count: total };
}

const TWO_WORD_BRANDS = ['magic bullet', 'hamilton beach', 'black decker', 'instant pot', 'crock pot', 'fisher price', 'hot wheels', 'oral b', 'hydro flask', 'under armour', 'north face', 'ray ban', 'echo dot', 'echo show', 'fire tv', 'fire hd'];
/** Words sellers put before the brand. */
const BEFORE_BRAND = /^(new|renewed|refurbished|genuine|original|official|the|amazon|20\d\d)$/;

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
    [/\b(large|xl|xxl)\b/, /\bsmall\b/],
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
    /** The Amazon title as received. */
    title: string;
    /** Word pairs from the product name ("sleeping pad"), used when the noun is not in the dictionary. */
    namePairs: string[];
}

/** Uses that change which product it is, with the words sellers write for them. */
const CONTEXTS: Record<string, string[]> = {
    car: ['car', 'auto', 'vehicle', 'automotive', 'dashboard', 'truck', 'suv'],
    dog: ['dog', 'dogs', 'puppy', 'pet', 'pets'],
    cat: ['cat', 'cats', 'kitten', 'pet', 'pets'],
    baby: ['baby', 'newborn', 'infant', 'toddler', 'kids'],
    kids: ['kids', 'children', 'kid', 'child', 'childrens', 'toddler', 'boys', 'girls', 'student', 'students'],
    bike: ['bike', 'bicycle', 'motorcycle', 'cycling', 'mtb'],
};

export type MatchVerdict = { ok: true; score: number; fit: number } | { ok: false; score: number; reason: string };

/** Drops everything after the point where a title starts describing what the product goes with. */
const productPart = (text: string) => {
    const cut = text.search(/\b(for|with|compatible|fits?|suitable)\b/);
    return cut > 0 ? text.slice(0, cut) : text;
};

const asLine = (text: string) => ` ${words(text).join(' ')} `;
/** Also finds the plural, so "humidifiers" is a humidifier. */
const indexInLine = (line: string, phrase: string) => {
    const index = line.indexOf(` ${phrase} `);
    return index >= 0 ? index : line.indexOf(` ${phrase}s `);
};
const indexOfPhrase = (text: string, phrase: string) => indexInLine(asLine(text), phrase);

function findNoun(text: string): { group: string[]; name: string; index: number } | null {
    const line = asLine(text);
    let best: { group: string[]; name: string; index: number } | null = null;
    for (const group of PRODUCT_NOUNS) {
        for (const name of group) {
            const index = indexInLine(line, name);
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
            const index = indexInLine(line, name);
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
    const noun = findNoun(firstSegment) ?? findNoun(head);

    const all = words(normalized);
    const informative = (w: string) => !STOP_WORDS.has(w) && w.length > 1 && !/^\d+$/.test(w);
    const tokens = [...new Set(all.filter(informative))];

    const headWords = words(head).filter(informative);
    const opening = words(normalized).slice(0, 9);
    const context = Object.keys(CONTEXTS).filter(c => CONTEXTS[c].slice(0, 2).some(w => opening.includes(w)) && !(c === 'kids' && opening.some(w => /^adults?$/.test(w))));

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
    const brand = openingBrand(normalized);
    const withBrand = (list: string[]) => join(brand ? [brand, ...list] : list);
    const query = withBrand(queryWords);
    const nameOnly = noun ? withBrand([...context.filter(c => !noun.name.includes(c)), ...noun.name.split(' ')]) : '';
    const detail = noun ? withBrand([...queryWords.slice(0, -noun.name.split(' ').length), ...searchableSpecs(normalized, title), ...noun.name.split(' ')]) : '';
    const queries = [...new Set([detail, query, withBrand(broadWords), nameOnly])].filter(Boolean);
    const nameWords = words(firstSegment.replace(/\b\d.*$/, '')).filter(w => informative(w) && !looksLikeBrandOrModel(w, title)).slice(0, 5).map(stem);
    const pairs = nameWords.slice(1).map((w, i) => `${nameWords[i]} ${w}`);
    // "Acrylic Paint Set" is named by "acrylic paint". Any paint set has "paint set".
    const telling = pairs.filter(p => !/ (set|kit|machine|tool|product|system)$/.test(p));
    const namePairs = telling.length ? telling : pairs;
    return { nouns: noun ? noun.group : [], brand, query, queries, context, head, tokens, normalized, title, namePairs };
}

/** The well-known brand that makes the product. "Attack Shark" and "apple corer" are not Shark and Apple. */
function openingBrand(normalized: string): string | null {
    const list = words(normalized);
    while (list.length && BEFORE_BRAND.test(list[0])) list.shift();
    const [first = '', second = ''] = list;
    const both = TWO_WORD_BRANDS.find(b => b === `${first} ${second}`);
    if (both) return both;
    if (first === 'apple' && /^(corer|slicer|peeler|cutter|divider|picker)$/.test(second)) return null;
    if (NAME_BRANDS.has(first)) return first;
    return NAME_BRANDS.has(second) && !OPENING_ONLY.has(second) ? second : null;
}

/** False for food, medicine and games, and for a well-known brand without an official AliExpress store: show nothing rather than a possible copy. */
export const mayHaveResult = (parsed: ParsedTitle): boolean => !neverShown(parsed.title) && (!parsed.brand || parsed.brand in OFFICIAL_STORES);

/** For a well-known brand, only its own store counts. An unknown store name is a no. */
export const isTrustedStore = (parsed: ParsedTitle, storeName: string | undefined): boolean =>
    !parsed.brand || (OFFICIAL_STORES[parsed.brand]?.test((storeName ?? '').trim()) ?? false);

/** The two or three specs worth searching for: size first, then distinguishing features. */
function searchableSpecs(normalized: string, title: string): string[] {
    const size = normalized.match(/(?<![\d.])\d+(?:\.\d+)? ?(?:inch|ft|lbs?|ml|l|gb)\b|\b\d+ in 1\b/)?.[0];
    const code = normalized.match(/\b(paw\d+|\d+pa|\d+dpi|4k|2k|1080p|\d+psi|\d+mah)\b/)?.[0];
    const features = FEATURES.filter(([name, p]) => p.test(normalized) && !['waterproof', 'usb c', 'remote control', 'timer', 'app control'].includes(name)).map(([name]) => name);
    const pack = readPack(plainTitle(title));
    return [pack > 1 ? `${pack}pcs` : undefined, size, code, ...features.slice(0, size && code ? 1 : 2)].filter((v): v is string => Boolean(v)).flatMap(v => v.split(' '));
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
    'acrylic', 'watercolor', 'wooden', 'wood', 'bamboo', 'leather', 'cotton', 'metal', 'glass', 'ceramic', 'plastic', 'rubber', 'marble', 'linen', 'velvet', 'satin', 'silk', 'wool', 'canvas', 'foam', 'gel',
]);

/**
 * A famous brand on the AliExpress side that the Amazon item does not have. At these prices it is often a copy,
 * and it is not what the shopper is looking at. "Battery for Makita" only names what it fits, so that is allowed.
 */
export function foreignBrand(amazonTitle: string, aliTitle: string): string | null {
    const amazon = ` ${plainTitle(amazonTitle)} `;
    const ali = plainTitle(aliTitle);
    const list = ali.split(' ');
    const twoWords = TWO_WORD_BRANDS.find(b => ` ${ali} `.includes(` ${b} `) && !amazon.includes(` ${b} `) && !namedForFit(list, list.findIndex((w, i) => `${w} ${list[i + 1]}` === b)));
    if (twoWords) return twoWords;
    return list.find((w, i) => NAME_BRANDS.has(w) && (i === 0 || !OPENING_ONLY.has(w)) && !amazon.includes(` ${w} `) && !namedForFit(list, i)) ?? null;
}

/** True for "for Makita", "compatible with DeWalt 20V Milwaukee": only brands and numbers stand between the word and the brand. */
function namedForFit(list: string[], at: number): boolean {
    for (let i = at - 1; i >= 0; i--) {
        if (/^(for|fits?|compatible|suitable|replaces?|replacement|adapts?|like)$/.test(list[i])) return true;
        if (!NAME_BRANDS.has(list[i]) && !/^(with|to|and|or|\d+v?|v|original|battery|batteries)$/.test(list[i])) return false;
    }
    return false;
}

export function scoreCandidate(parsed: ParsedTitle, listingTitle: string): MatchVerdict {
    const liquid = parsed.nouns.some(n => HOLDS_LIQUID.has(n));
    const inMl = (text: string) => (liquid ? text.replace(/(\d+(?:\.\d+)?) ?(?:fl )?(?:oz|ounces?)\b/g, (_, n) => `${Math.round(Number(n) * 29.6)} ml`) : text);
    const amazon = { ...parsed, normalized: inMl(parsed.normalized) };
    const aliTitle = smallestOption(listingTitle);
    const normalized = inMl(normalizeTitle(aliTitle));
    const part = productPart(normalized);
    const partWords = words(part);
    const amazonHead = new Set(words(amazon.head));
    const fitted = isFitted(amazon.title);

    if (/^(for|fits?|compatible)\b/.test(normalized) && !/^(for|fits?|compatible)\b/.test(amazon.normalized) && !fitted) {
        return { ok: false, score: 0, reason: 'made for another product' };
    }
    if (amazon.brand && indexOfPhrase(part, amazon.brand) < 0) {
        return { ok: false, score: 0, reason: `not ${amazon.brand}` };
    }
    const other = foreignBrand(amazon.title, aliTitle);
    if (other) return { ok: false, score: 0, reason: `other brand (${other})` };
    const problem = ruledOut(amazon, normalized, aliTitle);
    if (problem) return { ok: false, score: 0, reason: problem };

    if (amazon.nouns.length) {
        const name = amazon.nouns
            .filter(n => indexOfPhrase(part, n) >= 0)
            .sort((a, b) => b.length - a.length)[0];
        if (!name) return { ok: false, score: 0, reason: 'different product' };

        const nounWords = name.split(' ');
        const at = partWords.findIndex((_, i) => nounWords.every((w, j) => partWords[i + j] === w || partWords[i + j] === `${w}s`));
        const next = partWords[at + nounWords.length];
        if (next && TRAILING_ACCESSORY.has(next) && !amazonHead.has(next)) {
            return { ok: false, score: 0, reason: `accessory (${name} ${next})` };
        }
        const component = partWords.slice(at + nounWords.length, at + nounWords.length + 2).find(w => PARTS.has(w) && !amazonHead.has(w));
        if (at >= 0 && component) return { ok: false, score: 0, reason: `part (${component})` };
    }

    // The first product a seller names is what they sell; ours further along is usually a stuffed keyword.
    const own = findNoun(part);
    const stuffed = amazon.nouns.length > 0 && own !== null && !own.group.some(n => amazon.nouns.includes(n));
    const stemmed = ` ${partWords.map(stem).join(' ')} `;
    if (!amazon.nouns.length && amazon.namePairs.length && !amazon.namePairs.some(p => stemmed.includes(` ${p} `))) {
        return { ok: false, score: 0, reason: 'different product' };
    }
    if (/\b(women|womens|ladies|female|bikini)\b/.test(normalized) && !/\b(men|mens|male|unisex)\b/.test(normalized) && /\b(men|mens)\b/.test(amazon.normalized) && !/\b(women|womens|unisex)\b/.test(amazon.normalized)) {
        return { ok: false, score: 0, reason: 'for women' };
    }

    // ruledOut() has already checked that both are the same kind of accessory for the same device.
    const accessory = fitted ? undefined : partWords.find(w => ACCESSORY_WORDS.has(w) && !amazonHead.has(w));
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

    const specs = compareSpecs(amazon.normalized, normalized);
    if ('reason' in specs) return { ok: false, score: 0, reason: specs.reason };

    const ali = new Set(aliWords.map(stem));
    const share = (list: string[]) => (list.length ? list.filter(w => ali.has(stem(w))).length / list.length : 0);
    // Titles rarely share more than half of their wording even for the same item, hence the uneven weights.
    const score = 0.45 * share(amazon.query.split(' ')) + 0.9 * share(amazon.tokens);
    // Too few of the stated specs: showing nothing beats showing a different product.
    if (specs.count >= 3 && specs.fit < 0.3) return { ok: false, score, reason: 'specs do not match' };
    return { ok: true, score: Math.max(0, Math.min(1, score) - (stuffed ? 0.3 : 0)), fit: specs.fit };
}

const stem = (w: string) => (w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);
