const mongoose = require('mongoose');
const { Schema } = mongoose;

// Trail of sensitive actions, shown to admins on /journal. Entries expire after 180 days.
const AUDIT_ACTIONS = [
    'login', 'login_failed', 'logout', 'register', 'password_change',
    'delete_patient', 'unassign_patient', 'delete_medecin',
    'send_result', 'delete_result',
    'create_publication', 'update_publication', 'delete_publication',
    'reservation_status', 'delete_reservation', 'delete_feedback',
    'application_status', 'delete_application', 'stats_update',
];

const auditLogSchema = new Schema({
    actor: { type: Schema.Types.ObjectId, ref: 'User' },
    actorName: { type: String, maxlength: 100 },
    action: { type: String, enum: AUDIT_ACTIONS, required: true, index: true },
    target: { type: String, maxlength: 200 },
    ip: { type: String, maxlength: 64 },
}, { timestamps: true });

auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);
AuditLog.ACTIONS = AUDIT_ACTIONS;
module.exports = AuditLog;
