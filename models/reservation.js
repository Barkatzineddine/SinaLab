const mongoose = require('mongoose');
const { Schema } = mongoose;
const { normalizePhone, RESERVATION_STATUSES } = require('../lib/format');

// Appointment request sent from the public site.
const reservationSchema = new Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, required: true, trim: true, maxlength: 20, set: normalizePhone },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    lieu: { type: String, enum: ['laboratoire', 'domicile'], required: true },
    adresse: { type: String, trim: true, maxlength: 300 },
    // Requested day (stored at 00:00 UTC) and time slot, both optional.
    date: { type: Date },
    creneau: { type: String, enum: ['matin', 'apres-midi'] },
    analyses: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: RESERVATION_STATUSES, default: 'nouvelle', index: true },
    handledBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

reservationSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Reservation', reservationSchema);
