import { CodeBlock, PageIntro, PrimaryLink, Toc } from "../components";

const toc = [
  { id: "calling", label: "Calling the skill" },
  { id: "new-page", label: "A new landing page" },
  { id: "redesign", label: "Redesigning a page" },
  { id: "app-screen", label: "An app screen" },
  { id: "brief", label: "A good brief" },
  { id: "expect", label: "What to expect" },
  { id: "problems", label: "Common problems" },
];

const pagePrompt = `Use the design-taste-frontend skill to build a landing page.

Client: [name, and what the name means]
What it is: [what it makes, sells or does, and for whom]
Place: [street and number, neighbourhood, city, or "online only"]
The one action: [book a table, order beans, start a trial], which goes to [URL, email address or checkout]
Facts: [prices, opening hours, dates, seats or sizes, the year it started]
The constraint it lives with: [one batch a week, closed in winter, by appointment only]
Content the page must carry: [the full menu with prices, the rooms, the line-up, the plans, real questions]
Our own pictures: [folder path, or "none"]
Brand: [colours, fonts, logo file, or "none yet"]
Stack: [plain HTML, or the framework and folder of an existing project]

Run the whole skill: the inventory, three dealt directions and which one you chose and why, the idea sentence, real pictures with their credits, lint.mjs and inspect.mjs until there is no FAIL at 1440, 768 and 390, and up to three look-and-fix rounds. Then give me the report.`;

const redesignPrompt = `Use the design-taste-frontend skill to redesign [the page or route] in this project.

It runs at: [http://localhost:3000/pricing, or the built index.html]
Scope: [restyle: keep the layout, change type, colour and components] or [redesign: deal a new direction and rebuild the sections]
Must stay: the stack and styling method, the routes, the forms and what they send, [logo, brand colours, legal copy, anything else]
What is wrong today: [in your own words: hard to read, looks like a template, weak on a phone]
Our own pictures: [folder path, or "none"]

Record the before first: inspect the running page into .taste-skill/before and lint the source. Then work in the skill's order (type, colour, the frame, states, stock components), inspect again into .taste-skill/after, click through every link, form and menu that worked before, and report the before and after measurements side by side.`;

const appPrompt = `Use the design-taste-frontend skill to build an app screen, not a landing page: the [overview, list, detail or settings] screen of [product].

Who opens it: [role], [a glance each morning, or all day], on [desktop, phone or both]
The data: [the objects and their fields with units, and realistic sizes]
Data file: [path to real or exported data, or "write a realistic dataset whose totals add up"]
The screen's one question: [Did today's orders ship?]
The job people do most from here: [print the labels for the orders due today]
Theme: [light or dark]
Brand: [colours and font, or "none"]
Stack: [the framework and folder, or plain HTML]`;

export default function GuidePage() {
  return (
    <main className="article-page">
      <div className="article-grid">
        <div className="article-column">
          <PageIntro label="Guide" title="How to brief the skill." description="How to call it in your agent, prompts to copy for a new page, a redesign or review and an app screen, and the facts that get a page built for your client instead of the category." actions={<PrimaryLink to="/docs">Read the docs</PrimaryLink>} />
          <div className="article-content">
            <section className="doc-section" id="calling">
              <h2>Calling the skill</h2>
              <p>Once installed, the skill loads by itself when you ask for a page, a redesign or an app screen. Naming it in the prompt makes sure, and keeps another design skill from being picked instead.</p>
              <div className="guide-grid">
                <article><h3>Claude Code</h3><p>Ask in plain words, or type /design-taste-frontend to call the skill directly. Installed as a plugin, use /taste-skill:design-taste-frontend.</p></article>
                <article><h3>Codex</h3><p>Start a new session after installing. Mention the skill with $design-taste-frontend, or pick it from /skills.</p></article>
                <article><h3>Cursor</h3><p>Install with the skills CLI. To be sure, name the skill in the prompt: “use the design-taste-frontend skill”.</p></article>
                <article><h3>Other agents</h3><p>OpenCode, Gemini CLI and any agent that reads SKILL.md files can call it by name. The agent needs to run commands in your project.</p></article>
              </div>
              <p>Not installed yet? <a href="/#install">The install section</a> has every method.</p>
            </section>
            <section className="doc-section" id="new-page">
              <h2>A new landing page</h2>
              <p>Give the facts, not the look. The skill deals the direction itself, so words like modern or premium add nothing. What it needs is what only this client has.</p>
              <h3>Prompt: new landing page</h3>
              <CodeBlock value={pagePrompt} label="Copy landing page prompt" />
              <p>Replace the brackets and drop any line you cannot fill. The agent fills gaps such as dish names or room rates with sample details and lists them for you to confirm. It never invents customers, quotes, reviews or business figures.</p>
            </section>
            <section className="doc-section" id="redesign">
              <h2>Redesigning a page</h2>
              <p>The skill keeps your stack, your content and what works, and proves the change with before and after measurements. Tell it what must survive and how far to go: a restyle keeps the layout, a redesign rebuilds the sections.</p>
              <h3>Prompt: redesign</h3>
              <CodeBlock value={redesignPrompt} label="Copy redesign prompt" />
              <div className="note-panel"><b>For a review without changes</b><p>Ask it to inspect the running page, critique the screenshots and list the three changes that would move the page most. Include: “Do not change any code.”</p></div>
            </section>
            <section className="doc-section" id="app-screen">
              <h2>An app screen or dashboard</h2>
              <p>Dashboards, admin views, settings and inboxes take their own route, with their own styles and checks. Say that it is an app screen, describe the data and the job, and give it real data if you have some.</p>
              <h3>Prompt: app screen</h3>
              <CodeBlock value={appPrompt} label="Copy app screen prompt" />
              <p>Each screen answers one question first, and the largest block on it carries the answer. Totals are computed from the rows so the figures add up.</p>
            </section>
            <section className="doc-section" id="brief">
              <h2>What makes a good brief</h2>
              <p>Before it designs anything, the agent lists eight to twelve things that belong to this client and to no competitor. The more of them your brief holds, the less the agent has to guess:</p>
              <ul className="brief-list">
                <li>The real name, and what it means if it means something.</li><li>The place: the street, neighbourhood and what it looks like.</li><li>The numbers: seats, rooms, minutes to the sea, prices and the year it opened.</li><li>The constraint it lives with: one batch a month, closed in winter, by appointment only.</li><li>Its rituals and hours, its materials and printed things.</li><li>Your own photographs, and the folder they are in.</li><li>The one action the page must get, and where it goes.</li>
              </ul>
              <div className="example-pair">
                <div><span>Thin</span><p>Make a modern, premium landing page for my bakery.</p></div>
                <div><span>Usable</span><p>Use the skill to build a page for Sete Portas, a bakery named after its street. 14 seats. The oven is lit at five, bread is out at seven and usually gone by noon. The page should get people to pre-order for Saturday by email.</p></div>
              </div>
            </section>
            <section className="doc-section" id="expect">
              <h2>What to expect</h2>
              <div className="guide-grid expect-grid">
                <article><h3>Time and tokens</h3><p>Roughly 30 to 45 minutes and a few hundred thousand tokens for a full run with the look-and-fix loop.</p></article>
                <article><h3>Few questions</h3><p>The agent asks only when a missing fact blocks the work. Otherwise it states its reading of the brief in one line and goes on.</p></article>
                <article><h3>Files in your project</h3><p>The direction sheet and screenshots at 1440, 768 and 390 in .taste-skill/, with downloaded pictures in assets/ and their credits.</p></article>
                <article><h3>A report at the end</h3><p>The direction and redraws, the idea, the last scores, every found picture and the sample content to replace.</p></article>
              </div>
            </section>
            <section className="doc-section" id="problems">
              <h2>Common problems</h2>
              <div className="problem-list">
                <article><h3>Claude Code says “Unknown skill”.</h3><p>Versions 2.1.0 and 2.1.1 had a frontmatter bug. Run the install command again, or update the plugin.</p></article>
                <article><h3>An older skill ran instead.</h3><p>Update, and name design-taste-frontend in the prompt. Classic skills run only when called by name.</p></article>
                <article><h3>The inspector cannot find a browser.</h3><p>Install Chrome, Edge or Chromium, or set CHROME_PATH to the browser’s executable. The inspector also needs Node 22 or newer.</p></article>
                <article><h3>The page has few pictures or barely moves.</h3><p>The inspector fails a page with fewer than four real pictures or too little motion. Ask the agent to run the gate and fix every FAIL.</p></article>
                <article><h3>It still looks like the category.</h3><p>Give it more of the inventory. A brief that could describe any bakery gets a page that could belong to any bakery.</p></article>
                <article><h3>The build looks different from the dev server.</h3><p>Bundlers change the CSS a visitor receives. Ask for the last check on the production build.</p></article>
                <article><h3>My temp folder is filling up.</h3><p>Those are the inspector’s browser profiles. Set TASTE_SKILL_TMP to keep them off the system drive.</p></article>
                <article><h3>The agent has no network.</h3><p>assets.mjs cannot search the collections, so the agent reports that it could not search.</p></article>
              </div>
            </section>
          </div>
        </div>
        <Toc items={toc} />
      </div>
    </main>
  );
}
