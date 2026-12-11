# Chat With Your Documents

Starter project for the ViralLens take-home: a private document Q&A application
with answers grounded in uploaded files and citations. This first setup phase
contains the web and API scaffolds plus a local PostgreSQL/pgvector service; it
does not yet implement upload, authentication, chat, or RAG features.

## Stack

- **Web:** Next.js, React, TypeScript, Tailwind CSS
- **API:** Express and TypeScript
- **Database:** PostgreSQL 16 with pgvector enabled
- **AI configuration:** Gemini embedding and text-generation models are
  configurable through environment variables; `GEMINI_API_KEY` is optional
  until AI features are used.

## Start everything

Requirements: Docker with the Compose plugin.

```bash
cp .env.example .env
docker compose up --build
```

Open [http://localhost:4000](http://localhost:4000) for the web scaffold.
The API health check is at [http://localhost:4000/health](http://localhost:4000/health).
PostgreSQL is available on port `5432`.

The `.env` file contains local-only development defaults and is ignored by git.
Replace them before using this setup outside a trusted local machine. To stop
the services, press Ctrl+C. `docker compose down` stops and removes the
containers; the database volume remains. `docker compose down -v` also removes
the local database data.

## Run without Docker

Start PostgreSQL with pgvector installed, then from the repository root:

```bash
npm install
npm run dev
```

The API reads `DATABASE_URL` from the root `.env`. The starter currently exposes
only `GET /health`; database access and product features will be added in later
steps.

## Project layout

```text
apps/
  api/                 Express API and its Dockerfile
  web/                 Next.js + Tailwind app and its Dockerfile
db/
  init.sql             Enables the pgvector extension
docs/
  prompts.md           Initial AI setup prompt notes
samples/               Place test PDFs here
docker-compose.yml
```

`CLAUDE.md` records repository instructions and AI setup notes. Do not commit
real API keys or production credentials.
