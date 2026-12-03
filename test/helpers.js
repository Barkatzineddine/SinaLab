// Shared setup for the integration test files (not a test file itself).
// Each test file runs in its own process, with its own in-memory MongoDB.
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret';
process.env.FRONT_URL = 'http://front.test';
process.env.ADMIN_USERNAME = 'admin1';
process.env.ADMIN_EMAIL = 'admin1@example.com';
process.env.ADMIN_PASSWORD = 'a-long-admin-password';
process.env.LOGIN_RATE_LIMIT ||= '200';
process.env.PUBLIC_FORM_RATE_LIMIT ||= '200';

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const request = require('supertest');
const { app, DIRS } = require('../app.js');
const { initializeAdmin } = require('../middleware.js');

const ADMIN = { username: 'admin1', password: 'a-long-admin-password' };
let mongo;

async function startDb() {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    await initializeAdmin();
}

async function stopDb() {
    await mongoose.disconnect();
    await mongo?.stop();
}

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

module.exports = { app, DIRS, request, mongoose, ADMIN, startDb, stopDb, login, register };
