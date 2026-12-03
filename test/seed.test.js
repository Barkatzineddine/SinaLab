// Demo data script: creates data, is idempotent, and --reset removes only what it created.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, DIRS, request, startDb, stopDb } = require('./helpers');
const { seed, reset, tinyPdf } = require('../scripts/seed');
const User = require('../models/user');
const Patient = require('../models/patient');
const Medecin = require('../models/medecin');
const Result = require('../models/result');
const Message = require('../models/message');
const Publication = require('../models/publication');
const Reservation = require('../models/reservation');
const FeedBack = require('../models/feedBack');
const Recrutement = require('../models/recrutement');

const manifestPath = path.join(os.tmpdir(), `sinalab-seed-test-${process.pid}.json`);
const quiet = () => {};
const MODELS = { User, Patient, Medecin, Result, Message, Publication, Reservation, FeedBack, Recrutement };
const counts = async () => Object.fromEntries(await Promise.all(Object.entries(MODELS).map(async ([k, M]) => [k, await M.countDocuments()])));

before(startDb);
after(async () => {
    await reset({ manifestPath, log: quiet }).catch(() => {});
    fs.rmSync(manifestPath, { force: true });
    await stopDb();
});

test('tinyPdf produces a PDF with a valid cross-reference table', () => {
    const pdf = tinyPdf(['Bilan lipidique', 'Prélèvement']).toString('latin1');
    assert.ok(pdf.startsWith('%PDF-1.4'));
    const xref = Number(pdf.match(/startxref\n(\d+)/)[1]);
    assert.equal(pdf.slice(xref, xref + 4), 'xref');
    const firstOffset = Number(pdf.match(/0000000000 65535 f \n(\d{10})/)[1]);
    assert.equal(pdf.slice(firstOffset, firstOffset + 7), '1 0 obj');
});

test('seed refuses a short DEMO_PASSWORD', async () => {
    await assert.rejects(seed({ password: 'court', manifestPath, log: quiet }), /8 caractères/);
});

test('seed creates demo data, is idempotent, and reset removes only seeded data', async () => {
    const baseline = await counts();
    const first = await seed({ password: 'demo-password-1', manifestPath, log: quiet });
    assert.equal(first.password, 'demo-password-1');
    const seeded = await counts();
    assert.equal(seeded.Medecin - baseline.Medecin, 3);
    assert.equal(seeded.Patient - baseline.Patient, 8);
    for (const key of ['Result', 'Message', 'Publication', 'Reservation', 'FeedBack', 'Recrutement']) {
        assert.ok(seeded[key] > baseline[key], `${key} was not seeded`);
    }
    assert.equal(seeded.Publication - baseline.Publication, 5);
    assert.equal(seeded.Reservation - baseline.Reservation, 12);
    assert.equal(seeded.FeedBack - baseline.FeedBack, 6);
    assert.equal(seeded.Recrutement - baseline.Recrutement, 3);
    assert.equal(await FeedBack.countDocuments({ read: true }), 3);
    assert.ok(await Reservation.exists({ status: 'traitée' }));
    assert.ok(await Patient.exists({ username: 'sofiane', 'medecins.1': { $exists: true } }), 'a patient followed by two doctors');

    // Files exist and the demo accounts can sign in.
    const result = await Result.findOne({}).lean();
    assert.ok(fs.existsSync(path.join(DIRS.results, result.path)));
    const pub = await Publication.findOne({}).lean();
    assert.match(pub.img, /\.webp$/);
    assert.ok(fs.existsSync(path.join(DIRS.publications, pub.img)));
    const agent = request.agent(app);
    const signIn = await agent.post('/sign-in').type('form').send({ username: 'admindemo', password: 'demo-password-1' });
    assert.equal(signIn.headers.location, '/');
    assert.equal((await agent.get('/')).status, 200);

    // Second run: nothing new, existing passwords untouched.
    const second = await seed({ manifestPath, log: quiet });
    assert.deepEqual(await counts(), seeded);
    assert.equal(second.password, null);
    assert.ok(Object.values(second.created).every((n) => n === 0));

    // An account created outside the seed survives the reset.
    await User.register(new User({ username: 'vraicompte', email: 'vrai@example.com', type: 'Admin' }), 'real-password-1');
    await reset({ manifestPath, log: quiet });
    const after = await counts();
    assert.equal(after.Patient, baseline.Patient);
    assert.equal(after.Medecin, baseline.Medecin);
    assert.equal(after.Publication, baseline.Publication);
    assert.equal(after.Message, baseline.Message);
    assert.ok(await User.exists({ username: 'vraicompte' }));
    assert.ok(await User.exists({ username: 'admin1' }), 'the configured admin is kept');
    await new Promise((r) => setTimeout(r, 50)); // file removal is asynchronous
    assert.equal(fs.existsSync(path.join(DIRS.results, result.path)), false);
    assert.equal(fs.existsSync(path.join(DIRS.publications, pub.img)), false);
    assert.equal(fs.existsSync(manifestPath), false);
});
