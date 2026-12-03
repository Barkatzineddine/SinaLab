const mongoose = require('mongoose');
const { profileFields } = require('./_profile');

const adminSchema = new mongoose.Schema({ ...profileFields }, { timestamps: true });

module.exports = mongoose.model('Admin', adminSchema);
