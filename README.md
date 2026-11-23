# Mind Map

A browser-based mind map editor with a Gemini-powered AI creation service.

## Features

- Create, edit, rename and delete mind maps
- Pan, zoom, fit-to-screen, collapse and expand branches
- Save maps in browser storage
- Export the current map as SVG
- Generate a medium-sized mind map (about 20-50 nodes) from a topic
- Expand a selected topic with AI
- Explain a selected topic with AI
- Turn pasted study notes into a summary and mind map
- Extract selectable text from PDFs and create a mind map

## AI provider and free-tier notes

The backend uses Google's official `@google/genai` JavaScript SDK and the `gemini-3.1-flash-lite` model by default.

Google offers a free tier for selected Gemini API models, subject to model availability and changing usage limits. The free tier is not unlimited, and the project cannot guarantee that 10-30 maps per day will always fit within Google's quotas. When the provider returns a quota/rate-limit response, the app shows a message and does not automatically switch to a paid service.

Google's free-tier terms state that submitted content may be used to improve Google products. Do not send private, confidential, or sensitive documents.

Check the current official pricing and model limits before use:
- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/rate-limits

## Run locally

1. Install Node.js 20 or later.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env`.
4. Add the Gemini API key to `GEMINI_API_KEY` in the local `.env` file. Keep this file private; never commit it or paste the key into chat.
5. Start the backend in one terminal:

   ```bash
   npm start
   ```

6. Start the frontend in a second terminal:

   ```bash
   npm run dev
   ```

7. Open the local Vite URL shown in the terminal (normally http://localhost:5173).

The frontend automatically sends local requests to the backend at http://localhost:3002. When deployed on Netlify, requests use the `/api` rewrite in `netlify.toml`.

## Deploy

The repository includes a Render blueprint (`render.yaml`) for the Node.js AI API and a Netlify rewrite (`netlify.toml`) for forwarding `/api/*` requests to it.

1. Import this GitHub repository into Render using the blueprint.
2. Add `GEMINI_API_KEY` as a secret environment variable in the Render service. Never put the key in frontend code or commit it to GitHub.
3. Keep `GEMINI_MODEL` set to `gemini-3.1-flash-lite`, unless a currently available free-tier model is deliberately selected.
4. Deploy the frontend on Netlify from this repository. The Netlify rewrite forwards API requests to the Render service named `mindmap-ai-api`.
5. Confirm the Render health endpoint at `/api/health`, then open the live website and check the AI status.

A free Render service may sleep when idle. The first request after sleeping can take longer.

## PDF limitations

The browser extracts selectable text from PDFs. Scanned/image-only PDFs need OCR, which is not included in this implementation.

## Environment variables

See `.env.example`. The Gemini API key must remain on the server.
