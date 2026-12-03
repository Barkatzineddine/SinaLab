// Analysis results: upload (admin), patient list, view/download, deletion.
const express = require('express');
const path = require('path');
const Patient = require('../models/patient');
const Result = require('../models/result');
const { isAdmin, isPatient, isLoggedIn, canAccessResult } = require('../lib/access');
const { DIRS, ALLOWED } = require('../lib/config');
const { checkUpload, saveUpload, removeFile, sendStoredFile, downloadName } = require('../lib/files');
const { isId, paginate, pageNumber, searchRegex, toText } = require('../lib/http');
const { audit } = require('../lib/audit');
const { MSG } = require('../lib/messages');
const schemas = require('../schemas');

const router = express.Router();

/* admin: send a result */

router.get('/send-result', isAdmin, async (req, res) => {
    const q = toText(req.query.q, 50);
    const rx = searchRegex(q);
    let filter = {};
    if (rx) {
        const owners = await Patient.find({ username: rx }, '_id').lean();
        filter = { $or: [{ name: rx }, { owner: { $in: owners.map((p) => p._id) } }] };
    }
    const [pagination, patients] = await Promise.all([
        paginate(Result, filter, { page: pageNumber(req), populate: { path: 'owner', select: 'username' } }),
        Patient.find({}, 'username').sort({ username: 1 }).limit(1000).lean(),
    ]);
    res.render('send-result', { results: pagination.items, pagination, q, patients });
});

router.post('/send-result', isAdmin, async (req, res) => {
    const fail = (message) => {
        req.flash('error', message);
        res.redirect('/send-result');
    };
    const { value, error } = schemas.validate(schemas.result, req.body);
    if (error) return fail(error);
    const patient = await Patient.findOne({ username: value.username }, '_id username');
    if (!patient) return fail(MSG.patientUnknown);

    const problem = checkUpload(req.files?.result, ALLOWED.result);
    if (problem === 'missing') return fail(MSG.fileRequired);
    if (problem === 'size') return fail(MSG.fileTooLarge);
    if (problem) return fail(MSG.resultTypes);
    const saved = await saveUpload(req.files.result, DIRS.results, ALLOWED.result);

    const name = value.title || path.parse(saved.originalName).name || 'Résultat';
    await Result.create({ name, path: saved.name, owner: patient._id });
    await audit(req, 'send_result', `${patient.username} : ${name}`);
    req.flash('success', MSG.resultSent);
    res.redirect('/send-result');
});

/* patient: own results */

router.get('/results', isPatient, async (req, res) => {
    const patient = await Patient.findOne({ username: req.user.username }).lean();
    if (!patient) return res.redirect('/');
    const q = toText(req.query.q, 50);
    const rx = searchRegex(q);
    const pagination = await paginate(Result, { owner: patient._id, ...(rx && { name: rx }) }, { page: pageNumber(req) });
    res.render('results', { patient, results: pagination.items, pagination, q });
});

/* view and download */

async function sendResult(req, res, download) {
    const { id } = req.params;
    const result = isId(id) ? await Result.findById(id).populate('owner') : null;
    if (!result || !(await canAccessResult(req.user, result))) {
        req.flash('error', MSG.denied);
        return res.redirect('/');
    }
    sendStoredFile(res, DIRS.results, result.path, { download, filename: downloadName(result.name, result.path, 'resultat') });
}

router.get('/results/:id', isLoggedIn, (req, res) => sendResult(req, res, false));
router.get('/results/:id/download', isLoggedIn, (req, res) => sendResult(req, res, true));
// Older views download with a POST form.
router.post('/results/:id', isLoggedIn, (req, res) => sendResult(req, res, true));

router.delete('/results/:id', isLoggedIn, async (req, res) => {
    const { id } = req.params;
    const result = isId(id) ? await Result.findById(id).populate('owner', 'username') : null;
    const allowed = result && (req.user.type === 'Admin'
        || (req.user.type === 'Patient' && result.owner?.username === req.user.username));
    if (!allowed) {
        req.flash('error', MSG.denied);
        return res.redirect('/');
    }
    await Result.deleteOne({ _id: result._id });
    removeFile(DIRS.results, result.path);
    await audit(req, 'delete_result', `${result.owner?.username || '?'} : ${result.name}`);
    req.flash('success', MSG.resultDeleted);
    if (req.user.type !== 'Admin') return res.redirect('/results');
    res.redirect(result.owner ? `/patients/${result.owner._id}` : '/patients');
});

module.exports = router;
