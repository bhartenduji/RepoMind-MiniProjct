import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Image,
} from "lucide-react";
import { Link } from "react-router-dom";
import { CodeBlock, CopyButton, Eyebrow, GithubMark } from "../components";

import { useHomeMotion } from "../motion";

const SITE = "https://www.tasteskill.dev";
const projects = [
  { name: "Pulsefeed", image: "/work/pulsefeed-sdks.webp" },
  { name: "Saltmarsh", image: "/work/saltmarsh.webp" },
  { name: "Architecture", image: "/work/atelier-nord.webp" },
  { name: "Oriel", image: "/work/oriel.webp" },
];

function ProjectPreview() {
  const [selected, setSelected] = useState(0);
  return (
    <>
      <div className="demo-tabs" role="tablist" aria-label="Website examples">
        {projects.map(({ name }, index) => (
          <button key={name} id={`project-tab-${index}`} type="button" role="tab"
            aria-controls={`project-panel-${index}`} aria-selected={selected === index}
            tabIndex={selected === index ? 0 : -1} className={selected === index ? "active" : ""}
            onClick={() => setSelected(index)}
            onKeyDown={event => {
              const destinations: Record<string, number> = {
                ArrowLeft: (index + projects.length - 1) % projects.length,
                ArrowRight: (index + 1) % projects.length, Home: 0, End: projects.length - 1
              };
              const next = destinations[event.key];
              if (next === undefined) return;
              event.preventDefault();
              setSelected(next);
              document.getElementById(`project-tab-${next}`)?.focus();
            }}>{name}</button>
        ))}
      </div>
      <div className="preview-scene">
        <div className="hero-browser">
          <div className="preview-mask">
            <div className="preview-track" style={{ transform: `translateX(${-100 * selected}%)` }}>
              {projects.map(({ name, image }, index) => (
                <div key={name} className="preview-slide" role="tabpanel" id={`project-panel-${index}`}
                  aria-labelledby={`project-tab-${index}`} aria-hidden={selected !== index}>
                  <img src={image} alt={name + " website built with Taste Skill"} draggable={false} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

const faqItems = [
  ["What does the skill need?", "Requires Node 22+ and Chrome, Edge or Chromium. Bundled photos work offline. Downloading extra photos, fonts or icons needs an internet connection."],
  ["How do I use it after installing?", "Open a project in your agent and describe the page you need. Try “Build a portfolio for my work” and add the details that matter to you."],
  ["Where do the pictures come from?", "Bring your own assets, let your agent find suitable images online, or generate artwork when your agent supports it."],
  ["Does it work with React, Vue, Svelte or plain HTML?", "Yes. Your agent keeps your project’s framework. In an empty folder it starts with plain HTML unless you ask for a specific stack."],
  ["Can it build a dashboard?", "Yes. Tell your agent what you want to track and who will use it. It can build charts, tables and filters around that workflow."],
  ["Where did the older skills go?", "The earlier design skills live in taste-skill-classics. The image tools are in imagegen-skills. Both keep their original install names."],
];

function FeatureCard({ title, children, visual }: { title: string; children: ReactNode; visual: ReactNode }) {
  return (
    <article className="feature-card">
      <div className="feature-visual">{visual}</div>
      <div className="feature-copy">
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </article>
  );
}

function PhotoLibrary() {
  return (
    <div className="photo-library">
      <div className="library-head"><Image size={15} /><span>Wikimedia Commons</span><span>3 saved to assets/</span></div>
      <div className="bean-row">
        <span className="bean-photo green"></span><span>75 degrees<br /><small>green coffee</small></span><small>CC BY-SA</small>
      </div>
      <div className="bean-row">
        <span className="bean-photo roast"></span><span>385 degrees<br /><small>cinnamon roast</small></span><small>CC BY-SA</small>
      </div>
      <div className="bean-row">
        <span className="bean-photo dark"></span><span>440 degrees<br /><small>full city roast</small></span><small>CC BY-SA</small>
      </div>
      <div className="library-foot"><Check size={14} /> credits recorded</div>
    </div>
  );
}

function CheckReport() {
  const rows = [
    ["few-pictures", "Only 2 pictures on the page, it needs 4", "FAIL"],
    ["off-centre", "Margins 140px left, 60px right at 1440", "FAIL"],
    ["edge-text", "Text 10px from the edge at 390", "FAIL"],
    ["blank-gap", "A 380px stretch holds nothing", "WARN"],
  ];
  return (
    <div className="check-report">
      <div className="check-tabs"><span>1440</span><span>768</span><span>390</span></div>
      {rows.map(([name, text, state]) => (
        <div className="report-row" key={name}>
          <span className={"report-state " + state.toLowerCase()}>{state}</span>
          <div><b>{name}</b><p>{text}</p></div>
          <span className="report-fixed">Fixed</span>
        </div>
      ))}
      <div className="report-progress"><span>Round 1</span><span>Round 2</span><b>0 FAIL, 0 WARN</b></div>
    </div>
  );
}

function DashboardVisual() {
  return (
    <div className="dashboard">
      <div className="dash-top"><b>Overview</b><span>This week⌄</span></div>
      <div className="dash-metrics">
        <div><small>Orders</small><b>1,284</b><span>+6.2%</span></div>
        <div><small>Revenue</small><b>€38.4k</b><span>+3.1%</span></div>
        <div><small>Returns</small><b>2.4%</b><span>−0.3</span></div>
      </div>
      <div className="chart-title"><span>Revenue by day</span><small>avg €5.5k</small></div>
      <div className="chart-bars" aria-label="Revenue by day">
        {[32, 51, 43, 65, 47, 88, 57].map((height, i) => <i key={i} style={{ height: height + "%" }} />)}
      </div>
      <div className="chart-days"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>
    </div>
  );
}

function MobileVisual() {
  return (
    <div className="phone-ui">
      <div className="phone-status"><span>9:41</span><span>●●●</span></div>
      <div className="phone-title"><b>Roast log</b><span>Batch 14, today</span></div>
      <div className="roast-step green"><span>Green</span><b>75°</b><small>Charged, 1 min</small></div>
      <div className="roast-step"><span>Roasting</span><b>385°</b><small>First crack, 9 min</small></div>
      <div className="roast-step dark"><span>Done</span><b>440°</b><small>Dropped, 12 min</small></div>
      <button type="button">New batch</button>
    </div>
  );
}

function InstallChooser() {
  const [channel, setChannel] = useState("Skills CLI");
  const choices = ["Skills CLI", "Claude Code", "Codex"];
  const commands: Record<string, string> = {
    "Skills CLI": "npx skills add Leonxlnx/taste-skill",
    "Claude Code": "/plugin marketplace add Leonxlnx/taste-skill\n/plugin install taste-skill@taste-skill",
    Codex: "codex plugin marketplace add Leonxlnx/taste-skill\ncodex plugin add taste-skill@taste-skill",
  };

  return (
    <div className="install-card">
      <div className="install-tabs" role="tablist" aria-label="Installation method">
        {choices.map((choice) => (
          <button key={choice} type="button" role="tab" aria-selected={channel === choice} className={channel === choice ? "active" : ""} onClick={() => setChannel(choice)}>{choice}</button>
        ))}
      </div>
      <p>Run this in your project’s terminal to install design-taste-frontend. Run it again to update.</p>
      <CodeBlock value={commands[channel]} />
      <div className="agent-list">
        <span>Claude Code</span><span>Codex</span><span>Grok Build</span><span>OpenCode</span><span>Antigravity</span>
      </div>
      <p className="requires">Requires <b>Node 22+</b> and Chrome, Edge or Chromium.</p>
    </div>
  );
}

function TasteCodeScreen() {
  return (
    <div className="tastecode-window">
      <div className="tc-sidebar">
        <b>TasteCode</b>
        <span>New chat</span><span>New project</span><span>Pull requests</span><span>Projects</span>
        <small>bohne-soehne</small><span>Bohne &amp; Söhne website</span><span>Opening hours copy</span>
      </div>
      <div className="tc-main">
        <div className="tc-toolbar"><span>Browser</span><span>Diff</span><span>127.0.0.1:4173</span><span>1440</span><span>390</span></div>
        <div className="tc-progress">
          <p>Build a one-page website for Bohne &amp; Söhne, a coffee shop and roastery in Leipzig.</p>
          {["Brief locked in. Starting the design.", "Creating brand direction", "Planning the page", "Gathering assets", "Building the website", "Starting the preview", "Reviewing the design"].map((line, i) => (
            <div className={"tc-step " + (i === 6 ? "complete" : "")} key={line}><span>{i === 6 ? "✓" : "•"}</span>{line}{i === 2 ? <small>4 sections</small> : null}</div>
          ))}
          <div className="tc-result">The page passed review. It is open in the preview.</div>
        </div>
        <div className="tc-preview">
          <div className="mini-site"><b>Bohne &amp; Söhne</b><span>Fresh bread from Leipzig</span><button type="button">Order Saturday bread</button></div>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const root = useHomeMotion();
  return (
    <main ref={root} className="home-page" id="top">
      <section className="home-hero">
        <a className="tastecode-link" href="https://tastecode.dev/" target="_blank" rel="noreferrer">
          <img src={SITE + "/_next/image?url=%2Ftastecode-app-icon.webp&w=64&q=75&dpl=dpl_56oJnW1v1x75yec8kdXiinK2SjpF"} alt="" />
          TasteCode for desktop <ArrowRight size={14} />
        </a>
        <h1>The design skill for<br />AI coding agents</h1>
        <p className="home-lead">Taste Skill gives your agent design references, imagery and rules for avoiding generic layouts. It checks the result in a browser, down to the spacing on a phone.</p>
        <div className="hero-actions">
          <div className="hero-install"><span>$</span><code>npx skills add Leonxlnx/taste-skill</code><CopyButton value="npx skills add Leonxlnx/taste-skill" /></div>
          <Link className="button button-white" to="/docs">Open documentation <ArrowRight size={16} /></Link>
        </div>
        <ProjectPreview />
      </section>

      <section className="sponsors wrap-wide" aria-labelledby="sponsors-title">
        <h2 id="sponsors-title">Sponsored by</h2>
        <div className="sponsor-grid">
          <a href="https://serpapi.com/" target="_blank" rel="noreferrer"><span className="sponsor-symbol serp">S</span><b>SerpApi</b><p>Search data, delivered as APIs</p></a>
          <a href="https://interfaces.dev/" target="_blank" rel="noreferrer"><span className="sponsor-symbol">I</span><b>Interfaces</b><p>A design engineering magazine by Jakub Krehel</p></a>
          <a href="https://reactbits.dev/" target="_blank" rel="noreferrer"><span className="sponsor-symbol">R</span><b>React Bits</b><p>Animated React components for creative interfaces</p></a>
          <a href="https://img.ly/" target="_blank" rel="noreferrer"><span className="sponsor-symbol">IMG</span><b>IMG.LY</b><p>CreativeEditor SDK for photo, video and design</p></a>
          <a href="https://sent.dm/" target="_blank" rel="noreferrer"><span className="sponsor-symbol">S</span><b>Sent.dm</b><p>Messaging APIs for SMS, WhatsApp and RCS</p></a>
          <a href="https://brandpush.co/" target="_blank" rel="noreferrer"><span className="sponsor-symbol">B</span><b>BrandPush.co</b><p>Get your product into the news</p></a>
        </div>
        <div className="sponsor-ask"><span>Want your logo here?</span><a href="mailto:leon@tasteskill.dev?subject=Taste%20Skill%20sponsorship%20inquiry">Become a sponsor <ArrowUpRight size={14} /></a></div>
      </section>

      <section className="home-section feature-section" id="how-it-works">
        <div className="home-section-head">
          <Eyebrow>How it works</Eyebrow>
          <h2>How your agent works with Taste Skill</h2>
        </div>
        <div className="feature-grid">
          <FeatureCard title="Images and assets" visual={<PhotoLibrary />}>Bring your own assets or let your agent find licensed images that fit the brief. With image generation available, it can make original artwork too.</FeatureCard>
          <FeatureCard title="Visual self-checks" visual={<CheckReport />}>Your agent opens the page at desktop, tablet and phone widths. It spots uneven margins, clipped text and missing images, makes changes, then checks the page again.</FeatureCard>
          <FeatureCard title="Clean dashboards" visual={<DashboardVisual />}>Your agent builds tables and charts around the questions your dashboard needs to answer. Here, the weekly average gives the Saturday sales peak some context.</FeatureCard>
          <FeatureCard title="Mobile apps" visual={<MobileVisual />}>Mobile app generation is coming soon. You’ll be able to take a brief from the first screen to a complete app flow.</FeatureCard>
        </div>
      </section>

      <section className="home-section example-section">
        <div className="home-section-head">
          <Eyebrow>Example</Eyebrow>
          <h2>One brief, two pages</h2>
          <p>Using Opus 5.5 High</p>
        </div>
        <div className="example-prompt">
          <h3>Prompt</h3>
          <p>Landing page for Pulsefeed, an error and performance monitor for small dev teams. You add one SDK (JS, Python, Go or Ruby), and every error, slow request and deploy shows up on one timeline, with a Slack ping when something breaks. Free up to 1 million events a month, Team plan $49/month. The main goal is getting developers to start the free plan.</p>
        </div>
        <div className="compare-grid">
          <article className="compare-card">
            <h3>Without Taste Skill</h3>
            <video muted autoPlay loop playsInline preload="none" src={SITE + "/work/pulsefeed-without.mp4"} aria-label="Pulsefeed landing page without Taste Skill" />
          </article>
          <article className="compare-card">
            <h3>With Taste Skill v2.5</h3>
            <video muted autoPlay loop playsInline preload="none" src={SITE + "/work/pulsefeed-with.mp4"} aria-label="Pulsefeed landing page with Taste Skill" />
          </article>
        </div>
      </section>

      <section className="home-section install-section" id="install">
        <div className="home-section-head">
          <Eyebrow>Install</Eyebrow>
          <h2>Install Taste Skill</h2>
          <p>Choose your agent, then run the command from your project.</p>
        </div>
        <InstallChooser />
      </section>

      <section className="home-section tastecode-section">
        <div className="tastecode-copy">
          <Eyebrow>TasteCode</Eyebrow>
          <h2>A desktop app for creative work</h2>
          <p>Build a website, design a poster, make a motion video or explore an idea in 3D. TasteCode is free, open source and in beta.</p>
          <div className="intro-actions">
            <a className="button button-dark" href="https://tastecode.dev/" target="_blank" rel="noreferrer">Get the beta <ArrowUpRight size={15} /></a>
            <a className="button button-light" href="https://github.com/Leonxlnx/tastecode" target="_blank" rel="noreferrer">Source <GithubMark size={15} /></a>
          </div>
        </div>
        <TasteCodeScreen />
      </section>

      <section className="home-section faq-section" id="questions">
        <div className="home-section-head">
          <Eyebrow>Questions</Eyebrow>
          <h2>Common questions</h2>
        </div>
        <div className="faq-grid">
          {faqItems.map(([question, answer]) => (
            <article className="faq-item" key={question}>
              <h3>{question}</h3>
              <p>{answer}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="home-section support-section" id="support">
        <div className="home-section-head">
          <Eyebrow>Support</Eyebrow>
          <h2>Support Taste Skill</h2>
          <p>Built a site with Taste Skill? Share it with <a href="https://x.com/lexnlin" target="_blank" rel="noreferrer">@lexnlin on X</a>.</p>
          <a className="button button-dark" href="https://github.com/Leonxlnx/taste-skill" target="_blank" rel="noreferrer">Sponsor on GitHub <ArrowUpRight size={15} /></a>
        </div>
        <div className="support-grid">
          <div className="support-panel"><h3>Community sponsors (24)</h3><div className="sponsor-names">{["dnakov","AkramReshad","ajmalaksar25","krikkkk","navanchauhan","robinebers","JKc66","u2393696078-rgb","a-human-created-this","AtharvaJaiswal005","ghughes7","mccun934","bytewerk-dev","LuisGot","oskar-collab","denvit","onedollarstock","KANA-33","emilkowalski","AnthonyLiuVa","Wolfy18","Gigslol","moritz-mode"].map(name => <span key={name}>{name}</span>)}</div></div>
          <div className="support-panel"><h3>Open source supporters</h3><div className="friend-card"><span className="friend-logo">K</span><div><b>Kimi</b><p>Get a Kimi API key. Taste Skill users get 10% bonus API credits on their first purchase.</p></div></div><div className="friend-card"><span className="friend-logo">V</span><div><b>Vercel</b><p>Part of the Vercel Open Source Program, which hosts this site.</p></div></div></div>
        </div>
      </section>

      <section className="portfolio-cta" aria-labelledby="brief-heading">
        <div className="brief-stage">
          <div className="brief-wash" aria-hidden="true" />
          <div className="brief-heat" aria-hidden="true" />
          <div className="brief-night" aria-hidden="true" />
          <h2 id="brief-heading">
            <span className="brief-lead">Try this brief</span>
            <Link className="brief-key" to="/guide" aria-label="Build my portfolio. Read the prompting guide">Build my portfolio.</Link>
          </h2>
        </div>
      </section>
    </main>
  );
}
