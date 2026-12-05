# Loopi Study — Backend API

Node.js + Express REST API for Loopi Study, a study companion app: subjects, planner, focus sessions, quizzes, flashcards, goals, study groups with chat and video calls, an AI assistant (RAG), and an admin panel. It serves the [loopi-study-web](https://github.com/ngoczoro/loopi-study-web) frontend.

## Tech Stack

- **Node.js 18+** + **Express 5** (ES modules)
- **PostgreSQL** + **Sequelize 6** (migrations in `src/migrations/`)
- **JWT** access + refresh tokens, **bcrypt**, **Joi** validation, **express-rate-limit**
- **Socket.IO** for realtime notifications and group chat
- **LiveKit** server SDK for group video calls (Google Meet fallback)
- **Cloudinary** + **multer** for uploads, **nodemailer** for OTP email
- **AI**: OpenAI, Gemini, Ollama (local); **@huggingface/transformers** e5 embeddings for RAG
- **AI service** (`services/ai-service/`): separate process for heavy AI work, called over an internal key
- **Jest** + **supertest** for tests

## API Modules

Base URL: `http://localhost:5000/api/v1`. Routes are mounted in `src/routes/index.js`; most feature code lives in `src/modules/<name>/`. Every route except auth needs `Authorization: Bearer <accessToken>`.

| Prefix | Description |
|---|---|
| `/auth` | Register, login, OTP verify, refresh token, logout |
| `/password` | Forgot / reset password |
| `/users` | Profile and preferences |
| `/subjects` | Subjects CRUD |
| `/content` | Study materials (upload, preview) |
| `/planner/sessions` | Weekly planner sessions |
| `/planner/ai-plan` | AI-generated study plan |
| `/focus-sessions` | Pomodoro / focus sessions, recovery, analytics |
| `/tasks` | Tasks |
| `/goals` | Study goals |
| `/progress` | Progress and analytics |
| `/achievements` | Badges and streaks |
| `/notes` | Notes per subject |
| `/quizzes`, `/quiz-attempts` | AI quizzes, attempts, review |
| `/flashcards` | Decks, cards, study, vocabulary audio |
| `/groups` | Study groups, messages, resources, group goals/tasks |
| `/groups/:groupId/call` | Group video call (LiveKit / Google Meet) |
| `/assistant` | Ask AI conversations (RAG over user documents) |
| `/ai`, `/ai-requests` | AI generation (summaries, resources) and request tracking |
| `/notifications` | Notification feed |
| `/violations` | User violation reports |
| `/admin` | Dashboard, users, content moderation, warnings, search |

More detail: [services/ai-service/API.md](services/ai-service/API.md), [src/modules/assistant/README.md](src/modules/assistant/README.md), and the frontend's `docs/` API contracts.

## Accounts

| Role | How it is created |
|---|---|
| Admin | On server start, from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env` (default email `admin@loopi.com`) |
| Demo users | `npm run db:seed:demo` — prints the demo emails and their shared password |

## Project Structure

```
server.js                 # HTTP + Socket.IO entry point
src/
├── app.js                # Express app (middlewares, routes, error handler)
├── config/               # Env loading, database, constants, enums
├── modules/              # Feature modules (routes, controller, service, repository, validation)
│   ├── auth/ users/ subjects/ content/ planner/ focus/ tasks/ goals/
│   ├── progress/ achievements/ flashcards/ groups/ calls/ assistant/
│   └── ai/ notifications/ study-material/ admin/
├── routes/ controllers/ services/ repositories/ serializers/   # Older layered code (quiz, notes, notifications, violations)
├── models/               # Sequelize models + associations (index.js)
├── migrations/           # Numbered migrations, run by run.js
├── seeders/              # Achievements, demo data, milestones
├── middlewares/          # Auth, CORS, rate limit, errors, security monitor
├── shared/               # AI client, realtime socket, security audit, schema guard
├── validations/          # Joi schemas
└── utils/                # JWT, password, OTP, email, ApiError, response helpers
services/ai-service/      # Separate AI service (own README, Dockerfile)
deploy/                   # Caddy, LiveKit, deploy + backup scripts (see deploy/README.md)
scripts/                  # Load tests, schema inspection, Google Meet auth
```

## Getting Started

### Prerequisites

- Node.js 18+, PostgreSQL 12+
- eSpeak NG for flashcard audio (macOS: `brew install espeak-ng`; Windows: install from the [releases](https://github.com/espeak-ng/espeak-ng/releases) and add to PATH or set `ESPEAK_BIN`)
- Optional: [Ollama](https://ollama.com) with `qwen2.5:3b` for local AI

### Run

```bash
npm install
cp .env.example .env      # then fill in the values below
createdb loopi_study_db   # or CREATE DATABASE in psql
npm run db:migrate
npm run db:seed
npm run dev
```

The API runs at [http://localhost:5000/api/v1](http://localhost:5000/api/v1).

### Environment

`.env.example` holds the AI, call and admin settings. Also set:

| Variable | Description |
|---|---|
| `PORT`, `NODE_ENV` | Default `5000`, `development` |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL connection |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | At least 32 characters each |
| `JWT_ACCESS_EXPIRY`, `JWT_REFRESH_EXPIRY` | e.g. `15m`, `7d` |
| `FRONTEND_URL` | Allowed CORS origin, e.g. `http://localhost:5173` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | File uploads |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD` | SMTP for OTP email |
| `OPENAI_API_KEY`, `GEMINI_API_KEY`, `OLLAMA_URL` | AI providers (leave `OLLAMA_URL` empty to skip Ollama) |
| `AI_SERVICE_URL`, `AI_SERVICE_KEY` | AI service; leave `AI_SERVICE_URL` empty to do the AI work in-process |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Group video calls |

### Scripts

```bash
npm run dev              # Backend with nodemon
npm run dev:all          # Backend + AI service in one terminal
npm start                # Production
npm test                 # Jest with coverage
npm run db:migrate       # Run migrations
npm run db:seed          # Seed achievements
npm run db:seed:demo     # Seed demo users and data
npm run db:reset:demo    # Migrate + seed + demo data
npm run lint             # ESLint
npm run load:baseline    # Load test baseline
```

## Docker

`docker-compose.yml` runs the backend, the AI service and Postgres. The frontend still runs with `npm run dev` and calls `http://localhost:5000/api/v1`.

Compose reads the backend `.env`. `AI_SERVICE_KEY` is required (generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). `DB_HOST`, `DB_PORT` and `AI_SERVICE_URL` are set by compose.

```bash
docker compose up --build              # backend: http://localhost:5000
docker compose --profile ollama up -d  # also run Ollama in a container
docker compose logs -f backend
docker compose down                    # stop, keep data
docker compose down -v                 # stop and DELETE data (DB, uploads, model cache)
```

- First run: migrations create the tables; the AI service downloads the e5 embedding model (~120 MB) into the `hf-cache` volume.
- With `--profile ollama`, pull the model once: `docker compose exec ollama ollama pull qwen2.5:3b`, and set `OLLAMA_URL_DOCKER=http://ollama:11434`.
- Docker Postgres is exposed on port `5433`, separate from a local Postgres on `5432`.
- The AI service has no public port; only the backend can reach it.

## Deployment

Backend on Azure for Students, frontend on Vercel, auto-deploy on merge to `main`. See [deploy/README.md](deploy/README.md).

## Error Format

```json
{ "success": false, "message": "Error message", "errors": null }
```

Status codes: `400` invalid input, `401` not authenticated, `403` forbidden, `404` not found, `409` conflict, `429` rate limited, `500` server error.
