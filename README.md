# SEOfAI

**Open-source GEO audit**: see your site the way AI assistants see it, and know what to fix to get cited.

You use **your own API keys** (or a free local model): nothing is sent to a SEOfAI server, because there isn't one.

## What the tool does

- **31-point audit**: AI crawler access (robots.txt, llms.txt, content readable without JavaScript), structure, content, trust signals, score out of 100.
- **Your choice of AI brain** to read the site and write the recommendations: LM Studio (local, free), Gemini, OpenAI, OpenRouter, or any OpenAI-compatible API.
- **Realistic questions by region**, editable.
- **Gemini test** (with your key): the Google searches the AI runs to answer, the sources it cites, and whether your site is among them.
- **"Augmented SEO"**: the AI searches your site doesn't cover yet, so you know which queries to work on.
- French and English, dark and light theme.

## Limitations (honest ones)

- API answers are not identical to those of the consumer app: they are trends, not exact measurements.
- Only Gemini is wired up for tests. Other AIs can be added in `server/utils/probes.ts`.
- Personal project, not a commercial service.

## Run locally

You need **Node.js 24** or newer.

```bash
npm install
cp .env.example .env
npm run db:push
npm run dev
```

Open http://localhost:3000, then go to **Settings** to choose the AI brain and paste your Gemini key (free from [Google AI Studio](https://aistudio.google.com/apikey) where it is available in your country). For LM Studio, start its local server (`lms server start`, port 1234).

Keys entered in Settings stay in your local database and are never displayed again.

## Tech

Nuxt 4, Nuxt UI (Tailwind v4), @nuxtjs/i18n, Prisma + SQLite, Zod, Cheerio.

```
app/      pages, components, theme
server/   API, audit, AI brain, Gemini tests
i18n/     French and English texts
prisma/   database schema
```

## License

[GNU AGPL v3](LICENSE). You may use, modify and share this code; if you offer it as an online service, you must publish your modifications under the same license.
