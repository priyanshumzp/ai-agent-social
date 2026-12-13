/**
 * Calculates normalized cosine similarity between two numeric embedding vectors.
 * Validates vector structure and identical dimensionality, clamping result to [0, 1].
 *
 * @param {number[]} vectorA
 * @param {number[]} vectorB
 * @returns {number} Similarity score in [0, 1]
 */
export function cosineSimilarity(vectorA, vectorB) {
  if (!Array.isArray(vectorA) || !Array.isArray(vectorB)) {
    throw new TypeError('cosineSimilarity requires two numeric arrays');
  }
  if (vectorA.length === 0 || vectorB.length === 0) {
    throw new Error('cosineSimilarity cannot compare empty vectors');
  }
  if (vectorA.length !== vectorB.length) {
    throw new Error(
      `Vector dimension mismatch: expected ${vectorA.length}, received ${vectorB.length}`
    );
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vectorA.length; i += 1) {
    const a = vectorA[i];
    const b = vectorB[i];
    if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) {
      throw new TypeError(`Invalid non-finite vector element at index ${i}`);
    }
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  const rawSimilarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  const clamped = Math.max(0, Math.min(1, rawSimilarity));
  return Number(clamped.toFixed(6));
}
