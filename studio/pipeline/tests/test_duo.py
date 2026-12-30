"""Two people in one shot: what cards._duo makes of the acts, and what it refuses."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
import cards  # noqa: E402

WHO = [{"costume": "a"}, {"costume": "b"}]
duo = lambda *acts: cards._duo({"who": WHO, "acts": [dict(a) for a in acts]}, 0)   # noqa: E731


def refused(word, *acts):
    try:
        duo(*acts)
    except RuntimeError as e:
        assert word in str(e), e
        print(f"✔ refused: {word}")
    else:
        raise AssertionError(f"not refused: {word}")


a, b = duo({"do": "hand-over", "secs": 3.4}, {"do": "hug", "swap": True, "secs": 4.4})
assert [x["acts"][0]["do"] for x in (a, b)] == ["hand-over.a", "hand-over.b"]
assert [x["acts"][1]["do"] for x in (a, b)] == ["hug.b", "hug.a"], "swap"
a, b = duo({"do": "support", "go": [0, 3], "move": 6, "secs": 6}, {"do": "support", "secs": 3})
assert a["acts"][0]["go"] == [0, 3] and b["acts"][0]["go"] == [0, -3], "side by side, the same way"
assert a["acts"][1]["_pace"] == [0, 3] and "go" not in a["acts"][1], "stopped, and still looking ahead"
refused("停在原地", {"do": "support", "go": [0, 3], "secs": 6}, {"do": "hug", "secs": 4})
refused("走开了", {"do": ["stand", "stand"], "go": [[0, -3], [0, 0]], "secs": 3}, {"do": "hug", "secs": 4})
print("all passed")
