// Account life cycle: creation (User + profile), deletion with cascade, first admin.
const User = require('../models/user');
const Medecin = require('../models/medecin');
const Patient = require('../models/patient');
const Result = require('../models/result');
const Message = require('../models/message');
const { PROFILE_MODELS } = require('./access');
const { DIRS, DEFAULT_PHOTO } = require('./config');
const { removeFile } = require('./files');
const { MSG } = require('./messages');

// Error with a French message that can be shown to the admin as is.
class AccountError extends Error {
    constructor(message) {
        super(message);
        this.name = 'AccountError';
        this.expose = true;
    }
}

const isDuplicateKey = (err) => err && (err.code === 11000 || err.name === 'UserExistsError');

// Creates the profile first and the login account second, so a failure never leaves
// a User without a profile (which could log in but not use the application).
async function createAccount({ username, email, password, type, phone, medecin }) {
    const Model = PROFILE_MODELS[type];
    if (!Model) throw new AccountError(MSG.badRequest);
    email = String(email).trim().toLowerCase();

    // Uniqueness of username and email, in User and in every profile collection.
    const taken = await Promise.all([
        User.exists({ $or: [{ username }, { email }] }),
        ...Object.values(PROFILE_MODELS).map((M) => M.exists({ $or: [{ username }, { email }] })),
    ]);
    if (taken.some(Boolean)) throw new AccountError(MSG.accountExists);

    let doctor = null;
    if (type === 'Patient' && medecin) {
        doctor = await Medecin.findOne({ username: medecin }, '_id');
        if (!doctor) throw new AccountError(MSG.doctorUnknown);
    }

    let profile;
    try {
        profile = await new Model({ username, email, phone, ...(doctor && { medecins: [doctor._id] }) }).save();
    } catch (err) {
        if (isDuplicateKey(err)) throw new AccountError(MSG.accountExists);
        throw err;
    }
    try {
        const user = await User.register(new User({ username, email, type }), password);
        return { user, profile };
    } catch (err) {
        await Model.deleteOne({ _id: profile._id }); // roll back: no orphan profile either
        if (isDuplicateKey(err)) throw new AccountError(MSG.accountExists);
        throw err;
    }
}

// Deletes an account and everything that belongs to it: results and their files,
// chat messages, doctor-patient links, profile photo, profile and User.
// Returns the deleted profile, or null when nothing matched.
async function deleteAccount(username) {
    const user = await User.findOne({ username });
    const type = user?.type || (await Patient.exists({ username }) ? 'Patient' : (await Medecin.exists({ username }) ? 'Medecin' : null));
    const Model = PROFILE_MODELS[type];
    const profile = Model ? await Model.findOne({ username }) : null;
    if (!user && !profile) return null;

    if (profile && type === 'Patient') {
        const results = await Result.find({ owner: profile._id }, 'path').lean();
        for (const r of results) removeFile(DIRS.results, r.path);
        await Result.deleteMany({ owner: profile._id });
    }
    if (profile && type === 'Medecin') {
        await Patient.updateMany({ medecins: profile._id }, { $pull: { medecins: profile._id } });
    }
    if (user) await Message.deleteMany({ $or: [{ owner: user._id }, { to: user._id }] });

    for (const photo of [profile?.photo, user?.photo]) {
        if (photo && photo !== DEFAULT_PHOTO) removeFile(DIRS.users, photo);
    }
    if (profile) await Model.deleteOne({ _id: profile._id });
    if (user) await User.deleteOne({ _id: user._id });
    return profile || user;
}

// Creates the first admin from environment variables, only when no admin exists.
// There is deliberately no default password.
async function initializeAdmin() {
    if (await PROFILE_MODELS.Admin.exists({})) return;

    const { ADMIN_USERNAME: username, ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
    if (!username || !email || !password) {
        console.warn('No admin account yet: set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD to create one.');
        return;
    }
    if (password.length < 12) {
        console.warn('ADMIN_PASSWORD must be at least 12 characters: no admin created.');
        return;
    }
    try {
        await createAccount({ username, email, password, type: 'Admin' });
    } catch (err) {
        if (!(err instanceof AccountError)) throw err;
        console.warn(`Admin account "${username}" not created: username or email already used.`);
        return;
    }
    console.log(`Admin account "${username}" created.`);
}

module.exports = { AccountError, createAccount, deleteAccount, initializeAdmin };
