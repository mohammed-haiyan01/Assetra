from typing import Any, Dict, List


TIME_ROI_DISCLAIMER = (
    "Time ROI is a simplified productivity metric and does not represent financial return."
)

SEED_TIME_ACTIVITIES: List[Dict[str, Any]] = [
    {
        "name": "Coding",
        "hours": 10.0,
        "output_count": 8.0,
        "output_unit": "tasks",
        "color": "#10B981",
    },
    {
        "name": "Learning",
        "hours": 6.0,
        "output_count": 4.0,
        "output_unit": "topics",
        "color": "#34D399",
    },
    {
        "name": "Meetings",
        "hours": 8.0,
        "output_count": 2.0,
        "output_unit": "tasks",
        "color": "#F59E0B",
    },
    {
        "name": "Social Media",
        "hours": 7.0,
        "output_count": 0.0,
        "output_unit": "output",
        "color": "#64748B",
    },
    {
        "name": "Entertainment",
        "hours": 5.0,
        "output_count": 0.0,
        "output_unit": "output",
        "color": "#475569",
    },
]

# Normalized weekday distribution weights (sum to 1.0) so weekly trend totals match activity totals
_WEEKLY_PROD_WEIGHTS = [0.16, 0.18, 0.17, 0.16, 0.15, 0.10, 0.08]
_WEEKLY_NONPROD_WEIGHTS = [0.10, 0.11, 0.12, 0.11, 0.14, 0.21, 0.21]
_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def compute_output_per_hour(hours: float, output_count: float) -> float:
    """Compute measurable output per hour invested."""
    if hours <= 0:
        return 0.0
    return round(float(output_count) / float(hours), 2)


def compute_time_shares_pct(hours_list: List[float]) -> List[float]:
    """Compute percentage shares summing to 100.0% when total hours > 0."""
    total = sum(max(0.0, float(h)) for h in hours_list)
    if total <= 0 or not hours_list:
        return [0.0 for _ in hours_list]

    shares = [round((max(0.0, float(h)) / total) * 100.0, 2) for h in hours_list]
    diff = round(100.0 - sum(shares), 2)
    if diff != 0.0:
        max_idx = max(range(len(hours_list)), key=lambda i: hours_list[i])
        shares[max_idx] = round(shares[max_idx] + diff, 2)
    return shares


def build_ai_productivity_insight(enriched: List[Dict[str, Any]], summary: Dict[str, Any]) -> str:
    """Generate a data-driven productivity insight sentence from current activity metrics."""
    if not enriched or summary["total_hours"] <= 0:
        return "Add tracked activities with hours and measurable output to generate productivity insights."

    productive = [a for a in enriched if a["output_count"] > 0]
    non_productive = [a for a in enriched if a["output_count"] <= 0]

    parts: List[str] = []
    if productive:
        top = max(productive, key=lambda a: (a["output_per_hour"], a["output_count"], a["hours"]))
        out_num = int(top["output_count"]) if float(top["output_count"]).is_integer() else top["output_count"]
        parts.append(
            f"Your highest-output activity this week was {top['name']} ({out_num} {top['output_unit']}, {top['output_per_hour']} {top['output_unit']}/hour)."
        )

        others = [a for a in productive if a["name"] != top["name"]]
        if others:
            lowest_eff = min(others, key=lambda a: (a["output_per_hour"], -a["time_share_pct"]))
            share_rounded = round(lowest_eff["time_share_pct"])
            parts.append(
                f"{lowest_eff['name']} used {share_rounded}% of your time but produced fewer measurable outcomes ({lowest_eff['output_per_hour']} {lowest_eff['output_unit']}/hour)."
            )
    else:
        parts.append(
            f"None of your {summary['total_hours']}h of tracked activities recorded measurable output this week (0.0% Time ROI)."
        )

    if non_productive:
        np_hours = summary["non_productive_hours"]
        np_share = round((np_hours / summary["total_hours"]) * 100) if summary["total_hours"] > 0 else 0
        names = " & ".join(a["name"] for a in non_productive[:2])
        parts.append(
            f"Zero-output activities ({names}) accounted for {np_hours}h ({np_share}% of tracked time)."
        )

    return " ".join(parts)


def compute_weekly_trend(
    productive_hours: float, non_productive_hours: float, total_output: float
) -> List[Dict[str, Any]]:
    """Build a 7-day weekly trend aligned to exact total productive/non-productive hours and outputs."""
    trend: List[Dict[str, Any]] = []
    for idx, day in enumerate(_WEEKDAYS):
        pw = _WEEKLY_PROD_WEIGHTS[idx]
        npw = _WEEKLY_NONPROD_WEIGHTS[idx]
        p_hr = round(productive_hours * pw, 2)
        np_hr = round(non_productive_hours * npw, 2)
        tot_hr = round(p_hr + np_hr, 2)
        out_cnt = round(total_output * pw, 2)
        roi = round((p_hr / tot_hr) * 100.0, 1) if tot_hr > 0 else 0.0
        trend.append(
            {
                "day": day,
                "productive_hours": p_hr,
                "non_productive_hours": np_hr,
                "total_hours": tot_hr,
                "output_count": out_cnt,
                "time_roi_pct": roi,
            }
        )
    return trend


def compute_time_roi_dashboard(activities: List[Any]) -> Dict[str, Any]:
    """Compute complete Time ROI and Productivity metrics from activity rows or dicts."""
    normalized: List[Dict[str, Any]] = []
    for idx, raw in enumerate(activities):
        if isinstance(raw, dict):
            item_id = int(raw.get("id", idx + 1))
            name = str(raw["name"])
            hours = max(0.0, float(raw["hours"]))
            output_count = max(0.0, float(raw.get("output_count", 0.0)))
            output_unit = str(raw.get("output_unit", "tasks") or "output")
            color = str(raw.get("color") or ("#10B981" if output_count > 0 else "#64748B"))
        else:
            item_id = int(raw.id)
            name = str(raw.name)
            hours = max(0.0, float(raw.hours))
            output_count = max(0.0, float(raw.output_count))
            output_unit = str(raw.output_unit or "output")
            color = str(raw.color or ("#10B981" if output_count > 0 else "#64748B"))

        is_productive = bool(output_count > 0)
        normalized.append(
            {
                "id": item_id,
                "name": name,
                "hours": round(hours, 2),
                "output_count": round(output_count, 2),
                "output_unit": output_unit,
                "output_per_hour": compute_output_per_hour(hours, output_count),
                "is_productive": is_productive,
                "color": color,
            }
        )

    shares = compute_time_shares_pct([a["hours"] for a in normalized])
    for i, share in enumerate(shares):
        normalized[i]["time_share_pct"] = share

    total_hours = round(sum(a["hours"] for a in normalized), 2)
    productive_hours = round(sum(a["hours"] for a in normalized if a["is_productive"]), 2)
    non_productive_hours = round(total_hours - productive_hours, 2)
    total_output = round(sum(a["output_count"] for a in normalized), 2)
    time_roi_pct = round((productive_hours / total_hours) * 100.0, 1) if total_hours > 0 else 0.0
    overall_oph = round(total_output / total_hours, 2) if total_hours > 0 else 0.0

    summary = {
        "total_hours": total_hours,
        "productive_hours": productive_hours,
        "non_productive_hours": non_productive_hours,
        "time_roi_pct": time_roi_pct,
        "total_output": total_output,
        "overall_output_per_hour": overall_oph,
        "disclaimer": TIME_ROI_DISCLAIMER,
    }

    top_productive = sorted(
        [a for a in normalized if a["is_productive"]],
        key=lambda a: (a["output_per_hour"], a["output_count"], a["hours"]),
        reverse=True,
    )

    # Low-output activities: zero-output activities first, plus any positive activity below average efficiency
    low_output = sorted(
        [
            a
            for a in normalized
            if (not a["is_productive"]) or (a["output_per_hour"] < overall_oph)
        ],
        key=lambda a: (a["output_per_hour"], a["output_count"], -a["hours"]),
    )

    weekly_trend = compute_weekly_trend(productive_hours, non_productive_hours, total_output)
    ai_insight = build_ai_productivity_insight(normalized, summary)

    return {
        "activities": normalized,
        "summary": summary,
        "top_productive_activities": top_productive,
        "low_output_activities": low_output,
        "weekly_trend": weekly_trend,
        "ai_insight": ai_insight,
    }
