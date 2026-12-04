import { ArrowUpRight } from "lucide-react";
import { PageIntro, SecondaryLink, Toc } from "../components";

const releases = [
  { id: "2-1-5", version: "2.1.5", date: "25 October 2026", latest: true, summary: "Fixes from the community: safe chart text, kept screenshots, keyboard access and real italics.", points: ["charts.js and the split-heading fallback escape the text they insert, so user data cannot inject markup (#160, #169).", "Two widths of the same class no longer overwrite each other’s screenshots: --widths 1280,1024,768,390 keeps both tablet renders (#162, #165).", "Every control works from the keyboard and has an accessible name (#170).", "Boska, Erode and Sentient load their real italic weight instead of a faked one (#161, #166).", "edge-text no longer fails lines cut off with an ellipsis (#156). The gate runs its last check on the production build."] },
  { id: "2-1-4", version: "2.1.4", date: "20 October 2026", summary: "One inspector run can no longer delete the browser profile of another.", points: ["On macOS and Linux a second run could remove the Chrome profile of a long run still going. Fixed by @t4sh with a regression test (#157, #158).", "Leftover profiles carry taste-skill-owner.json. A later run removes only a profile left by a dead run on the same machine.", "Profiles from earlier versions are not removed. Delete old ad-chrome-* folders by hand."] },
  { id: "2-1-3", version: "2.1.3", date: "19 October 2026", summary: "One repo, one skill. Nothing in design-taste-frontend changed.", points: ["The classic skills moved to taste-skill-classics with the same install names.", "The pointer folders for the image skills and redesign-existing-projects are gone. The README lists where every old install name lives now.", "The Codex plugin loads only design-taste-frontend."] },
  { id: "2-1-2", version: "2.1.2", date: "19 October 2026", summary: "Fix: the skill did not load in Claude Code.", points: ["The description added in 2.1.0 held an unquoted colon, so the frontmatter failed to parse and Claude Code dropped the skill with “Unknown skill” (#151).", "A strict frontmatter parser and GitHub Actions workflow now check the skill on every push and pull request."] },
  { id: "2-1-1", version: "2.1.1", date: "19 October 2026", summary: "One skill to reach for.", points: ["The classic skills are opt-in: they run only when called by name.", "Redesigns are part of the main skill: record the before in a real browser, keep the stack and content, then prove the changes with before and after measurements.", "The image-generation skills moved to imagegen-skills. full-output-enforcement is removed."] },
  { id: "2-1-0", version: "2.1.0", date: "19 October 2026", summary: "App screens, the frame of a page, the scroll-scene engine and a study of 100 Sites of the Day.", points: ["Dashboards, admin, settings and inboxes get their own route, seven styles, inspect.mjs --app and realistic data that adds up.", "The inspector measures the page frame and whitespace with thresholds taken from the study.", "A scroll-scene engine photographs each scene through its hold.", "New checks include late-title, reduced-hidden and no-poster."] },
  { id: "2-0-0", version: "2.0.0", date: "13 October 2026", summary: "A new skill, built from a study of 247 curated sites.", points: ["design-taste-frontend is v2 under the same install name: a folder with instructions, reference files, a library and zero-dependency scripts.", "A build runs in six steps: inventory, draw, the idea and one live thing, build, gate in a real browser, and look and fix.", "assets.mjs finds real pictures and footage in open collections, downloads them and records their credits.", "Tested in five rounds of blind comparisons on six briefs."] },
];

const toc = releases.map((release) => ({ id: release.id, label: release.version }));
toc.push({ id: "before-v2", label: "Before v2" });

export default function ChangelogPage() {
  return (
    <main className="article-page changelog-page">
      <div className="article-grid">
        <div className="article-column">
          <PageIntro
            label="Changelog"
            title="What changed, release by release."
            description={<>Release notes for <code>design-taste-frontend</code>, newest first. The current version is 2.1.5.</>}
            actions={<><SecondaryLink href="https://github.com/Leonxlnx/taste-skill/blob/main/CHANGELOG.md">CHANGELOG.md</SecondaryLink><SecondaryLink href="https://github.com/Leonxlnx/taste-skill/releases">Releases on GitHub <ArrowUpRight size={14} /></SecondaryLink></>}
          />
          <div className="article-content">
            {releases.map((release) => (
              <section className="release-card" id={release.id} key={release.version}>
                <header className="release-head"><div><h2>{release.version}</h2><span>{release.date}</span></div>{release.latest ? <span className="latest-badge">Latest</span> : null}</header>
                <p className="release-summary">{release.summary}</p>
                <ul>{release.points.map((point) => <li key={point}>{point}</li>)}</ul>
                <a className="release-link" href={"https://github.com/Leonxlnx/taste-skill/releases/tag/v" + release.version} target="_blank" rel="noreferrer">Release on GitHub <ArrowUpRight size={14} /></a>
              </section>
            ))}
            <section className="release-card" id="before-v2">
              <header className="release-head"><div><h2>Before v2</h2><span>February to May 2026</span></div></header>
              <p className="release-summary">The skill began as a single SKILL.md, then grew into a collection of style and image skills. The milestones before 2.0.0:</p>
              <div className="milestone-list">
                <article><h3>v2 (experimental)</h3><span>May 2026</span><p>A rewrite of the original skill with brief inference, hard bans and three dials. It installs today as design-taste-frontend-v2-experimental from taste-skill-classics.</p></article>
                <article><h3>v1.2</h3><span>May 2026</span><p>Composition, background and one-image-per-section rules for imagegen-frontend-web.</p></article>
                <article><h3>v1.1</h3><span>April 2026</span><p>gpt-taste, image-to-code and image-only skills for web, mobile and brand kits, the MIT licence and --skill for installing a single skill.</p></article>
                <article><h3>v1.0</h3><span>March 2026</span><p>The npx skills layout, with soft, minimalist, brutalist, Stitch, output and redesign skills next to the main one.</p></article>
                <article><h3>v0.1</h3><span>February 2026</span><p>Taste Skill ships as a single SKILL.md with three dials and anti-slop rules.</p></article>
              </div>
              <a className="release-link" href="https://github.com/Leonxlnx/taste-skill/blob/main/CHANGELOG.md" target="_blank" rel="noreferrer">Release notes and launch film <ArrowUpRight size={14} /></a>
            </section>
          </div>
        </div>
        <Toc items={toc} />
      </div>
    </main>
  );
}
