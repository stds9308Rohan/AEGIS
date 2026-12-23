<p align="center">
  <img src="static/static/logo.png" alt="AEGIS logo" width="112">
</p>

<h1 align="center">AEGIS</h1>

<p align="center"><strong>One controlled workspace for models, private knowledge, and AI-powered tools.</strong></p>

<p align="center">
  <a href="LICENSE"><img alt="License: Open WebUI License" src="https://img.shields.io/badge/license-Open%20WebUI%20License-334155?style=flat-square"></a>
  <img alt="Version 0.14.3" src="https://img.shields.io/badge/version-0.14.3-0f172a?style=flat-square">
  <img alt="Python 3.11 to 3.12" src="https://img.shields.io/badge/Python-3.11%20%7C%203.12-3776AB?style=flat-square&logo=python&logoColor=white">
  <img alt="Node.js 18.13 to 22.x" src="https://img.shields.io/badge/Node.js-18.13%20to%2022.x-339933?style=flat-square&logo=nodedotjs&logoColor=white">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#testing-and-qa">Testing</a> ·
  <a href="#contributing-and-handover">Handover</a>
</p>

---

## See it in action

<p align="center">
  <img src="docs/assets/aegis-home.png" alt="AEGIS home screen with the left navigation sidebar, workspace controls, and chat composer" width="100%">
</p>

<p align="center"><sub>The AEGIS workspace running locally at 1440 × 900. This is an actual application screenshot, not a mock-up.</sub></p>

## What is AEGIS?

**AEGIS is a self-hosted AI workspace for teams that need one controlled place to run models, ground answers in private knowledge, and connect AI to everyday tools.** Organisations can use it on a laptop for evaluation, on a private network for internal work, or as the front door to an existing model platform.

AEGIS is a branded derivative of **Open WebUI 0.14.3**. It retains the upstream application architecture, licence obligations, and contributor history while presenting a unified AEGIS identity: logo, app icons, manifests, localised interface strings, onboarding, and a loopback-only local demonstration flow for development.

> **AEGIS is not an AI model, a hosted service, or a security certification.** It is the workspace and control plane you deploy around models and tools you choose.

## Why AEGIS exists

| Common friction                                                                  | How AEGIS helps                                                                                  |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Model access is scattered across chat tools, terminals, and provider dashboards. | One workspace for multiple local and API-based model providers.                                  |
| Private documents should not be pasted into arbitrary public tools.              | Self-hosted storage, configurable retrieval, and provider connections you control.               |
| Pilots are easy to start but hard to govern.                                     | Users, groups, roles, sessions, MFA controls, and administrator settings in one place.           |
| AI tooling is difficult to extend without replacing the whole interface.         | Tools, functions, OpenAPI/MCP tool servers, and workspace extensions on an active upstream base. |
| New developers struggle to get a useful first screen running.                    | An optional local sign-in flow that works only on loopback for single-machine development.       |
| Rebranded applications often lose provenance.                                    | Clear upstream attribution, preserved licence notices, and documented compatibility boundaries.  |

## Core capabilities

- **Unified model access** — connect Ollama and OpenAI-compatible APIs, or configure additional provider integrations supported by the workspace. AEGIS does not bundle model weights.
- **Conversations and workspace tools** — persistent chats, model presets, prompts, knowledge collections, notes, channels, and role-based workspace features.
- **Knowledge and retrieval-augmented generation (RAG)** — upload documents, choose when files are passed in full versus retrieved in chunks, and configure retrieval, embeddings, reranking, and vector storage.
- **Extensibility** — enable or disable tools, functions, plugins, and external tool servers; the backend includes MCP and OpenAPI integration support.
- **Identity and administration** — local accounts, groups and roles, administrator settings, MFA options, OAuth integrations, and trusted-header deployments are available through the upstream platform.
- **Real-time collaboration primitives** — Socket.IO-backed updates and channels support shared and multi-user workflows.
- **AEGIS experience** — consistent application branding, icons, web manifest, splash assets, changelog, documentation metadata, and translated interface strings.
- **Developer-friendly local demo** — a cookie-based admin session for loopback development only, with a hard disabled-by-default guard and normal login fallback retained.

## Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser"]
        UI["AEGIS interface<br/>Svelte 5 + SvelteKit"]
    end

    subgraph DevEdge["Local development"]
        Vite["Vite dev server<br/>localhost:3000<br/>/api and /ws proxy"]
    end

    subgraph App["Application server"]
        API["FastAPI + Uvicorn<br/>localhost:8080<br/>REST, auth, RBAC, OpenAPI"]
        WS["Socket.IO<br/>real-time events"]
        Core["Chat · models · knowledge/RAG<br/>tools · functions · settings"]
        Demo["Local demo gate<br/>loopback + flag + headers"]
    end

    subgraph Data["Storage and state"]
        DB[("SQLite by default<br/>PostgreSQL optional<br/>Alembic migrations")]
        Files["DATA_DIR<br/>uploads, caches, vector data"]
        Redis["Redis<br/>optional integration"]
    end

    subgraph Providers["External or self-hosted endpoints"]
        Ollama["Ollama"]
        Compatible["OpenAI-compatible APIs"]
        ToolServers["MCP / OpenAPI /<br/>other tool servers"]
    end

    UI -->|"HTTP /api"| Vite
    UI <-->|"WebSocket /ws"| Vite
    Vite --> API
    UI -.->|"single-origin build"| API
    API --- WS
    API --> Core
    API --> Demo
    Core --> DB
    Core --> Files
    Core --> Redis
    Core --> Ollama
    Core --> Compatible
    Core --> ToolServers
```

**How a local request flows**

1. The browser loads the SvelteKit interface from `http://localhost:3000`.
2. Vite proxies `/api`, `/ollama`, `/openai`, `/oauth`, and `/ws` to the FastAPI backend on `http://localhost:8080`.
3. FastAPI handles identity, authorisation, configuration, retrieval, and tool execution, then calls the configured model or tool endpoint.
4. Application state is kept in `DATA_DIR`: SQLite by default, or PostgreSQL when `DATABASE_URL` is configured. Uploaded files and vector data also live outside Git.

**Startup facts worth knowing**

- The backend reads `.env` from the repository root, regardless of the working directory of the running process. Existing environment variables take precedence over values in `.env`.
- On first start, SQLite is created at `backend/open_webui/data/webui.db` unless `DATA_DIR` or `DATABASE_URL` overrides it.
- Alembic migrations run automatically when `ENABLE_DB_MIGRATIONS=true` (the default). Back up your database before upgrading.
- `ENV=dev` is the default and exposes `/docs` and `/openapi.json`. Use a production-appropriate `ENV` value and review exposed surfaces before any shared deployment.
- The default vector store is ChromaDB unless configured otherwise; PostgreSQL + pgvector, Redis, and other upstream integrations require their own services and configuration.

## Tech stack

| Layer                     | Main components                                                                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Interface                 | Svelte `5.59`, SvelteKit `2.5`, Vite `5.4`, Tailwind CSS `4`, TypeScript, i18next                                                        |
| Backend                   | Python `3.11`–`3.12`, FastAPI `0.163`, Uvicorn `0.54`, Pydantic `2.13`, python-socketio                                                  |
| Data                      | SQLAlchemy `2.0` async, Alembic, SQLite via `aiosqlite`, optional PostgreSQL/Redis, ChromaDB by default                                  |
| AI and retrieval          | Ollama and OpenAI-compatible connections, Anthropic SDK, sentence-transformers, tiktoken, ChromaDB and optional vector backends, MCP     |
| Runtime and extensibility | Pyodide assets, tools, functions, plugins, OpenAPI/MCP tool servers, optional code execution environments                                |
| Quality tooling           | Svelte Check, ESLint, Vitest `1.6`, Playwright `1.66`, Prettier, i18n validation script, Ruff and pytest-asyncio in the Python dev group |
| Packaging                 | npm scripts, Python requirements and lock files, `uv.lock`, upstream Dockerfile and Compose assets                                       |

## Repository map

```text
.
├─ backend/
│  ├─ open_webui/
│  │  ├─ main.py                 FastAPI app, routes, static assets, startup
│  │  ├─ env.py                  Environment parsing and DATA_DIR/database defaults
│  │  ├─ config.py               Persistent configuration and feature flags
│  │  ├─ routers/                API routers: auth, chats, knowledge, models, tools, ...
│  │  ├─ retrieval/              RAG, embeddings, and vector database adapters
│  │  ├─ migrations/             Alembic schema migrations
│  │  ├─ static/                 Backend-served icons, manifests, OpenAPI assets
│  │  └─ data/                   Local runtime data; ignore before committing
│  ├─ requirements.txt           Local backend dependency set
│  ├─ start.sh / start_windows.bat
│  └─ dev.sh
├─ src/
│  ├─ routes/                    SvelteKit routes, including +layout.svelte auth flow
│  └─ lib/
│     ├─ apis/                   Frontend API clients, including auths/index.ts
│     ├─ components/             Chat, workspace, settings, and admin UI
│     ├─ i18n/locales/           Localised interface strings
│     └─ constants.ts            Version and runtime constants
├─ static/static/logo.png        AEGIS logo used in this README
├─ docs/assets/aegis-home.png    Verified application screenshot
├─ tests/browser/                Playwright local-demo, branding, asset, and smoke specs
├─ scripts/                      Build, encryption, i18n, and dependency helpers
├─ .env.example                  Safe configuration template
├─ .gitignore                    Excludes secrets, local data, builds, and test reports
├─ playwright.config.ts          Chromium browser-test configuration
├─ vite.config.ts                Dev proxy to the backend
├─ package.json                  Frontend scripts and dependencies
└─ pyproject.toml                Python metadata, dependency groups, and Ruff settings
```

Older `README.<locale>.md` files come from upstream. This English README is the canonical guide for AEGIS. Do not add local databases, uploaded documents, build output, test reports, or `.env` files to version control.

## Quick start

### Prerequisites

- **Python 3.11 or 3.12** (64-bit), matching `pyproject.toml` (`>=3.11, <3.13.0a1`). Python 3.12 is the recommended tested version.
- **Node.js 18.13 through 22.x** and npm 6 or newer. For supported builds, prefer Node 20 or 22 LTS; the declared engine range excludes Node 24.
- **Git**, a modern Chromium-based browser, and enough free disk space for Python packages, frontend packages, and optional local models.
- A model endpoint is optional for opening and configuring the app, but required to generate chat responses. A first RAG run may download embedding models from Hugging Face unless caches are pre-populated.

### 1. Get the code and install frontend dependencies

```bash
git clone https://github.com/mustafadahodwala51-design/AEGIS.git
cd AEGIS
npm ci
```

Install the Playwright Chromium browser only when you want to run the browser suite:

```bash
npx playwright install chromium
```

### 2. Create the backend virtual environment

**PowerShell (Windows)**

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --upgrade pip
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

**macOS / Linux**

```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r backend/requirements.txt
```

### 3. Configure the environment

Create a local `.env` from the template:

```powershell
# PowerShell
Copy-Item .env.example .env

# macOS / Linux
# cp .env.example .env
```

Generate a session secret:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Open `.env` and set `WEBUI_SECRET_KEY` to that generated value. Authentication is enabled by default (`WEBUI_AUTH=true`), and the backend refuses to start without a secret when authentication is on. **Never commit `.env`.**

For a single-machine development preview, you may set `AEGIS_LOCAL_DEMO=true`. Read [First run and local demo](#first-run-and-local-demo) before doing so. Leave it `false` for normal authentication and every shared deployment.

### 4. Start the backend

In terminal 1, from the repository root:

**PowerShell (Windows)**

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn open_webui.main:app --host 127.0.0.1 --port 8080
```

**macOS / Linux**

```bash
cd backend
source .venv/bin/activate
python -m uvicorn open_webui.main:app --host 127.0.0.1 --port 8080
```

Wait for the service to become ready:

```text
GET http://127.0.0.1:8080/health   -> {"status":true}
```

First startup can take longer while the application initialises databases, migrations, and model assets.

### 5. Start the frontend

In terminal 2, from the repository root:

```bash
npm run dev -- --port 3000
```

Open **http://localhost:3000**. Vite proxies API and WebSocket traffic to the backend; override the target with `WEBUI_BACKEND_URL` if your backend is elsewhere.

> The packaged `dev` script includes `--host`, which makes Vite reachable from your network. On an untrusted network, use a firewall or run a loopback-only Vite server after `npm run pyodide:fetch` (for example, `npx vite dev --port 3000`). The browser test suite expects port `3000`.

### Production-style build

```bash
npm run build
```

The build script reserves a 12 GB Node heap and emits the SvelteKit application into `build/`. For a single-origin deployment, review the upstream `Dockerfile` and Compose files, set production-safe environment values, terminate TLS at a trusted reverse proxy, and back up persistent data before starting. Do not expose the local demo to a network.

## First run and local demo

### Normal authentication

With `AEGIS_LOCAL_DEMO=false` and `WEBUI_AUTH=true`, opening the app shows the normal account flow. On a brand-new database, the first registered account becomes the administrator. Use a real password, keep the database private, and configure MFA and any required SSO/provider settings before inviting other users.

### Local demo mode

`AEGIS_LOCAL_DEMO=true` enables a fast first-run experience for local development. It creates or reuses an **administrator** account named **AEGIS Local Demo** (`aegis.local.demo@localhost`) and gives the browser a cookie-backed session. It does not issue a bearer-token login response for this flow.

The backend only permits local demo sign-in when **all** of these conditions hold:

- `AEGIS_LOCAL_DEMO=true` and `WEBUI_AUTH=true`.
- `WEBUI_AUTH_TRUSTED_EMAIL_HEADER` is not configured.
- The socket client, `Host`, `Origin` (when present), `Sec-Fetch-Site` (when present), and any `X-Forwarded-*` metadata are loopback or same-site.
- The `Forwarded` header is absent, and the UI sends its `X-AEGIS-Local-Demo: 1` request header. Requests without the required header, or forwarded from a non-loopback address, receive `404`.

**Safety rules for local demo**

- Keep it disabled on shared, public, tunneled, or reverse-proxied deployments.
- Disabling the flag stops local demo sign-in, but the seeded admin record remains in the local database. Use a disposable development database and never enable the flag against production data.
- There is no password to guess or rotate for this account, so network isolation is the control that matters.
- The normal sign-out/login path remains available; the app does not auto-sign-in on the logout screen.

## Configuration

`.env.example` is the safe, complete template. Copy it to `.env` for local use; put real secrets in environment variables or a secret manager for shared deployments. Existing process environment variables override `.env`.

| Variable                                                                    | Default                         | What it controls and when to change it                                                                                                      |
| --------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `WEBUI_SECRET_KEY`                                                          | Empty; required when auth is on | Signs sessions and protects session-related data. Generate a unique high-entropy value. Never commit it or reuse it across deployments.     |
| `WEBUI_AUTH`                                                                | `true`                          | Enables authentication. Keep enabled except for isolated, trusted development experiments.                                                  |
| `AEGIS_LOCAL_DEMO`                                                          | `false`                         | Enables the loopback-only local admin sign-in described above. Local development only.                                                      |
| `ENV`                                                                       | `dev`                           | Development mode exposes `/docs` and `/openapi.json`; use a production-style value for shared deployments.                                  |
| `DATA_DIR`                                                                  | `backend/open_webui/data`       | Base directory for SQLite, uploads, caches, and vector store data. Back it up and restrict file permissions.                                |
| `DATABASE_URL`                                                              | `sqlite:///{DATA_DIR}/webui.db` | Database connection. Use PostgreSQL for multi-user or durable production deployments and install the matching optional extras where needed. |
| `ENABLE_DB_MIGRATIONS`                                                      | `true`                          | Runs Alembic migrations on startup. Keep enabled and back up before upgrades.                                                               |
| `OLLAMA_BASE_URL`                                                           | `http://localhost:11434`        | Base URL of an Ollama endpoint. The `/ollama` proxy path forwards to it.                                                                    |
| `OPENAI_API_BASE_URL`, `OPENAI_API_KEY`                                     | Empty                           | OpenAI-compatible endpoint and key. Prefer environment or admin-managed connections, never source control.                                  |
| `CORS_ALLOW_ORIGIN`                                                         | `*` in the template             | Allowed browser origins. Set the exact deployed origin(s) in shared environments instead of `*`.                                            |
| `FORWARDED_ALLOW_IPS`                                                       | `*` in the template             | Trusted reverse-proxy addresses. Replace `*` with your proxy IP or network; direct internet exposure of the backend is unsafe.              |
| `ENABLE_MFA` and `MFA_ALLOW_*`                                              | `false`                         | MFA defaults. Configure per deployment requirements; persistent admin settings can take precedence.                                         |
| `ENABLE_PLUGINS`, `ENABLE_TOOLS`, `ENABLE_FUNCTIONS`, `ENABLE_TOOL_SERVERS` | `true`                          | Extension switches. Disable unused execution surfaces to reduce risk. Changes require a restart.                                            |
| `RETRIEVAL_TOP_K`, `RERANKING_TOP_K`                                        | `10`, `10`                      | Number of retrieved or reranked chunks. Tune for context budget and latency.                                                                |
| `FULL_TEXT_THRESHOLD`, `FULL_TEXT_THRESHOLD_TYPE`                           | `50000`, characters             | Small uploaded files are passed in full up to this threshold; larger ones use retrieval.                                                    |
| `CHUNK_SIZE`, `CHUNK_OVERLAP`                                               | `1024`, `100`                   | Retrieval chunking. Re-index existing documents after changing chunking.                                                                    |
| `ENABLE_KNOWLEDGE_FILE_RETENTION`                                           | `false`                         | By default, removing a file from a knowledge base can remove backing blobs and vectors. Set `true` only when retention is intentional.      |
| `ENABLE_CSV_SUMMARY`                                                        | `false`                         | Adds compact column/row statistics to parsed CSV retrieval context.                                                                         |
| `SCARF_NO_ANALYTICS`, `DO_NOT_TRACK`, `ANONYMIZED_TELEMETRY`                | `true`, `true`, `false`         | Deployment telemetry preferences. Review upstream behavior before changing them.                                                            |

Additional upstream settings (database backends, vector stores, OAuth, tool servers, web search, image/audio providers, and more) are wired through `backend/open_webui/env.py` and persistent configuration. Review `.env.example` and the upstream documentation before adding them.

## Connecting models

1. Start a reachable model endpoint, such as Ollama on `http://localhost:11434` or an OpenAI-compatible server.
2. Make sure the model is available at that endpoint (for example, pull a model into Ollama, or choose an existing model on your provider).
3. Set the connection URL in `.env` or through the administrator connections UI.
4. Reload the workspace and select a model from the composer.

Useful rules:

- Keep provider API keys in `.env`, environment variables, or the app's admin configuration — never in tracked files or browser code.
- The first RAG operation may download embedding or reranking models. For air-gapped or metered environments, pre-populate caches and plan storage before first run.
- Changing the embedding model invalidates existing vectors for RAG chats; re-index affected knowledge bases.
- Do not paste sensitive production prompts into an unapproved provider. The model endpoint you connect is part of your data boundary.

## Knowledge and RAG

- Uploaded files, extracted text, embeddings, and retrieval indexes live under `DATA_DIR`. Treat that directory as sensitive application data.
- Files up to `FULL_TEXT_THRESHOLD` characters are included in full by default; larger files use retrieval. Set the threshold to `0` to always use retrieval.
- Tune `CHUNK_SIZE`, `CHUNK_OVERLAP`, retrieval depth, relevance thresholds, and metadata exposure for your documents. Re-index after changing chunking or embeddings.
- `ENABLE_KNOWLEDGE_FILE_RETENTION=false` is the privacy-friendly default for removed knowledge files, but confirm your deletion expectations before relying on it.
- CSV summaries are off by default. Enable them only when the extra row/column statistics are appropriate for the data and audience.

## Security and deployment basics

- **Generate one strong secret per deployment.** Set `WEBUI_SECRET_KEY` to a long random value. If a startup script creates a local key file, ensure it is excluded from Git and readable only by the service account.
- **Keep local demo off outside single-machine development.** Never publish port 3000 or 8080 directly to the internet with `AEGIS_LOCAL_DEMO=true`.
- **Put a trusted TLS reverse proxy in front of production deployments.** Forward to the backend over a private network, set `FORWARDED_ALLOW_IPS` to the proxy address(es), set `CORS_ALLOW_ORIGIN` to exact origins, and use a production-style `ENV` value.
- **Review extension surfaces.** Tools, functions, tool servers, MCP endpoints, and code execution can run actions with the backend's network and filesystem reach. Disable unused features and isolate the service account.
- **Back up and protect `DATA_DIR`.** It contains the database, uploads, and vector data. Test restores before upgrades. Never commit it.
- **Use least privilege.** Give administrator access sparingly, enable MFA where appropriate, and review SSO/trusted-header settings carefully. Trusted-header authentication is only safe behind a proxy that strips client-supplied copies of those headers.
- **Do not deploy example credentials.** Empty keys in `.env.example` are placeholders, not defaults to reuse.

## Development workflow

Run both services while developing:

```text
Terminal 1 (backend):  cd backend && uvicorn open_webui.main:app --host 127.0.0.1 --port 8080
Terminal 2 (frontend): npm run dev -- --port 3000
```

| Goal                                     | Command                                              |
| ---------------------------------------- | ---------------------------------------------------- |
| Build production assets                  | `npm run build`                                      |
| Type-check and compile Svelte/TypeScript | `npm run check`                                      |
| Run frontend unit tests once             | `npm run test:frontend`                              |
| Validate i18n catalogue                  | `node scripts/i18n/check.mjs`                        |
| Auto-fix i18n catalogue                  | `npm run i18n:check`                                 |
| Check formatting on touched files        | `npx prettier --check <file> [...]`                  |
| Format touched files                     | `npx prettier --write <file> [...]`                  |
| Backend syntax check                     | `python -m compileall -q open_webui` from `backend/` |

Prefer formatting only the files you changed; `npm run format` rewrites content across the repository. The frontend unit-test script deliberately excludes `tests/browser/**` because those specs belong to Playwright. Backend `pytest-asyncio` and `ruff` are declared in the `dev` dependency group in `pyproject.toml` and are not installed by `backend/requirements.txt` alone.

### Where to make common changes

| Change                                        | Start here                                                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Branding assets and icons                     | `static/static/` and `backend/open_webui/static/`                                                                                           |
| Manifest, splash, changelog, release branding | `src/app.html`, `backend/open_webui/main.py`, static assets, changelog generation                                                           |
| Visible strings and localisations             | `src/lib/i18n/locales/`, `src/lib/constants.ts`; preserve the Open WebUI licence notice string                                              |
| Local demo behaviour                          | `backend/open_webui/utils/local_demo.py`, `backend/open_webui/routers/auths.py`, `src/lib/apis/auths/index.ts`, `src/routes/+layout.svelte` |
| Backend flags and defaults                    | `backend/open_webui/env.py`, `backend/open_webui/config.py`, `.env.example`                                                                 |
| Browser regression tests                      | `tests/browser/` and `playwright.config.ts`                                                                                                 |

## Testing and QA

### Automated checks

```bash
# Backend syntax (from backend/)
python -m compileall -q open_webui

# Frontend unit tests; must exit rather than enter watch mode
npm run test:frontend

# i18n consistency
node scripts/i18n/check.mjs

# Browser tests require BOTH services running and local demo enabled
npx playwright install chromium
npx playwright test
```

The Playwright configuration uses Chromium in headless mode and discovers `tests/browser/*.spec.ts`. The specs assume:

- frontend at `http://localhost:3000`;
- backend at `http://localhost:8080`;
- working local demo configuration for the local-demo and branded-app scenarios;
- Playwright does **not** start the servers automatically.

Use a disposable local database for test runs. Test reports and screenshots in `test-results/`, `playwright-report/`, and `blob-report/` are ignored and must not be committed.

### Manual and API smoke checks

| Endpoint                     | Healthy signal                               |
| ---------------------------- | -------------------------------------------- |
| `GET /health`                | `200` with `{"status":true}`                 |
| `GET /ready`                 | `200` when application startup completes     |
| `GET /health/db`             | `200` with database status                   |
| `GET /api/config`            | `200`; `name` is `AEGIS`; version is present |
| `GET /api/changelog`         | `200` with AEGIS content                     |
| `GET /manifest.json`         | `200`; name and short name are `AEGIS`       |
| `GET /docs`, `/openapi.json` | Available only in `ENV=dev`                  |

### Interpret static checks carefully

`npm run check` runs `svelte-kit sync` and `svelte-check` across the full repository. The upstream codebase contains existing TypeScript/Svelte diagnostics; treat this command as a broad debt report, not a zero-error gate. Focused Prettier, i18n, syntax, test, API, and browser checks cover the AEGIS changes, and the final handover records the exact current diagnostic baseline.

## Troubleshooting

| Symptom                                              | What to check                                                                                                                                                                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Backend stops with `WEBUI_SECRET_KEY is not set`     | Set a unique value in `.env` or the process environment, then restart. Do not disable auth just to bypass this check.                                                                                                                            |
| Frontend loads but `/api` requests fail              | Confirm the backend is listening on port `8080` and `/health` returns success. Check `WEBUI_BACKEND_URL` if it runs elsewhere.                                                                                                                   |
| Local demo returns `404` or the login screen appears | Confirm `AEGIS_LOCAL_DEMO=true`, `WEBUI_AUTH=true`, no `WEBUI_AUTH_TRUSTED_EMAIL_HEADER`, and access via `http://localhost:3000` or `http://127.0.0.1:3000` without a remote tunnel or reverse proxy. Restart the backend after changing `.env`. |
| First startup appears stalled                        | Allow time for dependency initialisation, migrations, and possible embedding-model downloads. Check backend logs and port `8080`.                                                                                                                |
| Playwright cannot connect or skips login behaviour   | Start both services on ports `3000` and `8080`, enable local demo, and run `npx playwright install chromium`.                                                                                                                                    |
| `npm run test:frontend` hangs in watch mode          | Confirm the script uses `vitest run` and excludes `tests/browser/**`.                                                                                                                                                                            |
| Port already in use                                  | Stop your previous dev process or confirm which local process owns `3000`/`8080`. Playwright requires those exact ports.                                                                                                                         |
| Frontend proxy acts stale after backend changes      | Restart the Vite dev server; initial dependency optimisation can take tens of seconds.                                                                                                                                                           |
| Browser tests fail after a failed test run           | Remove ignored `test-results/` and rerun against a fresh disposable database. Do not stage report files.                                                                                                                                         |
| Build runs out of memory                             | The build script reserves a 12 GB heap; close other heavy processes or build on a machine with sufficient memory.                                                                                                                                |
| `npm run check` reports many errors                  | Expect an existing repository-wide diagnostic baseline. Do not confuse those with a runtime failure; inspect the specific files you changed.                                                                                                     |

## Known limitations

- **Derivative, not a clean-room rewrite.** AEGIS inherits upstream Open WebUI architecture, dependencies, and defects. Upstream changes should be reviewed rather than merged blindly.
- **Runtime and platform scope.** Local handover validation was performed on Windows with Python 3.12.10, Node 24.19.0, and npm 11.17.0. Node 24 is outside the declared engine range (`>=18.13.0 <=22.x.x`); use Node 20/22 LTS as the supported baseline. macOS/Linux, Docker images, PostgreSQL, Redis, CUDA, and non-Chromium browsers were not independently revalidated for this handover.
- **External services are not bundled.** This repository does not include model weights, an Ollama server, a managed vector database, or production TLS. Chat requires a reachable model; RAG may require model downloads and external storage services for advanced configurations.
- **Test coverage is targeted.** The browser suite covers local demo entry, logout fallback, visible branding and metadata, basic navigation/chat input, static assets, and smoke paths. It is not a complete functional, accessibility, penetration, or performance test suite.
- **Static-analysis debt remains upstream-wide.** `npm run check` is expected to report existing diagnostics; do not claim a clean repository-wide check without reviewing the current output.
- **Legacy locale READMEs and upstream references may describe Open WebUI.** Keep English `README.md` as the AEGIS source of truth unless a translation is explicitly re-verified.
- **Local demo is intentionally narrow.** It is loopback-only, creates a persistent local admin record, and must never be treated as a production authentication mechanism. The default template ships it disabled.
- **Branding changes do not erase the upstream licence.** Review the licence terms before any deployment or redistribution, especially the branding and user-count conditions.

## Security and responsible use

- **Self-hosting is not automatically secure.** AEGIS provides application-level controls; your host hardening, network segmentation, TLS, backups, proxy configuration, secrets management, patching, and monitoring remain your responsibility.
- **You choose the data boundary.** Prompts, uploads, embeddings, and tool calls may be sent to configured model providers or tool servers. Review those providers' retention and processing terms before connecting them to sensitive data.
- **Models can be wrong or unsafe.** Treat generated content as untrusted output. Validate code, commands, medical/legal/financial claims, and tool actions before acting on them.
- **Do not use local demo as a security control.** Disable it unless you are on a single trusted machine, and never expose the services through tunnels or port forwarding with local demo enabled.
- **No warranty or certification.** AEGIS is provided under the upstream licence's "as is" terms. This README is engineering documentation, not legal advice or a security audit report.

## License and upstream attribution

AEGIS is built on [Open WebUI](https://github.com/open-webui/open-webui), created by [Timothy Jaeryang Baek](https://github.com/tjbck), and is distributed under the **Open WebUI License**. AEGIS is an independent derivative and is not presented as an official Open WebUI product; no endorsement by Open WebUI Inc. should be implied.

The following files are part of the legal and attribution record and must be preserved when redistributing:

- [`LICENSE`](./LICENSE) — current Open WebUI License terms, including branding obligations and the conditions under which branding may or may not be modified.
- [`LICENSE_HISTORY`](./LICENSE_HISTORY) — prior licence history for earlier contributions.
- [`LICENSE_NOTICE`](./LICENSE_NOTICE) — required notice information.
- [`CONTRIBUTOR_LICENSE_AGREEMENT`](./CONTRIBUTOR_LICENSE_AGREEMENT) — contribution terms.

The licence includes limits and conditions on replacing or obscuring Open WebUI branding. Before distributing AEGIS or deploying it beyond the licence's permitted thresholds (for example, the end-user count and permission conditions in clause 4), review `LICENSE` with appropriate legal advice and obtain any required permission or enterprise licence. Preserve the upstream notice string in localised interfaces; the browser suite checks that this attribution remains present.

Third-party components remain under their own licences. The frontend build emits a third-party licence bundle, and dependency licence metadata is available in the repository.

## Project status

- **Version:** AEGIS `0.14.3`, aligned to the upstream Open WebUI base version.
- **Maturity:** self-hosted application under active upstream development, with AEGIS branding and handover maintenance. Not a managed service.
- **Handover verification snapshot:** local API smoke checks, Python syntax compilation, frontend unit tests, the browser suite, and a production frontend build were run in the handover environment. Because the upstream repository carries broad static-analysis debt and only targeted functional coverage, read the limitations above before treating the project as production-ready for your threat model.
- **Canonical guide:** this English `README.md`. Older translated README files and upstream ecosystem links are retained for provenance.

## Contributing and handover

When picking up development:

1. **Read the licence first.** Preserve `LICENSE`, `LICENSE_HISTORY`, `LICENSE_NOTICE`, `CONTRIBUTOR_LICENSE_AGREEMENT`, and localized licence notices.
2. **Start from a disposable environment.** Copy `.env.example` to `.env`, set a unique `WEBUI_SECRET_KEY`, and enable `AEGIS_LOCAL_DEMO` only for loopback development.
3. **Keep generated and sensitive files out of Git.** Never commit `.env`, `.webui_secret_key`, `backend/open_webui/data/`, SQLite/PostgreSQL dumps, `build/`, `.svelte-kit/`, `node_modules/`, logs, uploads, or Playwright artifacts.
4. **Make focused changes.** Preserve the current UI layout, navigation, and design unless a task explicitly asks for redesign. Keep the branding centralised and retain upstream attribution.
5. **Verify before committing.** Run `python -m compileall -q open_webui` from `backend/`, `npm run test:frontend`, `node scripts/i18n/check.mjs`, Prettier on touched files, the browser suite with both services running, and an API smoke pass.
6. **Handle schema and data changes carefully.** Back up `DATA_DIR` before upgrades; migrations run at startup when enabled.
7. **Review a fresh clone before handover.** Follow [Quick start](#quick-start) in a new directory using the same commands a new developer would use, then report any steps that require network access, external services, or manual setup.

Handover checklist:

- [ ] `.env` created locally, secret generated, never staged
- [ ] local demo enabled only on loopback and disabled for normal use
- [ ] Python and Node versions match the supported ranges
- [ ] both services start and `/health` returns `{ "status": true }`
- [ ] tests and build pass on the current branch
- [ ] `DATA_DIR` and backups are outside version control
- [ ] licence files and localized notices remain intact
- [ ] README and handover notes match observed behaviour

For upstream architecture and configuration reference beyond this handover guide, see the [Open WebUI project](https://github.com/open-webui/open-webui) and its [documentation](https://docs.openwebui.com/). Upstream documentation may describe Open WebUI defaults rather than AEGIS-specific branding or local demo behavior.
