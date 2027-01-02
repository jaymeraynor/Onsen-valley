// ==========================================
// 【廣告抽象層 + 每日次數上限 + 本機數據】v1.0.71
// 之後接 AdMob 只需改 Ads.showRewarded 內部，其餘遊戲程式不動。
// ==========================================

// ADCAP_START
// 純函式：不碰 DOM / window / localStorage，可在 node 以 new Function 執行（測試擷取此段）
const AD_LIMITS = { total: 12, speedup: 5, freedraw: 1, shopgem: 3, offline2x: 12, questreroll: 1, chestx2: 1 }; // v1.0.94：委託換一條（每天 1 次）、週寶箱雙倍（每週只能開一次，另由存檔旗標把關）
const AD_PLACEMENTS = ['offline2x', 'speedup', 'freedraw', 'shopgem', 'questreroll', 'chestx2'];
const TAIPEI_OFFSET_MS = 8 * 3600 * 1000; // 固定 UTC+8，不依裝置時區

// 台北日期鍵 'YYYY-MM-DD'（以 UTC 方法計算，與裝置時區無關）
function taipeiDateKey(ms) {
    let d = new Date(ms + TAIPEI_OFFSET_MS);
    let p = n => (n < 10 ? '0' : '') + n;
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}
function adCount(v) { return (typeof v === 'number' && isFinite(v) && v > 0) ? Math.floor(v) : 0; }
// 把存檔中的 adState 整理成「今天」的狀態；缺欄位（舊存檔）、壞資料、跨日一律回傳全 0 的新狀態
// maxDay＝曾接受過的最大日期鍵；今天 < maxDay 代表裝置時間往回調：不重置、沿用原次數並標 clock:true（不可領取）
function adCapNormalize(state, nowMs) {
    let day = taipeiDateKey(nowMs), by = {}, isKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
    AD_PLACEMENTS.forEach(k => { by[k] = 0; });
    if (!state || typeof state !== 'object') return { day: day, maxDay: day, total: 0, by: by, clock: false };
    let sd = isKey(state.day) ? state.day : '', maxDay = sd;
    if (isKey(state.maxDay) && state.maxDay > maxDay) maxDay = state.maxDay;
    if (maxDay && maxDay > day) { // 時間倒退：次數屬於 state.day，原樣保留
        let src0 = (state.by && typeof state.by === 'object') ? state.by : {};
        AD_PLACEMENTS.forEach(k => { by[k] = adCount(src0[k]); });
        return { day: sd || maxDay, maxDay: maxDay, total: adCount(state.total), by: by, clock: true };
    }
    if (sd !== day) return { day: day, maxDay: day, total: 0, by: by, clock: false };
    let src = (state.by && typeof state.by === 'object') ? state.by : {};
    AD_PLACEMENTS.forEach(k => { by[k] = adCount(src[k]); });
    return { day: day, maxDay: day, total: adCount(state.total), by: by, clock: false };
}
// 能不能看：回傳 { ok, reason: '' | 'unknown' | 'placement' | 'total' | 'clock', left: 此項剩餘, totalLeft: 今日總剩餘 }
function adCapCan(state, placement, nowMs) {
    let s = adCapNormalize(state, nowMs);
    if (s.clock) return { ok: false, reason: 'clock', left: 0, totalLeft: 0 };
    let lim = AD_LIMITS[placement];
    if (AD_PLACEMENTS.indexOf(placement) < 0 || typeof lim !== 'number') return { ok: false, reason: 'unknown', left: 0, totalLeft: Math.max(0, AD_LIMITS.total - s.total) };
    let totalLeft = Math.max(0, AD_LIMITS.total - s.total), pLeft = Math.max(0, lim - s.by[placement]);
    let left = Math.min(pLeft, totalLeft);
    return { ok: left > 0, reason: totalLeft <= 0 ? 'total' : (pLeft <= 0 ? 'placement' : ''), left: left, totalLeft: totalLeft };
}
// 記一次：不可看時回傳 { ok:false, state: 已整理的狀態（未變動） }；可看則回傳 { ok:true, state: 新狀態 }
function adCapRecord(state, placement, nowMs) {
    let s = adCapNormalize(state, nowMs), c = adCapCan(s, placement, nowMs);
    if (!c.ok) return { ok: false, state: s, reason: c.reason };
    s.by[placement] += 1; s.total += 1;
    return { ok: true, state: s, reason: '' };
}
// 本機數據：{ 'YYYY-MM-DD': { opens: n, ads: { placement: n } } }，只留最近 keepDays 天
function statsPrune(stats, nowMs, keepDays) {
    let out = {}, keep = keepDays || 30, src = (stats && typeof stats === 'object') ? stats : {};
    let cutoff = taipeiDateKey(nowMs - (keep - 1) * 86400000);
    Object.keys(src).sort().forEach(k => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || k < cutoff || k > taipeiDateKey(nowMs)) return;
        let e = src[k] || {}, ads = {};
        AD_PLACEMENTS.forEach(p => { let n = adCount(e.ads && e.ads[p]); if (n) ads[p] = n; });
        out[k] = { opens: adCount(e.opens), ads: ads };
    });
    return out;
}
function statsBump(stats, nowMs, kind, placement) {
    let s = statsPrune(stats, nowMs, 30), k = taipeiDateKey(nowMs);
    if (!s[k]) s[k] = { opens: 0, ads: {} };
    if (kind === 'open') s[k].opens += 1;
    else if (kind === 'ad' && AD_PLACEMENTS.indexOf(placement) >= 0) s[k].ads[placement] = adCount(s[k].ads[placement]) + 1;
    return s;
}
// ADCAP_END

// ── 本機數據存取（僅存在這台裝置的 localStorage，不上傳）──────────────
const AD_STATS_KEY = 'onsen_local_stats_v1';
const AdStats = {
    load() { try { return statsPrune(JSON.parse(localStorage.getItem(AD_STATS_KEY) || '{}'), Date.now(), 30); } catch (e) { return {}; } },
    bump(kind, placement) { try { localStorage.setItem(AD_STATS_KEY, JSON.stringify(statsBump(this.load(), Date.now(), kind, placement))); } catch (e) {} }
};

// ── 廣告：目前是「測試廣告」模擬；之後換 AdMob 只改 showRewarded ──────────
const Ads = (function () {
    let busy = false;
    // 回傳 Promise<boolean>：看完 true；提前關閉 / 失敗 / 已有廣告進行中 false。呼叫端負責次數檢查與發獎勵。
    function showRewarded(placement) {
        if (busy) return Promise.resolve(false);
        busy = true;
        return new Promise(resolve => {
            let done = false, left = 3, timer = null, ov = null;
            let finish = ok => {
                if (done) return; done = true;
                clearInterval(timer);
                if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
                busy = false;
                resolve(ok);
            };
            try {
                ov = document.createElement('div');
                ov.className = 'ad-overlay';
                let L = k => (typeof t === 'function') ? t(k) : k; // 六語（走 main.js 的 t()；字串在 data.js）
                ov.innerHTML = '<div class="ad-box"><div class="ad-tag">' + L('adTestTag') + '</div>' +
                    '<div class="ad-sub">' + L('adTestSub') + '</div>' +
                    '<div class="ad-count" id="ad-count">3</div>' +
                    '<div class="ad-hint2">' + L('adTestHint') + '</div>' +
                    '<button type="button" class="hbtn hbtn-gray ad-close">' + L('adTestClose') + '</button></div>';
                ov.querySelector('.ad-close').addEventListener('click', () => finish(false));
                document.body.appendChild(ov);
                let cnt = ov.querySelector('#ad-count');
                timer = setInterval(() => {
                    left--;
                    if (left <= 0) finish(true); else if (cnt) cnt.textContent = left;
                }, 1000);
            } catch (e) { finish(false); }
        });
    }
    return { showRewarded: showRewarded, isBusy: () => busy };
})();
window.Ads = Ads;
