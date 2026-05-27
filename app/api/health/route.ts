import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    ok: true,
    service: "hidden-gem",
    time: new Date().toISOString(),
  });
}
