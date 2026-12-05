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

interface RawRun {
  id: number;
  status: string;
  conclusion?: string | null;
  html_url: string;
  created_at: string;
  updated_at: string;
  name: string;
}

interface RawStep {
  name: string;
  status: string;
  conclusion?: string | null;
}

interface RawJob {
  id: number;
  name: string;
  status: string;
  conclusion?: string | null;
  steps?: RawStep[];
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

interface FileShaResponse {
  sha?: unknown;
}

async function readFileSha(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  path: string,
): Promise<string | undefined> {
  try {
    const res = await ghFetch(
      token,
      `/repos/${owner}/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}?ref=${encodeURIComponent(branch)}`,
      { method: 'GET' },
    );
    if (res.status === 404) return undefined;
    const json = (await res.json().catch(() => null)) as FileShaResponse | null;
    return json && typeof json.sha === 'string' ? json.sha : undefined;
  } catch {
    return undefined;
  }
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
  const apiPath = `/repos/${owner}/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}`;

  // Two attempts: a 409 means the file changed between our sha lookup and the
  // write (e.g. a second tab committed first), so refresh the sha and retry.
  for (let attempt = 0; attempt < 2; attempt++) {
    const sha = await readFileSha(token, owner, repo, branch, path);
    const body: Record<string, unknown> = {
      message,
      content: b64EncodeUtf8(content),
      branch,
    };
    if (sha) body.sha = sha;

    const res = await ghFetch(token, apiPath, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const newSha = json?.content?.sha;
      return { sha: typeof newSha === 'string' ? newSha : sha ?? '' };
    }
    if (res.status === 409 && attempt === 0) continue;
    const text = await res.text().catch(() => '');
    throw new Error(`GitHub commit failed (${res.status}): ${text.slice(0, 200)}`);
  }
  throw new Error('GitHub commit failed: the file kept changing, please try again.');
}

function b64DecodeUtf8(base64: string): string {
  const binary = atob(base64.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Read a small text file from the repo, or null when it does not exist. */
export async function getFileText(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  path: string,
): Promise<string | null> {
  const res = await ghFetch(
    token,
    `/repos/${owner}/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}?ref=${encodeURIComponent(branch)}`,
    { method: 'GET' },
  );
  if (!res.ok) return null;
  const json = (await res.json().catch(() => null)) as
    | { type?: string; content?: string; encoding?: string }
    | null;
  if (!json || json.type !== 'file' || typeof json.content !== 'string') return null;
  try {
    return b64DecodeUtf8(json.content);
  } catch {
    return null;
  }
}

export async function triggerWorkflow(
  token: string,
  owner: string,
  repo: string,
  workflow: string,
  branch: string,
  inputs?: Record<string, string>,
): Promise<void> {
  const res = await ghFetch(token, `/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(inputs ? { ref: branch, inputs } : { ref: branch }),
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
    ? (json.workflow_runs as RawRun[]).map((r) => ({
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

export interface RunStep {
  name: string;
  status: string; // queued | in_progress | completed
  conclusion: string | null;
}

export interface RunJob {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  steps: RunStep[];
}

/** Fetch the jobs (and their steps) of a workflow run so progress can be shown. */
export async function getRunJobs(
  token: string,
  owner: string,
  repo: string,
  runId: number,
): Promise<RunJob[]> {
  const res = await ghFetch(token, `/repos/${owner}/${repo}/actions/runs/${runId}/jobs?per_page=20`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Get run jobs failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  const jobs: RawJob[] = Array.isArray(json?.jobs) ? json.jobs : [];
  return jobs.map((j) => ({
    id: j.id,
    name: j.name,
    status: j.status,
    conclusion: j.conclusion ?? null,
    steps: Array.isArray(j.steps)
      ? j.steps.map((s) => ({
          name: s.name,
          status: s.status,
          conclusion: s.conclusion ?? null,
        }))
      : [],
  }));
}

/** Percent complete from the step statuses across all jobs of a run. */
export function computeRunProgress(jobs: RunJob[]): number | undefined {
  let total = 0;
  let done = 0;
  for (const job of jobs) {
    for (const step of job.steps) {
      total += 1;
      if (step.status === 'completed') done += 1;
      else if (step.status === 'in_progress') done += 0.5;
    }
  }
  if (total === 0) return undefined;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}