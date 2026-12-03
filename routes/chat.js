// Messaging between admins, doctors and patients (see canChat for who may talk to whom).
const express = require('express');
const User = require('../models/user');
const Patient = require('../models/patient');
const Medecin = require('../models/medecin');
const Message = require('../models/message');
const { isLoggedIn, isUser, canChat } = require('../lib/access');
const { isId } = require('../lib/http');
const { MSG } = require('../lib/messages');
const schemas = require('../schemas');

const router = express.Router();
const HISTORY_LIMIT = 100;
const USER_FIELDS = 'username type photo';

// Unread messages sent to `user`, as { senderId: count }.
async function unreadBySender(user) {
    const rows = await Message.aggregate([
        { $match: { to: user._id, readAt: null } },
        { $group: { _id: '$owner', n: { $sum: 1 } } },
    ]);
    return Object.fromEntries(rows.map((r) => [String(r._id), r.n]));
}

router.get('/chatList', isLoggedIn, async (req, res) => {
    const me = req.user;
    let admins = [];
    let medecins = [];
    let patients = [];
    if (me.type === 'Admin') {
        [medecins, patients] = await Promise.all([
            User.find({ type: 'Medecin' }, USER_FIELDS).sort({ username: 1 }).lean(),
            User.find({ type: 'Patient' }, USER_FIELDS).sort({ username: 1 }).lean(),
        ]);
        admins = await User.find({ type: 'Admin', _id: { $ne: me._id } }, USER_FIELDS).sort({ username: 1 }).lean();
    } else if (me.type === 'Medecin') {
        const medecin = await Medecin.findOne({ username: me.username }, '_id');
        const own = medecin ? await Patient.find({ medecins: medecin._id }, 'username').lean() : [];
        patients = await User.find({ username: { $in: own.map((p) => p.username) } }, USER_FIELDS).sort({ username: 1 }).lean();
        admins = await User.find({ type: 'Admin' }, USER_FIELDS).sort({ username: 1 }).lean();
    } else {
        const patient = await Patient.findOne({ username: me.username }, 'medecins').lean();
        const own = patient ? await Medecin.find({ _id: { $in: patient.medecins } }, 'username').lean() : [];
        medecins = await User.find({ username: { $in: own.map((m) => m.username) } }, USER_FIELDS).sort({ username: 1 }).lean();
        admins = await User.find({ type: 'Admin' }, USER_FIELDS).sort({ username: 1 }).lean();
    }
    res.render('chatList', { theUser: me, admins, medecins, patients, unread: await unreadBySender(me) });
});

router.get('/chatList/:id1/:id2', isLoggedIn, isUser, async (req, res) => {
    const { id1, id2 } = req.params;
    const to = isId(id2) ? await User.findById(id2, USER_FIELDS) : null;
    if (!(await canChat(req.user, to))) {
        req.flash('error', MSG.denied);
        return res.redirect('/chatList');
    }
    // Latest messages of the conversation, shown oldest first.
    const messages = await Message.find({
        $or: [{ owner: req.user._id, to: to._id }, { owner: to._id, to: req.user._id }],
    }).sort({ createdAt: -1 }).limit(HISTORY_LIMIT).populate('owner', USER_FIELDS).lean();
    messages.reverse();
    await Message.updateMany({ owner: to._id, to: req.user._id, readAt: null }, { readAt: new Date() });
    res.render('chat', { me: req.user, owner: req.user, to, messages, id1, id2 });
});

router.post('/chatList/:id1/:id2', isLoggedIn, isUser, async (req, res) => {
    const { id1, id2 } = req.params;
    const to = isId(id2) ? await User.findById(id2, USER_FIELDS) : null;
    if (!(await canChat(req.user, to))) {
        req.flash('error', MSG.denied);
        return res.redirect('/chatList');
    }
    const { value, error } = schemas.validate(schemas.chatMessage, req.body);
    if (error) req.flash('error', error);
    else await Message.create({ content: value.message, owner: req.user._id, to: to._id });
    res.redirect(`/chatList/${id1}/${id2}`);
});

module.exports = router;
