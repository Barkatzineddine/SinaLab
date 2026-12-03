const Admin = require("./models/admin.js");
const User = require("./models/user.js");
const { registrations } = require("./schemas/registrations.js");

module.exports.isLogedIn = (req, res, next) => {
    if (!req.isAuthenticated()) {
        req.flash('error', 'sorry you must be authenticated');
        return res.redirect('/sign-in');
    }
    next();
};

// The first id in the URL must be the logged-in user (chat routes).
module.exports.isUser = (req, res, next) => {
    if (req.isAuthenticated() && req.params.id1 === req.user._id.toString()) {
        return next();
    }
    req.flash('error', 'sorry you cannot access');
    res.redirect('/');
};

module.exports.isAdmin = (req, res, next) => {
    if (req.isAuthenticated() && req.user.type === "Admin") {
        return next();
    }
    req.flash('error', 'cannot access you must be an admin');
    res.redirect('/');
};

module.exports.isPatient = (req, res, next) => {
    if (req.isAuthenticated() && req.user.type === "Patient") {
        return next();
    }
    req.flash('error', 'cannot access you must be a Patient');
    res.redirect('/');
};

// Creates the first admin from environment variables, only when no admin exists.
// There is deliberately no default password.
module.exports.initializeAdmin = async () => {
    if (await Admin.exists({})) return;

    const { ADMIN_USERNAME: username, ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
    if (!username || !email || !password) {
        console.warn("No admin account yet: set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD to create one.");
        return;
    }
    if (password.length < 12) {
        console.warn("ADMIN_PASSWORD must be at least 12 characters: no admin created.");
        return;
    }
    await User.register(new User({ username, email, type: "Admin" }), password);
    await new Admin({ username, email }).save();
    console.log(`Admin account "${username}" created.`);
};

module.exports.isLogedOut = (req, res, next) => {
    if (req.isAuthenticated()) {
        req.flash('error', 'sorry you are already loged in');
        return res.redirect('/');
    }
    next();
};

module.exports.validateRegistrations = (req, res, next) => {
    const { error, value } = registrations.validate(req.body, { stripUnknown: true });
    if (error) {
        req.flash("error", error.details[0].message);
        return res.redirect("/register");
    }
    req.body = value;
    next();
};
