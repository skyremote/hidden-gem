import OpenAI from "openai";
import { NextResponse } from "next/server";
import { z } from "zod";

const imageSchema = z.object({
  prompt: z.string().min(1).max(2500),
  title: z.string().min(1).max(180).optional(),
  cta: z.string().max(80).optional(),
  format: z.enum(["landscape", "portrait", "square"]).default("landscape"),
  headline: z.string().max(120).optional(),
});

const imageSizes = {
  landscape: "1536x864",
  portrait: "1024x1536",
  square: "1024x1024",
} as const;

function demoSvg({
  cta = "Watch the signal",
  format,
  headline,
  title = "Hidden Gem",
}: {
  cta?: string;
  format: keyof typeof imageSizes;
  headline?: string;
  title?: string;
}) {
  const safeTitle = title.replace(/[<>&]/g, "");
  const safeHeadline = (headline || title).replace(/[<>&]/g, "");
  const safeCta = cta.replace(/[<>&]/g, "");
  const dimensions = {
    landscape: { width: 1536, height: 864 },
    portrait: { width: 1024, height: 1536 },
    square: { width: 1024, height: 1024 },
  }[format];
  const headlineFontSize = format === "portrait" ? 42 : 60;
  const ctaFontSize = format === "portrait" ? 24 : 34;
  const textWidth = dimensions.width - 256;
  const svg = `
<svg width="${dimensions.width}" height="${dimensions.height}" viewBox="0 0 ${dimensions.width} ${dimensions.height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="${dimensions.width}" height="${dimensions.height}" fill="#f7f5ef"/>
  <path d="M0 ${dimensions.height * 0.76}C262 ${dimensions.height * 0.7} 381 ${dimensions.height * 0.82} 604 ${dimensions.height * 0.72}C826 ${dimensions.height * 0.61} 942 ${dimensions.height * 0.31} 1211 ${dimensions.height * 0.32}C1351 ${dimensions.height * 0.32} 1443 ${dimensions.height * 0.4} ${dimensions.width} ${dimensions.height * 0.5}V${dimensions.height}H0V${dimensions.height * 0.76}Z" fill="#10231f"/>
  <path d="M128 120H${dimensions.width - 128}V${dimensions.height * 0.64}H128V120Z" rx="28" fill="#ffffff" stroke="#111827" stroke-width="4"/>
  <path d="M196 220H${dimensions.width * 0.55}" stroke="#111827" stroke-width="22" stroke-linecap="round"/>
  <path d="M196 310H${dimensions.width * 0.72}" stroke="#14b8a6" stroke-width="18" stroke-linecap="round"/>
  <path d="M196 392H${dimensions.width * 0.62}" stroke="#f59e0b" stroke-width="18" stroke-linecap="round"/>
  <circle cx="${dimensions.width * 0.78}" cy="${dimensions.height * 0.36}" r="108" fill="#e11d48"/>
  <circle cx="${dimensions.width * 0.78}" cy="${dimensions.height * 0.36}" r="58" fill="#ffffff"/>
  <text x="128" y="${dimensions.height * 0.78}" fill="#f8fafc" font-family="Arial, sans-serif" font-size="${headlineFontSize}" font-weight="700" textLength="${textWidth}" lengthAdjust="spacingAndGlyphs">${safeHeadline}</text>
  <text x="128" y="${dimensions.height * 0.86}" fill="#99f6e4" font-family="Arial, sans-serif" font-size="${ctaFontSize}" textLength="${textWidth}" lengthAdjust="spacingAndGlyphs">${safeCta}</text>
  <text x="128" y="${dimensions.height * 0.93}" fill="#cbd5e1" font-family="Arial, sans-serif" font-size="24">${safeTitle}</text>
</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export async function POST(request: Request) {
  const parsed = imageSchema.safeParse(await request.json());

  if (!parsed.success) {
    return NextResponse.json({ error: "Prompt is required." }, { status: 400 });
  }

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({
      mode: "demo",
      imageUrl: demoSvg(parsed.data),
    });
  }

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const result = await client.images.generate({
    model: process.env.OPENAI_IMAGE_MODEL ?? "gpt-image-2",
    prompt: parsed.data.prompt,
    quality: "low",
    size: imageSizes[parsed.data.format],
  });
  const image = result.data?.[0];
  const imageUrl = image?.b64_json ? `data:image/png;base64,${image.b64_json}` : image?.url;

  return NextResponse.json({
    mode: "live",
    imageUrl,
  });
}
