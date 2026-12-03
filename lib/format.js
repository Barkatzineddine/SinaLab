// Display helpers: French dates in the laboratory's time zone, status labels.
const TIME_ZONE = process.env.TZ_DISPLAY || 'Africa/Algiers';

const dayFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: TIME_ZONE });
const shortDayFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeZone: TIME_ZONE });
const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short', timeZone: TIME_ZONE });
const isoDayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }); // YYYY-MM-DD

const toDate = (value) => {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
};
const safe = (formatter) => (value) => {
    const date = toDate(value);
    return date ? formatter.format(date) : '';
};

// "3 décembre 2026"
const formatDay = safe(dayFormat);
// "03/12/2026"
const formatShortDay = safe(shortDayFormat);
// "3 déc. 2026, 14:05"
const formatDateTime = safe(dateTimeFormat);
// "14:05"
const formatTime = safe(timeFormat);
// Today in the laboratory's time zone, as YYYY-MM-DD.
const todayIso = () => isoDayFormat.format(new Date());

// First day of the current month at 00:00 (server time is close enough for a counter).
function startOfMonth(now = new Date()) {
    return new Date(now.getFullYear(), now.getMonth(), 1);
}

const RESERVATION_STATUSES = ['nouvelle', 'confirmée', 'traitée', 'annulée'];
const APPLICATION_STATUSES = ['nouvelle', 'en cours', 'retenue', 'refusée'];

const LABELS = {
    reservationStatus: { nouvelle: 'Nouvelle', confirmée: 'Confirmée', traitée: 'Traitée', annulée: 'Annulée' },
    applicationStatus: { nouvelle: 'Nouvelle', 'en cours': 'En cours d’examen', retenue: 'Retenue', refusée: 'Refusée' },
    lieu: { laboratoire: 'Au laboratoire', domicile: 'À domicile' },
    creneau: { matin: 'Matin', 'apres-midi': 'Après-midi' },
    role: { Admin: 'Administrateur', Medecin: 'Médecin', Patient: 'Patient' },
    feedbackStatus: { 'non-lus': 'Non lus', lus: 'Lus' },
    // Colour of each status badge in the interface (see .badge--* in public/css/base.css).
    tone: {
        nouvelle: 'info', confirmée: 'warning', traitée: 'success', annulée: 'neutral',
        'en cours': 'warning', retenue: 'success', refusée: 'danger',
    },
};

// Phone numbers are stored as strings without spaces, dots or dashes ("0550123456",
// "+213550123456"), so the leading 0 and the "+" are kept.
const normalizePhone = (value) => (value === undefined || value === null ? value : String(value).replace(/[\s.-]/g, ''));

// "0550123456" -> "0550 12 34 56"; other formats are returned unchanged.
function formatPhone(value) {
    const phone = normalizePhone(value);
    if (!phone) return '';
    if (/^0\d{9}$/.test(phone)) return phone.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
    if (/^0\d{8}$/.test(phone)) return phone.replace(/^(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
    return phone;
}

module.exports = {
    TIME_ZONE, formatDay, formatShortDay, formatDateTime, formatTime, todayIso, startOfMonth,
    normalizePhone, formatPhone, RESERVATION_STATUSES, APPLICATION_STATUSES, LABELS,
};
