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
    assert.deepEqual(result(130, 130, 2), {remaining: 0, bonus: 30, total: 160});
    assert.equal(result(130, 131, 0).bonus, 0);
    assert.equal(result(130, 151, 3).bonus, 49);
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
                    const html = guide.id === "maps" && entry.interiors ? env.renderMoonCard(entry, visuals)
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
    const jesterLink = panel.innerHTML.match(/<a [^>]*href="#monster-jester"[^>]*>[\s\S]*?<\/a>/)?.[0];
    assert.match(jesterLink ?? "", /<strong>처치 불가<\/strong>/);
    const jester = category.monsters.find(monster => monster.id === "jester");
    assert.match(env.renderMonsterCard(jester, visuals), /<strong>처치 불가<\/strong>/);

    const monsters = ["eyeless-dog", "butler", "jester"].map(id => category.monsters.find(m => m.id === id));
    const compared = env.comparisonRows(monsters, false, visuals);
    assert.match(compared, /몸통: 삽 12회.*머리: 삽 6회/);
    assert.match(compared, /솔로: 삽 2회.*멀티: 삽 8회/);
    assert.match(compared, /<strong>처치 불가<\/strong>/);
    assert.equal([...compared.matchAll(/data-base-hp=/g)].length, 2);
});

test("달 요약표·카드·비교표에 실내 확률, 스크랩 수량과 골드바 비중을 표시한다", () => {
    const mapGuide = lethal.guides.find(g => g.id === "maps");
    const entries = mapGuide.groups.flatMap(group => group.entries);
    const artifice = entries.find(entry => entry.id === "artifice");
    const gordion = entries.find(entry => entry.id === "gordion");
    const visuals = env.buildGuideVisuals(lethal.guides, lethal.slug);
    const overview = env.renderMoonOverview(entries);
    const card = env.renderMoonCard(artifice, visuals);
    assert.equal([...overview.matchAll(/href="#maps-/g)].length, 11);
    assert.match(overview, />Factory<.*>Mansion<.*>Mineshaft</);
    assert.match(overview, /#maps-dine" lang="en">7 Dine<[^\n]*\n[^\n]*92\.59%[^\n]*\n[^\n]*200~249개/);
    assert.match(card, /#maps-artifice" lang="en">68 Artifice/);
    assert.match(card, /Mineshaft 선택 시<\/dt><dd>32~36개/);
    assert.match(card, /골드바 1회 추첨 비중<\/dt><dd>2\.36%/);
    assert.match(card, /#scrap-gold-bar[^\n]*\n[^\n]*2\.36%[^\n]*102~209 크레딧/);
    const searchText = card.match(/data-record-search="([^"]*)"/)[1];
    assert.match(searchText, /아티피스/);
    assert.match(searchText, /골드바/);
    const compared = env.comparisonRows([artifice, gordion], true, visuals);
    assert.match(compared, /Mineshaft 확률<\/th><td>49\.77%<\/td><td>해당 없음/);
    assert.match(compared, /골드바 1회 추첨 비중<\/th><td>2\.36%<\/td>/);
});
