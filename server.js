
import cors from "cors";
import express from "express";
import dotenv from "dotenv";
import OpenAI from "openai";

dotenv.config();

const app = express();
const PORT = 3002;

app.use(cors());

app.use(express.json());


// Initialize AI only when a real API key is configured.
const apiKey = process.env.OPENAI_API_KEY;

const openai =
    apiKey && apiKey !== "your_api_key_here"
        ? new OpenAI({ apiKey })
        : null;

        // Check AI configuration status
app.get("/api/ai-status", (req, res) => {
    res.json({
        configured: Boolean(openai)
    });
});

// Test backend
app.get("/api/health", (req, res) => {
    res.json({
        status: "success",
        message: "Mind Map AI server is running!"
    });
});

// Test AI connection
app.post("/api/ai-test", async (req, res) => {
    if (!openai) {
        return res.status(503).json({
            error: "AI API key has not been configured."
        });
    }

    try {
        const response = await openai.responses.create({
            model: process.env.OPENAI_MODEL || "gpt-5.5",
            input: "Reply with: AI connection successful!"
        });

        res.json({
            status: "success",
            message: response.output_text
        });

    } catch (error) {
        console.error("AI Error:", error.message);

        res.status(500).json({
            error: "Could not connect to AI. Check the server configuration."
        });
    }
});

// Generate a mind map using AI
app.post("/api/generate-map", async (req, res) => {
    const { topic } = req.body;

    if (!topic || !topic.trim()) {
        return res.status(400).json({
            error: "Please enter a topic."
        });
    }

    if (!openai) {
        return res.status(503).json({
            error: "AI API key has not been configured."
        });
    }

    try {
        const response = await openai.responses.create({
            model: process.env.OPENAI_MODEL || "gpt-5.5",
            input: `Create a mind map for the topic: "${topic}".

Return only valid JSON in this format:
{
  "topic": "Main topic",
  "branches": [
    {
      "name": "Branch name",
      "children": ["Subtopic 1", "Subtopic 2"]
    }
  ]
}

Include 4 to 6 main branches with 2 to 4 subtopics each.`
        });

        const result = JSON.parse(response.output_text);

        res.json({
            status: "success",
            mindMap: result
        });

    } catch (error) {
        console.error("Mind Map Generation Error:", error.message);

        res.status(500).json({
            error: "Could not generate the mind map."
        });
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`AI server running at http://localhost:${PORT}`);
});
