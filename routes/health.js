// Liveness/readiness probe for the hosting platform. No session, no authentication.
const express = require('express');
const mongoose = require('mongoose');

const router = express.Router();

router.get('/health', (req, res) => {
    const db = mongoose.connection.readyState === 1;
    res.set('Cache-Control', 'no-store').status(db ? 200 : 503).json({ status: db ? 'ok' : 'degraded', db });
});

module.exports = router;
