/** Reads words, sizes and quantities out of product titles. */

const UNIT_FACTORS: Record<string, [string, number]> = {
    inch: ['inch', 1], ft: ['cm', 30.48], feet: ['cm', 30.48], m: ['cm', 100], meters: ['cm', 100], cm: ['cm', 1],
    lb: ['g', 453.6], lbs: ['g', 453.6], pounds: ['g', 453.6], kg: ['g', 1000],
    l: ['ml', 1000], liter: ['ml', 1000], litre: ['ml', 1000], ml: ['ml', 1], quart: ['ml', 946], qt: ['ml', 946], gallon: ['ml', 3785],
    gb: ['gb', 1], tb: ['gb', 1000], mbps: ['mbps', 1], gbps: ['mbps', 1000],
    mah: ['mah', 1], dpi: ['dpi', 1], pa: ['pa', 1], kpa: ['pa', 1000], psi: ['psi', 1], w: ['w', 1], lm: ['lm', 1], lumens: ['lm', 1],
};
const SPEC_PATTERN = new RegExp(`(\\d+(?:\\.\\d+)?)(k)?\\s?(${Object.keys(UNIT_FACTORS).sort((a, b) => b.length - a.length).join('|')})\\b`, 'g');

export function normalizeTitle(title: string): string {
    return title
        .toLowerCase()
        .replace(/[\[(【][^\])】]*[\])】]/g, ' ')
        .replace(/(\d+)[\s,](\d{3})(?=\s?(pa|mah|dpi|lm|lumens|rpm)\b)/g, '$1$2')
        .replace(/(\d)\s?[*×]\s?(?=\d)/g, '$1 x ')
        .replace(/(\d+(?:\.\d+)?)\s*(?:''|"|”|″|-?\s?inch(?:es)?\b)/g, '$1 inch ')
        // Extension 1.0.5 and older sends "15.6" as "15 6".
        .replace(/\b(\d{1,2}) (\d) ?(?=(inch|l|liter|ft|lbs?|kg)\b)/g, '$1.$2 ')
        .replace(/\bw\//g, ' with ')
        .replace(/\btype[\s-]?c\b/g, 'usb c')
        .replace(/[^a-z0-9.,|;&+\s]/g, ' ')
        .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
        .replace(/,(?=\S)/g, ', ')
        .replace(/\s+/g, ' ')
        .trim();
}

export const words = (text: string) => text.split(/[\s,|;&+]+/).filter(Boolean);

/** Lower case, letters and digits only. Unlike normalizeTitle() this keeps what stands in brackets. */
export const plainTitle = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * "25/50/100 FT" is one listing with several sizes. The price we get can be for the smallest, so read it as that one.
 * "1/2 inch" is a fraction and stays as it is.
 */
export const smallestOption = (title: string): string =>
    title.replace(
        /\d+(?:\.\d+)?(?:\s?[x*×]\s?\d+(?:\.\d+)?)?(?:\s?\/\s?\d+(?:\.\d+)?(?:\s?[x*×]\s?\d+(?:\.\d+)?)?)+(?=\s?(inch(?:es)?|ft|feet|m|meters?|cm|mm|ml|l|mah|gb|tb|pcs?|pieces?|packs?)\b)/gi,
        (list, unit: string) => {
            if (/^\d{1,2}\s?\/\s?(2|4|8|16|32)$/.test(list) && !/^p/i.test(unit)) return list;
            const size = (option: string) => (option.match(/\d+(?:\.\d+)?/g) ?? []).reduce((total, n) => total * Number(n), 1);
            return list.split('/').sort((a, b) => size(a) - size(b))[0].trim();
        },
    // "1-30M" is a choice of lengths too. "1.8-3.6m" is one rod that extends.
    ).replace(/(\d+(?:\.\d+)?)\s?[-~]\s?(\d+(?:\.\d+)?)(?=\s?(?:m|ft|meters?)\b)/gi, (range, from, to) => (Number(to) >= 3 * Number(from) ? from : range));

/** Width and length in cm, longest side first: "18 x 18 inch", "72 inch x24 inch", "183 x 61 x 1cm". */
export function readDimensions(normalized: string): [number, number][] {
    const number = '(\\d+(?:\\.\\d+)?) ?(inch|cm|mm|ft|m)?';
    const pattern = new RegExp(`\\b${number} ?(?:x|by) ?${number}(?: ?(?:x|by) ?${number})?\\b`, 'g');
    const toCm: Record<string, number> = { inch: 2.54, cm: 1, mm: 0.1, ft: 30.48, m: 100 };
    return [...normalized.matchAll(pattern)].flatMap(([, a, unitA, b, unitB, c, unitC]) => {
        const unit = unitC ?? unitB ?? unitA;
        if (!unit) return [];
        const sides = [[a, unitA], [b, unitB], [c, unitC]].filter(([n]) => n).map(([n, u]) => Number(n) * toCm[u ?? unit]);
        const [long, short] = sides.sort((x, y) => y - x);
        return [[long, short] as [number, number]];
    });
}

/** The largest number that one of the patterns finds, or 0. */
export const largest = (text: string, pattern: RegExp): number => Math.max(0, ...[...text.matchAll(pattern)].map(m => Number(m[1] ?? m[2])));

/** "Smart Plug 4 Pack": sold as four. Not "with 3 pack filters". */
export const readPack = (plain: string): number =>
    largest(plain, /\b(?:pack|set) of (\d+)\b|(?<!\b(?:with|includes?|including|plus|and) (?:\w+ )?)\b(\d+) ?(?:packs?|pk|panels?|reams?)\b(?! (?:\w+ )?(?:filters?|refills?|heads?|bags?|replacements?|batter(?:y|ies))\b)/g);

/** Any count of pieces: "100 PCS", "2 Pack", "1 Panel". */
export const readPieces = (plain: string): number => largest(plain, /\b(?:pack|set|box) of (\d+)\b|\b(\d+) ?(?:pcs?|pieces?|packs?|pk|count|ct|panels?|reams?)\b/g);

export function readSpecs(normalized: string): Map<string, number[]> {
    const text = normalized
        .replace(/(\d+(?:\.\d+)?)((?:\s?[x*,|&+-]\s?\d+(?:\.\d+)?)+)\s?(inch|ft|m|cm|lbs?|kg|ml|l|gb)\b/g, (_, a, rest, unit) =>
            [a, ...rest.match(/\d+(?:\.\d+)?/g)].map((n: string) => `${n} ${unit}`).join(' '));
    const found = new Map<string, number[]>();
    const add = (unit: string, value: number) => found.set(unit, [...(found.get(unit) ?? []), value]);
    for (const [, n, k, unit] of text.matchAll(SPEC_PATTERN)) {
        const [base, factor] = UNIT_FACTORS[unit];
        add(base, Number(n) * factor * (k ? 1000 : 1));
    }
    for (const [, n] of text.matchAll(/\b(\d+) ?in ?1\b/g)) add('in1', Number(n));
    for (const [, n] of text.matchAll(/\b(\d+) (?:\w+ ){0,2}heads\b/g)) add('heads', Number(n));
    return found;
}

export const near = (a: number, b: number) => Math.abs(a - b) <= 0.12 * Math.max(a, b);
