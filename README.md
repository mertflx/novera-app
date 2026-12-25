<p align="right"><b>English</b> · <a href="README.tr.md">Türkçe</a></p>

<p align="center">
  <img src="public/icons/icon-192.png" alt="Novera logo" width="88">
</p>

<h1 align="center">Novera</h1>

<p align="center">A personal assistant that brings your classes, tasks, notes and daily summary together on one screen.</p>

<p align="center">Next.js 16 · React 19 · Tailwind CSS 4 · Supabase</p>

<p align="center">
  <img src="docs/screenshots/genel-bakis.webp" alt="Novera overview screen" width="100%">
</p>

<p align="center"><em>Every record in the screenshots is made-up sample data. The interface is in Turkish.</em></p>

## What does it do?

| Section | Content |
|---|---|
| Overview | Next class, today's tasks, upcoming items, weather and portfolio summary |
| Tasks & Notes | Filter by project, priority, due date, repeat and reminders |
| Agenda | Classes, events and tasks on one timeline |
| Classes | Weekly schedules and a final grade calculator |
| Exam Calendar | Midterm, final, resit and quiz dates |
| Birthdays | Upcoming days and time left |
| Portfolio | Daily status of stocks |
| My Projects | Project links in one place, with each site's icon |
| Subscriptions | Renewal dates and the total in TL, with each service's logo |
| Gift Ideas | Ideas and links behind a PIN, with the current price when it can be read |

Records sync between devices with Supabase Realtime. The app can be installed on a phone's home screen, and it has light, dark and system themes.

## Screens

| ![Tasks & Notes](docs/screenshots/gorevler.webp) | ![Agenda](docs/screenshots/ajanda.webp) |
| :---: | :---: |
| **Tasks & Notes** | **Agenda** |

| ![Weekly class schedule](docs/screenshots/dersler.webp) |
| :---: |
| **Weekly class schedule** |

<p align="center">
  <img src="docs/screenshots/mobil.webp" alt="Novera on a phone" width="300">
</p>

## Run locally

```bash
npm install
cp .env.example .env.local   # add your own Supabase values
npm run dev
```

The app opens at `http://localhost:3000`. Before applying the files under `supabase/migrations/` to your own project in version order, replace the two `PROJE_REF` values in `0002_cron.sql` with your own Supabase project ID. The first account you create becomes the owner; the database accepts no further sign-ups.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` · `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase connection (values visible to the browser) |
| `NEXT_PUBLIC_SCHOOL_NAME` · `NEXT_PUBLIC_SCHOOL_LATITUDE` · `NEXT_PUBLIC_SCHOOL_LONGITUDE` | Optional: turns on the bus directions button on class days |
| `GROQ_API_KEY` | Server only |
| `OAUTH_SECRET` | Server only, 32+ random characters: lets ChatGPT and Claude connect to `/api/mcp` with OAuth |
| `APP_ORIGIN` | Optional: public address when the site sits behind another proxy |
| `GEMINI_API_KEY` · `GEMINI_MODEL` | Optional smart entry, server only |

## Project structure

```text
src/app/(app)/        Screens that need a session
src/app/api/          Smart entry, import, calendar and MCP endpoints
src/components/       Shared interface
src/lib/              Data layer, dates, weather and grade calculations
supabase/             Migrations and notification function
```

Access control is enforced in the database with row level security (RLS).
