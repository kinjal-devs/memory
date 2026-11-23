# Mind Map

A browser-based mind map editor with an AI-assisted creation service.

## Features

- Create and edit mind maps
- Pan, zoom, fit-to-screen, collapse and expand branches
- Save maps in browser storage
- Export the current map as SVG
- Generate a complete mind map from a topic with AI
- Expand a selected topic with AI
- Explain a selected topic with AI
- Turn pasted study notes into a summary and mind map
- Extract selectable text from PDFs and create a mind map

## Run locally

1. Install Node.js (LTS).
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env` and add your OpenAI API key to `OPENAI_API_KEY`.
4. Start the AI backend:

   ```bash
   npm start
   ```

5. Serve the frontend from the project root (for example, with the VS Code Live Server extension) and open the local website.

The frontend uses same-origin `/api` requests by default. When developing on a different frontend port, set `window.MINDMAP_API_BASE` in `index.html` to `http://localhost:3002` before `script.js` loads.

## Deploy

The repository includes a Render blueprint (`render.yaml`) for the Node.js AI API and a Netlify rewrite (`netlify.toml`) for forwarding `/api/*` requests to it.

1. Import this GitHub repository into Render using the blueprint.
2. Add `OPENAI_API_KEY` as a secret environment variable in the Render service. Never put the key in frontend code or commit it to GitHub.
3. Keep `OPENAI_MODEL` set to `gpt-5.5`.
4. Deploy the frontend on Netlify from this repository. The Netlify rewrite forwards API requests to the Render service named `mindmap-ai-api`.
5. Confirm the Render health endpoint at `/api/health`, then open the live website and check the AI status.

AI requests use the OpenAI Responses API. API usage may incur charges; review the account's usage and billing settings before enabling it.

## PDF limitations

The browser extracts selectable text from PDFs. Scanned/image-only PDFs need OCR, which is intentionally not included in this first implementation.

## Environment variables

See `.env.example`. The OpenAI API key must remain on the server.
