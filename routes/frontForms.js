// Reservations and visitor messages: public forms of the site vitrine and their admin pages.
const express = require('express');
const Reservation = require('../models/reservation');
const FeedBack = require('../models/feedBack');
const { isAdmin } = require('../lib/access');
const { isId, paginate, pageNumber, searchRegex, toText, wantsJson, backTo } = require('../lib/http');
const { publicFormLimiter } = require('../lib/security');
const { publicSuccess, publicFailure } = require('../lib/publicForms');
const { RESERVATION_STATUSES, LABELS, normalizePhone } = require('../lib/format');
const { audit } = require('../lib/audit');
const { MSG } = require('../lib/messages');
const schemas = require('../schemas');

const router = express.Router();

/* public forms */

router.post('/reservation', publicFormLimiter, async (req, res) => {
    const { value, error, fields } = schemas.validate(schemas.reservation, req.body);
    if (error) return publicFailure(req, res, 'reservation', 'validation', { message: error, fields });
    await Reservation.create({
        name: value.name,
        phone: value.phone,
        email: value.email || undefined,
        lieu: value.lieu,
        adresse: value.lieu === 'domicile' ? value.adresse : undefined,
        date: value.date ? new Date(`${value.date}T00:00:00Z`) : undefined,
        creneau: value.creneau || undefined,
        analyses: value.analyses || undefined,
    });
    publicSuccess(req, res, 'reservation');
});

router.post('/feedBack', publicFormLimiter, async (req, res) => {
    const { value, error, fields } = schemas.validate(schemas.feedback, req.body);
    if (error) return publicFailure(req, res, 'feedback', 'validation', { message: error, fields });
    await FeedBack.create({ name: value.name, email: value.email, message: value.message });
    publicSuccess(req, res, 'feedback');
});

/* reservations (admin) */

router.get('/reservations', isAdmin, async (req, res) => {
    const q = toText(req.query.q, 50);
    const status = RESERVATION_STATUSES.includes(req.query.status) ? req.query.status : '';
    const rx = searchRegex(q);
    const phoneRx = searchRegex(normalizePhone(q));
    const filter = {
        ...(status && { status }),
        ...(rx && { $or: [{ name: rx }, { email: rx }, { analyses: rx }, { adresse: rx }, ...(phoneRx ? [{ phone: phoneRx }] : [])] }),
    };
    const [pagination, counts] = await Promise.all([
        paginate(Reservation, filter, { page: pageNumber(req), populate: { path: 'handledBy', select: 'username' } }),
        Reservation.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    const statusCounts = Object.fromEntries(counts.map((c) => [c._id, c.n]));
    res.render('reservations', { reservations: pagination.items, pagination, q, status, statuses: RESERVATION_STATUSES, statusCounts });
});

router.patch('/reservations/:id/status', isAdmin, async (req, res) => {
    const { id } = req.params;
    const { value, error } = schemas.validate(schemas.reservationStatus, req.body);
    const reservation = !error && isId(id)
        ? await Reservation.findByIdAndUpdate(id, { status: value.status, handledBy: req.user._id }, { returnDocument: 'after' })
        : null;
    const message = error ? MSG.invalidStatus : (reservation ? MSG.reservationStatus(LABELS.reservationStatus[reservation.status]) : MSG.notFound);
    if (reservation) await audit(req, 'reservation_status', `${reservation.name} : ${reservation.status}`);
    if (wantsJson(req)) {
        return reservation ? res.json({ ok: true, status: reservation.status, message }) : res.status(error ? 400 : 404).json({ ok: false, message });
    }
    req.flash(reservation ? 'success' : 'error', message);
    res.redirect(backTo(req, '/reservations'));
});

router.delete('/reservations/:id', isAdmin, async (req, res) => {
    const { id } = req.params;
    const reservation = isId(id) ? await Reservation.findByIdAndDelete(id) : null;
    if (reservation) {
        await audit(req, 'delete_reservation', reservation.name);
        req.flash('success', MSG.reservationDeleted);
    } else {
        req.flash('error', MSG.notFound);
    }
    res.redirect(backTo(req, '/reservations'));
});

/* visitor messages (admin) */

const FEEDBACK_FILTERS = { 'non-lus': { read: false }, lus: { read: true } };

router.get('/feedBack', isAdmin, async (req, res) => {
    const q = toText(req.query.q, 50);
    const status = FEEDBACK_FILTERS[req.query.status] ? req.query.status : '';
    const rx = searchRegex(q);
    const filter = {
        ...(status && FEEDBACK_FILTERS[status]),
        ...(rx && { $or: [{ name: rx }, { email: rx }, { message: rx }] }),
    };
    const [pagination, unreadCount] = await Promise.all([
        paginate(FeedBack, filter, { page: pageNumber(req), sort: { read: 1, createdAt: -1 } }),
        FeedBack.countDocuments({ read: false }),
    ]);
    res.render('feedBack', { feeds: pagination.items, pagination, q, status, statuses: Object.keys(FEEDBACK_FILTERS), unreadCount });
});

// Marks one message as read (or unread with read=false).
router.patch('/feedBack/:id/read', isAdmin, async (req, res) => {
    const { id } = req.params;
    const read = !['false', '0'].includes(String(req.body.read));
    const feed = isId(id) ? await FeedBack.findByIdAndUpdate(id, { read }, { returnDocument: 'after' }) : null;
    const message = feed ? (read ? MSG.feedbackRead : MSG.feedbackUnread) : MSG.notFound;
    if (wantsJson(req)) return feed ? res.json({ ok: true, read, message }) : res.status(404).json({ ok: false, message });
    req.flash(feed ? 'success' : 'error', message);
    res.redirect(backTo(req, '/feedBack'));
});

router.post('/feedBack/read-all', isAdmin, async (req, res) => {
    await FeedBack.updateMany({ read: false }, { read: true });
    if (wantsJson(req)) return res.json({ ok: true, message: MSG.feedbackAllRead });
    req.flash('success', MSG.feedbackAllRead);
    res.redirect(backTo(req, '/feedBack'));
});

router.delete('/feedBack/:id', isAdmin, async (req, res) => {
    const { id } = req.params;
    const feed = isId(id) ? await FeedBack.findByIdAndDelete(id) : null;
    if (feed) {
        await audit(req, 'delete_feedback', feed.email);
        req.flash('success', MSG.feedbackDeleted);
    } else {
        req.flash('error', MSG.notFound);
    }
    res.redirect(backTo(req, '/feedBack'));
});

module.exports = router;
