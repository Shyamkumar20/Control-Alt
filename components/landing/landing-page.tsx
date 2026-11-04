"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import type { LandingData } from "@/lib/landing";
import "./landing.css";

const NF = new Intl.NumberFormat("en-US");

function formatRepoScale(total: number): string {
  if (total < 1_000) return NF.format(total);
  return `${NF.format(Math.floor(total / 1_000) * 1_000)}+`;
}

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
  const rootRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [thresholdIndex, setThresholdIndex] = useState(4);

  const thresholds = data?.thresholds ?? [];
  const categories = data?.categories ?? [];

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

  return (
    <div className={`landing ${live ? "is-live" : ""}`} ref={rootRef}>
      <section className="hero">
        <div className="hero-frame">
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
                data-hide="sm"
              >
                GitHub
              </a>
              <ThemeToggle />
              <Link href="/directory" className="nav-cta" data-hide="sm">
                Browse directory
                <ArrowIcon />
              </Link>
            </div>
          </nav>

          <div className="hero-wordmark" aria-hidden="true">
            CONTROLALT
          </div>

          <div className="hero-scene">
            <div className="hero-orb-wrap" aria-hidden="true">
              <div className="hero-orb">
                <span className="hero-orb__ring hero-orb__ring--one" />
                <span className="hero-orb__ring hero-orb__ring--two" />
                <span className="hero-orb__ring hero-orb__ring--three" />
                <span className="hero-orb__node hero-orb__node--one" />
                <span className="hero-orb__node hero-orb__node--two" />
                <span className="hero-orb__node hero-orb__node--three" />
              </div>
            </div>
          </div>

          <div className="hero-base">
            <div className="hero-base__left">
              <span className="hero-base__mark" aria-hidden="true">
                <Mark />
              </span>
              <div className="hero-base__copy">
                <p className="hero-base__claim">
                  Open-source software, ranked by the stars GitHub actually
                  reports.
                </p>
                {data ? (
                  <p className="hero-base__meta">
                    <strong>{formatRepoScale(data.total)}</strong> repositories{" "}
                    <span>live from GitHub</span>
                  </p>
                ) : null}
                <div className="hero-base__actions">
                  <Link href="/directory" className="hero-base__cta">
                    Open the directory
                    <ArrowIcon />
                  </Link>
                  <Link href="/categories" className="hero-base__link">
                    Browse categories
                  </Link>
                </div>
              </div>
            </div>
            <h1 className="hero-base__tagline">
              Every tool
              <br />
              is a real repo.
            </h1>
          </div>
        </div>
      </section>

      <div className="landing-rest">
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
          </div>

          <div className="cats__bars" data-ui>
            {categories.map((category) => (
              <Link
                key={category.slug}
                href={`/directory?category=${category.slug}`}
                className="bar"
                data-reveal
              >
                <span>{category.name}</span>
                <span className="bar__count">{NF.format(category.count)}</span>
              </Link>
            ))}

            <p className="cats__note">
              Each shelf is a set of GitHub topics, so every tool sorts itself
              in. <Link href="/categories">Open all nine →</Link>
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
