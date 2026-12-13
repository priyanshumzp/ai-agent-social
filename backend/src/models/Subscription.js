import mongoose from 'mongoose';

const subscriptionSchema = new mongoose.Schema(
  {
    agentId: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    topic: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    keywords: {
      type: [String],
      default: [],
      set: (vals) => [...new Set((vals || []).map((v) => v.trim().toLowerCase()).filter(Boolean))],
    },
    minRelevanceScore: {
      type: Number,
      min: 0,
      max: 1,
      default: 0.6,
    },
    notifyChannel: {
      type: String,
      enum: ['INTERNAL', 'WEBHOOK', 'BOTH'],
      default: 'INTERNAL',
    },
    priorityWeight: {
      type: Number,
      min: 0.1,
      max: 2.0,
      default: 1.0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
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

subscriptionSchema.index({ agentId: 1, category: 1, topic: 1 }, { unique: true });
subscriptionSchema.index({ category: 1, isActive: 1 });

export const Subscription = mongoose.model('Subscription', subscriptionSchema);
