import cors from "cors";
import express from "express";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3002);
const MODEL = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
const apiKey = process.env.GEMINI_API_KEY;
const ai = apiKey && apiKey !== "your_gemini_api_key"
  ? new GoogleGenAI({ apiKey })
  : null;

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("This website is not allowed to use the AI service."));
  }
}));
app.use(express.json({ limit: "20mb" }));

function requireAI(res) {
  if (!ai) {
    res.status(503).json({
      error: "Gemini is not configured yet. Add GEMINI_API_KEY to the backend environment variables."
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
  if (first < 0 || last <= first) {
    throw new Error("Gemini returned an invalid structured response.");
  }
  return JSON.parse(text.slice(first, last + 1));
}

async function askAI(instructions, input, options = {}) {
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: instructions + "\n\n" + input,
    config: {
      temperature: options.temperature ?? 0.35,
      maxOutputTokens: options.maxOutputTokens || 5000
    }
  });
  return response.text || "";
}

function sendAIError(res, error, label) {
  const status = Number(error?.status || error?.code || 0);
  const message = String(error?.message || "");
  console.error(label, error);

  if (status === 429 || /quota|rate.?limit|resource exhausted/i.test(message)) {
    return res.status(429).json({
      error: "Gemini's current free usage limit has been reached. Your saved maps are safe. Please wait for the limit to reset and try again."
    });
  }
  if (status === 401 || status === 403) {
    return res.status(502).json({
      error: "Gemini could not authorize this request. Check the API key and the model's availability in Google AI Studio."
    });
  }
  return res.status(502).json({
    error: "Gemini could not complete this request. Please try again in a moment."
  });
}

function normalizeMindMap(data, fallbackTopic) {
  const topic = cleanText(data?.topic, 160) || fallbackTopic;
  const sourceBranches = Array.isArray(data?.branches) ? data.branches : [];
  let count = 0;
  function normalizeNode(item) {
    if (count >= 2500) return null;
    const object = typeof item === "string" ? { name: item } : (item || {});
    const name = cleanText(object.name || object.title || object.text, 220);
    if (!name) return null;
    count += 1;
    const node = {
      name,
      detail: cleanText(object.detail || object.content || object.explanation, 12000),
      type: cleanText(object.type, 30) || "concept",
      children: []
    };
    const children = Array.isArray(object.children) ? object.children : [];
    for (const child of children) {
      if (count >= 2500) break;
      const normalized = normalizeNode(child);
      if (normalized) node.children.push(normalized);
    }
    return node;
  }
  const branches = [];
  for (const branch of sourceBranches) {
    if (count >= 600) break;
    const normalized = normalizeNode(branch);
    if (normalized) branches.push(normalized);
  }
  if (!branches.length) throw new Error("Gemini did not return any usable branches.");
  return { topic, branches, totalNodes: count + 1 };
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "success", service: "mindmap-ai", provider: "gemini", model: MODEL });
});

app.get("/api/ai-status", (_req, res) => {
  res.json({ configured: Boolean(ai), provider: "gemini", model: MODEL });
});

app.post("/api/ai-test", async (_req, res) => {
  if (!requireAI(res)) return;
  try {
    const output = await askAI("You are a connection test. Follow the requested output exactly.", "Reply with: Gemini connection successful!", { maxOutputTokens: 40 });
    res.json({ status: "success", message: output.trim() });
  } catch (error) {
    sendAIError(res, error, "Gemini connection test failed:");
  }
});

// Create a medium-sized mind map in one AI request (roughly 20-50 nodes).
app.post("/api/generate-map", async (req, res) => {
  const topic = cleanText(req.body?.topic, 300);
  const focus = Array.isArray(req.body?.focus) ? req.body.focus.map(x => cleanText(x, 100)).filter(Boolean).slice(0, 12) : [];
  const customFocus = cleanText(req.body?.customFocus, 500);
  if (!topic) return res.status(400).json({ error: "Please enter a topic." });
  if (!requireAI(res)) return;

  try {
    const output = await askAI(
      "You are an expert teacher and knowledge-structuring assistant. Return only valid JSON, no markdown fences. Be accurate, detailed, non-repetitive and do not omit important learning points. Build a genuinely recursive tree with concise headings and useful detail fields.",
      "Create a comprehensive study mind map about: " + JSON.stringify(topic) + ". " +
      "Selected focus areas: " + JSON.stringify(focus.length ? focus : ["Complete detailed explanation"]) + ". " +
      "Additional instruction: " + JSON.stringify(customFocus || "None") + ". " +
      "Return JSON shaped like: {\"topic\":\"Main topic\",\"branches\":[{\"name\":\"Main concept\",\"type\":\"concept\",\"detail\":\"Short explanation when useful\",\"children\":[{\"name\":\"Subtopic\",\"type\":\"definition\",\"detail\":\"Clear explanation\",\"children\":[{\"name\":\"Further detail or example\",\"type\":\"example\",\"detail\":\"Useful specifics\"}]}]}]}. " +
      "Create as many meaningful branches and nested levels as the subject needs: usually 7-12 main branches where appropriate, several subtopics under each, and deeper notes for definitions, syntax, formulas, examples, processes and comparisons. Do not stop at three notes. Do not impose a fixed number of children or a fixed depth. Include all relevant details, but do not force irrelevant categories or invent syllabus content. Use separate nodes for separate facts. Keep node headings short; put explanations in detail. Avoid duplicates.",
      { maxOutputTokens: 12000 }
    );
    res.json({ status: "success", mindMap: normalizeMindMap(parseJSON(output), topic) });
  } catch (error) {
    sendAIError(res, error, "Mind map generation failed:");
  }
});

// Expand a selected node into a detailed recursive subtree.
app.post("/api/expand-topic", async (req, res) => {
  const topic = cleanText(req.body?.topic, 300);
  const context = cleanText(req.body?.context, 8000);
  if (!topic) return res.status(400).json({ error: "Select a topic to expand." });
  if (!requireAI(res)) return;

  try {
    const output = await askAI(
      "You are an expert subject teacher and recursive knowledge-map architect. Return only valid JSON, without markdown fences. Expand the requested concept into a genuinely detailed learning structure. Do not summarise the entire topic into a few broad labels. Use precise, non-repetitive headings and put a full, clear explanation in detail fields. Split distinct facts into distinct child nodes. Do not impose a fixed number of branches or a fixed nesting depth. Continue while the concept has meaningful sub-concepts. Avoid invented facts and explain uncertainty rather than guessing.",
      "Expand this selected mind-map node: " + JSON.stringify(topic) + ". Existing map context: " +
      JSON.stringify(context || "No additional context") + ". " +
      "Create all relevant direct branches and recursively expand them. Where relevant, include separate branches for definition, purpose, principles, characteristics, types or classification, components, working or mechanism, stages or steps, examples, applications, advantages, limitations, comparisons, formulas, terminology and related concepts. Do not force categories that do not apply. Every concept that needs explanation must have a useful detail field; also create separate children for important parts of that explanation so the user can explore them independently. " +
      "Return this recursive JSON shape: {\"branches\":[{\"name\":\"Specific concept\",\"type\":\"concept\",\"detail\":\"Thorough student-friendly explanation\",\"children\":[{\"name\":\"Definition\",\"type\":\"definition\",\"detail\":\"Precise definition and explanation\",\"children\":[{\"name\":\"Important property\",\"detail\":\"Further explanation\"}]}]}]}. " +
      "Prefer meaningful coverage over arbitrary branch counts. Never stop after three children merely for brevity. Do not repeat information already present in the context.",
      { maxOutputTokens: 12000 }
    );
    const parsed = parseJSON(output);
    const normalized = normalizeMindMap({ topic, branches: parsed.branches }, topic);
    res.json({ status: "success", branches: normalized.branches });
  } catch (error) {
    sendAIError(res, error, "AI expansion failed:");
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
      "Explain this mind-map topic: " + JSON.stringify(topic) + ". Context: " +
      JSON.stringify(context || "No additional context") + ". " +
      "Include a simple definition, why it matters, 2-3 key points, and one short example. Use plain text with clear headings.",
      { maxOutputTokens: 1400 }
    );
    res.json({ status: "success", explanation: cleanText(explanation, 7000) });
  } catch (error) {
    sendAIError(res, error, "AI explanation failed:");
  }
});

// Summarise pasted notes or extracted document text.
app.post("/api/summarize", async (req, res) => {
  const text = cleanText(req.body?.text, 100000);
  const focus = Array.isArray(req.body?.focus) ? req.body.focus.map(x => cleanText(x, 100)).filter(Boolean).slice(0, 12) : [];
  const customFocus = cleanText(req.body?.customFocus, 500);
  if (text.length < 30) return res.status(400).json({ error: "Please provide at least 30 characters of text." });
  if (!requireAI(res)) return;

  try {
    // Split long class notes into manageable sections to avoid oversized AI requests.
    const chunks = text.match(/[\s\S]{1,12000}/g) || [];
    const sectionSummaries = [];
    for (let index = 0; index < chunks.length; index++) {
      const section = await askAI(
        "You are a source-faithful study-notes extractor. Preserve the source's headings, terminology, definitions, formulas, worked examples, syntax, code, comparisons, lists and process steps. Keep separate facts separate. Do not merge distinct ideas, omit details for brevity, add outside facts or invent missing information.",
        "Extract detailed, well-organised notes for section " + (index + 1) + " of " + chunks.length + ". Retain all source-supported details that could become separate mind-map nodes. Use headings and bullets; preserve examples and exact formulas.\\n\\n" + chunks[index],
        { maxOutputTokens: 2600 }
      );
      sectionSummaries.push(section);
    }

    const output = await askAI(
      "You are an expert study-notes summarizer. Return only valid JSON. Preserve important facts and do not invent information.",
      "Combine these section notes into a comprehensive study guide without dropping important facts. Apply these focus areas where relevant: " + JSON.stringify(focus.length ? focus : ["Complete detailed explanation"]) + ". Additional focus: " + JSON.stringify(customFocus || "None") + ". " +
      "Return valid JSON containing title, summary, keyPoints and a mindMap object with a topic and recursive branches. Every branch may contain a name, detail, type and children. Each child uses the same structure. " +
      "Create as many meaningful branches and nested notes as needed by the source material. No fixed branch count, no three-child limit and no fixed depth. Keep definitions, formulas, syntax, examples and steps as separate notes. Use only source-supported information.\\n\\nSection notes:\\n" + sectionSummaries.join("\\n\\n"),
      { maxOutputTokens: 12000 }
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
    sendAIError(res, error, "AI summarization failed:");
  }
});

// Turn text extracted from a PDF into an editable mind map.
// PDF text extraction happens in the browser; the server does not store the uploaded file.
app.post("/api/pdf-to-map", async (req, res) => {
  const text = cleanText(req.body?.text, 80000);
  const filename = cleanText(req.body?.filename, 160) || "Uploaded PDF";
  const focus = Array.isArray(req.body?.focus) ? req.body.focus.map(x => cleanText(x, 100)).filter(Boolean).slice(0, 12) : [];
  const customFocus = cleanText(req.body?.customFocus, 500);
  if (text.length < 50) return res.status(400).json({ error: "We could not find enough selectable text in this PDF." });
  if (!requireAI(res)) return;

  try {
    const output = await askAI(
      "You are a meticulous educational mind-map architect. Use only information supported by the supplied document. Return only valid JSON, without markdown fences. Prioritise completeness and source fidelity over brevity.",
      "Create an accurate mind map from this PDF content. File: " + JSON.stringify(filename) + ". " +
      "Preserve the document's hierarchy and every important heading, definition, concept, process step, formula, syntax item, example, comparison and factual note. Do not turn several distinct points into one broad node. Selected focus areas: " + JSON.stringify(focus.length ? focus : ["Complete detailed explanation"]) + ". Additional focus: " + JSON.stringify(customFocus || "None") + ". " +
      "Return a recursive JSON tree: {\"topic\":\"Document topic\",\"branches\":[{\"name\":\"Main concept\",\"detail\":\"Explanation\",\"children\":[{\"name\":\"Subtopic\",\"detail\":\"Explanation\",\"children\":[{\"name\":\"Further note\"}]}]}]}. " +
      "Create a complete recursive learning map, not a summary. Include every distinct meaningful heading, concept, sub-concept, definition, classification, characteristic, component, process step, formula, syntax item, example, application, comparison and factual note supported by the PDF. Use as many branches and nested levels as the document requires; do not stop after three branches and do not impose a fixed depth. For every major concept, create separate child nodes for its definition, explanation, properties, types, steps, examples and applications when present in the source. Put a thorough student-friendly explanation in each node's detail field, and split the explanation into smaller child nodes wherever it contains multiple separate ideas. Preserve the source's terminology and hierarchy. Never merge unrelated facts into one broad node, never pad with repeated points, and never add outside information.\\n\\nPDF text:\\n" + text,
      { maxOutputTokens: 16000 }
    );
    res.json({ status: "success", mindMap: normalizeMindMap(parseJSON(output), filename.replace(/\.pdf$/i, "")) });
  } catch (error) {
    sendAIError(res, error, "PDF-to-map failed:");
  }
});

app.use((error, _req, res, _next) => {
  console.error("API request error:", error);
  res.status(400).json({ error: error.message || "Invalid request." });
});

app.listen(PORT, () => {
  console.log("Mind Map Gemini AI server listening on port " + PORT + " (model: " + MODEL + ")");
});
