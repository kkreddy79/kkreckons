import Link from "@/components/Link";
import { coverSmall, figSrc, figVariant, webpSrcSet } from "@/lib/figs";
import { stressBand } from "@/lib/stressBand";
import type { EditionContent, FullStory } from "@/lib/content";
import { editions, isPaywalled, longDate, themeSlug, themesOf, publisherName, shortDate, slugFor } from "@/lib/editions";
import { CORRECTIONS_EMAIL, correctionsHref, SITE_URL } from "@/lib/site";
import { followLinks, type Related } from "@/lib/related";
import type { LiveStress } from "@/lib/stress";
import type { DrawdownSummary } from "@/lib/drawdowns";
import { watchSummary } from "@/lib/watch";
import { LockIcon, OpenLockIcon, ScalesIcon, SunIcon } from "@/components/AboutIcons";
import StorySource, { SourceMark, storyPaid } from "@/components/StorySource";
import { Glossed } from "@/components/Glossary";
import ReadTracker from "@/components/ReadTracker";
import ShareRow from "@/components/ShareRow";
import Reactions from "@/components/Reactions";
import FigClamp from "@/components/FigClamp";
import MarketStrip from "@/components/MarketStrip";
import PrintImages from "@/components/PrintImages";
import SectionBar from "@/components/SectionBar";
import Listen from "@/components/Listen";
import NewYear from "@/components/NewYear";

const SECTION_NOTE: Record<string, string> = {
  "Pick of the day": "One story worth slowing down for",
  "India edition": "What moved in India",
  "World edition": "What moved everywhere else",
  "Top stories": "The day’s signals",
};

function sectionId(name: string) {
  return name.toLowerCase().replace(/[^a-z]+/g, "-");
}

/** Stories that would sit alone in a two-column row: the last of each odd-length run of image-less stories. */
function loneStories(stories: FullStory[]) {
  const lone = new Set<number>();
  let run: number[] = [];
  const flush = () => {
    if (run.length % 2 === 1) lone.add(run[run.length - 1]);
    run = [];
  };
  stories.forEach((s, i) => {
    if (s.image) flush();
    else run.push(i);
  });
  flush();
  return lone;
}

// AI Stress Index bands, with the fill bright enough to read on the dark card.
const bandOf = (score: number) => {
  const [name, lo, , , darkFill] = stressBand(score);
  return [name, lo, darkFill] as const;
};

/** A reading for the card: the one saved with the edition, or on Home the latest one (with its change and trend). */
type Reading = NonNullable<EditionContent["stressIndex"]> | (LiveStress & { backCalculated?: undefined });

/** The last 30 daily scores as a small line, scaled to their own range so small moves show. */
function Trend({ points }: { points: number[] }) {
  const lo = Math.min(...points);
  const hi = Math.max(...points, lo + 10);
  const xy = points.map((v, i) => `${((i / (points.length - 1)) * 100).toFixed(1)},${(28 - ((v - lo) / (hi - lo)) * 24).toFixed(1)}`);
  return (
    <svg className="ev-sx-spark" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label={`Last ${points.length} trading days: low ${Math.min(...points)}, high ${Math.max(...points)}`}>
      <polyline points={xy.join(" ")} fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** "Up 6 from 21 Oct" */
function changeText(score: number, prev: number | null | undefined, prevDate: string | null | undefined) {
  if (prev == null || !prevDate) return "";
  const d = score - prev;
  return d === 0 ? `Unchanged from ${shortDate(prevDate)}` : `${d > 0 ? "Up" : "Down"} ${Math.abs(d)} from ${shortDate(prevDate)}`;
}

/**
 * The AI Stress Index as one slim strip near the top of an edition (every edition from 22 Oct 2026, earlier
 * ones only when KK tagged a story): score, band, the day's change and a 30-day line on Home, and the
 * stories it relates to. Edition pages show the reading saved when the edition was published; Home the latest.
 */
function StressCard({ si, related, prevScore, drawdowns }: { si?: Reading; related: number[]; prevScore?: number | null; drawdowns?: DrawdownSummary | null }) {
  const live = si && "trend" in si ? si : null;
  const band = si && !live?.limited ? bandOf(si.score) : null;
  // A move into a new band since the previous reading is the news: call it out.
  const before = live ? live.prevScore : prevScore;
  const was = band && before != null ? bandOf(before) : null;
  const moved = band && was && was[0] !== band[0] ? `${band[1] > was[1] ? "Up" : "Down"} from ${was[0]}` : "";
  const notes = [
    live ? changeText(live.score, live.prevScore, live.prevDate) : "",
    si ? `${shortDate(si.asOf)} close${si.backCalculated ? " (back-calculated)" : ""}` : "Updated every trading day",
  ].filter(Boolean);
  return (
    <section className="ev-sx" aria-label="AI Stress Index">
      <div className="ev-sx-main">
        <p className="ev-sx-kicker" title="A daily 0–100 gauge of strain in AI stocks, financing and credit">
          AI Stress Index
        </p>
        <p className="ev-sx-read">
          {si && (
            <>
              <b style={{ color: band ? band[2] : "#fff" }}>{si.score}</b>
              <span>/100</span>
            </>
          )}
          {band ? <em style={{ background: band[2] }}>{band[0]}</em> : live?.limited ? <em className="ev-sx-limited">Limited data</em> : null}
          {moved && <strong className="ev-sx-new">New · {moved[0].toLowerCase() + moved.slice(1)}</strong>}
        </p>
        <p className="ev-sx-note">
          {notes.join(" · ")}
          {related.length > 0 && (
            <>
              {" · "}
              {related.length === 1 ? "Story" : "Stories"}{" "}
              {related.map((n) => (
                <a key={n} href={`#story-${n}`}>
                  {String(n).padStart(2, "0")}
                </a>
              ))}
            </>
          )}
        </p>
        {live && <WatchLine />}
        <DrawdownLine s={live ? drawdowns : null} />
      </div>
      {live && live.trend.length > 1 && <Trend points={live.trend} />}
      <Link className="ev-sx-cta" href="/ai-stress-index" prefetch={false}>
        Gauges →
      </Link>
    </section>
  );
}

/** Every edition links the stock-by-stock drawdown page; Home (live) adds today's numbers. */
function DrawdownLine({ s }: { s?: DrawdownSummary | null }) {
  const pct = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(Math.round(v * 100))}%`;
  return (
    <Link className="ev-sx-watch ev-sx-dd" href="/ai-stress-index/drawdowns" prefetch={false}>
      {s ? <>AI stocks from their peak: <b>median {pct(s.medianDrawdown)}</b>, {s.down50} of {s.count} down 50%+ →</> : <>How far AI stocks have fallen from their peak →</>}
    </Link>
  );
}

/** Home only (today's state, not a dated reading): "Watching 4 signs the AI build-out is breaking · 1 partly met". */
function WatchLine() {
  const w = watchSummary();
  const marked = [w.met && `${w.met} met`, w.partly && `${w.partly} partly met`].filter(Boolean).join(", ") || "none met";
  return (
    <Link className="ev-sx-watch" href="/ai-stress-index#watching" prefetch={false}>
      Watching {w.total} signs {w.thesis.charAt(0).toLowerCase() + w.thesis.slice(1)}: <b>{marked}</b> →
    </Link>
  );
}

/** Graphics more than 1.6× as tall as they are wide are shown cut to the text's height, with a button to expand. */
const TALL = 1.6;

/** The story's own page (/daily/<edition>/<n>), which link previews show with the story's headline and graphic. */
export const storyPageUrl = (date: string, n: number) => `${SITE_URL}/daily/${slugFor(date)}/${n}`;

/** `priority` is for a story page, where the graphic is the main thing on screen: load it at once, not lazily. */
export function StoryCard({ s, n, wide, full, id, date, as: H = "h3", priority = false }: { s: FullStory; n: number; wide: boolean; full?: boolean; id: string; date: string; as?: "h1" | "h3"; priority?: boolean }) {
  const tall = Boolean(s.imageW && s.imageH && s.imageH / s.imageW > TALL);
  const topic = themesOf(s)[0];
  const seen = new Set<string>();
  const follow = followLinks(date, n, s);
  const pic = s.image && (
    <a href={figSrc(s.image)} target="_blank" rel="noreferrer" className="ev-fig-link" aria-label="Open the full-size image" data-lightbox={s.imageAlt || s.title} data-lightbox-src={s.imageW ? figVariant(s.image, "lg") : undefined}>
      {s.imageW ? (
        <picture>
          <source
            type="image/webp"
            srcSet={webpSrcSet(s.image, s.imageW)}
            sizes={wide ? "(max-width: 700px) 100vw, 560px" : "(max-width: 700px) 100vw, 480px"}
          />
          <img src={figSrc(s.image)} alt={s.imageAlt || ""} width={s.imageW} height={s.imageH} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" />
        </picture>
      ) : (
        <img src={figSrc(s.image)} alt={s.imageAlt || ""} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} />
      )}
    </a>
  );
  return (
    <article id={`story-${n}`} className={`ev-story${wide ? " ev-wide" : ""}${s.image ? " ev-has-img" : ""}${s.image && H === "h3" && n % 2 === 0 ? " ev-flip" : ""}${full ? " ev-full" : ""}`}>
      <div className="ev-meta">
        <span className="ev-num">{n}</span>
        {s.category && (topic ? (
          <Link href={`/topics/${themeSlug(topic)}`} prefetch={false} className="ev-cat" title={`More on ${topic}`}>
            {s.category}
          </Link>
        ) : (
          <span className="ev-cat">{s.category}</span>
        ))}
        {s.tag && <span className="ev-tag">{s.tag}</span>}
      </div>
      <H>
        {s.url ? (
          <a href={s.url} target="_blank" rel="noreferrer">
            {s.title}
            <span className="ev-ext" aria-hidden>
              {" "}↗
            </span>
            <span className="sr-only"> (opens the source in a new tab)</span>
          </a>
        ) : (
          s.title
        )}
      </H>
      {follow.before && (
        <p className="ev-follow">
          Follow-up to <Link href={follow.before.href}>{follow.before.title}</Link> <small>· {shortDate(follow.before.date)}</small>
        </p>
      )}

      {s.image && (
        <figure className="ev-fig">
          {/* One control per graphic: tall ones get "Expand full graphic", the rest "View full size". Tapping the graphic opens the viewer either way. */}
          {tall ? <FigClamp>{pic}</FigClamp> : pic}
          {(s.imageCredit || !tall) && (
            <figcaption>
              {s.imageCredit && <span>{s.imageCredit}</span>}
              {!tall && (
                <a href={figSrc(s.image)} target="_blank" rel="noreferrer" data-lightbox={s.imageAlt || s.title}>
                  View full size ↗
                </a>
              )}
            </figcaption>
          )}
        </figure>
      )}

      <div className="ev-body">
        {s.points.length > 0 && (
          <ul className="ev-points">
            {s.points.map((p) => (
              <li key={p}>
                <Glossed text={p} seen={seen} id={id} />
              </li>
            ))}
          </ul>
        )}

        {s.numbers.length > 0 && (
          <dl className="ev-nums">
            {s.numbers.map(([v, l]) => (
              <div key={v + l}>
                <dt>{v}</dt>
                <dd>{l}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {/* Beside a graphic, "Other side" runs full width under it (see .ev-has-img in globals.css). */}
      <div className="ev-pair">
      {s.why && (
        <p className="ev-why">
          <SunIcon className="ev-ic" />
          <span>
            <b>Why it matters</b> <Glossed text={s.why} seen={seen} id={id} />
          </span>
        </p>
      )}
      {s.other && (
        <p className="ev-other">
          <ScalesIcon className="ev-ic" />
          <span>
            <b>{s.other.startsWith("What to watch") ? "Watch next" : "Other side"}</b>{" "}
            <Glossed text={s.other.replace(/^What to watch:\s*(.)/, (_, c: string) => c.toUpperCase())} seen={seen} id={id} />
          </span>
        </p>
      )}
      </div>

      {s.also.length > 0 && (
        <p className="ev-also">
          Also read:{" "}
          {s.also.map((a, i) => (
            <span key={a.url}>
              {i > 0 && " · "}
              <a href={a.url} target="_blank" rel="noreferrer">
                {a.title}
              </a>
            </span>
          ))}
        </p>
      )}

      {follow.after.length > 0 && (
        <div className="ev-next">
          <b>What happened next</b>
          <ul>
            {follow.after.map((f) => (
              <li key={f.href}>
                <Link href={f.href}>{f.title}</Link> <small>· {shortDate(f.date)}</small>
                {f.update && <span>{f.update}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Reactions date={date} n={n} />

      {/* Source and sharing share one line (they wrap only when the card is too narrow). */}
      <div className="ev-foot">
        <StorySource s={s} id={id} summary={false} short />
        <ShareRow url={storyPageUrl(date, n)} slice={s.emailHead || s.title} image={s.image || undefined} compact />
      </div>
    </article>
  );
}

/** Four tiles: the "View as cards" chip. */
function CardsIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">
      <rect x="0" y="0" width="6" height="6" rx="1.5" />
      <rect x="8" y="0" width="6" height="6" rx="1.5" />
      <rect x="0" y="8" width="6" height="6" rx="1.5" />
      <rect x="8" y="8" width="6" height="6" rx="1.5" />
    </svg>
  );
}

/** Links to this site open in the same tab, as site paths (so previews link to their own copy). */
function readingHref(url: string) {
  return url.startsWith(SITE_URL + "/") ? url.slice(SITE_URL.length) : url;
}

/** The day's research brief, teased at the top: readers otherwise only meet it at the very end. */
function SpecialReport({ r }: { r: EditionContent["reading"][number] }) {
  const href = readingHref(r.url);
  const own = href.startsWith("/");
  return (
    <a className="ev-special" href={href} {...(own ? {} : { target: "_blank", rel: "noreferrer" })}>
      <span className="ev-special-tag">Special report today</span>
      <b>{r.title}</b>
      {r.note && <small>{r.note}</small>}
      <span className="ev-special-go">
        Read the report <span aria-hidden>→</span>
      </span>
    </a>
  );
}

/** The edition's special report, pointed at from the newsletter data (`special`): after the numbers of the day, before the stories. */
function SpecialPointer({ sp }: { sp: NonNullable<EditionContent["special"]> }) {
  const href = readingHref(sp.url);
  const own = href.startsWith("/");
  const ext = own ? {} : { target: "_blank", rel: "noreferrer" };
  return (
    <aside className="ev-sp" aria-labelledby="ev-sp-title">
      <p className="ev-sp-kicker">{sp.kicker}</p>
      <h2 id="ev-sp-title">
        <a href={href} {...ext}>
          {sp.title}
        </a>
      </h2>
      {sp.intro && <p className="ev-sp-intro">{sp.intro}</p>}
      <a className="ev-sp-cta" href={href} {...ext}>
        {sp.cta} <span aria-hidden>→</span>
      </a>
    </aside>
  );
}

/** An edition in the KKReckons design: slice, key numbers, sections of stories, further reading. */
export default function EditionView({
  e,
  headingLevel = "h1",
  showDate = true,
  showCatchUp = false,
  related = [],
  signup,
  liveStress,
  liveDrawdowns,
  prevStressScore,
  children,
}: {
  e: EditionContent;
  headingLevel?: "h1" | "h2";
  /** Off where the page already shows the date (edition pages have it in the breadcrumb). */
  showDate?: boolean;
  /** Home: lets the reader's browser count the editions they have missed ("Welcome back" note). */
  showCatchUp?: boolean;
  /** Earlier or later stories naming the same companies, people or policies (see lib/related.ts). */
  related?: Related[];
  /** Shown under the share row (Home's email sign-up). */
  signup?: React.ReactNode;
  /** Home: today's AI Stress Index reading, shown instead of the one saved with the edition. */
  liveStress?: LiveStress | null;
  /** Home: the drawdown monitor's headline numbers (/ai-stress-index/drawdowns). */
  liveDrawdowns?: DrawdownSummary | null;
  /** Edition pages: the previous edition's saved index score, to flag a move into a new band. */
  prevStressScore?: number | null;
  children?: React.ReactNode;
}) {
  const H = headingLevel;
  const count = e.sections.reduce((n, s) => n + s.stories.length, 0);
  // Story graphics; with two or more the edition has a "day in cards" page (app/daily/[slug]/cards).
  const cards = e.sections.flatMap((sec) => sec.stories).filter((s) => s.image).length;
  // "Today in 30 seconds", right under the headline.
  const digest = count > 2 && (
    <nav className="ev-30s" id={`digest-${e.date}`} aria-labelledby={`t30-${e.date}`}>
      <div className="ev-30s-head">
        <h2 id={`t30-${e.date}`}>Today in 30 seconds</h2>
        {/* Key to the icon at the end of each row; the rows carry their own labels for screen readers. */}
        <p className="ev-30s-key" aria-hidden>
          <span>
            <span className="ev-mark ev-mark-free ev-mark-sm">
              <OpenLockIcon />
            </span>
            Source is free
          </span>
          <span>
            <span className="ev-mark ev-mark-paid ev-mark-sm">
              <LockIcon />
            </span>
            Source is paywalled
          </span>
        </p>
      </div>
      <ol>
        {e.sections
          .flatMap((sec) => sec.stories)
          .map((s, i) => (
            <li key={s.title}>
              <a href={`#story-${i + 1}`}>
                <span className="ev-30s-n">{String(i + 1).padStart(2, "0")}</span>
                <span>
                  {s.emailHead || s.title}
                </span>
                {storyPaid(s) ? (
                  <span className="ev-mark ev-mark-paid" role="img" aria-label="The original article is behind the publisher's paywall. The KKReckons summary is free." title="The original article is behind the publisher's paywall. The KKReckons summary is free.">
                    <LockIcon />
                  </span>
                ) : (
                  <span className="ev-mark ev-mark-free" role="img" aria-label="The original article is free to read." title="The original article is free to read.">
                    <OpenLockIcon />
                  </span>
                )}
              </a>
            </li>
          ))}
      </ol>
      {cards >= 2 && (
        <Link href={`/daily/${slugFor(e.date)}/cards`} prefetch={false} className="ev-30s-cards">
          <CardsIcon />
          <span>
            <b>See today as visual cards</b>
            <small>One picture explainer per story</small>
          </span>
          <span className="ev-30s-go" aria-hidden>
            →
          </span>
        </Link>
      )}
    </nav>
  );
  const tracked = e.sections.flatMap((sec) => sec.stories).flatMap((s, i) => (s.stressIndex ? [i + 1] : []));
  const special = e.reading.find((r) => r.special);
  let n = 0;

  return (
    <div className="ev" id={`ev-${e.date}`}>
      {e.date === "2027-01-01" && <NewYear />}
      <section className={`ev-head${e.cover ? " ev-head-cover" : ""}`}>
        <p className={`ev-kicker${showDate ? "" : " ev-kicker-size"}`}>
          {showDate && longDate(e.date)}
          <span className="ev-size">
            {count} {count === 1 ? "story" : "stories"} · {e.readingMinutes} min read
          </span>
        </p>
        <H className="ev-slice">{e.slice || "Today’s briefing"}</H>
        {/* The slice is a wordplay line; the takeaway sentence under it says plainly what the day is about. */}
        {e.takeaway?.line && <p className="ev-dek">{e.takeaway.line}</p>}
        {/* The day's cover: beside the headline on wide screens, under it on phones. It gives each edition its own face. */}
        {e.cover && (
          <picture className="ev-cover">
            <source type="image/webp" srcSet={coverSmall(e.cover)} />
            <img src={figSrc(e.cover)} alt={e.coverAlt && e.coverAlt !== e.slice ? e.coverAlt : ""} width={1600} height={900} decoding="async" />
          </picture>
        )}
        <div className="ev-tools">
          <ShareRow url={`${SITE_URL}/daily/${slugFor(e.date)}`} slice={e.slice} />
          <Listen rootId={`ev-${e.date}`} minutes={e.readingMinutes} />
        </div>
        {signup}
      </section>
      {e.sections.length > 1 && (
        <SectionBar
          watch={`digest-${e.date}`}
          items={[
            ...e.sections.map((s) => ({ id: sectionId(s.name), label: s.name, count: s.stories.length })),
            ...(e.reading.length > 0 ? [{ id: "further-reading", label: "Further reading" }] : []),
          ]}
        />
      )}
      <PrintImages />

      <ReadTracker date={e.date} editions={showCatchUp ? editions.map((x) => x.date) : undefined} />
      {special && <SpecialReport r={special} />}
      {digest}

      {(tracked.length > 0 || e.stressIndex || liveStress) && <StressCard si={liveStress ?? e.stressIndex} related={tracked} prevScore={prevStressScore} drawdowns={liveDrawdowns} />}
      {e.markets && e.markets.assets.length > 0 && <MarketStrip m={e.markets} />}

      {e.callouts.length > 0 && (
        <section className="ev-callouts" aria-label="Numbers of the day">
          {e.callouts.map((c, i) => {
            const body = (
              <>
                <b>{c.num}</b>
                <span>{c.text}</span>
              </>
            );
            return c.url ? (
              <a key={c.num} className={`ev-call ev-call-${i % 2}`} href={c.url} target="_blank" rel="noreferrer">
                {body}
              </a>
            ) : (
              <div key={c.num} className={`ev-call ev-call-${i % 2}`}>
                {body}
              </div>
            );
          })}
        </section>
      )}

      {e.special && <SpecialPointer sp={e.special} />}

      {e.sections.map((sec) => (
        <section
          key={sec.name}
          className="ev-section"
          data-sec={sectionId(sec.name)}
          id={sectionId(sec.name)}
          aria-labelledby={`${sectionId(sec.name)}-t`}
        >
          <div className="ev-sec-head">
            <h2 id={`${sectionId(sec.name)}-t`}>{sec.name}</h2>
            <p>{SECTION_NOTE[sec.name] || ""}</p>
          </div>
          <div className={`ev-grid${sec.name === "Pick of the day" ? " ev-grid-pick" : ""}`}>
            {(() => {
              const lone = loneStories(sec.stories);
              return sec.stories.map((s, i) => {
                n += 1;
                return (
                  <StoryCard
                    key={s.title}
                    s={s}
                    n={n}
                    id={`qs-${e.date}-${n}`}
                    date={e.date}
                    wide={sec.name === "Pick of the day"}
                    full={lone.has(i)}
                  />
                );
              });
            })()}
          </div>
        </section>
      ))}

      <div className={`ev-end${e.reading.length ? "" : " ev-end-solo"}`}>
        {e.reading.length > 0 && (
          <section className="ev-reading" id="further-reading" aria-labelledby="fr-t">
            <h2 id="fr-t">Further reading</h2>
            <ul>
              {e.reading.map((r) => (
                <li key={r.url + r.title} className={r.special ? "ev-reading-special" : undefined}>
                  {r.special && <span className="ev-special-tag">Special report</span>}
                  {readingHref(r.url).startsWith("/") ? (
                    <a href={readingHref(r.url)}>
                      {r.title} <span aria-hidden>→</span>
                    </a>
                  ) : (
                    <a href={r.url} target="_blank" rel="noreferrer">
                      {r.title} <span aria-hidden>↗</span>
                    </a>
                  )}
                  {(r.note || publisherName(r.url)) && (
                    <small>
                      {r.note || publisherName(r.url)}
                      <SourceMark paid={isPaywalled(r.url)} />
                    </small>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {children}
      </div>

      <p className="ev-poll">
        Was this briefing useful?
        {(["yes", "somewhat", "no"] as const).map((v) => (
          <Link key={v} href={`/feedback/${slugFor(e.date)}/${v}`} rel="nofollow" prefetch={false}>
            {v === "yes" ? "Yes" : v === "somewhat" ? "Somewhat" : "Not really"}
          </Link>
        ))}
      </p>

      {related.length > 0 && (
        <section className="ev-related" aria-labelledby={`rel-${e.date}`}>
          <h2 id={`rel-${e.date}`}>Related coverage</h2>
          <ul>
            {related.map((r) => (
              <li key={r.href}>
                <Link href={r.href}>
                  <small>{shortDate(r.date)}</small>
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {CORRECTIONS_EMAIL && (
        <p className="ev-fix">
          Spotted an error? <a href={correctionsHref(longDate(e.date))}>Tell us</a> and we’ll correct it.
        </p>
      )}
    </div>
  );
}
