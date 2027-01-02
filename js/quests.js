// ==========================================
// 【每日三委託＋每週里程碑】v1.0.94
// 純函式放在 QUESTS_START / QUESTS_END 之間：不碰 DOM / window / localStorage / Math.random，
// 可在 node 以 new Function 執行（測試擷取此段；需要 ads.js 的 taipeiDateKey）。
// 所有函式都「不改輸入、回傳新狀態」，呼叫端照回傳的 ok 旗標才發獎 → 重複呼叫 / 重試 / 連點不會重複入帳。
// ==========================================

// QUESTS_START
const QUEST_TYPES = ['serve', 'acorn', 'build', 'snack', 'gacha', 'decor'];
// 備援委託（v1.0.94 r2）：零門檻、永遠做得到（打開圖鑑／名冊／點心台看一眼，1 分鐘內完成）。只在上面 6 種「目前做得到」的不足 3 種時補位 → 每天一定 3 條
const QUEST_FALLBACK = ['peekdex', 'peekroster', 'peeksnack'];
const QUEST_ALL = QUEST_TYPES.concat(QUEST_FALLBACK);
const QUEST_PER_DAY = 3;
const QUEST_WEEK_STAMPS = 7;   // 本週集滿幾章可開寶箱

function qHash(str) { // FNV-1a 32-bit
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
}
function qRng(seed) { // mulberry32
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function qInt(v, lo, hi, dflt) { v = (typeof v === 'number' && isFinite(v)) ? Math.floor(v) : dflt; return Math.max(lo, Math.min(hi, v)); }
function qRound10(n) { return Math.max(10, Math.round(n / 10) * 10); }
function qIsKey(k) { return typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k); }

// 台北週一 00:00 起算的週鍵（該週週一的台北日期 'YYYY-MM-DD'）
function questWeekKey(ms) {
    let shifted = ms + TAIPEI_OFFSET_MS, dow = new Date(shifted).getUTCDay(); // 0=週日
    return taipeiDateKey(shifted - TAIPEI_OFFSET_MS - ((dow + 6) % 7) * 86400000);
}

// ctx（玩家進度）：{ level, pools(營業中的池數), maxPoolLevel, yieldPerGuest(最高等池每位客人的基本橡子), canBuild(目前真的能蓋/升級/啟用：含合法佔地與費用), canDecor(目前真的能放下至少一件買得起的裝飾，含免費籬笆), canGacha(目前還能召喚：免費/廣告/靈石任一) }；缺值一律保守（false / 0）
function questCtx(c) {
    c = c || {};
    return { level: qInt(c.level, 1, 999, 1), pools: qInt(c.pools, 0, 999, 0), maxPoolLevel: qInt(c.maxPoolLevel, 1, 999, 1), yieldPerGuest: qInt(c.yieldPerGuest, 1, 1e9, 30), canBuild: c.canBuild === true, canDecor: c.canDecor === true, canGacha: c.canGacha === true };
}
// 依目前狀態「做得到」的主要類型：接待/橡子/最愛點心需要營業中的池（且有妖怪可來）；建造需要真的能蓋/升級；召喚需要還有召喚手段；擺裝飾需要真的放得下
function questEligibleMain(ctx) {
    ctx = questCtx(ctx);
    return QUEST_TYPES.filter(ty => ((ty === 'serve' || ty === 'acorn' || ty === 'snack') ? ctx.pools > 0 : ty === 'build' ? ctx.canBuild : ty === 'gacha' ? ctx.canGacha : ty === 'decor' ? ctx.canDecor : false));
}
function questEligible(ctx) { return questEligibleMain(ctx).concat(QUEST_FALLBACK); } // 備援永遠做得到 → 候選永遠非空
// 目標數值：依進度、並且封頂在「短時間內可達成」的範圍內（1–3 分鐘量級）
function questTarget(type, ctx) {
    ctx = questCtx(ctx);
    switch (type) {
        case 'serve': return Math.max(3, Math.min(8, 2 + 2 * ctx.pools));                  // 3..8 位客人
        case 'acorn': return Math.max(60, qRound10(Math.min(ctx.yieldPerGuest * 4, 200000))); // 約 4 位客人的收入
        case 'build': return 1;
        case 'snack': return Math.max(1, Math.min(3, 1 + Math.floor(ctx.pools / 3)));      // 1..3 次點對最愛
        case 'gacha': return 1;
        case 'decor': return Math.max(1, Math.min(3, 1 + Math.floor(ctx.level / 10)));     // 1..3 件
        case 'peekdex': case 'peekroster': case 'peeksnack': return 1;
    }
    return 1;
}
// 獎勵：橡子隨等級緩升並封頂；少數類型附靈石
function questReward(type, ctx) {
    ctx = questCtx(ctx);
    let A = Math.min(600, 60 + 30 * ctx.level), a = A, g = 0;
    if (type === 'decor') a = A * 0.7;
    else if (type === 'build') g = 2;
    else if (type === 'snack') g = 2;
    else if (type === 'gacha') { a = A * 0.5; g = 3; }
    else if (QUEST_FALLBACK.indexOf(type) >= 0) a = A * 0.4;
    return { a: qRound10(a), g: g };
}
function questChestReward(ctx) { ctx = questCtx(ctx); return { a: Math.min(3000, 600 + 200 * ctx.level), g: 20 }; }
function questMake(type, ctx, start) { return { type: type, target: questTarget(type, ctx), start: start || 0, reward: questReward(type, ctx), claimed: false }; }

function questBlank(seed) {
    let c = {}; QUEST_ALL.forEach(k => { c[k] = 0; });
    return { v: 1, seed: seed >>> 0, day: '', week: '', counters: c, list: [], n: QUEST_PER_DAY, rerolled: false, stamps: 0, chestOpened: false, chestDoubled: false };
}
// 存檔 / 壞資料 → 乾淨狀態（舊存檔沒有 quests → 空白；缺欄位補預設；不信任型別）。seedFallback 只在沒有有效 seed 時使用
function questNormalize(raw, seedFallback) {
    let hasSeed = raw && typeof raw === 'object' && typeof raw.seed === 'number' && isFinite(raw.seed);
    let s = questBlank(hasSeed ? raw.seed : (seedFallback || 0));
    if (!raw || typeof raw !== 'object') return s;
    if (qIsKey(raw.day)) s.day = raw.day;
    if (qIsKey(raw.week)) s.week = raw.week;
    QUEST_ALL.forEach(k => { s.counters[k] = qInt(raw.counters && raw.counters[k], 0, 1e12, 0); });
    if (Array.isArray(raw.list)) {
        raw.list.slice(0, QUEST_PER_DAY).forEach(q => {
            if (!q || QUEST_ALL.indexOf(q.type) < 0) return;
            let rw = q.reward || {};
            s.list.push({ type: q.type, target: qInt(q.target, 1, 1e9, 1), start: qInt(q.start, 0, 1e12, 0), reward: { a: qInt(rw.a, 0, 1e7, 0), g: qInt(rw.g, 0, 1e5, 0) }, claimed: !!q.claimed });
        });
    }
    s.n = QUEST_PER_DAY; // 每天一定 3 條（舊存檔的 n=1/2 短清單也會在同日補滿）；欄位保留只為相容
    s.rerolled = !!raw.rerolled; s.stamps = qInt(raw.stamps, 0, 9999, 0); s.chestOpened = !!raw.chestOpened; s.chestDoubled = !!raw.chestDoubled;
    return s;
}
// 當天的 3 條：由 (seed, day) 洗牌決定順序，先取「目前做得到」的主要類型前 3 種；不足 3 種 → 以備援（零門檻）同樣由 (seed, day) 洗牌補滿。
// 與呼叫次數、Math.random 無關；type 不重複、永遠剛好 3 條。ctx 可以是物件或「要用才算」的函式（同日清單完整時不會被呼叫）
function questGenerate(seed, day, ctx, counters) {
    let rng = qRng(qHash(String(seed >>> 0) + '|' + day)), types = QUEST_TYPES.slice(), fb = QUEST_FALLBACK.slice();
    ctx = questCtx(typeof ctx === 'function' ? ctx() : ctx);
    let ok = questEligibleMain(ctx);
    for (let i = types.length - 1; i > 0; i--) { let j = Math.floor(rng() * (i + 1)); let tmp = types[i]; types[i] = types[j]; types[j] = tmp; }
    for (let i = fb.length - 1; i > 0; i--) { let j = Math.floor(rng() * (i + 1)); let tmp = fb[i]; fb[i] = fb[j]; fb[j] = tmp; }
    return types.filter(ty => ok.indexOf(ty) >= 0).concat(fb).slice(0, QUEST_PER_DAY).map(ty => questMake(ty, ctx, counters ? counters[ty] : 0));
}
// 對齊到 now：跨日換新委託並清當日計數、跨週清章數與寶箱；同日（含重整/重開）完全不變。
// 裝置時間被往回調（今天 < 存檔的 day / week）→ 什麼都不重置也不重抽，回傳 clock:true。回傳 { state, clock, newDay, newWeek, filled }（有任何變動 → 呼叫端要存檔）
function questEnsure(raw, nowMs, ctx, seedFallback) {
    let s = questNormalize(raw, seedFallback), today = taipeiDateKey(nowMs), wk = questWeekKey(nowMs), out = { state: s, clock: false, newDay: false, newWeek: false, filled: false };
    if ((s.day && today < s.day) || (s.week && wk < s.week)) { out.clock = true; return out; }
    if (s.week !== wk) { s.week = wk; s.stamps = 0; s.chestOpened = false; s.chestDoubled = false; out.newWeek = true; }
    if (s.day !== today) {
        s.day = today; QUEST_ALL.forEach(k => { s.counters[k] = 0; });
        s.list = questGenerate(s.seed, today, ctx, s.counters); s.n = QUEST_PER_DAY; s.rerolled = false; out.newDay = true;
    } else if (s.list.length < QUEST_PER_DAY) { // 短清單（舊存檔 / 壞資料）：同日補滿到 3 條，不動既有槽位與已領狀態；新補的從「現有計數」起算（不送免費進度）。補滿後不再變（冪等）
        let full = questGenerate(s.seed, today, ctx, s.counters);
        full.forEach(q => { if (s.list.length < QUEST_PER_DAY && !s.list.some(x => x.type === q.type)) s.list.push(q); });
        out.filled = true;
    }
    return out;
}
function questProgress(s, i) { let q = s.list[i]; if (!q) return 0; return Math.min(q.target, Math.max(0, (s.counters[q.type] || 0) - q.start)); }
function questDone(s, i) { let q = s.list[i]; return !!q && questProgress(s, i) >= q.target; }
// 計數 +n（n 必須是有限正數）。回傳 { state, completed: [剛好達成的索引] }
function questBump(raw, type, n) {
    let s = questNormalize(raw, 0);
    if (QUEST_ALL.indexOf(type) < 0 || !(typeof n === 'number' && isFinite(n) && n > 0)) return { state: s, completed: [] };
    let before = s.list.map((q, i) => questDone(s, i));
    s.counters[type] = Math.min(1e12, s.counters[type] + Math.floor(n));
    let completed = []; s.list.forEach((q, i) => { if (!before[i] && questDone(s, i)) completed.push(i); });
    return { state: s, completed: completed };
}
// 領取：未達成 / 已領 / 索引錯 → ok:false（不改狀態）。成功 → 標 claimed、章數 +1，回傳獎勵（呼叫端只在 ok 時入帳）
function questClaim(raw, i) {
    let s = questNormalize(raw, 0), q = s.list[i];
    if (!q || q.claimed || !questDone(s, i)) return { ok: false, state: s, reward: { a: 0, g: 0 } };
    q.claimed = true; s.stamps += 1;
    return { ok: true, state: s, reward: { a: q.reward.a, g: q.reward.g } };
}
// 換一條（看廣告）：每天一次；只能換「未完成且未領」的。新類型取自目前 3 條之外的類型（確定性：seed+day+槽位）
// 候選 = 目前做得到、且不在目前清單內的類型（可用 questRerollCan 在看廣告「之前」先確認，避免白看）
function questRerollPool(s, ctx) { // 優先「主要類型」；沒有才用備援（備援永遠做得到 → 只要清單沒塞滿全部類型就一定有候選）
    let used = s.list.map(x => x.type), ok = questEligible(ctx), main = QUEST_TYPES.filter(ty => used.indexOf(ty) < 0 && ok.indexOf(ty) >= 0);
    return main.length ? main : QUEST_FALLBACK.filter(ty => used.indexOf(ty) < 0);
}
function questRerollCan(raw, i, ctx) {
    let s = questNormalize(raw, 0), q = s.list[i];
    return !(s.rerolled || !q || q.claimed || questDone(s, i)) && questRerollPool(s, ctx).length > 0;
}
function questReroll(raw, i, ctx) {
    let s = questNormalize(raw, 0), q = s.list[i];
    if (s.rerolled || !q || q.claimed || questDone(s, i)) return { ok: false, state: s };
    let pool = questRerollPool(s, ctx);
    if (!pool.length) return { ok: false, state: s };
    let rng = qRng(qHash(String(s.seed >>> 0) + '|' + s.day + '|reroll|' + i)), ty = pool[Math.floor(rng() * pool.length)];
    s.list[i] = questMake(ty, ctx, s.counters[ty]); s.rerolled = true;
    return { ok: true, state: s };
}
function questChestReady(s) { return s.stamps >= QUEST_WEEK_STAMPS && !s.chestOpened; }
// 開週寶箱：章數不足 / 本週已開 → ok:false。doubled（看廣告）→ 獎勵 ×2，本週仍只能開這一次
function questChestOpen(raw, doubled, ctx) {
    let s = questNormalize(raw, 0);
    if (!questChestReady(s)) return { ok: false, state: s, reward: { a: 0, g: 0 } };
    let r = questChestReward(ctx), m = doubled ? 2 : 1;
    s.chestOpened = true; s.chestDoubled = !!doubled;
    return { ok: true, state: s, reward: { a: r.a * m, g: r.g * m } };
}
// 紅點：有已完成未領的委託，或寶箱可開
function questHasClaimable(s) { return s.list.some((q, i) => !q.claimed && questDone(s, i)) || questChestReady(s); }
// QUESTS_END

// ── 字串（六語）。缺語言時 t() 會退回 en ────────────────────────────────
Object.assign(i18n.zh, {
    snPick:'備貨',
    btnQuests:'📜 委託', qbTitle:'📜 每日委託', qbServe:'接待 {0} 位客人', qbAcorn:'客人付的橡子累積 {0} 🌰', qbBuild:'蓋好或升級 {0} 座溫泉', qbSnack:'點對最愛點心 {0} 次', qbGacha:'召喚 {0} 次', qbDecor:'擺放 {0} 件裝飾', qbPeekdex:'打開圖鑑看看妖怪', qbPeekroster:'打開隊伍看一眼', qbPeeksnack:'打開點心台看看',
    qbClaim:'領取', qbClaimed:'✓ 已領', qbDoing:'進行中', qbReroll:'📺 換一條', qbRerollUsed:'今日已換過', qbRerollHint:'看廣告可換掉一條未完成的委託（每天 1 次）',
    qbWeek:'本週章數 {0}/{1}', qbChest:'🎁 開週寶箱', qbChestAd:'📺 雙倍開箱', qbChestDone:'✅ 本週寶箱已開', qbChestWait:'集滿 {0} 章可開寶箱', qbReset:'每天台北時間 00:00 換新委託・週一 00:00 重新計章',
    qbToastDone:'✅ 委託完成！點 📜 領取', qbToastRerolled:'🔄 已換一條委託', qbToastChest:'🎁 週寶箱',
    btnSnack:'🍡 點心台', snTitle:'🍡 點心台', snToday:'今日備貨', snHint:'備了某妖怪的最愛，牠今天更常來（最多 2 倍機率）。點對最愛 ❤️+2，其他 ❤️+1。', snNone:'不備貨', snSet:'✅ 今日備貨：{0}', snFavs:'已知最愛：{0}', snUnknown:'？', dexFav:'最愛：{0}', toastFavFound:'💝 發現 {0} 的最愛：{1}！', toastSnackHit:'最愛！❤️+2',
    plQuestreroll:'換委託', plChestx2:'寶箱×2'
});
Object.assign(i18n['zh-CN'], {
    snPick:'备货',
    btnQuests:'📜 委托', qbTitle:'📜 每日委托', qbServe:'接待 {0} 位客人', qbAcorn:'客人付的橡子累计 {0} 🌰', qbBuild:'建好或升级 {0} 座温泉', qbSnack:'点对最爱点心 {0} 次', qbGacha:'召唤 {0} 次', qbDecor:'摆放 {0} 件装饰', qbPeekdex:'打开图鉴看看妖怪', qbPeekroster:'打开队伍看一眼', qbPeeksnack:'打开点心台看看',
    qbClaim:'领取', qbClaimed:'✓ 已领', qbDoing:'进行中', qbReroll:'📺 换一条', qbRerollUsed:'今日已换过', qbRerollHint:'看广告可换掉一条未完成的委托（每天 1 次）',
    qbWeek:'本周章数 {0}/{1}', qbChest:'🎁 开周宝箱', qbChestAd:'📺 双倍开箱', qbChestDone:'✅ 本周宝箱已开', qbChestWait:'集满 {0} 章可开宝箱', qbReset:'每天台北时间 00:00 换新委托・周一 00:00 重新计章',
    qbToastDone:'✅ 委托完成！点 📜 领取', qbToastRerolled:'🔄 已换一条委托', qbToastChest:'🎁 周宝箱',
    btnSnack:'🍡 点心台', snTitle:'🍡 点心台', snToday:'今日备货', snHint:'备了某妖怪的最爱，它今天更常来（最多 2 倍概率）。点对最爱 ❤️+2，其他 ❤️+1。', snNone:'不备货', snSet:'✅ 今日备货：{0}', snFavs:'已知最爱：{0}', snUnknown:'？', dexFav:'最爱：{0}', toastFavFound:'💝 发现 {0} 的最爱：{1}！', toastSnackHit:'最爱！❤️+2',
    plQuestreroll:'换委托', plChestx2:'宝箱×2'
});
Object.assign(i18n.ja, {
    snPick:'仕入れ',
    btnQuests:'📜 依頼', qbTitle:'📜 デイリー依頼', qbServe:'お客さんを {0} 人もてなす', qbAcorn:'お客さんからどんぐり {0} 🌰 を集める', qbBuild:'温泉を {0} 軒 建てる／強化', qbSnack:'好物のおやつを {0} 回当てる', qbGacha:'召喚を {0} 回', qbDecor:'飾りを {0} 個 置く', qbPeekdex:'図鑑を開いて妖怪を見てみよう', qbPeekroster:'隊列をのぞいてみよう', qbPeeksnack:'おやつ台をのぞいてみよう',
    qbClaim:'受け取る', qbClaimed:'✓ 受取済', qbDoing:'進行中', qbReroll:'📺 入れ替え', qbRerollUsed:'本日は使用済み', qbRerollHint:'広告で未達成の依頼を1つ入れ替え（1日1回）',
    qbWeek:'今週のスタンプ {0}/{1}', qbChest:'🎁 週の宝箱', qbChestAd:'📺 2倍で開ける', qbChestDone:'✅ 今週の宝箱は開封済み', qbChestWait:'スタンプ {0} 個で宝箱が開く', qbReset:'毎日 台北時間 0:00 に更新・月曜 0:00 にスタンプリセット',
    qbToastDone:'✅ 依頼達成！📜 から受け取ろう', qbToastRerolled:'🔄 依頼を入れ替えた', qbToastChest:'🎁 週の宝箱',
    btnSnack:'🍡 おやつ台', snTitle:'🍡 おやつ台', snToday:'今日の仕入れ', snHint:'妖怪の好物を用意すると来やすくなる（最大2倍）。好物を当てると ❤️+2、それ以外は ❤️+1。', snNone:'用意しない', snSet:'✅ 今日の仕入れ：{0}', snFavs:'判明した好物：{0}', snUnknown:'？', dexFav:'好物：{0}', toastFavFound:'💝 {0} の好物は {1}！', toastSnackHit:'好物！❤️+2',
    plQuestreroll:'依頼入替', plChestx2:'宝箱×2'
});
Object.assign(i18n.ko, {
    snPick:'준비',
    btnQuests:'📜 의뢰', qbTitle:'📜 일일 의뢰', qbServe:'손님 {0}명 접대', qbAcorn:'손님이 낸 도토리 {0} 🌰 모으기', qbBuild:'온천 {0}곳 짓기/강화', qbSnack:'좋아하는 간식 {0}번 맞히기', qbGacha:'소환 {0}회', qbDecor:'장식 {0}개 놓기', qbPeekdex:'도감을 열어 요괴를 구경하기', qbPeekroster:'요괴 명부를 열어 보기', qbPeeksnack:'간식대를 열어 보기',
    qbClaim:'받기', qbClaimed:'✓ 수령', qbDoing:'진행 중', qbReroll:'📺 바꾸기', qbRerollUsed:'오늘은 이미 바꿨어요', qbRerollHint:'광고를 보면 미완료 의뢰 1개를 바꿀 수 있어요 (하루 1회)',
    qbWeek:'이번 주 도장 {0}/{1}', qbChest:'🎁 주간 상자', qbChestAd:'📺 2배로 열기', qbChestDone:'✅ 이번 주 상자 수령 완료', qbChestWait:'도장 {0}개를 모으면 상자가 열려요', qbReset:'매일 대만 시간 00:00 갱신・월요일 00:00 도장 초기화',
    qbToastDone:'✅ 의뢰 완료! 📜에서 받으세요', qbToastRerolled:'🔄 의뢰를 바꿨어요', qbToastChest:'🎁 주간 상자',
    btnSnack:'🍡 간식대', snTitle:'🍡 간식대', snToday:'오늘의 준비', snHint:'요괴가 좋아하는 간식을 준비하면 더 자주 와요 (최대 2배). 정답이면 ❤️+2, 아니면 ❤️+1.', snNone:'준비 안 함', snSet:'✅ 오늘의 준비: {0}', snFavs:'알아낸 취향: {0}', snUnknown:'？', dexFav:'좋아하는 것: {0}', toastFavFound:'💝 {0}의 최애: {1}!', toastSnackHit:'최애! ❤️+2',
    plQuestreroll:'의뢰 교체', plChestx2:'상자×2'
});
Object.assign(i18n.en, {
    snPick:'Stock',
    btnQuests:'📜 Quests', qbTitle:'📜 Daily Quests', qbServe:'Serve {0} guests', qbAcorn:'Earn {0} 🌰 from guests', qbBuild:'Build or upgrade {0} spring(s)', qbSnack:'Pick the right snack {0} time(s)', qbGacha:'Summon {0} time(s)', qbDecor:'Place {0} decoration(s)', qbPeekdex:'Open the Dex and take a look', qbPeekroster:'Open the Roster and take a look', qbPeeksnack:'Open the Snack Stand and take a look',
    qbClaim:'Claim', qbClaimed:'✓ Claimed', qbDoing:'In progress', qbReroll:'📺 Swap', qbRerollUsed:'Swapped today', qbRerollHint:'Watch an ad to swap one unfinished quest (once a day)',
    qbWeek:'Stamps this week {0}/{1}', qbChest:'🎁 Weekly Chest', qbChestAd:'📺 Open ×2', qbChestDone:'✅ Weekly chest opened', qbChestWait:'Collect {0} stamps to open the chest', qbReset:'New quests daily at 00:00 Taipei time · stamps reset Monday 00:00',
    qbToastDone:'✅ Quest done! Claim it in 📜', qbToastRerolled:'🔄 Quest swapped', qbToastChest:'🎁 Weekly chest',
    btnSnack:'🍡 Snacks', snTitle:'🍡 Snack Stand', snToday:'Stock for today', snHint:'Stock a yokai\'s favorite and it visits more often (up to 2x). Right snack ❤️+2, otherwise ❤️+1.', snNone:'No stock', snSet:'✅ Stocked today: {0}', snFavs:'Known favorites: {0}', snUnknown:'?', dexFav:'Favorite: {0}', toastFavFound:'💝 {0}\'s favorite: {1}!', toastSnackHit:'Favorite! ❤️+2',
    plQuestreroll:'Quest swap', plChestx2:'Chest×2'
});
Object.assign(i18n.es, {
    snPick:'Surtir',
    btnQuests:'📜 Encargos', qbTitle:'📜 Encargos diarios', qbServe:'Atiende a {0} clientes', qbAcorn:'Gana {0} 🌰 de los clientes', qbBuild:'Construye o mejora {0} onsen', qbSnack:'Acierta el bocadillo {0} vez/veces', qbGacha:'Invoca {0} vez/veces', qbDecor:'Coloca {0} decoración(es)', qbPeekdex:'Abre el Catálogo y echa un vistazo', qbPeekroster:'Abre la Lista y echa un vistazo', qbPeeksnack:'Abre el puesto de bocadillos y echa un vistazo',
    qbClaim:'Reclamar', qbClaimed:'✓ Reclamado', qbDoing:'En curso', qbReroll:'📺 Cambiar', qbRerollUsed:'Ya cambiado hoy', qbRerollHint:'Mira un anuncio para cambiar un encargo sin terminar (1 vez al día)',
    qbWeek:'Sellos de la semana {0}/{1}', qbChest:'🎁 Cofre semanal', qbChestAd:'📺 Abrir ×2', qbChestDone:'✅ Cofre semanal abierto', qbChestWait:'Reúne {0} sellos para abrir el cofre', qbReset:'Nuevos encargos a las 00:00 (hora de Taipéi) · sellos se reinician el lunes',
    qbToastDone:'✅ ¡Encargo listo! Reclámalo en 📜', qbToastRerolled:'🔄 Encargo cambiado', qbToastChest:'🎁 Cofre semanal',
    btnSnack:'🍡 Bocadillos', snTitle:'🍡 Puesto de bocadillos', snToday:'Surtido de hoy', snHint:'Surte el favorito de un yokai y vendrá más (hasta 2x). Acertar ❤️+2, si no ❤️+1.', snNone:'Sin surtido', snSet:'✅ Surtido de hoy: {0}', snFavs:'Favoritos conocidos: {0}', snUnknown:'?', dexFav:'Favorito: {0}', toastFavFound:'💝 ¡Favorito de {0}: {1}!', toastSnackHit:'¡Favorito! ❤️+2',
    plQuestreroll:'Cambio', plChestx2:'Cofre×2'
});
