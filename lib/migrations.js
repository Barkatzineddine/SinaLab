// Idempotent data migrations, run at startup (cheap when there is nothing to do).
// They bring documents written by the 2023 version up to the current schemas, then
// sync the indexes (this drops the old unique index on phone).
// Raw collection calls are used on purpose: they bypass schema casting and strict mode.
const Admin = require('../models/admin');
const Medecin = require('../models/medecin');
const Patient = require('../models/patient');
const User = require('../models/user');
const Result = require('../models/result');
const Message = require('../models/message');
const Publication = require('../models/publication');
const Reservation = require('../models/reservation');
const FeedBack = require('../models/feedBack');
const Recrutement = require('../models/recrutement');
const AuditLog = require('../models/auditLog');
const { DEFAULT_PHOTO } = require('./config');
const { logger } = require('./logger');

const ALL_MODELS = [Admin, Medecin, Patient, User, Result, Message, Publication, Reservation, FeedBack, Recrutement, AuditLog];
const PROFILES = [Admin, Medecin, Patient];

async function migrate() {
    const changed = {};
    const count = (key, res) => { if (res?.modifiedCount) changed[key] = (changed[key] || 0) + res.modifiedCount; };

    // Phone numbers were stored as numbers (leading 0 lost): keep them as strings from now on.
    for (const M of [...PROFILES, Reservation]) {
        count('phone', await M.collection.updateMany({ phone: { $type: 'number' } }, [{ $set: { phone: { $toString: { $toLong: '$phone' } } } }]));
    }

    // Doctor-patient links were stored on both sides; Patient.medecins is now the only one.
    for (const doc of await Medecin.collection.find({ patients: { $exists: true } }, { projection: { patients: 1 } }).toArray()) {
        if (doc.patients?.length) {
            count('links', await Patient.collection.updateMany({ _id: { $in: doc.patients } }, { $addToSet: { medecins: doc._id } }));
        }
    }
    count('links', await Medecin.collection.updateMany({ patients: { $exists: true } }, { $unset: { patients: '' } }));

    // Patient.results duplicated Result.owner.
    for (const doc of await Patient.collection.find({ results: { $exists: true } }, { projection: { results: 1 } }).toArray()) {
        if (doc.results?.length) {
            await Result.collection.updateMany({ _id: { $in: doc.results }, owner: { $exists: false } }, { $set: { owner: doc._id } });
        }
    }
    count('results', await Patient.collection.updateMany({ results: { $exists: true } }, { $unset: { results: '' } }));

    // Profiles used to carry their own (unused) password hash, and Admin two unused arrays.
    for (const M of PROFILES) {
        count('profiles', await M.collection.updateMany({ $or: [{ hash: { $exists: true } }, { salt: { $exists: true } }] }, { $unset: { hash: '', salt: '' } }));
    }
    count('profiles', await Admin.collection.updateMany({ $or: [{ patiens: { $exists: true } }, { medecins: { $exists: true } }] }, { $unset: { patiens: '', medecins: '' } }));

    // Profile photos are now served from /photos/ to logged-in users only.
    for (const M of [...PROFILES, User]) {
        count('photos', await M.collection.updateMany(
            { photo: { $exists: true, $nin: [DEFAULT_PHOTO, null, ''], $not: /^\/photos\// } },
            [{ $set: { photo: { $concat: ['/photos/', { $ltrim: { input: '$photo', chars: '/' } }] } } }],
        ));
    }

    // New fields with a default value.
    count('recrutement', await Recrutement.collection.updateMany({ poste: { $exists: false }, profession: { $exists: true } }, [{ $set: { poste: '$profession' } }, { $unset: 'profession' }]));
    count('recrutement', await Recrutement.collection.updateMany({ status: { $exists: false } }, { $set: { status: 'nouvelle' } }));
    count('reservation', await Reservation.collection.updateMany({ status: { $exists: false } }, { $set: { status: 'nouvelle' } }));
    count('reservation', await Reservation.collection.updateMany({ lieu: { $exists: false } }, [{ $set: { lieu: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$adresse', ''] } }, 0] }, 'domicile', 'laboratoire'] } } }]));
    count('feedback', await FeedBack.collection.updateMany({ read: { $exists: false } }, { $set: { read: false } }));

    // Documents created before timestamps existed: use the creation time stored in the ObjectId.
    for (const M of ALL_MODELS) {
        count('timestamps', await M.collection.updateMany({ createdAt: { $exists: false } }, [{ $set: { createdAt: { $toDate: '$_id' }, updatedAt: { $toDate: '$_id' } } }]));
    }
    // Result and Message had a duplicate "date" field next to createdAt.
    for (const M of [Result, Message]) {
        count('dates', await M.collection.updateMany({ date: { $exists: true } }, { $unset: { date: '' } }));
    }

    for (const M of ALL_MODELS) await M.syncIndexes();

    if (Object.keys(changed).length) logger.info('data migrated', { changed });
    return changed;
}

module.exports = { migrate };
