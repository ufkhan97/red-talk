import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { text } = body;

  const apiKey =
    req.headers.get("x-elevenlabs-api-key") || process.env.ELEVENLABS_API_KEY;
  const voiceId =
    body.voiceId || process.env.ELEVENLABS_VOICE_ID || "IKne3meq5aSn9XLyUdCD";

  if (!apiKey) {
    return NextResponse.json(
      { error: "ElevenLabs API key not configured" },
      { status: 400 }
    );
  }

  if (!text) {
    return NextResponse.json({ error: "No text provided" }, { status: 400 });
  }

  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": apiKey,
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_monolingual_v1",
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
      }),
    }
  );

  if (!response.ok) {
    const err = await response.text();
    return NextResponse.json(
      { error: `ElevenLabs API error: ${err}` },
      { status: response.status }
    );
  }

  // Stream the audio back
  return new NextResponse(response.body, {
    headers: {
      "Content-Type": "audio/mpeg",
      "Transfer-Encoding": "chunked",
    },
  });
}
