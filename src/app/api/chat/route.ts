import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { text, messages = [] } = body;

  const gatewayUrl =
    body.gatewayUrl || process.env.OPENCLAW_GATEWAY_URL || "http://localhost:18789";
  const authToken =
    req.headers.get("x-openclaw-auth-token") || process.env.OPENCLAW_AUTH_TOKEN;

  if (!text) {
    return NextResponse.json({ error: "No text provided" }, { status: 400 });
  }

  const chatMessages = [
    ...messages,
    { role: "user", content: text },
  ];

  const response = await fetch(`${gatewayUrl}/api/v1/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: JSON.stringify({ messages: chatMessages }),
  });

  if (!response.ok) {
    const err = await response.text();
    return NextResponse.json(
      { error: `OpenClaw API error: ${err}` },
      { status: response.status }
    );
  }

  const data = await response.json();
  // Support both { message: { content } } and { content } response shapes
  const content =
    data.message?.content ?? data.choices?.[0]?.message?.content ?? data.content ?? "";

  return NextResponse.json({ text: content });
}
