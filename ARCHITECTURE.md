# Meeting 360 — Architecture Refinement

> Target-state architecture + phased migration plan to take the app from "feature-rich demo" to "production, cost-controlled, sellable product."
> Decision scope (locked 2026-05-30): **refine the current app** — keep React 19 + Tauri v2 + Zustand. No rewrite, no new backend tier in this phase. Fix pipelines, cost, leaks, and data integrity *within* the existing shape.

Owner: Pritam@fristinetech.com · Dev: sanket-pilane · Status: proposal (pre-approval)

---

## 0. Product framing

The product is **not** "a MOM generator." It is a **meeting-intelligence tool that removes the post-meeting admin burden** for B2B ops/delivery teams: capture → understand → act, with minimal human cleanup.

Today the codebase over-invests in **generation + export** (MOM/FSD PDF/DOCX styling, preview polish) and under-invests in the three things that make it sellable:

1. **Reliability** — it must not lose data, leak resources, or stall.
2. **Cost control** — per-meeting cost must be known, capped, and predictable.
3. **The "act" layer** — tasks, follow-ups, cross-meeting continuity (thin today).

This document fixes #1 and #2 inside the current architecture and tightens the spine so #3 can grow later.

---

## 1. As-is architecture (what runs today)

```
┌──────────────────────── Tauri (Rust) ────────────────────────┐
│ audio/capture.rs   3-thread WASAPI: mic + loopback + mixer     │
│ detection/         5s process poll (Zoom/Teams/Webex)          │
│ meeting_server.rs  HTTP :7734 (extension bridge)               │
│ commands.rs        file I/O, diagnostics, complete_ai_chat     │
└──────────────────────────────┬─────────────────────────────────┘
                               │ events / invoke
┌──────────────────────────────┴─────────────────────────────────┐
│ React 19 + Zustand (13 stores, localStorage persist)            │
│                                                                  │
│ Deepgram WS ──> transcriptStore.segments                        │
│       │              │                                          │
│       │              ├─> useGeminiRepair  (90s/30s loop)        │
│       │              ├─> useLiveInsights  (60s loop)            │
│       │              └─> meetingAssistant / BA panels           │
│       │                                                          │
│ stop ─┴─> meetingStore (snapshot) ─> cloudMeetings (Supabase)   │
│                                                                  │
│ MOM:  momStore ─> momAi (gap/repair/generate) ─> momArchiveStore │
│ FSD:  baStore  ─> baAi (3-stage)            ─> fsdArchiveStore   │
│ sync: syncEngine ─> Supabase (meetings/moms/fsds/scheduled)     │
└──────────────────────────────────────────────────────────────────┘
```

**LLM access** is centralized in `src/utils/llmClient.ts` (`callLLM` / `streamLLM`) — good. But it has **no retry, no fallback, no token metering, no budget cap, no caching**. Every feature calls it directly.

---

## 2. Problem catalog (grounded, ranked)

Severity × likelihood. Each item has a file:line anchor.

### P0 — Resource leaks & lifecycle (stability, ships broken)
| # | Problem | Anchor |
|---|---------|--------|
| L1 | Meeting-detector 5s poll thread **never stops**; window-hide doesn't break it (close is intercepted). Runs forever, polls `tasklist` every 5s. | `src-tauri/src/detection/meeting_detector.rs:92-121`, `lib.rs:35,90-93` |
| L2 | Live repair `setInterval` has **no `clearInterval` on unmount** — loop can outlive recording / page nav. | `src/hooks/useGeminiRepair.ts:217-221` |
| L3 | Live insights `setInterval` depends on `isRecording`; cleanup not guaranteed. | `src/hooks/useLiveInsights.ts:97-106` |
| L4 | WebView2 registry/dir scan **blocks Tauri main thread**, no timeout. | `src-tauri/src/commands.rs:216-266` |
| L5 | App auto-clear timer every 30s, no stop on close. | `src/App.tsx:244` |

### P1 — Cost & resource efficiency (margin)
| # | Problem | Anchor |
|---|---------|--------|
| C1 | Live repair sends **rolling 90s window**; windows overlap → same segments repaired 2-3×. No segment cursor. | `useGeminiRepair.ts:148` |
| C2 | Hinglish repair loop = **30s** → up to 120 calls/hr. | `useGeminiRepair.ts:9-10` |
| C3 | Live insights fires every 60s **regardless of whether the panel is open / anyone reads it**. ~60 calls/hr. | `useLiveInsights.ts:97-106` |
| C4 | MOM-gen and FSD-gen each **re-send the full ≤200k-char transcript** independently. No shared repaired-transcript cache. | `momAi.ts:9,77,102,150,182`; `baAi.ts:372-398` |
| C5 | MOM repair fires **5 chunks in parallel** (`Promise.all`) → token/rate spike. | `momAi.ts:90` |
| C6 | **Deepgram = 2 channels** (mic+loopback) — likely billed per channel. **This is the single largest per-meeting cost** (see §3). | `src/hooks/useDeepgram.ts:76` |
| C7 | Deepgram streams continuously even during silence (no VAD gate to pause). | `useDeepgram.ts` |

### P2 — Data integrity (trust, churn)
| # | Problem | Anchor |
|---|---------|--------|
| D1 | `meetingStore` hard cap **100 records, silent drop** — drops even unsynced meetings. Data loss. | `src/store/meetingStore.ts:50,75` |
| D2 | **No localStorage quota check.** Devanagari ≈ 3× bytes; long meeting silently fails write (~5MB ceiling). | `src/store/transcriptStore.ts:6,15` |
| D3 | Same meeting in **3 places** (transcriptStore / meetingStore / cloud), conflict = last-write-wins on `updatedAt ?? createdAt`. No single source of truth. | `meetingStore.ts:55-77`; `App.tsx:628-661` |
| D4 | Cloud save fired async after ~4ms, **no retry**. Early close → stuck "pending" forever. | `src/App.tsx:661` |
| D5 | Sync pull runs after push; failed push + ok pull → **stale cloud overwrites local**. | `src/utils/syncEngine.ts:39,71,103` |

### P3 — Governance & hardening (product readiness)
| # | Problem | Anchor |
|---|---------|--------|
| G1 | API keys stored **plaintext in localStorage**. | `settingsStore` (`mom-ai-settings`) |
| G2 | `llmClient` has **no retry / no provider fallback / no cache / no metering**. Single 429 = feature fails. | `src/utils/llmClient.ts` |
| G3 | **Zero tests**, no framework. AI parsers + stores untested. | repo-wide |
| G4 | No usage telemetry, no crash reporting, no cost surfacing to user. | repo-wide |
| G5 | WebView2 `embedBootstrapper` → offline install fails. | `tauri.conf.json` |

---

## 3. Cost model (real numbers)

> ⚠️ **Prices are ASSUMPTIONS** (public list rates, early-2026). Replace with your contracted rates before pricing decisions. Token estimates assume 1-hr meeting ≈ 9,000 spoken words ≈ ~13k transcript tokens; 1 token ≈ 4 chars.

**Assumed unit rates:**
- Gemini 2.5 Flash: ~$0.30 / 1M in, ~$2.50 / 1M out
- Gemini 2.5 Flash-Lite (repair): ~$0.10 / 1M in, ~$0.40 / 1M out
- Deepgram Nova-3 streaming: ~$0.0043 / min **per channel**

### Per 1-hour English meeting, MOM only

| Component | Calls | Tokens (in / out) | Cost |
|---|---|---|---|
| Live repair (lite) | 40 | 28k / 14k | ~$0.008 |
| Live insights (flash) | 60 | 60k / 12k | ~$0.048 |
| MOM gap+generate (flash) | 2 | 30k / 5k | ~$0.022 |
| **LLM subtotal** | | | **~$0.08** |
| Deepgram (1 channel) | — | 60 min | ~$0.26 |
| Deepgram (**2 channels, current**) | — | 120 ch-min | **~$0.52** |
| **All-in (current, 2ch)** | | | **~$0.60** |

**Hinglish** (30s repair loop): LLM rises to ~$0.10; all-in ~$0.62.
**+ FSD generation**: +~$0.03 LLM.

### The honest finding

**LLM waste is real but small in dollars (~$0.08). Deepgram STT dominates (~$0.52, ~85% of cost).** The loud "60–120 redundant LLM calls" is worth fixing for *latency, rate-limits, and hygiene* — but the **cost lever that actually moves the bill is STT: channel count + minutes streamed**.

### At scale (illustrative)
50 users × 4 meetings/day × 22 days = **4,400 meetings/mo**:
- Deepgram 2ch: ~**$2,270/mo** → 1ch + VAD gating: ~**$900/mo**
- LLM (current): ~$370/mo → optimized: ~$180/mo
- **Total ~$2,650/mo → ~$1,080/mo after optimization.** Per-user cost ~$53 → ~$22/mo. Pricing must clear this with margin.

### Optimization targets (priority by $ impact)
1. **STT (biggest $):** offer 1-channel mode where diarization isn't critical; add VAD/silence gate so silence isn't streamed; evaluate a cheaper STT tier for non-critical meetings. — addresses C6, C7
2. **Insights gating:** only run live insights when the panel is open/visible. — C3
3. **Incremental repair (cursor):** repair each segment once. Cuts repair calls ~60–80%. — C1, C2
4. **Shared repaired-transcript cache:** MOM/FSD/insights read one cached repaired transcript. — C4
5. **Sequential/throttled repair chunks** instead of parallel burst. — C5

---

## 4. To-be architecture (refined, same stack)

Introduce **two cross-cutting modules** and one **discipline rule** — no structural rewrite.

### 4.1 New module: `src/utils/aiGateway.ts` (wraps `llmClient`)
All AI calls route through a gateway that adds, in one place:
- **Retry** with backoff on 429/5xx.
- **Provider fallback** (Gemini ⇄ Groq) on hard failure.
- **Token metering** — record in/out tokens per call, tagged by feature (`repair`, `insights`, `mom`, `fsd`, `copilot`).
- **Budget cap** — per-meeting soft ceiling; when exceeded, degrade gracefully (skip insights, defer repair) instead of silent overspend.
- **Result cache** — keyed by `(feature, contentHash)` so identical inputs don't re-bill.

`llmClient.ts` stays as the raw transport. Features call `aiGateway`, never `llmClient` directly. Migration is mechanical (swap import + tag).

```
feature ──> aiGateway(tag, prompt, opts)
                 │  retry · fallback · cache · meter · budget
                 └─> llmClient.callLLM / streamLLM ─> provider
```

### 4.2 New module: `src/utils/repairQueue.ts` (incremental, cursor-based)
Replaces the windowed re-repair. A cursor tracks the last-repaired segment id. Each tick repairs **only new, unrepaired segments** in one batch, marks them, advances the cursor. No overlap, no re-repair. Final-stop pass handles the tail.

### 4.3 Discipline rule: lifecycle ownership
Every `setInterval`, every Rust thread, every WS gets an explicit owner + stop:
- React loops: `useEffect` returns cleanup; intervals stored in refs and cleared.
- Detector thread: cancellation flag, stops on window-hide/blur, restarts on show.
- Deepgram WS: closes on stop; VAD gate pauses streaming during silence.

### 4.4 Data: one source of truth
- `transcriptStore` = **live buffer only** (current recording). Cleared after snapshot.
- `meetingStore` = **canonical local record** (owns segments). Always stamps `updatedAt`.
- Cloud = **mirror** of `meetingStore`, conflict resolved on always-present `updatedAt`.
- Replace the **100-cap silent drop** with: paginate local list, sync-before-evict, warn if unsynced about to drop.
- Add **localStorage quota guard**: check size before write; when near ceiling, evict oldest *synced* records first, never unsynced.

### 4.5 Secrets
Move API keys to **Windows Credential Manager** via `tauri-plugin-keyring`. localStorage keeps only a boolean "key saved" flag. (P3, scheduled — not P0.)

---

## 5. Store consolidation map

No merges forced, but tighten ownership:

| Store | Keep? | Change |
|---|---|---|
| `transcriptStore` | ✅ | Demote to live buffer; quota guard; fix `runingSummary` typo. |
| `meetingStore` | ✅ | Canonical record; always set `updatedAt`; remove silent 100-drop. |
| `momStore` / `momArchiveStore` | ✅ | Keep split (workflow vs archive); ensure archive `updatedAt` on edit. |
| `baStore` / `fsdArchiveStore` | ✅ | Persist pending requirements (currently lost on reload). |
| `settingsStore` | ✅ | Keys → keyring; keep flag only. |
| `authStore` | ✅ | Clear-on-switch is fine; make `clearDataStores` failure-isolated. |
| `taskStore` / `threadStore` / `scheduledMeetingStore` | ✅ | No change this phase. |
| `syncStore` | ✅ | Add per-record sync state (pending/synced/failed) for retry. |

---

## 6. Phased migration

Each phase is independently shippable and revertible. Order = risk-adjusted value.

### Phase 0 — Stop the bleeding (leaks + lifecycle) · low risk
- Fix L1 detector stop, L2/L3/L5 interval cleanup, L4 main-thread block.
- **Risk:** low (additive cleanup). **Rollback:** revert per-file.
- **Exit:** no thread/interval runs after recording stop or window hide; `cargo check` + `tsc` clean.

### Phase 1 — Cost control · medium risk
- Build `aiGateway` (meter + retry + fallback + cache + budget cap).
- Migrate all AI call sites to gateway (mechanical).
- Build `repairQueue` (incremental cursor); swap `useGeminiRepair` to use it.
- Gate live insights to panel-visible.
- STT: add 1-channel option + VAD silence gate (biggest $ win).
- **Risk:** medium (touches live pipeline). **Rollback:** feature-flag gateway + queue; old path behind flag for one release.
- **Exit:** token meter visible; per-meeting LLM calls down ~60%; STT cost down ~40% in 1-ch mode; cost surfaced in UI.

### Phase 2 — Data integrity · medium risk
- Single source of truth (D3); always-set `updatedAt`.
- Replace 100-cap silent drop (D1); localStorage quota guard (D2).
- Cloud save retry queue (D4); fix push-fail/pull-overwrite ordering (D5).
- **Risk:** medium (migration of persisted data). **Rollback:** persist version bump + migrate; keep read-compat for old schema.
- **Exit:** no silent drops; quota-safe; sync retries; conflict deterministic.

### Phase 3 — Governance & hardening · ongoing
- Keyring for API keys (G1).
- Test framework (Vitest) — cover AI parsers, stores, gateway (G3).
- Crash reporting + usage telemetry (G4).
- Offline WebView2 installer (G5).
- **Risk:** low–medium. **Rollback:** per-feature.
- **Exit:** keys encrypted; CI runs tests; crashes reported; offline install works.

---

## 7. Open questions (need owner input)

1. **STT cost vs. quality:** Is 2-channel diarization a hard requirement for all meeting types, or can General/Standup run 1-channel to cut ~$0.26/meeting?
2. **Budget cap behavior:** When a meeting hits the soft token ceiling, degrade silently or warn the user?
3. **Pricing target:** What per-user/month price are we aiming for? Determines how hard we must squeeze cost (~$22/user/mo optimized floor).
4. **Provider strategy:** Default Gemini with Groq fallback, or let the customer bring their own key (BYO key changes the cost model entirely — cost becomes theirs)?
5. **Cloud is optional today.** For a product, is Supabase sync mandatory (multi-device, team sharing) or stays opt-in?

---

*Next step after approval: execute Phase 0. Each phase lands as its own branch + PR off `main`.*
