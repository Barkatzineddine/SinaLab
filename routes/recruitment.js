// Job applications: public form of the site vitrine, admin list and files.
const express = require('express');
const Recrutement = require('../models/recrutement');
const { isAdmin } = require('../lib/access');
const { DIRS, ALLOWED } = require('../lib/config');
const { checkUpload, saveUpload, removeFile, sendStoredFile, downloadName } = require('../lib/files');
const { isId, paginate, pageNumber, searchRegex, toText, wantsJson, backTo } = require('../lib/http');
const { publicFormLimiter } = require('../lib/security');
const { publicSuccess, publicFailure } = require('../lib/publicForms');
const { APPLICATION_STATUSES, LABELS } = require('../lib/format');
const { audit } = require('../lib/audit');
const { MSG, PUBLIC_MSG } = require('../lib/messages');
const schemas = require('../schemas');

const router = express.Router();
const FILE_LABELS = { cv: 'CV', ldm: 'Lettre de motivation' };
const FILE_MESSAGES = {
    missing: 'Ce fichier est obligatoire.',
    multiple: 'Un seul fichier est accepté.',
    type: 'Formats acceptés : PDF, DOC ou DOCX.',
    size: PUBLIC_MSG.taille,
};

/* public form */

router.post('/recrutement', publicFormLimiter, async (req, res) => {
    const files = { cv: req.files?.cv, ldm: req.files?.ldm };
    const problems = {
        cv: checkUpload(files.cv, ALLOWED.document),
        ldm: checkUpload(files.ldm, ALLOWED.document),
    };
    const fileFields = Object.fromEntries(Object.entries(problems).filter(([, p]) => p).map(([k, p]) => [k, FILE_MESSAGES[p]]));
    if (Object.values(problems).includes('size')) {
        return publicFailure(req, res, 'recrutement', 'taille', { fields: fileFields });
    }

    // "profession" is the field name used by the 2023 version of the public form.
    const body = { ...req.body, poste: req.body.poste || req.body.profession };
    const { value, error, fields } = schemas.validate(schemas.recrutement, body);
    if (error) return publicFailure(req, res, 'recrutement', 'validation', { message: error, fields });
    if (Object.keys(fileFields).length) return publicFailure(req, res, 'recrutement', 'fichiers', { fields: fileFields });

    const cv = await saveUpload(files.cv, DIRS.cv, ALLOWED.document);
    const ldm = await saveUpload(files.ldm, DIRS.ldm, ALLOWED.document);
    try {
        await Recrutement.create({
            name: value.name,
            email: value.email,
            poste: value.poste,
            cv: cv.name,
            cvName: cv.originalName,
            ldm: ldm.name,
            ldmName: ldm.originalName,
        });
    } catch (err) {
        removeFile(DIRS.cv, cv.name);
        removeFile(DIRS.ldm, ldm.name);
        throw err;
    }
    publicSuccess(req, res, 'recrutement');
});

/* admin */

router.get('/recrutement', isAdmin, async (req, res) => {
    const q = toText(req.query.q, 50);
    const status = APPLICATION_STATUSES.includes(req.query.status) ? req.query.status : '';
    const rx = searchRegex(q);
    const filter = {
        ...(status && { status }),
        ...(rx && { $or: [{ name: rx }, { email: rx }, { poste: rx }] }),
    };
    const pagination = await paginate(Recrutement, filter, { page: pageNumber(req) });
    res.render('recrutement', { recrutements: pagination.items, pagination, q, status, statuses: APPLICATION_STATUSES });
});

router.get('/recrutement/:id', isAdmin, async (req, res) => {
    const { id } = req.params;
    const recru = isId(id) ? await Recrutement.findById(id).lean() : null;
    if (!recru) {
        req.flash('error', MSG.applicationNotFound);
        return res.redirect('/recrutement');
    }
    res.render('recru', { recru, statuses: APPLICATION_STATUSES });
});

async function sendApplicationFile(req, res, field, download) {
    const { id } = req.params;
    const recru = isId(id) ? await Recrutement.findById(id).lean() : null;
    if (!recru) {
        req.flash('error', MSG.applicationNotFound);
        return res.redirect('/recrutement');
    }
    // e.g. "CV - Amel Bensaïd.pdf"
    const filename = downloadName(`${FILE_LABELS[field]} - ${recru.name}`, recru[field], field);
    sendStoredFile(res, field === 'cv' ? DIRS.cv : DIRS.ldm, recru[field], { download, filename });
}

for (const field of ['cv', 'ldm']) {
    router.get(`/recrutement/${field}/:id`, isAdmin, (req, res) => sendApplicationFile(req, res, field, false));
    router.get(`/recrutement/${field}/:id/download`, isAdmin, (req, res) => sendApplicationFile(req, res, field, true));
    // Older views download with a POST form.
    router.post(`/recrutement/${field}/:id`, isAdmin, (req, res) => sendApplicationFile(req, res, field, true));
}

router.patch('/recrutement/:id/status', isAdmin, async (req, res) => {
    const { id } = req.params;
    const { value, error } = schemas.validate(schemas.applicationStatus, req.body);
    const recru = !error && isId(id) ? await Recrutement.findByIdAndUpdate(id, { status: value.status }, { returnDocument: 'after' }) : null;
    const message = error ? MSG.invalidStatus : (recru ? MSG.applicationStatus(LABELS.applicationStatus[recru.status]) : MSG.applicationNotFound);
    if (recru) await audit(req, 'application_status', `${recru.name} : ${recru.status}`);
    if (wantsJson(req)) {
        return recru ? res.json({ ok: true, status: recru.status, message }) : res.status(error ? 400 : 404).json({ ok: false, message });
    }
    req.flash(recru ? 'success' : 'error', message);
    res.redirect(backTo(req, '/recrutement'));
});

router.delete('/recrutement/:id', isAdmin, async (req, res) => {
    const { id } = req.params;
    const recru = isId(id) ? await Recrutement.findByIdAndDelete(id) : null;
    if (recru) {
        removeFile(DIRS.cv, recru.cv);
        removeFile(DIRS.ldm, recru.ldm);
        await audit(req, 'delete_application', recru.name);
        req.flash('success', MSG.applicationDeleted);
    } else {
        req.flash('error', MSG.applicationNotFound);
    }
    res.redirect(backTo(req, '/recrutement'));
});

module.exports = router;
