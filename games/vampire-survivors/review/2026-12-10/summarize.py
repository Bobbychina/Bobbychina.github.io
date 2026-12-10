"""Summarize fixed-step boss observations. Input is the output of vs-field-run.cjs."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


KING = "尸潮之王"
FINAL = "落星司钟"
GROUPS = ("baseline", "revised", "baseline-idle", "revised-idle", "batch-check")


def intervals(events):
    active = {}
    rows = []

    def close(boss, t, reason):
        row = active.pop(boss)
        if row["immune_end"] is None:
            row["immune_end"] = t
            row["immune_censored"] = reason != "open"
        row.update(end=t, ending=reason, immune_s=round(row["immune_end"]-row["start"], 3),
                   shield_s=round(t-row["start"], 3))
        rows.append(row)

    for event in events:
        boss, t = event.get("boss"), event["t"]
        if event["type"] == "end":
            for name in list(active):
                close(name, t, event["reason"])
            continue
        if boss not in (KING, FINAL):
            continue
        if event["type"] == "boss_guards_clear" and boss in active:
            active[boss].update(guards_clear=t, guard_count=event["guards"], other_alive=event["otherAlive"])
        if event["type"] != "boss_protection":
            continue
        state = event["state"]
        if state == "immune":
            assert boss not in active, (boss, event)
            active[boss] = dict(boss=boss, start=t, immune_end=None, immune_censored=False,
                                guards_clear=None, guard_count=None, other_alive=None)
        elif state == "reduced" and boss in active:
            active[boss]["immune_end"] = t
        elif boss in active:
            if state == "gone":
                state = "boss_killed" if event["dead"] else "chapter_end"
            elif state == "ended":
                state = "encounter_ended"
            close(boss, t, state)
    assert not active, active
    return rows


def write_csv(path, rows):
    with path.open("w", newline="", encoding="utf-8-sig") as out:
        writer = csv.DictWriter(out, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    runs, wards = [], []
    with ZipFile(args.output/"runs.zip", "w", ZIP_DEFLATED, compresslevel=7) as archive:
        for group in GROUPS:
            for meta in sorted((args.raw/group).glob("*/run.json")):
                folder = meta.parent
                run = json.loads(meta.read_text(encoding="utf-8"))
                assert run["policy"]["traceBoss"] and not run["cheated"]
                for file, key in [("seconds.jsonl", "sampleHash"), ("events.jsonl", "eventHash")]:
                    assert hashlib.sha256((folder/file).read_bytes()).hexdigest() == run[key]
                for file in ("run.json", "seconds.jsonl", "events.jsonl"):
                    archive.write(folder/file, f"{group}/{folder.name}/{file}")
                events = [json.loads(line) for line in (folder/"events.jsonl").read_text(encoding="utf-8").splitlines()]
                identity = dict(group=group, strategy=run["id"], seed=run["seed"], batch=run["batch"])
                wards.extend({**identity, **row} for row in intervals(events))
                released = next((e["t"] for e in events if e["type"] == "release_input"), None)
                breaks = sum(e["type"]=="field_action" and e["action"]=="shield_broken" for e in events)
                runs.append(dict(**identity, seconds=run["t"], chapter=run["chapter"], reason=run["reason"],
                                 detail=run["detail"], speed=round(run["speed"], 2), mirror_breaks=breaks,
                                 released=released, after_release_s=round(run["t"]-released, 3) if released is not None else None,
                                 sample_hash=run["sampleHash"], event_hash=run["eventHash"]))
    if not runs or not wards:
        raise ValueError("No traced runs or shield intervals under the supplied directory")
    write_csv(args.output/"runs.csv", runs)
    write_csv(args.output/"boss-intervals.csv", wards)
    print(f"{len(runs)} runs, {len(wards)} shield intervals")


if __name__ == "__main__":
    main()
