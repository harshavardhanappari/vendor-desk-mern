
const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

async function json(res) {
  let body = {};
  try {
    body = await res.json();
  } catch {
    // Not JSON
  }

  if (!res.ok) {
    throw new Error(body.error || `Request failed (${res.status})`);
  }

  return body;
}

export const api = {
  samples: () => fetch(`${API_BASE_URL}/api/samples`).then(json),

  rules: () => fetch(`${API_BASE_URL}/api/rules`).then(json),

  runs: () => fetch(`${API_BASE_URL}/api/runs`).then(json),

  run: (id) => fetch(`${API_BASE_URL}/api/runs/${id}`).then(json),

  reset: () =>
    fetch(`${API_BASE_URL}/api/runs`, {
      method: "DELETE",
    }).then(json),

  review: (id, action, note) =>
    fetch(`${API_BASE_URL}/api/runs/${id}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, note }),
    }).then(json),

  extract: (files) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("files", f));

    return fetch(`${API_BASE_URL}/api/extract`, {
      method: "POST",
      body: fd,
    }).then(json);
  },
};

// Reads the NDJSON stream from POST /api/runs
export async function streamRun(submission, parentId, onEvent) {
  const res = await fetch(`${API_BASE_URL}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ submission, parentId }),
  });

  if (!res.ok || !res.body) {
    throw new Error(
      (await res.text()) || "Could not start the review."
    );
  }

  const reader = res.body.getReader();
  const dec = new TextDecoder();

  let buf = "";

  for (;;) {
    const { done, value } = await reader.read();

    if (done) break;

    buf += dec.decode(value, { stream: true });

    const lines = buf.split("\n");
    buf = lines.pop() ?? "";

    for (const line of lines.filter(Boolean)) {
      onEvent(JSON.parse(line));
    }
  }

  if (buf.trim()) {
    onEvent(JSON.parse(buf));
  }
}
