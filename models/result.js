const mongoose = require('mongoose');
const { Schema } = mongoose;

const resultSchema = new Schema({
    // Title shown to the patient, e.g. "Bilan lipidique".
    name: { type: String, required: true, trim: true, maxlength: 200 },
    // Random file name inside results/.
    path: { type: String, required: true },
    owner: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
}, { timestamps: true });

resultSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Result', resultSchema);
