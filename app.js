const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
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
const { rateLimit } = require('express-rate-limit');
const cors = require('cors');

const wrapAsync = require("./utils/AsyncError");
const Patient = require("./models/patient.js");
const Medecin = require("./models/medecin.js");
const Message = require("./models/message.js");
const Publication = require("./models/publication.js");
const Admin = require("./models/admin.js");
const User = require("./models/user.js");
const Result = require("./models/result.js");
const Reservation = require("./models/reservation.js");
const Recrutement = require("./models/recrutement.js");
const FeedBack = require("./models/feedBack.js");
const { isLogedIn, isLogedOut, isAdmin, isPatient, initializeAdmin, validateRegistrations, isUser } = require("./middleware");

/* ---------------------------------------------------------------- configuration */

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 8000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sinalab';
const FRONT_URL = (process.env.FRONT_URL || 'http://localhost:5173').replace(/\/+$/, '');
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const SESSION_SECRET = process.env.SESSION_SECRET
    || (IS_PROD ? null : crypto.randomBytes(32).toString('hex'));
if (!SESSION_SECRET) {
    console.error("SESSION_SECRET is required in production.");
    process.exit(1);
}

const DIRS = {
    results: path.join(__dirname, 'results'),
    cv: path.join(__dirname, 'recrutements', 'cv'),
    ldm: path.join(__dirname, 'recrutements', 'ldm'),
    users: path.join(__dirname, 'users'),
    publications: path.join(__dirname, 'publications'),
    // Statistics data stays out of public/: only admins can read it (see /csv below).
    csv: path.join(__dirname, 'stats-data'),
};
for (const dir of Object.values(DIRS)) fs.mkdirSync(dir, { recursive: true });

const ALLOWED = {
    result: ['.pdf', '.jpg', '.jpeg', '.png'],
    document: ['.pdf', '.doc', '.docx'],
    image: ['.jpg', '.jpeg', '.png', '.webp'],
    csv: ['.csv'],
};
const STATS_FILES = { ab: 'Classeur2.csv', ac: 'ac.csv', as: 'as.csv' };
const STATS_TYPES = { ab: 'one', ac: 'two', as: 'three' };
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/* ---------------------------------------------------------------- helpers */

// Saves an uploaded file under a random name, never under a name chosen by the client.
// Returns null when the file is missing or its extension is not allowed.
async function saveUpload(file, dir, allowedExtensions) {
    if (!file || Array.isArray(file)) return null;
    const ext = path.extname(file.name).toLowerCase();
    if (!allowedExtensions.includes(ext)) return null;
    const name = `${crypto.randomUUID()}${ext}`;
    const fullPath = path.join(dir, name);
    await file.mv(fullPath);
    return { name, fullPath, originalName: path.basename(file.name).slice(0, 200) };
}

// Only removes files that live inside the given folder.
function removeFile(dir, name) {
    if (!name) return;
    const target = path.resolve(dir, path.basename(name));
    if (!target.startsWith(path.resolve(dir) + path.sep)) return;
    fs.unlink(target, () => {});
}

const isId = (id) => mongoose.isValidObjectId(id);
const toText = (value, max = 2000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const flashes = (req) => ({ success: req.flash('success'), error: req.flash('error') });

async function profileOf(user) {
    if (user.type === "Patient") return Patient.findOne({ username: user.username });
    if (user.type === "Medecin") return Medecin.findOne({ username: user.username });
    if (user.type === "Admin") return Admin.findOne({ username: user.username });
    return null;
}

// Who may talk to whom: admins with everyone, doctors with admins and their patients,
// patients with admins and their doctors.
async function canChat(user, peer) {
    if (!peer || peer._id.equals(user._id)) return false;
    if (user.type === "Admin" || peer.type === "Admin") return true;
    const [doctorName, patientName] = user.type === "Medecin" ? [user.username, peer.username] : [peer.username, user.username];
    if (!((user.type === "Medecin" && peer.type === "Patient") || (user.type === "Patient" && peer.type === "Medecin"))) return false;
    const medecin = await Medecin.findOne({ username: doctorName });
    const patient = await Patient.findOne({ username: patientName });
    return Boolean(medecin && patient && patient.medecins.some((id) => id.equals(medecin._id)));
}

// Admins see every result, patients only their own, doctors those of their patients.
async function canAccessResult(user, result) {
    if (user.type === "Admin") return true;
    if (!result.owner) return false;
    if (user.type === "Patient") return result.owner.username === user.username;
    if (user.type === "Medecin") {
        const medecin = await Medecin.findOne({ username: user.username });
        return Boolean(medecin && result.owner.medecins.some((id) => id.equals(medecin._id)));
    }
    return false;
}

const publicationJson = (p) => ({
    _id: p._id,
    title: p.title,
    content: p.content,
    description: p.description,
    img: `${PUBLIC_URL}/${encodeURIComponent(p.img || 'default.jpg')}`,
});

/* ---------------------------------------------------------------- app */

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.engine('ejs', ejsMate);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://unpkg.com", "https://cdnjs.cloudflare.com", "https://fonts.googleapis.com"],
            fontSrc: ["'self'", "data:", "https://unpkg.com", "https://cdnjs.cloudflare.com", "https://fonts.gstatic.com"],
            imgSrc: ["'self'", "data:", "blob:"],
            connectSrc: ["'self'"],
            formAction: ["'self'"],
            frameAncestors: ["'none'"],
            objectSrc: ["'none'"],
            upgradeInsecureRequests: IS_PROD ? [] : null,
        },
    },
    // Publication images are shown on the public React site, which runs on another origin.
    crossOriginResourcePolicy: { policy: "cross-origin" },
}));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(DIRS.publications));
app.use(express.static(DIRS.users));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cors({ origin: FRONT_URL, credentials: true }));
app.use(methodOverride('_method'));

app.use(session({
    name: 'session',
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: process.env.NODE_ENV === 'test'
        ? undefined
        : MongoStore.create({ clientPromise: mongoose.connection.asPromise().then((c) => c.getClient()) }),
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.COOKIE_SECURE === 'true',
        maxAge: 1000 * 60 * 60 * 8,
    },
}));
app.use(flash());
app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use(fileUpload({
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 2 },
    abortOnLimit: true,
    responseOnLimit: "File too large (10 MB maximum).",
}));

// Cross-site request forgery: a logged-in browser only accepts state-changing requests
// coming from this site, plus the public forms of the React site.
const PUBLIC_FORMS = new Set(['/reservation', '/feedBack', '/recrutement']);
app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !req.isAuthenticated()) return next();
    const source = req.get('origin') || req.get('referer');
    if (!source) return next();
    let host;
    try { host = new URL(source).host; } catch { host = ''; }
    const allowed = host === req.get('host')
        || (PUBLIC_FORMS.has(req.path) && host === new URL(FRONT_URL).host);
    if (allowed) return next();
    res.status(403).send("Cross-site request blocked.");
});

// Statistics CSV files: admins only. The charts load them from /csv/...
app.use('/csv', isAdmin, express.static(DIRS.csv));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.LOGIN_RATE_LIMIT) || 10, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (req, res) => { req.flash('error', 'Too many login attempts, try again in 15 minutes.'); res.redirect('/sign-in'); } });
const publicFormLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });

/* ---------------------------------------------------------------- pages */

app.get("/", isLogedIn, wrapAsync(async (req, res) => {
    const theUser = await profileOf(req.user);
    res.render("home", { user: req.user, theUser, ...flashes(req) });
}));

app.get("/sign-in", isLogedOut, (req, res) => {
    res.render("sign-in", flashes(req));
});

app.get("/register", isAdmin, (req, res) => {
    res.render("register", { user: req.user, ...flashes(req) });
});

app.get("/updatePassword", isLogedIn, wrapAsync(async (req, res) => {
    const theUser = await profileOf(req.user);
    res.render("updatePassword", { user: req.user, theUser, ...flashes(req) });
}));

app.get("/updateProfile", isLogedIn, wrapAsync(async (req, res) => {
    const theUser = await profileOf(req.user);
    res.render("updateProfile", { user: req.user, theUser, ...flashes(req) });
}));

app.get("/logout", (req, res, next) => {
    req.logout((err) => {
        if (err) return next(err);
        req.flash("success", "GOODBY");
        res.redirect('/sign-in');
    });
});

/* results */

app.get("/send-result", isAdmin, (req, res) => {
    res.render('send-result', { user: req.user, ...flashes(req) });
});

app.get("/results", isPatient, wrapAsync(async (req, res) => {
    const patient = await Patient.findOne({ username: req.user.username }).populate("results");
    res.render('results', { user: req.user, patient, ...flashes(req) });
}));

async function sendResult(req, res, asDownload) {
    const { id } = req.params;
    const result = isId(id) ? await Result.findById(id).populate("owner") : null;
    if (!result || !(await canAccessResult(req.user, result))) {
        req.flash("error", "access denied");
        return res.redirect("/");
    }
    const file = path.join(DIRS.results, path.basename(result.path));
    if (asDownload) return res.download(file, result.name);
    res.sendFile(file);
}
app.get("/results/:id", isLogedIn, wrapAsync((req, res) => sendResult(req, res, false)));
app.post("/results/:id", isLogedIn, wrapAsync((req, res) => sendResult(req, res, true)));

/* patients and doctors */

app.get("/patients", isLogedIn, wrapAsync(async (req, res) => {
    if (req.user.type === "Admin") {
        const patients = await Patient.find({});
        return res.render("patients", { user: req.user, patients });
    }
    if (req.user.type === "Medecin") {
        const medecin = await Medecin.findOne({ username: req.user.username });
        const patients = medecin ? await Patient.find({ medecins: medecin._id }) : [];
        return res.render("patients", { user: req.user, patients });
    }
    req.flash("error", "access denied");
    res.redirect("/");
}));

app.get("/patients/:id", isLogedIn, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const patient = isId(id) ? await Patient.findById(id).populate("medecins").populate("results") : null;
    let allowed = false;
    if (patient && req.user.type === "Admin") allowed = true;
    if (patient && req.user.type === "Medecin") {
        allowed = patient.medecins.some((m) => m.username === req.user.username);
    }
    if (!allowed) {
        req.flash("error", "access denied");
        return res.redirect("/");
    }
    res.render("patient", { user: req.user, patient });
}));

app.get("/medecins/:id", isAdmin, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const medecin = isId(id) ? await Medecin.findById(id).populate("patients") : null;
    if (!medecin) {
        req.flash("error", "doctor not found");
        return res.redirect("/medecins");
    }
    res.render("medecin", { user: req.user, medecin });
}));

app.get("/medecins", isAdmin, wrapAsync(async (req, res) => {
    const medecins = await Medecin.find({}).populate("patients");
    res.render("medecins", { user: req.user, medecins });
}));

/* chat */

app.get("/chatList", isLogedIn, wrapAsync(async (req, res) => {
    if (req.user.type === "Admin") {
        const medecins = await User.find({ type: "Medecin" });
        const patients = await User.find({ type: "Patient" });
        return res.render("chatList", { theUser: req.user, medecins, patients, user: req.user });
    }
    if (req.user.type === "Medecin") {
        const medecin = await Medecin.findOne({ username: req.user.username });
        const pats = medecin ? await Patient.find({ medecins: medecin._id }) : [];
        const patients = await User.find({ username: { $in: pats.map((p) => p.username) } });
        const admins = await User.find({ type: "Admin" });
        return res.render("chatList", { theUser: req.user, patients, admins, user: req.user });
    }
    const patient = await Patient.findOne({ username: req.user.username });
    const meds = patient ? await Medecin.find({ patients: patient._id }) : [];
    const medecins = await User.find({ username: { $in: meds.map((m) => m.username) } });
    const admins = await User.find({ type: "Admin" });
    res.render("chatList", { theUser: req.user, admins, medecins, user: req.user });
}));

app.get("/chatList/:id1/:id2", isLogedIn, isUser, wrapAsync(async (req, res) => {
    const { id1, id2 } = req.params;
    const to = isId(id2) ? await User.findById(id2) : null;
    if (!(await canChat(req.user, to))) {
        req.flash("error", "access denied");
        return res.redirect("/chatList");
    }
    const owner = await User.findById(id1);
    const messages = await Message.find({ owner: { $in: [owner._id, to._id] }, to: { $in: [owner._id, to._id] } })
        .populate("owner")
        .populate("to");
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    res.render("chat", { me: req.user, messages, id1, id2, owner, to, months, user: req.user });
}));

app.post("/chatList/:id1/:id2", isLogedIn, isUser, wrapAsync(async (req, res) => {
    const { id1, id2 } = req.params;
    const content = toText(req.body.message, 2000);
    const to = isId(id2) ? await User.findById(id2) : null;
    if (content && (await canChat(req.user, to))) {
        await new Message({ content, owner: req.user._id, to: to._id }).save();
    }
    res.redirect(`/chatList/${id1}/${id2}`);
}));

/* recruitment */

app.get("/recrutement", isAdmin, wrapAsync(async (req, res) => {
    const recrutements = await Recrutement.find({});
    res.render('recrutement', { user: req.user, recrutements, ...flashes(req) });
}));

async function sendApplicationFile(req, res, field, asDownload) {
    const { id } = req.params;
    const recru = isId(id) ? await Recrutement.findById(id) : null;
    if (!recru) {
        req.flash("error", "application not found");
        return res.redirect("/recrutement");
    }
    const file = path.join(field === 'cv' ? DIRS.cv : DIRS.ldm, path.basename(recru[field]));
    if (asDownload) return res.download(file);
    res.sendFile(file);
}
app.get("/recrutement/cv/:id", isAdmin, wrapAsync((req, res) => sendApplicationFile(req, res, 'cv', false)));
app.get("/recrutement/ldm/:id", isAdmin, wrapAsync((req, res) => sendApplicationFile(req, res, 'ldm', false)));
app.post("/recrutement/cv/:id", isAdmin, wrapAsync((req, res) => sendApplicationFile(req, res, 'cv', true)));
app.post("/recrutement/ldm/:id", isAdmin, wrapAsync((req, res) => sendApplicationFile(req, res, 'ldm', true)));

/* publications */

app.get("/Publication", isAdmin, (req, res) => {
    res.render("Publication", { user: req.user, ...flashes(req) });
});

/* stats */

app.get("/stats", isAdmin, (req, res) => {
    // d3.csv (d3 v7) builds its row parser with new Function(): allow eval on this page only.
    const csp = res.getHeader('Content-Security-Policy');
    if (csp) res.setHeader('Content-Security-Policy', String(csp).replace("script-src 'self'", "script-src 'self' 'unsafe-eval'"));
    const { type } = req.query;
    res.render("stats", { type: ['one', 'two', 'three'].includes(type) ? type : undefined, user: req.user });
});

app.get("/reservations", isAdmin, wrapAsync(async (req, res) => {
    const reservations = await Reservation.find({});
    res.render("reservations", { reservations, user: req.user });
}));

app.get("/feedBack", isAdmin, wrapAsync(async (req, res) => {
    const feeds = await FeedBack.find({});
    res.render("feedBack", { feeds, user: req.user, ...flashes(req) });
}));

/* ---------------------------------------------------------------- JSON API */

// Public: the React site lists the publications.
app.get("/api-pub", wrapAsync(async (req, res) => {
    const { id } = req.query;
    if (!id) return res.json((await Publication.find({})).map(publicationJson));
    const publication = isId(id) ? await Publication.findById(id) : null;
    res.json(publication ? publicationJson(publication) : null);
}));

app.get("/api-pub/:id", wrapAsync(async (req, res) => {
    const { id } = req.params;
    const publication = isId(id) ? await Publication.findById(id) : null;
    if (!publication) return res.status(404).json(null);
    res.json(publicationJson(publication));
}));

// Used by the chat page: names only, for logged-in users.
app.get("/api-medecins", isLogedIn, wrapAsync(async (req, res) => {
    res.json(await Medecin.find({}, 'username'));
}));

app.get("/api-patients", isLogedIn, wrapAsync(async (req, res) => {
    if (req.user.type === "Patient") return res.json([]);
    res.json(await Patient.find({}, 'username'));
}));

app.get("/api-users", isAdmin, wrapAsync(async (req, res) => {
    res.json(await User.find({}, 'username email type'));
}));

/* ---------------------------------------------------------------- forms */

app.post("/reservation", publicFormLimiter, wrapAsync(async (req, res) => {
    const reservation = new Reservation({
        name: toText(req.body.name, 100),
        phone: toText(req.body.phone, 30),
        adresse: toText(req.body.adresse, 300),
        email: toText(req.body.email, 254),
    });
    await reservation.save();
    res.redirect(`${FRONT_URL}/`);
}));

app.post("/stats/:file", isAdmin, wrapAsync(async (req, res) => {
    const { file } = req.params;
    if (!STATS_FILES[file]) return res.redirect("/stats");
    const upload = req.files?.csv;
    if (!upload) return res.redirect(`/stats?type=${STATS_TYPES[file]}`);
    if (Array.isArray(upload) || path.extname(upload.name).toLowerCase() !== '.csv') {
        req.flash("error", "please send a .csv file");
        return res.redirect(`/stats?type=${STATS_TYPES[file]}`);
    }
    await upload.mv(path.join(DIRS.csv, STATS_FILES[file]));
    req.flash("success", "csv apply");
    res.redirect(`/stats?type=${STATS_TYPES[file]}`);
}));

app.post("/stats", isAdmin, (req, res) => {
    const { type } = req.body;
    res.redirect(['one', 'two', 'three'].includes(type) ? `/stats?type=${type}` : '/stats');
});

app.post("/publications", isAdmin, wrapAsync(async (req, res) => {
    const title = toText(req.body.title, 200);
    const content = toText(req.body.content, 20000);
    const description = toText(req.body.description, 2000);
    if (!title || !content) {
        req.flash("error", "title and content are required");
        return res.redirect("/Publication");
    }
    let img = 'default.jpg';
    if (req.files?.img) {
        const saved = await saveUpload(req.files.img, DIRS.publications, ALLOWED.image);
        if (!saved) {
            req.flash("error", "the image must be a .jpg, .png or .webp file");
            return res.redirect("/Publication");
        }
        img = saved.name;
    }
    await new Publication({ title, img, content, description }).save();
    req.flash("success", "publication envoyee");
    res.redirect("/Publication");
}));

app.post("/register", isAdmin, validateRegistrations, wrapAsync(async (req, res) => {
    const { username, email, password, type, phone, medecin } = req.body;

    if (await User.exists({ $or: [{ username }, { email }] })) {
        req.flash("error", "username or email already existe");
        return res.redirect("/register");
    }
    const medecinAsso = type === "Patient" && medecin ? await Medecin.findOne({ username: medecin }) : null;
    if (type === "Patient" && medecin && !medecinAsso) {
        req.flash("error", "Le medecin associée n'existe pas");
        return res.redirect("/register");
    }

    await User.register(new User({ username, email, type }), password);
    if (type === "Admin") {
        await new Admin({ username, email, phone }).save();
    } else if (type === "Medecin") {
        await new Medecin({ username, email, phone }).save();
    } else {
        const patient = new Patient({ username, email, phone });
        if (medecinAsso) {
            patient.medecins.push(medecinAsso._id);
            medecinAsso.patients.push(patient._id);
            await medecinAsso.save();
        }
        await patient.save();
    }
    req.flash('success', 'registration done');
    res.redirect("/");
}));

app.post("/updateProfile", isLogedIn, wrapAsync(async (req, res) => {
    const email = toText(req.body.email, 254);
    const phone = req.body.phone ? Number(req.body.phone) : undefined;
    const medecin = toText(req.body.medecin, 30);
    const profile = await profileOf(req.user);
    if (!profile) return res.redirect("/");

    const update = {};
    if (email) update.email = email;
    if (Number.isFinite(phone)) update.phone = phone;

    if (req.files?.photo) {
        const saved = await saveUpload(req.files.photo, DIRS.users, ALLOWED.image);
        if (!saved) {
            req.flash("error", "the photo must be a .jpg, .png or .webp file");
            return res.redirect("/updateProfile");
        }
        if (profile.photo && profile.photo !== "/homeperson.svg") removeFile(DIRS.users, profile.photo);
        update.photo = `/${saved.name}`;
    }

    if (req.user.type === "Patient" && medecin) {
        const medecinAsso = await Medecin.findOne({ username: medecin });
        if (!medecinAsso) {
            req.flash("error", "Le medecin associée n'existe pas");
            return res.redirect("/updateProfile");
        }
        if (!profile.medecins.some((id) => id.equals(medecinAsso._id))) {
            profile.medecins.push(medecinAsso._id);
            medecinAsso.patients.push(profile._id);
            await medecinAsso.save();
        }
    }

    Object.assign(profile, update);
    await profile.save();
    await User.updateOne({ _id: req.user._id }, { ...(update.email && { email: update.email }), ...(update.photo && { photo: update.photo }) });
    req.flash('success', 'update done');
    res.redirect("/");
}));

app.post("/updatePassword", isLogedIn, wrapAsync(async (req, res) => {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!newPassword || newPassword !== confirmPassword) {
        req.flash("error", "you must confirm your password correctly");
        return res.redirect("/updatePassword");
    }
    if (newPassword.length < 8) {
        req.flash("error", "the new password must be at least 8 characters");
        return res.redirect("/updatePassword");
    }
    const user = await User.findById(req.user._id);
    try {
        await user.changePassword(currentPassword || '', newPassword);
    } catch {
        req.flash("error", "current password is incorrect");
        return res.redirect("/updatePassword");
    }
    req.flash("success", "password updated ");
    res.redirect("/");
}));

app.post("/sign-in", loginLimiter, passport.authenticate('local', { failureFlash: true, failureRedirect: '/sign-in' }), (req, res) => {
    req.flash("success", "welcome back");
    res.redirect("/");
});

app.post("/send-result", isAdmin, wrapAsync(async (req, res) => {
    const username = toText(req.body.username, 30);
    const patient = username ? await Patient.findOne({ username }) : null;
    if (!patient) {
        req.flash("error", 'patient existe pas');
        return res.redirect("/send-result");
    }
    if (!req.files?.result) {
        req.flash("error", "you need to select a file");
        return res.redirect("/send-result");
    }
    const saved = await saveUpload(req.files.result, DIRS.results, ALLOWED.result);
    if (!saved) {
        req.flash("error", "the result must be a .pdf, .jpg or .png file");
        return res.redirect("/send-result");
    }
    const title = toText(req.body.title, 200);
    const result = new Result({ name: title || saved.originalName, path: saved.name, owner: patient._id });
    await result.save();
    patient.results.push(result._id);
    await patient.save();
    req.flash("success", "file uploaded");
    res.redirect("/send-result");
}));

app.post("/recrutement", publicFormLimiter, wrapAsync(async (req, res) => {
    const name = toText(req.body.name, 100) || "unknown";
    const profession = toText(req.body.profession, 100);
    const cv = await saveUpload(req.files?.cv, DIRS.cv, ALLOWED.document);
    const ldm = cv ? await saveUpload(req.files?.ldm, DIRS.ldm, ALLOWED.document) : null;
    if (!cv || !ldm) {
        if (cv) removeFile(DIRS.cv, cv.name);
        return res.redirect(`${FRONT_URL}/RecrutementForm?error=files`);
    }
    await new Recrutement({ name, cv: cv.name, ldm: ldm.name, profession }).save();
    res.redirect(`${FRONT_URL}/`);
}));

app.post("/feedBack", publicFormLimiter, wrapAsync(async (req, res) => {
    await new FeedBack({
        name: toText(req.body.name, 100),
        email: toText(req.body.email, 254),
        message: toText(req.body.message, 2000),
    }).save();
    res.redirect(`${FRONT_URL}/`);
}));

/* ---------------------------------------------------------------- deletions */

app.delete("/results/:id", isLogedIn, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const result = isId(id) ? await Result.findById(id).populate("owner") : null;
    const allowed = result && (req.user.type === "Admin"
        || (req.user.type === "Patient" && result.owner?.username === req.user.username));
    if (!allowed) {
        req.flash("error", 'access denied');
        return res.redirect("/");
    }
    await Result.deleteOne({ _id: result._id });
    if (result.owner) await Patient.updateOne({ _id: result.owner._id }, { $pull: { results: result._id } });
    removeFile(DIRS.results, result.path);
    req.flash("success", 'File deleted!');
    res.redirect(req.user.type === "Admin" ? "/patients" : "/results");
}));

app.delete("/recrutement/:id", isAdmin, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const recru = isId(id) ? await Recrutement.findByIdAndDelete(id) : null;
    if (recru) {
        removeFile(DIRS.cv, recru.cv);
        removeFile(DIRS.ldm, recru.ldm);
        req.flash("success", 'File deleted!');
    }
    res.redirect("/recrutement");
}));

app.delete("/reservations/:id", isAdmin, wrapAsync(async (req, res) => {
    const { id } = req.params;
    if (isId(id)) await Reservation.deleteOne({ _id: id });
    req.flash("success", "reservation deleted");
    res.redirect("/reservations");
}));

app.delete("/feedBack/:id", isAdmin, wrapAsync(async (req, res) => {
    const { id } = req.params;
    if (isId(id)) await FeedBack.deleteOne({ _id: id });
    res.redirect("/feedBack");
}));

app.delete("/Publications", isAdmin, wrapAsync(async (req, res) => {
    const title = toText(req.body.title, 200);
    const publi = title ? await Publication.findOneAndDelete({ title }) : null;
    if (!publi) {
        req.flash("error", "publication not found");
        return res.redirect("/Publication");
    }
    if (publi.img && publi.img !== 'default.jpg') removeFile(DIRS.publications, publi.img);
    req.flash("success", 'publication deleted!');
    res.redirect("/Publication");
}));

app.delete("/patients/:id", isLogedIn, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const patient = isId(id) ? await Patient.findById(id) : null;
    if (!patient || !["Admin", "Medecin"].includes(req.user.type)) {
        req.flash("error", "sorry access denied");
        return res.redirect("/");
    }

    if (req.user.type === "Admin") {
        const results = await Result.find({ owner: patient._id });
        for (const r of results) removeFile(DIRS.results, r.path);
        await Result.deleteMany({ owner: patient._id });
        await Medecin.updateMany({ patients: patient._id }, { $pull: { patients: patient._id } });
        await Patient.deleteOne({ _id: patient._id });
        await User.deleteOne({ username: patient.username });
        if (patient.photo && patient.photo !== "/homeperson.svg") removeFile(DIRS.users, patient.photo);
    } else {
        // A doctor only removes the patient from their own list.
        const medecin = await Medecin.findOne({ username: req.user.username });
        if (medecin) {
            await Medecin.updateOne({ _id: medecin._id }, { $pull: { patients: patient._id } });
            await Patient.updateOne({ _id: patient._id }, { $pull: { medecins: medecin._id } });
        }
    }
    req.flash("success", "patient deleted successfuly");
    res.redirect("/patients");
}));

app.delete("/medecins/:id", isAdmin, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const medecin = isId(id) ? await Medecin.findByIdAndDelete(id) : null;
    if (medecin) {
        await Patient.updateMany({ medecins: medecin._id }, { $pull: { medecins: medecin._id } });
        await User.deleteOne({ username: medecin.username });
        if (medecin.photo && medecin.photo !== "/homeperson.svg") removeFile(DIRS.users, medecin.photo);
        req.flash("success", "medecin deleted");
    }
    res.redirect("/medecins");
}));

/* ---------------------------------------------------------------- errors */

app.use((req, res) => {
    if (!req.isAuthenticated()) return res.redirect('/sign-in');
    res.status(404).render("Error", { user: req.user });
});

app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    if (req.path.startsWith('/api-')) return res.status(500).json({ error: "Internal server error" });
    req.flash("error", "Something went wrong, please try again.");
    res.redirect(req.isAuthenticated?.() ? "/" : "/sign-in");
});

/* ---------------------------------------------------------------- start */

async function start() {
    await mongoose.connect(MONGODB_URI);
    console.log("Connected to MongoDB");
    await initializeAdmin();
    // Express 5 reports listen errors (port already in use...) through the callback.
    app.listen(PORT, (err) => {
        if (err) {
            console.error(`Cannot listen on port ${PORT}: ${err.message}`);
            process.exit(1);
        }
        console.log(`SinaLab listening on http://localhost:${PORT}`);
    });
}

if (require.main === module) {
    start().catch((err) => {
        console.error("Startup failed:", err.message);
        process.exit(1);
    });
}

module.exports = { app, DIRS };
