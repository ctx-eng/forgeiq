import { NextResponse } from "next/server";
import { z } from "zod";
import { getForgeIQApi } from "@/lib/forgeiq-api";

const requestSchema = z.object({
  pullRequestId: z.string().min(1).max(80),
  findingId: z.string().min(1).max(120).nullable().optional(),
  question: z.string().trim().min(2, "Ask a question first").max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(8000),
      })
    )
    .max(20)
    .optional(),
});

export async function POST(request: Request) {
  const api = getForgeIQApi();

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid assistant request." },
      { status: 400 }
    );
  }

  const { pullRequestId, findingId, question, history } = parsed.data;
  const response = await api.answerAssistant({
    pullRequestId,
    findingId: findingId ?? null,
    question,
    history: history ?? [],
  });

  return NextResponse.json(response, { headers: { "Cache-Control": "no-store" } });
}
