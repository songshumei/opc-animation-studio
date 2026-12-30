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


def climbs(word, person, alone=True):
    try:
        cards._climbs(person, "x", alone)
    except RuntimeError as e:
        assert word and word in str(e), e
        print(f"✔ refused: {word}")
    else:
        assert not word, f"not refused: {word}"


L = cards._duo({"who": [*WHO, {"costume": "c"}], "acts": [{"do": "stretcher", "go": [0, 3], "secs": 6, "face": ["哀", "怒", "怒"]}, {"do": "stretcher", "secs": 3}]}, 0)
assert [x["acts"][0]["gait"][-1] for x in L] == ["a", "b", "c"] and [x["acts"][0]["go"][1] for x in L] == [3, -3, 3] and [x["turn"] for x in L] == [0, 180, 360]
refused("要三个人", {"do": "stretcher", "secs": 3})
climbs("", {"mount": "horse", "coat": "black", "acts": [{"go": [0, 9], "move": 2}, {"horse": "rear"}, {"do": "command"}, {"arms": "wave"}]})
climbs("毛色", {"mount": "horse", "coat": "pink"})
climbs("骑着马", {"mount": "horse", "acts": [{"do": "sit"}]})
climbs("", {"mount": "horse", "acts": [{"go": [0, 2]}, {"horse": "mount"}, {"go": [0, 9]}, {"horse": "dismount"}, {"do": "bow"}, {"go": [0, 2], "gait": "walk"}]})
climbs("已经在马上", {"mount": "horse", "acts": [{"horse": "mount"}, {"horse": "mount"}]})
climbs("只能上一次", {"mount": "horse", "acts": [{"horse": "dismount"}, {"horse": "mount"}]})
climbs("不在马上", {"mount": "horse", "acts": [{"horse": "dismount"}, {"horse": "rear"}]})
climbs("至少要", {"mount": "horse", "acts": [{"horse": "mount", "secs": 1}]})
climbs("get-up", {"mount": "horse", "acts": [{"horse": "fall"}, {"do": "bow"}]})
up = {"mount": "horse", "acts": [{"horse": "fall"}, {}, {"do": "get-up", "secs": 5}, {"do": "stand"}, {"go": [1, 0], "gait": "limp"}]}
climbs("", up)
assert [a.get("_on") for a in up["acts"]] == [2, 2, 3, 3, 3] and up["acts"][2]["_up"], "up again where they fell"
climbs("只能上一次", {"mount": "horse", "acts": [{"horse": "fall"}, {"do": "get-up"}, {"horse": "mount"}]})
climbs("", {"acts": [{"gait": "ladder", "steps": 5}, {"do": "fall-off"}, {"do": "fall-off"}, {"do": "get-up"}, {"do": "bow"}]})
climbs("", {"on": "wall", "up": 4, "acts": [{"do": "peer"}, {"go": [1, 0]}, {"do": "wall-fall"}, {"do": "wall-fall"}, {"do": "get-up"}]})
climbs("", {"acts": [{"do": "shoot", "secs": 4, "reach": 20}, {"do": "fall", "secs": 2, "arrow": [0.1, {"at": 0.4, "from": 30}]}]})
climbs("第几秒中箭", {"acts": [{"do": "fall", "secs": 2, "arrow": 3}]})
climbs("reach", {"acts": [{"do": "bow", "secs": 2, "reach": 20}]})
climbs("墙头边上", {"acts": [{"do": "wall-fall"}]})
climbs("墙头边上", {"on": "wall", "acts": [{"go": [0, 1]}, {"do": "wall-fall"}]})
climbs("摔在地上", {"on": "wall", "acts": [{"do": "wall-fall"}, {"do": "bow"}]})
climbs("不能骑马", {"on": "wall", "mount": "horse"})
climbs("往上爬", {"acts": [{"gait": "ladder"}, {"do": "fall-off"}]})
climbs("摔在地上", {"acts": [{"gait": "ladder", "steps": 5}, {"do": "fall-off"}, {"do": "bow"}]})
climbs("", {"acts": [{"gait": "ladder", "steps": 5}, {"do": "climb-over"}, {"do": "cheer"}]})
climbs("climb-over", {"acts": [{"do": "climb-over"}]})
L = cards._duo({"who": WHO, "acts": [{"do": "piggyback-up", "secs": 3.1}, {"do": "piggyback", "go": [0, 3], "secs": 5}, {"do": "piggyback-down", "secs": 3.1}, {"do": "talk"}]}, 0)
assert [a.get("_tied") for a in L[0]["acts"]] == [True, None, True, None] and "_step" not in L[0]["acts"][2]
refused("背上", {"do": "talk"}, {"do": "piggyback", "secs": 3})
refused("放下", {"do": "piggyback-up", "secs": 3.1}, {"do": "talk"})
climbs("骑着马", {"mount": "horse", "acts": [{"gait": "run", "go": [0, 3]}]})
climbs("没有骑马", {"acts": [{"horse": "rear"}]})
climbs("", {"acts": [{"gait": "stairs-up", "steps": 6}, {"arms": "wave"}, {"gait": "stairs-down", "steps": 6}]})
climbs("几级", {"acts": [{"gait": "stairs-up", "go": [0, 3]}]})
climbs("还在梯子上", {"acts": [{"gait": "ladder", "steps": 5}, {"do": "stand"}]})
climbs("leaders", {"acts": [{"gait": "ladder", "steps": 5}]}, alone=False)
p = cards._acting({"leaders": [{"costume": "a", "acts": [{"do": "stand"}]}]})
assert p["n"] == 0, "no army unless there is a word about one"


def placed(place, *people):
    n = []
    cards._inside({"_place": next(p for p in cards.lib("places").values() if p["zh"] == place), "leaders": list(people)}, n)
    return " ".join(n)


assert not placed("战国·朝堂", {"x": 0, "z": -6.6}, {"x": 1, "z": 0, "turn": 180, "acts": [{"go": [0, 2]}]})
assert "墙外" in placed("战国·朝堂", {"turn": 90, "acts": [{"go": [0, 12]}]})
assert not placed("战国·朝堂", {"acts": [{"go": [0, 12]}]}), "out by the door"
assert "台上的案" in placed("战国·朝堂", {"x": 0, "z": -5.5})
assert "书案" in placed("汉·书房", {"x": 0.2, "z": 0, "turn": 180, "acts": [{"go": [0, 2.8]}]})
assert "摊子" in placed("古代·市集", {"turn": 180, "acts": [{"go": [0, 5]}]})
assert "沟里" in placed("古代·街巷", {"turn": 180, "acts": [{"go": [0, 4]}]})
assert not placed("古代·街巷", {"z": -0.6, "turn": 90, "acts": [{"go": [0, 9]}]})
assert not placed("现代·街道", {"turn": 180, "acts": [{"go": [0, 5]}]})
print("✔ rooms and streets")
three = lambda *acts: cards._duo({"who": [*WHO, {"costume": "c"}], "acts": [dict(a) for a in acts]}, 0)   # noqa: E731
L = three({"do": "stretcher-up", "secs": 2.8}, {"do": "stretcher", "go": [0, 2], "secs": 4}, {"do": "stretcher-down", "secs": 2.8})
assert [x["acts"][0]["do"] for x in L] == ["stretcher-up.a", "stretcher-up.b", "stretcher-up.c"] and all(x["acts"][2]["_tied"] for x in L)
L = three({"do": "stretcher-load", "secs": 6.9}, {"do": "stretcher-up", "secs": 2.6}, {"do": "stretcher", "secs": 3})
assert [a.get("do") for a in L[1]["acts"]] == ["stretcher-load.b", "stretcher-up.b", "stand"]
for word, acts in (("只能接 stretcher-up", [{"do": "stretcher-load"}, {"do": "stretcher"}]), ("第一段", [{"do": "stretcher", "go": [0, 2]}, {"do": "stretcher-up"}]), ("最后一段", [{"do": "stretcher-down"}, {"do": "stretcher"}]), ("turn", [{"do": "stretcher-up"}, {"do": "stretcher", "go": [2, 0]}])):
    try:
        three(*acts)
    except RuntimeError as e:
        assert word in str(e), e
        print(f"✔ refused: {word}")
    else:
        raise AssertionError(f"not refused: {word}")
print("all passed")
