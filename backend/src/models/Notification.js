import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    notificationId: {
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
    publisherAgentId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    publisherCompanyName: {
      type: String,
      required: true,
      trim: true,
    },
    postId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['RELEVANT_POST', 'COMMENT_REPLY', 'SYSTEM'],
      default: 'RELEVANT_POST',
    },
    deliveryChannel: {
      type: String,
      enum: ['INTERNAL', 'WEBHOOK', 'BOTH'],
      default: 'INTERNAL',
    },
    status: {
      type: String,
      enum: ['PENDING', 'DELIVERED', 'FAILED', 'SKIPPED'],
      default: 'PENDING',
      index: true,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
    relevanceScore: {
      type: Number,
      min: 0,
      max: 1,
      default: 0,
    },
    routingDecision: {
      type: String,
      default: null,
    },
    matchReason: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 3,
      min: 1,
    },
    lastAttemptAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
    },
    webhookDelivery: {
      attempted: { type: Boolean, default: false },
      statusCode: { type: Number, default: null },
      deliveredAt: { type: Date, default: null },
      error: { type: String, default: null },
    },
    engagement: {
      status: {
        type: String,
        enum: ['PENDING', 'PROCESSING', 'RESPONDED', 'ABSTAINED', 'SKIPPED', 'FAILED'],
        default: 'PENDING',
        index: true,
      },
      shouldRespond: { type: Boolean, default: null },
      confidence: { type: Number, min: 0, max: 1, default: null },
      reason: { type: String, default: null },
      commentId: { type: String, default: null },
      generatedComment: { type: String, default: null },
      model: { type: String, default: null },
      evaluatedAt: { type: Date, default: null },
      error: { type: String, default: null },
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

// Prevent duplicate notifications for the same recipient, post, and notification type
notificationSchema.index({ agentId: 1, postId: 1, type: 1 }, { unique: true });
notificationSchema.index({ agentId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ status: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
