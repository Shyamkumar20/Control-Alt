"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search, Star } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import type { LandingData, LandingRow } from "@/lib/landing";
import "./landing.css";

const NF = new Intl.NumberFormat("en-US");

const TABS = [
  {
    label: "All software",
    title: "The whole table",
    body: "Every repository the directory holds, ordered by the stars it carries today.",
  },
  {
    label: "Trending",
    title: "Still being pushed",
    body: "Ten thousand stars or more, and a push in the last ninety days. Big and alive.",
  },
  {
    label: "Docker / Self-host",
    title: "Runs on your box",
    body: "Docker and self-hosting topics only, for the software you run on hardware you own.",
  },
];

const STEPS = [
  {
    line: "First, name the tool you pay for.",
    note: "Search for the thing you're leaving, or for what it does.",
  },
  {
    line: "Then check the repo is alive.",
    note: "Stars, licence and last-push date are read from GitHub, not typed in by hand.",
  },
  {
    line: "Next, filter to what self-hosts.",
    note: "Docker and self-hosting topics, when the box has to be yours.",
  },
  {
    line: "Finally, keep the change.",
    note: "Every entry links straight to its own repository on GitHub.",
  },
];

const KEYS = "CONTROLALT".split("");

interface LandingPageProps {
  data: LandingData | null;
}

export function LandingPage({ data }: LandingPageProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const parallaxRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState(0);
  const [thresholdIndex, setThresholdIndex] = useState(4);

  const rows = data?.rows ?? [];
  const thresholds = data?.thresholds ?? [];
  const categories = data?.categories ?? [];
  const showcase: LandingRow[] = data?.showcase ?? [];

  const filteredRows = query.trim()
    ? rows.filter((row) =>
        `${row.name} ${row.description} ${row.language ?? ""} ${row.license ?? ""} ${row.topics.join(" ")}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      )
    : rows;

  const activeRow = showcase[tab] ?? showcase[0] ?? null;
  const threshold = thresholds[thresholdIndex] ?? thresholds[0] ?? null;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    setLive(true);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-inview", "true");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
    );

    root
      .querySelectorAll("[data-reveal]")
      .forEach((element) => observer.observe(element));

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const element = parallaxRef.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const progress = Math.min(
        Math.max((window.innerHeight - rect.top) / (window.innerHeight + rect.height), 0),
        1
      );
      element.style.setProperty("--drift", `${(progress - 0.5) * 44}px`);
    };
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim().slice(0, 80);
    router.push(trimmed ? `/directory?q=${encodeURIComponent(trimmed)}` : "/directory");
  }

  return (
    <div className={`landing ${live ? "is-live" : ""}`} ref={rootRef}>
      <section className="hero">
        <div className="wrap">
          <nav className="hero-nav" aria-label="Main">
            <Link href="/" className="brand">
              <Mark />
              ControlAlt
            </Link>
            <div className="nav-links">
              <Link href="/directory">Directory</Link>
              <Link href="/categories" data-hide="sm">
                Categories
              </Link>
              <a
                href="https://github.com/Shyamkumar20/Control-Alt"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub
              </a>
              <ThemeToggle />
            </div>
          </nav>

          <div className="hero-copy">
            <h1>
              Every tool
              <br />
              is a real repo
            </h1>
            <p>Open-source software, ranked by the stars GitHub reports.</p>
            <Link href="/directory" className="hero-cta">
              Open the directory
              <ArrowIcon />
            </Link>
          </div>
        </div>

        <div className="wrap">
          {data ? (
            <div className="hero-count">
              <strong>{NF.format(data.total)}</strong>
              <span>repositories indexed</span>
            </div>
          ) : null}
        </div>

        <div className="stage-shutter">
            <div className="stage">
              <div className="frag-parallax" ref={parallaxRef}>
                <div className="hero-frag" data-ui>
                  <form onSubmit={submitSearch} role="search">
                    <div className="hero-frag__field">
                      <Search aria-hidden="true" />
                      <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search the directory"
                        aria-label="Search the directory"
                        maxLength={80}
                      />
                    </div>
                  </form>

                  {filteredRows.length === 0 ? (
                    <p className="hero-frag__empty">
                      {rows.length === 0
                        ? "Open the directory to browse every entry."
                        : `Nothing in these top rows matches “${query.trim()}”. Press Enter to search all ${NF.format(data?.total ?? 0)}.`}
                    </p>
                  ) : (
                    filteredRows.map((row, index) => (
                      <Link
                        key={row.fullName}
                        href={`/tool/${row.fullName.split("/").map(encodeURIComponent).join("/")}`}
                        className="hero-row"
                        data-selected={index === 0 ? "true" : "false"}
                      >
                        <span>
                          <span className="hero-row__name">{row.name}</span>
                          <span className="hero-row__meta">
                            {[row.language, row.license].filter(Boolean).join(" · ") ||
                              "Public repository"}
                          </span>
                        </span>
                        <span className="hero-row__stars">
                          {NF.format(row.stars)}
                          <Star className="star" aria-hidden="true" />
                        </span>
                      </Link>
                    ))
                  )}
                </div>
              </div>
            </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap showcase">
          <div className="plate" data-ui data-reveal>
            {activeRow ? (
              <>
                <div className="plate__top">
                  <div>
                    <div className="plate__name">{activeRow.name}</div>
                    <div className="plate__repo">{activeRow.fullName}</div>
                  </div>
                </div>
                <p className="plate__desc">{activeRow.description}</p>
                <div className="plate__stats">
                  <div className="plate__stat">
                    <span>Stars</span>
                    <strong>{NF.format(activeRow.stars)}</strong>
                  </div>
                  <div className="plate__stat">
                    <span>Forks</span>
                    <strong>{NF.format(activeRow.forks)}</strong>
                  </div>
                  <div className="plate__stat">
                    <span>Licence</span>
                    <strong>{activeRow.license ?? "n/a"}</strong>
                  </div>
                  <div className="plate__stat">
                    <span>Language</span>
                    <strong>{activeRow.language ?? "n/a"}</strong>
                  </div>
                </div>
                <div className="plate__topics">
                  {activeRow.topics.slice(0, 4).map((topic) => (
                    <span key={topic}>{topic}</span>
                  ))}
                </div>
              </>
            ) : (
              <p className="plate__desc">
                The directory is empty right now. Everything here fills in the
                moment a repository is added.
              </p>
            )}
          </div>

          <div className="showcase__side">
            <div className="tabs" data-reveal>
              {TABS.map((item, index) => (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={index === tab}
                  onClick={() => setTab(index)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="showcase__mid" data-reveal>
              <h2>{TABS[tab].title}</h2>
              <p>{TABS[tab].body}</p>
            </div>

            <div className="showcase__actions" data-reveal>
              <Link href="/directory" className="cell cell--ink">
                Open the directory
              </Link>
              <Link href="/categories" className="cell cell--soft">
                Browse categories
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap stats">
          <div className="stats__top" data-reveal>
            <h2>How many stars?</h2>
            {threshold ? (
              <div className="slider" data-ui>
                <label className="slider__label" htmlFor="star-floor">
                  <span>Minimum stars</span>
                  <b>{threshold.label}</b>
                </label>
                <input
                  id="star-floor"
                  type="range"
                  min={0}
                  max={Math.max(thresholds.length - 1, 0)}
                  step={1}
                  value={thresholdIndex}
                  onChange={(event) => setThresholdIndex(Number(event.target.value))}
                  aria-valuetext={`At least ${threshold.label} stars`}
                />
              </div>
            ) : null}
          </div>

          <div className="stats__tabs" data-ui data-reveal>
            <div className="stats__tab stats__tab--head">
              <span>Sort</span>
              <b>Most stars</b>
            </div>
            {(data?.tabs ?? []).map((item, index) => (
              <div
                key={item.label}
                className="stats__tab"
                data-active={index === 0 ? "true" : "false"}
              >
                {item.label}
                <b>{NF.format(item.count)}</b>
              </div>
            ))}
          </div>

          <div className="stats__bottom" data-reveal>
            <p className="stat-figure">
              {threshold ? NF.format(threshold.count) : "0"}
              <em>repos</em>
            </p>
            <p className="stat-working">
              Repositories in the directory at or above that star count,
              counted from the same table the directory reads.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap cats">
          <div className="cats__head" data-reveal>
            <h2 className="cats__word">Categories</h2>

            {data && data.recent.length > 0 ? (
              <div className="recent" data-ui>
                <span className="recent__label">Just added</span>
                {data.recent.map((row) => (
                  <div className="recent__row" key={row.fullName}>
                    <span>{row.name}</span>
                    <b>
                      {new Date(row.createdAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}
                    </b>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="cats__bars" data-ui>
            {categories.map((category, index) => (
              <details
                key={category.slug}
                className="bar"
                open={index === 0}
                data-reveal
              >
                <summary>
                  {category.name}
                  <span className="bar__count">{NF.format(category.count)}</span>
                  <PlusIcon />
                </summary>
                <div className="bar__panel">
                  {category.tools.map((tool) => (
                    <div className="bar__item" key={tool.name}>
                      {tool.name}
                      <span>
                        {NF.format(tool.stars)}
                        <Star className="star" aria-hidden="true" />
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            ))}

            <p className="cats__note">
              Each shelf is a set of GitHub topics rather than a hand-written
              list, so {data ? NF.format(data.total) : "every"} repository sorts
              itself in. <Link href="/categories">Open all nine →</Link>
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap steps">
          {STEPS.map((step, index) =>
            index === 0 ? (
              <div
                key={step.line}
                className="step"
                style={{ ["--stage" as string]: index }}
                data-reveal
              >
                <h2>{step.line}</h2>
                <p>{step.note}</p>
              </div>
            ) : (
              <div
                key={step.line}
                className="step"
                style={{ ["--stage" as string]: index }}
                data-reveal
              >
                <h3>{step.line}</h3>
                <p>{step.note}</p>
              </div>
            )
          )}
        </div>
      </section>

      <div className="close-band">
        <Link href="/directory" className="close" aria-label="Open the directory">
          <h2>Browse</h2>
        </Link>
      </div>

      <footer className="footer">
        <div className="wrap">
          <div className="keys" aria-hidden="true">
            {KEYS.map((letter, index) => (
              <div
                key={`${letter}-${index}`}
                className={`key ${index === 7 ? "key--space" : ""}`}
                data-k={letter}
                style={{
                  height: `${62 + ((index * 37) % 39)}%`,
                }}
              />
            ))}
          </div>

          <p className="footer__line">
            Control + Alt was how you restarted a computer. Now it is how you
            find software you actually own.
          </p>

          <div className="footer__grid">
            <div className="footer__col">
              <Link href="/directory">Directory</Link>
              <Link href="/categories">Categories</Link>
            </div>
            <div className="footer__col">
              <a
                href="https://github.com/Shyamkumar20/Control-Alt"
                target="_blank"
                rel="noopener noreferrer"
              >
                Source
              </a>
              <a
                href="https://github.com/Shyamkumar20/Control-Alt/blob/main/README.md"
                target="_blank"
                rel="noopener noreferrer"
              >
                README
              </a>
            </div>
            <p className="footer__note">
              Every entry is a public GitHub repository. Stars, forks, licences
              and last-push dates are read from the API, never typed in.
            </p>
          </div>

          <div className="footer__end">
            <span>ControlAlt · open-source directory</span>
            <Link href="/directory" className="footer__btn">
              Open the directory
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Mark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="brand-mark"
      aria-hidden="true"
    >
      <path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      className="bar__plus"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M7 1v12M1 7h12" />
    </svg>
  );
}
