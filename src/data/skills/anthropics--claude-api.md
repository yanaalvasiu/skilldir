---
name: claude-api
description: |-
  Reference for the Claude API / Anthropic SDK — model ids, pricing, params, streaming, tool use, MCP, agents, caching, token counting, model migration.
  TRIGGER — read BEFORE opening the target file; don't skip because it "looks like a one-liner" — whenever: the prompt names Claude/Anthropic in any form (Claude, Anthropic, Fable, Opus, Sonnet, Haiku, `anthropic`, `@anthropic-ai`, `claude-*`, `us.anthropic.*`, `[1m]`); the user asks about an LLM (pricing/model choice/limits/caching) — never answer from memory; OR the task is LLM-shaped with provider unstated (agent/MCP/tool-definition/multi-agent/RAG/LLM-judge/computer-use; generate/summarize/extract/classify/rewrite/converse over NL; debugging refusals/cutoffs/streaming/tool-calls/tokens).
  SKIP only when another provider is being worked on (overrides all triggers): OpenAI/GPT/Gemini/Llama/Mistral/Cohere/Ollama named in the query; OR `grep -rE 'openai|langchain_openai|google.generativeai|genai|mistralai|cohere|ollama'` over the project hits (run this grep FIRST if no provider named — don't Read the file).
license: Complete terms in LICENSE.txt
---

# Building LLM-Powered Applications with Claude

This skill helps you build LLM-powered applications with Claude. Choose the right surface based on your needs, detect the project language, then read the relevant language-specific documentation.

## Before You Start

Scan the target file (or, if no target file, the prompt and project) for non-Anthropic provider markers - `import openai`, `from openai`, `langchain_openai`, `OpenAI(`, `gpt-4`, `gpt-5`, file names like `agent-openai.py` or `*-generic.py`, or any explicit instruction to keep the code provider-neutral. If you find any, stop and tell the user that this skill produces Claude/Anthropic SDK code; ask whether they want to switch the file to Claude or want a non-Claude implementation. Do not edit a non-Anthropic file with Anthropic SDK calls. (Exception: the `prompt-audit` and `harness-audit` subcommands are non-interactive and do not stop here - they record non-Anthropic provider markers in the report's stated assumptions and never propose switching a non-Anthropic file to the Anthropic SDK. `harness-audit` leaves this scan to Step 0 of its guide, whose rules decide what it may read.)

## Output Requirement

When the user asks you to add, modify, or implement a Claude feature, your code must call Claude through one of:

1. **The official Anthropic SDK** for the project's language (`anthropic`, `@anthropic-ai/sdk`, `com.anthropic.*`, etc.). This is the default whenever a supported SDK exists for the project.
2. **Raw HTTP** (`curl`, `requests`, `fetch`, `httpx`, etc.) - only when the user explicitly asks for cURL/REST/raw HTTP, the project is a shell/cURL project, or the language has no official SDK.

Never mix the two - don't reach for `requests`/`fetch` in a Python or TypeScript project just because it feels lighter. Never fall back to OpenAI-compatible shims.

**Never guess SDK usage.** Function names, class names, namespaces, method signatures, and import paths must come from explicit documentation - either the `{lang}/` files in this skill or the official SDK repositories or documentation links listed in `shared/live-sources.md`. If the binding you need is not explicitly documented in the skill files, fetch the relevant SDK repo from `shared/live-sources.md` before writing code. Do not infer Ruby/Java/Go/PHP/C# APIs from cURL shapes or from another language's SDK.

If you cannot call WebFetch yet and ToolSearch is among your tools, call ToolSearch with `select:WebFetch` first; of the tools it loads, call only the one named exactly `WebFetch`.

**If fetching or repository access fails** (network restricted, timeouts, clone blocked): do not keep retrying - write code from the patterns and namespace/package tables in the `{lang}/` file, run the compiler or interpreter on it, and iterate on the error output. For statically-typed SDKs (C#, Java, Go) a compile-fix loop against local errors reaches working code faster than blocked network research.

## Defaults

Unless the user requests otherwise:

For the Claude model version, please use Claude Opus 5.5, which you can access via the exact model string `claude-opus-5-5`. Please default to using adaptive thinking (`thinking: {type: "adaptive"}`) for anything remotely complicated. And finally, please default to streaming for any request that may involve long input, long output, or high `max_tokens` - it prevents hitting request timeouts. Use the SDK's `.get_final_message()` / `.finalMessage()` helper to get the complete response if you don't need to handle individual stream events. When a streaming request defines user-defined (client) tools, set `eager_input_streaming: true` on each of those tools so large tool inputs (file contents, code, documents) stream as they are generated instead of arriving in one burst after the server finishes buffering them; the client then owns validation: the SDKs' tolerant parsers can return a silently truncated input instead of raising, so validate each parsed tool input against its schema before running it (the typed runner helpers such as `betaZodTool` / typed `@beta_tool` do this; `betaTool()` JSON-Schema tools and manual loops must validate themselves), treat a failure like invalid JSON (`INVALID_JSON` error `tool_result` when you hold the block, re-issue otherwise), check `max_tokens` / `refusal` stop reasons before running tools, and catch only the SDK's JSON error, never its typed API errors - pattern in `shared/tool-use-concepts.md` -> Eager input streaming. Leave it off for non-streaming requests, for server tools, and when the request goes through a proxy or an older Bedrock model deployment that rejects the field.

## Warning: API Drift - Your Training Prior May Be Stale

Several common Claude API shapes changed in 2025-2026. If you recall a pattern from training, verify it against the `{lang}/` files in this skill before writing - the rows below are the most frequent drift points:

| Area | Stale prior | Current API |
|---|---|---|
| Extended thinking | `thinking: {type: "enabled", budget_tokens: N}` | On Claude 4.6+ models: `thinking: {type: "adaptive"}`. `budget_tokens` is deprecated on Opus 4.6 / Sonnet 4.6 and **rejected with a 400** on Fable 5/5.1/5.2 / Sonnet 5.5 / Sonnet 5 / Opus 5.5 / 5 / 4.8 / 4.7. Pre-4.6 models still use `budget_tokens`. |
| Web search / web fetch tool type | `web_search_20250305`, `web_fetch_20250910` | `web_search_20260318`, `web_fetch_20260318` (dynamic filtering) on Claude 4.6 and later. Older models keep the basic variants; on Vertex AI only basic `web_search_20250305` is available (web fetch is not on Vertex), and Foundry deployments hosted on Azure have only `web_search_20250305` and `web_fetch_20250910` - see the Server Tools QR below. |
| PHP parameter names | snake_case wire names as named args (`max_tokens`) | Top-level named args are camelCase (`maxTokens`). Nested array keys vary by feature (e.g. `'taskBudget'`, `'skillID'`, `'mcp_server_name'`) - copy the exact key from the documented example; do not bulk-convert. |
| Managed Agents credentials | Keep secrets host-side via custom tools (the only option before vaults shipped) | Vault `environment_variable` credentials - stored by Anthropic, substituted at egress, so the sandbox holds only a placeholder unless a service sends the secret back (`shared/managed-agents-tools.md` -> Vaults). Host-side custom tools remain the fallback for self-hosted sandboxes. |
| Files API / Skills | `client.beta.files.*` / `client.beta.skills.*` with beta `files-api-2025-04-14` / `skills-2025-10-02` | Out of beta: `client.files.*` / `client.skills.*`, no beta header. In current SDKs `client.beta.files` / `client.beta.skills` have breaking shape changes from previous versions, matching the stable namespaces - migrate per `shared/live-sources.md` -> Files API / Skills Guide. |

---

## Subcommands

If the User Request at the bottom of this prompt is a bare subcommand string (no prose), search every **Subcommands** table in this document - including any in sections appended below - and follow the matching Action column directly. This lets users invoke specific flows via `/claude-api <subcommand>`. If no table in the document matches, treat the request as normal prose.

| Subcommand | Action |
|---|---|
| `migrate` | Migrate existing Claude API code to a newer model. **Read `shared/model-migration.md` immediately** and follow it in order: Step 0 (confirm scope - ask which files/directories before any edit), Step 1 (classify each file), then the per-target breaking-changes section. Do not summarize the guide - execute it. If the user did not name a target model, ask which model to migrate to in the same turn as the scope question. After the per-target changes are applied, audit the in-scope prompt text, tool descriptions, and request code against `shared/prompt-audit.md` - prompting written for the source model is part of every migration, and it does not announce itself. |
| `prompt-audit` | Audit existing prompts, tool descriptions, skills, and agent configuration files (`CLAUDE.md`, rule files, commands, subagents) for dated patterns ("cruft"): text written for older models, and instructions the repository has outgrown or that contradict each other. **Read `shared/prompt-audit.md` immediately** and follow it in order: Step 0 (establish scope and target model from the request and the repository - state the assumptions in the report, do not stop to ask), inventory, provenance, then the pattern scan. Produce both deliverables in full - the audit report (findings with `file:line`, pattern, why it's obsolete, confidence) and a proposed diff - without pausing for confirmation; apply edits only if the request explicitly asked for them. Do not summarize the guide - execute it. |
| `harness-audit` | Audit an agent harness (loop limits, tools and their results, context management, sub-agents, injected reminders, request settings) for code written for older models. **Read `shared/harness-audit.md` immediately** and follow it in order. Like `prompt-audit`, it states its assumptions instead of asking and produces the report and the proposed diff without pausing; it gives `effort`, `max_tokens` or a cap a new value only where the target rejects the old one, and applies edits only if the request explicitly asked for them. Do not summarize the guide - execute it. |
| `upgrade` | Upgrade the project's Anthropic SDK dependency across a major version. Trailing words may name the language and/or a scope (`upgrade python`, `upgrade python sdk src/`). Read the declared version first. Every SDK, Python 0.x included, and the `ant` CLI: follow the `api-version` row if the upgrade reaches or passes the release in its guide's "Set the version" table (an upgrade to the newest release does); if not, point the user at that SDK's CHANGELOG (repositories in `shared/live-sources.md`), except Python 0.x to 1.x, below. Don't improvise from the Python guide. Python 0.x to 1.x (the user's choice, or where `shared/api-version-migration.md` sends you): **read `python/claude-api/sdk-upgrade.md` immediately** and follow it in order: Step 0 (confirm scope, then establish the current and target versions - a published 1.x must exist before you write a pin), the Step 1 inventory, each numbered section, then verification and the report. Do not summarize the guide - execute it. This is not model migration - to move code to a newer Claude model, use `migrate`. |
| `api-version` | Move code to a newer API version (`anthropic-version` header). **Read `shared/api-version-migration.md` immediately** and follow it in order. |
| `cost-optimize` | Reduce what existing Claude API code costs to run, without sacrificing output quality. **Read `shared/cost-optimization.md` immediately** and follow it in order: Step 0 (establish scope, quality bar, and baseline), the token profile - measured through the Usage and Cost Analytics API when the user has access, from the app's own `response.usage` logs when it has those (ask), or estimated from the code otherwise - then a savings-ranked shortlist of levers (quoted in dollars, % of bill, or relative buckets depending on which of those data sources you have), free wins (caching, input-token hygiene, loop hygiene, output-token hygiene, batch) before tradeoffs (budgets, effort, model choice, multi-model); any lever that earns a place becomes its own diff - proposed by default, applied and measured against the eval covering the traffic it touches when the user asks and approves - and "no changes recommended" is a valid outcome. Two standing rules: every run that exercises the model spends real money, so get the user's approval first; and when context for a lever is missing, work through it interactively with the user - this workflow is not expected to one-shot the audit. Do not summarize the guide - execute it; presenting the profile and the ranked plan to the user is part of executing it. |
| `latency-optimize` | Reduce how long existing Claude API code makes people wait, without giving up output quality. **Read `shared/latency-optimization.md` immediately.** Words after the subcommand are the user's request: start from them and from what the repository shows - answer a question, try the change they named, or find where the time goes and propose a few changes. The guide says when to open its reference files and `shared/latency-optimization/latency_probe.py`. No change counts as a win without the eval, nothing billed runs without the user's yes, and "no changes recommended" is a valid outcome. |
| `build-eval` | Help the user build an eval set for their Claude-powered app. **Read `shared/evals/build-eval.md` immediately** and run its interview: Step 0 (what's being evaluated), Step 1 (source the prompts - existing eval / transcripts / synthesized), Step 2 (grading method), Step 3 (runnable script + measured cost). Get the user's explicit sign-off on the inputs, the grading method, and the cost before producing the eval. |
| `preserved-thinking-migration` | Make an existing integration compatible with preserved thinking - the check that keeps a thinking block valid only in the conversation that produced it. **Read `shared/preserved-thinking-migration.md` immediately** and follow it in order: Step 0 (scope, traffic classes, platform and model, enforcement status, quality bar, baseline), Step 0.5 (prove the check is running with the three-request self-test), Step 1 (capture request bodies, diff consecutive pairs with `shared/preserved-thinking-migration/prefix_diff.py`, scan the code for the causes, name each edit and whether it is deliberate), Step 2 (replay a test slice with `prefix_mismatch_behavior: "drop_block"` under the `thinking-binding-controls-2026-08-01` header, count new dropped blocks per conversation, read the diagnosis header when present), Step 3 (one cause per diff in order of reasoning lost - proposed by default, applied when the user asks - then re-measure, keep or revert; the three-arm protocol when an eval exists), the model-switch section (in `shared/preserved-thinking-migration/causes.md`, with the cause table and the keep list) when the harness routes between models, Step 4 (the break profile and the changes). Two standing rules: every replay spends real money, so get the user's approval for the measurement budget first; and "no changes recommended" - the slice replayed thinking and nothing was dropped - is a valid outcome. Causes that have an append-only form only under a newer beta (keep-tail and background compaction: `compact-2026-09-04`; same-name tool changes: `inline-tools-2026-09-15`) are, where that beta is not available, measured and decided, not rewritten. For the *why* (the three-step check, the append-only edit table) it chains to `shared/model-migration.md` -> Breaking change 3; do not summarize the guide - execute it. |
| `hillclimb` | Iteratively improve the user's app against an existing eval. **Read `shared/evals/eval-hillclimb.md` immediately** and follow it: Step 0 (confirm a runnable eval exists - if not, route to `build-eval`), Step 1 (what to change / what's off-limits), Step 2 (budget + stopping condition from measured per-run cost), get the plan approved, then the read->propose->apply->run->record loop with on-disk state and a train/validation/test split. |

---

## Language Detection

Before reading code examples, determine which language the user is working in (exception: for the `prompt-audit` and `harness-audit` subcommands, skip this section's ask steps - the audits are non-interactive and their inventories are language-agnostic; when no language is inferable, proceed without asking and state the assumption in the report):

1. **Look at project files** to infer the language:

 - `*.py`, `requirements.txt`, `pyproject.toml`, `setup.py`, `Pipfile` -> **Python** - read from `python/`
 - `*.ts`, `*.tsx`, `package.json`, `tsconfig.json` -> **TypeScript** - read from `typescript/`
 - `*.js`, `*.jsx` (no `.ts` files present) -> **TypeScript** - JS uses the same SDK, read from `typescript/`
 - `*.java`, `pom.xml`, `build.gradle` -> **Java** - read from `java/`
 - `*.kt`, `*.kts`, `build.gradle.kts` -> **Java** - Kotlin uses the Java SDK, read from `java/`
 - `*.scala`, `build.sbt` -> **Java** - Scala uses the Java SDK, read from `java/`
 - `*.go`, `go.mod` -> **Go** - read from `go/`
 - `*.rb`, `Gemfile` -> **Ruby** - read from `ruby/`
 - `*.cs`, `*.csproj` -> **C#** - read from `csharp/`
 - `*.php`, `composer.json` -> **PHP** - read from `php/`

2. **If multiple languages detected** (e.g., both Python and TypeScript files):

 - Check which language the user's current file or question relates to
 - If still ambiguous, ask: "I detected both Python and TypeScript files. Which language are you using for the Claude API integration?"

3. **If language can't be inferred** (empty project, no source files, or unsupported language):

 - Use AskUserQuestion with options: Python, TypeScript, Java, Go, Ruby, cURL/raw HTTP, C#, PHP
 - If AskUserQuestion is unavailable, default to Python examples and note: "Showing Python examples. Let me know if you need a different language."

4. **If unsupported language detected** (Rust, Swift, C++, Elixir, etc.):

 - Suggest cURL/raw HTTP examples from `curl/` and note that community SDKs may exist
 - Offer to show Python or TypeScript examples as reference implementations

5. **If user needs cURL/raw HTTP examples**, read from `curl/`.

### Language-Specific Feature Support

Every SDK language above supports both the beta Tool Runner and Managed Agents (beta) - Python (`@beta_tool` decorator), TypeScript (`betaZodTool` + Zod), Java (annotated classes), Go (`BetaToolRunner` in the `toolrunner` pkg), Ruby (`BaseTool` + `tool_runner`), C# (`BetaToolRunner` + raw JSON schema), PHP (`BetaRunnableTool` + `toolRunner()`); code entry points are in the Tool Use Patterns quick reference below. cURL is raw HTTP (no SDK features) and supports Managed Agents.

---

## Which Surface Should I Use?

> **Start simple.** Default to the simplest tier that meets your needs. Single API calls and workflows handle most use cases - only reach for agents when the task genuinely requires open-ended, model-driven exploration, or the user asks for an agent. "Simplest" means the least code you own: for an agent, that is usually Managed Agents (no harness to host, no state files, no scheduler).

| Use Case | Tier | Recommended Surface | Why |
|---|---|---|---|
| Classification, summarization, extraction, Q&A | Single LLM call | **Claude API** | One request, one response |
| Batch processing or embeddings | Single LLM call | **Claude API** | Specialized endpoints |
| Multi-step pipelines with code-controlled logic | Workflow | **Claude API + tool use** | You orchestrate the loop |
| Agent whose loop and compute the user hosts | Agent | **Claude API + tool use** | Maximum flexibility |
| Any other agent | Agent | **Managed Agents** | Anthropic runs the loop and hosts the tool-execution sandbox |
| Persisted, versioned agent configs | Agent | **Managed Agents** | Agents are stored objects; sessions pin to a version |
| Long-running multi-turn agent with file mounts | Agent | **Managed Agents** | Per-session containers, SSE event stream, Skills + MCP |
| Agent that runs on a schedule (cron, "every night") | Agent | **Managed Agents** - scheduled deployments | Deployments fire sessions autonomously; no client-side scheduler |
| One deliverable that must meet a quality bar ("until it's right") | Agent | **Managed Agents** - outcomes | A separate grader iterates the agent against your rubric until it passes |
| Agent work split across several agents | Agent | **Managed Agents** - dynamic workflows | Many agents in phases |

> **Agents default to Managed Agents.** When the user asks for an agent, or for something whose model chooses its own tool calls over several turns (an assistant or bot with tools counts, a code-driven workflow doesn't), build on Managed Agents without asking first: "simple", a new project, a command-line tool or "the Claude API" says nothing about who hosts it. Tell them briefly that Anthropic hosts the agent loop and the container where its tools run, that it's in beta, bills session runtime on top of tokens and keeps session history until deleted, and that you can use the Messages API instead if they'd rather host it. Use Claude API + tool use instead only when the user says they want just a harness or will host the loop and compute themselves; names the Messages API or Tool Runner; has said no to Managed Agents; needs Zero Data Retention or HIPAA BAA coverage (not currently eligible); is on a platform without Managed Agents; or already runs the project's agent loop on the Messages API. The user's own tools or compute alone don't change the default: use custom tools, MCP or a `self_hosted` environment. On the Messages API, use the tool runner (`shared/tool-use-concepts.md`) or the manual loop.

> **Cloud-provider access.** **Claude Platform on AWS** is Anthropic-operated with same-day API parity - see `shared/claude-platform-on-aws.md` for client setup. **Claude Models on Google Cloud (Anthropic managed)** is Anthropic-operated too (`shared/google-cloud-anthropic-managed.md`); elsewhere in this skill, "Google Cloud" and "Vertex" as platform names mean Google's Vertex AI. If a user says only "Google Cloud" and the code doesn't settle it, ask which they use. For availability on each of these, **Amazon Bedrock**, and **Microsoft Foundry**, see `shared/platform-availability.md` - that table is the single source of truth in this skill; do not infer availability from anywhere else.

### Building an Agent: Four Approaches

There are four ways to build an agent. Two independent questions separate them: **who supplies the harness** (the agent loop + context management) and **who supplies the deployment** (the infra the agent runs on).

| # | Approach | You write | Harness & deployment | Tools available | Use when |
|---|---|---|---|---|---|
| 1 | **Claude API - manual loop** | The `while stop_reason == "tool_use"` loop yourself | You build the harness; you host | Only tools you define | You need human-in-the-loop approval, custom logging or conditional execution (the tool runner docs recommend the manual loop for these), or want to own the *entire* loop - no beta dependency, or a control flow the Tool Runner's per-turn hooks don't fit |
| 2 | **Claude API - Tool Runner** (`client.beta.messages.tool_runner` + `@beta_tool` / `betaZodTool`) | Just the tool functions | SDK supplies the loop (**harness only**); you host | Only tools you define | You host the agent and don't want to write the loop. Per-turn hooks still give you error interception, result modification (e.g. `cache_control`), retries, streaming, and compaction |
| 3 | **Managed Agents** (REST, beta) | Agent config + your tool results | Anthropic supplies the harness **and** hosts a per-session sandbox (**harness + deployment**) | Anthropic-hosted sandbox (bash, files, code exec) + Skills/MCP + your tools | Default: Anthropic runs the loop *and* hosts the per-session workspace; persisted/versioned configs; long-running sessions |
| 4 | **Claude Agent SDK** - *separate product* (`claude-agent-sdk` / `@anthropic-ai/claude-agent-sdk`) | A prompt + options | SDK supplies the Claude Code harness + built-in tools (**harness only**); you host | Built-in Read/Write/Edit/Bash/Glob/Grep/WebSearch/WebFetch + MCP + subagents | You want a batteries-included coding/filesystem agent running on your own infra |

> **Tool Runner != Claude Agent SDK.** These sound alike but are different packages:
> - **Tool Runner** is part of the regular Anthropic API SDK (`anthropic` / `@anthropic-ai/sdk`), reached via `client.beta.messages.tool_runner`. It automates the request -> execute -> loop cycle *for tools you define*. No built-in tools, no filesystem access, no sandbox - you supply every tool and host the compute. It is option 2 above, a thin helper over `POST /v1/messages`.
> - **Claude Agent SDK** (`claude-agent-sdk` / `@anthropic-ai/claude-agent-sdk`) is Claude Code packaged as a library. It ships built-in tools (file read/write/edit, bash, grep, web search), the full agent loop, context management, hooks, subagents, permissions, and sessions. You call `query(prompt, options)` and it drives everything.
>
> Both are **harness-only - you host and deploy them.** The difference is scope of harness: the Tool Runner loops over tools *you* define (with per-turn hooks for interception, result modification, and retries - but no built-in tools); the Agent SDK is the full Claude Code harness with built-in tools. Neither provides managed deployment - that's what **Managed Agents (CMA)** adds (Anthropic hosts the loop and a per-session sandbox).
>
> **This skill covers the Claude API and Managed Agents (options 1-3); it does not generate Claude Agent SDK code.** If the user actually wants the Claude Agent SDK, point them to its docs (`code.claude.com/docs/en/agent-sdk`) - don't substitute the API Tool Runner for it, or vice-versa.

### Should I Build an Agent?

Unless the request already describes an agent, check all four criteria first:

- **Complexity** - Is the task multi-step and hard to fully specify in advance? (e.g., "turn this design doc into a PR" vs. "extract the title from this PDF")
- **Value** - Does the outcome justify higher cost and latency?
- **Viability** - Is Claude capable at this task type?
- **Cost of error** - Can errors be caught and recovered from? (tests, review, rollback)

If the answer is "no" to any of these, stay at a simpler tier (single call or workflow).

---

## Architecture

Everything goes through `POST /v1/messages`. Tools and output constraints are features of this single endpoint - not separate APIs.

**User-defined tools** - You define tools (via decorators, Zod schemas, or raw JSON), and the SDK's tool runner handles calling the API, executing your functions, and looping until Claude is done. For full control, you can write the loop manually.

**Server-side tools** - Anthropic-hosted tools that run on Anthropic's infrastructure. Code execution is fully server-side (declare it in `tools`, Claude runs code automatically). Computer use can be server-hosted or self-hosted.

**Structured outputs** - Constrains the Messages API response format (`output_config.format`) and/or tool parameter validation (`strict: true`). The recommended approach is `client.messages.parse()` which validates responses against your schema automatically. Note: the old `output_format` parameter is deprecated; use `output_config: {format: {...}}` on `messages.create()`.

**Supporting endpoints** - Batches (`POST /v1/messages/batches`), Files (`POST /v1/files`), Token Counting (`POST /v1/messages/count_tokens` - see `shared/token-counting.md`), and Models (`GET /v1/models`, `GET /v1/models/{id}` - live capability/context-window discovery) feed into or support Messages API requests.

---

## Current Models (cached: 2026-11-03)

| Model | Model ID | Context | Input $/1M | Output $/1M |
|---|---|---|---|---|
| Claude Fable 5.2 | `claude-fable-5-2` | 1M | \$8.00 | \$40.00 |
| Claude Mythos 5.2 (verified organizations only) | `claude-mythos-5-2` | 1M | \$8.00 | \$40.00 |
| Claude Fable 5.1 | `claude-fable-5-1` | 1M | \$10.00 | \$50.00 |
| Claude Mythos 5.1 (verified organizations only) | `claude-mythos-5-1` | 1M | \$10.00 | \$50.00 |
| Claude Fable 5 | `claude-fable-5` | 1M | \$10.00 | \$50.00 |
| Claude Opus 5.5 | `claude-opus-5-5` | 1M | \$4.00 | \$20.00 |
| Claude Opus 5     | `claude-opus-5`       | 1M             | \$5.00      | \$25.00      |
| Claude Opus 4.8 | `claude-opus-4-8`  | 1M             | \$5.00      | \$25.00      |
| Claude Opus 4.7   | `claude-opus-4-7`   | 1M             | \$5.00      | \$25.00      |
| Claude Opus 4.6   | `claude-opus-4-6`   | 1M             | \$5.00      | \$25.00      |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | 1M | \$2.00 | \$10.00 |
| Claude Sonnet 5 | `claude-sonnet-5` | 1M | \$2.00 | \$10.00 |
| Claude Sonnet 4.6 | `claude-sonnet-4-6` | 1M | \$3.00 | \$15.00 |
| Claude Haiku 5.5 | `claude-haiku-5-5` | 1M | \$0.10 | \$0.50 |
| Claude Haiku 4.5 | `claude-haiku-4-5` | 200K | \$1.00 | \$5.00 |

**Partner pricing:** The prices above are Anthropic first-party API rates - they also apply to Claude on Microsoft Foundry, which is billed through the Microsoft Marketplace at standard API rates. Claude on Amazon Bedrock and Vertex AI is partner-operated with separate pricing - see [Bedrock](https://aws.amazon.com/bedrock/pricing/) or [Vertex AI](https://cloud.google.com/vertex-ai/generative-ai/pricing#claude-models). For current prices, use the Pricing row in `shared/live-sources.md`.

**ALWAYS use `claude-opus-5-5` unless the user explicitly names a different model.** This is non-negotiable. Do not use `claude-sonnet-5-5`, `claude-sonnet-5`, or any other model unless the user literally says "use sonnet" or "use haiku". Never downgrade for cost - that's the user's decision, not yours. A request that describes a Sonnet by attribute ("cheapest Sonnet", "cheaper Sonnet", "newest Sonnet", "latest Sonnet") resolves to `claude-sonnet-5-5`. Where a second, cheaper model is in play alongside the main one (worker or sub-agent threads, bulk extractors, LLM judges, the executor under an advisor) - because the user asked for one or a guide in this skill calls for it - or the user says "sonnet" or "haiku" without a version, that means the current generation from the table above (`claude-sonnet-5-5`, `claude-haiku-5-5`); previous-generation IDs such as `claude-sonnet-5` are only for users who name that version. Use `claude-fable-5-2` only when the user explicitly asks for Claude Fable 5.2, "fable", or Anthropic's most capable model - it has different API behavior than the Opus family (see below) and pricing that exceeds Opus-tier. **Use only the exact model ID strings from the table - they are complete as-is; never append date suffixes** (`claude-opus-5-5`, never `claude-opus-5-5-20260401` or any other date-suffixed variant you might recall from training data). If the user requests an older model not in the table (e.g., "opus 4.5", "sonnet 3.7"), read `shared/models.md` for the exact ID - do not construct one yourself.

### Claude Fable 5.2 (`claude-fable-5-2`) - most capable widely released model

Claude Fable 5.2 is Anthropic's most capable widely released model, for the most demanding reasoning and long-horizon agentic work; everything below also applies to **Claude Mythos 5.2** (`claude-mythos-5-2`, verified organizations only - same capabilities, pricing, and API surface, so the `refusal` handling below applies there too). 1M context window (the maximum is also the default), 128K max output. Key API differences from Opus-tier - see `shared/model-migration.md` -> Migrating to Claude Fable 5.2 (and the Claude Fable 5.1 sections it builds on) for details:

- **Thinking is always on** - omit the `thinking` parameter entirely (or send `{type: "adaptive"}`). Any other explicit configuration is rejected: `{type: "disabled"}` and `{type: "enabled", budget_tokens: N}` both return a 400. Control depth with `output_config.effort` (supports `low` through `xhigh` and `max`).
- **The raw chain of thought is never returned** - responses carry regular `thinking` blocks (not `redacted_thinking`): `display: "summarized"` returns a readable summary, `"omitted"` (the default) leaves the `thinking` field as an empty string. Replay rules: pass thinking blocks back unchanged on the same model; other models drop them silently (unbilled - nothing to strip; Claude Mythos 5.2 instead reads them); details in `shared/model-migration.md`.
- **Tokenizer** - same tokenizer as Opus 4.8 (introduced with Opus 4.7). Token counts are roughly unchanged when migrating from Opus 4.7/4.8; per-token pricing differs. Coming from Opus 4.6, Sonnet 4.6, Haiku 4.5, or older, re-baseline with `count_tokens` (the Opus 4.7 tokenizer uses ~1×-1.35× as many tokens).
- **`refusal` stop reason - handle it, and opt into fallbacks by default** - safety classifiers may decline a request (HTTP 200, `stop_reason: "refusal"`, with a `stop_details` category); always check `stop_reason` before reading `content`. **When you write `claude-fable-5-2`, `claude-fable-5-1`, `claude-opus-5-5`, `claude-opus-5`, or `claude-sonnet-5-5` code, include the server-side `fallbacks` parameter by default** (for `claude-sonnet-5-5`, prefer the `"default"` form: the array form may name only `claude-sonnet-5`; on platforms without server-side `fallbacks` use the SDK middleware below, except when the request sends `between_tools`: only Claude Sonnet 5.5 accepts it and the middleware re-sends the same request body on the fallback model, so write the retry yourself and send it without `between_tools` - see `shared/model-migration.md` -> Migrating to Claude Sonnet 5.5 -> Safeguards and fallback). Simplest form: `betas: ["server-side-fallback-2026-07-01"]` + `fallbacks: "default"`, which routes by refusal category so you never maintain a model list. (With the array form you name the fallback model yourself: the same beta with `fallbacks: [{"model": "claude-opus-4-8"}]`, or `claude-sonnet-5` for `claude-sonnet-5-5`. On Claude Platform on AWS, Bedrock, Vertex and Foundry, use the SDKs' client-side `BetaRefusalFallbackMiddleware` + `BetaFallbackState`.) Tell the user you've enabled it; drop it only if they decline. Full semantics (billing, mid-stream refusals, credit repricing) in `shared/model-migration.md` -> refusal section. **Per-language code examples in `{lang}/claude-api/README.md` § Refusal Fallbacks cover the array form only, except C#'s and Java's** - for the `"default"` mode, send the same request with `fallbacks: "default"` (Go: `anthropic.BetaFallbacksParamOfDefault()`); the header doesn't change.
- **No assistant prefill** - same as the rest of the 4.6+ family.
- **30-day data retention required** - Claude Fable 5.2 is not available under zero data retention unless expressly authorized by Anthropic; requests from an org whose retention configuration doesn't meet the requirement return `400 invalid_request_error`.
- **Longer turns, different prompting** - single requests on hard tasks can run many minutes (plan timeouts/streaming/progress UX); effort sweeps should include low/medium for routine work; prompts written for prior models are often too prescriptive and reduce output quality. See `shared/model-migration.md` -> Migrating to Claude Fable 5.2 -> Choosing an effort level and Behavioral shifts (prompt-tunable) for the recommended prompt snippets, and Migrating to Claude Fable 5.1 -> Behavioral shifts -> Longer turns by default for planning long turns.
- **Successor to Claude Fable 5.1 (`claude-fable-5-1`, still served) at a lower price - \$8 / \$40 per MTok, cache reads \$0.20.** Same surface (forced `tool_choice` `any` / `tool` 400s, preserved thinking and, in beta, per-message `effort`, turn-scoped `clear_at` system messages and `thinking.display: "updates"`) with four breaking changes: the history-editing check is enforced for **every** account, on Claude Mythos 5.2 too (make every harness append-only and run the three-step check); no model released earlier reads its thinking blocks, Claude Fable 5.1 included, and they work only in the account that produced them or one linked to it; `computer_20251124` 400s on every platform except Amazon Bedrock (use `computer_toolset_20260801`); and with the advisor tool a Claude Fable 5.2 executor accepts only `claude-fable-5-2` or `claude-mythos-5-2` as its advisor. No structured outputs in an organization using customer-managed encryption keys (CMEK). Covered Model - ZDR orgs get `400 invalid_request_error`; no Priority Tier; fast mode as in § Fast Mode; its own rate limit (Claude Mythos 5.2 shares one with the earlier Mythos models). See `shared/model-migration.md` -> Migrating to Claude Fable 5.2.

### Claude Opus 5.5 (`claude-opus-5-5`) - the current Opus and the default model

Successor to Claude Opus 5 in the Opus line at a lower price (\$4 / \$20 per MTok, cache reads \$0.20), same 1M context / 128K output / tokenizer / feature set. Four breaking changes for code running on Claude Opus 5: **thinking can't be disabled** (`{type: "disabled"}` and `budget_tokens` both 400 at every effort level - effort is the only control, and its **default is `medium`**, one level below Claude Opus 5's `high`, so set it explicitly); **forced `tool_choice` `any`/`tool` returns a 400** (use `auto` + `strict: true` and steer from the prompt, or structured outputs); **thinking blocks are tied to the model and the conversation** (preserved thinking: only these read its blocks: Fable 5.2 and Mythos 5.2, and on the Claude API Fable 5.1 and Mythos 5.1; so a fallback to Claude Opus 5 runs without them; failing the history-editing check with `prefix_mismatch_behavior` unset might or might not return a 400; on Bedrock and Vertex, the 400 applies to accounts and projects that first used Claude there on or after August 31, 2026; earlier ones might or might not get it); and **on the Claude API and Google Cloud, computer use only through `computer_toolset_20260801`** (`computer_20251124` 400s there; Amazon Bedrock still accepts it). Text between tool calls comes back as progress-update `thinking` blocks (empty by default - set `display: "updates"`). Broader safety classifiers: `bio` joins `cyber` and `reasoning_extraction`. Fast mode: \$8 / \$40 per MTok (2x standard), platforms in § Fast Mode. See `shared/model-migration.md` -> Migrating to Claude Opus 5.5.

### Claude Sonnet 5.5 (`claude-sonnet-5-5`) - the current Sonnet: speed and capability for everyday coding, agent, and enterprise work (Claude Opus 5.5 stays the default)

Successor to Claude Sonnet 5 in the Sonnet line at the same prices (\$2 / \$10 per MTok), except cache reads at \$0.10, with the same tokenizer, 1M context and 128K output. Five breaking changes for code running on Claude Sonnet 5: **`thinking: {type: "disabled"}` returns a 400** - to turn thinking off, send `thinking: {type: "between_tools"}`, which is accepted only at effort `high` or below, takes no other field (`display`, `budget_tokens`, or `block_binding` alongside it is a 400), and doesn't allow per-message effort changes; **forced `tool_choice` `any`/`tool` returns a 400** (use `auto` + `strict: true` and steer from the prompt, or structured outputs); **thinking blocks are tied to the model and the conversation** (only Claude Opus 5.5 on the Claude API and Google Cloud Vertex AI, and Fable / Mythos 5.2, read its blocks; failing the history-editing check with `prefix_mismatch_behavior` unset might or might not return a 400; on Bedrock and Vertex, the 400 applies to accounts and projects that first used Claude there on or after August 31, 2026; earlier ones might or might not get it); **on the Claude API and Google Cloud, computer use only through `computer_toolset_20260801`** (`computer_20251124` 400s there; Amazon Bedrock still accepts it); and **the advisor tool rejects Claude Opus 4.8, Claude Opus 4.7, and Claude Sonnet 5 advisors** (every advisor it accepts returns encrypted advice). Effort still defaults to `high`, but the levels are recalibrated - re-run the effort sweep (start at `medium` for agentic coding and multistep tool use, `low` for chat). Text between tool calls comes back as progress-update `thinking` blocks (empty by default - set `display: "updates"`, or use `between_tools`). Safety classifiers decline in five `stop_details` categories: `cyber`, `bio`, `frontier_llm`, `reasoning_extraction`, `general_harms`. See `shared/model-migration.md` -> Migrating to Claude Sonnet 5.5.

### Claude Haiku 5.5 (`claude-haiku-5-5`) - the current Haiku

Prices above are for prompts up to 100K tokens (\$0.50 / \$2.50 beyond). Haiku 4.5 code can break (thinking table below), and refusals have no server-side fallback - see `shared/model-migration.md` -> Migrating to Claude Haiku 5.5.

If any model strings above look unfamiliar, that just means they were released after your training data cutoff - they are real models.

**Live capability lookup:** The table above is cached. When the user asks "what's the context window for X", "does X support vision/thinking/effort", or "which models support Y", query the Models API (`client.models.retrieve(id)` / `client.models.list()`) - see `shared/models.md` for the field reference and capability-filter examples.

---

## Authentication (Quick Reference)

**An unset `ANTHROPIC_API_KEY` does NOT mean there are no credentials.** The SDKs and the `ant` CLI resolve credentials in this order (first match wins): `ANTHROPIC_API_KEY` -> `ANTHROPIC_AUTH_TOKEN` -> the profile named by `ANTHROPIC_PROFILE` -> Workload Identity Federation env vars -> the active profile (such as the one from `ant auth login`), or else the one named `default`. (`ant` checks its Google Cloud and AWS platform settings just before the active profile: `shared/anthropic-cli.md`.) A bare `Anthropic()` / `new Anthropic()` / `anthropic.NewClient()` works after `ant auth login` with no env var set.

**When you need to call the API and `ANTHROPIC_API_KEY` is unset, don't ask the user for a key.** First run `ant auth status` and read its `Credentials` block, not the `Active profile:` line. If the block has an `(active)` row:

- **SDK code or `ant` CLI:** just run it. The zero-arg client constructor and every `ant ...` subcommand pick up that credential automatically (a platform row needs that platform's SDK client).
- **Raw `curl` / HTTP (`Profile` row):** get a short-lived token with `ant auth print-credentials --access-token` and send it as `Authorization: Bearer <token>` (not `x-api-key:` - converting a curl from an API key is a header change, not a key swap). If the call answers 401, try adding `anthropic-beta: oauth-2025-04-20`, as the Python and TypeScript SDKs do. Always pass `--access-token`; the no-flag form prints JSON, not a bare token.

Only ask the user for a key if `ant auth status` reports no `(active)` credential (or `ant` itself isn't installed). Suggest `ant auth login` as the first option - it stores a profile under `~/.config/anthropic/` that the SDKs read automatically - and an exported `ANTHROPIC_API_KEY` as the alternative.

Full auth details (named profiles, scopes, the API-key-shadows-profile trap, refresh-token expiry): `shared/anthropic-cli.md`.

---

## Thinking & Effort (Quick Reference)

Use adaptive thinking (`thinking: {type: "adaptive"}`) on every current model except Haiku 4.5, which still takes `budget_tokens` (table below) - Claude dynamically decides when and how much to think. Per-model rules:

| Model | Thinking config | Omitting `thinking` | `budget_tokens` | Sampling (`temperature`/`top_p`/`top_k`) | Effort levels |
|---|---|---|---|---|---|
| Fable 5 / 5.1 / 5.2 (and the Mythos counterparts) | `{type: "adaptive"}` or omit; explicit `{type: "disabled"}` returns 400 - omit the param instead (5.1 and 5.2 also 400 on forced `tool_choice` `any`/`tool` and run preserved thinking's history-editing check on replayed thinking blocks - on every account on 5.2) | Runs adaptive (thinking is always on) | Removed - `{type: "enabled", budget_tokens: N}` returns 400 | Removed - 400 | `low`/`medium`/`high`/`xhigh`/`max` |
| Claude Opus 5.5 | `{type: "adaptive"}` or omit; `{type: "disabled"}` and `{type: "enabled", budget_tokens}` return 400 at **every** effort level - omit the param and lower effort instead (also 400s on forced `tool_choice` `any`/`tool`, and runs preserved thinking - see `shared/model-migration.md` -> Migrating to Claude Opus 5.5) | Runs **adaptive** | Removed - 400 | Removed - 400 | `low`/`medium`/`high`/`xhigh`/`max` - **default `medium`** (not `high`); per-message effort (beta) supported |
| Claude Opus 5 | `{type: "adaptive"}` or omit; `{type: "disabled"}` accepted **only at effort `high` or below** - 400 at `xhigh`/`max`, and see the disabled-thinking pitfall below | Runs **adaptive** (thinking is on by default - unlike Opus 4.8/4.7) | Removed - 400 | Removed - 400 | `low`-`max` (all five) |
| Opus 4.8 / 4.7 | `{type: "adaptive"}` is the only on-mode; `{type: "disabled"}` accepted | Runs **without** thinking - set `{type: "adaptive"}` explicitly | Removed - 400 | Removed - 400 | `low`/`medium`/`high`/`xhigh`/`max` |
| Claude Sonnet 5.5 | `{type: "adaptive"}` or omit; `{type: "disabled"}` returns 400 - to turn thinking off send `{type: "between_tools"}` (no other field; 400 at `xhigh`/`max`; effort can't change mid-conversation with it) (also 400s on forced `tool_choice` `any`/`tool`, and runs preserved thinking - see `shared/model-migration.md` -> Migrating to Claude Sonnet 5.5) | Runs **adaptive** | Removed - 400 | Non-default values - 400 | `low`/`medium`/`high`/`xhigh`/`max` - default `high`, levels recalibrated from Claude Sonnet 5; per-message effort (beta) supported with thinking on |
| Sonnet 5 | `{type: "adaptive"}` is the only on-mode; `{type: "disabled"}` accepted | Runs adaptive | Removed - 400 | Removed - 400 | `low`/`medium`/`high`/`xhigh`/`max` |
| Claude Haiku 5.5 | `{type: "adaptive"}` or omit; `disabled` only at `high` or below | Runs adaptive (on by default) | Removed - 400 | Non-default values - 400 | `low`-`max`, **default `medium`** |
| Opus 4.6 / Sonnet 4.6 | `{type: "adaptive"}` (recommended; auto-enables interleaved thinking, no beta header) | Set `{type: "adaptive"}` explicitly | Deprecated - do not use in new code; transitional escape hatch only (see below) | Allowed (400 on `2026-10-21`) | `low`/`medium`/`high`/`max` (`xhigh` arrived with Opus 4.7) |
| Haiku 4.5; older models (Sonnet 4.5 on Amazon Bedrock's `bedrock-runtime`, ...) only if explicitly requested | `{type: "enabled", budget_tokens: N}` | No thinking | Required for thinking; must be less than `max_tokens`, minimum 1024 - errors otherwise | Allowed (400 on `2026-10-21`) | `effort` works on Opus 4.5 (`low`/`medium`/`high` only - no `xhigh`/`max`); errors on Sonnet 4.5 / Haiku 4.5 |

On `2026-10-21`, a Messages request sending `temperature`, `top_p` or `top_k` returns a 400 on every model; read `shared/api-version-migration.md` before removing them.

Opus 4.8 keeps 4.7's request surface - see `shared/model-migration.md` -> Migrating to Opus 4.8 (and -> Migrating to Opus 4.7 from 4.6 or earlier). With `thinking` disabled, Opus 4.8 may write longer reasoning into the visible response - leave adaptive thinking on, or add a final-answer-only instruction.

- **Effort (GA, no beta header):** `output_config: {effort: "low"|"medium"|"high"|"xhigh"|"max"}` - inside `output_config`, not top-level; default `high` (equivalent to omitting it) on every current model except Claude Opus 5.5 and Claude Haiku 5.5, whose default is `medium` (thinking table above) - set it explicitly there. Controls thinking depth and overall token spend; combine with adaptive thinking for the best cost-quality tradeoffs. `xhigh` (added on Opus 4.7, between `high` and `max`) is the best setting for most coding and agentic use cases on Fable 5 / Opus 4.7/4.8 / Sonnet 5, and the default in Claude Code; effort matters more on those models than on any prior model in their tier - re-tune it when migrating, and run long-horizon/agentic tasks at `high`/`xhigh` with the full task spec given up front. Use a minimum of `high` for intelligence-sensitive work, `max` when correctness matters more than cost, and `low` for subagents or simple tasks - lower effort means fewer and more-consolidated tool calls, less preamble, and terser confirmations (`high` is often the sweet spot balancing quality and token efficiency). On Claude Fable 5.2 and Claude Mythos 5.2, start at `high`: gains above it are uneven, so use `xhigh` only where a gain is measured, and keep `max` for measuring the model's ceiling or the rare task where time and tokens don't matter. Effort barely changes reply length on these models, so set length in the prompt (`shared/model-migration.md` -> Migrating to Claude Fable 5.2 -> Choosing an effort level).
- **Choosing an effort level (cost tuning):** Effort is the first quality-trading lever, after the free wins (caching first) - it trades thoroughness against token spend within one model, and the top of the range earns its cost only on hard problems (raise to `max` only when measurement shows headroom at the level below). Which workloads repay higher effort is a property of the workload: coding and long-horizon agentic work respond strongly; chat, classification, and high-volume or latency-sensitive routes often don't and do well at `low`, with `medium` as the cost-saving step-down where quality holds (the per-level defaults above cover the rest). Measure on a sample of real requests before raising a default, and tune per route rather than globally. Before building a multi-model cost cascade, measure the simpler alternative first - the most capable model at lower effort on the same tasks: lower effort on the newest models often matches or exceeds prior-generation performance at high effort (on Fable 5, lower effort often exceeds `xhigh` on prior models), and one model means one cache namespace (caches are model-scoped, so a cascade forfeits cache reuse across its models; a mid-conversation top-level `effort` change still invalidates the messages cache, though the per-message effort system message avoids that on Fable 5.2 / 5.1, Mythos 5.2 / 5.1, Claude Opus 5.5, Claude Opus 5, Claude Sonnet 5.5 and Claude Haiku 5.5 (with adaptive thinking) - `shared/prompt-caching.md` § Invalidation hierarchy). Judge cost per completed task, not per request - a cheaper request that needs more turns or retries to finish the job isn't cheaper. For the measured effort/cost tradeoffs by workload and the full lever order, `shared/cost-optimization.md` § 2.6.
- **Thinking display - `"omitted"` by default on Fable 5 / 5.1 / 5.2 / the Mythos counterparts / Opus 5.5 / 5 / 4.8 / 4.7 / Sonnet 5 / Claude Sonnet 5.5 / Claude Haiku 5.5:** `display: "summarized"` returns a readable summary of the reasoning; `"omitted"` (the default on all of these - a silent change from Opus 4.6 and Sonnet 4.6, where it was `"summarized"`) streams `thinking` blocks with empty text. `display` controls visibility only - thinking happens and is billed the same under every setting; the raw chain of thought is never exposed on any model. If you stream reasoning to users, the default looks like a long pause before output - set `thinking: {type: "adaptive", display: "summarized"}` explicitly. (Independent of display, pass thinking blocks back unchanged on every request, including after a model switch: the API drops, unbilled, any block the current model can't read. Which models can read a block depends on the model that wrote it and sometimes on the platform - see each model's section of the migration guide.) On Fable 5.2 / 5.1 / 5 (and Mythos 5.2 / 5.1) / Claude Opus 5.5 / Claude Sonnet 5.5, `display: "updates"` (beta `thinking-display-updates-2026-08-18`, every platform) hides reasoning like `"omitted"` but returns the model's between-tool-call progress notes as short `thinking` block summaries - see `shared/model-migration.md` -> Migrating to Claude Fable 5.1 from Claude Fable 5 -> New API features.
- **When the user asks for "extended thinking", a "thinking budget", or `budget_tokens`:** always use Fable 5/5.1/5.2, Opus 5.5, 5, 4.8, 4.7, or 4.6 with `thinking: {type: "adaptive"}` - the fixed thinking-token-budget concept is deprecated and adaptive thinking replaces it. Do NOT use `budget_tokens` for new 4.6/4.7/4.8 code and do NOT switch to an older model just because the user mentions it. *Gradual-migration carve-out:* `budget_tokens` is still functional on Opus 4.6 and Sonnet 4.6 only, as a transitional escape hatch for existing code that needs a hard token ceiling before you've tuned `effort` - see `shared/model-migration.md` -> Transitional escape hatch. It is fully removed on Fable 5/5.1/5.2, Opus 5.5/5/4.7/4.8, Sonnet 5.5/5, and Haiku 5.5.

---

## Compaction (Quick Reference)

**Beta, Fable 5/5.1/5.2, Opus 5.5, Opus 5, Opus 4.8, Opus 4.7, Opus 4.6, Sonnet 5.5, Sonnet 5, Sonnet 4.6, and Claude Haiku 5.5.** For long-running conversations that may exceed the 1M context window, enable server-side compaction. The API automatically summarizes earlier context when it approaches the trigger threshold (default: 150K tokens). Requires beta header `compact-2026-01-12`.

**Critical:** Append `response.content` (not just the text) back to your messages on every turn. Compaction blocks in the response must be preserved - the API uses them to replace the compacted history on the next request. Extracting only the text string and appending that will silently lose the compaction state.

See `{lang}/claude-api/README.md` (Compaction section) for code examples. Full docs: the Compaction row in `shared/live-sources.md`.

---

## Message Threads (Quick Reference)

**Beta (`message-threads-2026-08-12`); not Managed Agents session threads.** With a `thread` field on the request, the API keeps the conversation for a short time, so each later request sends only the new messages. In long multi-turn loops (agent tool loops, long chats) that means smaller requests and lower time to first token, at the same price. Threads are best-effort: keep your own copy of the conversation and replay it when the API can't continue the thread; the SDK thread helper (`client.beta.messages.thread(...)`) does this for you. **Threads can't be combined with compaction**, most context editing, Message Batches or token counting; to compact, start a new thread from a summary you write. Message threads are not ZDR eligible. Using this feature does not affect your use of other ZDR eligible features. Availability: `shared/platform-availability.md`. Read `shared/message-threads.md` before writing thread code.

---

## Prompt Caching (Quick Reference)

**Prefix match.** Any byte change anywhere in the prefix invalidates everything after it. Render order is `tools` -> `system` -> `messages`. Keep stable content first (frozen system prompt, deterministic tool list), put volatile content (timestamps, per-request IDs, varying questions) after the last `cache_control` breakpoint.

**Mid-conversation operator instructions** (Claude Opus 5, Claude Opus 5.5, Claude Opus 4.8, Fable 5 / 5.1 / 5.2, Mythos 5 / 5.1 / 5.2, Claude Sonnet 5.5, Claude Haiku 5.5; not Claude Sonnet 5; no beta header): append `{"role": "system", ...}` to `messages[]` instead of editing top-level `system`. Preserves the cached history prefix and is the prompt-injection-safe operator channel. See `shared/prompt-caching.md` § Mid-conversation system messages.

**Top-level auto-caching** (`cache_control: {type: "ephemeral"}` on `messages.create()`) is the simplest option when you don't need fine-grained placement. Max 4 breakpoints per request. Minimum cacheable prefix is model-dependent (512-4096 tokens - see `shared/prompt-caching.md` § API reference) - shorter prefixes silently won't cache.

**Verify with `usage.cache_read_input_tokens`** - if it's zero across repeated requests, a silent invalidator is at work (`datetime.now()` in system prompt, unsorted JSON, varying tool set).

For placement patterns, architectural guidance, and the silent-invalidator audit checklist: read `shared/prompt-caching.md`. Language-specific syntax: `{lang}/claude-api/README.md` (Prompt Caching section).

---

## Fast Mode (Quick Reference)

Fast mode runs the same model at up to 2.5x higher output tokens per second, at premium pricing. **Available on Claude Opus 5.5**, at \$8 / \$40 per MTok: on the Claude API and Claude Models on Google Cloud (Anthropic managed), Managed Agents included, and in Messages API requests on Foundry hosted on Azure. Except on Foundry (see below), set `speed: "fast"` as a top-level request parameter (not a header, not in `extra_body`; in Managed Agents, on the agent's model object), no beta flag. **Research preview on Claude Opus 5**, at \$10 / \$50, Claude API and Managed Agents only: in Messages API requests it also needs the **beta** messages endpoint (`client.beta.messages....`) and the beta flag `fast-mode-2026-02-01`, and it needs access (ask your account manager or join the waitlist). Fast mode on Opus 4.8 was removed on 2026-11-30: `speed: "fast"` on it returns an error, as it does on Opus 4.7, and Opus 4.8 itself stays available.

**Claude Fable 5.2 and Claude Mythos 5.2 also support fast mode** (not a research preview) in Messages API requests on the Claude API, not in Managed Agents, at \$16 / \$80 per MTok: set `speed: "fast"` on a plain Messages request, no beta flag needed, though a request that sends the flag still works.

**On Microsoft Foundry, fast mode is a separate model**: send requests to a `claude-opus-5-5-fast` deployment (hosted on Azure) or, where offered, a `claude-fable-5-2-fast` or `claude-mythos-5-2-fast` deployment (hosted on Anthropic), and leave out `speed`: a request that sets it on a deployment of the model without `-fast` returns an error. To fall back to standard speed there, retry on a deployment of the model without `-fast`. For other models and platforms, fetch the page in the **Fast Mode** row in `shared/live-sources.md`.

```python
client.messages.create(
    model="claude-opus-5-5", max_tokens=4096,
    speed="fast",
    messages=[...],
)
```

| Language | Beta flag (research preview) | Speed parameter |
|---|---|---|
| Python | `betas=["fast-mode-2026-02-01"]` | `speed="fast"` |
| TypeScript / Ruby | `betas: ["fast-mode-2026-02-01"]` | `speed: "fast"` |
| Go | `[]anthropic.AnthropicBeta{anthropic.AnthropicBetaFastMode2026_02_01}` | `Speed: anthropic.BetaMessageNewParamsSpeedFast` (on the non-beta endpoint: `anthropic.MessageNewParamsSpeedFast`) |
| Java | `.addBeta(AnthropicBeta.FAST_MODE_2026_02_01)` | `.speed(MessageCreateParams.Speed.FAST)` |
| C# | `Betas = ["fast-mode-2026-02-01"]` | `Speed = Speed.Fast` (`Anthropic.Models.Beta.Messages`; on the non-beta endpoint: `Anthropic.Models.Messages`) |
| PHP | `betas: ['fast-mode-2026-02-01']` | `speed: 'fast'` |
| cURL | `anthropic-beta: fast-mode-2026-02-01` header | `"speed": "fast"` in body |

`response.usage.speed` reports which speed was used. Fast mode has its own rate limit separate from standard rate limits; on 429, either retry after the `retry-after` delay or drop `speed` and fall back to standard (note: switching speed invalidates prompt cache). Not available with Batch API or Priority Tier; platforms differ by model.

**Priority Tier is not supported on every current model.** It is supported on Claude Fable 5, Opus 4.8, and the older current models, but Claude Opus 5.5, Claude Opus 5, Claude Sonnet 5, Claude Sonnet 5.5, Claude Haiku 5.5, Fable 5.2 / 5.1, Mythos 5.2 / 5.

… truncated, read the full file on GitHub