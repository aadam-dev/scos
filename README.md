# SCOS

SCOS, the Student Committee Operating System, is where IOU Student Committees keep their work: service hours with evidence, meetings and minutes, events, visits, funding, messages and Awareness Month reports. SC Officers see every committee in one place.

SCOS is an independent project by [Aadam](https://aadambuilds.dev). It began with IOU's Student Committee in Accra, Ghana, and is built for Student Committees everywhere. IOU does not run it, and IOU alone approves service hours.

- Live site: https://scos.aadambuilds.dev
- Try it without an account: https://scos.aadambuilds.dev/demo

## Stack

Next.js 16 (App Router), React 19, Supabase (sign-in, Postgres, file storage), Tailwind CSS 4, MapLibre with self-hosted map tiles, Vitest and Playwright.

> Next.js 16 differs from earlier versions. The guides for the installed version are in `node_modules/next/dist/docs/`.

## Run it

You need Node.js 20 or later and Docker.

```bash
npm install
cp .env.example .env.local
npx supabase start
npm run dev
```

`npx supabase start` prints the local address and keys for `.env.local`, and applies every migration. Then open http://localhost:3000.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` and `npm run typecheck` | Code checks |
| `npm run test` | Unit tests, including access rules and the map |
| `npm run test:e2e` | Browser tests. The signed-in ones run only against a local database |
| `npm run map:fetch` | Rebuild the map tiles |

## Where things are

```
src/app/(marketing)/   Public pages, including /demo and /install
src/app/(app)/         Signed-in pages
src/app/api/           Downloads, calendar links and scheduled jobs
src/actions/           Everything a form or button can change
src/components/        Interface, grouped by area
src/content/           Demo exercises, academy lessons and video captions
src/lib/               Rules and data, with their unit tests beside them
supabase/migrations/   Database, applied in order
supabase/tests/        Database access checks
e2e/                   Browser tests, and a load test in e2e/load
scripts/               Demo data, video recording, loading lists, map tiles
public/                Icons, videos, map files and the offline worker
```

## Security

- The database decides who can read or change each record. The screens only reflect it.
- Secrets live in `.env.local` and in Vercel, never in this repository. `.env.example` lists the names.
- Only names starting with `NEXT_PUBLIC_` reach the browser.
- Real names and email addresses never go in this repository, the demo data or the videos.

## Deploying

Pushing to GitHub does not deploy. Back up the database, apply new migrations, then run `vercel deploy --prod`.

All rights reserved.
