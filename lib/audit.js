// Audit trail of sensitive actions (see models/auditLog.js and GET /journal).
const AuditLog = require('../models/auditLog');
const { logger } = require('./logger');

const AUDIT_LABELS = {
    login: 'Connexion',
    login_failed: 'Échec de connexion',
    logout: 'Déconnexion',
    register: 'Création de compte',
    password_change: 'Changement de mot de passe',
    delete_patient: 'Suppression d’un patient',
    unassign_patient: 'Patient retiré d’un médecin',
    delete_medecin: 'Suppression d’un médecin',
    send_result: 'Envoi d’un résultat',
    delete_result: 'Suppression d’un résultat',
    create_publication: 'Nouvelle publication',
    update_publication: 'Modification d’une publication',
    delete_publication: 'Suppression d’une publication',
    reservation_status: 'Statut de réservation',
    delete_reservation: 'Suppression d’une réservation',
    delete_feedback: 'Suppression d’un avis',
    application_status: 'Statut de candidature',
    delete_application: 'Suppression d’une candidature',
    stats_update: 'Mise à jour des statistiques',
};

// Records an action. Never throws: a logging failure must not break the request.
async function audit(req, action, target = '', actor = req.user) {
    try {
        await AuditLog.create({
            actor: actor?._id,
            actorName: actor?.username,
            action,
            target: String(target || '').slice(0, 200),
            ip: req.ip,
        });
    } catch (err) {
        logger.error('audit log failed', err, { action });
    }
}

module.exports = { audit, AUDIT_LABELS };
