import { Schema, model } from "mongoose";

const auditLogSchema = new Schema(
  {
    actorUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    actorRole: { type: String, enum: ["admin", "client"], required: true },
    clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
    action: { type: String, required: true, maxlength: 100 },
    entityType: { type: String, required: true, maxlength: 80 },
    entityId: { type: Schema.Types.ObjectId, default: null },
    details: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: "timestamp", updatedAt: false } },
);

auditLogSchema.index({ clientId: 1, timestamp: -1 });
auditLogSchema.index({ actorUserId: 1, timestamp: -1 });

export const AuditLog = model("AuditLog", auditLogSchema);
