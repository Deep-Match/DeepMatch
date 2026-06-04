import OpenAI from 'openai';
import dotenv from 'dotenv';
import path from 'path';

// Load env vars explicitly
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = 'gpt-4.1-nano';

// Define fallback first or use function declaration
const basicFallback = (title: string): string => {
    return title.split(' ').slice(0, 5).join(' ');
};

export const extractKeywords = async (fullTitle: string): Promise<string> => {
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
        console.warn('OpenAI API Key not found. Falling back to basic extraction.');
        return basicFallback(fullTitle);
    }

    try {
        const res = await openai.chat.completions.create({
            model: MODEL,
            response_format: { type: 'json_object' },
            messages: [
                {
                    role: 'system',
                    content: `You are an expert AliExpress Sourcing Agent specializing in identifying OEM factory products.
Your goal is to transform a cluttered Amazon title into a high-converting AliExpress search query.

### STRICT EXTRACTION RULES:

1. **BRAND & MODEL PURGE**:
- Remove ALL brand names and specific model numbers UNLESS they are globally recognized Tier-1 brands (e.g., Apple, Samsung, Sony, Nike, Tesla).
- Specifically delete "private labels," "dropshipping brands," and "obscure alphanumeric model codes" (e.g., Delete "eufy", "Omni C20", "WOLFBOX", "A1234").

2. **ESSENTIAL PRODUCT NOUNS**:
- Extract the core, generic descriptive nouns that define the object (e.g., "Robot Vacuum", "Mop Combo", "Self Emptying").
- Use common industry terms that an OEM factory would use in their listing.

3. **CRITICAL TECHNICAL SPECS**:
- Keep the performance numbers that distinguish the hardware (e.g., "7000Pa", "3.35-Inch", "160PSI").
- Specs are often the only way to find the exact same factory model on AliExpress.

4. **ACCESSORY COMPATIBILITY**:
- If the item is an accessory, keep the target device name (e.g., "For Tesla Model Y", "For iPhone 15").

5. **CLEANING & RANKING**:
- Remove marketing "fluff" (Premium, Upgraded, Hands-free, 2026 New).
- Arrange keywords by importance: [Core Item] + [Key Spec] + [Defining Feature].

### OUTPUT INSTRUCTION:
- Return a JSON object with a single key "keywords".
- The value must be a string of 3 to 6 optimized keywords.

Example Input: "eufy Robot Vacuum Omni C20, 7000 Pa, Self Emptying"
Example Output: {"keywords": "Robot Vacuum Mop Combo 7000Pa Self Emptying"}`
                },
                {
                    role: 'user',
                    content: `Amazon Product Title: "${fullTitle}"\nReturn JSON with a single key "keywords".`
                }
            ]
        });

        const json = JSON.parse(res.choices[0].message.content ?? '{}');
        const keywords = json.keywords ?? basicFallback(fullTitle);

        console.log(`OpenAI extracted keywords: "${keywords}"`);
        return keywords;

    } catch (error) {
        console.error('OpenAI Error:', error);
        return basicFallback(fullTitle);
    }
};


export const validateProductMatch = async (amazonTitle: string, aliTitle: string, priceRatio: number): Promise<{ isMatch: boolean; confidence: number }> => {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return { isMatch: true, confidence: 50 };

    try {
        const res = await openai.chat.completions.create({
            model: MODEL,
            response_format: { type: 'json_object' },
            messages: [
                {
                    role: 'system',
                    content: `You are a strict e-commerce validation bot.
Determine if these two product titles refer to the SAME core product category and type.

Rules:
- If they are completely different items, confidence must be 0.
- If one is an accessory (case, part) and the other is the main unit, confidence must be 0.
- If they are the same product type, confidence > 80.

Respond with this JSON structure ONLY:
{
    "match": boolean,
    "confidence": number,
    "reason": string
}`
                },
                {
                    role: 'user',
                    content: `Compare:
1. Amazon: "${amazonTitle}"
2. AliExpress: "${aliTitle}"

Context: The AliExpress price is ${Math.round(priceRatio * 100)}% of the Amazon price.

Return JSON.`
                }
            ]
        });

        const text = res.choices[0].message.content ?? '{}';

        console.log(`[DEBUG] OpenAI Raw Response: ${text}`);

        let json;
        try {
            json = JSON.parse(text);
        } catch (e) {
            console.error("JSON Parse Error. Raw text:", text);
            return { isMatch: false, confidence: 0 };
        }

        // Handle key case sensitivity (AI sometimes returns uppercase keys)
        const isMatchRaw = json.match ?? json.Match ?? false;
        const confidenceRaw = json.confidence ?? json.Confidence ?? 0;

        console.log(`AI Validation: ${isMatchRaw} (${confidenceRaw}%) | Amz: ${amazonTitle.substring(0, 20)}... vs Ali: ${aliTitle.substring(0, 20)}...`);

        return {
            isMatch: isMatchRaw === true || String(isMatchRaw).toLowerCase() === 'true' || String(isMatchRaw).toUpperCase() === 'YES',
            confidence: Number(confidenceRaw) || 0
        };

    } catch (error) {
        console.error('OpenAI Validation Error:', error);
        return { isMatch: true, confidence: 50 }; // Default value on error
    }
};

export const compareProductImages = async (
    amazonImageUrl: string,
    candidates: Array<{ id: string, imageUrl: string, title: string }>
): Promise<string | null> => {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return candidates[0]?.id || null;

    try {
        console.log('Comparing images via OpenAI vision...');

        const candidateImageContent = candidates.map((cand, i) => ({
            type: 'image_url' as const,
            image_url: { url: cand.imageUrl }
        }));

        const res = await openai.chat.completions.create({
            model: MODEL,
            messages: [
                {
                    role: 'user',
                    content: [
                        {
                            type: 'text',
                            text: `You are a visual product matcher.
The first image is the Amazon product (Target). The remaining ${candidates.length} images are AliExpress candidates.

Task: Identify which Candidate Image shows the EXACT SAME product as the Target Image.

Consider:
- Shape, buttons, ports, logo placement (if visible).
- Ignore minor color differences if the model is clearly the same.
- Ignore watermark differences.

Candidates are ordered 1 to ${candidates.length}.
Return the index (1-based) of the best match.
If none are a good match, return 0.

Format: Just the number (0-${candidates.length}).`
                        },
                        { type: 'image_url', image_url: { url: amazonImageUrl } },
                        ...candidateImageContent
                    ]
                }
            ]
        });

        const text = (res.choices[0].message.content ?? '').trim();
        const selectedIndex = parseInt(text);

        console.log(`OpenAI Visual Match Result: ${text}`);
        candidates.forEach((candidate, index) => {
            console.log(`Candidate ${index + 1} aliexpress imageUrl: ${candidate.imageUrl}`);
        });

        if (!isNaN(selectedIndex) && selectedIndex > 0 && selectedIndex <= candidates.length) {
            return candidates[selectedIndex - 1].id;
        }

        return null;

    } catch (error) {
        console.error('OpenAI Visual Comparison Error:', error);
        return candidates[0]?.id || null; // Fallback to first
    }
};
