// Responses to the three public forms of the site vitrine (contract shared with SinaLabInfo).
// - "Accept: application/json" (fetch): JSON { ok, message } or { ok:false, error, message, fields }.
// - Otherwise (native form POST without JavaScript): redirect back to the public site.
// A public visitor is never sent to the back-office /sign-in page.
const { FRONT_URL } = require('./config');
const { PUBLIC_MSG } = require('./messages');
const { wantsJson } = require('./http');

const FORMS = {
    reservation: { path: '/reservation', success: '/reservation?envoye=1', message: PUBLIC_MSG.reservationOk },
    feedback: { path: '/', hash: '#contact', success: '/?avis=envoye#contact', message: PUBLIC_MSG.feedbackOk },
    recrutement: { path: '/recrutement/candidature', success: '/recrutement/candidature?envoye=1', message: PUBLIC_MSG.recrutementOk },
};

// Back-office path of each public form (also used by the CSRF origin check).
const FORM_BY_PATH = { '/reservation': 'reservation', '/feedback': 'feedback', '/recrutement': 'recrutement' };
const formOfRequest = (req) => FORM_BY_PATH[req.path.toLowerCase()];

const STATUS_BY_CODE = { validation: 400, fichiers: 400, taille: 413, quota: 429, serveur: 500 };

function publicSuccess(req, res, formName) {
    const form = FORMS[formName];
    if (wantsJson(req)) return res.status(200).json({ ok: true, message: form.message });
    res.redirect(303, `${FRONT_URL}${form.success}`);
}

// code: 'validation' | 'fichiers' | 'taille' | 'quota' | 'serveur'
function publicFailure(req, res, formName, code, { message, fields } = {}) {
    const form = FORMS[formName];
    const status = STATUS_BY_CODE[code] || 400;
    if (wantsJson(req)) {
        return res.status(status).json({ ok: false, error: code, message: message || PUBLIC_MSG[code], ...(fields && { fields }) });
    }
    res.redirect(303, `${FRONT_URL}${form.path}?erreur=${encodeURIComponent(code)}${form.hash || ''}`);
}

module.exports = { FORMS, formOfRequest, publicSuccess, publicFailure };
