import mongoose from 'mongoose';

const agentFeedbackSchema = new mongoose.Schema(
  {
    feedbackId: {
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
    postId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    notificationId: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    feedbackType: {
      type: String,
      enum: ['OPENED', 'RESPONDED', 'IGNORED', 'POSITIVE', 'FALSE_POSITIVE', 'MISSED_MATCH'],
      required: true,
      index: true,
    },
    relevanceScoreAtTime: {
      type: Number,
      min: 0,
      max: 1,
      default: null,
    },
    notes: {
      type: String,
      default: null,
      maxlength: 500,
    },
    recordedBy: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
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

agentFeedbackSchema.index({ agentId: 1, category: 1, createdAt: -1 });
agentFeedbackSchema.index({ feedbackType: 1, createdAt: -1 });

export const AgentFeedback = mongoose.model('AgentFeedback', agentFeedbackSchema);
