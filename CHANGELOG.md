# Changelog

All notable changes will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project intends to follow [Semantic Versioning](https://semver.org/) after the public release process is established.

## [Unreleased]

### Added

- Voice messages: record with the microphone button (Ctrl+M) and TaxCLI turns the speech into prompt text. Speech recognition uses your own Gemini, Groq or OpenAI key (Settings → Ses).
- Live conversation with any engine and model: TaxCLI listens, sends what you said, reads the answer with a voice installed on Windows and listens again. Actions can never be approved by voice.
- "Bilgisayarımı kullan" in the + menu. Computer control is now attached only to chats where you add it, never to phone, queue, Office or comparison runs.
- Six AI Office roles: test engineer, DevOps and release, database, technical writer, localization and performance.
- Plugins: Jira and Confluence, Todoist, Context7, Microsoft Learn, DeepWiki and Chrome DevTools.

### Changed

- The computer-control approval card shows the full text or address, the window and control that will receive the action, your task and a warning for risky steps.
- Browser mode runs the CLI read-only. It can no longer edit project files in the same run.
- Turning off per-action approval lasts until TaxCLI closes.

### Fixed

- The computer-control approval card did not respond to its buttons, so every action was denied.
- Changing one computer-control setting switched the whole feature off.
- AI Office: failed workers' half-finished files were applied; oversized files, case-only renames and folders replaced by a file could delete project files; large conflicts were not shown to the manager; Stop could miss an agent that was still starting; sending a message in another chat stopped the Office; a failed final step was reported as success; assigned ChatGPT accounts were not found after a restart. Worker copies are now removed after a successful run.
- "Delete all local data" left conversations, the development center's records and paired phones behind.
- Turning MCP off now removes TaxCLI's servers from the CLI config files.

### Security

- OpenCode and NVIDIA models now really ask in "Her işlemde sor". Before, OpenCode edited files and ran commands in this mode without asking, and could run commands even in "Plan / yalnızca oku".
- Before the first run in a project, TaxCLI lists the project's own files that can start programs through an agent CLI (hooks, MCP servers, plugins, `.npmrc`) and asks you to review them. It asks again when they change.
- Computer control enforces its limits in code: deleting files, terminals, the Start menu, password, banking and payment windows, betting and adult sites are blocked even with approval. Messaging and email apps are blocked unless you allow them, and then every step asks. Private windows are blacked out in screenshots. Access ends with the run, and the emergency stop also stops the agent.
- Web page text can no longer reach an agent with file or shell access, and the browser click approval shows the element that will really be clicked.
- A program planted in a project folder (such as git.exe) no longer runs instead of the installed one; Git Center needs a trusted project and ignores a repository's `core.fsmonitor` command.
- The main window gets only microphone, notification and copy permissions.
- Folder names with command characters are rejected when opening an editor.

## [0.1.6] - 2026-12-10

### Added

- Multi-AI comparisons show live progress in a leaderboard table. Each row shows rank, status, progress, elapsed time, test results and score. The judge's winner is highlighted.
- Ten quick-suggestion designs. Choose one in Settings → Appearance → Quick suggestions, or hide the suggestions entirely. Typing `/analiz`, `/guvenlik` or `/test-plani` alone runs the matching suggestion.
- A setting can hide models that do not respond. When it is on, TaxCLI sends a short test message to every model at launch and lists only the models that replied. A warning explains that this uses a small amount of model limits.
- Connected engines show a ⋯ menu with re-login, logout and connection check, instead of the sign-in buttons.
- The setup wizard has a "Skip for now" button.

### Changed

- Signing in to Codex, Claude Code, Cursor and Copilot opens only a browser tab, with a progress card in TaxCLI; no terminal window appears. OpenCode and Gemini still use a terminal window, because their CLIs ask for the provider interactively.
- When Multi-AI is selected, the model slot shows "Çoklu AI" and the number of selected models. The send button stops a running comparison, replacing the separate stop button. The stop icon is larger.
- New application icon.

### Fixed

- The setup wizard no longer reappears on every launch. Completion is saved to a file, and users who already have projects skip it.

## [0.1.5] - 2026-12-05

### Added

- Five interface languages: Italian, Portuguese, Russian, Japanese, and Simplified Chinese. Select a language in the profile menu or General settings.

### Fixed

- The sidebar animates smoothly when opening and closing, including in compact mode. The saved layout is restored when TaxCLI opens.
- The model picker keeps Codex results on the Codex engine when you switch engines while the list is loading.
- Windows development and installed builds use separate Electron profiles. A second launch using the same profile focuses the existing window.
- The embedded browser starts when first used and detaches during window reload and shutdown. Links and redirects use Electron’s current navigation event format.
- Global CLI updates locate Windows npm scripts and per-user installations correctly.

### Security

- Updated Electron and the Windows build dependencies. Resolved the four reported CodeQL findings and included development dependencies in the CI audit.

## [0.1.4] - 2026-12-05

### Added

- Silent install: a downloaded update installs when TaxCLI quits or while the computer is idle and no agent task runs (Settings → Genel, on by default)

### Changed

- Releases publish `latest.yml`, so installed copies find, download and install updates automatically; downloads are verified against its SHA-512 hash

## [0.1.3] - 2026-12-05

### Added

- Plugin store: Discover/Installed tabs, search, categories, featured cards and official brand logos; new official remote MCP plugins for Linear, Sentry, Neon, Hugging Face and Stripe; local MCP servers (Playwright, Filesystem, Memory, Sequential Thinking) can be added from the store
- Scheduled tasks: once, hourly, daily, weekdays or weekly schedules that queue a task in the chosen project and AI while TaxCLI is open; a missed run starts once on the next launch
- Composer styles (Settings → Görünüm → Sohbet kutusu): Hap (new default), Klasik (previous look), top tabs, dock, glowing border (color, animation on/off, spin/pulse/flow/shimmer, speed), browser tabs, context bar, focus and paper; all follow the active theme
- "Otomatik" approval mode picks a mode per task: questions and analysis run read-only, change requests run with edit approval, unclear tasks keep asking
- Engines TaxCLI installed update themselves to the latest official release (npm registry integrity or Claude's release checksum); the user's own CLI installs are updated through npm, WinGet or the CLI's own updater (can be turned off in Settings → Genel); "Güncellemeleri denetle" on the Connections page runs both now
- Claude usage and plan limits in Settings → Kullanım ve plan, with a per-AI picker; Claude models are read live from the signed-in account
- Collapsible sidebar (Ctrl+B) that opens on hover at the left edge; archived chats moved to Settings → Arşivlenen sohbetler
- Tools & MCP settings rebuilt: installed servers, custom remote/local servers, suggested servers and an advanced JSON editor
- Setting to hide the edited-files card

- Built-in engines: Codex, OpenCode, Copilot CLI, Gemini CLI (with a private Node.js runtime) and Claude Code install into `%LOCALAPPDATA%\TaxCLI\engines` from their official sources with pinned versions and verified hashes; no global npm, WinGet or terminal is needed, users only sign in
- Onboarding offers "install missing engines" and connection cards show live download progress
- Computer control (Settings → Bilgisayar kontrolü): a built-in `taxcli_computer` MCP server for Codex, Claude Code and OpenCode with screenshot, window, mouse, keyboard, clipboard and app/URL tools; off by default, per-capability permissions, per-action approval card, `Ctrl+Alt+Esc` kill switch, sensitive-app and password-field blocking, rate limiting and an action log
- Themed custom dropdowns replace native selects in Settings and AI Office
- Figma, Notion, Slack, Supabase and Vercel plugins connect to each vendor's official remote MCP server through a pinned `mcp-remote` bridge with browser OAuth (Slack uses the user's own Slack app client)
- Rules & Skills rebuilt: a multi-skill library with templates, editor, SKILL.md import/export, per-skill "when needed"/"every run" modes, and a separate rule list; enabled skills are synced to `.taxcli/skills/*/SKILL.md` for each run
- Conversation right-click menu: pin, rename (F2), archive, delete, copy project path and "Open in" VS Code, Cursor, Windsurf, Zed, File Explorer or the TaxCLI terminal (also on project rows)
- Chat navigator on the right edge with hover previews of each prompt and answer
- Redesigned profile menu: usage, shortcuts, language, help, docs, changelog, disconnect mobile and quit

### Changed

- New theme layer: AI Office, plugins, connections, notifications and Settings use theme tokens, so Gece and Açık render correctly; Settings typography matches the main pages; theme previews redrawn
- Sidebar: Settings moved to the profile menu ("Ayarlar"), "Yeni görev" renamed "Yeni sohbet", credit and "Güvenli çalışma alanı" text removed
- Hap composer: + button at the far left, approval mode as text with run tuning and model picker on a second row, new send icon, provider prefixes such as "opencode/" dropped from model names
- Model lists expire after 10–15 minutes instead of lasting the whole session
- Expanded edited-files card keeps one medium width with a scrollable diff area
- Browser plugin settings live only in Settings → Tarayıcı
- AI Office: planning and read-only workers no longer inherit the "ask questions / wait for approval" plan-mode persona; manager plans are parsed from prose, names and nested braces; fallback plans give each role a distinct, non-overlapping slice; worker prompts list teammates and owned paths
- AI Office: TaxCLI now merges workers' non-conflicting file changes into the main project itself (after a snapshot) and hands only real conflicts, with diffs, to the manager
- Long prompts that exceed the Windows command-line limit are delivered through a temporary brief file instead of being truncated or mangled
- The edited-files card is compact, uses theme tokens and widens only while a diff is open; Settings panels use one token set across all themes

### Fixed

- Development Center showed "select a project" and a raw IPC error when loading failed; empty and missing project paths now give clear messages
- The "Karşılaştırmayı durdur" button was visible while no comparison ran
- Hovering the Hap composer's engine logos made the input jump between one and two rows
- The code-review skill template had no icon
- Light theme engine chips and suggestion buttons stayed dark
- Light theme message text and bold text were nearly invisible
- A stray statement in provider usage refresh threw a `ReferenceError`; errors are recorded in the notification history again
- "Clear all local data" only appears under General
- The chat column no longer shows a horizontal scrollbar and is wider (980px)
- Onboarding wizard: readable type sizes, switch rows no longer wrap under their labels, theme-aware buttons and state pills

### Security

- Updated electron-builder 26.18.0, electron-updater 6.8.11 and pdfjs-dist 6.5.438; minimatch 9/10 overridden to 11.0.9 (GHSA-g3hv-75wg-m249). `npm audit` reports 0 vulnerabilities

## [0.1.2] - 2026-10-30

### Changed

- Mark AI Office, Development Center, subagent teams and Multi-AI comparison as Beta in their navigation entries

### Fixed

- Windows packages use the standard V8 startup snapshot and retain the file protocol support required to load the application interface
- Codex discovery prefers the standalone npm CLI over Store desktop and editor launchers; login terminals start in the user's home directory
- Arena judge reports preserve every candidate within the context budget, retain valid JSON and identify any completed solutions missing scores
- Multi-AI comparisons show queued, running, approval, testing and failed models immediately, with live output access and a separate judge status
- Each comparison keeps all model outputs and its judge in one conversation, with a single sidebar entry and preserved model labels in history
- Comparison copies stay under the selected project's `.taxcli/comparisons` directory; review shows the original destination before applying a solution
- Locked candidate files no longer block subsequent models; cleanup is retryable and idempotent, provider errors remain visible, and all-failed comparisons skip judging
- Theme-aware operation approval dialogs and permission menus, with keyboard navigation and viewport-constrained positioning
- Approval dialogs show the requesting run's actual permission mode and explain when a newer menu selection applies only to future runs
- Codex auto-edit routes eligible extra-access requests through Auto-review while preserving the workspace sandbox; ask and plan modes retain their existing policies

## [0.1.1] - 2026-10-28

### Interface and Windows packaging

- Theme-aware confirmation dialogs and project context menus across dark, brand, midnight and light themes
- Compact folder and conversation rows with hover actions, persistent pinning, reversible archiving and access to archived conversations
- Searchable composer add menu aligned above the full message input, with existing attachment, workflow, plugin and tool actions and keyboard navigation
- Borderless profile/type/effort control and responsive composer footer
- Multi-resolution Windows icons, explicit taskbar identity and a branded development executable while preserving the original Electron runtime
- Release notes comparing v0.1.0 and v0.1.1, a manual Windows installer, source code, dependency inventory and checksums
- Security updates for Electron and vulnerable build-tool dependencies; the complete dependency audit reports no known vulnerabilities

### Added

- Automatic GitHub update checks and background downloads, verified complete release publishing, and a user-controlled restart with active-task protection
- One searchable provider-grouped model dropdown for comparisons, with provider icons and removable selections
- Per-phone project, provider/model and approval-mode selection, separate mobile conversations, and session-scoped operation approvals synchronized with the desktop
- Mobile chat layout with a black background, project pill, rounded composer, compact model/approval controls, accessible settings sheet and response copying
- Separate mobile project, provider/model and permission panels, plus task shortcuts that preserve the existing draft
- Project context menus anchored to the clicked project and constrained to the window, with keyboard navigation
- Development Center with exact file/hunk reviews, conflict-safe partial apply/reject, per-run undo and pre-change safety snapshots
- Model Arena with an immutable encrypted baseline, sequential disposable candidates, automatic tests, anonymous independent judging and transparent multi-metric scores
- Encrypted run artifacts, provider tool/command/approval timelines, export and replay
- Built-in/custom task recipes, project health checks, isolated conversation branches with comparison and merge, local text/PDF knowledge, session import and provider diagnostics

- Selectable expert agent profiles for planning, everyday questions, coding, and deep analysis
- Automatic prompt routing with a live specialist preview in the composer
- Shared, tested agent-profile registry used by both the renderer and Electron main process
- Provider-local and cross-provider Global Auto model routing
- Economy, Balanced, and Quality policies with automatic reasoning-effort selection
- Configurable Global Auto provider allowlist and default routing scope
- Public project documentation and community health files
- GitHub issue and pull request templates
- Windows CI syntax check
- Dependabot configuration
- CLI, packaging, and security hardening roadmaps
- Third-party license notices
- Windows NSIS installer packaging
- GitHub Releases publishing workflow
- Automatic update checks, downloads, and restart-to-install flow
- QR-paired local mobile access with revocable sessions and live prompt responses
- Configurable AI Office teams with named/avatar employees, manager task delegation, isolated parallel work, and final synthesis
- Multiple encrypted ChatGPT account profiles with per-Codex-employee assignment, OAuth refresh, and sign-out revocation
- Project snapshots with automatic pre-run capture, safe restore, retention, and sensitive-file exclusions
- Durable task queue with pause, retry, restart recovery, and sequential execution
- Git Center for repository status, staging, unstaging, initialization, log inspection, and commits
- Curated MCP marketplace with pinned packages and permission/risk review
- Security Center with workspace trust, encrypted secret vault, redacted hash-chained audit log, and export
- Webview permission/download blocking, plugin domain transitions, dangerous-command blocking, and agent output/time/concurrency limits
- Automated dependency auditing, CycloneDX SBOM artifacts, and weekly dependency updates
- Claude Code engine support with official WinGet installation, Anthropic login status, model selection, and streamed runs
- Multi-AI selection of multiple Codex, Claude Code, Copilot, or other provider models in isolated disposable workspaces

### Fixed

- Fixed mobile QR pairing returning "Geçersiz kaynak" in Chromium: same-origin form submissions now retain their Origin without allowing cross-origin referrers or relaxing source checks

- Recheck file contents after safety snapshots and before atomic file replacement so editor changes are not overwritten during apply/undo
- Preserve isolated run replay in a validated disposable workspace reconstructed from the recorded starting files
- Allow AI Office planning to start with the user's shell setting while retaining read-only provider permissions
- Synchronize retest results with Arena scores and invalidate stale winners and judge ratings
- Keep normal agent runs working beyond the review capture budget, with explicit metadata-only recording instead of blocking or misleading file diffs

### Removed

- Unimplemented `engines:install` renderer bridge

### Changed

- Replaced composer settings cards with a cascading Profile / Type / Effort menu, including hover and keyboard navigation
- Wrapped provider chips without a horizontal scrollbar
- Unified the dark workspace with the neutral settings palette and preserved the previous dark home appearance as the Gece theme

- Replaced the MIT license with the Taxperia Non-Commercial Attribution License
- Added visible Taxperia creator attribution to the application sidebar
- Renamed the public product from AgentHub Desktop to TaxCLI
- Replaced generic engine glyphs with recognizable provider brand logos

## [0.1.0] - 2026-08-09

Initial alpha of the Windows-first desktop workspace.
