import OpenAI from "openai";
import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { z } from "zod";
import { sourceColors } from "@/lib/source-meta";
import { summarizeReport, type TrendReport } from "@/lib/trend-report";

const reportSchema = z.object({
  query: z.string().min(1).max(180).default("AI automation tools trends"),
  report: z.custom<TrendReport>(
    (value) =>
      Boolean(
        value &&
          typeof value === "object" &&
          Array.isArray((value as TrendReport).signals) &&
          Array.isArray((value as TrendReport).sourceBreakdown),
      ),
    "Valid trend report is required.",
  ),
});

const pageSize: [number, number] = [842, 595];
const margin = 36;
const ink = rgb(0.09, 0.13, 0.12);
const muted = rgb(0.36, 0.42, 0.39);
const line = rgb(0.82, 0.79, 0.72);
const paper = rgb(0.97, 0.96, 0.92);
const teal = rgb(0.05, 0.58, 0.53);
const amber = rgb(0.96, 0.62, 0.04);
const rose = rgb(0.88, 0.11, 0.28);

type Fonts = {
  bold: PDFFont;
  mono: PDFFont;
  regular: PDFFont;
};

function cleanText(value: unknown) {
  return String(value ?? "")
    .replace(/[^\x20-\x7E\n]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function slugify(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 64) || "hidden-gem-report"
  );
}

function sourceLabel(source: string) {
  if (source === "x") {
    return "X";
  }

  if (source === "github") {
    return "GitHub";
  }

  if (source === "hacker-news") {
    return "Hacker News";
  }

  if (source === "hugging-face") {
    return "Hugging Face";
  }

  if (source === "arxiv") {
    return "arXiv";
  }

  if (source === "stackoverflow") {
    return "Stack Overflow";
  }

  if (source === "npm") {
    return "npm";
  }

  if (source === "youtube") {
    return "YouTube";
  }

  if (source === "firecrawl") {
    return "Firecrawl";
  }

  if (source === "google-trends") {
    return "Google Trends";
  }

  return source.charAt(0).toUpperCase() + source.slice(1);
}

function sourceRgb(source: keyof typeof sourceColors) {
  const hex = sourceColors[source] ?? "#0d9488";
  const parsed = hex.replace("#", "");
  const r = Number.parseInt(parsed.slice(0, 2), 16) / 255;
  const g = Number.parseInt(parsed.slice(2, 4), 16) / 255;
  const b = Number.parseInt(parsed.slice(4, 6), 16) / 255;

  return rgb(r, g, b);
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number) {
  const words = cleanText(text).split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
      }

      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines;
}

function drawWrappedText({
  color = ink,
  font,
  lineHeight = 14,
  maxLines,
  page,
  size,
  text,
  width,
  x,
  y,
}: {
  color?: RGB;
  font: PDFFont;
  lineHeight?: number;
  maxLines?: number;
  page: PDFPage;
  size: number;
  text: string;
  width: number;
  x: number;
  y: number;
}) {
  const lines = wrapText(text, font, size, width);
  const visible = typeof maxLines === "number" ? lines.slice(0, maxLines) : lines;

  visible.forEach((lineText, index) => {
    page.drawText(lineText, {
      x,
      y: y - index * lineHeight,
      size,
      font,
      color,
    });
  });

  return y - visible.length * lineHeight;
}

function drawSectionLabel(page: PDFPage, fonts: Fonts, label: string, x: number, y: number) {
  page.drawText(cleanText(label).toUpperCase(), {
    x,
    y,
    size: 8,
    font: fonts.bold,
    color: muted,
  });
}

function drawCard(page: PDFPage, x: number, y: number, width: number, height: number, fill = rgb(1, 1, 1)) {
  page.drawRectangle({
    x,
    y,
    width,
    height,
    borderColor: line,
    borderWidth: 1,
    color: fill,
  });
}

function drawMetricCard({
  detail,
  fonts,
  label,
  page,
  value,
  x,
  y,
}: {
  detail: string;
  fonts: Fonts;
  label: string;
  page: PDFPage;
  value: string;
  x: number;
  y: number;
}) {
  drawCard(page, x, y, 176, 78);
  drawSectionLabel(page, fonts, label, x + 14, y + 56);
  page.drawText(cleanText(value), { x: x + 14, y: y + 27, size: 24, font: fonts.bold, color: ink });
  drawWrappedText({
    page,
    font: fonts.regular,
    text: detail,
    x: x + 14,
    y: y + 13,
    width: 145,
    size: 8.5,
    color: muted,
    lineHeight: 10,
    maxLines: 2,
  });
}

function drawSourceMix(page: PDFPage, fonts: Fonts, report: TrendReport, x: number, y: number, width: number, height: number) {
  drawCard(page, x, y, width, height);
  page.drawText("Source Mix", { x: x + 14, y: y + height - 22, size: 13, font: fonts.bold, color: ink });
  page.drawText("Average hidden-gem score and signal count by channel.", {
    x: x + 14,
    y: y + height - 36,
    size: 8.5,
    font: fonts.regular,
    color: muted,
  });

  const chartX = x + 22;
  const chartY = y + 36;
  const chartW = width - 44;
  const chartH = height - 82;
  const barGap = 12;
  const barW = (chartW - barGap * Math.max(report.sourceBreakdown.length - 1, 0)) / Math.max(report.sourceBreakdown.length, 1);

  page.drawLine({ start: { x: chartX, y: chartY }, end: { x: chartX + chartW, y: chartY }, thickness: 1, color: line });

  report.sourceBreakdown.forEach((entry, index) => {
    const barHeight = Math.max(8, (entry.averageScore / 100) * chartH);
    const barX = chartX + index * (barW + barGap);
    const color = sourceRgb(entry.source);

    page.drawRectangle({
      x: barX,
      y: chartY,
      width: barW,
      height: barHeight,
      color,
    });
    page.drawText(`${entry.averageScore}`, {
      x: barX,
      y: chartY + barHeight + 5,
      size: 8,
      font: fonts.mono,
      color: ink,
    });
    page.drawText(sourceLabel(entry.source), {
      x: barX,
      y: chartY - 14,
      size: 8,
      font: fonts.regular,
      color: muted,
    });
    page.drawText(`${entry.count} signals`, {
      x: barX,
      y: chartY - 25,
      size: 7,
      font: fonts.regular,
      color: muted,
    });
  });
}

function drawVelocity(page: PDFPage, fonts: Fonts, report: TrendReport, x: number, y: number, width: number, height: number) {
  drawCard(page, x, y, width, height);
  page.drawText("Trend Velocity", { x: x + 14, y: y + height - 22, size: 13, font: fonts.bold, color: ink });
  page.drawText("Green = gems, orange = mentions, red = topic crowding.", {
    x: x + 14,
    y: y + height - 36,
    size: 8.5,
    font: fonts.regular,
    color: muted,
  });

  const chartX = x + 26;
  const chartY = y + 32;
  const chartW = width - 52;
  const chartH = height - 78;
  const maxMentions = Math.max(...report.sparkline.map((point) => point.mentions), 1);
  const points = report.sparkline.map((point, index) => ({
    label: point.label,
    x: chartX + (index / Math.max(report.sparkline.length - 1, 1)) * chartW,
    gemsY: chartY + (point.gems / 100) * chartH,
    mentionsY: chartY + (point.mentions / maxMentions) * chartH,
    saturationY: chartY + (point.saturation / 100) * chartH,
  }));

  for (let i = 0; i < 4; i += 1) {
    const gridY = chartY + (i / 3) * chartH;
    page.drawLine({ start: { x: chartX, y: gridY }, end: { x: chartX + chartW, y: gridY }, thickness: 0.5, color: line });
  }

  points.forEach((point, index) => {
    if (index === 0) {
      return;
    }

    const previous = points[index - 1];
    page.drawLine({ start: { x: previous.x, y: previous.mentionsY }, end: { x: point.x, y: point.mentionsY }, thickness: 1.5, color: amber });
    page.drawLine({ start: { x: previous.x, y: previous.gemsY }, end: { x: point.x, y: point.gemsY }, thickness: 2, color: teal });
    page.drawLine({ start: { x: previous.x, y: previous.saturationY }, end: { x: point.x, y: point.saturationY }, thickness: 1.5, color: rose });
  });

  points.forEach((point) => {
    page.drawCircle({ x: point.x, y: point.gemsY, size: 2.5, color: teal });
    page.drawCircle({ x: point.x, y: point.saturationY, size: 2, color: rose });
    page.drawText(point.label, { x: point.x - 8, y: chartY - 14, size: 7, font: fonts.regular, color: muted });
  });
}

function drawTableRow({
  cells,
  fills,
  fonts,
  page,
  widths,
  x,
  y,
}: {
  cells: string[];
  fills?: RGB;
  fonts: Fonts;
  page: PDFPage;
  widths: number[];
  x: number;
  y: number;
}) {
  let cursor = x;

  if (fills) {
    page.drawRectangle({ x, y: y - 18, width: widths.reduce((total, width) => total + width, 0), height: 22, color: fills });
  }

  cells.forEach((cell, index) => {
    drawWrappedText({
      page,
      font: index === 0 ? fonts.bold : fonts.regular,
      text: cell,
      x: cursor + 4,
      y: y - 10,
      width: widths[index] - 8,
      size: 8,
      color: ink,
      lineHeight: 9,
      maxLines: 2,
    });
    cursor += widths[index];
  });

  page.drawLine({ start: { x, y: y - 20 }, end: { x: x + widths.reduce((total, width) => total + width, 0), y: y - 20 }, color: line, thickness: 0.5 });
}

async function createExecutiveBrief(report: TrendReport, query: string) {
  const summary = summarizeReport(report);
  const topSignal = summary.topSignal;
  const fallback = [
    `${summary.hiddenGemCount} hidden gems are currently available for "${query}" across ${summary.sourceCount} source types.`,
    topSignal
      ? `The strongest lead is "${topSignal.title}", scoring ${topSignal.score}/100 with low saturation and a clear creator angle.`
      : "No live source has returned a ranked lead yet, so rerun Search or Hunt Gems before publishing.",
    "Best move: publish a short evidence-led breakdown, include source proof, and turn the same signal into a thumbnail, Skool post, and follow-up research queue.",
  ].join(" ");

  if (!process.env.OPENAI_API_KEY) {
    return fallback;
  }

  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL ?? "gpt-5.4-mini",
      input: [
        {
          role: "system",
          content:
            "Write a concise executive brief for a trend-finding PDF. Be specific, practical, and creator-focused. No markdown.",
        },
        {
          role: "user",
          content: JSON.stringify({
            query,
            metrics: {
              gemIndex: summary.gemIndex,
              hiddenGemCount: summary.hiddenGemCount,
              sourceCount: summary.sourceCount,
            },
            topSignals: report.signals.slice(0, 5).map((signal) => ({
              title: signal.title,
              score: signal.score,
              source: signal.source,
              classification: signal.classification,
              angle: signal.angle,
            })),
          }),
        },
      ],
      max_output_tokens: 220,
    });

    return response.output_text || fallback;
  } catch {
    return fallback;
  }
}

async function renderPdf(report: TrendReport, query: string, executiveBrief: string) {
  const doc = await PDFDocument.create();
  const fonts: Fonts = {
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    mono: await doc.embedFont(StandardFonts.Courier),
    regular: await doc.embedFont(StandardFonts.Helvetica),
  };
  const summary = summarizeReport(report);
  const generated = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(report.generatedAt));

  const cover = doc.addPage(pageSize);
  cover.drawRectangle({ x: 0, y: 0, width: pageSize[0], height: pageSize[1], color: paper });
  drawSectionLabel(cover, fonts, "Hidden Gem May Competition", margin, 548);
  cover.drawText("Trend Finder Report", { x: margin, y: 518, size: 30, font: fonts.bold, color: ink });
  drawWrappedText({
    page: cover,
    font: fonts.regular,
    text: `Topic seed: ${query}. Generated ${generated} UTC. Report mode: ${report.mode}.`,
    x: margin,
    y: 496,
    width: 650,
    size: 10,
    color: muted,
  });

  drawCard(cover, margin, 374, 770, 94);
  drawSectionLabel(cover, fonts, "AI-authored executive brief", margin + 16, 444);
  drawWrappedText({
    page: cover,
    font: fonts.regular,
    text: executiveBrief,
    x: margin + 16,
    y: 424,
    width: 730,
    size: 11,
    lineHeight: 15,
    maxLines: 4,
  });

  drawMetricCard({
    page: cover,
    fonts,
    label: "Gem Index",
    value: String(summary.gemIndex),
    detail: "Average score of the top five ranked signals.",
    x: margin,
    y: 274,
  });
  drawMetricCard({
    page: cover,
    fonts,
    label: "Hidden Gems",
    value: String(summary.hiddenGemCount),
    detail: "Low-saturation ideas ready to publish before the mainstream crowd arrives.",
    x: margin + 196,
    y: 274,
  });
  drawMetricCard({
    page: cover,
    fonts,
    label: "Sources",
    value: String(summary.sourceCount),
    detail: "Reddit, YouTube, GitHub, Firecrawl, and Google Trends live sources where present.",
    x: margin + 392,
    y: 274,
  });
  drawMetricCard({
    page: cover,
    fonts,
    label: "Publish Queue",
    value: String(report.contentQueue.length),
    detail: "Creator outputs prepared from the strongest trend signals.",
    x: margin + 588,
    y: 274,
  });

  drawVelocity(cover, fonts, report, margin, 54, 470, 188);
  drawSourceMix(cover, fonts, report, margin + 490, 54, 280, 188);

  const detail = doc.addPage(pageSize);
  detail.drawRectangle({ x: 0, y: 0, width: pageSize[0], height: pageSize[1], color: paper });
  detail.drawText("Ranked Signals", { x: margin, y: 546, size: 20, font: fonts.bold, color: ink });
  detail.drawText("Top opportunities ranked by velocity, freshness, novelty, engagement, authority, and low saturation.", {
    x: margin,
    y: 528,
    size: 9,
    font: fonts.regular,
    color: muted,
  });

  const tableX = margin;
  const widths = [40, 266, 78, 72, 86, 198];
  drawTableRow({
    page: detail,
    fonts,
    x: tableX,
    y: 500,
    widths,
    fills: rgb(0.91, 0.88, 0.8),
    cells: ["Score", "Signal", "Source", "Class", "Saturation", "Creator angle"],
  });
  report.signals.slice(0, 8).forEach((signal, index) => {
    drawTableRow({
      page: detail,
      fonts,
      x: tableX,
      y: 478 - index * 35,
      widths,
      fills: index % 2 === 0 ? rgb(1, 1, 1) : rgb(0.97, 0.96, 0.92),
      cells: [
        String(signal.score),
        signal.title,
        sourceLabel(signal.source),
        signal.classification,
        `${signal.metrics.saturation}/100`,
        signal.angle,
      ],
    });
  });

  drawCard(detail, margin, 58, 358, 112);
  detail.drawText("Mission Status", { x: margin + 14, y: 146, size: 13, font: fonts.bold, color: ink });
  report.missions.slice(0, 4).forEach((mission, index) => {
    const y = 126 - index * 22;
    detail.drawText(mission.status.toUpperCase(), { x: margin + 14, y, size: 7, font: fonts.bold, color: teal });
    drawWrappedText({
      page: detail,
      font: fonts.regular,
      text: `${mission.label}: ${mission.detail}`,
      x: margin + 76,
      y,
      width: 260,
      size: 8,
      color: ink,
      maxLines: 1,
    });
  });

  drawCard(detail, margin + 386, 58, 384, 112);
  detail.drawText("Content Queue", { x: margin + 400, y: 146, size: 13, font: fonts.bold, color: ink });
  report.contentQueue.slice(0, 4).forEach((item, index) => {
    const y = 126 - index * 22;
    detail.drawText(item.channel, { x: margin + 400, y, size: 8, font: fonts.bold, color: teal });
    drawWrappedText({
      page: detail,
      font: fonts.regular,
      text: `${item.title} - ${item.hook}`,
      x: margin + 482,
      y,
      width: 264,
      size: 8,
      color: ink,
      maxLines: 1,
    });
  });

  return doc.save();
}

export async function POST(request: Request) {
  const parsed = reportSchema.safeParse(await request.json());

  if (!parsed.success) {
    return NextResponse.json({ error: "Trend report is required." }, { status: 400 });
  }

  const { query, report } = parsed.data;
  const executiveBrief = await createExecutiveBrief(report, query);
  const pdf = await renderPdf(report, query, executiveBrief);

  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Disposition": `attachment; filename="${slugify(query)}.pdf"`,
      "Content-Type": "application/pdf",
    },
  });
}
