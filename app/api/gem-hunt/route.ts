import { NextResponse } from "next/server";
import { runGemHunt } from "@/lib/gem-hunt";

export const maxDuration = 60;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q") ?? "AI automation tools trends";
  const maxAttempts = Number.parseInt(searchParams.get("maxAttempts") ?? "4", 10);
  const round = Number.parseInt(searchParams.get("round") ?? "0", 10);
  const result = await runGemHunt(query, {
    maxAttempts: Number.isFinite(maxAttempts) ? maxAttempts : 4,
    round: Number.isFinite(round) ? round : 0,
  });

  return NextResponse.json(result);
}
