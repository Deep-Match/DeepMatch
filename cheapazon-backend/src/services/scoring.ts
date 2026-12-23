import { getImageHash, getImageSimilarity } from '../utils/imageSimilarity';
import { getCachedImageHash } from '../utils/cache';

/**
 * Calculates Image Similarity Score (0 to 1)
 * Returns 0 if calculation fails or image is missing.
 */
export async function calculateImageScore(amazonImageUrl: string, aliImageUrl: string): Promise<number> {
    if (!amazonImageUrl || !aliImageUrl) return 0;

    try {
        const [hashA, hashB] = await Promise.all([
            getCachedImageHash(amazonImageUrl, getImageHash),
            getCachedImageHash(aliImageUrl, getImageHash)
        ]);
        return getImageSimilarity(hashA, hashB);
    } catch (error) {
        console.warn(`[Scoring] Image similarity failed: ${error}`);
        return 0;
    }
}
