#!/usr/bin/env python3
"""Claude Code hook: tell a session, once per band, that its own context is getting expensive.

The cloud watcher (scripts/ai/thread_burn.py) cannot see Colin's local CLI sessions, and a session cannot be relied
on to remember to call get_session. This hook reads the session transcript's last usage block on UserPromptSubmit and
after Bash tool calls (a PR boundary is usually a Bash call) and injects one short instruction when context crosses
`context.warn_tokens` or `context.rotate_tokens` from ai/claude_usage_policy.json (built-in defaults when a repo has none, so the file copies to any repo), and once per session
when the session runs Opus without an opt-in (a hook cannot switch the model; it makes Claude tell the user). It never blocks anything.

FAIL-OPEN: any error (no transcript, bad JSON, no usage yet) exits 0 with no output.
Manual test: echo '{"session_id":"t","transcript_path":"/path/x.jsonl","hook_event_name":"UserPromptSubmit"}' | python3 scripts/ai/context_guard.py
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TAIL_BYTES = 262144
MIN_GAP_SECONDS = 20


DEFAULT_POLICY = {"context": {"warn_tokens": 110000, "rotate_tokens": 150000}}  # used when a repo has no ai/claude_usage_policy.json


def load_policy() -> dict:
    try:
        with open(ROOT / "ai" / "claude_usage_policy.json", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return DEFAULT_POLICY


def last_model(transcript: Path) -> str:
    """Model of the last assistant message ('' when unknown)."""
    size = transcript.stat().st_size
    with open(transcript, "rb") as fh:
        fh.seek(max(0, size - TAIL_BYTES))
        lines = fh.read().decode("utf-8", "replace").splitlines()
    for line in reversed(lines):
        try:
            row = json.loads(line)
        except ValueError:
            continue
        msg = row.get("message") if isinstance(row, dict) else None
        if isinstance(msg, dict) and row.get("type") == "assistant" and msg.get("model"):
            return str(msg["model"])
    return ""


def opus_opted_in() -> bool:
    return os.environ.get("CLAUDE_OPUS_OK") == "1" or (ROOT / ".claude" / "opus-ok").exists()


def model_nudge(model: str, already: bool) -> str | None:
    """Opus is opt-in (homelab docs/CLAUDE_USAGE.md section 4). Said once per session; the default is Sonnet medium."""
    if already or "opus" not in model.lower() or opus_opted_in():
        return None
    return ("MODEL GUARD: this session runs Opus, about 5x the cost of Sonnet per token, and Sonnet medium is the default "
            "(homelab docs/CLAUDE_USAGE.md section 4). Unless this work is on the risk list (auth, secrets, firewall, MAM or acquisition, migrations, "
            "deploy machinery) or a hard design or incident, tell the user once, in one line, to run `/model sonnet` (and `/effort medium`). "
            "If they say Opus is intended, carry on and do not repeat it. Opt in for good with CLAUDE_OPUS_OK=1 or an empty .claude/opus-ok file.")


def context_tokens(transcript: Path) -> int:
    """Input-side tokens of the last assistant message: what the next turn re-reads."""
    size = transcript.stat().st_size
    with open(transcript, "rb") as fh:
        fh.seek(max(0, size - TAIL_BYTES))
        lines = fh.read().decode("utf-8", "replace").splitlines()
    for line in reversed(lines):
        try:
            row = json.loads(line)
        except ValueError:
            continue
        usage = (row.get("message") or {}).get("usage") if isinstance(row, dict) else None
        if isinstance(usage, dict) and row.get("type") == "assistant":
            return sum(int(usage.get(k) or 0) for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
    return 0


def decide(ctx: int, last_notified: int, pol: dict) -> tuple[str | None, int]:
    """Returns (message, new last_notified). Re-nags at rotate every +25K so a long task cannot coast past it."""
    c = pol["context"]
    k = ctx // 1000
    if ctx < c["warn_tokens"]:
        return None, 0  # compaction or a fresh session resets the state
    if ctx >= c["rotate_tokens"]:
        if last_notified and ctx - last_notified < 25000 and last_notified >= c["rotate_tokens"]:
            return None, last_notified
        return (f"CONTEXT GUARD: this session is at {k}K tokens, past the {c['rotate_tokens'] // 1000}K rotate line; every turn re-reads all of it "
                "(homelab docs/CLAUDE_USAGE.md). Finish the current step only, commit and push any work, then write the handoff "
                "(a short handoff note in docs/ or the PR body), tell the user the result in one line "
                "and resolve or end this session; the follow-up starts fresh and reads the handoff. Do not start a new task here."), ctx
    if not last_notified:
        return (f"CONTEXT GUARD: {k}K tokens, nearing the {c['rotate_tokens'] // 1000}K rotate line. Take no new task in this session; "
                "hand off at the next PR boundary."), ctx
    return None, last_notified


def main() -> int:
    try:
        payload = json.load(sys.stdin)
        transcript = Path(payload.get("transcript_path") or "")
        if not transcript.is_file():
            return 0
        state_dir = Path(os.environ.get("TMPDIR", "/tmp")) / "claude-context-guard"
        state_dir.mkdir(parents=True, exist_ok=True)
        state_file = state_dir / (str(payload.get("session_id") or "x").replace("/", "_") + ".json")
        state = {}
        if state_file.is_file():
            state = json.loads(state_file.read_text())
        now = time.time()
        if payload.get("hook_event_name") == "PostToolUse" and now - state.get("checked", 0) < MIN_GAP_SECONDS:
            return 0
        pol = load_policy()
        msg, notified = decide(context_tokens(transcript), int(state.get("notified", 0)), pol)
        nudge = model_nudge(last_model(transcript), bool(state.get("model_nudged")))
        state_file.write_text(json.dumps({"checked": now, "notified": notified, "model_nudged": bool(state.get("model_nudged") or nudge)}))
        msg = " ".join(m for m in (nudge, msg) if m) or None
        if msg:
            event = payload.get("hook_event_name") or "UserPromptSubmit"
            print(json.dumps({"hookSpecificOutput": {"hookEventName": event, "additionalContext": msg}}))
    except Exception:  # noqa: BLE001 - fail open by design
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
