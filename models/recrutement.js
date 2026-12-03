const mongoose = require('mongoose');
const { APPLICATION_STATUSES } = require('../lib/format');

// Job application sent from the public site.
const recrutementSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // Not required at schema level: applications received before 2026 have no email.
    // New applications are validated by schemas/index.js (email required).
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    // Called "profession" before 2026; lib/migrations.js copies the old field.
    poste: { type: String, required: true, trim: true, maxlength: 100 },
    // Random file names inside recrutements/cv and recrutements/ldm, plus the names sent by the applicant.
    cv: { type: String, required: true },
    cvName: { type: String, maxlength: 200 },
    ldm: { type: String, required: true },
    ldmName: { type: String, maxlength: 200 },
    status: { type: String, enum: APPLICATION_STATUSES, default: 'nouvelle', index: true },
}, { timestamps: true });

recrutementSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Recrutement', recrutementSchema);
