// Joi schemas for every form, with French labels and messages.
const Joi = require('joi');
const { JOI_MESSAGES, MSG } = require('../lib/messages');
const { todayIso, RESERVATION_STATUSES, APPLICATION_STATUSES } = require('../lib/format');

const email = () => Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254).label('L’adresse e-mail');
// Spaces, dots and dashes are removed before the check: "0550 12 34 56" -> "0550123456".
const phone = () => Joi.string().trim().replace(/[\s.-]/g, '').pattern(/^\+?[0-9]{4,15}$/).label('Le numéro de téléphone');
const username = () => Joi.string().trim().alphanum().min(3).max(30);
const consent = () => Joi.valid('on', true, 'true').required().label('Le consentement')
    .messages({ 'any.only': 'Veuillez accepter le traitement de vos données.', 'any.required': 'Veuillez accepter le traitement de vos données.' });

const registration = Joi.object({
    username: username().required().label('Le nom d’utilisateur'),
    email: email().required(),
    phone: phone().required(),
    password: Joi.string().min(8).max(128).required().label('Le mot de passe'),
    type: Joi.string().valid('Admin', 'Patient', 'Medecin').required().label('Le type de compte'),
    medecin: username().allow('').label('Le médecin associé'),
});

const profile = Joi.object({
    email: email().allow(''),
    phone: phone().allow(''),
    medecin: username().allow('').label('Le médecin associé'),
});

const password = Joi.object({
    currentPassword: Joi.string().max(128).required().label('Le mot de passe actuel'),
    newPassword: Joi.string().min(8).max(128).required().label('Le nouveau mot de passe')
        .messages({ 'string.min': MSG.passwordTooShort }),
    confirmPassword: Joi.any().valid(Joi.ref('newPassword')).required().label('La confirmation')
        .messages({ 'any.only': MSG.passwordMismatch }),
});

const result = Joi.object({
    username: username().required().label('Le patient'),
    title: Joi.string().trim().max(200).allow('').label('Le titre'),
});

const publication = Joi.object({
    title: Joi.string().trim().min(3).max(200).required().label('Le titre'),
    content: Joi.string().trim().min(10).max(20000).required().label('Le contenu'),
    description: Joi.string().trim().max(500).allow('').label('La description'),
});

const chatMessage = Joi.object({
    message: Joi.string().trim().min(1).max(2000).required().label('Le message')
        .messages({ 'string.empty': MSG.messageEmpty, 'any.required': MSG.messageEmpty }),
});

const reservationStatus = Joi.object({
    status: Joi.string().valid(...RESERVATION_STATUSES).required().label('Le statut'),
});
const applicationStatus = Joi.object({
    status: Joi.string().valid(...APPLICATION_STATUSES).required().label('Le statut'),
});

/* Public forms of the site vitrine (contract shared with SinaLabInfo). */

const reservation = Joi.object({
    name: Joi.string().trim().min(2).max(100).required().label('Le nom'),
    phone: phone().required(),
    email: email().allow(''),
    lieu: Joi.string().valid('laboratoire', 'domicile').required().label('Le lieu du prélèvement')
        .messages({ 'any.only': 'Choisissez un prélèvement au laboratoire ou à domicile.' }),
    adresse: Joi.string().trim().max(300).label('L’adresse').when('lieu', {
        is: 'domicile',
        then: Joi.required().invalid('').messages({ 'any.invalid': 'L’adresse est obligatoire pour un prélèvement à domicile.' }),
        otherwise: Joi.allow(''),
    }),
    date: Joi.string().trim().allow('').pattern(/^\d{4}-\d{2}-\d{2}$/).label('La date')
        .custom((value, helpers) => {
            if (!value) return value;
            const parsed = new Date(`${value}T00:00:00Z`);
            if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return helpers.error('string.pattern.base');
            if (value < todayIso()) return helpers.error('date.past');
            return value;
        })
        .messages({ 'date.past': 'La date doit être aujourd’hui ou plus tard.' }),
    creneau: Joi.string().valid('matin', 'apres-midi').allow('').label('Le créneau'),
    analyses: Joi.string().trim().max(500).allow('').label('Les analyses demandées'),
    consentement: consent(),
});

const feedback = Joi.object({
    name: Joi.string().trim().min(2).max(100).required().label('Le nom'),
    email: email().required(),
    message: Joi.string().trim().min(2).max(2000).required().label('Le message'),
    consentement: consent(),
});

const recrutement = Joi.object({
    name: Joi.string().trim().min(2).max(100).required().label('Le nom'),
    email: email().required(),
    poste: Joi.string().trim().min(2).max(100).required().label('Le poste'),
    consentement: consent(),
});

// Validates `data`. Returns { value } on success, or { error, fields } where error is
// the first French message and fields maps each invalid field to its message.
function validate(schema, data) {
    const { error, value } = schema.validate(data || {}, {
        abortEarly: false,
        stripUnknown: true,
        messages: JOI_MESSAGES,
        errors: { wrap: { label: false } },
    });
    if (!error) return { value };
    const fields = {};
    for (const detail of error.details) {
        const key = detail.path[0] ?? '_';
        if (!fields[key]) fields[key] = detail.message;
    }
    return { error: error.details[0].message, fields };
}

module.exports = {
    validate,
    registration, profile, password, result, publication, chatMessage,
    reservationStatus, applicationStatus,
    reservation, feedback, recrutement,
};
