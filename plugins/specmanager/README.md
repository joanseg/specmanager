# SpecManager

SpecManager runs a project's lifecycle as a kanban board: PRD → Architecture → Design (optional) → Plan → Build → Walkthroughs. Claude drafts each stage from the previous approved one and from your code; you edit and approve each document in a board served from your own computer. Every document and task is a plain markdown or JSON file in your project's repository, so git tracks all of it.

## Where it works

Claude Code only: the terminal, the IDE extensions, and the Code tab of the desktop app.

Cowork is not supported. The plugin's commands appear there, but its MCP server (a local program that gives Claude the SpecManager tools and serves the board) cannot run: the desktop app does not install the server's dependencies, and does not tell it which project folder a session is working in.

Chat on claude.ai is not supported. Chat does not load local MCP servers, agents or hooks, and this plugin is made of those: the MCP server, agents (prompts that draft each document) and one hook (a script run when Claude finishes responding).

## Requirements

Node.js 20 or later, and `npm` on your `PATH`.

## Install

Install from the plugin directory, or from the GitHub marketplace:

```
/plugin marketplace add joanseg/specmanager
/plugin install specmanager@specmanager
```

Then restart Claude Code: quit and reopen it, or reload your IDE window.

## First use

In your project, run `/specmanager:specmanager-init`, then `/specmanager:specmanager-prd` with a feature title. A stage opens only after you approve the previous stage's document in the board.

Init also helps you set up:

- **Recommended plugins.** It checks for `superpowers`, `frontend-design`, `context7` and `playwright` (all from `claude-plugins-official`) and asks which missing ones to install. It never installs anything you did not pick, and installs nothing when it cannot ask you. The agents work without them, with a simpler fallback.
- **Other repositories.** It lists the repos already declared and asks whether this project works with others. You can also pass their absolute paths to the command directly.

| Command | What it does |
|---|---|
| `/specmanager:specmanager-init` | Sets up the spec folder and the managed files listed below. |
| `/specmanager:specmanager-interview` | Optional: questions you about an idea before the PRD. |
| `/specmanager:specmanager-loop` | Runs intent → approved Plan in one go: asks a few questions, drafts and auto-approves each stage, reviews across docs, then stops before Build. |
| `/specmanager:specmanager-prd` | Drafts the PRD, creating the feature if needed. |
| `/specmanager:specmanager-architecture` | Drafts the Architecture from the PRD and your code. |
| `/specmanager:specmanager-design` | Optional: draws the screens as one HTML mockup file. |
| `/specmanager:specmanager-plan` | Drafts the Plan and its tasks, grouped into phases. |
| `/specmanager:specmanager-build` | Builds one phase, then stops for your review. |
| `/specmanager:specmanager-walkthrough` | Writes up what a finished phase built. |
| `/specmanager:specmanager-board` | Opens the board in your browser. |
| `/specmanager:specmanager-research` | Runs one step of a research study (brief, market, Docs, research plan, marketing plan, findings, strategy, handoff), starting the study if needed. |
| `/specmanager:specmanager-research-loop` | Asks all its questions up front, then drafts the brief, market research, Docs, research plan and marketing plan in one go. Approves nothing and stops before findings. |
| `/specmanager:specmanager-growth` | Runs one Growth mode step for a product: `init` starts and audits it; `research`, `plays` and `draft` write a niche note, idea cards and drafts; `ship` adds a shipped feature's ideas; `publish` posts each approved play after you confirm its text; `measure` records how each did; `voice`, `fanout`, `launch` and `watch` shape later drafts; `gaps`, `visibility` and `digest` look across the product. |
| `/specmanager:specmanager-growth-loop` | Asks all its questions up front, then researches the niche, creates idea cards and drafts them in one go. Approves, posts and measures nothing; stops at drafts. |

## Researcher mode

The board's **Researcher** toggle shows research studies: work done before a feature exists. A study starts from an idea and a short business brief, then gathers market research, Docs (wireframes and other HTML documents), a user-research plan and a marketing plan; `/specmanager:specmanager-research-loop` drafts all of these in one go. After you run interviews, paste your notes: they are masked (participant codes, `[redacted]`) before Claude reads them for the findings. A strategy follows, and its build list hands off to Builder as new features. Studies are files under `.claude/specs/research/` in your repository; research runs in your own Claude session, and the plugin makes no model or API calls.

## Growth mode

Growth mode tracks how a product gets found and used. Each product is one folder under `.claude/specs/growth/<product>/`, so a project can hold several. `/specmanager:specmanager-growth init` asks for the product's name, repos and live site, then has the `marketer` agent audit it: analytics, SEO, channels, connected tools and positioning, each check with its evidence. The result is a scorecard with two or three recommendations. Each channel is in one of four states: missing (no page), present (a page, no recent post), connected (a connector in your session) or active (a dated post in the last 30 days). It asks for no credentials and posts nothing.

The audit also lists the product's surfaces (site, sign-ups, app, newsletter, each social network and so on) and the 17 data sources that read them: Search Console, Bing Webmaster, a keyword tool, AI assistants, sign-up events, the product database, app stores, attribution, revenue, email, reach on X, LinkedIn, YouTube, TikTok and Instagram, community and the support inbox. For each source that a connector in your session covers, the `marketer` agent makes one read-only call to check that it can see this product, so each source is connected, connected with no access to this product, missing, not needed (the product has no such surface) or unknown. Init names each missing source and where to connect it, for example a setup command your session lists such as `/seo google setup`, as text only: it never runs a setup flow and never asks for a key or password. A missing data source is never a gap and never becomes a Builder feature. Research and measure then read the connected sources, with their read tools only. The `seo` channel counts as connected only once a search source (Search Console, Bing Webmaster or a keyword tool) is connected and can see the site; an analytics tool alone leaves it present. So after upgrading, a re-audit can move a product's SEO tile from connected to present until you connect a search source.

The board's **Growth** toggle shows one scorecard row per product, with a tile per channel giving its state, its number and whether it is recommended, and the product's plays (one post or page each) in five columns: Ideas, Drafted, Approved, Published and Measured. Under the tiles, a data-sources row shows the connected, no-access and missing sources and a "N not needed · M unknown" count; open it for one row per source with where to connect it. Press a product's label to show only that product. Open a card to edit its text, approve it, or send it back to draft. Social channels get a plain text box, so the text is saved exactly as typed. Approving a play posts nothing.

`/specmanager:specmanager-growth-loop <product>` runs the next steps in one go: it researches what works in the product's niche and what its competitors post, writes a dated research note, turns it into idea cards and drafts each one for its channel. It asks every question first, reviews the drafts, and stops at drafts for you to approve on the board. The same steps run one at a time with `/specmanager:specmanager-growth <product> research`, `plays` and `draft`. A product's notes open from the chip under its label on the board, where you can edit them.

Shipping feeds Growth mode. When you approve a feature's last walkthrough, its product gets three idea cards: a changelog entry, a launch post and a demo script, each marked with the feature it came from. The product is the one you picked for the feature, the only product, or the one whose repos cover every repo named in the feature's lessons; when none fits, the feature waits in a strip on the Growth board until you pick a product, or none for internal work. `/specmanager:specmanager-growth <product> ship <feature>` adds the ideas for a feature shipped before the product existed. A project with no product gets no ideas.

`/specmanager:specmanager-growth <product> publish` posts approved plays one at a time. For each it shows the product, the channel, the connector and account it would use, and the full text, then asks: post now, I will post it myself, or skip. Only **post now** posts, and only that exact text, through a connector in your session; if the text changed since you approved it, the play goes back to Drafted and nothing is posted. If you post it yourself, paste the link. Either way the play moves to Published with its link and date, and its text is frozen. The board and the growth agent never post.

`/specmanager:specmanager-growth <product> measure` lists the published plays that are due (7 days after posting, 30 for SEO, docs and blog pages). The growth agent reads each play's numbers through the analytics and channel connectors in your session, with a source for every figure, and proposes whether it worked; a number no connector can read, you type or skip. Nothing is recorded until you answer. The card then moves to Measured and shows its number next to the channel's usual result.

More steps shape the drafts. `voice` writes the product's voice file from its site copy, text you paste and past posts it may read through your connected channels; every later draft follows it. `fanout <play>` turns one play into idea cards for X, LinkedIn, short video and a blog post (skipping its own channel), each approved and posted on its own. `launch` asks the launch date and drafts one checklist play per venue (Product Hunt, Hacker News, directories); the card shows the date, and nothing posts on it. `watch` writes a dated note on what each competitor shipped and posted since the last one.

Three steps look across the product. `gaps` lists the tracking gaps the audit found, such as no sign-up event, and hands the ones you pick to Builder as draft features, each marked with the product it came from; the board's gaps chip under a product's label does the same. `visibility` asks 3 to 5 questions about the product's category, never naming it, of every AI assistant your session can reach through a connector, records whether each names the product and who it names instead, and sets the AI assistants tile to "named in N of M"; your own Claude session's answers are labelled biased and never counted. `digest` writes what moved since the last digest and what to do next, from the product's own files only. With several products, the board's **Portfolio** toggle shows one row per product and one column per channel.

## Examples

1. **Turn an idea into a PRD.** Run `/specmanager:specmanager-interview a CRM to manage our sales pipeline`. Claude asks you a few pointed questions about who needs it and why, and saves the interview. Then run `/specmanager:specmanager-prd Sales pipeline CRM`: a draft PRD appears in the board's PRD column for you to edit and approve.
2. **Design the build from the approved PRD.** Run `/specmanager:specmanager-architecture sales-pipeline-crm`, approve the result in the board, then run `/specmanager:specmanager-plan sales-pipeline-crm`. The plan lands as a document plus a list of small, scored tasks grouped into phases, visible in the Build column.
3. **Build one phase and review it.** Run `/specmanager:specmanager-build sales-pipeline-crm next`. Claude builds the first phase task by task, runs that phase's tests, has a read-only reviewer check the result against the plan and architecture, and drafts a walkthrough of what was built. It stops at the end of the phase so you can check the work before the next one.
4. **Go from intent to an approved plan in one step.** Run `/specmanager:specmanager-loop add CSV export to the board`. Claude asks a few questions to sharpen the intent, drafts the PRD, architecture, design (only when the feature has screens) and plan, **approving each one automatically**, reviews them against each other, then asks you whatever is still open. It stops before building, so you can read the documents in the board and start `/specmanager:specmanager-build` when you're ready.
5. **Set up a project that spans several repos.** Put a specs repo beside your product repos — for example `acme/acme-specs/` next to `acme/backend/` and `acme/frontend/` — open Claude Code in it, and run `/specmanager:specmanager-init /path/to/acme/backend /path/to/acme/frontend`. Init sets up the spec folder, offers the recommended plugins you're missing, and copies each repo's `CLAUDE.md` and `DESIGN.md` into `repos/backend/` and `repos/frontend/` in the specs repo. Nothing is written into the product repos. Run it again with another path to add a repo; the copies you already have are kept.
6. **Research an idea, then hand it to Builder.** Run `/specmanager:specmanager-research-loop a booking app for dog groomers`. Claude asks all its questions up front, then drafts a brief, market research, the Docs you picked, a user-research plan and a marketing plan in your own Claude session, and stops. Run the interviews and paste your notes (they are masked before Claude reads them), then run `/specmanager:specmanager-research dog-groomer-booking findings`, then `strategy`, then `handoff`: each build-list item you pick becomes a feature on the Builder board, ready for `/specmanager:specmanager-prd`.

## What this plugin does on your machine

- **Installs dependencies.** At plugin install, its Node dependencies are downloaded from the npm registry at the versions pinned in the bundled lockfile. None runs an install script.
- **Starts a local web server.** The board server starts and stops with each Claude session that has the plugin enabled. It listens on `127.0.0.1` only, so other machines cannot reach it; it has no authentication, so other programs on your computer can. It refuses any request whose `Host` is not `127.0.0.1`, `localhost` or `[::1]`, so a web page cannot reach it through DNS rebinding. It uses port 4317 (configurable) or the next free port. An earlier board process still running for the same project is sent a termination signal first.
- **Registers a SubagentStop hook.** It runs only when a `specmanager:builder` subagent finishes, never on the chat's own stops, and exits immediately unless a phase started by `/specmanager:specmanager-build` in the same session is still in flight. Then it runs that phase's test command, taken from the plan in your repository, through `bash -lc` in the project directory, and checks that the tasks the builder was dispatched for are done. On failure the builder is told to keep working; after three failures that task is marked blocked and the builder may stop.
- **Writes files in your project.** Documents, tasks and an index under `.claude/specs/`; a block in `CLAUDE.md` between two SpecManager marker comments; and `docs/DESIGN.md`, a design summary generated from your UI source files, also between markers. Both are created if missing; text outside the markers is left alone. Once you answer the design command's one question, `docs/DESIGN.md` also gets a style block (your reference images or URLs and the word budget) between its own marker comments. After a passing review, polish suggestions you pick and the backlog are kept in `.claude/specs/features/<slug>/polish.json`. Repository paths you pass to the init command have their `CLAUDE.md` and `DESIGN.md` read and copied under `repos/` in your project; nothing is written into those repositories.
- **Edits code and commits during a build.** The build command has Claude change your code and make local git commits, under your normal permissions. It does not push.
- **Opens your browser.** The board command launches your default browser at the board's address through the system opener (`open`, `xdg-open` or `cmd /c start`).
- **May start a headless Chrome during a UI review.** When the build's reviewer checks a phase that changes a web UI, it runs the plugin's capture helper (`server/dist/capture.js`) with Node. The helper starts a Google Chrome or Chromium already installed on your computer, with no window, on a fresh temporary profile that it deletes afterwards. It never uses your own profile, cookies or extensions, listens on no port and downloads no browser. It opens only the addresses on the reviewer's list (your app, usually on `localhost`) and the feature's mockups file, signs in with the test login file if you gave one, and writes only into that review's run folder in the git-ignored evidence folder: screenshots, combined sheets and a small JSON report. Chrome starts with no start tab and with its background services switched off (component updates, sync, metrics, network-time checks, Safe Browsing lookups, search preconnect), so in our test it contacted only the page's own hosts. The pages it opens load whatever they load in any browser; a page that signs in with Google may also let Chrome check that Google account, as part of the sign-in. With no Chrome installed it does nothing, and the reviewer uses your session's browser tools as before.
- **Keeps small state files.** A pidfile with the board's process id, in the plugin's data directory (or the system temporary directory if there is none). Under the git-ignored `.claude/specs/.cache/`: `active-build.json`, naming the build in flight; `stop-gate/`, the hook's retry counter; and `test-accounts/<id>.env`, a test login you give during a build, kept readable only by you so the reviewer can sign in to check the UI. Delete the file to revoke it.
- **Sends no data on its own.** The plugin makes no model or API calls of its own and has no telemetry or analytics. Its only network use is the npm registry at install, the board on the loopback address, and the pages the capture helper opens during a UI review; the board loads nothing from the internet. Drafting and building run in your own Claude session, where the architecture agent may use the session's web tools to look up public library documentation, the research agent to research the market, and the designer to read reference URLs you gave it. Plugins you pick during init are installed by Claude in your session with the `claude` CLI, not by the plugin's server.
- **Reads a product's public pages and researches its niche in Growth mode.** The growth agent reads the product's live site and its public channel pages, and searches the web for what works in the product's niche and what its competitors post, with your session's own web tools, under your permissions. It asks for no credentials and posts nothing. The plugin's server makes no network call; the audit is saved under `.claude/specs/growth/`.
- **Reads your numbers through connected tools in Growth mode.** The audit, research and measure steps read figures such as visits, sign-ups, stars, impressions, search queries and keyword volumes through analytics, channel and data-source connectors you added to your session (for example Search Console, an app store, Stripe or an email tool), using only their read tools, under your permissions. During the audit, each connected data source gets one read-only call to check that it covers this product. Init names the sources you have not connected and where to connect them; it never asks for a credential. Each figure is saved with its source in the product's files under `.claude/specs/growth/`; a number no connector can read is one you type. The voice step may read your past posts through the same connectors to learn how you write. The plugin's server makes no network call.
- **Asks AI assistants about your product's category in Growth mode.** The visibility step sends 3 to 5 category questions, which never name the product, to each AI assistant your session reaches through a connector you added (for example ChatGPT, Gemini or Perplexity), under your permissions and that service's own login. The answers are saved in a dated note under `.claude/specs/growth/`. The plugin's server makes no network call.
- **Posts to your connected channels, only after you confirm each post.** In Growth mode, the publish step shows each approved play's exact text, its channel and the account it would use, and asks you first. Only when you pick **Post now** does Claude post that text, in your session, through a connector you added (for example an X or LinkedIn connector), under your permissions and with that service's own login. Nothing is posted in bulk, on a schedule or from the board, and the growth agent never posts. The plugin's server makes no network call; the post's link is saved under `.claude/specs/growth/`.
- **Can open one GitHub issue, only if you choose to.** After a feature's last phase, the build command may offer to send that feature's SpecManager lessons to the plugin's repository as one issue. Paths, names, URLs and emails are stripped first, you see the exact text, and nothing is sent unless you pick **Preview and send**. Claude sends it in your session with your own `gh` login (`gh issue list` to skip duplicates, then `gh issue create`); the plugin's server makes no network call. Declining, or having no `gh`, keeps the lessons in your walkthroughs.

## Troubleshooting

- **The MCP server fails to start.** The dependency install probably did not finish (slow network, or `npm` missing). Run `npm ci --ignore-scripts` in the plugin's install directory (the folder containing this README, under `~/.claude/plugins/cache/`), then reconnect with `/mcp`.
- **Upgraded from a version before 1.0.** The `node_modules` folder in the plugin's data directory, under `~/.claude/plugins/data/`, is no longer used and can be deleted.

## Support

- **Bugs, questions and feature requests:** open an issue at <https://github.com/joanseg/specmanager/issues>.
- **Security concerns:** report them privately from the repository's **Security** tab with **Report a vulnerability**, rather than in a public issue.

## License

MIT. Source and full documentation: <https://github.com/joanseg/specmanager> and <https://specmanager.org>.
