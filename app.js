// SinaLab back office: Express application wiring and startup.
// Configuration, helpers and security live in lib/, the routes in routes/.
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const ejsMate = require('ejs-mate');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const flash = require('connect-flash');
const methodOverride = require('method-override');
const passport = require('passport');
const LocalStrategy = require('passport-local');
const fileUpload = require('express-fileupload');
const helmet = require('helmet');
const cors = require('cors');

const config = require('./lib/config');
const User = require('./models/user');
const { isLoggedIn } = require('./lib/access');
const { initializeAdmin } = require('./lib/accounts');
const { migrate } = require('./lib/migrations');
const { helmetOptions, csrfOriginCheck } = require('./lib/security');
const { logger, requestLogger } = require('./lib/logger');
const { wantsJson } = require('./lib/http');
const { formOfRequest, publicFailure } = require('./lib/publicForms');
const { MSG } = require('./lib/messages');
const format = require('./lib/format');
const { AUDIT_LABELS } = require('./lib/audit');

const { DIRS } = config;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.TRUST_PROXY);
app.engine('ejs', ejsMate);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

/* ---------------------------------------------------------------- base middleware */

app.use(helmet(helmetOptions));
app.use(requestLogger);
// Before the session: health checks must not create sessions.
app.use(require('./routes/health'));

app.use(express.static(path.join(__dirname, 'public')));
// Publication images, also shown on the public site (absolute URLs from /api-pub).
app.use(express.static(DIRS.publications));

app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(express.json({ limit: '100kb' }));
// The public site reads /api-pub and posts its forms without cookies.
app.use(cors({ origin: config.FRONT_URL, credentials: false }));
app.use(methodOverride('_method'));

app.use(session({
    name: 'session',
    secret: config.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: config.IS_TEST
        ? undefined
        : MongoStore.create({ clientPromise: mongoose.connection.asPromise().then((c) => c.getClient()) }),
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.COOKIE_SECURE,
        maxAge: 1000 * 60 * 60 * 8,
    },
}));
app.use(flash());
app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

// Files above the limit are kept as "truncated" so each route can answer properly
// (French flash in the back office, 413 JSON or ?erreur=taille for the public form).
app.use(fileUpload({
    limits: { fileSize: config.MAX_UPLOAD_BYTES, files: 2 },
    abortOnLimit: false,
}));

// Locals available in every view. Flash messages are read lazily, only when a view
// is actually rendered, so redirects and JSON/CSV requests never consume them.
app.use((req, res, next) => {
    res.locals.user = req.user;
    res.locals.currentPath = req.path;
    let flashes;
    const readFlashes = () => (flashes ??= { success: req.flash('success'), error: req.flash('error') });
    for (const key of ['success', 'error']) {
        Object.defineProperty(res.locals, key, { enumerable: true, configurable: true, get: () => readFlashes()[key] });
    }
    // URL of another page of the current list, keeping ?q=, ?status=...
    const basePath = req.path;
    res.locals.pageLink = (page) => {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(req.query)) {
            if (key !== 'page' && typeof value === 'string' && value) params.set(key, value);
        }
        if (page > 1) params.set('page', String(page));
        const qs = params.toString();
        return qs ? `${basePath}?${qs}` : basePath;
    };
    Object.assign(res.locals, {
        formatDay: format.formatDay,
        formatShortDay: format.formatShortDay,
        formatDateTime: format.formatDateTime,
        formatTime: format.formatTime,
        formatPhone: format.formatPhone,
        LABELS: { ...format.LABELS, audit: AUDIT_LABELS },
        // Link back to the public site (sign-in page) and the raw query string values,
        // used by a few views to pre-fill a form (e.g. /send-result?patient=...).
        frontUrl: config.FRONT_URL,
        query: req.query,
    });
    next();
});

app.use(csrfOriginCheck);

// Profile photos: logged-in users only.
app.use('/photos', isLoggedIn, express.static(DIRS.users));

/* ---------------------------------------------------------------- routes */

app.use(require('./routes/api'));
app.use(require('./routes/auth'));
app.use(require('./routes/home'));
app.use(require('./routes/users'));
app.use(require('./routes/results'));
app.use(require('./routes/chat'));
app.use(require('./routes/publications'));
app.use(require('./routes/recruitment'));
app.use(require('./routes/frontForms'));
app.use(require('./routes/stats'));
app.use(require('./routes/journal'));

/* ---------------------------------------------------------------- errors */

const isJsonRequest = (req) => req.path.startsWith('/api-') || wantsJson(req);

app.use((req, res) => {
    if (isJsonRequest(req)) return res.status(404).json({ ok: false, error: 'introuvable' });
    res.status(404).render('Error', { status: 404, title: 'Page introuvable', message: MSG.pageNotFound });
});

const ERROR_TITLES = { 400: 'Requête invalide', 403: 'Accès refusé', 404: 'Page introuvable', 413: 'Fichier trop volumineux' };

// Renders a French error page (or JSON). Never redirects, so it cannot loop.
app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    let status = Number(err.status || err.statusCode) || 500;
    if (err.name === 'CastError' || err.name === 'ValidationError') status = 400;
    if (status < 400 || status > 599) status = 500;
    if (status >= 500) logger.error('request failed', err, { method: req.method, path: req.path });

    // Public forms of the site vitrine keep their own response format.
    const form = req.method === 'POST' && formOfRequest(req);
    if (form) {
        const code = status === 413 ? 'taille' : (status === 400 ? 'validation' : 'serveur');
        return publicFailure(req, res, form, code);
    }

    const message = status === 413 ? MSG.fileTooLarge
        : status === 404 ? MSG.pageNotFound
            : status === 403 ? MSG.denied
                : status < 500 ? MSG.badRequest : MSG.serverError;
    if (isJsonRequest(req)) return res.status(status).json({ ok: false, error: status < 500 ? 'requete' : 'serveur', message });

    res.status(status).render('Error', { status, title: ERROR_TITLES[status] || 'Erreur serveur', message }, (renderErr, html) => {
        if (renderErr) {
            logger.error('error page failed', renderErr);
            return res.type('text/plain; charset=utf-8').send(message);
        }
        res.send(html);
    });
});

/* ---------------------------------------------------------------- start */

async function start() {
    await mongoose.connect(config.MONGODB_URI);
    logger.info('connected to MongoDB');
    await migrate();
    await initializeAdmin();

    // Express 5 reports listen errors (port already in use...) through the callback.
    const server = app.listen(config.PORT, (err) => {
        if (err) {
            console.error(`Cannot listen on port ${config.PORT}: ${err.message}`);
            process.exit(1);
        }
        console.log(`SinaLab listening on http://localhost:${config.PORT}`);
    });

    // Graceful shutdown: finish open requests, then close the database connection.
    let stopping = false;
    const shutdown = (signal) => {
        if (stopping) return;
        stopping = true;
        logger.info('shutting down', { signal });
        setTimeout(() => process.exit(1), 10000).unref();
        server.close(() => mongoose.disconnect().finally(() => process.exit(0)));
    };
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => shutdown(signal));
}

if (require.main === module) {
    start().catch((err) => {
        console.error('Startup failed:', err.message);
        process.exit(1);
    });
}

module.exports = { app, DIRS, start };
