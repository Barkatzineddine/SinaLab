const mongoose = require('mongoose');

// Message sent from the contact form of the public site.
const feedBackSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    read: { type: Boolean, default: false, index: true },
}, { timestamps: true });

feedBackSchema.index({ createdAt: -1 });

module.exports = mongoose.model('FeedBack', feedBackSchema);
