// CSV 편집기 읽기·쓰기 테스트.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const X = require(path.join(__dirname, "..", "docs", "js", "csv-core.js"));

test("CSV: 따옴표·쉼표·줄바꿈·\"\"가 든 칸을 읽고, 줄마다 칸 수를 맞춘다", () => {
  const text = '\ufeff이름,메모,점수\r\n"홍, 길동","줄1\n줄2",90\r\n"말 ""따옴표""",,\n짧은줄';
  assert.deepEqual(X.parse(text), [
    ["이름", "메모", "점수"],
    ["홍, 길동", "줄1\n줄2", "90"],
    ['말 "따옴표"', "", ""],
    ["짧은줄", "", ""],
  ]);
  assert.deepEqual(X.parse(""), [[""]]);
});

test("CSV: 구분자 추측(쉼표·탭·세미콜론)", () => {
  assert.equal(X.detectDelimiter("a,b,c\n1,2,3"), ",");
  assert.equal(X.detectDelimiter("a\tb\tc\n1\t2\t3"), "\t");
  assert.equal(X.detectDelimiter('a;"b,c";d\n1;2;3'), ";");
});

test("CSV: 쓰기 후 다시 읽으면 같고, 끝의 빈 행·열은 잘린다", () => {
  const rows = [["a", "b,c", ""], ['"q"', "x\ny", ""], ["", "", ""]];
  const text = X.stringify(rows);
  assert.equal(text, 'a,"b,c"\r\n"""q""","x\ny"');
  assert.deepEqual(X.parse(text), [["a", "b,c"], ['"q"', "x\ny"]]);
  assert.equal(X.stringify([["1", "2"]], "\t"), "1\t2");
});

test("CSV: 열 이름", () => {
  assert.deepEqual([0, 25, 26, 27, 701, 702].map(X.colName), ["A", "Z", "AA", "AB", "ZZ", "AAA"]);
});
