import express from "express";
import multer from "multer";
import "dotenv/config";

const app = express();
const port = process.env.PORT || 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Підтримуються JPG, PNG та WEBP."));
    }
  }
});

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "Puzoff API" });
});

app.post("/analyze", upload.single("photo"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Не отримано фото страви." });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    const model = process.env.OPENAI_MODEL;

    if (!apiKey || !model) {
      return res.status(500).json({
        error: "На сервері не налаштовано OPENAI_API_KEY або OPENAI_MODEL."
      });
    }

    const base64 = req.file.buffer.toString("base64");
    const imageUrl = `data:${req.file.mimetype};base64,${base64}`;

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        input: [{
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Проаналізуй фотографію їжі.
Визнач назву страви українською мовою.
Оціни їстівну вагу порції в грамах та калорійність.
Оціни білки, жири та вуглеводи в грамах.
Якщо точну вагу визначити неможливо, зроби обґрунтовану оцінку.
Не вигадуй точність: це приблизна оцінка за фото.

Поверни тільки JSON такого формату:
{
  "meal_name": "Назва страви",
  "items": [
    {
      "name": "Назва продукту",
      "grams": 150,
      "kcal": 250,
      "protein": 10,
      "fat": 8,
      "carbs": 30,
      "confidence": 0.8
    }
  ],
  "total": {
    "kcal": 250,
    "protein": 10,
    "fat": 8,
    "carbs": 30
  },
  "note": "Коротке пояснення"
}`
            },
            {
              type: "input_image",
              image_url: imageUrl,
              detail: "high"
            }
          ]
        }],
        text: {
          format: { type: "json_object" }
        }
      })
    });

    const result = await response.json();

    if (!response.ok) {
      console.error("OpenAI API error:", result);
      return res.status(502).json({
        error: "Помилка AI-аналізу. Перевір налаштування сервера."
      });
    }

    const outputText = result.output
      ?.flatMap(item => item.content || [])
      .find(item => item.type === "output_text")?.text;

    if (!outputText) {
      return res.status(502).json({
        error: "AI не повернув результат аналізу."
      });
    }

    const analysis = JSON.parse(outputText);

    if (!analysis.meal_name || !analysis.total) {
      return res.status(502).json({
        error: "Отримано неповний результат аналізу."
      });
    }

    return res.json(analysis);

  } catch (error) {
    console.error("Analysis error:", error);
    return res.status(500).json({
      error: error.message || "Внутрішня помилка сервера."
    });
  }
});

app.use((error, req, res, next) => {
  res.status(400).json({ error: error.message });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`Puzoff API running on port ${port}`);
});
