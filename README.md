<div align="center">

# ControlAlt

### Take control. Go open.

**A living directory of open-source software — searchable, categorised, and powered by live GitHub data.**

<br />

[![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org) [![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev) [![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com) [![Supabase](https://img.shields.io/badge/Supabase-Postgres-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com) [![GitHub Actions](https://img.shields.io/badge/Discovery-weekly-2088FF?style=flat-square&logo=githubactions&logoColor=white)](.github/workflows/discover-repositories.yml)

<br />

[Why ControlAlt](#why-controlalt) · [Screenshots](#-screenshots) · [Quick start](#-quick-start) · [Discovery pipeline](#-discovery-pipeline) · [Project structure](#-project-structure)

</div>

---

## Why ControlAlt?

Finding good open-source software usually means stitching together stale blog posts, endless `awesome-*` lists, and GitHub searches with no context. **ControlAlt** puts the good stuff in one place and keeps it honest.

Every entry is a real GitHub repository. Stars, language, licence, topics, and last-push dates are pulled from the GitHub API — not typed in by hand — so the directory stays current without a full-time editor.

<br />

| | |
| :-- | :-- |
| **🔎 Built to decide, not just browse**<br/>Search, filter by category, language, popularity, and self-hosting readiness. Tabs for **Trending**, **Docker / Self-host**, and **Recently added** get you to a shortlist fast. | **🧠 Categories with intent**<br/>Nine focused categories — from **Developer Tools** to **AI & ML** to **Video** — each with a clear description and its own landing view. |
| **✅ Verified submissions**<br/>The submit form checks the repository against the GitHub API before writing anything. Bad URLs, private repos, and duplicates are rejected at the door. | **🔄 Hands-off freshness**<br/>A weekly GitHub Action discovers new public repositories with **1,000+ stars**, deduplicates against the database, and files each one under a rotating category. |
| **🌗 Dark and light, properly**<br/>A considered palette, a real type scale, and a theme toggle that doesn't flash on load. | **🔒 Server-only secrets**<br/>The web app only ever sees the Supabase anon key. Writes go through a server action using a secret key that never reaches the browser. |

---

## 📸 Screenshots

| Landing | Directory |
| :---: | :---: |
| [![ControlAlt landing page](docs/landing.png)](docs/landing.png) | [![ControlAlt directory](docs/directory.png)](docs/directory.png) |
| <sub><b>The pitch, the live repo count, and a way in.</b></sub> | <sub><b>Filters, facets, and tool cards.</b></sub> |

<p align="center">
  <a href="docs/submit.png"><img src="docs/submit.png" alt="Submit a tool form" width="100%" /></a>
  <br />
  <sub><b>Submit</b> — GitHub-verified, category-aware, and duplicate-safe.</sub>
</p>

---

## 🗂 Categories

| Category | What belongs there |
| --- | --- |
| **Productivity** | Notes, tasks, calendars, and tools that get out of your way |
| **Developer Tools** | Editors, terminals, CLIs, and utilities built for makers |
| **Security & Privacy** | Encryption, authentication, and tools for taking back control |
| **Design** | Interface, graphics, and creative software without the lock-in |
| **DevOps** | Deploy, observe, and run your own infrastructure with confidence |
| **AI & ML** | Models, agents, inference stacks, and the tooling around them |
| **Music** | Players, production tools, and audio software |
| **Editing** | Photo, audio, and video editors for cutting, cropping, and finishing |
| **Video** | Players, streaming servers, and video tools for publishing |

> Discovery rotates its starting category each ISO week, so no category quietly starves.

---

## 🧱 Tech stack

| Layer | Choice |
| --- | --- |
| Framework | **Next.js 15** (App Router, server actions) |
| UI | **React 19**, **Tailwind CSS 3**, **lucide-react** |
| Language | **TypeScript 5.8** (strict) |
| Data | **Supabase** (PostgreSQL + Row Level Security) |
| Ingestion | **Python 3.12** + `requests` + `supabase-py` |
| Automation | **GitHub Actions** (weekly cron) |
| Hosting | **Netlify** (Next.js runtime) |

---

## ⚡ Quick start

**Prerequisites:** Node.js 20+, Python 3.12+, and a Supabase project.

```bash
# 1. Clone
git clone https://github.com/Shyamkumar20/Control-Alt.git
cd Control-Alt

# 2. Frontend
npm install
npm run dev          # http://localhost:3000
```

Create a `.env.local` with the two public values:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

The directory will render as soon as the `software` table has rows.

### Optional: run the ingestion tools locally

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate      # macOS / Linux
pip install -r requirements.txt
```

Then add the server-side values to `.env`:

```bash
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=your-service-role-key   # server-only, never client-side
GITHUB_TOKEN=ghp_...                        # optional, raises API limits
```

---

## 🔑 Environment variables

| Variable | Scope | Required | Purpose |
| --- | --- | :---: | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client + server | ✅ | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client + server | ✅ | Public read key |
| `SUPABASE_URL` | Server / scripts | ✅ | Used by ingestion |
| `SUPABASE_SECRET_KEY` | **Server only** | ✅ | Service-role key for writes |
| `GITHUB_TOKEN` | Server / scripts | ➖ | Higher GitHub API rate limits |

> ⚠️ Never prefix `SUPABASE_SECRET_KEY` with `NEXT_PUBLIC_`. The app's server-only admin client (`lib/supabase-admin.ts`) is the only place it is read.

---

## 🤖 Discovery pipeline

The discovery bot runs **every Monday at 06:17 UTC** and is also available via manual dispatch.

```mermaid
flowchart LR
    A["GitHub Actions<br/>Mon 06:17 UTC"] --> B["Rotate category<br/>by ISO week"]
    B --> C["Search GitHub<br/>is:public stars:>=1000<br/>fork:false archived:false"]
    C --> D["Dedupe by repo ID<br/>and full name"]
    D --> E["Pick 1 per category<br/>+ fill to 10"]
    E --> F[("Supabase<br/>software table")]
    F --> G["ControlAlt<br/>directory & tool pages"]
```

**Rules for every run**

- Up to **10** repositories total
- **1,000+ stars**, public, not a fork, not archived
- **One repository per category** on the first pass
- Remaining slots fill from the week's rotated category
- Exhausted categories are skipped and back-filled from others
- The chosen category is persisted on the row (`software.category`)

Run it yourself:

```bash
# Preview without writing
python -m scripts.discover_repositories --limit 10 --per-category 1 --min-stars 1000 --dry-run

# Write to Supabase
python -m scripts.discover_repositories --limit 10 --per-category 1 --min-stars 1000
```

| Flag | Default | Meaning |
| --- | --- | --- |
| `--limit` | `10` | Max repositories per run (`1–100`) |
| `--per-category` | `1` | Repositories per category on the first pass |
| `--min-stars` | `1000` | Minimum GitHub stars |
| `--dry-run` | off | Search and report only |

---

## 🛠 Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Next.js dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint via `next lint` |
| `python -m scripts.discover_repositories` | Discover and ingest repositories |
| `python -m unittest tests.test_discover_repositories` | Run the discovery test suite |

---

## 🧭 Project structure

```text
ControlAlt/
├─ app/                    # Next.js App Router
│  ├─ page.tsx             # Landing
│  ├─ directory/           # Browse + filter
│  ├─ categories/          # Category index
│  ├─ tool/[...slug]/      # Tool detail pages
│  └─ submit/              # Form + server action
├─ components/             # UI (topbar, sidebar, cards, form…)
├─ lib/                    # Data access, filters, categories, helpers
├─ scripts/
│  └─ discover_repositories.py
├─ tests/
├─ types/
│  └─ database.ts          # Supabase table types
├─ docs/                   # README screenshots
├─ scraper.py              # First-pass GitHub scraper
├─ upload_to_supabase.py   # Batched upsert helper
└─ .github/workflows/      # Weekly discovery automation
```

---

## 🤝 Contributing

Found a great project that isn't listed? Use the in-app **Submit tool** form — it verifies the repo, reads its metadata, and files it under the category you choose.

For code contributions:

1. Fork the repo and create a branch: `git checkout -b feat/my-change`
2. Keep changes consistent with the existing structure and style
3. Run `npm run lint`, `npm run build`, and the Python tests
4. Open a pull request with a clear description of the change

---

<div align="center">
<sub>Built with Next.js, Supabase, and a healthy distrust of closed software.</sub>
<br /><br />
<sub><b>Take control. Go open.</b></sub>
</div>
