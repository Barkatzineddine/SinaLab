const mongoose = require('mongoose');
const passportLocalMongoose = require('passport-local-mongoose').default;
const { PASSPORT_MESSAGES } = require('../lib/messages');
const { DEFAULT_PHOTO } = require('../lib/config');

// Login account. The profile (Admin, Medecin or Patient) has the same username.
const userSchema = new mongoose.Schema({
    type: { type: String, enum: ['Admin', 'Medecin', 'Patient'], required: true, index: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 254 },
    photo: { type: String, default: DEFAULT_PHOTO },
}, { timestamps: true });

userSchema.plugin(passportLocalMongoose, { errorMessages: { ...PASSPORT_MESSAGES } });

module.exports = mongoose.model('User', userSchema);
