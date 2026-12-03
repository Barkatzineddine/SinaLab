// Back-office features: dashboard, statuses, pagination, search, publications,
// downloads, account deletion cascade, registration rollback, journal, logout.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, DIRS, request, ADMIN, startDb, stopDb, login, register } = require('./helpers');
const User = require('../models/user');
const Patient = require('../models/patient');
const Medecin = require('../models/medecin');
const Result = require('../models/result');
const Message = require('../models/message');
const Reservation = require('../models/reservation');
const FeedBack = require('../models/feedBack');
const Recrutement = require('../models/recrutement');
const Publication = require('../models/publication');
const AuditLog = require('../models/auditLog');

let admin;
const createdFiles = [];

before(async () => {
    await startDb();
    admin = await login(ADMIN.username, ADMIN.password);
    await register(admin, { username: 'drhouse', email: 'house@example.com', phone: '0550 00 00 01', password: 'doctor-pass-1', type: 'Medecin' });
    await register(admin, { username: 'alice', email: 'alice@example.com', phone: '0661 00 00 02', password: 'patient-pass-1', type: 'Patient', medecin: 'drhouse' });
    await register(admin, { username: 'bob', email: 'bob@example.com', phone: '0661000003', password: 'patient-pass-2', type: 'Patient', medecin: 'drhouse' });
    await Reservation.create([
        { name: 'Réservation Une', phone: '0550111111', lieu: 'laboratoire' },
        { name: 'Réservation Deux', phone: '0550222222', lieu: 'domicile', adresse: '2 rue Fictive' },
    ]);
    await FeedBack.create([
        { name: 'Avis Un', email: 'a1@example.com', message: 'Premier message' },
        { name: 'Avis Deux', email: 'a2@example.com', message: 'Second message' },
    ]);
});

after(async () => {
    for (const [dir, name] of createdFiles) fs.rmSync(path.join(dir, name), { force: true });
    await stopDb();
});

async function uploadResult(agent, username, title) {
    const res = await agent.post('/send-result').field('username', username).field('title', title)
        .attach('result', Buffer.from('%PDF-1.4\n%%EOF\n'), 'scan.pdf');
    assert.equal(res.headers.location, '/send-result');
    const result = await Result.findOne({ name: title }).lean();
    createdFiles.push([DIRS.results, result.path]);
    return result;
}

test('admin dashboard shows the counters', async () => {
    const res = await admin.get('/');
    assert.equal(res.status, 200);
    assert.match(res.text, /Tableau de bord/);
    // Stat cards: <span class="stat-card__value">N</span> <span class="stat-card__label">Label</span>
    const stat = (n, label) => new RegExp(`stat-card__value">${n}</span>\\s*<span class="stat-card__label">${label}<`);
    assert.match(res.text, stat(2, 'Patients'));
    assert.match(res.text, stat(1, 'Médecins'));
    assert.match(res.text, stat(2, 'Réservations à traiter'));
    assert.match(res.text, stat(2, 'Avis non lus'));
    assert.match(res.text, /Réservation Une/);
});

test('phones are stored as normalised strings', async () => {
    const alice = await Patient.findOne({ username: 'alice' }).lean();
    assert.equal(alice.phone, '0661000002');
});

test('every back-office page renders for each role', async () => {
    const doctor = await login('drhouse', 'doctor-pass-1');
    const patient = await login('alice', 'patient-pass-1');
    const alice = await Patient.findOne({ username: 'alice' });
    const house = await Medecin.findOne({ username: 'drhouse' });
    const pub = await Publication.create({ title: 'Page de test', content: 'Contenu de la publication de test.' });
    const recru = await Recrutement.create({ name: 'Candidat Test', email: 'c@example.com', poste: 'Biologiste', cv: 'x.pdf', ldm: 'y.pdf' });
    const aliceUser = await User.findOne({ username: 'alice' });
    const houseUser = await User.findOne({ username: 'drhouse' });

    const pages = {
        admin: [admin, ['/', '/register', '/patients', `/patients/${alice._id}`, '/medecins', `/medecins/${house._id}`, '/send-result',
            '/chatList', '/Publication', '/publications', `/publications/${pub._id}/edit`, '/recrutement', `/recrutement/${recru._id}`,
            '/reservations', '/reservations?status=nouvelle', '/feedBack', '/feedBack?status=non-lus', '/journal', '/stats', '/stats?type=two',
            '/updateProfile', '/updatePassword']],
        doctor: [doctor, ['/', '/patients', `/patients/${alice._id}`, '/chatList', `/chatList/${houseUser._id}/${aliceUser._id}`, '/updateProfile']],
        patient: [patient, ['/', '/results', '/chatList', `/chatList/${aliceUser._id}/${houseUser._id}`, '/updateProfile', '/updatePassword']],
    };
    for (const [role, [agent, urls]] of Object.entries(pages)) {
        for (const url of urls) {
            const res = await agent.get(url);
            assert.equal(res.status, 200, `${role} ${url} -> ${res.status} ${res.headers.location || ''}`);
            assert.doesNotMatch(res.text, /undefined|\[object Object\]/, `${role} ${url} shows undefined`);
        }
    }
    await Publication.deleteOne({ _id: pub._id });
    await Recrutement.deleteOne({ _id: recru._id });
});

test('reservation status can be changed and is audited', async () => {
    const reservation = await Reservation.findOne({ name: 'Réservation Une' });
    const res = await admin.post(`/reservations/${reservation._id}/status?_method=PATCH`).type('form').send({ status: 'traitée' });
    assert.equal(res.headers.location, '/reservations');
    const updated = await Reservation.findById(reservation._id).lean();
    assert.equal(updated.status, 'traitée');
    assert.ok(updated.handledBy);
    assert.ok(await AuditLog.exists({ action: 'reservation_status' }));

    const bad = await admin.patch(`/reservations/${reservation._id}/status`).set('Accept', 'application/json').send({ status: 'inconnu' });
    assert.equal(bad.status, 400);
    assert.equal((await Reservation.findById(reservation._id).lean()).status, 'traitée');

    const list = await admin.get('/reservations?status=traitée');
    assert.match(list.text, /Réservation Une/);
    assert.doesNotMatch(list.text, /Réservation Deux/);
});

test('feedback can be marked as read, one by one or all at once', async () => {
    const feed = await FeedBack.findOne({ name: 'Avis Un' });
    await admin.post(`/feedBack/${feed._id}/read?_method=PATCH`).type('form').send({ read: 'true' });
    assert.equal((await FeedBack.findById(feed._id).lean()).read, true);
    await admin.post(`/feedBack/${feed._id}/read?_method=PATCH`).type('form').send({ read: 'false' });
    assert.equal((await FeedBack.findById(feed._id).lean()).read, false);
    await admin.post('/feedBack/read-all');
    assert.equal(await FeedBack.countDocuments({ read: false }), 0);
});

test('application status can be changed; downloads are named with an extension', async () => {
    const cv = `${'c'.repeat(8)}-test-cv.pdf`;
    const ldm = `${'l'.repeat(8)}-test-ldm.docx`;
    fs.writeFileSync(path.join(DIRS.cv, cv), '%PDF-1.4');
    fs.writeFileSync(path.join(DIRS.ldm, ldm), 'docx');
    createdFiles.push([DIRS.cv, cv], [DIRS.ldm, ldm]);
    const recru = await Recrutement.create({ name: 'Amel Bensaïd', email: 'amel@example.com', poste: 'Technicienne', cv, ldm });

    await admin.post(`/recrutement/${recru._id}/status?_method=PATCH`).type('form').send({ status: 'en cours' });
    assert.equal((await Recrutement.findById(recru._id).lean()).status, 'en cours');

    const cvRes = await admin.get(`/recrutement/cv/${recru._id}/download`);
    assert.equal(cvRes.status, 200);
    assert.match(cvRes.headers['content-disposition'], /attachment; filename="CV - Amel Bensa.d\.pdf"/);
    const ldmRes = await admin.post(`/recrutement/ldm/${recru._id}`);
    assert.match(ldmRes.headers['content-disposition'], /Lettre de motivation - Amel Bensa.*\.docx/);
});

test('result downloads carry the file extension; a missing file gives a French 404', async () => {
    const result = await uploadResult(admin, 'alice', 'Bilan sanguin');
    const patient = await login('alice', 'patient-pass-1');
    const res = await patient.get(`/results/${result._id}/download`);
    assert.equal(res.status, 200);
    assert.match(res.headers['content-disposition'], /filename="Bilan sanguin\.pdf"/);
    const legacy = await patient.post(`/results/${result._id}`);
    assert.match(legacy.headers['content-disposition'], /Bilan sanguin\.pdf/);

    fs.rmSync(path.join(DIRS.results, result.path));
    const missing = await patient.get(`/results/${result._id}`);
    assert.equal(missing.status, 404);
    assert.match(missing.text, /Fichier introuvable/);
});

test('lists are paginated (20 per page) and searchable', async () => {
    const extra = Array.from({ length: 25 }, (_, i) => ({ username: `zpatient${String(i).padStart(2, '0')}`, email: `z${i}@example.com`, phone: '0550000000' }));
    await Patient.insertMany(extra);

    const page1 = await admin.get('/patients');
    const page2 = await admin.get('/patients?page=2');
    assert.equal(page2.status, 200);
    assert.match(page1.text, /Page 1 sur 2/);
    assert.match(page2.text, /Page 2 sur 2/);
    assert.match(page2.text, /zpatient24/);
    assert.doesNotMatch(page1.text, /zpatient24/);

    const search = await admin.get('/patients?q=ALI');
    assert.match(search.text, /alice/);
    assert.doesNotMatch(search.text, /zpatient00|>bob</);
    const regexChars = await admin.get('/patients?q=.*');
    assert.equal(regexChars.status, 200);
    assert.doesNotMatch(regexChars.text, /alice/, 'the search text is not a regular expression');

    const outOfRange = await admin.get('/patients?page=99');
    assert.match(outOfRange.text, /Page 2 sur 2/);
    await Patient.deleteMany({ username: /^zpatient/ });
});

test('a doctor only lists their own patients, also when searching', async () => {
    await register(admin, { username: 'drwho', email: 'who@example.com', phone: '1002', password: 'doctor-pass-2', type: 'Medecin' });
    await register(admin, { username: 'carol', email: 'carol@example.com', phone: '2003', password: 'patient-pass-3', type: 'Patient', medecin: 'drwho' });
    const house = await login('drhouse', 'doctor-pass-1');
    const res = await house.get('/patients?q=carol');
    assert.equal(res.status, 200);
    assert.doesNotMatch(res.text, /carol@example\.com/);
});

test('publications: create, edit, delete by id, and the old delete-by-title route', async () => {
    const created = await admin.post('/publications').field('title', 'Nouvelle analyse').field('content', 'Un contenu assez long.')
        .field('description', 'Résumé').attach('img', Buffer.from('fake image'), 'photo.png');
    assert.equal(created.headers.location, '/Publication');
    const pub = await Publication.findOne({ title: 'Nouvelle analyse' }).lean();
    assert.match(pub.img, /^[0-9a-f-]{36}\.png$/);
    assert.ok(fs.existsSync(path.join(DIRS.publications, pub.img)));

    const list = await admin.get('/Publication');
    assert.match(list.text, /Nouvelle analyse/);
    assert.match(list.text, new RegExp(`/publications/${pub._id}/edit`));

    const edited = await admin.post(`/publications/${pub._id}?_method=PUT`).field('title', 'Analyse modifiée').field('content', 'Un autre contenu assez long.');
    assert.equal(edited.headers.location, '/Publication');
    assert.equal((await Publication.findById(pub._id).lean()).title, 'Analyse modifiée');

    const invalid = await admin.post(`/publications/${pub._id}?_method=PUT`).field('title', 'x').field('content', 'court');
    assert.equal(invalid.headers.location, `/publications/${pub._id}/edit`);

    await admin.post(`/publications/${pub._id}?_method=DELETE`);
    assert.equal(await Publication.exists({ _id: pub._id }), null);
    await new Promise((r) => setTimeout(r, 50)); // file removal is asynchronous
    assert.equal(fs.existsSync(path.join(DIRS.publications, pub.img)), false);

    await Publication.create({ title: 'Par titre', content: 'Contenu à supprimer par titre.' });
    await admin.post('/Publications?_method=DELETE').type('form').send({ title: 'Par titre' });
    assert.equal(await Publication.exists({ title: 'Par titre' }), null);
    assert.ok(await AuditLog.exists({ action: 'delete_publication' }));
});

test('deleting a patient removes their account, results, files and messages', async () => {
    await register(admin, { username: 'dave', email: 'dave@example.com', phone: '0550 99 99 99', password: 'patient-pass-4', type: 'Patient', medecin: 'drhouse' });
    const daveUser = await User.findOne({ username: 'dave' });
    const houseUser = await User.findOne({ username: 'drhouse' });
    const dave = await login('dave', 'patient-pass-4');
    await dave.post(`/chatList/${daveUser._id}/${houseUser._id}`).type('form').send({ message: 'Bonjour docteur' });
    const doctor = await login('drhouse', 'doctor-pass-1');
    await doctor.post(`/chatList/${houseUser._id}/${daveUser._id}`).type('form').send({ message: 'Bonjour Dave' });
    assert.equal(await Message.countDocuments({ $or: [{ owner: daveUser._id }, { to: daveUser._id }] }), 2);
    const result = await uploadResult(admin, 'dave', 'Résultat de Dave');

    const profile = await Patient.findOne({ username: 'dave' });
    const res = await admin.post(`/patients/${profile._id}?_method=DELETE`);
    assert.equal(res.headers.location, '/patients');
    assert.equal(await User.exists({ username: 'dave' }), null);
    assert.equal(await Patient.exists({ username: 'dave' }), null);
    assert.equal(await Message.countDocuments({ $or: [{ owner: daveUser._id }, { to: daveUser._id }] }), 0);
    assert.equal(await Result.exists({ _id: result._id }), null);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(fs.existsSync(path.join(DIRS.results, result.path)), false);
    assert.ok(await AuditLog.exists({ action: 'delete_patient', target: 'dave' }));

    // The doctor's conversation list still renders.
    assert.equal((await doctor.get('/chatList')).status, 200);
});

test('registration: a shared phone is allowed, a duplicate email leaves no orphan account', async () => {
    await register(admin, { username: 'eve', email: 'eve@example.com', phone: '0661 00 00 02', password: 'patient-pass-5', type: 'Patient' });
    assert.ok(await Patient.exists({ username: 'eve' }));

    const dupEmail = await admin.post('/register').type('form')
        .send({ username: 'mallory', email: 'ALICE@example.com', phone: '0661000009', password: 'patient-pass-6', type: 'Medecin' });
    assert.equal(dupEmail.headers.location, '/register');
    assert.equal(await User.exists({ username: 'mallory' }), null);
    assert.equal(await Medecin.exists({ username: 'mallory' }), null);

    const page = await admin.get('/register');
    assert.match(page.text, /déjà utilisé/);

    const badDoctor = await admin.post('/register').type('form')
        .send({ username: 'frank', email: 'frank@example.com', phone: '0661000010', password: 'patient-pass-7', type: 'Patient', medecin: 'nobody' });
    assert.equal(badDoctor.headers.location, '/register');
    assert.equal(await User.exists({ username: 'frank' }), null);
    assert.equal(await Patient.exists({ username: 'frank' }), null);
});

test('a login without profile is signed out instead of looping', async () => {
    await User.register(new User({ username: 'ghost', email: 'ghost@example.com', type: 'Patient' }), 'ghost-pass-1');
    const ghost = await login('ghost', 'ghost-pass-1');
    const res = await ghost.get('/');
    assert.equal(res.headers.location, '/sign-in');
    const signIn = await ghost.get('/sign-in');
    assert.equal(signIn.status, 200);
    assert.match(signIn.text, /profil est introuvable/);
    await User.deleteOne({ username: 'ghost' });
});

test('profile update: validated and kept in sync with the login account', async () => {
    const bob = await login('bob', 'patient-pass-2');
    const taken = await bob.post('/updateProfile').type('form').send({ email: 'house@example.com', phone: '0550123456' });
    assert.equal(taken.headers.location, '/updateProfile');
    assert.equal((await User.findOne({ username: 'bob' })).email, 'bob@example.com');
    assert.equal((await Patient.findOne({ username: 'bob' })).email, 'bob@example.com');

    const invalid = await bob.post('/updateProfile').type('form').send({ email: 'pas-valide', phone: '12' });
    assert.equal(invalid.headers.location, '/updateProfile');

    const ok = await bob.post('/updateProfile').type('form').send({ email: 'Bob.New@example.com', phone: '0550 12 34 56' });
    assert.equal(ok.headers.location, '/');
    assert.equal((await User.findOne({ username: 'bob' })).email, 'bob.new@example.com');
    const profile = await Patient.findOne({ username: 'bob' }).lean();
    assert.equal(profile.email, 'bob.new@example.com');
    assert.equal(profile.phone, '0550123456');
});

test('journal lists audited actions, for admins only', async () => {
    const res = await admin.get('/journal');
    assert.equal(res.status, 200);
    assert.match(res.text, /Connexion/);
    assert.ok(await AuditLog.exists({ action: 'login', actorName: 'admin1' }));
    const failed = await request(app).post('/sign-in').type('form').send({ username: 'admin1', password: 'wrong' });
    assert.equal(failed.headers.location, '/sign-in');
    assert.ok(await AuditLog.exists({ action: 'login_failed', target: 'admin1' }));
    const patient = await login('alice', 'patient-pass-1');
    assert.equal((await patient.get('/journal')).headers.location, '/');
    assert.equal((await request(app).get('/journal')).headers.location, '/sign-in');
});

test('error pages are French, JSON for the API, and never redirect anonymous visitors in a loop', async () => {
    const anonymous = await request(app).get('/page-qui-n-existe-pas');
    assert.equal(anonymous.status, 404);
    assert.match(anonymous.text, /n’existe pas/);
    const loggedIn = await admin.get('/page-qui-n-existe-pas');
    assert.equal(loggedIn.status, 404);
    assert.match(loggedIn.text, /Erreur 404/);
    const api = await request(app).get('/api-inconnue');
    assert.equal(api.status, 404);
    assert.equal(api.body.error, 'introuvable');
    const badId = await admin.get('/patients/not-an-id');
    assert.equal(badId.headers.location, '/');
});

test('logout: POST signs out, a cross-site GET does not', async () => {
    const agent = await login('alice', 'patient-pass-1');
    const crossSite = await agent.get('/logout').set('Sec-Fetch-Site', 'cross-site');
    assert.equal(crossSite.headers.location, '/');
    assert.equal((await agent.get('/')).status, 200, 'still signed in');

    const res = await agent.post('/logout');
    assert.equal(res.headers.location, '/sign-in');
    assert.equal((await agent.get('/')).headers.location, '/sign-in');

    const legacy = await login('alice', 'patient-pass-1');
    assert.equal((await legacy.get('/logout')).headers.location, '/sign-in');
    assert.equal((await legacy.get('/')).headers.location, '/sign-in');
});
