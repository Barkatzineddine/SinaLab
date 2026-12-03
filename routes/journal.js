// Audit trail of sensitive actions (admin).
const express = require('express');
const AuditLog = require('../models/auditLog');
const { isAdmin } = require('../lib/access');
const { paginate, pageNumber, searchRegex, toText } = require('../lib/http');
const { AUDIT_LABELS } = require('../lib/audit');

const router = express.Router();

router.get('/journal', isAdmin, async (req, res) => {
    const q = toText(req.query.q, 50);
    const action = AuditLog.ACTIONS.includes(req.query.action) ? req.query.action : '';
    const rx = searchRegex(q);
    const filter = {
        ...(action && { action }),
        ...(rx && { $or: [{ actorName: rx }, { target: rx }, { ip: rx }] }),
    };
    const pagination = await paginate(AuditLog, filter, { page: pageNumber(req) });
    res.render('journal', { entries: pagination.items, pagination, q, action, actions: AuditLog.ACTIONS, actionLabels: AUDIT_LABELS });
});

module.exports = router;
