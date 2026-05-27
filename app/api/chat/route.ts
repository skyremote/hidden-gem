import OpenAI from "openai";
import { NextResponse } from "next/server";
import { z } from "zod";

const chatSchema = z.object({
  message: z.string().min(1).max(2000),
});

function fallbackAnswer(message: string) {
  return [
    "## Trendbot needs the live model",
    "",
    "OpenAI is not configured for this environment, so I cannot generate a live brief from the selected signal here.",
    "",
    "### What I received",
    "",
    `> ${message}`,
    "",
    "Configure `OPENAI_API_KEY` and Trendbot will answer from the current selected live signal instead of any preset examples.",
  ].join("\n");
}

export async function POST(request: Request) {
  const parsed = chatSchema.safeParse(await request.json());

  if (!parsed.success) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({
      mode: "no-key",
      answer: fallbackAnswer(parsed.data.message),
    });
  }

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const response = await client.responses.create({
    model: process.env.OPENAI_MODEL ?? "gpt-5.4-mini",
    input: [
      {
        role: "system",
        content:
          "You are Trendbot, the Hidden Gem trend analyst. Return clean GitHub-Flavored Markdown only. Use short headings, bold emphasis, numbered lists, bullets, and blockquotes where useful. Keep paragraphs short, cite signal evidence, and convert trends into creator-ready actions. Do not output raw HTML.",
      },
      {
        role: "user",
        content: parsed.data.message,
      },
    ],
  });

  return NextResponse.json({
    mode: "live",
    answer: response.output_text,
  });
}
