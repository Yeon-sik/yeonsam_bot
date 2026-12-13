// 문자열 안에서 임의의 숫자를 뽑으면 타격 횟수나 설명이 HP로 잘못 표시됩니다.
function parseMonsterHp(text) {
    const match = String(text ?? "").trim().match(/^(\d+)(?: \(흡혈 1회마다 \+\d+, 최대 (\d+)\))?$/);
    if (!match) return null;
    const base = Number(match[1]);
    const max = Number(match[2] ?? match[1]);
    if (!Number.isSafeInteger(base) || !Number.isSafeInteger(max) || max < base) return null;
    return { base, max };
}

function parseShovelHits(text) {
    const hits = [];
    for (const part of String(text ?? "").split(" · ")) {
        const match = part.trim().match(/^(?:(?:유아|성체|몸통|머리|솔로|멀티): )?삽 ([1-9]\d*)회(?=\s*(?:\/|\(|$))/);
        if (!match) continue;
        const count = Number(match[1]);
        if (Number.isSafeInteger(count)) hits.push(count);
    }
    return hits.length ? { base: Math.min(...hits), max: Math.max(...hits) } : null;
}

function parseSpawnRate(text) {
    const match = String(text ?? "").trim().match(/^(실내|외부|주간) 기본 ((\d+(?:\.\d+)?)%)$/);
    if (!match || Number(match[3]) > 100) return null;
    return { zone: match[1], value: Number(match[3]), label: match[2] };
}

// 한국어 별칭이 맵과 몬스터 문서에서 다를 수 있으므로 영문명을 기준으로 연결합니다.
function buildGuideVisuals(guides, slug) {
    const monsters = guides.find(guide => guide.id === "monsters")?.monsters ?? [];
    const groups = guides.find(guide => guide.id === "maps")?.groups ?? [];
    const scrapGroups = guides.find(guide => guide.id === "scrap")?.groups ?? [];
    const scrapById = new Map(scrapGroups.flatMap(group => group.entries.map(entry => [entry.id, entry])));
    const shovelHealth = slug === "LethalCompany";
    const byName = new Map();
    const byMonster = new Map();
    const hpByMonster = new Map();
    let hpScale = 0;
    for (const monster of monsters) {
        if (monster.name) byName.set(monster.name, monster);
        if (shovelHealth && monster.section === "dummy") continue;
        const hp = shovelHealth ? parseShovelHits(monster.health) : parseMonsterHp(monster.health);
        if (!hp) continue;
        hpByMonster.set(monster.id, hp);
        hpScale = Math.max(hpScale, hp.max);
    }
    for (const group of groups) {
        for (const moon of group.entries ?? []) {
            for (const spawn of moon.spawnMonsters ?? []) {
                const monster = byName.get(spawn.name);
                if (!monster) continue;
                if (!byMonster.has(monster.id)) byMonster.set(monster.id, []);
                byMonster.get(monster.id).push({ moon, spawn });
            }
        }
    }
    return { byName, byMonster, hpByMonster, hpScale, shovelHealth, scrapById };
}

function renderStatTrack(value, scale, upper = value) {
    if (!scale) return "";
    const range = upper > value
        ? `<span class="stat-extent" style="width:${100 * upper / scale}%"></span>` : "";
    return `<span class="stat-track" aria-hidden="true">${range}
        <span class="stat-fill" style="width:${100 * value / scale}%"></span>
    </span>`;
}

function renderHpChart(monster, { hpByMonster, hpScale: scale, shovelHealth }, compact = false) {
    if (shovelHealth && monster.health === "처치 불가") {
        return '<span class="hp-chart"><span class="hp-value"><strong>처치 불가</strong></span></span>';
    }
    const hp = hpByMonster.get(monster.id);
    if (!hp || !scale) return "";
    const changing = hp.base !== hp.max;
    const label = changing ? `${hp.base}–${hp.max}` : String(hp.base);
    const unit = shovelHealth ? "회" : " HP";
    const title = shovelHealth ? "삽" : compact ? "HP" : "체력";
    const note = !compact && (shovelHealth || changing)
        ? `<span class="hp-note">${escapeHtml(monster.health)}</span>` : "";
    return `<span class="hp-chart" data-base-hp="${hp.base}">
        <span class="hp-value">
            <svg viewBox="0 0 18 16" aria-hidden="true"><path d="M1 3h2V1h4v2h4V1h4v2h2v6h-2v2h-2v2h-2v2H7v-2H5v-2H3V9H1Z"/></svg>
            ${title} <strong>${label}${shovelHealth ? unit : ""}</strong>
            ${compact ? "" : `<span class="hp-scale">비교 기준 ${scale}${unit}</span>`}
        </span>
        ${renderStatTrack(hp.base, scale, hp.max)}
        ${note}
    </span>`;
}

function renderGroupChart(groups, total) {
    const active = groups.filter(group => group.monsters.length);
    if (active.length < 2) return "";
    return `<div class="monster-breakdown">
        <div class="breakdown-key">
            <strong>전체 ${total}종</strong>
            ${active.map(group => `<span>${escapeHtml(group.label)} <b>${group.monsters.length}</b></span>`).join("")}
        </div>
        <div class="breakdown-track" aria-hidden="true">
            ${active.map(group => `<span style="flex-grow:${group.monsters.length}"></span>`).join("")}
        </div>
    </div>`;
}

function bindHpOrder(panel) {
    const button = panel.querySelector(".hp-order");
    if (!button) return;
    const lists = Array.from(panel.querySelectorAll(".monster-index-list"), list => ({
        list, original: Array.from(list.children)
    }));
    const health = link => Number(link.querySelector("[data-base-hp]")?.dataset.baseHp ?? -1);
    button.addEventListener("click", () => {
        const sort = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", String(sort));
        for (const { list, original } of lists) {
            const ordered = sort ? [...original].sort((a, b) => health(b) - health(a)) : original;
            list.append(...ordered);
        }
    });
}

function guidePreview(image) {
    return /^\.\/(REPO|LethalCompany)\//.test(image) ? "./previews/" + image.slice(2) + ".webp" : image;
}

function renderSpawnRow(spawn, name, href, image) {
    const rate = parseSpawnRate(spawn.chance);
    const tag = href ? "a" : "div";
    const link = href ? ` href="#${escapeHtml(href)}"` : "";
    const portrait = image
        ? `<img src="${escapeHtml(guidePreview(image))}" alt="" width="80" height="76" loading="lazy" decoding="async">` : "";
    const zone = rate ? `<span class="spawn-zone">${rate.zone}</span>` : "";
    const bar = rate ? renderStatTrack(rate.value, 100) : "";
    const arrow = href ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>' : "";
    return `<${tag} class="spawn-row" data-zone="${rate?.zone ?? ""}"${link}>
        ${portrait}
        <span class="spawn-metric">
            <span class="spawn-caption">
                <strong>${escapeHtml(name)}</strong>${zone}
                <span class="spawn-value">${escapeHtml(rate?.label ?? spawn.chance ?? "자료 없음")}</span>
            </span>
            ${bar}
        </span>
        ${arrow}
    </${tag}>`;
}

function renderMonsterMoons(records) {
    if (!records?.length) return "";
    return `<details class="monster-moons">
        <summary>달별 기본 출현 비중</summary>
        <p>시간과 날씨, 배치 조건에 따라 실제 출현이 달라집니다.</p>
        ${records.map(({ moon, spawn }) => renderSpawnRow(spawn, moon.name, "maps-" + moon.id)).join("")}
    </details>`;
}

const moonInteriorNames = { factory: "Factory", manor: "Mansion", mineshaft: "Mineshaft" };

function totalWeight(records) {
    return records.reduce((total, row) => total + row.weight, 0);
}

function formatOdds(weight, total) {
    if (!total || !weight) return "0%";
    return `${(100 * weight / total).toFixed(2)}%`;
}

function goldBarOdds(loot) {
    const weight = loot.items.find(row => row.id === "gold-bar")?.weight;
    return formatOdds(weight, totalWeight(loot.items));
}

function renderMoonOverview(entries) {
    const moons = entries.filter(entry => entry.interiors?.length && entry.loot);
    if (!moons.length) return "";
    return `<section class="moon-summary" aria-label="달별 실내와 스크랩 한눈에 보기">
        <h3 class="game-section-title">달별 실내와 스크랩 한눈에 보기</h3>
        <div class="moon-summary-scroll" tabindex="0" role="region" aria-label="행성 요약표 가로 스크롤">
            <table class="moon-loot-table">
                <thead><tr><th scope="col">달</th>${Object.values(moonInteriorNames).map(name => `<th scope="col" lang="en">${name}</th>`).join("")}
                    <th scope="col">기본 개수</th><th scope="col">골드바 1회 비중</th></tr></thead>
                <tbody>${moons.map(entry => `<tr>
                    <th scope="row"><a href="#maps-${escapeHtml(entry.id)}" lang="en">${escapeHtml(entry.name)}</a></th>
                    ${entry.interiors.map(({ weight }) => `<td>${formatOdds(weight, totalWeight(entry.interiors))}</td>`).join("")}
                    <td>${entry.loot.min}~${entry.loot.max}개</td><td>${goldBarOdds(entry.loot)}</td>
                </tr>`).join("")}</tbody>
            </table>
        </div>
        <p class="spawn-note">Mineshaft는 기본 스크랩 수에 6개를 더합니다. 골드바 비중은 일반 추첨 1회 기준입니다.</p>
    </section>`;
}

function renderMoonInteriors(interiors) {
    const total = totalWeight(interiors);
    return `<section class="moon-interiors" aria-label="실내 맵 확률">
        <h5>실내 맵 확률</h5>
        ${interiors.map(({ id, weight }) => `<div class="interior-odds">
            <div><span lang="en">${moonInteriorNames[id]}</span><strong>${formatOdds(weight, total)}</strong></div>
            ${renderStatTrack(weight, total)}
        </div>`).join("")}
    </section>`;
}

function renderMoonLoot(loot, scrapById) {
    const total = totalWeight(loot.items);
    const rows = loot.items.map(row => {
        const item = scrapById.get(row.id);
        if (!item) return "";
        return `<tr>
            <th scope="row"><a href="#scrap-${escapeHtml(item.id)}">${escapeHtml(item.nameKr)} <span lang="en">${escapeHtml(item.name)}</span></a></th>
            <td>${formatOdds(row.weight, total)}</td><td>${escapeHtml(item.priceRange)}</td>
        </tr>`;
    }).join("");
    return `<section class="moon-loot" aria-label="스크랩 생성과 가치">
        <h5>스크랩 생성과 가치</h5>
        <dl class="moon-facts">
            <div><dt>기본 개수</dt><dd>${loot.min}~${loot.max}개</dd></div>
            ${loot.mineBonus ? `<div><dt>Mineshaft 선택 시</dt><dd>${loot.min + loot.mineBonus}~${loot.max + loot.mineBonus}개</dd></div>` : ""}
            <div><dt>기본 풀 이론 평균</dt><dd>${loot.expectedCredits.toLocaleString("ko-KR")} 크레딧</dd></div>
            <div><dt>골드바 1회 추첨 비중</dt><dd>${goldBarOdds(loot)}</dd></div>
        </dl>
        <details>
            <summary>일반 스크랩 ${loot.items.length}종과 등장 비중</summary>
            <p class="spawn-note">가치는 100% 매입 기준입니다. 이름을 선택하면 무게와 운반 조건을 볼 수 있습니다.</p>
            <table class="moon-loot-table" aria-label="일반 스크랩 한 개당 등장 비중과 가치">
                <thead><tr><th scope="col">스크랩</th><th scope="col">1회 비중</th><th scope="col">가치</th></tr></thead>
                <tbody>${rows}</tbody>
            </table>
        </details>
    </section>`;
}

function renderMoonCard(entry, { byName, scrapById }) {
    const spawnsByZone = new Map();
    for (const spawn of entry.spawnMonsters ?? []) {
        const zone = parseSpawnRate(spawn.chance)?.zone ?? "기타";
        if (!spawnsByZone.has(zone)) spawnsByZone.set(zone, []);
        const monster = byName.get(spawn.name);
        spawnsByZone.get(zone).push(renderSpawnRow(spawn, spawn.nameKr || spawn.name, monster && "monster-" + monster.id, monster?.image));
    }
    const id = "maps-" + entry.id;
    const price = entry.price === 0 ? "무료" : `${Number(entry.price).toLocaleString("ko-KR")} 크레딧`;
    return `
        <article class="moon-guide pixel-box" id="${escapeHtml(id)}" tabindex="-1" aria-labelledby="${escapeHtml(id)}-title"
            data-record-card data-record-search="${escapeHtml(getRecordSearchText(entry, scrapById))}">
            <div class="moon-overview">
                <h4 id="${escapeHtml(id)}-title">
                    <a href="#${escapeHtml(id)}" lang="en">${escapeHtml(entry.name)}
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 15l6-6m-4-2 2-2a5 5 0 0 1 7 7l-2 2M6 10l-2 2a5 5 0 0 0 7 7l2-2"/></svg>
                    </a>
                </h4>
                ${entry.image ? `<div class="monster-card-media">${renderCardMedia(entry.image, entry.name, 320)}</div>` : ""}
                <dl class="moon-facts">
                    <div><dt>이동 비용</dt><dd>${price}</dd></div>
                    <div><dt>터미널</dt><dd><code>${escapeHtml(entry.terminalCommand || entry.id)}</code></dd></div>
                    ${(entry.stats ?? []).map(stat => `<div><dt>${escapeHtml(stat.label)}</dt><dd>${escapeHtml(stat.value)}</dd></div>`).join("")}
                </dl>
                <p>${escapeHtml(entry.description)}</p>
                ${isHttpUrl(entry.imagePage) ? `<a href="${escapeHtml(entry.imagePage)}" target="_blank" rel="noopener noreferrer">지도 원본 보기</a>` : ""}
            </div>
            <div class="moon-data">
                ${entry.interiors?.length ? renderMoonInteriors(entry.interiors) : ""}
                ${entry.loot ? renderMoonLoot(entry.loot, scrapById) : ""}
                ${spawnsByZone.size ? `<section class="moon-spawns" aria-label="구역별 몬스터 기본 비중">
                    <h5>몬스터 기본 비중</h5>
                    ${[...spawnsByZone].map(([zone, rows]) => `<details>
                        <summary>${escapeHtml(zone)} ${rows.length}종</summary>${rows.join("")}
                    </details>`).join("")}
                </section>` : ""}
            </div>
        </article>`;
}
