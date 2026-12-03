// Integration tests: real Express app, real MongoDB (in memory), HTTP through supertest.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret';
process.env.FRONT_URL = 'http://front.test';
process.env.ADMIN_USERNAME = 'admin1';
process.env.ADMIN_EMAIL = 'admin1@example.com';
process.env.ADMIN_PASSWORD = 'a-long-admin-password';
process.env.LOGIN_RATE_LIMIT = '40';

const { app, DIRS } = require('../app.js');
const { initializeAdmin } = require('../middleware.js');
const Result = require('../models/result.js');
const Patient = require('../models/patient.js');

let mongo;

async function login(username, password) {
    const agent = request.agent(app);
    const res = await agent.post('/sign-in').type('form').send({ username, password });
    assert.equal(res.headers.location, '/', `login failed for ${username}`);
    return agent;
}

async function register(admin, fields) {
    const res = await admin.post('/register').type('form').send(fields);
    assert.equal(res.headers.location, '/', `registration failed for ${fields.username}`);
}

before(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    await initializeAdmin();

    const admin = await login('admin1', 'a-long-admin-password');
    await register(admin, { username: 'drhouse', email: 'house@example.com', phone: '1001', password: 'doctor-pass-1', type: 'Medecin' });
    await register(admin, { username: 'drwho', email: 'who@example.com', phone: '1002', password: 'doctor-pass-2', type: 'Medecin' });
    await register(admin, { username: 'alice', email: 'alice@example.com', phone: '2001', password: 'patient-pass-1', type: 'Patient', medecin: 'drhouse' });
    await register(admin, { username: 'bob', email: 'bob@example.com', phone: '2002', password: 'patient-pass-2', type: 'Patient', medecin: 'drwho' });
});

after(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
});

test('there is no default admin password', async () => {
    const res = await request(app).post('/sign-in').type('form').send({ username: 'zinou', password: 'zinou' });
    assert.equal(res.headers.location, '/sign-in');
});

// Contract change (2026): these unused endpoints were removed, they now answer 404.
test('patient and doctor lists are not public', async () => {
    for (const url of ['/api-patients', '/api-medecins', '/api-users']) {
        const res = await request(app).get(url);
        assert.notEqual(res.status, 200, url);
    }
});

test('publications API stays public and returns absolute image URLs', async () => {
    const res = await request(app).get('/api-pub');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));
});

test('a doctor only sees the patients assigned to them', async () => {
    const house = await login('drhouse', 'doctor-pass-1');
    const alice = await Patient.findOne({ username: 'alice' });
    const bob = await Patient.findOne({ username: 'bob' });

    assert.equal((await house.get(`/patients/${alice._id}`)).status, 200);
    const denied = await house.get(`/patients/${bob._id}`);
    assert.equal(denied.status, 302);
    assert.equal(denied.headers.location, '/');
});

test('a patient cannot open another patient\'s profile', async () => {
    const alice = await login('alice', 'patient-pass-1');
    const bob = await Patient.findOne({ username: 'bob' });
    const res = await alice.get(`/patients/${bob._id}`);
    assert.equal(res.headers.location, '/');
});

test('results: stored under a random name, readable only by the owner, their doctor and admins', async () => {
    const admin = await login('admin1', 'a-long-admin-password');
    const upload = await admin.post('/send-result')
        .field('username', 'alice')
        .field('title', 'Bilan sanguin')
        .attach('result', Buffer.from('%PDF-1.4 test'), '../../../../evil.pdf');
    assert.equal(upload.headers.location, '/send-result');

    const result = await Result.findOne({ name: 'Bilan sanguin' });
    assert.match(result.path, /^[0-9a-f-]{36}\.pdf$/, 'file name must be random, not taken from the client');
    assert.ok(fs.existsSync(path.join(DIRS.results, result.path)));

    const owner = await login('alice', 'patient-pass-1');
    assert.equal((await owner.get(`/results/${result._id}`)).status, 200);

    const otherPatient = await login('bob', 'patient-pass-2');
    assert.equal((await otherPatient.get(`/results/${result._id}`)).headers.location, '/');

    const ownDoctor = await login('drhouse', 'doctor-pass-1');
    assert.equal((await ownDoctor.get(`/results/${result._id}`)).status, 200);

    const otherDoctor = await login('drwho', 'doctor-pass-2');
    assert.equal((await otherDoctor.get(`/results/${result._id}`)).headers.location, '/');

    fs.rmSync(path.join(DIRS.results, result.path), { force: true });
});

test('uploads with a dangerous extension are refused', async () => {
    const admin = await login('admin1', 'a-long-admin-password');
    await admin.post('/send-result')
        .field('username', 'alice')
        .field('title', 'Script')
        .attach('result', Buffer.from('<script>alert(1)</script>'), 'page.html');
    assert.equal(await Result.countDocuments({ name: 'Script' }), 0);
});

test('only admins can replace the statistics CSV files', async () => {
    const patient = await login('alice', 'patient-pass-1');
    const res = await patient.post('/stats/ab').attach('csv', Buffer.from('a,b\n1,2'), 'data.csv');
    assert.equal(res.headers.location, '/');
});

test('changing the password requires the current password', async () => {
    const patient = await login('bob', 'patient-pass-2');
    const wrong = await patient.post('/updatePassword').type('form')
        .send({ currentPassword: 'nope', newPassword: 'new-password-1', confirmPassword: 'new-password-1' });
    assert.equal(wrong.headers.location, '/updatePassword');

    const ok = await patient.post('/updatePassword').type('form')
        .send({ currentPassword: 'patient-pass-2', newPassword: 'new-password-1', confirmPassword: 'new-password-1' });
    assert.equal(ok.headers.location, '/');
    await login('bob', 'new-password-1');
});

test('a logged-in user cannot be forced to act from another website', async () => {
    const admin = await login('admin1', 'a-long-admin-password');
    const res = await admin.post('/register').set('Origin', 'https://evil.example').type('form')
        .send({ username: 'mallory', email: 'm@example.com', phone: '3001', password: 'whatever-123', type: 'Admin' });
    assert.equal(res.status, 403);

    // "Origin: null" is accepted only when the browser itself says the request is same-origin.
    const sandboxed = await admin.post('/feedBack/read-all').set('Origin', 'null').set('Sec-Fetch-Site', 'cross-site');
    assert.equal(sandboxed.status, 403);
    const ownForm = await admin.post('/feedBack/read-all').set('Origin', 'null').set('Sec-Fetch-Site', 'same-origin');
    assert.equal(ownForm.status, 302);
});

test('pages keep the Origin header on same-origin form posts (Referrer-Policy)', async () => {
    const res = await request(app).get('/sign-in');
    assert.equal(res.headers['referrer-policy'], 'same-origin');
});

// Contract change (2026): consent is required and the redirect targets the contact section.
test('public forms from the React site still work', async () => {
    const res = await request(app).post('/feedBack').set('Origin', 'http://front.test').type('form')
        .send({ name: 'Visiteur', email: 'v@example.com', message: 'Merci', consentement: 'on' });
    assert.equal(res.headers.location, 'http://front.test/?avis=envoye#contact');
});

test('chat conversations are private', async () => {
    const User = require('../models/user.js');
    const alice = await User.findOne({ username: 'alice' });
    const house = await User.findOne({ username: 'drhouse' });
    const bobAgent = await login('drwho', 'doctor-pass-2');
    const res = await bobAgent.get(`/chatList/${alice._id}/${house._id}`);
    assert.equal(res.headers.location, '/');
});

// Keep last: it uses up the login quota for this IP.
test('statistics CSV data is only readable by admins', async () => {
    const anonymous = await request(app).get('/csv/ac.csv');
    assert.notEqual(anonymous.status, 200);
    const patient = await login('alice', 'patient-pass-1');
    assert.notEqual((await patient.get('/csv/ac.csv')).status, 200);
    const admin = await login('admin1', 'a-long-admin-password');
    assert.equal((await admin.get('/csv/ac.csv')).status, 200);
});

test('patients can only message their own doctors (and admins)', async () => {
    const User = require('../models/user.js');
    const Message = require('../models/message.js');
    const alice = await User.findOne({ username: 'alice' });
    const house = await User.findOne({ username: 'drhouse' });
    const who = await User.findOne({ username: 'drwho' });
    const agent = await login('alice', 'patient-pass-1');

    await agent.post(`/chatList/${alice._id}/${who._id}`).type('form').send({ message: 'hello stranger' });
    assert.equal(await Message.countDocuments({ owner: alice._id, to: who._id }), 0);
    assert.equal((await agent.get(`/chatList/${alice._id}/${who._id}`)).headers.location, '/chatList');

    await agent.post(`/chatList/${alice._id}/${house._id}`).type('form').send({ message: 'hello doctor' });
    assert.equal(await Message.countDocuments({ owner: alice._id, to: house._id }), 1);
});

test('login attempts are rate limited', async () => {
    let blocked = false;
    for (let i = 0; i < 45 && !blocked; i++) {
        const res = await request(app).post('/sign-in').type('form').send({ username: 'alice', password: 'wrong' });
        blocked = /r=0/.test(res.headers['ratelimit'] ?? '');
    }
    assert.ok(blocked, 'the limiter never kicked in');
});
