const mongoose = require('mongoose');
const { Schema } = mongoose;

const messageSchema = new Schema({
    content: { type: String, required: true, trim: true, maxlength: 2000 },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    to: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    readAt: { type: Date, default: null },
}, { timestamps: true });

// One conversation in date order, and the unread counters.
messageSchema.index({ owner: 1, to: 1, createdAt: -1 });
messageSchema.index({ to: 1, readAt: 1 });

module.exports = mongoose.model('Message', messageSchema);
