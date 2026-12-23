import Link from 'next/link';
import { AuthNavigation } from '../components/auth-provider';

const roadmap = [
  {
    number: '01',
    title: 'Follow every delivery',
    description: 'A persistent ball-by-ball timeline, with ordered updates when you reconnect.',
  },
  {
    number: '02',
    title: 'Bring your cricket instinct',
    description: 'Over predictions, fan conversations, and a live leaderboard.',
  },
  {
    number: '03',
    title: 'See more of the game',
    description: 'AI commentary and match answers grounded in the scorecard.',
  },
];

export default function Home() {
  return (
    <div className="shell">
      <header className="flex items-center justify-between gap-4 py-7">
        <Link className="brand" href="/" aria-label="KrikPulse home">
          <span className="brand-mark" aria-hidden="true">
            K
          </span>
          KrikPulse<span className="brand-dot">.</span>
        </Link>
        <AuthNavigation />
      </header>
      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow">
              <span aria-hidden="true" /> THE NEXT INNINGS OF CRICKET
            </p>
            <h1 id="hero-title">
              Every Ball.
              <br />
              Every Fan.
              <br />
              <span>In Sync.</span>
            </h1>
            <p className="subtitle">AI-Powered Real-Time Cricket Intelligence Platform</p>
            <p className="intro">
              Closer to the action. Connected to the crowd. We’re building a new home for the way
              you follow cricket.
            </p>
            <a className="roadmap-link" href="#roadmap">
              Explore what’s ahead <span aria-hidden="true">↗</span>
            </a>
          </div>
          <div className="field-art" aria-hidden="true">
            <div className="field-ring ring-one" />
            <div className="field-ring ring-two" />
            <div className="field-ring ring-three" />
            <div className="pitch">
              <span className="crease top" />
              <span className="crease bottom" />
              <span className="stumps top" />
              <span className="stumps bottom" />
            </div>
            <div className="trajectory" />
            <div className="ball" />
            <span className="field-caption">THE GAME CONNECTS US.</span>
            <span className="art-coordinate">22 YARDS. ENDLESS POSSIBILITIES.</span>
          </div>
        </section>
        <aside className="status-strip" aria-label="Project status">
          <span className="status-tag">FOUNDATION / PHASE 01</span>
          <p>The groundwork is in. Live matches and fan features are still in development.</p>
        </aside>
        <section id="roadmap" className="roadmap" aria-labelledby="roadmap-title">
          <div className="section-heading">
            <p className="eyebrow">BUILT AROUND THE GAME</p>
            <h2 id="roadmap-title">One match. More ways to be part of it.</h2>
          </div>
          <div className="roadmap-grid">
            {roadmap.map((item) => (
              <article key={item.number} className="roadmap-card">
                <div className="card-top">
                  <span>{item.number}</span>
                  <span className="planned">PLANNED</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-4">
        <span className="footer-brand">KrikPulse</span>
        <p>Krikbuzz Live - India AI Open 2026</p>
        <span>Every Ball. Every Fan. In Sync.</span>
      </footer>
    </div>
  );
}
