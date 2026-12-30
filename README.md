# DocLLM

Ask a document a question and see the exact lines the answer came from. Each answer links to its sources, and following a link opens the page with those lines highlighted.

- **Read anything:** PDFs, scanned PDFs, Word files, text, Markdown and web pages
- **Ask several together:** choose up to 10 documents and compare them in one chat
- **Select to ask:** select text to explain, simplify, translate or ask about it
- **Study:** flashcards and quizzes, on everything or one topic
- **Listen:** answers in a natural voice, or a short two-person podcast with a linked transcript

## Run it

You need Node.js 22.13 or newer and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
npm install
cp .env.example .env.local   # then paste your key into GEMINI_API_KEY
npm run dev
```

Open http://localhost:3000 and add a document, or try the sample handbook.

### Without a key

`npm run fake-ai` starts a local stand-in for Gemini. It only quotes matching sentences and plays a tone for speech, but every part of the app works against it. Put this in `.env.local`:

```
GEMINI_API_KEY=fake
GEMINI_BASE_URL=http://127.0.0.1:8791
```

## Sign-in and usage limits

Reading documents needs no account. Anything that calls Gemini, and adding web pages, needs a Google sign-in and counts towards daily limits, per person and for everyone together.

Without the two Supabase settings, `npm run dev` runs with no sign-in or limits, and a production build refuses to call Gemini.

To turn it on:

1. In a Supabase project, run `supabase/migrations/20261230120000_usage_limits.sql` in the SQL editor.
2. In Google Cloud, create an OAuth client of type "Web application". Add `https://<project-ref>.supabase.co/auth/v1/callback` as an authorized redirect URI.
3. In Supabase, under Authentication, turn on the Google provider with that client's ID and secret. The limits only accept Google accounts, so a project that also allows email sign-ups can be shared.
4. Under URL Configuration, add `http://localhost:3000/auth/callback**` to the redirect URLs, and the same for your live address.
5. Put the project URL and publishable key in `.env.local` (see `.env.example`) and restart.

To change a limit, edit `docllm_private.limits` in Supabase. It applies straight away.

## How it works

1. The browser reads the file and splits it into numbered, sentence-sized passages, keeping each one's position. Scanned pages go through tesseract.js, also in the browser.
2. Up to 120,000 characters are sent to Gemini whole. Longer material is indexed with `gemini-embedding-2` on the first question, and only the most relevant passages are sent.
3. Gemini cites passages by number. The app turns those numbers into page links and highlights.

If a Gemini model is busy or silent, the app moves on to the next of three models.

Documents, chats and indexes are stored in the browser's IndexedDB. Text from the document goes to Gemini when you ask a question. On Gemini's free tier, Google may use that text to improve its products, so don't use confidential documents with a free key.

## Limits

- Scans are read in English only, a few seconds per page. The language file is downloaded once from a CDN.
- Web pages that need a login or build their text with scripts can't be read.
- Gemini's free tier has request limits. Podcasts and spoken answers use them up fastest.
- Files can be up to 50 MB.
- Requests that fail because Gemini is busy still count towards the daily limits.

## Code

| Path | What it does |
|---|---|
| `lib/ingest.ts`, `lib/pdf.ts`, `lib/ocr.ts`, `lib/passages.ts` | Read files into positioned passages |
| `lib/fetch-page.ts` | Fetch web pages, refusing private network addresses |
| `lib/search.ts` | Index long documents and pick passages |
| `lib/store.ts` | Browser storage |
| `app/api/` | Gemini calls, so the key stays on the server |
| `lib/quota.ts`, `lib/supabase/`, `proxy.ts` | Sign-in and usage limits |
| `components/` | Interface |
| `legacy/` | The original Streamlit and Ollama version |
