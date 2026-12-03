// Uploaded and stored files: random names, extension whitelist, size limit,
// and paths that can never leave their folder.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { MSG } = require('./messages');

const extOf = (name) => path.extname(String(name || '')).toLowerCase();

// Checks an uploaded file without saving it.
// Returns null when it is acceptable, otherwise 'missing' | 'multiple' | 'size' | 'type'.
function checkUpload(file, allowedExtensions) {
    if (!file) return 'missing';
    if (Array.isArray(file)) return 'multiple';
    if (file.truncated) return 'size'; // express-fileupload sets this above MAX_UPLOAD_BYTES
    if (!allowedExtensions.includes(extOf(file.name))) return 'type';
    return null;
}

// Saves an uploaded file under a random name, never under a name chosen by the client.
// Returns null when the file fails checkUpload().
async function saveUpload(file, dir, allowedExtensions) {
    if (checkUpload(file, allowedExtensions)) return null;
    const ext = extOf(file.name);
    const name = `${crypto.randomUUID()}${ext}`;
    const fullPath = path.join(dir, name);
    await file.mv(fullPath);
    return { name, fullPath, originalName: path.basename(file.name).slice(0, 200) };
}

// Writes a buffer under a random name (used by the seed script).
async function saveBuffer(buffer, dir, ext) {
    const name = `${crypto.randomUUID()}${ext}`;
    await fs.promises.writeFile(path.join(dir, name), buffer);
    return name;
}

// Resolves a stored name inside its folder, or null if it would escape it.
function storedPath(dir, name) {
    if (!name) return null;
    const target = path.resolve(dir, path.basename(String(name)));
    return target.startsWith(path.resolve(dir) + path.sep) ? target : null;
}

// Only removes files that live inside the given folder.
function removeFile(dir, name) {
    const target = storedPath(dir, name);
    if (target) fs.unlink(target, () => {});
}

// Makes a download name safe for the Content-Disposition header and adds the
// extension of the stored file when the name does not already end with it.
function downloadName(base, storedName, fallback = 'document') {
    const ext = extOf(storedName);
    const clean = String(base || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) || fallback;
    return ext && !clean.toLowerCase().endsWith(ext) ? `${clean}${ext}` : clean;
}

// Sends a stored file inline or as a download. A file missing on disk gives a French 404.
function sendStoredFile(res, dir, name, { download = false, filename } = {}) {
    const file = storedPath(dir, name);
    if (!file || !fs.existsSync(file)) {
        return res.status(404).render('Error', { status: 404, title: 'Fichier introuvable', message: MSG.fileMissing });
    }
    if (download) return res.download(file, filename || path.basename(file));
    return res.sendFile(file);
}

module.exports = { extOf, checkUpload, saveUpload, saveBuffer, storedPath, removeFile, downloadName, sendStoredFile };
