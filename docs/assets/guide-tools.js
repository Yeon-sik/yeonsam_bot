function createGuideTools(data, panel, visuals) {
    const records = new Map();
    for (const topic of data.guides) {
        for (const m of topic.monsters ?? []) records.set("monster-" + m.id, m);
        for (const group of topic.groups ?? []) {
            for (const item of group.entries ?? []) records.set(topic.id + "-" + item.id, item);
        }
    }
    const storageKey = "yeonsam:guide:" + data.slug;
    const filters = new Map();
    let saved = [], recent = [], persistent = true;
    try {
        const stored = JSON.parse(localStorage.getItem(storageKey));
        const valid = ids => [...new Set(Array.isArray(ids) ? ids : [])].filter(id => records.has(id));
        saved = valid(stored?.saved);
        recent = valid(stored?.recent).slice(0, 10);
    } catch { persistent = false; }
    function persist() {
        try { localStorage.setItem(storageKey, JSON.stringify({saved, recent})); }
        catch { persistent = false; }
    }

    const dialog = document.createElement("dialog");
    dialog.className = "guide-dialog";
    dialog.setAttribute("aria-labelledby", "tool-title");
    dialog.innerHTML = `<header><h2 id="tool-title"></h2><button type="button" autofocus aria-label="닫기">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M5 19 19 5"/></svg></button></header>
        <div class="tool-body"></div>`;
    document.body.append(dialog);
    const body = dialog.querySelector(".tool-body");
    const title = dialog.querySelector("h2");
    dialog.querySelector("button").onclick = () => dialog.close();
    dialog.addEventListener("click", e => {
        if (e.target.closest('a[href^="#"]')) dialog.close();
    });
    dialog.addEventListener("close", () => {
        if (comparisonTopic(location.hash)) history.replaceState(null, "", "#" + comparisonTopic(location.hash));
    });
    function show(kind, heading) {
        title.textContent = heading;
        dialog.dataset.kind = kind;
        body.replaceChildren();
        dialog.showModal();
    }

    async function copy(value, button) {
        const label = button.textContent;
        try {
            await navigator.clipboard.writeText(value);
            button.textContent = "복사 완료";
            setTimeout(() => { button.textContent = label; }, 1600);
        } catch {
            window.prompt("아래 내용을 복사하세요.", value);
        }
    }
    function share(hash, button) {
        const url = location.protocol === "file:"
            ? new URL(data.slug + ".html", "https://yeon-sik.github.io/yeonsam_bot/games/")
            : new URL(location.href);
        url.search = "";
        url.hash = hash;
        return copy(url.href, button);
    }

    function comparisonTopic(hash) {
        if (!hash.startsWith("#compare=")) return null;
        const ids = hash.slice(9).split(",");
        if (ids.length < 2 || ids.length > 3 || new Set(ids).size !== ids.length) return null;
        for (const prefix of ["monster-", "maps-"]) {
            if (ids.every(id => id.startsWith(prefix) && records.has(id))) return prefix === "maps-" ? "maps" : "monsters";
        }
        return null;
    }
    function compare(ids) {
        const moon = ids[0].startsWith("maps-");
        if (ids.length === 1) {
            const prefix = moon ? "maps-" : "monster-";
            ids.push([...records.keys()].find(id => id.startsWith(prefix) && id !== ids[0]));
        }
        show("compare", moon ? "달 비교" : "몬스터 비교");
        bindComparison(body, records, ids, visuals, share);
    }
    function visit(hash) {
        const id = hash.slice(1);
        if (dialog.open) dialog.close();
        if (comparisonTopic(hash)) {
            compare(hash.slice(9).split(","));
        } else if (records.has(id)) {
            recent = [id, ...recent.filter(key => key !== id)].slice(0, 10);
            persist();
        }
    }
    function gallery(id) {
        const images = [...panel.querySelectorAll("article[id]:not([hidden])")]
            .map(card => card.id).filter(key => records.get(key)?.image);
        let pos = images.indexOf(id);
        if (pos < 0) return;
        show("gallery", "원본 이미지");
        body.innerHTML = `<div class="gallery-controls">
            <button type="button">이전</button><output></output><button type="button">다음</button></div>`;
        const image = new Image();
        image.className = "gallery-image";
        const [prev, next] = body.querySelectorAll("button");
        const update = delta => {
            pos = (pos + delta + images.length) % images.length;
            const item = records.get(images[pos]);
            title.textContent = item.nameKr || item.name;
            body.querySelector("output").textContent = `${pos + 1} / ${images.length}`;
            image.alt = title.textContent;
            image.onerror = () => {
                image.onerror = null;
                image.src = guidePreview(item.image);
                body.querySelector("output").textContent += " · 미리보기";
            };
            image.src = item.image;
        };
        prev.disabled = next.disabled = images.length < 2;
        prev.onclick = () => update(-1);
        next.onclick = () => update(1);
        dialog.onkeydown = e => {
            if (dialog.dataset.kind !== "gallery") return;
            if (e.key === "ArrowLeft") update(-1);
            if (e.key === "ArrowRight") update(1);
        };
        update(0);
        body.prepend(image);
    }
    function refreshButtons() {
        for (const b of panel.querySelectorAll("[data-save-guide]")) {
            const active = saved.includes(b.closest("article").id);
            b.setAttribute("aria-pressed", active);
            b.textContent = active ? "저장됨" : "저장";
        }
        const count = panel.querySelector("[data-library]");
        if (count) count.textContent = saved.length ? "보관함 " + saved.length : "보관함";
    }
    function library() {
        show("library", "내 보관함");
        const links = (ids, empty, removable) => ids.length ? ids.map(id => {
            const item = records.get(id);
            const name = escapeHtml(item.nameKr || item.name);
            return `<div class="library-row"><a href="#${escapeHtml(id)}">
                ${item.image ? `<img alt="" width="42" height="42" src="${escapeHtml(guidePreview(item.image))}">` : ""}
                ${name}</a>${removable ? `<button type="button" data-remove="${escapeHtml(id)}" aria-label="${name} 저장 해제">해제</button>` : ""}</div>`;
        }).join("") : `<p class="tool-note">${empty}</p>`;
        function render() {
            body.innerHTML = `<p class="tool-note">${persistent ? "이 브라우저에만 저장됩니다. 디스코드의 즐겨찾기와는 별개입니다." : "브라우저 저장소를 사용할 수 없어 이 탭을 닫으면 사라집니다."}</p>
                <h3>저장한 공략</h3>${links(saved, "공략에서 저장을 눌러 모아 보세요.", true)}
                <div class="library-heading"><h3>최근 본 공략</h3>
                    ${recent.length ? '<button type="button" data-clear>기록 지우기</button>' : ""}</div>
                ${links(recent, "상세 링크로 연 공략이 최근 10개까지 표시됩니다.", false)}`;
            for (const button of body.querySelectorAll("[data-remove], [data-clear]")) {
                button.onclick = () => {
                    if (button.hasAttribute("data-clear")) recent = [];
                    else saved = saved.filter(id => id !== button.dataset.remove);
                    persist();
                    render();
                    refreshButtons();
                    (body.querySelector("button") || dialog.querySelector("button")).focus();
                };
            }
        }
        render();
    }

    const lethal = data.slug === "LethalCompany";
    const calcLabel = lethal ? "할당량 계산" : "업그레이드 계산";
    const svg = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
    function decorate(topic) {
        const moon = topic === "maps";
        const firstId = [...records.keys()].find(key => key.startsWith(moon ? "maps-" : "monster-"));
        const bar = document.createElement("div");
        bar.className = "guide-tools";
        bar.innerHTML = `<button type="button" data-start-compare>${svg("M3 4h7v16H3zm11 0h7v16h-7z")}${moon ? "달 비교" : "몬스터 비교"}</button>
            <button type="button" data-calc>${svg("M4 2h16v20H4zM8 7h8M8 12h1m3 0h1m3 0h.1M8 17h1m3 0h1m3 0h.1")}${calcLabel}</button>
            <button type="button" data-library></button>`;
        panel.prepend(bar);
        bar.querySelector("[data-start-compare]").onclick = () => compare([firstId]);
        bar.querySelector("[data-calc]").onclick = () => {
            show("calc", calcLabel);
            bindCalculator(body, data);
        };
        bar.querySelector("[data-library]").onclick = library;

        for (const article of panel.querySelectorAll("article[id]")) {
            const item = records.get(article.id);
            if (!item) continue;
            const actions = document.createElement("div");
            actions.className = "guide-actions";
            actions.innerHTML = `<button type="button" data-save-guide>저장</button>
                ${moon || topic === "monsters" ? '<button type="button" data-compare>비교</button>' : ""}
                <button type="button" data-share>링크 복사</button>
                ${item.terminalCommand ? '<button type="button" data-command>명령어 복사</button>' : ""}`;
            const content = article.querySelector(".monster-card-copy, .moon-overview");
            content?.append(actions);
            const picture = article.querySelector(".monster-card-media img");
            if (picture) {
                const expand = document.createElement("button");
                expand.className = "expand-image";
                expand.type = "button";
                expand.setAttribute("aria-label", (item.nameKr || item.name) + " 이미지 확대");
                picture.replaceWith(expand);
                expand.append(picture);
                expand.insertAdjacentHTML("beforeend", svg("M16 16l5 5M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M7 10h6m-3-3v6"));
            }
        }
        refreshButtons();
        const input = panel.querySelector("#record-search, #monster-search");
        if (input) {
            input.addEventListener("input", () => filters.set(topic, input.value));
            if (filters.has(topic)) {
                input.value = filters.get(topic);
                input.dispatchEvent(new Event("input"));
                if (document.getElementById(location.hash.slice(1))?.hidden) {
                    input.value = "";
                    input.dispatchEvent(new Event("input"));
                }
            }
        }
    }

    panel.addEventListener("click", event => {
        const button = event.target.closest("button");
        const id = button?.closest("article")?.id;
        if (!records.has(id)) return;
        if (button.matches(".expand-image")) gallery(id);
        if (button.hasAttribute("data-save-guide")) {
            saved = saved.includes(id) ? saved.filter(key => key !== id) : [id, ...saved];
            persist();
            refreshButtons();
        }
        if (button.hasAttribute("data-compare")) compare([id]);
        if (button.hasAttribute("data-share")) share("#" + id, button);
        if (button.hasAttribute("data-command")) copy(records.get(id).terminalCommand, button);
    });
    return { comparisonTopic, decorate, visit };
}
