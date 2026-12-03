// Startup migrations: documents written by the 2023 version stay readable and get the new fields.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDb, stopDb, mongoose } = require('./helpers');
const { migrate } = require('../lib/migrations');
const Patient = require('../models/patient');
const Medecin = require('../models/medecin');
const Result = require('../models/result');
const Reservation = require('../models/reservation');
const Recrutement = require('../models/recrutement');
const FeedBack = require('../models/feedBack');

before(startDb);
after(stopDb);

test('legacy documents are migrated, idempotently', async () => {
    const { ObjectId } = mongoose.Types;
    const doctorId = new ObjectId();
    const patientId = new ObjectId();
    const resultId = new ObjectId();
    // Index created by the 2023 schema (phone: { unique: true }).
    await Patient.collection.createIndex({ phone: 1 }, { unique: true, name: 'phone_1' });
    await Medecin.collection.insertOne({ _id: doctorId, username: 'oldDoc', email: 'old.doc@example.com', phone: 555123456, patients: [patientId], hash: 'h', salt: 's', photo: '/zinou.jpg' });
    await Patient.collection.insertOne({ _id: patientId, username: 'oldPat', email: 'old.pat@example.com', phone: 661000000, results: [resultId], medecins: [] });
    await Result.collection.insertOne({ _id: resultId, name: 'Ancien', path: 'x.pdf', owner: patientId, date: new Date() });
    await Reservation.collection.insertOne({ name: 'Ancienne', phone: 550123456, adresse: 'Alger', email: '' });
    await Recrutement.collection.insertOne({ name: 'Candidat', cv: 'a.pdf', ldm: 'b.pdf', profession: 'Infirmier' });
    await FeedBack.collection.insertOne({ name: 'Visiteur', email: 'v@example.com', message: 'Bonjour' });

    const changed = await migrate();
    assert.ok(Object.keys(changed).length > 0);

    const doctor = await Medecin.collection.findOne({ _id: doctorId });
    assert.equal(doctor.phone, '555123456');
    assert.equal(doctor.patients, undefined);
    assert.equal(doctor.hash, undefined);
    assert.equal(doctor.photo, '/photos/zinou.jpg');
    assert.ok(doctor.createdAt instanceof Date);

    const patient = await Patient.collection.findOne({ _id: patientId });
    assert.deepEqual(patient.medecins.map(String), [String(doctorId)]);
    assert.equal(patient.results, undefined);
    assert.equal((await Result.collection.findOne({ _id: resultId })).date, undefined);

    const reservation = await Reservation.findOne({ name: 'Ancienne' }).lean();
    assert.equal(reservation.phone, '550123456');
    assert.equal(reservation.status, 'nouvelle');
    assert.equal(reservation.lieu, 'domicile');

    const recru = await Recrutement.findOne({ name: 'Candidat' }).lean();
    assert.equal(recru.poste, 'Infirmier');
    assert.equal(recru.profession, undefined);
    assert.equal(recru.status, 'nouvelle');
    assert.equal((await FeedBack.findOne({ name: 'Visiteur' }).lean()).read, false);

    // The unique index on phone is gone: two profiles may share a number.
    const indexes = await Patient.collection.indexes();
    assert.ok(!indexes.some((i) => i.key.phone && i.unique));

    // Second run: nothing left to change.
    assert.deepEqual(await migrate(), {});
});
