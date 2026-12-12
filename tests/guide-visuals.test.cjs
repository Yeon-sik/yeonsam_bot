const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const lethal = require("../docs/games/LethalCompany/LethalCompany.json");
const repo = require("../docs/games/REPO/REPO.json");
const script = path.resolve(__dirname, "../docs/assets/guide-visuals.js");
const { buildGuideVisuals, parseSpawnRate, parseMonsterHp } = vm.runInNewContext(
    readFileSync(script, "utf8") + "\n;({ buildGuideVisuals, parseSpawnRate, parseMonsterHp })",
    {}, { filename: script }
);

test("구역별 기본 출현 비율은 0~100 범위에서 원문의 소수 자릿수를 유지한다", () => {
    for (const [zone, label, value] of [
        ["실내", "25.33%", 25.33], ["외부", "45.00%", 45],
        ["외부", "0.52%", 0.52], ["실내", "7.5%", 7.5],
        ["실내", "0%", 0], ["외부", "100%", 100],
    ]) {
        const result = parseSpawnRate(`${zone} 기본 ${label}`);
        assert.equal(result.zone, zone);
        assert.equal(result.value, value);
        assert.equal(result.label, label);
    }
    for (const invalid of [
        undefined, null, "", "25%", "실내 기본", "실외 추정 50%", "실내 기본 12",
        "외부 기본 -1%", "실내 기본 100.01%", "실내 기본 15%~20%", "실내 기본 10% (미확인)",
    ]) {
        assert.equal(parseSpawnRate(invalid), null, String(invalid));
    }
});

test("달 11곳의 38개 출현 항목을 영문명으로 이미지가 있는 몬스터 14종과 연결한다", () => {
    const index = buildGuideVisuals(lethal.guides);
    const maps = lethal.guides.find(topic => topic.id === "maps");
    const moons = maps.groups.flatMap(group => group.entries);
    const names = new Set();
    let count = 0;
    assert.equal(moons.length, 11);
    for (const moon of moons) {
        for (const spawn of moon.spawnMonsters) {
            const monster = index.byName.get(spawn.name);
            assert.ok(monster?.image, spawn.name);
            assert.ok(parseSpawnRate(spawn.chance), spawn.chance);
            const rows = index.byMonster.get(monster.id);
            assert.equal(rows.filter(row => row.moon === moon && row.spawn === spawn).length, 1);
            names.add(monster.name);
            count++;
        }
    }
    assert.equal(count, 38);
    assert.equal(names.size, 14);
    assert.equal([...index.byMonster.values()].flat().length, count);
});

test("이미지가 없는 몬스터도 연결하고 한국어 이름만 같은 미등록 항목은 건너뛴다", () => {
    const monster = { id: "example", name: "Example", nameKr: "예시 (별칭)" };
    const known = { name: "Example", nameKr: "예시", chance: "실내 기본 10%" };
    const unknown = { name: "Other", nameKr: monster.nameKr, chance: "실내 기본 20%" };
    const moon = { id: "moon", spawnMonsters: [known, unknown] };
    const index = buildGuideVisuals([
        { id: "monsters", monsters: [monster] },
        { id: "maps", groups: [{ entries: [moon] }] },
    ]);
    assert.equal(index.byName.get(monster.name), monster);
    assert.equal([...index.byMonster.values()].flat().length, 1);
    assert.equal(index.byMonster.get(monster.id)[0].spawn, known);
    assert.equal(index.hpScale, 0);
});

test("리썰 컴퍼니의 조건부 횟수와 무효 표기를 HP로 해석하지 않는다", () => {
    const monsters = lethal.guides.find(topic => topic.id === "monsters").monsters;
    for (const monster of monsters) {
        assert.equal(parseMonsterHp(monster.health), null, monster.id);
    }
    for (const invalid of [undefined, null, "", "-20", "150 이상", "10~100", "미확인"]) {
        assert.equal(parseMonsterHp(invalid), null, String(invalid));
    }
    assert.equal(buildGuideVisuals(lethal.guides).hpScale, 0);
});

test("R.E.P.O.는 기본 HP와 가변 최대 HP를 나누고 모든 몬스터에 같은 축을 적용한다", () => {
    const monsters = repo.guides.find(topic => topic.id === "monsters").monsters;
    const index = buildGuideVisuals(repo.guides);
    assert.equal(monsters.length, 30);
    assert.equal([...index.byMonster.values()].flat().length, 0);
    assert.equal(index.hpScale, 600);
    for (const monster of monsters) {
        const hp = parseMonsterHp(monster.health);
        assert.equal(hp.base, monster.id === "tick" ? 10 : Number(monster.health), monster.id);
        assert.equal(hp.max, monster.id === "tick" ? 100 : hp.base, monster.id);
    }
    const tick = monsters.find(monster => monster.id === "tick");
    assert.equal(buildGuideVisuals([{ id: "monsters", monsters: [tick] }]).hpScale, 100);
    assert.equal(buildGuideVisuals([]).hpScale, 0);
});
