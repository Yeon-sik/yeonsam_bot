(function initializeScrollMotion() {
    if (!("IntersectionObserver" in window)) return;

    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const panel = document.getElementById("game-panel");
    const surface = panel || document.getElementById("main-content");
    if (!surface) return;
    const selector = panel
        ? ".starter-list > li, .monster-index-group, .monster-card-media, .moon-spawns, .sectioned-detail, .detail-grid > article"
        : ".featured-guide, .guide-link, .command-group, #local li, #faq details";

    // 첫 화면과 바로가기 도착 지점은 그대로 두고, 아래에서 들어온 항목만 한 번 재생합니다.
    let belowViewport;
    const observer = new IntersectionObserver(entries => {
        // 해시 변경 후 생성된 카드에는 브라우저가 :target을 적용하지 않을 수 있습니다.
        const destination = document.getElementById(location.hash.slice(1));
        for (const { target, isIntersecting, boundingClientRect: rect, rootBounds } of entries) {
            const bottom = rootBounds?.bottom ?? window.innerHeight;
            if (!isIntersecting && rect.height && rect.top >= bottom) {
                belowViewport.add(target);
                continue;
            }
            observer.unobserve(target);
            if (!isIntersecting || !belowViewport.has(target) || !motion.matches) continue;
            if (rect.top < bottom * .65 || target.matches(":focus-within")) continue;
            if (destination && (target.contains(destination) || destination === target.closest("article"))) continue;
            target.classList.add("scroll-arrival");
        }
    });

    function clearArrival(event) {
        if (event.animationName === "scroll-arrival") event.target.classList.remove("scroll-arrival");
    }
    surface.addEventListener("animationend", clearArrival);
    surface.addEventListener("animationcancel", clearArrival);

    function watchContent() {
        observer.disconnect();
        belowViewport = new WeakSet();
        if (motion.matches) surface.querySelectorAll(selector).forEach(node => observer.observe(node));
    }
    // 게임 주제가 바뀌면 패널의 자식 전체가 새로 만들어집니다.
    if (panel) new MutationObserver(watchContent).observe(panel, { childList: true });
    motion.addEventListener("change", watchContent);
    watchContent();
})();
