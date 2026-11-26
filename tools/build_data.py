"""원본 JSON과 이미지를 docs/ 아래 정적 파일로 바꾼다.

file:// 로 열어도 동작하도록 fetch 대신 <script>로 읽는 data/*.js 를 만든다.
사용법: python tools/build_data.py <operators 폴더> <saju-data 폴더> [<tarot_data 폴더>]
      python tools/build_data.py omikuji   ← 오미쿠지만(tools/data/omikuji.json → docs/data/omikuji.js)
      python tools/build_data.py santong   ← 산통점만(tools/data/santong.json → docs/data/santong.js)
"""
import json
import shutil
import sys
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "docs"

# 한정 헤드헌팅 전용 오퍼레이터(영문 이름 → 시리즈). 일반 풀에서 빠진다.
# 출처: Arknights Terra Wiki 'Limited Operators' (2026-11 확인)
LIMITED_SERIES = {
    "celebration": ["W", "Rosmontis", "Skadi the Corrupting Heart", "Nearl the Radiant Knight",
                    "Specter the Unchained", "Texas the Omertosa", "Muelsyse", "Virtuosa",
                    "Wiš'adel", "Lappland the Decadenza", "Exusiai the New Covenant",
                    "SilverAsh the Reignfrost", "Kal'tsit Esperanta", "Kal'tsit·Esperanta", "Talulah"],
    "carnival": ["Ch'en the Holungday", "Gavial the Invincible", "Eyjafjalla the Hvít Aska",
                 "Pepe", "Hoshiguma the Breacher", "Angelina the Mellow Wish"],
    "festival": ["Nian", "Dusk", "Ling", "Chongyue", "Shu", "Yu", "Wang"],
}


def build_operators(src: Path):
    series_of = {name: s for s, names in LIMITED_SERIES.items() for name in names}
    out_img = DOCS / "images" / "ops"
    out_img.mkdir(parents=True, exist_ok=True)
    operators = []
    for file_name, server in (("operators_global.json", "global"), ("operators_cn_only.json", "cn_only")):
        for op in json.loads((src / file_name).read_text(encoding="utf-8")):
            image = src / "images" / server / op["position"] / f"{op['id']}.png"
            if image.exists():
                shutil.copyfile(image, out_img / f"{op['id']}.png")
            detail = op.get("faction_detail") or {}
            operators.append({
                "id": op["id"],
                "ko": op["name"]["ko"], "en": op["name"]["en"],
                "rarity": op["rarity"], "position": op["position"],
                "faction": op["faction"],
                # 소속 필터는 국가·그룹·팀 어느 것으로 골라도 걸리게 모두 담는다
                "factions": sorted({v for v in (op["faction"], detail.get("nation"),
                                               detail.get("group"), detail.get("team")) if v}),
                "race": op.get("race") or "미확인",
                "gender": op.get("gender") if op.get("gender") in ("남", "여") else "기타",
                "collab": bool(op.get("collab")),
                "server": server,
                "limited": series_of.get(op["name"]["en"]),
                "img": image.exists(),
            })
    write_js("operators.js", "ARK_OPERATORS", operators)
    return len(operators)


def build_saju(src: Path):
    def load(name):
        return json.loads((src / "json" / name).read_text(encoding="utf-8"))

    core = load("saju_core.json")
    interp = load("saju_interpretation.json")
    extra = load("saju_extra.json")
    data = {
        "elementsInfo": core["elements"]["info"],
        "cities": core["time_correction"]["cities"],
        "dstTransitions": core["time_correction"]["daylight_saving_korea"]["transitions"],
        "jeolgi": load("jeolgi_1900_2100.json")["years"],
        "lunarMonths": load("lunar_calendar_1900_2100.json")["months"],
        "ilju": load("ilju_60.json")["ilju"],
        "dayMaster": interp["day_master"],
        "tenGods": interp["ten_gods"],
        "twelveStages": interp["twelve_stages"],
        "elementBalance": interp["element_balance"]["texts"],
        "zodiac": interp["zodiac"],
        "sinsalText": interp["sinsal"],
        "gyeokgukMeaning": extra["gyeokguk"]["meaning"],
        "sinsalRules": load("saju_relations_sinsal.json")["sinsal"],
        "relationText": interp["relations"],
        "vtuber": load("vtuber_rp_saju.json"),
        "samjaeTable": extra["samjae"]["table"],
        "disclaimer": interp["meta"]["disclaimer"],
        # 궁합 규칙·점수·문구. 숫자를 바꾸면 사이트 궁합 점수도 바뀐다(tools/data/gunghap-data.json)
        "gunghap": json.loads((Path(__file__).parent / "data" / "gunghap-data.json").read_text(encoding="utf-8")),
    }
    write_js("saju.js", "SAJU_DATA", data)


def write_js(file_name, global_name, value):
    out = DOCS / "data"
    out.mkdir(parents=True, exist_ok=True)
    body = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    (out / file_name).write_text(f"window.{global_name}={body};\n", encoding="utf-8")


def build_tarot(src: Path):
    def load(name):
        return json.loads((src / "json" / name).read_text(encoding="utf-8"))

    cards = load("tarot_cards.json")
    for card in cards:
        card.pop("image", None)  # 이미지 경로는 자리만 잡힌 값이라 쓰지 않는다(카드 앞면은 CSS로 그림)
    write_js("tarot.js", "TAROT_DATA", {"cards": cards, "suits": load("suits.json"), "spreads": load("spreads.json")})
    return len(cards)


def build_omikuji():
    """오미쿠지 7단계·12항목·문구·행운 아이템. 확률(weight)은 합이 100이어야 한다."""
    data = json.loads((Path(__file__).parent / "data" / "omikuji.json").read_text(encoding="utf-8"))
    total = sum(level["weight"] for level in data["levels"])
    assert total == 100, f"오미쿠지 weight 합이 {total}입니다(100이어야 함)"
    for level in data["levels"]:
        for cat in data["categories"]:
            assert cat["id"] in data["messages"][level["id"]], f"문구 없음: {level['id']}/{cat['id']}"
    write_js("omikuji.js", "OMIKUJI_DATA", data)
    return len(data["levels"])


def build_santong():
    """산통점(주역 64괘·384효). 상괘·하괘 조합 64개와 변괘가 맞는지 확인하고 내보낸다."""
    data = json.loads((Path(__file__).parent / "data" / "santong.json").read_text(encoding="utf-8"))
    data.pop("method", None)  # 점치는 방법 설명은 화면 문구로 대신한다
    hexes = {h["number"]: h for h in data["hexagrams"]}
    trig = {t["number"]: t for t in data["trigrams"]}
    assert len(hexes) == 64 and len(data["lookup"]) == 64, "64괘·조합 64개가 아닙니다"
    for key, num in data["lookup"].items():
        up, low = map(int, key.split("-"))
        h = hexes[num]
        assert (h["upperTrigram"], h["lowerTrigram"]) == (up, low), f"lookup {key} → {num} 불일치"
        assert h["lines"] == trig[low]["lines"] + trig[up]["lines"], f"{num}괘 효 모양 불일치"
        assert len(h["changingLines"]) == 6
        for line in h["changingLines"]:
            changed = hexes[line["changedHexagram"]]["lines"]
            diff = [i for i in range(6) if changed[i] != h["lines"][i]]
            assert diff == [line["position"] - 1], f"{num}괘 {line['position']}효 변괘 불일치"
    write_js("santong.js", "SANTONG_DATA", data)
    return len(hexes)


if __name__ == "__main__":
    if sys.argv[1:] == ["santong"]:
        print("santong:", build_santong())
        sys.exit(0)
    if sys.argv[1:] == ["omikuji"]:
        print("omikuji:", build_omikuji())
        sys.exit(0)
    print("omikuji:", build_omikuji())
    print("santong:", build_santong())
    ops_dir, saju_dir = Path(sys.argv[1]), Path(sys.argv[2])
    print("operators:", build_operators(ops_dir))
    build_saju(saju_dir)
    print("saju: ok")
    if len(sys.argv) > 3:
        print("tarot:", build_tarot(Path(sys.argv[3])))
