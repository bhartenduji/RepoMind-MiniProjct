import { useFooterMotion } from "./motion";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  Check,
  Copy,
  Menu,
  X,
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";

const navItems = [
  { label: "Docs", to: "/docs" },
  { label: "Guide", to: "/guide" },
  { label: "Changelog", to: "/changelog" },
  { label: "Blog", to: "/blog" },
];

export function Header() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const isHome = location.pathname === "/";

  useEffect(() => {
    setMenuOpen(false);
    setScrolled(window.scrollY > 740);
  }, [location.pathname]);

  useEffect(() => {
    if (!isHome) return;
    const update = () => setScrolled(window.scrollY > 740);
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [isHome]);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  return (
    <nav className={"nav " + (isHome && !scrolled ? "on-dark " : "on-light ") + (menuOpen ? "is-open" : "")} aria-label="Main">
      <Link className="brand" to="/" aria-label="Taste Skill home">
        <img src="https://www.tasteskill.dev/favicon-32.webp" alt="" width="22" height="22" />
        <span>Taste Skill</span>
      </Link>
      <div className="nav-links">
        {navItems.map((item) => (
          <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? "active" : "")}>
            {item.label}
          </NavLink>
        ))}
      </div>
      <a className="github-pill" href="https://github.com/Leonxlnx/taste-skill" target="_blank" rel="noreferrer" aria-label="Taste Skill on GitHub, 123.9k stars">
        <GithubMark size={15} />
        <span>123.9k</span>
      </a>
      <button
        className="menu-toggle"
        type="button"
        aria-label={menuOpen ? "Close menu" : "Open menu"}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? <X size={19} /> : <Menu size={19} />}
      </button>
      <div className="mobile-links" aria-hidden={!menuOpen}>
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            tabIndex={menuOpen ? 0 : -1}
            className={({ isActive }) => (isActive ? "active" : "")}
            onClick={() => setMenuOpen(false)}
          >
            {item.label}
          </NavLink>
        ))}
        <a href="https://tastecode.dev/" target="_blank" rel="noreferrer" tabIndex={menuOpen ? 0 : -1}>
          TasteCode <ArrowUpRight size={14} />
        </a>
      </div>
    </nav>
  );
}

export function GithubMark({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 .7a7.3 7.3 0 0 0-2.3 14.2c.36.07.5-.16.5-.35v-1.4c-2.02.44-2.45-.86-2.45-.86-.33-.84-.81-1.06-.81-1.06-.66-.45.05-.44.05-.44.73.05 1.12.74 1.12.74.65 1.12 1.7.8 2.11.61.07-.47.25-.8.46-.98-1.61-.18-3.3-.8-3.3-3.59 0-.79.28-1.44.74-1.95-.08-.18-.32-.92.07-1.92 0 0 .6-.19 2 .74a6.9 6.9 0 0 1 3.63 0c1.39-.93 1.99-.74 1.99-.74.4 1 .15 1.74.08 1.92.46.51.73 1.16.73 1.95 0 2.8-1.7 3.4-3.32 3.58.26.22.49.66.49 1.33v1.97c0 .19.13.42.5.35A7.3 7.3 0 0 0 8 .7Z" /></svg>;
}

export function CopyButton({ value, label = "Copy command" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button className={"copy-button " + (copied ? "copied" : "")} type="button" onClick={copy} aria-label={copied ? "Copied to clipboard" : label} title={copied ? "Copied" : label}>
      {copied ? <Check size={16} /> : <Copy size={16} />}
      <span className="sr-only">{copied ? "Copied" : label}</span>
    </button>
  );
}

export function CodeBlock({ value, label }: { value: string; label?: string }) {
  return (
    <div className="code-block">
      <pre><span className="prompt">$ </span><code>{value}</code></pre>
      <CopyButton value={value} label={label} />
    </div>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="eyebrow"><BookOpenText size={15} aria-hidden="true" />{children}</span>;
}

export function PageIntro({
  label,
  title,
  description,
  actions,
}: {
  label: string;
  title: string;
  description: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="sub-head">
      <Eyebrow>{label}</Eyebrow>
      <h1>{title}</h1>
      <p className="lead">{description}</p>
      {actions ? <div className="intro-actions">{actions}</div> : null}
    </header>
  );
}

export function PrimaryLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="button button-dark" to={to}>{children}<ArrowRight size={16} aria-hidden="true" /></Link>;
}

export function SecondaryLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className="button button-light" href={href} target="_blank" rel="noreferrer">{children}</a>;
}

export function Toc({ items }: { items: { id: string; label: string }[] }) {
  const [active, setActive] = useState(items[0]?.id ?? "");
  const signature = items.map((item) => item.id).join("|");

  useEffect(() => {
    const ids = signature.split("|").filter(Boolean);
    const nodes = ids.map((id) => document.getElementById(id)).filter((node): node is HTMLElement => Boolean(node));
    if (!nodes.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const next = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (next) setActive(next.target.id);
      },
      { rootMargin: "-18% 0px -68% 0px", threshold: 0 },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [signature]);

  return (
    <aside className="toc">
      <span className="toc-title">On this page</span>
      <nav aria-label="On this page">
        {items.map((item) => (
          <a key={item.id} className={active === item.id ? "active" : ""} href={"#" + item.id} aria-current={active === item.id ? "location" : undefined}>
            {item.label}
          </a>
        ))}
      </nav>
    </aside>
  );
}

export function Footer() {
  const root = useFooterMotion();
  return (
    <footer className="site-footer" ref={root}>
      <div className="footer-close">
        <div>
          <Eyebrow>Install Taste Skill</Eyebrow>
          <h2>Run this in your project’s terminal.</h2>
          <CodeBlock value="npx skills add Leonxlnx/taste-skill" />
        </div>
      </div>
      <div className="footer-columns">
        <div className="footer-signoff">Taste Skill gives design work a place to start.</div>
        <div className="foot-col">
          <h3>Resources</h3>
          <Link to="/docs">Documentation</Link>
          <Link to="/guide">Guide</Link>
          <Link to="/changelog">Changelog</Link>
          <Link to="/blog">Blog</Link>
        </div>
        <div className="foot-col">
          <h3>Project</h3>
          <a href="https://github.com/Leonxlnx/taste-skill" target="_blank" rel="noreferrer">GitHub</a>
          <a href="https://github.com/Leonxlnx/taste-skill-classics" target="_blank" rel="noreferrer">Classic skills</a>
          <a href="https://tastecode.dev/" target="_blank" rel="noreferrer">TasteCode</a>
          <a href="mailto:leon@tasteskill.dev?subject=Taste%20Skill%20sponsorship%20inquiry">Become a sponsor</a>
        </div>
      </div>
      <div className="footer-bottom">
        <span>Made by <a href="https://x.com/lexnlin" target="_blank" rel="noreferrer">Leon Lin</a> and <a href="https://x.com/blueemi99" target="_blank" rel="noreferrer">blueemi</a>. <a href="mailto:hello@tasteskill.dev">Email the team</a></span>
        <span>© 2026 Taste Skill</span>
        <div className="footer-legal">
          <a href="https://github.com/Leonxlnx/taste-skill/blob/main/LICENSE" target="_blank" rel="noreferrer">MIT license</a>
          <a href="https://github.com/Leonxlnx/taste-skill/blob/main/examples/v2/CREDITS.md" target="_blank" rel="noreferrer">Photo credits</a>
          <span>Taste Skill has no token or coin.</span>
        </div>
      </div>
      <div className="footer-sunrise">
        <div className="wordmark-glow" aria-hidden="true" />
        <a className="footer-wordmark" href="/#top" aria-label="Taste Skill, back to top">
          {Array.from("TasteSkill", (letter, index) => <span aria-hidden="true" key={index}>{letter}</span>)}
        </a>
      </div>
    </footer>
  );
}
