import { NextResponse } from "next/server";

/** Allow long AssemblyAI polling + Claude on Vercel (requires plan that supports the duration). */
export const maxDuration = 300;

const ASSEMBLYAI_BASE = "https://api.assemblyai.com/v2";
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

/** AssemblyAI transcription config; `speech_models` in the request body is derived from this. */
const TRANSCRIPTION_CONFIG = {
  speech_model: "universal-2",
};

const SYSTEM_PROMPT =
  "You are a call quality analyst. Analyze the following sales call transcript and provide: 1) An overall score out of 100, 2) A breakdown of strengths, 3) A breakdown of areas for improvement, 4) Any critical issues or policy violations. Be specific and reference actual moments from the call.";

/** Override with ANTHROPIC_MODEL in env if your account uses a different ID. */
const ANTHROPIC_MODEL =
  process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5-20251001";

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_MS = 30 * 60 * 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMp3File(file) {
  if (!file || typeof file.name !== "string") return false;
  if (file.name.toLowerCase().endsWith(".mp3")) return true;
  return (
    file.type === "audio/mpeg" ||
    file.type === "audio/mp3" ||
    file.type === ""
  );
}

async function uploadAudioToAssemblyAI(apiKey, arrayBuffer) {
  const res = await fetch(`${ASSEMBLYAI_BASE}/upload`, {
    method: "POST",
    headers: {
      authorization: apiKey,
      "content-type": "application/octet-stream",
    },
    body: arrayBuffer,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `AssemblyAI upload failed (${res.status}): ${errText || res.statusText}`,
    );
  }
  const data = await res.json();
  if (!data.upload_url) {
    throw new Error("AssemblyAI upload did not return upload_url");
  }
  return data.upload_url;
}

async function createTranscriptJob(apiKey, audioUrl) {
  const res = await fetch(`${ASSEMBLYAI_BASE}/transcript`, {
    method: "POST",
    headers: {
      authorization: apiKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      audio_url: audioUrl,
      speech_models: [TRANSCRIPTION_CONFIG.speech_model],
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `AssemblyAI transcript create failed (${res.status}): ${errText || res.statusText}`,
    );
  }
  const data = await res.json();
  if (!data.id) {
    throw new Error("AssemblyAI did not return transcript id");
  }
  return data.id;
}

async function waitForTranscript(apiKey, transcriptId) {
  const started = Date.now();
  while (Date.now() - started < MAX_POLL_MS) {
    const res = await fetch(`${ASSEMBLYAI_BASE}/transcript/${transcriptId}`, {
      headers: { authorization: apiKey },
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(
        `AssemblyAI poll failed (${res.status}): ${errText || res.statusText}`,
      );
    }
    const data = await res.json();
    if (data.status === "completed") {
      return data.text ?? "";
    }
    if (data.status === "error") {
      throw new Error(
        data.error || data.error_message || "AssemblyAI transcription error",
      );
    }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error("Transcription timed out waiting for AssemblyAI");
}

async function analyzeWithClaude(apiKey, agentName, transcript) {
  const userContent = `Agent name: ${agentName || "(not provided)"}\n\nTranscript:\n\n${transcript}`;

  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL,
      max_tokens: 8192,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userContent }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Anthropic API failed (${res.status}): ${errText || res.statusText}`,
    );
  }

  const data = await res.json();
  const textBlocks =
    data.content?.filter((b) => b.type === "text").map((b) => b.text) ?? [];
  return textBlocks.join("\n").trim();
}

export async function POST(request) {
  const assemblyKey = process.env.ASSEMBLYAI_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;

  if (!assemblyKey) {
    return NextResponse.json(
      { error: "ASSEMBLYAI_API_KEY is not configured" },
      { status: 500 },
    );
  }
  if (!anthropicKey) {
    return NextResponse.json(
      { error: "ANTHROPIC_API_KEY is not configured" },
      { status: 500 },
    );
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid multipart body" },
      { status: 400 },
    );
  }

  const agentNameRaw = formData.get("agentName");
  const agentName =
    typeof agentNameRaw === "string"
      ? agentNameRaw.trim()
      : agentNameRaw != null
        ? String(agentNameRaw).trim()
        : "";

  const file = formData.get("file");
  if (!file || typeof file.arrayBuffer !== "function") {
    return NextResponse.json(
      { error: "Missing file field (MP3)" },
      { status: 400 },
    );
  }

  if (!isMp3File(file)) {
    return NextResponse.json(
      { error: "Only MP3 files are accepted" },
      { status: 400 },
    );
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      return NextResponse.json({ error: "Empty file" }, { status: 400 });
    }

    const uploadUrl = await uploadAudioToAssemblyAI(assemblyKey, arrayBuffer);
    const transcriptId = await createTranscriptJob(assemblyKey, uploadUrl);
    const transcript = await waitForTranscript(assemblyKey, transcriptId);
    const analysis = await analyzeWithClaude(
      anthropicKey,
      agentName,
      transcript,
    );

    return NextResponse.json({
      agentName,
      transcript,
      analysis,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Analysis failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
