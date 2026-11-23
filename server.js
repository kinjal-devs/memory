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

function isPrivateNetworkOrigin(origin) {
  try {
    const hostname = new URL(origin).hostname;
    return hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      /^(10|192\\.168)\\./.test(hostname) ||
      /^172\\.(1[6-9]|2[0-9]|3[01])\\./.test(hostname);
  } catch {
    return false;
  }
}

app.use(cors({
  origin(origin, callback) {
    // Allow non-browser requests and explicitly configured deployment origins.
    // Also allow private LAN origins so phones on the same Wi-Fi can reach
    // the developer's local API server.
    if (!origin || allowedOrigins.length === 0 ||
        allowedOrigins.includes(origin) || isPrivateNetworkOrigin(origin)) {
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
  const objectStart = text.indexOf("{");
  const arrayStart = text.indexOf("[");
  const starts = [objectStart, arrayStart].filter(index => index >= 0);
  if (!starts.length) throw new Error("Gemini returned an invalid structured response.");
  const first = Math.min(...starts);
  const last = first === arrayStart ? text.lastIndexOf("]") : text.lastIndexOf("}");
  if (last <= first) throw new Error("Gemini returned an incomplete JSON response.");
  return JSON.parse(text.slice(first, last + 1));
}

async function askAI(instructions, input, options = {}) {
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: instructions + "\n\n" + input,
    config: {
      temperature: options.temperature ?? 0.35,
      maxOutputTokens: options.maxOutputTokens || 5000,
      ...(options.googleSearch ? { tools: [{ googleSearch: {} }] } : {})
    }
  });
  return options.returnResponse ? response : (response.text || "");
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
    if (count >= 10000) return null;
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
      if (count >= 10000) break;
      const normalized = normalizeNode(child);
      if (normalized) node.children.push(normalized);
    }
    return node;
  }
  const branches = [];
  for (const branch of sourceBranches) {
    if (count >= 2500) break;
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
      "You are an expert teacher and recursive mind-map architect. Follow the requested hierarchy exactly. Return ONLY valid JSON: a top-level array, with no markdown fences or extra commentary. Every node must use the same recursive children structure. Be accurate, comprehensive, non-repetitive, and faithful to the topic and selected focus.",
      "Organize this topic into a multi-level hierarchical mind map: " + JSON.stringify(topic) + ". " +
      "Selected focus areas: " + JSON.stringify(focus.length ? focus : ["Complete detailed explanation"]) + ". " +
      "Additional instruction: " + JSON.stringify(customFocus || "None") + ". " +
      "CLASSIFICATION RULES: (1) Each top-level array item is a KEY POINT: a short, recognizable 2–6 word label for a distinct major area. Keep key points few and distinct. (2) Use recursive stages of unlimited depth. Add another children level whenever a topic has meaningful sub-concepts, parts, methods, steps, or distinct layers. Never stop automatically at Stage 2 or Stage 3. (3) Do not create extra levels for trivial one-line facts; put those in the node's info field. (4) Keep every keyword/title concise and recognizable. Put explanations in info, not in titles. (5) Keep related information under the most specific parent; do not promote a subtopic to a sibling of the concept it belongs to. (6) Avoid duplicate, irrelevant, or invented branches. Include useful definitions, types, components, processes, examples, applications, advantages, limitations, and formulas only when relevant. " +
      "STRICT OUTPUT FORMAT: Return exactly an array shaped like this, recursively: [{\"id\":\"kebab-case-id\",\"keyword\":\"Key Point Title\",\"info\":\"Optional brief overview\",\"children\":[{\"id\":\"kebab-case-id\",\"title\":\"Stage 1 Sub-topic Title\",\"info\":\"Optional explanation\",\"children\":[{\"id\":\"kebab-case-id\",\"title\":\"Stage 2 Sub-topic Title\",\"info\":\"Optional explanation\",\"children\":[]}]}]}]. Every child at every depth must have id, title, info, and children. Use an empty children array only when that node has no meaningful subtopics. Generate as many levels as the material genuinely requires; there is NO fixed depth limit.",
      { maxOutputTokens: 16000 }
    );
    const parsed = parseJSON(output);
    if (!Array.isArray(parsed)) throw new Error("Gemini did not return the required mind-map array.");
    function convertRecursiveNode(item, isRoot = false) {
      const value = item && typeof item === "object" ? item : {};
      return {
        name: cleanText(isRoot ? value.keyword : (value.title || value.keyword), 220),
        detail: cleanText(value.info, 12000),
        type: "concept",
        children: (Array.isArray(value.children) ? value.children : [])
          .map(child => convertRecursiveNode(child, false))
          .filter(child => child.name)
      };
    }
    const branches = parsed.map(item => convertRecursiveNode(item, true)).filter(item => item.name);
    res.json({ status: "success", mindMap: normalizeMindMap({ topic, branches }, topic) });
  } catch (error) {
    sendAIError(res, error, "Mind map generation failed:");
  }
});

// Expand a selected node into a detailed recursive subtree.
app.post("/api/expand-topic", async (req, res) => {
  const topic = cleanText(req.body?.topic, 300);
  const context = cleanText(req.body?.context, 8000);
  const mode = req.body?.mode === "internet" ? "internet" : "source";
  const sourceText = cleanText(req.body?.sourceText, 180000);
  if (!topic) return res.status(400).json({ error: "Select a topic to expand." });
  if (!requireAI(res)) return;

  try {
    const sourceInstructions = mode === "internet"
      ? "Research this topic using Google Search grounding. Base factual claims on real web results. Prefer reliable educational, academic, government, and reputable reference sources. Do not invent citations or URLs. If sources disagree, explain carefully."
      : "Use ONLY the supplied study material as the factual source. Do not add outside facts from memory. If the material does not contain enough information, do not invent it; state gaps clearly.";

    const response = await askAI(
      "You are an expert subject teacher and recursive knowledge-map architect. " + sourceInstructions +
      ` Return only valid JSON, without markdown fences. Preserve the exact parent-child hierarchy of the subject. CRITICAL HIERARCHY RULE: each direct branch must be a distinct subtopic of the selected topic; a process, method, type, component, or named concept that belongs under one of those subtopics MUST be placed in that subtopic children, never as a sibling of its parent. Example: when expanding K-Map, keep the node name as only "K-Map". Put "Working Process" and other supporting headings beneath it as child nodes, then nest the individual steps beneath "Working Process". Never repeat the parent keyword in a supporting node title or place supporting details at the same level as their parent keyword. Use one node per concept, and nest related concepts under the most specific parent. STRICT TITLE RULE: each node name contains only its keyword/concept name—never a description or a phrase that repeats the parent keyword with an added process, formula, type, definition, or explanation. For example, keep "K-Map" as the topic name; put "Working Process", "Grouping Rules", "Types", and "Formulas" as children beneath it, and put individual steps beneath "Working Process". Never place a related detail as a sibling/main topic of the keyword it belongs to. Keep headings concise and explanations in detail fields. Create a genuinely detailed recursive learning structure with precise headings and full, student-friendly explanations. Split distinct facts into distinct child nodes. Do not impose a fixed number of branches or nesting depth.`,
      "Expand this selected mind-map node: " + JSON.stringify(topic) + ". Existing map context: " +
      JSON.stringify(context || "No additional context") + ". " +
      (mode === "source" ? "STUDY SOURCE MATERIAL (existing saved source or selected-topic map content):\n" + String(sourceText || context).slice(0, 36000) + "\n\n" : "") +
      "Create all relevant direct branches and recursively expand them. Where relevant, include definition, purpose, principles, characteristics, types, components, working, stages, examples, applications, advantages, limitations, comparisons, formulas and terminology. Do not force categories that do not apply. Every concept needing explanation must have a useful detail field and separate children for important parts. " +
      "Return JSON shaped like: {\"branches\":[{\"name\":\"Specific concept\",\"type\":\"concept\",\"detail\":\"Thorough explanation\",\"children\":[{\"name\":\"Definition\",\"type\":\"definition\",\"detail\":\"Precise explanation\",\"children\":[{\"name\":\"Important property\",\"detail\":\"Further explanation\"}]}]}]}. " +
      "When the source supports it, create 5 to 8 distinct direct branches. Do not invent branches to hit a number. Expand each major branch with useful sub-branches and definitions. Do not return only one or two broad headings when the source contains several separate concepts. Do not repeat information already present in context.",
      { maxOutputTokens: 12000, googleSearch: mode === "internet", returnResponse: true }
    );
    const parsed = parseJSON(response.text || "");
    const normalized = normalizeMindMap({ topic, branches: parsed.branches }, topic);
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources = groundingChunks
      .map((chunk) => chunk.web)
      .filter((web) => web?.uri && /^https?:\/\//i.test(web.uri))
      .map((web) => ({ title: cleanText(web.title, 300) || web.uri, url: web.uri }))
      .filter((source, index, all) => all.findIndex((item) => item.url === source.url) === index);
    res.json({ status: "success", branches: normalized.branches, sources });
  } catch (error) {
    sendAIError(res, error, mode === "internet" ? "Internet AI expansion failed:" : "Source AI expansion failed:");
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

// Convert pasted notes into a source-faithful, recursively structured mind map.
app.post("/api/summarize", async (req, res) => {
  const text = cleanText(req.body?.text, 200000);
  const focus = Array.isArray(req.body?.focus) ? req.body.focus.map(x => cleanText(x, 100)).filter(Boolean).slice(0, 12) : [];
  const customFocus = cleanText(req.body?.customFocus, 500);
  if (text.length < 30) return res.status(400).json({ error: "Please provide at least 30 characters of text." });
  if (!requireAI(res)) return;

  try {
    // Build a map from each source segment, then combine the trees without a final
    // compression pass that could erase definitions, examples or smaller concepts.
    const chunks = text.match(/[\s\S]{1,10000}/g) || [];
    const allBranches = [];
    const summaries = [];
    const keyPoints = [];
    let title = "Study notes";

    for (let index = 0; index < chunks.length; index++) {
      const output = await askAI(
        "You are a meticulous study-notes architect. Use only the supplied source section. Return only valid JSON with no markdown fences. Preserve terminology and every meaningful fact. Do not compress several separate ideas into one vague bullet. Create a recursive tree with specific short node names, thorough student-friendly detail fields, and children for distinct facts.",
        "Create a detailed mind map from section " + (index + 1) + " of " + chunks.length + " of these notes. Focus areas: " +
        JSON.stringify(focus.length ? focus : ["Complete detailed explanation"]) + ". Additional focus: " + JSON.stringify(customFocus || "None") + ". " +
        "Return {\"title\":\"Document title if identifiable\",\"summary\":\"Short overview of this section\",\"keyPoints\":[\"source-supported point\"],\"mindMap\":{\"topic\":\"Section topic\",\"branches\":[{\"name\":\"Specific concept\",\"type\":\"concept\",\"detail\":\"Detailed explanation in simple language\",\"children\":[{\"name\":\"Definition\",\"type\":\"definition\",\"detail\":\"Precise definition and explanation\",\"children\":[{\"name\":\"Further fact\",\"detail\":\"Its explanation\"}]}]}]}}. " +
        `Create as many branches and levels as this section genuinely supports. STRICT TOPIC-NAME RULE: top-level branches contain ONLY important main keywords/concepts from the notes. Every node name at every level must be only a concise keyword or category label—not a sentence, explanation, or combined title. Never create a peer topic like "K-Map Working Process" beside "K-Map". Put all K-Map-related material beneath the "K-Map" node: definitions, types, characteristics, components, steps, formulas, examples, applications, comparisons and advantages/limitations must be children or descendants of that keyword. For a process, create a child named "Working Process" under its owning topic, then nest the individual steps under "Working Process". Do not promote supporting details to main-topic level. Do not stop at three children or a shallow outline. Do not force irrelevant categories, repeat points or add outside facts.\n\nSOURCE SECTION:\n` + chunks[index],
        { maxOutputTokens: 5000 }
      );
      const parsed = parseJSON(output);
      const mapData = parsed.mindMap || parsed;
      if (Array.isArray(mapData.branches)) allBranches.push(...mapData.branches);
      if (index === 0) title = cleanText(mapData.topic || parsed.title, 160) || title;
      const summary = cleanText(parsed.summary, 5000);
      if (summary) summaries.push(summary);
      if (Array.isArray(parsed.keyPoints)) {
        parsed.keyPoints.forEach(point => {
          const clean = cleanText(point, 400);
          if (clean) keyPoints.push(clean);
        });
      }
    }

    const mindMap = normalizeMindMap({ topic: title, branches: allBranches }, title);
    res.json({
      status: "success",
      title,
      summary: summaries.join("\n\n"),
      keyPoints: [...new Set(keyPoints)].slice(0, 30),
      mindMap
    });
  } catch (error) {
    sendAIError(res, error, "AI summarization failed:");
  }
});

// Turn PDF text into a detailed recursive mind map, preserving each source segment.
app.post("/api/pdf-to-map", async (req, res) => {
  const text = cleanText(req.body?.text, 200000);
  const filename = cleanText(req.body?.filename, 160) || "Uploaded PDF";
  const focus = Array.isArray(req.body?.focus) ? req.body.focus.map(x => cleanText(x, 100)).filter(Boolean).slice(0, 12) : [];
  const customFocus = cleanText(req.body?.customFocus, 500);
  if (text.length < 50) return res.status(400).json({ error: "We could not find enough selectable text in this PDF." });
  if (!requireAI(res)) return;

  try {
    const chunks = text.match(/[\s\S]{1,10000}/g) || [];
    const allBranches = [];
    let topic = filename.replace(/\.pdf$/i, "");

    for (let index = 0; index < chunks.length; index++) {
      const output = await askAI(
        "You are a meticulous educational mind-map architect. Use only the supplied PDF section. Return only valid JSON without markdown fences. Preserve source terminology, hierarchy and factual details. Prefer a complete recursive tree over a short summary. Do not invent or infer unsupported facts.",
        "Build the detailed mind-map subtree for section " + (index + 1) + " of " + chunks.length + " from PDF " + JSON.stringify(filename) + ". " +
        "Focus areas: " + JSON.stringify(focus.length ? focus : ["Complete detailed explanation"]) + ". Additional focus: " + JSON.stringify(customFocus || "None") + ". " +
        "Return {\"topic\":\"Main subject if identifiable\",\"branches\":[{\"name\":\"Specific concept\",\"type\":\"concept\",\"detail\":\"Thorough student-friendly explanation\",\"children\":[{\"name\":\"Definition\",\"type\":\"definition\",\"detail\":\"Precise definition\",\"children\":[{\"name\":\"Further detail\",\"detail\":\"Explanation\"}]}]}]}. " +
        `Include every meaningful concept and supporting fact from this section, but obey this STRICT TOPIC-NAME RULE: top-level branches must contain ONLY important main keywords/concepts from the PDF. Every node name at every level must be only a concise keyword or category label. Never put a definition, explanation, classification, process, formula, step, example, or descriptive phrase in a main-topic name. Never create a peer topic such as "K-Map Working Process" beside "K-Map". Instead, put all K-Map-related material beneath the "K-Map" node: create children such as "Definition", "Classification", "Working Process", "Formulas", and "Examples", then nest the relevant details and individual process steps beneath those children. A supporting detail must never appear as a sibling/main topic of the keyword it belongs to. Preserve the PDF hierarchy and use source terminology. Create as many branches and nested levels as the material requires. Never stop after three children, never merge unrelated facts into one broad node, and do not pad with repeated categories. Split explanations into separate child nodes whenever they contain multiple distinct ideas.\n\nPDF SECTION:\n` + chunks[index],
        { maxOutputTokens: 5000 }
      );
      const parsed = parseJSON(output);
      if (index === 0 && cleanText(parsed.topic, 160)) topic = cleanText(parsed.topic, 160);
      if (Array.isArray(parsed.branches)) allBranches.push(...parsed.branches);
    }

    res.json({
      status: "success",
      mindMap: normalizeMindMap({ topic, branches: allBranches }, topic)
    });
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
