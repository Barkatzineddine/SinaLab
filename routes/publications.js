// Publications shown on the public site: list, create, edit, delete (admin).
const express = require('express');
const Publication = require('../models/publication');
const { isAdmin } = require('../lib/access');
const { DIRS, ALLOWED } = require('../lib/config');
const { checkUpload, saveUpload, removeFile } = require('../lib/files');
const { isId, paginate, pageNumber, searchRegex, toText, backTo } = require('../lib/http');
const { audit } = require('../lib/audit');
const { MSG } = require('../lib/messages');
const schemas = require('../schemas');

const router = express.Router();
const DEFAULT_IMG = 'default.jpg';

const removeImage = (img) => { if (img && img !== DEFAULT_IMG) removeFile(DIRS.publications, img); };

// Checks the optional image. Returns an error message, or null when it is fine or absent.
function imageProblem(file) {
    if (!file) return null;
    const problem = checkUpload(file, ALLOWED.image);
    if (problem === 'size') return MSG.fileTooLarge;
    return problem ? MSG.imageOnly : null;
}

async function listPage(req, res) {
    const q = toText(req.query.q, 50);
    const rx = searchRegex(q);
    const pagination = await paginate(Publication, rx ? { $or: [{ title: rx }, { description: rx }] } : {}, {
        page: pageNumber(req),
        select: 'title description img createdAt updatedAt',
    });
    res.render('Publication', { publications: pagination.items, pagination, q });
}

router.get('/Publication', isAdmin, listPage);
router.get('/publications', isAdmin, listPage);

router.post('/publications', isAdmin, async (req, res) => {
    const fail = (message) => {
        req.flash('error', message);
        res.redirect('/Publication');
    };
    const { value, error } = schemas.validate(schemas.publication, req.body);
    if (error) return fail(error);
    const problem = imageProblem(req.files?.img);
    if (problem) return fail(problem);
    const saved = req.files?.img ? await saveUpload(req.files.img, DIRS.publications, ALLOWED.image) : null;
    const publication = await Publication.create({ ...value, img: saved ? saved.name : DEFAULT_IMG });
    await audit(req, 'create_publication', publication.title);
    req.flash('success', MSG.publicationCreated);
    res.redirect('/Publication');
});

router.get('/publications/:id/edit', isAdmin, async (req, res) => {
    const { id } = req.params;
    const publication = isId(id) ? await Publication.findById(id).lean() : null;
    if (!publication) {
        req.flash('error', MSG.publicationNotFound);
        return res.redirect('/Publication');
    }
    res.render('publicationEdit', { publication });
});

router.put('/publications/:id', isAdmin, async (req, res) => {
    const { id } = req.params;
    const publication = isId(id) ? await Publication.findById(id) : null;
    if (!publication) {
        req.flash('error', MSG.publicationNotFound);
        return res.redirect('/Publication');
    }
    const fail = (message) => {
        req.flash('error', message);
        res.redirect(`/publications/${id}/edit`);
    };
    const { value, error } = schemas.validate(schemas.publication, req.body);
    if (error) return fail(error);
    const problem = imageProblem(req.files?.img);
    if (problem) return fail(problem);

    const oldImg = publication.img;
    const saved = req.files?.img ? await saveUpload(req.files.img, DIRS.publications, ALLOWED.image) : null;
    Object.assign(publication, value);
    if (saved) publication.img = saved.name;
    await publication.save();
    if (saved) removeImage(oldImg);
    await audit(req, 'update_publication', publication.title);
    req.flash('success', MSG.publicationUpdated);
    res.redirect('/Publication');
});

async function deleteAndRespond(req, res, publication) {
    if (!publication) {
        req.flash('error', MSG.publicationNotFound);
        return res.redirect('/Publication');
    }
    removeImage(publication.img);
    await audit(req, 'delete_publication', publication.title);
    req.flash('success', MSG.publicationDeleted);
    res.redirect(backTo(req, '/Publication'));
}

router.delete('/publications/:id', isAdmin, async (req, res) => {
    const { id } = req.params;
    return deleteAndRespond(req, res, isId(id) ? await Publication.findByIdAndDelete(id) : null);
});

// Older form: deletion by exact title (kept for compatibility; prefer the id route).
router.delete('/Publications', isAdmin, async (req, res) => {
    const title = toText(req.body.title, 200);
    return deleteAndRespond(req, res, title ? await Publication.findOneAndDelete({ title }, { sort: { createdAt: -1 } }) : null);
});

module.exports = router;
