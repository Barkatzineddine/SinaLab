// Small request/response helpers shared by the routers.
const mongoose = require('mongoose');
const { PAGE_SIZE } = require('./config');

const isId = (id) => typeof id === 'string' && mongoose.isValidObjectId(id) && /^[0-9a-f]{24}$/i.test(id);
const toText = (value, max = 2000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Case-insensitive "contains" regex built from user input (escaped, length-limited).
function searchRegex(q) {
    const text = toText(q, 50);
    return text ? new RegExp(escapeRegExp(text), 'i') : null;
}

// True when the client asked for JSON (the public site sends "Accept: application/json").
const wantsJson = (req) => /application\/json/i.test(req.get('accept') || '');

const pageNumber = (req) => Math.max(1, Math.min(10000, parseInt(req.query.page, 10) || 1));

// Runs one page of a query plus the total count.
// Returns { items, page, pages, total, limit }; page is clamped to the last page.
async function paginate(Model, filter = {}, { page = 1, limit = PAGE_SIZE, sort = { createdAt: -1 }, populate, select, lean = true } = {}) {
    const total = await Model.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(total / limit));
    const current = Math.min(Math.max(1, page), pages);
    let query = Model.find(filter, select).sort(sort).skip((current - 1) * limit).limit(limit);
    for (const p of [].concat(populate || [])) query = query.populate(p);
    if (lean) query = query.lean();
    const items = await query;
    return { items, page: current, pages, total, limit };
}

// Redirect target after an action on a list: the same list page the form came from,
// with its ?page/?q/?status kept, otherwise the fallback.
function backTo(req, fallback) {
    const referer = req.get('referer');
    if (referer) {
        try {
            const url = new URL(referer);
            if (url.host === req.get('host') && url.pathname.toLowerCase() === fallback.toLowerCase()) {
                return url.pathname + url.search;
            }
        } catch { /* ignore malformed referer */ }
    }
    return fallback;
}

module.exports = { isId, toText, escapeRegExp, searchRegex, wantsJson, pageNumber, paginate, backTo };
