#!/usr/bin/env node
// Demonstration data for SinaLab (all people, numbers and documents are fictitious).
//
//   npm run seed          creates the demo data (idempotent: run it as often as you like)
//   npm run seed:reset    removes only what this script created
//
// Refuses to run with NODE_ENV=production unless --force is given.
// Accounts get the password DEMO_PASSWORD (8 characters minimum) or, if it is not set,
// a random password printed once at the end.
// What was created is recorded in scripts/.seed-manifest.json (not versioned), which
// --reset uses to delete exactly those documents and files.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');

const { DIRS, MONGODB_URI } = require('../lib/config');
const { createAccount, deleteAccount, initializeAdmin } = require('../lib/accounts');
const { saveBuffer, removeFile } = require('../lib/files');
const User = require('../models/user');
const Medecin = require('../models/medecin');
const Patient = require('../models/patient');
const Result = require('../models/result');
const Message = require('../models/message');
const Publication = require('../models/publication');
const Reservation = require('../models/reservation');
const FeedBack = require('../models/feedBack');
const Recrutement = require('../models/recrutement');

const DEFAULT_MANIFEST = path.join(__dirname, '.seed-manifest.json');
const ASSETS = path.join(__dirname, 'seed-assets');
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n, hour = 10) => {
    const d = new Date(Date.now() - n * DAY);
    d.setHours(hour, (n * 7) % 60, 0, 0);
    return d;
};
// Requested day for a reservation, at 00:00 UTC (as stored by the public form).
const dayOffset = (n) => new Date(`${new Date(Date.now() + n * DAY).toISOString().slice(0, 10)}T00:00:00Z`);

/* ---------------------------------------------------------------- data */

const ADMIN = { username: 'admindemo', email: 'admin.demo@sinalab.example', phone: '0550000001', type: 'Admin' };

const DOCTORS = [
    { username: 'drbenali', email: 'k.benali@sinalab.example', phone: '0550000101' },
    { username: 'drmansouri', email: 's.mansouri@sinalab.example', phone: '0550000102' },
    { username: 'drhaddad', email: 'n.haddad@sinalab.example', phone: '0550000103' },
];

// `doctors` are indexes in DOCTORS.
const PATIENTS = [
    { username: 'amine', email: 'amine.belkacem@patient.example', phone: '0560000201', doctors: [0] },
    { username: 'yasmine', email: 'yasmine.kaci@patient.example', phone: '0560000202', doctors: [0] },
    { username: 'sofiane', email: 'sofiane.hamidi@patient.example', phone: '0560000203', doctors: [0, 2] },
    { username: 'lina', email: 'lina.taleb@patient.example', phone: '0560000204', doctors: [1] },
    { username: 'rachid', email: 'rachid.meziane@patient.example', phone: '0560000205', doctors: [1] },
    { username: 'nour', email: 'nour.bouzid@patient.example', phone: '0560000206', doctors: [1] },
    { username: 'meriem', email: 'meriem.zerrouki@patient.example', phone: '0560000207', doctors: [2] },
    { username: 'walid', email: 'walid.djebbar@patient.example', phone: '0560000208', doctors: [2] },
];

const RESULT_TITLES = [
    'Hémogramme (FNS)', 'Bilan lipidique', 'Glycémie à jeun', 'Bilan thyroïdien (TSH)',
    'Bilan rénal (urée, créatinine)', 'Ferritinémie', 'Dosage de la vitamine D', 'Hémoglobine glyquée (HbA1c)',
];

const CONVERSATION = [
    ['patient', 'Bonjour docteur, mes résultats sont disponibles sur mon espace. Pouvez-vous y jeter un œil ?'],
    ['doctor', 'Bonjour, je les ai consultés : rien d’inquiétant. Nous en reparlerons lors de votre prochain rendez-vous.'],
    ['patient', 'Merci beaucoup. Dois-je refaire un contrôle ?'],
    ['doctor', 'Oui, un nouveau bilan dans six mois suffira. Pensez à venir à jeun.'],
];

const DISCLAIMER = 'Ces informations sont générales et ne remplacent pas l’avis de votre médecin.';
const PUBLICATIONS = [
    {
        title: 'Bien se préparer à une prise de sang',
        description: 'Jeûne, hydratation, médicaments : les bons réflexes avant votre passage au laboratoire.',
        content: `Certaines analyses demandent d’être à jeun : c’est le cas de la glycémie et du bilan lipidique. Dans ce cas, ne mangez rien pendant les 8 à 12 heures qui précèdent le prélèvement. Vous pouvez en revanche boire de l’eau, ce qui facilite d’ailleurs la prise de sang.

Apportez votre ordonnance et, si vous en avez, vos résultats précédents : ils permettent au biologiste de comparer les valeurs. Signalez au personnel les médicaments que vous prenez, en particulier les anticoagulants.

Le jour du prélèvement, évitez le tabac et l’effort physique intense. Le prélèvement lui-même ne dure que quelques minutes.

${DISCLAIMER}`,
        cover: 'cover-1.webp',
    },
    {
        title: 'Bilan lipidique : comprendre vos résultats',
        description: 'Cholestérol total, LDL, HDL et triglycérides : à quoi correspondent ces valeurs ?',
        content: `Le bilan lipidique mesure les graisses présentes dans le sang. Le cholestérol LDL, souvent appelé « mauvais cholestérol », peut se déposer dans les artères lorsqu’il est trop élevé. Le cholestérol HDL participe au contraire à son élimination.

Les triglycérides varient beaucoup selon l’alimentation : c’est pourquoi ce bilan se fait à jeun.

Les valeurs cibles dépendent de votre âge, de vos antécédents et de vos autres facteurs de risque. Seul votre médecin peut les interpréter et décider d’un éventuel traitement.

${DISCLAIMER}`,
        cover: 'cover-2.webp',
    },
    {
        title: 'Prélèvement à domicile : comment ça marche ?',
        description: 'Un infirmier peut venir chez vous pour les prélèvements prescrits par votre médecin.',
        content: `Le prélèvement à domicile s’adresse en priorité aux personnes âgées, aux patients à mobilité réduite et aux personnes qui ne peuvent pas se déplacer.

Pour en bénéficier, faites votre demande depuis la page Réservation du site en choisissant « À domicile » et en indiquant votre adresse. Le laboratoire vous rappelle pour confirmer le créneau.

Les échantillons sont transportés dans des conditions contrôlées et analysés le jour même. Les résultats sont disponibles dans votre espace patient.

${DISCLAIMER}`,
        cover: 'cover-3.webp',
    },
    {
        title: 'Diabète : l’intérêt du dosage de l’HbA1c',
        description: 'L’hémoglobine glyquée reflète l’équilibre de la glycémie sur les trois derniers mois.',
        content: `Contrairement à la glycémie à jeun, qui donne une mesure ponctuelle, l’hémoglobine glyquée (HbA1c) reflète la moyenne de la glycémie sur environ trois mois.

Elle est utilisée pour suivre l’équilibre d’un diabète connu et adapter le traitement. Elle ne nécessite pas d’être à jeun.

Votre médecin vous indiquera l’objectif à atteindre et la fréquence des contrôles, en général tous les trois à six mois.

${DISCLAIMER}`,
        cover: 'cover-4.webp',
    },
    {
        title: 'Vitamine D : faut-il se faire dépister ?',
        description: 'Le dosage n’est utile que dans certaines situations : on fait le point.',
        content: `La vitamine D participe à la solidité des os. Elle est produite par la peau sous l’effet du soleil et apportée en petite quantité par l’alimentation.

Le dosage sanguin n’est pas recommandé de façon systématique. Il est utile dans certaines situations : suspicion de carence, maladies osseuses, suivi de certains traitements. C’est à votre médecin d’en juger.

En cas de carence, une supplémentation peut être prescrite. Ne la prenez pas sans avis médical.

${DISCLAIMER}`,
        cover: 'cover-5.webp',
    },
];

// [name, phone, email, lieu, adresse, day offset, creneau, analyses, status]
const RESERVATIONS = [
    ['Karima Bensalem', '0770000301', 'karima.bensalem@visiteur.example', 'laboratoire', '', 2, 'matin', 'Bilan lipidique, glycémie à jeun', 'nouvelle'],
    ['Omar Ait Ali', '0770000302', '', 'domicile', '12 rue des Oliviers, Alger (adresse fictive)', 3, 'matin', 'Hémogramme (FNS)', 'nouvelle'],
    ['Samira Hadj', '0770000303', 'samira.hadj@visiteur.example', 'laboratoire', '', 5, 'apres-midi', 'Bilan thyroïdien', 'nouvelle'],
    ['Farid Lounis', '0770000304', '', 'laboratoire', '', null, null, '', 'nouvelle'],
    ['Nadia Cherif', '0770000305', 'nadia.cherif@visiteur.example', 'domicile', '4 avenue des Pins, Alger (adresse fictive)', 1, 'matin', 'Prise de sang (ordonnance du médecin traitant)', 'confirmée'],
    ['Mourad Saadi', '0770000306', '', 'laboratoire', '', 4, 'matin', 'HbA1c', 'confirmée'],
    ['Leila Brahimi', '0770000307', 'leila.brahimi@visiteur.example', 'laboratoire', '', 6, 'apres-midi', 'Ferritinémie, vitamine D', 'confirmée'],
    ['Hocine Belaid', '0770000308', '', 'domicile', '27 rue du Jardin, Alger (adresse fictive)', -3, 'matin', 'Bilan rénal', 'traitée'],
    ['Amel Ouali', '0770000309', 'amel.ouali@visiteur.example', 'laboratoire', '', -6, 'matin', 'Bilan lipidique', 'traitée'],
    ['Yacine Khelifi', '0770000310', '', 'laboratoire', '', -10, 'apres-midi', 'Glycémie à jeun', 'traitée'],
    ['Sonia Amrani', '0770000311', 'sonia.amrani@visiteur.example', 'domicile', '8 boulevard de la Mer, Alger (adresse fictive)', -2, 'apres-midi', 'Hémogramme', 'annulée'],
    ['Riad Mebarki', '0770000312', '', 'laboratoire', '', -8, 'matin', '', 'annulée'],
];

// [name, email, message, read]
const FEEDBACKS = [
    ['Imane Rahmani', 'imane.rahmani@visiteur.example', 'Accueil très agréable et résultats reçus rapidement sur mon espace. Merci à toute l’équipe !', true],
    ['Kamel Ferhat', 'kamel.ferhat@visiteur.example', 'Est-il possible de faire un prélèvement à domicile le samedi matin ?', false],
    ['Lydia Mokrani', 'lydia.mokrani@visiteur.example', 'Le personnel a été très patient avec ma fille. Une très bonne expérience.', true],
    ['Bilal Zitouni', 'bilal.zitouni@visiteur.example', 'Je n’arrive pas à télécharger mon résultat depuis mon téléphone, pouvez-vous m’aider ?', false],
    ['Houda Benyahia', 'houda.benyahia@visiteur.example', 'Faut-il prendre rendez-vous pour un bilan sanguin simple ?', false],
    ['Nassim Guerfi', 'nassim.guerfi@visiteur.example', 'Merci pour les articles publiés sur le site, ils sont clairs et utiles.', true],
];

// [name, email, poste, status, days ago]
const APPLICATIONS = [
    ['Amel Bensaïd', 'amel.bensaid@candidat.example', 'Technicienne de laboratoire', 'nouvelle', 2],
    ['Yanis Ouari', 'yanis.ouari@candidat.example', 'Infirmier préleveur', 'en cours', 9],
    ['Sarah Kheddache', 'sarah.kheddache@candidat.example', 'Secrétaire médicale', 'retenue', 20],
];

/* ---------------------------------------------------------------- documents */

// Minimal valid one-page PDF (Helvetica, WinAnsi: Latin-1 characters only).
function tinyPdf(lines) {
    const esc = (s) => s.replace(/[\\()]/g, '\\$&');
    const text = lines.map((line, i) => `BT /F1 ${i === 0 ? 16 : 11} Tf 56 ${780 - i * 24} Td (${esc(line)}) Tj ET`).join('\n');
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        `<< /Length ${Buffer.byteLength(text, 'latin1')} >>\nstream\n${text}\nendstream`,
    ];
    let out = '%PDF-1.4\n';
    const offsets = [];
    objects.forEach((obj, i) => {
        offsets.push(Buffer.byteLength(out, 'latin1'));
        out += `${i + 1} 0 obj\n${obj}\nendobj\n`;
    });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
}

const HEADER = "SinaLab - Laboratoire d'analyses médicales";
const NOTICE = 'Document de démonstration : aucune donnée réelle.';
const frDate = (d) => d.toLocaleDateString('fr-FR', { timeZone: 'Africa/Algiers' });

/* ---------------------------------------------------------------- manifest */

const EMPTY_MANIFEST = () => ({
    users: [], results: [], messages: [], publications: [], reservations: [], feedbacks: [], applications: [],
    files: { results: [], publications: [], cv: [], ldm: [] },
});

function readManifest(file) {
    try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        const base = EMPTY_MANIFEST();
        return { ...base, ...data, files: { ...base.files, ...data.files } };
    } catch {
        return EMPTY_MANIFEST();
    }
}

function writeManifest(file, manifest) {
    fs.writeFileSync(file, `${JSON.stringify({ ...manifest, updatedAt: new Date().toISOString() }, null, 2)}\n`);
}

// Saves a new document with explicit createdAt/updatedAt (timestamps disabled for this save).
async function saveDated(Model, data, date) {
    const doc = new Model({ ...data, createdAt: date, updatedAt: date });
    await doc.save({ timestamps: false });
    return doc;
}

/* ---------------------------------------------------------------- seed */

async function seed({ password = process.env.DEMO_PASSWORD, manifestPath = DEFAULT_MANIFEST, log = console.log } = {}) {
    let generated = false;
    if (password !== undefined && password !== '' && String(password).length < 8) {
        throw new Error('DEMO_PASSWORD doit contenir au moins 8 caractères.');
    }
    if (!password) {
        password = crypto.randomBytes(12).toString('base64url');
        generated = true;
    }

    const manifest = readManifest(manifestPath);
    const seededUsers = new Set(manifest.users);
    const created = { users: 0, results: 0, messages: 0, publications: 0, reservations: 0, feedbacks: 0, applications: 0 };
    const save = () => writeManifest(manifestPath, manifest);

    await initializeAdmin();

    // Accounts. A username that already exists and was not created by the seed is left alone.
    const usable = new Set();
    async function account(data) {
        if (await User.exists({ username: data.username })) {
            if (seededUsers.has(data.username)) usable.add(data.username);
            else log(`Compte « ${data.username} » déjà présent et non créé par le seed : ignoré.`);
            return;
        }
        await createAccount({ ...data, password });
        manifest.users.push(data.username);
        seededUsers.add(data.username);
        usable.add(data.username);
        created.users += 1;
        save();
    }
    await account(ADMIN);
    for (const d of DOCTORS) await account({ ...d, type: 'Medecin' });
    for (const p of PATIENTS) {
        const medecin = DOCTORS[p.doctors[0]].username;
        await account({ username: p.username, email: p.email, phone: p.phone, type: 'Patient', medecin: usable.has(medecin) ? medecin : '' });
    }

    // Extra doctor links (patients followed by two doctors).
    const doctorDocs = Object.fromEntries((await Medecin.find({ username: { $in: DOCTORS.map((d) => d.username) } }, 'username').lean()).map((d) => [d.username, d]));
    for (const p of PATIENTS) {
        if (!usable.has(p.username)) continue;
        const ids = p.doctors.map((i) => doctorDocs[DOCTORS[i].username]?._id).filter(Boolean);
        if (ids.length) await Patient.updateOne({ username: p.username }, { $addToSet: { medecins: { $each: ids } } });
    }

    // Results: 2 or 3 per patient, with a small PDF each.
    for (const [index, p] of PATIENTS.entries()) {
        if (!usable.has(p.username)) continue;
        const patient = await Patient.findOne({ username: p.username }, '_id');
        const count = index % 3 === 0 ? 3 : 2;
        for (let k = 0; k < count; k++) {
            const name = RESULT_TITLES[(index * 2 + k) % RESULT_TITLES.length];
            if (await Result.exists({ owner: patient._id, name })) continue;
            const date = daysAgo(5 + index * 6 + k * 23);
            const file = await saveBuffer(tinyPdf([HEADER, name, `Patient : ${p.username}`, `Date du prélèvement : ${frDate(date)}`, 'Valeurs fictives, générées pour la démonstration.', NOTICE]), DIRS.results, '.pdf');
            manifest.files.results.push(file);
            const doc = await saveDated(Result, { name, path: file, owner: patient._id }, date);
            manifest.results.push(String(doc._id));
            created.results += 1;
        }
        save();
    }

    // Chat: a short conversation per doctor-patient pair, the last patient message unread.
    const users = Object.fromEntries((await User.find({ username: { $in: [...usable] } }, 'username').lean()).map((u) => [u.username, u]));
    for (const [index, p] of PATIENTS.entries()) {
        for (const di of p.doctors) {
            const doctor = users[DOCTORS[di].username];
            const patient = users[p.username];
            if (!doctor || !patient) continue;
            const length = 2 + (index % 3);
            for (let k = 0; k < length; k++) {
                const [from, content] = CONVERSATION[k];
                const [owner, to] = from === 'patient' ? [patient, doctor] : [doctor, patient];
                if (await Message.exists({ owner: owner._id, to: to._id, content })) continue;
                const date = new Date(daysAgo(3 + index).getTime() + k * 37 * 60 * 1000);
                const unread = k === length - 1 && from === 'patient';
                const doc = await saveDated(Message, { content, owner: owner._id, to: to._id, readAt: unread ? null : new Date(date.getTime() + 10 * 60 * 1000) }, date);
                manifest.messages.push(String(doc._id));
                created.messages += 1;
            }
        }
    }
    const admin = users[ADMIN.username];
    const firstDoctor = users[DOCTORS[0].username];
    if (admin && firstDoctor) {
        const content = 'Bonjour, les nouveaux tubes de prélèvement sont arrivés. Ils sont disponibles à l’accueil.';
        if (!(await Message.exists({ owner: admin._id, to: firstDoctor._id, content }))) {
            const doc = await saveDated(Message, { content, owner: admin._id, to: firstDoctor._id, readAt: null }, daysAgo(1, 9));
            manifest.messages.push(String(doc._id));
            created.messages += 1;
        }
    }
    save();

    // Publications with their cover image.
    for (const [index, pub] of PUBLICATIONS.entries()) {
        if (await Publication.exists({ title: pub.title })) continue;
        const img = await saveBuffer(await fs.promises.readFile(path.join(ASSETS, pub.cover)), DIRS.publications, '.webp');
        manifest.files.publications.push(img);
        const doc = await saveDated(Publication, { title: pub.title, description: pub.description, content: pub.content, img }, daysAgo(60 - index * 12, 9));
        manifest.publications.push(String(doc._id));
        created.publications += 1;
        save();
    }

    // Reservations, feedback and applications from the public site.
    for (const [index, [name, phone, email, lieu, adresse, offset, creneau, analyses, status]] of RESERVATIONS.entries()) {
        if (await Reservation.exists({ name, phone })) continue;
        const doc = await saveDated(Reservation, {
            name, phone, email: email || undefined, lieu, adresse: adresse || undefined,
            date: offset === null ? undefined : dayOffset(offset), creneau: creneau || undefined,
            analyses: analyses || undefined, status, handledBy: status !== 'nouvelle' && admin ? admin._id : undefined,
        }, daysAgo(status === 'nouvelle' ? index % 3 : 4 + index, 8 + (index % 9)));
        manifest.reservations.push(String(doc._id));
        created.reservations += 1;
    }
    for (const [index, [name, email, message, read]] of FEEDBACKS.entries()) {
        if (await FeedBack.exists({ email, message })) continue;
        const doc = await saveDated(FeedBack, { name, email, message, read }, daysAgo(1 + index * 4, 11));
        manifest.feedbacks.push(String(doc._id));
        created.feedbacks += 1;
    }
    for (const [name, email, poste, status, ago] of APPLICATIONS) {
        if (await Recrutement.exists({ email, poste })) continue;
        const slug = name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-');
        const cv = await saveBuffer(tinyPdf([`Curriculum vitae - ${name}`, `Poste visé : ${poste}`, `Contact : ${email}`, NOTICE]), DIRS.cv, '.pdf');
        const ldm = await saveBuffer(tinyPdf([`Lettre de motivation - ${name}`, `Candidature au poste : ${poste}`, 'Madame, Monsieur, ...', NOTICE]), DIRS.ldm, '.pdf');
        manifest.files.cv.push(cv);
        manifest.files.ldm.push(ldm);
        const doc = await saveDated(Recrutement, {
            name, email, poste, status, cv, ldm, cvName: `CV-${slug}.pdf`, ldmName: `Lettre-${slug}.pdf`,
        }, daysAgo(ago, 14));
        manifest.applications.push(String(doc._id));
        created.applications += 1;
    }
    save();

    const passwordUsed = created.users > 0;
    log(`Données de démonstration : ${Object.entries(created).map(([k, v]) => `${k} +${v}`).join(', ')}.`);
    if (passwordUsed && generated) {
        log(`Mot de passe des comptes créés (affiché une seule fois) : ${password}`);
    } else if (!passwordUsed) {
        log('Aucun nouveau compte : les mots de passe existants sont inchangés.');
    }
    if (passwordUsed) {
        log(`Comptes : ${[ADMIN.username, ...DOCTORS.map((d) => d.username), ...PATIENTS.map((p) => p.username)].join(', ')}.`);
    }
    return { created, password: passwordUsed ? password : null, generated: passwordUsed && generated };
}

/* ---------------------------------------------------------------- reset */

async function reset({ manifestPath = DEFAULT_MANIFEST, log = console.log } = {}) {
    if (!fs.existsSync(manifestPath)) {
        log('Aucun manifeste de seed : rien à supprimer.');
        return { removed: 0 };
    }
    const manifest = readManifest(manifestPath);
    let removed = 0;
    // Accounts first: deleteAccount also removes their results, files and messages.
    for (const username of manifest.users) {
        if (await deleteAccount(username)) removed += 1;
    }
    const byIds = async (Model, ids) => {
        const res = await Model.deleteMany({ _id: { $in: ids.filter((id) => mongoose.isValidObjectId(id)) } });
        removed += res.deletedCount;
    };
    await byIds(Result, manifest.results);
    await byIds(Message, manifest.messages);
    await byIds(Publication, manifest.publications);
    await byIds(Reservation, manifest.reservations);
    await byIds(FeedBack, manifest.feedbacks);
    await byIds(Recrutement, manifest.applications);
    for (const [key, dir] of [['results', DIRS.results], ['publications', DIRS.publications], ['cv', DIRS.cv], ['ldm', DIRS.ldm]]) {
        for (const name of manifest.files[key]) removeFile(dir, name);
    }
    fs.rmSync(manifestPath, { force: true });
    log(`Données de démonstration supprimées (${removed} éléments).`);
    return { removed };
}

/* ---------------------------------------------------------------- CLI */

async function main() {
    const args = new Set(process.argv.slice(2));
    if (process.env.NODE_ENV === 'production' && !args.has('--force')) {
        console.error('Refusé : NODE_ENV=production. Ajoutez --force si vous voulez vraiment insérer des données de démonstration.');
        process.exit(1);
    }
    await mongoose.connect(MONGODB_URI);
    try {
        if (args.has('--reset')) await reset();
        else await seed();
    } finally {
        await mongoose.disconnect();
    }
}

if (require.main === module) {
    main().catch((err) => {
        console.error(`Échec du seed : ${err.message}`);
        process.exit(1);
    });
}

module.exports = { seed, reset, tinyPdf, DEFAULT_MANIFEST };
