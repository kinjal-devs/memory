import cors from "cors";
import express from "express";
import dotenv from "dotenv";
import OpenAI from "openai";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3002);
const MODEL = process.env.OPENAI_MODEL || "gpt-5.5";

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    // Permit server-to-server and local requests; restrict browser origins when configured.
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("This website is not allowed to use the AI service."));
  }
}));
app.use(express.json({ limit: "12mb" }));

const apiKey = process.env.OPENAI_API_KEY;
const openai = apiKey && apiKey !== "your_api_key_here"
  ? new OpenAI({ apiKey })
  : null;

function requireAI(res) {
  if (!openai) {
    res.status(503).json({
      error: "AI is not configured yet. Add OPENAI_API_KEY to the backend environment variables."
    });
    return false;
  }
  return true;
}

function cleanText(value, maxLength = 12000) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function parseJSON(output) {
  const text = String(output || "").trim()
    .replace(/^\uFEFF/, "")
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "");
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first < 0 || last <= first) throw new Error("The AI returned an invalid structured response.");
  return JSON.parse(text.slice(first, last + 1));
}

async function askAI(instructions, input, options = {}) {
  const response = await openai.responses.create({
    model: MODEL,
    instructions,
    input,
    max_output_tokens: options.maxOutputTokens || 3000
  });
  return response.output_text || "";
}

function normalizeMindMap(data, fallbackTopic) {
  const topic = cleanText(data?.topic, 160) || fallbackTopic;
  const sourceBranches = Array.isArray(data?.branches) ? data.branches : [];
  const branches = sourceBranches.slice(0, 8).map((branch) => ({
    name: cleanText(branch?.name, 120),
    children: (Array.isArray(branch?.children) ? branch.children : [])
      .map((child) => cleanText(typeof child === "string" ? child : child?.name, 120))
      .filter(Boolean)
      .slice(0, 8)
  })).filter((branch) => branch.name);
  if (!branches.length) throw new Error("The AI did not return any usable branches.");
  return { topic, branches };
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "success", service: "mindmap-ai", model: MODEL });
});

app.get("/api/ai-status", (_req, res) => {
  res.json({ configured: Boolean(openai), model: MODEL });
});

app.post("/api/ai-test", async (_req, res) => {
  if (!requireAI(res)) return;
  try {
    const output = await askAI("Reply briefly and plainly.", "Reply with: AI connection successful!", { maxOutputTokens: 40 });
    res.json({ status: "success", message: output });
  } catch (error) {
    console.error("AI connection error:", error);
    res.status(502).json({ error: "The AI provider could not complete the test request." });
  }
});

// Create a complete first-draft mind map from a topic.
app.post("/api/generate-map", async (req, res) => {
  const topic = cleanText(req.body?.topic, 300);
  if (!topic) return res.status(400).json({ error: "Please enter a topic." });
  if (!requireAI(res)) return;

  try {
    const output = await askAI(
      "You are an expert learning and knowledge-structuring assistant. Return only valid JSON. Build accurate, useful, non-repetitive mind maps. Use concise node labels, not paragraphs.",
      `Create a mind map about: "${topic}".
Return JSON exactly in this shape:
{"topic":"Main topic","branches":[{"name":"Main branch","children":["Subtopic 1","Subtopic 2"]}]}
Create 4–6 main branches with 2–4 concise children each. Make it useful for learning and revision.`
    );
    res.json({ status: "success", mindMap: normalizeMindMap(parseJSON(output), topic) });
  } catch (error) {
    console.error("Mind map generation error:", error);
    res.status(502).json({ error: "Could not generate the mind map. Please try again." });
  }
});

// Expand a selected node into new child branches and subtopics.
app.post("/api/expand-topic", async (req, res) => {
  const topic = cleanText(req.body?.topic, 300);
  const context = cleanText(req.body?.context, 3000);
  const depth = Math.min(3, Math.max(1, Number(req.body?.depth) || 2));
  if (!topic) return res.status(400).json({ error: "Select a topic to expand." });
  if (!requireAI(res)) return;

  try {
    const output = await askAI(
      "You expand mind-map nodes. Return only valid JSON with concise labels. Do not repeat the selected topic.",
      `Expand this selected topic: "${topic}".
Context from its parent map: "${context || "No additional context"}".
Create ${depth === 1 ? "3–5 direct child topics" : "3–5 child topics, each with 2–3 subtopics"}.
Return JSON: {"branches":[{"name":"Child topic","children":["Detail 1","Detail 2"]}]}.
For depth 1, children may be empty arrays.`
    );
    const parsed = parseJSON(output);
    const branches = (Array.isArray(parsed.branches) ? parsed.branches : [])
      .slice(0, 6)
      .map((branch) => ({
        name: cleanText(branch?.name, 120),
        children: (Array.isArray(branch?.children) ? branch.children : [])
          .map((child) => cleanText(typeof child === "string" ? child : child?.name, 120))
          .filter(Boolean).slice(0, 6)
      }))
      .filter((branch) => branch.name);
    if (!branches.length) throw new Error("No branches returned.");
    res.json({ status: "success", branches });
  } catch (error) {
    console.error("AI expansion error:", error);
    res.status(502).json({ error: "Could not expand this topic. Please try again." });
  }
});

// Explain a selected node in clear language.
app.post("/api/explain-topic", async (req, res) => {
  const topic = cleanText(req.body?.topic, 300);
  const context = cleanText(req.body?.context, 3000);
  if (!topic) return res.status(400).json({ error: "Select a topic to explain." });
  if (!requireAI(res)) return;

  try {
    const explanation = await askAI(
      "You are a patient tutor. Explain concepts accurately in simple, student-friendly language. Use short sections and examples where useful.",
      `Explain this mind-map topic: "${topic}".
Context: "${context || "No additional context"}".
Include: a simple definition, why it matters, 2–3 key points, and one short example. Use plain text with clear headings.`,
      { maxOutputTokens: 1200 }
    );
    res.json({ status: "success", explanation: cleanText(explanation, 7000) });
  } catch (error) {
    console.error("AI explanation error:", error);
    res.status(502).json({ error: "Could not explain this topic. Please try again." });
  }
});

// Summarise pasted notes or extracted document text.
app.post("/api/summarize", async (req, res) => {
  const text = cleanText(req.body?.text, 30000);
  if (text.length < 30) return res.status(400).json({ error: "Please provide at least 30 characters of text." });
  if (!requireAI(res)) return;

  try {
    const output = await askAI(
      "You are an expert study-notes summarizer. Return only valid JSON. Preserve important facts and do not invent information.",
      `Summarise this material for a student. Return JSON:
{"title":"Short title","summary":"A concise summary","keyPoints":["Point 1","Point 2"],"mindMap":{"topic":"Main topic","branches":[{"name":"Main idea","children":["Supporting detail"]}]}}
Text:
${text}`,
      { maxOutputTokens: 3500 }
    );
    const parsed = parseJSON(output);
    res.json({
      status: "success",
      title: cleanText(parsed.title, 160),
      summary: cleanText(parsed.summary, 5000),
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.map((x) => cleanText(x, 300)).filter(Boolean).slice(0, 12) : [],
      mindMap: normalizeMindMap(parsed.mindMap, cleanText(parsed.title, 160) || "Document summary")
    });
  } catch (error) {
    console.error("AI summarization error:", error);
    res.status(502).json({ error: "Could not summarise this material. Please try again." });
  }
});

// Turn text extracted from a PDF into an editable mind map.
// PDF text extraction happens in the browser; the server never stores the uploaded file.
app.post("/api/pdf-to-map", async (req, res) => {
  const text = cleanText(req.body?.text, 30000);
  const filename = cleanText(req.body?.filename, 160) || "Uploaded PDF";
  if (text.length < 50) return res.status(400).json({ error: "We could not find enough selectable text in this PDF." });
  if (!requireAI(res)) return;

  try {
    const output = await askAI(
      "You convert educational documents into structured mind maps. Use only information supported by the supplied text. Return only valid JSON.",
      `Create an accurate mind map from this PDF content (file: "${filename}").
Prioritise headings, definitions, concepts, processes and important examples. Avoid minor repeated details.
Return JSON: {"topic":"Document topic","branches":[{"name":"Main concept","children":["Key detail","Example"]}]}.
Create 4–7 branches with up to 5 concise children each.
PDF text:
${text}`,
      { maxOutputTokens: 4000 }
    );
    res.json({ status: "success", mindMap: normalizeMindMap(parseJSON(output), filename.replace(/\.pdf$/i, "")) });
  } catch (error) {
    console.error("PDF-to-map error:", error);
    res.status(502).json({ error: "Could not create a mind map from this PDF. Please try again." });
  }
});

app.use((error, _req, res, _next) => {
  console.error("API request error:", error);
  res.status(400).json({ error: error.message || "Invalid request." });
});

app.listen(PORT, () => {
  console.log(`Mind Map AI server listening on port ${PORT}`);
});
