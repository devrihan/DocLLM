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
- There is no login or rate limit yet. Add both before putting this on a public URL, or anyone can spend your API quota.

## Code

| Path | What it does |
|---|---|
| `lib/ingest.ts`, `lib/pdf.ts`, `lib/ocr.ts`, `lib/passages.ts` | Read files into positioned passages |
| `lib/fetch-page.ts` | Fetch web pages, refusing private network addresses |
| `lib/search.ts` | Index long documents and pick passages |
| `lib/store.ts` | Browser storage |
| `app/api/` | Gemini calls, so the key stays on the server |
| `components/` | Interface |
| `legacy/` | The original Streamlit and Ollama version |
