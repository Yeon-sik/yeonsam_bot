async function loadGamePage() {
    // HTML에 연결된 JSON 경로와 주요 DOM 노드를 모아 페이지 렌더링의 시작점을 준비합니다.
    const jsonPath = document.body.dataset.gameJson;
    const fallbackNode = document.getElementById("game-data-fallback");
    const tabList = document.getElementById("game-tab-list");
    const subtabList = document.getElementById("game-subtab-list");
    const panel = document.getElementById("game-panel");
    const panelLabel = document.getElementById("game-panel-label");
    const title = document.querySelector(".game-page-title");
    const genre = document.getElementById("game-genre");
    const summary = document.getElementById("game-summary");
    const detailList = document.getElementById("game-detail-list");
    const heroImage = document.getElementById("game-hero-image");

    if (!jsonPath || !tabList || !subtabList || !panel || !panelLabel || !title || !genre || !summary || !detailList || !heroImage) {
        return;
    }

    panel.setAttribute("aria-busy", "true");

    try {
        const data = await loadGameData(jsonPath, fallbackNode);
        // 현재 정적 페이지는 공략 데이터만 탭으로 노출하되, 상태 객체로 이후 확장을 쉽게 둡니다.
        const tabs = [{ id: "guides", label: "공략 탭" }];
        const state = {
            tabId: "guides",
            subtabId: getPreferredCategoryId(data.guides),
            completedSteps: new Set(),
            visuals: buildGuideVisuals(data.guides ?? [], data.slug)
        };
        const hashRoutes = buildHashRoutes(data);
        if (data.release && typeof createGuideTools === "function") {
            state.tools = createGuideTools(data, panel, state.visuals);
        }

        panelLabel.hidden = true;
        title.textContent = data.name ?? "";
        genre.textContent = data.description?.genre ?? "";
        summary.textContent = data.description?.summary ?? "";
        detailList.innerHTML = (data.description?.details ?? [])
            .map((item) => `<li>${escapeHtml(item)}</li>`)
            .join("");
        if (data.release) {
            summary.insertAdjacentHTML("afterend", renderRelease(data.release));
        }
        heroImage.src = data.profileImage ?? "";
        heroImage.alt = `${data.name ?? "게임"} 대표 이미지`;

        applyHashState(window.location.hash, state, hashRoutes);
        state.subtabId = state.tools?.comparisonTopic(location.hash) || state.subtabId;
        renderPage(tabs, state, data, tabList, subtabList, panel);
        panel.setAttribute("aria-busy", "false");
        scrollToHashTarget(window.location.hash);
        bindHashNavigation(tabs, state, data, hashRoutes, tabList, subtabList, panel);
        state.tools?.visit(location.hash);
        if (state.tools) enableOfflineGuide(data, panel);
    } catch (error) {
        panel.setAttribute("aria-busy", "false");
        panel.innerHTML = `
            <div class="game-error" role="alert">
                <p>게임 데이터를 불러오지 못했습니다.</p>
                <div class="hero-actions">
                    <button class="action-button" id="game-retry-button" type="button">다시 시도</button>
                    <a class="action-button" href="../index.html#game">가이드 목록</a>
                </div>
            </div>
        `;
        panel.querySelector("#game-retry-button")?.addEventListener("click", () => window.location.reload());
    }
}

async function loadGameData(jsonPath, fallbackNode) {
    // 웹 서버에서는 fetch를 우선 사용하고, file:// 미리보기에서는 HTML 안의 fallback JSON을 읽습니다.
    if (window.location.protocol !== "file:") {
        try {
            const response = await fetch(jsonPath);
            if (response.ok) {
                return await response.json();
            }
        } catch (error) {
            // Fall back to inline JSON below when fetch is unavailable.
        }
    }

    if (fallbackNode?.textContent) {
        return JSON.parse(fallbackNode.textContent);
    }

    throw new Error("Could not load game JSON");
}

function renderPage(tabs, state, data, tabList, subtabList, panel) {
    // 상단 탭과 실제 콘텐츠를 같은 상태 객체로 다시 그려 UI와 데이터 선택을 동기화합니다.
    renderTabButtons(tabs, state, data, tabList, subtabList, panel);
    renderContent(state, data, subtabList, panel);
    state.tools?.decorate(state.subtabId);
}

function renderTabButtons(tabs, state, data, tabList, subtabList, panel) {
    tabList.innerHTML = "";
    tabList.hidden = tabs.length <= 1;

    tabs.forEach((tab) => {
        const button = createSectionButton(tab.label, "tab-button", tab.id === state.tabId);
        button.setAttribute("aria-controls", "game-panel");
        button.addEventListener("click", () => {
            state.tabId = tab.id;
            state.subtabId = null;
            syncActiveButton(tabList, button);
            renderContent(state, data, subtabList, panel);
        });
        tabList.appendChild(button);
    });
}

function renderContent(state, data, subtabList, panel) {
    const categories = data[state.tabId] ?? [];
    const activeCategory = resolveActiveCategory(categories, state);

    renderSubtabButtons(categories, activeCategory, subtabList);
    if (activeCategory?.id === "starter") {
        renderStarter(activeCategory, categories, panel, state.completedSteps);
        announceCategory(activeCategory, panel);
        return;
    }
    renderCategory(activeCategory, panel, state.tabId, state.visuals);
}

function renderStarter(category, categories, panel, completed) {
    // 관련 공략의 제목과 이미지는 해당 게임의 원본 항목에서 가져옵니다.
    const records = new Map();
    for (const topic of categories) {
        for (const group of topic.groups ?? []) {
            for (const entry of group.entries ?? []) records.set(`${topic.id}-${entry.id}`, entry);
        }
    }
    function relatedLink(id) {
        const entry = records.get(id);
        if (!entry) return "";
        const image = entry.image
            ? `<img src="${escapeHtml(guidePreview(entry.image))}" alt="" width="36" height="36">`
            : '<svg class="starter-map" aria-hidden="true" viewBox="0 0 24 24"><path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2Zm6-2v16m6-14v16"/></svg>';
        const label = id.startsWith("maps-") ? `${entry.nameKr} 맵` : entry.nameKr || entry.name;
        return `<a href="#${escapeHtml(id)}">${image}${escapeHtml(label)}
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></a>`;
    }
    const steps = category.groups.map((group, index) => `
        <li>
            <div>
                <h3><label><input type="checkbox" value="${index}" ${completed.has(index) ? "checked" : ""}>
                    ${index + 1}. ${escapeHtml(group.title)}</label></h3>
                ${group.items.map(item => `<p>${escapeHtml(item)}</p>`).join("")}
            </div>
            <div class="starter-links">${(group.related ?? []).map(relatedLink).join("")}</div>
        </li>`).join("");
    panel.innerHTML = `
        <h2 class="game-section-title">${escapeHtml(category.title)}</h2>
        <div class="starter-tools">
            <output aria-live="polite"></output>
            <span>다른 주제를 봐도 체크는 유지됩니다. 새로고침하면 초기화됩니다.</span>
            <button type="button">다시 시작</button>
        </div>
        <ol class="starter-list">${steps}</ol>`;
    const result = panel.querySelector("output");
    const reset = panel.querySelector(".starter-tools button");
    const boxes = panel.querySelectorAll('.starter-list input');
    function updateProgress() {
        result.textContent = completed.size === boxes.length ? `전체 ${boxes.length}단계 완료` : `${completed.size} / ${boxes.length}단계 완료`;
        reset.disabled = completed.size === 0;
    }
    for (const box of boxes) {
        box.addEventListener("change", () => {
            const index = Number(box.value);
            if (box.checked) completed.add(index);
            else completed.delete(index);
            updateProgress();
        });
    }
    reset.addEventListener("click", () => {
        completed.clear();
        for (const box of boxes) box.checked = false;
        boxes[0]?.focus({ preventScroll: true });
        updateProgress();
    });
    updateProgress();
}

function renderSubtabButtons(categories, activeCategory, subtabList) {
    subtabList.innerHTML = "";
    subtabList.hidden = categories.length === 0;

    categories.forEach((category) => {
        const button = createSectionButton(category.label, "subtab-button", category.id === activeCategory?.id);
        button.dataset.categoryId = category.id;
        button.setAttribute("aria-controls", "game-panel");
        button.addEventListener("click", () => {
            if (normalizeHash(window.location.hash) === category.id) {
                scrollToHashTarget(window.location.hash);
                return;
            }
            window.location.hash = category.id;
        });
        subtabList.appendChild(button);
    });
}

function renderCategory(category, panel, tabId, visuals) {
    // JSON 카테고리의 형태에 따라 몬스터, 레코드, 섹션형, 텍스트형 렌더러로 분기합니다.
    if (!category) {
        panel.innerHTML = '<p class="game-error" role="status">표시할 세부 항목이 없습니다.</p>';
        announceCategory(null, panel);
        return;
    }

    if (Array.isArray(category.monsters) && category.monsters.length > 0) {
        renderMonsterCategory(category, panel, visuals);
        announceCategory(category, panel);
        return;
    }

    if (category.groups?.some((group) => Array.isArray(group.entries) && group.entries.length > 0)) {
        renderRecordCategory(category, panel, visuals);
        announceCategory(category, panel);
        return;
    }

    if (Array.isArray(category.sections) && category.sections.length > 0) {
        renderSectionedCategory(category, panel);
        announceCategory(category, panel);
        return;
    }

    if (Array.isArray(category.content) && category.content.length > 0) {
        renderTextCategory(category, panel);
        announceCategory(category, panel);
        return;
    }

    const cards = (category.groups ?? [])
        .map((group) => (shouldRenderGuideMediaCards(category, tabId)
            ? renderGuideGroupCard(group, category)
            : renderDefaultGroupCard(group)))
        .join("");

    panel.innerHTML = `
        <div class="panel-heading">
            <p class="panel-label">DETAIL</p>
            <h2 class="game-section-title">${escapeHtml(category.title)}</h2>
        </div>
        <div class="detail-grid">${cards}</div>
    `;
    announceCategory(category, panel);
}

function renderDefaultGroupCard(group) {
    const items = (group.items ?? []).map((item) => `<li>${renderListItemContent(item)}</li>`).join("");

    return `
        <article class="detail-card pixel-box">
            <h3>${escapeHtml(group.title)}</h3>
            <ul>${items}</ul>
        </article>
    `;
}

function renderGuideGroupCard(group, category) {
    const items = (group.items ?? []).map((item) => `<li>${renderListItemContent(item)}</li>`).join("");

    return `
        <article class="detail-card detail-card-media pixel-box">
            <div class="monster-card-media">
                ${renderCardMedia(group.image, group.imageAlt ?? group.title)}
            </div>
            <div class="detail-card-copy">
                <div class="monster-card-header">
                    <div>
                        <p class="monster-card-kicker">${escapeHtml(category.label)} GUIDE</p>
                        <h3>${escapeHtml(group.title)}</h3>
                    </div>
                    <div class="monster-card-tags">
                        <span class="monster-tag">${escapeHtml(category.label)}</span>
                    </div>
                </div>
                <ul>${items}</ul>
            </div>
        </article>
    `;
}

function shouldRenderGuideMediaCards(category, tabId) {
    // 이미지 중심으로 봐야 하는 공략 카테고리는 기본 카드 대신 미디어 카드를 사용합니다.
    return tabId === "guides" && (category.display === "media" || ["maps", "items", "mods"].includes(category.id));
}

function renderTextCategory(category, panel) {
    const cards = category.content
        .map((item) => `
            <article class="detail-card pixel-box">
                <h3>${escapeHtml(item.title ?? category.label)}</h3>
                <ul><li>${renderListItemContent(item.body ?? item)}</li></ul>
            </article>
        `)
        .join("");

    panel.innerHTML = `
        <div class="panel-heading">
            <p class="panel-label">DETAIL</p>
            <h2 class="game-section-title">${escapeHtml(category.title)}</h2>
            ${category.description ? `<p class="section-lead">${escapeHtml(category.description)}</p>` : ""}
        </div>
        <div class="detail-grid">${cards}</div>
    `;
}

function renderSectionedCategory(category, panel) {
    const sections = (category.sections ?? [])
        .map((section) => {
            const cards = (section.cards ?? [])
                .map((card) => renderWideMediaCard(card, category))
                .join("");
            const items = (section.items ?? []).map((item) => `<li>${renderListItemContent(item)}</li>`).join("");

            return `
                <section class="sectioned-detail pixel-box">
                    <div class="sectioned-detail-heading">
                        <div>
                            <p class="panel-label">${escapeHtml(section.label ?? category.label)}</p>
                            <h3 class="game-section-title">${escapeHtml(section.title)}</h3>
                        </div>
                        ${section.description ? `<p class="section-lead">${escapeHtml(section.description)}</p>` : ""}
                    </div>
                    ${items ? `<ul class="sectioned-detail-list">${items}</ul>` : ""}
                    <div class="wide-media-stack">${cards}</div>
                </section>
            `;
        })
        .join("");

    panel.innerHTML = `
        <div class="panel-heading">
            <p class="panel-label">DETAIL</p>
            <h2 class="game-section-title">${escapeHtml(category.title)}</h2>
            ${category.description ? `<p class="section-lead">${escapeHtml(category.description)}</p>` : ""}
        </div>
        <div class="sectioned-detail-stack">${sections}</div>
    `;
}

function renderWideMediaCard(card, category) {
    const items = (card.items ?? []).map((item) => `<li>${renderListItemContent(item)}</li>`).join("");

    return `
        <article class="detail-card detail-card-media detail-card-media-wide pixel-box">
            <div class="monster-card-media">
                ${renderCardMedia(card.image, card.imageAlt ?? card.title)}
            </div>
            <div class="detail-card-copy">
                <div class="monster-card-header">
                    <div>
                        <p class="monster-card-kicker">${escapeHtml(category.label)} STEP</p>
                        <h3>${escapeHtml(card.title)}</h3>
                    </div>
                    <div class="monster-card-tags">
                        <span class="monster-tag">${escapeHtml(card.label ?? card.title)}</span>
                    </div>
                </div>
                ${items ? `<ul>${items}</ul>` : ""}
            </div>
        </article>
    `;
}

function renderGuideSearch(kind, label, placeholder, total) {
    const id = `${kind}-search`;
    return `
        <div class="guide-search pixel-box">
            <label class="sr-only" for="${id}">${escapeHtml(label)} 검색</label>
            <div class="guide-search-row">
                <input id="${id}" type="search" placeholder="${escapeHtml(placeholder)}" autocomplete="off" aria-describedby="${id}-count">
                <output id="${id}-count" for="${id}" aria-live="polite">전체 ${total}개</output>
            </div>
        </div>
        <p class="monster-search-empty" id="${id}-empty" role="status" hidden>검색 결과가 없습니다. 다른 이름이나 조건으로 다시 검색해 보세요.</p>
    `;
}

function renderRecordCategory(category, panel, visuals) {
    // maps/items/mods처럼 entries 배열을 가진 데이터는 그룹별 레코드 카드 목록으로 보여줍니다.
    const totalCount = (category.groups ?? [])
        .reduce((count, group) => count + (group.entries ?? []).length, 0);
    const placeholder = {
        maps: "달 이름, 날씨, 몬스터, 스크랩 검색",
        items: "아이템 이름, 가격, 수치 검색",
        mods: "모드 이름, 별칭, 버전 검색"
    }[category.id] ?? `${category.label} 이름, 별칭, 수치 검색`;
    const sections = (category.groups ?? [])
        .map((group) => {
            const cards = (group.entries ?? [])
                .map((entry) => category.id === "maps" && (entry.interiors?.length || entry.spawnMonsters?.length)
                    ? renderMoonCard(entry, visuals)
                    : renderRecordCard(category, group, entry))
                .join("");

            return `
                <section class="record-section" data-record-section>
                    <div class="record-section-heading">
                        <div>
                            <p class="panel-label">${escapeHtml((group.label ?? group.title ?? "").toUpperCase())}</p>
                            <h3 class="game-section-title">${escapeHtml(group.title)}</h3>
                        </div>
                        ${group.description ? `<p class="record-section-copy">${escapeHtml(group.description)}</p>` : ""}
                    </div>
                    <div class="record-card-list">${cards}</div>
                </section>
            `;
        })
        .join("");

    panel.innerHTML = `
        ${renderGuideSearch("record", category.label, placeholder, totalCount)}
        <div class="panel-heading">
            <p class="panel-label">DETAIL</p>
            <h2 class="game-section-title">${escapeHtml(category.title)}</h2>
            ${category.description ? `<p class="section-lead">${escapeHtml(category.description)}</p>` : ""}
            ${category.id === "maps" ? '<p class="spawn-note">스크랩과 몬스터 표는 기본 추첨 비중입니다. 실제 배치와 수익은 시드, 시간, 날씨, 특수 회차에 따라 달라집니다.</p>' : ""}
        </div>
        ${renderResearchSummary(category.research)}
        ${category.id === "maps" ? renderMoonOverview(category.groups.flatMap(group => group.entries ?? [])) : ""}
        ${sections}
    `;
    bindRecordSearch(panel, totalCount);
}

function renderMonsterCategory(category, panel, visuals) {
    // 몬스터 데이터는 section 또는 tier 메타데이터를 기준으로 요약 칩, 인덱스, 카드 섹션을 구성합니다.
    const monsters = category.monsters ?? [];
    const hasSections = monsters.some((monster) => typeof monster.section === "string" && monster.section.length > 0);
    const hasTiers = monsters.some((monster) => monster.tier !== undefined && monster.tier !== null && monster.tier !== "");
    let indexGroups = [];
    let sections = [];
    let lead = category.description ?? "";

    if (hasSections) {
        const insideMonsters = monsters.filter((monster) => monster.section === "inside");
        const outsideMonsters = monsters.filter((monster) => monster.section === "outside");
        const daytimeMonsters = monsters.filter((monster) => monster.section === "daytime");
        const companyMonsters = monsters.filter((monster) => monster.section === "company");
        const dummyMonsters = monsters.filter((monster) => monster.section === "dummy");

        indexGroups = [
            { label: "내부", monsters: insideMonsters },
            { label: "외부", monsters: outsideMonsters },
            { label: "주간", monsters: daytimeMonsters },
            { label: "회사 건물", monsters: companyMonsters },
            { label: "더미", monsters: dummyMonsters }
        ];
        sections = [
            {
                label: "INSIDE",
                title: "내부 몬스터",
                copy: "시설 내부 탐사 중 마주치는 핵심 위협입니다. 시야 관리와 동선 통제가 중요합니다.",
                monsters: insideMonsters
            },
            {
                label: "OUTSIDE",
                title: "외부 몬스터",
                copy: "기지 복귀와 회수 동선에서 자주 마주치는 위협입니다. 개활지 노출과 소음 관리가 핵심입니다.",
                monsters: outsideMonsters
            },
            {
                label: "DAYTIME",
                title: "주간 생물·환경 위협",
                copy: "낮부터 외부에 나타나는 생물과 환경형 위협입니다. 둥지·영역·시야 조건을 먼저 확인하세요.",
                monsters: daytimeMonsters
            },
            {
                label: "COMPANY",
                title: "회사 건물 특수 위협",
                copy: "71-Gordion 판매 카운터에서만 작동하는 특수 위협입니다. 소음과 판매 행동을 별도 규칙으로 관리하세요.",
                monsters: companyMonsters
            },
            {
                label: "DUMMY",
                title: "더미 몬스터",
                copy: "정식 분류 전 참고용으로만 남겨 둔 데이터입니다.",
                monsters: dummyMonsters
            }
        ];

        if (!lead) {
            lead = "출현 구역별로 몬스터를 모았습니다. 사진을 선택하면 상세 정보와 주요 출현 달을 확인할 수 있습니다.";
        }
    } else if (hasTiers) {
        const tier1Monsters = monsters.filter((monster) => Number(monster.tier) === 1);
        const tier2Monsters = monsters.filter((monster) => Number(monster.tier) === 2);
        const tier3Monsters = monsters.filter((monster) => Number(monster.tier) === 3);
        const unrankedMonsters = monsters.filter((monster) => ![1, 2, 3].includes(Number(monster.tier)));

        indexGroups = [
            { label: "Tier 1", monsters: tier1Monsters },
            { label: "Tier 2", monsters: tier2Monsters },
            { label: "Tier 3", monsters: tier3Monsters },
            { label: "기타", monsters: unrankedMonsters }
        ];
        sections = [
            {
                label: "TIER 1",
                title: "Tier 1 몬스터",
                copy: "비교적 자주 보이며 기본 대응만 알아도 피해를 크게 줄일 수 있는 위협군입니다.",
                monsters: tier1Monsters
            },
            {
                label: "TIER 2",
                title: "Tier 2 몬스터",
                copy: "동선 방해와 교전 리스크가 커서 팀 호흡이 중요한 중간 위험군입니다.",
                monsters: tier2Monsters
            },
            {
                label: "TIER 3",
                title: "Tier 3 몬스터",
                copy: "판 전체를 무너뜨릴 수 있는 상위 위협입니다. 발견 즉시 회피와 콜이 필요합니다.",
                monsters: tier3Monsters
            },
            {
                label: "OTHER",
                title: "기타 분류",
                copy: "등급이 명확하지 않거나 별도 정리가 필요한 항목입니다.",
                monsters: unrankedMonsters
            }
        ];

        if (!lead) {
            lead = "위험 등급 기준으로 묶어서 바로 탐색할 수 있게 정리했습니다.";
        }
    } else {
        indexGroups = [{ label: "목록", monsters }];
        sections = [
            {
                label: "MONSTER",
                title: "몬스터 목록",
                copy: "수집된 위협 데이터를 카드 형태로 정리했습니다.",
                monsters
            }
        ];

        if (!lead) {
            lead = "몬스터 데이터를 빠르게 훑어볼 수 있게 구성했습니다.";
        }
    }

    let placeholder = "몬스터 이름, 출현 지역 검색";
    if (hasTiers) placeholder = "몬스터 이름, 위험도, HP 검색";
    if (visuals.shovelHealth) placeholder = "몬스터 이름, 출현 지역, 삽 횟수 검색";
    panel.innerHTML = `
        ${renderGuideSearch("monster", "몬스터", placeholder, monsters.length)}
        <div class="panel-heading">
            <p class="panel-label">DETAIL</p>
            <h2 class="game-section-title">${escapeHtml(category.title)}</h2>
            ${lead ? `<p class="section-lead">${escapeHtml(lead)}</p>` : ""}
            ${renderGroupChart(indexGroups, monsters.length)}
        </div>
        ${renderResearchSummary(category.research)}
        <div id="monster-search-results">
            ${renderMonsterIndex(indexGroups, visuals)}
            ${sections
                .filter((section) => section.monsters.length > 0)
                .map((section) => renderMonsterSection(section.label, section.title, section.copy, section.monsters, visuals))
                .join("")}
        </div>
    `;
    bindMonsterSearch(panel, monsters.length);
    bindHpOrder(panel);
}

function renderMonsterSection(label, title, copy, monsters, visuals) {
    const cards = monsters.map((monster) => renderMonsterCard(monster, visuals)).join("");

    return `
        <section class="monster-section" data-monster-section>
            <div class="monster-section-heading">
                <div>
                    <p class="panel-label">${escapeHtml(label)}</p>
                    <h3 class="game-section-title">${escapeHtml(title)}</h3>
                </div>
                <p class="monster-section-copy">${escapeHtml(copy)}</p>
            </div>
            <div class="monster-card-list">${cards}</div>
        </section>
    `;
}

function renderIndexLinks(monsters, visuals) {
    return monsters
        .map((monster) => `
            <a class="tab-button monster-index-link" href="#monster-${escapeHtml(monster.id)}" data-monster-link data-monster-search="${escapeHtml(getMonsterSearchText(monster, visuals))}">
                <span class="index-portrait">${monster.image
                    ? `<img src="${escapeHtml(guidePreview(monster.image))}" alt="" width="140" height="116" loading="lazy" decoding="async">`
                    : '<span class="portrait-missing">이미지 없음</span>'}</span>
                <span class="monster-index-subname">${escapeHtml(monster.nameKr ?? "-")}</span>
                <span class="monster-index-name" lang="en">${escapeHtml(monster.name)}</span>
                ${renderHpChart(monster, visuals, true)}
            </a>
        `)
        .join("");
}

function renderMonsterCard(monster, visuals) {
    // 한 몬스터의 태그와 상세 메타데이터를 모아 이미지 카드 한 장으로 렌더링합니다.
    const sectionTag = monster.section ? getMonsterSectionLabel(monster.section) : null;
    const tags = [];
    const metaBlocks = [];

    if (sectionTag) {
        tags.push(`<span class="monster-tag">${escapeHtml(sectionTag)}</span>`);
    }
    if (monster.tier !== undefined && monster.tier !== null && monster.tier !== "") {
        tags.push(`<span class="monster-tag">${escapeHtml(`TIER ${monster.tier}`)}</span>`);
    }
    if (monster.threatLevel) {
        tags.push(`<span class="monster-tag monster-tag-accent">${escapeHtml(`THREAT ${monster.threatLevel}`)}</span>`);
        metaBlocks.push(renderMetaBlock("위협도", monster.threatLevel));
    }
    if (isDummyMonster(monster)) {
        tags.push('<span class="monster-tag monster-tag-dummy">DUMMY</span>');
    }
    const hp = renderHpChart(monster, visuals);
    if (monster.health && !hp) {
        metaBlocks.unshift(renderMetaBlock("체력·처치", monster.health));
    }
    if (monster.spawn) {
        metaBlocks.push(renderMetaBlock("출현", monster.spawn));
    }
    for (const stat of monster.stats ?? []) {
        metaBlocks.push(renderMetaBlock(stat.label, stat.value));
    }
    if (monster.detection) {
        metaBlocks.push(renderMetaBlock("감지·발동", monster.detection));
    }
    if (monster.damage) {
        metaBlocks.push(renderMetaBlock("피해", monster.damage));
    }
    if (monster.strength) {
        metaBlocks.push(renderMetaBlock("잡기 요구 힘", monster.strength));
    }
    if (monster.stun) {
        metaBlocks.push(renderMetaBlock("기절", monster.stun));
    }
    if (monster.cashDrop) {
        metaBlocks.push(renderMetaBlock("드롭", monster.cashDrop));
    }
    if (monster.loot) {
        metaBlocks.push(renderMetaBlock("전리품", monster.loot));
    }
    if (monster.description) {
        metaBlocks.push(renderMetaBlock("설명", monster.description, true));
    }
    if (monster.strategy) {
        metaBlocks.push(renderMetaBlock("공략", monster.strategy, true));
    }
    if (monster.versionNote) {
        metaBlocks.push(renderMetaBlock("버전 주의", monster.versionNote, true));
    }
    if (isHttpUrl(monster.imagePage)) {
        metaBlocks.push(renderMetaBlock("사진", renderSourceList([{ label: "원본 이미지 보기", url: monster.imagePage }]), false, true));
    }

    return `
        <article class="monster-card pixel-box" id="monster-${escapeHtml(monster.id)}" tabindex="-1" aria-label="${escapeHtml(monster.nameKr || monster.name)}" data-monster-card data-monster-search="${escapeHtml(getMonsterSearchText(monster, visuals))}">
            <div class="monster-portrait">
                <div class="monster-card-media">${renderCardMedia(monster.image, monster.nameKr || monster.name, 320)}</div>
                ${hp}
                ${renderMonsterMoons(visuals.byMonster.get(monster.id))}
            </div>
            <div class="monster-card-copy">
                <div class="monster-card-header">
                    <div>
                        <h3>${escapeHtml(monster.nameKr || monster.name)}</h3>
                        ${monster.nameKr ? `<p class="monster-card-subtitle" lang="en">${escapeHtml(monster.name)}</p>` : ""}
                    </div>
                    <div class="monster-card-tags">
                        ${tags.join("")}
                    </div>
                </div>
                <dl class="monster-meta-list">${metaBlocks.join("")}</dl>
            </div>
        </article>
    `;
}

function renderRelease(release) {
    return `
        <section class="game-release" aria-label="공개 버전과 업데이트 내역">
            <div class="release-meta">
                <strong>${escapeHtml(release.version)}</strong>
                ${release.buildId ? `<span>빌드 ${escapeHtml(release.buildId)}</span>` : ""}
                <span>${escapeHtml(release.releasedAt)} 배포</span>
                <span>${escapeHtml(release.verifiedAt)} 기준</span>
            </div>
            <details class="release-details">
                <summary>업데이트 내역과 출처</summary>
                ${release.history?.length ? `<ol class="patch-history">${release.history.map(event => `
                    <li><strong>${escapeHtml(event.version)}</strong>
                    <time>${escapeHtml(event.releasedAt)}</time>
                    <p>${escapeHtml(event.summary)} ${isHttpUrl(event.url) ? `<a href="${escapeHtml(event.url)}" target="_blank" rel="noopener noreferrer">출처</a>` : ""}</p></li>
                `).join("")}</ol>` : `<ul>${release.highlights.map((text) => `<li>${escapeHtml(text)}</li>`).join("")}</ul>`}
                <div class="release-sources">${renderSourceList(release.sources)}</div>
            </details>
        </section>
    `;
}

function renderResearchSummary(research) {
    if (!research) {
        return "";
    }

    const metaBlocks = [];
    if (research.gameVersion) {
        metaBlocks.push(renderMetaBlock("검증 버전", research.gameVersion));
    }
    if (research.verifiedAt) {
        metaBlocks.push(renderMetaBlock("확인일", research.verifiedAt));
    }
    if (research.method) {
        metaBlocks.push(renderMetaBlock("정리 기준", research.method, true));
    }
    if (Array.isArray(research.notes) && research.notes.length > 0) {
        const noteMarkup = research.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join("");
        metaBlocks.push(renderMetaBlock("읽기 전 주의", `<ul>${noteMarkup}</ul>`, true, true));
    }
    if (Array.isArray(research.sources) && research.sources.length > 0) {
        const sourceMarkup = research.sources
            .filter((source) => /^https:\/\//.test(String(source?.url ?? "")))
            .map((source) => `
                <li>
                    <a href="${escapeHtml(source.url)}" target="_blank" rel="noreferrer noopener">
                        ${escapeHtml(source.label ?? source.url)}
                    </a>
                    ${source.type ? ` <span>(${escapeHtml(source.type)})</span>` : ""}
                </li>
            `)
            .join("");
        if (sourceMarkup) {
            metaBlocks.push(renderMetaBlock("근거 자료", `<ul>${sourceMarkup}</ul>`, true, true));
        }
    }

    if (metaBlocks.length === 0) {
        return "";
    }

    return `
        <details class="research-note">
            <summary>이 주제의 조사 기준과 출처${research.verifiedAt ? ` · ${escapeHtml(research.verifiedAt)}` : ""}${research.baselineAt ? ` · 기존 수치 ${escapeHtml(research.baselineAt)}` : ""}</summary>
            <dl class="monster-meta-list">${metaBlocks.join("")}</dl>
        </details>
    `;
}

function renderRecordCard(category, group, entry) {
    // 지도/아이템/모드 항목의 가격, 명령어, 설명, 설치 링크를 카드 메타 블록으로 변환합니다.
    const name = entry.name ?? entry.id;
    const subtitle = entry.nameKr ? `<p class="monster-card-subtitle">${escapeHtml(entry.nameKr)}</p>` : "";
    const priceValue = entry.price ?? entry.priceRange;
    const stats = Array.isArray(entry.stats) ? entry.stats : [];
    const sources = Array.isArray(entry.sources) ? entry.sources : [];
    const priceLabel = category.id === "maps" ? "입장료" : (entry.priceRange !== undefined ? "가격대" : "가격");
    const tags = [];
    const metaBlocks = [];

    if (group.label ?? group.title) {
        tags.push(`<span class="monster-tag">${escapeHtml(group.label ?? group.title)}</span>`);
    }
    if (priceValue !== undefined) {
        tags.push(`<span class="monster-tag monster-tag-accent">${escapeHtml(priceLabel)} ${escapeHtml(priceValue)}</span>`);
    }
    if (entry.terminalCommand) {
        tags.push(`<span class="monster-tag">${escapeHtml(entry.terminalCommand)}</span>`);
    }

    if (entry.description) {
        metaBlocks.push(renderMetaBlock("설명", entry.description, true));
    }
    if (entry.usage) {
        metaBlocks.push(renderMetaBlock("활용", entry.usage, true));
    }
    if (entry.caution) metaBlocks.push(renderMetaBlock("주의사항", entry.caution, true));
    if (entry.versionNote) metaBlocks.push(renderMetaBlock("버전 변경", entry.versionNote, true));
    stats.forEach((stat) => {
        if (!stat?.label || stat.value === undefined || stat.value === null || stat.value === "") {
            return;
        }
        metaBlocks.push(renderMetaBlock(stat.label, stat.value));
    });
    if (entry.installLink) {
        const installMarkup = /^https?:\/\//.test(entry.installLink)
            ? `<a href="${escapeHtml(entry.installLink)}" target="_blank" rel="noreferrer">설치 링크 열기</a>`
            : escapeHtml(entry.installLink);
        metaBlocks.push(renderMetaBlock("설치 링크", installMarkup, false, true));
    }
    if (sources.length > 0) {
        metaBlocks.push(renderMetaBlock("출처", renderSourceList(sources), true, true));
    }

    metaBlocks.push(
        renderMetaBlock(
            "바로가기",
            `<a href="#${escapeHtml(category.id)}-${escapeHtml(entry.id)}">이 카드 위치</a>`,
            false,
            true,
        )
    );

    return `
        <article class="monster-card record-card pixel-box" id="${escapeHtml(category.id)}-${escapeHtml(entry.id)}" tabindex="-1" aria-label="${escapeHtml(name)}" data-record-card data-record-search="${escapeHtml(getRecordSearchText(entry))}">
            <div class="monster-card-media">
                ${renderCardMedia(entry.image, name, 320)}
            </div>
            <div class="monster-card-copy">
                <div class="monster-card-header">
                    <div>
                        <p class="monster-card-kicker">${escapeHtml(category.label)} CARD</p>
                        <h3>${escapeHtml(name)}</h3>
                        ${subtitle}
                    </div>
                    <div class="monster-card-tags">${tags.join("")}</div>
                </div>
                <dl class="monster-meta-list">${metaBlocks.join("")}</dl>
            </div>
        </article>
    `;
}

function renderMetaBlock(label, value, wide = false, raw = false) {
    return `
        <div class="${wide ? "monster-meta-wide" : ""}">
            <dt>${escapeHtml(label)}</dt>
            <dd>${raw ? value : escapeHtml(value)}</dd>
        </div>
    `;
}

function renderSourceList(sources) {
    const items = sources
        .map((source) => {
            if (!source?.url || !isHttpUrl(source.url)) {
                return "";
            }

            const label = source.label || source.url;
            const checkedAt = source.checkedAt ? ` <span>(확인 ${escapeHtml(source.checkedAt)})</span>` : "";
            return `<li><a href="${escapeHtml(source.url)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>${checkedAt}</li>`;
        })
        .filter(Boolean)
        .join("");

    return items ? `<ul>${items}</ul>` : "<span>-</span>";
}

function renderListItemContent(item) {
    return formatStructuredText(item);
}

function formatStructuredText(value) {
    const text = String(value ?? "");
    const urlPattern = /https?:\/\/[^\s<>"']+/g;
    let cursor = 0;
    let rendered = "";

    for (const match of text.matchAll(urlPattern)) {
        rendered += escapeHtml(text.slice(cursor, match.index));
        const href = escapeHtml(match[0]);
        rendered += `<a href="${href}" target="_blank" rel="noreferrer">${href}</a>`;
        cursor = match.index + match[0].length;
    }

    rendered += escapeHtml(text.slice(cursor));
    return rendered.replace(/(\s)(\d+\s:)/g, "<br>$2");
}

function renderCardMedia(image, alt, size) {
    if (image) {
        // 상세 카드의 이미지 영역을 미리 확보해 지연 로딩 중에도 링크 위치를 유지합니다.
        const dimensions = size ? ` width="${size}" height="${size}"` : "";
        return `<img src="${escapeHtml(guidePreview(image))}" alt="${escapeHtml(alt)}"${dimensions} loading="lazy" decoding="async">`;
    }

    return `<div class="monster-image-placeholder" aria-label="${escapeHtml(alt)} image unavailable">NO IMAGE</div>`;
}

function renderMonsterIndex(groups, visuals) {
    const visibleGroups = groups.filter((group) => group.monsters.length > 0);
    if (visibleGroups.length === 0) {
        return "";
    }

    return `
        <div class="monster-index pixel-box">
            <div class="monster-index-header">
                <h3>몬스터 도감</h3>
                ${visuals.hpScale ? `<p class="monster-index-copy">${visuals.shovelHealth
                    ? `처치에 필요한 삽 유효 타격을 ${visuals.hpScale}회 눈금으로 비교합니다. 빗금은 조건에 따른 추가 횟수입니다.`
                    : `전체 최고 체력 ${visuals.hpScale} HP 기준입니다. 빗금은 늘어날 수 있는 체력을 나타냅니다.`}</p>
                    <button type="button" class="hp-order" aria-pressed="false">${visuals.shovelHealth
                        ? "구역별 최소 삽 횟수 많은 순" : "티어별 기본 체력 높은 순"}</button>` : ""}
            </div>
            ${visibleGroups
                .map((group) => `
                    <div class="monster-index-group" data-monster-index-group>
                        <p class="panel-label">${escapeHtml(group.label)}</p>
                        <div class="monster-index-list">${renderIndexLinks(group.monsters, visuals)}</div>
                    </div>
                `)
                .join("")}
        </div>
    `;
}

function isDummyMonster(monster) {
    return monster.section === "dummy";
}

function getMonsterSectionLabel(section) {
    if (section === "inside") {
        return "내부";
    }
    if (section === "outside") {
        return "외부";
    }
    if (section === "daytime") {
        return "주간";
    }
    if (section === "company") {
        return "회사 건물";
    }
    return "더미";
}

function getPreferredCategoryId(categories) {
    if (!Array.isArray(categories) || categories.length === 0) {
        return null;
    }

    const monsterCategory = categories.find((category) => category.id === "monsters");
    return monsterCategory?.id ?? categories[0].id;
}

function resolveActiveCategory(categories, state) {
    if (categories.length === 0) {
        state.subtabId = null;
        return null;
    }

    const matched = categories.find((category) => category.id === state.subtabId);
    if (matched) {
        return matched;
    }

    state.subtabId = categories[0].id;
    return categories[0];
}

function buildHashRoutes(data) {
    // #monster-id, #category-entry-id 같은 해시를 현재 탭/카테고리 상태로 역매핑합니다.
    const routes = new Map();

    for (const tabId of ["guides"]) {
        const categories = data[tabId] ?? [];

        categories.forEach((category) => {
            routes.set(category.id, { tabId, subtabId: category.id });

            (category.monsters ?? []).forEach((monster) => {
                routes.set(`monster-${monster.id}`, { tabId, subtabId: category.id });
            });

            (category.groups ?? []).forEach((group) => {
                (group.entries ?? []).forEach((entry) => {
                    routes.set(`${category.id}-${entry.id}`, { tabId, subtabId: category.id });
                });
            });
        });
    }

    return routes;
}

function applyHashState(hash, state, hashRoutes) {
    const route = hashRoutes.get(normalizeHash(hash));
    if (!route) {
        return false;
    }

    state.tabId = route.tabId;
    state.subtabId = route.subtabId;
    return true;
}

function bindHashNavigation(tabs, state, data, hashRoutes, tabList, subtabList, panel) {
    // 같은 주제 안에서는 필터가 대상을 가린 경우에만 검색을 초기화합니다.
    const restoreLocation = () => {
        const targetId = normalizeHash(window.location.hash);
        const previous = state.subtabId;
        const compare = state.tools?.comparisonTopic(window.location.hash);
        if (compare) {
            state.subtabId = compare;
        } else if (!targetId) {
            state.tabId = "guides";
            state.subtabId = getPreferredCategoryId(data.guides);
        } else if (!applyHashState(window.location.hash, state, hashRoutes)) {
            return;
        }
        if (previous !== state.subtabId || document.getElementById(targetId)?.hidden) {
            renderPage(tabs, state, data, tabList, subtabList, panel);
        }
        state.tools?.visit(window.location.hash);
        if (!compare) scrollToHashTarget(window.location.hash);
    };

    window.addEventListener("hashchange", restoreLocation);
    // 같은 주소의 검색 결과를 다시 선택하면 hashchange가 발생하지 않습니다.
    document.addEventListener("click", (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest("a[href]");
        if (!link || link.target || link.hasAttribute("download") || link.href !== window.location.href) return;
        if (!hashRoutes.has(normalizeHash(link.hash))) return;
        event.preventDefault();
        restoreLocation();
    });
}

function scrollToHashTarget(hash) {
    const targetId = normalizeHash(hash);
    if (!targetId) {
        return;
    }

    requestAnimationFrame(() => {
        if (hash !== window.location.hash) return;
        const activeButton = document.querySelector(".subtab-button.is-active");
        const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
        if (activeButton?.dataset.categoryId === targetId) {
            // 고정된 탭의 현재 위치 대신 본문 시작점에서 탭 높이와 여백을 뺍니다.
            const tabs = activeButton.closest(".game-tabs");
            const panel = document.getElementById("game-panel");
            const gap = parseFloat(getComputedStyle(panel).marginTop) || 0;
            activeButton.focus({ preventScroll: true });
            window.scrollTo({ top: window.scrollY + panel.getBoundingClientRect().top - tabs.offsetHeight - gap, behavior });
            return;
        }

        const target = document.getElementById(targetId);
        if (!target) return;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ behavior, block: "start" });
    });
}

function normalizeHash(hash) {
    return String(hash ?? "").replace(/^#/, "");
}

function createSectionButton(label, className, isActive) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.setAttribute("aria-pressed", String(isActive));
    if (isActive) {
        button.classList.add("is-active");
    }
    return button;
}

function syncActiveButton(container, activeButton) {
    container.querySelectorAll("button").forEach((node) => {
        const isActive = node === activeButton;
        node.classList.toggle("is-active", isActive);
        node.setAttribute("aria-pressed", String(isActive));
    });
    activeButton.classList.add("is-active");
}

function announceCategory(category, panel) {
    const status = document.getElementById("game-view-status");
    const label = category?.label ?? category?.title ?? "가이드";
    panel.setAttribute("aria-label", `${label} 가이드 내용`);
    if (status) {
        status.textContent = category ? `${label} 가이드를 열었습니다.` : "표시할 가이드가 없습니다.";
    }
}

function bindMonsterSearch(panel, totalCount) {
    const input = panel.querySelector("#monster-search");
    const output = panel.querySelector("#monster-search-count");
    const empty = panel.querySelector("#monster-search-empty");
    const results = panel.querySelector("#monster-search-results");
    const cards = Array.from(panel.querySelectorAll("[data-monster-card]"));
    const links = Array.from(panel.querySelectorAll("[data-monster-link]"));

    if (!input || !output || !empty || !results) {
        return;
    }

    input.addEventListener("input", () => {
        const query = normalizeSearchText(input.value);
        let visibleCount = 0;

        cards.forEach((card) => {
            const matches = !query || card.dataset.monsterSearch.includes(query);
            card.hidden = !matches;
            visibleCount += matches ? 1 : 0;
        });
        links.forEach((link) => {
            link.hidden = Boolean(query) && !link.dataset.monsterSearch.includes(query);
        });
        panel.querySelectorAll("[data-monster-index-group]").forEach((group) => {
            group.hidden = !group.querySelector("[data-monster-link]:not([hidden])");
        });
        panel.querySelectorAll("[data-monster-section]").forEach((section) => {
            section.hidden = !section.querySelector("[data-monster-card]:not([hidden])");
        });

        output.textContent = query ? `${visibleCount}개 결과` : `전체 ${totalCount}개`;
        empty.hidden = visibleCount !== 0;
        results.hidden = visibleCount === 0;
    });
}

function getMonsterSearchText(monster, visuals) {
    const hp = visuals.hpByMonster.get(monster.id);
    return [
        monster.name,
        monster.nameKr,
        visuals.shovelHealth ? monster.health : hp ? `HP ${hp.base} 체력 ${hp.base} ${hp.base}HP` : "",
        monster.section,
        monster.section ? getMonsterSectionLabel(monster.section) : "",
        monster.tier ? `tier ${monster.tier} 위험도 ${monster.tier} ${monster.tier}티어` : monster.spawn
    ].map(normalizeSearchText).join(" ");
}

function normalizeSearchText(value) {
    return String(value ?? "").toLocaleLowerCase("ko").replace(/\s+|,(?=\d{3}\b)/g, "");
}

function getRecordSearchText(entry, scrapById) {
    const scrapTerms = (entry.loot?.items ?? []).flatMap(({ id }) => {
        const item = scrapById?.get(id);
        return item ? [item.name, item.nameKr, ...(item.aliases ?? [])] : [];
    });
    return [
        entry.id,
        entry.name,
        entry.nameKr,
        entry.price ?? entry.priceRange,
        entry.terminalCommand,
        entry.caution,
        entry.versionNote,
        entry.version,
        ...scrapTerms,
        ...(entry.spawnMonsters ?? []).flatMap((monster) => [monster.name, monster.nameKr, monster.chance]),
        ...(Array.isArray(entry.aliases) ? entry.aliases : []),
        ...(Array.isArray(entry.stats)
            ? entry.stats.flatMap((stat) => [stat?.label, stat?.value])
            : []),
    ].map(normalizeSearchText).join(" ");
}

function bindRecordSearch(panel, totalCount) {
    const input = panel.querySelector("#record-search");
    const output = panel.querySelector("#record-search-count");
    const empty = panel.querySelector("#record-search-empty");
    const cards = Array.from(panel.querySelectorAll("[data-record-card]"));

    if (!input || !output || !empty) {
        return;
    }

    input.addEventListener("input", () => {
        const query = normalizeSearchText(input.value);
        let visibleCount = 0;

        cards.forEach((card) => {
            const matches = !query || card.dataset.recordSearch.includes(query);
            card.hidden = !matches;
            visibleCount += matches ? 1 : 0;
        });
        panel.querySelectorAll("[data-record-section]").forEach((section) => {
            section.hidden = !section.querySelector("[data-record-card]:not([hidden])");
        });

        output.textContent = query ? `${visibleCount}개 결과` : `전체 ${totalCount}개`;
        empty.hidden = visibleCount !== 0;
    });
}

function isHttpUrl(value) {
    return /^https?:\/\//.test(String(value ?? ""));
}

function escapeHtml(value) {
    // JSON에서 온 문자열을 innerHTML에 넣기 전에 기본 HTML 이스케이프를 적용합니다.
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

loadGamePage();
