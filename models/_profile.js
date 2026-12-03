// Fields shared by the three profile models (Admin, Medecin, Patient).
// Authentication lives on User only; a profile is linked to its User by username.
const { normalizePhone } = require('../lib/format');
const { DEFAULT_PHOTO } = require('../lib/config');

const PHONE_PATTERN = /^\+?[0-9]{4,15}$/;

const profileFields = {
    username: { type: String, required: true, unique: true, trim: true, maxlength: 30 },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 254 },
    // Stored as a string so the leading 0 is kept. Not unique: relatives may share a number.
    // Older documents hold a number; Mongoose casts it to a string when reading.
    phone: { type: String, trim: true, maxlength: 20, set: normalizePhone, match: PHONE_PATTERN },
    photo: { type: String, default: DEFAULT_PHOTO },
};

module.exports = { profileFields, PHONE_PATTERN };
