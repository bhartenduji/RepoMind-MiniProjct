import { ArrowUpRight, ExternalLink } from "lucide-react";
import { CodeBlock, PageIntro, PrimaryLink, SecondaryLink, Toc } from "../components";

const toc = [
  { id: "install", label: "Install" },
  { id: "how-it-works", label: "How a build runs" },
  { id: "app-screens", label: "Pages and app screens" },
  { id: "redesign", label: "Redesigning a page" },
  { id: "inspector", label: "The inspector" },
  { id: "library", label: "The library" },
  { id: "pictures", label: "Pictures and credits" },
  { id: "moved-skills", label: "Moved skills" },
  { id: "questions", label: "Questions" },
];

const steps = [
  ["Inventory", "The agent reads the brief and the project, then lists eight to twelve things only this client has: the materials, numbers, hours, constraints and the real action. It writes the page as claims with proof, one line per section."],
  ["Draw", "draw.mjs deals three of 20 researched directions. The agent picks the one that can carry something from the inventory, then gets a hero, section compositions, type, palette, photographs, motion and studied references."],
  ["The idea", "One sentence: something that belongs to the subject becomes the device the direction calls for. The agent plans one live thing the visitor can do and writes all the page copy before markup."],
  ["Build", "The page is built from the sheet with its full content. With no photographs of its own, assets.mjs finds real pictures of the subject’s world in open collections and records their credits."],
  ["Gate", "lint.mjs scans the source for banned patterns and stock phrases. inspect.mjs opens the page in a real browser at 1440, 768 and 390 pixels, measures it and saves screenshots. Every FAIL is fixed."],
  ["Look and fix", "The agent reads its screenshots, scores them with an Awwwards-weighted rubric, fixes the three largest problems and inspects again. Three rounds at most."],
];

const checks = [
  ["The title and the headlines", "Every headline holds to two lines at every width. The first screen carries a clear title in one h1, readable shortly after load.", "headline-lines · hero-words · no-title · name-only-title · small-title · late-title"],
  ["The frame", "Equal outer margins, no section pushed to one side, no blank stretch taller than half a screen, and a heading on every section.", "off-centre · lopsided · empty-middle · blank-gap · empty-screens · overflow"],
  ["House style", "No eyebrow labels, monospace outside code, numbering, thin rules, gradients, resting shadows, glass, icon cards or emoji.", "eyebrow · mono · numbering · gradient · shadow · glass · icon-cards"],
  ["Type and reading", "Readable sizes, enough contrast, running text in full ink, at most two typefaces, and the faces the sheet dealt actually loaded.", "small-text · body-size · contrast · grey-body · measure · font-load"],
  ["Pictures and motion", "At least four real pictures, a poster on every clip, at least eight moving elements, and no text hidden under reduced motion.", "few-pictures · no-footage · no-poster · broken-image · still-page · reduced-hidden"],
  ["App screens", "Repeated panels, quiet borders and table lines are fine on an app screen. The inspector checks data density and phone layouts.", "sidebar-phone · placeholder-data · rainbow-chart · tiny-text · kpi-size · unused-canvas"],
];

const questions = [
  ["Does it work with React, Vue, Svelte or plain HTML?", "Yes. The rules are about design, not a framework, and a redesign keeps the stack already in the project."],
  ["How long does a build take?", "Roughly 30 to 45 minutes and a few hundred thousand tokens with the full look-and-fix loop. Most of it goes into finding or drawing pictures when a project has none."],
  ["Can it keep my brand?", "Yes. With --keep palette,type the draw deals only the composition and maps your colours and typefaces onto its roles."],
  ["What if Chrome or Node 22 is missing?", "Run lint.mjs, which needs only Node 18. Use another browser tool for screenshots and say in the report that the inspector could not run."],
  ["What if there is no network?", "assets.mjs cannot search the collections, so the agent draws the pictures and says that it could not search."],
  ["Why are there ad-chrome folders in my temp folder?", "They are the inspector’s throwaway browser profiles. Set TASTE_SKILL_TMP to keep them off the system drive."],
  ["Is v1 still available?", "Yes. The classic skills live in taste-skill-classics and keep their original install names."],
  ["How was it tested?", "Five rounds of blind comparisons on six briefs against a no-skill baseline. The research page describes the method and its limits."],
];

export default function DocsPage() {
  return (
    <main className="article-page">
      <div className="article-grid">
        <div className="article-column">
          <PageIntro
            label="Docs"
            title="How Taste Skill works."
            description={<>Install <code>design-taste-frontend</code>, then see what it does on every build: the six steps, the checks, the library it deals from and the pictures it finds. This page describes version 2.1.5.</>}
            actions={<><PrimaryLink to="/guide">Prompting guide</PrimaryLink><SecondaryLink href="https://github.com/Leonxlnx/taste-skill/tree/main/skills/taste-skill"><GithubLabel />The skill on GitHub</SecondaryLink></>}
          />

          <div className="article-content">
            <section className="doc-section" id="install">
              <h2>Install</h2>
              <p>The repo holds one skill, <code>design-taste-frontend</code>. Install it with the skills CLI, as a plugin for Claude Code or Codex, or link it from a clone. Every method installs the same folder.</p>
              <div className="method-panel">
                <div className="method-row">
                  <h3>Skills CLI</h3>
                  <p>For any agent that reads SKILL.md files: Claude Code, Codex, Cursor, OpenCode, Gemini CLI and others.</p>
                  <CodeBlock value="npx skills add Leonxlnx/taste-skill" />
                  <p>The long form from the README installs the same skill:</p>
                  <CodeBlock value={'npx skills add https://github.com/Leonxlnx/taste-skill --skill "design-taste-frontend"'} />
                </div>
                <div className="method-row">
                  <h3>Claude Code plugin</h3>
                  <p>Run both inside Claude Code. The skill is namespaced under <code>taste-skill:</code>, so it does not collide with your other skills.</p>
                  <CodeBlock value="/plugin marketplace add Leonxlnx/taste-skill" />
                  <CodeBlock value="/plugin install taste-skill@taste-skill" />
                </div>
                <div className="method-row">
                  <h3>Codex plugin</h3>
                  <p>Start a new Codex session afterwards so the skill is loaded.</p>
                  <CodeBlock value="codex plugin marketplace add Leonxlnx/taste-skill" />
                  <CodeBlock value="codex plugin add taste-skill@taste-skill" />
                </div>
                <div className="method-row">
                  <h3>From a clone</h3>
                  <p><code>install.sh</code> links the skill instead of copying it, so a git pull updates it in place. <code>./install.sh --uninstall</code> removes the links again.</p>
                  <CodeBlock value={"git clone https://github.com/Leonxlnx/taste-skill\ncd taste-skill\n./install.sh                # links the skill into Claude Code\n./install.sh --codex        # into Codex instead\n./install.sh --all-agents   # into both"} />
                </div>
                <div className="method-row">
                  <h3>Requirements</h3>
                  <ul>
                    <li>Node 22 or newer and an installed Chrome, Edge or Chromium. The inspector drives the browser over the DevTools protocol and installs nothing.</li>
                    <li>draw.mjs, lint.mjs and assets.mjs run on Node 18 too. Only the inspector and scenes.mjs need 22.</li>
                    <li>No API keys. Finding pictures needs network access.</li>
                    <li>Working files go to .taste-skill/ in your project.</li>
                  </ul>
                </div>
                <div className="method-row">
                  <h3>Updating</h3>
                  <p>Run the install command again; the install name has not changed. For the Claude Code plugin, run <code>/plugin update</code>. A linked clone updates with <code>git pull</code>.</p>
                </div>
              </div>
            </section>

            <section className="doc-section" id="how-it-works">
              <h2>How a build runs</h2>
              <p>The skill is a folder, not a single file: SKILL.md with reference files, a library and zero-dependency scripts. A build runs in six steps.</p>
              <div className="step-grid">
                {steps.map(([title, body], index) => (
                  <article className="step-card" key={title}>
                    <span className="step-number">{index + 1}</span>
                    <div><h3>{title}</h3><p>{body}</p></div>
                  </article>
                ))}
              </div>
              <p className="after-grid">After the look rounds it adds a motion layer. The report lists the direction, the scores, the photographs and any sample content to replace.</p>
            </section>

            <section className="doc-section" id="app-screens">
              <h2>Pages and app screens</h2>
              <p>A page is read and scrolled: a landing page, a product site, a portfolio, an event or a restaurant. An app screen is worked in: a dashboard, an admin or analytics view, settings, billing, an inbox or queue, a wallet or an editor.</p>
              <div className="text-panel">
                <h3>App screens</h3>
                <p>Dashboards, admin views, settings and inboxes take their own route, with their own styles and checks. The agent inventories the data and the job, names the screen’s one question, and builds every state with realistic data.</p>
                <ul><li>One question and one finding; the largest block answers it.</li><li>Empty, zero, loading and error states belong in the screen.</li><li>Totals are computed from the rows so the figures add up.</li></ul>
              </div>
              <div className="text-panel split-panel">
                <div><h3>Product pages that show their app</h3><p>A software product’s landing page is still a page. Every interface fragment it shows is built as a real piece of the app, with real data and the page’s colours and type kept.</p></div>
                <div className="mini-diff"><span>app-frame</span><b>+ real data</b><b>+ working controls</b><b>+ the product’s own UI</b></div>
              </div>
              <p>For the app style, run:</p>
              <CodeBlock value={'node <skill>/scripts/draw.mjs --app --kind <kind> --brief "<the product>" \\\n  --keep palette,type --out .taste-skill/app'} />
            </section>

            <section className="doc-section" id="redesign">
              <h2>Redesigning a page</h2>
              <p>Redesigns, restyles and reviews of an existing page or app screen are part of the main skill. It records what works, keeps the stack and content, and proves the change with before and after measurements.</p>
              <ol className="numbered-list">
                <li><b>Record the before.</b> Inspect the running page, lint its source and read the code for routes, forms, data and behaviour that must survive.</li>
                <li><b>Review or rebuild.</b> A review stops with findings. A restyle keeps the layout; a redesign deals a new direction and rebuilds the sections.</li>
                <li><b>Work in order.</b> Change type, colour, the frame, states and stock components in that order.</li>
                <li><b>Prove it.</b> Inspect again at the same widths and click through every link, form and menu that worked before.</li>
              </ol>
              <CodeBlock value={"node <skill>/scripts/inspect.mjs http://localhost:3000 --out .taste-skill/before\nnode <skill>/scripts/lint.mjs src"} />
            </section>

            <section className="doc-section" id="inspector">
              <h2>What the inspector checks</h2>
              <p>inspect.mjs opens the page at 1440, 768 and 390 pixels, measures what a visitor would see and saves screenshots to .taste-skill/inspect/. A FAIL is a broken page or a banned tell. A WARN usually needs a fix too.</p>
              <div className="checks-grid">
                {checks.map(([title, description, ids]) => (
                  <article className="check-card" key={title}><h3>{title}</h3><p>{description}</p><span>{ids}</span></article>
                ))}
              </div>
              <div className="text-panel">
                <h3>Run the last check on the production build</h3>
                <p>Bundlers change the CSS a visitor receives. The inspector warns when it is looking at a Vite, webpack or Next dev server.</p>
                <p>The full list of checks is in <a href="https://github.com/Leonxlnx/taste-skill/blob/main/skills/taste-skill/scripts/lib/rules.mjs" target="_blank" rel="noreferrer">rules.mjs <ExternalLink size={13} /></a>.</p>
              </div>
            </section>

            <section className="doc-section" id="library">
              <h2>The library</h2>
              <p>The draw deals from a library distilled from a study of curated sites. It remembers recent draws, so consecutive projects do not look alike.</p>
              <div className="library-stats">
                {[["20", "directions"],["58", "hero compositions"],["185", "section compositions"],["44", "type systems"],["56", "palettes"],["420", "atmosphere photographs"],["18", "signature motions"],["202", "studied reference sites"]].map(([number, label]) => <div key={label}><b>{number}</b><span>{label}</span></div>)}
              </div>
              <p>A direction is a way of composing: “The name as a monument”, “Colour chapters”, “The page is the object” or “The quiet instrument”. Each sheet lists where it disagrees with the house rules.</p>
              <p>Atmosphere photographs are placeholders from open collections. Replace them with the project’s own pictures whenever possible.</p>
            </section>

            <section className="doc-section" id="pictures">
              <h2>Pictures and credits</h2>
              <p>Bring your own pictures first. If the project has none, assets.mjs searches open collections without API keys and downloads the chosen files with their credits.</p>
              <ol className="source-list">
                <li>the project’s own photographs;</li><li>generated art, when the agent has an image tool;</li><li>real pictures of the subject’s world from open collections;</li><li>drawn in code, for what no honest picture exists of;</li><li>dealt atmosphere photographs where a generic picture fits;</li><li>type and colour alone.</li>
              </ol>
              <div className="text-panel">
                <h3>Open collections</h3>
                <p>The search covers Openverse, Wikimedia Commons, the Art Institute of Chicago and The Metropolitan Museum of Art. With --video, it also searches Wikimedia Commons, the Internet Archive and NASA.</p>
                <p>A found picture shows the world around the client. It is never presented as the client’s own product, room, dish, person or team.</p>
              </div>
              <h3>Licences</h3>
              <p>By default it offers licences that allow commercial use: CC0, public domain, CC BY and CC BY-SA. Non-commercial and no-derivatives licences are left out.</p>
              <CodeBlock value={'node <skill>/scripts/assets.mjs "ghent postcard"\nnode <skill>/scripts/assets.mjs --get commons:36649959,met:707892\nnode <skill>/scripts/assets.mjs --credits'} />
              <p>--get downloads a picture into assets/ and records its title, creator, licence and source in assets/credits.json. The footer gets one short credits line.</p>
            </section>

            <section className="doc-section" id="moved-skills">
              <h2>Moved skills</h2>
              <p>Since 2.1.3 this repo holds one skill. The others moved to repos of their own and kept their install names.</p>
              <div className="moved-grid">
                <article><h3><a href="https://github.com/Leonxlnx/taste-skill-classics" target="_blank" rel="noreferrer">taste-skill-classics <ArrowUpRight size={14} /></a></h3><p>The classic styles and earlier versions.</p><div className="tag-list"><span>high-end-visual-design</span><span>minimalist-ui</span><span>industrial-brutalist-ui</span><span>gpt-taste</span><span>design-taste-frontend-v1</span></div></article>
                <article><h3><a href="https://github.com/Leonxlnx/imagegen-skills" target="_blank" rel="noreferrer">imagegen-skills <ArrowUpRight size={14} /></a></h3><p>Image-generation skills for websites, mobile screens, brand kits and image-to-code.</p><div className="tag-list"><span>imagegen-frontend-web</span><span>imagegen-frontend-mobile</span><span>brandkit</span><span>image-to-code</span></div></article>
                <article><h3>Part of design-taste-frontend</h3><p>Redesigning an existing page is part of the main skill.</p><div className="tag-list"><span>redesign-existing-projects</span></div></article>
                <article><h3>Removed</h3><p>For the same problem, see Unlazy.</p><div className="tag-list"><span>full-output-enforcement</span></div></article>
              </div>
              <p>Install a moved skill from its new repo under the same name.</p>
              <CodeBlock value={'npx skills add https://github.com/Leonxlnx/taste-skill-classics --skill "high-end-visual-design"'} />
            </section>

            <section className="doc-section questions-section" id="questions">
              <h2>Questions</h2>
              <div className="faq-grid docs-faq">
                {questions.map(([question, answer]) => <article className="faq-item" key={question}><h3>{question}</h3><p>{answer}</p></article>)}
              </div>
              <p className="question-links">Read <a href="https://github.com/Leonxlnx/taste-skill/blob/main/skills/taste-skill/references/app-screens.md" target="_blank" rel="noreferrer">app-screens.md</a> or the <a href="https://github.com/Leonxlnx/taste-skill/blob/main/skills/taste-skill/references/research.md" target="_blank" rel="noreferrer">research notes</a>.</p>
            </section>
          </div>
        </div>
        <Toc items={toc} />
      </div>
    </main>
  );
}

function GithubLabel() {
  return <span className="github-label"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 .7a7.3 7.3 0 0 0-2.3 14.2c.36.07.5-.16.5-.35v-1.4c-2.02.44-2.45-.86-2.45-.86-.33-.84-.81-1.06-.81-1.06-.66-.45.05-.44.05-.44.73.05 1.12.74 1.12.74.65 1.12 1.7.8 2.11.61.07-.47.25-.8.46-.98-1.61-.18-3.3-.8-3.3-3.59 0-.79.28-1.44.74-1.95-.08-.18-.32-.92.07-1.92 0 0 .6-.19 2 .74a6.9 6.9 0 0 1 3.63 0c1.39-.93 1.99-.74 1.99-.74.4 1 .15 1.74.08 1.92.46.51.73 1.16.73 1.95 0 2.8-1.7 3.4-3.32 3.58.26.22.49.66.49 1.33v1.97c0 .19.13.42.5.35A7.3 7.3 0 0 0 8 .7Z" /></svg></span>;
}
