# DocLLM

Ask a PDF a question and see the exact lines the answer came from. Each answer links to its sources, and following a link opens the page with those lines highlighted.

## Run it

You need Node.js 22.13 or newer and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
npm install
cp .env.example .env.local   # then paste your key into GEMINI_API_KEY
npm run dev
```

Open http://localhost:3000 and add a PDF, or try the sample handbook.

### Without a key

`npm run fake-ai` starts a local stand-in for Gemini. It only quotes matching sentences, but every part of the app works against it. Put this in `.env.local`:

```
GEMINI_API_KEY=fake
GEMINI_BASE_URL=http://127.0.0.1:8791
```

## How it works

1. The browser reads the PDF with pdf.js and splits it into numbered, sentence-sized passages, keeping each one's position on the page.
2. Documents up to 120,000 characters are sent to Gemini whole. Longer ones are indexed with `gemini-embedding-2` on the first question, and only the most relevant passages are sent.
3. Gemini cites passages by number. The app turns those numbers into page links and highlights.

PDFs, chats and indexes are stored in the browser's IndexedDB. Text from the document goes to Gemini when you ask a question. On Gemini's free tier, Google may use that text to improve its products, so don't use confidential documents with a free key.

## Limits

- Scanned PDFs have no text to read, so they aren't supported yet.
- Files can be up to 50 MB.
- There is no login or rate limit yet. Add both before putting this on a public URL, or anyone can spend your API quota.

## Code

| Path | What it does |
|---|---|
| `lib/pdf.ts`, `lib/passages.ts` | Read a PDF into positioned passages |
| `lib/search.ts` | Index long documents and pick passages |
| `lib/store.ts` | Browser storage |
| `app/api/` | Gemini calls, so the key stays on the server |
| `components/` | Interface |
| `legacy/` | The original Streamlit and Ollama version |
