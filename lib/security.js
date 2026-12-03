// Security middleware: HTTP headers, cross-site request check, rate limits.
const { rateLimit } = require('express-rate-limit');
const { IS_PROD, FRONT_URL, LOGIN_RATE_LIMIT, PUBLIC_FORM_RATE_LIMIT } = require('./config');
const { MSG } = require('./messages');
const { wantsJson } = require('./http');
const { formOfRequest, publicFailure } = require('./publicForms');

const helmetOptions = {
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com', 'https://cdnjs.cloudflare.com', 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'data:', 'https://unpkg.com', 'https://cdnjs.cloudflare.com', 'https://fonts.gstatic.com'],
            imgSrc: ["'self'", 'data:', 'blob:'],
            connectSrc: ["'self'"],
            formAction: ["'self'"],
            frameAncestors: ["'none'"],
            objectSrc: ["'none'"],
            upgradeInsecureRequests: IS_PROD ? [] : null,
        },
    },
    // Publication images are shown on the public React site, which runs on another origin.
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // Helmet's default "no-referrer" makes Chrome send "Origin: null" on same-origin form
    // posts, which the check below cannot tell apart from a hostile sandboxed page.
    // "same-origin" keeps the real Origin on our own requests and still sends nothing to other sites.
    referrerPolicy: { policy: 'same-origin' },
};

// Cross-site request forgery: a logged-in browser only accepts state-changing requests
// coming from this site, plus the public forms of the React site.
const PUBLIC_FORMS = new Set(['/reservation', '/feedBack', '/recrutement']);
const FRONT_HOST = new URL(FRONT_URL).host;

function csrfOriginCheck(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !req.isAuthenticated()) return next();
    const publicForm = PUBLIC_FORMS.has(req.path);
    const fetchSite = req.get('sec-fetch-site');
    const origin = req.get('origin');
    const source = origin || req.get('referer');
    let allowed;
    if (origin === 'null') {
        // Opaque origin (sandboxed frame, or a browser hiding it): trust only the
        // browser's own Sec-Fetch-Site, and only for a same-origin request.
        allowed = fetchSite === 'same-origin';
    } else if (source) {
        let host;
        try { host = new URL(source).host; } catch { host = ''; }
        allowed = host === req.get('host') || (publicForm && host === FRONT_HOST);
    } else {
        // No Origin nor Referer: still refuse what the browser itself flags as cross-site.
        allowed = fetchSite !== 'cross-site' || publicForm;
    }
    if (allowed) return next();
    if (wantsJson(req)) return res.status(403).json({ ok: false, error: 'origine', message: MSG.crossSite });
    res.status(403).render('Error', { status: 403, title: 'Requête refusée', message: MSG.crossSite });
}

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: LOGIN_RATE_LIMIT,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
        req.flash('error', MSG.tooManyLogins);
        res.redirect('/sign-in');
    },
});

// Shared by the three public forms (per IP, per hour). Answers in the public-form format.
const publicFormLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: PUBLIC_FORM_RATE_LIMIT,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => publicFailure(req, res, formOfRequest(req) || 'feedback', 'quota'),
});

module.exports = { helmetOptions, PUBLIC_FORMS, csrfOriginCheck, loginLimiter, publicFormLimiter };
