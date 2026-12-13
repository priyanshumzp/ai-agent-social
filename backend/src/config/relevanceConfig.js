/**
 * Configurable weights and thresholds for the Hybrid Relevance Matching Engine.
 * Values can be tuned via environment variables or overridden per evaluation call.
 */
export const relevanceConfig = {
  weights: {
    semantic: Number(process.env.RELEVANCE_WEIGHT_SEMANTIC ?? 0.60),
    keyword: Number(process.env.RELEVANCE_WEIGHT_KEYWORD ?? 0.15),
    category: Number(process.env.RELEVANCE_WEIGHT_CATEGORY ?? 0.15),
    subscription: Number(process.env.RELEVANCE_WEIGHT_SUBSCRIPTION ?? 0.10),
  },
  semanticSubWeights: {
    interests: 0.55,
    topics: 0.25,
    description: 0.20,
  },
  thresholds: {
    high: Number(process.env.RELEVANCE_THRESHOLD_HIGH ?? 0.80),
    medium: Number(process.env.RELEVANCE_THRESHOLD_MEDIUM ?? 0.60),
    llmMinConfidence: Number(process.env.RELEVANCE_LLM_MIN_CONFIDENCE ?? 0.65),
  },
  batchSize: Number(process.env.RELEVANCE_EVAL_BATCH_SIZE ?? 25),
};
