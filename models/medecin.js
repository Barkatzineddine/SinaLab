const mongoose = require('mongoose');
const { profileFields } = require('./_profile');

const medecinSchema = new mongoose.Schema({ ...profileFields }, { timestamps: true });

// Patient.medecins is the single source of truth for the doctor-patient link.
medecinSchema.virtual('patients', { ref: 'Patient', localField: '_id', foreignField: 'medecins' });

module.exports = mongoose.model('Medecin', medecinSchema);
