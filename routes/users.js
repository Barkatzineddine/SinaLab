// Accounts: registration (admin), patient and doctor lists, details and deletion.
const express = require('express');
const Patient = require('../models/patient');
const Medecin = require('../models/medecin');
const Result = require('../models/result');
const { isAdmin, isStaff } = require('../lib/access');
const { createAccount, deleteAccount, AccountError } = require('../lib/accounts');
const { isId, paginate, pageNumber, searchRegex, toText, backTo } = require('../lib/http');
const { audit } = require('../lib/audit');
const { MSG } = require('../lib/messages');
const schemas = require('../schemas');

const router = express.Router();

// { $or: [...] } on username, email and phone for the ?q= search box.
function personSearch(q) {
    const rx = searchRegex(q);
    return rx ? { $or: [{ username: rx }, { email: rx }, { phone: rx }] } : {};
}

/* registration */

router.get('/register', isAdmin, async (req, res) => {
    const medecins = await Medecin.find({}, 'username').sort({ username: 1 }).lean();
    res.render('register', { medecins });
});

router.post('/register', isAdmin, async (req, res) => {
    const { value, error } = schemas.validate(schemas.registration, req.body);
    if (error) {
        req.flash('error', error);
        return res.redirect('/register');
    }
    try {
        await createAccount(value);
    } catch (err) {
        if (!(err instanceof AccountError)) throw err;
        req.flash('error', err.message);
        return res.redirect('/register');
    }
    await audit(req, 'register', `${value.type} ${value.username}`);
    req.flash('success', MSG.accountCreated);
    res.redirect('/');
});

/* patients */

router.get('/patients', isStaff, async (req, res) => {
    const q = toText(req.query.q, 50);
    let filter = personSearch(q);
    if (req.user.type === 'Medecin') {
        const medecin = await Medecin.findOne({ username: req.user.username }, '_id');
        filter = { $and: [{ medecins: medecin ? medecin._id : null }, filter] };
    }
    const pagination = await paginate(Patient, filter, {
        page: pageNumber(req),
        sort: { username: 1 },
        populate: { path: 'medecins', select: 'username' },
    });
    res.render('patients', { patients: pagination.items, pagination, q });
});

router.get('/patients/:id', isStaff, async (req, res) => {
    const { id } = req.params;
    const patient = isId(id) ? await Patient.findById(id).populate('medecins', 'username email phone photo') : null;
    const allowed = patient && (req.user.type === 'Admin' || patient.medecins.some((m) => m.username === req.user.username));
    if (!allowed) {
        req.flash('error', MSG.denied);
        return res.redirect('/');
    }
    const results = await Result.find({ owner: patient._id }).sort({ createdAt: -1 }).lean();
    res.render('patient', { patient, results });
});

router.delete('/patients/:id', isStaff, async (req, res) => {
    const { id } = req.params;
    const patient = isId(id) ? await Patient.findById(id) : null;
    if (!patient) {
        req.flash('error', MSG.notFound);
        return res.redirect('/patients');
    }
    if (req.user.type === 'Admin') {
        await deleteAccount(patient.username);
        await audit(req, 'delete_patient', patient.username);
        req.flash('success', MSG.patientDeleted);
    } else {
        // A doctor only removes the patient from their own list.
        const medecin = await Medecin.findOne({ username: req.user.username }, '_id');
        if (!medecin || !patient.medecins.some((m) => m.equals(medecin._id))) {
            req.flash('error', MSG.denied);
            return res.redirect('/patients');
        }
        await Patient.updateOne({ _id: patient._id }, { $pull: { medecins: medecin._id } });
        await audit(req, 'unassign_patient', patient.username);
        req.flash('success', MSG.patientUnassigned);
    }
    res.redirect(backTo(req, '/patients'));
});

/* doctors */

router.get('/medecins', isAdmin, async (req, res) => {
    const q = toText(req.query.q, 50);
    const pagination = await paginate(Medecin, personSearch(q), { page: pageNumber(req), sort: { username: 1 } });
    // Number of patients of each doctor on this page.
    const counts = await Patient.aggregate([
        { $match: { medecins: { $in: pagination.items.map((m) => m._id) } } },
        { $unwind: '$medecins' },
        { $group: { _id: '$medecins', n: { $sum: 1 } } },
    ]);
    const patientCounts = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
    res.render('medecins', { medecins: pagination.items, pagination, q, patientCounts });
});

router.get('/medecins/:id', isAdmin, async (req, res) => {
    const { id } = req.params;
    const medecin = isId(id) ? await Medecin.findById(id).lean() : null;
    if (!medecin) {
        req.flash('error', MSG.doctorNotFound);
        return res.redirect('/medecins');
    }
    const patients = await Patient.find({ medecins: medecin._id }).sort({ username: 1 }).lean();
    res.render('medecin', { medecin, patients });
});

router.delete('/medecins/:id', isAdmin, async (req, res) => {
    const { id } = req.params;
    const medecin = isId(id) ? await Medecin.findById(id, 'username') : null;
    if (medecin) {
        await deleteAccount(medecin.username);
        await audit(req, 'delete_medecin', medecin.username);
        req.flash('success', MSG.doctorDeleted);
    } else {
        req.flash('error', MSG.doctorNotFound);
    }
    res.redirect(backTo(req, '/medecins'));
});

module.exports = router;
