const Joi = require('joi');

const schema = Joi.object({
    username: Joi.string().alphanum().min(3).max(30).required(),
    email: Joi.string().email({ minDomainSegments: 2, tlds: { allow: false } }).max(254).required(),
    phone: Joi.number().integer().min(0).max(999999999999999).required(),
    password: Joi.string().min(8).max(128).required(),
    type: Joi.string().valid("Admin", "Patient", "Medecin").required(),
    medecin: Joi.string().alphanum().min(3).max(30).allow(''),
});

module.exports.registrations = schema;
