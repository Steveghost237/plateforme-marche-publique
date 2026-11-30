# 🏪 ComeBuy / Marché·CM — Plateforme de marché en ligne

> **Problème** : absence de solution digitale locale pour commander ses produits
> frais du marché et composer ses plats camerounais en ligne à Yaoundé et Douala.
>
> **Outils** : React 18, Vite, FastAPI, SQLAlchemy, SQLite/PostgreSQL, Tailwind CSS,
> JWT, NotchPay, Campay, Stripe, PayPal.
>
> **Résultats** : marketplace multi-rôles (client, admin, agent commercial, livreur)
> avec **465 produits** (dont **83 menus composables** à **575 ingrédients** ajustables),
> 4 canaux de paiement (Mobile Money MTN/Orange, carte, PayPal, espèces à la livraison),
> programme de fidélité à **coupons réellement utilisables** au checkout, livraison
> tarifée par distance et poids, suggestions produits avec photo validées par admin.

---

## 🚀 Installation locale

### Prérequis
- Python 3.11+
- Node.js 18+
- (Optionnel) PostgreSQL — SQLite fonctionne out-of-the-box en local

### 1. Backend (FastAPI)

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1        # Windows (bash : source venv/bin/activate)
pip install -r requirements.txt

copy .env.example .env             # adapter les valeurs (voir ci-dessous)
python scripts/seed/create_tables_and_seed.py   # crée les tables + données de base
python migrate_avantages.py        # migrations optionnelles
python seed_recompenses.py         # catalogue de récompenses fidélité

uvicorn app.main:app --port 8001 --reload
```

**`.env` minimal pour le dev local :**
```env
DATABASE_URL=sqlite:///./marche_db.sqlite3
SECRET_KEY=une-cle-local-peu-importe
DEBUG=true
EMAIL_SIMULATION=true              # les OTP/emails s'affichent dans la console
FRONTEND_URL=http://localhost:5173
```

### 2. Frontend (React + Vite)

```powershell
cd frontend
npm install
copy .env.example .env.local       # VITE_API_URL=http://localhost:8001/api
npm run dev                        # → http://localhost:5173
```

### 3. Accès

| Service     | URL                              |
|-------------|----------------------------------|
| Frontend    | http://localhost:5173            |
| API Swagger | http://localhost:8001/docs       |
| Health      | http://localhost:8001/health     |

### Comptes de test (seed)

| Téléphone       | Rôle          | Mot de passe   |
|-----------------|---------------|----------------|
| `+237600000000` | super_admin   | `Admin@2026!`  |
| `+237611111111` | client        | `Client@2026!` |
| `+237622222222` | livreur       | `Livreur@2026!`|
| `+237633333333` | agent         | `Agent@2026!`  |

> Les OTP s'affichent dans le terminal backend (`[OTP DEV]`) quand
> `EMAIL_SIMULATION=true` — pas besoin de vrai SMS/email en local.

---

## 🏗️ Architecture

```
plateforme-marche-publique/
├── backend/
│   ├── .env.example            ← toutes les variables documentées (PROD REQUIS / ALTERNATIVE)
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py             ← FastAPI + CORS + static/uploads
│   │   ├── core/               ← config, database, security (JWT)
│   │   ├── models/models.py    ← ~30 modèles SQLAlchemy
│   │   ├── schemas/schemas.py  ← validation Pydantic
│   │   ├── api/                ← auth.py, routes.py, routes_extra.py, webhooks.py
│   │   └── services/           ← payment_service, email_service, sms_service
│   ├── scripts/                ← seed/, ingredients/, images/, maintenance/, diagnostics/
│   ├── migrate_*.py            ← migrations (avantages, points_achat, suggestions…)
│   └── uploads/                ← avatars, suggestions, images produits (runtime)
│
├── frontend/
│   ├── .env.example / .env.local / .env.production
│   └── src/
│       ├── App.jsx             ← routes + protection par rôle
│       ├── pages/              ← Accueil, Catalogue, Panier, Compte, Auth,
│       │                         Admin*, Livreur, SuiviCommande, CommandeSucces…
│       ├── components/common/  ← Navbar, Avatar, IngredientEditor, MarcheMapPicker…
│       ├── store/              ← Zustand (auth, panier, langue)
│       └── utils/              ← api.js (axios + refresh auto), format.js
│
├── mobile/                     ← app Flutter (cliente)
├── landing/                    ← page vitrine statique
└── .github/workflows/          ← CI : déploiement auto frontend → Vercel sur push main
```

---

## 💳 Paiements

| Méthode                | Provider     | Clés requises                          |
|------------------------|--------------|----------------------------------------|
| MTN MoMo / Orange Money| **Campay** (prioritaire si `CAMPAY_TOKEN`) sinon **NotchPay** | `CAMPAY_TOKEN` ou `NOTCHPAY_PUBLIC_KEY` |
| Carte bancaire         | Stripe       | `STRIPE_SECRET_KEY` (`sk_live` en prod)|
| PayPal                 | PayPal       | `PAYPAL_CLIENT_ID` + `PAYPAL_SECRET`   |
| Espèces à la livraison | —            | aucune                                 |

> ⚠️ Sans clé configurée, le paiement MoMo **simule** un succès — pratique en dev,
> **dangereux en prod** : toujours vérifier qu'un provider live est actif.

## ✉️ Emails & SMS

- **Emails** : cascade Brevo → Gmail SMTP → Resend → CodingMailer.
  En local : `EMAIL_SIMULATION=true` affiche tout dans la console.
- **SMS OTP** : Infobip (`INFOBIP_API_KEY`). Sinon le code OTP part **par email**.
- Variables détaillées : voir `backend/.env.example` (sections 🔴 PROD REQUIS / 🟡 ALTERNATIVE / ⚪ OPTIONNEL).

---

## ✨ Fonctionnalités principales

**Client** — inscription OTP 3 étapes, catalogue 5 sections + recherche, menus
composables (curseurs d'ingrédients, prix recalculé en direct), panier persistant,
checkout avec coupons fidélité, paiement multi-canal, suivi commande, suggestions
produit avec photo, historique + recherche/filters, programme fidélité Bronze→VIP.

**Agent commercial** — confirmation des prix au marché (`prix_a_confirmer` →
`en_attente_paiement`), gestion des points de vente.

**Admin** — dashboard KPIs, gestion produits/prix/ingrédients, validation des
suggestions (édition complète avant publication), gestion utilisateurs/livreurs/
agents, monitoring, configuration plateforme.

**Livreur** — commandes disponibles, acceptation, suivi de statut, earnings,
niveaux Junior→Élite.

---

## 🔌 API — endpoints principaux

```
POST /api/auth/inscription/otp|verifier|finaliser   → onboarding OTP
POST /api/auth/connexion | /refresh | GET /me       → session JWT
GET  /api/catalogue/sections | /produits/{slug}     → catalogue
POST /api/commandes/                               → créer commande
GET  /api/commandes/mes-commandes                  → historique (paginé)
POST /api/commandes/{id}/initier-paiement(-momo/-stripe/-paypal)
GET  /api/commandes/{id}/statut-paiement-momo      → polling confirmation
GET  /api/fidelite/compte | /avantages | /recompenses | POST /echanger/{id}
GET  /api/admin/dashboard | /commandes | /utilisateurs | /suggestions…
POST /api/webhooks/notchpay | /stripe | /paypal     → confirmations paiement
```

Documentation interactive complète : `http://localhost:8001/docs` (Swagger).

---

## 🛠️ Stack

| Couche   | Technologie |
|----------|-------------|
| Frontend | React 18, Vite, Tailwind CSS, Zustand, react-hot-toast |
| Backend  | Python 3.11, FastAPI, SQLAlchemy, Pydantic, python-jose |
| DB       | SQLite (dev) / PostgreSQL (prod) |
| Paiements| NotchPay, Campay, Stripe, PayPal |
| Emails   | Brevo / Gmail SMTP / Resend / CodingMailer |
| SMS      | Infobip |
| Mobile   | Flutter |
| CI/CD    | GitHub Actions → Vercel (frontend), Render (API) |

---

## 🌿 Branches & collaborateurs

| Branche   | Collaborateur | Périmètre |
|-----------|---------------|-----------|
| `main`    | —             | Branche principale — source de vérité, déclenche le déploiement auto (Vercel frontend / Render API) |
| `anagu`   | **Yves ANAGUE** | Développement principal : marketplace complet, menus composables, paiements multi-canal, fidélité à coupons, suggestions, admin multi-rôles |
| `titus`   | **Titus** | Auth & mobile : validation email unique, cooldown OTP 60 s, configuration API de l'app mobile Flutter |
| `dev_back`| **Dev back** | Intégration backend/mobile : panier, pubspec Flutter, ajustements API pour l'app mobile |

> Workflow : chacun travaille sur sa branche → merge dans `main` après revue.
> Ne jamais pousser `.env` ni `*.sqlite3` (gitignorés) — partager la base
> et la config **hors git** en privé.
