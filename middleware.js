// Kept for compatibility: the guards now live in lib/access.js and account creation
// in lib/accounts.js (test/app.test.js imports initializeAdmin from here).
const access = require('./lib/access');
const { initializeAdmin } = require('./lib/accounts');

module.exports = {
    ...access,
    // Old misspelled names, still accepted.
    isLogedIn: access.isLoggedIn,
    isLogedOut: access.isLoggedOut,
    initializeAdmin,
};
