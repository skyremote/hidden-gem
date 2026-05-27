import type { ScoredSignal } from "./gem-score";

export type ThumbnailFormat = "landscape" | "portrait" | "square";

export function createThumbnailPrompt(
  signal: ScoredSignal,
  options: {
    cta: string;
    format: ThumbnailFormat;
    headline: string;
  },
) {
  const formatInstruction = {
    landscape: "16:9 YouTube/Loom thumbnail composition, cinematic horizontal layout.",
    portrait: "9:16 vertical short-form cover composition, strong center stack.",
    square: "1:1 social post composition, bold editorial tile.",
  }[options.format];

  return [
    `Create a publish-ready thumbnail for this AI trend: ${signal.title}.`,
    formatInstruction,
    "Visual style: premium data-journalism dashboard meets creator thumbnail, high contrast, modern SaaS polish.",
    "Include abstract signal paths, evidence cards, source badges without real brand logos, and one clear focal object.",
    `Overlay headline text exactly: "${options.headline}".`,
    `Overlay CTA text exactly: "${options.cta}".`,
    "Make the text large, legible, and integrated into the design.",
  ].join(" ");
}

export function createImagePrompt(signal: ScoredSignal) {
  return createThumbnailPrompt(signal, {
    cta: "Watch the signal",
    format: "landscape",
    headline: signal.title,
  });
}

export function createSkoolPost(signal: ScoredSignal) {
  return [
    `💎 Hidden Gem: ${signal.title}`,
    "",
    `Why now: ${signal.whyNow[0]}`,
    "",
    "What I would build:",
    `- A quick demo that proves ${signal.tags.slice(0, 2).join(" + ")} is moving before the mainstream sees it.`,
    "- A 60-second Loom showing the source evidence, scoring logic, and one useful output.",
    "- A reusable workflow that turns this signal into a post, image, and follow-up research queue.",
    "",
    `Proof: ${signal.evidence[0]}`,
  ].join("\n");
}
