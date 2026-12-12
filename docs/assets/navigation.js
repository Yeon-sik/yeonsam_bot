(function initializeNavigation() {
    const base = new URL("../", document.currentScript.src);
    const home = document.getElementById("main-content");
    if (!home) {
        const target = document.querySelector(".page-shell, .policy-page");
        target.insertAdjacentHTML("beforebegin", `
            <header class="site-header">
                <div class="home-width">
                    <a class="brand" aria-label="연삼이 홈" href="${base}index.html">
                        <img width="40" height="40" src="${base}assets/yeonsam-avatar-sm.webp" alt="">YEONSAM
                    </a>
                    <nav id="main-menu" class="top-nav" aria-label="주요 메뉴">
                        <a href="${base}index.html#game">게임 가이드</a>
                        <a href="${base}index.html#features">명령어</a>
                        <a href="${base}index.html#local">PC 실행</a>
                        <a href="${base}index.html#faq">자주 묻는 질문</a>
                        <a href="${base}status.html">서비스 상태</a>
                    </nav>
                </div>
            </header>`);
    }

    const header = document.querySelector(".site-header");
    const menu = header.querySelector(".top-nav");
    const links = Array.from(menu.querySelectorAll("a"));
    if (home) {
        const sections = links.filter(link => link.hash).map(link => document.querySelector(link.hash));
        function markSection() {
            const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
            const active = atBottom ? sections.length - 1 : sections.findLastIndex(section => section.getBoundingClientRect().top <= 150);
            links.forEach((link, i) => {
                if (active === i && !link.hasAttribute("aria-current")) link.setAttribute("aria-current", "location");
                if (active !== i) link.removeAttribute("aria-current");
            });
        }
        markSection();
        window.addEventListener("scroll", markSection, { passive: true });
        window.addEventListener("resize", markSection);
    } else if (document.body.dataset.gameJson) {
        links[0].setAttribute("aria-current", "location");
    } else if (document.getElementById("service-status")) {
        links.at(-1).setAttribute("aria-current", "page");
    }

    const magnifier = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>';
    menu.insertAdjacentHTML("beforebegin", `
        <button type="button" class="nav-toggle" aria-label="공략 통합 검색" aria-expanded="false" aria-controls="guide-lookup">${magnifier}</button>
        <button type="button" class="nav-toggle" aria-label="주요 메뉴" aria-expanded="false" aria-controls="main-menu">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18M3 12h18M3 19h18"/></svg>
        </button>`);
    menu.insertAdjacentHTML("afterend", `
        <div id="guide-lookup" role="search" aria-label="공략 통합 검색">
            <label class="lookup-input">${magnifier}
                <input id="guide-query" type="search" placeholder="공략 통합 검색" autocomplete="off" aria-label="게임, 주제, 공략 검색" aria-controls="lookup-results" aria-keyshortcuts="/">
                <kbd aria-hidden="true">/</kbd>
            </label>
            <div class="lookup-panel" hidden>
                <p role="status"></p>
                <div id="lookup-results"></div>
            </div>
        </div>`);

    const [searchToggle, menuToggle] = header.querySelectorAll(".nav-toggle");
    const input = header.querySelector("#guide-query");
    const panel = header.querySelector(".lookup-panel");
    const results = header.querySelector("#lookup-results");
    const normalize = value => value.toLowerCase().replace(/[\s.\-_]+/g, "");
    const entries = (window.YEONSAM_GUIDE_INDEX ?? []).map(entry => ({
        ...entry,
        name: normalize(entry.title),
        terms: [entry.title, entry.topic, entry.game, entry.keywords].map(normalize)
    }));
    const games = entries.filter(entry => !entry.topic);
    header.classList.add("enhanced");
    if (!entries.length) {
        input.closest('[role="search"]').hidden = true;
        searchToggle.hidden = true;
    }

    function showResults() {
        const query = normalize(input.value);
        const words = input.value.toLowerCase().split(/\s+/).map(normalize).filter(Boolean);
        // '레포'처럼 다른 게임의 항목명에도 들어가는 게임 별칭은 해당 가이드를 우선합니다.
        const game = games.find(entry => entry.name === query || entry.keywords.split(/\s+/).some(alias => normalize(alias) === query));
        function rank(entry) {
            if (!entry.topic || entry.name === query) return 0;
            if (entry.name.startsWith(query)) return 1;
            return entry.name.includes(query) ? 2 : 3;
        }
        const matches = query ? entries
            .filter(entry => game ? entry.game === game.game : words.every(word => entry.terms.some(term => term.includes(word))))
            .sort((a, b) => rank(a) - rank(b)) : games;

        panel.querySelector("p").textContent = !query ? "게임별 가이드" : matches.length
            ? `검색 결과 ${matches.length}개` : "일치하는 공략이 없습니다. 다른 이름으로 검색해 보세요.";
        const list = document.createDocumentFragment();
        for (const entry of matches) {
            const link = document.createElement("a");
            link.href = new URL(entry.href, base);
            if (entry.image) {
                const image = new Image(44, 40);
                image.loading = "lazy";
                image.src = new URL(entry.image, base);
                image.alt = "";
                link.append(image);
            } else {
                link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3"/></svg>';
            }
            const title = document.createElement("strong");
            title.textContent = entry.title;
            link.append(title);
            if (entry.topic) {
                const context = document.createElement("span");
                context.textContent = `${entry.game} · ${entry.topic}`;
                link.append(context);
            }
            list.append(link);
        }
        results.replaceChildren(list);
        results.scrollTop = 0;
        panel.hidden = false;
    }

    function closeNavigation() {
        menuToggle.setAttribute("aria-expanded", "false");
        searchToggle.setAttribute("aria-expanded", "false");
        panel.hidden = true;
    }

    function openSearch() {
        menuToggle.setAttribute("aria-expanded", "false");
        searchToggle.setAttribute("aria-expanded", "true");
        if (header.getBoundingClientRect().top < 0) header.scrollIntoView({ behavior: "instant" });
        input.focus();
        input.select();
        if (panel.hidden) showResults();
    }

    menuToggle.addEventListener("click", () => {
        const open = menuToggle.getAttribute("aria-expanded") === "false";
        closeNavigation();
        menuToggle.setAttribute("aria-expanded", String(open));
    });
    searchToggle.addEventListener("click", () => panel.hidden ? openSearch() : closeNavigation());
    input.addEventListener("focus", showResults);
    input.addEventListener("input", showResults);
    input.addEventListener("click", () => { if (panel.hidden) showResults(); });
    document.addEventListener("click", event => {
        if (!header.contains(event.target) || event.target.closest("a")) closeNavigation();
    });
    document.addEventListener("focusin", event => {
        if (!event.target.closest('#guide-lookup, .nav-toggle, #main-menu')) closeNavigation();
        if (menu.contains(event.target) && !panel.hidden) closeNavigation();
    });
    window.matchMedia("(max-width: 980px)").addEventListener("change", closeNavigation);
    document.addEventListener("keydown", event => {
        if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
        const target = event.target;
        if (event.key === "/" && entries.length && !target.matches("input, textarea, select") && !target.isContentEditable) {
            event.preventDefault();
            openSearch();
        } else if (event.key === "Escape" && header.contains(target)) {
            event.preventDefault();
            if (!panel.hidden) (searchToggle.offsetWidth ? searchToggle : input).focus();
            else if (menuToggle.offsetWidth) menuToggle.focus();
            closeNavigation();
        } else if (!panel.hidden && (input === target || results.contains(target))) {
            if (event.key === "Enter" && target === input) {
                event.preventDefault();
                results.firstElementChild?.click();
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                if (event.key === "ArrowDown") {
                    (target === input ? results.firstElementChild : target.nextElementSibling)?.focus();
                } else {
                    (target === input ? results.lastElementChild : target.previousElementSibling ?? input)?.focus();
                }
            }
        }
    });
})();
