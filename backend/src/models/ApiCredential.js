import mongoose from 'mongoose';

const apiCredentialSchema = new mongoose.Schema(
  {
    agentId: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    keyPrefix: {
      type: String,
      required: true,
      index: true,
    },
    keyHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'REVOKED'],
      default: 'ACTIVE',
      index: true,
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        delete ret.keyHash;
        return ret;
      },
    },
  }
);

apiCredentialSchema.index({ agentId: 1, status: 1 });

export const ApiCredential = mongoose.model('ApiCredential', apiCredentialSchema);
