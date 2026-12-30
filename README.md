# DocLLM

Ask a document a question and see the exact lines the answer came from. Each answer links to its sources, and following a link opens the page with those lines highlighted.

**Live: [docllm-three.vercel.app](https://docllm-three.vercel.app)**. Reading documents needs no account. The AI features need a Google sign-in and have daily limits.

![DocLLM walkthrough: opening a document, asking a question, following the answer to its highlighted source, seeing the retrieved chunks, and taking a quiz](docs/walkthrough.gif)

*A 15-second tour using the sample handbook. The replies are real Gemini output, replayed with the waiting time cut.*

- **Read anything:** PDFs, scanned PDFs, Word files, text, Markdown and web pages
- **Ask several together:** choose up to 10 documents and compare them in one chat
- **Select to ask:** select text to explain, simplify, translate or ask about it
- **See how it was found:** the chunks retrieved for each answer, with similarity scores
- **Study:** flashcards and quizzes, on everything or one topic
- **Listen:** answers in a natural voice, or a short two-person podcast with a linked transcript

## Run it

You need Node.js 22.13 or newer and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
npm install
cp .env.example .env.local   # then paste your key into GEMINI_API_KEY
npm run dev
```

Open http://localhost:3020 and add a document, or try the sample handbook.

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
4. Under URL Configuration, add `http://localhost:3020/auth/callback**` to the redirect URLs, and the same for your live address.
5. Put the project URL and publishable key in `.env.local` (see `.env.example`) and restart.

To change a limit, edit `docllm_private.limits` in Supabase. It applies straight away.

## How it works

DocLLM uses retrieval-augmented generation (RAG): it finds the relevant parts of a document first, then has the model answer from those parts only.

1. **Read:** the browser extracts the text and splits it into numbered, sentence-sized passages, keeping each one's position. Scanned pages go through tesseract.js, also in the browser.
2. **Chunk:** neighbouring passages are grouped into chunks of about 1,100 characters. Each chunk repeats the last passage of the one before, so ideas aren't cut in half.
3. **Embed:** on the first question, each chunk becomes a 768-number vector with `gemini-embedding-2`. Vectors are kept in the browser and reused.
4. **Retrieve:** the question is embedded too and compared with every chunk by cosine similarity. The 10 closest chunks are kept, plus the document's opening and at least two chunks from each document when asking several. Reference lists are left out unless the question asks about them.
5. **Generate:** Gemini answers from those chunks and cites passages by number. The app turns the numbers into links and highlights.

"How this was found" under an answer lists the retrieved chunks with their similarity scores, and shows which ones the answer cited.

Flashcards, quizzes and podcasts cover a whole document rather than one question, so they read up to 120,000 characters of it directly. A quiz or card set on a topic uses retrieval.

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
| `lib/search.ts` | Chunking, embedding and retrieval |
| `lib/references.ts` | Finds reference lists so search can skip them |
| `lib/store.ts` | Browser storage |
| `app/api/` | Gemini calls, so the key stays on the server |
| `lib/quota.ts`, `lib/supabase/`, `proxy.ts` | Sign-in and usage limits |
| `components/` | Interface |
| `legacy/` | The original Streamlit and Ollama version |
