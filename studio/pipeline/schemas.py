"""JSON schemas for each engine step's output, plus a small validator.

The same schema is sent to the API as `output_config.format` (api backend) and
used to check hand-written responses (manual backend).
"""

STR = {"type": "string"}
INT = {"type": "integer"}
NUM = {"type": "number"}


def obj(**props):
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


def arr(item):
    return {"type": "array", "items": item}


def enum(*values):
    return {"type": "string", "enum": list(values)}


SEED_KINDS = enum("conflict", "mystery", "counterintuitive", "fate", "cost", "causal_chain")
Q_KINDS = enum("main", "sub", "false_lead", "series")
SEG_KINDS = enum("hook", "story", "exposition", "reveal", "payoff", "cliffhanger")
FACT_STATUS = enum("verified", "recorded", "disputed", "to_check")
REVIEWERS = enum("picky_viewer", "logic_detective", "setup_accountant",
                 "series_editor", "overseas_viewer", "fact_checker")
SEVERITY = enum("high", "medium", "low")

PLAN = obj(
    seeds=arr(obj(id=STR, kind=SEED_KINDS, title=STR, facts=arr(STR), human_question=STR, score=INT)),
    spine_candidates=arr(obj(question=STR, why=STR, score=INT)),
    chosen_spine=STR,
    episodes=arr(obj(n=INT, title=STR, question=STR, core_truth=STR, seeds=arr(STR),
                     knowledge_points=arr(STR), cliffhanger=STR)),
    coverage=arr(obj(point=STR, episode=INT, as_answer_to=STR)),
)

OUTLINE = obj(
    core_truth=STR,
    template=STR,
    cold_open=obj(image=STR, paradox_or_stakes=STR, promise=STR),
    threads=arr(obj(id=STR, name=STR, role=STR)),
    layers=arr(obj(n=INT, name=STR, surface_belief=STR, reveal=STR, emotional_beat=STR)),
    questions=arr(obj(id=STR, text=STR, kind=Q_KINDS, strength=INT,
                      opens_in_layer=INT, answered_in_layer=INT, answer=STR)),
    setups=arr(obj(id=STR, plant=STR, payoff=STR)),
    hook_ladder=arr(obj(order=INT, hook_type=STR, line_idea=STR)),
)

SCRIPT = obj(
    title=STR,
    logline=STR,
    template=STR,
    questions=arr(obj(id=STR, text=STR, kind=Q_KINDS, strength=INT)),
    setups=arr(obj(id=STR, label=STR)),
    segments=arr(obj(
        id=STR, name=STR, layer=STR, thread=STR, kind=SEG_KINDS,
        visual=STR, narration=arr(STR),
        beat_label=STR, tension=INT,
        hook_types=arr(STR), reveals=arr(STR),
        opens=arr(STR), closes=arr(STR), plants=arr(STR), pays=arr(STR),
        end_hook=STR, churn_risk=NUM,
    )),
    callback=obj(opening_element=STR, ending_segment=STR),
    fact_flags=arr(obj(claim=STR, status=FACT_STATUS, source=STR)),
)

REVIEW = obj(
    reviews=arr(obj(reviewer=REVIEWERS,
                    issues=arr(obj(segment=STR, problem=STR, fix=STR, severity=SEVERITY)))),
    scores=obj(opening=INT, suspense=INT, clarity=INT, emotion=INT, credibility=INT, ending=INT),
    must_fix=arr(STR),
)

BY_STEP = {"plan": PLAN, "outline": OUTLINE, "draft": SCRIPT, "review": REVIEW, "revise": SCRIPT}

_PY = {"string": str, "integer": int, "number": (int, float), "array": list, "object": dict}


def validate(data, schema, path="$"):
    """Return a list of problems (empty = valid). Covers the subset used above."""
    errs = []
    t = schema.get("type")
    if t:
        wrong = not isinstance(data, _PY[t]) or (t in ("integer", "number") and isinstance(data, bool))
        if wrong:
            return [f"{path}: expected {t}, got {type(data).__name__}"]
    if "enum" in schema and data not in schema["enum"]:
        errs.append(f"{path}: {data!r} not in {schema['enum']}")
    if t == "object":
        for k in schema.get("required", []):
            if k not in data:
                errs.append(f"{path}: missing '{k}'")
        for k, v in data.items():
            if k in schema["properties"]:
                errs += validate(v, schema["properties"][k], f"{path}.{k}")
            elif schema.get("additionalProperties") is False:
                errs.append(f"{path}: unexpected '{k}'")
    if t == "array":
        for i, v in enumerate(data):
            errs += validate(v, schema["items"], f"{path}[{i}]")
    return errs
