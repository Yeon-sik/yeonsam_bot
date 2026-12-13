function quotaResult(goal, sold, days) {
    const remaining = Math.max(0, goal - sold);
    const daysAtSettlement = days === 0 ? -1 : days;
    const bonus = remaining ? 0 : Math.max(0, Math.floor((sold - goal) / 5) + 15 * daysAtSettlement);
    return { remaining, bonus, total: sold + bonus };
}

function upgradePrices(range, players, owned, quantity) {
    if (!/^\$[\d,]+(?:~\$[\d,]+)?$/.test(range)) return null;
    const prices = range.replace(/[$,]/g, "").split("~").map(Number);
    // Each purchase changes the price of the next. Round each copy up separately.
    function cost(base) {
        let total = 0;
        for (let i = 0; i < quantity; i++) {
            total += Math.ceil(base * (11 - players) * (2 + owned + i) / 20000) * 1000;
        }
        return total;
    }
    return [cost(prices[0]), cost(prices.at(-1))];
}

function bindCalculator(root, data) {
    const lethal = data.slug === "LethalCompany";
    const upgrades = data.guides.find(topic => topic.id === "items").groups
        .filter(group => group.id === "upgrades")
        .flatMap(group => group.entries ?? [])
        .filter(item => upgradePrices(item.priceRange, 1, 0, 1));
    const amount = (name, label, value, min, max) => `<label>${label}
        <input name="${name}" value="${value}" type="number" inputmode="numeric" min="${min}" max="${max}" required></label>`;
    root.innerHTML = `<form class="guide-calc">
        ${lethal ? `${amount("goal", "할당량", 130, 1, 99999999)}
            ${amount("sold", "누적 판매액", 0, 0, 99999999)}
            <label>터미널에 표시된 남은 날<select name="days">
                <option value="0">마감일</option><option value="1">1일</option>
                <option value="2">2일</option><option value="3">3일</option>
            </select></label>` :
        `<label>업그레이드<select name="item">${upgrades.map((item,i) =>
            `<option value="${i}">${escapeHtml(item.nameKr || item.name)}</option>`).join("")}</select></label>
            ${amount("players", "플레이어 수 (1~6명)", 4, 1, 6)}
            ${amount("owned", "이번 판에 이미 산 수량", 0, 0, 999)}
            ${amount("quantity", "추가 구매 수량", 1, 1, 99)}`}
        <output aria-live="polite"></output>
    </form>
    <p class="tool-note">${lethal ?
        '회사에서 실제로 받은 금액을 입력하세요. 조기 판매는 표시된 남은 날을 사용합니다. 마감일 출항은 정산 계산에서 −1일로 반영됩니다. <a href="https://lethal-company.fandom.com/wiki/Guide:Contract" target="_blank" rel="noopener noreferrer">판매와 할당량 자료</a>'
        : '1인 기본가에서 한 명당 10%씩 할인하고 이전 구매마다 50%씩 할증한 추정치입니다. 각 구매액은 천 단위로 올립니다. 실제 가격은 상점에서 확인하세요. <a href="https://justgameguides.com/game/repo/price-calculator" target="_blank" rel="noopener noreferrer">계산 근거</a>'}</p>`;

    const form = root.querySelector("form");
    const output = form.querySelector("output");
    const money = n => "$" + n.toLocaleString("en-US");
    function update() {
        if (!form.checkValidity()) {
            const field = form.querySelector(":invalid");
            output.textContent = `${field.min} ~ ${field.max} 사이의 정수를 입력하세요.`;
            return;
        }
        const values = Object.fromEntries(Array.from(new FormData(form), ([key, value]) => [key, Number(value)]));
        if (lethal) {
            const { goal, sold, days } = values;
            const { remaining, bonus, total } = quotaResult(goal, sold, days);
            output.innerHTML = `<strong>${remaining ? "남은 금액 " + money(remaining) : "할당량 달성"}</strong>
                ${renderStatTrack(Math.min(sold, goal), goal)}
                예상 보너스 ${money(bonus)} · 보너스 포함 수입 ${money(total)}`;
        } else {
            const { item, players, owned, quantity } = values;
            const [low, high] = upgradePrices(upgrades[item].priceRange, players, owned, quantity);
            output.innerHTML = `<strong>예상 합계 ${money(low)}${low === high ? "" : " ~ " + money(high)}</strong>
                ${quantity}개 구매 · 1인 첫 구매 기준 ${escapeHtml(upgrades[item].priceRange)}`;
        }
    }
    form.addEventListener("input", update);
    form.addEventListener("submit", e => e.preventDefault());
    update();
}
