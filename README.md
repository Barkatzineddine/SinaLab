# SinaLab – back-office du laboratoire d'analyses médicales

Application Express + MongoDB qui gère le laboratoire SinaLab : comptes (administrateurs, médecins, patients), résultats d'analyses, messagerie, publications, candidatures, réservations, avis des visiteurs et statistiques.

Le site vitrine public est un projet séparé : [SinaLabInfo](https://github.com/Barkatzineddine/SinaLabInfo) (React). Il lit les publications via l'API de ce serveur et y envoie ses formulaires.

> **Site de démonstration : projet étudiant.** Les coordonnées, les comptes et les documents de démonstration sont fictifs. N'envoyez pas de données personnelles réelles.

## Démarrage

Prérequis : Node.js 22 ou plus récent, et MongoDB 4.2 ou plus récent (local ou Atlas).

```bash
npm install
cp .env.example .env   # puis remplir les valeurs
npm start              # ou npm run dev pour recharger à chaque modification
```

Le serveur écoute sur `http://localhost:8000` (variable `PORT`).

### Premier compte administrateur

Il n'existe pas de compte par défaut. Au premier démarrage, si la base ne contient aucun administrateur, le serveur en crée un avec `ADMIN_USERNAME`, `ADMIN_EMAIL` et `ADMIN_PASSWORD` (12 caractères minimum). Une fois le compte créé, ces variables peuvent être retirées du `.env`.

### Données de démonstration

```bash
npm run seed         # crée les données (sans danger si on le relance)
npm run seed:reset   # supprime uniquement ce que le seed a créé
```

Le script crée des données entièrement fictives : un administrateur de démonstration (`admindemo`), 3 médecins, 8 patients répartis entre eux, 2 ou 3 résultats par patient (petits PDF), des conversations médecin-patient, 5 publications illustrées, 12 réservations, 6 avis (dont la moitié lus) et 3 candidatures.

- Le mot de passe des comptes est `DEMO_PASSWORD` (8 caractères minimum). S'il n'est pas défini, un mot de passe aléatoire est généré et affiché **une seule fois**.
- Le script est idempotent : relancé, il ne crée que ce qui manque et ne touche pas aux comptes qu'il n'a pas créés.
- Ce qui a été créé est noté dans `scripts/.seed-manifest.json` (non versionné) : `seed:reset` s'en sert pour supprimer exactement ces documents et ces fichiers.
- Il refuse de s'exécuter avec `NODE_ENV=production`, sauf avec `--force`.

## Configuration

| Variable | Rôle |
| --- | --- |
| `MONGODB_URI` | Base MongoDB (par défaut `mongodb://127.0.0.1:27017/sinalab`) |
| `SESSION_SECRET` | Secret des cookies de session. Obligatoire en production |
| `FRONT_URL` | Adresse du site vitrine : seule origine autorisée (CORS) pour l'API et les formulaires publics, et cible des redirections après envoi |
| `PUBLIC_URL` | Adresse publique de ce serveur, utilisée pour les URL des images de `/api-pub` |
| `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Compte administrateur créé au premier démarrage |
| `COOKIE_SECURE` | Cookies de session limités à HTTPS. Par défaut : activé si `NODE_ENV=production`. `false` pour un test local en HTTP |
| `TRUST_PROXY` | Nombre de proxys devant l'application (`1` derrière Nginx, Render, Heroku…). Vide par défaut : sans proxy, faire confiance à `X-Forwarded-For` permettrait de contourner les limites de débit |
| `DEMO_PASSWORD` | Mot de passe des comptes de démonstration (`npm run seed`) |
| `LOGIN_RATE_LIMIT`, `PUBLIC_FORM_RATE_LIMIT` | Tentatives de connexion par IP et par 15 minutes (10), envois de formulaires publics par IP et par heure (20) |
| `TZ_DISPLAY` | Fuseau horaire d'affichage des dates (`Africa/Algiers`) |

## Fonctionnalités

**Administrateur** (après connexion sur `/sign-in`) :

- tableau de bord : nombre de patients et de médecins, réservations à traiter, avis non lus, nouvelles candidatures, résultats envoyés ce mois-ci, dernières réservations ;
- création des comptes médecins et patients (`/register`) et rattachement patient-médecin ;
- envoi des résultats d'analyses aux patients (`/send-result`), avec l'historique des envois ;
- listes des patients, médecins, réservations, avis, candidatures et résultats : pagination (20 par page), recherche `?q=` et filtres `?status=` ;
- réservations du site vitrine : statut *nouvelle*, *confirmée*, *traitée* ou *annulée* ;
- avis des visiteurs : lu / non lu, « tout marquer comme lu », réponse par e-mail ;
- candidatures : CV et lettre téléchargés sous un nom lisible, statut *nouvelle*, *en cours*, *retenue* ou *refusée* ;
- publications du site vitrine (`/Publication`) : création, liste, modification et suppression ;
- statistiques (`/stats`, trois graphiques D3), avec contrôle du format des fichiers CSV remplacés ;
- **journal d'activité** (`/journal`) : connexions (réussies et échouées), créations et suppressions de comptes, envois et suppressions de résultats, publications, changements de statut. Les entrées sont conservées 180 jours ;
- messagerie avec tous les utilisateurs (`/chatList`), avec le nombre de messages non lus.

**Médecin** : tableau de bord (patients suivis, résultats récents, messages non lus), ses patients et leurs résultats, messagerie avec eux et avec l'administration.

**Patient** : ses résultats (consultation et téléchargement), ses médecins, messagerie avec eux et avec l'administration.

## API et formulaires publics (site vitrine)

| Méthode et URL | Rôle |
| --- | --- |
| `GET /api-pub?limit=N` | Publications, de la plus récente à la plus ancienne (50 au maximum) : `_id`, `title`, `description`, `excerpt`, `img` (URL absolue), `createdAt` |
| `GET /api-pub/:id` | Une publication avec son contenu complet, ou `404 {"ok":false,"error":"introuvable"}` |
| `POST /reservation` | Demande de rendez-vous : `name`, `phone`, `email`, `lieu` (`laboratoire` ou `domicile`), `adresse`, `date`, `creneau`, `analyses`, `consentement` |
| `POST /feedBack` | Message de contact : `name`, `email`, `message`, `consentement` |
| `POST /recrutement` | Candidature (multipart) : `name`, `email`, `poste`, fichiers `cv` et `ldm` (PDF, DOC ou DOCX, 10 Mo maximum), `consentement` |
| `GET /health` | État du serveur et de la base (`200` ou `503`) |

Avec l'en-tête `Accept: application/json`, les formulaires répondent en JSON (`{"ok":true,"message":"…"}`, ou une erreur `validation`, `fichiers`, `taille` (413) ou `quota` (429) avec un message en français par champ). Sans cet en-tête (formulaire HTML classique), ils redirigent vers le site vitrine avec `?envoye=1` ou `?erreur=<code>`. Un visiteur n'est jamais renvoyé vers la page de connexion du back-office.

## Organisation du code

```
app.js            assemblage de l'application et démarrage (arrêt propre sur SIGTERM)
lib/              configuration, sécurité, contrôle d'accès, comptes, fichiers, messages, formats, journal, migrations
routes/           un routeur par domaine (auth, accueil et profil, comptes, résultats, messagerie,
                  publications, candidatures, formulaires publics, statistiques, API, journal, santé)
models/           schémas Mongoose
schemas/          validation Joi (messages en français)
scripts/seed.js   données de démonstration
views/            pages EJS
```

Au démarrage, `lib/migrations.js` met à jour les données créées par l'ancienne version (téléphones stockés en texte, statuts par défaut, dates de création, ancien champ `profession` des candidatures…) puis synchronise les index (suppression de l'ancien index unique sur le téléphone). Ces opérations sont idempotentes.

## Tests

```bash
npm test
```

Les tests d'intégration démarrent une base MongoDB en mémoire (`mongodb-memory-server`). Ils vérifient les contrôles d'accès, les envois de fichiers, la protection contre les requêtes intersites, la limitation des tentatives de connexion, les formulaires publics (JSON et redirections), le tableau de bord, les statuts, la pagination, la recherche, les publications, les noms des fichiers téléchargés, la suppression en cascade des comptes, le journal et le script de démonstration.

## Sécurité

- Pas de mot de passe administrateur par défaut, secret de session obligatoire en production.
- Contrôle d'accès sur chaque ressource : un patient ne voit que ses résultats, un médecin seulement ses patients, la messagerie est limitée aux personnes liées. Les photos de profil ne sont servies qu'aux utilisateurs connectés.
- Fichiers envoyés enregistrés sous un nom aléatoire, avec liste d'extensions autorisées et taille limitée à 10 Mo.
- Protection CSRF par vérification de l'origine (déconnexion en `POST`), cookies `httpOnly`, `SameSite=lax` et `Secure` en production.
- En-têtes de sécurité (Helmet, Content-Security-Policy sans script inline) et limitation du débit des connexions et des formulaires publics.
- Validation Joi de tous les formulaires, message identique pour un identifiant inconnu et un mauvais mot de passe.
- Journal des actions sensibles ; journaux de requêtes sans corps ni paramètres (aucune donnée de santé ni mot de passe).

## Déploiement

- Définir `NODE_ENV=production`, `SESSION_SECRET`, `MONGODB_URI`, `FRONT_URL` (adresse exacte du site vitrine) et `PUBLIC_URL` (adresse publique de ce serveur).
- Derrière un proxy HTTPS (Nginx, Render, Railway…), définir `TRUST_PROXY=1` : sinon les cookies `Secure` ne sont pas envoyés et les limites de débit voient l'adresse du proxy.
- Configurer la sonde de santé de l'hébergeur sur `GET /health`. Le serveur termine les requêtes en cours et ferme la connexion MongoDB quand il reçoit `SIGTERM`.
- Les dossiers `results/`, `recrutements/`, `users/` et `publications/` contiennent les fichiers envoyés : prévoir un disque persistant et des sauvegardes. Ils ne sont pas versionnés.
- Les sessions sont stockées dans MongoDB (collection `sessions`).
