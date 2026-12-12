(function initializeSite() {
    const config = window.YEONSAM_SITE_CONFIG ?? {};
    const installLink = document.getElementById("install-bot-link");
    const installHelp = document.getElementById("install-help");
    const applicationId = String(config.discordApplicationId ?? "").trim();

    if (installLink && /^\d{15,25}$/.test(applicationId)) {
        const query = new URLSearchParams({
            client_id: applicationId,
            scope: "bot applications.commands",
            permissions: "134269952"
        });
        installLink.href = `https://discord.com/oauth2/authorize?${query.toString()}`;
        installLink.lastChild.textContent = "Discord에 연삼이 추가";
        if (installHelp) {
            installHelp.textContent = "채널 보기·메시지·임베드·파일 첨부·닉네임 관리 권한만 요청합니다.";
        }
    }

    const supportUrl = String(config.supportUrl ?? "").trim();
    if (/^https:\/\//.test(supportUrl)) {
        document.querySelectorAll("[data-support-link]").forEach((link) => {
            link.href = supportUrl;
        });
    }

    const filter = document.getElementById("command-filter");
    if (filter) {
        const groups = document.querySelectorAll(".command-group");
        const result = document.getElementById("command-result");
        const roles = document.querySelectorAll(".role-filter button");
        const empty = document.querySelector(".command-empty");
        const normalize = (value) => value.toLowerCase().replace(/\s+/g, "");
        let role = "all";
        function filterCommands() {
            const query = normalize(filter.value);
            let count = 0;
            for (const group of groups) {
                const topic = normalize(group.querySelector("div").textContent);
                const allowed = role === "all" || role === group.dataset.access;
                for (const item of group.querySelectorAll("li")) {
                    item.hidden = !allowed || (!topic.includes(query) && !normalize(item.textContent).includes(query));
                    if (!item.hidden) count++;
                }
                group.hidden = !group.querySelector("li:not([hidden])");
            }
            result.textContent = `명령어 ${count}개`;
            empty.hidden = count !== 0;
            roles.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.role === role)));
        }
        function resetCommands() {
            filter.value = "";
            role = "all";
            filterCommands();
        }
        filter.closest("label").hidden = false;
        document.querySelector(".command-tools").hidden = false;
        filter.addEventListener("input", filterCommands);
        roles.forEach(button => button.addEventListener("click", () => {
            role = button.dataset.role;
            filterCommands();
        }));
        empty.querySelector("button").addEventListener("click", () => {
            resetCommands();
            filter.focus();
        });
        installHelp?.querySelector("a")?.addEventListener("click", resetCommands);
        filterCommands();
    }

    const statusNode = document.getElementById("service-status");
    const statusDetail = document.getElementById("service-status-detail");
    const healthUrl = String(config.botHealthUrl ?? "").trim();
    if (!statusNode || !statusDetail) {
        return;
    }
    if (!/^https:\/\//.test(healthUrl)) {
        statusNode.textContent = "실시간 상태 정보 없음";
        statusNode.dataset.state = "unknown";
        statusDetail.textContent = "디스코드에서 /연삼을 입력해 봇이 응답하는지 확인하세요.";
        return;
    }

    fetch(healthUrl, { cache: "no-store" })
        .then((response) => response.json().then((payload) => ({ response, payload })))
        .then(({ response, payload }) => {
            if (response.ok && payload.ready === true) {
                statusNode.textContent = "정상 운영 중";
                statusNode.dataset.state = "online";
                statusDetail.textContent = "Discord 연결과 봇 프로세스가 정상입니다.";
                return;
            }
            throw new Error("Bot is not ready");
        })
        .catch(() => {
            statusNode.textContent = "상태 확인 실패";
            statusNode.dataset.state = "offline";
            statusDetail.textContent = "봇이 시작 중이거나 상태 서버에 연결할 수 없습니다.";
        });
})();
