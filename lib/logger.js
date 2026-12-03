// Minimal dependency-free logging: one JSON line per request, plus error logging.
// Only the path is logged, never the query string or the body (passwords, health data).
const { IS_TEST } = require('./config');

const STATIC_FILE = /\.(css|js|map|svg|png|jpe?g|webp|gif|ico|woff2?|ttf)$/i;

function write(level, data) {
    const line = JSON.stringify({ t: new Date().toISOString(), level, ...data });
    if (level === 'error') console.error(line);
    else console.log(line);
}

const logger = {
    info: (msg, data = {}) => { if (!IS_TEST) write('info', { msg, ...data }); },
    warn: (msg, data = {}) => { if (!IS_TEST) write('warn', { msg, ...data }); },
    error: (msg, err, data = {}) => write('error', { msg, error: err?.message, stack: IS_TEST ? undefined : err?.stack, ...data }),
};

function requestLogger(req, res, next) {
    if (IS_TEST) return next();
    const start = process.hrtime.bigint();
    res.on('finish', () => {
        if (STATIC_FILE.test(req.path)) return;
        write('info', {
            method: req.method,
            path: req.path,
            status: res.statusCode,
            ms: Math.round(Number(process.hrtime.bigint() - start) / 1e5) / 10,
            user: req.user?.username,
        });
    });
    next();
}

module.exports = { logger, requestLogger };
