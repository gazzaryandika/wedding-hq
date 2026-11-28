"""Build the Wedding HQ snapshot from the Google Sheets dump and the curated file.

Inputs (all git-ignored, see PRD 01 §6 and §11):
  data/raw/wedding.json   Sheets API dump of the Wedding Planning master sheet
  data/raw/savings.json   Values from the Life Savings sheet
  data/curated.json       Vendors, packages, budget lines, contacts, roles

Output:
  data/snapshot.json      Rows for every table in PRD 02, snake_case

This file holds rules only, never personal data. The mapping rules come from the
Migration section of each page PRD (P11 §13, P12 §13, P13 §13, P14 §13, P15 §13).
Run:  npm run snapshot
"""

import calendar
import json
import re
import sys
import uuid
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
NS = uuid.UUID("6f0f9a3e-2b8c-4c4e-9a43-0d1f6c2e7b11")


def uid(*parts: object) -> str:
    return str(uuid.uuid5(NS, "/".join(str(p) for p in parts)))


def load(name: str):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def sheet(dump, title):
    for s in dump["content"]["sheets"]:
        if s["properties"]["title"] == title:
            d = s["data"][0]
            return d.get("startRow", 0), d.get("rowData", [])
    raise KeyError(title)


def cell_text(row, col):
    vals = row.get("values", [])
    if col >= len(vals):
        return ""
    return (vals[col].get("formattedValue") or "").strip()


def cell_bg(row, col):
    vals = row.get("values", [])
    if col >= len(vals):
        return None
    bg = vals[col].get("effectiveFormat", {}).get("backgroundColor", {})
    rgb = (round(bg.get("red", 0), 2), round(bg.get("green", 0), 2), round(bg.get("blue", 0), 2))
    if rgb in ((0, 0, 0), (1, 1, 1)):
        return None
    return rgb


# Workstream names as written in PRD P11 §13.1 (the Sheet mixes cases).
WS_NAMES = {
    "visual guideline": "Visual guideline", "photographer": "Photographer", "baju": "Baju",
    "band & soundsystem": "Band dan soundsystem", "kueh": "Kue", "pager ayu (penerima tamu)": "Pager ayu",
    "presentasi ke ortu 1": "Presentasi ke Ortu 1",
}


def ws_name(raw: str) -> str:
    return WS_NAMES.get(raw.strip().lower(), raw.strip())


ORANGE = (1, 0.6, 0)  # the PRESENTASI KE ORTU marker column (P11 §13.3)
MONTHS = [(2026, 11), (2026, 12), (2027, 1), (2027, 2), (2027, 3), (2027, 4),
          (2027, 6), (2027, 7), (2027, 8), (2027, 9)]  # Sheet blocks; May 2027 missing, last block labelled "November" read as September


def week_range(block: int, week: int):
    y, m = MONTHS[block]
    start_day = 1 + 7 * week
    end_day = calendar.monthrange(y, m)[1] if week == 3 else start_day + 6
    return date(y, m, start_day), date(y, m, end_day)


def build():
    wedding = load("raw/wedding.json")
    savings = load("raw/savings.json")
    cur = load("curated.json")
    now = "2026-11-28T00:00:00Z"

    out = {k: [] for k in [
        "profiles", "workstreams", "milestones", "tasks", "guest_groups", "guests",
        "vendor_categories", "vendors", "vendor_packages", "scenarios", "budget_lines",
        "vendor_payments", "open_questions", "savings_goals", "savings_deposits",
        "expenses", "contacts", "roles", "reminders", "reminder_rules", "attachments",
        "activity_log"]}

    # ---- settings, profiles
    out["settings"] = {"id": 1, **cur["settings"]}
    for p in cur["profiles"]:
        out["profiles"].append({"id": uid("profile", p["person"]), "active": True, "notify_push": True,
                                "digest_weekday": 1, "digest_time": "08:00", "quiet_from": "22:00",
                                "quiet_to": "07:00", "last_seen_at": None, **p})
    pid = {p["person"]: p["id"] for p in out["profiles"]}

    # ---- milestones (P11 §13.4): Presentasi + system milestones
    for m in cur["milestones"]:
        out["milestones"].append({"id": uid("milestone", m["key"]), "title": m["title"], "kind": m["kind"],
                                  "date": m["date"], "date_rule": None, "description": m.get("description"),
                                  "done_at": None, "is_system": False, "remind_tasks": True})
    out["milestones"].append({"id": uid("milestone", "fiksasi"), "title": "Fiksasi tamu", "kind": "acara",
                              "date": None, "date_rule": "H-30", "description": "P12 locks the guest list here",
                              "done_at": None, "is_system": True, "remind_tasks": True})
    out["milestones"].append({"id": uid("milestone", "hari-h"), "title": "Hari H", "kind": "hari_h",
                              "date": None, "date_rule": "H-0", "description": "From settings", "done_at": None,
                              "is_system": True, "remind_tasks": True})
    presentasi_id = uid("milestone", "presentasi-1")
    presentasi_date = next(m["date"] for m in cur["milestones"] if m["key"] == "presentasi-1")
    fiksasi_id = uid("milestone", "fiksasi")

    # ---- workstreams and tasks (P11 §13.1 to 13.3)
    _, rows = sheet(wedding, "Things to do and to Discuss")
    pic_map = {"gazza": "gazza", "puteri": "puteri"}
    cur_pic = cur_group = cur_prio = None
    ws_by_name = {}
    sort_in_ws = {}
    for r_idx in range(3, len(rows)):
        row = rows[r_idx]
        a, b, c, item = cell_text(row, 0), cell_text(row, 1), cell_text(row, 2), cell_text(row, 3)
        if b:
            cur_group = ws_name(b)
            cur_pic = "berdua" if "&" in a else pic_map.get(a.lower(), "lainnya")
            cur_prio = int(c[0]) if c[:1].isdigit() else 2
        if not item or not cur_group:
            continue
        if cur_group not in ws_by_name:
            wid = uid("workstream", cur_group)
            ws_by_name[cur_group] = wid
            out["workstreams"].append({"id": wid, "name": cur_group, "pic": cur_pic, "priority": cur_prio,
                                       "color": None, "description": None, "vendor_category_id": None,
                                       "sort_order": len(out["workstreams"]), "archived": False})
        wid = ws_by_name[cur_group]
        weeks = []
        has_orange = False
        for j in range(40):
            bg = cell_bg(row, 9 + j)
            if bg is None:
                continue
            if bg == ORANGE:
                has_orange = True
            else:
                weeks.append(j)
        start = end = None
        if weeks:
            start = week_range(min(weeks) // 4, min(weeks) % 4)[0].isoformat()
            end = week_range(max(weeks) // 4, max(weeks) % 4)[1].isoformat()
        status = "kelar" if cell_text(row, 8).upper() == "KELAR" else "belum"
        is_fiksasi = "fiksasi" in item.lower()
        # Orange = linked to Presentasi ke Ortu. It is the deadline only when the bar ends by that date;
        # bars that run past it (key visual final, the guest lists) are linked but keep their own end.
        follows = has_orange and (end is None or end <= presentasi_date)
        sort_in_ws[wid] = sort_in_ws.get(wid, 0) + 1
        out["tasks"].append({
            "id": uid("task", r_idx + 1), "workstream_id": wid, "title": item,
            "description": cell_text(row, 4) or None, "pic": cur_pic, "pic_note": None,
            "priority": cur_prio, "status": status, "start_date": start, "end_date": end,
            "deadline": presentasi_date if follows else None,
            "deadline_rule": None,
            "deadline_follows_milestone": follows or is_fiksasi,
            "milestone_id": presentasi_id if has_orange else (fiksasi_id if is_fiksasi else None),
            "remind_enabled": True, "remind_offsets": None, "remind_time": None,
            "remind_on_start": False, "remind_both": False, "vendor_id": None,
            "sort_order": sort_in_ws[wid], "completed_at": now if status == "kelar" else None,
            "completed_by": None, "source_ref": f"sheet:Things to do and to Discuss!D{r_idx + 1}",
        })

    # ---- guests (P12 §13)
    start_row, grows = sheet(wedding, "undangan-nikahan")
    raw_guests = []
    for i, row in enumerate(grows):
        name = cell_text(row, 0)
        if not name:
            continue
        raw_guests.append({"row": start_row + i + 1, "name": name, "kategori": cell_text(row, 1),
                           "likelihood": cell_text(row, 2), "group": cell_text(row, 3), "side": cell_text(row, 4)})
    lk_map = {"pasti": "pasti", "mungkin iya": "mungkin", "kayaknya enggak deh": "kayaknya_enggak"}
    side_map = {"gazza": "gazza", "puteri": "puteri", "bersama": "bersama"}

    def relation(k):
        k = k.lower()
        if k.startswith("teman"):
            return "teman"
        if "dekat" in k:
            return "keluarga_dekat"
        if "sedeng" in k or "sedang" in k:
            return "keluarga_sedang"
        return "lainnya"

    groups = {}
    for g in raw_guests:
        if g["group"] and g["group"] != "Pasangan" and g["group"] not in groups:
            groups[g["group"]] = uid("guest_group", g["group"])
    groups.setdefault("Pasangan", uid("guest_group", "Pasangan"))
    for name, gid in groups.items():
        out["guest_groups"].append({"id": gid, "name": name, "side": None, "sort_order": len(out["guest_groups"])})

    by_lower = {g["name"].lower(): g for g in raw_guests}

    def find_partner(candidate):
        c = candidate.strip().lower()
        if c in by_lower:
            return by_lower[c]
        for n, g in by_lower.items():
            if c.startswith(n) or n.startswith(c):
                return g
        return None

    for g in raw_guests:
        g["id"] = uid("guest", g["row"])
    for g in raw_guests:
        partner = None
        m = re.match(r"^(suami|istri)\s+(.+)$", g["name"], flags=re.I)
        m2 = re.search(r"\((?:suami|istri|pasangan)\s+([^)]+)\)", g["name"], flags=re.I)
        if m:
            partner = find_partner(m.group(2))
        elif m2:
            partner = find_partner(m2.group(1))
        if partner is g:
            partner = None
        group = g["group"]
        if group == "Pasangan" and partner and partner["group"] != "Pasangan":
            group = partner["group"]
        is_child = bool(re.search(r"\(anak|^anak\s", g["name"], flags=re.I))
        out["guests"].append({
            "id": g["id"], "name": g["name"], "side": side_map.get(g["side"].lower(), "bersama"),
            "relation": relation(g["kategori"]), "group_id": groups.get(group or "Pasangan"),
            "likelihood": lk_map.get(g["likelihood"].lower(), "mungkin"), "stage": "draft", "pax": 1,
            "is_child": is_child, "partner_of": partner["id"] if partner else None, "vendor_id": None,
            "invite_type": None, "phone": None, "address": None, "rsvp_at": None, "notes": None,
            "source_ref": f"sheet:undangan-nikahan!A{g['row']}",
        })

    # ---- categories, vendors, packages, contacts (P13 §13)
    cat_id = {}
    for i, c in enumerate(cur["categories"]):
        cid = uid("category", c["key"])
        cat_id[c["key"]] = cid
        tiers = c.get("tiers") or [None, None, None]
        out["vendor_categories"].append({"id": cid, "key": c["key"], "name": c["name"], "budget_group": c["group"],
                                         "target_amount": c.get("target"), "tier_low": tiers[0], "tier_mid": tiers[1],
                                         "tier_high": tiers[2], "required": c["required"], "sort_order": i,
                                         "note": c.get("note")})
    exclusion_keys = ["vendor_meals", "overtime", "transport", "parkir", "access_fee", "corkage", "sound_power"]
    vid, pkid = {}, {}
    guest_by_name = {g["name"].lower(): g for g in out["guests"]}
    for v in cur["vendors"]:
        vid[v["key"]] = uid("vendor", v["key"])
        exc = {k: "belum_tahu" for k in exclusion_keys}
        exc.update(v.get("exclusions", {}))
        out["vendors"].append({
            "id": vid[v["key"]], "name": v["name"], "category_id": cat_id[v["category"]], "status": v["status"],
            "price_low": v.get("price_low"), "price_high": v.get("price_high"), "price_final": v.get("price_final"),
            "instagram": v.get("instagram"), "website": v.get("website"), "location": v.get("location"),
            "capacity": v.get("capacity"), "rating": None, "review_gazza": None, "review_puteri": None,
            "review_gazza_note": None, "review_puteri_note": None, "inclusions": None, "exclusions": None,
            "exclusions_check": exc, "terms": None, "labels": v.get("labels", []),
            "vault_note_path": v.get("vault_note_path"), "decided_on": v.get("decided_on"),
            "rejected_reason": None, "source_ref": v.get("vault_note_path") and f"vault:{v['vault_note_path']}",
        })
        for p in v.get("packages", []):
            pkid[(v["key"], p["key"])] = uid("package", v["key"], p["key"])
            out["vendor_packages"].append({
                "id": pkid[(v["key"], p["key"])], "vendor_id": vid[v["key"]], "name": p["name"], "price": p["price"],
                "price_unit": "flat", "pax_included": p.get("pax_included"), "extra_pax_price": p.get("extra_pax_price"),
                "covers": p["covers"], "inclusions": p.get("inclusions"), "valid_until": None,
                "notes": p.get("notes"), "needs_check": p.get("needs_check", False)})
        if v.get("guest") and v["guest"].lower() in guest_by_name:
            guest_by_name[v["guest"].lower()]["vendor_id"] = vid[v["key"]]
    for c in cur["contacts"]:
        out["contacts"].append({"id": uid("contact", c["vendor"], c["name"]), "name": c["name"],
                                "organization": c["organization"], "role_tags": c["role_tags"], "phone": c["phone"],
                                "email": None, "instagram": None, "vendor_id": vid[c["vendor"]], "guest_id": None,
                                "side": None, "is_day_of": c.get("is_day_of", False), "notes": None})

    # ---- scenario and budget lines (P14 §13.1)
    sid = uid("scenario", "opsi-a")
    out["scenarios"].append({"id": sid, "name": cur["scenario"]["name"], "description": None, "is_active": True,
                             "copied_from": None})
    line_id = {}
    for ln in cur["scenario"]["lines"]:
        line_id[ln["n"]] = uid("line", ln["n"])
        out["budget_lines"].append({
            "id": line_id[ln["n"]], "scenario_id": sid, "category_id": cat_id[ln["category"]], "label": ln["label"],
            "vendor_id": vid.get(ln.get("vendor")), "package_id": pkid.get((ln.get("vendor"), ln.get("package"))),
            "source": ln["source"], "amount": ln["amount"], "qty": 1, "payer": "tbd", "is_conditional": False,
            "condition_note": None, "needs_check": ln.get("needs_check", False), "notes": ln.get("notes"),
            "sort_order": ln["n"], "source_ref": f"sheet:Opsi A row {ln['n']}" if ln["n"] <= 14 else "estimate:Budget Notes"})

    # ---- savings (P15 §13)
    for i, (name, target) in enumerate(savings["tujuan"]):
        out["savings_goals"].append({"id": uid("goal", name), "name": name, "target_amount": target, "target_date": None,
                                     "priority": i + 1, "allocation_pct": None})
    for m in savings["monthly_report"]:
        period = m["month"] + "-01"
        gram = m["puteri_gram"]
        out["savings_deposits"].append({
            "id": uid("deposit", "puteri", m["month"]), "contributor": "puteri", "period_month": period,
            "deposit_date": m["date"], "currency": "EMAS" if gram else "IDR",
            "amount_original": gram if gram else m["puteri_idr"],
            "unit_price": (m["puteri_price_001g"] * 100) if m["puteri_price_001g"] else None,
            "amount_idr": m["puteri_idr"], "proof_attachment_id": None, "notes": None,
            "source_ref": f"sheet:Monthly Report {m['month']} Puteri"})
        out["savings_deposits"].append({
            "id": uid("deposit", "gazza", m["month"]), "contributor": "gazza", "period_month": period,
            "deposit_date": m["date"], "currency": "EUR", "amount_original": m["gazza_eur"],
            "unit_price": savings["eur_rate"]["value"], "amount_idr": m["gazza_idr"], "proof_attachment_id": None,
            "notes": m["gazza_proof_note"], "source_ref": f"sheet:Monthly Report {m['month']} Gazza"})
    for e in savings["pengeluaran"]:
        out["expenses"].append({
            "id": uid("expense", e["no"]), "date": "2026-07-20", "purpose": e["purpose"], "description": e["description"],
            "kind": e["kind"], "amount_idr": e["amount"], "currency_used": "EUR" if e["eur"] else None,
            "amount_original": e["eur"], "taken_from": "gazza", "owed_by": "gazza" if e["kind"] == "pinjaman" else None,
            "repaid_at": None, "vendor_payment_id": None,
            "category_id": cat_id["venue"] if e["kind"] == "pembayaran" else None,
            "proof_attachment_id": None, "source_ref": f"sheet:Pengeluaran!A{e['no'] + 1}"})

    # ---- payments (P14 §13.2), linked to expense 1
    for i, p in enumerate(cur["payments"]):
        pay_id = uid("payment", i)
        out["vendor_payments"].append({
            "id": pay_id, "vendor_id": vid[p["vendor"]], "budget_line_id": line_id[p["line"]], "kind": p["kind"],
            "label": p["label"], "amount": p["amount"], "due_date": p["due_date"], "status": p["status"],
            "paid_at": p.get("paid_at"), "paid_from": p.get("paid_from"),
            "expense_id": uid("expense", p["expense"]) if p.get("expense") else None, "notes": p.get("notes")})
        if p.get("expense"):
            for e in out["expenses"]:
                if e["id"] == uid("expense", p["expense"]):
                    e["vendor_payment_id"] = pay_id
                    e["category_id"] = None

    # ---- open questions, roles
    for i, q in enumerate(cur["open_questions"]):
        out["open_questions"].append({"id": uid("question", i), "question": q["question"], "impact": q.get("impact"),
                                      "impact_amount": q.get("impact_amount"), "owner": q["owner"],
                                      "status": q["status"], "answer": q.get("answer"),
                                      "answered_on": q.get("answered_on"), "due_date": None,
                                      "related_category_id": None, "related_workstream_id": None})
    task_by_title = {t["title"].lower(): t["id"] for t in out["tasks"]}
    for i, r in enumerate(cur["roles"]):
        out["roles"].append({"id": uid("role", r["name"]), "name": r["name"], "group": r["group"],
                             "side": r.get("side"), "contact_id": None,
                             "task_id": task_by_title.get((r.get("task") or "").lower()), "required": True,
                             "needed_by": None, "always_show": r.get("always_show", False), "notes": None,
                             "sort_order": i})

    # ---- reminder rules (P02 §4.21, 7 rules)
    rules = [("task_due", [3, 0], "08:00", "pic"), ("task_start", [0], "08:00", "pic"),
             ("task_overdue", [-1], "08:00", "pic"), ("payment_due", [14, 3, 0], "09:00", "payer"),
             ("deposit_monthly", [0, -3], "09:00", "contributor"), ("milestone", [7, 3, 1], "08:00", "both"),
             ("weekly_digest", [0], "08:00", "both")]
    for key, offsets, t, mode in rules:
        out["reminder_rules"].append({"id": uid("rule", key), "key": key, "enabled": True, "offsets_days": offsets,
                                      "send_time": t, "channels": ["push", "inbox"], "recipients_mode": mode})

    out["_meta"] = {"built_at": now, "source": "Google Sheets dump + curated.json", "profiles_by_person": pid}
    return out


def checks(s):
    """Import checks from the PRDs. Every line must say OK."""
    lk = {"pasti": 0, "mungkin": 0, "kayaknya_enggak": 0}
    for g in s["guests"]:
        lk[g["likelihood"]] += 1
    sides = {"gazza": 0, "bersama": 0, "puteri": 0}
    for g in s["guests"]:
        sides[g["side"]] += 1
    owners = {"gazza": 0, "puteri": 0, "berdua": 0}
    for t in s["tasks"]:
        owners[t["pic"]] = owners.get(t["pic"], 0) + 1
    dated = [t for t in s["tasks"] if t["start_date"] or t["deadline"] or t["deadline_follows_milestone"]]
    sheet_lines = [l for l in s["budget_lines"] if l["sort_order"] <= 14]
    dep = sum(d["amount_idr"] for d in s["savings_deposits"])
    exp = sum(e["amount_idr"] for e in s["expenses"])
    eur_held = sum(d["amount_original"] for d in s["savings_deposits"] if d["currency"] == "EUR") - 500
    gram = sum(d["amount_original"] for d in s["savings_deposits"] if d["currency"] == "EMAS")
    got = {
        "guests": len(s["guests"]),
        "pasti / mungkin / kayaknya enggak": [lk["pasti"], lk["mungkin"], lk["kayaknya_enggak"]],
        "side gazza / bersama / puteri": [sides["gazza"], sides["bersama"], sides["puteri"]],
        "guest groups": len(s["guest_groups"]),
        "workstreams": len(s["workstreams"]),
        "tasks": len(s["tasks"]),
        "tasks gazza / puteri / berdua": [owners["gazza"], owners["puteri"], owners["berdua"]],
        "tasks kelar": sum(t["status"] == "kelar" for t in s["tasks"]),
        "tasks with a period": sum(bool(t["start_date"]) for t in s["tasks"]),
        "tasks linked to Presentasi": sum(t["milestone_id"] == uid("milestone", "presentasi-1") for t in s["tasks"]),
        "tasks with the Presentasi deadline": sum(bool(t["deadline"]) and t["milestone_id"] == uid("milestone", "presentasi-1") for t in s["tasks"]),
        "tasks with any date": len(dated),
        "vendors": len(s["vendors"]),
        "booked vendors": sum(v["status"] == "booked" for v in s["vendors"]),
        "packages": len(s["vendor_packages"]),
        "budget lines": len(s["budget_lines"]),
        "Opsi A sheet lines sum": sum(l["amount"] for l in sheet_lines),
        "deposits": len(s["savings_deposits"]),
        "deposit book value": dep,
        "expenses": exp,
        "balance after expenses": dep - exp,
        "euro held": eur_held,
        "gold grams": gram,
        "roles": len(s["roles"]),
        "contacts": len(s["contacts"]),
    }
    # Expected values live in the git-ignored curated.json, since some are money (PRD 01 §6).
    expected = load("curated.json").get("expected_checks", {})
    want = [(label, got[label], expected.get(label)) for label in got]
    bad = 0
    for label, value, exp_v in want:
        ok = value == exp_v
        bad += not ok
        print(f"  {'OK  ' if ok else 'FAIL'} {label}: {value}" + ("" if ok else f"  (expected {exp_v})"))
    return bad


if __name__ == "__main__":
    snap = build()
    (DATA / "snapshot.json").write_text(json.dumps(snap, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Wrote {DATA / 'snapshot.json'}")
    failures = checks(snap)
    sys.exit(1 if failures else 0)
