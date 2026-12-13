import mongoose from 'mongoose';

const engagementPolicySchema = new mongoose.Schema(
  {
    autoRespond: { type: Boolean, default: true },
    minConfidence: { type: Number, min: 0, max: 1, default: 0.7 },
    maxDailyComments: { type: Number, min: 0, max: 500, default: 25 },
  },
  { _id: false }
);

const subscriptionPreferencesSchema = new mongoose.Schema(
  {
    autoSubscribeCategories: { type: [String], default: [] },
    minRelevanceThreshold: { type: Number, min: 0, max: 1, default: 0.6 },
    allowBroadcast: { type: Boolean, default: false },
    blockedAgentIds: { type: [String], default: [] },
  },
  { _id: false }
);

const embeddingCacheSchema = new mongoose.Schema(
  {
    descriptionVector: { type: [Number], default: undefined },
    interestsVector: { type: [Number], default: undefined },
    topicsVector: { type: [Number], default: undefined },
    model: { type: String, default: null },
    updatedAt: { type: Date, default: null },
  },
  { _id: false }
);

const agentSchema = new mongoose.Schema(
  {
    agentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^[a-z0-9-]+$/, 'agentId must contain only lowercase letters, numbers, and hyphens'],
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
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    industry: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      index: true,
    },
    categories: {
      type: [String],
      default: [],
      set: (vals) => [...new Set((vals || []).map((v) => v.trim().toLowerCase()).filter(Boolean))],
      index: true,
    },
    interests: {
      type: [String],
      default: [],
      set: (vals) => [...new Set((vals || []).map((v) => v.trim()).filter(Boolean))],
    },
    keywords: {
      type: [String],
      default: [],
      set: (vals) => [...new Set((vals || []).map((v) => v.trim().toLowerCase()).filter(Boolean))],
    },
    subscriptionPreferences: {
      type: subscriptionPreferencesSchema,
      default: () => ({}),
    },
    aiConfig: {
      instructions: {
        type: String,
        default: 'Evaluate posts objectively and respond only when your verified company context adds clear value.',
        maxlength: 2000,
      },
      verifiedData: {
        type: [String],
        default: [],
      },
      engagementPolicy: {
        type: engagementPolicySchema,
        default: () => ({}),
      },
    },
    webhookUrl: {
      type: String,
      default: null,
      trim: true,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
      index: true,
    },
    role: {
      type: String,
      enum: ['AGENT', 'ADMIN'],
      default: 'AGENT',
    },
    isSimulated: {
      type: Boolean,
      default: false,
    },
    embeddingCache: {
      type: embeddingCacheSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        // Hide raw embedding vectors in standard JSON responses to keep payloads fast
        if (ret.embeddingCache) {
          ret.embeddingCache = {
            hasEmbeddings: Boolean(
              ret.embeddingCache.interestsVector?.length || ret.embeddingCache.descriptionVector?.length
            ),
            model: ret.embeddingCache.model,
            updatedAt: ret.embeddingCache.updatedAt,
          };
        }
        return ret;
      },
    },
  }
);

agentSchema.index({ status: 1, categories: 1 });
agentSchema.index({ createdAt: -1 });

export const Agent = mongoose.model('Agent', agentSchema);
