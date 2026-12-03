const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const publiScheme = new Schema({
    title: {
        type: String,
        required: true
    },
    // File name inside the publications/ folder; the API turns it into a full URL.
    img: {
        type: String,
        default: 'default.jpg'
    },
    content: {
        type: String,
        required: true
    },
    description: {
        type: String,
        default: ""
    }
});

module.exports = mongoose.model("Publication", publiScheme);
