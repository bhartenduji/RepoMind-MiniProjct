import { apiDocsUrl } from '../services/transport';
import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import {
  GitFork,
  Bug,
  FileDiff,
  Terminal,
  Cpu,
  ShieldCheck,
  Check,
  Copy,
  Layers,
  ArrowRight,
  GitBranch,
  Search,
  ExternalLink,
  ChevronRight,
  Code2,
  Workflow
} from "lucide-react";

import ExperienceCanvas from "./components/experience/ExperienceCanvas";
import "./LandingPage.css";

gsap.registerPlugin(ScrollTrigger);

type DemoTab = "architecture" | "rootcause" | "patch" | "qa";

const LandingPage: React.FC = () => {
  const pageRef = useRef<HTMLElement>(null);
  const [activeTab, setActiveTab] = useState<DemoTab>("architecture");
  const [copiedCli, setCopiedCli] = useState(false);

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(
        "npx repomind analyze --repo https://github.com/fastapi/fastapi"
      );
      setCopiedCli(true);
      window.setTimeout(() => setCopiedCli(false), 2000);
    } catch (error) {
      console.error("Unable to copy the RepoMind command:", error);
      setCopiedCli(false);
    }
  };

  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;

    const lenis = new Lenis({
      duration: 1.15,
      smoothWheel: true,
      wheelMultiplier: 0.85,
    });

    lenis.on("scroll", ScrollTrigger.update);

    const ticker = (time: number) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(ticker);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>(".rm-reveal").forEach((element) => {
        gsap.fromTo(
          element,
          {
            opacity: 0,
            y: 32,
          },
          {
            opacity: 1,
            y: 0,
            duration: 0.9,
            ease: "power2.out",
            scrollTrigger: {
              trigger: element,
              start: "top 88%",
              once: true,
            },
          }
        );
      });

      gsap.to(".rm-scroll-progress", {
        scaleX: 1,
        ease: "none",
        scrollTrigger: {
          trigger: page,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.2,
        },
      });
    }, page);

    const refresh = window.setTimeout(() => {
      ScrollTrigger.refresh();
    }, 300);

    return () => {
      window.clearTimeout(refresh);
      gsap.ticker.remove(ticker);
      ctx.revert();
      lenis.destroy();
    };
  }, []);

  return (
    <main className="rm-page alternate-landing" ref={pageRef}>
      {/* 3D Background Scene */}
      <div className="rm-scene">
        <ExperienceCanvas />
      </div>

      <div className="rm-scene-overlay" />
      <div className="rm-scroll-progress" />

      {/* Primary Sticky Navigation */}
      <nav className="rm-nav">
        <div className="rm-nav-inner">
          <Link to="/" className="rm-brand">
            <div className="rm-brand-logo">R</div>
            <div className="rm-brand-text">
              <span>RepoMind</span>
              <span className="rm-badge-version">v2.4</span>
            </div>
          </Link>

          <div className="rm-nav-links">
            <a href="#capabilities">Capabilities</a>
            <a href="#interactive-demo">Architecture Studio</a>
            <a href="#pipeline">Pipeline</a>
            <a href="#stack">Stack</a>
          </div>

          <div className="rm-nav-actions">
            <a
              href="https://github.com"
              target="_blank"
              rel="noreferrer"
              className="rm-nav-github"
            >
              <Code2 className="w-4 h-4 mr-1.5" />
              <span>GitHub</span>
            </a>
            <Link to="/dashboard" className="rm-nav-cta">
              <span>Open Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="rm-hero" id="home">
        {/* Subtle Tech HUD corners */}
        <div className="rm-hud rm-hud-left">
          <span className="rm-hud-mono">SYS.ONLINE</span>
          <span className="rm-hud-desc">AST Engine // Production Mesh</span>
        </div>

        <div className="rm-hud rm-hud-right">
          <span className="rm-hud-mono">TOPOLOGY // L4</span>
          <span className="rm-hud-desc">Graph Synthesis Active</span>
        </div>

        <div className="rm-hero-content">
          <div className="rm-eyebrow">
            <span className="rm-live-dot" />
            <span>AUTONOMOUS SOFTWARE ENGINEERING INTELLIGENCE</span>
            <span className="rm-eyebrow-divider" />
            <span className="rm-eyebrow-tag">v2.4.0</span>
          </div>

          <h1 className="rm-hero-title">
            Your Codebase.
            <br />
            <span className="rm-hero-gradient">Understood.</span>
          </h1>

          <p className="rm-hero-description">
            RepoMind indexes complete codebases into a queryable, semantic knowledge graph.
            Trace architectural dependencies, isolate circular imports, and diagnose root causes
            with deterministic AST reasoning.
          </p>

          <div className="rm-hero-actions">
            <Link to="/dashboard" className="rm-btn-primary">
              <span>Explore Dashboard</span>
              <ArrowRight className="w-4 h-4 ml-2" />
            </Link>

            <a href="#interactive-demo" className="rm-btn-secondary">
              <span>Inspect Architecture Studio</span>
            </a>

            <button
              type="button"
              className="rm-cli-box"
              onClick={handleCopyCli}
              title="Copy CLI command"
              aria-label="Copy RepoMind CLI command"
            >
              <span className="rm-cli-prompt">$</span>
              <span className="rm-cli-code">npx repomind init</span>
              {copiedCli
                ? <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                : <Copy className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />}
            </button>
          </div>

          {/* Telemetry Metric Bar */}
          <div className="rm-telemetry-bar">
            <div className="rm-telemetry-item">
              <strong className="rm-telemetry-val">14,820+</strong>
              <span className="rm-telemetry-label">AST Nodes Indexed</span>
            </div>
            <div className="rm-telemetry-divider" />
            <div className="rm-telemetry-item">
              <strong className="rm-telemetry-val">42,910+</strong>
              <span className="rm-telemetry-label">Dependency Edges</span>
            </div>
            <div className="rm-telemetry-divider" />
            <div className="rm-telemetry-item">
              <strong className="rm-telemetry-val">&lt; 18ms</strong>
              <span className="rm-telemetry-label">Traversal Latency</span>
            </div>
            <div className="rm-telemetry-divider" />
            <div className="rm-telemetry-item">
              <strong className="rm-telemetry-val">100%</strong>
              <span className="rm-telemetry-label">Deterministic Proof</span>
            </div>
          </div>
        </div>

        <div className="rm-scroll-indicator">
          <span className="rm-scroll-line" />
          <span>SCROLL TO EXPLORE ARCHITECTURE</span>
        </div>
      </section>

      {/* Interactive Studio Preview Window */}
      <section className="rm-section rm-demo-section" id="interactive-demo">
        <div className="rm-section-header rm-reveal">
          <div className="rm-section-tag">
            <span>01</span>
            <span className="rm-tag-dot">/</span>
            <span>INTERACTIVE STUDIO</span>
          </div>
          <h2>
            Autonomous repository reasoning.
            <br />
            <span>Built into a developer-first canvas.</span>
          </h2>
          <p>
            Experience how RepoMind constructs multi-layered knowledge graphs from raw Git trees
            to provide immediate answers to architecture, risk, and regression questions.
          </p>
        </div>

        <div className="rm-console-window rm-reveal">
          {/* Console Chrome Header */}
          <div className="rm-console-header">
            <div className="rm-window-controls">
              <span className="rm-dot rm-dot-red" />
              <span className="rm-dot rm-dot-yellow" />
              <span className="rm-dot rm-dot-green" />
            </div>

            <div className="rm-console-tabs">
              <button
                onClick={() => setActiveTab("architecture")}
                className={`rm-console-tab ${activeTab === "architecture" ? "active" : ""}`}
              >
                <GitFork className="w-3.5 h-3.5 mr-1.5" />
                <span>Architecture Map</span>
              </button>
              <button
                onClick={() => setActiveTab("rootcause")}
                className={`rm-console-tab ${activeTab === "rootcause" ? "active" : ""}`}
              >
                <Bug className="w-3.5 h-3.5 mr-1.5" />
                <span>Root Cause Trace</span>
              </button>
              <button
                onClick={() => setActiveTab("patch")}
                className={`rm-console-tab ${activeTab === "patch" ? "active" : ""}`}
              >
                <FileDiff className="w-3.5 h-3.5 mr-1.5" />
                <span>Patch Intelligence</span>
              </button>
              <button
                onClick={() => setActiveTab("qa")}
                className={`rm-console-tab ${activeTab === "qa" ? "active" : ""}`}
              >
                <Terminal className="w-3.5 h-3.5 mr-1.5" />
                <span>Context QA Engine</span>
              </button>
            </div>

            <div className="rm-console-meta">
              <span className="rm-console-branch">
                <GitBranch className="w-3 h-3 mr-1" />
                main@8f4e2d
              </span>
            </div>
          </div>

          {/* Console Body Tab View */}
          <div className="rm-console-body">
            <AnimatePresence mode="wait">
              {activeTab === "architecture" && (
                <motion.div
                  key="arch"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  className="rm-tab-content"
                >
                  <div className="rm-arch-view">
                    <div className="rm-arch-sidebar">
                      <div className="rm-arch-title">MODULE TOPOLOGY</div>
                      <div className="rm-arch-tree">
                        <div className="rm-tree-item active">
                          <span className="rm-node-type">pkg</span>
                          <span>fastapi/routing</span>
                          <span className="rm-node-count">18 deps</span>
                        </div>
                        <div className="rm-tree-item">
                          <span className="rm-node-type">pkg</span>
                          <span>fastapi/dependencies</span>
                          <span className="rm-node-count">12 deps</span>
                        </div>
                        <div className="rm-tree-item">
                          <span className="rm-node-type">mod</span>
                          <span>fastapi/security</span>
                          <span className="rm-node-count">6 deps</span>
                        </div>
                        <div className="rm-tree-item">
                          <span className="rm-node-type">mod</span>
                          <span>fastapi/applications</span>
                          <span className="rm-node-count">24 deps</span>
                        </div>
                      </div>
                      <div className="rm-arch-metrics">
                        <div className="rm-metric-row">
                          <span>Coupling Factor</span>
                          <span className="text-emerald-400 font-mono">0.14 (Optimal)</span>
                        </div>
                        <div className="rm-metric-row">
                          <span>Circular Loops</span>
                          <span className="text-emerald-400 font-mono">0 detected</span>
                        </div>
                        <div className="rm-metric-row">
                          <span>AST Nodes</span>
                          <span className="font-mono">5,116 symbols</span>
                        </div>
                      </div>
                    </div>

                    <div className="rm-arch-canvas">
                      <div className="rm-graph-visual">
                        <div className="rm-graph-node rm-node-central">
                          <span className="rm-badge">CORE</span>
                          <strong>FastAPI.App</strong>
                          <small>routing.py</small>
                        </div>

                        <div className="rm-graph-node rm-node-dep1">
                          <span className="rm-badge-blue">ROUTER</span>
                          <strong>APIRoute</strong>
                          <small>dependencies.py</small>
                        </div>

                        <div className="rm-graph-node rm-node-dep2">
                          <span className="rm-badge-green">MIDDLEWARE</span>
                          <strong>CORSMiddleware</strong>
                          <small>middleware.py</small>
                        </div>

                        <div className="rm-graph-node rm-node-dep3">
                          <span className="rm-badge-purple">SCHEMA</span>
                          <strong>PydanticV2</strong>
                          <small>types.py</small>
                        </div>

                        <svg className="rm-graph-svg">
                          <line x1="280" y1="120" x2="160" y2="60" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.6" />
                          <line x1="280" y1="120" x2="400" y2="70" stroke="#38bdf8" strokeWidth="1.5" opacity="0.6" />
                          <line x1="280" y1="120" x2="280" y2="230" stroke="#818cf8" strokeWidth="1.5" opacity="0.6" />
                        </svg>
                      </div>

                      <div className="rm-graph-status-bar">
                        <span className="flex items-center text-emerald-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1.5" />
                          DAG Validated: No Cyclic Invariants Found
                        </span>
                        <span className="font-mono text-zinc-500">Render time: 4.2ms</span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === "rootcause" && (
                <motion.div
                  key="rootcause"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  className="rm-tab-content"
                >
                  <div className="rm-trace-view">
                    <div className="rm-trace-header">
                      <div className="flex items-center space-x-2">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-rose-500/15 text-rose-400 border border-rose-500/30">
                          SEV-1 REGRESSION
                        </span>
                        <span className="font-mono text-xs text-zinc-200">
                          TypeError: 'NoneType' object is not subscriptable at auth_resolver.py:42
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-zinc-500">Calculated in 12ms</span>
                    </div>

                    <div className="rm-trace-steps">
                      <div className="rm-trace-item">
                        <div className="rm-trace-num">01</div>
                        <div className="rm-trace-info">
                          <strong>Failure Entrypoint</strong>
                          <p>Client request dispatched to <code>/api/v1/workspaces/:id/audit</code></p>
                        </div>
                        <span className="rm-trace-badge">HTTP 500</span>
                      </div>

                      <div className="rm-trace-item active">
                        <div className="rm-trace-num">02</div>
                        <div className="rm-trace-info">
                          <strong>Root Cause AST Node Isolated</strong>
                          <p>
                            Commit <code className="text-sky-400">#4a1c90</code> modified session parameter signature without nullable guard in <code>get_session_token()</code>.
                          </p>
                        </div>
                        <span className="rm-trace-badge text-amber-400 border-amber-500/30 bg-amber-500/10">
                          99.2% PROBABILITY
                        </span>
                      </div>

                      <div className="rm-trace-item">
                        <div className="rm-trace-num">03</div>
                        <div className="rm-trace-info">
                          <strong>Suggested Patch Verification</strong>
                          <p>Enforce <code>Optional[TokenPayload] = None</code> in dependencies.py:84</p>
                        </div>
                        <span className="rm-trace-badge text-emerald-400 border-emerald-500/30 bg-emerald-500/10">
                          AUTO-GENERATED
                        </span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === "patch" && (
                <motion.div
                  key="patch"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  className="rm-tab-content"
                >
                  <div className="rm-code-diff-view font-mono text-xs">
                    <div className="rm-diff-header">
                      <span>diff --git a/services/auth.ts b/services/auth.ts</span>
                      <span className="text-emerald-400">Impact Score: 0 Breaking Changes</span>
                    </div>
                    <div className="rm-diff-lines">
                      <div className="rm-diff-line line-context">@@ -82,6 +82,7 @@ export async function verifyToken(req: Request) &#123;</div>
                      <div className="rm-diff-line line-del">- const token = req.headers['authorization'].split(' ')[1];</div>
                      <div className="rm-diff-line line-add">+ const authHeader = req.headers['authorization'];</div>
                      <div className="rm-diff-line line-add">+ if (!authHeader) return null;</div>
                      <div className="rm-diff-line line-add">+ const token = authHeader.split(' ')[1];</div>
                      <div className="rm-diff-line line-context">  return jwt.verify(token, process.env.JWT_SECRET);</div>
                    </div>
                    <div className="rm-diff-footer">
                      <span className="text-zinc-400">42 downstream files evaluated in sandbox. All unit contracts validated.</span>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === "qa" && (
                <motion.div
                  key="qa"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  className="rm-tab-content"
                >
                  <div className="rm-qa-view">
                    <div className="rm-qa-query">
                      <Search className="w-4 h-4 text-sky-400 shrink-0" />
                      <span className="font-mono text-xs text-white">
                        "Where is the rate-limiter applied to unauthenticated API endpoints?"
                      </span>
                    </div>
                    <div className="rm-qa-response">
                      <div className="rm-qa-badge">AST CONTEXT PROOF</div>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        The rate limiter is attached as an ASGI middleware inside{" "}
                        <code className="text-sky-400">src/core/middleware.py</code> at line 112 via{" "}
                        <code>RateLimitMiddleware(burst=60, rate="10/minute")</code>. It intercepts all routes matching the prefix{" "}
                        <code>/api/v1/*</code> before reaching route handler decorators.
                      </p>
                      <div className="rm-qa-citation">
                        <span>Cited files: <code>src/core/middleware.py#L112-L135</code>, <code>src/api/v1/auth.py#L22</code></span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* Asymmetrical Bento Grid — Core Capabilities */}
      <section className="rm-section" id="capabilities">
        <div className="rm-section-header rm-reveal">
          <div className="rm-section-tag">
            <span>02</span>
            <span className="rm-tag-dot">/</span>
            <span>CAPABILITIES</span>
          </div>
          <h2>
            Engineering-grade intelligence.
            <br />
            <span>Built for complex systems.</span>
          </h2>
          <p>
            Standard search matches keywords. RepoMind understands callers, types, import graphs,
            and commit lifecycles across thousands of interconnected files.
          </p>
        </div>

        <div className="rm-bento-grid">
          {/* Card 1: Wide Architecture Graph */}
          <div className="rm-bento-card rm-bento-wide rm-reveal">
            <div className="rm-card-content">
              <div className="rm-card-badge">
                <GitFork className="w-3.5 h-3.5 text-sky-400 mr-1.5" />
                <span>ARCHITECTURE &amp; DEPENDENCY MAPPING</span>
              </div>
              <h3>Full-Repository Directed Acyclic Graph</h3>
              <p>
                Automatically infer module boundaries, detect circular dependencies before they hit production,
                and trace import depth across monorepos and polyglot architectures.
              </p>
              <div className="rm-card-tags">
                <span>Multi-Language AST</span>
                <span>Cycle Isolation</span>
                <span>Coupling Index</span>
                <span>Sub-15ms Traversal</span>
              </div>
            </div>
            <div className="rm-card-media rm-media-graph">
              <div className="rm-mock-graph">
                <div className="rm-mg-node c1">api::router</div>
                <div className="rm-mg-arrow">→</div>
                <div className="rm-mg-node c2">auth::guard</div>
                <div className="rm-mg-arrow">→</div>
                <div className="rm-mg-node c3">db::pool</div>
              </div>
            </div>
          </div>

          {/* Card 2: Autonomous Bug Investigation */}
          <div className="rm-bento-card rm-reveal">
            <div className="rm-card-content">
              <div className="rm-card-badge">
                <Bug className="w-3.5 h-3.5 text-amber-400 mr-1.5" />
                <span>AUTONOMOUS ROOT CAUSE</span>
              </div>
              <h3>Stack Trace to Commit Blame</h3>
              <p>
                Trace failing test outputs or production errors backwards through Git history
                to isolate the exact commit and code modification responsible.
              </p>
              <div className="rm-mini-trace">
                <span>traceback: auth_middleware.py:84</span>
                <span className="text-amber-400">blame: #8f4e2d by @alex</span>
              </div>
            </div>
          </div>

          {/* Card 3: Deterministic Patch Intelligence */}
          <div className="rm-bento-card rm-reveal">
            <div className="rm-card-content">
              <div className="rm-card-badge">
                <FileDiff className="w-3.5 h-3.5 text-emerald-400 mr-1.5" />
                <span>DETERMINISTIC VERIFICATION</span>
              </div>
              <h3>Semantic Diff Impact Scoring</h3>
              <p>
                Every proposed code patch is tested in an isolated sandbox. Check whether changes break
                downstream callers before opening pull requests.
              </p>
              <div className="rm-mini-verdict">
                <ShieldCheck className="w-4 h-4 text-emerald-400 mr-1.5" />
                <span>0 Breaking Downstream Contracts</span>
              </div>
            </div>
          </div>

          {/* Card 4: Wide Monorepo & Polyglot Engine */}
          <div className="rm-bento-card rm-bento-wide rm-reveal">
            <div className="rm-card-content">
              <div className="rm-card-badge">
                <Layers className="w-3.5 h-3.5 text-indigo-400 mr-1.5" />
                <span>MULTI-SERVICE CONTEXT</span>
              </div>
              <h3>Unified Monorepo &amp; Microservice Ingestion</h3>
              <p>
                Seamlessly correlate Python FastAPI backends, TypeScript React clients, and SQL migrations into a single
                navigable workspace. Never lose context between service boundaries.
              </p>
              <div className="rm-card-tags">
                <span>FastAPI</span>
                <span>React / TypeScript</span>
                <span>Tree-Sitter Parsing</span>
                <span>Docker Sandbox Isolation</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Engineering Pipeline */}
      <section className="rm-section" id="pipeline">
        <div className="rm-section-header rm-reveal">
          <div className="rm-section-tag">
            <span>03</span>
            <span className="rm-tag-dot">/</span>
            <span>PIPELINE</span>
          </div>
          <h2>
            Deterministic data processing.
            <br />
            <span>From raw Git commits to instant insight.</span>
          </h2>
        </div>

        <div className="rm-pipeline-grid">
          <div className="rm-pipeline-step rm-reveal">
            <div className="rm-step-header">
              <span className="rm-step-number">01</span>
              <Workflow className="w-4 h-4 text-zinc-500" />
            </div>
            <h4>Repository Ingestion</h4>
            <p>Git tree walking, change boundary isolation, and secure deterministic sandboxing.</p>
          </div>

          <div className="rm-pipeline-step rm-reveal">
            <div className="rm-step-header">
              <span className="rm-step-number">02</span>
              <Code2 className="w-4 h-4 text-zinc-500" />
            </div>
            <h4>Semantic AST Parsing</h4>
            <p>Tree-sitter symbol extraction, function sign-off signatures, and cross-file import mapping.</p>
          </div>

          <div className="rm-pipeline-step rm-reveal">
            <div className="rm-step-header">
              <span className="rm-step-number">03</span>
              <GitFork className="w-4 h-4 text-zinc-500" />
            </div>
            <h4>Knowledge Graph Synthesis</h4>
            <p>Directed graph compilation with cycle detection, impact scoring, and complexity analysis.</p>
          </div>

          <div className="rm-pipeline-step rm-reveal">
            <div className="rm-step-header">
              <span className="rm-step-number">04</span>
              <Cpu className="w-4 h-4 text-zinc-500" />
            </div>
            <h4>Autonomous Reasoning</h4>
            <p>Hybrid semantic retrieval answering complex architectural inquiries with verified code proofs.</p>
          </div>
        </div>
      </section>

      {/* Technology Stack & Integration Badges */}
      <section className="rm-section rm-stack-section" id="stack">
        <div className="rm-section-header rm-reveal">
          <div className="rm-section-tag">
            <span>04</span>
            <span className="rm-tag-dot">/</span>
            <span>ENGINEERING FOUNDATION</span>
          </div>
          <h2>Built with modern engineering standards.</h2>
        </div>

        <div className="rm-tech-badges rm-reveal">
          {["FastAPI", "React 18", "TypeScript", "Three.js", "Tree-Sitter AST", "Mermaid.js", "Docker Sandbox", "Python 3.12"].map((tech) => (
            <div className="rm-tech-badge" key={tech}>
              <span className="rm-badge-dot" />
              <span>{tech}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Final Call to Action */}
      <section className="rm-section rm-cta-section rm-reveal">
        <div className="rm-cta-container">
          <div className="rm-section-tag">
            <span>05</span>
            <span className="rm-tag-dot">/</span>
            <span>PRODUCTION READY</span>
          </div>
          <h2>Stop searching. Start understanding.</h2>
          <p>
            Index your repository in under 60 seconds and give your engineering team
            superhuman codebase clarity.
          </p>

          <div className="rm-cta-actions">
            <Link to="/dashboard" className="rm-btn-primary">
              <span>Launch RepoMind Studio</span>
              <ArrowRight className="w-4 h-4 ml-2" />
            </Link>

            <button
              type="button"
              className="rm-cta-cli"
              onClick={handleCopyCli}
              aria-label="Copy RepoMind installation command"
            >
              <Terminal className="w-3.5 h-3.5 text-zinc-400 mr-2" aria-hidden="true" />
              <code>npx repomind@latest init</code>
              <Copy className="w-3.5 h-3.5 ml-2" aria-hidden="true" />
            </button>
          </div>

          <div className="rm-cta-status">
            <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block mr-2" />
            <span className="font-mono text-xs text-zinc-400">ENGINE STATUS: ACTIVE • DETERMINISTIC LOCAL SANDBOX</span>
          </div>
        </div>
      </section>

      {/* Clean Technical Footer */}
      <footer className="rm-footer">
        <div className="rm-footer-inner">
          <div className="rm-footer-brand">
            <div className="rm-brand-logo small">R</div>
            <span className="font-semibold text-xs tracking-tight text-white font-mono">RepoMind</span>
            <span className="text-zinc-500 text-xs ml-2">© 2026 RepoMind Systems. All rights reserved.</span>
          </div>

          <div className="rm-footer-links">
            <Link to="/dashboard">Dashboard</Link>
            <a href={apiDocsUrl} target="_blank" rel="noreferrer">API Reference</a>
            <a href="#capabilities">Capabilities</a>
            <a href="#pipeline">Pipeline</a>
          </div>

          <div className="rm-footer-meta">
            <span className="text-[11px] font-mono text-zinc-500">SHA-256 VERIFIED ARCHITECTURE</span>
          </div>
        </div>
      </footer>
    </main>
  );
};

export default LandingPage;
