"use client";

import { useState } from "react";

export default function Home() {
  const [agentName, setAgentName] = useState("");
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [transcript, setTranscript] = useState(null);
  const [analysis, setAnalysis] = useState(null);

  function handleFileChange(e) {
    const f = e.target.files?.[0];
    if (!f) {
      setFile(null);
      return;
    }
    if (f.type !== "audio/mpeg" && !f.name.toLowerCase().endsWith(".mp3")) {
      e.target.value = "";
      setFile(null);
      return;
    }
    setFile(f);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setTranscript(null);
    setAnalysis(null);

    if (!file) {
      setError("Please select an MP3 file.");
      return;
    }

    const formData = new FormData();
    formData.append("agentName", agentName.trim());
    formData.append("file", file);

    setLoading(true);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(
          typeof data.error === "string"
            ? data.error
            : "Something went wrong. Please try again.",
        );
        return;
      }

      if (typeof data.transcript === "string") {
        setTranscript(data.transcript);
      }
      if (typeof data.analysis === "string") {
        setAnalysis(data.analysis);
      }
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6 lg:px-8">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Call Review Tool
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Upload a call recording and enter the agent name to analyze.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-8 space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div>
            <label
              htmlFor="agent-name"
              className="block text-sm font-medium text-slate-700"
            >
              Agent name
            </label>
            <input
              id="agent-name"
              type="text"
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              placeholder="e.g. Jordan Smith"
              autoComplete="off"
              disabled={loading}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Call recording (MP3)
            </label>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <label
                className={`inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 ${loading ? "pointer-events-none opacity-50" : ""}`}
              >
                Choose MP3
                <input
                  type="file"
                  accept=".mp3,audio/mpeg"
                  onChange={handleFileChange}
                  disabled={loading}
                  className="sr-only"
                />
              </label>
              <span className="text-sm text-slate-500">
                {file ? file.name : "No file selected"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">MP3 files only.</p>
          </div>

          <div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              Analyze Call
            </button>
          </div>
        </form>

        <section className="mt-10 rounded-xl border border-dashed border-slate-200 bg-white p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Results
          </h2>

          {loading && (
            <p className="mt-4 text-sm font-medium text-slate-700">
              Analyzing call, please wait...
            </p>
          )}

          {error && !loading && (
            <div
              className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              role="alert"
            >
              {error}
            </div>
          )}

          {!loading && !error && transcript === null && analysis === null && (
            <p className="mt-4 text-sm text-slate-500">
              Run an analysis to see the transcript and report here.
            </p>
          )}

          {!loading && transcript !== null && (
            <div className="mt-6">
              <h3 className="text-sm font-semibold text-slate-800">
                Transcript
              </h3>
              <div className="mt-2 max-h-80 overflow-y-auto rounded-lg border border-slate-100 bg-slate-50/80 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                {transcript || (
                  <span className="text-slate-500">(No transcript text)</span>
                )}
              </div>
            </div>
          )}

          {!loading && analysis !== null && (
            <div className="mt-6">
              <h3 className="text-sm font-semibold text-slate-800">
                Analysis report
              </h3>
              <div className="mt-2 rounded-lg border border-slate-100 bg-slate-50/80 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                {analysis || (
                  <span className="text-slate-500">(No analysis returned)</span>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
