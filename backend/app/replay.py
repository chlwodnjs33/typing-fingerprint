from typing import Any


def replay(events: list[dict[str, Any]], submitted_text: str | None = None) -> dict[str, Any]:
    """Validate continuity, not merely the last snapshot. Preserve uncertainty flags."""
    text = ""
    history = []
    warnings = []
    previous_time = -1.0
    for index, item in enumerate(events):
        if item["event_index"] != index:
            raise ValueError(f"Event sequence gap at {index}")
        if item["client_timestamp_ms"] < previous_time:
            raise ValueError(f"Non-monotonic timestamp at {index}")
        if item["text_before"] != text:
            raise ValueError(f"Snapshot discontinuity at {index}")
        previous_time = item["client_timestamp_ms"]
        after = item.get("text_after")
        if after is not None:
            text = after
        if item["event_type"] == "snapshot_reconcile":
            warnings.append({"event_index": index, "reason": item.get("reconciliation_reason")})
        if item["event_type"] in {"input", "snapshot_reconcile", "submit"}:
            history.append({"event_index": index, "timestamp_ms": previous_time, "text": text})
    if submitted_text is not None and text != submitted_text:
        raise ValueError("Replay does not match submitted text")
    return {"final_text": text, "event_count": len(events), "history": history, "warnings": warnings}
