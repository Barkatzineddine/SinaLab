// Statistics charts (D3) and their CSV data, admin only.
const express = require('express');
const fs = require('fs');
const path = require('path');
const { isAdmin } = require('../lib/access');
const { DIRS, ALLOWED, STATS_FILES, STATS_TYPES, STATS_HEADERS } = require('../lib/config');
const { checkUpload } = require('../lib/files');
const { audit } = require('../lib/audit');
const { MSG } = require('../lib/messages');

const router = express.Router();
const TYPES = ['one', 'two', 'three'];

// CSV files read by the charts. Mounted on /csv only, so the guard never applies elsewhere.
router.use('/csv', isAdmin, express.static(DIRS.csv));

// The charts (public/js/stats-charts.js) read the CSV with d3.text + d3.csvParseRows,
// which need no eval: this page keeps the global CSP (script-src 'self').
router.get('/stats', isAdmin, (req, res) => {
    const type = TYPES.includes(req.query.type) ? req.query.type : 'one';
    const key = Object.keys(STATS_TYPES).find((k) => STATS_TYPES[k] === type);
    res.render('stats', {
        type,
        chart: { key, csvUrl: `/csv/${STATS_FILES[key]}`, uploadUrl: `/stats/${key}`, columns: STATS_HEADERS[key] },
    });
});

router.post('/stats', isAdmin, (req, res) => {
    const { type } = req.body;
    res.redirect(TYPES.includes(type) ? `/stats?type=${type}` : '/stats');
});

// The first line of the CSV must list the columns the chart expects.
function hasExpectedHeader(buffer, expected) {
    const firstLine = buffer.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0];
    const columns = firstLine.split(',').map((c) => c.trim().toLowerCase());
    return expected.every((col, i) => columns[i] === col.toLowerCase());
}

router.post('/stats/:file', isAdmin, async (req, res) => {
    const { file } = req.params;
    if (!STATS_FILES[file]) return res.redirect('/stats');
    const back = `/stats?type=${STATS_TYPES[file]}`;
    const fail = (message) => {
        req.flash('error', message);
        res.redirect(back);
    };
    const upload = req.files?.csv;
    const problem = checkUpload(upload, ALLOWED.csv);
    if (problem === 'missing') return fail(MSG.fileRequired);
    if (problem === 'size') return fail(MSG.fileTooLarge);
    if (problem) return fail(MSG.csvOnly);
    if (!hasExpectedHeader(upload.data, STATS_HEADERS[file])) return fail(MSG.csvBadFormat);

    // Keep the previous file as .bak, then swap in the new one.
    const target = path.join(DIRS.csv, STATS_FILES[file]);
    const temp = `${target}.upload`;
    await fs.promises.writeFile(temp, upload.data);
    await fs.promises.copyFile(target, `${target}.bak`).catch(() => {});
    await fs.promises.rename(temp, target);
    await audit(req, 'stats_update', STATS_FILES[file]);
    req.flash('success', MSG.csvUpdated);
    res.redirect(back);
});

module.exports = router;
