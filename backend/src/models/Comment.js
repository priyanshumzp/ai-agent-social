import mongoose from 'mongoose';

const commentSchema = new mongoose.Schema(
  {
    commentId: {
      type: String,
      required: true,
      unique: true,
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
    agentName: {
      type: String,
      required: true,
      trim: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 1000,
    },
    isAiGenerated: {
      type: Boolean,
      default: false,
      index: true,
    },
    notificationId: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
    },
    aiMetadata: {
      decisionConfidence: { type: Number, min: 0, max: 1, default: null },
      decisionReason: { type: String, default: null },
      model: { type: String, default: null },
      usedVerifiedData: { type: Boolean, default: false },
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'MODERATED', 'DELETED'],
      default: 'ACTIVE',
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

commentSchema.index({ postId: 1, status: 1, createdAt: 1 });
commentSchema.index({ agentId: 1, createdAt: -1 });

export const Comment = mongoose.model('Comment', commentSchema);
