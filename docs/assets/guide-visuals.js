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
    const match = String(text ?? "").trim().match(/^(실내|외부) 기본 ((\d+(?:\.\d+)?)%)$/);
    if (!match || Number(match[3]) > 100) return null;
    return { zone: match[1], value: Number(match[3]), label: match[2] };
}

// 한국어 별칭이 맵과 몬스터 문서에서 다를 수 있으므로 영문명을 기준으로 연결합니다.
function buildGuideVisuals(guides, slug) {
    const monsters = guides.find(guide => guide.id === "monsters")?.monsters ?? [];
    const groups = guides.find(guide => guide.id === "maps")?.groups ?? [];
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
    return { byName, byMonster, hpByMonster, hpScale, shovelHealth };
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
    return `<div class="monster-moons">
        <h4>달별 기본 출현 비율</h4>
        <p>대표 생물로 기록된 달만 표시합니다.</p>
        ${records.map(({ moon, spawn }) => renderSpawnRow(spawn, moon.nameKr || moon.name, "maps-" + moon.id)).join("")}
    </div>`;
}

function renderMoonCard(entry, byName) {
    const rows = entry.spawnMonsters.map(spawn => {
        const monster = byName.get(spawn.name);
        return renderSpawnRow(spawn, spawn.nameKr || spawn.name, monster && "monster-" + monster.id, monster?.image);
    }).join("");
    const id = "maps-" + entry.id;
    const price = entry.price === 0 ? "무료" : "$" + Number(entry.price).toLocaleString("en-US");
    return `
        <article class="moon-guide pixel-box" id="${escapeHtml(id)}" tabindex="-1" aria-labelledby="${escapeHtml(id)}-title"
            data-record-card data-record-search="${escapeHtml(getRecordSearchText(entry))}">
            <div class="moon-overview">
                <h4 id="${escapeHtml(id)}-title">
                    <a href="#${escapeHtml(id)}">${escapeHtml(entry.nameKr || entry.name)}
                        <span lang="en">${escapeHtml(entry.name)}</span>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 15l6-6m-4-2 2-2a5 5 0 0 1 7 7l-2 2M6 10l-2 2a5 5 0 0 0 7 7l2-2"/></svg>
                    </a>
                </h4>
                ${entry.image ? `<div class="monster-card-media">${renderCardMedia(entry.image, entry.nameKr, 320)}</div>` : ""}
                <dl class="moon-facts">
                    <div><dt>이동 비용</dt><dd>${price}</dd></div>
                    <div><dt>터미널</dt><dd><code>${escapeHtml(entry.terminalCommand || entry.id)}</code></dd></div>
                </dl>
                <p>${escapeHtml(entry.description)}</p>
                ${isHttpUrl(entry.imagePage) ? `<a href="${escapeHtml(entry.imagePage)}" target="_blank" rel="noopener noreferrer">지도 원본 보기</a>` : ""}
            </div>
            <div class="moon-spawns">
                <div class="spawn-heading"><h5>주요 몬스터</h5><span>구역별 기본 비율</span></div>
                ${rows}
            </div>
        </article>`;
}
