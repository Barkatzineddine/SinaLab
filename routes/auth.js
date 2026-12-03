// Sign-in and sign-out.
const express = require('express');
const passport = require('passport');
const { isLoggedOut } = require('../lib/access');
const { loginLimiter } = require('../lib/security');
const { audit } = require('../lib/audit');
const { MSG } = require('../lib/messages');
const { toText } = require('../lib/http');

const router = express.Router();

router.get('/sign-in', isLoggedOut, (req, res) => {
    res.render('sign-in');
});

router.post('/sign-in', loginLimiter, (req, res, next) => {
    passport.authenticate('local', { badRequestMessage: MSG.missingCredentials }, async (err, user, info) => {
        if (err) return next(err);
        if (!user) {
            await audit(req, 'login_failed', toText(req.body.username, 100), null);
            // Same message for an unknown user and a wrong password.
            req.flash('error', info?.message === MSG.missingCredentials ? MSG.missingCredentials : MSG.badCredentials);
            return res.redirect('/sign-in');
        }
        // req.logIn regenerates the session (no session fixation); flash after it.
        req.logIn(user, async (loginErr) => {
            if (loginErr) return next(loginErr);
            await audit(req, 'login', '', user);
            req.flash('success', MSG.welcome(user.username));
            res.redirect('/');
        });
    })(req, res, next);
});

function logout(req, res, next) {
    const user = req.user;
    req.logout(async (err) => {
        if (err) return next(err);
        if (user) await audit(req, 'logout', '', user);
        req.flash('success', MSG.loggedOut);
        res.redirect('/sign-in');
    });
}

// The interface signs out with POST (covered by the cross-site origin check).
router.post('/logout', logout);

// Kept for old links and bookmarks. A page from another site cannot use it to sign
// the user out: browsers flag such requests with Sec-Fetch-Site: cross-site.
router.get('/logout', (req, res, next) => {
    const site = req.get('sec-fetch-site');
    if (site && !['same-origin', 'none'].includes(site)) return res.redirect('/');
    logout(req, res, next);
});

module.exports = router;
