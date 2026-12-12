// Save only the current guide, its shell and preview files after explicit opt-in.
function enableOfflineGuide(data, panel) {
    const area = document.createElement("section");
    area.className = "offline-tools";
    area.setAttribute("aria-label", "오프라인 공략");
    panel.after(area);
    if (location.protocol === "file:") {
        area.textContent = "이 폴더의 공략과 이미지는 인터넷 없이도 볼 수 있습니다.";
        return;
    }
    if (!navigator.serviceWorker || !window.caches) return;
    const scope = new URL("../", location.href);
    const key = "yeonsam-guides:" + scope.href + data.slug;
    const page = "games/" + data.slug + ".html";
    const paths = [
        page, "games/" + data.slug + "/" + data.slug + ".json",
        "assets/fonts/Galmuri11-Bold.woff2", "assets/yeonsam-avatar-sm.webp",
        "games/" + data.profileImage.slice(2)
    ];
    for (const asset of document.querySelectorAll('script[src], link[rel="stylesheet"], link[rel="icon"]')) {
        const url = asset.src || asset.href;
        if (url.startsWith(scope.href)) paths.push(url);
    }
    for (const entry of window.YEONSAM_GUIDE_INDEX) {
        if (entry.href.startsWith("./" + page + "#") && entry.image) paths.push(entry.image);
    }
    const files = [...new Set(paths.map(path => new URL(path, scope).href))];
    area.innerHTML = '<button type="button">오프라인 저장</button><button type="button" hidden>저장본 삭제</button><output aria-live="polite"></output>';
    const [save, remove] = area.querySelectorAll("button");
    const status = area.querySelector("output");
    async function refresh() {
        const cached = await caches.match(new URL(page, scope), { cacheName: key });
        save.textContent = cached ? "오프라인 저장본 갱신" : "오프라인 저장";
        remove.hidden = !cached;
        status.textContent = cached ? "저장 완료 · 인터넷이 끊겨도 이 주소에서 본문과 미리보기를 볼 수 있습니다."
            : "이 게임의 공략과 미리보기를 현재 기기에 저장합니다. 원본 이미지 확대와 외부 링크에는 인터넷이 필요합니다.";
    }
    async function change(deleting) {
        save.disabled = remove.disabled = true;
        status.textContent = deleting ? "저장본을 삭제하고 있습니다." : "공략과 사진을 저장하고 있습니다.";
        try {
            if (deleting) {
                await caches.delete(key);
            } else {
                if (!navigator.onLine) throw new Error("offline");
                await navigator.serviceWorker.register(new URL("guide-worker.js", scope), { scope: scope.href });
                await navigator.serviceWorker.ready;
                const cache = await caches.open(key);
                await cache.addAll(files.map(file => new Request(file, { cache: "reload" })));
                const active = new Set(files);
                for (const request of await cache.keys()) {
                    if (!active.has(request.url)) await cache.delete(request);
                }
            }
            await refresh();
        } catch {
            status.textContent = "저장소나 네트워크에 연결할 수 없습니다. 브라우저 설정과 인터넷 연결을 확인하세요.";
        } finally {
            save.disabled = remove.disabled = false;
        }
    }
    save.onclick = () => change(false);
    remove.onclick = () => change(true);
    refresh().catch(() => { status.textContent = "브라우저에서 저장소 접근을 허용해 주세요."; });
}
