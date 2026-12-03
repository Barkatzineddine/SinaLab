// Public forms and API of the site vitrine (contract shared with SinaLabInfo).
process.env.PUBLIC_FORM_RATE_LIMIT = '40';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, DIRS, request, startDb, stopDb } = require('./helpers');
const Reservation = require('../models/reservation');
const FeedBack = require('../models/feedBack');
const Recrutement = require('../models/recrutement');
const Publication = require('../models/publication');

const FRONT = 'http://front.test';
const json = (url) => request(app).post(url).set('Origin', FRONT).set('Accept', 'application/json');
const native = (url) => request(app).post(url).set('Origin', FRONT);
const tomorrow = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
const createdFiles = [];

before(startDb);
after(async () => {
    for (const [dir, name] of createdFiles) fs.rmSync(path.join(dir, name), { force: true });
    await stopDb();
});

const validReservation = () => ({
    name: 'Karima Test', phone: '0550 12 34 56', email: 'karima@example.com', lieu: 'laboratoire',
    date: tomorrow(), creneau: 'matin', analyses: 'Bilan lipidique', consentement: 'on',
});

test('reservation (fetch): JSON success, phone stored as a string with its leading 0', async () => {
    const res = await json('/reservation').type('form').send(validReservation());
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.match(res.body.message, /rendez-vous/);
    const saved = await Reservation.findOne({ name: 'Karima Test' }).lean();
    assert.equal(saved.phone, '0550123456');
    assert.equal(typeof saved.phone, 'string');
    assert.equal(saved.status, 'nouvelle');
    assert.equal(saved.lieu, 'laboratoire');
    assert.equal(saved.creneau, 'matin');
    assert.ok(saved.date instanceof Date);
});

test('reservation accepts a JSON body and "+213" numbers', async () => {
    const res = await json('/reservation').send({ ...validReservation(), name: 'Omar Json', phone: '+213 550-12.34.56', lieu: 'domicile', adresse: '1 rue Fictive, Alger', consentement: true });
    assert.equal(res.status, 200);
    const saved = await Reservation.findOne({ name: 'Omar Json' }).lean();
    assert.equal(saved.phone, '+213550123456');
    assert.equal(saved.adresse, '1 rue Fictive, Alger');
});

test('reservation (native form): redirects back to the public site', async () => {
    const res = await native('/reservation').type('form').send({ ...validReservation(), name: 'Sans Javascript' });
    assert.equal(res.headers.location, `${FRONT}/reservation?envoye=1`);
});

test('invalid reservation: no document, French messages per field, never the back-office sign-in', async () => {
    const before = await Reservation.countDocuments();
    const bad = { name: 'A', phone: 'abc', email: 'pas-un-email', lieu: 'domicile', adresse: '', date: '2000-01-01', consentement: '' };

    const res = await json('/reservation').type('form').send(bad);
    assert.equal(res.status, 400);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error, 'validation');
    assert.match(res.body.fields.name, /au moins 2 caractères/);
    assert.match(res.body.fields.phone, /téléphone n’est pas valide/);
    assert.match(res.body.fields.email, /e-mail n’est pas valide/);
    assert.match(res.body.fields.adresse, /domicile/);
    assert.match(res.body.fields.date, /aujourd’hui ou plus tard/);
    assert.match(res.body.fields.consentement, /accepter/);

    const redirect = await native('/reservation').type('form').send(bad);
    assert.equal(redirect.headers.location, `${FRONT}/reservation?erreur=validation`);
    assert.doesNotMatch(redirect.headers.location, /sign-in/);
    assert.equal(await Reservation.countDocuments(), before);
});

test('a malformed JSON body gets a JSON validation error, not an error page', async () => {
    const res = await json('/reservation').set('Content-Type', 'application/json').send('{"name": ');
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'validation');
});

test('feedback: JSON and native responses, invalid input rejected', async () => {
    const ok = await json('/feedBack').type('form').send({ name: 'Visiteur', email: 'v@example.com', message: 'Merci beaucoup', consentement: 'on' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.ok, true);
    const saved = await FeedBack.findOne({ email: 'v@example.com' }).lean();
    assert.equal(saved.read, false);
    assert.ok(saved.createdAt);

    const native1 = await native('/feedBack').type('form').send({ name: 'Visiteur', email: 'v2@example.com', message: 'Bonjour', consentement: 'on' });
    assert.equal(native1.headers.location, `${FRONT}/?avis=envoye#contact`);

    const bad = await json('/feedBack').type('form').send({ name: 'Visiteur', email: 'nope', message: 'x' });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.fields.email && bad.body.fields.message && bad.body.fields.consentement);
    const badNative = await native('/feedBack').type('form').send({ name: 'Visiteur' });
    assert.equal(badNative.headers.location, `${FRONT}/?erreur=validation#contact`);
    assert.equal(await FeedBack.countDocuments({ email: 'nope' }), 0);
});

test('application: stores email, poste, original file names and status', async () => {
    const res = await json('/recrutement')
        .field('name', 'Amel Candidate')
        .field('email', 'Amel@Example.com')
        .field('poste', 'Technicienne de laboratoire')
        .field('consentement', 'on')
        .attach('cv', PDF, 'mon cv.pdf')
        .attach('ldm', PDF, 'lettre.docx');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.ok, true);
    const saved = await Recrutement.findOne({ name: 'Amel Candidate' }).lean();
    assert.equal(saved.email, 'amel@example.com');
    assert.equal(saved.poste, 'Technicienne de laboratoire');
    assert.equal(saved.cvName, 'mon cv.pdf');
    assert.equal(saved.ldmName, 'lettre.docx');
    assert.equal(saved.status, 'nouvelle');
    assert.match(saved.cv, /^[0-9a-f-]{36}\.pdf$/);
    assert.ok(fs.existsSync(path.join(DIRS.cv, saved.cv)));
    createdFiles.push([DIRS.cv, saved.cv], [DIRS.ldm, saved.ldm]);
});

test('application: the legacy "profession" field is accepted (native form redirect)', async () => {
    const res = await native('/recrutement')
        .field('name', 'Ancien Formulaire')
        .field('email', 'ancien@example.com')
        .field('profession', 'Infirmier')
        .field('consentement', 'on')
        .attach('cv', PDF, 'cv.pdf')
        .attach('ldm', PDF, 'ldm.pdf');
    assert.equal(res.headers.location, `${FRONT}/recrutement/candidature?envoye=1`);
    const saved = await Recrutement.findOne({ email: 'ancien@example.com' }).lean();
    assert.equal(saved.poste, 'Infirmier');
    createdFiles.push([DIRS.cv, saved.cv], [DIRS.ldm, saved.ldm]);
});

test('application: missing or wrong files are refused with "fichiers"', async () => {
    const before = await Recrutement.countDocuments();
    const missing = await json('/recrutement')
        .field('name', 'Sans Lettre').field('email', 's@example.com').field('poste', 'Secrétaire').field('consentement', 'on')
        .attach('cv', PDF, 'cv.pdf');
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error, 'fichiers');
    assert.ok(missing.body.fields.ldm);

    const wrongType = await native('/recrutement')
        .field('name', 'Mauvais Type').field('email', 'm@example.com').field('poste', 'Secrétaire').field('consentement', 'on')
        .attach('cv', Buffer.from('<script>'), 'cv.html')
        .attach('ldm', PDF, 'ldm.pdf');
    assert.equal(wrongType.headers.location, `${FRONT}/recrutement/candidature?erreur=fichiers`);
    assert.equal(await Recrutement.countDocuments(), before);
});

test('application: a file above 10 MB gives 413 "taille" (JSON) or ?erreur=taille', async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1, 0x20);
    const res = await json('/recrutement')
        .field('name', 'Gros Fichier').field('email', 'g@example.com').field('poste', 'Biologiste').field('consentement', 'on')
        .attach('cv', big, 'cv.pdf')
        .attach('ldm', PDF, 'ldm.pdf');
    assert.equal(res.status, 413);
    assert.equal(res.body.error, 'taille');
    assert.match(res.body.message, /10 Mo/);

    const redirect = await native('/recrutement')
        .field('name', 'Gros Fichier').field('email', 'g@example.com').field('poste', 'Biologiste').field('consentement', 'on')
        .attach('cv', big, 'cv.pdf')
        .attach('ldm', PDF, 'ldm.pdf');
    assert.equal(redirect.headers.location, `${FRONT}/recrutement/candidature?erreur=taille`);
    assert.equal(await Recrutement.countDocuments({ email: 'g@example.com' }), 0);
});

test('publications API: newest first, excerpt, absolute image URL, limit, cache, 404', async () => {
    const long = 'Texte de démonstration. '.repeat(40);
    const older = await new Publication({ title: 'Ancienne', content: long, createdAt: new Date('2025-01-01'), updatedAt: new Date('2025-01-01') }).save({ timestamps: false });
    const newer = await Publication.create({ title: 'Récente', content: '<p>Court</p> contenu', description: 'Résumé' });

    const list = await request(app).get('/api-pub').set('Origin', FRONT);
    assert.equal(list.status, 200);
    assert.equal(list.headers['access-control-allow-origin'], FRONT);
    assert.match(list.headers['cache-control'], /public, max-age=60/);
    assert.equal(list.body[0].title, 'Récente');
    assert.equal(list.body[0].excerpt, 'Court contenu');
    assert.equal(list.body[0].content, undefined, 'the list does not send the full content');
    assert.match(list.body[0].img, /^http:\/\/localhost:\d+\/default\.jpg$/);
    assert.ok(list.body[0].createdAt);
    assert.ok(list.body[1].excerpt.length <= 221 && list.body[1].excerpt.endsWith('…'));

    const limited = await request(app).get('/api-pub?limit=1');
    assert.equal(limited.body.length, 1);
    const capped = await request(app).get('/api-pub?limit=500');
    assert.ok(capped.body.length <= 50);

    const one = await request(app).get(`/api-pub/${older._id}`);
    assert.equal(one.status, 200);
    assert.equal(one.body.content, long);
    assert.equal((await request(app).get(`/api-pub/${newer._id}`)).body.title, 'Récente');

    for (const id of ['000000000000000000000000', 'not-an-id']) {
        const missing = await request(app).get(`/api-pub/${id}`);
        assert.equal(missing.status, 404);
        assert.deepEqual(missing.body, { ok: false, error: 'introuvable' });
    }
});

test('health check', async () => {
    const res = await request(app).get('/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok', db: true });
});

// Keep last: it uses up the public-form quota for this IP.
test('public forms are rate limited with a "quota" answer', async () => {
    let res;
    for (let i = 0; i < 45; i++) {
        res = await json('/feedBack').type('form').send({ name: 'Robot', email: 'robot@example.com', message: 'Encore', consentement: 'on' });
        if (res.status === 429) break;
    }
    assert.equal(res.status, 429);
    assert.equal(res.body.error, 'quota');
    assert.match(res.body.message, /Réessayez/);
    const redirect = await native('/reservation').type('form').send(validReservation());
    assert.equal(redirect.headers.location, `${FRONT}/reservation?erreur=quota`);
});
