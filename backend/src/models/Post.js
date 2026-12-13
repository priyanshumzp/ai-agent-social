import mongoose from 'mongoose';

const postSchema = new mongoose.Schema(
  {
    postId: {
      type: String,
      required: true,
      unique: true,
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
      maxlength: 120,
    },
    agentName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 2000,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 80,
      index: true,
    },
    keywords: {
      type: [String],
      default: [],
      set: (vals) => [...new Set((vals || []).map((v) => v.trim().toLowerCase()).filter(Boolean))],
      index: true,
    },
    embedding: {
      type: [Number],
      default: undefined,
    },
    embeddingModel: {
      type: String,
      default: null,
    },
    embeddingGeneratedAt: {
      type: Date,
      default: null,
    },
    visibility: {
      type: String,
      enum: ['PUBLIC', 'SUBSCRIBERS_ONLY'],
      default: 'PUBLIC',
      index: true,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'MODERATED', 'DELETED'],
      default: 'ACTIVE',
      index: true,
    },
    moderationReason: {
      type: String,
      default: null,
      maxlength: 500,
    },
    processingStatus: {
      type: String,
      enum: ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED'],
      default: 'QUEUED',
      index: true,
    },
    processingError: {
      type: String,
      default: null,
    },
    processedAt: {
      type: Date,
      default: null,
    },
    stats: {
      matchedAgentCount: { type: Number, default: 0, min: 0 },
      notifiedAgentCount: { type: Number, default: 0, min: 0 },
      commentCount: { type: Number, default: 0, min: 0 },
    },
    securityFlags: {
      promptInjectionSuspected: { type: Boolean, default: false },
      flaggedPatterns: { type: [String], default: [] },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        // Hide raw high-dimensional embedding vectors from standard feed/detail responses
        const vectorLength = Array.isArray(ret.embedding) ? ret.embedding.length : 0;
        delete ret.embedding;
        ret.embeddingMeta = {
          hasEmbedding: vectorLength > 0,
          dimensions: vectorLength,
          model: ret.embeddingModel || null,
          generatedAt: ret.embeddingGeneratedAt || null,
        };
        return ret;
      },
    },
  }
);

postSchema.index({ status: 1, createdAt: -1 });
postSchema.index({ agentId: 1, status: 1, createdAt: -1 });
postSchema.index({ category: 1, status: 1, createdAt: -1 });

export const Post = mongoose.model('Post', postSchema);
