import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const apiKey =
    req.headers.get("x-openai-api-key") || process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "OpenAI API key not configured" },
      { status: 400 }
    );
  }

  const formData = await req.formData();
  const audio = formData.get("audio") as Blob | null;

  if (!audio) {
    return NextResponse.json(
      { error: "No audio provided" },
      { status: 400 }
    );
  }

  const whisperForm = new FormData();
  whisperForm.append("file", audio, "audio.webm");
  whisperForm.append("model", "whisper-1");

  const response = await fetch(
    "https://api.openai.com/v1/audio/transcriptions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: whisperForm,
    }
  );

  if (!response.ok) {
    const err = await response.text();
    return NextResponse.json(
      { error: `Whisper API error: ${err}` },
      { status: response.status }
    );
  }

  const data = await response.json();
  return NextResponse.json({ text: data.text });
}
