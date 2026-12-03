# SinaLab : back-office du laboratoire d'analyses

Application Express + MongoDB qui gère le laboratoire SinaLab : comptes (admin, médecins, patients), résultats d'analyses, messagerie, publications, recrutement, réservations et statistiques.
Le site vitrine public est un projet séparé : [SinaLabInfo](https://github.com/Barkatzineddine/SinaLabInfo) (React). Il lit les publications via l'API de ce serveur et y envoie ses formulaires.

## Démarrage

Prérequis : Node.js 22 ou plus récent, et MongoDB (local ou Atlas).

```bash
npm install
cp .env.example .env   # puis remplir les valeurs
npm start              # ou npm run dev pour recharger à chaque modification
```

Le serveur écoute sur `http://localhost:8000` (variable `PORT`).

### Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `MONGODB_URI` | Base MongoDB (par défaut `mongodb://127.0.0.1:27017/sinalab`) |
| `SESSION_SECRET` | Secret des cookies de session. Obligatoire en production |
| `FRONT_URL` | Adresse du site vitrine, seule origine autorisée pour l'API et les formulaires publics |
| `PUBLIC_URL` | Adresse publique de ce serveur, utilisée pour les URL des images |
| `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Compte administrateur créé au premier démarrage |
| `COOKIE_SECURE` | `true` derrière HTTPS |

### Premier compte administrateur

Il n'existe plus de compte par défaut. Au premier démarrage, si la base ne contient aucun administrateur, le serveur en crée un avec `ADMIN_USERNAME`, `ADMIN_EMAIL` et `ADMIN_PASSWORD` (12 caractères minimum). Une fois le compte créé, ces variables peuvent être retirées du `.env`. Le mot de passe se change ensuite depuis l'interface.

## Fonctionnalités

**Administrateur** (après connexion sur `/sign-in`) :

- créer les comptes médecins et patients (`/register`) et les rattacher entre eux ;
- envoyer les résultats d'analyses aux patients (`/send-result`) ;
- gérer les listes de médecins et de patients ;
- lire les candidatures reçues (CV et lettres de motivation) ;
- publier les actualités affichées sur le site vitrine (`/Publication`) ;
- consulter et remplacer les statistiques (`/stats`, trois graphiques D3) ;
- traiter les réservations et les avis envoyés depuis le site vitrine ;
- discuter avec tous les utilisateurs (`/chatList`).

**Médecin** : voit ses patients et leurs résultats, échange avec eux et avec l'administration.

**Patient** : consulte ses propres résultats, échange avec ses médecins et avec l'administration.

## Tests

```bash
npm test
```

Les tests d'intégration démarrent une base MongoDB en mémoire (`mongodb-memory-server`). Ils vérifient notamment les contrôles d'accès (chaque rôle ne voit que ce qui le concerne), les envois de fichiers, la protection contre les requêtes intersites et la limitation des tentatives de connexion.

## Sécurité (mise à jour 2026)

- Plus de mot de passe administrateur par défaut, secret de session obligatoire en production.
- Contrôle d'accès sur chaque ressource : un patient ne voit que ses résultats, un médecin seulement ses patients, la messagerie est limitée aux personnes liées.
- Fichiers envoyés enregistrés sous un nom aléatoire, avec liste d'extensions autorisées et taille limitée à 10 Mo.
- Changement de mot de passe soumis au mot de passe actuel.
- Protection CSRF par vérification de l'origine, cookies `httpOnly` et `SameSite=lax`.
- En-têtes de sécurité (Helmet, Content-Security-Policy) et limitation des tentatives de connexion.
- Validation des formulaires avec Joi, données statistiques réservées aux administrateurs.
- Dépendances à jour : Express 5, Mongoose 9, Passport 0.7, Node 22+.

Les fichiers envoyés à l'exécution (`results/`, `recrutements/`, `users/`, `publications/`) ne sont pas versionnés.
