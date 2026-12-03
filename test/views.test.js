// Every back-office page renders for each role, on the demo data of scripts/seed.js,
// with a valid layout and without leftovers (placeholder text, "undefined", inline JS).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, request, ADMIN, startDb, stopDb, login } = require('./helpers');
const { seed, reset } = require('../scripts/seed');
const User = require('../models/user');
const Patient = require('../models/patient');
const Medecin = require('../models/medecin');
const Publication = require('../models/publication');
const Recrutement = require('../models/recrutement');

const manifestPath = path.join(os.tmpdir(), `sinalab-views-test-${process.pid}.json`);
const PASSWORD = 'demo-password-1';
const quiet = () => {};

before(async () => {
    await startDb();
    await seed({ password: PASSWORD, manifestPath, log: quiet });
});

after(async () => {
    await reset({ manifestPath, log: quiet }).catch(() => {});
    fs.rmSync(manifestPath, { force: true });
    await stopDb();
});

// Checks shared by every HTML page.
function checkPage(res, label) {
    assert.match(res.headers['content-type'], /text\/html/, `${label}: not HTML`);
    const html = res.text;
    assert.doesNotMatch(html, /lorem/i, `${label}: placeholder text`);
    assert.doesNotMatch(html, /undefined/, `${label}: shows "undefined"`);
    assert.doesNotMatch(html, /\[object Object\]/, `${label}: shows [object Object]`);
    assert.doesNotMatch(html, /Sumbit|Chouse/i, `${label}: old typo`);
    assert.equal(html.match(/<html/g)?.length, 1, `${label}: nested <html> documents`);
    assert.match(html, /<html lang="fr">/, `${label}: lang="fr" missing`);
    assert.match(html, /<title>[^<]*SinaLab[^<]*<\/title>/, `${label}: no proper <title>`);
    // The CSP forbids inline scripts and event handler attributes: none may be left.
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/, `${label}: inline <script>`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i, `${label}: inline on* handler`);
    // Every deletion asks for a confirmation (handled by public/js/confirm.js).
    for (const form of html.match(/<form[^>]*_method=DELETE[^>]*>/g) || []) {
        assert.match(form, /data-confirm="[^"]+"/, `${label}: delete form without data-confirm: ${form}`);
    }
}

async function getPage(agent, url, label, status = 200) {
    const res = await agent.get(url);
    assert.equal(res.status, status, `${label} ${url} -> ${res.status} ${res.headers.location || ''}`);
    checkPage(res, `${label} ${url}`);
    return res;
}

test('every page renders for the admin, the doctor and the patient', async () => {
    const admin = await login(ADMIN.username, ADMIN.password);
    const doctor = await login('drbenali', PASSWORD);
    const patient = await login('amine', PASSWORD);

    const amine = await Patient.findOne({ username: 'amine' }).lean();
    const benali = await Medecin.findOne({ username: 'drbenali' }).lean();
    const [adminUser, doctorUser, patientUser] = await Promise.all(
        [ADMIN.username, 'drbenali', 'amine'].map((username) => User.findOne({ username }).lean()),
    );
    const pub = await Publication.findOne({}).lean();
    const recru = await Recrutement.findOne({}).lean();

    const pages = {
        admin: [admin, [
            '/', '/register', '/patients', '/patients?page=2', '/patients?q=amine', `/patients/${amine._id}`,
            '/medecins', `/medecins/${benali._id}`, '/send-result', '/send-result?patient=amine',
            '/chatList', `/chatList/${adminUser._id}/${doctorUser._id}`, `/chatList/${adminUser._id}/${patientUser._id}`,
            '/Publication', '/publications', `/publications/${pub._id}/edit`,
            '/recrutement', '/recrutement?status=nouvelle', `/recrutement/${recru._id}`,
            '/reservations', '/reservations?status=confirmée', '/reservations?status=annulée&q=a',
            '/feedBack', '/feedBack?status=non-lus', '/feedBack?status=lus',
            '/journal', '/journal?action=login',
            '/stats', '/stats?type=one', '/stats?type=two', '/stats?type=three',
            '/updateProfile', '/updatePassword',
        ]],
        doctor: [doctor, [
            '/', '/patients', `/patients/${amine._id}`, '/chatList', `/chatList/${doctorUser._id}/${patientUser._id}`,
            '/updateProfile', '/updatePassword',
        ]],
        patient: [patient, [
            '/', '/results', '/chatList', `/chatList/${patientUser._id}/${doctorUser._id}`, '/updateProfile', '/updatePassword',
        ]],
    };
    for (const [role, [agent, urls]] of Object.entries(pages)) {
        for (const url of urls) await getPage(agent, url, role);
    }
});

test('lists show an empty state when nothing matches the search', async () => {
    const admin = await login(ADMIN.username, ADMIN.password);
    for (const url of ['/patients', '/medecins', '/send-result', '/reservations', '/feedBack', '/recrutement', '/Publication', '/journal']) {
        const res = await getPage(admin, `${url}?q=zzzzzz-introuvable`, 'admin');
        assert.match(res.text, /empty-state/, `${url}: no empty state`);
    }
    const newcomer = await login('amine', PASSWORD);
    const results = await getPage(newcomer, '/results?q=zzzzzz', 'patient');
    assert.match(results.text, /Aucun résultat trouvé/);
});

test('sign-in and error pages render for visitors and signed-in users', async () => {
    const signIn = await getPage(request(app), '/sign-in', 'visitor');
    assert.match(signIn.text, /Se connecter/);
    assert.match(signIn.text, /Site de démonstration : projet étudiant/);
    assert.match(signIn.text, /<label for="username">/);
    assert.match(signIn.text, /autocomplete="current-password"/);

    const visitor404 = await getPage(request(app), '/page-introuvable', 'visitor', 404);
    assert.match(visitor404.text, /page de connexion/);
    const admin = await login(ADMIN.username, ADMIN.password);
    const admin404 = await getPage(admin, '/page-introuvable', 'admin', 404);
    assert.match(admin404.text, /Retour à l’accueil/);
    assert.match(admin404.text, /class="sidebar"/);
});

test('navigation: role-based entries, active page, logout by POST', async () => {
    const admin = await login(ADMIN.username, ADMIN.password);
    const reservations = await admin.get('/reservations');
    assert.match(reservations.text, /<a class="nav-link is-active" href="\/reservations"[^>]*aria-current="page"/);
    assert.match(reservations.text, /<form action="\/logout" method="POST"/);
    assert.match(reservations.text, /href="\/journal"/);

    const patient = await login('amine', PASSWORD);
    const home = await patient.get('/');
    assert.match(home.text, /href="\/results"/);
    assert.doesNotMatch(home.text, /href="\/journal"|href="\/register"|href="\/medecins"/);

    const doctor = await login('drbenali', PASSWORD);
    const detail = await doctor.get(`/patients/${(await Patient.findOne({ username: 'amine' }).lean())._id}`);
    // A doctor cannot delete results: the button must not be offered.
    assert.doesNotMatch(detail.text, /\/results\/[0-9a-f]{24}\?_method=DELETE/);
});

test('the statistics page runs under the strict CSP (no unsafe-eval) and its CSV is readable', async () => {
    const admin = await login(ADMIN.username, ADMIN.password);
    const res = await admin.get('/stats?type=three');
    assert.equal(res.status, 200);
    const csp = res.headers['content-security-policy'];
    assert.match(csp, /script-src 'self'/);
    assert.doesNotMatch(csp, /unsafe-eval/);
    assert.match(res.text, /src="\/d3\.v7\.min\.js"/);
    assert.doesNotMatch(res.text, /d3\.v4/);
    const csv = await admin.get('/csv/as.csv');
    assert.equal(csv.status, 200);
    assert.match(csv.text, /^\s*date,value/);
    // The chart script never uses the eval-based CSV parsers.
    const script = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'stats-charts.js'), 'utf8');
    assert.doesNotMatch(script, /d3\.csv\(|d3\.csvParse\(|\.html\(/);
});
