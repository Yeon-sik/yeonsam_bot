const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const lethal = require("../docs/games/LethalCompany/LethalCompany.json");
const repo = require("../docs/games/REPO/REPO.json");
const env = { window: { location: { hash: "" } }, document: {} };
for (const script of ["guide-visuals", "guide-calculators", "guide-compare", "game-page"]) {
    const file = path.join(__dirname, "../docs/assets", script + ".js");
    vm.runInNewContext(fs.readFileSync(file, "utf8").replace(/\bloadGamePage\(\);\s*$/, ""), env, {filename: file});
}

test("할당량 부족액, 마감일 보너스 하한 및 조기 매각을 계산한다", () => {
    const result = (...args) => ({ ...env.quotaResult(...args) });
    assert.deepEqual(result(130, 0, 3), {remaining: 130, bonus: 0, total: 0});
    assert.deepEqual(result(130, 785, 0), {remaining: 0, bonus: 116, total: 901});
    assert.equal(result(130, 131, 0).bonus, 0);
    assert.equal(result(130, 151, 3).bonus, 34);
});

test("레포 구매 횟수를 매번 반영하고 각 구매액을 천 단위로 올린다", () => {
    const group = repo.guides.find(g => g.id === "items").groups.find(g => g.id === "upgrades");
    assert.equal(group.entries.length, 8);
    for (const item of group.entries) assert.ok(env.upgradePrices(item.priceRange, 1, 0, 1));
    const costs = (...args) => [...env.upgradePrices(...args)];
    assert.deepEqual(costs("$5,000~$8,000", 4, 0, 1), [4000,6000]);
    assert.deepEqual(costs("$5,000~$8,000", 4, 1, 1), [6000,9000]);
    assert.deepEqual(costs("$5,000~$8,000", 4, 0, 2), [10000,15000]);
    assert.deepEqual(costs("$2,000", 6, 0, 1), [1000,1000]);
    assert.equal(env.upgradePrices("가격 미확정", 1, 0, 1), null);
});

test("맵 비교표에서 기록이 없는 출현 비율은 0%로 해석하지 않는다", () => {
    const moons = lethal.guides.find(g => g.id === "maps").groups.flatMap(g => g.entries);
    const html = env.comparisonRows(moons.slice(0,2), true, env.buildGuideVisuals(lethal.guides, lethal.slug));
    assert.match(html, /자료 없음/);
    assert.match(html, /25\.33%/);
    assert.match(html, /실내/);
    assert.match(html, /외부/);
});

test("두 게임의 공략 링크가 고유하고 실제 이미지와 모든 주의사항이 카드에 표시된다", () => {
    let cautions = 0;
    for (const game of [lethal,repo]) {
        const urls = env.buildHashRoutes(game);
        const visuals = env.buildGuideVisuals(game.guides, game.slug);
        for (const guide of game.guides) {
            for (const group of guide.groups ?? []) {
                for (const entry of group.entries ?? []) {
                    const fragment = guide.id + "-" + entry.id;
                    assert.equal(urls.get(fragment).subtabId,guide.id);
                    const html = guide.id === "maps" ? env.renderMoonCard(entry, visuals.byName)
                        : env.renderRecordCard(guide, group, entry);
                    assert.ok(html.includes('id="' + fragment + '"'));
                    for (const key of ["versionNote","caution"]) {
                        if (!entry[key]) continue;
                        assert.ok(html.includes(env.escapeHtml(entry[key])));
                        if (game === repo) cautions++;
                    }
                }
            }
        }
        for (const entry of visuals.byName.values()) {
            const html = env.renderMonsterCard(entry, visuals);
            if (entry.image) assert.ok(html.includes(env.guidePreview(entry.image)));
            if (entry.imagePage) assert.ok(html.includes(entry.imagePage));
        }
    }
    assert.equal(cautions,16);
});

test("리썰 컴퍼니 도감과 비교표에 삽 기준을 표시하고 처치 조건을 보존한다", () => {
    const category = lethal.guides.find(g => g.id === "monsters");
    const visuals = env.buildGuideVisuals(lethal.guides, lethal.slug);
    const panel = { querySelector: () => null, querySelectorAll: () => [] };
    env.renderMonsterCategory(category, panel, visuals);
    assert.match(panel.innerHTML, /구역별 최소 삽 횟수 많은 순/);
    assert.match(panel.innerHTML, /삽 <strong>6–12회<\/strong>/);
    assert.match(panel.innerHTML, /비교 기준 38회/);
    assert.match(panel.innerHTML, /data-monster-search="[^"]*머리:삽6회/);

    const monsters = ["eyeless-dog", "butler", "jester"].map(id => category.monsters.find(m => m.id === id));
    const compared = env.comparisonRows(monsters, false, visuals);
    assert.match(compared, /몸통: 삽 12회.*머리: 삽 6회/);
    assert.match(compared, /솔로: 삽 2회.*멀티: 삽 8회/);
    assert.match(compared, /삽 무효/);
    assert.equal([...compared.matchAll(/data-base-hp=/g)].length, 2);
});
