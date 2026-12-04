import { useEffect, useId, useState, type KeyboardEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Code2,
  Database,
  FileCode2,
  GitBranch,
  Layers,
  Linkedin,
  Mail,
  Menu,
  Network,
  X,
} from "lucide-react";
import { REPOMIND_DEVELOPERS } from "../console/components/developerProfiles";
import { useFooterMotion, useHomeMotion } from "../motion";
import "./landing.css";

type Props = {
  onComplete: (route: string) => void;
  signedIn: boolean;
  onSignIn: () => void;
};
const tools = [
  {
    name: "Intelligence",
    asset: "intelligence",
    route: "/repositories",
    title: "Start with the source.",
    copy: "Open a repository and follow its files and symbols. The index gives you a place to start when a question spans more than one file.",
    link: "Explore repositories",
  },
  {
    name: "Architecture",
    asset: "architecture",
    route: "/architecture",
    title: "See what calls what.",
    copy: "Follow imports and dependencies across modules. Trace a path through the graph before deciding where a change belongs.",
    link: "Explore architecture",
  },
  {
    name: "Debugging",
    asset: "debugging",
    route: "/bug-investigation",
    title: "Give a finding its context.",
    copy: "The bug analyst gathers source evidence for an investigation. Inspect the affected line and its callers as you work through a possible cause.",
    link: "Investigate a finding",
  },
  {
    name: "Patch generation",
    asset: "patch",
    route: "/patch-intelligence",
    title: "Read the proposed change.",
    copy: "Inspect a patch alongside the code it changes. Review the diff, its intent and the affected files before deciding what to apply.",
    link: "Open patch intelligence",
  },
  {
    name: "Verification",
    asset: "verification",
    route: "/verification",
    title: "See what the checks ran.",
    copy: "Run a verification command for the selected repository. Inspect the output, attempts and errors to understand how the proposed change behaved.",
    link: "Open verification",
  },
];
const previews = [tools[0], tools[1], tools[2], tools[4]];
const questions = [
  [
    "Where do I start?",
    "Open Repositories in the workspace to connect a repository. Select it in the console before exploring its files and architecture.",
  ],
  [
    "What can I inspect in the architecture view?",
    "The architecture explorer shows relationships between parts of the selected repository. Use it to follow dependencies alongside the source.",
  ],
  [
    "Does proposing a patch apply it?",
    "A proposed patch is a diff you can inspect. Review its scope and run the relevant checks before applying a change.",
  ],
  [
    "What does verification report?",
    "The verification response includes the run status, attempt count, test summary and command output. Errors remain visible when a run cannot complete.",
  ],
  [
    "Are the previews live repository results?",
    "The previews show RepoMind’s storefront demonstration. Open the workspace to see the repositories and runs available to your account.",
  ],
];
const comparison = [
  [
    "Find the entry point",
    "Search files and piece together symbol names.",
    "Browse the repository index and inspect symbols in context.",
  ],
  [
    "Trace a dependency",
    "Follow imports from file to file.",
    "Explore module relationships in the architecture graph.",
  ],
  [
    "Review a fix",
    "Collect the diff, test output and notes separately.",
    "Inspect the patch and open its verification output in the workspace.",
  ],
];

function Brand() {
  return (
    <a className="rm-brand" href="#rm-top">
      <GitBranch size={20} strokeWidth={2.5} aria-hidden="true" />
      RepoMind
    </a>
  );
}
function ProductTabs({
  workspace = false,
  open,
}: {
  workspace?: boolean;
  open: Props["onComplete"];
}) {
  const id = useId();
  const items = workspace ? tools : previews;
  const [active, select] = useState(0);
  function keyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const keys: Record<string, number> = {
      ArrowLeft: (i + items.length - 1) % items.length,
      ArrowRight: (i + 1) % items.length,
      Home: 0,
      End: items.length - 1,
    };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const next = keys[e.key];
    select(next);
    document.getElementById(id + "-t" + next)?.focus();
  }
  return (
    <div className={workspace ? "rm-demo rm-studio-demo" : "rm-demo"}>
      <div
        className="rm-tabs"
        role="tablist"
        aria-label={workspace ? "Workspace views" : "Product previews"}
      >
        {items.map((item, i) => (
          <button
            key={item.asset}
            id={id + "-t" + i}
            role="tab"
            aria-controls={id + "-p" + i}
            aria-selected={active === i}
            tabIndex={active === i ? 0 : -1}
            onKeyDown={(e) => keyDown(e, i)}
            onClick={() => select(i)}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div className={workspace ? "rm-console-stage" : "preview-scene"}>
        <div className={workspace ? "rm-console-frame" : "hero-browser"}>
          <div className="rm-mask">
            <div
              className="rm-track"
              style={{ transform: `translateX(-${active * 100}%)` }}
            >
              {items.map((item, i) => (
                <div
                  className="rm-slide"
                  id={id + "-p" + i}
                  key={item.asset}
                  role="tabpanel"
                  aria-labelledby={id + "-t" + i}
                  aria-hidden={active !== i}
                >
                  <img
                    src={"/repomind/" + item.asset + ".webp"}
                    alt={item.name + " view in the RepoMind storefront demo"}
                    draggable={false}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {workspace && (
        <div className="rm-demo-foot">
          <span>Storefront demo · {items[active].name}</span>
          <button onClick={() => open(items[active].route)}>
            Open this tool <ArrowUpRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

export default function LandingPage({ onComplete, onSignIn, signedIn }: Props) {
  const root = useHomeMotion(),
    footer = useFooterMotion();
  const [menu, setMenu] = useState(false),
    [onPaper, setOnPaper] = useState(false);
  useEffect(() => {
    document.body.classList.add("rm-landing-active", "rm-paper-body");
    const scroll = () =>
      setOnPaper(
        scrollY >
          (document.getElementById("rm-preview")?.offsetTop ?? 630) - 90,
      );
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("keydown", escape);
      document.body.classList.remove("rm-landing-active", "rm-paper-body");
    };
  }, []);
  return (
    <main className="rm-paper" ref={root} id="rm-top">
      <nav
        className={"rm-nav " + (onPaper || menu ? "paper" : "")}
        aria-label="Main navigation"
      >
        <Brand />
        <div className={"rm-navlinks " + (menu ? "open" : "")}>
          {[
            ["Product", "#rm-preview"],
            ["Workflow", "#workflow"],
            ["Workspace", "#showcase"],
            ["Developers", "#developers"],
            ["FAQ", "#faq"],
          ].map(([label, href]) => (
            <a key={label} href={href} onClick={() => setMenu(false)}>
              {label}
            </a>
          ))}
        </div>
        <button
          className="rm-login"
          onClick={() => (signedIn ? onComplete("/workspace") : onSignIn())}
        >
          {signedIn ? "Workspace" : "Sign in"} <ArrowUpRight size={14} />
        </button>
        <button
          className="rm-menu"
          aria-label={menu ? "Close navigation" : "Open navigation"}
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
      </nav>
      <header className="rm-hero">
        <div className="rm-intro">
          <div className="rm-product">
            <GitBranch size={15} /> RepoMind
          </div>
          <h1>
            Know the codebase.
            <br />
            Trace the change.
          </h1>
          <p>
            Explore a repository, follow its dependencies and investigate a
            finding. Bring the evidence with you from the first question to the
            verified patch.
          </p>
          <div className="rm-actions">
            <button
              className="rm-button dark"
              onClick={() => onComplete("/repositories")}
            >
              Analyze a repository <ArrowRight size={16} />
            </button>
            <a className="rm-button light" href="#showcase">
              Explore the demo <ArrowDown size={15} />
            </a>
          </div>
        </div>
        <div className="rm-width" id="rm-preview">
          <ProductTabs open={onComplete} />
        </div>
      </header>
      <section className="rm-stack rm-width">
        <h2>Built with</h2>
        <div>
          {[
            [Code2, "React"],
            [Layers, "FastAPI"],
            [FileCode2, "Tree-sitter"],
            [Network, "NetworkX"],
            [Database, "SQLAlchemy"],
          ].map(([Icon, label]) => {
            const Mark = Icon as typeof Code2;
            return (
              <span key={String(label)}>
                <Mark size={25} />
                {String(label)}
              </span>
            );
          })}
        </div>
      </section>
      <section className="rm-width rm-section" id="workflow">
        <div className="rm-heading home-section-head">
          <p className="rm-kicker">Workflow</p>
          <h2>From source to a checked patch.</h2>
        </div>
        <div className="rm-features">
          {tools.map((item, i) => (
            <article
              key={item.name}
              className={"rm-feature " + (i % 2 ? "swap" : "")}
            >
              <div className={"rm-art feature-visual art-" + item.asset}>
                <img
                  src={"/repomind/detail-" + item.asset + ".webp"}
                  loading="lazy"
                  alt={item.name + " detail from the storefront demo"}
                />
              </div>
              <div className="rm-feature-copy feature-copy">
                <p className="rm-kicker">{item.name}</p>
                <h3>{item.title}</h3>
                <p>{item.copy}</p>
                <button
                  className="rm-text-link"
                  onClick={() => onComplete(item.route)}
                >
                  {item.link} <ArrowUpRight size={15} />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="rm-width rm-section" id="comparison">
        <div className="rm-heading home-section-head">
          <p className="rm-kicker">Comparison</p>
          <h2>One investigation, two workflows.</h2>
        </div>
        <div className="rm-comparison">
          {["Traditional engineering", "With RepoMind"].map((title, i) => (
            <article className="compare-card" key={title}>
              <h3>{title}</h3>
              {comparison.map((row) => (
                <div key={row[0]}>
                  <h4>{row[0]}</h4>
                  <p>{row[i + 1]}</p>
                </div>
              ))}
            </article>
          ))}
        </div>
      </section>
      <section className="rm-width rm-studio rm-section" id="showcase">
        <div className="rm-studio-heading">
          <p className="rm-kicker">Engineering workspace</p>
          <h2>Inside RepoMind.</h2>
          <p>
            Follow the storefront demo from its repository index to a change
            under review. Select a view to inspect the interface.
          </p>
        </div>
        <ProductTabs workspace open={onComplete} />
      </section>
      <section className="rm-width rm-section" id="faq">
        <div className="rm-heading home-section-head">
          <p className="rm-kicker">FAQ</p>
          <h2>Common questions</h2>
        </div>
        <div className="rm-faq">
          {questions.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <ChevronDown size={19} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="rm-width rm-section" id="capabilities">
        <div className="rm-heading home-section-head">
          <p className="rm-kicker">Capabilities</p>
          <h2>Keep the evidence in view.</h2>
        </div>
        <div className="rm-capabilities">
          {[
            [
              "Code review",
              "Inspect code quality findings in the context of a change.",
              "/code-review",
            ],
            [
              "Impact & risk",
              "Explore the components a change may affect.",
              "/impact-risk",
            ],
            [
              "Reports",
              "Revisit analysis and verification activity from the workspace.",
              "/reports",
            ],
          ].map(([title, copy, route]) => (
            <button key={title} onClick={() => onComplete(route)}>
              <span>
                <Check size={16} />
                {title}
              </span>
              <p>{copy}</p>
              <ArrowUpRight size={17} />
            </button>
          ))}
        </div>
      </section>
      <section className="rm-width rm-section" id="developers" aria-labelledby="rm-developers-title">
        <div className="rm-heading home-section-head">
          <h2 id="rm-developers-title">Meet the developers</h2>
        </div>
        <div className="rm-developers-grid">
          {REPOMIND_DEVELOPERS.map((developer) => (
            <article className="rm-developer-card" key={developer.id}>
              <div className="rm-developer-photo">
                <img
                  src={developer.photoUrl}
                  alt=""
                  width={800}
                  height={800}
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="rm-developer-copy">
                <h3>{developer.name}</h3>
                <p>{developer.role}</p>
                <div className="rm-developer-links">
                  <a href={developer.linkedinUrl} target="_blank" rel="noopener noreferrer"
                    aria-label={`${developer.name} on LinkedIn`}>
                    <Linkedin size={16} aria-hidden="true" /> LinkedIn
                  </a>
                  {developer.email && (
                    <a href={`mailto:${developer.email}`} aria-label={`Email ${developer.name}`}>
                      <Mail size={16} aria-hidden="true" /> Email
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="portfolio-cta" aria-labelledby="rm-closing">
        <div className="brief-stage">
          <div className="brief-wash" />
          <div className="brief-heat" />
          <div className="brief-night" />
          <h2 id="rm-closing">
            <span className="brief-lead">Start with the code.</span>
            <button
              className="brief-key"
              onClick={() => onComplete("/repositories")}
            >
              Open a repository.
            </button>
          </h2>
        </div>
      </section>
      <footer className="rm-end" ref={footer}>
        <div className="rm-width">
          <div className="rm-end-top">
            <div>
              <h2>Open RepoMind</h2>
              <p>Choose a repository and follow your first question.</p>
              <button
                className="rm-button light"
                onClick={() => onComplete("/workspace")}
              >
                Enter workspace <ArrowRight size={16} />
              </button>
            </div>
            <div>
              <h3>Product</h3>
              <a href="#workflow">Workflow</a>
              <a href="#comparison">Comparison</a>
              <a href="#developers">Developers</a>
              <a href="#faq">Questions</a>
            </div>
            <div>
              <h3>Workspace</h3>
              {tools.slice(0, 3).map((item) => (
                <button key={item.name} onClick={() => onComplete(item.route)}>
                  {item.name}
                </button>
              ))}
            </div>
          </div>
          <div className="rm-end-note">
            <span>RepoMind · Repository intelligence</span>
            <a href="#rm-top">Back to top ↑</a>
          </div>
          <div className="rm-sunrise">
            <div className="wordmark-glow" />
            <a
              className="footer-wordmark"
              href="#rm-top"
              aria-label="RepoMind, back to top"
            >
              {Array.from("RepoMind", (c, i) => (
                <span key={i} aria-hidden="true">
                  {c}
                </span>
              ))}
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
