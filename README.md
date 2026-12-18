# 앤스 실험실

명일방주 랜덤 편성 · 헤드헌팅 시뮬레이터 · 사주 · 타로 · 오미쿠지 · 산통점 · 추첨기(룰렛/가라폰/슬롯머신/핀볼) · 게임(증강 체스/증강 장기/오셀로/블랙잭/타일 러미, 컴퓨터 대전) · 가챠 시뮬레이터(명조/스타레일/엔드필드)을 담은 정적 사이트.
외부 라이브러리·폰트 없이 동작하고, `docs/index.html`을 그냥 열어도(file://) 돌아간다.

## GitHub Pages 배포
1. 이 폴더를 저장소에 올린다.
2. Settings → Pages → Source: `Deploy from a branch`, Branch: `main`, 폴더: `/docs`.
3. `https://<아이디>.github.io/<저장소>/` 로 접속.

## 구조
```
docs/
  index.html ark.html gacha.html saju.html group.html(단체 궁합) tarot.html omikuji.html santong.html draw.html
  csv.html  ← CSV 편집기(값만 편집, 수식 없음) js/csv-core.js(읽기·쓰기) csv-app.js(화면)
  chess.html janggi.html othello.html blackjack.html  ← 게임(컴퓨터 대전), 로직은 js/*-core.js, 공용 스타일 css/games.css
  rummy.html  ← 타일 러미(4인, 컴퓨터 3명) js/rummy-core.js(규칙·컴퓨터) rummy-app.js(화면)
  gachasim.html  ← 가챠 시뮬레이터(명조·스타레일·엔드필드, 캐릭터/장비 배너) js/gachasim-core.js(확률·천장) gachasim-app.js(화면)
             augment-core.js / augment-ui.js: 증강(말 능력·칸 효과) 규칙과 화면, 체스·장기 공용
  css/       style.css(공통) + 페이지별
  js/        common.js(난수·DOM·저장) snapshot.js(결과 → PNG 이미지 저장)
             saju-explain.js(사주 계산·궁합 쉬운 풀이, 사주·단체 궁합 화면 공용)
             *-core.js  순수 로직(node로 테스트)   *-app.js  화면
             draw-engines.js(룰렛·슬롯·가라폰·캡슐뽑기) draw-pinball.js(물리·순위) draw-pinball-maps.js(맵 8개) draw-ladder.js(사다리·제비) draw-parse.js(txt/csv/xlsx)
  data/      operators.js, saju.js, tarot.js, omikuji.js, santong.js  ← tools/build_data.py 가 만든다
  images/ops/ 오퍼레이터 아이콘
tools/       build_data.py, gen_saju_ref.py(사주 기준값 생성), data/gunghap-data.json(궁합 규칙·점수·문구), data/omikuji.json(오미쿠지 단계·확률·문구), data/santong.json(주역 64괘·384효)
tests/       node:test (node --test tests/*.test.js)
```

## 데이터 다시 만들기
```
python tools/build_data.py <arknights_operators 폴더> <saju-data 폴더> <tarot_data 폴더>
```
오미쿠지만 다시 만들 때는 `python tools/build_data.py omikuji` (확률은 tools/data/omikuji.json의 weight, 합 100).
산통점만 다시 만들 때는 `python tools/build_data.py santong` (상괘·하괘 조합과 변괘가 맞는지 검사한다).
한정 오퍼레이터 목록은 `build_data.py`의 `LIMITED_SERIES`에서 고친다(새 한정이 나오면 추가).

## 메모
- 헤드헌팅: 6★2%·5★8%·4★50%·3★40%, 50회 이후 회당 +2%, 첫 10회 5★ 보장, 일반 150/300회 픽업 보장, 한정 35/35/30(이전 한정 5배)·300회 교환.
  풀은 글로벌 3~6★에서 콜라보·한정을 뺀 목록이라, 배포·상점 전용 오퍼레이터가 섞일 수 있다.
- 궁합 점수를 바꾸려면 tools/data/gunghap-data.json의 숫자·문구를 고치고 build_data.py를 다시 돌린다.
- 사주: 파이썬 참조 구현(saju_calc.py, analysis.py)과 400개 시각에서 결과가 같은지 테스트한다.
- 핀볼 맵 추가: draw-pinball-maps.js의 MAPS에 build()를 하나 더 넣는다. tests/pinball.test.js가 '끝까지 도착하는지'를 자동으로 검사한다.
- xlsx는 브라우저 내장 DecompressionStream으로 직접 푼다. 옛 .xls는 지원하지 않는다.
