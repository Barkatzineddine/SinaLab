// Every user-visible message of the back office, in one place and in French.

const MSG = {
    // Authentication
    welcome: (name) => `Bienvenue, ${name} !`,
    badCredentials: 'Identifiant ou mot de passe incorrect.',
    missingCredentials: 'Veuillez saisir votre identifiant et votre mot de passe.',
    loggedOut: 'Vous êtes déconnecté. À bientôt !',
    mustLogin: 'Veuillez vous connecter pour accéder à cette page.',
    alreadyLoggedIn: 'Vous êtes déjà connecté.',
    tooManyLogins: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.',
    profileMissing: 'Votre profil est introuvable. Contactez l’administrateur du laboratoire.',

    // Access control
    denied: 'Accès refusé.',
    adminOnly: 'Accès réservé aux administrateurs.',
    patientOnly: 'Cette page est réservée aux patients.',
    staffOnly: 'Cette page est réservée au personnel du laboratoire.',
    crossSite: 'Requête intersite refusée.',

    // Generic
    notFound: 'Élément introuvable.',
    fileMissing: 'Fichier introuvable.',
    deleted: 'Élément supprimé.',
    pageNotFound: 'La page que vous cherchez n’existe pas ou a été déplacée.',
    serverError: 'Une erreur interne est survenue. Réessayez dans quelques instants.',
    badRequest: 'La requête est invalide.',
    invalidStatus: 'Statut invalide.',

    // Accounts
    accountCreated: 'Compte créé avec succès.',
    accountExists: 'Ce nom d’utilisateur ou cette adresse e-mail est déjà utilisé.',
    emailTaken: 'Cette adresse e-mail est déjà utilisée.',
    doctorUnknown: 'Le médecin indiqué n’existe pas.',
    profileUpdated: 'Profil mis à jour.',
    passwordMismatch: 'Les deux mots de passe ne correspondent pas.',
    passwordTooShort: 'Le nouveau mot de passe doit contenir au moins 8 caractères.',
    wrongPassword: 'Mot de passe actuel incorrect.',
    passwordUpdated: 'Mot de passe modifié.',
    patientDeleted: 'Patient supprimé.',
    patientUnassigned: 'Patient retiré de votre liste.',
    doctorDeleted: 'Médecin supprimé.',
    doctorNotFound: 'Médecin introuvable.',

    // Files
    fileRequired: 'Veuillez sélectionner un fichier.',
    fileTooLarge: 'Fichier trop volumineux (10 Mo maximum).',
    imageOnly: 'L’image doit être un fichier .jpg, .png ou .webp.',
    resultTypes: 'Le résultat doit être un fichier .pdf, .jpg ou .png.',

    // Results
    patientUnknown: 'Ce patient n’existe pas.',
    resultSent: 'Résultat envoyé au patient.',
    resultDeleted: 'Résultat supprimé.',

    // Chat
    messageEmpty: 'Le message est vide.',

    // Publications
    publicationCreated: 'Publication mise en ligne.',
    publicationUpdated: 'Publication modifiée.',
    publicationDeleted: 'Publication supprimée.',
    publicationNotFound: 'Publication introuvable.',

    // Statistics
    csvOnly: 'Veuillez envoyer un fichier .csv.',
    csvUpdated: 'Données statistiques mises à jour.',
    csvBadFormat: 'Le fichier ne correspond pas au format attendu pour ce graphique.',

    // Reservations, feedback, applications
    reservationStatus: (label) => `Réservation marquée « ${label} ».`,
    reservationDeleted: 'Réservation supprimée.',
    feedbackRead: 'Avis marqué comme lu.',
    feedbackUnread: 'Avis marqué comme non lu.',
    feedbackAllRead: 'Tous les avis ont été marqués comme lus.',
    feedbackDeleted: 'Avis supprimé.',
    applicationStatus: (label) => `Candidature marquée « ${label} ».`,
    applicationDeleted: 'Candidature supprimée.',
    applicationNotFound: 'Candidature introuvable.',
};

// Messages returned to the public site (contract shared with SinaLabInfo).
const PUBLIC_MSG = {
    reservationOk: 'Votre demande de rendez-vous a bien été envoyée. Le laboratoire vous contactera pour la confirmer.',
    feedbackOk: 'Merci pour votre message ! Nous vous répondrons dans les meilleurs délais.',
    recrutementOk: 'Votre candidature a bien été envoyée. Merci de l’intérêt que vous portez à SinaLab.',
    validation: 'Certains champs sont incomplets ou invalides. Vérifiez le formulaire.',
    fichiers: 'Veuillez joindre votre CV et votre lettre de motivation au format PDF, DOC ou DOCX.',
    taille: 'Un des fichiers dépasse la taille maximale autorisée (10 Mo).',
    quota: 'Trop d’envois depuis votre connexion. Réessayez dans une heure.',
    serveur: 'Le service est momentanément indisponible. Réessayez dans quelques instants.',
};

// French texts for Joi validation errors. {#label} is set with .label() on each key.
const JOI_MESSAGES = {
    'any.required': '{#label} est obligatoire.',
    'any.invalid': '{#label} n’est pas valide.',
    'any.only': '{#label} n’est pas une valeur autorisée.',
    'string.base': '{#label} doit être un texte.',
    'string.empty': '{#label} est obligatoire.',
    'string.email': '{#label} n’est pas valide.',
    'string.min': '{#label} doit contenir au moins {#limit} caractères.',
    'string.max': '{#label} ne doit pas dépasser {#limit} caractères.',
    'string.alphanum': '{#label} ne doit contenir que des lettres et des chiffres.',
    'string.pattern.base': '{#label} n’est pas valide.',
    'string.pattern.name': '{#label} n’est pas valide.',
    'number.base': '{#label} doit être un nombre.',
    'boolean.base': '{#label} doit être vrai ou faux.',
    'object.unknown': '{#label} n’est pas autorisé.',
};

// passport-local-mongoose errors. Wrong user and wrong password share the same text
// so the login form does not reveal which usernames exist.
const PASSPORT_MESSAGES = {
    MissingPasswordError: 'Mot de passe manquant.',
    AttemptTooSoonError: 'Compte temporairement verrouillé. Réessayez plus tard.',
    TooManyAttemptsError: 'Compte verrouillé après trop de tentatives.',
    NoSaltValueStoredError: 'Authentification impossible pour ce compte.',
    IncorrectPasswordError: MSG.badCredentials,
    IncorrectUsernameError: MSG.badCredentials,
    MissingUsernameError: 'Identifiant manquant.',
    UserExistsError: 'Ce nom d’utilisateur existe déjà.',
};

module.exports = { MSG, PUBLIC_MSG, JOI_MESSAGES, PASSPORT_MESSAGES };
