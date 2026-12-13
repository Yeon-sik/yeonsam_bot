function comparisonRows(selected, moon, visuals) {
    const escape = escapeHtml;
    const rows = [];
    const row = (name, value) => rows.push(`<tr><th scope="row">${escape(name)}</th>${selected.map(entry =>
        `<td>${value(entry) || '<span class="missing-value">자료 없음</span>'}</td>`).join("")}</tr>`);
    if (moon) {
        row("이동 비용", m => m.price === 0 ? "무료" : `${Number(m.price).toLocaleString("ko-KR")} 크레딧`);
        row("터미널", m => escape(m.terminalCommand));
        if (selected.some(entry => entry.loot)) {
            for (const [id, label] of Object.entries(moonInteriorNames)) {
                row(`${label} 확률`, m => {
                    if (!m.interiors?.length) return "해당 없음";
                    const weight = m.interiors.find(interior => interior.id === id)?.weight;
                    return formatOdds(weight, totalWeight(m.interiors));
                });
            }
            row("기본 스크랩 개수", m => m.loot ? `${m.loot.min}~${m.loot.max}개` : "해당 없음");
            row("기본 풀 이론 평균", m => m.loot ? `${m.loot.expectedCredits.toLocaleString("ko-KR")} 크레딧` : "해당 없음");
            row("골드바 1회 추첨 비중", m => m.loot ? goldBarOdds(m.loot) : "해당 없음");
        }
        const creatures = new Map();
        for (const entry of selected) {
            for (const s of entry.spawnMonsters ?? []) {
                const rate = parseSpawnRate(s.chance);
                if (!rate) continue;
                const key = s.name + "/" + rate.zone;
                if (!creatures.has(key)) creatures.set(key, { label: s.nameKr + " · " + rate.zone, values: new Map() });
                creatures.get(key).values.set(entry.id, rate);
            }
        }
        for (const { label, values } of creatures.values()) {
            row(label, m => {
                const rate = values.get(m.id);
                return rate && (escape(rate.label) + renderStatTrack(rate.value, 100));
            });
        }
    } else {
        row("체력", m => renderHpChart(m, visuals, !visuals.shovelHealth) || escape(m.health));
        for (const [key, label] of [["tier","티어"], ["threatLevel","위협도"], ["spawn","출현"], ["detection","감지"],
            ["strength","잡기 요구 힘"], ["damage","피해"], ["description","행동"], ["strategy","대응"]]) {
            if (selected.some(m => m[key])) row(label, m => escape(m[key]));
        }
    }
    return rows.join("");
}

function bindComparison(root, records, initial, visuals, share) {
    let choices = initial.slice();
    const moon = choices[0].startsWith("maps-");
    const candidates = [...records].filter(([key]) => key.startsWith(moon ? "maps-" : "monster-"));
    const label = entry => escapeHtml(entry.nameKr || entry.name);
    let note = "게임에서 확인된 체력과 행동을 함께 표시합니다.";
    if (visuals.hpScale) note = "막대는 기본 체력입니다. 빗금은 늘어날 수 있는 체력입니다.";
    if (visuals.shovelHealth) note = "처치에 필요한 삽 유효 타격을 비교합니다. 빗금은 조건에 따른 추가 횟수입니다.";
    if (moon) note = "실내 맵은 레이아웃 추첨 확률입니다. 몬스터와 골드바는 기본 가중치의 비중입니다.";
    function render() {
        const selected = choices.map(key => records.get(key));
        const picker = (key, index) => `<label>${moon ? "달" : "몬스터"} ${index + 1}
            <select data-slot="${index}">
                ${index === 2 ? '<option value="">추가 선택</option>' : ""}
                ${candidates.map(([id, entry]) => `<option value="${escapeHtml(id)}" ${id === key ? "selected" : choices.includes(id) ? "disabled" : ""}>
                    ${label(entry)}${entry.nameKr ? " · " + escapeHtml(entry.name) : ""}</option>`).join("")}
            </select></label>`;
        root.innerHTML = `<div class="compare-pickers">${[0,1,2].map(i => picker(choices[i], i)).join("")}</div>
            <div class="compare-info">
                <p class="tool-note">${note}</p>
                <button type="button" data-copy-compare>비교 링크 복사</button>
            </div>
            <p class="compare-hint" hidden>표를 좌우로 밀어 다른 열을 확인하세요.</p>
            <div class="compare-scroll" tabindex="0" role="region" aria-label="비교표 가로 스크롤">
                <table class="compare-table" style="--columns:${choices.length}">
                    <thead><tr><th scope="col">항목</th>${selected.map((m,i) => `<th scope="col">
                        <a href="#${escapeHtml(choices[i])}">${m.image ? `<img width="88" height="70" src="${escapeHtml(guidePreview(m.image))}" alt="">` : ""}${label(m)}</a>
                        </th>`).join("")}</tr></thead>
                    <tbody>${comparisonRows(selected, moon, visuals)}</tbody>
                </table>
            </div>`;
        const scroll = root.querySelector(".compare-scroll");
        root.querySelector(".compare-hint").hidden = scroll.scrollWidth <= scroll.clientWidth;
        root.querySelector("[data-copy-compare]").onclick = e => share("#compare=" + choices.join(","), e.currentTarget);
        for (const select of root.querySelectorAll("[data-slot]")) {
            select.onchange = () => {
                const index = Number(select.dataset.slot);
                choices[index] = select.value;
                choices = choices.filter(Boolean);
                render();
                if (index === 2) {
                    const updated = root.querySelector(".compare-scroll");
                    updated.scrollLeft = updated.scrollWidth;
                }
                root.querySelectorAll("[data-slot]")[index].focus({ preventScroll: true });
            };
        }
    }
    render();
}
