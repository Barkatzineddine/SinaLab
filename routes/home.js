// Home page (dashboard by role) and the logged-in user's own profile and password.
const express = require('express');
const Patient = require('../models/patient');
const Medecin = require('../models/medecin');
const Result = require('../models/result');
const Message = require('../models/message');
const Reservation = require('../models/reservation');
const FeedBack = require('../models/feedBack');
const Recrutement = require('../models/recrutement');
const User = require('../models/user');
const { isLoggedIn, profileOf, PROFILE_MODELS } = require('../lib/access');
const { DIRS, ALLOWED, DEFAULT_PHOTO } = require('../lib/config');
const { checkUpload, saveUpload, removeFile } = require('../lib/files');
const { startOfMonth } = require('../lib/format');
const { audit } = require('../lib/audit');
const { MSG } = require('../lib/messages');
const schemas = require('../schemas');

const router = express.Router();
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

async function adminDashboard() {
    const [patients, medecins, newReservations, unreadFeedback, newApplications, resultsThisMonth, latestReservations] = await Promise.all([
        Patient.countDocuments(),
        Medecin.countDocuments(),
        Reservation.countDocuments({ status: 'nouvelle' }),
        FeedBack.countDocuments({ read: false }),
        Recrutement.countDocuments({ status: 'nouvelle' }),
        Result.countDocuments({ createdAt: { $gte: startOfMonth() } }),
        Reservation.find({}).sort({ createdAt: -1 }).limit(5).lean(),
    ]);
    return {
        stats: { patients, medecins, newReservations, unreadFeedback, newApplications, resultsThisMonth },
        latestReservations,
    };
}

async function doctorDashboard(user, medecin) {
    const patientIds = (await Patient.find({ medecins: medecin._id }, '_id').lean()).map((p) => p._id);
    const [recentResults, unreadMessages, latestResults] = await Promise.all([
        Result.countDocuments({ owner: { $in: patientIds }, createdAt: { $gte: new Date(Date.now() - WEEK_MS) } }),
        Message.countDocuments({ to: user._id, readAt: null }),
        Result.find({ owner: { $in: patientIds } }).sort({ createdAt: -1 }).limit(5).populate('owner', 'username').lean(),
    ]);
    return { stats: { patients: patientIds.length, recentResults, unreadMessages }, latestResults };
}

async function patientDashboard(user, patient) {
    const [results, lastResult, unreadMessages, medecins] = await Promise.all([
        Result.countDocuments({ owner: patient._id }),
        Result.findOne({ owner: patient._id }).sort({ createdAt: -1 }).lean(),
        Message.countDocuments({ to: user._id, readAt: null }),
        Medecin.find({ _id: { $in: patient.medecins } }, 'username email phone photo').sort({ username: 1 }).lean(),
    ]);
    return { stats: { results, unreadMessages }, lastResult, medecins };
}

router.get('/', isLoggedIn, async (req, res, next) => {
    const theUser = await profileOf(req.user);
    if (!theUser) {
        // A login without profile cannot use the application: sign out instead of crashing.
        return req.logout((err) => {
            if (err) return next(err);
            req.flash('error', MSG.profileMissing);
            res.redirect('/sign-in');
        });
    }
    let data = {};
    if (req.user.type === 'Admin') data = await adminDashboard();
    else if (req.user.type === 'Medecin') data = await doctorDashboard(req.user, theUser);
    else data = await patientDashboard(req.user, theUser);
    res.render('home', { theUser, ...data });
});

/* profile */

async function renderProfilePage(view, req, res) {
    const theUser = await profileOf(req.user);
    if (!theUser) return res.redirect('/');
    // A patient can add a doctor from a list (current doctors are shown separately).
    let medecins = [];
    let myMedecins = [];
    if (view === 'updateProfile' && req.user.type === 'Patient') {
        [medecins, myMedecins] = await Promise.all([
            Medecin.find({ _id: { $nin: theUser.medecins } }, 'username').sort({ username: 1 }).lean(),
            Medecin.find({ _id: { $in: theUser.medecins } }, 'username email photo').sort({ username: 1 }).lean(),
        ]);
    }
    res.render(view, { theUser, medecins, myMedecins });
}

router.get('/updateProfile', isLoggedIn, (req, res) => renderProfilePage('updateProfile', req, res));
router.get('/updatePassword', isLoggedIn, (req, res) => renderProfilePage('updatePassword', req, res));

router.post('/updateProfile', isLoggedIn, async (req, res) => {
    const fail = (message) => {
        req.flash('error', message);
        res.redirect('/updateProfile');
    };
    const { value, error } = schemas.validate(schemas.profile, req.body);
    if (error) return fail(error);

    const profile = await profileOf(req.user);
    if (!profile) return res.redirect('/');
    const Model = PROFILE_MODELS[req.user.type];

    // Check everything before writing anything, so User and profile stay in sync.
    if (value.email && value.email !== profile.email) {
        const [userTaken, profileTaken] = await Promise.all([
            User.exists({ email: value.email, _id: { $ne: req.user._id } }),
            Model.exists({ email: value.email, _id: { $ne: profile._id } }),
        ]);
        if (userTaken || profileTaken) return fail(MSG.emailTaken);
    }

    let doctor = null;
    if (req.user.type === 'Patient' && value.medecin) {
        doctor = await Medecin.findOne({ username: value.medecin }, '_id');
        if (!doctor) return fail(MSG.doctorUnknown);
    }

    const photo = req.files?.photo;
    if (photo) {
        const problem = checkUpload(photo, ALLOWED.image);
        if (problem === 'size') return fail(MSG.fileTooLarge);
        if (problem) return fail(MSG.imageOnly);
    }
    const saved = photo ? await saveUpload(photo, DIRS.users, ALLOWED.image) : null;

    const userUpdate = {};
    if (value.email) userUpdate.email = value.email;
    if (saved) userUpdate.photo = `/photos/${saved.name}`;
    const previous = await User.findById(req.user._id, 'email photo').lean();

    await User.updateOne({ _id: req.user._id }, userUpdate);
    try {
        Object.assign(profile, userUpdate);
        if (value.phone) profile.phone = value.phone;
        if (doctor && !profile.medecins.some((id) => id.equals(doctor._id))) profile.medecins.push(doctor._id);
        await profile.save();
    } catch (err) {
        // Roll the login account back so both documents keep the same email and photo.
        await User.updateOne({ _id: req.user._id }, { email: previous.email, photo: previous.photo });
        if (saved) removeFile(DIRS.users, saved.name);
        if (err.code === 11000) return fail(MSG.emailTaken);
        throw err;
    }
    if (saved && previous.photo && previous.photo !== DEFAULT_PHOTO) removeFile(DIRS.users, previous.photo);

    req.flash('success', MSG.profileUpdated);
    res.redirect('/');
});

router.post('/updatePassword', isLoggedIn, async (req, res) => {
    const { value, error } = schemas.validate(schemas.password, req.body);
    if (error) {
        req.flash('error', error);
        return res.redirect('/updatePassword');
    }
    const user = await User.findById(req.user._id);
    try {
        await user.changePassword(value.currentPassword, value.newPassword);
    } catch {
        req.flash('error', MSG.wrongPassword);
        return res.redirect('/updatePassword');
    }
    await audit(req, 'password_change', req.user.username);
    req.flash('success', MSG.passwordUpdated);
    res.redirect('/');
});

module.exports = router;
