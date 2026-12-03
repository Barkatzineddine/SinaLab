const mongoose = require('mongoose');
const { profileFields } = require('./_profile');

const patientSchema = new mongoose.Schema({
    ...profileFields,
    medecins: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Medecin', index: true }],
}, { timestamps: true });

// Result.owner is the single source of truth for a patient's results.
patientSchema.virtual('results', { ref: 'Result', localField: '_id', foreignField: 'owner' });

module.exports = mongoose.model('Patient', patientSchema);
