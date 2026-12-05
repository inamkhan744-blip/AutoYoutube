export interface GitHubRepo {
  owner: string;
  repo: string;
}

export function parseRepo(input: string): GitHubRepo | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  return { owner: parts[0], repo: parts[1] };
}

export function b64EncodeUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function headers(token: string): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function ghFetch(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { ...headers(token), ...(init.headers || {}) },
  });
}

export interface WorkflowRun {
  id: number;
  status: string; // queued | in_progress | completed
  conclusion: string | null;
  html_url: string;
  created_at: string;
  updated_at: string;
  name: string;
}

export async function commitFile(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  path: string,
  content: string,
  message: string,
): Promise<{ sha: string }> {
  // Look up existing sha (if file exists) so we can update it.
  // GET the current file details first; a 404 means the file does not exist yet.
  let sha: string | undefined;
  try {
    const res = await ghFetch(token, `/repos/${owner}/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}?ref=${encodeURIComponent(branch)}`, {
      method: 'GET',
    });
    if (res.status !== 404) {
      let json: any = null;
      try {
        json = await res.json();
      } catch {
        json = null;
      }
      if (json && typeof json.sha === 'string') sha = json.sha;
    }
  } catch {
    // ignore; treat as new file
  }

  const body: Record<string, unknown> = {
    message,
    content: b64EncodeUtf8(content),
    branch,
  };
  if (sha) body.sha = sha;

  const res = await ghFetch(token, `/repos/${owner}/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`GitHub commit failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  return { sha: json?.content?.sha ?? sha ?? '' };
}

export async function triggerWorkflow(
  token: string,
  owner: string,
  repo: string,
  workflow: string,
  branch: string,
): Promise<void> {
  const res = await ghFetch(token, `/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: branch }),
  });
  if (res.status !== 204) {
    const text = await res.text().catch(() => '');
    throw new Error(`Workflow dispatch failed (${res.status}): ${text.slice(0, 200)}`);
  }
}

export async function listRecentRuns(
  token: string,
  owner: string,
  repo: string,
  workflow: string,
  branch: string,
  sinceIso: string,
): Promise<WorkflowRun[]> {
  const res = await ghFetch(
    token,
    `/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflow)}/runs?branch=${encodeURIComponent(branch)}&per_page=10`,
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`List runs failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  const runs: WorkflowRun[] = Array.isArray(json?.workflow_runs)
    ? json.workflow_runs.map((r: any) => ({
        id: r.id,
        status: r.status,
        conclusion: r.conclusion ?? null,
        html_url: r.html_url,
        created_at: r.created_at,
        updated_at: r.updated_at,
        name: r.name,
      }))
    : [];
  const since = new Date(sinceIso).getTime();
  return runs.filter((r) => new Date(r.created_at).getTime() >= since - 30_000);
}

export async function getRun(
  token: string,
  owner: string,
  repo: string,
  runId: number,
): Promise<WorkflowRun> {
  const res = await ghFetch(token, `/repos/${owner}/${repo}/actions/runs/${runId}`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Get run failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const r = await res.json();
  return {
    id: r.id,
    status: r.status,
    conclusion: r.conclusion ?? null,
    html_url: r.html_url,
    created_at: r.created_at,
    updated_at: r.updated_at,
    name: r.name,
  };
}

export async function getRepoInfo(token: string, owner: string, repo: string): Promise<{ default_branch: string; html_url: string }> {
  const res = await ghFetch(token, `/repos/${owner}/${repo}`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Repo check failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const r = await res.json();
  return { default_branch: r.default_branch, html_url: r.html_url };
}

export function renderStatusToVideoStatus(run: WorkflowRun): { renderStatus: 'queued' | 'in_progress' | 'completed' | 'failed'; done: boolean } {
  if (run.status !== 'completed') {
    return { renderStatus: run.status === 'in_progress' ? 'in_progress' : 'queued', done: false };
  }
  if (run.conclusion === 'success') return { renderStatus: 'completed', done: true };
  return { renderStatus: 'failed', done: true };
}