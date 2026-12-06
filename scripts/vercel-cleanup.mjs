// Deletes old Vercel deployments so the team stays under the free plan's 10 GB Deployment Storage.
// Every deployment carries the whole site (about 250 MB with all edition graphics), so ~35 fill it.
//
// Keeps: the live production deployment, the newest KEEP_PROD other production deployments (for a
// quick rollback), previews of branches with an open pull request, and anything younger than
// MIN_AGE_HOURS (a build still in use). Deletes every other deployment.
//
// Env: VERCEL_TOKEN (required), VERCEL_PROJECT_ID, VERCEL_TEAM_ID, KEEP_PROD (default 3),
// MIN_AGE_HOURS (default 24), OPEN_BRANCHES (newline-separated), DRY_RUN ("true" only lists).
// Run: node scripts/vercel-cleanup.mjs

const token = process.env.VERCEL_TOKEN;
if (!token) {
  console.error('VERCEL_TOKEN is not set. Add it as a repository secret (Settings → Secrets and variables → Actions).');
  process.exit(1);
}
const projectId = process.env.VERCEL_PROJECT_ID || 'prj_nX9YsIGnI5auJhvptfxeQu9LzkP4';
const teamId = process.env.VERCEL_TEAM_ID || 'team_YrmDtIpubtgfCzHspaHXY9o4';
const keepProd = Number(process.env.KEEP_PROD ?? 3);
const minAgeMs = Number(process.env.MIN_AGE_HOURS ?? 24) * 3600e3;
const dryRun = process.env.DRY_RUN === 'true';
const openBranches = new Set((process.env.OPEN_BRANCHES || '').split('\n').map((s) => s.trim()).filter(Boolean));

const api = async (path, init = {}) => {
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`https://api.vercel.com${path}${sep}teamId=${teamId}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
};

const project = await api(`/v9/projects/${projectId}`);
const liveId = project.targets?.production?.id;
if (!liveId) throw new Error('Could not find the live production deployment; stopping without deleting anything.');

// All deployments, newest first.
const all = [];
let until;
for (;;) {
  const page = await api(`/v6/deployments?projectId=${projectId}&limit=100${until ? `&until=${until}` : ''}`);
  all.push(...page.deployments);
  if (!page.pagination?.next) break;
  until = page.pagination.next;
}
all.sort((a, b) => b.created - a.created);

const now = Date.now();
let prodKept = 0;
const keep = [];
const remove = [];
for (const d of all) {
  const branch = d.meta?.githubCommitRef || '';
  const label = `${d.uid} ${new Date(d.created).toISOString().slice(0, 16)} ${d.target || 'preview'} ${branch}`;
  let reason = '';
  if (d.uid === liveId) reason = 'live';
  else if (now - d.created < minAgeMs) reason = 'recent';
  else if (d.target === 'production' && d.state === 'READY' && prodKept < keepProd) {
    prodKept++;
    reason = 'rollback';
  } else if (d.target !== 'production' && openBranches.has(branch)) reason = 'open PR';
  (reason ? keep : remove).push(reason ? `${label} (${reason})` : label);
  if (!reason) d._delete = true;
}

console.log(`Found ${all.length} deployments. Keeping ${keep.length}, ${dryRun ? 'would delete' : 'deleting'} ${remove.length}.`);
keep.forEach((k) => console.log(`keep    ${k}`));
let deleted = 0;
let failed = 0;
for (const d of all.filter((x) => x._delete)) {
  if (dryRun) {
    console.log(`would delete ${d.uid} ${d.target || 'preview'} ${d.meta?.githubCommitRef || ''}`);
    continue;
  }
  try {
    await api(`/v13/deployments/${d.uid}`, { method: 'DELETE' });
    deleted++;
    console.log(`deleted ${d.uid} ${d.target || 'preview'} ${d.meta?.githubCommitRef || ''}`);
  } catch (e) {
    failed++;
    console.log(`could not delete ${d.uid}: ${e.message}`);
  }
}

const summary = dryRun
  ? `Only listed: ${remove.length} deployments would be deleted, ${keep.length} kept.`
  : `Deleted ${deleted} deployments (${failed} failed); kept ${keep.length}: the live one, ${prodKept} for rollback, open pull requests and anything under ${minAgeMs / 3600e3} hours old.`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Vercel deployment cleanup\n${summary}\n`);
}
if (failed) process.exit(1);
