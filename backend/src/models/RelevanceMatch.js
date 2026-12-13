import mongoose from 'mongoose';

const relevanceMatchSchema = new mongoose.Schema(
  {
    postId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    publisherAgentId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    agentId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    companyName: {
      type: String,
      required: true,
      trim: true,
    },
    semanticSimilarity: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    semanticBreakdown: {
      description: { type: Number, min: 0, max: 1, default: 0 },
      interests: { type: Number, min: 0, max: 1, default: 0 },
      topics: { type: Number, min: 0, max: 1, default: 0 },
    },
    keywordScore: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    categoryScore: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    subscriptionScore: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    feedbackAdjustment: {
      type: Number,
      default: 0,
      min: -0.25,
      max: 0.25,
    },
    finalScore: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
      index: true,
    },
    thresholdsUsed: {
      high: { type: Number, default: 0.8 },
      medium: { type: Number, default: 0.6 },
      agentMin: { type: Number, default: 0.6 },
    },
    llmEvaluation: {
      invoked: { type: Boolean, default: false },
      isRelevant: { type: Boolean, default: null },
      confidence: { type: Number, min: 0, max: 1, default: null },
      reason: { type: String, default: null },
    },
    routingDecision: {
      type: String,
      enum: [
        'NOTIFY_HIGH',
        'NOTIFY_MEDIUM',
        'NOTIFY_LLM_APPROVED',
        'REJECTED_BY_LLM',
        'REJECTED_LOW_SCORE',
        'FILTERED_OUT',
      ],
      required: true,
      index: true,
    },
    shouldNotify: {
      type: Boolean,
      required: true,
      index: true,
    },
    explanation: {
      type: String,
      required: true,
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

relevanceMatchSchema.index({ postId: 1, agentId: 1 }, { unique: true });
relevanceMatchSchema.index({ postId: 1, shouldNotify: 1, finalScore: -1 });
relevanceMatchSchema.index({ agentId: 1, createdAt: -1 });

export const RelevanceMatch = mongoose.model('RelevanceMatch', relevanceMatchSchema);
