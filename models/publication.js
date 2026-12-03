const mongoose = require('mongoose');

const publicationSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 200 },
    // File name inside the publications/ folder; the API turns it into a full URL.
    img: { type: String, default: 'default.jpg' },
    content: { type: String, required: true, maxlength: 20000 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
}, { timestamps: true });

publicationSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Publication', publicationSchema);
