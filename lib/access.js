// Access control: role guards and "who may see what" rules.
const Admin = require('../models/admin');
const Medecin = require('../models/medecin');
const Patient = require('../models/patient');
const { MSG } = require('./messages');
const { wantsJson } = require('./http');

const PROFILE_MODELS = { Admin, Medecin, Patient };

// Profile document (Admin, Medecin or Patient) of a logged-in user, or null.
async function profileOf(user) {
    const Model = user && PROFILE_MODELS[user.type];
    return Model ? Model.findOne({ username: user.username }) : null;
}

// Who may talk to whom: admins with everyone, doctors with admins and their patients,
// patients with admins and their doctors.
async function canChat(user, peer) {
    if (!user || !peer || peer._id.equals(user._id)) return false;
    if (user.type === 'Admin' || peer.type === 'Admin') return true;
    const pair = [user.type, peer.type].sort().join('/');
    if (pair !== 'Medecin/Patient') return false;
    const [doctorName, patientName] = user.type === 'Medecin' ? [user.username, peer.username] : [peer.username, user.username];
    const medecin = await Medecin.findOne({ username: doctorName }, '_id');
    if (!medecin) return false;
    return Boolean(await Patient.exists({ username: patientName, medecins: medecin._id }));
}

// Admins see every result, patients only their own, doctors those of their patients.
// `result.owner` must be populated.
async function canAccessResult(user, result) {
    if (user.type === 'Admin') return true;
    if (!result.owner) return false;
    if (user.type === 'Patient') return result.owner.username === user.username;
    if (user.type === 'Medecin') {
        const medecin = await Medecin.findOne({ username: user.username }, '_id');
        return Boolean(medecin && result.owner.medecins.some((id) => id.equals(medecin._id)));
    }
    return false;
}

// Sends the refusal in the format the client expects.
function refuse(req, res, { status, message, redirect }) {
    if (wantsJson(req)) return res.status(status).json({ ok: false, error: status === 401 ? 'connexion' : 'acces', message });
    req.flash('error', message);
    return res.redirect(redirect);
}

const isLoggedIn = (req, res, next) => {
    if (req.isAuthenticated()) return next();
    refuse(req, res, { status: 401, message: MSG.mustLogin, redirect: '/sign-in' });
};

const isLoggedOut = (req, res, next) => {
    if (!req.isAuthenticated()) return next();
    req.flash('error', MSG.alreadyLoggedIn);
    res.redirect('/');
};

// Anonymous visitors go to the sign-in page, other roles back to their home page.
const requireRole = (roles, message = MSG.denied) => (req, res, next) => {
    if (!req.isAuthenticated()) return refuse(req, res, { status: 401, message: MSG.mustLogin, redirect: '/sign-in' });
    if (roles.includes(req.user.type)) return next();
    refuse(req, res, { status: 403, message, redirect: '/' });
};

const isAdmin = requireRole(['Admin'], MSG.adminOnly);
const isPatient = requireRole(['Patient'], MSG.patientOnly);
const isStaff = requireRole(['Admin', 'Medecin'], MSG.staffOnly);

// The first id in the URL must be the logged-in user (chat routes).
const isUser = (req, res, next) => {
    if (req.isAuthenticated() && req.params.id1 === req.user._id.toString()) return next();
    refuse(req, res, { status: 403, message: MSG.denied, redirect: '/' });
};

module.exports = {
    PROFILE_MODELS, profileOf, canChat, canAccessResult,
    isLoggedIn, isLoggedOut, requireRole, isAdmin, isPatient, isStaff, isUser,
};
