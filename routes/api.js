// Public JSON API read by the site vitrine (contract shared with SinaLabInfo).
const express = require('express');
const Publication = require('../models/publication');
const { PUBLIC_URL } = require('../lib/config');
const { isId } = require('../lib/http');

const router = express.Router();
const MAX_LIMIT = 50;
const EXCERPT_LENGTH = 220;

// Plain-text excerpt cut on a word boundary.
function excerptOf(content = '') {
    const text = String(content).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (text.length <= EXCERPT_LENGTH) return text;
    const cut = text.slice(0, EXCERPT_LENGTH);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > EXCERPT_LENGTH * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.]+$/, '')}…`;
}

const imageUrl = (img) => `${PUBLIC_URL}/${encodeURIComponent(img || 'default.jpg')}`;

const summary = (p) => ({
    _id: p._id,
    title: p.title,
    description: p.description || '',
    excerpt: excerptOf(p.content),
    img: imageUrl(p.img),
    createdAt: p.createdAt,
});

const cachePublic = (res) => res.set('Cache-Control', 'public, max-age=60');

router.get('/api-pub', async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || MAX_LIMIT, 1), MAX_LIMIT);
    const items = await Publication.find({}, 'title description content img createdAt').sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
    cachePublic(res).json(items.map(summary));
});

router.get('/api-pub/:id', async (req, res) => {
    const { id } = req.params;
    const publication = isId(id) ? await Publication.findById(id).lean() : null;
    if (!publication) return res.status(404).json({ ok: false, error: 'introuvable' });
    cachePublic(res).json({ ...summary(publication), content: publication.content, updatedAt: publication.updatedAt });
});

module.exports = router;
