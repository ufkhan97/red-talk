# Red Talk

Push-to-talk voice interface for OpenClaw AI assistants.

## How it works

1. Hold the button and speak
2. Audio → OpenAI Whisper (speech-to-text)
3. Text → OpenClaw gateway (AI response)
4. Response → ElevenLabs (text-to-speech)
5. Audio plays back in browser

## Setup

```bash
npm install
cp .env.example .env.local
# Fill in your API keys in .env.local
npm run dev
```

Open http://localhost:3000. You can also configure API keys via the Settings panel in the UI.

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `OPENAI_API_KEY` | OpenAI API key for Whisper STT | — |
| `ELEVENLABS_API_KEY` | ElevenLabs API key for TTS | — |
| `ELEVENLABS_VOICE_ID` | ElevenLabs voice ID | `IKne3meq5aSn9XLyUdCD` |
| `OPENCLAW_GATEWAY_URL` | OpenClaw gateway base URL | `http://localhost:18789` |
| `OPENCLAW_AUTH_TOKEN` | OpenClaw auth token | — |

## Tech Stack

- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS v4
