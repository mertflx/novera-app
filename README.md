<p align="center">
  <img src="docs/images/hero.webp" alt="Novera: your whole day, on one screen. The overview on a computer and on a phone." width="100%">
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#connections">Connections</a> ·
  <a href="#run-it-yourself">Run it yourself</a> ·
  <a href="#project-structure">Project structure</a>
</p>

Novera is a personal assistant for one person. It opens on today: the next class, what is due, what is coming up and the weather. Type or say what you need to do, and it files the entry for you.

## Features

<p align="center">
  <img src="docs/images/tasks.webp" alt="Tasks &amp; Notes: filter by project and see what is due next" width="49%">
  <img src="docs/images/agenda.webp" alt="Agenda: classes, events and tasks on one timeline" width="49%">
</p>
<p align="center">
  <img src="docs/images/classes.webp" alt="Classes: the whole week at a glance" width="49%">
  <img src="docs/images/subscriptions.webp" alt="Subscriptions: what renews next and the monthly total" width="49%">
</p>

| | |
|---|---|
| **Overview** | Next class, today's tasks, upcoming items, weather and a portfolio summary |
| **Tasks & Notes** | Projects, priorities, due dates, repeats and reminders |
| **Agenda** | Classes, events and tasks on one timeline |
| **Classes** | Weekly schedules and a final grade calculator |
| **Exam Calendar** | Midterm, final, resit and quiz dates |
| **Birthdays** | Upcoming birthdays and the days left |
| **Portfolio** | Daily and weekly change of your stocks |
| **Subscriptions** | Renewal dates and the total cost in Turkish lira |
| **My Projects** | Your project links in one place, each with its site icon |
| **Gift Ideas** | Ideas and links behind a PIN, with the current price when it can be read |

<p align="center">
  <img src="docs/images/phones.webp" alt="Novera on three phones: overview, agenda and subscriptions" width="100%">
</p>

Novera installs to the home screen, sends push notifications and comes in light and dark themes. Records sync between devices with Supabase Realtime.

> [!NOTE]
> The app's interface is currently in Turkish. The screens above are translated into English for this page, and every record in them is made-up sample data.

## Connections

- **ChatGPT and Claude** read and add records through the MCP endpoint at `/api/mcp`, with OAuth.
- **Calendar apps** subscribe to a private `.ics` link.
- **iPhone** gets home and lock screen widgets through [Scriptable](https://scriptable.app), and voice capture through Shortcuts.

## Run it yourself

You need Node.js and a [Supabase](https://supabase.com) project.

```bash
git clone https://github.com/mertflx/novera-app.git
cd novera-app
npm install
cp .env.example .env.local
```

1. Fill in your Supabase values in `.env.local`.
2. In `supabase/migrations/0002_cron.sql`, replace both `PROJE_REF` values with your Supabase project ID.
3. Apply the files in `supabase/migrations/` in version order.
4. Run `npm run dev` and open `http://localhost:3000`.

The first account you create becomes the owner. The database accepts no further sign-ups.

<details>
<summary><b>Environment variables</b></summary>

<br>

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project address, visible to the browser |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable key, visible to the browser |
| `GROQ_API_KEY` | For AI features | Server only |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | No | Smart entry for complex sentences, server only |
| `OAUTH_SECRET` | No | Lets ChatGPT and Claude connect. Server only, at least 32 random characters |
| `APP_ORIGIN` | No | Public address when the site sits behind another proxy |
| `NEXT_PUBLIC_SCHOOL_NAME`, `NEXT_PUBLIC_SCHOOL_LATITUDE`, `NEXT_PUBLIC_SCHOOL_LONGITUDE` | No | Turns on the bus directions button on class days |

</details>

## Project structure

```text
src/app/(app)/     Screens that need a session
src/app/api/       Smart entry, import, calendar and MCP endpoints
src/components/    Shared interface
src/lib/           Data layer, dates, weather and grade calculations
supabase/          Migrations and the notification function
```

Built with Next.js 16, React 19, Tailwind CSS 4 and Supabase. Access control lives in the database, with row level security on the data.

## License

[MIT](LICENSE)
