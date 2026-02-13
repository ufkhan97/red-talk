"use client";

import { useState, useRef, useCallback, useEffect } from "react";

type AppState = "idle" | "listening" | "processing" | "speaking";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface Settings {
  openaiApiKey: string;
  elevenLabsApiKey: string;
  elevenLabsVoiceId: string;
  openClawGatewayUrl: string;
  openClawAuthToken: string;
}

const DEFAULT_SETTINGS: Settings = {
  openaiApiKey: "",
  elevenLabsApiKey: "",
  elevenLabsVoiceId: "IKne3meq5aSn9XLyUdCD",
  openClawGatewayUrl: "http://localhost:18789",
  openClawAuthToken: "",
};

function loadSettings(): Settings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  const stored = localStorage.getItem("red-talk-settings");
  if (!stored) return DEFAULT_SETTINGS;
  return { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
}

function saveSettings(settings: Settings) {
  localStorage.setItem("red-talk-settings", JSON.stringify(settings));
}

export default function Home() {
  const [state, setState] = useState<AppState>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSettings(loadSettings());
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const startRecording = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm",
      });
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(100);
      setState("listening");
    } catch {
      setError("Microphone access denied. Please allow microphone access.");
    }
  }, []);

  const stopRecordingAndProcess = useCallback(async () => {
    const mediaRecorder = mediaRecorderRef.current;
    if (!mediaRecorder || mediaRecorder.state === "inactive") return;

    setState("processing");

    // Wait for recording to finish
    const audioBlob = await new Promise<Blob>((resolve) => {
      mediaRecorder.onstop = () => {
        resolve(
          new Blob(audioChunksRef.current, { type: "audio/webm" })
        );
      };
      mediaRecorder.stop();
      mediaRecorder.stream.getTracks().forEach((t) => t.stop());
    });

    try {
      // 1. Speech-to-text
      const sttForm = new FormData();
      sttForm.append("audio", audioBlob, "audio.webm");

      const sttHeaders: Record<string, string> = {};
      if (settings.openaiApiKey) {
        sttHeaders["x-openai-api-key"] = settings.openaiApiKey;
      }

      const sttRes = await fetch("/api/stt", {
        method: "POST",
        headers: sttHeaders,
        body: sttForm,
      });

      if (!sttRes.ok) {
        const err = await sttRes.json();
        throw new Error(err.error || "STT failed");
      }

      const { text: userText } = await sttRes.json();
      if (!userText?.trim()) {
        setState("idle");
        return;
      }

      const userMessage: Message = { role: "user", content: userText };
      setMessages((prev) => [...prev, userMessage]);

      // 2. Chat with OpenClaw
      const chatHeaders: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (settings.openClawAuthToken) {
        chatHeaders["x-openclaw-auth-token"] = settings.openClawAuthToken;
      }

      const chatRes = await fetch("/api/chat", {
        method: "POST",
        headers: chatHeaders,
        body: JSON.stringify({
          text: userText,
          messages: messages.concat(userMessage).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          gatewayUrl: settings.openClawGatewayUrl || undefined,
        }),
      });

      if (!chatRes.ok) {
        const err = await chatRes.json();
        throw new Error(err.error || "Chat failed");
      }

      const { text: assistantText } = await chatRes.json();
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: assistantText },
      ]);

      // 3. Text-to-speech
      const ttsHeaders: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (settings.elevenLabsApiKey) {
        ttsHeaders["x-elevenlabs-api-key"] = settings.elevenLabsApiKey;
      }

      const ttsRes = await fetch("/api/tts", {
        method: "POST",
        headers: ttsHeaders,
        body: JSON.stringify({
          text: assistantText,
          voiceId: settings.elevenLabsVoiceId || undefined,
        }),
      });

      if (!ttsRes.ok) {
        const err = await ttsRes.json();
        throw new Error(err.error || "TTS failed");
      }

      // Play the audio
      setState("speaking");
      const audioData = await ttsRes.blob();
      const audioUrl = URL.createObjectURL(audioData);
      const audio = new Audio(audioUrl);
      audioRef.current = audio;

      audio.onended = () => {
        setState("idle");
        URL.revokeObjectURL(audioUrl);
      };
      audio.onerror = () => {
        setState("idle");
        URL.revokeObjectURL(audioUrl);
      };

      await audio.play();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setState("idle");
    }
  }, [settings, messages]);

  const handlePointerDown = useCallback(() => {
    if (state === "idle") startRecording();
  }, [state, startRecording]);

  const handlePointerUp = useCallback(() => {
    if (state === "listening") stopRecordingAndProcess();
  }, [state, stopRecordingAndProcess]);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setState("idle");
  }, []);

  const updateSetting = (key: keyof Settings, value: string) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
  };

  const stateLabel: Record<AppState, string> = {
    idle: "Hold to speak",
    listening: "Listening...",
    processing: "Thinking...",
    speaking: "Speaking...",
  };

  return (
    <div className="min-h-screen flex flex-col items-center bg-[var(--bg-primary)]">
      {/* Header */}
      <header className="w-full flex items-center justify-between px-6 py-4 border-b border-white/5">
        <h1 className="text-lg font-semibold tracking-tight text-white">
          Red Talk
        </h1>
        <button
          onClick={() => setShowSettings(!showSettings)}
          className="text-sm text-[var(--text-secondary)] hover:text-white transition-colors"
        >
          {showSettings ? "Close" : "Settings"}
        </button>
      </header>

      {/* Settings Panel */}
      {showSettings && (
        <div className="w-full max-w-lg mx-auto px-6 py-4 border-b border-white/5 space-y-3">
          <SettingField
            label="OpenAI API Key"
            value={settings.openaiApiKey}
            onChange={(v) => updateSetting("openaiApiKey", v)}
            type="password"
            placeholder="sk-..."
          />
          <SettingField
            label="ElevenLabs API Key"
            value={settings.elevenLabsApiKey}
            onChange={(v) => updateSetting("elevenLabsApiKey", v)}
            type="password"
            placeholder="xi-..."
          />
          <SettingField
            label="ElevenLabs Voice ID"
            value={settings.elevenLabsVoiceId}
            onChange={(v) => updateSetting("elevenLabsVoiceId", v)}
            placeholder="IKne3meq5aSn9XLyUdCD"
          />
          <SettingField
            label="OpenClaw Gateway URL"
            value={settings.openClawGatewayUrl}
            onChange={(v) => updateSetting("openClawGatewayUrl", v)}
            placeholder="http://localhost:18789"
          />
          <SettingField
            label="OpenClaw Auth Token"
            value={settings.openClawAuthToken}
            onChange={(v) => updateSetting("openClawAuthToken", v)}
            type="password"
            placeholder="Bearer token"
          />
        </div>
      )}

      {/* Main Area */}
      <main className="flex-1 flex flex-col items-center justify-center w-full max-w-lg mx-auto px-6 py-8 gap-8">
        {/* Push-to-Talk Button */}
        <div className="relative flex items-center justify-center">
          {/* Pulse rings when listening */}
          {state === "listening" && (
            <>
              <div className="absolute w-36 h-36 rounded-full bg-red-500/20 pulse-ring" />
              <div
                className="absolute w-36 h-36 rounded-full bg-red-500/20 pulse-ring"
                style={{ animationDelay: "0.4s" }}
              />
            </>
          )}

          {/* Processing spinner */}
          {state === "processing" && (
            <div className="absolute w-36 h-36 rounded-full border-2 border-transparent border-t-red-500 spin-slow" />
          )}

          {/* Speaking wave */}
          {state === "speaking" && (
            <div className="absolute w-36 h-36 rounded-full bg-red-500/10 animate-pulse" />
          )}

          <button
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              if (state === "listening") stopRecordingAndProcess();
            }}
            onClick={() => {
              if (state === "speaking") stopSpeaking();
            }}
            disabled={state === "processing"}
            className={`
              relative z-10 w-28 h-28 rounded-full flex items-center justify-center
              transition-all duration-200 select-none touch-none
              ${
                state === "idle"
                  ? "bg-[var(--bg-tertiary)] hover:bg-red-500/20 border-2 border-white/10 hover:border-red-500/50 cursor-pointer"
                  : ""
              }
              ${
                state === "listening"
                  ? "bg-red-500 border-2 border-red-400 scale-110 shadow-[0_0_40px_var(--accent-glow)]"
                  : ""
              }
              ${
                state === "processing"
                  ? "bg-[var(--bg-tertiary)] border-2 border-white/10 cursor-wait"
                  : ""
              }
              ${
                state === "speaking"
                  ? "bg-red-500/20 border-2 border-red-500/50 cursor-pointer"
                  : ""
              }
            `}
          >
            {state === "idle" && <MicIcon className="w-8 h-8 text-white/60" />}
            {state === "listening" && (
              <MicIcon className="w-8 h-8 text-white" />
            )}
            {state === "processing" && (
              <DotsIcon className="w-8 h-8 text-white/40" />
            )}
            {state === "speaking" && (
              <StopIcon className="w-6 h-6 text-red-400" />
            )}
          </button>
        </div>

        <p className="text-sm text-[var(--text-secondary)]">
          {stateLabel[state]}
        </p>

        {/* Error */}
        {error && (
          <div className="w-full px-4 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">
            {error}
          </div>
        )}

        {/* Transcript */}
        {messages.length > 0 && (
          <div className="w-full space-y-3 max-h-[40vh] overflow-y-auto">
            {messages.map((msg, i) => (
              <div
                key={i}
                className={`px-4 py-3 rounded-lg text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-white/5 text-[var(--text-primary)] ml-8"
                    : "bg-red-500/5 border border-red-500/10 text-[var(--text-primary)] mr-8"
                }`}
              >
                <span className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                  {msg.role === "user" ? "You" : "Assistant"}
                </span>
                {msg.content}
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        )}
      </main>
    </div>
  );
}

function SettingField({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="block text-xs text-[var(--text-secondary)] mb-1">
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 bg-[var(--bg-tertiary)] border border-white/5 rounded-md text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-red-500/50"
      />
    </div>
  );
}

function MicIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
      />
    </svg>
  );
}

function DotsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <circle cx="6" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="18" cy="12" r="2" />
    </svg>
  );
}

function StopIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="currentColor"
      viewBox="0 0 24 24"
    >
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}
