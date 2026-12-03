// Central configuration, read once from the environment.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_TEST = process.env.NODE_ENV === 'test';
const PORT = Number(process.env.PORT) || 8000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sinalab';
const FRONT_URL = (process.env.FRONT_URL || 'http://localhost:5173').replace(/\/+$/, '');
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');

const SESSION_SECRET = process.env.SESSION_SECRET
    || (IS_PROD ? null : crypto.randomBytes(32).toString('hex'));
if (!SESSION_SECRET) {
    console.error('SESSION_SECRET is required in production.');
    process.exit(1);
}

// Session cookies are HTTPS-only in production unless explicitly disabled.
const COOKIE_SECURE = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : IS_PROD;

// Off by default: behind no proxy, trusting X-Forwarded-For would let anyone
// pick their own IP and bypass the rate limits. Set to 1 (one hop) behind a reverse proxy.
function parseTrustProxy(value) {
    if (value === undefined || value === '' || value === 'false' || value === '0') return false;
    if (value === 'true') return true;
    if (/^\d+$/.test(value)) return Number(value);
    return value; // e.g. "loopback" or a list of addresses
}
const TRUST_PROXY = parseTrustProxy(process.env.TRUST_PROXY);

const DIRS = {
    results: path.join(ROOT, 'results'),
    cv: path.join(ROOT, 'recrutements', 'cv'),
    ldm: path.join(ROOT, 'recrutements', 'ldm'),
    users: path.join(ROOT, 'users'),
    publications: path.join(ROOT, 'publications'),
    // Statistics data stays out of public/: only admins can read it (see routes/stats.js).
    csv: path.join(ROOT, 'stats-data'),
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
// First line expected in each statistics file (checked before replacing it).
const STATS_HEADERS = { ab: ['ages', 'male', 'female'], ac: ['time', 'Ventes', 'Stock'], as: ['date', 'value'] };
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const PAGE_SIZE = 20;
const DEFAULT_PHOTO = '/homeperson.svg';

module.exports = {
    ROOT, IS_PROD, IS_TEST, PORT, MONGODB_URI, FRONT_URL, PUBLIC_URL, SESSION_SECRET,
    COOKIE_SECURE, TRUST_PROXY, DIRS, ALLOWED, STATS_FILES, STATS_TYPES, STATS_HEADERS,
    MAX_UPLOAD_BYTES, PAGE_SIZE, DEFAULT_PHOTO,
    LOGIN_RATE_LIMIT: Number(process.env.LOGIN_RATE_LIMIT) || 10,
    PUBLIC_FORM_RATE_LIMIT: Number(process.env.PUBLIC_FORM_RATE_LIMIT) || 20,
};
