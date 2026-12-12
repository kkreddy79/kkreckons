"use client";

import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import { bandName, stressBand } from "@/lib/stressBand";
import WatchList from "@/components/WatchList";
import type { Watch } from "@/lib/watch";
import DrawdownCard from "@/components/DrawdownCard";
import type { Drawdowns } from "@/lib/drawdowns";
import s from "./StressIndex.module.css";
import { LIMITED, STRESS_BASES } from "@/lib/stress";

/* Live data published every weekday after the US close by github.com/kkreddy79/ai-implosion.
   The page is normally rendered on the server with this data (see app/ai-stress-index/page.tsx);
   the browser only fetches it when the server couldn't. */

/* Tries each source in turn and returns the first JSON that loads; throws the first error if none do. */
async function loadJson<T>(file: string, t: number): Promise<T> {
  let first: Error | null = null;
  for (const base of STRESS_BASES) {
    try {
      const r = await fetch(`${base}/${file}?t=${t}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as T;
    } catch (e) { first ??= e as Error; }
  }
  throw first;
}

type Spark = { date: string; stress: number | null };
type Factor = {
  name: string; col: string; pillar: string; weight: number; type: "DD" | "LVL"; source?: string;
  ref: number | null; current: number | null; move: number | null;
  calm: number; trigger: number; wcalm: number | null; wtrig: number | null;
  levelStress: number; widenStress: number | null; stress: number; status: string;
  lastDate?: string; stale?: boolean; rationale?: string; descriptor?: string; points: number; maxPoints: number;
  prevStress?: number | null; spark?: Spark[];
  plus10: { kind: "price"; drawdown: number; price: number } | { kind: "spread"; bp: number; via: string } | null;
};
type Pillars = { Equity: number | null; Financing: number | null; Credit: number | null };
export type Data = {
  asOf: string; generatedAt: string; score: number | null; factorCount: number;
  prevDate?: string | null; prevScore?: number | null; pillars?: Pillars; prevPillars?: Pillars | null;
  levels: { level: string; firstDate: string | null; active: boolean; paused?: boolean; streakStart?: string | null }[];
  shock?: { active: boolean; threshold: number; lastDate: string | null; daysLastYear: number };
  scoreRange?: { tight: number | null; loose: number | null; pct: number };
  exitRule?: { rebound: number; recoveryMode?: boolean; currentRebound?: number };
  factors: Factor[];
  history: { date: string; equity: number | null; financing: number | null; credit: number | null; score: number | null }[];
  weekly: { weekEnding: string; high: number | null }[];
  notes?: string[]; editorNote?: string;
  model?: { version: string; changed: string; note?: string; changelog: { version: string; date: string; note: string }[] };
};
export type Backtest = {
  dataStart: string; dataEnd: string; firstScored: string; scoredDays: number;
  episodes: { name: string; description: string; from?: string; to?: string; ndxPeak: string; ndxTrough: string; ndxDrawdown: number; maxScore: number | null;
    levels: { level: string; date: string | null; daysFromPeak: number | null }[]; dataQuality?: string; standInShare?: number; shockDate?: string | null }[];
  outsideEpisodes: { level: string; date: string; days: number; score: number }[];
  comparison?: { name: string; outsideByLevel: number[]; episodes: { name: string; levels: { date: string | null }[] }[] }[];
  alertOutcomes?: { level: string; date: string; fwdWorst: number; kind: "during" | "followed" | "false"; complete: boolean }[];
  nasdaqDeclines?: { from: string; to: string; worst: number; alerted: boolean; firstAlert: string | null; firstShock?: string | null }[];
  alertEpisodes?: AlertEp[];
  shockEpisodes?: AlertEp[];
  episodeRule?: { mergeDays: number; horizonDays: number; fall: number; bear: number; exitRebound: number; shockScore: number };
  ladderBreaks?: { episode: string; kind: "order" | "skipped"; fired: string; before?: string; missing?: string; firedDate?: string; laterDate?: string }[];
  outOfSample?: { from: string | null; alerts: AlertEp[]; shocks: AlertEp[] };
  spreadStandIn?: { cols: string[]; label: string; until: string | null; weight: number; calibration?: string };
  spliceStability?: { days: number; moved: { episode: string; level: string; date: string | null; shifted: string | null }[]; latestScore: number | null };
  outcomeRule?: { horizonDays: number; fall: number };
  sensitivity?: { name: string; latestScore: number | null; l4Episodes: string[]; outsideByLevel: number[] }[];
};
type AlertEp = {
  start: string; end: string; tradingDays: number; ndxFromHighAtStart: number; daysFromPeak: number | null;
  fwdWorst: number; verdict: "early" | "confirm" | "false"; complete: boolean; inWindow: string | null;
  maxLevel?: number; maxScore?: number;
};
const VERDICT: Record<AlertEp["verdict"], string> = { early: "Early warning", confirm: "Late confirmation", false: "False alarm" };

// Formal alert names. L1 is "Stress Watch" so it is not confused with the "Elevated" stress band.
const ALERTS: Record<string, string> = { L1: "Stress Watch", L2: "Financing Strain", L3: "Broad Correction", L4: "Systemic Dislocation" };
// What each alert means, for the banner beside the score (same rules as "Exact rules, thresholds and data sources").
const ALERT_RULE: Record<string, string> = {
  L1: "The index has been 50 or above for 5 straight trading days.",
  L2: "The index is 60 or above with private-credit or CCC stress, for 5 straight trading days.",
  L3: "The index is 70 or above with semiconductors and the AI ETF deep in drawdown, for 5 straight trading days.",
  L4: "The index is 75 or above, the Nasdaq-100 is down 25% and credit stress is severe, for 5 straight trading days.",
};
const ALERT_KIND: Record<string, string> = { L1: "an early warning", L2: "an early warning", L3: "confirms damage already under way", L4: "confirms damage already under way" };
const PILLAR: Record<string, string> = { Equity: "AI equities", Financing: "AI financing", Credit: "Credit markets" };
const PILLAR_KEYS = ["Equity", "Financing", "Credit"] as const;
const SHORT: Record<string, string> = {
  NDX: "Nasdaq-100", SOX: "Semiconductors", AIQ: "AI & tech ETF", DTCR: "Data-center ETF", BBB: "BBB credit spreads",
  CCC: "CCC credit spreads", BIZD: "Listed BDCs", BKLN: "Leveraged loans", HY: "High-yield spreads",
};
// Which gauges measure AI exposure directly, and which are broad-market proxies (they move with the
// whole market or all borrowers, not only AI). Shown beside each gauge so stress isn't misattributed to AI.
const KIND: Record<string, "AI-specific" | "Broad-market proxy"> = {
  SOX: "AI-specific", AIQ: "AI-specific", DTCR: "AI-specific",
  NDX: "Broad-market proxy", BIZD: "Broad-market proxy", BKLN: "Broad-market proxy", BBB: "Broad-market proxy", CCC: "Broad-market proxy", HY: "Broad-market proxy",
};
function KindTag({ col }: { col: string }) {
  const k = KIND[col];
  return k ? <em className={k === "AI-specific" ? s.kindAi : s.kindBroad}>{k}</em> : null;
}
// Slate follows the theme (dark ink on light, light ink on dark, see StressIndex.module.css); the band fills read on both.
const C = { red: "#DC2626", orangeRed: "#EA580C", green: "#16A34A", amber: "#F59E0B", indigo: "#4F46E5", teal: "#0D9488", slate: "var(--si-ink)" };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const longDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MON[m - 1]} ${y}`;
};
const shortDate = (iso: string) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${MON[m - 1]}`; };
const num = (v: number, dp = 2) => v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const pct = (v: number, dp = 0) => `${(v * 100).toFixed(dp)}%`;
const s100 = (x: number) => Math.round(x * 100); // gauge stress as a 0–100 score
// Stress bands describe the index reading (0–100).
const band = (v: number | null) => (v == null ? "—" : bandName(v));
// One colour scale for every reading: the index and each gauge's 0–100 stress score.
const bandColor = (v: number | null) => (v == null ? C.slate : stressBand(v)[2]);
const stressColor = (x: number) => bandColor(x * 100);
// Darker shades of the same bands for text and white-on-colour badges: the fill colours above fall
// below WCAG AA contrast (4.5:1) as text on white. Fills (bars, swatches, chart) keep the bright shades.
// In dark mode these switch to lighter shades of the same bands (StressIndex.module.css).
const TEXT = { red: "var(--si-band-red)", orangeRed: "var(--si-band-orange)", green: "var(--si-band-green)", amber: "var(--si-band-amber)" };
// White-on-colour badges keep the darker shades (lib/stressBands.mjs) in both themes.
const badgeBg = (v: number | null) => (v == null ? "#1E293B" : stressBand(v)[3]);
const BAND_TEXT: Record<string, string> = { Critical: TEXT.red, Severe: TEXT.orangeRed, Elevated: TEXT.amber, Normal: TEXT.green };
const bandText = (v: number | null) => (v == null ? C.slate : BAND_TEXT[bandName(v)]);
const stressText = (x: number) => bandText(x * 100);
// The same bands label the index and every gauge score.
const gaugeWord = (x: number) => band(s100(x));
const an = (n: number) => (/^(8|11|18)/.test(String(n)) ? "an" : "a");
const sourceLink = (src?: string) => {
  if (!src) return null;
  const [kind, id] = src.split(" ");
  if (kind === "FRED") return { label: `FRED ${id}`, url: `https://fred.stlouisfed.org/series/${id}` };
  return { label: `Yahoo Finance ${id}`, url: `https://finance.yahoo.com/quote/${encodeURIComponent(id)}` };
};
const area = (col: string) => (["NDX", "SOX", "AIQ"].includes(col) ? "AI stocks" : col === "DTCR" ? "AI infrastructure" : "credit");
const weekdaysBetween = (a: string, b: string) => {
  let n = 0; const d = new Date(`${a}T00:00:00Z`); const end = new Date(`${b}T00:00:00Z`);
  while (d < end) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6 !== 0) n++; }
  return n;
};

function direction(f: Factor) {
  if (f.prevStress == null) return { label: "No prior reading", cls: s.flat, arrow: "" };
  const dlt = f.stress - f.prevStress;
  if (dlt > 0.005) return { label: "Stress rising", cls: s.worse, arrow: "▲" };
  if (dlt < -0.005) return { label: "Stress easing", cls: s.better, arrow: "▼" };
  return { label: "Unchanged", cls: s.flat, arrow: "●" };
}

/* ---------- Layer 1 ---------- */
function Meter({ score }: { score: number | null }) {
  const v = Math.max(0, Math.min(100, score ?? 0));
  return (
    <div className={s.meter} role="img" aria-label={`Index ${score ?? "n/a"} on a 0 to 100 scale`}>
      <div className={s.meterBar}>
        <span style={{ background: "#BBF7D0" }} /><span style={{ background: "#FDE68A" }} /><span style={{ background: "#FDBA74" }} /><span style={{ background: "#FCA5A5" }} />
        <i style={{ left: `${v}%` }} />
      </div>
      <div className={s.meterLabels}>
        {[["Normal", "0–24"], ["Elevated", "25–49"], ["Severe", "50–74"], ["Critical", "75–100"]].map(([n, r]) => (
          <span key={n} className={score != null && band(score) === n ? s.meterOn : undefined}>{n}<small>{r}</small></span>
        ))}
      </div>
    </div>
  );
}

function hook(d: Data) {
  const top = [...d.factors].sort((a, b) => b.stress - a.stress)[0];
  const hot = d.factors.filter((f) => f.stress >= 0.5).length;
  const sc = d.score ?? 0;
  if (top && top.stress >= 0.75 && sc < 50)
    return { head: `${sc < 25 ? "Calm" : "Elevated"} index. Stressed ${area(top.col)}.`, line: `Overall stress is ${band(d.score).toLowerCase()}, but one ${area(top.col) === "credit" ? "credit " : ""}gauge is flashing a warning.` };
  if (sc >= 50) return { head: "Stress is spreading.", line: `${hot} of ${d.factorCount} gauges score 50 or more out of 100.` };
  if (hot === 0) return { head: "Calm across the board.", line: "No gauge scores above 50 out of 100." };
  return { head: "Pockets of stress.", line: `${hot} of ${d.factorCount} gauges score 50 or more out of 100, but the index stays ${band(d.score).toLowerCase()}.` };
}

// Why a stressed gauge matters when the rest of the index is calm.
const CONTRAST: Record<string, string> = {
  CCC: "The broad picture is calm; the weakest borrowers are not.",
  HY: "Stocks may be calm, but junk-bond lenders are getting cautious.",
  BBB: "Even investment-grade borrowers are paying more to borrow.",
  BIZD: "The broad picture is calm; listed private-credit lenders are not.",
  BKLN: "The broad picture is calm; the loan market behind riskier companies is not.",
  DTCR: "The broad picture is calm; the physical AI build-out is under pressure.",
  SOX: "The broad picture is calm; chip stocks are not.",
  NDX: "Credit is calm, but the large-cap tech benchmark is under real pressure.",
  AIQ: "Credit is calm, but AI-focused stocks are under real pressure.",
};

function todaysRead(d: Data) {
  const top = [...d.factors].sort((a, b) => b.stress - a.stress)[0];
  const movers = d.factors.filter((f) => f.prevStress != null).map((f) => ({ f, dlt: f.stress - (f.prevStress ?? 0) }))
    .filter((m) => Math.abs(m.dlt) >= 0.01 && m.f.col !== top?.col).sort((a, b) => Math.abs(b.dlt) - Math.abs(a.dlt));
  const sc = d.score, ch = d.prevScore != null && sc != null ? sc - d.prevScore : null;
  const m = movers[0];
  const verb = ch == null ? `The index is at ${sc}` : ch < 0 ? `The index eased to ${sc}` : ch > 0 ? `The index rose to ${sc}` : `The index held at ${sc}`;
  const why = m ? ` as ${SHORT[m.f.col]} stress ${m.dlt > 0 ? "rose" : "fell"} ${Math.abs(s100(m.dlt))} points` : "";
  const concentrated = top && top.stress >= 0.75 && (sc ?? 0) < 50;
  if (concentrated && top) return `${verb}${why}, but ${SHORT[top.col]} remain at ${s100(top.stress)}/100. ${CONTRAST[top.col] ?? ""}`;
  if ((sc ?? 0) >= 50) return `${verb}${why}. Stress is no longer confined to one corner of the market.`;
  return `${verb}${why}. No single gauge is flashing a warning.`;
}

/* ---------- Layer 2 ---------- */
function Sparkline({ data }: { data: Spark[] }) {
  const W = 600, H = 70, P = 4;
  const pts = data.map((p, i) => ({ x: P + (i / Math.max(1, data.length - 1)) * (W - 2 * P), y: p.stress == null ? null : P + (1 - p.stress) * (H - 2 * P) }));
  let path = "", pen = false;
  pts.forEach((p) => { if (p.y == null) { pen = false; return; } path += `${pen ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)} `; pen = true; });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.spark} preserveAspectRatio="none" role="img" aria-label="Stress score over the last 52 weeks">
      <line x1={P} x2={W - P} y1={H / 2} y2={H / 2} stroke="var(--si-grid)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      <path d={path} fill="none" stroke={C.indigo} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function plus10(f: Factor) {
  const p = f.plus10;
  const room = f.maxPoints - f.points;
  const now = `${f.points.toFixed(1)} today`;
  if (!p) return room < 0.05 ? `Already contributes its maximum of ${f.maxPoints.toFixed(0)} points.` : `Contributes ${now}; at most ${f.maxPoints.toFixed(0)} points, so it can add no more than ${room.toFixed(1)}.`;
  const at = p.kind === "price" ? `at about ${pct(p.drawdown, 1)} from its 2-year high (about ${num(p.price)})` : `if the spread reached ${num(p.bp, 0)} bp`;
  return `This gauge would contribute ${(f.points + 10).toFixed(1)} points ${at}, up from ${now}. With every other gauge unchanged, the index would rise by those same 10 points.`;
}

function GaugeCard({ f }: { f: Factor }) {
  const dd = f.type === "DD";
  const dir = direction(f);
  return (
    <details className={s.gaugeRow}>
      <summary>
        <span className={s.gName}>{SHORT[f.col] ?? f.name}<KindTag col={f.col} />{f.stale && <em className={s.staleTag}>stale</em>}<small>{f.descriptor}</small>
          <small className={s.gQuick}>{f.current == null ? "No data" : dd ? num(f.current) : `${num(f.current, 0)} bp`} · contributes {f.points.toFixed(1)} pts</small></span>
        <span className={s.gBar}><span style={{ width: pct(f.stress, 1), background: stressColor(f.stress) }} /></span>
        <span className={s.gPct}>{s100(f.stress)}<small>/100</small></span>
        <span className={`${s.gDir} ${dir.cls}`} title={dir.label}><b aria-hidden="true">{dir.arrow}</b> <span className={s.gDirTxt}>{dir.label}</span></span>
      </summary>
      <div className={s.gBody}>
        <p className={s.gWord} style={{ color: stressText(f.stress) }}>{gaugeWord(f.stress)} · {PILLAR[f.pillar]}</p>
        <dl className={s.facts}>
          <div><dt>Latest</dt><dd>{f.current == null ? "—" : dd ? num(f.current) : `${num(f.current, 0)} bp`}</dd></div>
          <div><dt>{dd ? "From 2-year high" : "Change from 52-week low"}</dt><dd>{f.move == null ? "—" : dd ? pct(f.move, 1) : `+${num(f.move, 0)} bp`}</dd></div>
          <div><dt>Contribution to index</dt><dd>{f.points.toFixed(1)} points</dd></div>
          <div><dt>Data through</dt><dd className={f.stale ? s.staleText : undefined}>{longDate(f.lastDate)}{f.stale ? " · stale" : ""}</dd></div>
        </dl>
        <p><b>Why it matters:</b> {f.rationale}</p>
        <details className={s.inner}>
          <summary>Thresholds, history and source</summary>
          <dl className={s.facts}>
            <div><dt>Calm → trigger</dt><dd>{dd ? `${pct(f.calm)} → ${pct(f.trigger)} from 2-year high` : `${f.calm} → ${f.trigger} bp`}</dd></div>
            {!dd && <div><dt>Widening calm → trigger</dt><dd>+{f.wcalm} → +{f.wtrig} bp above 52-week low</dd></div>}
            {!dd && <div><dt>Level test · widening test</dt><dd>{s100(f.levelStress)} · {s100(f.widenStress ?? 0)}<small>the higher one is the score</small></dd></div>}
            <div><dt>Weight · maximum contribution</dt><dd>{pct(f.weight)} · {f.maxPoints.toFixed(0)} points</dd></div>
          </dl>
          {f.spark && f.spark.length > 2 && <><div className={s.sparkLabel}>Stress score, last 52 weeks <small>(dashed line = 50)</small></div><Sparkline data={f.spark} /></>}
          <p className={s.small}>{plus10(f)}</p>
          <p className={s.small}>Source: {(() => { const l = sourceLink(f.source); return l ? <a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a> : "—"; })()}, observation {longDate(f.lastDate)}. {dd ? "Score = (drawdown − calm) ÷ (trigger − calm), limited to 0–100." : "Score = the higher of (spread − calm) ÷ (trigger − calm) and (rise above 52-week low − widening calm) ÷ (widening trigger − widening calm), limited to 0–100."}</p>
        </details>
      </div>
    </details>
  );
}

function TrendChart({ H, score, marks = [] }: { H: Data["history"]; score: number | null; marks?: Mark[] }) {
  const [show, setShow] = useState({ equity: true, financing: true, credit: true });
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, Ht = 240, L = 34, R = 10, T = 10, B = 26;
  const xs = (i: number) => L + (i / Math.max(1, H.length - 1)) * (W - L - R);
  const ys = (v: number) => T + (1 - v / 100) * (Ht - T - B);
  const path = (k: "score" | "equity" | "financing" | "credit") => {
    let out = "", pen = false;
    H.forEach((p, i) => { const v = p[k]; if (v == null) { pen = false; return; } out += `${pen ? "L" : "M"}${xs(i).toFixed(1)},${ys(v).toFixed(1)} `; pen = true; });
    return out;
  };
  const comps = [
    { key: "equity", label: "AI equities", color: C.indigo },
    { key: "financing", label: "AI financing", color: C.amber },
    { key: "credit", label: "Credit markets", color: C.teal },
  ] as const;
  const ticks = H.map((p, i) => ({ p, i })).filter(({ p, i }) => i === 0 || p.date.slice(5, 7) !== H[i - 1].date.slice(5, 7));
  const scored = H.filter((p) => p.score != null) as (Data["history"][number] & { score: number })[];
  const hi = scored.reduce<(typeof scored)[number] | null>((m, p) => (!m || p.score > m.score ? p : m), null);
  const lo = scored.reduce<(typeof scored)[number] | null>((m, p) => (!m || p.score < m.score ? p : m), null);
  const avg = scored.length ? scored.reduce((t, p) => t + p.score, 0) / scored.length : null;
  const nBelow = score != null ? scored.filter((p) => p.score < score).length : 0;
  const nEqual = score != null ? scored.filter((p) => p.score === score).length : 0;
  const below = score != null && scored.length ? Math.round((100 * nBelow) / scored.length) : null;
  const last = H[H.length - 1];
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((x - L) / (W - L - R)) * (H.length - 1));
    setHover(i >= 0 && i < H.length ? i : null);
  };
  const hp = hover != null ? H[hover] : null;
  const shown = hp ?? last; // with nothing selected, the readout shows the latest day
  // Each story sits on the last trading day before it ran (the close it was written after).
  const at = new Map<number, Mark[]>();
  for (const m of marks) {
    let i = -1;
    H.forEach((p, k) => { if (p.date < m.date) i = k; });
    if (i >= 0 && m.date > H[0].date) at.set(i, [...(at.get(i) || []), m]);
  }
  const shownAt = at.get(hover ?? H.length - 1) ?? [];
  return (
    <figure className={s.panel}>
      <figcaption className={s.chartHead}>Is AI market stress building?<small>Daily index, last 52 weeks, on its 0–100 scale. Tap, drag or hover to read any day. Coloured lines show where the stress comes from; tap a label to hide or show it. Orange markers are days KKReckons covered AI debt or credit stress.</small></figcaption>
      <svg viewBox={`0 0 ${W} ${Ht}`} role="img" aria-label="Index over the last 52 weeks" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }} style={{ touchAction: "pan-y" }}>
        {[25, 50, 75].map((b) => <rect key={b} x={L} width={W - L - R} y={ys(b + 25)} height={ys(b) - ys(b + 25)} fill={b === 75 ? "var(--si-zone-75)" : b === 50 ? "var(--si-zone-50)" : "var(--si-zone-25)"} />)}
        {[0, 25, 50, 75, 100].map((g) => <g key={g}><line x1={L} x2={W - R} y1={ys(g)} y2={ys(g)} stroke="var(--line)" /><text x={L - 6} y={ys(g) + 4} textAnchor="end" className={s.axis}>{g}</text></g>)}
        {ticks.filter((_, n) => n % 2 === 0).map(({ p, i }) => <text key={p.date} x={xs(i)} y={Ht - 6} textAnchor="middle" className={s.axis}>{MON[Number(p.date.slice(5, 7)) - 1]}</text>)}
        {comps.map((c) => show[c.key] && <path key={c.key} d={path(c.key)} fill="none" stroke={c.color} strokeWidth="1.6" strokeLinejoin="round" />)}
        <path d={path("score")} fill="none" stroke={C.slate} strokeWidth="3" strokeLinejoin="round" />
        {[...at.keys()].map((i) => <path key={i} d={`M${xs(i).toFixed(1)},${Ht - B - 2} l-5,-8 h10 z`} fill="var(--si-mark, #E8590C)" />)}
        {!hp && last && last.score != null && <g><circle cx={xs(H.length - 1)} cy={ys(last.score)} r="5" fill={C.slate} /><text x={xs(H.length - 1) - 8} y={ys(last.score) - 10} textAnchor="end" className={s.lastLabel}>{last.score} · {shortDate(last.date)}</text></g>}
        {hp && hover != null && <g><line x1={xs(hover)} x2={xs(hover)} y1={T} y2={Ht - B} stroke="#94A3B8" strokeDasharray="3 3" />
          {comps.map((c) => show[c.key] && hp[c.key] != null && <circle key={c.key} cx={xs(hover)} cy={ys(hp[c.key] as number)} r="3.5" fill={c.color} />)}
          {hp.score != null && <><circle cx={xs(hover)} cy={ys(hp.score)} r="5" fill={C.slate} />
            <text x={xs(hover) + (hover > H.length * 0.7 ? -8 : 8)} y={Math.max(T + 12, ys(hp.score) - 10)} textAnchor={hover > H.length * 0.7 ? "end" : "start"} className={s.lastLabel}>{hp.score} · {shortDate(hp.date)}</text></>}</g>}
      </svg>
      <div className={s.readout} aria-live="polite">
        {shown ? <><b>{longDate(shown.date)}{hp ? "" : " (latest)"}</b> · <span className={s.roIdx}>Index {shown.score ?? "—"}</span>{comps.filter((c) => show[c.key]).map((c) => <span key={c.key} className={s.roItem}><i style={{ background: c.color }} />{c.label} {shown[c.key] == null ? "—" : (shown[c.key] as number).toFixed(0)}</span>)}</> : <span>&nbsp;</span>}
      </div>
      {shownAt.length > 0 && (
        <p className={s.markNote}>
          On KKReckons:{" "}
          {shownAt.map((m, k) => (
            <span key={m.href}>
              {k > 0 && " · "}
              <a href={m.href}>{m.title}</a>
            </span>
          ))}
        </p>
      )}
      <div className={s.toggles}>
        <span className={s.toggleOn}><i style={{ background: C.slate }} />Index</span>
        {at.size > 0 && <span className={s.toggleOn}><i className={s.markKey} />KKReckons story</span>}
        {comps.map((c) => (
          <button key={c.key} type="button" aria-pressed={show[c.key]} className={show[c.key] ? s.toggleOn : s.toggle} onClick={() => setShow((v) => ({ ...v, [c.key]: !v[c.key] }))}>
            <i style={{ background: c.color }} />{c.label}
          </button>
        ))}
      </div>
      {hi && lo && avg != null && score != null && (
        <>
        <dl className={s.compare}>
          <div><dt>Today</dt><dd>{score}</dd></div>
          <div><dt>52-week high</dt><dd>{hi.score}<small>{longDate(hi.date)}</small></dd></div>
          <div><dt>52-week low</dt><dd>{lo.score}<small>{longDate(lo.date)}</small></dd></div>
          <div><dt>52-week average</dt><dd>{avg.toFixed(0)}</dd></div>
        </dl>
          {below != null && <p className={s.compareNote}>Today’s score is higher than {nBelow} of the {scored.length} daily readings over the past 52 weeks{nEqual > 1 ? ` (and equal to ${nEqual - 1} others)` : ""}: about the {below}th percentile{score < 25 ? ", even though it is still in the Normal band" : ""}. Each trading day counts once using that day’s latest data; ties are not counted as lower. Range over the year: {lo.score} to {hi.score}.</p>}
        </>
      )}
    </figure>
  );
}

function WeeklyChart({ Wk }: { Wk: Data["weekly"] }) {
  const W = 720, Ht = 200, L = 34, R = 10, T = 10, B = 26;
  const bw = (W - L - R) / Wk.length;
  const ys = (v: number) => T + (1 - v / 100) * (Ht - T - B);
  return (
    <svg viewBox={`0 0 ${W} ${Ht}`} role="img" aria-label="Weekly high of the index over 26 weeks">
      {[0, 25, 50, 75, 100].map((g) => <g key={g}><line x1={L} x2={W - R} y1={ys(g)} y2={ys(g)} stroke="var(--line)" /><text x={L - 6} y={ys(g) + 4} textAnchor="end" className={s.axis}>{g}</text></g>)}
      {Wk.map((w, i) => (
        <g key={w.weekEnding}>
          {w.high != null && <rect x={L + i * bw + bw * 0.15} width={bw * 0.7} y={ys(w.high)} height={Math.max(0, ys(0) - ys(w.high))} rx="2" fill={bandColor(w.high)}><title>{`Week ending ${longDate(w.weekEnding)}: ${w.high}`}</title></rect>}
          {i % 4 === 0 && <text x={L + i * bw + bw / 2} y={Ht - 6} textAnchor="middle" className={s.axis}>{shortDate(w.weekEnding)}</text>}
        </g>
      ))}
    </svg>
  );
}

/* "How to read this backtest — honestly": every number comes from backtest.json, so it stays true as the replay is re-run. */
function honestPoints(b: Backtest): { head: string; body: string }[] {
  const out: { head: string; body: string }[] = [];
  const when = (days: number | null) => {
    if (days == null) return "—";
    const a = Math.abs(days), t = a < 45 ? `${a} days` : `${Math.round(a / 30.4)} months`;
    return days < 0 ? `${t} before the peak` : `${t} after it`;
  };
  const oos = b.outOfSample;
  out.push({ head: "The thresholds were tuned on this same history.",
    body: "They were shaped by these very episodes, not chosen blind and then validated, so this replay shows the rules fit past crises, not that they would have predicted them." +
      (oos?.from ? ` The real test is what comes next: the out-of-sample record starts ${longDate(oos.from)} and so far holds ${oos.alerts.length} alert${oos.alerts.length === 1 ? "" : "s"} and ${oos.shocks.length} shock flag${oos.shocks.length === 1 ? "" : "s"}.` : "") });
  (b.nasdaqDeclines ?? []).filter((x) => !x.alerted).forEach((m) => {
    const ep = b.episodes.find((e) => e.from && e.to && e.from <= m.from && m.from <= e.to);
    const why = ep?.maxScore != null ? (ep.maxScore >= 50 ? ": the index never held 50+ for 5 straight trading days" : ": the index stayed below the first alert level of 50") : "";
    out.push({ head: `It missed the ${ep ? ep.name : `${longDate(m.from)} fall`}.`,
      body: `The Nasdaq-100 fell ${pct(-m.worst, 1)}${ep?.maxScore != null ? ` and the index hit ${ep.maxScore}` : ""}, yet no alert confirmed${why}. This system detects credit-driven stress, not fast equity drawdowns.` +
        (m.firstShock ? ` The new shock flag (index ≥ ${b.episodeRule?.shockScore ?? 60} before any alert has confirmed; not itself an alert) would have fired on ${longDate(m.firstShock)}.` : "") });
  });
  const late = b.episodes.filter((e) => e.levels[2].date || e.levels[3].date).map((e) => {
    const hi = [e.levels[2], e.levels[3]].filter((l) => l.date).map((l) => l.daysFromPeak ?? 0);
    return `${e.name}: Stress Watch ${when(e.levels[0].daysFromPeak)}, first Broad Correction or Systemic Dislocation ${when(Math.min(...hi))}`;
  });
  if (late.length) out.push({ head: "The loudest alerts are late.", body: `The top two alerts confirm damage already under way; the quieter Stress Watch is the early signal. Timing against the Nasdaq-100 peak: ${late.join("; ")}.` });
  const lb = b.ladderBreaks ?? [];
  if (lb.length) out.push({ head: "The alerts don’t escalate.",
    body: `Each is an independent tripwire, so don’t read them as a staircase. ${lb.map((x) => x.kind === "order"
      ? `${x.episode}: ${x.fired} ${ALERTS[x.fired]} fired before ${x.before} ${ALERTS[x.before ?? ""]}`
      : `${x.episode}: ${x.fired} ${ALERTS[x.fired]} fired without ${x.missing} ${ALERTS[x.missing ?? ""]}`).join("; ")}.` });
  const ae = b.alertEpisodes ?? [];
  if (ae.length) {
    const c = (v: AlertEp["verdict"]) => ae.filter((x) => x.verdict === v).length;
    const falses = ae.filter((x) => x.verdict === "false").map((x) => longDate(x.start));
    const mostly = b.episodes.filter((e) => (e.standInShare ?? 0) > 0.35).map((e) => `${e.name} ${pct(e.standInShare ?? 0)}`);
    out.push({ head: "False alarms happen.",
      body: `Merging back-to-back alerts gives ${ae.length} alert episodes, each judged by the same rule: ${c("early")} gave early warning, ${c("confirm")} only confirmed a bear market already under way, and ${c("false")} led nowhere${falses.length ? ` (${falses.join(", ")})` : ""}.` +
        (mostly.length ? ` Several headline episodes run mostly on stand-in data (share of the weight: ${mostly.join(", ")}), so treat their precision as illustrative, not proven.` : "") });
  }
  const sv = b.sensitivity ?? [];
  if (sv.length === 3) {
    const [tight, cur, loose] = sv;
    const gained = tight.l4Episodes.filter((x) => !cur.l4Episodes.includes(x));
    const lost = cur.l4Episodes.filter((x) => !loose.l4Episodes.includes(x));
    out.push({ head: "Thresholds move the story.",
      body: `Tightening every threshold 20% ${gained.length ? `turns the ${gained.join(" and the ")} into ${gained.length === 1 ? "a Systemic Dislocation episode" : "Systemic Dislocation episodes"} and ` : ""}moves today’s reading from ${cur.latestScore} to ${tight.latestScore}; loosening them 20% ${lost.length ? `drops the ${lost.join(" and the ")} from that list and ` : ""}takes today to ${loose.latestScore}. Small choices, big narrative swings.` });
  }
  const ss = b.spreadStandIn;
  if (ss?.until && ss.cols.length) out.push({ head: `Before ${longDate(ss.until)}, the credit-spread gauges are one signal.`,
    body: `${ss.cols.map((c) => SHORT[c] ?? c).join(", ")} all use the same stand-in, Moody’s Baa spread, times a fixed ratio${ss.calibration ? ` (${ss.calibration})` : ""}. So ${pct(ss.weight)} of the weight counts one investment-grade measure several times, and the CCC and high-yield conditions in the alerts run on it too. The ratios come from a calm credit period; in crises junk spreads widen proportionally more than Baa, so older spread stress is probably understated.` });
  const st = b.spliceStability;
  if (st) out.push({ head: "Stand-in drift check.",
    body: `Re-running everything as if FRED’s spread window began ${st.days} days later ${st.moved.length
      ? `moves ${st.moved.length} alert date${st.moved.length === 1 ? "" : "s"}: ${st.moved.map((m) => `${m.episode} ${m.level} ${longDate(m.date)} → ${longDate(m.shifted)}`).join("; ")}. Treat those dates as approximate.`
      : "moves no alert dates, so the stand-in joins are stable."}` });
  if (b.episodeRule) out.push({ head: "Alerts now stand down in recoveries.",
    body: `Since model v1.4, alerts pause in recovery mode: while the Nasdaq-100 is ${pct(b.episodeRule.exitRebound)} or more above its lowest close since its 2-year high. Before this rule, the top alert stayed on for months after the 2002 and 2009 bottoms, because the 2-year high it measures from was set long before. First-confirmed dates are unaffected.` });
  return out;
}

function BacktestSummary({ b }: { b: Backtest }) {
  const highest = (e: Backtest["episodes"][number]) => {
    const hit = [...e.levels].reverse().find((l) => l.date);
    return hit ? { name: `${hit.level} ${ALERTS[hit.level]}`, date: hit.date } : null;
  };
  const first = (e: Backtest["episodes"][number]) => e.levels.find((l) => l.date);
  const outside = [0, 1, 2, 3].map((k) => b.outsideEpisodes.filter((x) => x.level === `L${k + 1}`).length);
  const oc = b.alertOutcomes ?? [];
  const cnt = (k: string) => oc.filter((o) => o.kind === k).length;
  const rule = b.outcomeRule;
  const missed = (b.nasdaqDeclines ?? []).filter((x) => !x.alerted);
  const cur = b.comparison?.[0], alt = b.comparison?.[1];
  const altExtra = cur && alt ? alt.outsideByLevel.reduce((t, x) => t + x, 0) - cur.outsideByLevel.reduce((t, x) => t + x, 0) : null;
  return (
    <div className={s.foldBody}>
      <div className={s.caveat}>
        <p style={{ margin: "2px 0 6px" }}><b>How to read this backtest — honestly</b></p>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {honestPoints(b).map((x) => <li key={x.head} style={{ margin: "6px 0" }}><b>{x.head}</b> {x.body}</li>)}
        </ul>
      </div>
      <p className={s.caveat}><b>Read with care:</b> historical results before late 2023 are indicative. Several gauges use substitute series because today’s instruments or comparable data did not exist, so historical alert dates and severity may differ from results with fully comparable data. This replay shows when formal alerts would have fired; it is not a test of predictive accuracy.</p>
      <p>The replay starts on {longDate(b.dataStart)} but scoring begins on {longDate(b.firstScored)}: each price gauge needs 2 years of history before its 2-year high exists. It runs day by day to {longDate(b.dataEnd)} ({b.scoredDays.toLocaleString("en-US")} scored trading days) with no look-ahead.</p>
      <div className={s.btWrap}>
        <table className={s.bt}>
          <thead><tr><th>Selected sell-off</th><th>Nasdaq-100 fall</th><th>Peak index</th><th>First alert</th><th>Highest alert</th><th>Share of weight on stand-ins</th></tr></thead>
          <tbody>
            {b.episodes.map((e) => {
              const f = first(e), h = highest(e), sh = e.standInShare ?? 0;
              return (
                <tr key={e.name}>
                  <td>{e.name}</td>
                  <td>{pct(e.ndxDrawdown)}</td>
                  <td>{e.maxScore ?? "—"}</td>
                  <td>{f && f.date ? <>{longDate(f.date)}<small>{f.daysFromPeak != null && f.daysFromPeak >= 0 ? `${f.daysFromPeak} days after the Nasdaq peak` : f.daysFromPeak != null ? `${-f.daysFromPeak} days before the peak` : ""}</small></> : "None"}</td>
                  <td>{h ? <>{h.name}<small>{longDate(h.date)}</small></> : "None"}</td>
                  <td><span className={s.proxyBar}><span style={{ width: pct(sh, 1) }} /></span>{pct(sh)}<small>{e.dataQuality}</small></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p><b>Alerts outside the selected sell-off windows</b> (since {b.firstScored.slice(0, 4)}): Stress Watch {outside[0]} · Financing Strain {outside[1]} · Broad Correction {outside[2]} · Systemic Dislocation {outside[3]}. An alert outside these windows is not automatically a false alarm; some match real stress periods the list leaves out, such as the 2010 euro crisis and the March 2023 bank failures.</p>
      {b.alertEpisodes && b.episodeRule && (
        <>
          <p><b>Every alert, judged the same way.</b> Days with any alert active, merged when less than {b.episodeRule.mergeDays} trading days apart. Early warning: the Nasdaq-100 fell a further {pct(-b.episodeRule.fall)} or more within about 6 months. Late confirmation: no further fall, but it began with the Nasdaq-100 already {pct(-b.episodeRule.bear)} or more below its 2-year high. False alarm: neither. The same test applies inside and outside the selected sell-off windows.</p>
          <div className={s.btWrap}>
            <table className={s.bt}>
              <thead><tr><th>Alert period</th><th>Highest alert</th><th>Nasdaq-100 vs 2-year high at start</th><th>Worst over next 6 months</th><th>Verdict</th></tr></thead>
              <tbody>{b.alertEpisodes.map((x) => (
                <tr key={x.start}><td>{longDate(x.start)} → {longDate(x.end)}<small>{x.inWindow ?? "outside the selected windows"}</small></td>
                  <td>{x.maxLevel ? `L${x.maxLevel} ${ALERTS[`L${x.maxLevel}`]}` : "—"}</td><td>{pct(x.ndxFromHighAtStart)}</td>
                  <td>{pct(x.fwdWorst)}{!x.complete && <small>still being judged</small>}</td><td><b>{VERDICT[x.verdict]}</b></td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
      {b.outOfSample?.from && (
        <p><b>Out-of-sample record</b> (alert rules frozen from {longDate(b.outOfSample.from)}): {b.outOfSample.alerts.length || b.outOfSample.shocks.length
          ? [...b.outOfSample.alerts.map((x) => `${longDate(x.start)} L${x.maxLevel} ${ALERTS[`L${x.maxLevel}`]}, ${VERDICT[x.verdict].toLowerCase()}${x.complete ? "" : " (still being judged)"}`),
             ...b.outOfSample.shocks.map((x) => `${longDate(x.start)} shock flag, index ${x.maxScore}`)].join("; ")
          : "no alerts or shock flags yet."} Everything else on this page is in-sample.</p>
      )}
      {rule && oc.length > 0 && !b.alertEpisodes && (
        <p><b>What followed each alert</b> ({oc.length} alert starts at any level): {cnt("during")} began during a selected sell-off; {cnt("followed")} were followed by a Nasdaq-100 fall of {pct(-rule.fall)} or more within about 6 months ({rule.horizonDays} trading days); {cnt("false")} were not. Those last {cnt("false")} are the closest thing to false alarms under this rule.</p>
      )}
      {b.nasdaqDeclines && (
        <p><b>Missed declines:</b> of {b.nasdaqDeclines.length} periods when the Nasdaq-100 fell 20% or more below its 2-year high, {b.nasdaqDeclines.length - missed.length} had a formal alert by the time they ended. {missed.length ? `No alert fired in: ${missed.map((x) => `${longDate(x.from)} (${pct(x.worst)})`).join("; ")}.` : ""}</p>
      )}
      {b.sensitivity && (
        <>
          <p><b>Threshold sensitivity:</b> the same replay with every calm and trigger threshold moved 20% tighter or looser.</p>
          <div className={s.btWrap}>
            <table className={s.bt}>
              <thead><tr><th>Thresholds</th><th>Index today</th><th>Systemic Dislocation fired in</th><th>Alerts outside windows (L1 · L2 · L3 · L4)</th></tr></thead>
              <tbody>{b.sensitivity.map((v) => <tr key={v.name}><td>{v.name}</td><td>{v.latestScore ?? "—"}</td><td>{v.l4Episodes.length ? v.l4Episodes.join(", ") : "None"}</td><td>{v.outsideByLevel.join(" · ")}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
      {altExtra != null && <p><b>Weighting check:</b> a lower-redundancy weighting (less weight on gauges that move together) caught the same Systemic Dislocation episodes but produced {altExtra} more alert{altExtra === 1 ? "" : "s"} outside the selected windows, so the current weights were kept.</p>}
      <p><b>Stand-ins:</b> QQQ, then the Nasdaq-100 itself, for the AI ETF before 2018; the IYR real-estate ETF for the data-center ETF before 2020; Ares Capital for BDCs before 2013; a senior-loan fund (VVR) for leveraged loans before 2011. FRED publishes only about three years of the ICE credit spreads, so older spread history uses Moody’s Baa spread (BAA10Y) times a fixed ratio to each series, frozen so the replay doesn’t drift as FRED’s window rolls.</p>
    </div>
  );
}

/* ---------- Banner (renders before the data arrives) ---------- */
function Banner() {
  return (
    <section className={s.banner}>
      <div className={s.bannerArt} aria-hidden="true">
        {/* AVIF first (about half the size of the WebP copies), WebP for browsers without it. */}
        <picture>
          <source type="image/avif" srcSet="/ai-stress-index/hero-800.avif 800w, /ai-stress-index/hero-1400.avif 1400w" sizes="(max-width: 860px) 100vw, 62vw" />
          <img src="/ai-stress-index/hero-1400.webp" srcSet="/ai-stress-index/hero-800.webp 800w, /ai-stress-index/hero-1400.webp 1400w"
            sizes="(max-width: 860px) 100vw, 62vw" width={1400} height={1200} alt="" fetchPriority="high" />
        </picture>
      </div>
      <div className={s.bannerInner}>
        <div className={s.bannerText}>
          <h1>AI Market <br />Stress Index</h1>
          <div className={s.stripe} aria-hidden="true"><i /><i /><i /><i /></div>
          <p className={s.question}>Is the AI boom under pressure? <br />Could the bubble pop?</p>
          <p className={s.daily}>We check the gauges daily.</p>
          <p className={s.meta}>A daily market-stress monitor for AI-related stocks, AI financing proxies and wider credit conditions. Updated every weekday after the US close.</p>
          <div className={s.ctas}>
            <a className={s.ctaAlt} href="#methodology">How it works</a>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Embed snippets ---------- */
const SITE = "https://www.kkreckons.com";
const EMBEDS = [
  {
    key: "card",
    label: "Live card (iframe)",
    note: "For sites that allow embeds: a small card with today’s score, band and change, updated hourly.",
    code: `<iframe src="${SITE}/ai-stress-index/embed" title="AI Stress Index by KKReckons" width="360" height="150" style="border:0;max-width:100%" loading="lazy"></iframe>`,
  },
  {
    key: "badge",
    label: "Badge (image)",
    note: "For newsletters, blogs and READMEs that only take images: a one-line badge that links back here.",
    code: `<a href="${SITE}/ai-stress-index"><img src="${SITE}/ai-stress-index/badge.svg" alt="AI Stress Index by KKReckons" height="22"></a>`,
  },
];

/** Copy-and-paste snippets so other sites can show the index and link back to it. */
function EmbedBox() {
  const [copied, setCopied] = useState("");
  const copy = async (key: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(key);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      window.prompt("Copy this snippet:", code);
    }
  };
  return (
    <section className={s.meaning} id="embed" aria-labelledby="embed-title">
      <h2 id="embed-title">Embed this index</h2>
      <p>Free to use with the link back intact. The reading refreshes hourly after each US close.</p>
      <div className={s.embedPreview}>
        <iframe src="/ai-stress-index/embed" title="Preview of the AI Stress Index card" width="360" height="150" loading="lazy" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/ai-stress-index/badge.svg" alt="Preview of the AI Stress Index badge" height={22} />
      </div>
      {EMBEDS.map((e) => (
        <div key={e.key} className={s.embedSnip}>
          <div className={s.embedHead}>
            <b>{e.label}</b>
            <button type="button" onClick={() => copy(e.key, e.code)} aria-live="polite">
              {copied === e.key ? "Copied ✓" : "Copy code"}
            </button>
          </div>
          <p>{e.note}</p>
          <pre><code>{e.code}</code></pre>
        </div>
      ))}
    </section>
  );
}

/* ---------- Page ---------- */
/** A KKReckons story about AI debt or credit stress, marked on the trend chart. */
export type Mark = { date: string; title: string; href: string };

export default function StressIndex({ initial = null, initialBt = null, marks = [], watch = [], drawdowns = null }: { initial?: Data | null; initialBt?: Backtest | null; marks?: Mark[]; watch?: Watch[]; drawdowns?: Drawdowns | null }) {
  const [d, setD] = useState<Data | null>(initial);
  const [bt, setBt] = useState<Backtest | null>(initialBt);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    // Load in the browser whichever file the server couldn't fetch.
    const t = Date.now();
    if (!initial) loadJson<Data>("data.json", t).then(setD).catch((e: Error) => setErr(e.message));
    if (!initialBt) loadJson<Backtest>("backtest.json", t).then(setBt).catch(() => setBt(null));
  }, [initial, initialBt]);

  return (
    <main className={s.main}>
      <Banner />
      {err ? <div className={`container ${s.page}`}><p className={s.err}>The latest index data couldn’t be loaded ({err}). Please try again shortly.</p></div>
        : !d ? <div className={`container ${s.page}`}><p className={s.loading}>Loading today’s index…</p></div>
        : <Report d={d} bt={bt} marks={marks} watch={watch} drawdowns={drawdowns} />}
    </main>
  );
}

function Report({ d, bt, marks = [], watch = [], drawdowns = null }: { d: Data; bt: Backtest | null; marks?: Mark[]; watch?: Watch[]; drawdowns?: Drawdowns | null }) {
  const h = hook(d);
  const sorted = [...d.factors].sort((a, b) => b.stress - a.stress);
  const signal = sorted[0] && sorted[0].stress >= 0.5 ? sorted[0] : null;
  const change = d.prevScore != null && d.score != null ? d.score - d.prevScore : null;
  const refreshed = new Date(d.generatedAt);
  const refreshedTxt = isNaN(refreshed.getTime()) ? d.generatedAt : refreshed.toLocaleString("en-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });
  const movers = d.factors.filter((f) => f.prevStress != null).map((f) => ({ f, dlt: f.stress - (f.prevStress ?? 0) }))
    .filter((m) => Math.abs(m.dlt) >= 0.01).sort((a, b) => Math.abs(b.dlt) - Math.abs(a.dlt));
  const active = [...d.levels].reverse().find((l) => l.active);
  const pw: Record<string, number> = {};
  d.factors.forEach((f) => { pw[f.pillar] = (pw[f.pillar] ?? 0) + f.weight; });
  const ex = d.factors.filter((f) => f.type === "LVL" && f.current != null).sort((a, b) => b.stress - a.stress)[0];
  // data freshness by feed
  const priceDates = d.factors.filter((f) => f.type === "DD" && f.lastDate).map((f) => f.lastDate as string).sort();
  const spreadDates = d.factors.filter((f) => f.type === "LVL" && f.lastDate).map((f) => f.lastDate as string).sort();
  const priceDate = priceDates[0] ?? d.asOf, spreadDate = spreadDates[0] ?? null;
  // Price gauges whose latest close is older than the reading's date (Yahoo sometimes posts an ETF's close late).
  const priceBehind = priceDates.filter((x) => x < d.asOf).length;
  const priceLag = weekdaysBetween(priceDate, d.asOf);
  const spreadLag = spreadDate ? weekdaysBetween(spreadDate, d.asOf) : 0;
  const stale = d.factors.filter((f) => f.stale);
  const staleW = stale.reduce((t, f) => t + f.weight, 0) / d.factors.reduce((t, f) => t + f.weight, 0);
  // Pipeline notes such as "FRED BAMLH0A0HYM2 unavailable this run; carried from 2026-10-19." only mean the
  // publisher hadn't posted a newer reading: say that once in the freshness box instead of showing raw series IDs.
  const carried = (d.notes ?? []).filter((n) => /unavailable this run; carried from/i.test(n));
  const otherNotes = (d.notes ?? []).filter((n) => !carried.includes(n));

  return (
    <div className={`container ${s.page}`}>
      {/* Layer 1: the daily snapshot */}
      <section className={s.hero} id="today">
        <div className={s.scoreCard}>
          <div className={s.label}>Composite stress score (0–100)</div>
          <div className={s.scoreRow}>
            <span className={s.score} style={{ color: bandText(d.score) }}>{d.score ?? "—"}</span>
            <span className={s.outOf}>/ 100</span>
            <span className={s.bandTxt}>
              <span className={s.badge} style={{ background: staleW > LIMITED ? "#71717A" : badgeBg(d.score) }}>{staleW > LIMITED ? "LIMITED DATA" : band(d.score).toUpperCase()}</span>
              {change != null && <small>{change === 0 ? "Unchanged" : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} point${Math.abs(change) === 1 ? "" : "s"}`} vs previous close ({d.prevScore})</small>}
              {d.scoreRange && d.scoreRange.tight != null && d.scoreRange.loose != null && (
                <small title={`Today’s index recomputed with every threshold ${pct(d.scoreRange.pct)} tighter or looser`}>Range {d.scoreRange.loose}–{d.scoreRange.tight} if thresholds move ±{pct(d.scoreRange.pct)}</small>
              )}
            </span>
          </div>
          {[...d.levels].reverse().filter((l) => l.active || l.paused).map((l) => {
            const i = l.streakStart ? d.history.findIndex((r) => r.date === l.streakStart) : -1;
            const confirmed = i >= 0 ? d.history[i + 4]?.date ?? null : null;
            const day = i >= 0 ? d.history.length - i : null;
            const severe = l.level === "L3" || l.level === "L4";
            return (
              <div key={l.level} className={`${s.alertBanner} ${severe ? s.alertSevere : ""}`} role="status">
                <div className={s.alertHead}>
                  <span className={s.alertTag}>{l.paused && !l.active ? "Alert paused" : "Formal alert"}</span>
                  <b>{l.level} {ALERTS[l.level]}</b>
                  <span className={s.alertWhen}>{l.paused && !l.active ? "recovery mode" : l.streakStart ? `since ${longDate(l.streakStart)}${confirmed ? `, confirmed ${longDate(confirmed)}` : ""}${day ? ` · day ${day}` : ""}` : "active"}</span>
                </div>
                <p>{ALERT_RULE[l.level]} This is {ALERT_KIND[l.level]}, not a forecast of a crash.</p>
              </div>
            );
          })}
          {stale.length > 0 && (
            <p className={s.staleWarn}>⚠ {stale.length} input{stale.length > 1 ? "s are" : " is"} stale ({pct(staleW)} of the index weight): the score includes carried-forward data.{staleW > LIMITED ? " Above 25% stale, no stress band is shown." : ""}</p>
          )}
          <Meter score={d.score} />
          <p className={s.interp}>{h.line}</p>
          <p className={s.meaningLine}>
            A summary of the nine gauges below, not a probability of a crash or a verdict on AI valuations. <a href="#meaning">What this score means</a>
          </p>
          <p className={s.alert}>Stress band: <b>{band(d.score)}</b> · Formal alert: <b>{active ? `${active.level} ${ALERTS[active.level]}` : "None"}</b>{d.shock && <> · Shock flag: <b style={d.shock.active ? { color: "var(--si-red)" } : undefined}>{d.shock.active ? "On" : "Off"}</b></>}</p>
          {d.shock?.active && <p className={s.staleWarn}>Shock flag: the index is {d.score}, at or above {d.shock.threshold}, but no formal alert has confirmed. Fast sell-offs can do this without holding long enough for an alert. It is a heads-up, not an alert.</p>}
          <div className={s.fresh}>
            <div><span>Stock &amp; ETF data</span>
              {priceBehind === 0 ? (
                <><b>{longDate(d.asOf)} · US close</b><em className={s.ok}>Current</em></>
              ) : (
                <><b>{longDate(d.asOf)} · US close; {priceBehind} of {priceDates.length} still {longDate(priceDate)}</b>
                  <em className={s.bad}>{priceLag <= 1 ? "1 day behind" : `${priceLag} days behind`}</em></>
              )}</div>
            <div><span>Credit spread data</span><b>{longDate(spreadDate)} · latest available</b>
              <em className={spreadLag > 3 ? s.bad : s.ok}>{spreadLag === 0 ? "Current" : spreadLag <= 3 ? `${spreadLag}-day publication lag` : `Stale (${spreadLag} days)`}</em></div>
            <p><a href="/ai-stress-index/data.json" download>Download the data (JSON)</a> · Refreshed {refreshedTxt}.{carried.length > 0 && spreadDate ? ` No newer credit spread readings were published since ${shortDate(spreadDate)}, so the index uses those.` : ""}{stale.length ? ` ${stale.length} gauge${stale.length > 1 ? "s are" : " is"} stale and ${stale.length > 1 ? "keep their" : "keeps its"} last value in the index.` : ""}</p>
          </div>
        </div>

        <div className={s.hookCol}>
          <h2 className={s.hook}>{h.head}</h2>
          {signal && (
            <div className={s.signal} style={{ borderColor: stressColor(signal.stress) }}>
              <div className={s.label}>The signal to watch</div>
              <div className={s.signalRow}><span className={s.signalName}>{SHORT[signal.col]}<small>{signal.descriptor}</small></span><span className={s.signalPct} style={{ color: stressText(signal.stress) }}>{s100(signal.stress)}<small>/100</small></span></div>
              <p>{gaugeWord(signal.stress)} on this index’s 0–100 scale, while overall stress is {band(d.score).toLowerCase()}. This signals pressure in {area(signal.col) === "credit" ? "riskier corporate borrowing" : area(signal.col)}, not {an(s100(signal.stress))} {s100(signal.stress)}% probability of a {area(signal.col) === "credit" ? "credit event" : "crash"}.</p>
            </div>
          )}
          <div className={s.read}>
            <div className={s.label}>Today’s read</div>
            <p>{todaysRead(d)}</p>
            {d.editorNote && <p className={s.editor}><b>KK’s note:</b> {d.editorNote}</p>}
          </div>
        </div>
      </section>
      {otherNotes.map((n) => <p key={n} className={s.note}><b>Data note:</b> {n}</p>)}

      {/* The stock-by-stock companion: its own page, /ai-stress-index/drawdowns */}
      {drawdowns && <DrawdownCard data={drawdowns} />}

      {watch.length > 0 && <WatchList watch={watch} />}

      <h2 className={s.h2}>Where is the pressure?</h2>
      <section className={s.pillars}>
        {PILLAR_KEYS.map((p) => {
          const v = d.pillars?.[p] ?? null, pv = d.prevPillars?.[p] ?? null;
          const members = d.factors.filter((f) => f.pillar === p);
          const dv = v != null && pv != null ? v - pv : null;
          return (
            <div key={p} className={s.pillar}>
              <div className={s.label}>{PILLAR[p]}</div>
              <div className={s.sublabel}>Component stress score · {pct(pw[p] ?? 0)} of the index</div>
              <div className={s.pillarVal}>{v == null ? "—" : v.toFixed(0)}<small>/100</small>
                {dv != null && (Math.abs(dv) >= 0.5
                  ? <span className={dv > 0 ? s.worse : s.better} title="Change in this component’s score since the previous close"> {dv > 0 ? "▲" : "▼"} {Math.abs(dv).toFixed(0)} pt{Math.abs(dv) >= 1.5 ? "s" : ""} {dv > 0 ? "higher" : "lower"}</span>
                  : <span className={s.flat} title="Change in this component’s score since the previous close"> ● unchanged</span>)}
              </div>
              <span className={s.gBar}><span style={{ width: `${Math.min(100, v ?? 0)}%`, background: stressColor((v ?? 0) / 100) }} /></span>
              <ul className={s.members}>
                {members.map((f) => (
                  <li key={f.col}>
                    <span className={s.mName}>{SHORT[f.col]} <small>{pct(f.weight)}</small></span>
                    <span className={s.mBar}><span style={{ width: pct(f.stress, 1), background: stressColor(f.stress) }} /></span>
                    <b>{s100(f.stress)}</b>
                    <small className={s.mPts}>+{f.points.toFixed(1)}</small>
                  </li>
                ))}
              </ul>
              <p className={s.mNote}>Bar = gauge score (0–100) · +pts = contribution to the index</p>
            </div>
          );
        })}
      </section>
      {d.pillars && d.pillars.Equity != null && d.pillars.Financing != null && d.pillars.Credit != null && (
        <p className={s.small}>Each component weight is the sum of its gauges’ weights, and its score is their weighted average. Contributions may not sum exactly because of rounding; all calculations use unrounded values. The index combines the components: {PILLAR_KEYS.map((p) => `${pct(pw[p] ?? 0)} × ${(d.pillars?.[p] ?? 0).toFixed(1)}`).join(" + ")} = {PILLAR_KEYS.reduce((t, p) => t + (pw[p] ?? 0) * (d.pillars?.[p] ?? 0), 0).toFixed(1)}, rounded to {d.score}.</p>
      )}
      <p className={s.legendLine}><span className={s.swatches}><i style={{ background: C.green }} /><i style={{ background: C.amber }} /><i style={{ background: C.orangeRed }} /><i style={{ background: C.red }} /></span>One set of bands labels the index and every gauge: Normal 0–24 (green) · Elevated 25–49 (amber) · Severe 50–74 (orange) · Critical 75–100 (red). Arrows show direction: <span className={s.worse}>▲ stress rising</span> · <span className={s.better}>▼ stress easing</span>.</p>

      {/* Layer 2: the evidence */}
      <h2 className={s.h2} id="evidence">What changed since {d.prevDate ? longDate(d.prevDate) : "the previous session"}</h2>
      {movers.length ? (
        <ul className={s.changes}>
          {movers.slice(0, 3).map(({ f, dlt }) => (
            <li key={f.col}><span className={dlt > 0 ? s.worse : s.better}>{dlt > 0 ? "▲ Rose" : "▼ Eased"} {Math.abs(s100(dlt))}</span> {SHORT[f.col]}: now {s100(f.stress)}/100</li>
          ))}
        </ul>
      ) : <p className={s.small}>No gauge moved by more than 1 point.</p>}

      <h2 className={s.h2}>The nine gauges</h2>
      <p className={s.small}>Sorted by stress score (0–100). Tap a gauge for its latest value, contribution and why it matters, then open the details for thresholds, history and source.</p>
      <div className={s.gauges}>{sorted.map((f) => <GaugeCard key={f.col} f={f} />)}</div>

      <TrendChart H={d.history} score={d.score} marks={marks} />

      <details className={s.fold}>
        <summary>Weekly highs and formal alerts</summary>
        <div className={s.foldBody}>
          <div className={s.label}>Weekly high of the index, last 26 weeks</div>
          <WeeklyChart Wk={d.weekly} />
          <div className={s.label} style={{ marginTop: 16 }}>Formal alerts</div>
          <ul className={s.levelList}>
            {d.levels.map((l) => <li key={l.level}><b>{l.level} {ALERTS[l.level]}</b><span>{l.active ? (l.streakStart ? `Active since ${longDate(l.streakStart)}` : "Active now") : l.paused ? "Paused: recovery mode" : l.firstDate ? `First confirmed ${longDate(l.firstDate)}` : "Not triggered"}</span></li>)}
          </ul>
          <p className={s.small}>Each alert needs the index and specific gauges to stay high for 5 trading days in a row. The four alerts are independent tripwires, not a staircase: Systemic Dislocation can fire before Broad Correction, and Financing Strain can be skipped. Stress Watch and Financing Strain are the early warnings; the other two confirm damage already under way.</p>
        </div>
      </details>

      <section className={s.meaning} id="meaning" aria-labelledby="meaning-title">
        <h2 id="meaning-title">What this score means</h2>
        <p>An experimental monitoring dashboard: one 0–100 composite of nine AI-related stock, financing and credit-market gauges, under the published method below.</p>
        <ul>
          <li><b>Not a probability.</b> 70/100 is not a 70% chance of a crash, and a low score doesn’t mean markets are safe.</li>
          <li><b>Not a valuation call.</b> It reads market stress, not whether AI companies are fairly priced or will earn back their spending.</li>
          <li><b>Partly proxies.</b> Six of the nine gauges are broad-market measures (marked on each gauge), so general credit or market stress can move the score without an AI-specific cause.</li>
          <li><b>Alerts can be late or wrong.</b> They need 5 trading days to confirm, may come after a sell-off has started, and can fire without a later decline. The backtest below lists misses and false alarms.</li>
        </ul>
        <p>Use it alongside established volatility and credit indicators and your own research. Not financial advice. <a href="/ai-stress-index/data.json" download>Download today’s data (JSON)</a></p>
      </section>

      {/* Layer 3: the methodology */}
      <h2 className={s.h2} id="methodology">Methodology</h2>
      <details className={s.fold}>
        <summary>How the index works</summary>
        <div className={s.foldBody}>
          <p>Every weekday after the US close, the index reads {d.factorCount} market gauges in three groups: <b>AI equities</b> ({pct(pw.Equity ?? 0)}), <b>AI financing</b> ({pct(pw.Financing ?? 0)}) and <b>credit markets</b> ({pct(pw.Credit ?? 0)}).</p>
          <p>Each gauge gets a stress score from 0 (calm) to 100 (its trigger level). For stocks and funds it is how far they have fallen from their 2-year high. For credit spreads (the extra interest riskier borrowers pay) it is how high they are, or how fast they have risen, whichever is greater.</p>
          <p>The index is the weighted average of those scores, from 0 to 100. Formal alerts need the index and specific gauges to stay high for 5 trading days in a row, so a one-day move never counts.</p>
          {ex && ex.stress > 0 && ex.current != null && ex.ref != null && ex.move != null && (
            <p><b>Today’s example:</b> {SHORT[ex.col]} stand at {num(ex.current, 0)} bp, {num(ex.move, 0)} bp above their 52-week low of {num(ex.ref, 0)}.{" "}
              {(ex.widenStress ?? 0) >= ex.levelStress ? <>That fast rise gives a widening score of {s100(ex.widenStress ?? 0)}, above the level score of {s100(ex.levelStress)}.</> : <>That is a level score of {s100(ex.levelStress)}.</>}
              {" "}With a {pct(ex.weight)} weight it adds {ex.points.toFixed(1)} points to today’s index of {d.score}.</p>
          )}
        </div>
      </details>
      <details className={s.fold}>
        <summary>What this index captures, and what it doesn’t</summary>
        <div className={s.foldBody}>
          <p><b>It captures</b> stress in market prices tied to the AI cycle: AI-related stocks, proxies for how the AI build-out is financed, and broader credit conditions.</p>
          <p><b>It does not measure</b> AI business fundamentals, valuations, returns on AI spending or future profits. A low score is not proof that the AI boom is healthy.</p>
          <p><b>The nine gauges are not nine independent signals.</b> The Nasdaq-100, semiconductors, the AI ETF and the data-center ETF often move together, as do the credit spreads, so one market move can lift several gauges at once. Weights are set with this in mind, but the score is a combination of related proxies, not a count of separate risks.</p>
          <p><b>Proxies:</b> listed BDCs stand in for private credit and the data-center ETF for the AI build-out. Their share prices also reflect broader stock-market moves. The CCC spread covers all CCC-rated borrowers, not only technology companies.</p>
          <p><b>Thresholds</b> are fixed, judgement-based settings informed by past market episodes, not statistically optimised or universal market levels. Because they were shaped by the same history the backtest replays, the backtest shows fit, not forecasting power.</p>
        </div>
      </details>
      <details className={s.fold}>
        <summary>Why each gauge is weighted this way</summary>
        <div className={s.foldBody}>
          <ul className={s.whyList}>
            {d.factors.map((f) => <li key={f.col}><b>{SHORT[f.col]} · {pct(f.weight)} · {PILLAR[f.pillar]} · {KIND[f.col] ?? ""}</b><span>{f.rationale}</span><small>{plus10(f)}</small></li>)}
          </ul>
        </div>
      </details>
      <details className={s.fold}>
        <summary>Exact rules, thresholds and data sources</summary>
        <div className={s.foldBody}>
          <p><b>Prices</b> (Nasdaq-100, semiconductors, AI, data-center, BDC and loan ETFs): drawdown = dividend-adjusted close ÷ highest close of the last 2 years − 1; score = (drawdown − calm) ÷ (trigger − calm), limited to 0–100. The 2-year high reflects the AI-cycle peak without old pre-AI highs.</p>
          <p><b>Credit spreads</b> (BBB, CCC, high yield, in bp): score = the higher of the level test, (spread − calm) ÷ (trigger − calm), and the widening test, (spread − 52-week low − widening calm) ÷ (widening trigger − widening calm), each limited to 0–100. The 52-week window catches fast blow-outs.</p>
          <p><b>Index</b> = Σ(weight × score) ÷ Σ weights, rounded. A gauge’s contribution = its weight share × its score. Blank days carry the last value; a gauge not updated for more than 3 trading days is flagged stale and keeps its last value in the index. History needs 2 years of data before the first score.</p>
          <p><b>Formal alerts</b> (5 straight trading days): L1 Stress Watch: index ≥ 50 · L2 Financing Strain: index ≥ 60 and (BDCs ≥ 80 with loans ≥ 50, or CCC ≥ 80) · L3 Broad Correction: index ≥ 70, semiconductors ≥ 83, AI ETF ≥ 80 · L4 Systemic Dislocation: index ≥ 75, Nasdaq-100 at 100, and high-yield ≥ 500 bp or BDCs at 100. Each alert is an independent tripwire.</p>
          <p><b>Exit rule (recovery mode):</b> while the Nasdaq-100 is {pct(d.exitRule?.rebound ?? 0.2)} or more above its lowest close since its 2-year high, alerts whose conditions still hold show as paused, so they don’t stay lit deep into a recovery. First-confirmed dates never move.{d.exitRule?.currentRebound != null && <> Today the Nasdaq-100 is {pct(d.exitRule.currentRebound, 1)} above that low{d.exitRule.recoveryMode ? " (recovery mode on)" : ""}.</>} <b>Shock flag</b> (not an alert): index ≥ {d.shock?.threshold ?? 60} on a day when no alert has confirmed.</p>
          <p><b>Threshold sensitivity:</b> the range shown beside the index is today’s reading recomputed with every threshold moved {pct(d.scoreRange?.pct ?? 0.2)} tighter or looser.</p>
          <p><b>Sources</b> (retrieved {refreshedTxt}): Yahoo Finance dividend-adjusted daily closes, and ICE BofA option-adjusted spreads via FRED, which publish a day after the market date. {d.factors.map((f) => { const l = sourceLink(f.source); return l ? <span key={f.col}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a> ({longDate(f.lastDate)}) · </span> : null; })}</p>
        </div>
      </details>
      {bt && (
        <details className={s.fold}>
          <summary>Backtest &amp; validation</summary>
          <BacktestSummary b={bt} />
        </details>
      )}

      {d.model && (
        <details className={s.fold}>
          <summary>Model version and changes</summary>
          <div className={s.foldBody}>
            <p>Model v{d.model.version} · methodology last changed {longDate(d.model.changed)}. {d.model.note}</p>
            <ul className={s.levelList}>{[...d.model.changelog].reverse().map((c) => <li key={c.version}><b>v{c.version}</b><span>{c.note}</span></li>)}</ul>
          </div>
        </details>
      )}
      {d.score != null && (
        <p className={s.cite}>
          <b>Cite this reading:</b> KKReckons AI Market Stress Index, {d.score}/100 ({band(d.score)}), data through {longDate(d.asOf)}. https://www.kkreckons.com/ai-stress-index{" "}
          · <a href="#methodology">Method</a> · <a href="/standards">Editorial standards</a>
        </p>
      )}
      {/* Layer 4: for publishers who want to show the index on their own site. */}
      <EmbedBox />
      <p className={s.disclaim}>Stress bands describe today’s reading. Formal alerts need extra conditions held for 5 straight trading days, so the index can be Elevated (25+) before the first alert, Stress Watch, triggers at 50. Gauge scores are normalised 0–100 readings, not probabilities. A Normal reading is not a prediction that markets are safe or will rise.</p>
      <p className={s.fine}>{d.model ? `Model v${d.model.version}. ` : ""}Built and curated by KK Reddy. An indicator of market conditions, not a forecast. For information only; not financial advice. Market data as of {longDate(d.asOf)} · refreshed {refreshedTxt}.</p>
    </div>
  );
}
