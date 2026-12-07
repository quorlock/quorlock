# agent/: `pq`, terminal AI coding agent (Phase 5)

A command-line agent that reads, searches, edits and runs commands in your project folder, with the model of your choice.

- **Providers:** Anthropic (official `@anthropic-ai/sdk`), OpenAI, Google Gemini, OpenRouter, NVIDIA NIM, local Ollama, and any custom OpenAI-compatible server.
- **Every shell command asks for approval**, always, `/auto` included.
- **Every file change is shown as a diff** and asks first, unless `/auto on`.
- **Stays in the project folder:** paths outside it, symlinks that lead outside it, and `.git/` writes are refused.
- **Fallback chain:** if the active provider errors, is rate-limited or unreachable, the next one in `/fallback` answers.
- No telemetry. The only network calls go to the model provider you select.

> ⚠️ Beta. The model decides what to do; you decide what runs. Read each command before approving it.

## Install

### From source (works today)

```bash
cd agent
npm install
npm test                 # 27 tests: tools, diff, providers (mock servers), fallback, CLI, binary
node bin/pq.mjs          # run without building
npm link                 # optional: puts `pq` on your PATH
```

Node.js 22 or later.

### Standalone binary

```bash
npm run build            # dist/pq.cjs (one-file bundle) + dist/pq-<os>-<arch>[.exe] + .sha256
```

The binary is a Node.js [single executable application](https://nodejs.org/api/single-executable-applications.html) (`node --build-sea`, needs Node ≥ 25.5 to build, nothing to run it). It is about 96 MB because it contains the Node runtime. Build on each OS you ship for; there is no cross-compilation. On macOS the build script re-signs the binary ad hoc. Distributed binaries should be properly code-signed (Apple Developer ID, Windows Authenticode), or Gatekeeper and SmartScreen will warn.

### Installer scripts

`install.sh` (macOS/Linux) and `install.ps1` (Windows) download `pq-<os>-<arch>` and its `.sha256` from a release host, **refuse to install on a checksum mismatch**, and put `pq` in `~/.local/bin` or `%LOCALAPPDATA%\pq\bin` (the PowerShell one also adds that folder to the user PATH).

```bash
curl -fsSL https://<your-site>/install.sh | sh
```
```powershell
irm https://<your-site>/install.ps1 | iex
```

Before publishing them: upload the `dist/` binaries and `.sha256` files as release assets, and set `REPO` at the top of both scripts (or have users set `PQ_REPO` / `PQ_RELEASE_BASE`). Until then the scripts stop with a clear message. Other variables: `PQ_VERSION`, `PQ_INSTALL_DIR`, `PQ_BINARY` (install a local file), `PQ_NO_MODIFY_PATH=1` (Windows).

Tested: `install.ps1` on Windows 11 (valid download installed, tampered download refused, unconfigured host refused). `install.sh` passes `sh -n` but has **not been run on macOS or Linux yet**.

## Use

```bash
cd my-project
export ANTHROPIC_API_KEY=...     # or: ant auth login, or another provider below
pq
› add a test for the allowance reset at midnight UTC
● read contracts/test/PQVault.t.sol
● edit contracts/test/PQVault.t.sol
--- a/contracts/test/PQVault.t.sol
+++ b/contracts/test/PQVault.t.sol
@@ …
? Apply: Edit contracts/test/PQVault.t.sol (+18 −0)? [y/n/a]
```

Approvals: `y` yes, `n` (or Enter) no, `a` yes and turn on auto mode for files, anything else = no, and that text is passed to the model as the reason.
Ctrl+C interrupts the running request; Ctrl+C twice or Ctrl+D quits.

One-shot: `pq -p "explain what PQVault.execute checks"`. Without a terminal to ask, `-p` declines every edit and command.

Options: `--provider <name>`, `--model <name>`, `--cwd <dir>`, `--auto`, `-v`, `-h`. These apply to one run; slash commands are saved.

### Slash commands

| Command | |
|---|---|
| `/model` | show the current model and list the provider's models (`GET /models`) |
| `/model <name>` or `/model <provider>:<name>` | set the model (and switch provider) |
| `/providers` | every provider, its model, and whether it is ready |
| `/providers <name>` | switch provider |
| `/key <provider> [key]` | save an API key (asks with hidden input if omitted); `--clear` removes it |
| `/baseurl <provider> <url>` | base URL for `custom`, a remote Ollama, or a proxy |
| `/fallback <p[:model]> …` / `/fallback off` | providers to try in order when the active one fails |
| `/auto on\|off` | apply file edits without asking (shell commands still ask) |
| `/effort low\|medium\|high\|xhigh\|max` | Anthropic effort level (default `high`) |
| `/clear` | new conversation |
| `/help`, `/exit` | |

### Providers

| Provider | Key | Default model | Notes |
|---|---|---|---|
| `anthropic` | `ANTHROPIC_API_KEY` or `ant auth login` | `claude-opus-5-5` | official SDK; server-side refusal fallback on for models that support it |
| `openai` | `OPENAI_API_KEY` | `gpt-5` | |
| `gemini` | `GEMINI_API_KEY` / `GOOGLE_API_KEY` | `gemini-2.5-pro` | Gemini's OpenAI-compatible endpoint |
| `openrouter` | `OPENROUTER_API_KEY` | `openrouter/auto` | |
| `nvidia` | `NVIDIA_API_KEY` | `meta/llama-3.3-70b-instruct` | `integrate.api.nvidia.com` |
| `ollama` | none | `qwen2.5-coder:7b` | `OLLAMA_HOST`; pick a model that supports tool calling |
| `custom` | `PQ_CUSTOM_API_KEY` (optional) | none, set with `/model` | `PQ_CUSTOM_BASE_URL` or `/baseurl custom` (vLLM, LM Studio, llama.cpp server, LiteLLM, …) |

Default models other than Anthropic's are starting points: use `/model` to see what your account actually serves. The model must support tool (function) calling.

Config lives in `~/.pq/config.json` (`PQ_CONFIG_DIR` to move it), written with owner-only permissions. Keys saved with `/key` are stored **unencrypted**; environment variables take precedence and are the better choice on shared machines. A `PQ.md`, `AGENTS.md` or `CLAUDE.md` in the project root is added to the system prompt as project notes.

## How it works

| File | |
|---|---|
| `src/cli.mjs` | REPL, approvals, slash commands, flags |
| `src/agent.mjs` | the loop: request → run tool calls → send results → repeat (max 60 steps per request); fallback chain |
| `src/providers.mjs` | Anthropic adapter (SDK) and OpenAI-compatible adapter (`fetch`), one neutral history so the provider can change mid-conversation |
| `src/tools.mjs` | `list_files`, `read_file`, `search`, `write_file`, `edit_file`, `run_command` |
| `src/diff.mjs` | LCS line diff, unified format |
| `src/config.mjs` | provider registry, config file, key resolution |

Details worth knowing:
- **Anthropic:** assistant turns are sent back exactly as received (thinking blocks included), and all tool results of a turn go in one user message. `output_config.effort` is only sent to models that accept it. On `claude-opus-5-5`, `claude-opus-5`, `claude-sonnet-5-5`, `claude-fable-5-1` and `claude-fable-5-2`, requests carry `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`): if the model declines on safety grounds, the API reruns the request on a fallback model in the same call, and pq prints which model continued. A final refusal is reported, not retried.
- **Commands** run through the system shell (`cmd.exe` on Windows, `$SHELL`/`sh` elsewhere) in the project root, with a timeout (default 120 s, max 600 s) that kills the whole process tree; output is capped at 30,000 characters.
- **Requests** are not streamed: you see a spinner, then the reply. Long conversations are not compacted; use `/clear`.

## Limits (honest list)

- The approval prompt is the safety boundary. A command you approve runs with your user's full permissions; pq does not sandbox it.
- File edits in auto mode are applied without review. Use version control.
- The project-folder check covers pq's own file tools, not what an approved shell command does.
- Prompt injection: text in files the model reads can try to steer it. Read diffs and commands before approving, especially in unfamiliar repositories.
- Only tested against mock servers in CI-style tests, plus the real Windows binary; it has not been exercised against every provider's live API. Tool-calling quality varies a lot between models, especially small local ones.
- No streaming output, no image input, no context compaction, no MCP.
