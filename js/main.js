// ==========================================
// 【全域狀態與參數】
// ==========================================
let pools = [], decors = [], townNpcs = []; 
let score = 2500, premiumCoin = 250, playerLevel = 1, playerExp = 0;
let questStats = { yokaiServed: 0, buildCount: 0, expandCount: 0, decorCount: 0 };
let currentQuest = null;
let tutorialStep = 0; 
let staff = { promoter: false, foreman: false };
let selfRef, spawnTimerEvent, nightOverlay;
// v1.0.72：泡湯時間拉長（玩家回饋：妖怪泡太短、畫面一直在動）。每位客人泡 20s ±3s（17–23s），同池離場錯開。
// 一位客人佔池 ≈ 泡湯平均 20s + 走路約 2s = 22s（舊：8s + 2s = 10s）→ 每客收益 / 經驗乘 GUEST_YIELD_MULT = 22/10 = 2.2，
// 讓「每池每分鐘」收益與舊版大致相同（只是客人更少、每位賺更多）。
const SOAK_MS_BASE = 20000, SOAK_MS_JITTER = 3000, WALK_SEC_EST = 2;
const GUEST_YIELD_MULT = (SOAK_MS_BASE / 1000 + WALK_SEC_EST) / 10;
let isBuildMode = true; // global so HTML UI can read it
let poolPlacing = false; // v1.0.86：教學後點一下可建空格 → 進入「放置新溫泉」預覽（再點確認建造；Esc/右鍵/取消鈕/點別處取消）。不存檔
let isMoveMode = false; // v1.0.66：搬移模式（與建造/拆除互斥；由 refreshBuildBtn / GameAPI 使用）
let activeShopItem = null, timeMode = 'auto', activeExpedition = null;
let ownedYokais = [];
let liveBubbles = []; // 頭上的🍡/🍼（教學手指用）
let bathWisps = [], bathTexts = [];
let unlockedIslands = [0];
let landBought = 0; // v1.0.73：目前地圖上「買來的」土地格數（擴地價格曲線用；起始區不算）。questStats.expandCount 只給任務用，不再決定價格

// ── 每日登入 & 召喚系統 ─────────────────────────────────────────────
let offlineElapsedSec = 0, pendingOffline = null;
// 時鐘防倒退：持久化「看過的最大時間戳」。純前端沒有可信時間，只能擋回撥重領；
// 往前撥時鐘仍可作弊，完整防護需要伺服器時間。
let maxSeenTime = 0;
let adState = adCapNormalize(null, Date.now()); // v1.0.71：今日獎勵廣告次數（台北日期；ads.js 的純函式）。舊存檔沒有此欄位 → 預設 0
let saveHold = 0, saveDirty = false, opNowMs = null; // v1.0.94 r2：交易式存檔（holdOp 內的 saveGameData(true) 只記「要存」，結束時存一次）＋單次操作固定同一個時間戳
let quests = null;      // v1.0.94：每日三委託＋週里程碑狀態（quests.js；舊存檔沒有 → null，載入後由 questsSync 建立）
let snackStock = { day: '', snack: -1 }; // v1.0.94：點心台今日備貨（day=台北日期；跨日自動失效）
let curOffline = null;  // 目前離線收益彈窗：{ earned, doubled }
const OFFLINE_MAX_SEC = 8 * 3600;
let lastLoginDate   = null;   // 'Mon Apr 07 2026' (Date.toDateString)
let loginStreak     = 0;
let lastFreeDrawDate = null;  // 上次每日免費抽的日期
let gachaPity       = 0;      // 累計抽次(未出SSR)，10次保底

let isGameLoaded = false; 

let gridSize = 800;
const centerGrid = Math.floor(gridSize / 2);
const halfWidth = 32, halfHeight = 16, tileThickness = 0;
const offsetX = gridSize * halfWidth, offsetY = 0;
const SAVE_KEY = 'yokai_hotspring_save_v1_10';

// --- [防禦 iOS Safari 隱私權限制導致的白畫面] ---
let userSettings = { sfx: true, music: true, vfx: true, lang: null };
try {
    let savedSettings = localStorage.getItem('yokai_settings');
    if (savedSettings) userSettings = JSON.parse(savedSettings);
} catch (e) {
    console.warn("無法讀取本機設定，可能處於無痕模式或受隱私權限制");
}

function getDeviceLanguage() {
    if (userSettings.lang) return userSettings.lang;
    let browserLang = navigator.language || navigator.userLanguage || 'en';
    if (browserLang.includes('zh-CN')) return 'zh-CN';
    if (browserLang.includes('zh')) return 'zh';
    let shortLang = browserLang.split('-')[0];
    if (availableLangs.includes(shortLang)) return shortLang;
    return 'en';
}
let currentLang = getDeviceLanguage();

let tilePool = [], fogPool = [], signPool = [], villagePool = [];
let activeTiles = [], activeFogs = [], activeSigns = [], activeVillages = [];
let mapData = [];
const DEBUG_MODE = new URLSearchParams(location.search).get('debug') === '1';
// 連續地面圖層（v1.0.52）：每 16x16 格一個 Blitter，快取並以 LRU 回收
const TCHUNK = 16, TCHUNK_MAX = 64;
let terrainSeamless = false;      // px_terrain 與山/瀑布貼圖都載入成功才啟用；否則走舊的逐格貼圖
let terrainChunks = new Map();    // key cy*1000+cx -> { bl, vis }
let terrainViewKey = '';          // 海面反光：可見格範圍沒變就不重新評估
let glintDirty = true;
let terrainEpoch = 0;              // 地形失效計數：變動時強制重選分塊
let terrainSelKey = '';           // 目前選取的分塊集合；沒變就不動
let tileViewKey = '', tileViewDirty = true; // 池化精靈（山/瀑布/霧/告示/村）：只在可見格範圍或地形/解鎖狀態改變時重建
let terrainVisible = [];
let mtPool = [], activeMt = [], cascadePool = [], activeCascades = [], springPool = [], activeSprings = [], glintPool = [], glintList = [];
let terrainOverrides = []; // [x,y] tiles forced buildable (migrated seedless saves)
let mapSeed = null; // 固定地形種子（存檔會保留）
// Deterministic PRNG so terrain is identical on every load
function mulberry32(a) { return function() { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---- 地形雜訊與生成輔助（v1.0.52；與 work/seamless/terrain_ref.py 1:1 對應）----
function hash2(ix, iy, s) {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
    let x0 = Math.floor(x), y0 = Math.floor(y);
    let tx = x - x0, ty = y - y0;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    let a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}
function fbm(x, y, s) { // 3 octaves, 0..1; domain rotated to hide value-noise lattice lines
    let rx = x * 0.8 - y * 0.6, ry = x * 0.6 + y * 0.8;
    return vnoise(rx, ry, s) * 0.57 + vnoise(rx * 2.03, ry * 2.03, s + 17) * 0.29 + vnoise(rx * 4.11, ry * 4.11, s + 31) * 0.14;
}
// v1.0.73：主島起始區縮成 9x9（半徑 4），緊貼北側（螢幕上方）一道必有的山脈 + 瀑布，讓新手一眼看到「可擴地、前面有山」。
// 起始區之外 START_GAP 格（2 格草地帶、可購買）後才是山脊；MAIN_CLEAR = 起始區外多少格內不得出現「自然生成」的山/河（強制山脊除外）。
const MT_SCALE = 20.0, MT_RIDGE = 0.86, MT_REGION = 0.52, MT_COAST = 14, START_HALF = 4, START_MARGIN = 3;
const MAIN_CLEAR = 7, START_GAP = 2, RIDGE_THICK = 4, RIDGE_MIN_S = -4, RIDGE_MAX_W = 9;
const RIVERS_PER_R = 1 / 25, RIVER_MIN_SPACING = 18, RIVER_MAX_LEN = 500;
function inStart(x, y, m) { m = m || 0; return Math.abs(x - centerGrid) <= START_HALF + m && Math.abs(y - centerGrid) <= START_HALF + m; }
// 每座島的起始區（主島 START_HALF；衛星島 5x5 = 半徑 2）：山與河不得佔用，島嶼解鎖時 5x5 一定可建造
const ISLAND_START_HALF = 2;
function inIslandStart(x, y, m) {
    m = m || 0;
    for (let i = 0; i < islandDatabase.length; i++) {
        let isl = islandDatabase[i], h = (isl.id === 0 ? START_HALF : ISLAND_START_HALF) + m;
        if (Math.abs(x - centerGrid - isl.cx) <= h && Math.abs(y - centerGrid - isl.cy) <= h) return true;
    }
    return false;
}

// 河流：以「山前」為瀑布起點，沿大致向外的方向蜿蜒走到海或併入另一條河
function walkRiver(sx, sy, icx, icy, sN, allowDead) { // allowDead：走進死路時回傳目前路徑（≥4 格；末端以小池收尾），只給強制瀑布用
    let path = [[sx, sy]], seen = new Set([sy * gridSize + sx]);
    let x = sx, y = sy;
    const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let step = 0; step < RIVER_MAX_LEN; step++) {
        let ox = x - icx, oy = y - icy, L = Math.hypot(ox, oy) || 1;
        let ang = Math.atan2(oy / L, ox / L) + (fbm(x / 18.0, y / 18.0, sN + 303) - 0.5) * 5.0 + (vnoise(x / 5.0, y / 5.0, sN + 313) - 0.5) * 3.2;
        let dx = Math.cos(ang), dy = Math.sin(ang);
        let bx = -1, by = -1, bestS = -1e9;
        for (let i = 0; i < 4; i++) {
            let nx = x + NB[i][0], ny = y + NB[i][1];
            if (nx < 1 || ny < 1 || nx >= gridSize - 1 || ny >= gridSize - 1 || seen.has(ny * gridSize + nx)) continue;
            let st = mapData[ny][nx].status;
            if (st === -7 || st === -8) return path.length >= 6 ? path : null; // 到海 → 河口
            if (st === -3 || st === -4) return path.length >= 4 ? path : null; // 併入另一條河
            if ((st !== 0 && st !== -6) || inIslandStart(nx, ny, 1)) continue;
            // 不碰自己先前的格子（保持 1 格寬）
            let touch = false;
            for (let j = 0; j < 4; j++) {
                let ax = nx + NB[j][0], ay = ny + NB[j][1];
                if ((ax !== x || ay !== y) && seen.has(ay * gridSize + ax)) { touch = true; break; }
            }
            if (touch) continue;
            let s = (nx - x) * dx + (ny - y) * dy + hash2(nx, ny, sN + 404) * 0.15;
            if (s > bestS) { bestS = s; bx = nx; by = ny; }
        }
        if (bx < 0) return allowDead && path.length >= 4 ? path : null;
        x = bx; y = by; path.push([x, y]); seen.add(y * gridSize + x);
    }
    return null;
}
function carveRivers(sN, seed) {
    let rr = mulberry32((seed ^ 0x9E3779B9) >>> 0);
    islandDatabase.forEach(island => {
        let icx = centerGrid + island.cx, icy = centerGrid + island.cy, r = island.radius;
        let want = Math.max(1, Math.round(r * RIVERS_PER_R));
        // 候選：山格 m，其「前方」(m+(0,1) 或 m+(1,0)) 為草地；列優先掃描後以 rr 洗牌
        let cands = [];
        for (let ty = Math.max(1, icy - r); ty < Math.min(gridSize - 1, icy + r); ty++) {
            for (let tx = Math.max(1, icx - r); tx < Math.min(gridSize - 1, icx + r); tx++) {
                if (mapData[ty][tx].status !== -2) continue;
                if (mapData[ty + 1][tx].status === 0 && !inIslandStart(tx, ty + 1, 1)) cands.push([tx, ty, tx, ty + 1]);
                if (mapData[ty][tx + 1].status === 0 && !inIslandStart(tx + 1, ty, 1)) cands.push([tx, ty, tx + 1, ty]);
            }
        }
        for (let i = cands.length - 1; i > 0; i--) {
            let j = Math.floor(rr() * (i + 1)); let tmp = cands[i]; cands[i] = cands[j]; cands[j] = tmp;
        }
        let made = [];
        if (island.id === 0) { // v1.0.73：起始區北側山脊前一定要有一條瀑布 + 河（確定性：|u-v|≈3 的位置最先試，走不出去就換下一個）
            want++;
            let fc = [], R = START_HALF + START_GAP + RIDGE_THICK + 6;
            for (let ty = centerGrid - R; ty <= centerGrid + R; ty++) for (let tx = centerGrid - R; tx <= centerGrid + R; tx++) {
                if (mapData[ty][tx].status !== 0) continue;
                let u = tx - centerGrid, v = ty - centerGrid, d = Math.max(Math.abs(u), Math.abs(v)) - START_HALF;
                if (d < START_GAP || d > START_GAP + 1 || u + v > RIDGE_MIN_S + 2 || inIslandStart(tx, ty, 1)) continue;
                if (mapData[ty - 1][tx].status === -2 || mapData[ty][tx - 1].status === -2) fc.push([tx, ty, Math.abs(Math.abs(u - v) - 3) + hash2(tx, ty, sN + 600) * 0.5]);
            }
            fc.sort((a, b) => a[2] - b[2]);
            // 先試最靠近中軸的前 10 個位置（完整河 → 允許死路小池），再試全部候選，確保瀑布盡量落在畫面中央的山脊前
            for (let pass = 0; pass < 4 && !made.length; pass++) for (let k = 0; k < fc.length && k < (pass < 2 ? 10 : 80) && !made.length; k++) {
                let path = walkRiver(fc[k][0], fc[k][1], icx, icy, sN, pass & 1);
                if (!path) continue;
                path.forEach((p, i) => { mapData[p[1]][p[0]].status = i === 0 ? -4 : -3; });
                made.push([fc[k][0], fc[k][1]]);
            }
        }
        // 偏好內陸源頭（長河）：先取距島心 < 0.7r 者，再取全部
        let order = cands.filter(c => Math.hypot(c[2] - icx, c[3] - icy) < r * 0.7).concat(cands);
        for (let k = 0; k < order.length; k++) {
            if (made.length >= want) break;
            let fx = order[k][2], fy = order[k][3];
            if (made.some(m => Math.abs(fx - m[0]) + Math.abs(fy - m[1]) < RIVER_MIN_SPACING)) continue;
            let path = walkRiver(fx, fy, icx, icy, sN);
            if (!path) continue;
            path.forEach((p, i) => { mapData[p[1]][p[0]].status = i === 0 ? -4 : -3; });
            made.push([fx, fy]);
        }
    });
}

// v1.0.77：河流不得「憑空出現 / 憑空消失」。walkRiver 在強制瀑布河（allowDead）走進死路時只留下半條河 → 這裡對每個「河格終點既不是瀑布、也不碰海」的死端，
// 以 Dijkstra（草/沙成本 1、山成本 3 = 山谷峽谷；加雜訊讓路徑蜿蜒）延伸 1 格寬的河到最近的海 / 另一個連通塊的河格。**只新增河格、絕不更動既有河格**（舊存檔由 mapSeed 重生地形，路徑不能變），
// 且不進入任何起始區（inIslandStart(..,1)）。每條延伸記在 riverExt（含被蓋掉的原狀態），載入存檔時若延伸（含 8 鄰）碰到已解鎖土地 / 覆寫 / 池 / 裝飾，整條延伸還原（dropRiverExtensions）。
const NB8 = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const NB4 = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 4 鄰（與 T_EDGE 同序；本區塊自成一體，測試只切地形段時不依賴後面的 const）
let riverExt = []; // [{ tiles: [[x, y, 原 status], ...] }]
const RIVER_EXT_MAX = 2.4e6; // Dijkstra 展開上限（節點）
function riverTileDeg(x, y) { let n = 0; for (let i = 0; i < 4; i++) { let nx = x + NB4[i][0], ny = y + NB4[i][1]; if (nx >= 0 && ny >= 0 && nx < gridSize && ny < gridSize) { let s = mapData[ny][nx].status; if (s === -3 || s === -4) n++; } } return n; }
function isDeadRiverEnd(x, y) { // 河格度數 <= 1，不是掛在山邊的瀑布，也不碰海
    let st = mapData[y][x].status; if (st !== -3 && st !== -4) return false;
    if (riverTileDeg(x, y) > 1) return false;
    if (st === -4 && ((y > 0 && mapData[y - 1][x].status === -2) || (x > 0 && mapData[y][x - 1].status === -2))) return false;
    for (let i = 0; i < 4; i++) { let nx = x + NB4[i][0], ny = y + NB4[i][1]; if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) return false; let s = mapData[ny][nx].status; if (s === -7 || s === -8) return false; }
    return true;
}
function extendDeadRivers(sN) {
    riverExt = [];
    const G = gridSize, comp = new Int32Array(G * G); let nc = 0; const dead = [];
    for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) {
        let st = mapData[y][x].status; if ((st !== -3 && st !== -4) || comp[y * G + x]) continue;
        nc++; let stack = [y * G + x]; comp[y * G + x] = nc;
        while (stack.length) {
            let q = stack.pop(), qx = q % G, qy = (q / G) | 0;
            if (isDeadRiverEnd(qx, qy)) dead.push([qx, qy]);
            for (let i = 0; i < 4; i++) { let nx = qx + NB4[i][0], ny = qy + NB4[i][1], t = ny * G + nx, s = mapData[ny][nx].status; if ((s === -3 || s === -4) && !comp[t]) { comp[t] = nc; stack.push(t); } }
        }
    }
    const dist = new Float64Array(G * G), par = new Int32Array(G * G), mark = new Int32Array(G * G); let stamp = 0;
    const heap = []; // [cost, idx] 二元堆
    const hpush = (c, k) => { let i = heap.length; heap.push([c, k]); while (i > 0) { let p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; let t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p; } };
    const hpop = () => { let top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0, n = heap.length; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < n && heap[l][0] < heap[m][0]) m = l; if (r < n && heap[r][0] < heap[m][0]) m = r; if (m === i) break; let t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m; } } return top; };
    const compTiles = new Map(); for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) { let c = comp[y * G + x]; if (c) { let a = compTiles.get(c); if (!a) compTiles.set(c, a = []); a.push(y * G + x); } }
    const tryExtend = (ex, ey) => {
        let myC = comp[ey * G + ex];
        stamp++; heap.length = 0;
        const s0 = ey * G + ex; dist[s0] = 0; par[s0] = -1; mark[s0] = stamp; hpush(0, s0);
        let goal = -1, goalC = 0, expanded = 0;
        while (heap.length && goal < 0 && expanded < RIVER_EXT_MAX) {
            let top = hpop(), c = top[0], k = top[1]; if (c > dist[k] + 1e-6) continue;
            expanded++; let x = k % G, y = (k / G) | 0;
            if (k !== s0) { // 終點判定：本格（非起點）緊鄰海 → 河口；緊鄰另一連通塊的河格（非瀑布）→ 匯流
                let end = false;
                for (let i = 0; i < 4 && !end; i++) {
                    let nx = x + NB4[i][0], ny = y + NB4[i][1], s = mapData[ny][nx].status;
                    if (s === -7 || s === -8) { end = true; goalC = 0; }
                    else if ((s === -3) && comp[ny * G + nx] !== myC && comp[ny * G + nx] > 0) { end = true; goalC = comp[ny * G + nx]; }
                }
                if (end) { goal = k; break; }
            }
            for (let i = 0; i < 4; i++) {
                let nx = x + NB4[i][0], ny = y + NB4[i][1]; if (nx < 2 || ny < 2 || nx >= G - 2 || ny >= G - 2) continue;
                let t = ny * G + nx, tile = mapData[ny][nx], s = tile.status;
                if (s !== 0 && s !== -6 && s !== -2) continue;
                if (tile.unlocked || inIslandStart(nx, ny, 1)) continue;
                let touch = false; // 中途格不得緊貼任何河格（保持 1 格寬、不誤接）：僅允許緊貼上一格（k）；終點格（緊鄰他河）例外，於上面判定
                for (let j = 0; j < 4; j++) { let ax = nx + NB4[j][0], ay = ny + NB4[j][1]; if ((ax !== x || ay !== y)) { let as = mapData[ay][ax].status; if (as === -3 || as === -4) { if (!(as === -3 && comp[ay * G + ax] !== myC && comp[ay * G + ax] > 0)) { touch = true; break; } } } }
                if (touch) continue;
                let mtn = 0; // v1.0.81 山谷優先：山格成本 = 3 + 0.8 * 八鄰山格數（山脊內部貴、山脊邊緣 / 隘口便宜）；平地 1 → 河繞著山走、必須穿山時選最薄處（山谷 / 隘口），不從山頂直切
                if (s === -2) for (let j = 0; j < 8; j++) { let ax = nx + NB8[j][0], ay = ny + NB8[j][1]; if (mapData[ay][ax].status === -2) mtn++; }
                let nc2 = c + (s === -2 ? 3 + 0.8 * mtn : 1) * (1 + hash2(nx, ny, sN + 1401) * 0.8);
                if (mark[t] !== stamp || nc2 < dist[t]) { mark[t] = stamp; dist[t] = nc2; par[t] = k; hpush(nc2, t); }
            }
        }
        if (goal < 0) return false;
        let tiles = [], ext = [], k = goal;
        while (k !== s0) { tiles.push(k); k = par[k]; }
        tiles.reverse();
        // 自我接觸檢查（保持 1 格寬）：路徑上非相鄰步的格不得 4 鄰相接
        let pos = new Map(), ok = true; tiles.forEach((t, i) => pos.set(t, i));
        for (let i = 0; i < tiles.length && ok; i++) { let x = tiles[i] % G, y = (tiles[i] / G) | 0; for (let j = 0; j < 4; j++) { let q = pos.get((y + NB4[j][1]) * G + x + NB4[j][0]); if (q !== undefined && Math.abs(q - i) > 1) { ok = false; break; } } }
        if (!ok) return false;
        for (let i = 0; i < tiles.length; i++) { let x = tiles[i] % G, y = (tiles[i] / G) | 0; ext.push([x, y, mapData[y][x].status]); mapData[y][x].status = -3; comp[tiles[i]] = myC; }
        riverExt.push({ tiles: ext });
        if (goalC) { let a = compTiles.get(goalC), b = compTiles.get(myC); if (a && b && a !== b) { for (let i = 0; i < b.length; i++) { comp[b[i]] = goalC; a.push(b[i]); } for (let i = 0; i < tiles.length; i++) { comp[tiles[i]] = goalC; a.push(tiles[i]); } compTiles.delete(myC); } }
        else { let b = compTiles.get(myC); for (let i = 0; i < tiles.length; i++) b.push(tiles[i]); }
        return true;
    };
    for (let di = 0; di < dead.length; di++) { if (isDeadRiverEnd(dead[di][0], dead[di][1])) tryExtend(dead[di][0], dead[di][1]); } // 先前的延伸可能已把它接上
    // 第二階段：沒有任何死端、也不碰海的連通塊（兩條河「迎面」相遇：例如後生成的河併入強制河的尾端）→ 從「離所有瀑布最遠」的格往海 / 他河延伸
    const comp2 = new Int32Array(G * G); let nc2 = 0;
    for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) {
        let st0 = mapData[y][x].status; if ((st0 !== -3 && st0 !== -4) || comp2[y * G + x]) continue;
        nc2++; let stack = [y * G + x], tilesC = [], falls = [], hasSeaC = false, hasEnd = false; comp2[y * G + x] = nc2;
        while (stack.length) {
            let q = stack.pop(), qx = q % G, qy = (q / G) | 0; tilesC.push(q);
            let sq = mapData[qy][qx].status;
            if (sq === -4 && ((qy > 0 && mapData[qy - 1][qx].status === -2) || (qx > 0 && mapData[qy][qx - 1].status === -2))) falls.push(q);
            if (isDeadRiverEnd(qx, qy)) hasEnd = true;
            for (let i = 0; i < 4; i++) { let nx = qx + NB4[i][0], ny = qy + NB4[i][1], t = ny * G + nx, s = mapData[ny][nx].status; if (s === -7 || s === -8) hasSeaC = true; if ((s === -3 || s === -4) && !comp2[t]) { comp2[t] = nc2; stack.push(t); } }
        }
        if (hasSeaC || hasEnd || !falls.length) continue;
        let dd = new Map(), fr = falls.slice(); falls.forEach(f => dd.set(f, 0)); // 多源 BFS：離瀑布的距離
        for (let h = 0; h < fr.length; h++) { let q = fr[h], qx = q % G, qy = (q / G) | 0; for (let i = 0; i < 4; i++) { let t = (qy + NB4[i][1]) * G + qx + NB4[i][0], s = mapData[(t / G) | 0][t % G].status; if ((s === -3 || s === -4) && !dd.has(t)) { dd.set(t, dd.get(q) + 1); fr.push(t); } } }
        let order = tilesC.filter(t => dd.has(t) && mapData[(t / G) | 0][t % G].status === -3).sort((p, q) => dd.get(q) - dd.get(p) || p - q);
        for (let i = 0; i < order.length && i < 12; i++) { let t = order[i]; if (tryExtend(t % G, (t / G) | 0)) break; }
    }
}
// 載入存檔：延伸若碰到已解鎖土地 / 池 / 裝飾，整條還原成原地形（只還原仍是河的格；已被覆寫成草地的格不動）。回傳是否有還原
function dropRiverExtensions(occupied) { // occupied: (x, y) => bool
    let changed = false;
    for (let e = riverExt.length - 1; e >= 0; e--) {
        let t = riverExt[e].tiles, bad = false;
        for (let i = 0; i < t.length && !bad; i++) {
            let x = t[i][0], y = t[i][1], c = mapData[y][x];
            if ((c.status !== -3 && c.status !== -4) || c.unlocked || occupied(x, y) || inStart(x, y, 1)) { bad = true; break; }
            // 河帶可見寬度 >= 1 格且會溢出到鄰格：8 鄰有已解鎖的陸地（非河 / 山 / 海）或建築佔地（含池 3x3 保留區 / 覆蓋格 / 裝飾 / 覆寫）→ 整條還原
            for (let dy = -1; dy <= 1 && !bad; dy++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                let nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
                let n = mapData[ny][nx], ns = n.status;
                if ((n.unlocked && ns !== -2 && ns !== -3 && ns !== -4 && ns !== -7 && ns !== -8) || occupied(nx, ny)) { bad = true; break; }
            }
        }
        if (!bad) continue;
        for (let i = 0; i < t.length; i++) { let c = mapData[t[i][1]][t[i][0]]; if (c.status === -3) c.status = t[i][2]; }
        const cv = riverExt[e].carved; if (cv) for (let i = 0; i < cv.length; i++) { const c = mapData[cv[i][1]][cv[i][0]]; if (c.status === 0 && !c.unlocked) c.status = -2; } // v1.0.82：這條延伸河專屬的河谷一併還原成山（玩家的土地 / 建築 / 覆寫都在已解鎖格上：unlocked 不動；載入時 unlockedTiles 先於本函式套用）
        riverExt.splice(e, 1); changed = true;
    }
    if (changed) { invalidateRiverTopology(); _rvS = null; _rvRF = null; _rvGeom = null; } // v1.0.82：河谷取樣 / 瀑布漸開 / 幾何快取都依河網 → 一併清掉（下次重算）
    return changed;
}

// 舊版（v1.0.50 以前）沙灘規則：dist > effR - 8 為沙灘。舊存檔遷移時，用來判斷「舊地形上這格其實是草地」
function legacyIsBeach(x, y) {
    let res = true;
    for (let i = 0; i < islandDatabase.length; i++) {
        let isl = islandDatabase[i], icx = centerGrid + isl.cx, icy = centerGrid + isl.cy;
        let dist = Math.sqrt((x - icx) * (x - icx) + (y - icy) * (y - icy));
        let effR = isl.radius + Math.sin(x * 0.35 + y * 0.15) * 4 + Math.sin(x * 0.85 - y * 0.6) * 3;
        if (dist <= effR) res = dist > effR - 8; // 後面的島覆蓋前面的（同 generateNewMap）
    }
    return res;
}

// 山的圖樣：每個山格先是低矮岩丘，只有在 5x5 內雜湊值最大者才成為山峰（依山密度決定大小）
const MT_KEYS = ['mt_r1', 'mt_r2', 'mt_r3', 'mt_s1', 'mt_s2', 'mt_m1', 'mt_m2', 'mt_l1', 'mt_l2'];
// 圖（2x 解析度，單位為貼圖像素）中落在格子中心 (sx, sy+16) 的像素
const MT_VS = 1.5; // 山精靈垂直放大倍率（底部錨點不動）
// v1.0.75：山 / 瀑布崖壁精靈整體放大（原點仍在底部錨點 → 往上、往兩側長）。
const MT_BIG = 5, WF_BIG = 5;
// 大山 / 大瀑布一律往「背景」方向壓低深度：原本深度 = x+y（與同對角線的建築/妖怪排序），5 倍後山底會鋪到起始區 → 山 / 瀑布一律減 BIG_DEPTH_BACK，
// 起始區地面覆蓋層（D_START_GROUND）與起始區物件（>= 起始區最小 x+y - 0.95）永遠在其上；💰（x+y+0.6）亦然。
// 起始區北側山脊 x+y <= 起始區最小 x+y(S0) + 6；瀑布深度再 +WF_FRONT_LIFT（高於同側山精靈）→ 最大 = S0 + 6 + 3.5 - BIG_DEPTH_BACK(v1.0.76 時為 12 → S0 - 2.5；現 56 更低) < D_START_GROUND = S0 - 2.3（v1.0.79 起覆蓋層含 1 圈可買地與山谷道）。
// v1.0.79：12 → 56。山精靈往上長最多 ~772px = 48 行、崖壁 ~507px = 32 行 → BACK >= 52 時，被山 / 崖壁精靈外框蓋到的建物 / 池 / 客人（深度 x+y+0.x）一律畫在精靈之上（舊存檔散在各處的溫泉不會被後方的大山 / 瀑布崖壁蓋住）；山之間 / 山與崖壁 / 河段的相對順序不變（全部同減）。
const BIG_DEPTH_BACK = 56, WF_FRONT_LIFT = 3.5;
// v1.0.76：起始區「前方」（南 / 東 / 西）的山 / 崖壁深度 x+y-12 可高於起始區物件 → 精靈外框與起始區螢幕外框相交者，深度一律夾到 D_START_GROUND 之下（起始區地面覆蓋層與其上所有物件在上）。
// 💰 擴地標記改用固定高深度帶（高於所有山 / 崖壁最大深度 ~1600，低於 HUD 2000）。
const D_SIGN_BASE = 1700;
function startScreenRect() { // 起始 9x9 + 1 圈可買地（D_START_GROUND 覆蓋層）+ 山谷道（v1.0.79：valley）的螢幕外框（保守取外接矩形）；僅依 START_HALF / centerGrid / 投影 / valley，重複使用
    const m = START_HALF + 1;
    let l = offsetX - (2 * m + 1) * halfWidth, r = offsetX + (2 * m + 1) * halfWidth, t = offsetY + (2 * centerGrid - 2 * m) * halfHeight, b = offsetY + (2 * centerGrid + 2 * m + 2) * halfHeight;
    if (typeof valley !== 'undefined' && valley) { l = Math.min(l, offsetX + valley.rect.l); r = Math.max(r, offsetX + valley.rect.r); t = Math.min(t, offsetY + valley.rect.t); b = Math.max(b, offsetY + valley.rect.b); }
    return { l: l, r: r, t: t, b: b };
}
function bigSpriteDepth(depth, px, py, hw, up, dn) { // 山 / 崖壁：外框碰到起始區 → 深度壓到起始區地面覆蓋層之下
    const R = startScreenRect();
    return (px + hw > R.l && px - hw < R.r && py + dn > R.t && py - up < R.b) ? Math.min(depth, D_START_GROUND - 0.5) : depth;
}
// 精靈外框（世界像素，相對底部錨點；0.5 = 1/ART_RES）：剔除用。山最大圖 mt_l1/l2：寬 248、錨點上方 146、下方 64（貼圖像素，含餘裕）；崖壁 320x216、錨點上方 203。
const MT_EXT = { l: Math.ceil(124 * 0.5 * MT_BIG) + 16, up: Math.ceil(146 * 0.5 * MT_VS * MT_BIG) + 16, dn: Math.ceil(64 * 0.5 * MT_VS * MT_BIG) + 16 };
const WF_EXT = { l: Math.ceil(160 * WF_BIG) + 16, up: Math.ceil(203 / 216 * 108 * WF_BIG) + 16, dn: Math.ceil(5 / 216 * 108 * WF_BIG) + 24 };
const MT_SCAN_FWD = 5 + 4 * MT_BIG, MT_SCAN_BACK = 2 + 3 * MT_BIG; // 山 / 崖壁掃描範圍（格）：往螢幕下方（山底在視野外、山身在視野內）與上方各多掃幾格
const MT_ANCHOR = [[101,32],[92,41],[106,60],[88,84],[83,86],[110,47],[106,105],[124,144],[120,146]];
const MT_TEX = [[202, 82], [184, 87], [212, 113], [175, 128], [166, 128], [221, 102], [212, 158], [248, 206], [239, 206]]; // 山精靈貼圖尺寸（px，與 MT_KEYS 同序）
let _coinVer = 0, _coinFront = []; // v1.0.85：💰 版本號（買地 / 山精靈 / 地圖變動就 +1 → 標記重算）與可買格（isAdj）清單
let mtVar = new Int8Array(0); // 每格山圖樣索引；-1 = 只有岩石地面（或非山）
let terrainSN = 0;
// 瀑布（-4）必須緊鄰山（東北 x,y-1 或西北 x-1,y）；山被購買/覆寫清掉後降為河流（-3）
function fixOrphanWaterfalls() {
    let changed = false;
    for (let y = 0; y < gridSize; y++) {
        let row = mapData[y];
        for (let x = 0; x < gridSize; x++) {
            if (row[x].status !== -4) continue;
            let ne = y > 0 && mapData[y - 1][x].status === -2, nw = x > 0 && row[x - 1].status === -2;
            if (!ne && !nw) { row[x].status = -3; changed = true; }
        }
    }
    if (changed) invalidateRiverTopology(); // -4 → -3 改變河網拓撲（瀑布延伸臂消失）
}
function assignMountainSprites(raw, fix) { _coinVer++; _coinCliffs = null; // raw = true：只做原始分配（不套山谷安全網；carveValley 專用）
    let sN = mapSeed | 0; terrainSN = sN;
    if (mtVar.length !== gridSize * gridSize) mtVar = new Int8Array(gridSize * gridSize);
    mtVar.fill(-1); _mtShift = new Map();
    const falls = []; // v1.0.82：瀑布格在同一趟掃描收集（原本後面兩段各再掃整張圖一次）；列優先順序不變
    for (let y = 0; y < gridSize; y++) {
        let row = mapData[y];
        for (let x = 0; x < gridSize; x++) {
            const st0 = row[x].status; if (st0 !== -2) { if (st0 === -4) falls.push(y * gridSize + x); continue; }
            let p = hash2(x, y, sN + 707), peak = true, peak1 = true, dens = 0;
            for (let dy = -2; dy <= 2; dy++) {
                let ny = y + dy; if (ny < 0 || ny >= gridSize) continue;
                for (let dx = -2; dx <= 2; dx++) {
                    let nx = x + dx;
                    if (nx < 0 || nx >= gridSize || mapData[ny][nx].status !== -2) continue;
                    dens++;
                    if ((dx || dy) && hash2(nx, ny, sN + 707) >= p) { peak = false; if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) peak1 = false; }
                }
            }
            let h = hash2(x, y, sN + 909), v = h < 0.5 ? 0 : 1, mtv;
            if (peak && dens >= 20) mtv = 7 + v;        // 大雪峰
            else if (peak && dens >= 12) mtv = 5 + v;   // 中峰
            else if (peak || peak1) mtv = 3 + v;        // 小峰
            else if (h < 0.6) mtv = Math.floor(h / 0.2); // 岩丘 r1/r2/r3
            else mtv = -1;                              // 只有岩石地面
            mtVar[y * gridSize + x] = mtv;
        }
    }
    // v1.0.60：瀑布崖壁精靈蓋住來源山格（拿掉其山精靈以免山峰穿出），來源格周圍空的山格補中峰，讓崖壁後方山脈連續
    for (let fi = 0; fi < falls.length; fi++) {
        const x = falls[fi] % gridSize, y = (falls[fi] / gridSize) | 0;
        let ne = y > 0 && mapData[y - 1][x].status === -2, nw = x > 0 && mapData[y][x - 1].status === -2;
        if (!ne && !nw) continue;
        let mx = ne ? x : x - 1, my = ne ? y - 1 : y;
        mtVar[my * gridSize + mx] = -1;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            let nx = mx + dx, ny = my + dy;
            if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
            if (mapData[ny][nx].status === -2 && mtVar[ny * gridSize + nx] < 0) mtVar[ny * gridSize + nx] = 5 + (hash2(nx, ny, sN + 909) < 0.5 ? 0 : 1);
        }
    }
    _terrChg = 0;
    if (!raw) clearRiverSprites(fix); // v1.0.82：河帶上不得有山精靈（大的換小的）；必須在 revealFall 之前：換上去的較小精靈外框不同，仍要經過 revealFall 檢查
    // v1.0.77：瀑布「前方」（螢幕下方、深度較高）的 5x 山精靈會蓋住崖壁 / 落水 / 潭 → 河像從山腰憑空冒出。拿掉會蓋住潭與落水（FALL_REVEAL 取樣點）的山精靈（只剩岩石地面；格子狀態不變）。
    // 取樣點與 work/river_source_test.js 相同（潭心、其上 60 / 140 px），這裡以「整張精靈外框」判定（測試取中間 60% 寬），所以保證不會漏。
    for (let fi = 0; fi < falls.length; fi++) {
        const x = falls[fi] % gridSize, y = (falls[fi] / gridSize) | 0;
        let ne = y > 0 && mapData[y - 1][x].status === -2, nw = x > 0 && mapData[y][x - 1].status === -2;
        if (!ne && !nw) continue;
        if (typeof revealFall === 'function') revealFall(x, y);
    }
    let nfix = 0; if (!raw) { applyValleyZone(); if (fix) nfix = fixBareRock(); }
    nfix += _terrChg; // v1.0.79：山谷道上不得有山精靈；v1.0.82：裸露岩石方塊 -> 草地（只在 generateNewMap 內做一次：fix = true；其餘呼叫（載入 / 覆寫後重新分配）不改地形 → 存檔重載與新遊戲地形一致，已解鎖地絕不變山）
    if (!raw && !fix && _mtSnap && _mtSnap.v.length === mtVar.length) { // 沿用生成時的精靈：本來就是山格（生成當下）且現在仍是山格 → 還原；生成當下不是山格（載入時 dropRiverExtensions 還原回山）→ 維持重新計算的結果
        const G = gridSize, S = _mtSnap; _mtShift = new Map(S.sh);
        for (let y = 0; y < G; y++) { const row = mapData[y], yb = y * G; for (let x = 0; x < G; x++) { const k = yb + x; if (row[x].status !== -2) mtVar[k] = -1; else if (S.m[k]) mtVar[k] = S.v[k]; } }
    }
    return nfix;
}
// ---- 地形生成（v1.0.73 起移到頂層，供遷移與測試使用）----
// 起始區北側山脊（確定性，只由 mapSeed 決定）。螢幕座標 x=(gx-gy)*32, y=(gx+gy)*16，所以螢幕「上方」= gx+gy 變小（-x/-y 角）。
// u,v = 相對島心的格座標；d = 到起始方框的切比雪夫距離。山脊 = 距起始區 START_GAP+1 .. START_GAP+厚度 格的環帶，
// 只取北側（u+v <= RIDGE_MIN_S，且 |u-v| <= RIDGE_MAX_W，使山脈在畫面上集中於起始菱形上方），厚度與邊界用雜訊抖動。
function startRidgeTile(x, y, sN) {
    let u = x - centerGrid, v = y - centerGrid;
    let d = Math.max(Math.abs(u), Math.abs(v)) - START_HALF;
    if (d <= START_GAP) return false;
    let thick = RIDGE_THICK + Math.round(vnoise(x / 5.0, y / 5.0, sN + 555) * 3 - 1);
    if (d > START_GAP + thick) return false;
    if (u + v > RIDGE_MIN_S + Math.round((vnoise(x / 4.0, y / 4.0, sN + 556) - 0.5) * 3)) return false;
    if (Math.abs(u - v) > RIDGE_MAX_W + Math.round((vnoise(x / 4.0, y / 4.0, sN + 557) - 0.5) * 3)) return false;
    return true;
}
function stampStartRidge(sN) {
    let R = START_HALF + START_GAP + RIDGE_THICK + 6;
    for (let y = centerGrid - R; y <= centerGrid + R; y++) for (let x = centerGrid - R; x <= centerGrid + R; x++) {
        let t = mapData[y][x];
        if (t.status === 0 && !inStart(x, y, START_GAP) && startRidgeTile(x, y, sN)) t.status = -2;
    }
}
// ---- v1.0.79：山谷（owner：「第一座溫泉被山包起來了，怪物走不進去」）----
// 根因：v1.0.75/76 把山 / 崖壁放大 5 倍（精靈高 ~770px、寬 ~620px），起始 9x9 以外一圈圈都被畫在上面的山蓋住 → 起始區看起來是山中的深坑，沒有路進出；
// 客人又是「生在起始區中心、池子旁邊」（getIslandStart 取離島心最近的可走格）→ 憑空冒出來。
// 修法：起始區前方（偏好螢幕正下方 = 客人來的方向；被河 / 海擋住就偏東 / 偏西）一定有一條山谷道：從 1 圈出發的 Dijkstra 路徑走到距島心 >= VAL_GOAL 格的低地，兩側各 VAL_R 格（共 5 格寬以上），路徑 + 半寬內沒有河 / 海 / 瀑布；確定性：只由 mapSeed 與（河之後的）地形決定。
//  · 道上沒有山格；任何精靈外框蓋到道上格子中心的山一律不長（先拔山格成草地，剩下的由 applyValleyZone 只拔精靈）→ 谷前方開闊低地，兩旁與北邊仍有山。
//  · 起始區 + 1 圈可買地 + 山谷道 = 地面覆蓋層（inStartOverlay → D_START_GROUND）；覆蓋它的大山精靈（北側山脊底部等）一律夾到覆蓋層之下。
//  · 客人從谷道走進來 / 走出去（見 getIslandStart 的 gate / valley.out）。
// 全部只依 mapSeed 與已生成的河 / 山（在河之後才動工）→ 舊存檔載入時同樣重現；只會把山改成草地，不會把任何格子變成山 / 河（玩家的建築與土地不受影響）。
const VAL_R = 2, VAL_GOAL = 42, VAL_MOUTH = 16, VAL_OUT = 10, VAL_WIN = 45; // VAL_R：谷道半寬（格，方形膨脹）；VAL_GOAL：道走到距島心 >= 42 格的開闊低地為止；VAL_MOUTH：谷口（地面覆蓋層）= 道上前 16 步；VAL_OUT：客人入場點 = 道上第 10 步
let valley = null; // { mask(Uint8Array, 1 = 淨空區, 2 = 谷口覆蓋層), x0 / y0 / n（視窗）, zone(SAT), rect{l,r,t,b}(谷口相對 offsetX/offsetY 的螢幕外框), gate{x,y}, out{x,y}|null, path[] } 或 null（沒找到路）
function valleyInLane(x, y) { // 格 (x,y) 在山谷口（地面覆蓋層）內
    if (!valley) return false;
    let i = x - valley.x0, j = y - valley.y0;
    return i >= 0 && j >= 0 && i < valley.n && j < valley.n && (valley.mask[j * valley.n + i] & 2) !== 0;
}
function valleyInZone(x, y) { // 格 (x,y) 在山谷淨空區內（含涉水的河格）
    if (!valley) return false;
    let i = x - valley.x0, j = y - valley.y0;
    return i >= 0 && j >= 0 && i < valley.n && j < valley.n && valley.mask[j * valley.n + i] !== 0;
}
function inStartOverlay(x, y) { return inStart(x, y, 1) || valleyInLane(x, y); } // 地面覆蓋層（D_START_GROUND）涵蓋的格：起始區 + 1 圈 + 山谷口
function makeSat(a0, a1, b0, b1, has) { // 點集（a = x-y, b = x+y）的二維前綴和
    const w = a1 - a0 + 1, h = b1 - b0 + 1, sat = new Int32Array((w + 1) * (h + 1));
    for (let j = 0; j < h; j++) { let run = 0; for (let i = 0; i < w; i++) { if (has(a0 + i, b0 + j)) run++; sat[(j + 1) * (w + 1) + i + 1] = sat[j * (w + 1) + i + 1] + run; } }
    return { a0: a0, a1: a1, b0: b0, b1: b1, w: w, h: h, sat: sat };
}
function satCount(z, l, r, t, b) { // 螢幕外框（相對座標；格中心 X = (x-y)*32, Y = (x+y)*16+16）內有幾個點
    let i0 = Math.max(z.a0, Math.ceil(l / 32)), i1 = Math.min(z.a1, Math.floor(r / 32)), j0 = Math.max(z.b0, Math.ceil((t - 16) / 16)), j1 = Math.min(z.b1, Math.floor((b - 16) / 16));
    if (i1 < i0 || j1 < j0) return 0;
    i0 -= z.a0; i1 -= z.a0; j0 -= z.b0; j1 -= z.b0; const W1 = z.w + 1;
    return z.sat[(j1 + 1) * W1 + i1 + 1] - z.sat[j0 * W1 + i1 + 1] - z.sat[(j1 + 1) * W1 + i0] + z.sat[j0 * W1 + i0];
}
// v1.0.82：_mtShift（格 -> [dx, dy] 螢幕像素）= 河谷把山精靈「推離河岸」的位移（clearRiverSprites 填；assignMountainSprites 開頭清空）。所有精靈位置（繪製 / 外框 / 遮擋 / 測試）都走這兩個函式 → 一致。
let _mtShift = new Map();
function mtJx(x, y) { const sh = _mtShift.size ? _mtShift.get(y * gridSize + x) : undefined; return Math.round((hash2(x, y, terrainSN + 808) - 0.5) * 10) + (sh ? sh[0] : 0); }
function mtJy(x, y) { const sh = _mtShift.size ? _mtShift.get(y * gridSize + x) : undefined; return Math.round((hash2(x, y, terrainSN + 809) - 0.5) * 4) + (sh ? sh[1] : 0); }
function mtRectRel(mx, my, v, out) { // = mtSpriteRect 去掉 offsetX / offsetY（同一組抖動 / 縮放 / 錨點；ART_S = 1/2）→ out[0..3] = l, r, t, b
    const sc = 0.5 * MT_BIG, scy = 0.5 * MT_VS * MT_BIG;
    const px = (mx - my) * 32 + mtJx(mx, my), py = (mx + my) * 16 + 16 + mtJy(mx, my);
    out[0] = px - MT_ANCHOR[v][0] * sc; out[1] = px + (MT_TEX[v][0] - MT_ANCHOR[v][0]) * sc; out[2] = py - MT_ANCHOR[v][1] * scy; out[3] = py + (MT_TEX[v][1] - MT_ANCHOR[v][1]) * scy;
}
const _vr4 = [0, 0, 0, 0];
const VAL_WF = { foot: 0.34, hw: 400 + 16, up: 507 + 16, dn: 33 + 16 }; // 崖壁精靈外框（320x216 * 2.5，錨點 203/216；FALL_FOOT = 0.34，含餘裕）
function cliffOverlapsZone(x, y, ne, z) { // 瀑布格 (x,y) 的崖壁精靈外框是否蓋到 z 內的格子中心
    const fx = (x - y) * 32 + (ne ? 1 : -1) * VAL_WF.foot * 32, fy = (x + y) * 16 + 16 - VAL_WF.foot * 16;
    return satCount(z, fx - VAL_WF.hw, fx + VAL_WF.hw, fy - VAL_WF.up, fy + VAL_WF.dn) > 0;
}
function isWaterfallSource(x, y) { return (y + 1 < gridSize && mapData[y + 1][x].status === -4) || (x + 1 < gridSize && mapData[y][x + 1].status === -4); } // 山格 (x,y) 是某座瀑布的 NE / NW 來源山
function carveValley(sN) { // 前提：mtVar 已是「原始」分配（assignMountainSprites(true)）；結束後呼叫端須再分配一次
    const c = centerGrid, H = START_HALF, R = VAL_WIN, n = 2 * R + 1, x0 = c - R, y0 = c - R;
    valley = null;
    const blocked = new Uint8Array(n * n), bad = new Uint8Array(n * n), tmp = new Uint8Array(n * n), river = new Uint8Array(n * n), nearRiver = new Uint8Array(n * n);
    for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) {
        let st = mapData[y][x].status;
        if (st === -3) river[(y - y0) * n + (x - x0)] = 1; // 河（-3）：盡量繞開，被河包死時才「涉水」穿過（ford：道上的河格客人可直線走過，河仍在）
        else if (st === -4 || st <= -5 || (st === -2 && isWaterfallSource(x, y))) blocked[(y - y0) * n + (x - x0)] = 1;
    }
    // 河格到道上的路徑代價：河格 +30、半寬內有河 +4（路徑偏好離河 >= 3 格）
    { const tmp2 = new Uint8Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let v = 0; for (let k = Math.max(0, i - VAL_R); k <= Math.min(n - 1, i + VAL_R); k++) if (river[j * n + k]) { v = 1; break; } tmp2[j * n + i] = v; } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let v = 0; for (let k = Math.max(0, j - VAL_R); k <= Math.min(n - 1, j + VAL_R); k++) if (tmp2[k * n + i]) { v = 1; break; } nearRiver[j * n + i] = v; } }
    const dilate = (src, dst, r) => { // 方形膨脹（可分離）
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let v = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) if (src[j * n + k]) { v = 1; break; } tmp[j * n + i] = v; }
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let v = 0; for (let k = Math.max(0, j - r); k <= Math.min(n - 1, j + r); k++) if (tmp[k * n + i]) { v = 1; break; } dst[j * n + i] = v; }
    };
    const blocked0 = blocked.slice(); // 純地形封鎖（崖壁外框封鎖是疊加的；最後一輪還原並放行崖壁）
    const ringD = (x, y) => Math.max(Math.abs(x - c), Math.abs(y - c)) - H; // 0 = 起始區邊緣格，1 = 1 圈
    let path = null, zoneMask = null, zone = null, ignoreCliff = false, hide = null; // ignoreCliff：崖壁外框封鎖把路全堵死時的最後手段（還原純地形封鎖，崖壁蓋到谷口外的地面也接受）
    for (let iter = 0; iter < 8 && !path; iter++) {
        dilate(blocked, bad, VAL_R);
        // Dijkstra：從 1 圈（前方半邊）出發，走到距島心 >= VAL_GOAL 的開闊低地；路徑格（含半寬 VAL_R 的方形）不得碰河 / 海 / 瀑布來源；偏好螢幕正下方（|u-v| 小）、不爬山（山格要拔掉，代價高）
        const dist = new Float64Array(n * n).fill(1e18), prev = new Int32Array(n * n).fill(-1), heap = [];
        const hpush = (d, k) => { heap.push([d, k]); let i = heap.length - 1; while (i > 0) { let p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; let t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p; } };
        const hpop = () => { let top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; let t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m; } } return top; };
        for (let y = c - H - 1; y <= c + H + 1; y++) for (let x = c - H - 1; x <= c + H + 1; x++) {
            if (ringD(x, y) !== 1 || (x - c) + (y - c) < 0) continue; // 前方（螢幕下半）的 1 圈
            let k = (y - y0) * n + (x - x0); dist[k] = 0.05 * Math.abs(x - y); hpush(dist[k], k);
        }
        let goal = -1;
        while (heap.length) {
            let [d, k] = hpop(); if (d > dist[k]) continue;
            let x = x0 + (k % n), y = y0 + ((k / n) | 0);
            if (Math.hypot(x - c, y - c) >= VAL_GOAL) { goal = k; break; }
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                let nx = x + dx, ny = y + dy; if (nx < x0 || ny < y0 || nx >= x0 + n || ny >= y0 + n) continue;
                let nk = (ny - y0) * n + (nx - x0), rd = ringD(nx, ny);
                if (rd > 1 && (bad[nk] || (nx - c) + (ny - c) < 2)) continue; // 1 圈以外的格：半寬內不得有河 / 海；不往北半邊走
                if (dx && dy && rd > 1 && (blocked[(y - y0) * n + (nx - x0)] || blocked[(ny - y0) * n + (x - x0)])) continue; // 不切角
                let nd = d + (dx && dy ? 1.4142 : 1) * (1 + (mapData[ny][nx].status === -2 ? 2.5 : 0) + (river[nk] ? 30 : nearRiver[nk] ? 4 : 0)) + 0.05 * Math.abs(nx - ny);
                if (nd < dist[nk]) { dist[nk] = nd; prev[nk] = k; hpush(nd, nk); }
            }
        }
        if (goal < 0) { if (ignoreCliff) break; ignoreCliff = true; blocked.set(blocked0); continue; }
        let pth = []; for (let k = goal; k >= 0; k = prev[k]) pth.push(k); pth.reverse();
        // 淨空區 = 路徑方形膨脹 VAL_R；谷口 = 前 VAL_MOUTH 步的膨脹
        const seed1 = new Uint8Array(n * n); pth.forEach(k => { seed1[k] = 1; });
        const zm = new Uint8Array(n * n); dilate(seed1, zm, VAL_R);
        const seed2 = new Uint8Array(n * n); for (let q = 0; q < Math.min(pth.length, VAL_MOUTH); q++) seed2[pth[q]] = 1;
        const mm = new Uint8Array(n * n); dilate(seed2, mm, VAL_R);
        for (let k = 0; k < n * n; k++) zm[k] = (zm[k] ? 1 : 0) | (mm[k] ? 2 : 0);
        // 淨空區的 SAT（以螢幕座標點計）
        let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
        for (let k = 0; k < n * n; k++) if (zm[k]) { let x = x0 + (k % n), y = y0 + ((k / n) | 0), a = x - y, b = x + y; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
        // 起始區 + 1 圈不算（地面覆蓋層 + 深度夾制已保護）；zFar 再扣掉谷口（同樣在覆蓋層與夾制之下）：崖壁只要不蓋到谷口以外的淨空區即可
        const zin = (a, b, mm) => { if ((a + b) & 1) return false; let x = (a + b) / 2, y = (b - a) / 2, i = x - x0, j = y - y0; return i >= 0 && j >= 0 && i < n && j < n && zm[j * n + i] !== 0 && (mm || !(zm[j * n + i] & 2)) && !inStart(x, y, 1); };
        const z = makeSat(a0, a1, b0, b1, (a, b) => zin(a, b, true)), zFar = makeSat(a0, a1, b0, b1, (a, b) => zin(a, b, false));
        // 瀑布崖壁精靈外框蓋到淨空區 → 把崖壁外框內的格設為封鎖後重找（北側瀑布在起始區後方，不在 b >= 2c 之南）
        let cliffHit = false;
        hide = new Set();
        for (let y = c - 70; y <= c + 110; y++) for (let x = c - 70; x <= c + 110; x++) {
            if (mapData[y][x].status !== -4 || x + y < 2 * c - 20) continue;
            let ne = mapData[y - 1][x].status === -2, nw = mapData[y][x - 1].status === -2; if (!ne && !nw) continue;
            if (!cliffOverlapsZone(x, y, ne, zFar)) continue;
            if (ignoreCliff) { hide.add(y * gridSize + x); continue; } // 最後手段：這座瀑布不畫崖壁（河仍在，源頭是水池），免得蓋住谷道
            cliffHit = true;
            const fx = (x - y) * 32 + (ne ? 1 : -1) * VAL_WF.foot * 32, fy = (x + y) * 16 + 16 - VAL_WF.foot * 16;
            for (let yy = y0; yy < y0 + n; yy++) for (let xx = x0; xx < x0 + n; xx++) { let X = (xx - yy) * 32, Y = (xx + yy) * 16 + 16; if (X >= fx - VAL_WF.hw && X <= fx + VAL_WF.hw && Y >= fy - VAL_WF.up && Y <= fy + VAL_WF.dn) blocked[(yy - y0) * n + (xx - x0)] = 1; }
        }
        if (cliffHit) continue;
        path = pth.map(k => [x0 + (k % n), y0 + ((k / n) | 0)]); zoneMask = zm; zone = z;
    }
    if (!path) return; // 找不到（起始區前方被河 / 海包死）：不開谷（valley = null；測試會抓到）
    // v1.0.79 review：谷口地面覆蓋層（D_START_GROUND）會蓋住河帶（D_ROPE）→ 河格 5 格內（河帶最大半寬 RIV_VIS*RIV_HQ*RIV_BIG ~ 4.6 格）的谷口格不進覆蓋層（拿掉 mask 的 2 位元；淨空區 1 位元不變，山精靈仍清掉）。1 圈 / 起始區不動。
    const VALLEY_RIV_R = 3; // v1.0.80：河寬 1/3 → 河帶最大半寬 ~1.5 格（+河格半格）→ 排除半徑 5 → 3
    const noOvl = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        if (!(zoneMask[j * n + i] & 2)) continue;
        let x = x0 + i, y = y0 + j, hit = false;
        if (!inStart(x, y, 1)) for (let dy = -VALLEY_RIV_R; dy <= VALLEY_RIV_R && !hit; dy++) for (let dx = -VALLEY_RIV_R; dx <= VALLEY_RIV_R; dx++) { let st = mapData[y + dy][x + dx].status; if (st === -3 || st === -4) { hit = true; break; } }
        if (hit) { zoneMask[j * n + i] &= ~2; noOvl.push(x, y); }
    }
    const zoneN = noOvl.length ? makeSat(-200, 200, 2 * c - 200, 2 * c + 200, (() => { const st = new Set(); for (let q = 0; q < noOvl.length; q += 2) st.add((noOvl[q] - noOvl[q + 1]) * 100000 + noOvl[q] + noOvl[q + 1]); return (a, b) => st.has(a * 100000 + b); })()) : null; // 沒有覆蓋層的谷口格（河邊）：連北側山脊的精靈也不得蓋到
    if (zoneN) for (let y = c - 70; y <= c + 110; y++) for (let x = c - 70; x <= c + 110; x++) { // 崖壁蓋到這些格 → 該瀑布不畫崖壁（同最後手段）
        if (mapData[y][x].status !== -4 || x + y < 2 * c - 20) continue;
        let ne = mapData[y - 1][x].status === -2, nw = mapData[y][x - 1].status === -2; if ((ne || nw) && cliffOverlapsZone(x, y, ne, zoneN)) hide.add(y * gridSize + x);
    }
    // 谷口外框（螢幕，相對 offsetX / offsetY）與 gate / out
    let rl = 1e9, rr = -1e9, rt = 1e9, rb = -1e9;
    for (let k = 0; k < n * n; k++) if (zoneMask[k] & 2) { let x = x0 + (k % n), y = y0 + ((k / n) | 0), X = (x - y) * 32, Y = (x + y) * 16; if (X - 32 < rl) rl = X - 32; if (X + 32 > rr) rr = X + 32; if (Y < rt) rt = Y; if (Y + 32 > rb) rb = Y + 32; }
    const gate = { x: Math.max(c - H, Math.min(c + H, path[0][0])), y: Math.max(c - H, Math.min(c + H, path[0][1])) };
    valley = { mask: zoneMask, x0: x0, y0: y0, n: n, zone: zone, rect: { l: rl, r: rr, t: rt, b: rb }, gate: gate, out: null, path: path, hide: hide, zoneN: zoneN };
    const inZone = (x, y) => { let i = x - x0, j = y - y0; return i >= 0 && j >= 0 && i < n && j < n && zoneMask[j * n + i] !== 0; };
    for (let k = Math.min(path.length - 1, VAL_OUT); k >= 3 && !valley.out; k--) { // 入場點：道上盡量遠、且與 gate 之間的直線全在淨空區內
        let px = path[k][0], py = path[k][1], len = Math.max(1, Math.ceil(Math.hypot(px - gate.x, py - gate.y) * 3)), ok = true;
        for (let q = 0; q <= len && ok; q++) ok = inZone(Math.round(gate.x + (px - gate.x) * q / len), Math.round(gate.y + (py - gate.y) * q / len));
        if (ok) valley.out = { x: px, y: py };
    }
    // 動工：淨空區內的山格 → 草地；精靈蓋到淨空區格子中心的山格 → 草地（南半邊；北側山脊不動；瀑布來源山格留著，精靈由 applyValleyZone 拔）
    for (let k = 0; k < n * n; k++) if (zoneMask[k]) { let x = x0 + (k % n), y = y0 + ((k / n) | 0); if (mapData[y][x].status === -2) mapData[y][x].status = 0; }
    const LO = c - 70, HI = c + 110;
    for (let y = LO; y <= HI; y++) for (let x = LO; x <= HI; x++) {
        if (mapData[y][x].status !== -2 || (x + y < 2 * c && startRidgeTile(x, y, terrainSN))) continue;
        let v = mtVar[y * gridSize + x]; if (v < 0 || isWaterfallSource(x, y)) continue;
        mtRectRel(x, y, v, _vr4);
        if (satCount(zone, _vr4[0], _vr4[1], _vr4[2], _vr4[3]) > 0) mapData[y][x].status = 0;
    }
}
function applyValleyZone() { // 安全網：仍蓋到山谷道格子中心的山精靈（來源山格 / 重新分配後新出現的峰 / 玩家覆寫後）一律只留岩石地面（南半邊；北側山脊由覆蓋層夾深度處理）
    if (!valley) return;
    const c = centerGrid, z = valley.zone, zn = valley.zoneN;
    if (zn) for (let y = c - 70; y <= c + 110; y++) for (let x = c - 70; x <= c + 110; x++) { // 無覆蓋層的谷口格：北側山脊精靈也拔
        let k = y * gridSize + x, v = mtVar[k]; if (v < 0 || mapData[y][x].status !== -2) continue;
        mtRectRel(x, y, v, _vr4);
        if (satCount(zn, _vr4[0], _vr4[1], _vr4[2], _vr4[3]) > 0) mtVar[k] = -1;
    }
    for (let y = c - 70; y <= c + 110; y++) for (let x = c - 70; x <= c + 110; x++) {
        if ((x + y < 2 * c && startRidgeTile(x, y, terrainSN))) continue;
        let k = y * gridSize + x, v = mtVar[k]; if (v < 0 || mapData[y][x].status !== -2) continue;
        mtRectRel(x, y, v, _vr4);
        if (satCount(z, _vr4[0], _vr4[1], _vr4[2], _vr4[3]) > 0) mtVar[k] = -1;
    }
}
// v1.0.92：山精靈搜尋窗（相對螢幕點 a0 = round(X/32)、b0 = floor(Y/16)）：|a - a0| <= MT_WIN_A、b0 - MT_WIN_B0 <= b <= b0 + MT_WIN_B1（5x 精靈：左右 <= 310px + 抖動 + 位移，往上 547 / 往下 233px）。mtOccCount / uncoverTile / protectLoadedSprites 共用，三處不得各寫各的
const MT_WIN_A = 16, MT_WIN_B0 = 27, MT_WIN_B1 = 46;
// 已解鎖土地（不含地面覆蓋層內者）不得被山精靈蓋住：精靈外框蓋到「已解鎖格中心」者拔掉（只剩岩石地面）。載入後呼叫一次；之後買地 / 擴地走 uncoverTile。
// 回傳 null（沒拔任何精靈）或被拔精靈外框的聯集 [l, r, t, b]（相對座標）→ 呼叫端（invalidateTerrainAt）據此重建「崖腳裝飾因山體消失而可能新出現」的分塊
function uncoverTile(x, y) {
    _coinVer++; if (inStartOverlay(x, y)) return null; let rect = null;
    const a = x - y, b = x + y, out = _vr4, bc = b + 1; // 格中心點 Y = b*16+16 → floor(Y/16) = b+1（與 mtOccCount 同基準）
    for (let bb = bc - MT_WIN_B0; bb <= bc + MT_WIN_B1; bb++) for (let aa = a - MT_WIN_A; aa <= a + MT_WIN_A; aa++) {
        if (((aa + bb) & 1) !== 0) continue;
        let mx = (aa + bb) / 2, my = (bb - aa) / 2;
        if (mx < 0 || my < 0 || mx >= gridSize || my >= gridSize) continue;
        let k = my * gridSize + mx, v = mtVar[k]; if (v < 0 || mapData[my][mx].status !== -2) continue;
        mtRectRel(mx, my, v, out);
        let X = a * 32, Y = b * 16 + 16;
        if (X >= out[0] && X <= out[1] && Y >= out[2] && Y <= out[3]) {
            mtVar[k] = -1;
            if (!rect) rect = [out[0], out[1], out[2], out[3]]; else { rect[0] = Math.min(rect[0], out[0]); rect[1] = Math.max(rect[1], out[1]); rect[2] = Math.min(rect[2], out[2]); rect[3] = Math.max(rect[3], out[3]); }
        }
    }
    return rect;
}
function protectLoadedSprites() {
    _coinVer++;
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (let y = 0; y < gridSize; y++) { let row = mapData[y]; for (let x = 0; x < gridSize; x++) if (row[x].unlocked && !inStartOverlay(x, y)) { let a = x - y, b = x + y; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; } }
    if (a0 > a1) return;
    const z = makeSat(a0, a1, b0, b1, (a, b) => { if ((a + b) & 1) return false; let x = (a + b) / 2, y = (b - a) / 2; return x >= 0 && y >= 0 && x < gridSize && y < gridSize && mapData[y][x].unlocked && !inStartOverlay(x, y); });
    for (let b = b0 + 1 - MT_WIN_B0; b <= b1 + 1 + MT_WIN_B1; b++) for (let a = a0 - MT_WIN_A; a <= a1 + MT_WIN_A; a++) {
        if ((a + b) & 1) continue;
        let mx = (a + b) / 2, my = (b - a) / 2; if (mx < 0 || my < 0 || mx >= gridSize || my >= gridSize) continue;
        let k = my * gridSize + mx, v = mtVar[k]; if (v < 0 || mapData[my][mx].status !== -2) continue;
        mtRectRel(mx, my, v, _vr4);
        if (satCount(z, _vr4[0], _vr4[1], _vr4[2], _vr4[3]) > 0) mtVar[k] = -1;
    }
}
// ---- v1.0.85：💰 擴地標記不得畫在山 / 瀑布崖壁「身上」（owner：有一些💰跑到山的中間了）----
// 💰 用固定高深度帶（永遠在山 / 崖壁之上），但可買格常落在 5x 山精靈 / 大崖壁精靈的畫面範圍內 → 標記浮在岩壁 / 崖面中間。
// 做法：標記預設在格上方 (X, Y) = ((gx-gy)*32, (gx+gy)*16-10)（相對 offsetX / offsetY 的螢幕座標）。落在「大精靈的實體」內（coinOcc）就改放到「朝已解鎖土地方向」最近的可見點；
// 都找不到就藏起來（格仍可點買）；太近（< COIN_CLUT px）的重疊標記丟掉搬移者；每個 8 方位（以起始中心）只要有可買格就至少留 1 顆。結果以 _coinVer 版本快取（買地 / 山精靈變動才重算）。
const COIN_DY = -10, COIN_CLUT = 18, COIN_STEPS = [0.5, 1, 1.5, 2, 2.5, 3];
const WF_PROF = [148, 163, 142, 170, 135, 200, 116, 208, 88, 215, 83, 239, 62, 248, 53, 261, 51, 264, 46, 271, 45, 271, 44, 271, 43, 274, 43, 275, 41, 279, 37, 281, 21, 288, 15, 313, 4, 316, 1, 318, 0, 319, 11, 307, 28, 290, 45, 274, 61, 257, 78, 241, 95, 224]; // wf_cliff.webp（320x216）每 8 列的 [最左, 最右] 不透明欄（alpha > 24；量自貼圖）：崖壁 + 森林山體 + 潭 + 底座 整片（保守，不內縮）
const WF_UPCOL = { hw: 48, up: 290 + 8 + 12 }; // 崖頂上游河道（getFallUpstream）：水口 (貼圖 160, 99) 往正上方 UP_LEN 290px，半寬含蛇行 ±26 + 河寬；水口 = 崖壁精靈 y - (203 - 99) * 2.5
let _coinCliffs = null, _coinCache = new Map(), _coinCacheVer = -1, _coinForce = null;
function coinPos(gx, gy) { return [(gx - gy) * 32, (gx + gy) * 16 + COIN_DY]; }
function coinCliffList() { // 瀑布崖壁精靈（有來源山者；valley.hide 不畫的除外）：[fx, fy, flip]（相對座標）；mapData / 山精靈重新分配時重建
    if (_coinCliffs) return _coinCliffs; const out = [], G = gridSize; _coinCliffs = out;
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
        if (mapData[y][x].status !== -4) continue; const ne = y > 0 && mapData[y - 1][x].status === -2, nw = x > 0 && mapData[y][x - 1].status === -2; if (!ne && !nw) continue;
        if (valley && valley.hide && valley.hide.size && valley.hide.has(y * G + x)) continue;
        out.push([(x - y) * 32 + (ne ? 1 : -1) * VAL_WF.foot * 32, (x + y) * 16 + 16 - VAL_WF.foot * 16, !ne, x, y]); // v1.0.88：第 4、5 項 = 瀑布格 x, y（崖腳碎岩用）
    }
    return out;
}
function coinOcc(X, Y) { // 點（相對螢幕座標）蓋住它的大精靈數：山精靈山體（mtCovers）+ 瀑布崖壁輪廓 / 上游河柱；0 = 畫在可見地面。起始地面覆蓋層內的格（畫在山之上）永遠 0
    const G = gridSize, gx = Math.round((X / 32 + (Y - 16) / 16) / 2), gy = Math.round(((Y - 16) / 16 - X / 32) / 2);
    if (gx >= 0 && gy >= 0 && gx < G && gy < G && inStartOverlay(gx, gy)) return 0;
    let n = mtOccCount(X, Y); // v1.0.88：山體部分抽成 mtOccCount（崖腳碎岩也用，不含崖壁輪廓）
    const cl = coinCliffList();
    for (let i = 0; i < cl.length; i++) {
        const c = cl[i], dx = X - c[0], dy = Y - c[1]; if (dx < -420 || dx > 420 || dy < -560 || dy > 40) continue; // 精靈外框（400 / 507 / 33）
        const u = c[2] ? 160 - dx / 2.5 : 160 + dx / 2.5, w = dy / 2.5 + 203;
        if (w >= 0 && w < 216 && u >= 0 && u < 320) { const j = Math.floor(w / 8) * 2; if (WF_PROF[j] >= 0 && u >= WF_PROF[j] && u <= WF_PROF[j + 1] + 1) { n++; continue; } }
        if (Math.abs(dx) <= WF_UPCOL.hw && dy <= -(203 - 99) * 2.5 && dy >= -(203 - 99) * 2.5 - WF_UPCOL.up) n++;
    }
    return n;
}
function mtOccCount(X, Y) { // 點（相對螢幕座標）落在幾個山精靈的山體內（mtCovers）
    const G = gridSize; let n = 0; const a0 = Math.round(X / 32), b0 = Math.floor(Y / 16);
    // 山精靈最大延伸：左右 <= 310px + 抖動 5 + 位移 160 → |a| <= 16 格；往上 547 / 往下 233px + 位移 160 → b 在 [b0-27, b0+46]（常數 MT_WIN_*，與 uncoverTile / protectLoadedSprites 共用）
    for (let b = b0 - MT_WIN_B0; b <= b0 + MT_WIN_B1; b++) for (let a = a0 - MT_WIN_A + (((a0 - MT_WIN_A + b) & 1) ? 1 : 0); a <= a0 + MT_WIN_A; a += 2) {
        const mx = (a + b) / 2, my = (b - a) / 2; if (mx < 0 || my < 0 || mx >= G || my >= G) continue;
        const k = my * G + mx, v = mtVar[k]; if (v < 0 || mapData[my][mx].status !== -2) continue;
        if (mtCovers(mx, my, v, X, Y)) n++;
    }
    return n;
}
function coinOccluded(X, Y) { return coinOcc(X, Y) > 0; }
function coinEligible(x, y) { if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return false; const t = mapData[y][x]; return !t.unlocked && t.isAdj; }
function coinCands(x, y) { // 候選點（由近到遠）：朝每個已解鎖的 4 鄰格方向 0.5..3 格（>= 1 格者必須仍在已解鎖土地上）；方向依鄰格離起始中心近者優先
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], c = centerGrid, ds = [], out = [];
    for (const d of dirs) { const nx = x + d[0], ny = y + d[1]; if (nx >= 0 && ny >= 0 && nx < gridSize && ny < gridSize && mapData[ny][nx].unlocked) ds.push([d, (nx - c) * (nx - c) + (ny - c) * (ny - c)]); }
    ds.sort((p, q) => p[1] - q[1]);
    for (const s of COIN_STEPS) for (const e of ds) { const gx = x + e[0][0] * s, gy = y + e[0][1] * s; if (s >= 1) { const tx = Math.round(gx), ty = Math.round(gy); if (tx < 0 || ty < 0 || tx >= gridSize || ty >= gridSize || !mapData[ty][tx].unlocked) continue; } out.push(coinPos(gx, gy)); }
    return out;
}
function coinBase(x, y) { // 單格結果（不含去擠 / 方位保底）：{ X, Y, rel, hide, key, p0 }
    const key = y * gridSize + x; let e = _coinCache.get(key); if (e) return e;
    const p0 = coinPos(x, y); e = { X: p0[0], Y: p0[1], rel: false, hide: false, key: key, p0: p0 }; _coinCache.set(key, e);
    if (coinOcc(p0[0], p0[1]) === 0) return e;
    e.hide = true; const cs = coinCands(x, y);
    for (let i = 0; i < cs.length; i++) if (coinOcc(cs[i][0], cs[i][1]) === 0) { e.X = cs[i][0]; e.Y = cs[i][1]; e.rel = true; e.hide = false; break; }
    return e;
}
function coinFinal(x, y) { // 去擠：搬移者離別的標記 < COIN_CLUT px 就丟掉（保留沒搬移者 / key 較小者）
    const b = coinBase(x, y); if (!b.rel || b.fin) return b; b.fin = true;
    for (let dy = -7; dy <= 7 && !b.hide; dy++) for (let dx = -7; dx <= 7; dx++) {
        const tx = x + dx, ty = y + dy; if ((dx === 0 && dy === 0) || !coinEligible(tx, ty)) continue;
        const o = coinBase(tx, ty); if (o.hide) continue;
        if (o.rel) { if (o.key > b.key || coinFinal(tx, ty).hide) continue; }
        if (Math.hypot(o.X - b.X, o.Y - b.Y) < COIN_CLUT) { b.hide = true; break; }
    }
    return b;
}
function coinOctant(x, y) { return Math.min(7, Math.floor((Math.atan2(y - centerGrid, x - centerGrid) + Math.PI) / (Math.PI / 4))); }
function coinForceMap() { // 方位保底：8 個方位（起始中心）各自有可買格卻 0 顆可見標記 → 強制留 1 顆：離起始最近的格，取遮擋最少的候選點（都一樣多就原位）
    if (_coinForce) return _coinForce; const f = _coinForce = new Map(), G = gridSize, buckets = [[], [], [], [], [], [], [], []];
    for (let i = 0; i < _coinFront.length; i++) { const k = _coinFront[i], x = k % G, y = (k - x) / G; if (coinEligible(x, y)) buckets[coinOctant(x, y)].push([k, x, y, (x - centerGrid) * (x - centerGrid) + (y - centerGrid) * (y - centerGrid)]); }
    for (const bk of buckets) {
        if (!bk.length) continue; bk.sort((p, q) => p[3] - q[3] || p[0] - q[0]); let ok = false;
        for (let i = 0; i < bk.length; i++) if (!coinFinal(bk[i][1], bk[i][2]).hide) { ok = true; break; }
        if (ok) continue;
        const t = bk[0], x = t[1], y = t[2], p0 = coinPos(x, y), cs = [p0].concat(coinCands(x, y)); let bp = p0, bn = 1e9;
        for (let i = 0; i < cs.length; i++) { const n = coinOcc(cs[i][0], cs[i][1]); if (n < bn) { bn = n; bp = cs[i]; } }
        f.set(t[0], { X: bp[0], Y: bp[1], rel: bp !== p0, hide: false, key: t[0], forced: true });
    }
    return f;
}
function coinOf(x, y) { // 可買格 (x, y) 的 💰：{ X, Y（相對 offsetX / offsetY）, rel（搬離格上）, hide }
    if (_coinCacheVer !== _coinVer) { _coinCache.clear(); _coinCacheVer = _coinVer; _coinForce = null; }
    const fm = coinForceMap().get(y * gridSize + x); if (fm) return fm;
    return coinFinal(x, y);
}
function coinHit(wx, wy, r) { // 世界座標 (wx, wy) 在 r px 內的、已搬離格上的 💰 所屬格（點到搬移後的標記要買「它的格」）→ [gx, gy] 或 null
    let best = null, bd = r * r;
    for (let i = 0; i < activeSigns.length; i++) { const s = activeSigns[i]; if (!s.visible || s._ck === undefined || s._ck < 0) continue; const d = (s.x - wx) * (s.x - wx) + (s.y - wy) * (s.y - wy); if (d <= bd) { bd = d; best = s._ck; } }
    return best === null ? null : [best % gridSize, Math.floor(best / gridSize)];
}
// ---- v1.0.82：河谷（owner：河像貼在山上懸空 →「山要讓路給河」）----
// 沿「每一條」河（瀑布出水段、延伸河、匯流支流）的「最終繪製中心線」（buildRiverNet(true)：平滑 + 蜿蜒 + 保護地夾制之後）每 0.5 格取一點，把「離中心線 < 可見半寬 + RV_M0 + RV_M1 * 低頻雜訊 (+ 逐格抖動)」的山格改成低地
// （status 0 = 谷底草地；河岸由既有岸帶處理）。雜訊是低頻 vnoise（沿河連續變化）+ 逐格小抖動、各點圓盤取聯集 → 谷緣不規則、隨河彎走。只把「山 -> 低地」，不新增山 / 河；已解鎖格不動。
// 河幾何不依賴山格（buildRiverNet 只看瀑布來源山格，這裡保留；出水段 frontPieces 才依賴山精靈，geomOnly 不建）→ 先挖谷、後畫河沒有循環。
// 山精靈是「小島」（山體 + 一圈草環，寬約 6 格）：谷緣以山「格」計為半寬 + 1.3..2.1 格；精靈山體（MT_PROF 剪影內縮）則由 clearRiverSprites 退到離水緣 RV_BAND_M 格以外。
// 瀑布 / 崖壁 / 潭：離瀑布 d <= RV_FALL_D0 格的河格不挖，到 RV_FALL_D1 才全寬（smoothstep 漸開）；瀑布來源山格與其 3x3 一律保留（崖壁背後要有山、revealFall 不變）。
const RV_M0 = 1.45, RV_M1 = 0.5, RV_MJ = 0.25, RV_FALL_D0 = 1.5, RV_FALL_D1 = 4, RV_BAND_M = 0.5, RV_BARE_R = 7, RV_BAND_D = 2; // 谷緣 = 可見半寬 + (RV_M0 + RV_M1 * 低頻雜訊 + RV_MJ * 逐格抖動) 格 = 1.33..2.1 格；RV_BAND_M：山精靈山體（剪影內縮）離可見水緣的最小格距；RV_BAND_D：離瀑布 < 這麼多格的河格（潭 + 第一格出水）不算河帶
let _rvGeom = null; // buildRiverNet(true) 的幾何快取（見 buildRiverNet）
let _rvRF = null; // riverFallRamp 結果（carveRiverValley 算、clearRiverSprites 沿用）
let _rvS = null; // 河谷取樣（最終繪製中心線，每 0.5 格一點）：{ x, y, hw（可見半寬，格）, ramp（0..1 離瀑布越近越小）, eo（延伸河編號或 -1）}（陣列）；generateNewMap 開頭清掉
function riverFallRamp(G) { // → { ramp: Map 河格 -> 0..1（離瀑布越近越小；> RV_FALL_D1 或無瀑布 = 1）, keep: Set 瀑布來源山格 3x3, src: Set 瀑布來源山格 }
    const dist = new Map(), keep = new Set(), src = new Set(), q = [];
    for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) {
        if (mapData[y][x].status !== -4) continue;
        const ne = mapData[y - 1][x].status === -2, nw = mapData[y][x - 1].status === -2; if (!ne && !nw) continue;
        const mx = ne ? x : x - 1, my = ne ? y - 1 : y; src.add(my * G + mx);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) keep.add((my + dy) * G + mx + dx);
        dist.set(y * G + x, 0); q.push(y * G + x);
    }
    for (let h = 0; h < q.length; h++) {
        const k = q[h], d = dist.get(k); if (d >= RV_FALL_D1) continue;
        const x = k % G, y = (k / G) | 0;
        for (let i = 0; i < 4; i++) { const nx = x + NB4[i][0], ny = y + NB4[i][1], t = ny * G + nx; if (dist.has(t)) continue; const s = mapData[ny][nx].status; if (s === -3 || s === -4) { dist.set(t, d + 1); q.push(t); } }
    }
    const ramp = new Map(); dist.forEach((d, k) => { const t = Math.max(0, Math.min(1, (d - RV_FALL_D0) / (RV_FALL_D1 - RV_FALL_D0))); ramp.set(k, t * t * (3 - 2 * t)); }); // smoothstep（本區塊自成一體：只切地形段的測試沒有 sm01）
    return { ramp, keep, src, dist };
}
function chainExtOwners(rp, extOf, G) { // v1.0.92：鏈 rp 的整數路徑格（排除 0.5 延伸臂點）→ { k, px, py, e（延伸河編號或 -1）}；整條鏈沒有延伸格 → null（取樣一律原生，免逐點搜尋）
    if (!rp.pts || !extOf.size) return null; const o = { k: [], px: [], py: [], e: [] }; let any = false;
    for (const q of rp.pts) { if ((q[0] | 0) !== q[0] || (q[1] | 0) !== q[1]) continue; const e = extOf.get(q[1] * G + q[0]); o.k.push(q[1] * G + q[0]); o.px.push(q[0]); o.py.push(q[1]); o.e.push(e === undefined ? -1 : e); if (e !== undefined) any = true; }
    return any ? o : null;
}
function riverValleySamples(rf) { // 取「最終繪製中心線」（buildRiverNet 幾何：平滑 + 蜿蜒 + 保護地夾制後）與逐點可見半寬；幾何不依賴山格（只有出水段 frontPieces 依賴，geomOnly 跳過）→ 先挖谷後畫河沒有循環
    const G = gridSize, S = { x: [], y: [], hw: [], ramp: [], eo: [] };
    if (typeof buildRiverNet !== 'function') { // 只切地形段的舊測試（沒有河網程式）：退而以河格中心 + 固定半寬估計（遊戲本身一定有 buildRiverNet）
        for (let y = 2; y < G - 2; y++) for (let x = 2; x < G - 2; x++) { const st = mapData[y][x].status; if (st !== -3 && st !== -4) continue; let ramp = 1; const r = rf.ramp.get(y * G + x); if (r !== undefined) ramp = r; S.x.push(x); S.y.push(y); S.hw.push(1.0); S.ramp.push(ramp); S.eo.push(-1); }
        return S;
    }
    const rps = buildRiverNet(true), K = RIV_HQ * RIV_VIS;
    const extOf = new Map(); for (let e = 0; e < riverExt.length; e++) for (const t of riverExt[e].tiles) extOf.set(t[1] * G + t[0], e);
    for (const rp of rps) {
        const n = rp.x.length, own = chainExtOwners(rp, extOf, G);
        for (let i = 0; i < n; i += 3) { // RIV_DS = 1/6 格 → 每 0.5 格一點
            if (!(rp.a[i] > 0.3)) continue; // 匯流支流端淡出段：已在幹流河帶內
            const gx = rp.x[i], gy = rp.y[i], cx = Math.round(gx), cy = Math.round(gy); let ramp = 1, eo = -1;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const k = (cy + dy) * G + cx + dx, r = rf.ramp.get(k); if (r !== undefined && r < ramp) ramp = r; }
            if (own && own.k.length) { // v1.0.92：延伸歸屬 = 這條鏈上「離取樣點最近的原始路徑格」是否為延伸格（舊版用取樣點四捨五入的格查表：蜿蜒偏離延伸格就被當原生河 → 丟棄延伸時留下挖出的草地）
                let bd = 1e18, bi = -1; for (let j = 0; j < own.k.length; j++) { const dx = own.px[j] - gx, dy = own.py[j] - gy, d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = j; } }
                if (bi >= 0) eo = own.e[bi];
            }
            S.x.push(gx); S.y.push(gy); S.hw.push(K * rp.w[i]); S.ramp.push(ramp); S.eo.push(eo);
        }
    }
    return S;
}
function carveRiverValley(sN) { // 在 carveValley 之後、最終 assignMountainSprites 之前；回傳挖掉的山格數
    const G = gridSize, rf = _rvRF = riverFallRamp(G); let n = 0;
    for (let e = 0; e < riverExt.length; e++) riverExt[e].carved = []; // 載入存檔若整條延伸河被還原，延伸專屬挖掉的山格也要還原 → 記在 e.carved
    const S = _rvS = riverValleySamples(rf);
    for (let pass = 0; pass < 2; pass++) { // 第 0 輪：原生河；第 1 輪：延伸河（只有這一輪新挖的格才記入 e.carved）
        for (let i = 0; i < S.x.length; i += 2) { // 每 1 格一點（取樣 0.5 格一點；弦高誤差 <= 0.06 格 < 谷緣最小餘裕與 (ii) 門檻的差）
            const eo = S.eo[i]; if ((eo >= 0 ? 1 : 0) !== pass) continue; const ramp = S.ramp[i]; if (ramp <= 0) continue;
            const gx = S.x[i], gy = S.y[i], T = (S.hw[i] + RV_M0 + RV_M1 * vnoise(gx / 5.5, gy / 5.5, sN + 1601)) * ramp, ri = Math.ceil(T + RV_MJ), x0 = Math.round(gx), y0 = Math.round(gy);
            for (let ny = y0 - ri; ny <= y0 + ri; ny++) { if (ny < 1 || ny >= G - 1) continue; const row = mapData[ny];
                for (let nx = x0 - ri; nx <= x0 + ri; nx++) {
                    if (nx < 1 || nx >= G - 1) continue; const t = row[nx]; if (t.status !== -2 || t.unlocked) continue;
                    const dx = nx - gx, dy = ny - gy, d2 = dx * dx + dy * dy, lim = T + RV_MJ * (hash2(nx, ny, sN + 1602) - 0.5); if (lim <= 0 || d2 > lim * lim) continue;
                    const ki = ny * G + nx; if (rf.src.has(ki) || (ramp < 1 && rf.keep.has(ki))) continue; // 來源山格永遠保留；其 3x3 只在「這條河離瀑布不遠」時保留
                    t.status = 0; n++; if (eo >= 0) riverExt[eo].carved.push([nx, ny]);
                }
            }
        }
    }
    return n;
}
// 山精靈「剪影」是否蓋到河帶（河帶 = satCount 的格中心集合）：先用整張貼圖外框粗篩，再逐個 8 列帶（MT_PROF）判定。座標與 mtRectRel 同（含抖動）。
const MT_ERODE = 0.13, MT_BODY_H = 0.82; // 見 mtHitsBand（MT_BODY_H：貼圖最下 14% 是底座草環前緣，不算山體）
const MT_PROF = [[40,144,27,174,25,176,22,185,21,187,15,194,2,201,0,201,8,193,21,179,53,147],[49,126,40,141,38,143,35,147,23,161,17,182,2,183,0,175,4,166,19,144,37,98],[57,137,53,162,52,173,50,175,48,178,25,186,19,201,3,210,0,211,0,210,11,194,25,188,32,156,69,148,108,122],[76,109,54,111,37,132,35,147,33,149,32,150,30,152,29,155,18,161,10,168,2,174,0,174,3,165,18,159,22,138,43,125],[71,90,45,95,43,108,40,115,39,129,38,132,33,134,32,135,19,150,10,164,0,165,0,162,4,156,18,146,25,138,56,112],[93,107,83,115,64,145,53,185,47,195,32,202,24,216,7,220,0,219,1,202,17,196,22,176,27,119],[94,108,84,120,80,124,74,129,67,151,54,158,51,161,47,172,43,176,32,186,19,199,7,210,1,211,0,209,6,200,18,194,27,187,28,171,55,125,80,115],[115,126,109,130,103,135,100,144,96,147,91,150,86,174,68,180,63,184,59,189,40,198,38,211,27,217,26,225,19,227,6,237,0,247,0,247,5,245,20,236,21,228,31,222,61,207,61,164,73,157,109,140],[113,123,108,127,100,130,97,139,95,143,91,146,70,149,65,164,61,168,58,184,53,189,46,196,36,206,24,211,18,220,12,225,1,235,0,238,0,235,7,222,19,222,21,213,27,199,55,189,62,147,74,135]]; // 山精靈剪影（alpha > 24）：每 8 貼圖列一段的 [最左, 最右] 實心欄（量自 img/sprites/mt_*.webp，與 MT_KEYS 同序）→ 河帶判定用真剪影而非整張矩形（節點測試與遊戲一致、不依賴貼圖載入）
function mtHitsBand(z, mx, my, v, sdx, sdy) { // sdx / sdy：額外位移（螢幕像素，試推離河岸用）；不給 = 目前位置（含已記錄的位移）
    const sc = 0.5 * MT_BIG, scy = 0.5 * MT_VS * MT_BIG, A = MT_ANCHOR[v], T = MT_TEX[v], px = (mx - my) * 32 + mtJx(mx, my) + (sdx || 0), py = (mx + my) * 16 + 16 + mtJy(mx, my) + (sdy || 0);
    if (satCount(z, px - A[0] * sc, px + (T[0] - A[0]) * sc, py - A[1] * scy, py + (T[1] - A[1]) * scy) === 0) return false;
    // 每側最多內縮 20% 帶寬；最窄也有 ±28 貼圖像素 = ±70px（>= 格中心水平間距 64px：山尖 sliver 不會漏在格中心之間）
    const ix = sdx === undefined ? 0 : 32, iy = sdx === undefined ? 0 : 16; // 試推位移時外框外擴半格（精靈不再對齊格點：格中心取樣的離散誤差上限 ~0.7 格）
    const P = MT_PROF[v], e = MT_ERODE * T[0]; // 剪影兩側各內縮 MT_ERODE 倍寬：山精靈是一座「小島」（山體 + 一圈草地底座），底座草環是地面，河從草環上蓋過去不算「畫在山上」
    for (let j = 0; j < P.length; j += 2) { if (P[j] < 0 || 4 * j >= MT_BODY_H * T[1]) continue; const wd = P[j + 1] + 1 - P[j], ee = Math.min(e, 0.2 * wd), c = 0.5 * (P[j] + P[j + 1] + 1), hh = Math.max(0.5 * wd - ee, 28); const lo = c - hh, hi = c + hh, y0 = py + (4 * j - A[1]) * scy; if (satCount(z, px + (lo - A[0]) * sc - ix, px + (hi - A[0]) * sc + ix, y0 - iy, y0 + 8 * scy + iy) > 0) return true; }
    return false;
}
const MT_DOWN = [[], [], [], [0, 1, 2], [0, 1, 2], [3, 4, 0, 1, 2], [3, 4, 0, 1, 2], [5, 6, 3, 4, 0, 1, 2], [5, 6, 3, 4, 0, 1, 2]]; // 山精靈縮小鏈（由大到小依序找第一個不蓋到河帶的）：大雪峰 -> 中峰 -> 小峰 -> 岩丘（-> 只剩岩石地面）→ 河岸第一排是小峰 / 岩丘，大山退到後面
function mtCovers(mx, my, v, X, Y, er) { // 點（相對螢幕座標）是否落在山精靈 v（格 mx, my，含位移）的「山體」內（MT_PROF 剪影內縮，同 mtHitsBand；草環不算：它蓋住的岩石地面改成草地也看不出來）
    const sc = 0.5 * MT_BIG, scy = 0.5 * MT_VS * MT_BIG, A = MT_ANCHOR[v], T = MT_TEX[v], u = (X - ((mx - my) * 32 + mtJx(mx, my))) / sc + A[0], w = (Y - ((mx + my) * 16 + 16 + mtJy(mx, my))) / scy + A[1];
    if (u < 0 || w < 0 || u >= T[0] || w >= MT_BODY_H * T[1]) return false; const j = Math.floor(w / 8) * 2, P = MT_PROF[v]; if (P[j] < 0) return false;
    const ee = Math.min((er || MT_ERODE) * T[0], 0.2 * (P[j + 1] + 1 - P[j]) * (er ? 2 : 1)); return u >= P[j] + ee && u <= P[j + 1] + 1 - ee;
}
const RV_SHIFT_MAG = [40, 80, 120, 160], RV_SHIFT_ANG = [0, 0.7, -0.7]; // 試推距離（螢幕像素；<= 1.5 格）與相對「離河方向」的偏角（弧度）；<= 2.5 格
function shiftTry(z, seen, G, x, y, v) { // 山精靈 v 在 (x,y) 蓋到河帶：往「離河帶最近處的反方向」推 40..160px（<= 2.5 格），找到第一個不蓋的位移就記下（回傳 true）
    let sx = 0, sy = 0, cnt = 0;
    for (let r = 1; r <= 8 && !cnt; r++) for (let dy = -r; dy <= r; dy++) { // 只走第 r 圈的格
        const ny = y + dy; if (ny < 0 || ny >= G) continue; const st = (dy === -r || dy === r) ? 1 : 2 * r;
        for (let dx = -r; dx <= r; dx += st) { const nx = x + dx; if (nx < 0 || nx >= G || !seen[ny * G + nx]) continue; sx -= dx; sy -= dy; cnt++; }
    }
    if (!cnt) return false; // 河帶不在 8 格內（外框才碰到）：不推，走縮小
    let vx = (sx - sy) * 32, vy = (sx + sy) * 16, l = Math.hypot(vx, vy); if (l < 1e-6) return false; vx /= l; vy /= l;
    for (let m = 0; m < RV_SHIFT_MAG.length; m++) for (let a = 0; a < RV_SHIFT_ANG.length; a++) {
        const c = Math.cos(RV_SHIFT_ANG[a]), sn = Math.sin(RV_SHIFT_ANG[a]), dx = Math.round(RV_SHIFT_MAG[m] * (vx * c - vy * sn)), dy = Math.round(RV_SHIFT_MAG[m] * (vx * sn + vy * c));
        if (!mtHitsBand(z, x, y, v, dx, dy)) { _mtShift.set(y * G + x, [dx, dy]); return true; }
    }
    return false;
}
function clearRiverSprites(fix) { // 河帶（最終中心線每點半徑 可見半寬 + RV_BAND_M）上不得有任何山精靈山體（MT_PROF 剪影內縮）：大的換成較小的（依序往下找第一個不蓋到河帶的），都不行就只留岩石地面
    const G = gridSize, rf = _rvRF || (_rvRF = riverFallRamp(G)), band = [], seen = new Uint8Array(G * G), S = _rvS || (_rvS = riverValleySamples(rf));
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (let i = 0; i < S.x.length; i++) { // 河帶 = 最終繪製中心線每個取樣點、半徑（可見半寬 + RV_BAND_M）內的格中心（離瀑布潭 RV_BAND_D 格內的取樣不算：崖壁 / 潭由 revealFall 與出水段處理）
        const gx = S.x[i], gy = S.y[i]; if (S.ramp[i] < 1) { const ddv = rf.dist.get(Math.round(gy) * G + Math.round(gx)); if (ddv !== undefined && ddv < RV_BAND_D) continue; }
        const R = S.hw[i] + RV_BAND_M, ri = Math.ceil(R), R2 = R * R, x0 = Math.round(gx), y0 = Math.round(gy);
        for (let ny = y0 - ri; ny <= y0 + ri; ny++) for (let nx = x0 - ri; nx <= x0 + ri; nx++) {
            const dx = nx - gx, dy = ny - gy; if (dx * dx + dy * dy > R2 || nx < 0 || ny < 0 || nx >= G || ny >= G || seen[ny * G + nx]) continue;
            seen[ny * G + nx] = 1; band.push(nx, ny); const a = nx - ny, b = nx + ny; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b;
        }
    }
    if (!band.length) return 0;
    const w = a1 - a0 + 1, h = b1 - b0 + 1, W1 = w + 1, sat = new Int32Array(W1 * (h + 1));
    for (let i = 0; i < band.length; i += 2) { const a = band[i] - band[i + 1] - a0, b = band[i] + band[i + 1] - b0; sat[(b + 1) * W1 + a + 1] = 1; }
    for (let j = 0; j < h; j++) { let run = 0; for (let i = 0; i < w; i++) { run += sat[(j + 1) * W1 + i + 1]; sat[(j + 1) * W1 + i + 1] = sat[j * W1 + i + 1] + run; } }
    const z = { a0, a1, b0, b1, w, h, sat }; let n = 0;
    const margin = 14, mby = 40; // 精靈外框相對格的最大水平 / 垂直格距（粗略預篩：整張外框內沒有帶格就不必逐一判）
    for (let y = 0; y < G; y++) { const row = mapData[y], yb = y * G; for (let x = 0; x < G; x++) {
        const k = yb + x; let v = mtVar[k]; if (v < 0 || row[x].status !== -2) continue; // v1.0.82：先看型別陣列（比逐格讀物件快） // 瀑布來源山格周圍補的中峰（v1.0.60）若蓋到河帶也要縮小：崖壁精靈本身就是背牆
        const a = x - y; if (a < a0 - margin || a > a1 + margin) continue; const b = x + y; if (b < b0 - 22 || b > b1 + mby) continue;
        if (!mtHitsBand(z, x, y, v)) continue;
        if (shiftTry(z, seen, G, x, y, v)) { n++; continue; } // 先試「同樣大小、往離河方向推開一點」：山就能緊貼河谷邊緣
        let nv = -1; const ch = MT_DOWN[v];
        for (let q = 0; q < ch.length; q++) { const c = ch[q]; if (!mtHitsBand(z, x, y, c)) { nv = c; break; } }
        mtVar[k] = nv; n++;
    } }
    // 沒有精靈可放的山格 → 若周圍（7x7 內）已沒有任何帶精靈的山格，就只剩一塊四方形岩石地面（像貼上去的灰色方塊）→ 改成谷底草地（只動河附近 RV_BARE_R 格內、非來源保留格、非已解鎖）
    const near = new Uint8Array(G * G);
    for (let i = 0; i < S.x.length; i += 4) {
        const R = S.hw[i] + RV_BARE_R + 0.5, ri = Math.ceil(R), R2 = R * R, x0 = Math.round(S.x[i]), y0 = Math.round(S.y[i]);
        for (let ny = Math.max(2, y0 - ri); ny <= Math.min(G - 3, y0 + ri); ny++) for (let nx = Math.max(2, x0 - ri); nx <= Math.min(G - 3, x0 + ri); nx++) { const dx = nx - S.x[i], dy = ny - S.y[i]; if (dx * dx + dy * dy <= R2) near[ny * G + nx] = 1; }
    }
    _rvNear = near; const bare = findBareRock(rf).filter(k => mtVar[k] < 0); // 這一輪只處理沒精靈的格（被推開的小丘留給 fixBareRock）
    let ridge = 0; for (let y = centerGrid - START_HALF - 14; y <= centerGrid + START_HALF + 14; y++) for (let x = centerGrid - START_HALF - 14; x <= centerGrid + START_HALF + 14; x++) if (x + y < 2 * centerGrid && mapData[y][x].status === -2) ridge++;
    for (let i = 0; i < bare.length; i++) { // 先試在這格放一座岩丘（山格仍是山格：不蓋河帶才放，必要時推開）；放不下才改谷底草地（起始區周圍 16 格不改：起始山脊）
        const k = bare[i], x = k % G, y = (k / G) | 0, v = Math.floor(hash2(x, y, terrainSN + 1603) * 3);
        if (!mtHitsBand(z, x, y, v)) { mtVar[k] = v; if (tileCovered(x, y)) continue; mtVar[k] = -1; } // 岩丘放上去仍蓋不住自己這格（露出灰色岩石）→ 撤回，改谷底草地
        else if (shiftTry(z, seen, G, x, y, v)) { mtVar[k] = v; if (tileCovered(x, y)) continue; mtVar[k] = -1; _mtShift.delete(k); }
        if (Math.abs(x - centerGrid) <= START_HALF + 14 && Math.abs(y - centerGrid) <= START_HALF + 14 && x + y < 2 * centerGrid) { if (ridge <= 34) continue; ridge--; } // 起始區北側山脊（small_start 測試要求窗內 >= 25 山格）：只在餘量 > 34 時才改
        if (fix) { mapData[y][x].status = 0; _terrChg++; } // 只在 generateNewMap 內改地形
    }
    return n;
}
const BARE_ER = 0.26;
const BARE_PTS = [[0, 0], [-28, 0], [28, 0], [0, -14], [0, 14]];
let _mtSnap = null; // generateNewMap 結束時的山精靈（mtVar / _mtShift）與山格遮罩：載入後的重新分配沿用（仍是山格者），所以新遊戲與讀檔得到同一組精靈
let _terrChg = 0; // 本輪 assignMountainSprites(fix) 改成草地的山格數（generateNewMap 迭代到 0）
let _rvNear = null; // 河附近（RV_BARE_R 格內）遮罩（clearRiverSprites 建；fixBareRock 沿用）
function tileCovered(x, y) { // 這格的岩石地面是否被（含位移後的）山精靈剪影蓋住：格心與菱形四個角附近 5 點都要被蓋住（只蓋到格心 = 露出一角灰色岩石）
    const G = gridSize, X0 = (x - y) * 32, Y0 = (x + y) * 16 + 16;
    for (let p = 0; p < 5; p++) {
        const X = X0 + BARE_PTS[p][0], Y = Y0 + BARE_PTS[p][1]; let cov = false;
        for (let dy = -6; dy <= 6 && !cov; dy++) { const ny = y + dy; if (ny < 0 || ny >= G) continue; for (let dx = -6; dx <= 6; dx++) { const nx = x + dx; if (nx < 0 || nx >= G) continue; const v = mtVar[ny * G + nx]; if (v >= 0 && mtCovers(nx, ny, v, X, Y, BARE_ER)) { cov = true; break; } } }
        if (!cov) return false;
    }
    return true;
}
function findBareRock(rf) { // 河附近、沒有任何山精靈剪影蓋住的山格（= 裸露的灰色岩石方塊）
    const G = gridSize, near = _rvNear, bare = [];
    for (let y = 3; y < G - 3; y++) for (let x = 3; x < G - 3; x++) {
        const k = y * G + x; if (!near[k]) continue; const t = mapData[y][x]; if (t.status !== -2 || t.unlocked || rf.keep.has(k)) continue; const v = mtVar[k]; if (v >= 0 && !(v <= 2 && _mtShift.has(k))) continue; // 沒有精靈的格；或小岩丘被推離河岸（_mtShift）後離開了自己這格（原地露出灰色岩石）
        if (!tileCovered(x, y)) bare.push(k);
    }
    return bare;
}
// v1.0.82：最後一道（revealFall / applyValleyZone 之後）：這兩步會再拿掉一些山精靈（瀑布前方、山谷道），留下沒有精靈蓋住的灰色岩石方塊（owner：像 bug）→ 改成谷底草地。
// 起始區北側山脊：small_start_test 的真正需求是窗內（起始區 ±(START_HALF+14)、x+y < 2*center）>= 25 山格且最近北側山離起始邊緣 <= 4 格 → 只留 2 格餘量（ridge > 27 才改），且起始邊緣 6 格內不動。
function fixBareRock() {
    if (!_rvNear || !_rvRF) return 0; let n = 0;
    for (let pass = 0; pass < 3; pass++) { const c = fixBarePass(); if (!c) break; n += c; } // 小岩丘被拿掉後，鄰近的格可能變成新的裸露格 → 最多再掃 2 輪
    return n;
}
function transplantHill(k, x, y) { // 小岩丘 (x,y) 被推離河岸後離開了自己的格（原地露出灰色岩石）→ 把「山格 + 精靈」搬到精靈實際位置底下的「沒有精靈的山格」B（存檔相容：絕不把草地變成山，已解鎖地不受影響）（螢幕位置不變、深度可能略高 → 之後對附近瀑布再跑一次 revealFall）；原格改草地
    const G = gridSize, v = mtVar[k], sh = _mtShift.get(k); if (!sh) return false;
    const inWin = (px, py) => Math.abs(px - centerGrid) <= START_HALF + 14 && Math.abs(py - centerGrid) <= START_HALF + 14 && px + py < 2 * centerGrid, aWin = inWin(x, y); // 起始區北側窗（small_start_test 數山格的範圍）：原格在窗內時，新格也要在窗內（窗內山格數不變）
    const Px = (x - y) * 32 + mtJx(x, y), Py = (x + y) * 16 + 16 + mtJy(x, y), a = Px / 32, b = (Py - 16) / 16, tx = (a + b) / 2, ty = (b - a) / 2, S = _rvS; let best = -1, bd = 1e9;
    for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) {
        const bx = Math.floor(tx) + dx, by = Math.floor(ty) + dy, kb = by * G + bx; if (bx < 3 || by < 3 || bx >= G - 3 || by >= G - 3 || bx + by > x + y + 10) continue;
        const t = mapData[by][bx]; if (t.status !== -2 || t.unlocked || mtVar[kb] >= 0 || _rvRF.keep.has(kb) || inStartOverlay(bx, by) || (aWin && !inWin(bx, by))) continue;
        const d = (bx - tx) * (bx - tx) + (by - ty) * (by - ty); if (d >= bd) continue;
        let ok = true; for (let i = 0; i < S.x.length && ok; i++) { const ex = bx - S.x[i], ey = by - S.y[i], R = S.hw[i] + 1.6; if (ex * ex + ey * ey < R * R) ok = false; } // 離河（水緣 + 1.6 格）夠遠：谷緣規則不變
        if (ok) { bd = d; best = kb; }
    }
    if (best < 0) return false; const bx = best % G, by = (best / G) | 0;
    mtVar[best] = v; _mtShift.delete(k); mapData[y][x].status = 0; mtVar[k] = -1;
    _mtShift.set(best, [Px - ((bx - by) * 32 + Math.round((hash2(bx, by, terrainSN + 808) - 0.5) * 10)), Py - ((bx + by) * 16 + 16 + Math.round((hash2(bx, by, terrainSN + 809) - 0.5) * 4))]);
    for (let fy = Math.max(1, by - FALL_REVEAL_RANGE); fy <= Math.min(G - 2, by + FALL_REVEAL_RANGE); fy++) for (let fx = Math.max(1, bx - FALL_REVEAL_RANGE); fx <= Math.min(G - 2, bx + FALL_REVEAL_RANGE); fx++) {
        if (mapData[fy][fx].status !== -4 || (mapData[fy - 1][fx].status !== -2 && mapData[fy][fx - 1].status !== -2)) continue;
        if (typeof revealFall === 'function') revealFall(fx, fy);
    }
    return true;
}
function fixBarePass() {
    const G = gridSize, bare = findBareRock(_rvRF); if (!bare.length) return 0;
    let ridge = 0; for (let y = centerGrid - START_HALF - 14; y <= centerGrid + START_HALF + 14; y++) for (let x = centerGrid - START_HALF - 14; x <= centerGrid + START_HALF + 14; x++) if (x + y < 2 * centerGrid && mapData[y][x].status === -2) ridge++;
    let n = 0;
    for (let i = 0; i < bare.length; i++) {
        const k = bare[i], x = k % G, y = (k / G) | 0;
        if (mtVar[k] >= 0) { if (transplantHill(k, x, y)) n++; continue; } // 被推離河岸的小岩丘：精靈留在原位、山格搬到精靈底下（原格改草地）；找不到合適的格就維持原狀（不拿掉整座小丘）
        const dd = Math.max(Math.abs(x - centerGrid), Math.abs(y - centerGrid)) - START_HALF;
        if (Math.abs(x - centerGrid) <= START_HALF + 14 && Math.abs(y - centerGrid) <= START_HALF + 14 && x + y < 2 * centerGrid) { if (dd <= 6 || ridge <= 27) continue; ridge--; }
        mapData[y][x].status = 0; mtVar[k] = -1; n++;
    }
    return n;
}
function generateNewMap() {
    if (mapSeed === null) mapSeed = (Math.random() * 4294967296) >>> 0;
    _mtSnap = null; _rvNear = null; riverNet = null; _prevRiverNet = null; _rvS = null; _rvGeom = null; _rvRF = null; // 河流網絡髒標記（地形重新生成）
    let sN = mapSeed | 0;
    mapData.length = 0;
    // Fill everything with ocean
    for (let y = 0; y < gridSize; y++) {
        let row = [];
        for (let x = 0; x < gridSize; x++) {
            row.push({ status: -7, unlocked: false, isAdj: false });
        }
        mapData.push(row);
    }

    // Carve out each island with organic coastline noise
    // deterministic sin/cos noise breaks up the diagonal straight edge
    islandDatabase.forEach(island => {
        let icx = centerGrid + island.cx;
        let icy = centerGrid + island.cy;
        let r = island.radius;
        let scanR = r + 10; // extra margin for noise overflow
        for (let ty = Math.max(0, Math.floor(icy - scanR)); ty <= Math.min(gridSize-1, Math.ceil(icy + scanR)); ty++) {
            for (let tx = Math.max(0, Math.floor(icx - scanR)); tx <= Math.min(gridSize-1, Math.ceil(icx + scanR)); tx++) {
                let dist = Math.sqrt(Math.pow(tx - icx, 2) + Math.pow(ty - icy, 2));
                // Organic edge: deterministic noise ±7 tiles using two-frequency sin/cos
                let n1 = Math.sin(tx * 0.35 + ty * 0.15) * 4;
                let noise = n1 + Math.sin(tx * 0.85 - ty * 0.6) * 3;
                let effectiveR = r + noise;
                if (dist > effectiveR) continue;
                let tileStatus = 0;
                // 沙灘：內緣只取低頻項（平滑），至少 2 格沙
                let inner = Math.min(r + n1 - 7, effectiveR - 2);
                if (dist > inner) tileStatus = -6;
                else if (dist < effectiveR - MT_COAST && !inIslandStart(tx, ty, START_MARGIN) && !(island.id === 0 && inStart(tx, ty, MAIN_CLEAR))) {
                    // 山脊雜訊 × 大尺度區域遮罩 → 連綿山脈
                    let n = fbm(tx / MT_SCALE, ty / MT_SCALE, sN + 101);
                    let ridge = 1 - Math.abs(2 * n - 1);
                    if (ridge > MT_RIDGE && fbm(tx / 70.0, ty / 70.0, sN + 202) > MT_REGION) tileStatus = -2;
                }
                let isStartCenter = island.id === 0 && inStart(tx, ty);
                if (isStartCenter) tileStatus = 0;
                mapData[ty][tx] = { status: tileStatus, unlocked: isStartCenter, isAdj: false };
            }
        }
    });

    stampStartRidge(sN); // v1.0.73：起始區北側（螢幕上方）強制山脊
    // 移除孤立山（四鄰無山）
    let lone = [];
    islandDatabase.forEach(island => {
        let icx = centerGrid + island.cx, icy = centerGrid + island.cy, r = island.radius;
        for (let ty = Math.max(1, icy - r - 10); ty < Math.min(gridSize-1, icy + r + 10); ty++) {
            for (let tx = Math.max(1, icx - r - 10); tx < Math.min(gridSize-1, icx + r + 10); tx++) {
                if (mapData[ty][tx].status === -2 && mapData[ty+1][tx].status !== -2 && mapData[ty-1][tx].status !== -2 && mapData[ty][tx+1].status !== -2 && mapData[ty][tx-1].status !== -2) lone.push(ty * gridSize + tx);
            }
        }
    });
    lone.forEach(k => { mapData[(k / gridSize) | 0][k % gridSize].status = 0; });

    carveRivers(sN, mapSeed);
    extendDeadRivers(sN); // v1.0.77
    markOceanBorders();
    fixOrphanWaterfalls();
    assignMountainSprites(true); // 原始分配（供山谷判定哪些山精靈會蓋到谷道）
    carveValley(sN);              // v1.0.79：起始區南尖端山谷道（只把山改草地；河 / 瀑布之後才動工 → 河網不變）
    carveRiverValley(sN);         // v1.0.82：河谷（沿每條河把山改成低地；河格不變 → 河網不變）
    assignMountainSprites(false, true); // 最終分配（含山谷安全網）+ 裸岩改草地：地形只在這裡改一次；之後任何重新分配（載入 / 覆寫後）不改地形，且沿用這一份精靈（見 _mtSnap）
    { const G = gridSize, m = new Uint8Array(G * G); for (let y = 0; y < G; y++) { const row = mapData[y]; for (let x = 0; x < G; x++) if (row[x].status === -2) m[y * G + x] = 1; } _mtSnap = { v: Int8Array.from(mtVar), sh: new Map(_mtShift), m }; }

    // Place expedition village tiles in open ocean at various distances/directions
    function placeVillage(targetX, targetY) {
        for (let r = 0; r <= 12; r++) {
            for (let dy = -r; dy <= r; dy++) {
                for (let dx = -r; dx <= r; dx++) {
                    if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                    let nx = targetX + dx, ny = targetY + dy;
                    if (nx >= 0 && nx < gridSize && ny >= 0 && ny < gridSize && mapData[ny][nx].status === -7) {
                        mapData[ny][nx].status = -5;
                        return;
                    }
                }
            }
        }
    }
    // 8 compass directions at ~310 tiles, plus 4 far villages at ~370 tiles (clear of all islands r=200)
    [
        [0, -310], [310, 0], [0, 310], [-310, 0],
        [220, -220], [220, 220], [-220, 220], [-220, -220],
        [370, -50], [-360, 60], [50, 370], [-60, -360],
    ].forEach(([dx, dy]) => placeVillage(centerGrid + dx, centerGrid + dy));

    updateAdjacency();
}

// Mark ocean tiles within 2 tiles of any island edge as -8 (rendered ocean border)
// These cover the isometric staircase effect at island edges
function markOceanBorders() {
    islandDatabase.forEach(island => {
        let icx = centerGrid + island.cx;
        let icy = centerGrid + island.cy;
        let r = island.radius;
        let outerR = r + 10; // cover noisy edge (noise ±7) + 2-tile shallow border
        for (let ty = Math.max(0, Math.floor(icy - outerR - 1)); ty <= Math.min(gridSize-1, Math.ceil(icy + outerR + 1)); ty++) {
            for (let tx = Math.max(0, Math.floor(icx - outerR - 1)); tx <= Math.min(gridSize-1, Math.ceil(icx + outerR + 1)); tx++) {
                if (mapData[ty][tx].status !== -7) continue;
                let dist = Math.sqrt(Math.pow(tx - icx, 2) + Math.pow(ty - icy, 2));
                if (dist <= outerR) mapData[ty][tx].status = -8;
            }
        }
    });
}

function updateAdjacency() { // v1.0.82：不再每格配置 4 個物件（整張圖 64 萬格，是地圖生成的最大單項）；結果完全相同
    tileViewDirty = true; _coinVer++; _coinFront = [];
    const G = gridSize, last = G - 1;
    for (let y = 0; y < G; y++) {
        const row = mapData[y], up = y > 0 ? mapData[y - 1] : null, dn = y < last ? mapData[y + 1] : null;
        for (let x = 0; x < G; x++) {
            const t = row[x]; t.isAdj = false;
            if (t.unlocked) continue; const st = t.status; if (st === -7 || st === -8 || st === -5 || st === -6) continue; // v1.0.92：-6（沙灘 / 萬丈懸崖）不可買，也不顯示 💰、不進方位保底
            if ((up !== null && up[x].unlocked) || (dn !== null && dn[x].unlocked) || (x > 0 && row[x - 1].unlocked) || (x < last && row[x + 1].unlocked)) { t.isAdj = true; _coinFront.push(y * G + x); }
        }
    }
}

// v1.0.77：瀑布前方遮擋山精靈的移除（assignMountainSprites 以 typeof 守衛呼叫 → 只切地形段的舊測試不必提供 offsetX / cliffPlacement 等）
const FALL_REVEAL_DY = [0, -60, -140], FALL_REVEAL_RANGE = 36;
function mountainJitterX(x, y) { return mtJx(x, y); }
function mountainJitterY(x, y) { return mtJy(x, y); }
function mtSpriteRect(mx, my, v, out) { // 山格 (mx,my) 的精靈外框（世界像素）→ out[0..3] = l, r, t, b
    let sc = ART_S * MT_BIG, scy = ART_S * MT_VS * MT_BIG, px = offsetX + (mx - my) * halfWidth + mountainJitterX(mx, my), py = offsetY + (mx + my) * halfHeight + 16 + mountainJitterY(mx, my);
    out[0] = px - MT_ANCHOR[v][0] * sc; out[1] = px + (MT_TEX[v][0] - MT_ANCHOR[v][0]) * sc; out[2] = py - MT_ANCHOR[v][1] * scy; out[3] = py + (MT_TEX[v][1] - MT_ANCHOR[v][1]) * scy;
}
const _mtR = [0, 0, 0, 0];
function revealFall(x, y) { // 拿掉會蓋住瀑布格 (x,y) 崖壁潭 / 落水的（深度高於崖壁的）山精靈
    let cp = cliffPlacement(x, y), R = FALL_REVEAL_RANGE;
    for (let my = Math.max(0, y - R); my <= Math.min(gridSize - 1, y + R); my++) for (let mx = Math.max(0, x - R); mx <= Math.min(gridSize - 1, x + R); mx++) {
        if (mapData[my][mx].status !== -2) continue;
        let v = mtVar[my * gridSize + mx]; if (v < 0) continue;
        if (!(mx + my - BIG_DEPTH_BACK > cp.depth + 1e-9)) continue; // 畫在崖壁後面 / 同深度以下：不遮
        mtSpriteRect(mx, my, v, _mtR);
        for (let q = 0; q < FALL_REVEAL_DY.length; q++) { let py = cp.fy + FALL_REVEAL_DY[q]; if (cp.fx >= _mtR[0] && cp.fx <= _mtR[1] && py >= _mtR[2] && py <= _mtR[3]) { mtVar[my * gridSize + mx] = -1; break; } }
    }
}

// ---- 地面合成規則（圖集 terrain_atlas2.webp：frame 配置見下方 F_ROCK 旁註解）----
const T_OCEAN = 0, T_SHALLOW = 1, T_SAND = 2, T_GRASS = 3, T_ROCK = 4;
function riverBase(x, y) {
    if (y > 0 && mapData[y - 1][x].status >= -2) return T_GRASS;
    if (x + 1 < gridSize && mapData[y][x + 1].status >= -2) return T_GRASS;
    if (y + 1 < gridSize && mapData[y + 1][x].status >= -2) return T_GRASS;
    if (x > 0 && mapData[y][x - 1].status >= -2) return T_GRASS;
    return T_SAND;
}
function tclass(x, y) {
    if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return T_OCEAN;
    let st = mapData[y][x].status;
    if (st === -7 || st === -5) return T_OCEAN;
    if (st === -8) return T_SHALLOW;
    if (st === -6) return T_SAND;
    if (st === -2) return T_ROCK;
    if (st === -3 || st === -4) return riverBase(x, y);
    return T_GRASS; // 0、溫泉、裝飾
}
function isRiverish(x, y) {
    if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return false;
    let st = mapData[y][x].status; return st === -3 || st === -4;
}
const T_EDGE = [[0, -1], [1, 0], [0, 1], [-1, 0]];     // NE, SE, SW, NW
const T_CORNER = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; // N, E, S, W
// ---- v1.0.53 圖集 terrain_atlas2.webp（2048x2048，128x64 幀，16 欄 = 512 格；與 work/painted/make_terrain.py 文件頭一致）----
//   0..404   雙格（dual-grid）地面層：(U-1)*135 + v*15 + (mask-1)，U 1 淺海 / 2 沙 / 3 草，v = u + 3w，(u, w) = ((x - floor(y/3)) mod 3, y mod 3)（9 種位置變體；雜訊與貼圖只對晶格 <(3,0),(1,3)> 週期：x 方向 3 格、y 方向 9 格才重複），mask 15 = 整幀
//   405..408 岩石底（每格菱形）405+v（v=(x&1)+2*(y&1)）  409..440 岩石邊緣（每格）409+v*8+k，k 0..3 邊(NE SE SW NW)、4..7 角(N E S W)
//   441/442  瀑布落水泡沫（山在 NE / NW；中心在河軸線上，距格中心 FALL_FOOT 格；以「物件」畫在山精靈之上）  443 匯流/孤立河流格水池  444 岸石圖（8 顆 32x32 → 幀 'stn0'..'stn7'）
//   508..511 河流貼圖帶 512x64（x1536 y1984）→ 幀 'riv_strip'；445..507 空白
const F_ROCK = 405, F_ROCK_FR = 409, F_SPRING = 441, F_POOL = 443, F_STONES = 444, ATLAS_FRAMES = 512;
const STRIP_X = 1536, STRIP_Y = 1984, STONES_X = 1536, STONES_Y = 1728;
function variantOf(x, y) { return (((x - Math.floor(y / 3)) % 3) + 3) % 3 + 3 * (((y % 3) + 3) % 3); }
// 雙格 (x,y)（x,y ∈ [-1, gridSize-1]）：四個角 c0=(x,y) c1=(x+1,y) c2=(x+1,y+1) c3=(x,y+1) 位於格子中心；菱形左上 = 格 (x,y) 左上 + (0,16)
// 角的類別 = min(tclass, 草)：岩石視為草、河流格取 riverBase、地圖外 = 深海（舊規則「水格把河當淺海」已移除：河口由 Rope 畫）
function dualDrawList(x, y, out) {
    let n = 0, v = variantOf(x, y);
    let r0 = tclass(x, y), r1 = tclass(x + 1, y), r2 = tclass(x + 1, y + 1), r3 = tclass(x, y + 1);
    if (r0 === T_ROCK && r1 === T_ROCK && r2 === T_ROCK && r3 === T_ROCK) return 0; // 四角都是岩石格：整個雙格落在它們不透明的岩石底幀內，省掉 bob
    let c0 = Math.min(r0, T_GRASS), c1 = Math.min(r1, T_GRASS), c2 = Math.min(r2, T_GRASS), c3 = Math.min(r3, T_GRASS);
    let full = Math.min(c0, c1, c2, c3);
    if (full >= 1) out[n++] = (full - 1) * 135 + v * 15 + 14;
    for (let U = Math.max(full, 0) + 1; U <= 3; U++) {
        let mask = (c0 >= U ? 1 : 0) | (c1 >= U ? 2 : 0) | (c2 >= U ? 4 : 0) | (c3 >= U ? 8 : 0);
        if (mask) out[n++] = (U - 1) * 135 + v * 15 + mask - 1;
    }
    return n;
}
// 岩石：每格菱形（岩石格畫底；非岩石格畫與鄰近岩石的邊緣/角過渡）
function rockDrawList(x, y, out) {
    let n = 0, v = (x & 1) + 2 * (y & 1);
    if (tclass(x, y) === T_ROCK) { out[n++] = F_ROCK + v; return n; }
    let base = F_ROCK_FR + v * 8, eon = 0;
    for (let e = 0; e < 4; e++) if (tclass(x + T_EDGE[e][0], y + T_EDGE[e][1]) >= T_ROCK) { eon |= 1 << e; out[n++] = base + e; }
    for (let k = 0; k < 4; k++) {
        if (tclass(x + T_CORNER[k][0], y + T_CORNER[k][1]) >= T_ROCK && !(eon & (1 << k)) && !(eon & (1 << ((k + 3) % 4)))) out[n++] = base + 4 + k;
    }
    return n;
}
function isTintedFrame(f) { return f >= 270 && f < 441; } // 草層 + 岩石：低頻色調
// 草地/岩石的低頻色調（乘算 tint）
function grassTint(x, y) {
    let sN = terrainSN;
    let v = vnoise(x / 23.0, y / 23.0, sN + 505) * 0.75 + vnoise(x / 9.0, y / 9.0, sN + 606) * 0.25;
    return (Math.round(255 - 20 * (1 - v)) << 16) | (Math.round(255 - 12 * (1 - v)) << 8) | Math.round(255 - 26 * v);
}

// ---- 河流網絡（v1.0.53；與 work/painted/render.py 1:1，函式/常數同名 snake↔camel）----
// 由狀態 -3/-4 的格子（4 連通）建鏈：端點/匯流點（度數 != 2，或瀑布格）之間為一條鏈；以格子中心為折線（地面座標，格 (x,y) 中心 = (x,y)），
// 兩端加延伸（瀑布→山側邊中點；入海→邊中點與海內 0.6 格），Chaikin 磨圓、等弧長重採樣（自鏈起點量起，跨分塊連續），再算每點法線/寬度/透明度/UV。
// v1.0.80：河再縮為 v1.0.79 的 1/3 寬（owner）：RIV_THIRD 統一乘在四邊形半寬 RIV_HQ 上 → 主河 / 出水段 / 延伸 / 河口 / 保護夾制 / 岸石 / 白浪帶偏移全部同比例；與寬度無關的絕對量（泡沫帶 hw0、上游河道 UP_HW、浪脊縮放、谷口覆蓋層排除半徑）另行縮放。
const RIV_THIRD = 1 / 3;
const RIV_HQ = 1.60 * 2 / 3 * RIV_THIRD, RIV_QW = 0.62, RIV_DS = 1 / 6, RIV_REPEAT = 5.0, RIV_CHAIKIN = 3, STONE_STEP = 0.8, SEA_EXT = 1.5;
const WF_CLIFF_OY = 203 / 216; // wf_cliff 潭中心（落水點）的垂直錨點
const FALL_FOOT = 0.34;   // 瀑布落水點 / 泡沫中心：自瀑布格中心朝山的距離（格），在河軸線上（圖集泡沫幀同值）
const FRONT_S = 4.0, FRONT_FADE = 1.2, FRONT_IN0 = 0.95, FRONT_IN1 = 1.8, FRONT_GCAP = 1.7; // v1.0.76：5x 崖壁把潭到河之間遮住 → 潭出水口（離河頭 FRONT_IN0..IN1 格淡入）起 FRONT_S 格（+淡出）再畫一份「出水」，深度在崖壁精靈之上；寬度上限 FRONT_GCAP 倍（避免水蓋到鄰近山腳）
const FRONT_MAX = 40, FRONT_OCC_K = 9, FRONT_OCC_A = 4, FRONT_CLEAR = 5.0; // v1.0.76：出水段長度 = 沿河直到「前方（螢幕下方）不再有大山遮住」連續 FRONT_CLEAR 格（最短 FRONT_S、最長 FRONT_MAX）；深度抬到遮擋它的山之上；寬度上限在 5..14 格內由 FRONT_GCAP 漸放寬到 FRONT_GCAP+1.8
function frontGCap(d) { return FRONT_GCAP + 1.7 * sm01(4, 12, d); }
// v1.0.78：出水段與主河帶「同寬」（主河帶近瀑布處本身就受 frontGCap(d) 限制 → 出水段淡出處沒有寬度階）。
function mtOccludes(x, y) { // 地面點 (x,y) 的螢幕下方（x+k, y+k 一帶，k <= FRONT_OCC_K，橫向 ±FRONT_OCC_A）是否有山格：5x 山精靈可能蓋住這一點
    let tx = Math.floor(x + 0.5), ty = Math.floor(y + 0.5), G = gridSize;
    for (let k = 0; k <= FRONT_OCC_K; k++) for (let a = -FRONT_OCC_A; a <= FRONT_OCC_A; a++) {
        let mx = tx + k + a, my = ty + k - a;
        if (mx >= 0 && my >= 0 && mx < G && my < G && mapData[my][mx].status === -2 && mtVar[my * G + mx] >= 0) return true; // v1.0.77：沒有山精靈的山格（只剩岩石地面）不遮
    }
    return false;
}
const RIV_VIS = 0.86, RIV_VIS_LIM = 0.6, RIV_WMIN = 0.4; // 河帶貼圖「可見 alpha 包絡」半寬 = RIV_VIS * 四邊形半寬（alpha >= 0.12 的最遠列，量測自圖集河帶）；可見處離開河流格聯集上限（格）；寬度下限倍率
const RIV_SIGMA = 1.15, RIV_EDGE_LIM = 0.6; // 低通 sigma（弧長，格）；水邊可離開河流格聯集的最大距離（格）
// ---- v1.0.78：河寬模型（owner：河道忽寬忽窄不自然）----
// 每條河的「寬度倍率 W」只由**流量**決定，沿流向單調不減、相對變化率 <= RIV_GROW / 格：
//   1. riverFlow：河格 4 連通圖，離海 BFS 距離 phi（無海的連通塊：離池塘端；流向 = phi 遞減）；流量 Q(格) = 1 + 上游所有格（支流相加；分岔平分）。
//   2. 目標寬度 T = RIV_W0 + (RIV_BIG - RIV_W0) * (1 - (1 - min(1, Q / RIV_QS))^2)：瀑布潭口 RIV_W0（= 潭出水口寬），Q 越大越寬，到 RIV_BIG 後持平（逐漸飽和、無折角）。
//   3. 上限（cap）：出水段 frontGCap（離瀑布 12 格內；避免水蓋到山腳）、受保護土地兩側都被夾住時（見下）。cap 沿流向往**上游**取後綴最小值（suffix-min）→ 上游一律不會比下游寬 → 不可能出現「窄了又變寬」。
//   4. 前向傳遞：W = min(T, 上限, 前一點 * e^(RIV_GROW * ds))（只限制增長速度）；匯流點：流入臂在節點的寬度取最大值 W_node，所有流入臂在節點前以同一速率漸寬到 W_node（河口般的匯合），流出臂自 W_node 起算。
// 受保護土地（起始區 9x9 / 已解鎖土地 / 建築，皆為 _riverProt）：不縮窄河，而是把河帶**往沒有保護土地的一側平移**（保護側岸線守住、寬度維持）：沿法線兩側量到最近保護格的距離 L / R（<= 0.5 取 0.5 = 河格邊緣），
//   以 min 濾波 + 盒狀模糊（RIV_PSM 點）平滑成 Ls / Rs（只會更保守），可見半寬 hv <= (Ls + Rs) / 2 才放得下（兩側都被夾住的罕見情形 → 才轉成 cap），平移量 c = clamp(0, hv - Rs, Ls - hv)（河格永遠在河帶內）。
// 河帶彎道：寬河的中心線先以更大的高斯（flattenBends）反覆拉直到「內岸半徑 >= 可見半寬 / RIV_CURV_K」，位移夾在 RIV_FLAT_DEV 內（河格仍在河帶內）；拉直不了的髮夾彎寧可內岸略折（約 1.6% 取樣點）也不壓窄河（曲率 cap 沿流向往上游傳會把整條河壓成細流）。
const RIV_BIG = 5, RIV_W0 = 1.7, RIV_QS = 40, RIV_GROW = 0.075;
const RIV_PROT_MARGIN = 0.12, RIV_PROT_STEP = 0.25, RIV_PROT_RANGE = 26, RIV_CURV_K = 1.1, RIV_PSM = 36, RIV_SHIFT_MAX = 10, RIV_HMIN = 0.45, /* v1.0.80 最小可見半寬（格）：可見寬 >= 0.9 格（河至少約一格寬仍像河；比潭口 1.04 格略窄 = 只在保護地夾制時才會碰到），避免 1/3 縮放後貼圖斷線 / 與相鄰斷面不重疊 */  RIV_FLAT_DEV = 2.4, RIV_FLAT_SIGMA = 2.5;
let _riverProt = null; // Uint8Array(gridSize^2)：1 = 受保護（已解鎖且不是山 / 河 / 瀑布 / 海）的格；buildRiverNet 期間有效
let _riverProtCell = null; // Uint8Array：8x8 格一個旗標（該區有保護格）→ 絕大多數河點不用做法線掃描
let _prevRiverNet = null; // v1.0.92（28）：invalidateRiverNear 清河網前暫存的舊河網（惰性比對用，下一次完整 buildRiverNet 後比對並清掉；invalidateRiverTopology / generateNewMap 也清）
let riverNet = null; // { chains: [rp], byChunk: Map key -> { pieces: [[rp,i0,i1]], decals: [], fronts: [] }, pools: Set }（髒標記 = null，由 invalidateRiverTopology 清掉，下次建分塊時惰性重建）
function sm01(e0, e1, x) { let t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }
function chaikin(pts, it) {
    for (let k = 0; k < it; k++) {
        let n = pts.length; if (n < 3) break;
        let nw = [pts[0]];
        for (let i = 0; i < n - 1; i++) {
            let a = pts[i], b = pts[i + 1];
            if (i > 0) nw.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
            if (i < n - 2) nw.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
        }
        nw.push(pts[n - 1]); pts = nw;
    }
    return pts;
}
function chaikinClosed(pts, it) { // 閉合多邊形 → 閉合折線（末點重複首點）
    for (let k = 0; k < it; k++) {
        let n = pts.length, nw = [];
        for (let i = 0; i < n; i++) {
            let a = pts[i], b = pts[(i + 1) % n];
            nw.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]); nw.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
        }
        pts = nw;
    }
    return pts.concat([pts[0]]);
}
function resampleChain(pts, ds) { // 等弧長重採樣；最後一點 = 精確終點
    let cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    let L = cum[cum.length - 1], xs = [], ys = [], ss = [];
    let n = Math.max(1, Math.floor(L / ds + 1e-9)), seg = 0;
    for (let k = 0; k <= n; k++) {
        let s = k < n ? k * ds : L;
        if (k === n && L - n * ds < 1e-6 && k > 0) s = L;
        while (seg < pts.length - 2 && cum[seg + 1] < s) seg++;
        let d = cum[seg + 1] - cum[seg], t = d <= 0 ? 0 : (s - cum[seg]) / d;
        xs.push(pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * t); ys.push(pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * t); ss.push(s);
    }
    if (ss.length > 2 && ss[ss.length - 1] - ss[ss.length - 2] < 1e-4) { xs.splice(-2, 1); ys.splice(-2, 1); ss.splice(-2, 1); }
    return { xs, ys, ss, L };
}
function tileDist(tiles, px, py) { // 地面點到河流格方塊聯集的距離（格；內部 = 0）
    let cx = Math.floor(px + 0.5), cy = Math.floor(py + 0.5), best = 9;
    for (let ax = cx - 1; ax <= cx + 1; ax++) for (let ay = cy - 1; ay <= cy + 1; ay++) {
        if (ax < 0 || ay < 0 || ax >= gridSize || ay >= gridSize || !tiles.has(ay * gridSize + ax)) continue;
        let dx = Math.max(Math.abs(px - ax) - 0.5, 0), dy = Math.max(Math.abs(py - ay) - 0.5, 0); best = Math.min(best, Math.hypot(dx, dy));
    }
    return best;
}
function pointNormals(xs, ys, closed) { // perp = (dy, -dx)，中央差分（閉合鏈接縫處環繞）
    let n = xs.length, nx = new Float64Array(n), ny = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        let a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
        if (closed && n > 3 && (i === 0 || i === n - 1)) { a = n - 2; b = 1; }
        let tx = xs[b] - xs[a], ty = ys[b] - ys[a], l = Math.hypot(tx, ty) || 1;
        nx[i] = ty / l; ny[i] = -tx / l;
    }
    return [nx, ny];
}
function anchorWeight(ch, s, L) { // 必須留在格軸線上的鏈端（瀑布/河口/匯流/死路）附近為 0
    let w = 1;
    for (let e = 0; e < 2; e++) {
        let kind = e === 0 ? ch.k0 : ch.k1, d = e === 0 ? s : L - s;
        if (kind === 'sea') w *= sm01(SEA_EXT, SEA_EXT + 0.8, d);
        else if (kind === 'fall') w *= sm01(0.5, 1.3, d);
        else if (kind === 'junc' || kind === 'dead') w *= sm01(0, 0.8, d);
    }
    return w;
}
// 高斯低通（sigma 沿弧長，開放端奇對稱反射）逐點以 beta 混入：beta = 錨定權重 * 「水邊仍在河流格聯集 RIV_EDGE_LIM 內（或不超過原曲線自身的突出量）」的最大混合量；
// 再以等半徑的 min 濾波 + 盒狀模糊平滑 beta（保證不超過逐點上限）
function smoothPolyline(ch, xs, ys, ss, L, tiles) {
    let closed = ch.closed, n = xs.length, m = closed ? n - 1 : n;
    if (m < 4 || !tiles) return [xs, ys];
    let rad = Math.ceil(2 * RIV_SIGMA / RIV_DS), wts = [];
    for (let k = 0; k <= rad; k++) wts.push(Math.exp(-0.5 * Math.pow((k * RIV_DS) / RIV_SIGMA, 2)));
    const get = (j) => {
        if (closed) { j = ((j % m) + m) % m; return [xs[j], ys[j]]; }
        if (j < 0) { j = Math.min(-j, m - 1); return [2 * xs[0] - xs[j], 2 * ys[0] - ys[j]]; }
        if (j > m - 1) { j = Math.max(2 * (m - 1) - j, 0); return [2 * xs[m - 1] - xs[j], 2 * ys[m - 1] - ys[j]]; }
        return [xs[j], ys[j]];
    };
    let gx = [], gy = [];
    for (let i = 0; i < m; i++) {
        let sx = 0, sy = 0, sw = 0;
        for (let k = -rad; k <= rad; k++) { let p = get(i + k), w = wts[Math.abs(k)]; sx += p[0] * w; sy += p[1] * w; sw += w; }
        gx.push(sx / sw); gy.push(sy / sw);
    }
    let oxs = xs.slice(0, m), oys = ys.slice(0, m), gxs = gx.slice(), gys = gy.slice();
    if (closed) { oxs.push(xs[0]); oys.push(ys[0]); gxs.push(gx[0]); gys.push(gy[0]); }
    let [onx, ony] = pointNormals(oxs, oys, closed), [gnx, gny] = pointNormals(gxs, gys, closed);
    const hw = RIV_HQ * RIV_QW;
    const exc = (px, py, nx, ny) => Math.max(tileDist(tiles, px + nx * hw, py + ny * hw), tileDist(tiles, px - nx * hw, py - ny * hw));
    let beta = [];
    for (let i = 0; i < m; i++) {
        let b = anchorWeight(ch, ss[i], L);
        if (b > 0) {
            let lim = Math.max(RIV_EDGE_LIM, exc(xs[i], ys[i], onx[i], ony[i]));
            const ok = (t) => {
                let px = xs[i] + (gx[i] - xs[i]) * t, py = ys[i] + (gy[i] - ys[i]) * t;
                let nx = onx[i] + (gnx[i] - onx[i]) * t, ny = ony[i] + (gny[i] - ony[i]) * t, l = Math.hypot(nx, ny) || 1;
                return exc(px, py, nx / l, ny / l) <= lim;
            };
            let t;
            if (ok(1)) t = 1;
            else { let lo = 0, hi = 1; for (let q = 0; q < 7; q++) { let mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; } t = lo; }
            b = b < 1 ? Math.min(b, t) : t;
        }
        beta.push(b);
    }
    const R = 3, at = (arr, j) => closed ? arr[((j % m) + m) % m] : arr[Math.min(m - 1, Math.max(0, j))];
    let mn = [], bt = [];
    for (let i = 0; i < m; i++) { let v = 9; for (let k = -R; k <= R; k++) v = Math.min(v, at(beta, i + k)); mn.push(v); }
    for (let i = 0; i < m; i++) { let v = 0; for (let k = -R; k <= R; k++) v += at(mn, i + k); bt.push(v / (2 * R + 1)); }
    let rx = [], ry = [];
    for (let i = 0; i < m; i++) { rx.push(xs[i] + (gx[i] - xs[i]) * bt[i]); ry.push(ys[i] + (gy[i] - ys[i]) * bt[i]); }
    if (closed) { rx.push(rx[0]); ry.push(ry[0]); }
    return [rx, ry];
}
function protHit(px, py, M) { // 點（地面座標）是否落在「受保護格方塊外擴 M（預設 RIV_PROT_MARGIN）」內
    if (M === undefined) M = RIV_PROT_MARGIN;
    let cx = Math.floor(px + 0.5), cy = Math.floor(py + 0.5), fx = px - cx, fy = py - cy, G = gridSize;
    let x0 = fx < -0.5 + M ? cx - 1 : cx, x1 = fx > 0.5 - M ? cx + 1 : cx, y0 = fy < -0.5 + M ? cy - 1 : cy, y1 = fy > 0.5 - M ? cy + 1 : cy;
    for (let ay = y0; ay <= y1; ay++) { if (ay < 0 || ay >= G) continue; for (let ax = x0; ax <= x1; ax++) if (ax >= 0 && ax < G && _riverProt[ay * G + ax]) return true; }
    return false;
}
// ---- v1.0.81：自然蜿蜒（owner：河變成直線）----
// 平滑後的中心線沿法線再加一條「不規則」側向位移：節點間距（RIV_MEA_GAP 格）與振幅（RIV_MEA_AMP 格）皆由種子雜湊逐節點隨機（相鄰節點 68% 反號 = S 彎、32% 同號 = 長弧），
// 節點間以 smoothstep 內插（C1、無折角）。位移只依 (mapSeed, 鏈 id, 弧長) → 確定性。鏈端（瀑布 / 海 / 匯流 / 死路，anchorWeight）與「穿過」匯流節點附近淡出為 0（支流端仍落在幹流河帶內）。
// 受保護土地由後面的 riverWidths / clampProtected 把整條河帶平移開，這裡不必知道。閉合環不加（接縫無法對齊）。
const RIV_MEA_AMP = [0.22, 0.66], RIV_MEA_GAP = [3.4, 7.6], RIV_MEA_KAP = 0.0304, RIV_MEA_KAP0 = 0.33; // 振幅上限 = RIV_MEA_KAP * 節距^2（峰值曲率 <= ~0.45 / 格 < flattenBends 的拉直門檻 0.73 → 不會被拉直掉）
function riverMeander(ch, xs, ys, ss, L, ex) { // 就地位移 xs / ys（與 ex = [x0, y0]）；呼叫時機：flattenBends 之後
    if (ch.closed || xs.length < 6 || L < 2.5) return;
    const sN = terrainSN, cid = ch.id, kn = [];
    let s = -hash2(0, cid, sN + 1501) * RIV_MEA_GAP[1], sg = hash2(1, cid, sN + 1502) < 0.5 ? 1 : -1, k = 0;
    while (s < L + RIV_MEA_GAP[1]) {
        const gap = RIV_MEA_GAP[0] + (RIV_MEA_GAP[1] - RIV_MEA_GAP[0]) * Math.pow(hash2(k, cid, sN + 1505), 1.4);
        let amp = RIV_MEA_AMP[0] + (RIV_MEA_AMP[1] - RIV_MEA_AMP[0]) * Math.pow(hash2(k, cid, sN + 1503), 1.2);
        amp = Math.min(amp, RIV_MEA_KAP * Math.min(gap, k ? kn[k - 1].gap : gap) * Math.min(gap, k ? kn[k - 1].gap : gap)); sg = -sg;
        kn.push({ 0: s, 1: sg * amp, gap });
        s += gap; k++;
    }
    const thru = []; // 穿過節點的位置（地面座標）
    if (ch.nodes) for (let j = 0; j < ch.nodes.length; j++) { const p = ch.pts[ch.nodes[j]]; if (p) thru.push(p); }
    const n = xs.length, nn = pointNormals(xs, ys, false), cl = (j) => j < 0 ? 0 : j >= n ? n - 1 : j, KW = 6;
    // 基底曲率（拉直後）已接近 flattenBends 門檻處（寬河髮夾彎）把位移壓回 0：min 濾波 + 盒狀模糊 ±1.5 格
    let bw = new Float64Array(n), mw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const a2 = cl(i - KW + 1), b2 = cl(i + KW + 1), a0 = cl(i - KW - 1), b0 = cl(i + KW - 1);
        const t1x = xs[a2] - xs[a0], t1y = ys[a2] - ys[a0], t2x = xs[b2] - xs[b0], t2y = ys[b2] - ys[b0];
        bw[i] = 1 - sm01(RIV_MEA_KAP0, RIV_CURV_K / (RIV_VIS * RIV_HQ * RIV_BIG), Math.abs(Math.atan2(t1x * t2y - t1y * t2x, t1x * t2x + t1y * t2y)) / (2 * KW * RIV_DS));
    }
    // v1.0.82：受保護土地（起始區 / 已解鎖 / 建築）旁不再整段停止蜿蜒（owner：起始區旁的河太直）：只禁止「往保護地那一側」的位移（pP / pM = 法線 +側 / -側 有保護地的平滑權重），
    // 往遠離保護地（鎖定土地）的一側照常彎 → 河沿起始區邊緣仍會左右擺動（單側彎）。河中心點本身已壓在保護地內（protHit(中心)）才整段歸 0。
    const pP = new Float64Array(n), pM = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const ax = xs[i], ay = ys[i];
        if (protHit(ax, ay, 0.5)) { bw[i] = 0; continue; }
        if (protHit(ax + nn[0][i] * 1.1, ay + nn[1][i] * 1.1, 0.5)) pP[i] = 1;
        if (protHit(ax - nn[0][i] * 1.1, ay - nn[1][i] * 1.1, 0.5)) pM[i] = 1;
    }
    { const sp = (arr) => { const t = new Float64Array(n); for (let i = 0; i < n; i++) { let v = 0; for (let k = -9; k <= 9; k++) v = Math.max(v, arr[cl(i + k)]); t[i] = v; } for (let i = 0; i < n; i++) { let v = 0; for (let k = -9; k <= 9; k++) v += t[cl(i + k)]; arr[i] = v / 19; } }; sp(pP); sp(pM); }
    for (let i = 0; i < n; i++) { let v = 1; for (let k = -9; k <= 9; k++) v = Math.min(v, bw[cl(i + k)]); mw[i] = v; }
    const ox = new Array(n), oy = new Array(n), dx = new Float64Array(n), dy = new Float64Array(n);
    let q = 0;
    for (let i = 0; i < n; i++) {
        const si = ss[i]; while (q + 2 < kn.length && kn[q + 1][0] <= si) q++;
        const a = kn[q], b = kn[q + 1], t = sm01(a[0], b[0], si), off = a[1] + (b[1] - a[1]) * t;
        let w = anchorWeight(ch, si, L);
        for (let j = 0; j < thru.length && w > 0; j++) w *= sm01(0.4, 1.8, Math.hypot(xs[i] - thru[j][0], ys[i] - thru[j][1]));
        let m = 0; for (let k = -9; k <= 9; k++) m += mw[cl(i + k)]; w *= m / 19;
        if (off > 0) w *= 1 - pP[i]; else w *= 1 - pM[i]; // 往保護地側的位移淡出（見上）
        dx[i] = nn[0][i] * off * w; dy[i] = nn[1][i] * off * w;
    }
    for (let i = 0; i < n; i++) { xs[i] += dx[i]; ys[i] += dy[i]; if (ex) { ex[0][i] += dx[i]; ex[1][i] += dy[i]; } }
}
function ropePointData(ch, tiles) { // 每點：位置、法線、寬度倍率、透明度、貼圖 u（鏡像重複 0→1→0）
    let closed = ch.closed, pts = closed ? chaikinClosed(ch.pts, RIV_CHAIKIN) : chaikin(ch.pts, RIV_CHAIKIN), r = resampleChain(pts, RIV_DS);
    if (tiles) {
        let sm = smoothPolyline(ch, r.xs, r.ys, r.ss, r.L, tiles), q = [];
        for (let i = 0; i < sm[0].length; i++) q.push([sm[0][i], sm[1][i]]);
        r = resampleChain(q, RIV_DS);
    }
    let x0 = null, y0 = null;
    if (!closed) { x0 = Float64Array.from(r.xs); y0 = Float64Array.from(r.ys); flattenBends(r.xs, r.ys, r.ss, r.L, ch); riverMeander(ch, r.xs, r.ys, r.ss, r.L, [x0, y0]); } // v1.0.78：寬河中心線拉直（內岸不折疊）；x0 / y0 = 拉直前（河格仍在河帶內的依據）。v1.0.81：拉直之後再加蜿蜒（x0 / y0 同位移）
    let n = r.xs.length, L = r.L, nn = pointNormals(r.xs, r.ys, closed), nx = nn[0], ny = nn[1];
    let kper = Math.max(1, Math.round(L / RIV_REPEAT)); // 閉合環：整數個鏡像貼圖週期，接縫兩側取樣同一個 texel
    let wf = new Float64Array(n), al = new Float64Array(n), uu = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        let s = r.ss[i], w = 1, alpha = 1;
        for (let e = 0; e < 2; e++) {
            let kind = e === 0 ? ch.k0 : ch.k1, d = e === 0 ? s : L - s;
            if (kind === 'sea') { w *= 1 + 0.5 * (1 - sm01(0, 1.1, d)); alpha *= sm01(0, 0.6, d); }       // 河口：末 1 格加寬至 1.5 倍，海內 0.6 格淡出
            else if (kind === 'dead') { w *= 1 - 0.35 * (1 - sm01(0, 0.5, d)); alpha *= sm01(0, 0.4, d); } // 死路：收窄淡出
            else if (kind === 'fall') { w *= 1 + 0.15 * (1 - sm01(0, 0.6, d)); alpha *= sm01(0, 0.15, d); } // 瀑布端：起點即全寬（泡沫蓋住起點）
        }
        wf[i] = w; al[i] = alpha;
        let c = closed ? (i === n - 1 ? 0 : (s / L) * kper) % 1 : (s / RIV_REPEAT) % 1; uu[i] = c < 0.5 ? 2 * c : 2 - 2 * c;
    }
    // v1.0.76：大河寬度（g）與湍流量（turb：瀑布下游 + 沿程斷續的急流段；只用於白浪 / 泡沫帶的透明度）
    let tb = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        let s = r.ss[i], t = sm01(0.3, 0.62, vnoise(s / 2.5, ch.id * 0.37, terrainSN + 1301));
        for (let e = 0; e < 2; e++) { if ((e === 0 ? ch.k0 : ch.k1) === 'fall') t = Math.max(t, 1 - sm01(1, 9, e === 0 ? s : L - s)); } // 瀑布潭下游：整段白浪
        tb[i] = t;
    }
    return { x: r.xs, y: r.ys, s: r.ss, L, nx, ny, w: new Float64Array(wf), wf, x0, y0, cov: [!!ch.cov0, !!ch.cov1], a: al, u: uu, g: new Float64Array(n).fill(1), turb: tb, id: ch.id, k0: ch.k0, k1: ch.k1, closed, pts: ch.pts }; // v1.0.92：pts = 這條鏈的原始路徑點（格座標；延伸河歸屬追蹤用，見 riverValleySamples） // w / g 由 riverWidths 寫入
}
// v1.0.81：潭口喇叭口（owner：細河像一條線插進大潭）。出水段**繪製用**寬度 wr = 潭口處 RIV_FLARE_W，在 [RIV_FLARE_D0, RIV_FLARE_D1] 格內以 smoothstep 收進河寬 w。
// 喇叭口屬於「潭」的幾何：pc.w（寬度模型 / river_width_test 讀的值）不變，只有繪製（makeRopePiece / 白浪帶 / 外框）用 pc.wr → 沿流寬度單調規則仍只管河本身。
const RIV_FLARE_W = 4.4, RIV_FLARE_D0 = 1.3, RIV_FLARE_D1 = 4.6;
function frontFlare(w, d) { return w + Math.max(0, RIV_FLARE_W - w) * (1 - sm01(RIV_FLARE_D0, RIV_FLARE_D1, d)); }
// v1.0.81：出水段依「真實前後遮擋」切片（owner：河像貼紙貼在山上；但蓋掉大半條河也不行）。
// 每個取樣點判斷「有沒有更近的山精靈的實心區（核心外框 = 精靈外框的 MT_CORE 比例）蓋住它」：
//   - 沒有 → 「自由段」：整段畫在最前（深度 = 段內最大 x+y + 2*FRONT_OCC_K - BIG_DEPTH_BACK，與 v1.0.76 相同；沒有山會蓋它，所以不會像貼紙壓在山頂）；
//   - 有   → 「被遮段」：貼地深度 = 段內最小 x+y + 1 - BIG_DEPTH_BACK（與一般河帶同為「在山精靈之下」；整段同一深度 → 段內沒有直線切口，只有山精靈自己的輪廓）。
// 自由 / 被遮的交界剛好在山精靈核心外框的邊緣（交界處沒有山的實心區 → 看不到直線切口）；<= FRONT_GAP 格的自由縫併入被遮段（免得碎成一小片一小片）。
// 回傳 [[i0, i1, 片中點 x+y, 片內最大 x+y, 被遮 ? 1 : 0, 片內最小 x+y]]；相鄰片共用邊界點（頂點相同 → 無縫）。
const _mtAlpha = []; // 每種山貼圖的 alpha 圖（遊戲內才有；測試 / 無貼圖 → null → 退回核心外框）
function mtAlphaMap(v) {
    if (_mtAlpha[v] !== undefined) return _mtAlpha[v];
    let r = null;
    try {
        if (typeof selfRef !== 'undefined' && selfRef && selfRef.textures && selfRef.textures.exists('px_' + MT_KEYS[v])) {
            const img = selfRef.textures.get('px_' + MT_KEYS[v]).getSourceImage(), cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
            const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0); const d = cx.getImageData(0, 0, cv.width, cv.height).data, a = new Uint8Array(cv.width * cv.height);
            for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; r = { w: cv.width, h: cv.height, a };
        }
    } catch (e) { r = null; }
    if (r) _mtAlpha[v] = r; // 取不到（貼圖尚未載入）時不快取，下次再試
    return r;
}
function mtSolidAt(v, dx, dy) { // 山精靈（變體 v，錨點在 (0,0)）上相對位移 (dx, dy)（世界像素）處是否為實心像素；無貼圖回傳 -1
    const m = mtAlphaMap(v); if (!m) return -1;
    const u = Math.floor(MT_ANCHOR[v][0] + dx / (ART_S * MT_BIG)), w = Math.floor(MT_ANCHOR[v][1] + dy / (ART_S * MT_VS * MT_BIG));
    return (u >= 0 && w >= 0 && u < m.w && w < m.h && m.a[w * m.w + u] > 24) ? 1 : 0;
}
const FRONT_HIDE_MAX = 3, FRONT_HIDE_FADE = 1.2, FRONT_NT = 3, FRONT_GAP = 1.5, MT_CORE = 0.8; // FRONT_NT：底座 x+y 至少比河點大這麼多才算「更近」
function frontCover(pc) { // 每點：是否被「更近的山精靈核心外框」蓋住（快取在 pc.cov）
    if (pc.cov) return pc.cov;
    const n = pc.x.length, G = gridSize, cov = new Uint8Array(n), E = MT_EXT, hl = E.l * MT_CORE, up = E.up * MT_CORE, dn = E.dn * MT_CORE, NT = FRONT_NT;
    const stepN = Math.max(1, Math.round(0.5 / RIV_DS));
    for (let i = 0; i < n; i += stepN) { // 每 0.5 格判斷一次，中間取相鄰
        const gx = pc.x[i], gy = pc.y[i], p = gx + gy, X = (gx - gy) * halfWidth, Y = (gx + gy) * halfHeight + halfHeight;
        let hit = 0; const hwv = RIV_HQ * RIV_VIS * (pc.wr ? pc.wr[i] : pc.w[i]); const dc = Math.round(gx - gy), dw = Math.ceil((hl + 8) / halfWidth);
        const sMax = Math.ceil(p + NT + (up + dn) / halfHeight + 2);
        scan: for (let sum = Math.ceil(p + NT); sum <= sMax; sum++) {
            for (let d = dc - dw; d <= dc + dw; d++) {
                if (((sum + d) & 1) !== 0) continue; const mx = (sum + d) >> 1, my = (sum - d) >> 1;
                if (mx < 0 || my < 0 || mx >= G || my >= G || mapData[my][mx].status !== -2 || mtVar[my * G + mx] < 0) continue;
                const px = (mx - my) * halfWidth + mountainJitterX(mx, my), py = (mx + my) * halfHeight + halfHeight + mountainJitterY(mx, my);
                const am = mtAlphaMap(mtVar[my * G + mx]);
                if (am) { // 真實剪影：河帶橫剖面 5 點（中心 ± 可見半寬）任一點落在實心像素 → 被遮
                    if (X < px - E.l || X > px + E.l || Y > py + E.dn || Y < py - E.up) continue;
                    for (let q = -2; q <= 2 && !hit; q++) if (mtSolidAt(mtVar[my * G + mx], X + q * 0.5 * hwv * (pc.nx[i] - pc.ny[i]) * halfWidth - px, Y + q * 0.5 * hwv * (pc.nx[i] + pc.ny[i]) * halfHeight - py) === 1) hit = 1;
                    if (hit) break scan; continue;
                }
                if (X < px - hl || X > px + hl || Y > py + dn || Y < py - up) continue;
                hit = 1; break scan;
            }
        }
        cov[i] = hit;
    }
    // 把兩個取樣之間的點補成「任一側被遮即被遮」
    const c0 = Uint8Array.from(cov); for (let i = 0; i < n; i++) if (i % stepN || i === n - 1) { const a = i - (i % stepN), b = Math.min(n - 1, a + stepN); if (!c0[i] && (c0[a] || c0[b])) cov[i] = 1; }
    // 併入短自由縫
    const gap = Math.round(FRONT_GAP / RIV_DS);
    for (let i = 0; i < n;) { if (cov[i]) { i++; continue; } let j = i; while (j < n && !cov[j]) j++; if (i > 0 && j < n && j - i <= gap) for (let k = i; k < j; k++) cov[k] = 1; i = j; }
    // 被遮的連續段最多 FRONT_HIDE_MAX 格（owner：河要能一路看到；只穿過一兩座山的短距離可以消失）：更長的被遮段只取中間 FRONT_HIDE_MAX 格貼地（被山蓋住），其餘抬到山前（照常顯示），
    // 抬起段靠近貼地段的 FRONT_HIDE_FADE 格內透明度漸入（交界不會是一條直線切口，而是水氣般淡出 / 淡入）。
    const hm = Math.round(FRONT_HIDE_MAX / RIV_DS), fd = Math.round(FRONT_HIDE_FADE / RIV_DS);
    for (let i = 0; i < n;) {
        if (!cov[i]) { i++; continue; } let j = i; while (j < n && cov[j]) j++;
        if (j - i > hm) {
            const a0 = i + ((j - i - hm) >> 1), a1 = a0 + hm; // 貼地窗 [a0, a1)
            for (let k = i; k < j; k++) { if (k >= a0 && k < a1) continue; cov[k] = 0; const dd = k < a0 ? a0 - k : k - a1 + 1; pc.a[k] *= sm01(0, fd, dd - 1); }
        }
        i = j;
    }
    return (pc.cov = cov);
}
function frontSlices(pc) {
    const cov = frontCover(pc), out = [], n = pc.x.length; let a = 0;
    while (a < n - 1) {
        const c = cov[a] ? 1 : 0; let lo = pc.x[a] + pc.y[a], hi = lo, b = a;
        while (b + 1 < n && (cov[b + 1] ? 1 : 0) === c) {
            const v = pc.x[b + 1] + pc.y[b + 1], l2 = Math.min(lo, v), h2 = Math.max(hi, v);
            lo = l2; hi = h2; b++;
        }
        if (b === a) b = a + 1; // 保險：下一點屬於另一種（單點段）→ 併到下一點，邊界點共用
        for (let q = a; q <= b; q++) { const v = pc.x[q] + pc.y[q]; if (v < lo) lo = v; if (v > hi) hi = v; }
        out.push([a, b, 0.5 * (lo + hi), hi, c, lo]); a = b;
    }
    return out;
}
// v1.0.81：喇叭口（繪製寬 wr）也不得進入受保護土地（起始區 9x9 / 已解鎖 / 建築）：沿法線兩側找出可見包絡（RIV_HQ*wr*RIV_VIS）碰到受保護格之前的最大寬度，wr 夾在 [w, 該上限]；再做平滑（只往下取）→ 無折角。
function clampFlareProtected(pc) {
    const n = pc.x.length, K = RIV_HQ * RIV_VIS, cap = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        let w = pc.w[i], wr = pc.wr[i]; cap[i] = wr;
        if (wr <= w + 1e-9) continue;
        for (let sd = -1; sd <= 1; sd += 2) {
            for (let h = K * w; h <= K * wr + 1e-9; h += 0.1) if (protHit(pc.x[i] + sd * pc.nx[i] * h, pc.y[i] + sd * pc.ny[i] * h)) { cap[i] = Math.min(cap[i], Math.max(w, (h - 0.1) / K)); break; }
        }
    }
    const sm = new Float64Array(n), R = 3;
    for (let i = 0; i < n; i++) { let v = 1e9; for (let k = -R; k <= R; k++) v = Math.min(v, cap[Math.min(n - 1, Math.max(0, i + k))]); sm[i] = v; }
    for (let i = 0; i < n; i++) { let v = 0; for (let k = -R; k <= R; k++) v += sm[Math.min(n - 1, Math.max(0, i + k))]; pc.wr[i] = Math.max(pc.w[i], Math.min(cap[i], sm[i], v / (2 * R + 1))); }
}
// 瀑布端「出水」：河帶離河頭 FRONT_S（+FRONT_FADE）格內再畫一份為「物件」（v1.0.76 起深度在崖壁精靈之上，v1.0.75 前只有 0.6 格、只蓋來源山精靈）；遠端在恰好 FRONT_S+FRONT_FADE 處補一個內插斷面（alpha 0）。回傳 [[瀑布格 x, y, 片段]]
function frontPieces(rp) {
    let out = [], n = rp.x.length, L = rp.L;
    for (let end = 0; end < 2; end++) {
        if ((end === 0 ? rp.k0 : rp.k1) !== 'fall') continue;
        let dd = (i) => end === 0 ? rp.s[i] : L - rp.s[i];
        let lastOcc = 0; // 沿河每 0.5 格取樣：最後一個「被前方大山遮住」的距離；之後連續 FRONT_CLEAR 格都沒被遮就結束
        for (let d = 0; d <= Math.min(FRONT_MAX, L); d += 0.5) {
            let i = Math.min(n - 1, Math.round(d / RIV_DS)); if (end === 1) i = n - 1 - i;
            if (mtOccludes(rp.x[i], rp.y[i])) lastOcc = d; else if (d - lastOcc >= FRONT_CLEAR && d >= FRONT_S) break;
        }
        let SEND = Math.min(FRONT_MAX, Math.max(FRONT_S, lastOcc + 2.5)), END = SEND + FRONT_FADE, idx = [];
        for (let q = 0; q < n; q++) { let i = end === 0 ? q : n - 1 - q; if (dd(i) <= END) idx.push(i); else break; } // 依離瀑布端由近到遠
        if (!idx.length) continue;
        let pc = { x: [], y: [], nx: [], ny: [], w: [], wr: [], u: [], a: [], g: [], turb: [], s: [], k0: rp.k0, k1: rp.k1, rp };
        for (let q = 0; q < idx.length; q++) {
            let i = idx[q]; pc.x.push(rp.x[i]); pc.y.push(rp.y[i]); pc.nx.push(rp.nx[i]); pc.ny.push(rp.ny[i]); pc.u.push(rp.u[i]); pc.s.push(rp.s[i]);
            pc.w.push(rp.w[i]); pc.wr.push(frontFlare(rp.w[i], dd(i))); pc.g.push(rp.g[i]); pc.turb.push(rp.turb[i]);
            pc.a.push(rp.a[i] * sm01(FRONT_IN0, FRONT_IN1, dd(i)) * (1 - sm01(SEND, END, dd(i))));
        }
        let i0 = idx[idx.length - 1], i1 = end === 0 ? i0 + 1 : i0 - 1, d0 = dd(i0), d1 = i1 >= 0 && i1 < n ? dd(i1) : -1;
        if (d1 > d0 + 1e-9 && d0 < END - 1e-6) {
            let t = (END - d0) / (d1 - d0), lerp = (a, b) => a + (b - a) * t, l = Math.hypot(lerp(rp.nx[i0], rp.nx[i1]), lerp(rp.ny[i0], rp.ny[i1])) || 1, gi = lerp(rp.g[i0], rp.g[i1]);
            pc.x.push(lerp(rp.x[i0], rp.x[i1])); pc.y.push(lerp(rp.y[i0], rp.y[i1]));
            pc.nx.push(lerp(rp.nx[i0], rp.nx[i1]) / l); pc.ny.push(lerp(rp.ny[i0], rp.ny[i1]) / l);
            pc.w.push(lerp(rp.w[i0], rp.w[i1])); pc.wr.push(frontFlare(pc.w[pc.w.length - 1], END)); pc.u.push(lerp(rp.u[i0], rp.u[i1])); pc.a.push(0);
            pc.g.push(gi); pc.turb.push(lerp(rp.turb[i0], rp.turb[i1])); pc.s.push(lerp(rp.s[i0], rp.s[i1]));
        } else pc.a[pc.a.length - 1] = 0;
        if (pc.x.length < 2) continue;
        clampFlareProtected(pc);
        let e0 = end === 0 ? 0 : n - 1;
        out.push([Math.floor(rp.x[e0] + 0.5), Math.floor(rp.y[e0] + 0.5), pc]);
    }
    return out;
}
function riverStones(rp) {
    let res = [], L = rp.L, n = rp.x.length, cid = rp.id, sN = terrainSN, k = 0;
    for (;;) {
        let s = (k + 0.5) * STONE_STEP + (hash2(k, cid, sN + 1101) - 0.5) * 0.3, kk = k; k++;
        if (s > L - 0.3) break;
        if (s < 0.3 || hash2(kk, cid, sN + 1102) < 0.35) continue;
        let f = s / RIV_DS, i = Math.min(n - 2, Math.floor(f)), t = f - i;
        if (rp.a[i] < 0.9 || rp.a[i + 1] < 0.9) continue;
        let px = rp.x[i] + (rp.x[i + 1] - rp.x[i]) * t, py = rp.y[i] + (rp.y[i + 1] - rp.y[i]) * t;
        let nx = rp.nx[i] + (rp.nx[i + 1] - rp.nx[i]) * t, ny = rp.ny[i] + (rp.ny[i + 1] - rp.ny[i]) * t, l = Math.hypot(nx, ny) || 1;
        nx /= l; ny /= l;
        let w = rp.w[i] + (rp.w[i + 1] - rp.w[i]) * t, side = (kk & 1) ? 1 : -1;
        let off = RIV_HQ * RIV_QW * w * 1.04 + (hash2(kk, cid, sN + 1104) - 0.5) * 0.04;
        res.push([px + nx * off * side, py + ny * off * side, Math.floor(hash2(kk, cid, sN + 1103) * 8)]);
    }
    return res;
}
function riverChunkKey(gx, gy) { // 點所在格（格子方塊 [x-.5, x+.5)）→ 分塊鍵
    let x = Math.min(gridSize - 1, Math.max(0, Math.floor(gx + 0.5))), y = Math.min(gridSize - 1, Math.max(0, Math.floor(gy + 0.5)));
    return ((y / TCHUNK) | 0) * 1000 + ((x / TCHUNK) | 0);
}
// ---- v1.0.78：流向 / 流量（河格層級）----
function riverFlow(list, nbrs, isSeaT, isFallT) { // → { phi: Map 格 → 離海（或離池塘端）BFS 距離, Q: Map 格 → 流量（1 + 上游所有格） }
    const phi = new Map(), Q = new Map(), order = [];
    const bfs = (q) => {
        for (let i = 0; i < q.length; i++) phi.set(q[i], 0);
        for (let h = 0; h < q.length; h++) { let k = q[h], p = phi.get(k), nb = nbrs(k); for (let i = 0; i < nb.length; i++) if (!phi.has(nb[i])) { phi.set(nb[i], p + 1); q.push(nb[i]); } }
        order.push(q);
    };
    let s1 = [], s2 = [];
    for (let i = 0; i < list.length; i++) if (isSeaT(list[i])) s1.push(list[i]);
    bfs(s1);
    for (let i = 0; i < list.length; i++) { let k = list[i]; if (!phi.has(k) && !isFallT(k) && nbrs(k).length === 1) s2.push(k); } // 沒有海的連通塊：流向池塘端
    bfs(s2);
    for (let oi = 0; oi < order.length; oi++) {
        let q = order[oi];
        for (let h = q.length - 1; h >= 0; h--) { // 由遠到近：把自己的流量平分給下游格
            let k = q[h], p = phi.get(k), qk = (Q.get(k) || 0) + 1, nb = nbrs(k), dn = [];
            Q.set(k, qk);
            for (let i = 0; i < nb.length; i++) if (phi.get(nb[i]) === p - 1) dn.push(nb[i]);
            for (let i = 0; i < dn.length; i++) Q.set(dn[i], (Q.get(dn[i]) || 0) + qk / dn.length);
        }
    }
    return { phi, Q };
}
// 寬河的中心線拉直：違規點（曲率 * 最大可見半寬 > RIV_CURV_K）及其 ±2 格以更大的高斯反覆平滑（最多 4 輪），位移夾在原線 RIV_FLAT_DEV 內（河格仍在河帶內）；鏈端錨定權重同 smoothPolyline。
function flattenBends(xs, ys, ss, L, ch) {
    const n = xs.length, KW = 6; if (n < 4 * KW) return;
    const ox = xs.slice(), oy = ys.slice(), hvMax = RIV_VIS * RIV_HQ * RIV_BIG, rad = Math.ceil(2 * RIV_FLAT_SIGMA / RIV_DS), wts = [];
    for (let k = 0; k <= rad; k++) wts.push(Math.exp(-0.5 * Math.pow((k * RIV_DS) / RIV_FLAT_SIGMA, 2)));
    const anc = new Float64Array(n), viol = new Uint8Array(n), dil = new Float64Array(n), wg = new Float64Array(n), gx = new Float64Array(n), gy = new Float64Array(n);
    for (let i = 0; i < n; i++) anc[i] = anchorWeight(ch, ss[i], L);
    const cl = (j) => j < 0 ? 0 : j >= n ? n - 1 : j;
    for (let it = 0; it < 4; it++) {
        let any = false;
        for (let i = 0; i < n; i++) {
            let a2 = cl(i - KW + 1), b2 = cl(i + KW + 1), a0 = cl(i - KW - 1), b0 = cl(i + KW - 1);
            let t1x = xs[a2] - xs[a0], t1y = ys[a2] - ys[a0], t2x = xs[b2] - xs[b0], t2y = ys[b2] - ys[b0];
            let ang = Math.abs(Math.atan2(t1x * t2y - t1y * t2x, t1x * t2x + t1y * t2y)), kap = ang / (2 * KW * RIV_DS);
            viol[i] = kap * hvMax > RIV_CURV_K ? 1 : 0; if (viol[i]) any = true;
        }
        if (!any) break;
        for (let i = 0; i < n; i++) { let v = 0; for (let k = -12; k <= 12; k++) if (viol[cl(i + k)]) { v = 1; break; } dil[i] = v; }
        for (let i = 0; i < n; i++) { let s = 0; for (let k = -6; k <= 6; k++) s += dil[cl(i + k)]; wg[i] = s / 13 * anc[i]; }
        for (let i = 0; i < n; i++) {
            if (wg[i] <= 0) { gx[i] = xs[i]; gy[i] = ys[i]; continue; }
            let sx = 0, sy = 0, sw = 0;
            for (let k = -rad; k <= rad; k++) {
                let j = i + k, px, py;
                if (j < 0) { j = Math.min(-j, n - 1); px = 2 * xs[0] - xs[j]; py = 2 * ys[0] - ys[j]; }
                else if (j > n - 1) { j = Math.max(2 * (n - 1) - j, 0); px = 2 * xs[n - 1] - xs[j]; py = 2 * ys[n - 1] - ys[j]; }
                else { px = xs[j]; py = ys[j]; }
                let w = wts[Math.abs(k)]; sx += px * w; sy += py * w; sw += w;
            }
            gx[i] = sx / sw; gy[i] = sy / sw;
        }
        for (let i = 0; i < n; i++) {
            if (wg[i] <= 0) continue;
            let nx = xs[i] + wg[i] * (gx[i] - xs[i]), ny = ys[i] + wg[i] * (gy[i] - ys[i]), dx = nx - ox[i], dy = ny - oy[i], d = Math.hypot(dx, dy);
            if (d > RIV_FLAT_DEV) { nx = ox[i] + dx * RIV_FLAT_DEV / d; ny = oy[i] + dy * RIV_FLAT_DEV / d; }
            if (_riverProt && (protHit(nx, ny) || protHit(nx + 0.45, ny) || protHit(nx - 0.45, ny) || protHit(nx, ny + 0.45) || protHit(nx, ny - 0.45))) continue; // 中心線不得被拉進保護格 0.45 格內
            xs[i] = nx; ys[i] = ny;
        }
    }
}
function protNear(px, py, rg) { // 8x8 格旗標：(px, py) 周圍 rg 格內有沒有保護格
    const G = gridSize, CW = (G + 7) >> 3;
    let x0 = Math.max(0, Math.floor(px - rg + 0.5) >> 3), x1 = Math.min(CW - 1, Math.floor(px + rg + 0.5) >> 3), y0 = Math.max(0, Math.floor(py - rg + 0.5) >> 3), y1 = Math.min(CW - 1, Math.floor(py + rg + 0.5) >> 3);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (_riverProtCell[cy * CW + cx]) return true;
    return false;
}
function minBlur(a, R) { // min 濾波 + 盒狀模糊（同半徑 → 結果不會大於逐點最小值的原值，保守）
    const n = a.length, mn = new Float64Array(n), out = new Float64Array(n), cl = (j) => j < 0 ? 0 : j >= n ? n - 1 : j;
    for (let i = 0; i < n; i++) { let v = 99; for (let k = -R; k <= R; k++) { let t = a[cl(i + k)]; if (t < v) v = t; } mn[i] = v; }
    for (let i = 0; i < n; i++) { let s = 0; for (let k = -R; k <= R; k++) s += mn[cl(i + k)]; out[i] = s / (2 * R + 1); }
    return out;
}
// 寬度總流程（見檔頭 v1.0.78 註解）：rps / chains 同序；寫入 rp.w（= W * 端點倍率 wf）、rp.g（= W），並依保護土地平移河帶中心線。
function riverWidths(rps, chains, flow, G) {
    const KH = RIV_VIS * RIV_HQ, DS = RIV_DS, gr = Math.exp(RIV_GROW * DS), LFREE = 16;
    const segs = [], nodes = new Map(); let changed = false;
    const nodeOf = (key) => { let o = nodes.get(key); if (!o) nodes.set(key, o = { inc: [], out: [], W: -2, U: -2, capX: 99 }); return o; };
    for (let ci = 0; ci < rps.length; ci++) {
        const rp = rps[ci], ch = chains[ci], n = rp.x.length, wf = rp.wf, closed = rp.closed;
        const cap = new Float64Array(n).fill(99), A = new Float64Array(n).fill(RIV_SHIFT_MAX);
        rp.Wf = new Float64Array(n); rp.Ls = null; rp.Rs = null; rp.A = A;
        if (n < 4) { rp.Wf.fill(RIV_W0); continue; }
        for (let i = 0; i < n && !closed; i++) { // 端點錨定（平移量）+ 出水段寬度上限
            let s = rp.s[i];
            for (let e = 0; e < 2; e++) {
                let kind = e === 0 ? rp.k0 : rp.k1, d = e === 0 ? s : rp.L - s;
                if (kind === 'fall') { A[i] *= sm01(-1, 2.5, d); if (d < 12) cap[i] = Math.min(cap[i], frontGCap(d)); }
                else if (kind === 'sea' || kind === 'dead') A[i] *= sm01(-1, 0.5, d); // 河口 / 池塘端：本來就淡出 / 蓋住，可以自由平移（否則端點的上限會沿鏈傳到整條上游）
                else if (kind === 'junc') A[i] *= sm01(-1, 1, d); // 匯流端：平移方向與幹流平行，仍在幹流河帶內
            }
        }
        if (_riverProt) { // 保護土地：法線兩側到最近保護格的距離 → 平移 + （兩側都被夾住才）上限
            const Lr = new Float64Array(n).fill(LFREE), Rr = new Float64Array(n).fill(LFREE); let any = false;
            for (let i = 0; i < n; i++) {
                let rg = Math.min(LFREE, 2 * KH * RIV_BIG * wf[i] + 0.3);
                if (!protNear(rp.x[i], rp.y[i], rg)) continue;
                for (let sg = 1; sg >= -1; sg -= 2) {
                    let hit = -1;
                    for (let d = 0; d <= rg; d += RIV_PROT_STEP) if (protHit(rp.x[i] + sg * rp.nx[i] * d, rp.y[i] + sg * rp.ny[i] * d)) { hit = d; break; }
                    if (hit < 0) continue;
                    let lo = Math.max(0, hit - RIV_PROT_STEP), hi = hit;
                    for (let q = 0; q < 4; q++) { let mid = (lo + hi) / 2; if (protHit(rp.x[i] + sg * rp.nx[i] * mid, rp.y[i] + sg * rp.ny[i] * mid)) hi = mid; else lo = mid; }
                    (sg > 0 ? Lr : Rr)[i] = Math.max(RIV_HMIN, lo); any = true;
                }
            }
            if (any) {
                const Ls = minBlur(Lr, RIV_PSM), Rs = minBlur(Rr, RIV_PSM); rp.Ls = Ls; rp.Rs = Rs;
                for (let i = 0; i < n; i++) cap[i] = Math.min(cap[i], Math.max(RIV_HMIN, Math.min((Ls[i] + Rs[i]) / 2, Ls[i] + A[i], Rs[i] + A[i])) / (KH * Math.min(1, wf[i])) /* 河口 / 瀑布端的加寬倍率（wf > 1）只在端點 1 格內，不放進上限（否則上限沿上游傳遞時被誤縮小） */);
            }
        }
        if (rp.xcap) for (let i = 0; i < n; i++) cap[i] = Math.min(cap[i], rp.xcap[i]); // 第二輪：最終幾何的硬上限（clampProtected 記錄）
        if (closed) { let c = RIV_W0; for (let i = 0; i < n; i++) c = Math.min(c, cap[i]); rp.Wf.fill(c); continue; }
        // 路徑（格中心折線）→ 取樣點索引；每個路徑點的流量 / phi
        const pts = ch.pts, m = pts.length, cum = new Float64Array(m), pj = new Int32Array(m), Qp = new Float64Array(m), ph = new Int32Array(m), has = new Uint8Array(m);
        for (let j = 1; j < m; j++) cum[j] = cum[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
        const tot = cum[m - 1] || 1; pj[m - 1] = n - 1;
        for (let j = 1; j < m - 1; j++) {
            let base = Math.round(cum[j] / tot * (n - 1)), best = Math.max(pj[j - 1], Math.min(n - 1, base)), bd = 1e18;
            for (let i = Math.max(pj[j - 1], base - 18); i <= Math.min(n - 1, base + 18); i++) { let d = (rp.x[i] - pts[j][0]) * (rp.x[i] - pts[j][0]) + (rp.y[i] - pts[j][1]) * (rp.y[i] - pts[j][1]); if (d < bd) { bd = d; best = i; } }
            pj[j] = best;
        }
        const keyOf = (j) => { let x = pts[j][0], y = pts[j][1]; return (x | 0) === x && (y | 0) === y ? y * G + x : -1; };
        for (let j = 0; j < m; j++) { let k = keyOf(j); if (k >= 0) { Qp[j] = flow.Q.get(k) || 1; let p = flow.phi.get(k); ph[j] = p === undefined ? -5 : p; has[j] = 1; } }
        for (let j = 1; j < m; j++) if (!has[j] && has[j - 1]) { Qp[j] = Qp[j - 1]; ph[j] = ph[j - 1]; has[j] = 1; }
        for (let j = m - 2; j >= 0; j--) if (!has[j] && has[j + 1]) { Qp[j] = Qp[j + 1]; ph[j] = ph[j + 1]; has[j] = 1; }
        const bj = [0], nl = (ch.nodes || []).slice().sort((p, q) => p - q);
        for (let q = 0; q < nl.length; q++) if (nl[q] > 0 && nl[q] < m - 1 && nl[q] !== bj[bj.length - 1]) bj.push(nl[q]);
        bj.push(m - 1);
        const endPhi = (j) => { // 鏈端：入海 = 最下游，瀑布 = 最上游
            if (j === 0) { if (rp.k0 === 'sea') return -1; if (rp.k0 === 'fall') return 1e9; }
            if (j === m - 1) { if (rp.k1 === 'sea') return -1; if (rp.k1 === 'fall') return 1e9; }
            return ph[j];
        };
        for (let q = 0; q + 1 < bj.length; q++) {
            const ja = bj[q], jb = bj[q + 1], a = pj[ja], b = pj[jb]; if (b <= a) continue;
            const pa = endPhi(ja), pb = endPhi(jb), dir = (pa === -5 || pb === -5 || pa === pb) ? 1 : (pa > pb ? 1 : -1), len = b - a + 1;
            const endNode = (j, e) => { if (j > 0 && j < m - 1) return nodeOf(keyOf(j)); let kind = e === 0 ? rp.k0 : rp.k1, k = keyOf(j); return kind === 'junc' && k >= 0 ? nodeOf(k) : null; };
            const nA = endNode(ja, 0), nB = endNode(jb, 1);
            const seg = { rp, a, b, dir, len, nA, nB, T: new Float64Array(len), cap: new Float64Array(len), U: null, W: null, busy: false, capBusy: false };
            let jj = ja;
            for (let i = a; i <= b; i++) {
                while (jj < jb - 1 && pj[jj + 1] < i) jj++;
                let span = Math.max(1, pj[jj + 1] - pj[jj]), fr = Math.min(1, Math.max(0, (i - pj[jj]) / span)), qUp, qDn, pr;
                if (dir > 0) { qUp = Qp[jj]; qDn = Qp[jj + 1]; pr = fr; } else { qUp = Qp[jj + 1]; qDn = Qp[jj]; pr = 1 - fr; }
                let Qv = qUp + Math.max(0, Math.min(qDn - qUp, 1)) * pr, t = Math.min(1, Qv / RIV_QS), k = dir > 0 ? i - a : b - i;
                seg.T[k] = RIV_W0 + (RIV_BIG - RIV_W0) * (1 - (1 - t) * (1 - t)); seg.cap[k] = cap[i];
            }
            let sN = dir > 0 ? nA : nB, eN = dir > 0 ? nB : nA;
            if (sN) sN.out.push(seg); if (eN) eN.inc.push(seg);
            segs.push(seg);
        }
        rp.capArr = cap;
    }
    // 上限：沿流向往上游取後綴最小值（節點：流出臂起點的最小值）
    const nodeU = (nd) => { if (nd.U > -2) return nd.U; nd.U = 99; let u = 99; for (let i = 0; i < nd.out.length; i++) { capSeg(nd.out[i]); if (nd.out[i].U) u = Math.min(u, nd.out[i].U[0]); } nd.U = u; return u; };
    const capSeg = (seg) => {
        if (seg.U || seg.capBusy) return; seg.capBusy = true;
        let eN = seg.dir > 0 ? seg.nB : seg.nA, u = eN ? Math.min(nodeU(eN), eN.capX) : 99, U = new Float64Array(seg.len);
        for (let k = seg.len - 1; k >= 0; k--) { u = Math.min(u, seg.cap[k]); U[k] = u; }
        seg.U = U;
    };
    // 前向傳遞（增長速度限制）+ 匯流點
    const resolveNode = (nd) => {
        if (nd.W > -2) return Math.max(0, nd.W);
        nd.W = -1; let wm = 0;
        for (let i = 0; i < nd.inc.length; i++) { let X = nd.inc[i]; runSeg(X); if (X.W) wm = Math.max(wm, X.W[X.len - 1]); }
        { // 穿過節點（同一條鏈在此有 >= 2 臂：V 形 = 兩臂都流入；P 形 = 一臂流入一臂流出）：穿過的河帶在節點必須連續、支流端不得比它寬（否則鈍端 / 寬度階）
            // → 節點上限 = 穿過臂能達到的最窄寬度（下一輪沿上游傳遞，整條支流 / 較寬的一臂被壓平；下限 = 最小可見半寬 RIV_HMIN）
            const cnt = new Map(); for (let i = 0; i < nd.inc.length; i++) cnt.set(nd.inc[i].rp, (cnt.get(nd.inc[i].rp) || 0) + 1); for (let i = 0; i < nd.out.length; i++) cnt.set(nd.out[i].rp, (cnt.get(nd.out[i].rp) || 0) + 1);
            let eThr = 99, eHi = 0, mx = 0;
            for (let i = 0; i < nd.inc.length; i++) { let X = nd.inc[i]; if (!X.W) continue; let e = X.W[X.len - 1]; if (cnt.get(X.rp) >= 2) { eThr = Math.min(eThr, e); eHi = Math.max(eHi, e); } else mx = Math.max(mx, e); }
            if (eThr < 99) {
                if (Math.max(eHi, mx) > eThr * 1.001) { let c = Math.max(eThr, RIV_HMIN / KH); if (c < nd.capX - 1e-6) { nd.capX = c; changed = true; } }
                wm = eThr;
            }
        }
        nd.W = wm;
        if (wm > 0) for (let i = 0; i < nd.inc.length; i++) { // 流入臂在節點前同速率漸寬到 W_node（匯合處同寬）
            let X = nd.inc[i]; if (!X.W) continue;
            let k0 = X.len; // 要抬高的區間 [k0, len-1]
            for (let k = X.len - 1; k >= 0; k--) {
                let d = (X.len - 1 - k) * DS, vr = wm * Math.exp(-RIV_GROW * d); if (d > 40) break;
                let v = Math.min(vr, X.U[k]); if (v > X.W[k] + 1e-9) k0 = k; else if (vr <= X.W[k]) break; // W 往上游最多以同速率縮小 → 追上後不會再交錯
            }
            if (k0 < 1) k0 = 1; // 起點（節點 / 源頭）的寬度已定，只抬高其後
            for (let k = k0; k < X.len; k++) { // 抬高後再做一次增長速度限制（上限卡住時寧可節點端略窄，也不要出現寬度階）
                let d = (X.len - 1 - k) * DS, v = Math.min(wm * Math.exp(-RIV_GROW * d), X.U[k]), cur = X.W[k];
                if (v > cur) cur = v;
                if (k > 0) cur = Math.min(cur, X.W[k - 1] * gr);
                X.W[k] = Math.max(X.W[k], cur);
            }
        }
        return wm;
    };
    const runSeg = (seg) => {
        if (seg.W || seg.busy) return; seg.busy = true;
        const sN = seg.dir > 0 ? seg.nA : seg.nB, W = new Float64Array(seg.len);
        let sw = sN ? resolveNode(sN) : 0;
        if (sN) for (let i = 0; i < sN.inc.length; i++) if (sN.inc[i].rp === seg.rp && sN.inc[i].W) sw = sN.inc[i].W[sN.inc[i].len - 1]; // 同一條鏈穿過節點：沿用本鏈流入端的寬度（連續；其餘支流在上游已盡量漸寬追平）
        let prev = sw > 0 ? Math.min(sw, seg.U[0]) : Math.min(seg.T[0], seg.U[0]);
        W[0] = prev;
        for (let k = 1; k < seg.len; k++) { prev = Math.min(seg.U[k], Math.max(prev, Math.min(seg.T[k], prev * gr))); W[k] = prev; } // 單調不減（T 因流向不明 / 迴圈而略低時維持原寬）
        seg.W = W;
    };
    for (let it = 0; it < 16; it++) { // 節點上限（V 形 / 穿過節點）只會變小 → 數輪收斂
        changed = false;
        if (it > 0) { for (let i = 0; i < segs.length; i++) { segs[i].U = null; segs[i].W = null; segs[i].busy = false; segs[i].capBusy = false; } for (const [, nd] of nodes) { nd.W = -2; nd.U = -2; } }
        for (let i = 0; i < segs.length; i++) capSeg(segs[i]);
        for (let i = 0; i < segs.length; i++) runSeg(segs[i]);
        for (const [, nd] of nodes) resolveNode(nd);
        if (!changed) break;
    }
    for (let i = 0; i < segs.length; i++) { // 寫回（節點共用取樣點：各臂值相同；取最大）
        const s = segs[i], Wf = s.rp.Wf;
        for (let k = 0; k < s.len; k++) { let ix = s.dir > 0 ? s.a + k : s.b - k; if (s.W[k] > Wf[ix]) Wf[ix] = s.W[k]; }
    }
    for (let ci = 0; ci < rps.length; ci++) {
        const rp = rps[ci], n = rp.x.length, Wf = rp.Wf, wf = rp.wf, cap = rp.capArr;
        for (let i = 0; i < n; i++) { if (Wf[i] <= 0) Wf[i] = Math.min(RIV_W0, cap ? cap[i] : 99); rp.g[i] = Wf[i]; rp.w[i] = Wf[i] * wf[i]; }
        if (rp.x0) for (let i = 0; i < n; i++) { // 河帶很窄處（保護土地夾出來的）中心線不得離開拉直前的線太遠：河格要留在河帶內
            let dx = rp.x[i] - rp.x0[i], dy = rp.y[i] - rp.y0[i], d = Math.hypot(dx, dy), al = Math.max(0, KH * rp.w[i] - 0.45);
            if (d > al && d > 1e-9) { rp.x[i] = rp.x0[i] + dx * al / d; rp.y[i] = rp.y0[i] + dy * al / d; }
        }
        if (rp.Ls) for (let i = 0; i < n; i++) { // 往沒有保護土地的一側平移（保護側岸線守住）
            let hv = KH * rp.w[i], lo = hv - rp.Rs[i], hi = rp.Ls[i] - hv, c = lo > 0 ? lo : hi < 0 ? hi : 0;
            if (lo > hi) c = (lo + hi) / 2;
            c = Math.max(-rp.A[i], Math.min(rp.A[i], c));
            if (c) { rp.x[i] += rp.nx[i] * c; rp.y[i] += rp.ny[i] * c; }
        }
        rp.Wf = rp.Ls = rp.Rs = rp.A = rp.capArr = rp.x0 = rp.y0 = null;
    }
}
// v1.0.78 最終保護夾制：riverWidths 的保護距離是在「最後的中心線調整 / 端點加寬（wf > 1）」之前量的，且下限 RIV_HMIN 會強制 0.4 格 → 可見水面可能侵入保護格。
// 這裡用「最終幾何」（最終中心 + 法線 + 最終寬度，含斷面之間的邊緣中點）重新量：法線上實際可用的空間 [-Rc, Lc]（不設下限），寬度縮到放得下為止（必要時低於 RIV_HMIN，
// 兩側都被夾死的格 → alpha 淡出），並把中心沿法線最小量地推向空側。端點加寬倍率先放棄（河口 / 瀑布端 wf → 1）才縮基準寬度；縮窄量以 RIV_GROW 速率往兩側漸變（不留階）。
function clampProtected(rps, rec) { // rec = true：同時把各點的硬上限記到 rp.xcap（回傳是否有）供第二輪 riverWidths 當寬度上限（沿上游傳遞 → 保持單調，不留腰）
    if (!_riverProt) return false;
    let recd = false;
    const KH = RIV_VIS * RIV_HQ, EPS = 0.01, EXTRA = 1.5, STEP = 0.05, gr = Math.exp(RIV_GROW * RIV_DS);
    for (let ci = 0; ci < rps.length; ci++) {
        const rp = rps[ci], n = rp.x.length; if (rp.closed || n < 4) continue;
        const glw = new Float64Array(n).fill(Infinity), C = new Float64Array(n), cx = new Float64Array(n), cy = new Float64Array(n);
        let any = false;
        for (let i = 0; i < n; i++) {
            cx[i] = rp.x[i]; cy[i] = rp.y[i];
            if (!(rp.a[i] > 0.05)) continue;
            const h = KH * rp.w[i], rg = h + EXTRA; if (!protNear(rp.x[i], rp.y[i], rg)) continue;
            let free = [rg, rg];
            for (let q = 0; q < 2; q++) {
                const sg = q === 0 ? 1 : -1, ex = sg * rp.nx[i], ey = sg * rp.ny[i];
                if (protHit(rp.x[i], rp.y[i], EPS)) { free[q] = 0; continue; }
                for (let d = STEP; d <= rg + 1e-9; d += STEP) if (protHit(rp.x[i] + ex * d, rp.y[i] + ey * d, EPS)) {
                    let lo = d - STEP, hi = d; for (let b = 0; b < 6; b++) { const mid = (lo + hi) / 2; if (protHit(rp.x[i] + ex * mid, rp.y[i] + ey * mid, EPS)) hi = mid; else lo = mid; }
                    free[q] = lo; break;
                }
            }
            if (free[0] >= rg && free[1] >= rg) continue;
            let smax = EXTRA; // 匯流端 / 瀑布端錨在格中心（接縫、河帶要連續）：靠近端點時不得平移
            for (let e = 0; e < 2; e++) { const kd = e === 0 ? rp.k0 : rp.k1; if (kd === 'junc' || kd === 'fall') smax = Math.min(smax, EXTRA * Math.min(1, Math.max(0, (e === 0 ? rp.s[i] : rp.L - rp.s[i]) - 0.15) / 1.0)); }
            const hn = Math.min(h, (free[0] + free[1]) / 2, free[0] + smax, free[1] + smax), c = Math.max(-free[1] + hn, Math.min(free[0] - hn, 0));
            if (hn < h - 1e-9) glw[i] = hn / KH;
            if (c) { C[i] = c; cx[i] = rp.x[i] + rp.nx[i] * c; cy[i] = rp.y[i] + rp.ny[i] * c; }
            any = true;
        }
        if (!any) continue;
        const wn = new Float64Array(n), gb = new Float64Array(n), pr = new Float64Array(n);
        const fin = () => { // 由各點的硬上限 glw 算出基準寬 gb / 最終寬 wn：上限往兩側以增長速率漸變；端點加寬在上限內才保留
            for (let i = 0; i < n; i++) pr[i] = glw[i];
            for (let i = 1; i < n; i++) pr[i] = Math.min(pr[i], pr[i - 1] * gr);
            for (let i = n - 2; i >= 0; i--) pr[i] = Math.min(pr[i], pr[i + 1] * gr);
            for (let i = 0; i < n; i++) { gb[i] = Math.min(rp.g[i], pr[i]); wn[i] = Math.min(gb[i] * rp.wf[i], glw[i]); }
        };
        const bad = (i) => { // 斷面 i 與 i + 1 之間：邊緣中點與中心線中點（最終幾何）是否落入保護格
            if (!(rp.a[i] > 0.05) || !(rp.a[i + 1] > 0.05)) return false;
            const h0 = KH * wn[i], h1 = KH * wn[i + 1];
            if (protHit((cx[i] + cx[i + 1]) / 2, (cy[i] + cy[i + 1]) / 2, EPS)) return true;
            for (let sg = -1; sg <= 1; sg += 2) for (const f of [0.25, 0.5, 0.75]) {
                const ax = cx[i] + sg * rp.nx[i] * h0, ay = cy[i] + sg * rp.ny[i] * h0, bx = cx[i + 1] + sg * rp.nx[i + 1] * h1, by = cy[i + 1] + sg * rp.ny[i + 1] * h1;
                if (protHit(ax + (bx - ax) * f, ay + (by - ay) * f, EPS)) return true;
            }
            return false;
        };
        fin();
        for (let round = 0; round < 10; round++) {
            let ch = false;
            for (let i = 0; i + 1 < n; i++) if (bad(i)) { const k = round < 9 ? 0.8 : 0.02; glw[i] = Math.min(glw[i], wn[i] * k); glw[i + 1] = Math.min(glw[i + 1], wn[i + 1] * k); ch = true; }
            if (!ch) break; fin();
        }
        for (let i = 0; i < n; i++) {
            if (pr[i] === Infinity && !C[i]) continue;
            rp.x[i] = cx[i]; rp.y[i] = cy[i]; rp.g[i] = gb[i]; rp.w[i] = wn[i];
            const hh = KH * wn[i]; if (hh < 0.12) rp.a[i] *= sm01(0.02, 0.12, hh); // 兩側都被夾死：淡出（不外溢）
        }
        if (rec) { // 記成寬度上限時以 RIV_HMIN 為下限（中心被推過頭的暫態不能把整條上游壓成 0）；真正的夾制仍用 glw（可低於下限）
            let xc = rp.xcap || null; for (let i = 0; i < n; i++) if (glw[i] < Infinity) { if (!xc) xc = new Float64Array(n).fill(99); const v = Math.max(glw[i], RIV_HMIN / KH); if (v < xc[i] - 1e-4) { xc[i] = v; recd = true; } } if (xc) rp.xcap = xc; }
    }
    if (rec) { // 匯流節點：各臂（含穿過的幹流）法線不同、量到的空間不同 → 節點 0.6 格內的上限取最小值，套到各臂端點 1 格內（否則下游被夾窄、支流仍寬 = 匯流處下游變窄）
        const grid = new Map(), NP = 6, key = (x, y) => Math.floor(x) * 100000 + Math.floor(y);
        for (let ci = 0; ci < rps.length; ci++) { const rp = rps[ci]; if (!rp.xcap) continue; for (let i = 0; i < rp.x.length; i++) if (rp.xcap[i] < 99) { const k = key(rp.x[i], rp.y[i]); let g = grid.get(k); if (!g) grid.set(k, g = []); g.push(rp.x[i], rp.y[i], rp.xcap[i]); } }
        const wg = new Map(); // 本輪各點基準寬（g）：支流端不得比節點上被夾窄的其他臂寬
        for (let ci = 0; ci < rps.length; ci++) { const rp = rps[ci]; for (let i = 0; i < rp.x.length; i += 2) { const k = key(rp.x[i], rp.y[i]); let g = wg.get(k); if (!g) wg.set(k, g = []); g.push(ci, rp.x[i], rp.y[i], rp.g[i]); } }
        for (let ci = 0; ci < rps.length; ci++) {
            const rp = rps[ci], n = rp.x.length; if (rp.closed || n < 4) continue;
            for (let e = 0; e < 2; e++) {
                if ((e ? rp.k1 : rp.k0) !== 'junc') continue;
                const ie = e ? n - 1 : 0, px = rp.x[ie], py = rp.y[ie]; let v = 99;
                for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const g = grid.get(key(px + dx, py + dy)); if (g) for (let q = 0; q < g.length; q += 3) if (Math.hypot(g[q] - px, g[q + 1] - py) < 0.6) v = Math.min(v, g[q + 2]); }
                { let wv = 99, wself = rp.g[ie]; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const g = wg.get(key(px + dx, py + dy)); if (g) for (let q = 0; q < g.length; q += 4) if (g[q] !== ci && Math.hypot(g[q + 1] - px, g[q + 2] - py) < 0.9) wv = Math.min(wv, g[q + 3]); } if (wv < wself * 0.98) v = Math.min(v, Math.max(wv, 0.6 * RIV_HMIN / KH)); }
                if (v >= 99) continue;
                if (!rp.xcap) rp.xcap = new Float64Array(n).fill(99);
                for (let q = 0; q <= NP && q < n; q++) { const i = e ? n - 1 - q : q; if (v < rp.xcap[i] - 1e-4) { rp.xcap[i] = v; recd = true; } }
            }
        }
    }
    return recd;
}
// v1.0.78：匯流端（junc）若端點落在「另一條河帶」之內（河帶很寬，非併過的節點也常如此）就不淡出（寬度已由 riverWidths 對齊），否則 1.2 格淡出（水池貼圖蓋住端點，不留半透明鈍端）。
function junctionFades(rps) {
    // v1.0.80：河變細後兩條等寬臂常「互相認為對方蓋住自己」（舊版依序就地淡出 → 後處理的臂看到的是尚未淡出的 alpha，結果兩臂都不淡出，另一條臂的端點卻已淡出 → 鈍端）。
    // 改成不動點迭代：所有 junc 端先假設「被蓋住（不淡出）」，逐端用「預測 alpha（含他臂尚未被蓋住的端點淡出）」重判；只會 true → false，直到穩定，最後才一次套用淡出。
    let grid = null; const CS = 8, key = (x, y) => ((x / CS) | 0) * 100000 + ((y / CS) | 0);
    const flag = new Map(), ends = []; // flag: ci * 2 + e → 該 junc 端是否被蓋住（不淡出）
    for (let ci = 0; ci < rps.length; ci++) for (let e = 0; e < 2; e++) if ((e === 0 ? rps[ci].k0 : rps[ci].k1) === 'junc') { ends.push([ci, e]); flag.set(ci * 2 + e, true); }
    if (!ends.length) return;
    const fac = (o, oi, j) => { // 他臂在點 j 的預測淡出係數（只算「判定為未蓋住」的 junc 端）
        let f = 1;
        for (let e2 = 0; e2 < 2; e2++) if ((e2 === 0 ? o.k0 : o.k1) === 'junc' && flag.get(oi * 2 + e2) === false) f *= sm01(0, 1.2, e2 === 0 ? o.s[j] : o.L - o.s[j]);
        return f;
    };
    const evalEnd = (ci, e) => {
        const rp = rps[ci], n = rp.x.length;
        const ie = e === 0 ? 0 : n - 1, px = rp.x[ie], py = rp.y[ie], hw = RIV_VIS * RIV_HQ * rp.w[ie];
        let covered = false; // v1.0.79：只認幾何（端點在另一條河帶的半寬內）；河變窄後 thruNodes 旗標的「穿過河」中心線可能離端點超過半寬 → 不能只靠旗標
        if (!grid) { grid = new Map(); for (let cj = 0; cj < rps.length; cj++) { const o = rps[cj]; if (o.closed) continue; for (let i = 0; i < o.x.length; i++) { if (o.s[i] < 0.5 || o.L - o.s[i] < 0.5 || o.a[i] < 0.9) continue; const k = key(o.x[i], o.y[i]); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(cj, i); } } }
        const cx = (px / CS) | 0, cy = (py / CS) | 0;
        for (let dx = -1; dx <= 1 && !covered; dx++) for (let dy = -1; dy <= 1 && !covered; dy++) {
            const a = grid.get((cx + dx) * 100000 + (cy + dy)); if (!a) continue;
            for (let q = 0; q < a.length; q += 2) { if (a[q] === ci) continue; const o = rps[a[q]], j = a[q + 1], ho = RIV_VIS * RIV_HQ * o.w[j]; if (ho >= 0.8 * hw && Math.hypot(o.x[j] - px, o.y[j] - py) < Math.max(0.45, 0.9 * ho) && fac(o, a[q], j) >= 0.9) { covered = true; break; } }
        }
        if (covered && rp.cov && rp.cov[e]) { // 旗標說被幹流蓋住，但保護土地把幹流夾得比這條臂窄很多（< 0.8 倍）→ 臂端會凸出鈍端，改成淡出
            let near = false, ok = false;
            for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const a = grid.get((cx + dx) * 100000 + (cy + dy)); if (!a) continue; for (let q = 0; q < a.length; q += 2) { if (a[q] === ci) continue; const o = rps[a[q]], j = a[q + 1]; if (Math.hypot(o.x[j] - px, o.y[j] - py) < 0.9) { near = true; if (RIV_VIS * RIV_HQ * o.w[j] >= 0.8 * hw) ok = true; } } }
            if (near && !ok) covered = false;
        }
        return covered;
    };
    for (let it = 0, ch = true; ch && it < 20; it++) {
        ch = false;
        for (const [ci, e] of ends) { const k = ci * 2 + e; if (flag.get(k) && !evalEnd(ci, e)) { flag.set(k, false); ch = true; } }
    }
    for (const [ci, e] of ends) {
        if (flag.get(ci * 2 + e)) continue;
        const rp = rps[ci], n = rp.x.length;
        for (let i = 0; i < n; i++) { const d = e === 0 ? rp.s[i] : rp.L - rp.s[i]; if (d < 1.2) rp.a[i] *= sm01(0, 1.2, d); }
    }
}
// v1.0.92（28）：惰性比對。無關河段的寬度 / 中心線會因「全域 clampProtected 迭代次數 0 ↔ ≥1」切換而改變（遠處鏈、不在 invalidateRiverNear 的範圍 / 連通閉包內）→ 遠處已快取的分塊與新河網不符。
// invalidateRiverNear 只暫存舊河網（_prevRiverNet），新河網建好後在這裡逐鏈比對（id、點數、逐點 x/y/w/g/a）：有變的鏈在「舊 + 新」byChunk 的 pieces / fronts / 岸石所在分塊都銷毀；鏈數 / id / 點數變了 → 所有河分塊都銷毀。
// 冪等：比對後 _prevRiverNet = null；重複建網沒有舊網 → 不動作；已不在 terrainChunks 的鍵略過（不重複銷毀）。純幾何比對，不改任何生成。
function riverLazyDiff() {
    const prev = _prevRiverNet; _prevRiverNet = null;
    if (!prev || !riverNet || prev === riverNet) return 0;
    const cur = riverNet, keys = new Set(), PF = ['x', 'y', 'w', 'g', 'a'];
    const addChain = (rn, rp) => { for (const [key, b] of rn.byChunk) { let m = false; for (let i = 0; i < b.pieces.length && !m; i++) if (b.pieces[i][0] === rp) m = true; for (let i = 0; i < b.fronts.length && !m; i++) if (b.fronts[i][2].rp === rp) m = true; if (m) keys.add(key); } const st = riverStones(rp); for (let i = 0; i < st.length; i++) keys.add(riverChunkKey(st[i][0], st[i][1])); };
    let all = prev.chains.length !== cur.chains.length;
    const pid = new Map(); if (!all) { for (const rp of prev.chains) pid.set(rp.id, rp); if (pid.size !== prev.chains.length) all = true; }
    if (!all) for (const rp of cur.chains) {
        const o = pid.get(rp.id); if (!o || o.x.length !== rp.x.length) { all = true; break; }
        let same = true;
        for (let f = 0; f < PF.length && same; f++) { const A = o[PF[f]], B = rp[PF[f]]; if (!A || !B) { if (A !== B) same = false; continue; } for (let i = 0; i < B.length; i++) if (A[i] !== B[i]) { same = false; break; } }
        if (!same) { addChain(prev, o); addChain(cur, rp); }
    }
    if (all) { for (const k of prev.byChunk.keys()) keys.add(k); for (const k of cur.byChunk.keys()) keys.add(k); }
    if (!keys.size || typeof terrainChunks === 'undefined') return 0; // 單元測試只切 buildRiverNet（沒有分塊）→ 略過
    let n = 0;
    for (const key of keys) {
        const ch = terrainChunks.get(key); if (!ch) continue;
        destroyChunk(ch); terrainChunks.delete(key); const vi = terrainVisible.indexOf(ch); if (vi >= 0) terrainVisible.splice(vi, 1); n++;
    }
    if (n) { terrainViewKey = ''; terrainSelKey = ''; tileViewDirty = true; terrainEpoch++; }
    return n;
}
function buildRiverNet(geomOnly) { // geomOnly：只回傳最終河幾何 rps（不建分塊 / 岸石 / 出水段，不設 riverNet；供河谷用，不依賴山精靈）
    const G = gridSize, tiles = new Set(), list = [];
    _riverProt = new Uint8Array(G * G); // 受保護格（見 RIV_BIG 註解）：已解鎖且非 山 / 河 / 瀑布 / 海；起始區 9x9 一律保護（已解鎖，這裡再保險）。v1.0.82：與河格清單同一趟掃描（整張圖掃描很貴，建網每次兩趟：河谷 + 正式）
    for (let y = 0; y < G; y++) {
        let row = mapData[y];
        for (let x = 0; x < G; x++) { let t = row[x], st = t.status; if (st === -3 || st === -4) { tiles.add(y * G + x); list.push(y * G + x); } else if (t.unlocked && st !== -2 && st !== -7 && st !== -8) _riverProt[y * G + x] = 1; } // list = (y,x) 列優先
    }
    const nbrs = (k) => { // 4 鄰河流格，順序 (x,y-1) (x-1,y) (x+1,y) (x,y+1) = 依 (y,x) 排序
        let x = k % G, r = [];
        if (tiles.has(k - G)) r.push(k - G);
        if (x > 0 && tiles.has(k - 1)) r.push(k - 1);
        if (x < G - 1 && tiles.has(k + 1)) r.push(k + 1);
        if (tiles.has(k + G)) r.push(k + G);
        return r;
    };
    const exts = (k) => { // 延伸臂：瀑布→山側邊中點（NE 優先）；海：4 鄰海格中取第一個（NE SE SW NW 順序，每格最多 1 條）
        let x = k % G, y = (k / G) | 0, res = [];
        if (mapData[y][x].status === -4) {
            if (y > 0 && mapData[y - 1][x].status === -2) res.push({ k: 'fall', p: [[x, y - 0.5]] });
            else if (x > 0 && mapData[y][x - 1].status === -2) res.push({ k: 'fall', p: [[x - 0.5, y]] });
        }
        for (let e = 0; e < 4; e++) {
            let dx = T_EDGE[e][0], dy = T_EDGE[e][1], nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < G && ny < G) { let s = mapData[ny][nx].status; if (s === -7 || s === -8) { res.push({ k: 'sea', p: [[x + dx * 0.5, y + dy * 0.5], [x + dx * SEA_EXT, y + dy * SEA_EXT]] }); break; } }
        }
        return res;
    };
    // 節點 = 河流鄰格數 != 2，或有延伸臂（臂數 = 鄰格 + 延伸臂 != 2）：度數 2 的海岸格不再被主河帶「穿過」
    const isNode = (k) => nbrs(k).length !== 2 || exts(k).length > 0;
    const endKind = (nb, ex) => { let arms = nb + ex; return arms >= 3 ? 'junc' : arms <= 1 ? 'dead' : 'fuse'; };
    let chains = [], used = new Set(), walked = new Set(), GG = G * G, poolList = [];
    for (let li = 0; li < list.length; li++) {
        let n = list[li]; if (!isNode(n)) continue;
        walked.add(n);
        let nb0 = nbrs(n);
        for (let mi = 0; mi < nb0.length; mi++) {
            let m = nb0[mi]; if (used.has(n * GG + m)) continue;
            let path = [n, m], prev = n, cur = m;
            while (!isNode(cur)) { let nx = nbrs(cur).filter(t => t !== prev)[0]; prev = cur; cur = nx; path.push(cur); }
            used.add(n * GG + m); used.add(cur * GG + prev);
            for (let i = 0; i < path.length; i++) walked.add(path[i]);
            let pts = path.map(k => [k % G, (k / G) | 0]), kinds = [null, null];
            for (let end = 0; end < 2; end++) {
                let t = end === 0 ? path[0] : path[path.length - 1], ex = exts(t), kind = endKind(nbrs(t).length, ex.length);
                if (kind === 'fuse') { kind = ex[0].k; pts = end === 0 ? ex[0].p.slice().reverse().concat(pts) : pts.concat(ex[0].p); } // 恰 1 河 + 1 延伸：接成同一條鏈
                kinds[end] = kind;
            }
            chains.push({ pts, k0: kinds[0], k1: kinds[1], id: path[0], closed: false, n0: path[0], n1: path[path.length - 1] });
        }
    }
    // v1.0.77：匯流點把「最共線的兩條臂」併成同一條穿過節點的河帶（支流的端點則落在這條幹流河帶之內，不再有 5x 寬的兩個鈍端在節點互相半透明重疊 → 碎片 / 斷裂感）。
    // 節點 >= 3 臂時（4 鄰格）必有一對相反的臂，除非其中有延伸臂（瀑布 / 海，另成短鏈，不併）。被併過的節點記入 thruNodes，支流端（junc）在這些節點不淡出。
    const thruNodes = new Set();
    for (let pass = 0; pass < 8; pass++) {
        let ends = new Map(), merged = false; // 節點 → [{ci, e}]
        for (let ci = 0; ci < chains.length; ci++) {
            let c = chains[ci]; if (c.dead || c.n0 === undefined) continue;
            if (c.k0 === 'junc') { let a = ends.get(c.n0); if (!a) ends.set(c.n0, a = []); a.push({ ci, e: 0 }); }
            if (c.k1 === 'junc') { let a = ends.get(c.n1); if (!a) ends.set(c.n1, a = []); a.push({ ci, e: 1 }); }
        }
        for (let [node, arr] of ends) {
            if (arr.length < 3 && !(nbrs(node).length + exts(node).length >= 3)) continue;
            const dirOf = (m) => { let c = chains[m.ci], pts = c.pts, a = m.e === 0 ? pts[0] : pts[pts.length - 1], b = m.e === 0 ? pts[1] : pts[pts.length - 2]; return [b[0] - a[0], b[1] - a[1]]; };
            for (let i = 0; i < arr.length; i++) {
                let mi = arr[i]; if (!mi || chains[mi.ci].dead) continue;
                for (let j = i + 1; j < arr.length; j++) {
                    let mj = arr[j]; if (!mj || chains[mj.ci].dead || mj.ci === mi.ci) continue;
                    let di = dirOf(mi), dj = dirOf(mj), dot = (di[0] * dj[0] + di[1] * dj[1]) / ((Math.hypot(di[0], di[1]) * Math.hypot(dj[0], dj[1])) || 1);
                    if (dot > -0.99) continue;
                    let A = chains[mi.ci], B = chains[mj.ci];
                    let pa = mi.e === 1 ? A.pts.slice() : A.pts.slice().reverse(), kA = mi.e === 1 ? A.k0 : A.k1, nA = mi.e === 1 ? A.n0 : A.n1;
                    let pb = mj.e === 0 ? B.pts.slice() : B.pts.slice().reverse(), kB = mj.e === 0 ? B.k1 : B.k0, nB = mj.e === 0 ? B.n1 : B.n0;
                    let ndA = (A.nodes || []).map(j => mi.e === 1 ? j : A.pts.length - 1 - j), ndB = (B.nodes || []).map(j => (mj.e === 0 ? j : B.pts.length - 1 - j) + pa.length - 1); // 穿過節點在鏈路徑點的索引（riverWidths 依此把鏈切成上下游臂）
                    chains.push({ pts: pa.concat(pb.slice(1)), k0: kA, k1: kB, id: A.id, closed: false, n0: nA, n1: nB, nodes: ndA.concat([pa.length - 1], ndB) });
                    A.dead = true; B.dead = true; thruNodes.add(node); merged = true; arr[i] = arr[j] = null; break;
                }
            }
        }
        if (!merged) break;
        chains = chains.filter(c => !c.dead);
    }
    for (let li = 0; li < list.length; li++) { // 孤立河流格（無河流鄰格）：沿延伸臂的短帶（兩端收口），完全沒有臂 → 水池
        let t = list[li]; if (nbrs(t).length) continue;
        let ex = exts(t), x = t % G, y = (t / G) | 0;
        if (!ex.length) { poolList.push(t); continue; }
        let pts = [[x, y]], k0 = 'dead', k1 = 'dead';
        if (ex[0].k === 'fall') { pts = ex[0].p.concat(pts); k0 = 'fall'; ex = ex.slice(1); }
        if (ex.length) { pts = pts.concat(ex[0].p); k1 = ex[0].k; }
        chains.push({ pts, k0, k1, id: t + 23, closed: false });
    }
    for (let li = 0; li < list.length; li++) { // v1.0.77：死端（只有 1 條河臂、非瀑布、不碰海）收成小池塘（水池貼圖蓋住河尾）→ 不再像憑空逐漸變尖；新生成的地圖由 extendDeadRivers 延伸到海 / 他河，只剩無路可延伸（或舊存檔還原延伸）的少數死端
        let t = list[li]; if (nbrs(t).length === 1 && exts(t).length === 0) poolList.push(t);
    }
    for (let li = 0; li < list.length; li++) { // 閉合環：所有格度數皆為 2、從任何節點都走不到
        let t = list[li]; if (walked.has(t) || isNode(t)) continue;
        let path = [t], prev = t, cur = nbrs(t)[0];
        while (cur !== t) { path.push(cur); let nx = nbrs(cur).filter(q => q !== prev)[0]; prev = cur; cur = nx; }
        for (let i = 0; i < path.length; i++) walked.add(path[i]);
        chains.push({ pts: path.map(k => [k % G, (k / G) | 0]), k0: null, k1: null, id: t + 19, closed: true });
    }
    for (let li = 0; li < list.length; li++) { // 匯流點：>= 3 臂 → 水池 + 延伸臂短鏈（中心 → 延伸）
        let t = list[li], ex = exts(t); if (nbrs(t).length + ex.length < 3) continue;
        poolList.push(t); let x = t % G, y = (t / G) | 0;
        for (let i = 0; i < ex.length; i++) {
            if (ex[i].k === 'fall') chains.push({ pts: [ex[i].p[0], [x, y]], k0: 'fall', k1: 'junc', id: t + 7, closed: false });
            else chains.push({ pts: [[x, y]].concat(ex[i].p), k0: 'junc', k1: 'sea', id: t + 13, closed: false });
        }
    }
    for (let ci = 0; ci < chains.length; ci++) { // 匯流端是否落在「穿過」的幹流河帶內（含瀑布 / 入海短鏈的 junc 端）
        let c = chains[ci], p = c.pts, a = p[0], b = p[p.length - 1];
        c.cov0 = c.k0 === 'junc' && thruNodes.has(a[1] * G + a[0]); c.cov1 = c.k1 === 'junc' && thruNodes.has(b[1] * G + b[0]);
    }
    const flow = riverFlow(list, nbrs, (k) => { let x = k % G, y = (k / G) | 0; for (let e = 0; e < 4; e++) { let nx = x + T_EDGE[e][0], ny = y + T_EDGE[e][1]; if (nx >= 0 && ny >= 0 && nx < G && ny < G) { let s = mapData[ny][nx].status; if (s === -7 || s === -8) return true; } } return false; },
        (k) => { let x = k % G, y = (k / G) | 0; return mapData[y][x].status === -4 && ((y > 0 && mapData[y - 1][x].status === -2) || (x > 0 && mapData[y][x - 1].status === -2)); });
    for (let y = centerGrid - START_HALF + 1; y <= centerGrid + START_HALF; y++) for (let x = centerGrid - START_HALF + 1; x <= centerGrid + START_HALF; x++) _riverProt[y * G + x] = 1;
    { const CW = (G + 7) >> 3; _riverProtCell = new Uint8Array(CW * CW); for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) if (_riverProt[y * G + x]) _riverProtCell[(y >> 3) * CW + (x >> 3)] = 1; }
    let byChunk = new Map();
    const bucket = (key) => { let b = byChunk.get(key); if (!b) { b = { pieces: [], decals: [], fronts: [], bb: { x0: 1e18, x1: -1e18, y0: 1e18, y1: -1e18 } }; byChunk.set(key, b); } return b; };
    // v1.0.77：分塊的河帶螢幕外框（頂點實際位置）：5x 河帶 / 出水段的頂點可離開所屬分塊數百 px，分塊選取要用它（見 updateTerrainChunks），否則河在分塊邊界被切掉 / 平移時突然冒出
    const boxAdd = (b, pc, i0, i1) => { let bb = b.bb; for (let i = i0; i <= i1; i++) { let h = RIV_HQ * (pc.wr || pc.w)[i] * 1.6; for (let sd = -1; sd <= 1; sd += 2) { let gx = pc.x[i] + sd * pc.nx[i] * h, gy = pc.y[i] + sd * pc.ny[i] * h, X = offsetX + (gx - gy) * halfWidth, Y = offsetY + halfHeight + (gx + gy) * halfHeight; if (X < bb.x0) bb.x0 = X; if (X > bb.x1) bb.x1 = X; if (Y < bb.y0) bb.y0 = Y; if (Y > bb.y1) bb.y1 = Y; } } };
    // v1.0.82：河幾何（rps）只依賴河格 / 瀑布方向 / 受保護格 → 以簽章快取：generateNewMap 內的 geomOnly 建一次（河谷用），其後第一次完整建網若簽章相同就直接沿用（省掉一整輪平滑 / 蜿蜒 / 寬度 / 夾制）；用過即清空（只用一次）
    let sig = list.length | 0; for (let i = 0; i < list.length; i++) { const k = list[i]; sig = (Math.imul(sig, 31) + k * 2 + (mapData[(k / G) | 0][k % G].status === -4 ? 1 : 0)) | 0; } for (let i = 0; i < G * G; i++) if (_riverProt[i]) sig = (Math.imul(sig, 31) + i) | 0;
    let rps; const cached = _rvGeom && _rvGeom.sig === sig ? _rvGeom : null;
    if (cached) { rps = cached.rps; if (!geomOnly) _rvGeom = null; } else {
        rps = [];
        for (let ci = 0; ci < chains.length; ci++) {
            rps.push(ropePointData(chains[ci], tiles));
        }
        riverWidths(rps, chains, flow, G); // v1.0.78：流量寬度 / 單調 / 匯流 / 保護土地平移
        { // v1.0.78：以最終幾何（含端點加寬 / 最後的中心線調整）夾制保護格。第一輪只量「哪些點放不下」→ 當上限餵回 riverWidths 重算（上限沿上游傳遞，單調不變），第二輪再夾一次保底。
            const snap = rps.map(rp => ({ x: Float64Array.from(rp.x), y: Float64Array.from(rp.y), x0: rp.x0 && Float64Array.from(rp.x0), y0: rp.y0 && Float64Array.from(rp.y0), a: Float64Array.from(rp.a) }));
            let again = clampProtected(rps, true);
            for (let it = 0; again && it < 12; it++) { // 上限只會變小：直到不再有新的收緊（定點）或最多 12 輪重算（最後一輪不再記錄，直接以夾制結果為準）
                for (let ci = 0; ci < rps.length; ci++) { const rp = rps[ci], sn = snap[ci]; rp.x = Float64Array.from(sn.x); rp.y = Float64Array.from(sn.y); rp.x0 = sn.x0 && Float64Array.from(sn.x0); rp.y0 = sn.y0 && Float64Array.from(sn.y0); rp.a = Float64Array.from(sn.a); rp.w = new Float64Array(rp.wf); rp.g = new Float64Array(rp.x.length).fill(1); }
                riverWidths(rps, chains, flow, G); again = clampProtected(rps, it < 11);
            }
            for (let ci = 0; ci < rps.length; ci++) rps[ci].xcap = null;
        }
    junctionFades(rps);
    if (geomOnly) _rvGeom = { sig, rps };
    }
    if (geomOnly) { _riverProt = null; _riverProtCell = null; return rps; }
    for (let ci = 0; ci < chains.length; ci++) {
        let rp = rps[ci];
        { const c = chains[ci], pts = c.pts, nk = []; // v1.0.92：這條鏈的「節點」tile key（穿過節點 + 匯流端 junc）：riverWidths 的寬度 / 上限沿節點在鏈之間傳遞 → invalidateRiverNear 以共用節點做連通閉包（重複建網結果相同）
            const addK = (j) => { const q = pts[j]; if (q && (q[0] | 0) === q[0] && (q[1] | 0) === q[1]) { const k = q[1] * G + q[0]; if (nk.indexOf(k) < 0) nk.push(k); } };
            if (!c.closed) { for (const j of (c.nodes || [])) if (j > 0 && j < pts.length - 1) addK(j); if (c.k0 === 'junc') addK(0); if (c.k1 === 'junc') addK(pts.length - 1); }
            rp.nk = nk; }
        let n = rp.x.length, a = 0;
        while (a < n) { // 依分塊切段：[a..e] 為同塊的連續點，片段含下一塊的第一點（共用邊界點；每個線段只屬一片）
            let key = riverChunkKey(rp.x[a], rp.y[a]), e = a;
            while (e + 1 < n && riverChunkKey(rp.x[e + 1], rp.y[e + 1]) === key) e++;
            let last = Math.min(e + 1, n - 1);
            if (last > a) { let bk = bucket(key); bk.pieces.push([rp, a, last]); boxAdd(bk, rp, a, last); }
            a = e + 1;
        }
        let st = riverStones(rp);
        for (let i = 0; i < st.length; i++) bucket(riverChunkKey(st[i][0], st[i][1])).decals.push(st[i]);
        let fp = frontPieces(rp);
        for (let i = 0; i < fp.length; i++) { let bk = bucket(((fp[i][1] / TCHUNK) | 0) * 1000 + ((fp[i][0] / TCHUNK) | 0)); bk.fronts.push(fp[i]); boxAdd(bk, fp[i][2], 0, fp[i][2].x.length - 1); }
    }
    _riverProt = null; _riverProtCell = null;
    poolList.sort((p, q) => p - q);
    riverNet = { chains: rps, byChunk, pools: new Set(poolList) };
    riverLazyDiff();
}
// v1.0.82：彎道內側偏移上限。pc.kin[i] = 該點彎道「內側」（+1 / -1 = 法線方向；0 = 近直線）、pc.kcap[i] = 該側最大偏移（格）= 1.0 * 曲率半徑（取 ±4 點的最小值）。偏移曲線在內側超過曲率半徑就會自交（尖銳彎內出現暗色小楔）。
// 曲率由 ±2 點弦角度 / 弧長估計；只依整條鏈的點（與分片 / 分塊無關）→ 相鄰分片在共用點上偏移完全相同。
function bendCap(pc) {
    const n = pc.x.length, B = 5, raw = new Float64Array(n).fill(1e9), kin = new Int8Array(n), cap = new Float64Array(n);
    for (let i = B; i < n - B; i++) { // 弦基線 ±B 點（~±0.8 格）：只看真正的彎，不被點間小抖動左右
        const t1x = pc.x[i] - pc.x[i - B], t1y = pc.y[i] - pc.y[i - B], t2x = pc.x[i + B] - pc.x[i], t2y = pc.y[i + B] - pc.y[i], l1 = Math.hypot(t1x, t1y), l2 = Math.hypot(t2x, t2y);
        if (l1 < 1e-9 || l2 < 1e-9) continue;
        const k = Math.atan2(t1x * t2y - t1y * t2x, t1x * t2x + t1y * t2y) / (0.5 * (l1 + l2)); // 帶號曲率（x,y 座標、逆時針為正）；圓心在 p - n / k（n = (ty, -tx)）→ k > 0 時內側 = -n 側
        if (Math.abs(k) < 1e-6) continue; raw[i] = 1.0 / Math.abs(k); kin[i] = k > 0 ? -1 : 1;
    }
    const W = 3; // 再取 ±W 點的最小值（上限只往小收，一路連續）
    for (let i = 0; i < n; i++) { let m = 1e9; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) if (raw[j] < m) m = raw[j]; cap[i] = m; if (!kin[i]) { let b = 0, bj = 1e9; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) if (kin[j] && raw[j] < bj) { bj = raw[j]; b = kin[j]; } kin[i] = b; } }
    pc.kcap = cap; pc.kin = kin;
}
// 一片 Rope：頂點在世界座標（地面→等角投影後，Rope 放在自己包圍盒左上，頂點相對之）；兩條共用同一全域點的 Rope 頂點完全相同 → 無接縫
// pc = { x, y, nx, ny, w, u, a }（陣列），點範圍 [i0, i1]；depth 見呼叫端
function makeRopePiece(pc, i0, i1, depth, tint, maskOut, wmul, wadd, amul, band, bin) { // v1.0.81：wmul / wadd / amul = 岸（濕土 / 陰影）帶用：外緣半寬 = RIV_HQ * w * wmul + wadd（格）、透明度 * amul；band = +1 / -1：只畫該側的「側帶」（內緣 = RIV_HQ * w * bin；不蓋住水面中央 → 與相鄰分片的水面前後順序無關，沒有接縫線） // tint：頂點色（Rope 沒有 setTint；3.60 只有 setColors，且它會把 dirty 設為 true → 直接寫 rope.colors）
    let n = i1 - i0 + 1, wv = new Float64Array(n * 4), mnx = 1e18, mny = 1e18, mxx = -1e18, mxy = -1e18;
    for (let j = 0; j < n; j++) {
        let i = i0 + j, h = RIV_HQ * pc.w[i] * (wmul || 1) + (wadd || 0);
        for (let sd = 0; sd < 2; sd++) { // sd 0 = 頂邊 (+法線)，1 = 底邊
            let sg = band ? band : sd === 0 ? 1 : -1, hh = band && sd === 1 ? RIV_HQ * pc.w[i] * bin : h;
            if (band && sd === 0) { if (pc.kin === undefined) bendCap(pc); if (pc.kin[i] === sg && hh > pc.kcap[i]) hh = Math.max(pc.kcap[i], RIV_HQ * pc.w[i] * bin + 0.03); } // v1.0.82：彎道內側的偏移不得超過曲率半徑（否則偏移曲線自交 → 岸帶 / 陰影多邊形在彎內出現暗色小楔 / 尖刺）
            const gx = pc.x[i] + sg * pc.nx[i] * hh, gy = pc.y[i] + sg * pc.ny[i] * hh;
            let X = offsetX + (gx - gy) * halfWidth, Y = offsetY + halfHeight + (gx + gy) * halfHeight;
            wv[j * 4 + sd * 2] = X; wv[j * 4 + sd * 2 + 1] = Y;
            if (X < mnx) mnx = X; if (X > mxx) mxx = X; if (Y < mny) mny = Y; if (Y > mxy) mxy = Y;
        }
    }
    let pts = []; for (let j = 0; j < n; j++) pts.push({ x: 0, y: 0 });
    let rope = selfRef.add.rope(mnx, mny, 'px_terrain', 'riv_strip', pts, true);
    try { // 任何一步丟例外都要把這條 Rope 銷毀（呼叫端尚未登記它）
        rope.setDepth(depth);
        let fr = rope.frame, du = fr.u1 - fr.u0;
        for (let j = 0; j < n; j++) {
            let i = i0 + j, U = fr.u0 + du * (1 + pc.u[i] * 510) / 512; // 內縮 1 貼圖像素，避免鏡像折返處取樣到相鄰格
            for (let q = 0; q < 4; q++) rope.vertices[j * 4 + q] = wv[j * 4 + q] - (q & 1 ? mny : mnx);
            rope.uv[j * 4] = U; rope.uv[j * 4 + 1] = fr.v0; rope.uv[j * 4 + 2] = U; rope.uv[j * 4 + 3] = fr.v1;
            rope.alphas[j * 2] = rope.alphas[j * 2 + 1] = pc.a[i] * (amul === undefined ? 1 : amul);
            if (tint !== undefined && rope.colors) rope.colors[j * 2] = rope.colors[j * 2 + 1] = tint;
        }
        rope.dirty = false; // 之後不可再 setPoints / setColors / 設 dirty，否則 Phaser 會用 points 覆蓋頂點與 UV
        rope.setSize(Math.max(1, mxx - mnx), Math.max(1, mxy - mny)); rope.originX = 0; rope.originY = 0; // 供剔除用的包圍盒
        if (maskOut) { let al = new Float64Array(n); for (let j = 0; j < n; j++) al[j] = pc.a[i0 + j] * (amul === undefined ? 1 : amul); maskOut.push(makeRopeMask(rope, wv, n, al, 3)); }
    } catch (e) { rope.destroy(); throw e; }
    return rope;
}
// ---- v1.0.76：被保護土地 / 建築「遮罩」：把 Rope 的頂點螢幕座標反推回地面格座標，落在（或其前方鄰格有）已解鎖土地 / 起始區 / 建築佔地者透明度壓成 0（沿河帶方向羽化 feather 個頂點）。
// 用於：瀑布上游河道（畫在崖頂，螢幕位置對應的地面可能有建築）與被抬高到山精靈之上的出水段。幾何建一次；之後只在建築 / 解鎖改變時（定時檢查）改 rope.alphas。
const MASK_OFFS = [[0, 0], [1, 0], [0, 1], [1, 1], [2, 2]]; // 建築精靈往螢幕上方長 → 頂點所在格 V 會被 V+(1,1)、V+(2,2) 的建築蓋到
function isProtTile(x, y) { // 已解鎖且非 山 / 河 / 瀑布 / 海 的格，或起始區 9x9
    if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return false;
    if (inStart(x, y)) return true;
    let t = mapData[y][x], st = t.status;
    return !!t.unlocked && st !== -2 && st !== -3 && st !== -4 && st !== -7 && st !== -8;
}
const _occSet = new Set();
function buildOccSet() { // 建築佔地：溫泉（含 3x3 保留區）+ 所有裝飾
    _occSet.clear(); const G = gridSize;
    for (let i = 0; i < pools.length; i++) { let p = pools[i]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) _occSet.add((p.gridY + dy) * G + p.gridX + dx); }
    for (let i = 0; i < decors.length; i++) _occSet.add(decors[i].gy * G + decors[i].gx);
    return _occSet;
}
function maskBlocked(gx, gy, occ, full) { // full=true（上游河道：畫在崖頂，螢幕位置與地面無關）：受保護格也檢查「前方」偏移格；false（出水段：本來就在地面格上，寬度已避開受保護格）：只檢查頂點所在格是否受保護，但建築仍檢查完整偏移
    let tx = Math.floor(gx + 0.5), ty = Math.floor(gy + 0.5);
    if (!full && isProtTile(tx, ty)) return true;
    for (let k = 0; k < MASK_OFFS.length; k++) { let x = tx + MASK_OFFS[k][0], y = ty + MASK_OFFS[k][1]; if ((full && isProtTile(x, y)) || occ.has(y * gridSize + x)) return true; }
    return false;
}
function makeRopeMask(rope, wv, n, al, feather, full) { // wv：n*4 世界（螢幕）座標（頂 x,y、底 x,y）；al：n 個基底透明度
    let m = { rope, n, feather, full: !!full, base: new Float32Array(n * 2), gx: new Float32Array(n * 2), gy: new Float32Array(n * 2), f: new Float32Array(n), key: -1 };
    for (let j = 0; j < n; j++) for (let sd = 0; sd < 2; sd++) {
        let X = wv[j * 4 + sd * 2], Y = wv[j * 4 + sd * 2 + 1], u = (X - offsetX) / halfWidth, v = (Y - offsetY - halfHeight) / halfHeight, k = j * 2 + sd;
        m.base[k] = al[j]; m.gx[k] = (u + v) / 2; m.gy[k] = (v - u) / 2;
    }
    return m;
}
function applyRopeMask(m, occ) {
    let n = m.n, F = m.feather, f = m.f, al = m.rope.alphas;
    for (let sd = 0; sd < 2; sd++) {
        for (let j = 0; j < n; j++) { let k = j * 2 + sd; f[j] = (m.base[k] > 0 && maskBlocked(m.gx[k], m.gy[k], occ, m.full)) ? 0 : 1; }
        for (let j = 0; j < n; j++) { // 羽化：取 ±F 頂點內的最小值再線性收（0 → 1 約 F 個頂點）
            let mn = 1, dm = F + 1; for (let q = Math.max(0, j - F); q <= Math.min(n - 1, j + F); q++) if (f[q] < 1) { let dq = Math.abs(q - j); if (dq < dm) dm = dq; }
            mn = dm > F ? 1 : dm / (F + 1); al[j * 2 + sd] = m.base[j * 2 + sd] * mn;
        }
    }
}
// 定時（每 0.5 秒）重算：建築 / 解鎖改變後河面自動讓開。visibleMasks 由呼叫端給（可見分塊的出水段 + 啟用中的上游河道）
let _maskT = -1e9;
function refreshMasks(time, force) {
    if (!force && time - _maskT < 500) return;
    _maskT = time; let occ = buildOccSet();
    for (let c = 0; c < terrainVisible.length; c++) { let ms = terrainVisible[c].masks; if (ms) for (let i = 0; i < ms.length; i++) applyRopeMask(ms[i], occ); }
    for (let i = 0; i < activeUps.length; i++) { let e = activeUps[i]; for (let q = 0; q < e.masks.length; q++) applyRopeMask(e.masks[q], occ); updateUpRocks(e, occ); }
}

// ---- v1.0.76：河面動態層（白浪 / 岸邊泡沫 / 瀑布上游河道）。都是「Rope + 貼圖 u 捲動」：建一次幾何，之後每幀只改 uv 的 u（無新配置）----
function makeStripRope(texKey, frameName, wv, n, al, depth, tint, maskOut) { // wv：n*4（頂 x,y、底 x,y；世界像素）；al：n 個頂點透明度。uv 的 u 由 setStripU 填
    let mnx = 1e18, mny = 1e18, mxx = -1e18, mxy = -1e18;
    for (let j = 0; j < n; j++) for (let q = 0; q < 4; q += 2) { let X = wv[j * 4 + q], Y = wv[j * 4 + q + 1]; if (X < mnx) mnx = X; if (X > mxx) mxx = X; if (Y < mny) mny = Y; if (Y > mxy) mxy = Y; }
    let pts = []; for (let j = 0; j < n; j++) pts.push({ x: 0, y: 0 });
    let rope = selfRef.add.rope(mnx, mny, texKey, frameName, pts, true);
    try {
        rope.setDepth(depth);
        let fr = rope.frame;
        for (let j = 0; j < n; j++) {
            for (let q = 0; q < 4; q++) rope.vertices[j * 4 + q] = wv[j * 4 + q] - (q & 1 ? mny : mnx);
            rope.uv[j * 4 + 1] = fr.v0; rope.uv[j * 4 + 3] = fr.v1;
            rope.alphas[j * 2] = rope.alphas[j * 2 + 1] = al[j];
            if (tint !== undefined && rope.colors) rope.colors[j * 2] = rope.colors[j * 2 + 1] = tint;
        }
        rope.dirty = false;
        rope.setSize(Math.max(1, mxx - mnx), Math.max(1, mxy - mny)); rope.originX = 0; rope.originY = 0;
        if (maskOut) maskOut.push(makeRopeMask(rope, wv, n, al, maskOut.feather === undefined ? 3 : maskOut.feather));
    } catch (e) { rope.destroy(); throw e; }
    return rope;
}
function setStripU(lane, t) { // lane = { rope, n, s: Float32Array（沿流向的座標，單位：格或像素）, k（每單位的貼圖週期數）, v（流速，單位/秒）, W（貼圖寬）}；鏡像三角波 → 無縫
    let rope = lane.rope, fr = rope.frame, du = fr.u1 - fr.u0, uv = rope.uv, W = lane.W, ph = lane.k * lane.v * t * lane.dir;
    for (let j = 0; j < lane.n; j++) {
        let x = lane.s[j] * lane.k - ph; x -= 2 * Math.floor(x / 2); let m = x < 1 ? x : 2 - x; // 三角波 0→1→0
        uv[j * 4] = uv[j * 4 + 2] = fr.u0 + du * (1 + m * (W - 2)) / W;
    }
}
// 每條鏈片段 [i0, i1] 的河面動態層：岸邊泡沫帶（左右）+ 急流白浪帶（左 / 右各一）；每片段 4 條 Rope。寬度 / 透明度隨 g（大河倍率）與 turb（湍流量）；窄處（g≈1）幾乎全透明 → 起始區附近維持原本平靜。
const LANE_DEFS = [ // v1.0.76 湍流加強：泡沫帶更寬更亮、白浪帶更寬（且小河也有一點）、再加一條中央白浪帶（交錯速度 → 看起來有亂流）
    { key: 'riv_foam', off: -0.95, hw0: 0.6 * RIV_THIRD, hwk: 0.09, base: 0.4, gk: 0.85, tk: 0.5, k: 1 / 6, v: 1.0, W: 256 },
    { key: 'riv_foam', off: 0.95, hw0: 0.6 * RIV_THIRD, hwk: 0.09, base: 0.4, gk: 0.85, tk: 0.5, k: 1 / 6.5, v: 1.2, W: 256 },
    { key: 'riv_rapids', off: -0.42, hw0: 0.3 * RIV_THIRD, hwk: 0.31, base: 0, gk: 1.0, tk: 1, k: 1 / 8, v: 2.6, W: 256 },
    { key: 'riv_rapids', off: 0.42, hw0: 0.3 * RIV_THIRD, hwk: 0.31, base: 0, gk: 1.0, tk: 1, k: 1 / 9, v: 2.2, W: 256 },
    { key: 'riv_rapids', off: 0.0, hw0: 0.2 * RIV_THIRD, hwk: 0.2, base: 0, gk: 0.8, tk: 1, k: 1 / 5.3, v: 3.1, W: 256 }
];
function makeRiverLanes(rp, i0, i1, out, depth, tint, maskOut) { // out: lane 記錄陣列（呼叫端負責銷毀 rope）；回傳 void
    let n = i1 - i0 + 1, dir = (rp.k1 === 'fall' || rp.k0 === 'sea') ? -1 : 1;
    for (let li = 0; li < LANE_DEFS.length; li++) {
        let d = LANE_DEFS[li], tk = 'px_' + d.key; if (!hasPx(selfRef, tk)) continue;
        let wv = new Float64Array(n * 4), al = new Float64Array(n), sv = new Float32Array(n), mx = 0;
        for (let j = 0; j < n; j++) {
            let i = i0 + j, bh = RIV_HQ * RIV_QW * rp.w[i], g = rp.g[i];
            let a = rp.a[i] * (d.base + d.gk * sm01(1.0, 2.4, g)) * (d.base > 0 ? 0.6 + d.tk * 0.4 * rp.turb[i] : 0.45 + 0.55 * rp.turb[i]);
            let off = d.off * bh, hw = d.hw0 + d.hwk * bh; al[j] = Math.min(1, a); if (a > mx) mx = a;
            for (let sd = 0; sd < 2; sd++) {
                let lat = off + (sd === 0 ? hw : -hw), gx = rp.x[i] + rp.nx[i] * lat, gy = rp.y[i] + rp.ny[i] * lat;
                wv[j * 4 + sd * 2] = offsetX + (gx - gy) * halfWidth; wv[j * 4 + sd * 2 + 1] = offsetY + halfHeight + (gx + gy) * halfHeight;
            }
            sv[j] = rp.s[i];
        }
        if (mx < 0.04) continue; // 整段都很窄 / 平靜：不建
        let rope = makeStripRope(tk, undefined, wv, n, al, depth === undefined ? D_LANE : depth, tint, maskOut);
        let lane = { rope, n, s: sv, k: d.k, v: d.v, W: d.W, dir };
        setStripU(lane, 0); out.push(lane);
    }
}
// 瀑布上游河道：崖壁精靈（320x216，ART_S*WF_BIG）的頂端水口（lip）在貼圖座標約 (160, 99)。
// v1.0.76（改版）：河道由 lip 起「幾乎正對螢幕上方」（遠離觀眾，朝崖頂後方的森林 / 遠峰）走 UP_LEN 像素，緩蛇行（<= ±16px）；起寬 ≈ 水口寬（半寬 UP_HW0），往遠端收窄到 UP_HW1，末段淡出到森林 / 霧。
// 每座瀑布：1 條深色「濕岸」帶（比水面寬一圈，tint 變暗）+ 水面河帶（貼圖 u 往 lip 捲動）+ 白浪流紋帶 + 兩側岸石（池化前先建一次的 image）。深度 = 崖壁精靈深度 + 0.002 起（高於崖壁與其後的山；低於前方的山）。
// 保護：頂點螢幕座標反推回地面格（見 makeRopeMask）→ 落在已解鎖土地 / 起始區 / 建築（含其上方精靈遮蓋範圍）者淡出；包圍盒碰到起始區螢幕外框則深度夾到起始區地面覆蓋層之下。建一次，離開視野只隱藏。
const WF_LIP = { x: 160, y: 99 }, UP_LEN = 290, UP_N = 22, UP_HW0 = 37 * 2 / 3 * RIV_THIRD, UP_HW1 = 14 * 2 / 3 * RIV_THIRD, UP_ROCKS = 5, UP_HWL = 21, UP_FLARE_T = 0.3;
const fallUps = new Map(), activeUps = [];
function destroyUp(e) { e.r1.destroy(); if (e.r2) e.r2.destroy(); if (e.r3) e.r3.destroy(); for (let i = 0; i < e.rocks.length; i++) e.rocks[i].im.destroy(); }
function bboxDepth(depth, bb) { // 包圍盒碰到起始區螢幕外框 → 深度壓到起始區地面覆蓋層之下（與 bigSpriteDepth 同規則，但用上游河道自己的外框）
    const R = startScreenRect();
    return (bb.x1 > R.l && bb.x0 < R.r && bb.y1 > R.t && bb.y0 < R.b) ? Math.min(depth, D_START_GROUND - 0.5) : depth;
}
function setUpShown(e, depth, on) { // on=false：全部隱藏
    e.act = on;
    e.r3.setVisible(on); e.r1.setVisible(on); if (e.r2) e.r2.setVisible(on);
    if (on) { e.r3.setDepth(depth + 0.0016); e.r1.setDepth(depth + 0.002); if (e.r2) e.r2.setDepth(depth + 0.0025); }
    for (let i = 0; i < e.rocks.length; i++) { let r = e.rocks[i]; r.im.setVisible(on && !r.blk); if (on) r.im.setDepth(depth + 0.0028); }
}
function updateUpRocks(e, occ) { for (let i = 0; i < e.rocks.length; i++) { let r = e.rocks[i]; r.blk = maskBlocked(r.gx, r.gy, occ, true); r.im.setVisible(e.act && !r.blk); } }
function getFallUpstream(key, fx, fy, ne, tint) {
    let e = fallUps.get(key);
    if (e && e.tint === tint) return e;
    if (e) { destroyUp(e); fallUps.delete(key); }
    if (fallUps.size > 64) for (let [k, o] of fallUps) { if (!o.act) { destroyUp(o); fallUps.delete(k); } }
    const sc = ART_S * WF_BIG, sg = ne ? 1 : -1;
    const lx = fx + sg * (WF_LIP.x - 160) * sc, ly = fy + (WF_LIP.y - 203) * sc; // 世界座標的水口
    const tilePx = Math.hypot(halfWidth, halfHeight), ph0 = (fx * 0.013 + fy * 0.007);
    const cl = (t) => [lx + sg * 10 * t + Math.sin(t * 4.4 + ph0) * 16 * sm01(0, 0.3, t), ly - 8 - t * UP_LEN]; // 中心線（正對螢幕上方 + 緩蛇行）
    const hwAt = (t) => { const b = UP_HW0 + (UP_HW1 - UP_HW0) * sm01(0, 1, t); return b + (UP_HWL - b) * (1 - sm01(0, UP_FLARE_T, t)); }; // v1.0.81：水口喇叭口——崖頂水口處寬 UP_HWL，UP_FLARE_T（沿河道比例）內以 smoothstep 收進河寬（與潭口同理：這是瀑布的一部分）
    let wv = new Float64Array(UP_N * 4), wv2 = new Float64Array(UP_N * 4), wv3 = new Float64Array(UP_N * 4);
    let al = new Float64Array(UP_N), al2 = new Float64Array(UP_N), al3 = new Float64Array(UP_N), sv = new Float32Array(UP_N);
    let x0 = 1e18, x1 = -1e18, y0 = 1e18, y1 = -1e18;
    for (let j = 0; j < UP_N; j++) {
        let t = j / (UP_N - 1), c = cl(t), c2 = cl(Math.min(1, t + 0.02)), c1 = cl(Math.max(0, t - 0.02));
        let tx = c2[0] - c1[0], ty = c2[1] - c1[1], l = Math.hypot(tx, ty) || 1, nx = ty / l, ny = -tx / l, hw = hwAt(t);
        for (let q = 0; q < 3; q++) {
            let h = q === 0 ? hw : q === 1 ? hw * 0.6 : hw * 1.3 + 7 * RIV_THIRD, w = q === 0 ? wv : q === 1 ? wv2 : wv3;
            w[j * 4] = c[0] + nx * h; w[j * 4 + 1] = c[1] + ny * h; w[j * 4 + 2] = c[0] - nx * h; w[j * 4 + 3] = c[1] - ny * h;
        }
        for (let q = 0; q < 4; q += 2) { let X = wv3[j * 4 + q], Y = wv3[j * 4 + q + 1]; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
        let env = sm01(0, 0.04, t) * (1 - sm01(0.6, 1, t));
        al[j] = Math.max(env, j === 0 ? 0.6 : 0); al3[j] = Math.max(env * 0.85, j === 0 ? 0.5 : 0);
        al2[j] = 0.9 * (1 - sm01(0.05, 0.7, t)) * sm01(0, 0.05, t) + (j === 0 ? 0.3 : 0);
        sv[j] = UP_LEN * (1 - t) / tilePx; // 以「格」為單位的流向座標（往下游 = 往 lip，遞增）
    }
    const bankTint = tint !== undefined ? 0x4a4a4a : 0x3f5244;
    let r3 = makeStripRope('px_terrain', 'riv_strip', wv3, UP_N, al3, 0, bankTint), r1 = null, r2 = null, rocks = [];
    try {
        r1 = makeStripRope('px_terrain', 'riv_strip', wv, UP_N, al, 0, tint);
        if (hasPx(selfRef, 'px_riv_rapids')) r2 = makeStripRope('px_riv_rapids', undefined, wv2, UP_N, al2, 0, tint);
        for (let side = -1; side <= 1; side += 2) for (let i = 0; i < UP_ROCKS; i++) { // 岸石：沿兩岸，離河帶邊緣一點點
            let t = 0.05 + (i + hash2(i, side + 3, key) * 0.6) * 0.115, c = cl(t), h = hwAt(t) * 1.22 + 6 * RIV_THIRD + hash2(i, side, key + 5) * 6 * RIV_THIRD;
            let c2 = cl(Math.min(1, t + 0.02)), c1 = cl(Math.max(0, t - 0.02)), tx = c2[0] - c1[0], ty = c2[1] - c1[1], l = Math.hypot(tx, ty) || 1;
            let X = c[0] + (ty / l) * h * side, Y = c[1] + (-tx / l) * h * side + 6, k = Math.floor(hash2(i, side, key + 9) * 8), s2 = 1.1 + 0.5 * hash2(i, side, key + 11);
            let im = selfRef.add.image(X - 16 * s2, Y - 26 * s2, 'px_terrain', 'stn' + k).setOrigin(0, 0).setScale(s2).setVisible(false);
            if (tint !== undefined) im.setTint(tint);
            let u = (X - offsetX) / halfWidth, v = (Y - offsetY - halfHeight) / halfHeight;
            rocks.push({ im, gx: (u + v) / 2, gy: (v - u) / 2, blk: false });
        }
    } catch (err) { r3.destroy(); if (r1) r1.destroy(); if (r2) r2.destroy(); for (let i = 0; i < rocks.length; i++) rocks[i].im.destroy(); throw err; }
    e = { r1, r2, r3, rocks, bb: { x0, x1, y0, y1 }, masks: [makeRopeMask(r1, wv, UP_N, al, 1, true), makeRopeMask(r3, wv3, UP_N, al3, 1, true)], tint, act: false,
          l1: { rope: r1, n: UP_N, s: sv, k: 1 / RIV_REPEAT, v: _flowSpeed * 1.6, W: 512, dir: 1 }, l2: null };
    if (r2) { e.masks.push(makeRopeMask(r2, wv2, UP_N, al2, 1, true)); e.l2 = { rope: r2, n: UP_N, s: sv, k: 1 / 8, v: 3.2, W: 256, dir: 1 }; }
    setStripU(e.l1, 0); if (e.l2) setStripU(e.l2, 0);
    fallUps.set(key, e);
    return e;
}
function getBuildTime(level) { let b = Math.floor(10 * Math.pow(1.8, level - 1)); return staff.foreman ? Math.floor(b*0.5) : b; } 
// {0} {1}... 會被後面的參數取代；缺字時退回英文
function t(key, ...args) {
    let s = (i18n[currentLang] && i18n[currentLang][key]) || i18n.en[key] || key;
    return args.length ? s.replace(/\{(\d+)\}/g, (m, i) => args[i] !== undefined ? args[i] : m) : s;
}

// Update all fixed HTML UI text to match currentLang
function updateHTMLLang() {
    document.documentElement.lang = currentLang === 'zh' ? 'zh-Hant' : currentLang;
    refreshBuildBtn();
    hText('hbtn-menu',     t('btnMenu'));
    hText('hbtn-settings', t('btnSettings'));
    hText('hbtn-dex',      t('btnDex'));
    hText('hbtn-shop',     t('btnShop'));
    hText('hbtn-roster',   t('btnRoster'));
    hText('hbtn-friend',   t('btnFriend'));
    hText('hbtn-move',     t('btnMove'));
    hText('hbtn-time',     t('timeAuto'));
    hText('hbtn-gacha',    t('btnGacha'));
    hText('hbtn-quests',   t('btnQuests'));
    hText('hbtn-snack',    t('btnSnack'));
    hText('hud-save',      t('saving'));
    let cancel = hEl('hud-cancel'); if (cancel) hText('hud-cancel', t('btnCancel'));
    if (!activeExpedition) hText('hbtn-exped', t('btnExped'));
    else hText('hbtn-exped', activeExpedition.state === 'done' ? t('expedClaim') : `🎒 ${t('secShort', Math.max(1, Math.ceil(activeExpedition.timeLeft)))}`);
    // 彈窗的靜態文字（打開時也會再設一次）
    [['login-modal-title', 'loginTitle'], ['login-streak-lbl', 'loginStreak'], ['login-days-lbl', 'loginDays'], ['login-today-lbl', 'loginToday'], ['login-claim-btn', 'loginClaim'],
     ['offline-modal-title', 'offlineTitle'], ['offline-away-lbl', 'offlineAway'], ['offline-earned-lbl', 'offlineEarned'], ['offline-ok-btn', 'offlineOk'],
     ['gacha-modal-title', 'gachaTitle'], ['gacha-pity-label', 'gachaPityLabel'], ['gacha-rates-text', 'gachaRates'], ['gacha-btn-single', 'gachaSingle'], ['gacha-btn-ten', 'gachaTen'], ['gacha-btn-close', 'gachaClose']
    ].forEach(([id, key]) => hText(id, t(key)));
}

// 建造按鈕：依「建造 / 拆除 / 正在放置裝飾」切換顏色、圖示與文字
function refreshBuildBtn() {
    let b = hEl('hbtn-build'); if (!b) return;
    let label, cls, ico = 'build';
    if (activeShopItem) { label = `🪑 ${activeShopItem.name[currentLang]}`; cls = 'hbtn-purple'; }
    else if (isBuildMode) { label = t('modeBuild'); cls = 'hbtn-green'; }
    else { label = t('modeDemolish'); cls = 'hbtn-red'; ico = 'demolish'; }
    b.className = 'hbtn nav rbtn ' + cls + (b.classList.contains('noicon') ? ' noicon' : '');
    setHicon('hbtn-build', ico);
    hText('hbtn-build', label);
    // v1.0.66：搬移鈕。教學進行中（tutorialStep < 5）整個隱藏；搬移模式中高亮
    let mv = hEl('hbtn-move');
    if (mv) {
        let tutorial = tutorialStep < 5;
        mv.style.display = tutorial ? 'none' : '';
        mv.className = 'hbtn nav rbtn ' + (isMoveMode ? 'hbtn-gold' : 'hbtn-teal');
        if (tutorial && isMoveMode && window.GameAPI) window.GameAPI.moveCancel(true);
    }
}

// HTML UI helpers — update fixed overlay elements without touching Phaser camera
function hEl(id) { return document.getElementById(id); }
// 有圖示時，i18n 字串開頭的 emoji 不重複顯示（圖示已經代表它）；圖示載入失敗時才顯示完整字串
const LEAD_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\uFE0F\u200D])+\s*/u;
function hText(id, txt) {
    let e = hEl(id); if (!e) return;
    let full = String(txt), l = e.querySelector('.hlabel') || e;
    if (e.classList.contains('rbtn')) { // v1.0.67：圓形按鈕——開頭 emoji 放圓內（圖示缺失時才顯示），說明文字放下方
        let m = full.match(LEAD_EMOJI), emo = m ? m[0].trim() : '', hemo = e.querySelector('.hemo');
        if (!hemo && e.tagName === 'BUTTON') { hemo = document.createElement('span'); hemo.className = 'hemo'; e.insertBefore(hemo, l); }
        if (hemo) hemo.textContent = emo;
        l.textContent = full.replace(LEAD_EMOJI, '') || full;
        if (e.tagName === 'BUTTON') e.title = full;
        return;
    }
    l.textContent = e.querySelector('img.hicon') && !e.classList.contains('noicon') ? full.replace(LEAD_EMOJI, '') : full;
    if (e.tagName === 'BUTTON') e.title = full; // 只剩圖示時（橫向手機）仍可看到提示
}
function setHicon(id, name) {
    let img = hEl(id) && hEl(id).querySelector('img.hicon');
    if (img && img.src.indexOf(`icon_${name}.webp`) < 0) img.src = `img/ui/icon_${name}.webp?v=1.0.72`;
}
// 時間牌子：自動時用時鐘圖示；手動日/夜沒有對應 PNG，改顯示 ☀️/🌙 emoji
function setTimeIcon(manual) {
    let e = hEl('hud-time'), img = e && e.querySelector('img.hicon'); if (!img) return;
    let off = manual || !!img.getAttribute('data-failed');
    e.classList.toggle('noicon', off); img.style.display = off ? 'none' : '';
}
// ── v1.0.67：圓形按鈕 UI（選單抽屜 / 長按提示 / 任務收合）──────────────
let questSigLast = null;
function questSigCheck() { // 任務換了 → 自動展開（讓新手看到）；以 localStorage 記住已看過的任務，重新整理不會再彈開
    if (!currentQuest) return;
    let sig = (currentQuest.key || '') + '|' + currentQuest.type + '|' + currentQuest.target;
    if (sig === questSigLast) return;
    questSigLast = sig;
    let seen = null; try { seen = localStorage.getItem('onsen_questSig'); localStorage.setItem('onsen_questSig', sig); } catch (e) {}
    if (seen !== sig) setQuestCollapsed(false);
}
function setQuestCollapsed(c) {
    let q = hEl('hud-quest'); if (q) q.classList.toggle('collapsed', !!c);
    try { localStorage.setItem('onsen_questCollapsed', c ? '1' : '0'); } catch (e) {}
}
let menuBackdrop = null, backdropHold = 0;
function getMenuBackdrop() { // 抽屜開啟時的透明全螢幕擋板：點地圖只關抽屜，事件不會傳到 Phaser
    if (menuBackdrop) return menuBackdrop;
    let ui = hEl('html-ui'); if (!ui) return null;
    let bd = document.createElement('div'); bd.id = 'hmenu-backdrop'; menuBackdrop = bd;
    let swallow = ev => { ev.stopPropagation(); ev.preventDefault(); };
    let release = ev => { swallow(ev); if (!backdropHold) return; backdropHold = 0; setTimeout(() => { if (bd.dataset.open !== '1') bd.style.display = 'none'; }, 0); };
    bd.addEventListener('pointerdown', ev => { swallow(ev); backdropHold = 1; setMenuOpen(false); });
    ['pointerup', 'pointercancel', 'mouseup', 'touchend', 'touchcancel'].forEach(t => bd.addEventListener(t, release));
    ['mousedown', 'touchstart', 'touchmove', 'pointermove', 'mousemove', 'contextmenu', 'dblclick'].forEach(t => bd.addEventListener(t, swallow));
    bd.addEventListener('click', ev => { swallow(ev); if (bd.dataset.open !== '1') bd.style.display = 'none'; backdropHold = 0; });
    ui.insertBefore(bd, ui.firstChild);
    return bd;
}
function clampMenuDrawer(d) {
    let vv = window.visualViewport, vh = vv ? vv.height : window.innerHeight, m = 6;
    let pr = document.createElement('div'); pr.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)';
    document.body.appendChild(pr); let pcs = getComputedStyle(pr), safeTop = parseFloat(pcs.paddingTop) || 0, safeBot = parseFloat(pcs.paddingBottom) || 0; pr.remove();
    d.style.maxHeight = Math.max(80, vh - m * 2 - safeTop - safeBot) + 'px'; d.style.overflowY = 'auto';
    d.style.transform = '';
    let r = d.getBoundingClientRect(), dy = 0;
    if (r.bottom > vh - m - safeBot) dy = vh - m - safeBot - r.bottom;
    if (r.top + dy < m + safeTop) dy = m + safeTop - r.top;
    if (dy) d.style.transform = 'translateY(' + Math.round(dy) + 'px)';
}
function setMenuOpen(open) {
    let d = hEl('hmenu-drawer'), b = hEl('hbtn-menu'); if (!d || !b) return;
    d.style.display = open ? '' : 'none';
    let bd = getMenuBackdrop();
    if (bd) { bd.dataset.open = open ? '1' : '0'; if (open) bd.style.display = 'block'; else if (!backdropHold) bd.style.display = 'none'; }
    if (open) { // 太靠下放不下就往上長；再夾回可視範圍
        d.classList.remove('up'); d.style.transform = '';
        let r = d.getBoundingClientRect(); if (r.bottom > window.innerHeight - 6) d.classList.add('up');
        clampMenuDrawer(d);
    }
    b.classList.toggle('open', open); b.setAttribute('aria-expanded', open ? 'true' : 'false');
    refreshMenuDot();
}
window.addEventListener('resize', () => { let d = hEl('hmenu-drawer'); if (d && d.style.display !== 'none') clampMenuDrawer(d); });
function refreshMenuDot() { // 抽屜內任何按鈕有徽章/紅點 → ☰ 在抽屜關著時顯示紅點
    let d = hEl('hmenu-drawer'), b = hEl('hbtn-menu'); if (!d || !b) return;
    let dot = b.querySelector('.hbadge-dot'), has = !!d.querySelector('.hbadge, .hbadge-dot, .badge, .has-badge') || !!d.querySelector('.rbtn.has-badge');
    if (dot) dot.style.display = (has && d.style.display === 'none') ? '' : 'none';
}
(function initRoundUI() {
    let ui = hEl('html-ui'); if (!ui) return;
    try { if (localStorage.getItem('onsen_questCollapsed') === '1') { let q = hEl('hud-quest'); if (q) q.classList.add('collapsed'); } } catch (e) {}
    let q = hEl('hud-quest');
    if (q) {
        q.addEventListener('click', () => setQuestCollapsed(!q.classList.contains('collapsed')));
        q.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); q.click(); } });
    }
    let dr = hEl('hmenu-drawer');
    if (dr) {
        new MutationObserver(refreshMenuDot).observe(dr, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
        dr.addEventListener('click', () => setMenuOpen(false)); // 按下抽屜內任一鈕（其 onclick 已先執行）→ 關閉
    }
    document.addEventListener('pointerdown', ev => { // 點外面關閉
        let w = hEl('hmenu-wrap'); if (dr && dr.style.display !== 'none' && w && !w.contains(ev.target) && ev.target !== menuBackdrop) setMenuOpen(false);
    }, true);
    // 長按 ≥400ms 顯示完整名稱；放開不觸發點擊
    let tip = hEl('htip'), timer = null, tipHide = null, sx = 0, sy = 0, pressed = null, suppress = false;
    function showTip(btn) {
        if (!tip) return;
        tip.textContent = btn.title || (btn.querySelector('.hlabel') || btn).textContent;
        tip.style.display = 'block';
        let r = btn.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, vw = window.innerWidth;
        let x = Math.min(Math.max(r.left + r.width / 2 - w / 2, 6), vw - w - 6);
        let y = r.bottom + 6; if (y + h > window.innerHeight - 6) y = Math.max(6, r.top - h - 6);
        tip.style.left = x + 'px'; tip.style.top = y + 'px';
        clearTimeout(tipHide); tipHide = setTimeout(hideTip, 1500);
    }
    function hideTip() { clearTimeout(tipHide); if (tip) tip.style.display = 'none'; }
    function cancelPress() { clearTimeout(timer); timer = null; pressed = null; }
    ui.addEventListener('pointerdown', ev => {
        let b = ev.target.closest && ev.target.closest('.rbtn'); if (!b || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
        suppress = false; sx = ev.clientX; sy = ev.clientY; pressed = b; clearTimeout(timer);
        timer = setTimeout(() => { timer = null; if (pressed) { suppress = true; showTip(pressed); } }, 400);
    });
    ui.addEventListener('pointermove', ev => { if (timer && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10) cancelPress(); });
    ['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, () => {
        let wasLong = suppress; cancelPress(); if (wasLong) { hideTip(); setTimeout(() => { suppress = false; }, 80); }
    }, true));
    document.addEventListener('click', ev => { // 長按後的放開：吃掉 click
        if (suppress && ev.target.closest && ev.target.closest('.rbtn')) { ev.stopPropagation(); ev.preventDefault(); suppress = false; }
    }, true);
    ui.addEventListener('contextmenu', ev => { if (ev.target.closest && ev.target.closest('.rbtn')) ev.preventDefault(); });
})();
function hShow(id, v)   { let e = hEl(id); if (e) e.style.display = v ? '' : 'none'; }
// 載入畫面的靜態文字：currentLang 在檔案開頭就決定了，所以一開始就能翻譯
hText('loading-status', t('loadStatus'));
hText('loading-enter', t('loadEnter'));

// --- [UI 配色 / 字型：深漆木底 + 金邊 + 朱紅/木色標題] ---
const UI_FONT = '"GenSen Rounded 2 TW","Noto Sans TC","PingFang TC","Microsoft JhengHei","Hiragino Sans","Yu Gothic","Malgun Gothic",system-ui,sans-serif';
const UI = {
    navy: 0x3b2414, navyLt: 0x5a3a22, navyDk: 0x24150b,
    gold: 0xf6c453, goldDk: 0x8a6a1f, verm: 0xd8432e, vermDk: 0x7d1f14,
    wood: 0x9a6a38, woodDk: 0x2a1a10, teal: 0x1f8f86, green: 0x2f8f4e,
    cream: '#f4ecd8', goldTxt: '#f6c453', dim: '#c9b79a'
};

// --- [固定在螢幕上的物件（scrollFactor 0）] ---
// scrollFactor 0 的物件仍會被主鏡頭 zoom 以「鏡頭中心」為基準縮放，
// 所以要讓物件出現在螢幕 (sx, sy)，座標要換算成 中心 + (螢幕 - 中心) / zoom，並把物件縮放 1/zoom。
function placeFixed(obj, sx, sy) {
    let cam = selfRef.cameras.main, z = cam.zoom, cx = cam.width / 2, cy = cam.height / 2;
    return obj.setScrollFactor(0).setScale(1 / z).setPosition(cx + (sx - cx) / z, cy + (sy - cy) / z);
}

// [共用模組] 提升為全域函式，方便所有新模組呼叫
// isFixed=true 時 x,y 是「螢幕像素座標」（不是世界座標），會自動補償鏡頭縮放
function showFloatingText(x, y, text, color, fontSize = '18px', isFixed = false, duration = 2000) {
    if (!userSettings.vfx && !isFixed) return;
    if (!selfRef) return;
    let style = { fontFamily: UI_FONT, fontSize: fontSize, fill: color, fontStyle: 'bold', stroke: '#1a0f08', strokeThickness: isFixed ? 4 : 3, align: 'center' };
    if (isFixed) style.wordWrap = { width: Math.floor(selfRef.scale.width * 0.9) };
    let tx = selfRef.add.text(x, y, text, style).setDepth(2500).setOrigin(0.5);
    let rise = 50;
    if (isFixed) { placeFixed(tx, x, y); rise = 50 / selfRef.cameras.main.zoom; }
    selfRef.tweens.add({ targets: tx, y: tx.y - rise, alpha: 0, duration: duration, onComplete: () => tx.destroy() });
}

// --- [Phaser 面板共用元件] ---
let panelPointers = new Map(); // pointer.id → downTime：從面板上按下的手勢，直到放開前都不交給世界處理
let uiClickGuard = 0; // 按下面板按鈕後的短暫時間內，不讓同一次點擊穿透到世界
function anyPanelOpen() { return !!(speedPanel || dexPanel || rosterPanel || settingsPanel || expedPanel || shopPanel || questPanel || snackPanel); }
function closeAllPanels() {
    if (dexPanel) { dexPanel.destroy(true); dexPanel = null; }
    if (rosterPanel) { rosterPanel.destroy(true); rosterPanel = null; }
    if (settingsPanel) { settingsPanel.destroy(true); settingsPanel = null; }
    if (expedPanel) { expedPanel.destroy(true); expedPanel = null; }
    if (shopPanel) { shopPanel.destroy(true); shopPanel = null; }
    if (speedPanel) { speedPanel.destroy(true); speedPanel = null; }
    if (questPanel) { questPanel.destroy(true); questPanel = null; }
    if (snackPanel) { snackPanel.destroy(true); snackPanel = null; }
    uiClickGuard = performance.now() + 250;
}
// 新面板：container 放在鏡頭中心，子物件座標皆相對中心
function newPanel() { return selfRef.add.container(0, 0).setDepth(3000).setScrollFactor(0); }
// 重畫面板內容（換頁、換語言、視窗大小改變時）
function refreshPanel(c) {
    c.removeAll(true);
    c.renderFn(c);
    c.lastW = selfRef.scale.width; c.lastH = selfRef.scale.height; c.needsRender = false;
    placePanel(c);
}
function mountPanel(c, renderFn) { c.renderFn = renderFn; refreshPanel(c); return c; }
// 位置 = 鏡頭中心；縮放 = fit / zoom（抵銷鏡頭 zoom），顯示大小 = fit * 設計尺寸，且不超過螢幕 94%
function placePanel(c) {
    let cam = selfRef.cameras.main, W = selfRef.scale.width, H = selfRef.scale.height;
    let fit = Math.min(1, (W * 0.94) / c.panelW, (H * 0.94) / c.panelH);
    c.setPosition(cam.width / 2, cam.height / 2).setScale(fit / cam.zoom);
}
// 每個 frame：開啟中的面板跟著 zoom / 視窗大小調整；新手指引手指也一併重新定位
function layoutPanels() {
    let W = selfRef.scale.width, H = selfRef.scale.height;
    if (speedPanel && speedPanel.active) { // 施工加速面板：池子完成/不見就關；每秒重畫一次剩餘時間
        if (speedPanel.pool.state !== 'building' || pools.indexOf(speedPanel.pool) < 0) closeAllPanels();
        else if (performance.now() > (speedPanel.nextRefresh || 0)) { speedPanel.nextRefresh = performance.now() + 1000; speedPanel.needsRender = true; }
    }
    [dexPanel, rosterPanel, settingsPanel, expedPanel, shopPanel, speedPanel, questPanel, snackPanel].forEach(c => {
        if (!c || !c.active) return;
        if (c.needsRender || c.lastW !== W || c.lastH !== H) refreshPanel(c); else placePanel(c);
    });
    let hu = hEl('html-ui'); if (hu) hu.classList.toggle('panel-open', anyPanelOpen()); // 面板開著時隱藏 HUD（也不吃點擊）
    updateGuide();
}
// ---- 新手引導控制器：全遊戲只有一隻 DOM 手指 + 一個對話泡泡 ----
// 任何面板/彈窗開啟時整個隱藏；教學結束後永久隱藏。
function isAnyOverlayOpen() {
    if (anyPanelOpen()) return true;
    let ls = hEl('loading-screen'); if (ls && ls.style.display !== 'none' && getComputedStyle(ls).display !== 'none' && getComputedStyle(ls).visibility !== 'hidden' && getComputedStyle(ls).opacity !== '0') return true;
    let ms = document.querySelectorAll('.modal-overlay');
    for (let i = 0; i < ms.length; i++) if (ms[i].style.display !== 'none' && getComputedStyle(ms[i]).display !== 'none') return true;
    return false;
}
let guideEls = null, guideLastKey = '';
function guideEnsure() {
    if (guideEls) return guideEls;
    let hand = document.createElement('div'); hand.id = 'guide-hand'; hand.className = 'guide-hidden';
    let ic = document.createElement('span'); ic.className = 'guide-hand-ic'; hand.appendChild(ic);
    let bub = document.createElement('div'); bub.id = 'guide-bubble'; bub.className = 'guide-hidden';
    document.body.appendChild(hand); document.body.appendChild(bub);
    return (guideEls = { hand, ic, bub });
}
function guideHideAll() {
    if (!guideEls) return;
    guideEls.hand.classList.add('guide-hidden'); guideEls.bub.classList.add('guide-hidden');
}
// 世界座標 → 螢幕(CSS px)座標
function guideWorldToScreen(wx, wy) {
    let cam = selfRef.cameras.main, z = cam.zoom, cx = cam.width / 2, cy = cam.height / 2;
    let cv = selfRef.game.canvas, r = cv.getBoundingClientRect();
    let k = r.width / (selfRef.scale.width || r.width);
    return [r.left + (cx + (wx - (cam.scrollX + cx)) * z) * k, r.top + (cy + (wy - (cam.scrollY + cy)) * z) * k];
}
function tileCenterScreen(gx, gy) {
    return guideWorldToScreen(offsetX + (gx - gy) * halfWidth, offsetY + (gx + gy) * halfHeight + halfHeight);
}
// v1.0.73：教學「擴地」指向緊鄰起始區的可買草地格，優先朝山的那側（螢幕上方 = gx+gy 最小），同高度取最靠中軸（|gx-gy| 小）者
function tutorialExpandTile() {
    let best = null, bk = null, c = centerGrid, R = START_HALF + 3;
    for (let y = c - R; y <= c + R; y++) for (let x = c - R; x <= c + R; x++) {
        let tl = mapData[y] && mapData[y][x]; if (!tl || tl.unlocked || !tl.isAdj || tl.status !== 0 || coinOf(x, y).hide) continue; // v1.0.85：只指有可見 💰 的格
        let k = [x + y, Math.abs(x - y)];
        if (!bk || k[0] < bk[0] || (k[0] === bk[0] && k[1] < bk[1])) { bk = k; best = [x, y]; }
    }
    if (best) return best;
    let bd = Infinity; // 後備：任何相鄰的可買格
    for (let y = 0; y < gridSize; y++) for (let x = 0; x < gridSize; x++) {
        let tl = mapData[y][x]; if (tl.unlocked || !tl.isAdj) continue;
        let d = Math.hypot(x - centerGrid, y - centerGrid); if (d < bd) { bd = d; best = [x, y]; }
    }
    return best;
}
// 回傳目前教學步驟的 { x, y, icon, hintKey, side }；null = 不顯示
function guideCurrent() {
    if (!selfRef || !isGameLoaded || tutorialStep >= 5) return null;
    let btnPos = id => { let b = hEl(id), r = b && b.getBoundingClientRect(); return (r && r.width > 0) ? [r.left + r.width / 2, b.classList.contains('rbtn') ? r.top + Math.min(27, r.height / 2) : r.top + r.height / 2, r] : null; }; // 圓形鈕：指向圓心（不是含標籤的整個按鈕）
    // 有溫泉蓋好了等著啟用 → 優先指向它
    let rp = pools.find(p => p.state === 'ready'), bp = pools.find(p => p.state === 'building');
    if (rp && (tutorialStep === 0 || tutorialStep === 3) && isBuildMode && !activeShopItem) { let [x, y] = guideWorldToScreen(rp.screenX, rp.screenY + 16); return { x, y, icon: '👆', hintKey: 'guideActivate' }; }
    if (bp && !rp && (tutorialStep === 0 || tutorialStep === 3)) { let [x, y] = guideWorldToScreen(bp.screenX, bp.screenY + 16); return { x, y, icon: '👆', hintKey: 'guideBuilding' }; }
    let g;
    switch (tutorialStep) {
        case 0: case 3:
            if (!isBuildMode || activeShopItem) { let b = btnPos('hbtn-build'); if (b) return { x: b[0], y: b[1], icon: '👆', hintKey: 'guideBuildBtn' }; }
            g = tutorialTargetTile(); if (!g) return null;
            { let [x, y] = tileCenterScreen(g[0], g[1]); return { x, y, icon: '👇', hintKey: tutorialStep === 0 ? 'guideBuild1' : 'guideBuild2' }; }
        case 1: {
            if (activeShopItem && activeShopItem.id === 'path') { g = tutorialTargetTile(); if (g) { let [x, y] = tileCenterScreen(g[0], g[1]); return { x, y, icon: '👇', hintKey: 'guidePlacePath' }; } }
            let b = btnPos('hbtn-shop'); if (b) return { x: b[0] - 27 - 24, y: b[1], icon: '👉', hintKey: 'guideShop', side: 'left' }; return null; }
        case 2: {
            let bb = liveBubbles.find(o => o.active && o.visible);
            if (bb) { let [x, y] = guideWorldToScreen(bb.x, bb.y - 16); return { x, y, icon: '👇', hintKey: 'guideServe' }; }
            let ap = pools.find(p => p.state === 'active' && p.bathers) || pools.find(p => p.state === 'active');
            if (ap) { let [x, y] = guideWorldToScreen(ap.screenX, ap.screenY - 4); return { x, y, icon: '👇', hintKey: 'guideServePool' }; }
            return { x: null, y: null, icon: '', hintKey: 'guideServePool' };
        }
        case 4: g = tutorialExpandTile(); if (!g) return null;
            { let cn = coinOf(g[0], g[1]), [x, y] = cn.hide ? tileCenterScreen(g[0], g[1]) : guideWorldToScreen(offsetX + cn.X, offsetY + cn.Y); /* 手指落在畫面上實際的 💰 位置 */ return { x, y, icon: '👇', hintKey: 'guideExpand' }; }
    }
    return null;
}
function updateGuide() {
    if (isAnyOverlayOpen()) { guideHideAll(); return; }
    let cur = guideCurrent();
    if (!cur) { guideHideAll(); return; }
    let e = guideEnsure(), vw = window.innerWidth, vh = window.innerHeight;
    let key = cur.icon + '|' + cur.hintKey + '|' + currentLang;
    if (key !== guideLastKey) { guideLastKey = key; e.ic.textContent = cur.icon; e.bub.textContent = t(cur.hintKey); }
    let hx = cur.x, hy = cur.y;
    if (hx === null) { // 無明確目標：只顯示泡泡在畫面下方中央
        e.hand.classList.add('guide-hidden'); e.bub.classList.remove('guide-hidden');
        e.bub.style.left = (vw / 2) + 'px'; e.bub.style.top = (vh - 110) + 'px'; e.bub.style.transform = 'translate(-50%,-100%)'; return;
    }
    // 目標在螢幕外 → 不顯示
    if (hx < -20 || hy < -20 || hx > vw + 20 || hy > vh + 20) { guideHideAll(); return; }
    e.hand.classList.remove('guide-hidden'); e.bub.classList.remove('guide-hidden');
    e.hand.dataset.dir = cur.side || 'down';
    e.hand.style.left = hx + 'px'; e.hand.style.top = hy + 'px';
    let bw = e.bub.offsetWidth || 160, bh = e.bub.offsetHeight || 36;
    let bx, by, tf;
    if (cur.side === 'left') { bx = hx - 34; by = hy; tf = 'translate(-100%,-50%)'; if (bx - bw < 4) { bx = bw + 4; } }
    else { by = hy - 38; bx = Math.max(bw / 2 + 4, Math.min(vw - bw / 2 - 4, hx)); tf = 'translate(-50%,-100%)'; if (by - bh < 4) { by = hy + 38 + bh; } }
    e.bub.style.left = bx + 'px'; e.bub.style.top = by + 'px'; e.bub.style.transform = tf;
}
// 教學手指目標：起始區中心附近最近的「真的放得下」的格（v1.0.73：直接用 placementValid——溫泉要保留區/入口格合法，第二座不會指到第一座隔壁；
// 步驟 1 鋪路則用路的規則）。快取到目前格不再合法為止。
let tutTile = null, tutTileKind = '';
function tutorialTargetTile() {
    let kind = tutorialStep === 1 ? 'decor' : 'pool', item = kind === 'decor' ? { id: 'path' } : null;
    if (tutTile && tutTileKind === kind) {
        let [x, y] = tutTile;
        if (placementValid(x, y, kind, null, item)) return tutTile;
    }
    tutTile = null;
    let best = null, bd = Infinity, c = centerGrid, R = START_HALF + 6;
    for (let y = c - R; y <= c + R; y++) for (let x = c - R; x <= c + R; x++) {
        let tl = mapData[y] && mapData[y][x];
        if (!tl || !tl.unlocked || tl.status !== 0) continue;
        let d = Math.hypot(x - c, y - c);
        if (d >= bd) continue;
        if (!placementValid(x, y, kind, null, item)) continue;
        bd = d; best = [x, y];
    }
    tutTileKind = kind;
    return (tutTile = best);
}

function pAdd(c, o) { if (o.setScrollFactor) o.setScrollFactor(0); c.add(o); return o; }
function pRect(c, x, y, w, h, fill, alpha) { return pAdd(c, selfRef.add.rectangle(x, y, w, h, fill, alpha === undefined ? 1 : alpha)); }
function pText(c, x, y, str, o) {
    let st = Object.assign({ fontFamily: UI_FONT, fontSize: '14px', fill: UI.cream, fontStyle: 'bold' }, o || {});
    let tx = selfRef.add.text(x, y, str, st);
    tx.setResolution(2); // 面板會被縮放，文字用 2x 解析度比較清楚
    try { tx.texture.setFilter(0); } catch (e) {} // 文字貼圖固定用 LINEAR 避免縮放鋸齒
    return pAdd(c, tx);
}
// 圓角漆面：Graphics 畫圓角矩形（fill 可附淡淡的上緣高光），回傳 Graphics
function pRound(c, x, y, w, h, fill, o) {
    o = o || {};
    let r = o.r !== undefined ? o.r : 10, g = o.g || selfRef.add.graphics();
    if (o.g) g.clear();
    if (o.shadow) { g.fillStyle(0x000000, o.shadow); g.fillRoundedRect(x - w / 2, y - h / 2 + (o.shadowDy || 3), w, h, r); }
    g.fillStyle(fill, o.alpha === undefined ? 1 : o.alpha); g.fillRoundedRect(x - w / 2, y - h / 2, w, h, r);
    if (o.shine) { g.fillStyle(0xffffff, o.shine); g.fillRoundedRect(x - w / 2 + 3, y - h / 2 + 2, w - 6, Math.max(4, h * 0.42), { tl: r - 2, tr: r - 2, bl: 3, br: 3 }); }
    if (o.stroke !== undefined) { g.lineStyle(o.strokeW || 1.5, o.stroke, o.strokeA === undefined ? 1 : o.strokeA); g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, r); }
    return o.g ? g : pAdd(c, g);
}
// 木牌/漆牌按鈕：圓角漆面 + 柔和陰影 + 上緣高光；hover 變亮、按下往下 1px
function pBtn(c, x, y, w, h, label, o) {
    o = o || {};
    let base = o.fill !== undefined ? o.fill : UI.wood;
    let lit = Phaser.Display.Color.ValueToColor(base).lighten(14).color;
    let dark = Phaser.Display.Color.ValueToColor(base).darken(22).color;
    let b = { txt: null, enabled: o.enabled !== false }, gfx = null;
    gfx = pRound(c, x, y, w, h, base, { r: 9 }); // 先建立 Graphics（維持在文字與熱區下方），之後只重畫不換層級
    let draw = (color, dy) => { pRound(c, x, y + dy, w, h, color, { g: gfx, r: 9, shadow: dy ? 0.18 : 0.32, shadowDy: dy ? 1 : 3, shine: 0.2, stroke: 0xf6c453, strokeW: 1, strokeA: 0.45 }); };
    draw(b.enabled ? base : dark, 0);
    let hit = pRect(c, x, y, w, h, 0xffffff, 0.001);
    b.face = hit;
    let txt = pText(c, x, y - 1, label, { fontSize: o.fontSize || '16px', fill: o.textColor || UI.cream, stroke: '#2a1608', strokeThickness: 3 }).setOrigin(0.5);
    b.txt = txt;
    let press = down => { txt.y = y - 1 + (down ? 1 : 0); draw(b.enabled ? base : dark, down ? 1 : 0); };
    hit.setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => { if (b.enabled) draw(lit, 0); });
    hit.on('pointerout', () => { press(false); });
    hit.on('pointerup', () => press(false));
    hit.on('pointerdown', (pointer) => {
        if (pointer) panelPointers.set(pointer.id, pointer.downTime);
        if (!b.enabled) return;
        uiClickGuard = performance.now() + 250;
        press(true);
        if (o.onClick) o.onClick();
    });
    if (!b.enabled) txt.setAlpha(0.6);
    return b;
}
// 面板外框：全螢幕暗幕（吃掉點擊）、深漆圓角底 + 金色細線、木色標題帶 + 關閉鈕
function panelFrame(c, dw, dh, title, o) {
    o = o || {};
    let headH = o.headH || 48;
    pRect(c, 0, 0, 16000, 16000, 0x05070f, 0.6).setInteractive();
    pRound(c, 0, 0, dw, dh, UI.navy, { r: 14, shadow: 0.38, shadowDy: 5, stroke: UI.gold, strokeW: 2, strokeA: 0.75 });
    pRect(c, 0, 0, dw, dh, 0xffffff, 0.001).setInteractive(); // 吃掉面板內的點擊
    pRound(c, 0, 0, dw - 12, dh - 12, UI.navy, { r: 10, alpha: 0, stroke: UI.goldDk, strokeW: 1, strokeA: 0.8 });
    let hy = -dh / 2 + 3 + headH / 2;
    pRound(c, 0, hy, dw - 8, headH, o.head !== undefined ? o.head : UI.verm, { r: 11, shine: 0.16, shadow: 0.25, shadowDy: 2 });
    pText(c, 0, hy, title, { fontSize: '22px', fill: UI.goldTxt, stroke: '#2a1608', strokeThickness: 4, align: 'center', wordWrap: { width: dw - 2 * headH - 8 } }).setOrigin(0.5);
    let cb = headH - 14;
    pBtn(c, dw / 2 - 3 - headH / 2, hy, cb, cb, '✕', { fill: UI.vermDk, fontSize: '18px', onClick: o.onClose || (() => closeAllPanels()) });
    return { bodyTop: -dh / 2 + 3 + headH, bodyBottom: dh / 2 - 3 };
}
// 分頁網格（圖鑑 / 隊伍共用）：橫向螢幕 2 欄、直向 1 欄；依螢幕高度決定每頁列數，保持 fit≈1（字級不縮小）
function pagedLayout(W, H, cardH, count) {
    let land = W > H, gap = 8, headH = 48, footH = 44, pad = 10;
    let dw = Math.max(280, Math.min(land ? 760 : 420, Math.floor(W * 0.94)));
    let cols = (land && dw >= 480) ? 2 : 1;
    let maxDh = Math.min(land ? 520 : 640, Math.floor(H * 0.94));
    let chrome = headH + footH + pad * 2 + 6;
    let rows = Math.max(1, Math.floor((maxDh - chrome + gap) / (cardH + gap)));
    rows = Math.min(rows, Math.ceil(count / cols));
    return { dw: dw, dh: chrome + rows * cardH + (rows - 1) * gap, cols: cols, rows: rows, gap: gap, headH: headH, footH: footH, pad: pad };
}
function renderPaged(c, o) {
    let W = selfRef.scale.width, H = selfRef.scale.height, n = o.items.length;
    let L = pagedLayout(W, H, o.cardH, Math.max(1, n));
    let perPage = L.rows * L.cols, pages = Math.max(1, Math.ceil(n / perPage));
    c.page = Math.min(Math.max(c.page || 0, 0), pages - 1);
    c.panelW = L.dw; c.panelH = L.dh;
    let f = panelFrame(c, L.dw, L.dh, o.title, { head: o.head, headH: L.headH });
    let cardW = (L.dw - 6 - L.pad * 2 - L.gap * (L.cols - 1)) / L.cols;
    let left = -L.dw / 2 + 3 + L.pad, top = f.bodyTop + L.pad;
    if (n === 0) {
        pText(c, 0, top + o.cardH / 2, o.empty, { fontSize: '18px', fill: UI.dim, align: 'center', wordWrap: { width: L.dw - 40 } }).setOrigin(0.5);
    }
    o.items.slice(c.page * perPage, c.page * perPage + perPage).forEach((item, i) => {
        let col = i % L.cols, row = Math.floor(i / L.cols);
        o.drawCard(c, item, left + cardW / 2 + col * (cardW + L.gap), top + o.cardH / 2 + row * (o.cardH + L.gap), cardW, o.cardH);
    });
    if (pages > 1) {
        let fy = f.bodyBottom - L.footH / 2 - 2;
        pBtn(c, -90, fy, 56, 32, '◀', { enabled: c.page > 0, onClick: () => { c.page--; c.needsRender = true; } });
        pText(c, 0, fy, `${c.page + 1}/${pages}`, { fontSize: '18px', fill: UI.goldTxt }).setOrigin(0.5);
        pBtn(c, 90, fy, 56, 32, '▶', { enabled: c.page < pages - 1, onClick: () => { c.page++; c.needsRender = true; } });
    }
}

// --- [像素美術素材] ---
const PX_SPRITES = [
    'fence_lv1','fence_lv2','fence_lv3','path','lantern','torii',
    'pool_lv1','pool_lv2','pool_lv3','pool_lv4','pool_lv5',
    'pool_lv1_sunk','pool_lv2_sunk','pool_lv3_sunk','pool_lv4_sunk','pool_lv5_sunk','construct_site_sunk', // v1.0.69：去掉側面的「沉入地面」版池/工地，優先使用；舊圖只在載入失敗時當退路
    'tile_grass1','tile_grass2','tile_sand','tile_shallow','tile_ocean','tile_river','tile_waterfall','tile_mountain',
    'mt_r1','mt_r2','mt_r3','mt_s1','mt_s2','mt_m1','mt_m2','mt_l1','mt_l2','wf_cascade','wf_cliff','wave_glint','riv_foam','riv_rapids','riv_spray','riv_crest',
    'npc_patrol','npc_sweep','npc_doudou','npc_doudou_walk','construct_site','worker_tanuki','worker_kappa',
    'worker_tanuki_up','worker_tanuki_down','worker_kappa_up','worker_kappa_down'
];
for (let i = 0; i < 10; i++) PX_SPRITES.push('yk_' + i, 'yk_' + i + '_bath');
// 所有世界貼圖以 2x 解析度繪製，顯示時乘 1/ART_RES；版面（64x32 格、深度、位置）不變
const ART_RES = 2;
const ART_S = 1 / ART_RES;
// --- [部件骨架動畫] 只有 YK_RIGS 內有部件美術的妖怪使用；其餘妖怪維持舊的單張精靈 ---
// 部件由 192x184 原畫布裁出：x,y=左上角、p=旋轉軸（畫布座標）；陣列順序即由後到前的繪製順序。
const PX_SPRITE_VER = { npc_doudou: '1.0.91', npc_doudou_walk: '1.0.91', pool_lv1: '1.0.93', pool_lv2: '1.0.93', pool_lv3: '1.0.93', pool_lv4: '1.0.93', pool_lv5: '1.0.93', pool_lv1_sunk: '1.0.93', pool_lv2_sunk: '1.0.93', pool_lv3_sunk: '1.0.93', pool_lv4_sunk: '1.0.93', pool_lv5_sunk: '1.0.93', fence_lv1: '1.0.93', fence_lv2: '1.0.93', fence_lv3: '1.0.93', lantern: '1.0.93', torii: '1.0.93', construct_site: '1.0.93', construct_site_sunk: '1.0.93', path: '1.0.93' }; // 個別貼圖版本（同檔名換新圖時只升這幾張的 ?v=，未列出者維持 '1.0.72'，避免全部玩家重抓）；v1.0.93 場景建築換寫實材質 Q 版 3D 畫風（同檔名換圖，只升這幾張）
const YK_RIG_VER = '1.0.72';
const YK_RIGS = { 0: { base: [96, 184], baseW: 100, parts: [
    { n: 'tail_back', x: 67, y: 0, w: 68, h: 97, p: [113, 106] },
    { n: 'tail_mid', x: 115, y: 10, w: 66, h: 93, p: [113, 106] },
    { n: 'leg_front_far', x: 26, y: 120, w: 23, h: 58, p: [37, 126] },
    { n: 'leg_back_far', x: 74, y: 118, w: 27, h: 55, p: [87, 124] },
    { n: 'body', x: 0, y: 85, w: 129, h: 65, p: [70, 120] },
    { n: 'leg_back_near', x: 101, y: 118, w: 28, h: 59, p: [114, 124] },
    { n: 'leg_front_near', x: 46, y: 120, w: 27, h: 64, p: [58, 128] },
    { n: 'tail_front', x: 118, y: 58, w: 74, h: 97, p: [113, 106] },
    { n: 'head', x: 0, y: 13, w: 69, h: 88, p: [44, 92] } ] } };
for (const id in YK_RIGS) YK_RIGS[id].parts.forEach(p => PX_SPRITES.push('yk_' + id + '_p_' + p.n)); // 部件圖與一般貼圖同流程載入
// RIGPOSE_START
// 純數學（無 Phaser）：回傳部件相對基準姿勢的 { angleDeg(順時針為正，翻轉前), dy(畫布px，負=向上), scaleY }
// tSec=秒（含個體相位）；walkAmt 0=站立 1=行走；tailPh=尾巴相位累加器（省略時以 tSec 推算）
function rigPose(name, tSec, walkAmt, tailPh) {
    const TAU = Math.PI * 2, lerp = (a, b, k) => a + (b - a) * k;
    const w = TAU * tSec / 0.5, bob = Math.abs(Math.sin(w)) * 3 * walkAmt, breathe = (1 - walkAmt) * Math.sin(TAU * tSec / 2.4) * 0.02;
    let angleDeg = 0, dy = 0, scaleY = 1;
    if (name.indexOf('leg_') === 0) {
        const ph = (name === 'leg_front_near' || name === 'leg_back_far') ? 0 : Math.PI;
        angleDeg = Math.sin(w + ph) * 16 * walkAmt; dy = -0.4 * bob;
    } else if (name === 'body') { dy = -bob; scaleY = 1 + breathe; }
    else if (name === 'head') { angleDeg = walkAmt * Math.sin(2 * w + 0.6) * 2.5 + (1 - walkAmt) * Math.sin(TAU * tSec / 2.4 + 1) * 1.5; dy = -bob - breathe * 30; }
    else if (name.indexOf('tail_') === 0) {
        const k = name === 'tail_back' ? 0 : name === 'tail_mid' ? 1 : 2, amp = lerp(3 + k, 5 + 1.5 * k, walkAmt);
        const ph = tailPh !== undefined ? tailPh : TAU * tSec / lerp(2.0, 0.9, walkAmt);
        angleDeg = Math.sin(ph - 0.7 * k) * amp; dy = -bob;
    }
    return { angleDeg, dy, scaleY };
}
// RIGPOSE_END
// 場景內的活動骨架；由 update() 統一驅動（零 tween）
const ykRigs = [];
function makeYokaiRig(scene, sprite, id, baseKey) {
    const def = YK_RIGS[id];
    if (!def || !def.parts.every(p => scene.textures.exists('px_yk_' + id + '_p_' + p.n))) return null; // 缺任何部件 → 沿用舊精靈
    const S = ART_S * def.baseW / 192, imgs = {};
    const ct = scene.add.container(sprite.x, sprite.y).setScale(S).setVisible(false);
    def.parts.forEach(p => {
        let im = scene.add.image(p.p[0] - def.base[0], p.p[1] - def.base[1], 'px_yk_' + id + '_p_' + p.n).setOrigin((p.p[0] - p.x) / p.w, (p.p[1] - p.y) / p.h);
        ct.add(im); imgs[p.n] = { im, y0: im.y };
    });
    const r = { sprite, ct, imgs, baseKey, S, off: Math.random() * 10, walk: 0, tailPh: Math.random() * 6.28, lastX: sprite.x, lastY: sprite.y, lastMove: -1e9, lastT: 0, on: true };
    sprite.setVisible(false); // 走路貼圖由骨架代畫；update 會在貼圖換成泡湯等姿勢時把精靈顯示回來
    ykRigs.push(r);
    sprite.once('destroy', () => { let i = ykRigs.indexOf(r); if (i >= 0) ykRigs.splice(i, 1); ct.destroy(); });
    return r;
}
function updateYokaiRigs(time) {
    if (!ykRigs.length) return;
    const view = selfRef.cameras.main.worldView, M = 80;
    for (let i = 0; i < ykRigs.length; i++) {
        const r = ykRigs[i], sp = r.sprite, dt = Math.min(100, Math.max(0, time - r.lastT)); r.lastT = time;
        const moved = Math.abs(sp.x - r.lastX) + Math.abs(sp.y - r.lastY) > 0.05; r.lastX = sp.x; r.lastY = sp.y;
        if (moved) r.lastMove = time;
        // 只有顯示一般走路貼圖時才用骨架；泡湯（_bath 貼圖）等其他狀態仍畫原圖
        const rigOn = sp.active && sp.texture.key === r.baseKey && sp.scaleX === ART_S && sp.angle === 0;
        if (rigOn !== r.on) { r.on = rigOn; sp.setVisible(!rigOn); }
        const inView = rigOn && sp.alpha > 0 && sp.x > view.x - M && sp.x < view.right + M && sp.y > view.y - M && sp.y < view.bottom + 2 * M;
        r.ct.setVisible(inView);
        if (!inView) continue;
        const target = time - r.lastMove < 100 ? 1 : 0;
        r.walk += Math.sign(target - r.walk) * Math.min(Math.abs(target - r.walk), dt / 150);
        const t = time / 1000 + r.off, tau = Math.PI * 2;
        r.tailPh += dt / 1000 * tau / (2.0 + (0.9 - 2.0) * r.walk);
        r.ct.setPosition(sp.x, sp.y).setDepth(sp.depth).setAlpha(sp.alpha).setScale(sp.flipX ? -r.S : r.S, r.S);
        for (const n in r.imgs) { const o = r.imgs[n], q = rigPose(n, t, r.walk, r.tailPh); o.im.setAngle(q.angleDeg).setY(o.y0 + q.dy).setScale(1, q.scaleY); }
    }
}
// 磚菱形左右頂點所在的貼圖像素列（2x 貼圖像素）。
// v1.0.69：*_sunk 為去掉土/石側面的新圖，量測值 = 頂面菱形左右頂點列（lv1 35 / lv2 46 / lv3 52 / lv4 55 / lv5 64 / 工地 116）；
// 舊圖(px_pool_lvN)的 lv3–5 數值其實是圍籬最寬列，只留作載入失敗時的退路。
const PX_CORNER_Y = { px_pool_lv1:35, px_pool_lv2:47, px_pool_lv3:38, px_pool_lv4:40, px_pool_lv5:46, px_tile_mountain:61, px_construct_site:116,
    px_pool_lv1_sunk:35, px_pool_lv2_sunk:46, px_pool_lv3_sunk:52, px_pool_lv4_sunk:55, px_pool_lv5_sunk:64, px_construct_site_sunk:116 };
// 各貼圖「頂面菱形」寬度（2x 貼圖像素）；顯示縮放 = POOL_VIS_TILES 格寬 / 此寬度（見 poolArtScale）
const PX_ART_W = { px_pool_lv1:128, px_pool_lv2:128, px_pool_lv3:133, px_pool_lv4:147, px_pool_lv5:166, px_construct_site:150,
    px_pool_lv1_sunk:128, px_pool_lv2_sunk:128, px_pool_lv3_sunk:133, px_pool_lv4_sunk:147, px_pool_lv5_sunk:166, px_construct_site_sunk:150 };
const TILE_PX2 = 2 * 32 * ART_RES; // 一格菱形寬（貼圖像素）
// v1.0.69：所有等級(Lv1–Lv10，>5 沿用 lv5 圖)與工地的頂面菱形顯示寬度 = POOL_VIS_TILES 格（取代 v1.0.65/68 的「縮到 1 格」）。
function poolArtScale(key) { return POOL_VIS_TILES * TILE_PX2 * ART_S / (PX_ART_W[key] || 128); }
// 沉入地面的新圖優先，舊圖為退路；都沒有 → null（改用程序繪製）
function poolArtKey(scene, lvl) { let n = Math.min(5, Math.max(1, lvl || 1)), k = 'px_pool_lv' + n + '_sunk'; if (hasPx(scene, k)) return k; k = 'px_pool_lv' + n; return hasPx(scene, k) ? k : null; }
function siteArtKey(scene) { return hasPx(scene, 'px_construct_site_sunk') ? 'px_construct_site_sunk' : (hasPx(scene, 'px_construct_site') ? 'px_construct_site' : null); }
// v1.0.69：Lv 標籤放在放大後菱形的前（南）尖端：中心 sy+16 + 半高 (POOL_VIS_TILES*16) - 2；深度只比自己的池圖(+0.1)/泡湯者(+0.15)高一點，
// 所以更靠前（x+y 更大）的鄰池會自然蓋住它，自己的美術則永遠蓋不到它。
const LVL_LABEL_Y = 41, LVL_LABEL_DEPTH = 0.2;
const LVL_LABEL_STYLE = { fontSize: '10px', fill: '#fff', fontStyle: 'bold', stroke: '#000', strokeThickness: 2 };
// v1.0.65：溫泉池佔地（所有等級目前都是 1x1，只有美術會長高）。未來若要更大佔地，只改這一處。
function poolFootprint(gx, gy, lvl) {
    return [{ x: gx, y: gy }];
}
// v1.0.68：保留區（reserved area）= 溫泉那一格 + 周圍 8 格（3x3，裁切到地圖內）。
// 溫泉本身仍是 1x1 佔地（poolFootprint 不變，客人只繞開池那一格；保留區內的格子仍可走）。
// 規則（建造 / 升級 / 搬移 / 商店放置 / 舊存檔整理 共用）：
//  1. 任何溫泉（含施工中的工地）的保留區內，不可有「其他溫泉的池格」、商店建築、鳥居（torii）或任何非小型裝飾。
//     ⇒ 兩座溫泉的格子必須切比雪夫距離 >= 2（中間至少隔一格）；兩座的保留區環可以互相重疊。
//  2. 小型裝飾（isSmallDecor：石板路 path、圍欄/城牆 fence、燈籠 lantern）可以放在保留區內，
//     但永遠不能放在溫泉那一格本身。
//  3. 反向也成立：把大型裝飾放進既有溫泉的保留區會被拒絕；蓋新溫泉時，若它的 3x3 內有大型裝飾或其他池格也會被拒絕。
//  4. 升級既有溫泉不受保留區影響（只檢查自己那一格），所以「過擠」的舊溫泉仍可升級。
//  5. 保留區內的格子不必是已解鎖/可走的土地（只有池格本身要是已解鎖、status 0 的陸地）。
//  6. v1.0.69：放大後的池圖（POOL_VIS_TILES=1.7 格寬）會蓋到上下左右 4 個鄰格（「覆蓋格」poolCoverTiles），
//     覆蓋格上不可有任何裝飾（路/燈籠/圍欄也不行），客人也不能走（唯一例外：該池的「入口格」poolEntryTile）。
//     四個斜角環格只有角落被蓋到，仍依規則 2 可放小型裝飾。
// 若日後 poolFootprint 對高等級變大，只要改 poolFootprint，放置檢查會跟著變。
const POOL_MAX_LEVEL = 10;
const SMALL_DECOR_IDS = ['path', 'fence', 'lantern'];
// 小型裝飾白名單：參數可為裝飾物件（itemId）或商店商品（id）。torii 與其他任何東西都不是小型。
function isSmallDecor(o) { let id = o && (o.itemId || o.id); return SMALL_DECOR_IDS.indexOf(id) >= 0; }
function poolReservedFootprint(gx, gy) {
    let fp = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        let x = gx + dx, y = gy + dy;
        if (x >= 0 && y >= 0 && x < gridSize && y < gridSize) fp.push({ x: x, y: y });
    }
    return fp;
}
function inFootprint(fp, cx, cy) { for (let i = 0; i < fp.length; i++) if (fp[i].x === cx && fp[i].y === cy) return true; return false; }
// 在 (gx,gy) 蓋/放一座溫泉，其保留區是否與其他溫泉(P) / 大型裝飾(D) 衝突
function spacingConflict(gx, gy, selfPool, P, D) {
    for (let k = 0; k < P.length; k++) { let p = P[k]; if (p !== selfPool && Math.max(Math.abs(p.gridX - gx), Math.abs(p.gridY - gy)) < 2) return true; }
    for (let k = 0; k < D.length; k++) { let d = D[k]; if (!isSmallDecor(d) && Math.max(Math.abs(d.gx - gx), Math.abs(d.gy - gy)) < 2) return true; }
    return false;
}
// 大型裝飾 d 是否位在某座溫泉的保留區內
function decorInRing(d, P) {
    if (isSmallDecor(d)) return false;
    for (let k = 0; k < P.length; k++) if (Math.max(Math.abs(P[k].gridX - d.gx), Math.abs(P[k].gridY - d.gy)) < 2) return true;
    return false;
}
// 此等級的佔地是否放得下：全在已解鎖陸地、池格上沒有任何裝飾/其他溫泉；新建（selfPool 為空）時另外檢查保留區。
// selfPool = 正在升級的池（自己的格不算衝突；升級不檢查保留區）。P / D = 要比對的溫泉與裝飾陣列。
function poolSpaceOkIn(gx, gy, lvl, selfPool, P, D) {
    let fp = poolFootprint(gx, gy, lvl);
    for (let i = 0; i < fp.length; i++) {
        let cx = fp[i].x, cy = fp[i].y;
        if (cx < 0 || cy < 0 || cx >= gridSize || cy >= gridSize || !mapData[cy] || !mapData[cy][cx]) return false;
        let tile = mapData[cy][cx];
        let own = !!selfPool && inFootprint(poolFootprint(selfPool.gridX, selfPool.gridY, selfPool.level), cx, cy);
        if (!tile.unlocked) return false;
        if (!own && tile.status !== 0) return false;
        for (let k = 0; k < P.length; k++) {
            let p = P[k];
            if (p === selfPool) continue;
            if (inFootprint(poolFootprint(p.gridX, p.gridY, p.level), cx, cy)) return false;
        }
        for (let k = 0; k < D.length; k++) if (D[k].gx === cx && D[k].gy === cy) return false;
    }
    if (!selfPool && (spacingConflict(gx, gy, null, P, D) || coverHasDecor(gx, gy, D, null))) return false; // v1.0.69：新池的 4 個覆蓋格上不可有任何裝飾
    return true;
}
function poolSpaceOk(gx, gy, lvl, selfPool) { return poolSpaceOkIn(gx, gy, lvl, selfPool, pools, decors) && (selfPool || accessKeptAfter({ newPool: { x: gx, y: gy } })); } // v1.0.70：新建要通過「不讓任何池失去入口」；升級不檢查
// 統一的放置/搬移合法性。kind = 'pool' | 'decor'（商店建築/裝飾/路，1x1）。
// self = 正在搬移的物件（pool 或 decor 物件）；item = 新放置的商店商品（無 self 時用來判斷是否小型裝飾）。
function placementValidIn(gx, gy, kind, self, item, P, D) {
    let selfPool = kind === 'pool' ? self : null, selfDecor = kind === 'decor' ? self : null;
    if (gx < 0 || gy < 0 || gx >= gridSize || gy >= gridSize || !mapData[gy] || !mapData[gy][gx]) return false;
    let tile = mapData[gy][gx];
    if (!tile.unlocked) return false;
    let own = (selfPool && selfPool.gridX === gx && selfPool.gridY === gy) || (selfDecor && selfDecor.gx === gx && selfDecor.gy === gy);
    if (!own && tile.status !== 0) return false;
    for (let k = 0; k < P.length; k++) { let p = P[k]; if (p !== selfPool && p.gridX === gx && p.gridY === gy) return false; }
    for (let k = 0; k < D.length; k++) { let d = D[k]; if (d !== selfDecor && d.gx === gx && d.gy === gy) return false; }
    if (kind === 'pool') return !spacingConflict(gx, gy, selfPool, P, D) && !coverHasDecor(gx, gy, D, null);
    // v1.0.69：任何裝飾（含路/燈籠/圍欄）都不可放在任何溫泉的覆蓋格上
    if (tileInAnyCover(gx, gy, P, null)) return false;
    // 裝飾：小型可進保留區的斜角格（池格本身已被上面擋掉）；大型/未知一律不可進任何保留區
    if (!isSmallDecor(selfDecor || item)) for (let k = 0; k < P.length; k++) if (Math.max(Math.abs(P[k].gridX - gx), Math.abs(P[k].gridY - gy)) < 2) return false;
    return true;
}
function placementValid(gx, gy, kind, self, item) {
    if (!placementValidIn(gx, gy, kind, self, item, pools, decors)) return false;
    if (kind === 'pool') return accessKeptAfter(self ? { pool: self, toX: gx, toY: gy } : { newPool: { x: gx, y: gy } });
    let src = self || item || {};
    return accessKeptAfter({ decor: { obj: self || null, gx: gx, gy: gy, itemId: src.itemId || src.id, isWall: !!src.isWall } });
}
// v1.0.70：模擬提案後的佈局。原本有進出格的每座池（以及被搬移/新建的池本身）提案後都必須仍有進出格，否則拒絕。
// ch = { pool, toX, toY } 搬池 | { newPool:{x,y} } 新建 | { decor:{obj|null, gx, gy, itemId, isWall} } 放/搬裝飾。回傳 true = 可行。
// 池 q 在 (P,D) 下是否有進出格。等價於 poolAccessTile(q,{pools:P,decors:D}) !== null：poolEntries 只有在「沒有任何合格覆蓋格」時才回傳 null
// （BFS 只用來在多個候選中挑一個），所以只需檢查候選存在與否，不必跑 BFS。cs = 預先建好的 {poolKeys, decorAny, owners}。
function accessCtx(P, D) {
    let n = gridSize, poolKeys = new Set(), decorAt = new Map(), owners = new Map();
    for (let i = 0; i < P.length; i++) poolKeys.add(P[i].gridY * n + P[i].gridX);
    for (let i = 0; i < D.length; i++) decorAt.set(D[i].gy * n + D[i].gx, D[i]);
    for (let i = 0; i < P.length; i++) { let c = poolCoverTiles(P[i]); for (let j = 0; j < c.length; j++) { let k = c[j].y * n + c[j].x; owners.set(k, (owners.get(k) || 0) + 1); } }
    return { P: P, D: D, poolKeys: poolKeys, decorAt: decorAt, owners: owners };
}
function hasAccessFast(pool, cx) {
    let n = gridSize, cov = poolCoverTiles(pool);
    for (let i = 0; i < cov.length; i++) {
        let x = cov[i].x, y = cov[i].y, k = y * n + x, t = mapData[y] && mapData[y][x];
        if (t && t.unlocked && (t.status === 0 || t.status === -1) && !cx.poolKeys.has(k) && !cx.decorAt.has(k) && cx.owners.get(k) === 1) return true;
    }
    let ds = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
    for (let i = 0; i < 4; i++) {
        let x = pool.gridX + ds[i][0], y = pool.gridY + ds[i][1];
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        let t = mapData[y] && mapData[y][x], k = y * n + x;
        if (!t || !t.unlocked || (t.status !== 0 && t.status !== -1) || cx.owners.has(k)) continue;
        if (cx.poolKeys.has(k)) continue;
        let d = cx.decorAt.get(k);
        if (d && (d.isWall || d.itemId !== 'path')) continue;
        return true;
    }
    return false;
}
function accessObjId(o) { if (!o) return 0; let v = accessObjIds.get(o); if (!v) { v = ++accessObjSeq; accessObjIds.set(o, v); } return v; }
function accessKeptAfter(ch, P0, D0) {
    let memoKey = null;
    if (!P0 && !D0) { // 預設（目前佈局）：依 layoutEpoch 記憶化
        if (accessMemoEpoch !== layoutEpoch) { accessMemo.clear(); accessMemoEpoch = layoutEpoch; }
        memoKey = ch.newPool ? 'n|' + ch.newPool.x + '|' + ch.newPool.y
            : ch.pool ? 'p|' + accessObjId(ch.pool) + '|' + ch.toX + '|' + ch.toY
            : 'd|' + accessObjId(ch.decor.obj) + '|' + ch.decor.gx + '|' + ch.decor.gy + '|' + ch.decor.itemId + '|' + (ch.decor.isWall ? 1 : 0);
        let hit = accessMemo.get(memoKey); if (hit !== undefined) return hit;
    }
    P0 = P0 || pools; D0 = D0 || decors;
    let cx0 = accessCtx(P0, D0);
    let before = P0.map(function(q) { return hasAccessFast(q, cx0); });
    let P = P0.map(function(q) { return ch.pool === q ? { gridX: ch.toX, gridY: ch.toY, level: q.level } : q; });
    let D = D0.slice();
    if (ch.newPool) P.push({ gridX: ch.newPool.x, gridY: ch.newPool.y, level: 1 });
    if (ch.decor) { if (ch.decor.obj) D = D.filter(function(d) { return d !== ch.decor.obj; }); D.push({ gx: ch.decor.gx, gy: ch.decor.gy, itemId: ch.decor.itemId, isWall: !!ch.decor.isWall }); }
    let patched = [];
    let setSt = function(x, y, v) { patched.push([x, y, mapData[y][x].status]); mapData[y][x].status = v; };
    let ok = true;
    try {
        if (ch.pool && (ch.pool.gridX !== ch.toX || ch.pool.gridY !== ch.toY)) { let st = mapData[ch.pool.gridY][ch.pool.gridX].status; setSt(ch.pool.gridX, ch.pool.gridY, 0); setSt(ch.toX, ch.toY, st || 1); }
        if (ch.newPool) setSt(ch.newPool.x, ch.newPool.y, 1);
        let cx = accessCtx(P, D);
        for (let i = 0; i < P.length && ok; i++) {
            let mustHave = i >= P0.length || (ch.pool === P0[i] && (ch.pool.gridX !== ch.toX || ch.pool.gridY !== ch.toY)) || before[i];
            if (mustHave && !hasAccessFast(P[i], cx)) ok = false;
        }
    } finally {
        for (let i = patched.length - 1; i >= 0; i--) mapData[patched[i][1]][patched[i][0]].status = patched[i][2];
    }
    if (memoKey !== null) accessMemo.set(memoKey, ok);
    return ok;
}
// POOLCOVER_START
// v1.0.69：放大後的池圖（頂面菱形寬 POOL_VIS_TILES 格 ≈ 1.7）。菱形在格座標中是以池格中心為中心、半徑 POOL_ART_HALF(0.85) 的正方形，
// 所以會往上下左右 4 個鄰格各蓋進約 0.35 格（斜角環格只有角落被蓋到）。
const POOL_VIS_TILES = 1.7;
const POOL_ART_HALF = POOL_VIS_TILES / 2;
// 路線避障半徑 = 池圖半徑 + 0.13 格（吸收客人 ±1.5px 搖擺與最多 3px 彈跳）；< 1，所以斜角環格與入口格的中心仍可通行
const POOL_KEEP_R = POOL_ART_HALF + 0.13;
// 覆蓋格 = 池格 4 個正交鄰格（裁切到地圖內）。順序即入口偏好：前方（較大 gx+gy，客人站在池圖前面）優先，再後方。
function poolCoverTiles(pool) {
    let out = [], d = [[0, 1], [1, 0], [-1, 0], [0, -1]];
    for (let i = 0; i < 4; i++) { let x = pool.gridX + d[i][0], y = pool.gridY + d[i][1]; if (x >= 0 && y >= 0 && x < gridSize && y < gridSize) out.push({ x: x, y: y }); }
    return out;
}
function isCoverTileOf(pool, x, y) { return Math.abs(pool.gridX - x) + Math.abs(pool.gridY - y) === 1; }
function tileInAnyCover(x, y, P, except) { for (let k = 0; k < P.length; k++) if (P[k] !== except && isCoverTileOf(P[k], x, y)) return true; return false; }
// (gx,gy) 若蓋/放一座池，它的 4 個覆蓋格上是否已有（非 selfDecor 的）裝飾
function coverHasDecor(gx, gy, D, selfDecor) { for (let k = 0; k < D.length; k++) if (D[k] !== selfDecor && Math.abs(D[k].gx - gx) + Math.abs(D[k].gy - gy) === 1) return true; return false; }
function decorOnCover(d, P) { return tileInAnyCover(d.gx, d.gy, P, null); }
// 入口格：覆蓋格之一，保持可走，客人由此進出池。條件（確定性）：在地圖內、已解鎖陸地(status 0/-1)、不是任何池格/工地格、沒有任何裝飾、
// 不在「其他池」的覆蓋格內，且「真的走得到」——各候選格由可走格 BFS 的連通大小比較（上限 400），取連通最大者（避免被圍在死角），同大小依偏好順序。
// 靜態檢查（不含可達性）：在 (gx,gy) 放池，是否至少有一個覆蓋格可當入口（用於整理舊存檔時挑新位置，避免搬到沒有入口的地方）
function coverEntryPossible(gx, gy, selfPool, P, D) {
    let fake = { gridX: gx, gridY: gy };
    return poolCoverTiles(fake).some(function(c) {
        let t = mapData[c.y] && mapData[c.y][c.x];
        if (!t || !t.unlocked || (t.status !== 0 && t.status !== -1)) return false;
        if (P.some(function(q) { return q !== selfPool && (q.gridX === c.x && q.gridY === c.y || isCoverTileOf(q, c.x, c.y)); })) return false;
        return !D.some(function(d) { return d.gx === c.x && d.gy === c.y; });
    });
}
// 回傳 Map<池格 key, {x,y}|null>；null = 沒有任何合格覆蓋格（該池視為 crowded，客人改用 poolAccessTile 的斜角退路）。
// 以 池/裝飾 位置的雜湊快取；地形(解鎖)變動時呼叫 invalidatePoolEntries()。
let entryCache = null, entrySig = 0, bfsBase = null;
// v1.0.70：layoutEpoch 在任何 池/裝飾/地形 變動（invalidatePoolEntries / invalidateRoutes）時遞增；placementValid 的進出格檢查依 epoch 記憶化。
let layoutEpoch = 0, accessMemo = new Map(), accessMemoEpoch = -1, accessObjIds = new WeakMap(), accessObjSeq = 0;
function invalidatePoolEntries() { entryCache = null; layoutEpoch++; }
function poolEntries(P, D) {
    let n = gridSize, sig = (P.length * 7919 + D.length) | 0;
    for (let i = 0; i < P.length; i++) sig = (sig * 31 + P[i].gridX * 1009 + P[i].gridY) | 0;
    for (let i = 0; i < D.length; i++) sig = (sig * 31 + D[i].gx * 1013 + D[i].gy * 7 + (D[i].itemId === 'path' && !D[i].isWall ? 1 : 2)) | 0;
    if (entryCache && entrySig === sig) return entryCache;
    let pk = function(p) { return p.gridY * n + p.gridX; };
    let poolKeys = new Set(), decorAt = new Map(), owners = new Map();
    P.forEach(function(p) { poolKeys.add(pk(p)); });
    D.forEach(function(d) { decorAt.set(d.gy * n + d.gx, d); });
    P.forEach(function(p) { poolCoverTiles(p).forEach(function(c) { let k = c.y * n + c.x; if (!owners.has(k)) owners.set(k, []); owners.get(k).push(pk(p)); }); });
    let standable = function(x, y) { if (x < 0 || y < 0 || x >= n || y >= n) return false; let t = mapData[y] && mapData[y][x]; return !!t && t.unlocked && (t.status === 0 || t.status === -1); };
    let cand = new Map();
    P.forEach(function(p) {
        cand.set(pk(p), poolCoverTiles(p).filter(function(c) {
            let k = c.y * n + c.x;
            return standable(c.x, c.y) && !poolKeys.has(k) && !decorAt.has(k) && owners.get(k).length === 1;
        }));
    });
    let chosen = new Map();
    P.forEach(function(p) { let l = cand.get(pk(p)); chosen.set(pk(p), l.length ? l[0] : null); }); // 先假設各池取偏好第一個，再逐池用可達性修正
    // v1.0.70 效能：格子的「與覆蓋層無關」封鎖狀態以 stamp 陣列惰性快取（0 可走 / 1 擋住 / 2 可走但為某池覆蓋格，需逐池判斷）；BFS 全用整數陣列，結果與舊版逐格相同。
    if (!bfsBase || bfsBase.n !== n) bfsBase = { n: n, stamp: new Int32Array(n * n), val: new Uint8Array(n * n), vis: new Int32Array(n * n), visGen: 0, gen: 0, q: new Int32Array(1024) };
    let B = bfsBase, gen = ++B.gen;
    if (gen > 2000000000) { B.stamp.fill(0); B.gen = gen = 1; }
    let baseBlk = function(x, y) { // 呼叫端保證 x,y 在地圖內
        let k = y * n + x;
        if (B.stamp[k] === gen) return B.val[k];
        let v;
        if (!standable(x, y)) v = 1;
        else { let d = decorAt.get(k); v = (d && (d.isWall || d.itemId !== 'path')) || poolKeys.has(k) ? 1 : (owners.has(k) ? 2 : 0); }
        B.stamp[k] = gen; B.val[k] = v; return v;
    };
    let blockedAt = function(x, y, ovKey, ovEntry) {
        if (x < 0 || y < 0 || x >= n || y >= n) return true;
        let v = baseBlk(x, y);
        if (v !== 2) return v === 1;
        let o = owners.get(y * n + x);
        for (let i = 0; i < o.length; i++) { let e = o[i] === ovKey ? ovEntry : chosen.get(o[i]); if (!e || e.x !== x || e.y !== y) return true; }
        return false;
    };
    let compSize = function(c, key) {
        let vis = B.vis, q = B.q, tag = ++B.visGen, head = 0, tail = 0, size = 1, CAP = 400;
        if (tag > 2000000000) { vis.fill(0); B.visGen = tag = 1; }
        vis[c.y * n + c.x] = tag; q[tail++] = c.x; q[tail++] = c.y;
        while (head < tail && size < CAP) {
            let cx = q[head++], cy = q[head++];
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                let nx = cx + dx, ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
                let nk = ny * n + nx;
                if (vis[nk] === tag || blockedAt(nx, ny, key, c)) continue;
                if (dx && dy && (blockedAt(cx, ny, key, c) || blockedAt(nx, cy, key, c))) continue; // 與 findGuestPath 相同：斜走需兩側正交格可走
                vis[nk] = tag; size++; q[tail++] = nx; q[tail++] = ny;
            }
        }
        return size;
    };
    P.forEach(function(p) {
        let key = pk(p), l = cand.get(key);
        if (l.length < 2) return;
        let sizes = l.map(function(c) { return compSize(c, key); }), best = Math.max.apply(null, sizes);
        chosen.set(key, l[sizes.indexOf(best)]);
    });
    entryCache = chosen; entrySig = sig;
    return chosen;
}
// ctx（可省略）：{ pools, decors }。回傳該池的入口格 {x,y} 或 null
function poolEntryTile(pool, ctx) {
    let m = poolEntries(ctx && ctx.pools || pools, ctx && ctx.decors || decors);
    return m.get(pool.gridY * gridSize + pool.gridX) || null;
}
// 客人實際使用的進出格：入口格；沒有入口 → 斜角環格中第一個可走、不被別池覆蓋、無非路裝飾的格（前方優先）；都沒有 → null
function poolAccessTile(pool, ctx) {
    let P = ctx && ctx.pools || pools, D = ctx && ctx.decors || decors;
    let e = poolEntryTile(pool, ctx);
    if (e) return e;
    let ds = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
    for (let i = 0; i < 4; i++) {
        let x = pool.gridX + ds[i][0], y = pool.gridY + ds[i][1];
        if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) continue;
        let t = mapData[y] && mapData[y][x];
        if (!t || !t.unlocked || (t.status !== 0 && t.status !== -1) || tileInAnyCover(x, y, P, null)) continue;
        if (P.some(function(q) { return q.gridX === x && q.gridY === y; })) continue;
        if (D.some(function(d) { return d.gx === x && d.gy === y && (d.isWall || d.itemId !== 'path'); })) continue;
        return { x: x, y: y };
    }
    return null;
}
// POOLCOVER_END
// v1.0.70：螢幕點 (px,py) 是否在池格 (gx,gy) 的水面菱形內（格座標中以池格中心為中心、半徑 POOL_ART_HALF+0.15 的正方形；容許泡湯搖擺）。離場滑動的起點檢查用。
function inPoolDiamond(px, py, gx, gy, offX, offY, hw, hh) {
    let cx = offX + (gx - gy) * hw, cy = offY + (gx + gy) * hh + GUEST_FOOT_Y;
    return (Math.abs(px - cx) / hw + Math.abs(py - cy) / hh) / 2 <= POOL_ART_HALF + 0.15;
}
// v1.0.69：泡湯位置表（水面菱形內的相對座標：x = 池圖半寬比例、y = 池圖半高比例；0,0 = 水面中心），第一隻在中央、之後左右/前後錯開
const BATH_SLOTS = [[0, 0.1], [-0.26, -0.1], [0.26, -0.1], [-0.16, 0.25], [0.16, 0.25], [0, -0.32], [0, 0.45]];
const BATH_W_FRAC = 0.47; // 泡湯者身寬 / 池圖寬
// POOLFP_END
// MIGRATE_START
// v1.0.68：舊存檔一次性整理（純資料：pools / decors / mapData；不碰貼圖，貼圖由呼叫端依 moves 平移）。
// 1) 溫泉依「等級高→低、再依原順序」處理：與已定案溫泉距離<2 或保留區內有大型裝飾者，搬到最近的合法格
//    （切比雪夫環由近到遠，同環依曼哈頓距離、y、x；最遠找 12 格）。搬不走 → pool.crowded = true（原地保留，不阻擋升級）。
// 2) 之後，仍在某溫泉保留區內的大型裝飾（torii…）同樣搬到最近的合法格，搬不走 → decor.crowded = true。
// 3) v1.0.69：任何池的覆蓋格(上下左右 4 格)上的裝飾（大小型皆是，含路/燈籠/圍欄）同樣搬到最近的合法格（placementValidIn：不在池格/覆蓋格、
//    大型也不進保留區），搬不走 → decor.crowded = true。其餘小型裝飾（斜角環格等）留在原地。
// 4) 覆蓋格裡找不到任何合格入口格（poolEntryTile 為 null）的池標 crowded（客人改用斜角退路，仍可營業/升級）。
// 已標 crowded 的物件不再重試（可由玩家手動搬移；成功搬移會清除標記）。
// 回傳 { moves:[{kind,obj,fx,fy,tx,ty,st}], crowded:[obj…] }；搬移時：舊池格 status→0，新池格取得原 status（等級）。
function migrateSpacing() {
    let res = { moves: [], crowded: [] };
    try { return migrateSpacingInner(res); }
    catch (e) { undoSpacingMigration(res); throw e; } // 中途出錯：資料還原後再丟出，不留半成品
}
function migrateSpacingInner(res) {
    let R = Math.min(gridSize, 12);
    let findSpot = function(x0, y0, ok) {
        for (let r = 1; r <= R; r++) {
            let cells = [];
            for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                let x = x0 + dx, y = y0 + dy;
                if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) continue;
                cells.push({ x: x, y: y, m: Math.abs(dx) + Math.abs(dy) });
            }
            cells.sort(function(a, b) { return (a.m - b.m) || (a.y - b.y) || (a.x - b.x); });
            for (let i = 0; i < cells.length; i++) if (ok(cells[i].x, cells[i].y)) return cells[i];
        }
        return null;
    };
    let order = pools.map(function(p, i) { return { p: p, i: i }; }).sort(function(a, b) { return (b.p.level - a.p.level) || (a.i - b.i); }).map(function(o) { return o.p; });
    let settled = [];
    order.forEach(function(p) {
        if (!p.crowded && spacingConflict(p.gridX, p.gridY, p, settled, decors)) {
            let spot = findSpot(p.gridX, p.gridY, function(x, y) { return placementValidIn(x, y, 'pool', p, null, pools, decors) && coverEntryPossible(x, y, p, pools, decors) && accessKeptAfter({ pool: p, toX: x, toY: y }); }); // 對照「所有」其他溫泉的目前位置（已定案/未處理/crowded），搬移不會對任何溫泉造成新違規
            if (spot) {
                let fx = p.gridX, fy = p.gridY, st = mapData[fy][fx].status;
                let dup = pools.some(function(q) { return q !== p && q.gridX === fx && q.gridY === fy; }); // 舊存檔兩池疊同格：留給另一座
                mapData[fy][fx].status = dup ? st : 0; mapData[spot.y][spot.x].status = st;
                p.gridX = spot.x; p.gridY = spot.y;
                res.moves.push({ kind: 'pool', obj: p, fx: fx, fy: fy, tx: spot.x, ty: spot.y, st: st });
            } else { p.crowded = true; res.crowded.push(p); }
        }
        settled.push(p);
    });
    decors.slice().forEach(function(d) {
        if (d.crowded || !(decorInRing(d, pools) || decorOnCover(d, pools))) return;
        let spot = findSpot(d.gx, d.gy, function(x, y) { return placementValidIn(x, y, 'decor', d, null, pools, decors) && accessKeptAfter({ decor: { obj: d, gx: x, gy: y, itemId: d.itemId, isWall: d.isWall } }); });
        if (spot) {
            let fx = d.gx, fy = d.gy;
            d.gx = spot.x; d.gy = spot.y;
            res.moves.push({ kind: 'decor', obj: d, fx: fx, fy: fy, tx: spot.x, ty: spot.y, st: 0 });
        } else { d.crowded = true; res.crowded.push(d); }
    });
    invalidatePoolEntries();
    pools.forEach(function(p) { if (!p.crowded && !poolEntryTile(p, null)) { p.crowded = true; res.crowded.push(p); } });
    return res;
}
// 還原 migrateSpacing（存檔失敗時）：只還原資料；貼圖由呼叫端處理。
function undoSpacingMigration(res) {
    for (let i = res.moves.length - 1; i >= 0; i--) {
        let m = res.moves[i];
        if (m.kind === 'pool') { mapData[m.ty][m.tx].status = 0; mapData[m.fy][m.fx].status = m.st; m.obj.gridX = m.fx; m.obj.gridY = m.fy; }
        else { m.obj.gx = m.fx; m.obj.gy = m.fy; }
    }
    res.crowded.forEach(function(o) { o.crowded = false; });
    invalidatePoolEntries();
}
// MIGRATE_END
// TERRAINMIG_START
// v1.0.73：舊存檔（terrainVersion < 3）一次性地形遷移。呼叫時 mapData 已是「新地形 + 新小起始區」（generateNewMap 剛跑完），本函式就地改：
//  · mapData：被保留的格 unlocked = true；其下若是山/河/瀑布一律改草地（status 0）並記入 data.terrainOverrides。
//  · data：unlockedTiles（主島只剩 新起始區 ∪ 每座池/裝飾所在格及其 3x3 保留區 ∪ 各池通往起始區的步道；衛星島的格原封不動）、
//          terrainOverrides、score（+退款）、landBought（價格曲線用的「買來的格數」）、terrainVersion = 3。
//  · 池、裝飾、妖怪、寶石、等級、任務、questStats 一概不碰（建物位置不變，所以不會刪也不會搬）。
// 退款規則：主島上「舊存檔買下、且不在舊免費起始區(±30)、遷移後又被重新上鎖」的格 = lost；
//   refund = 最貴的 k 次舊價購買之和 Σ_{i=E-k..E-1} getTileExpandCost_legacy(i)（E = questStats.expandCount；缺漏則 i=0..k-1）——永不低於原購買價。
// 已是 v3 → 直接回傳 null（冪等；呼叫端不會重跑）。回傳 { refund, lost, landBought, unreachable }。
const OLD_START_HALF = 30;
function islandIndexOfTile(x, y) { // 該格屬於哪座島（以島心距離 <= 半徑+12 判斷；各島互不重疊）
    for (let i = 0; i < islandDatabase.length; i++) {
        let isl = islandDatabase[i];
        if (Math.hypot(x - centerGrid - isl.cx, y - centerGrid - isl.cy) <= isl.radius + 12) return i;
    }
    return -1;
}
function migrateTerrainV3(data) {
    if (!data || data.terrainVersion >= 3) return null;
    const n = gridSize, K = (x, y) => y * n + x, inMap = (x, y) => x >= 0 && y >= 0 && x < n && y < n;
    const isLand = st => st !== -5 && st !== -6 && st !== -7 && st !== -8;
    const isTerr = st => st === -2 || st === -3 || st === -4;
    const oldTiles = Array.isArray(data.unlockedTiles) ? data.unlockedTiles.filter(t => inMap(t[0], t[1])) : [];
    const pls = (data.pools || []).filter(p => inMap(p.x, p.y)), dcs = (data.decors || []).filter(d => inMap(d.x, d.y));
    const ovMain = [];
    const clearTerrain = (x, y, clear6) => { let t = mapData[y][x]; if (isTerr(t.status) || (clear6 && t.status === -6)) { t.status = 0; ovMain.push([x, y]); } };
    // 1) 要保留的主島格：池/裝飾所在格（任何地形都改成草地）+ 池的 3x3 保留區（只收陸地，山/河改草地）
    const keep = new Set();
    const keepTile = (x, y, force) => {
        if (!inMap(x, y) || islandIndexOfTile(x, y) !== 0) return;
        let st = mapData[y][x].status;
        if (!force && (!isLand(st) || st === -6)) return;
        if (force || isTerr(st)) clearTerrain(x, y, force);
        keep.add(K(x, y)); mapData[y][x].unlocked = true;
    };
    pls.forEach(p => { keepTile(p.x, p.y, true); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) keepTile(p.x + dx, p.y + dy, false); });
    dcs.forEach(d => keepTile(d.x, d.y, true));
    // 池格的 status = 等級（與載入流程一致），入口格/封鎖集合才算得對
    pls.forEach(p => { if (islandIndexOfTile(p.x, p.y) === 0) mapData[p.y][p.x].status = p.lvl; });
    // 2) 每座池必須走得到起始區：以載入後的真實規則（poolEntries/poolAccessTile + 與 guestBlockSet 同樣的封鎖）求最短步道，缺的格解鎖（山/河改草地）
    const P = pls.map(p => ({ gridX: p.x, gridY: p.y, level: p.lvl })), D = dcs.map(d => ({ gx: d.x, gy: d.y, itemId: d.id, isWall: !!d.isWall }));
    const unreachable = [];
    const blockSet = () => {
        let s = new Set(), ent = poolEntries(P, D);
        D.forEach(d => { if (d.isWall || d.itemId !== 'path') s.add(K(d.gx, d.gy)); });
        P.forEach(p => { s.add(K(p.gridX, p.gridY)); let e = ent.get(K(p.gridX, p.gridY)); poolCoverTiles(p).forEach(c => { if (!e || e.x !== c.x || e.y !== c.y) s.add(K(c.x, c.y)); }); });
        return s;
    };
    const walkable = (x, y, walls) => inMap(x, y) && mapData[y][x].unlocked && (mapData[y][x].status === 0 || mapData[y][x].status === -1) && !walls.has(K(x, y));
    const startComp = walls => { // 起始區內可走格出發的連通集合（8 向、斜走需兩側正交格可走，同 findGuestPath）
        let seen = new Set(), q = [];
        for (let y = centerGrid - START_HALF; y <= centerGrid + START_HALF; y++) for (let x = centerGrid - START_HALF; x <= centerGrid + START_HALF; x++) if (walkable(x, y, walls)) { seen.add(K(x, y)); q.push([x, y]); }
        for (let h = 0; h < q.length; h++) {
            let [cx, cy] = q[h];
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                let nx = cx + dx, ny = cy + dy;
                if (seen.has(K(nx, ny)) || !walkable(nx, ny, walls)) continue;
                if (dx && dy && (!walkable(cx, ny, walls) || !walkable(nx, cy, walls))) continue;
                seen.add(K(nx, ny)); q.push([nx, ny]);
            }
        }
        return seen;
    };
    const oldSetAll = new Set(oldTiles.map(t => K(t[0], t[1])));
    // 舊規則下「本來走得到」的格：舊解鎖集合（舊地形資訊不在了，除圍欄/非路裝飾/池封鎖外一律視為可走），從舊免費起始區(±30)出發，同樣 8 向不切角
    const oldComp = (() => {
        const walls = blockSet(), ok = (x, y) => inMap(x, y) && oldSetAll.has(K(x, y)) && !walls.has(K(x, y)), seen = new Set(), q = [];
        for (let y = centerGrid - OLD_START_HALF; y <= centerGrid + OLD_START_HALF; y++) for (let x = centerGrid - OLD_START_HALF; x <= centerGrid + OLD_START_HALF; x++) if (ok(x, y)) { seen.add(K(x, y)); q.push([x, y]); }
        for (let h = 0; h < q.length; h++) {
            let [cx, cy] = q[h];
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                let nx = cx + dx, ny = cy + dy;
                if (!ok(nx, ny) || seen.has(K(nx, ny))) continue;
                if (dx && dy && (!ok(cx, ny) || !ok(nx, cy))) continue;
                seen.add(K(nx, ny)); q.push([nx, ny]);
            }
        }
        return seen;
    })();
    const wasReach = pool => { // 這座池遷移前是否走得到：入口格或其 8 鄰格在舊可達集合內
        let acc = poolAccessTile(pool, { pools: P, decors: D });
        if (acc && oldComp.has(K(acc.x, acc.y))) return true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && oldComp.has(K(pool.gridX + dx, pool.gridY + dy))) return true;
        return false;
    };
    // Dijkstra（4 向）：已可走 1、未解鎖草地 2、山/河 5、舊解鎖的沙/村莊格 8；封鎖集合、海不可通過。終點 = 任一已連到起始區的可走格。
    // oldMode：只走「舊解鎖集合 ∪ 目前已解鎖」的格、不設範圍（繞過長圍欄也找得到）；否則（舊本來就不通的池）在起始區周圍 ±10 內找任何陸地。
    const hpush = (heap, it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { let p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const hpop = heap => { let top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const connect = (acc, comp, walls, oldMode) => {
        const x0 = Math.min(acc.x, centerGrid - START_HALF) - 10, x1 = Math.max(acc.x, centerGrid + START_HALF) + 10, y0 = Math.min(acc.y, centerGrid - START_HALF) - 10, y1 = Math.max(acc.y, centerGrid + START_HALF) + 10;
        const dist = new Map([[K(acc.x, acc.y), 0]]), prev = new Map(), done = new Set(), heap = [[0, acc.x, acc.y]];
        let goal = -1;
        while (heap.length) {
            let [d, x, y] = hpop(heap), k = K(x, y);
            if (done.has(k)) continue; done.add(k);
            if (comp.has(k)) { goal = k; break; }
            [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
                let nx = x + dx, ny = y + dy, nk = K(nx, ny);
                if (!inMap(nx, ny) || done.has(nk) || walls.has(nk)) return;
                let t = mapData[ny][nx], st = t.status, w, inOld = oldSetAll.has(nk);
                if (oldMode) { if (!inOld && !t.unlocked) return; } else if (nx < x0 || ny < y0 || nx > x1 || ny > y1) return;
                if (!isLand(st)) return;
                if (st === -6 && !(oldMode && inOld)) return;
                if (t.unlocked && (st === 0 || st === -1)) w = 1; else if (isTerr(st)) w = 5; else if (st === -6) w = 8; else w = 2;
                if (islandIndexOfTile(nx, ny) !== 0) return;
                let nd = d + w;
                if (!dist.has(nk) || nd < dist.get(nk)) { dist.set(nk, nd); prev.set(nk, k); hpush(heap, [nd, nx, ny]); }
            });
        }
        if (goal < 0) return false;
        for (let k = goal; k !== undefined; k = prev.get(k)) {
            let x = k % n, y = (k - x) / n;
            if (!mapData[y][x].unlocked) { clearTerrain(x, y, mapData[y][x].status === -6); mapData[y][x].unlocked = true; keep.add(k); }
        }
        return true;
    };
    const order = P.map((p, i) => i).sort((a, b) => (Math.hypot(P[a].gridX - centerGrid, P[a].gridY - centerGrid) - Math.hypot(P[b].gridX - centerGrid, P[b].gridY - centerGrid)) || (a - b));
    for (let oi = 0; oi < order.length; oi++) {
        let pool = P[order[oi]];
        if (islandIndexOfTile(pool.gridX, pool.gridY) !== 0) continue;
        invalidatePoolEntries();
        let acc = poolAccessTile(pool, { pools: P, decors: D });
        if (!acc) { unreachable.push(order[oi]); continue; } // 本來就沒有任何入口（舊規則下的過擠池）：維持原狀
        let walls = blockSet(), comp = startComp(walls);
        if (comp.has(K(acc.x, acc.y))) continue;
        if (!connect(acc, comp, walls, true) && !connect(acc, comp, walls, false)) unreachable.push(order[oi]);
    }
    // 最後驗證：遷移前走得到的池，遷移後一定要走得到（真實規則）。不行就先補舊路線，再不行就保留舊可達集合的全部主島格；仍不行 → 丟例外（呼叫端照舊存檔載入，不提交 v3）
    const mustReach = [];
    for (let oi = 0; oi < order.length; oi++) { let pool = P[order[oi]]; if (islandIndexOfTile(pool.gridX, pool.gridY) === 0 && wasReach(pool)) mustReach.push(pool); }
    const lostPools = () => {
        invalidatePoolEntries();
        let walls = blockSet(), comp = startComp(walls);
        return mustReach.filter(pool => { let acc = poolAccessTile(pool, { pools: P, decors: D }); return !acc || !comp.has(K(acc.x, acc.y)); });
    };
    let bad = lostPools();
    for (let i = 0; i < bad.length; i++) {
        invalidatePoolEntries();
        let acc = poolAccessTile(bad[i], { pools: P, decors: D });
        if (!acc) continue;
        let walls = blockSet(); connect(acc, startComp(walls), walls, true);
    }
    bad = bad.length ? lostPools() : bad;
    if (bad.length) {
        oldComp.forEach(k => { let x = k % n, y = (k - x) / n; if (islandIndexOfTile(x, y) === 0 && !mapData[y][x].unlocked && isLand(mapData[y][x].status)) { clearTerrain(x, y, mapData[y][x].status === -6); mapData[y][x].unlocked = true; keep.add(k); } });
        bad = lostPools();
    }
    if (bad.length) throw new Error('migrateTerrainV3: ' + bad.length + ' pool(s) would lose reachability');
    invalidatePoolEntries();
    // 3) 回寫 data：主島 = mapData 目前已解鎖者（起始區 ∪ 保留 ∪ 步道）；其他島原封不動
    oldTiles.forEach(t => { if (islandIndexOfTile(t[0], t[1]) > 0) clearTerrain(t[0], t[1], false); }); // 衛星島已解鎖的格：新地形若有山/河（河網隨主島變動）改成草地
    const oldSet = new Set(oldTiles.map(t => K(t[0], t[1])));
    const newTiles = oldTiles.filter(t => islandIndexOfTile(t[0], t[1]) !== 0);
    let lost = 0, keptBought = 0, satBought = 0, mainKept = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (!mapData[y][x].unlocked || islandIndexOfTile(x, y) !== 0) continue;
        newTiles.push([x, y]); mainKept++;
        if (oldSet.has(K(x, y)) && !(Math.abs(x - centerGrid) <= OLD_START_HALF && Math.abs(y - centerGrid) <= OLD_START_HALF) && !inStart(x, y)) keptBought++;
    }
    oldTiles.forEach(t => {
        let x = t[0], y = t[1], isl = islandIndexOfTile(x, y);
        if (isl === 0) { if (!mapData[y][x].unlocked && !(Math.abs(x - centerGrid) <= OLD_START_HALF && Math.abs(y - centerGrid) <= OLD_START_HALF)) lost++; }
        else if (isl > 0 && Math.max(Math.abs(x - centerGrid - islandDatabase[isl].cx), Math.abs(y - centerGrid - islandDatabase[isl].cy)) > ISLAND_START_HALF) satBought++;
    });
    const landBought = keptBought + satBought;
    // 退款：舊存檔沒有逐格購買紀錄 → 保守起見退「最貴的那 k 次購買」（舊價 floor(500+400i)，i = 第幾次買）：Σ i=E-k..E-1；E 缺漏/0 時退回 i=0..k-1
    const E = Math.max(0, Math.floor((data.questStats && data.questStats.expandCount) || 0)), kk = E > 0 ? Math.min(lost, E) : lost;
    let refund = 0; for (let i = (E > 0 ? E - kk : 0); i < (E > 0 ? E : kk); i++) refund += getTileExpandCost_legacy(i);
    // 舊的地形覆寫：衛星島的保留；主島的重算（新地形下只有真正被改成草地的格）
    const ov = [], ovSeen = new Set();
    (Array.isArray(data.terrainOverrides) ? data.terrainOverrides : []).forEach(t => { if (inMap(t[0], t[1]) && islandIndexOfTile(t[0], t[1]) !== 0 && !ovSeen.has(K(t[0], t[1]))) { ovSeen.add(K(t[0], t[1])); ov.push([t[0], t[1]]); } });
    ovMain.forEach(t => { if (!ovSeen.has(K(t[0], t[1]))) { ovSeen.add(K(t[0], t[1])); ov.push([t[0], t[1]]); } });
    data.unlockedTiles = newTiles; data.terrainOverrides = ov;
    data.score = (data.score || 0) + refund; data.landBought = landBought; data.terrainVersion = 3;
    return { refund: refund, lost: lost, landBought: landBought, kept: mainKept, unreachable: unreachable.length };
}
// 價格曲線用：目前地圖上「買來的」格 = 已解鎖且不在任何島的免費起始區內（v3 存檔缺 landBought 欄位時的後備）
function countBoughtLand() {
    let c = 0;
    for (let y = 0; y < gridSize; y++) for (let x = 0; x < gridSize; x++) if (mapData[y][x].unlocked && !inIslandStart(x, y)) c++;
    return c;
}
// TERRAINMIG_END
// v1.0.65：客人腳底落在「格中心」(sy+16)，與溫泉池/NPC 的錨點一致（舊版 sy-5 讓客人畫在格子上方約 21px，南側鄰格的客人看起來踩在池上）。
const GUEST_FOOT_Y = 16;
// 行走深度：高於路(+0.05)、低於溫泉池/裝飾(+0.1)。位於較小 gx+gy 的客人必在池後；較大者必在池前；同列(同和)旁邊則在池後（池圖在格內，不會互蓋）
const WALK_DEPTH_OFF = 0.07;
// --- [v1.0.62 施工鷹架 & 工人妖怪] ---
// v1.0.69：工地放大到 POOL_VIS_TILES(1.7) 格寬，工人與其走動範圍同比放大（×POOL_VIS_TILES），全程限制在工地自己的菱形（半寬 54px / 半高 27px，
// 以格中心 sy+16 為心）之內，也就是自己的 3x3 保留區裡面：工人家 (±22, +12)、沿圍籬線 ±15、木板來回最多 12/5 px，最遠點仍在菱形內（0.85）。
// WORKERPOS_START
const WORKER_HOME_X = Math.round(13 * POOL_VIS_TILES), WORKER_HOME_Y = Math.round(7 * POOL_VIS_TILES), WORKER_RANGE = Math.round(9 * POOL_VIS_TILES);
const WORKER_PLANK_DX = [Math.round(3 * POOL_VIS_TILES), Math.round(7 * POOL_VIS_TILES)], WORKER_PLANK_DY = [Math.round(1 * POOL_VIS_TILES), Math.round(3 * POOL_VIS_TILES)];
// 工人腳點（world px）：cx,cy = 工地格中心(sy+16)；side = -1 左(tanuki) / +1 右(kappa)；dir = 沿圍籬線方向；t 限制在 ±WORKER_RANGE
function workerFoot(cx, cy, side, dir, t) {
    t = Math.max(-WORKER_RANGE, Math.min(WORKER_RANGE, t));
    return { x: cx + side * WORKER_HOME_X + dir[0] * t, y: cy + WORKER_HOME_Y + dir[1] * t };
}
// WORKERPOS_END
function constructFxPuff(x, y) {
    for (let i = 0; i < 4; i++) {
        let c = selfRef.add.circle(x + (Math.random() - 0.5) * 6, y + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 1.5, Math.random() < 0.5 ? 0xc9a574 : 0x8b6b45, 0.8).setDepth(1002);
        selfRef.tweens.add({ targets: c, x: c.x + (Math.random() - 0.5) * 16, y: c.y - 3 - Math.random() * 5, scale: 2.2, alpha: 0, duration: 450 + Math.random() * 200, onComplete: () => c.destroy() });
    }
}
function constructFxText(x, y, label) {
    let tx = selfRef.add.text(x, y, label || 'トントン', { fontSize: '11px', fill: '#ffe9a8', fontStyle: 'bold', stroke: '#1a0f08', strokeThickness: 3 }).setOrigin(0.5).setDepth(1002);
    tx.setShadow(0, 1, '#000000', 3, true, true);
    selfRef.tweens.add({ targets: tx, y: y - 14, alpha: 0, duration: 800, onComplete: () => tx.destroy() });
}
// v1.0.64：木屑（幾個小褐色矩形，向外飛出並落下、淡出、結束即銷毀）
function constructFxChips(fx, x, y, dir) {
    for (let i = 0; i < 4; i++) {
        let c = selfRef.add.rectangle(x, y - 2, 2 + Math.random() * 1.5, 1.5, Math.random() < 0.5 ? 0x9b6a3a : 0x6e4a26).setDepth(1002).setAngle(Math.random() * 90);
        fx.objs.push(c);
        selfRef.tweens.add({ targets: c, x: x + dir * (3 + Math.random() * 11) + (Math.random() - 0.5) * 4, y: y + 4 + Math.random() * 6, angle: c.angle + 120 * (Math.random() - 0.5), alpha: 0, duration: 380 + Math.random() * 220, ease: 'Cubic.easeIn', onComplete: () => { constructFxDrop(fx, c); c.destroy(); } });
    }
}
// 暫態物件完成後從 fx.objs 移除（避免長時間施工時陣列無限成長）
function constructFxDrop(fx, o) { let i = fx.objs.indexOf(o); if (i >= 0) fx.objs.splice(i, 1); }
// v1.0.64：工人兩格影格（up / down）換圖敲擊；缺圖時退回舊的單張旋轉動畫
function startConstructionFx(pool) {
    try {
        if (!selfRef || !pool || pool.workers) return;
        if (!selfRef.textures.exists('px_worker_tanuki') || !selfRef.textures.exists('px_worker_kappa')) return;
        let cx = pool.screenX, cy = pool.screenY + 16;
        let fx = pool.workers = { objs: [], tweens: [], timers: [], strikes: 0 };
        const rnd = (a, b) => a + Math.random() * (b - a), rndI = (a, b) => Math.floor(rnd(a, b + 1));
        const SC = ART_S * 0.6 * POOL_VIS_TILES, PLANK_UP = Math.round(33 * POOL_VIS_TILES);
        // 追蹤用工具：完成旗標讓陣列可修剪；所有 callback 檢查 pool.workers 與物件存活
        const track = (arr, o) => { arr.push(o); if (arr.length > 24) { let keep = arr.filter(t => t && !t.__done); arr.length = 0; keep.forEach(t => arr.push(t)); } return o; };
        const tw = cfg => { let cb = cfg.onComplete, t; cfg.onComplete = () => { t.__done = true; if (cb) cb(); }; t = selfRef.tweens.add(cfg); return track(fx.tweens, t); };
        const after = (ms, fn) => { let t = selfRef.time.delayedCall(ms, () => { t.__done = true; if (pool.workers === fx) { try { fn(); } catch (e) {} } }); return track(fx.timers, t); };
        const defs = [
            { name: 'tanuki', side: -1, idx: 0, mx: 15, my: 18, dir: [0.894, 0.447] },
            { name: 'kappa', side: 1, idx: 1, mx: -24, my: 26, dir: [0.894, -0.447] }
        ];
        defs.forEach(({ name, side, idx, mx, my, dir }) => {
            let key = 'px_worker_' + name, upK = key + '_up', dnK = key + '_down';
            let home = workerFoot(cx, cy, side, dir, 0), homeX = home.x, homeY = home.y;
            let w = selfRef.add.image(homeX, homeY, key).setOrigin(0.5, 1).setScale(SC).setDepth(pool.depthLevel + 0.15);
            fx.objs.push(w);
            if (!(selfRef.textures.exists(upK) && selfRef.textures.exists(dnK))) {
                // ---- 舊路徑：單張旋轉 ----
                let baseY = w.y;
                tw({ targets: w, y: baseY - 2, duration: 175, yoyo: true, repeat: -1, delay: idx * 90 });
                let swing = () => {
                    if (!pool.workers || !w.active) return;
                    tw({ targets: w, angle: -18, duration: 160, ease: 'Sine.easeOut', onComplete: () => {
                        if (!pool.workers || !w.active) return;
                        tw({ targets: w, angle: 10, duration: 70, ease: 'Quad.easeIn', onComplete: () => {
                            try { oldStrike(); } catch (e) {}
                            if (!pool.workers || !w.active) return;
                            tw({ targets: w, angle: 0, duration: 120, onComplete: () => {
                                if (!pool.workers || !w.active) return;
                                after(80 + Math.random() * 400, swing);
                            } });
                        } });
                    } });
                };
                let oldStrike = () => {
                    if (!userSettings.vfx || !pool.workers) return;
                    fx.strikes++;
                    let px = w.x - side * 8, py = w.y - 6;
                    if (Math.random() < 0.4) constructFxPuff(px, py);
                    if (Math.random() < 0.25) constructFxText(px, py - 8);
                };
                after(idx * 250 + Math.random() * 200, swing);
                return;
            }
            // ---- 影格換圖路徑 ----
            w.setTexture(upK);
            let alive = () => pool.workers === fx && w.active;
            let ang = a => side * a;               // 正值＝遠離工地的傾斜（tanuki 在左→負角、kappa 在右→正角）
            let t = 0;                              // 沿圍籬線偏移（world px，限 ±16）
            let posX = () => workerFoot(cx, cy, side, dir, t).x, posY = () => workerFoot(cx, cy, side, dir, t).y;
            let strikes = 0, nextBreak = rndI(3, 6), nextAct = rndI(4, 7);
            let strikePoint = () => [w.x + mx * SC, w.y - my * SC];
            let impact = () => {
                if (!userSettings.vfx) return;
                let [sx, sy] = strikePoint();
                if (Math.random() < 0.75) constructFxPuff(sx, sy);
                if (Math.random() < 0.35) constructFxChips(fx, sx, sy, Math.sign(mx) || 1);
                if (Math.random() < 0.22) constructFxText(sx, sy - 8, 'トントン');
            };
            // 走路（含小跳），可選手上搬的木板
            let walkTo = (tx, ty, dur, plank, done) => {
                let sx = w.x, sy = w.y, hops = Math.max(1, Math.round(dur / 150)), o = { p: 0 };
                w.setTexture(upK);
                tw({ targets: o, p: 1, duration: dur, ease: 'Linear',
                    onUpdate: () => {
                        if (!alive()) return;
                        w.setPosition(sx + (tx - sx) * o.p, sy + (ty - sy) * o.p - Math.abs(Math.sin(o.p * Math.PI * hops)) * 2);
                        if (plank && plank.active) plank.setPosition(w.x, w.y - PLANK_UP);
                    },
                    onComplete: () => { if (!alive()) return; w.setPosition(tx, ty); if (plank && plank.active) plank.setPosition(tx, ty - PLANK_UP); done(); } });
            };
            let breather = () => {
                if (!alive()) return;
                let dur = rnd(600, 1600);
                w.setTexture(Math.random() < 0.6 ? upK : dnK);
                tw({ targets: w, angle: 0, duration: 120 });
                let bob = tw({ targets: w, y: w.y - 1.2, duration: 300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
                after(dur, () => { if (bob && bob.stop) bob.stop(); bob.__done = true; w.y = posY(); cycle(); });
            };
            let doWalk = () => {
                let nt = Math.abs(t) > 3 && Math.random() < 0.6 ? 0 : Math.max(-WORKER_RANGE, Math.min(WORKER_RANGE, t + (Math.random() < 0.5 ? -1 : 1) * rnd(4, 9)));
                if (Math.abs(nt - t) < 3) nt = t > 0 ? t - 6 : t + 6;
                t = Math.max(-WORKER_RANGE, Math.min(WORKER_RANGE, nt));
                walkTo(posX(), posY(), Math.max(220, Math.hypot(posX() - w.x, posY() - w.y) * 30 + 200), null, () => { w.setAngle(0); cycle(); });
            };
            let doPlank = () => {
                let plank = selfRef.add.rectangle(w.x, w.y - PLANK_UP, 12, 3, 0xb07a3e).setStrokeStyle(1, 0x5a3a1c).setDepth(pool.depthLevel + 0.2);
                fx.objs.push(plank);
                w.setAngle(0);
                let ox = w.x, oy = w.y, tx = ox - side * rnd(WORKER_PLANK_DX[0], WORKER_PLANK_DX[1]), ty = oy - rnd(WORKER_PLANK_DY[0], WORKER_PLANK_DY[1]);
                walkTo(tx, ty, rndI(300, 420), plank, () => {
                    if (!alive()) return;
                    tw({ targets: plank, y: plank.y + 12, angle: rnd(-25, 25), alpha: 0, duration: 380, ease: 'Quad.easeIn', onComplete: () => { constructFxDrop(fx, plank); plank.destroy(); } });
                    after(180, () => walkTo(ox, oy, rndI(300, 420), null, cycle));
                });
            };
            let afterStrike = () => {
                if (!alive()) return;
                strikes++; fx.strikes++;
                if (strikes >= nextBreak) { nextBreak = strikes + rndI(3, 6); return breather(); }
                if (strikes >= nextAct) { nextAct = strikes + rndI(4, 7); return Math.random() < 0.5 ? doWalk() : doPlank(); }
                cycle();
            };
            let cycle = () => {
                if (!alive()) return;
                let by = posY(), bx = posX();
                w.setTexture(upK);
                // 舉槌：向後仰 + 微升
                tw({ targets: w, angle: ang(rnd(3, 5)), y: by - 1.5, duration: rnd(220, 320), ease: 'Sine.easeOut', onComplete: () => {
                    if (!alive()) return;
                    // 重擊：換 down 影格，快速前傾 + 擠壓 + 工人自身小震動（不震鏡頭）
                    w.setTexture(dnK);
                    tw({ targets: w, angle: -ang(rnd(4, 6)), y: by, duration: rnd(60, 80), ease: 'Quad.easeIn', onComplete: () => {
                        if (!alive()) return;
                        impact();
                        tw({ targets: w, x: bx + (Math.random() < 0.5 ? 1 : -1), duration: 28, yoyo: true, repeat: 2, onComplete: () => { if (w.active) w.x = bx; } });
                        tw({ targets: w, scaleY: SC * 0.92, scaleX: SC * 1.06, duration: 60, yoyo: true, onComplete: () => { if (w.active) w.setScale(SC); } });
                        after(rnd(120, 200), () => { w.setTexture(upK); tw({ targets: w, angle: 0, duration: 90 }); afterStrike(); });
                    } });
                } });
            };
            after(idx * 250 + Math.random() * 300, cycle);
        });
    } catch (e) { /* 特效失敗不影響遊戲 */ }
}
function stopConstructionFx(pool) {
    try {
        let fx = pool && pool.workers;
        if (!fx) return;
        pool.workers = null;
        fx.timers.forEach(t => t && t.remove && t.remove(false));
        fx.tweens.forEach(t => t && t.stop && t.stop());
        fx.objs.slice().forEach(o => { if (selfRef) selfRef.tweens.killTweensOf(o); o.destroy(); });
        fx.objs.length = 0;
    } catch (e) {}
}
function texOr(scene, pxKey, fallbackKey) { return scene.textures.exists(pxKey) ? pxKey : fallbackKey; }
function hasPx(scene, pxKey) { return scene.textures.exists(pxKey); }
// v1.0.82：瀑布崖壁圖（潭 + 底座）的下緣被貼圖邊界一刀切平（潭水 / 森林底座在最後一列仍不透明 → 螢幕上一條尺規直線）。不加新圖：載入後把最下 WF_SOFT 列的 alpha 以漸層（destination-out）淡出成 0，
// 切線變成水 / 森林沒入地面的柔邊。就地替換同名貼圖（建立任何用到它的物件之前呼叫；失敗就維持原圖）。
const WF_SOFT = 22;
function softenCliffBottom(scene) {
    try {
        if (!hasPx(scene, 'px_wf_cliff')) return; const tx = scene.textures.get('px_wf_cliff'); if (tx.__soft) return;
        const src = tx.getSourceImage(), cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height;
        const cx = cv.getContext('2d'); cx.drawImage(src, 0, 0); const h = cv.height, g = cx.createLinearGradient(0, h - WF_SOFT, 0, h);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.45, 'rgba(0,0,0,0.18)'); g.addColorStop(0.8, 'rgba(0,0,0,0.7)'); g.addColorStop(1, 'rgba(0,0,0,1)');
        cx.globalCompositeOperation = 'destination-out'; cx.fillStyle = g; cx.fillRect(0, h - WF_SOFT, cv.width, WF_SOFT);
        scene.textures.remove('px_wf_cliff'); const nt = scene.textures.addCanvas('px_wf_cliff', cv); if (nt) nt.__soft = true;
    } catch (e) { /* 取不到像素：維持原圖 */ }
}
// v1.0.87：瀑布崖壁精靈兩側的森林帶底緣（與谷地草地交界）是兩條等角菱形的筆直斜邊（左：u = K*(row - Y0)，右：鏡像；外加一條深色底座線）→ 螢幕上「山腰的線怎麼那麼直」。
// 不加新圖：載入時對（已淡出底緣的）貼圖做一次性雜訊侵蝕 + 羽化，只把斜邊外緣一窄帶（水平內縮約 2..26 貼圖像素 ≈ 0.1..1 格）的 alpha 往內收（只減不增 → WF_PROF / coinOcc 遮擋輪廓仍保守）；
// 內縮量沿邊以 1D 雜訊擺動、再加逐像素抖動（樹梢鋸齒）；潭 / 瀑布 / 崖壁本體不動（只處理 row >= WF_FOOT_Y0 的斜邊帶，潭兩側 14px 內漸減為 0）。做 WF_FOOT_NV 個變體，依 mapSeed + 瀑布格座標確定性挑選。
const WF_FOOT_NV = 4, WF_FOOT_Y0 = 162.8, WF_FOOT_K = 2.125, WF_FOOT_F = 6;
function erodeCliffFoot(d, w, h, v) { // d：RGBA 像素（就地修改）；只降 alpha
    for (let side = 0; side < 2; side++) {
        const s = 9100 + v * 31 + side * 7, poolEdge = side ? 201 : 118;
        const rw = []; let lo = 1, hi = 0; // 沿邊內縮雜訊，並依實際範圍拉伸到 0..1（每個變體 / 每側都用滿擺動幅度，不會有「碰巧很平」的邊）
        for (let y = 150; y < h; y++) { const r = 0.35 * vnoise(y / 30, 0.5, s) + 0.4 * vnoise(y / 12, 2.5, s + 5) + 0.25 * vnoise(y / 5, 3.5, s + 1); rw.push(r); if (y >= 164 && y <= 202) { if (r < lo) lo = r; if (r > hi) hi = r; } }
        for (let y = 150; y < h; y++) {
            const raw = Math.min(1, Math.max(0, (rw[y - 150] - lo) / Math.max(1e-6, hi - lo)));
            const T = 4 + 17 * raw, ky = Math.min(1, Math.max(0, (y - 156) / 14)), u0 = WF_FOOT_K * (y - WF_FOOT_Y0);
            for (let dx = 0; dx < T + 3.5 + WF_FOOT_F + 2; dx++) {
                const x = side ? Math.round(w - 1 - (u0 + dx)) : Math.round(u0 + dx); if (x < 0 || x >= w) continue;
                const kp = Math.min(1, Math.max(0, (side ? x - poolEdge : poolEdge - x) / 14)), k = ky * kp; if (k <= 0) continue;
                const tn = T * k + (vnoise(x / 4, y / 4, s + 2) - 0.5) * 10 * k + (hash2(Math.floor(x / 2), 0, s + 3) - 0.5) * 4 * k, t = Math.min(1, Math.max(0, (dx - tn) / WF_FOOT_F + 0.5)), f = t * t * (3 - 2 * t);
                const i = (y * w + x) * 4 + 3; d[i] = Math.round(d[i] * f);
            }
        }
    }
}
let _wfFootOk = false;
function makeCliffFootTextures(scene) { // 建立 px_wf_cliff_f0..f(NV-1)；失敗（取不到像素 / Canvas 不可用）就不建 → wfCliffKey 退回原圖
    try {
        if (!hasPx(scene, 'px_wf_cliff') || scene.textures.exists('px_wf_cliff_f0')) return; const src = scene.textures.get('px_wf_cliff').getSourceImage();
        for (let v = 0; v < WF_FOOT_NV; v++) {
            const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height; const cx = cv.getContext('2d'); cx.drawImage(src, 0, 0);
            const im = cx.getImageData(0, 0, cv.width, cv.height); erodeCliffFoot(im.data, cv.width, cv.height, v); cx.putImageData(im, 0, 0);
            _wfEdge[v] = cliffFootEdge(im.data, cv.width, cv.height); // v1.0.88：侵蝕後的實際崖腳邊緣（崖腳碎岩沿它撒）
            if (!scene.textures.addCanvas('px_wf_cliff_f' + v, cv)) throw new Error('addCanvas');
        }
        _wfFootOk = true; makeCliffDecorTextures(scene);
    } catch (e) { _wfEdge = []; for (let v = 0; v < WF_FOOT_NV; v++) { try { if (scene.textures.exists('px_wf_cliff_f' + v)) scene.textures.remove('px_wf_cliff_f' + v); } catch (e2) {} } _wfFootOk = false; }
}
function wfCliffVar(x, y) { return Math.floor(hash2(x, y, (mapSeed | 0) + 4711) * WF_FOOT_NV); }
function wfCliffKey(x, y) { return _wfFootOk ? 'px_wf_cliff_f' + wfCliffVar(x, y) : 'px_wf_cliff'; }
// ---- v1.0.88：崖腳碎岩 + 灌木過渡（Roy：「加上碎岩和灌木過渡」）----
// 不加新圖：載入時用 canvas 程式畫 8 種碎岩（小 3 / 中 3 / 大 2，多邊形 + 左亮右暗 + 高光 + 深色描邊 + 苔點 + 底部草葉半埋 + 落地陰影，光自左上 → 影往右下，與山精靈 / 岸石一致）
// 與 6 種灌木，烘成一張材質 px_cliff_decor（幀 r0..r7 / b0..b5）。沿「侵蝕後的實際崖腳邊緣」（makeCliffFootTextures 時由變體 alpha 量出 _wfEdge）往谷地側（沿等角軸 (±32, 16) 每格）撒：
// 2–5 顆一群 + 零星單顆 + 灌木穿插，離崖腳 t 格（-0.05..1.5）依 t = 1.5*rnd^2.6 偏向崖腳 → 密度往外遞減。候選位置依 mapSeed + 瀑布格確定性生成並快取（cliffDecorCands）；
// 建塊時（cliffDecorItems）才依現況過濾：腳點周圍 3x3 不得有已解鎖格 / 起始覆蓋層 / 河 / 潭 / 海 / 瀑布 / 沙，不得蓋到可見 💰、山體、別座瀑布崖壁。純裝飾：不進 coinOcc / WF_PROF、不擋點擊。
// 畫成「每座瀑布一個 Blitter + Container」（深度 = 崖壁精靈 + 0.0005：在崖壁 / 地面之上，山 / 建築 / 人物 / 起始地面覆蓋層之下），登記在分塊 objs → destroyChunk / setChunkVisible 管到。烘焙失敗 → _cdOk = false → 不畫。
const CD_Y0 = 164, CD_Y1 = 212, CD_UMAX = 108, CD_AX = 96, CD_AY = 104, CD_CW = 192, CD_CH = 128, CD_VROWS = 40, CD_K = 2.125;
let _wfEdge = [], _cdOk = false, _cdCache = new Map();
// 幀表（貼圖像素）：岩 r0..r7（小 3 / 中 3 / 大 2）、灌木 b0..b5（小 / 中 / 大各 2，大小差異大）、小卵石 p0..p3、草叢 g0..g3。hw / hh = 世界像素半寬 / 高。
const CD_DEF = [['r', 0, 54, 32, 3], ['r', 1, 78, 44, 3], ['r', 2, 118, 58, 2], ['b', 0, 70, 46, 2], ['b', 1, 104, 68, 2], ['b', 2, 140, 88, 2], ['p', 0, 16, 10, 1], ['p', 0, 22, 14, 1], ['p', 0, 28, 18, 1], ['p', 0, 34, 22, 1], ['g', 0, 32, 20, 1], ['g', 0, 40, 24, 1], ['g', 0, 48, 28, 1], ['g', 0, 38, 26, 1]];
function cdFrames() { // [{ n 幀名, k 種類, sc 尺寸級, w, h, hw, hh }]
    const o = [], cnt = { r: 0, b: 0, p: 0, g: 0 };
    for (const d of CD_DEF) for (let v = 0; v < d[4]; v++) { const k = d[0]; o.push({ n: k + (cnt[k]++), k: k, sc: d[1], w: d[2], h: d[3], hw: d[2] / 4, hh: d[3] / 2 }); }
    return o;
}
function cliffFootEdge(d, w, h) { // 每列（CD_Y0..CD_Y1）兩側第一個不透明（alpha > 24）欄 → { L: [欄], R: [欄] }（找不到 -1）
    const L = [], R = [];
    for (let y = CD_Y0; y <= CD_Y1; y++) {
        let l = -1, r = -1;
        for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { l = x; break; }
        for (let x = w - 1; x >= 0; x--) if (d[(y * w + x) * 4 + 3] > 24) { r = x; break; }
        L.push(l); R.push(r);
    }
    return { L: L, R: R };
}
function cdPoly(c, pts, fill) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } }
function cdShadow(c, bx, by, w) { // 落地陰影（光自左上 → 影往右下），兩層疊出柔邊
    c.fillStyle = 'rgba(22,32,14,0.17)'; c.beginPath(); c.ellipse(bx + w * 0.13, by + 2, w * 0.56, w * 0.18, 0, 0, 6.2832); c.fill();
    c.fillStyle = 'rgba(22,32,14,0.24)'; c.beginPath(); c.ellipse(bx + w * 0.10, by + 1, w * 0.42, w * 0.12, 0, 0, 6.2832); c.fill();
}
function cdBlades(c, bx, by, w, n, rnd) { // 細草葉（與草地同色系的小三角）：蓋住底緣一圈 → 半埋在草裡
    const gs = ['#6f9440', '#8aae4c', '#557a33', '#a2c25c'];
    for (let i = 0; i < n; i++) { const x = bx + (rnd() - 0.5) * w * 1.1, hh = 4 + rnd() * 7, lean = (rnd() - 0.5) * 5; cdPoly(c, [[x - 1.6, by + 3], [x + lean, by - hh], [x + 1.6, by + 3]], gs[(rnd() * 4) | 0]); }
}
function cdTuft(c, bx, by, w, h, rnd) { // 草叢：幾撮向外散開的細草葉，左亮右暗
    const n = 9 + ((rnd() * 5) | 0), gs = ['#4e7430', '#6f9440', '#8aae4c', '#a8c862'];
    c.lineCap = 'round'; c.fillStyle = 'rgba(22,32,14,0.14)'; c.beginPath(); c.ellipse(bx + w * 0.1, by + 1, w * 0.34, 3, 0, 0, 6.2832); c.fill();
    for (let i = 0; i < n; i++) {
        const a = (i + rnd() * 0.8) / n - 0.5, x0 = bx + a * w * 0.55, hh = h * (0.5 + rnd() * 0.5) * (1 - Math.abs(a) * 0.7), x1 = x0 + a * w * 0.8 + (rnd() - 0.5) * 3;
        c.strokeStyle = gs[Math.min(3, Math.max(0, Math.floor((0.5 - a) * 3 + rnd() * 1.2)))]; c.lineWidth = 1.5 + rnd() * 0.6;
        c.beginPath(); c.moveTo(x0, by + 1); c.quadraticCurveTo(x0 + a * 4, by - hh * 0.6, x1, by - hh); c.stroke();
    }
}
function cdRock(c, bx, by, w, h, rnd, pebble) { // 碎岩（pebble = true：小卵石，圓潤、無苔無裂紋）
    cdShadow(c, bx, by, w);
    const J = () => (rnd() - 0.5) * (pebble ? 0.1 : 0.14), L = Math.round((rnd() - 0.5) * 14);
    const sh = (r, g, b) => 'rgb(' + (r + L) + ',' + (g + L) + ',' + (b + L) + ')';
    const Q = pebble ? [[-0.48, 0], [-0.5, -0.5], [-0.22, -0.92], [0.2, -0.95], [0.5, -0.5], [0.48, 0], [0.2, 0.08], [-0.2, 0.08]] : [[-0.50, 0], [-0.55, -0.30], [-0.34, -0.74], [-0.04, -1.0], [0.30, -0.86], [0.53, -0.40], [0.49, 0], [0.22, 0.07], [-0.22, 0.07]];
    const P = Q.map(q => [bx + (q[0] + J()) * w, by + (q[1] >= 0 ? q[1] * h : (q[1] + J()) * h)]), R = [bx + (0.04 + J()) * w, by - (0.5 + J() * 0.5) * h];
    if (pebble) { cdPoly(c, P, sh(128, 124, 98)); cdPoly(c, [P[0], P[1], P[2], P[3], R], sh(172, 164, 130)); cdPoly(c, [P[3], P[4], P[5], P[6], R], sh(94, 92, 78)); }
    else {
        cdPoly(c, [P[0], P[1], P[2], P[3], R], sh(172, 164, 130)); // 左面：亮（暖灰，取自山精靈裸岩）
        cdPoly(c, [P[3], P[4], P[5], P[6], R], sh(88, 86, 74)); // 右面：暗
        cdPoly(c, [P[0], R, P[6], P[7], P[8]], sh(126, 122, 99)); // 前下面：中
        c.strokeStyle = 'rgba(214,206,166,0.75)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(P[1][0], P[1][1]); c.lineTo(P[2][0], P[2][1]); c.lineTo(P[3][0], P[3][1]); c.stroke(); // 高光稜線
        c.strokeStyle = 'rgba(52,50,42,0.5)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(R[0], R[1]); c.lineTo(P[2][0] + w * 0.1, P[2][1] + h * 0.25); c.stroke(); // 裂紋
        if (rnd() < 0.55) cdPoly(c, [[P[2][0] - w * 0.04, P[2][1] + 1], [P[3][0] - w * 0.02, P[3][1] + 1], [P[3][0] + w * 0.14, P[3][1] + h * 0.16], [P[2][0] + w * 0.06, P[2][1] + h * 0.20]], 'rgba(118,142,70,0.9)'); // 苔（山精靈的苔綠）
    }
    c.strokeStyle = 'rgba(58,56,46,0.85)'; c.lineWidth = pebble ? 1.2 : 1.6; c.lineJoin = 'round'; cdPoly(c, P, null); c.stroke();
    cdBlades(c, bx, by, w, pebble ? 3 : 7 + ((w / 12) | 0), rnd);
}
function cdBush(c, bx, by, w, h, rnd) { // 低矮灌木丘：許多小葉團疊成不規則輪廓；與草地 / 山精靈苔綠同色系，左上受光、右下暗；描邊 = 本體深一階（不用黑邊）
    cdShadow(c, bx, by, w);
    const lobes = [], n = 11 + ((w / 8) | 0) + ((rnd() * 4) | 0);
    for (let i = 0; i < n; i++) { const a = rnd(), r = Math.pow(rnd(), 0.8), top = 1 - Math.pow(Math.abs(a - 0.5) * 2, 1.7); lobes.push([bx + (a - 0.5) * w * 0.86, by - 3 - r * top * h * 0.7 - h * 0.1, w * (0.10 + rnd() * 0.08), h * (0.15 + rnd() * 0.09), a, (by - 3 - (by - 3 - r * top * h * 0.7 - h * 0.1)) / h]); }
    lobes.sort((p, q) => p[1] - q[1]); // 後（高）先畫
    const lerp = (p, q, k) => Math.round(p + (q - p) * k);
    for (const l of lobes) {
        const k = Math.min(1, Math.max(0, 0.18 + 0.55 * l[5] + 0.35 * (0.5 - l[4]) + (rnd() - 0.5) * 0.25)); // 越高 / 越靠左越亮
        const r = lerp(78, 166, k), g = lerp(118, 198, k), b = lerp(50, 86, k);
        c.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')'; c.strokeStyle = 'rgb(' + Math.round(r * 0.7) + ',' + Math.round(g * 0.72) + ',' + Math.round(b * 0.7) + ')'; c.lineWidth = 1;
        c.beginPath(); c.ellipse(l[0], l[1], l[2], l[3], 0, 0, 6.2832); c.fill(); c.stroke();
        c.fillStyle = 'rgba(176,200,106,' + (0.18 + 0.4 * k).toFixed(2) + ')'; c.beginPath(); c.ellipse(l[0] - l[2] * 0.3, l[1] - l[3] * 0.35, l[2] * 0.42, l[3] * 0.3, 0, 0, 6.2832); c.fill();
    }
    c.fillStyle = 'rgba(30,48,26,0.22)'; c.beginPath(); c.ellipse(bx + w * 0.22, by - h * 0.18, w * 0.22, h * 0.14, 0, 0, 6.2832); c.fill(); // 右下暗面
    cdBlades(c, bx, by, w * 0.95, 8, rnd);
}
function makeCliffDecorTextures(scene) { // 失敗（Canvas 不可用 / 加幀失敗）→ 安靜不建：_cdOk = false
    try {
        if (scene.textures.exists('px_cliff_decor')) { _cdOk = true; return; }
        const fr = cdFrames(), cols = 8, cv = document.createElement('canvas'); cv.width = cols * CD_CW; cv.height = Math.ceil(fr.length / cols) * CD_CH; const c = cv.getContext('2d'); if (!c) throw new Error('2d');
        const tx = scene.textures.addCanvas('px_cliff_decor', cv); if (!tx) throw new Error('addCanvas');
        for (let i = 0; i < fr.length; i++) {
            const f = fr[i], ox = (i % cols) * CD_CW, oy = ((i / cols) | 0) * CD_CH, rnd = mulberry32(5003 + i * 131);
            c.save(); c.beginPath(); c.rect(ox, oy, CD_CW, CD_CH); c.clip();
            if (f.k === 'r' || f.k === 'p') cdRock(c, ox + CD_AX, oy + CD_AY, f.w, f.h, rnd, f.k === 'p'); else if (f.k === 'b') cdBush(c, ox + CD_AX, oy + CD_AY, f.w, f.h, rnd); else cdTuft(c, ox + CD_AX, oy + CD_AY, f.w, f.h, rnd);
            c.restore(); tx.add(f.n, 0, ox, oy, CD_CW, CD_CH);
        }
        if (typeof tx.refresh === 'function') tx.refresh();
        _cdOk = true;
    } catch (e) { _cdOk = false; try { if (scene.textures.exists('px_cliff_decor')) scene.textures.remove('px_cliff_decor'); } catch (e2) {} }
}
function cliffDecorCands(x, y, flip, fx, fy) { // 瀑布格 (x,y) 的崖腳碎岩候選（世界座標腳點；依 mapSeed + 格確定性；快取）→ { items: [{ X, Y, f, hw, hh, t, side, gx, gy, key }], keys: Set(擁有分塊) }
    const ck = (mapSeed | 0) + ':' + x + ',' + y + (flip ? 'f' : ''); let e = _cdCache.get(ck); if (e) return e;
    e = { items: [], keys: new Set() }; _cdCache.set(ck, e);
    const E = _wfEdge[wfCliffVar(x, y)]; if (!E) return e;
    const FR = cdFrames(), N = E.L.length, f = flip ? -1 : 1, out = e.items, byK = {}; for (const q of FR) (byK[q.k] = byK[q.k] || []).push(q);
    for (let side = 0; side < 2; side++) {
        const rnd = mulberry32(Math.floor(hash2(x, y, (mapSeed | 0) + 5309 + side * 977) * 4294967296)), sg = ((side === 0) === !flip) ? -1 : 1;
        const outerR = i => { const u = side ? E.R[i] : E.L[i]; return u < 0 ? NaN : (side ? 319 - u : u); };
        let o0 = outerR(0); if (!(o0 >= 0)) o0 = Math.max(0, CD_K * (CD_Y0 - 162.8));
        const outer = i => i >= 0 ? (i < N ? outerR(i) : NaN) : o0 + CD_K * i; // i < 0：沿斜邊往崖壁外端點之外延伸（崖腳過渡淡出到草地，越遠越稀疏）
        const valid = i => i >= -CD_VROWS && i < N && outer(i) <= CD_UMAX;
        const add = (i, t, kind, sc) => {
            i = Math.max(-CD_VROWS, Math.min(N - 1, i)); t = Math.max(-0.2, t); if (!valid(i) || t > 2.0) return;
            const ut = side ? 319 - outer(i) : outer(i), X = fx + (ut - 160) * 2.5 * f + sg * 32 * t + (rnd() - 0.5) * 6, Y = fy + (CD_Y0 + i - 203) * 2.5 + 16 * t + (rnd() - 0.5) * 4;
            const L = byK[kind].filter(q => sc < 0 || q.sc === sc), fr = L[Math.floor(rnd() * L.length)]; if (!fr) return;
            if (crowd(X, Y, fr)) return; // 最小間距（不疊成一坨）；v1.0.92：兩側都檢查（舊版 crowdRef 初始 null → 第一側跳過）。crowd 為下方的 const，add 只在它宣告後才被呼叫
            out.push({ X: X, Y: Y, f: fr.n, hw: fr.hw, hh: fr.hh, t: t, side: side, ext: i < 0 });
        };
        const sz = (t, kind) => { const r = rnd(), s = kind === 'r' ? (r < 0.15 ? 2 : (r < 0.5 ? 1 : 0)) : (r < 0.25 ? 2 : (r < 0.65 ? 1 : 0)); return t < 0.5 ? s : (t < 1.1 ? Math.min(s, 1) : 0); }; // 大石少（約 15%）；大件靠崖腳、最外緣只有小件
        const jit = k => Math.round((rnd() - 0.5) * k);
        const crowd = (X, Y, fr) => { const big = fr.k === 'r' || fr.k === 'b'; for (const o of out) { const ob = o.f[0] === 'r' || o.f[0] === 'b', m = (big && ob) ? 0.8 : 0.25; if (Math.hypot(o.X - X, (o.Y - Y) * 2) < m * (o.hw + fr.hw)) return true; } return false; }; // 最小間距：岩 / 灌木中心距 >= 0.6 x 半寬和（Y 軸壓扁 2 倍）
        const add2 = (i, t, kind, sc) => { for (let a = 0; a < 3; a++) { const n0 = out.length; add(i + (a ? jit(6) : 0), t + a * 0.12, kind, sc); if (out.length > n0) return; } };
        let i = -CD_VROWS + Math.floor(rnd() * 6);
        while (i < N - 1) {
            const keep = i >= 0 ? 1 : 1 - (-i) / (CD_VROWS + 6); // 端點之外漸稀
            if (valid(i) && rnd() < 0.9 * keep) { // 群聚 2–5 件一組，組間留空
                const tc = 1.6 * Math.pow(rnd(), 2.7) - 0.18, n = Math.max(1, 2 + Math.floor(rnd() * 4) - (tc > 0.9 ? 2 : 0));
                for (let k = 0; k < n; k++) { const r = rnd(), kind = r < 0.45 ? 'r' : (r < 0.75 ? 'b' : 'g'), tt = tc + (rnd() - 0.5) * 0.5; add2(i + jit(9), tt, kind, kind === 'g' ? -1 : sz(tt, kind)); }
                for (let k = Math.floor(rnd() * 3); k > 0; k--) add2(i + jit(10), tc + rnd() * 0.5, rnd() < 0.5 ? 'p' : 'g', -1);
            }
            i += 3 + Math.floor(rnd() * 4) + (rnd() < 0.2 ? 4 : 0);
        }
        for (let k = 0; k < 14; k++) { const ii = Math.floor((rnd() * (N + CD_VROWS)) - CD_VROWS), t = 0.9 + rnd() * 1.1, r = rnd(), kd = r < 0.35 ? 'p' : (r < 0.62 ? 'g' : (r < 0.8 ? 'b' : 'r')); add2(ii, t, kd, (kd === 'r' || kd === 'b') ? 0 : -1); } // 最外緣稀疏小件
    }
    for (let q = out.length - 1; q >= 0; q--) { // 腳點所在格 / 擁有分塊
        const o = out[q], rx = o.X - offsetX, ry = o.Y - offsetY, gx = Math.round((rx / 32 + (ry - 16) / 16) / 2), gy = Math.round(((ry - 16) / 16 - rx / 32) / 2);
        if (gx < 0 || gy < 0 || gx >= gridSize || gy >= gridSize) { out.splice(q, 1); continue; }
        o.gx = gx; o.gy = gy; o.key = ((gy / TCHUNK) | 0) * 1000 + ((gx / TCHUNK) | 0); e.keys.add(o.key);
    }
    out.sort((p, q) => p.Y - q.Y);
    return e;
}
const CDW = { OOB: 1, UNL: 2, OVL: 4, WATER: 8, POOL: 16, COIN: 32, CLIFF: 64, MTF: 128, MTT: 256 }; // cliffDecorWhy 的失敗原因位元（診斷 / 測試用）
function cliffDecorWhy(o, cl, cx0, cy0, all) { // 現況過濾，回傳失敗原因位元（0 = 通過）；all = false 時第一個失敗就回傳
    const G = gridSize; let m = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const tx = o.gx + dx, ty = o.gy + dy; if (tx < 0 || ty < 0 || tx >= G || ty >= G) { m |= CDW.OOB; if (!all) return m; continue; }
        const t = mapData[ty][tx], s = t.status, near1 = dx >= -1 && dx <= 1 && dy >= -1 && dy <= 1;
        if (!near1) continue; // 解鎖格 / 覆蓋層 / 水 / 潭都只看腳點 3x3（外框 <= 1 格）；買地時 invalidateTerrainAt 會重建 3 格內有裝飾的分塊重新過濾
        if (t.unlocked) m |= CDW.UNL; if (inStartOverlay(tx, ty)) m |= CDW.OVL;
        if (s <= -3) m |= CDW.WATER; if (riverNet && riverNet.pools.has(ty * G + tx)) m |= CDW.POOL;
        if (m && !all) return m;
    }
    for (let ty = o.gy - 3; ty <= o.gy + 3; ty++) for (let tx = o.gx - 3; tx <= o.gx + 3; tx++) { // 可見 💰（標記在腳點上方）：外框 + 邊距內不放
        if (!coinEligible(tx, ty)) continue; const c = coinOf(tx, ty); if (c.hide) continue;
        if (Math.abs(c.X + offsetX - o.X) < o.hw + 14 && c.Y + offsetY > o.Y - 2 * o.hh - 14 && c.Y + offsetY < o.Y + 14) m |= CDW.COIN;
    }
    if (m && !all) return m;
    const rx = o.X - offsetX, ry = o.Y - offsetY;
    for (let i = 0; i < cl.length; i++) { // 別座瀑布的崖壁輪廓（自己的崖壁不算：腳點本來就貼著侵蝕後的邊緣）
        const c = cl[i]; if (c[3] === cx0 && c[4] === cy0) continue;
        const dx = rx - c[0], dy = ry - c[1]; if (dx < -420 || dx > 420 || dy < -560 || dy > 40) continue;
        const u = c[2] ? 160 - dx / 2.5 : 160 + dx / 2.5, w = dy / 2.5 + 203;
        if (w >= 0 && w < 216 && u >= 0 && u < 320) { const j = Math.floor(w / 8) * 2; if (WF_PROF[j] >= 0 && u >= WF_PROF[j] && u <= WF_PROF[j + 1] + 1) m |= CDW.CLIFF; }
    }
    if (m && !all) return m;
    if (mtOccCount(rx, ry) > 0) m |= CDW.MTF; // 山體只看腳點 + 左右各 0.5 半寬（外框頂端壓在山體邊緣可接受：深度上山精靈較高者本來就蓋住裝飾）
    if ((all || !m) && (mtOccCount(rx - o.hw * 0.5, ry) > 0 || mtOccCount(rx + o.hw * 0.5, ry) > 0)) m |= CDW.MTT;
    return m;
}
function cliffDecorOk(o, cl, cx0, cy0) { return cliffDecorWhy(o, cl, cx0, cy0, false) === 0; }
function cliffDecorItems(cx, cy) { // 分塊 (cx, cy) 擁有的崖腳裝飾：[{ x, y（瀑布格）, list, dep, tint }]
    const out = [], key = cy * 1000 + cx; if (!_cdOk || !_wfFootOk) return out; const cl = coinCliffList();
    for (let i = 0; i < cl.length; i++) {
        const c = cl[i], e = cliffDecorCands(c[3], c[4], c[2], offsetX + c[0], offsetY + c[1]); if (!e.keys.has(key)) continue;
        const list = []; for (const o of e.items) if (o.key === key && cliffDecorOk(o, cl, c[3], c[4])) list.push(o);
        if (list.length) out.push({ x: c[3], y: c[4], list: list, dep: cliffPlacement(c[3], c[4]).depth + 0.0005, tint: mapData[c[4]][c[3]].unlocked ? -1 : 0x8c8c8c });
    }
    return out;
}
function cliffDecorOwners(x, y) { // 瀑布格 (x,y) 的崖腳裝飾由哪些分塊擁有（買下瀑布格 → 色調改變，這些分塊要重建）
    const cl = coinCliffList(), r = []; if (!_cdOk) return r;
    for (let i = 0; i < cl.length; i++) if (cl[i][3] === x && cl[i][4] === y) { for (const k of cliffDecorCands(x, y, cl[i][2], offsetX + cl[i][0], offsetY + cl[i][1]).keys) r.push(k); }
    return r;
}
function buildCliffDecor(cx, cy, made) { // 建立並登記到 made；失敗安靜退回（不畫）。回傳是否畫了任何裝飾
    let any = false;
    try {
        const gs = cliffDecorItems(cx, cy);
        for (let g = 0; g < gs.length; g++) {
            const bl = selfRef.add.blitter(0, 0, 'px_cliff_decor'), ct = selfRef.add.container(0, 0, [bl]).setScale(ART_S).setDepth(gs[g].dep); made.push(ct);
            for (const o of gs[g].list) { const bob = bl.create(Math.round(o.X * ART_RES) - CD_AX, Math.round(o.Y * ART_RES) - CD_AY, o.f); if (gs[g].tint >= 0 && bob && bob.setTint) bob.setTint(gs[g].tint); }
            any = true;
        }
    } catch (e) { /* 取不到 / 建立失敗：這個分塊不畫裝飾（已建物件都已在 made） */ }
    return any;
}
// 把 Image 縮放到可放入 maxW x maxH（不放大）
function fitImage(img, maxW, maxH) { img.setScale(Math.min(1, maxW / img.width, maxH / img.height)); return img; }
function decorPxKey(itemId, lvl) { return itemId === 'fence' ? 'px_fence_lv' + Math.min(3, Math.max(1, lvl || 1)) : 'px_' + itemId; }
// 建立裝飾物件：有貼圖用 Image，否則退回 emoji Text / 灰色菱形
function createDecorObj(scene, itemId, emoji, sx, sy, gx, gy, lvl) {
    let key = decorPxKey(itemId, lvl);
    if (itemId === 'path') {
        if (hasPx(scene, key)) return scene.add.image(sx, sy, key).setOrigin(0.5, 0).setScale(ART_S).setDepth(gx+gy+0.05);
        let pathG = scene.add.graphics().setDepth(gx+gy+0.05);
        pathG.fillStyle(0x7f8c8d, 1); pathG.beginPath(); pathG.moveTo(sx, sy); pathG.lineTo(sx+halfWidth-4, sy+14); pathG.lineTo(sx, sy+28); pathG.lineTo(sx-halfWidth+4, sy+14); pathG.closePath(); pathG.fillPath();
        return pathG;
    }
    if (hasPx(scene, key)) return scene.add.image(sx, sy+16, key).setOrigin(itemId === 'torii' ? 0.5 : 0.5, itemId === 'torii' ? 0.8575 : 0.97).setScale(ART_S).setDepth(gx+gy+0.1);
    let fb = emoji;
    if (itemId === 'fence') { if (lvl === 2) fb = '🛡️'; else if (lvl === 3) fb = '🏰'; }
    return scene.add.text(sx, sy-15, fb, { fontSize: '28px' }).setOrigin(0.5).setDepth(gx+gy+0.1);
}
// 圍欄升級：Image 換貼圖，Text 換文字
function setWallLevel(obj, lvl) {
    let key = 'px_fence_lv' + lvl;
    if (obj.setText) {
        if (obj.scene && obj.scene.textures.exists(key)) {
            let img = obj.scene.add.image(obj.x, obj.y + 31, key).setOrigin(0.5, 0.97).setScale(ART_S).setDepth(obj.depth);
            obj.destroy();
            return img;
        }
        obj.setText(lvl === 2 ? '🛡️' : lvl === 3 ? '🏰' : '🪵'); return obj; }
    if (obj.scene && obj.scene.textures.exists(key)) { obj.setTexture(key); return obj; }
    if (!obj.scene) return obj;
    // 升級貼圖缺失：以 emoji Text 取代舊圖（位置/深度沿用；createDecorObj 的 Text 位於 sy-15，Image 位於 sy+16）
    let t = obj.scene.add.text(obj.x, obj.y - 31, lvl === 2 ? '🛡️' : lvl === 3 ? '🏰' : '🪵', { fontSize: '28px' }).setOrigin(0.5).setDepth(obj.depth);
    obj.destroy();
    return t; // 呼叫端須改存回傳物件
}
// 妖怪頭像圖（UI 用），高度約 size
function yokaiIconImage(scene, x, y, yokai, size) {
    let key = 'px_' + yokai.key;
    if (!hasPx(scene, key)) return null;
    let img = scene.add.image(x, y, key).setOrigin(0.5);
    img.setScale(Math.min(1, size / img.height)); // 不放大超過原圖
    return img;
}

// --- [增加手機版自動縮放適配] ---
const config = {
    type: Phaser.AUTO,
    backgroundColor: '#1c687c',
    antialias: true,
    roundPixels: false,
    render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
    scale: {
        parent: 'game-wrap',
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
        width: window.innerWidth,
        height: window.innerHeight
    },
    scene: { preload: preload, create: create, update: update }
};
// v1.0.93：等字型（源泉圓體 R/B）載入後才建立 Phaser.Game，畫布文字才不會先用回落字再閃換。
// 只啟動一次：_startGame 以 game 是否已存在為旗標；逾時（3 秒）/ 載入失敗 / 無 document.fonts 皆照常啟動（用回落字）。
let game = null; // 全域 game 在啟動前為 null（檔內其他處一律用 this.game / scene.game，不直接引用此全域）
function _startGame() { if (game) return game; game = new Phaser.Game(config); return game; }
(function () {
    const f = document.fonts;
    if (!f || !f.load) { _startGame(); return; }
    const t = setTimeout(_startGame, 3000);
    const done = () => { clearTimeout(t); _startGame(); };
    Promise.all([f.load('400 16px "GenSen Rounded 2 TW"'), f.load('700 16px "GenSen Rounded 2 TW"')]).then(done, done);
})();

let uiScore, uiPremium, uiPlayerLvl, uiQuest, uiMode, btnSettings, uiTime, btnTimeToggle, uiExpedTracker, uiBuildCancel, uiSaveSync;
let questPanel = null, snackPanel = null, speedPanel = null, dexPanel = null, shopPanel = null, expedPanel = null, rosterPanel = null, settingsPanel = null; // 皆為 container（鏡頭中心為原點）
let cursor;
let soundWaterfall, soundDay, soundNight;

function preload() {
    PX_SPRITES.forEach(n => { let m = /^yk_(\d+)_p_(.+)$/.exec(n); this.load.image('px_' + n, m ? 'img/sprites/yk_' + m[1] + '_parts/' + m[2] + '.webp?v=' + YK_RIG_VER : 'img/sprites/' + n + '.webp?v=' + (PX_SPRITE_VER[n] || '1.0.72')); });
    if (this.game.renderer.type !== Phaser.CANVAS) // Canvas 渲染器必走逐格退路，不載入 2048² 圖集（省 16 MiB 紋理與下載）
    this.load.spritesheet('px_terrain', 'img/sprites/terrain_atlas2.webp?v=1.0.72', { frameWidth: 128, frameHeight: 64 }); // 連續地面圖集（2048x2048，16 欄 = 512 格；新檔名：舊圖集絕不會被誤認；配置見 F_ROCK 旁註解）
    if (DEBUG_MODE) { this.load.on('loaderror', f => { let d = document.getElementById('debug-log'); if (d) d.innerHTML += 'LOAD FAIL ' + f.key + ' ' + f.src + '<br>'; }); this.load.on('complete', () => { let d = document.getElementById('debug-log'); if (d) d.innerHTML += 'px loaded: ' + PX_SPRITES.filter(n => this.textures.exists('px_' + n)).length + '/' + PX_SPRITES.length + '<br>'; }); }
    let g = this.make.graphics({x: 0, y: 0, add: false});
    
    function draw3DTile(key, topColor, leftColor, rightColor, isWater = false) {
        g.fillStyle(rightColor, 1); g.beginPath(); g.moveTo(32, 32); g.lineTo(64, 16); g.lineTo(64, 16+tileThickness); g.lineTo(32, 32+tileThickness); g.closePath(); g.fillPath();
        g.fillStyle(leftColor, 1); g.beginPath(); g.moveTo(32, 32); g.lineTo(0, 16); g.lineTo(0, 16+tileThickness); g.lineTo(32, 32+tileThickness); g.closePath(); g.fillPath();
        g.fillStyle(topColor, 1); g.beginPath(); g.moveTo(32, 0); g.lineTo(64, 16); g.lineTo(32, 32); g.lineTo(0, 16); g.closePath(); g.fillPath();
        
        g.lineStyle(2, 0xffffff, isWater ? 0.4 : 0.2); g.beginPath(); g.moveTo(0, 16); g.lineTo(32, 0); g.lineTo(64, 16); g.strokePath(); 
        g.lineStyle(2, 0x000000, isWater ? 0.1 : 0.15); g.beginPath(); g.moveTo(0, 16); g.lineTo(32, 32); g.lineTo(64, 16); g.strokePath(); 

        if (!isWater && (topColor === 0x7bed9f || topColor === 0x2ed573)) {
            g.fillStyle(0x000000, 0.06);
            for(let i=0; i<20; i++){ let px = 8 + Math.random()*48; let py = 6 + Math.random()*20; g.fillCircle(px, py, 0.5 + Math.random()*1.5); }
        }
        if (isWater) {
            g.lineStyle(1.5, 0xffffff, 0.5); g.beginPath(); g.moveTo(16, 16); g.lineTo(26, 21); g.strokePath(); g.beginPath(); g.moveTo(38, 11); g.lineTo(52, 18); g.strokePath();
        }
        g.generateTexture(key, 64, 32 + tileThickness); g.clear();
    }
    
    draw3DTile('grass1', 0x7bed9f, 0x8b5a2b, 0x654321); draw3DTile('grass2', 0x2ed573, 0x8b5a2b, 0x654321);
    draw3DTile('river', 0x3498db, 0x2980b9, 0x1f3a93, true); draw3DTile('waterfall', 0x74b9ff, 0x0984e3, 0x0652dd, true);
    draw3DTile('ocean', 0x0984e3, 0x0652dd, 0x023e8a, true);
    draw3DTile('shallow', 0x48c8f8, 0x1898d8, 0x0068b8, true); // 淺海 (比ocean淺一圈)
    draw3DTile('sand', 0xf4d080, 0xc8a040, 0xa07830);          // 沙灘
    draw3DTile('cliff', 0x2d3436, 0x1e272e, 0x000000);
    g.fillStyle(0x000000, 0.45); g.beginPath(); g.moveTo(32, 0); g.lineTo(64, 16); g.lineTo(32, 32); g.lineTo(0, 16); g.closePath(); g.fillPath(); g.generateTexture('fog', 64, 32); g.clear();

    g.fillStyle(0x2c3e50, 1); g.beginPath(); g.moveTo(32, 90); g.lineTo(64, 74); g.lineTo(40, 20); g.lineTo(32, 0); g.closePath(); g.fillPath();
    g.fillStyle(0x34495e, 1); g.beginPath(); g.moveTo(32, 90); g.lineTo(0, 74); g.lineTo(24, 20); g.lineTo(32, 0); g.closePath(); g.fillPath();
    g.fillStyle(0xdfe6e9, 1); g.beginPath(); g.moveTo(32, 38); g.lineTo(40, 20); g.lineTo(48, 42); g.lineTo(40, 32); g.lineTo(32, 45); g.closePath(); g.fillPath();
    g.fillStyle(0xffffff, 1); g.beginPath(); g.moveTo(32, 38); g.lineTo(24, 20); g.lineTo(16, 42); g.lineTo(24, 32); g.lineTo(32, 45); g.closePath(); g.fillPath();
    g.generateTexture('mountain', 64, 90); g.clear();
    
    g.fillStyle(0xffffff, 0.4); g.fillCircle(8, 8, 8); g.generateTexture('steamTexture', 16, 16); g.clear();
    // v1.0.69：池/工地接地陰影：4 層疊加的柔邊菱形（256x128，2:1），中心較深、邊緣淡，顯示時再乘 alpha 0.28
    for (let i = 0; i < 4; i++) { let k = 1 - i * 0.14, hw = 126 * k, hh = 63 * k; g.fillStyle(0x000000, 0.34); g.beginPath(); g.moveTo(128, 64 - hh); g.lineTo(128 + hw, 64); g.lineTo(128, 64 + hh); g.lineTo(128 - hw, 64); g.closePath(); g.fillPath(); }
    g.generateTexture('poolShadow', 256, 128); g.clear();
    // 泡湯演出：一次生成、全部重用（水線橢圓 / 漣漪環 / 柔和蒸氣團）
    g.fillStyle(0x5ec4dc, 0.5); g.fillEllipse(30, 8, 60, 16); g.fillStyle(0xbdf1fb, 0.45); g.fillEllipse(30, 6, 46, 7); g.generateTexture('bathWater', 60, 16); g.clear();
    g.lineStyle(2, 0xe6fbff, 0.9); g.strokeEllipse(36, 12, 68, 20); g.generateTexture('bathRing', 72, 24); g.clear();
    for (let r = 20; r > 2; r -= 3) { g.fillStyle(0xffffff, 0.05); g.fillCircle(20, 20, r); } g.generateTexture('bathWisp', 40, 40); g.clear();
    g.fillStyle(0xffffff, 0.35); g.fillEllipse(8, 2, 16, 4); g.fillStyle(0xffffff, 0.6); g.fillEllipse(8, 2, 9, 2); g.generateTexture('flow_streak', 16, 4); g.clear(); // 河面水流條紋

    g.fillStyle(0xffffff, 0.8); g.fillCircle(4, 4, 4); g.generateTexture('snowParticle', 8, 8); g.clear();
    g.fillStyle(0xff9ff3, 0.9); g.fillEllipse(6, 4, 12, 6); g.generateTexture('sakuraParticle', 12, 8); g.clear();

    function drawQYokai(key, colors) {
        g.fillStyle(0x000000, 0.15);
        g.fillEllipse(16, 28, 24, 6);
        g.fillStyle(colors.body, 1);
        g.fillRoundedRect(4, 6, 24, 20, 10); 
        g.fillEllipse(16, 24, 28, 10);       
        g.fillStyle(0x2d3436, 1);
        g.fillCircle(11, 15, 2); 
        g.fillCircle(21, 15, 2); 
        g.fillStyle(colors.blush, 0.6);
        g.fillCircle(6, 18, 2.5);  
        g.fillCircle(26, 18, 2.5); 
        g.generateTexture(key, 32, 32); 
        g.clear();
    }
    
    yokaiDatabase.forEach(yokai => { drawQYokai(yokai.key, yokai.colors); });

    // --- [預載] 絕美 PNG 背景圖 ---
    this.load.image('loading_bg', 'img/loading_bg.png');

    if (window.location.protocol !== 'file:') {
        this.load.audio('bgm_waterfall', 'audio/waterfall.mp3');
        this.load.audio('bgm_day', 'audio/wind_day.mp3');
        this.load.audio('bgm_night', 'audio/crickets_night.mp3');
    }
}

function create() {
    selfRef = this;
    this.input.addPointer(1);
    isBuildMode = true; // uses global (so HTML UI can read it)

    if (window.location.protocol !== 'file:') {
        soundWaterfall = this.sound.add('bgm_waterfall', { loop: true, volume: 0.1 });
        soundDay = this.sound.add('bgm_day', { loop: true, volume: 0.15 });
        soundNight = this.sound.add('bgm_night', { loop: true, volume: 0 }); 
    }

    // --- [載入畫面 — 旋轉櫻花 spinner + 進度條 + 自動進入] ---
    let loadScreen   = document.getElementById('loading-screen');
    let loadStatus   = document.getElementById('loading-status');
    let loadBarFill  = document.getElementById('loading-bar-fill');

    function setLoadProgress(pct, msg) {
        if (loadBarFill) loadBarFill.style.width = pct + '%';
        if (loadStatus)  loadStatus.textContent  = msg;
    }

    // 建立 CSS 櫻花與蒸氣粒子
    if (loadScreen) {
        for (let i = 0; i < 20; i++) {
            let p = document.createElement('div');
            p.className = 'loading-sakura';
            p.textContent = '🌸';
            p.style.left = (Math.random() * 110 - 5) + '%';
            p.style.animationDuration = (4 + Math.random() * 5) + 's';
            p.style.animationDelay  = -(Math.random() * 8) + 's';
            loadScreen.appendChild(p);
        }
        for (let i = 0; i < 8; i++) {
            let s = document.createElement('div');
            s.className = 'loading-steam';
            s.style.left   = (32 + Math.random() * 36) + '%';
            s.style.bottom = (22 + Math.random() * 22) + '%';
            s.style.animationDuration = (2 + Math.random() * 2.5) + 's';
            s.style.animationDelay    = -(Math.random() * 3) + 's';
            loadScreen.appendChild(s);
        }
    }
    setLoadProgress(10, t('loadInit'));

    // ------------------------------------



    // --- [v1.0.64 自然行走] 可走規則與 findPath/BFS 相同：unlocked、status 0/-1、無牆 ---
    function tileWalkable(x, y, walls) {
        if (x < 0 || x >= gridSize || y < 0 || y >= gridSize) return false;
        let t = mapData[y][x];
        return !!t && t.unlocked && (t.status === 0 || t.status === -1) && !walls.has(y * gridSize + x);
    }
    // 精確線段 vs 格網（supercover）：回傳線段（螢幕座標）碰到的每一格是否都可走。
    // 格 (gx,gy) 佔 [gx-0.5,gx+0.5]²；經過格角時四周的格都算碰到；端點格（ends）視為可走。
    const SEG_EPS = 1e-6;
    function segmentWalkable(sax, say, sbx, sby, walls, ends) {
        let toGrid = (sx, sy) => { let a = (sx - offsetX) / halfWidth, b = (sy - GUEST_FOOT_Y - offsetY) / halfHeight; return [(a + b) / 2 + 0.5, (b - a) / 2 + 0.5]; };
        let [u0, v0] = toGrid(sax, say), [u1, v1] = toGrid(sbx, sby);
        let du = u1 - u0, dv = v1 - v0;
        let cellOk = (gx, gy) => (ends && ((gx === ends[0] && gy === ends[1]) || (gx === ends[2] && gy === ends[3]))) || tileWalkable(gx, gy, walls);
        let ts = [0, 1];
        let addCross = (p0, d) => {
            if (Math.abs(d) < 1e-12) return;
            let lo = Math.min(p0, p0 + d), hi = Math.max(p0, p0 + d);
            for (let k = Math.ceil(lo); k <= hi; k++) { let t = (k - p0) / d; if (t > 0 && t < 1) ts.push(t); }
        };
        addCross(u0, du); addCross(v0, dv);
        // v1.0.69：池圖保留區（keep-out）——線段不可進入任何池圖頂面菱形（格座標中以池格中心為心、半徑 walls.keepR 的正方形）
        if (walls.keepOut) {
            let R = walls.keepR - 1e-6, umin = Math.min(u0, u1), umax = Math.max(u0, u1), vmin = Math.min(v0, v1), vmax = Math.max(v0, v1);
            for (let k = 0; k < walls.keepOut.length; k++) {
                let cu = walls.keepOut[k][0] + 0.5, cv = walls.keepOut[k][1] + 0.5;
                if (umax <= cu - R || umin >= cu + R || vmax <= cv - R || vmin >= cv + R) continue;
                let tmin = 0, tmax = 1, hit = true;
                [[u0, du, cu], [v0, dv, cv]].forEach(a => {
                    if (!hit) return;
                    if (Math.abs(a[1]) < 1e-12) { if (Math.abs(a[0] - a[2]) >= R) hit = false; return; }
                    let t1 = (a[2] - R - a[0]) / a[1], t2 = (a[2] + R - a[0]) / a[1];
                    if (t1 > t2) { let q = t1; t1 = t2; t2 = q; }
                    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
                    if (tmax - tmin <= 1e-9) hit = false;
                });
                if (hit) return false;
            }
        }
        ts.sort((x, y) => x - y);
        for (let i = 0; i < ts.length; i++) {
            let t = ts[i], u = u0 + du * t, v = v0 + dv * t;
            // 事件點：碰到的所有格（含角點四周）
            let xs = [Math.floor(u - SEG_EPS), Math.floor(u + SEG_EPS)], ys = [Math.floor(v - SEG_EPS), Math.floor(v + SEG_EPS)];
            for (let a = 0; a < 2; a++) { if (a && xs[1] === xs[0]) break; for (let b = 0; b < 2; b++) { if (b && ys[1] === ys[0]) break; if (!cellOk(xs[a], ys[b])) return false; } }
            if (i + 1 < ts.length && ts[i + 1] - t > 1e-12) {
                let tm = (t + ts[i + 1]) / 2;
                if (!cellOk(Math.floor(u0 + du * tm), Math.floor(v0 + dv * tm))) return false;
            }
        }
        return true;
    }
    function tileToScreen(t) { return { x: offsetX + (t.x - t.y) * halfWidth, y: offsetY + (t.x + t.y) * halfHeight + GUEST_FOOT_Y }; }
    function lineWalkable(ax, ay, bx, by, walls, ends) {
        let A = tileToScreen({ x: ax, y: ay }), B = tileToScreen({ x: bx, y: by });
        return segmentWalkable(A.x, A.y, B.x, B.y, walls, ends);
    }
    function polylineWalkable(pts, walls, ends) {
        for (let k = 1; k < pts.length; k++) if (!segmentWalkable(pts[k - 1].x, pts[k - 1].y, pts[k].x, pts[k].y, walls, ends)) return false;
        return true;
    }
    // 路徑（格）→ 螢幕折線：拉直（精確線段檢查）→ Catmull-Rom 平滑（每個樣本段都精確驗證，否則該段退回直線）→ 全線再驗，失敗退回逐格中心路線。
    function buildGuestRoute(tilePath, walls) {
        let n = tilePath.length;
        if (n < 2) return null;
        let last = tilePath[n - 1], first = tilePath[0];
        let ends = [first.x, first.y, last.x, last.y];
        let finish = pts => {
            let cum = [0];
            for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
            if (!(cum[cum.length - 1] > 0)) return null;
            return { pts, cum, total: cum[cum.length - 1] };
        };
        // 後備：逐格中心；對角步若兩側正交格皆可走才直走，否則繞可走的正交角
        let tileRoute = () => {
            let seq = [tilePath[0]];
            for (let k = 1; k < n; k++) {
                let a = seq[seq.length - 1], b = tilePath[k];
                if (a.x !== b.x && a.y !== b.y) {
                    let c1 = { x: b.x, y: a.y }, c2 = { x: a.x, y: b.y };
                    let ok = c => (ends && ((c.x === ends[0] && c.y === ends[1]) || (c.x === ends[2] && c.y === ends[3]))) || tileWalkable(c.x, c.y, walls);
                    if (!(ok(c1) && ok(c2))) seq.push(ok(c1) ? c1 : c2);
                }
                seq.push(b);
            }
            let pts = seq.map(tileToScreen);
            return polylineWalkable(pts, walls, ends) ? finish(pts) : null;
        };
        let wp = [first], i = 0;
        while (i < n - 1) {
            let j = Math.min(n - 1, i + 40);
            while (j > i + 1 && !lineWalkable(tilePath[i].x, tilePath[i].y, tilePath[j].x, tilePath[j].y, walls, ends)) j--;
            wp.push(tilePath[j]); i = j;
        }
        let sp = wp.map(tileToScreen);
        let pts = [{ x: sp[0].x, y: sp[0].y }];
        for (let k = 0; k < sp.length - 1; k++) {
            let p0 = sp[Math.max(0, k - 1)], p1 = sp[k], p2 = sp[k + 1], p3 = sp[Math.min(sp.length - 1, k + 2)];
            let len = Math.hypot(p2.x - p1.x, p2.y - p1.y), m = Math.max(1, Math.ceil(len / 6));
            let seg = [], ok = sp.length > 2, prev = p1;
            for (let q = 1; q <= m && ok; q++) {
                let u = q / m, u2 = u * u, u3 = u2 * u;
                let x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * u + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3);
                let y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * u + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3);
                if (q === m) { x = p2.x; y = p2.y; }
                if (!segmentWalkable(prev.x, prev.y, x, y, walls, ends)) ok = false;
                seg.push({ x, y }); prev = { x, y };
            }
            if (ok) seg.forEach(p => pts.push(p)); else pts.push({ x: p2.x, y: p2.y });
        }
        if (!polylineWalkable(pts, walls, ends)) {
            pts = sp.map(p => ({ x: p.x, y: p.y }));        // 未平滑的拉直折線
            if (!polylineWalkable(pts, walls, ends)) return tileRoute();
        }
        return finish(pts);
    }
    // v1.0.65：客人不可穿越的格：牆 + 所有非「路」的裝飾 + 所有溫泉池佔地（任何等級、施工/待啟用/營業皆同）
    // v1.0.69：+ 每座池的 4 個覆蓋格（池圖放大會蓋到它們），但保留各池的入口格；另附 keepOut（池圖菱形）供線段精確檢查
    function guestBlockSet() {
        let s = new Set(), ent = poolEntries(pools, decors);
        decors.forEach(d => { if (d.isWall || d.itemId !== 'path') s.add(d.gy * gridSize + d.gx); });
        pools.forEach(p => {
            poolFootprint(p.gridX, p.gridY, p.level).forEach(c => s.add(c.y * gridSize + c.x));
            let e = ent.get(p.gridY * gridSize + p.gridX);
            poolCoverTiles(p).forEach(c => { if (!e || e.x !== c.x || e.y !== c.y) s.add(c.y * gridSize + c.x); });
        });
        s.keepOut = pools.map(p => [p.gridX, p.gridY]); s.keepR = POOL_KEEP_R;
        return s;
    }
    // 由 (sx,sy) 正向 BFS 到目標池格 (tx,ty)：與 getIslandStart 同規則（8 向、斜走需兩側正交格可走）；起點與目標格本身不檢查
    function findGuestPath(sx, sy, tx, ty, walls) {
        let sk = sy * gridSize + sx, tk = ty * gridSize + tx;
        if (sk === tk) return [{ x: sx, y: sy }];
        let parent = new Map([[sk, -1]]), queue = [sk], head = 0;
        while (head < queue.length && head < 6000 && !parent.has(tk)) {
            let key = queue[head++], cx = key % gridSize, cy = (key - cx) / gridSize;
            let ns = [[cx, cy - 1], [cx, cy + 1], [cx - 1, cy], [cx + 1, cy], [cx - 1, cy - 1], [cx + 1, cy - 1], [cx - 1, cy + 1], [cx + 1, cy + 1]];
            for (let i = 0; i < 8; i++) {
                let nx = ns[i][0], ny = ns[i][1];
                if (nx < 0 || nx >= gridSize || ny < 0 || ny >= gridSize) continue;
                let nk = ny * gridSize + nx;
                if (parent.has(nk)) continue;
                if (nk !== tk && !tileWalkable(nx, ny, walls)) continue;
                if (i >= 4 && (!tileWalkable(cx, ny, walls) || !tileWalkable(nx, cy, walls))) continue;
                parent.set(nk, key); queue.push(nk);
            }
        }
        if (!parent.has(tk)) return null;
        let path = [];
        for (let k = tk; k !== -1; k = parent.get(k)) { let px = k % gridSize; path.push({ x: px, y: (k - px) / gridSize }); }
        return path.reverse();
    }
    // 沿折線等速行走（弧長）。回傳 tween；失敗會 throw 由呼叫端退回舊行為。
    // 各妖怪貼圖(yk_N)預設的螢幕朝向：左 0,1,5,9；右 3；近乎正面 2,4,6,7,8（視為朝左，往右走才翻）
    const YK_FACE_RIGHT = { 3: true };
    function ykFacesRight(tex) { let m = /^(?:px_)?yk_(\d+)/.exec(tex && tex.key || ''); return !!(m && YK_FACE_RIGHT[+m[1]]); } // 未知 → 朝左（維持舊行為）
    // 螢幕座標 → 最近的格
    function screenToTile(sx, sy) {
        let a = (sx - offsetX) / halfWidth, b = (sy - GUEST_FOOT_Y - offsetY) / halfHeight;
        return { x: Math.round((a + b) / 2), y: Math.round((b - a) / 2) };
    }
    // 路線被新建物擋住 → 從目前位置重新找路；找不到就讓客人離場（釋放預約），絕不穿過去
    // ctx.exit（可選）：離場模式——目的地是固定的出口格。否則目的地 = ctx.pool 的進出格（poolAccessTile：入口格，走得到的可走格）。
    // v1.0.69：路線一律只走可走格；起/終點都是可走格（客人不再「走進池格」，由入口格短距離滑入/滑出水中，見泡湯段）。
    function repathGuest(yokai, cur, onDone, ctx) {
        let walls = guestBlockSet(), g = screenToTile(cur.x, cur.y), from = null, snapped = false;
        let acc = poolAccessTile(ctx.pool), dest = ctx.exit || acc;
        if (!dest) { if (ctx.onFail) ctx.onFail(); return; }
        if (tileWalkable(g.x, g.y, walls)) from = g;
        else if (ctx.exit && acc && Math.abs(g.x - ctx.pool.gridX) <= 1 && Math.abs(g.y - ctx.pool.gridY) <= 1) { from = acc; snapped = true; } // 離場客人在池裡/池圖下：改由入口格出發
        else {
            snapped = true;
            for (let r = 1; r <= 3 && !from; r++) for (let dy = -r; dy <= r && !from; dy++) for (let dx = -r; dx <= r; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                if (tileWalkable(g.x + dx, g.y + dy, walls)) { from = { x: g.x + dx, y: g.y + dy }; break; }
            }
        }
        let path = from && (!ctx.exit || tileWalkable(dest.x, dest.y, walls)) ? findGuestPath(from.x, from.y, dest.x, dest.y, walls) : null;
        let route = path && path.length > 1 ? buildGuestRoute(path, walls) : null;
        if (!route) { if (ctx.onFail) ctx.onFail(); return; }
        if (!snapped && segmentWalkable(cur.x, cur.y, route.pts[0].x, route.pts[0].y, walls, [from.x, from.y, from.x, from.y])) {
            let pts = [{ x: cur.x, y: cur.y }].concat(route.pts), cum = [0];
            for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
            if (cum[cum.length - 1] > 0) route = { pts, cum, total: cum[cum.length - 1] };
        } else { yokai.setPosition(route.pts[0].x, route.pts[0].y); }
        startGuestWalk(yokai, route, onDone, ctx);
    }
    // GUESTPOS_START
    // 路線上弧長 d 處的位置（純函式，startGuestWalk 與 mover_test 共用）：seg = 目前線段索引（單調遞增的快取）；回傳
    // { px,py = 路線上的點（深度/避障用）, x,y = 加上橫向搖擺與上下彈跳後的實際顯示位置, dx = 該段 x 方向, seg, depth }
    function guestPosAt(route, d, seg, ph, wobAmp, wobPh) {
        let pts = route.pts, cum = route.cum, total = route.total;
        while (seg < pts.length - 2 && cum[seg + 1] < d) seg++;
        let a = pts[seg], b = pts[seg + 1], sl = cum[seg + 1] - cum[seg], u = sl > 0 ? Math.min(1, Math.max(0, (d - cum[seg]) / sl)) : 1;
        let px = a.x + (b.x - a.x) * u, py = a.y + (b.y - a.y) * u;
        let edge = Math.min(1, d / 12, (total - d) / 12); // 起終點收斂，確保精準抵達
        let wob = Math.sin(d * 0.045 + wobPh) * wobAmp * edge, bob = Math.abs(Math.sin(d * 0.085 + ph)) * 3 * edge;
        return { px: px, py: py, x: px + wob, y: py - bob, dx: b.x - a.x, seg: seg, depth: Math.max(0, (py - GUEST_FOOT_Y - offsetY) / halfHeight) + WALK_DEPTH_OFF };
    }
    // GUESTPOS_END
    // ctx（可省略）：{ pool, onFail }。有 ctx 時，建物/裝飾變動(routeEpoch)後會檢查剩餘路線，被擋就重新找路。
    function startGuestWalk(yokai, route, onDone, ctx) {
        let speed = (35.78 / 0.35) * (0.92 + Math.random() * 0.16); // 與舊版每格 350ms 同標稱速度（px/秒），個體 ±8%
        let ph = Math.random() * Math.PI * 2, wobAmp = 0.8 + Math.random() * 0.7, wobPh = Math.random() * Math.PI * 2;
        let pts = route.pts, cum = route.cum, total = route.total, seg = 0, defaultFlip = yokai.flipX, facesRight = ykFacesRight(yokai.texture);
        let st = { d: 0 }, cancelled = false, epoch = routeEpoch, tw = null, endGx = ctx ? ctx.pool.gridX : 0, endGy = ctx ? ctx.pool.gridY : 0;
        let accKey = () => { let a = ctx && !ctx.exit ? poolAccessTile(ctx.pool) : null; return a ? a.x + ',' + a.y : ''; }, endAcc = accKey();
        let lastX = pts[0].x, lastY = pts[0].y, lastSeg = 0; // 上一個「已接受」的位置/線段：路線重驗一律從這裡開始，在套用本幀移動之前
        tw = selfRef.tweens.add({
            targets: st, d: total, duration: Math.max(60, total / speed * 1000), ease: 'Linear',
            onUpdate: () => {
                if (!yokai.active || cancelled) return;
                // v1.0.66：先重驗再移動——從上次已接受的位置起算剩餘路線，只豁免溫泉池格；被擋就在原地重找路/離場，絕不踏進新擋住的格
                if (ctx && epoch !== routeEpoch) {
                    epoch = routeEpoch;
                    let walls = guestBlockSet();
                    let rest = [{ x: lastX, y: lastY }].concat(pts.slice(lastSeg + 1));
                    let poolMoved = !ctx.exit && (ctx.pool.gridX !== endGx || ctx.pool.gridY !== endGy || accKey() !== endAcc); // 池被搬走，或入口格換了 → 目的地變了
                    if (poolMoved || !polylineWalkable(rest, walls, null)) { cancelled = true; if (tw) tw.stop(); repathGuest(yokai, { x: lastX, y: lastY }, onDone, ctx); return; }
                }
                let gp = guestPosAt(route, st.d, seg, ph, wobAmp, wobPh);
                seg = gp.seg; lastX = gp.px; lastY = gp.py; lastSeg = seg;
                if (gp.dx > 0.05) yokai.setFlipX(facesRight ? defaultFlip : !defaultFlip); else if (gp.dx < -0.05) yokai.setFlipX(facesRight ? !defaultFlip : defaultFlip); // 依貼圖預設朝向翻轉
                yokai.setPosition(gp.x, gp.y);
                yokai.setDepth(gp.depth); // 深度 = 腳點格座標和(gx+gy 連續值) + WALK_DEPTH_OFF，每一幀更新
            },
            onComplete: () => {
                if (cancelled) return;
                if (yokai.active) { let e = pts[pts.length - 1]; yokai.setPosition(e.x, e.y); yokai.setFlipX(defaultFlip); } // 抵達：還原舊行為（不翻轉）
                onDone();
            }
        });
        return tw;
    }

    // Reverse BFS from the pool over the same walkable tiles findPath uses (unlocked, status 0/-1, no wall).
    // Returns the reached tile nearest the pool's island centre (v1.0.79: main island = the valley gate on the start's front edge), with its path (start -> pool), or null.
    function clearSpawnFailCache() { pools.forEach(p => { p.spawnFailUntil = 0; }); }
    // v1.0.65：建物/裝飾變動 → 清出生失敗快取，並讓行走中的客人重新檢查剩餘路線
    let routeEpoch = 0;
    function invalidateRoutes() { routeEpoch++; invalidatePoolEntries(); clearSpawnFailCache(); settleNpcs(); } // v1.0.69：入口格快取失效；站在新池/覆蓋格上的村民 NPC 立刻挪到最近的空地
    // v1.0.79：客人從山谷道走進來 / 走出去。純視覺的直線（不改尋路規則）：道上 valley.out（道口外 VAL_OUT 格）→ 起點 / 出口格 tile。
    // 直線經過的每一格必須「已解鎖者可走（tileWalkable）、未解鎖者為草地」才走（否則直接在 tile 淡入 / 淡出）；回傳 { x, y（螢幕腳點）, len（px）} 或 null。
    const _apr = { x: 0, y: 0, len: 0 };
    function valleyApproach(tile, walls) {
        if (!valley || !valley.out || Math.abs(tile.x - valley.gate.x) > 2 * START_HALF + 6 || Math.abs(tile.y - valley.gate.y) > 2 * START_HALF + 6) return null; // 只給主島起始區一帶的池
        let ox = valley.out.x, oy = valley.out.y, dx = tile.x - ox, dy = tile.y - oy, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 3));
        for (let i = 0; i <= n; i++) {
            let gx = Math.round(ox + dx * i / n), gy = Math.round(oy + dy * i / n);
            if (gx === tile.x && gy === tile.y) continue;
            let t = mapData[gy] && mapData[gy][gx]; if (!t) return null;
            // 淨空區內的河格 = 涉水處（ford）：已解鎖 / 未解鎖都放行（v1.0.92：買下谷口河格後進場線不再消失），但仍不得穿過牆（池 / 建物）
            if (t.status === -3 && valleyInZone(gx, gy)) { if (walls.has(gy * gridSize + gx)) return null; continue; }
            if (t.unlocked ? !tileWalkable(gx, gy, walls) : t.status !== 0) return null;
        }
        let A = tileToScreen(valley.out), B = tileToScreen(tile);
        _apr.x = A.x; _apr.y = A.y; _apr.len = Math.hypot(B.x - A.x, B.y - A.y);
        return _apr;
    }
    function getIslandStart(pool) {
        let gx = pool.gridX, gy = pool.gridY;
        let now = Date.now();
        if (pool.spawnFailUntil && now < pool.spawnFailUntil) return null;
        let best = islandDatabase[0], bestD = Infinity;
        islandDatabase.forEach(island => {
            let d = Math.hypot(gx - (centerGrid + island.cx), gy - (centerGrid + island.cy)) / island.radius;
            if (d < bestD) { bestD = d; best = island; }
        });
        let icx = centerGrid + best.cx, icy = centerGrid + best.cy;
        if (best.id === 0 && valley) { icx = valley.gate.x; icy = valley.gate.y; } // v1.0.79：客人從山谷道口（起始區南尖端 / 道口那一側的邊）進出，不再生在池邊的起始區中心
        let walls = guestBlockSet();
        let acc = poolAccessTile(pool); // v1.0.69：由入口格（可走）出發反向 BFS；找不到進出格 = 無法服務（快取 10 秒）
        if (!acc) { pool.spawnFailUntil = now + 10000; return null; }
        let startKey = acc.y * gridSize + acc.x;
        let parent = new Map([[startKey, -1]]);
        let queue = [startKey], expanded = 0;
        let bestKey = -1, bestScore = Infinity;
        while (expanded < queue.length && expanded < 4000) {
            let key = queue[expanded++];
            let cx = key % gridSize, cy = (key - cx) / gridSize;
            let tile = mapData[cy][cx];
            if (tile.unlocked && !walls.has(key) && (tile.status === 0 || tile.status === -1)) {
                let score = Math.hypot(cx - icx, cy - icy) + (tile.status === 0 ? 0 : 1000);
                if (score < bestScore) { bestScore = score; bestKey = key; }
            }
            let ns = [[cx, cy - 1], [cx, cy + 1], [cx - 1, cy], [cx + 1, cy], [cx - 1, cy - 1], [cx + 1, cy - 1], [cx - 1, cy + 1], [cx + 1, cy + 1]];
            for (let i = 0; i < 8; i++) {
                let nx = ns[i][0], ny = ns[i][1];
                if (nx < 0 || nx >= gridSize || ny < 0 || ny >= gridSize) continue;
                let nk = ny * gridSize + nx;
                if (parent.has(nk)) continue;
                if (!tileWalkable(nx, ny, walls)) continue;
                // v1.0.64：斜向步伐需兩側正交格皆可走（不切角）
                if (i >= 4 && (!tileWalkable(cx, ny, walls) || !tileWalkable(nx, cy, walls))) continue;
                parent.set(nk, key);
                queue.push(nk);
            }
        }
        if (bestKey < 0) { pool.spawnFailUntil = now + 10000; return null; }
        let path = [];
        for (let k = bestKey; k !== -1; k = parent.get(k)) {
            let px = k % gridSize;
            path.push({ x: px, y: (k - px) / gridSize });
        }
        return { x: path[0].x, y: path[0].y, path: path };
    }

    // v1.0.68：版面版本（< LAYOUT_VER 的舊存檔載入時做一次溫泉間距/覆蓋格整理；v1.0.69 起 LAYOUT_VER = 3）；spacingPending = 尚待存檔確認的整理結果
    const LAYOUT_VER = 3;
    let layoutVer = 0, spacingPending = null, spacingFailed = false, terrainMigNotice = null, frameIntro = false; // terrainMigNotice：本次載入剛做完地形遷移（待存檔確認 + 提示）；frameIntro：開場鏡頭框住起始區+北側山脈
    function loadGameData() {
        let savedDataStr = localStorage.getItem(SAVE_KEY);
        if (savedDataStr) {
            try {
                let data = JSON.parse(savedDataStr);
                tutorialStep = data.tutorialStep !== undefined ? data.tutorialStep : 0;
                maxSeenTime = Math.max(data.maxSeenTime || 0, data.lastSaveTime || 0);
                if (maxSeenTime && Date.now() >= maxSeenTime) offlineElapsedSec = Math.min((Date.now() - maxSeenTime) / 1000, OFFLINE_MAX_SEC); // 時鐘回撥 → 0
                score = data.score; premiumCoin = data.premiumCoin; playerLevel = data.playerLevel; playerExp = data.playerExp;
                questStats = data.questStats || { yokaiServed: 0, buildCount: 0, expandCount: 0, decorCount: 0 };
                currentQuest = data.currentQuest || currentQuest;
                if (currentQuest && !currentQuest.key) currentQuest.key = tutorialStep < 5 ? 'qTut' + tutorialStep : ({ serve: 'qServe', build: 'qBuild', expand: 'qExpand' })[currentQuest.type]; // 舊存檔補上翻譯 key
                ownedYokais = data.ownedYokais || [];
                unlockedIslands = data.unlockedIslands || [0];
                lastLoginDate  = data.lastLoginDate  || null;
                loginStreak    = data.loginStreak    || 0;
                lastFreeDrawDate = data.lastFreeDrawDate || null;
                gachaPity      = data.gachaPity      || 0;
                adState        = adCapNormalize(data.adState, Date.now());
                quests         = (data.quests && typeof data.quests === 'object') ? data.quests : null; // 舊存檔沒有 → 之後 questsSync 以新種子建立
                snackStock     = (data.snackStock && qIsKey(data.snackStock.day) && Number.isInteger(data.snackStock.snack) && data.snackStock.snack >= 0 && data.snackStock.snack < SNACKS.length) ? { day: data.snackStock.day, snack: data.snackStock.snack } : { day: '', snack: -1 };
                // v1.0.94：圖鑑存檔可對應妖怪 id（entry.id；舊存檔沒有 id → 依陣列索引）。資料庫變長/變短、缺項都不會壞；fk＝已知最愛
                applyDexSave(yokaiDatabase, data.dex);
                mapSeed = (typeof data.mapSeed === 'number') ? data.mapSeed : null; // old saves: new seed picked in generateNewMap, saved from now on
                generateNewMap();
                // v1.0.73：舊存檔（terrainVersion < 3）一次性遷移到「小起始區 + 北側山脈」；失敗（例外）就整個載入失敗 → 不動舊存檔
                terrainMigNotice = null;
                if (!(data.terrainVersion >= 3)) { try { let mig = migrateTerrainV3(data); if (mig) { score = data.score; terrainMigNotice = mig; } } catch (e) { console.error('地形遷移失敗，保留舊領地繼續載入', e); } } // 例外時 data 尚未被改（回寫在最後一步），照舊載入
                (data.unlockedTiles || []).forEach(([x, y]) => { if (y >= 0 && y < gridSize && x >= 0 && x < gridSize) mapData[y][x].unlocked = true; });
                // 地形覆寫：保留舊存檔已購買/已建造的土地可建造（無種子或舊版地形的存檔，新地形可能蓋到山/河）
                terrainOverrides = Array.isArray(data.terrainOverrides) ? data.terrainOverrides : [];
                let ovSeen = new Set(terrainOverrides.map(([x, y]) => y * gridSize + x));
                // clear6：-6（沙灘）是否也要蓋成草地。已列入覆寫清單、池/裝飾所在格一律清；舊存檔已解鎖格僅限舊規則下非沙灘者
                let overrideTile = (x, y, clear6) => {
                    if (y < 0 || y >= gridSize || x < 0 || x >= gridSize) return;
                    let st = mapData[y][x].status;
                    if (st !== -2 && st !== -3 && st !== -4 && !(st === -6 && clear6)) return;
                    mapData[y][x].status = 0;
                    if (!ovSeen.has(y * gridSize + x)) { ovSeen.add(y * gridSize + x); terrainOverrides.push([x, y]); }
                };
                terrainOverrides.forEach(([x, y]) => overrideTile(x, y, true));
                { // v1.0.77：generateNewMap 新增的「死端延伸河」若碰到玩家已解鎖土地 / 池 / 裝飾 / 地形覆寫 → 整條延伸還原成原地形（舊存檔的土地與建築絕不被新河蓋掉；該河退回原本的死端，渲染成小池塘）
                    let occ = new Set(), G = gridSize, add = (x, y) => { if (x >= 0 && y >= 0 && x < G && y < G) occ.add(y * G + x); };
                    (data.pools || []).forEach(p => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) add(p.x + dx, p.y + dy); }); // 同 buildOccSet：池 3x3 保留區（含 4 個覆蓋格）
                    (data.decors || []).forEach(d => add(d.x, d.y));
                    terrainOverrides.forEach(([x, y]) => add(x, y));
                    dropRiverExtensions((x, y) => occ.has(y * gridSize + x));
                }
                if (!(data.terrainVersion >= 2)) {
                    (data.unlockedTiles || []).forEach(([x, y]) => overrideTile(x, y, y >= 0 && y < gridSize && x >= 0 && x < gridSize && !legacyIsBeach(x, y)));
                    (data.pools || []).forEach(p => overrideTile(p.x, p.y, true));
                    (data.decors || []).forEach(d => overrideTile(d.x, d.y, true));
                }
                // Restore pool tile status, and never let terrain (incl. sand) sit under a pool/decor
                (data.pools || []).forEach(p => {
                    if (p.y < 0 || p.y >= gridSize || p.x < 0 || p.x >= gridSize) return;
                    overrideTile(p.x, p.y, true);
                    mapData[p.y][p.x].status = p.lvl; mapData[p.y][p.x].unlocked = true;
                });
                (data.decors || []).forEach(d => overrideTile(d.x, d.y, true));
                landBought = typeof data.landBought === 'number' ? data.landBought : countBoughtLand();
                fixOrphanWaterfalls();
                if (terrainSeamless) invalidateAllTerrain();
                assignMountainSprites(); // 覆寫後重新分配山圖樣，避免山圖畫在被覆寫的格子上
                protectLoadedSprites(); // v1.0.79：已解鎖土地（起始區覆蓋層以外）不得被山精靈蓋住（舊存檔的池 / 路 / 買來的地）
                updateAdjacency();

                if (data.activeExpedition) {
                    let e = data.activeExpedition;
                    activeExpedition = { gx: e.gx, gy: e.gy, sx: e.sx, sy: e.sy, dist: e.dist, timeTotal: e.timeTotal, timeLeft: e.timeLeft, rewardAcorn: e.rewardAcorn, rewardGem: e.rewardGem, state: e.state, team: e.team };
                    // 絕對結束時間；舊存檔由剩餘秒數換算
                    activeExpedition.endTime = e.expedEndTime || (Date.now() + e.timeLeft * 1000);
                    if (activeExpedition.state === 'exploring' && Date.now() >= maxSeenTime && Date.now() >= activeExpedition.endTime) { activeExpedition.state = 'done'; activeExpedition.timeLeft = 0; }
                    activeExpedition.marker = selfRef.add.text(e.sx, e.sy-40, activeExpedition.state==='done'?'🎁':'🎒', {fontSize:'24px'}).setOrigin(0.5).setDepth(1600);
                    selfRef.tweens.add({ targets: activeExpedition.marker, y: e.sy-50, yoyo: true, repeat: -1, duration: 600 });
                }

                data.pools.forEach(p => {
                    let sx = offsetX + (p.x - p.y) * halfWidth, sy = offsetY + (p.x + p.y) * halfHeight;
                    let poolGraphics = selfRef.add.graphics().setDepth(p.x+p.y+0.1); 
                    drawPool(poolGraphics, sx, sy, p.lvl, p.state);
                    let pBar = selfRef.add.rectangle(sx, sy+35, 40, 6, 0x000000, 0.45).setDepth(1000).setVisible(p.state === 'building');
                    let barW = p.state === 'building' ? 40 * (1 - (p.timeLeft / p.total)) : 0;
                    let pFill = selfRef.add.rectangle(sx-20, sy+35, barW, 6, 0x55efc4).setOrigin(0, 0.5).setDepth(1001).setVisible(p.state === 'building');
                    let lvlTxt = selfRef.add.text(sx, sy + LVL_LABEL_Y, t('poolLv', p.lvl), LVL_LABEL_STYLE).setOrigin(0.5).setDepth(p.x+p.y + LVL_LABEL_DEPTH).setVisible(p.state === 'active');
                    
                    let pObj = { gridX: p.x, gridY: p.y, screenX: sx, screenY: sy, depthLevel: p.x+p.y, occupants: 0, reserved: 0, nextLevel: p.nextLevel || (p.lvl + 1), maxOccupants: p.max, level: p.lvl, state: p.state, buildEndTime: Date.now() + (p.timeLeft*1000), totalBuildTime: p.total, timeLeft: p.timeLeft, graphics: poolGraphics, barBg: pBar, barFill: pFill, lvlText: lvlTxt, crowded: !!p.crowded };
                    if (p.state === 'ready') {
                        pObj.readyIcon = selfRef.add.text(sx, sy - 30, '❗', { fontSize: '28px' }).setOrigin(0.5).setDepth(1001);
                        selfRef.tweens.add({ targets: pObj.readyIcon, y: sy - 45, yoyo: true, repeat: -1, duration: 500, ease: 'Sine.easeInOut' });
                    } else if (p.state === 'active' && userSettings.vfx) {
                        pObj.emitter = selfRef.add.particles(sx, sy+14, 'steamTexture', { speed:{min:5,max:20}, angle:{min:250,max:290}, scale:{start:0.5,end:1.5}, alpha:{start:0.6,end:0}, lifespan:2500, frequency:400, blendMode:'ADD' }).setDepth(p.x+p.y+0.05);
                    }
                    pools.push(pObj);
                    if (pObj.state === 'building') startConstructionFx(pObj);
                    // guests are gone after reload: resume queued work
                    if (pObj.state === 'waiting_upgrade') startUpgrade(pObj, pObj.nextLevel);
                    else if (pObj.state === 'waiting_demolish') executeDemolish(pObj);
                });

                data.decors.forEach(d => {
                    let sx = offsetX + (d.x - d.y) * halfWidth, sy = offsetY + (d.x + d.y) * halfHeight;
                    let item = itemDatabase.find(i => i.id === d.id);
                    if (!item) return;

                    if (d.id === 'path') {
                        let pathG = createDecorObj(selfRef, 'path', item.emoji, sx, sy, d.x, d.y, 1);
                        decors.push({ itemId: d.id, graphics: pathG, light: null, gx: d.x, gy: d.y, isWall: false, level: 1, crowded: !!d.crowded });
                    } else {
                        let obj = createDecorObj(selfRef, d.id, item.emoji, sx, sy, d.x, d.y, d.isWall ? d.lvl : 1);
                        
                        let light = null;
                        if (item.isLight || (d.isWall && d.lvl === 3)) {
                            light = selfRef.add.graphics().setDepth(d.x+d.y - 0.1).setVisible(nightOverlay.fillAlpha > 0);
                            light.fillStyle(item.lightColor || 0xbdc3c7, 0.4); light.fillCircle(sx, sy+16, d.isWall?30:40);
                        }
                        decors.push({ itemId: d.id, graphics: obj, light: light, gx: d.x, gy: d.y, isWall: d.isWall, level: d.lvl, crowded: !!d.crowded });
                    }
                });
                // v1.0.68：舊存檔（layoutVer < 2）溫泉間距一次性整理——資料先改、貼圖再平移；旗標與存檔在 autoEnter 後的 finalizeSpacingMigration 確認
                layoutVer = data.layoutVer || 0; spacingPending = null;
                if (layoutVer < LAYOUT_VER) {
                    let applied = [];
                    try { spacingPending = migrateSpacing(); applySpacingMoves(spacingPending.moves, false, applied); }
                    catch (e) {
                        console.error('溫泉間距整理失敗，還原並於下次載入重試', e);
                        spacingFailed = true;
                        let res = spacingPending; spacingPending = null;
                        if (res) {
                            try { undoSpacingMigration(res); } catch (e2) { console.error(e2); }
                            // 貼圖：只反向已套用的搬移（含擲出例外的那一筆，盡力還原）
                            let done = res.moves.slice(0, Math.min(res.moves.length, applied.length + 1));
                            try { applySpacingMoves(done, true); } catch (e3) { console.error(e3); }
                        }
                    }
                }
                return true;
            } catch (e) { console.error("存檔解析失敗", e); return false; }
        }
        return false;
    }

    // v1.0.68：把整理結果套到貼圖（reverse=true 時反向，用於存檔失敗還原）。工地工人 tween 用絕對座標，所以先收再重建。
    function applySpacingMoves(moves, reverse, applied) {
        let list = reverse ? moves.slice().reverse() : moves;
        list.forEach(m => {
            let a = reverse ? { x: m.tx, y: m.ty } : { x: m.fx, y: m.fy }, b = reverse ? { x: m.fx, y: m.fy } : { x: m.tx, y: m.ty };
            if (m.kind === 'pool') {
                stopConstructionFx(m.obj);
                relocatePool(m.obj, a.x, a.y, b.x, b.y);
                if (m.obj.state === 'building') startConstructionFx(m.obj);
            } else relocateDecor(m.obj, a.x, a.y, b.x, b.y);
            if (applied) applied.push(m);
        });
        if (moves.length) { tileViewDirty = true; invalidateRoutes(); }
    }
    // 進場後（isGameLoaded 為真，saveGameData 才會真的寫入）：旗標 + 新位置一起原子存檔；失敗 → 還原位置與貼圖，旗標不設，下次載入重試
    function finalizeSpacingMigration() {
        if (layoutVer >= LAYOUT_VER || spacingFailed) return; // 整理失敗：不存檔、不設旗標，下次載入重試
        let res = spacingPending; spacingPending = null;
        layoutVer = LAYOUT_VER;
        let ok = false;
        try { ok = saveGameData(true) !== false; } catch (e) { ok = false; }
        if (!ok) {
            layoutVer = 0;
            if (res) { undoSpacingMigration(res); applySpacingMoves(res.moves, true); }
            return;
        }
        if (res && res.moves.length) selfRef.time.delayedCall(1200, () => showFloatingText(selfRef.scale.width / 2, 120, t('toastSpacingFixed'), '#55efc4', '20px', true));
    }

    // v1.0.73：開場鏡頭——一次框住「起始菱形（±2*START_HALF 格寬）+ 周圍一圈可買地 + 北側山脊」，手機直式與桌機都適用。
    // 框 = 寬 FRAME_W、高 FRAME_H（世界像素，相對中心格頂點：上到山脊頂 -440、下到起始區南尖端外 +250）；HUD 約佔上下各 90px，所以高度扣 180。
    // 結果：390x844 手機 zoom ≈ 0.62（受寬度限制）、1280x720 桌機 zoom ≈ 0.78（受高度限制）；下限 0.5。
    function frameStartView() {
        const FRAME_W = 2 * (2 * START_HALF * halfWidth + halfWidth + 28), FRAME_TOP = -820, FRAME_BOT = 250;
        let cam = selfRef.cameras.main, W = cam.width, H = cam.height;
        let z = Math.max(0.5, Math.min(1.5, W / FRAME_W, Math.max(200, H - 180) / (FRAME_BOT - FRAME_TOP)));
        cam.setZoom(z);
        cam.centerOn(offsetX, offsetY + 2 * centerGrid * halfHeight + (FRAME_TOP + FRAME_BOT) / 2);
    }
    // v1.0.73：地形遷移確認——進場後（isGameLoaded 為真）立刻存檔（terrainVersion 3 + 新領地 + 退款後的 score 一起落盤），再提示玩家一次。
    // 存檔失敗不回滾（記憶體狀態與舊存檔差異只是退款/領地；下次自動存檔會補寫，萬一關掉重開則由同一份舊存檔確定性重做同一遷移，不會重複退款）。
    function finalizeTerrainMigration() {
        let m = terrainMigNotice; terrainMigNotice = null;
        if (!m) return;
        try { saveGameData(true); } catch (e) { console.error(e); }
        selfRef.time.delayedCall(2200, () => showFloatingText(selfRef.scale.width / 2, selfRef.scale.height * 0.3, t('toastTerrainV3', m.refund), '#ffeaa7', '20px', true, 7000));
    }
    // 幕後生成地圖與讀檔，帶進度條
    this.time.delayedCall(100, () => {
        setLoadProgress(30, t('loadMap'));
        if (!loadGameData()) {
            setLoadProgress(50, t('loadGen'));
            generateNewMap();
            generateQuest();
            layoutVer = LAYOUT_VER; // 新遊戲：版面規則本來就是新的，不需整理、不提示
            frameIntro = true;
        } else {
            if (terrainMigNotice) frameIntro = true; // 剛遷移的舊存檔：也用開場鏡頭讓玩家看到新的小領地與北邊的山
            // Apply ocean border fix to loaded saves (idempotent — safe to re-run)
            markOceanBorders();
        }
        setLoadProgress(70, t('loadWorld'));
        // Centre camera on main island and set scroll bounds so the player
        // can explore the main island without accidentally revealing far-off islands
        let cx = offsetX + (centerGrid - centerGrid) * halfWidth;
        let cy = offsetY + (centerGrid + centerGrid) * halfHeight;
        if (frameIntro) frameStartView(); else selfRef.cameras.main.centerOn(cx, cy);
        // Bounds large enough to encompass all 5 islands and village tiles
        selfRef.cameras.main.setBounds(cx - 18000, cy - 14000, 38000, 30000);
    });

    // 自動進入：載入完成後自動開始遊戲，不需玩家點擊
    function autoEnter() {
        isGameLoaded = true;
        AdStats.bump('open'); // 本機數據：今日開啟次數（僅存本機）
        prepareOffline(); // 先入帳離線收益，再做遷移存檔，餘額與時間戳一起落盤
        finalizeSpacingMigration();
        finalizeTerrainMigration();
        settleNpcs(); // v1.0.69：載入的存檔若有池/覆蓋格蓋在 NPC 出生格上，立刻挪開
        questsSync(); // v1.0.94：對齊今天的委託（同日同組；跨日換新；新存檔/舊存檔建立種子並立即存檔）
        updateUI(); refreshQuestDot();
        updateHTMLLang();
        let loginShown = checkDailyLogin();
        offlineReadyAt = performance.now() + 800;
        selfRef.time.addEvent({ delay: 300, loop: true, callback: tryShowOffline });
        // Show fixed HTML buttons now that game is ready
        let htmlUi = document.getElementById('html-ui');
        if (htmlUi) htmlUi.style.display = 'block';
        if (activeExpedition) {
            hShow('hbtn-exped', true);
            hText('hbtn-exped', activeExpedition.state === 'done' ? t('expedClaim') : `🎒 ${t('secShort', Math.ceil(activeExpedition.timeLeft))}`);
        }
        if (userSettings.music) {
            if (soundWaterfall && !soundWaterfall.isPlaying) soundWaterfall.play();
            if (soundDay && !soundDay.isPlaying) soundDay.play();
            if (soundNight && !soundNight.isPlaying) soundNight.play();
            syncRealTime();
        }
        if (loadScreen) {
            loadScreen.style.opacity = '0';
            setTimeout(() => { if (loadScreen && loadScreen.parentNode) loadScreen.parentNode.removeChild(loadScreen); }, 1000);
        }
    }

    this.time.delayedCall(900, () => { setLoadProgress(85, t('loadYokai')); });
    this.time.delayedCall(1400, () => { setLoadProgress(95, t('loadHeat')); });
    this.time.delayedCall(1900, () => {
        setLoadProgress(100, t('loadWelcome'));
        this.time.delayedCall(500, () => { autoEnter(); });
    });

    // Ocean background — world-space (scrollFactor=1) so it moves with the camera.
    // 80000×60000 covers the entire map bounds regardless of pan/zoom.
    let W0 = this.scale.width, H0 = this.scale.height;
    let worldCx = offsetX, worldCy = offsetY + centerGrid * 2 * halfHeight;
    // v1.0.53：圖集額外登錄子幀（河流貼圖帶 + 8 顆岸石）。新圖集用新檔名 terrain_atlas2.webp；仍須驗證：尺寸 2048x2048、幀數 >= 512、
    // 河帶區域確實有像素（舊圖集同尺寸時該區是透明的）；缺 Rope、圖集不是新版、或內容驗證失敗 → 整體退回逐格貼圖路徑
    let ropeOk = false;
    if (hasPx(this, 'px_terrain') && typeof this.add.rope === 'function') {
        let tx = this.textures.get('px_terrain'), im = tx.getSourceImage();
        if (im && im.width === 2048 && im.height === 2048 && tx.has(ATLAS_FRAMES - 1)) {
            if (!tx.has('riv_strip')) tx.add('riv_strip', 0, STRIP_X, STRIP_Y, 512, 64);
            for (let i = 0; i < 8; i++) if (!tx.has('stn' + i)) tx.add('stn' + i, 0, STONES_X + (i % 4) * 32, STONES_Y + (i >> 2) * 32, 32, 32);
            ropeOk = tx.has('riv_strip') && tx.has('stn7');
            if (ropeOk && typeof this.textures.getPixel === 'function') { // 河帶中線取樣：應為不透明水面；取樣不可用（例如被汙染的 canvas）則不阻擋
                try {
                    let hit = 0;
                    for (let u = 64; u <= 448; u += 128) { let c = this.textures.getPixel(STRIP_X + u, STRIP_Y + 32, 'px_terrain', '__BASE'); if (c && c.alpha > 0) hit++; }
                    if (hit === 0) ropeOk = false;
                } catch (e) { /* 無法取樣：略過 */ }
            }
        }
    }
    softenCliffBottom(this); makeCliffFootTextures(this);
    terrainSeamless = ropeOk && hasPx(this, 'px_wf_cliff') && MT_KEYS.every(k => hasPx(this, 'px_' + k));
    // Canvas 渲染器下 Container 內的 Blitter 繪製不可靠（且 Blitter 本身忽略縮放），改走逐格貼圖退路（可正確縮放）
    if (this.game.renderer.type === Phaser.CANVAS) terrainSeamless = false;
    const paintedOcean = hasPx(this, 'px_terrain') || hasPx(this, 'px_tile_shallow'); // 以貼圖是否可用決定海色（與是否走分塊無關）
    this.cameras.main.setBackgroundColor(paintedOcean ? 0x1c687c : 0x0652dd); // 超出海面矩形時也不露出別色
    let oceanBg = this.add.rectangle(worldCx, worldCy, 80000, 60000, paintedOcean ? 0x1c687c : 0x0652dd, 1).setDepth(-10).setOrigin(0.5, 0.5);

    if (terrainSeamless) {
        for(let i=0; i<2000; i++) mtPool.push(this.add.image(0,0,'px_mt_r1').setScale(ART_S * MT_BIG, ART_S * MT_VS * MT_BIG).setVisible(false));
        for(let i=0; i<100; i++) cascadePool.push(this.add.image(0,0,'px_wf_cliff').setScale(ART_S * WF_BIG).setVisible(false).setOrigin(0.5, WF_CLIFF_OY));
        if (hasPx(this, 'px_wave_glint')) for(let i=0; i<40; i++) glintPool.push(this.add.image(0,0,'px_wave_glint').setScale(ART_S).setVisible(false).setDepth(-4.9));
    } else {
        for(let i=0; i<3000; i++) tilePool.push(this.add.sprite(0,0,texOr(this,'px_tile_grass1','grass1')).setScale(hasPx(this,'px_tile_grass1') ? ART_S : 1).setVisible(false).setOrigin(0.5, 0));
        for(let i=0; i<3000; i++) fogPool.push(this.add.sprite(0,0,'fog').setVisible(false).setOrigin(0.5, 0.5));
    }
    for(let i=0; i<150; i++) signPool.push(this.add.text(0,0,'💰', {fontSize:'16px'}).setVisible(false).setOrigin(0.5));
    for(let i=0; i<50; i++) villagePool.push(this.add.text(0,0,'🏯', {fontSize:'32px'}).setVisible(false).setOrigin(0.5));

    nightOverlay = this.add.rectangle(worldCx, worldCy, 80000, 60000, 0x0a3d62, 0).setDepth(1800).setOrigin(0.5, 0.5);

    // [模組化] 初始化天氣系統
    if (typeof WeatherSystem !== 'undefined') {
        WeatherSystem.init(selfRef);
    }

    // Display elements replaced by HTML overlay — keep objects invisible, logic stays intact
    uiScore    = this.add.text(-9999,-9999,'',{fontSize:'1px'}).setDepth(2000).setScrollFactor(0).setVisible(false);
    uiPremium  = this.add.text(-9999,-9999,'',{fontSize:'1px'}).setDepth(2000).setScrollFactor(0).setVisible(false);
    uiPlayerLvl= this.add.text(-9999,-9999,'',{fontSize:'1px'}).setDepth(2000).setScrollFactor(0).setVisible(false);
    uiTime     = this.add.text(-9999,-9999,'',{fontSize:'1px'}).setDepth(2000).setScrollFactor(0).setVisible(false);
    btnTimeToggle = this.add.text(-9999,-9999,'',{fontSize:'1px'}).setInteractive().setDepth(2000).setScrollFactor(0).setVisible(false);
    btnTimeToggle.on('pointerdown', () => { if(!isGameLoaded) return; if (timeMode==='auto') timeMode='day'; else if (timeMode==='day') timeMode='night'; else timeMode='auto'; syncRealTime(); });

    // uiMode, btnSettings, btnDex moved to HTML overlay — kept invisible here for internal routing
    uiMode = this.add.text(-9999, -9999, '', { fontSize: '16px' }).setInteractive().setDepth(2000).setScrollFactor(0).setVisible(false);
    uiMode.on('pointerdown', () => {
        if(!isGameLoaded) return;
        if (isMoveMode) { exitMoveMode(); isBuildMode = true; } // v1.0.66：離開搬移 → 明確回到建造/升級模式（不切換，避免掉進拆除）
        else if (poolPlacing || activeShopItem) { /* v1.0.86：放置中按建造鈕 = 只取消，不切到拆除 */ }
        else isBuildMode = !isBuildMode;
        activeShopItem = null; setPoolPlacing(false);
        hShow('hud-cancel', false);
        updateUI();
    });

    btnSettings = this.add.text(-9999, -9999, t('btnSettings'), { fontSize: '14px' }).setInteractive().setDepth(2000).setScrollFactor(0).setVisible(false);
    btnSettings.on('pointerdown', () => { if(isGameLoaded) openSettings(); });

    let btnDex = this.add.text(-9999, -9999, '', { fontSize: '16px' }).setInteractive().setDepth(2000).setScrollFactor(0).setVisible(false);
    btnDex.on('pointerdown', () => { if(isGameLoaded) openPokedex(); });

    // Quest, expedition, cancel, save — all replaced by HTML; Phaser objects kept invisible
    uiQuest        = this.add.text(-9999,-9999,'',{fontSize:'1px'}).setDepth(2000).setScrollFactor(0).setVisible(false);
    uiExpedTracker = this.add.text(-9999,-9999,'',{fontSize:'1px'}).setInteractive().setDepth(2000).setScrollFactor(0).setVisible(false);
    uiBuildCancel  = this.add.text(-9999,-9999,'',{fontSize:'1px'}).setInteractive().setDepth(3000).setScrollFactor(0).setVisible(false);
    uiSaveSync     = this.add.text(-9999,-9999,'',{fontSize:'1px'}).setDepth(4000).setScrollFactor(0).setVisible(false);

    // Expedition collect / pan logic — called by HTML button via GameAPI.openExped()
    function doExpedAction() {
        if (!isGameLoaded) return;
        if (activeExpedition && activeExpedition.state === 'done') {
            score += activeExpedition.rewardAcorn; premiumCoin += activeExpedition.rewardGem;
            showFloatingText(selfRef.scale.width/2, selfRef.scale.height/2 - 60,
                `🎉\n+${activeExpedition.rewardAcorn}🌰\n+${activeExpedition.rewardGem}💎`, '#fbc531', '28px', true);
            selfRef.tweens.killTweensOf(activeExpedition.marker);
            activeExpedition.marker.destroy();
            activeExpedition.team.forEach(id => { let y = ownedYokais.find(oy => oy.id === id); if (y) y.state = 'idle'; });
            activeExpedition = null;
            hShow('hbtn-exped', false);
            updateUI();
        } else if (activeExpedition) {
            let vSx = offsetX + (activeExpedition.gx - activeExpedition.gy) * halfWidth;
            let vSy = offsetY + (activeExpedition.gx + activeExpedition.gy) * halfHeight;
            selfRef.cameras.main.pan(vSx, vSy, 800, 'Sine.easeInOut');
        }
    }

    // ── Phaser 面板：Settings / Dex / Roster / Shop / Expedition ──────────────
    // 每個面板 = 一個放在鏡頭中心的 container（座標相對中心），互動按鈕也在 container 內；
    // 縮放與位置由 placePanel / layoutPanels（每 frame）依 zoom 與視窗大小維護。
    function openSettings() {
        if (settingsPanel) { closeAllPanels(); return; }
        closeAllPanels();
        settingsPanel = mountPanel(newPanel(), renderSettings);
    }
    function renderSettings(c) {
        if (c.view === 'stats') { renderStats(c); return; }
        let W = selfRef.scale.width;
        let dw = Math.min(440, Math.floor(W * 0.94)), rowH = 46, headH = 48;
        let dh = 3 + headH + 14 + rowH * 5 + 44 + 3;
        c.panelW = dw; c.panelH = dh;
        let f = panelFrame(c, dw, dh, t('btnSettings'), { head: UI.wood, headH: headH });
        let lx = -dw / 2 + 22, bx = dw / 2 - 22 - 58, y0 = f.bodyTop + 14 + rowH / 2;
        pText(c, lx, y0, t('setLang'), { fontSize: '18px' }).setOrigin(0, 0.5);
        pBtn(c, bx, y0, 116, 34, t('btnLang').replace(/^\S+\s*/, ''), { fill: UI.wood, textColor: UI.goldTxt, onClick: () => {
            let idx = availableLangs.indexOf(currentLang);
            currentLang = availableLangs[(idx + 1) % availableLangs.length];
            userSettings.lang = currentLang;
            saveSettings();
            updateUI();
            pools.forEach(pl => { if (pl.lvlText) pl.lvlText.setText(t('poolLv', pl.level)); });
            updateHTMLLang();
            syncRealTime();
            c.needsRender = true; // 面板文字也換成新語言
        } });
        [['setMusic', 'music'], ['setSfx', 'sfx'], ['setVfx', 'vfx']].forEach(([lbl, key], i) => {
            let y = y0 + rowH * (i + 1), on = userSettings[key];
            pText(c, lx, y, t(lbl), { fontSize: '18px' }).setOrigin(0, 0.5);
            pBtn(c, bx, y, 116, 34, (on ? '✅ ' : '❌ ') + t(on ? 'optOn' : 'optOff'), { fill: on ? UI.green : UI.vermDk, onClick: () => {
                userSettings[key] = !userSettings[key];
                saveSettings();
                applySettings();
                c.needsRender = true;
            } });
        });
        let ys = y0 + rowH * 4;
        pText(c, lx, ys, t('statsRow'), { fontSize: '18px' }).setOrigin(0, 0.5);
        pBtn(c, bx, ys, 116, 34, t('statsView'), { fill: UI.wood, textColor: UI.goldTxt, onClick: () => { c.view = 'stats'; c.needsRender = true; } });
        pText(c, 0, f.bodyBottom - 24, t('setVfxHint'), { fontSize: '14px', fill: UI.dim, align: 'center', wordWrap: { width: dw - 30 } }).setOrigin(0.5);
    }

    // v1.0.71：本機數據檢視（只讀 localStorage，不上傳）
    function renderStats(c) {
        let W = selfRef.scale.width, headH = 48, rowH = 42, pad = 14;
        let stats = AdStats.load(), keys = Object.keys(stats).sort().reverse();
        let shown = keys.slice(0, 7);
        let dw = Math.min(440, Math.floor(W * 0.94));
        let dh = 3 + headH + pad + Math.max(1, shown.length) * rowH + 30 + 36 + 44 + pad + 3;
        c.panelW = dw; c.panelH = dh;
        let f = panelFrame(c, dw, dh, t('statsTitle'), { head: UI.wood, headH: headH, onClose: () => { c.view = null; c.needsRender = true; } });
        let lx = -dw / 2 + 22, y = f.bodyTop + pad;
        if (!shown.length) pText(c, 0, y + rowH / 2, t('statsEmpty'), { fontSize: '16px', fill: UI.dim }).setOrigin(0.5);
        shown.forEach(k => {
            let e = stats[k], adsN = AD_PLACEMENTS.reduce((n, pl) => n + (e.ads[pl] || 0), 0);
            let detail = AD_PLACEMENTS.filter(pl => e.ads[pl]).map(pl => t('pl' + pl.charAt(0).toUpperCase() + pl.slice(1)) + ' ' + e.ads[pl]).join('・') || '—';
            pText(c, lx, y + 11, t('statsLine', k.slice(5), e.opens, adsN), { fontSize: '15px' }).setOrigin(0, 0.5);
            pText(c, lx + 8, y + 30, detail, { fontSize: '12px', fill: UI.dim, wordWrap: { width: dw - 60 } }).setOrigin(0, 0.5);
            y += rowH;
        });
        let totOpen = 0, totAds = 0;
        keys.forEach(k => { totOpen += stats[k].opens; AD_PLACEMENTS.forEach(pl => { totAds += stats[k].ads[pl] || 0; }); });
        pText(c, lx, y + 14, t('statsTotal', totOpen, totAds), { fontSize: '14px', fill: UI.goldTxt }).setOrigin(0, 0.5);
        pText(c, 0, y + 38, t('statsNote'), { fontSize: '12px', fill: UI.dim, align: 'center', wordWrap: { width: dw - 30 } }).setOrigin(0.5);
        pBtn(c, 0, f.bodyBottom - 30, 120, 36, t('statsBack'), { fill: UI.wood, onClick: () => { c.view = null; c.needsRender = true; } });
    }

    function saveSettings() { localStorage.setItem('yokai_settings', JSON.stringify(userSettings)); }

    function applySettings() {
        if (userSettings.music) {
            if (soundWaterfall && !soundWaterfall.isPlaying) soundWaterfall.play();
            if (soundDay && !soundDay.isPlaying) soundDay.play();
            if (soundNight && !soundNight.isPlaying) soundNight.play();
            syncRealTime();
        } else {
            if (soundWaterfall) soundWaterfall.stop();
            if (soundDay) soundDay.stop();
            if (soundNight) soundNight.stop();
        }

        pools.forEach(p => {
            if (p.state === 'active') {
                if (userSettings.vfx) {
                    if (!p.emitter) {
                        p.emitter = selfRef.add.particles(p.screenX, p.screenY+14, 'steamTexture', { speed:{min:5,max:20}, angle:{min:250,max:290}, scale:{start:0.5,end:1.5}, alpha:{start:0.6,end:0}, lifespan:2500, frequency:400, blendMode:'ADD' }).setDepth(p.depthLevel+0.05);
                    } else { p.emitter.start(); p.emitter.visible = true; }
                } else { if (p.emitter) { p.emitter.stop(); p.emitter.visible = false; } }
            }
        });

        // [模組化] 同步天氣特效設定
        if (typeof WeatherSystem !== 'undefined') WeatherSystem.applySettings();
    }

    function rarityColor(r) { return r === 'SSR' ? UI.gold : (r === 'SR' ? 0xa29bfe : 0x74b9ff); }
    function rarityTxtColor(r) { return r === 'SSR' ? UI.goldTxt : (r === 'SR' ? '#a29bfe' : '#74b9ff'); }
    // 卡片共用：頭像放左側，文字區在右側
    function drawYokaiCard(c, yokai, x, y, cw, ch, o) {
        pRect(c, x, y + 2, cw, ch, UI.navyDk, 0.7);
        pRect(c, x, y, cw, ch, UI.navyLt).setStrokeStyle(2, o.stroke);
        let ax = x - cw / 2 + 14 + 28;
        let avatar = o.locked ? null : yokaiIconImage(selfRef, ax, y, yokai, 56);
        if (avatar) pAdd(c, avatar);
        else pText(c, ax, y, o.locked ? '❓' : yokai.emoji, { fontSize: '44px' }).setOrigin(0.5);
        let tx = x - cw / 2 + 14 + 56 + 10, tw = cw - (tx - (x - cw / 2)) - 10;
        pText(c, tx, y - ch / 2 + 8, o.name, { fontSize: '16px', fill: o.nameColor, wordWrap: { width: tw - 54, useAdvancedWrap: true }, maxLines: 1 });
        pText(c, x + cw / 2 - 10, y - ch / 2 + 8, o.tag, { fontSize: '14px', fill: o.tagColor }).setOrigin(1, 0);
        pText(c, tx, y - ch / 2 + 32, o.desc, { fontSize: '14px', fill: o.descColor || UI.dim, fontStyle: 'normal', wordWrap: { width: tw, useAdvancedWrap: true }, maxLines: 3 });
    }

    function openPokedex() {
        if (dexPanel) { closeAllPanels(); return; }
        closeAllPanels();
        dexPanel = mountPanel(newPanel(), c => renderPaged(c, {
            title: t('btnDex'), head: UI.verm, items: yokaiDatabase, cardH: 96, empty: '',
            drawCard: (c2, yokai, x, y, cw, ch) => drawYokaiCard(c2, yokai, x, y, cw, ch, {
                locked: !yokai.unlocked,
                stroke: yokai.unlocked ? rarityColor(yokai.rarity) : 0x4a5278,
                name: yokai.unlocked ? yokai.name[currentLang] : '???', nameColor: '#55efc4',
                tag: `❤️ ${Math.min(3, yokai.affection)}/3`, tagColor: '#ff9fb2',
                desc: yokai.unlocked ? ((yokai.favKnown ? t('dexFav', SNACKS[yokaiFavorite(yokai)].emoji + SNACKS[yokaiFavorite(yokai)].name[currentLang]) + '\n' : '') + (yokai.affection >= 3 ? yokai.lore[currentLang] : '(❤️ 3)')) : '...'
            })
        }));
        questBumpT('peekdex', 1);
    }

    function openRoster() {
        if (rosterPanel) { closeAllPanels(); return; }
        closeAllPanels();
        rosterPanel = mountPanel(newPanel(), c => renderPaged(c, {
            title: t('btnRoster'), head: UI.teal, items: ownedYokais, cardH: 96, empty: t('rosterEmpty'),
            drawCard: (c2, yokai, x, y, cw, ch) => drawYokaiCard(c2, yokai, x, y, cw, ch, {
                stroke: rarityColor(yokai.rarity),
                name: yokai.name[currentLang], nameColor: yokai.state === 'expedition' ? '#ff7675' : '#55efc4',
                tag: yokai.rarity, tagColor: rarityTxtColor(yokai.rarity),
                desc: `✨ ${yokai.trait[currentLang]}`, descColor: '#ffeaa7'
            })
        }));
        questBumpT('peekroster', 1);
    }


    // ── v1.0.94 每日三委託＋每週里程碑 / 妖怪喜好點心台 ─────────────────────────
    // 狀態純邏輯在 js/quests.js（questEnsure / questBump / questClaim / questReroll / questChestOpen）；這裡只負責接線、入帳與面板。
    // 入帳一律「先更新狀態（claimed / chestOpened / rerolled）再發獎，成功後立刻存檔」→ 連點、重試、重整都不會重複領。
    function nowMs() { return opNowMs !== null ? opNowMs : Date.now(); }
    // 交易：fn 內所有 saveGameData(true) 延到結束存「一次」（fn 丟例外則不存）；整個操作共用同一個時間戳（跨午夜也不會前後不一致）。可巢狀
    function holdOp(fn) {
        if (saveHold === 0) opNowMs = Date.now();
        saveHold++;
        let res;
        try { res = fn(); } finally { saveHold--; if (saveHold === 0) opNowMs = null; }
        if (saveHold === 0 && saveDirty) { saveDirty = false; saveGameData(true); }
        return res;
    }
    function questCtxNow(adSt) { // adSt：假設「這次廣告成功扣次後」的廣告狀態（選換條／召喚候選時用）；省略＝目前狀態
        let act = pools.filter(p => p.state === 'active'), maxL = act.reduce((m, p) => Math.max(m, p.level), 1), b = questBuildInfo();
        return { level: playerLevel, pools: yokaiDatabase.length ? act.length : 0, maxPoolLevel: maxL, yieldPerGuest: Math.floor(getYield(maxL) * GUEST_YIELD_MULT), canBuild: b.canBuild, canDecor: b.canDecor, canGacha: questCanGacha(adSt) };
    }
    // 委託可達成性：只用來「決定抽哪些類型」，當日清單存檔後不再因此改變。
    // 建造／升級／裝飾直接用實際放置規則（poolSpaceOk / placementValid）＋費用；依「地圖與資源簽章」快取，掃描有上限（上限用完＝保守當作做不到 → 由備援委託補位）
    let qbiCache = null;
    function questBuildInfo() {
        if (!mapData) return { canBuild: false, canDecor: false };
        let afford = 0; for (let l = 1; l <= POOL_MAX_LEVEL; l++) if (score >= getCost(l)) afford = l;
        let items = itemDatabase.filter(it => it.currency === 'FREE' || (it.currency === 'ACORN' && score >= it.price) || (it.currency === 'GEM' && premiumCoin >= it.price));
        let key = [gridSize, playerLevel, afford, items.map(it => it.id).join('+'), landBought, pools.map(p => p.gridX + ',' + p.gridY + ',' + p.level + p.state).join(';'), decors.map(d => d.gx + ',' + d.gy + d.itemId).join(';')].join('|');
        if (qbiCache && qbiCache.key === key) return qbiCache.val;
        let canBuild = false;
        if (pools.some(p => p.state !== 'active' && p.state !== 'waiting_demolish')) canBuild = true; // 施工中 / 待啟用 / 待升級：已付費，只差時間或點一下
        if (!canBuild) canBuild = pools.some(p => p.state === 'active' && p.level < POOL_MAX_LEVEL && playerLevel >= unlockLevels[p.level + 1] && score >= getCost(p.level + 1) && poolSpaceOk(p.gridX, p.gridY, p.level + 1, p));
        let cheap = 20000, exp = 150, canDecor = false;
        if (!canBuild && playerLevel >= unlockLevels[1] && score >= getCost(1)) { // 新蓋：找得到一格「poolSpaceOk 通過」的空地
            for (let y = 0; y < gridSize && !canBuild && cheap > 0 && exp > 0; y++) { let row = mapData[y]; if (!row) continue; for (let x = 0; x < gridSize; x++) { let tl = row[x]; if (!tl || !tl.unlocked || tl.status !== 0) continue; if (--cheap < 0) break; if (!poolSpaceOkIn(x, y, 1, null, pools, decors)) continue; if (--exp < 0) break; if (poolSpaceOk(x, y, 1, null)) { canBuild = true; break; } } }
        }
        cheap = 20000; exp = 150;
        if (items.length) for (let y = 0; y < gridSize && !canDecor && cheap > 0 && exp > 0; y++) { let row = mapData[y]; if (!row) continue; for (let x = 0; x < gridSize && !canDecor; x++) { let tl = row[x]; if (!tl || !tl.unlocked || tl.status !== 0) continue; if (--cheap < 0) break; for (let k = 0; k < items.length; k++) { if (!placementValidIn(x, y, 'decor', null, items[k], pools, decors)) continue; if (--exp < 0) break; if (placementValid(x, y, 'decor', null, items[k])) { canDecor = true; break; } } if (exp < 0) break; } }
        let val = { canBuild: canBuild, canDecor: canDecor }; qbiCache = { key: key, val: val };
        return val;
    }
    function questCanGacha(adSt) { // 召喚池可用，且（今日免費還沒用 / 廣告額度還有 / 靈石夠單抽）
        return gachaReady() && (lastFreeDrawDate !== new Date(nowMs()).toDateString() || adCapCan(adSt || adState, 'freedraw', nowMs()).ok || premiumCoin >= 10);
    }
    function questsSync() { // 對齊到今天（台北日期）；跨日換新委託、跨週清章數、補滿短清單。有變動就存檔（holdOp 內會併入單次存檔）。同日清單完整時完全不算生成條件（ctx 傳函式、用到才算）
        if (!isGameLoaded) return null;
        let r = questEnsure(quests, nowMs(), () => questCtxNow(), (Math.random() * 4294967296) >>> 0);
        quests = r.state;
        if (r.newDay || r.newWeek || r.filled) saveGameData(true);
        return r;
    }
    function snackStockToday() { return (snackStock && snackStock.day === taipeiDateKey(nowMs())) ? snackStock.snack : -1; }
    function refreshQuestDot() {
        let tut = tutorialStep >= 5;
        hShow('hbtn-quests', tut); hShow('hbtn-snack', tut);
        let b = hEl('hbtn-quests'), dot = b && b.querySelector('.hbadge-dot');
        if (dot) dot.style.display = (tut && quests && questHasClaimable(quests)) ? '' : 'none';
    }
    function questsTick() { // 每 2 秒：跨日/跨週就換新；更新紅點與面板
        if (!isGameLoaded) return;
        if (!quests || quests.day !== taipeiDateKey(Date.now()) || quests.week !== questWeekKey(Date.now())) questsSync();
        refreshQuestDot();
        if (questPanel && questPanel.active && questPanel.day !== (quests && quests.day)) questPanel.needsRender = true;
        if (snackPanel && snackPanel.active && snackPanel.day !== taipeiDateKey(Date.now())) snackPanel.needsRender = true; // 點心台開著跨日：重新渲染，不顯示昨天的勾選
    }
    function questBumpT(type, n) {
        if (!isGameLoaded) return;
        holdOp(() => {
            questsSync();
            let r = questBump(quests, type, n); quests = r.state;
            if (r.completed.length) showFloatingText(selfRef.scale.width / 2, 130, t('qbToastDone'), '#ffeaa7', '18px', true);
            refreshQuestDot();
            if (questPanel && questPanel.active) questPanel.needsRender = true;
        });
    }
    const QB_KEY = { serve: 'qbServe', acorn: 'qbAcorn', build: 'qbBuild', snack: 'qbSnack', gacha: 'qbGacha', decor: 'qbDecor', peekdex: 'qbPeekdex', peekroster: 'qbPeekroster', peeksnack: 'qbPeeksnack' };
    const QB_ICON = { serve: '🧖', acorn: '🌰', build: '🔨', snack: '🍡', gacha: '✨', decor: '🏮', peekdex: '📖', peekroster: '🎒', peeksnack: '🍡' };
    function qbRewardTxt(r) { return [r.a ? r.a + '🌰' : '', r.g ? r.g + '💎' : ''].filter(Boolean).join(' '); }
    function grantReward(r) { score += r.a; premiumCoin += r.g; updateUI(); }
    function doQuestClaim(i) {
        return holdOp(() => {
            questsSync();
            let r = questClaim(quests, i);
            if (!r.ok) { if (questPanel && questPanel.active) questPanel.needsRender = true; return false; }
            quests = r.state; grantReward(r.reward);
            showFloatingText(selfRef.scale.width / 2, 100, '+' + qbRewardTxt(r.reward), '#ffeaa7', '22px', true);
            saveGameData(true); refreshQuestDot();
            if (questPanel && questPanel.active) questPanel.needsRender = true;
            return true;
        });
    }
    function applyChest(doubled) { // watchAd 的 apply：回傳 false 代表沒發獎（本週已開 / 章數不足）
        questsSync();
        let r = questChestOpen(quests, doubled, { level: playerLevel });
        if (!r.ok) return false;
        quests = r.state; grantReward(r.reward);
        showFloatingText(selfRef.scale.width / 2, 100, t('qbToastChest') + ' +' + qbRewardTxt(r.reward), '#ffeaa7', '22px', true);
        refreshQuestDot(); return true;
    }
    function openQuestPanel() {
        if (questPanel) { closeAllPanels(); return; }
        closeAllPanels(); holdOp(() => questsSync());
        questPanel = mountPanel(newPanel(), renderQuests);
    }
    function questRerollApply(i, day0, type0, adAfter) { // watchAd 的 apply（換一條）：adAfter＝這次廣告成功扣次後的廣告狀態；回 false＝沒換（不扣次數）
        questsSync();
        if (!quests || quests.day !== day0 || !quests.list[i] || quests.list[i].type !== type0) { adToast(t('qbRerollStale')); return false; }
        let r = questReroll(quests, i, questCtxNow(adAfter)); if (!r.ok) return false; // 候選用「扣次後」的廣告狀態挑（最後一次廣告不會換到做不到的召喚）
        quests = r.state; showFloatingText(selfRef.scale.width / 2, 100, t('qbToastRerolled'), '#55efc4', '18px', true); refreshQuestDot(); return true;
    }
    function renderQuests(c) {
        questsSync();
        let W = selfRef.scale.width, headH = 48, pad = 12, rowH = 68, gap = 6, dw = Math.min(440, Math.floor(W * 0.94)), s = quests || questBlank(0), rows = s.list.length; // 列數依實際清單長度（正常一律 3）
        let dh = 3 + headH + pad + rows * (rowH + gap) + 30 + 8 + 44 + 8 + 34 + pad + 3;
        c.panelW = dw; c.panelH = dh; c.day = s.day;
        let f = panelFrame(c, dw, dh, t('qbTitle'), { head: UI.teal, headH: headH });
        let left = -dw / 2 + 3 + pad, rowW = dw - 6 - pad * 2, y0 = f.bodyTop + pad, nowT = Date.now(), canAd = adCapCan(adState, 'questreroll', nowT);
        // 整個面板共用一次 ctx（地圖掃描只做一次）：換條資格用「這次廣告成功扣次後」的狀態，和實際重抽一致
        let ctxRe = questCtxNow(canAd.ok ? adCapRecord(adState, 'questreroll', nowT).state : adState);
        for (let i = 0; i < rows; i++) {
            let q = s.list[i], y = y0 + i * (rowH + gap) + rowH / 2;
            pRect(c, 0, y, rowW, rowH, UI.navyLt).setStrokeStyle(2, q && q.claimed ? 0x3a4378 : 0x5b6aa8);
            if (!q) continue;
            let prog = questProgress(s, i), done = prog >= q.target, bx = left + rowW - 42, tx = left + 46, tw = rowW - 46 - 96;
            pText(c, left + 24, y, QB_ICON[q.type], { fontSize: '26px' }).setOrigin(0.5);
            pText(c, tx, y - 17, t(QB_KEY[q.type], q.target), { fontSize: '15px', fill: q.claimed ? UI.dim : UI.cream, wordWrap: { width: tw, useAdvancedWrap: true }, maxLines: 2 }).setOrigin(0, 0.5);
            pRect(c, tx + tw / 2, y + 8, tw, 7, 0x0f1530).setStrokeStyle(1, 0x3a4378);
            if (prog > 0) pRect(c, tx + (tw * prog / q.target) / 2, y + 8, tw * prog / q.target, 7, done ? 0x55efc4 : 0xf6c453);
            pText(c, tx, y + 24, (q.target >= 1000 ? Math.min(prog, q.target) : prog) + '/' + q.target + '　' + qbRewardTxt(q.reward), { fontSize: '12px', fill: UI.goldTxt }).setOrigin(0, 0.5);
            pBtn(c, bx, y - 14, 80, 32, q.claimed ? t('qbClaimed') : (done ? t('qbClaim') : t('qbDoing')), { fill: done && !q.claimed ? UI.green : UI.wood, enabled: done && !q.claimed, fontSize: '14px', onClick: () => doQuestClaim(i) });
            let canRe = !s.rerolled && !q.claimed && !done && questRerollCan(s, i, ctxRe);
            pBtn(c, bx, y + 20, 80, 22, s.rerolled ? t('qbRerollUsed') : t('qbReroll'), { fill: UI.wood, textColor: UI.goldTxt, enabled: canRe && canAd.ok, fontSize: '11px', onClick: () => {
                let day0 = s.day, type0 = q.type; // 看廣告前記下「哪一天、第幾格、哪種委託」；回呼時任一不同（跨午夜 / 已被換掉）就取消、不扣額度
                watchAd('questreroll', adAfter => questRerollApply(i, day0, type0, adAfter)).then(() => { if (questPanel === c && c.active) c.needsRender = true; });
            } });
        }
        let y = y0 + rows * (rowH + gap) + 15, shown = Math.min(s.stamps, QUEST_WEEK_STAMPS);
        pText(c, 0, y, t('qbWeek', shown, QUEST_WEEK_STAMPS) + '　' + '★'.repeat(shown) + '☆'.repeat(QUEST_WEEK_STAMPS - shown), { fontSize: '15px', fill: UI.goldTxt }).setOrigin(0.5);
        y += 15 + 8 + 22;
        let ready = questChestReady(s), cw = (rowW - 8) / 2, label = s.chestOpened ? t('qbChestDone') : (ready ? t('qbChest') : t('qbChestWait', QUEST_WEEK_STAMPS));
        if (s.chestOpened || !ready) pBtn(c, 0, y, rowW, 40, label, { fill: UI.wood, enabled: false, fontSize: '14px' });
        else {
            let adOk = adCapCan(adState, 'chestx2', Date.now()).ok, cr = questChestReward(ctxRe);
            pBtn(c, left + cw / 2, y, cw, 40, t('qbChest') + '\n' + qbRewardTxt(cr), { fill: UI.green, fontSize: '13px', onClick: () => { holdOp(() => { questsSync(); if (applyChest(false)) saveGameData(true); }); if (questPanel === c && c.active) c.needsRender = true; } });
            pBtn(c, left + cw * 1.5 + 8, y, cw, 40, t('qbChestAd') + '\n' + qbRewardTxt({ a: cr.a * 2, g: cr.g * 2 }), { fill: UI.wood, textColor: UI.goldTxt, enabled: adOk, fontSize: '13px', onClick: () => {
                watchAd('chestx2', () => applyChest(true)).then(() => { if (questPanel === c && c.active) c.needsRender = true; });
            } });
        }
        y += 20 + 8 + 15;
        pText(c, 0, y, t('qbReset') + '\n' + t('qbRerollHint'), { fontSize: '10px', fill: UI.dim, align: 'center', fontStyle: 'normal', wordWrap: { width: rowW } }).setOrigin(0.5);
    }
    function openSnackPanel() {
        if (snackPanel) { closeAllPanels(); return; }
        closeAllPanels();
        snackPanel = mountPanel(newPanel(), renderSnack);
        questBumpT('peeksnack', 1);
    }
    function snackSet(i) { // 明確「設定為 i」：重複執行結果相同
        snackStock = { day: taipeiDateKey(nowMs()), snack: i };
    }
    function snackCancel(i) { // 明確「取消 i」：只有今天備的正是 i 才清；已取消 / 已換成別的 → 不動（重複執行不會反向）
        if (snackStockToday() === i) snackStock = { day: '', snack: -1 };
    }
    function snackPress(c, ver, sel, i) { // 按鈕回呼：渲染時 sel＝已備這種 → 明確「取消」；否則明確「設定為 i」。同一渲染版本只接受一次提交
        if (c.snackUsed === ver) return; c.snackUsed = ver;
        holdOp(() => { if (sel) snackCancel(i); else snackSet(i); saveGameData(true); });
        if (snackPanel === c && c.active) c.needsRender = true;
    }
    function renderSnack(c) {
        let W = selfRef.scale.width, headH = 48, pad = 12, rowH = 54, gap = 6, dw = Math.min(420, Math.floor(W * 0.94)), cur = snackStockToday();
        let dh = 3 + headH + pad + 24 + 6 + SNACKS.length * (rowH + gap) + 36 + pad + 3;
        c.panelW = dw; c.panelH = dh; c.day = taipeiDateKey(Date.now());
        c.snackVer = (c.snackVer || 0) + 1; let ver = c.snackVer; // 渲染版本：同一版本的按鈕只接受一次提交（同一回呼重送、連點都無效）
        let f = panelFrame(c, dw, dh, t('snTitle'), { head: UI.wood, headH: headH });
        let left = -dw / 2 + 3 + pad, rowW = dw - 6 - pad * 2, y = f.bodyTop + pad + 12;
        pText(c, 0, y, cur >= 0 ? t('snSet', SNACKS[cur].emoji + SNACKS[cur].name[currentLang]) : t('snToday'), { fontSize: '16px', fill: UI.goldTxt }).setOrigin(0.5);
        y += 12 + 6;
        SNACKS.forEach((sn, i) => {
            let yy = y + i * (rowH + gap) + rowH / 2, sel = cur === i, favW = rowW - 58 - 96;
            let favL = yokaiDatabase.filter(yk => yk.favKnown && yokaiFavorite(yk) === i).map(yk => yk.emoji);
            pRect(c, 0, yy, rowW, rowH, UI.navyLt).setStrokeStyle(sel ? 3 : 2, sel ? 0x55efc4 : 0x3a4378);
            pText(c, left + 28, yy, sn.emoji, { fontSize: '30px' }).setOrigin(0.5);
            pText(c, left + 58, yy - 11, sn.name[currentLang], { fontSize: '16px' }).setOrigin(0, 0.5);
            // 已知最愛預覽：依「實際量到的文字寬度」決定顯示幾隻（超出一行就減少），其餘顯示 +N；不靠寫死的隻數
            let favTxt = n => t('snFavs', favL.length ? favL.slice(0, n).join('') + (favL.length > n ? (n ? ' ' : '') + '+' + (favL.length - n) : '') : t('snUnknown'));
            let ft = pText(c, left + 58, yy + 12, favTxt(0), { fontSize: '12px', fill: UI.dim, fontStyle: 'normal', wordWrap: { width: favW, useAdvancedWrap: true }, maxLines: 2 }).setOrigin(0, 0.5);
            if (favL.length) { let baseH = ft.height, n = Math.min(favL.length, 12); for (; n > 0; n--) { ft.setText(favTxt(n)); if (ft.height <= baseH + 1) break; } ft.setText(favTxt(n)); }
            pBtn(c, left + rowW - 46, yy, 80, 34, sel ? '✓' : t('snPick'), { fill: sel ? UI.green : UI.wood, fontSize: '13px', onClick: () => snackPress(c, ver, sel, i) });
        });
        pText(c, 0, y + SNACKS.length * (rowH + gap) + 16, t('snHint'), { fontSize: '11px', fill: UI.dim, align: 'center', fontStyle: 'normal', wordWrap: { width: rowW } }).setOrigin(0.5);
    }
    setInterval(questsTick, 2000); // 不用 Phaser 計時器：低幀率/背景分頁時 scene 時間會變慢，紅點與跨日換新仍要準時
    document.addEventListener('visibilitychange', () => { if (!document.hidden) questsTick(); });

    // ── v1.0.71 獎勵廣告：所有廣告點共用 ────────────────────────────────
    function adToast(str, color) { showFloatingText(selfRef.scale.width / 2, 80, str, color || '#ff7675', '18px', true); }
    function adHint(placement) { // 次數用完時說明原因（還能看則回傳空字串）
        let c = adCapCan(adState, placement, Date.now());
        return c.reason === 'clock' ? t('adHintClock') : c.reason === 'total' ? t('adHintTotal', AD_LIMITS.total) : c.reason === 'placement' ? t('adHintPlacement') : '';
    }
    // 播放獎勵廣告 → 看完才記一次並呼叫 apply()；apply 回傳 false 代表沒有實際發獎（不扣次數）。回傳 Promise<boolean>
    function watchAd(placement, apply) {
        if (!isGameLoaded || Ads.isBusy()) return Promise.resolve(false);
        if (!adCapCan(adState, placement, Date.now()).ok) { adToast(adHint(placement) || t('adUsedUp')); return Promise.resolve(false); }
        return Ads.showRewarded(placement).then(ok => {
            if (!ok) { adToast(t('adFailed')); return false; }
            // 看完後的「記次＋發獎＋存檔」是一個交易：同一個時間戳、中途不寫存檔、最後只存一次（跨午夜 / 中斷都不會留下半套狀態讓人重抽）
            return holdOp(() => {
                let r = adCapRecord(adState, placement, nowMs()); // 看完當下再驗一次（例如剛好跨日或同時有別處用掉）
                if (!r.ok) { adToast(adHint(placement) || t('adUsedUp')); return false; }
                if (apply(r.state) === false) return false; // apply 收到「扣次後」的廣告狀態：資格判斷要用它
                adState = r.state; AdStats.bump('ad', placement); saveGameData(true);
                return true;
            });
        }).catch(() => false);
    }
    function refreshOfflineAd() {
        let b = document.getElementById('offline-ad-btn'), h = document.getElementById('offline-ad-hint'); if (!b) return;
        let c = adCapCan(adState, 'offline2x', Date.now());
        if (curOffline && curOffline.doubled) { b.disabled = true; b.textContent = t('adOfflineUsed'); if (h) h.textContent = ''; }
        else if (c.ok) { b.disabled = false; b.textContent = t('adOffline', c.left); if (h) h.textContent = ''; }
        else { b.disabled = true; b.textContent = t('adUsedUp'); if (h) h.textContent = adHint('offline2x'); }
    }
    function refreshGachaAd() {
        let b = document.getElementById('gacha-btn-ad'), h = document.getElementById('gacha-ad-hint'); if (!b) return;
        let c = adCapCan(adState, 'freedraw', Date.now());
        b.disabled = !c.ok; b.textContent = c.ok ? t('adGacha', c.left) : t('adUsedUp');
        if (h) h.textContent = c.ok ? '' : adHint('freedraw');
    }

    // 施工加速面板：💎立即完成（原本的規則）或 📺看廣告縮短 30 分鐘（每天 5 次）
    function openSpeedPanel(pool) {
        closeAllPanels();
        speedPanel = mountPanel(newPanel(), c => renderSpeed(c, pool));
        speedPanel.pool = pool;
    }
    function renderSpeed(c, pool) {
        let W = selfRef.scale.width, headH = 48, pad = 14, bh = 44;
        let dw = Math.min(420, Math.floor(W * 0.94));
        let can = adCapCan(adState, 'speedup', Date.now()), hint = can.ok ? '' : adHint('speedup');
        let dh = 3 + headH + pad + 26 + 10 + bh + 10 + bh + 8 + (hint ? 34 : 0) + 10 + 40 + pad + 3;
        c.panelW = dw; c.panelH = dh;
        let f = panelFrame(c, dw, dh, t('adSpeedTitle'), { head: UI.wood, headH: headH });
        let left = Math.max(0, Math.ceil(pool.timeLeft || 0)), mm = Math.floor(left / 60), ss = left % 60;
        let y = f.bodyTop + pad + 13;
        pText(c, 0, y, t('adSpeedLeft', (mm >= 60 ? Math.floor(mm / 60) + ':' + ('0' + (mm % 60)).slice(-2) : mm) + ':' + ('0' + ss).slice(-2)), { fontSize: '18px', fill: UI.goldTxt }).setOrigin(0.5);
        y += 13 + 10 + bh / 2;
        let cost = Math.ceil((pool.timeLeft || 0) / 10), bw = dw - 40;
        pBtn(c, 0, y, bw, bh, t('adSpeedGem', cost), { fill: UI.green, onClick: () => {
            if (pool.state !== 'building') { closeAllPanels(); return; }
            if (premiumCoin < cost) { adToast(t('adSpeedNoGem')); return; }
            premiumCoin -= cost; pool.buildEndTime = Date.now();
            showFloatingText(selfRef.scale.width / 2, 80, t('toastSpeedUp', cost), '#81ecec', '18px', true);
            closeAllPanels(); updateUI();
        } });
        y += bh / 2 + 10 + bh / 2;
        pBtn(c, 0, y, bw, bh, can.ok ? t('adSpeedAd', can.left) : t('adUsedUp'), { fill: UI.wood, textColor: UI.goldTxt, enabled: can.ok, fontSize: '15px', onClick: () => {
            watchAd('speedup', () => {
                if (pool.state !== 'building' || pools.indexOf(pool) < 0) { adToast(t('adSpeedGone')); return false; }
                let now = Date.now();
                pool.buildEndTime = Math.max(now, pool.buildEndTime - 30 * 60 * 1000); // 不會短於 0；歸零後由 update() 走原本的完成流程
                pool.timeLeft = Math.max(0, (pool.buildEndTime - now) / 1000);
                adToast(t('adSpeedDone'), '#55efc4'); updateUI();
                return true;
            }).then(() => { if (speedPanel === c && c.active) c.needsRender = true; });
        } });
        y += bh / 2 + 8;
        if (hint) { pText(c, 0, y + 17, hint, { fontSize: '12px', fill: UI.dim, align: 'center', wordWrap: { width: dw - 40 } }).setOrigin(0.5); y += 34; }
        pBtn(c, 0, y + 10 + 20, 120, 36, t('adSpeedClose'), { fill: UI.vermDk, onClick: () => closeAllPanels() });
    }

    function openShop() {
        if (shopPanel) { closeAllPanels(); return; }
        closeAllPanels();
        shopPanel = mountPanel(newPanel(), renderShop);
    }
    function renderShop(c) {
        c.tab = c.tab || 0;
        let W = selfRef.scale.width, headH = 48, rowH = c.tab === 0 ? 62 : 68, pad = 10, tabH = 38;
        let dw = Math.min(560, Math.floor(W * 0.94));
        const IAP = [['iapGemPack', 'iapGemPackD', '💎'], ['iapStarter', 'iapStarterD', '🎁'], ['iapMonth', 'iapMonthD', '🗓️'], ['iapNoAds', 'iapNoAdsD', '🚫']];
        let nRows = c.tab === 0 ? itemDatabase.length : 1 + IAP.length;
        let dh = 3 + headH + pad + tabH + pad + rowH * nRows + pad + 3;
        c.panelW = dw; c.panelH = dh;
        let f = panelFrame(c, dw, dh, t('shopTitle'), { head: UI.wood, headH: headH });
        let tabY = f.bodyTop + pad + tabH / 2, tw2 = (dw - 6 - pad * 2 - 8) / 2;
        [['shopTabDecor', 0], ['shopTabGem', 1]].forEach(([k, i]) => {
            pBtn(c, -dw / 2 + 3 + pad + tw2 / 2 + i * (tw2 + 8), tabY, tw2, tabH, t(k), { fill: c.tab === i ? UI.green : UI.wood, fontSize: '15px', onClick: () => { if (c.tab !== i) { c.tab = i; c.needsRender = true; } } });
        });
        let top = f.bodyTop + pad + tabH + pad, left = -dw / 2 + 3 + pad, rowW = dw - 6 - pad * 2;
        if (c.tab === 1) {
            // 看廣告得 5💎
            let y = top + rowH / 2, can = adCapCan(adState, 'shopgem', Date.now());
            pRect(c, 0, y, rowW, rowH - 6, UI.navyLt).setStrokeStyle(2, 0x3a4378);
            let ix = left + 28, nx = ix + 36, bw = 88, tw = rowW - (nx - left) - bw - 20;
            pText(c, ix, y, '📺', { fontSize: '28px' }).setOrigin(0.5);
            pText(c, nx, y - 14, t('adShopRow'), { fontSize: '16px', wordWrap: { width: tw }, maxLines: 1 }).setOrigin(0, 0.5);
            pText(c, nx, y + 12, can.ok ? t('adShopLeft', Math.min(can.left, AD_LIMITS.shopgem)) : adHint('shopgem'), { fontSize: can.ok ? '15px' : '12px', fill: can.ok ? UI.goldTxt : UI.dim, wordWrap: { width: tw } }).setOrigin(0, 0.5);
            pBtn(c, left + rowW - 10 - bw / 2, y, bw, 38, can.ok ? t('adShopWatch') : t('adUsedUp').replace('📺 ', ''), { fill: UI.green, enabled: can.ok, fontSize: '14px', onClick: () => {
                watchAd('shopgem', () => { premiumCoin += 5; updateUI(); adToast(t('adShopDone'), '#81ecec'); return true; })
                    .then(() => { if (shopPanel === c && c.active) c.needsRender = true; });
            } });
            // 內購商品（佔位：尚未開放，不能購買）
            IAP.forEach(([nk, dk, em], i) => {
                let yy = top + rowH * (i + 1) + rowH / 2;
                pRect(c, 0, yy, rowW, rowH - 6, UI.navyLt).setStrokeStyle(2, 0x3a4378);
                pText(c, ix, yy, em, { fontSize: '28px' }).setOrigin(0.5);
                pText(c, nx, yy - 18, t(nk), { fontSize: '16px', wordWrap: { width: tw }, maxLines: 1 }).setOrigin(0, 0.5);
                pText(c, nx, yy, t(dk), { fontSize: '11px', fill: UI.dim, wordWrap: { width: tw }, maxLines: 1 }).setOrigin(0, 0.5);
                pText(c, nx, yy + 18, t('iapSoon'), { fontSize: '14px', fill: UI.goldTxt }).setOrigin(0, 0.5); // 價格位置
                pBtn(c, left + rowW - 10 - bw / 2, yy, bw, 38, t('buy'), { fill: UI.wood, enabled: false });
            });
            return;
        }
        itemDatabase.forEach((item, i) => {
            let y = top + rowH * i + rowH / 2;
            pRect(c, 0, y, dw - 6 - pad * 2, rowH - 6, UI.navyLt).setStrokeStyle(2, 0x3a4378);
            let k = decorPxKey(item.id, 1), ix = left + 28;
            if (hasPx(selfRef, k)) pAdd(c, fitImage(selfRef.add.image(ix, y, k).setOrigin(0.5), 40, 40));
            else pText(c, ix, y, item.emoji, { fontSize: '28px' }).setOrigin(0.5);
            let nx = ix + 36, bw = 88, tw = dw - 6 - pad * 2 - (nx - left) - bw - 20;
            pText(c, nx, y - 12, item.name[currentLang], { fontSize: '16px', wordWrap: { width: tw }, maxLines: 1 }).setOrigin(0, 0.5);
            pText(c, nx, y + 12, item.price === 0 ? t('free') : `${item.price}${item.currency === 'ACORN' ? '🌰' : '💎'}`, { fontSize: '15px', fill: UI.goldTxt }).setOrigin(0, 0.5);
            pBtn(c, dw / 2 - 3 - pad - 10 - bw / 2, y, bw, 38, t('buy'), { fill: UI.green, onClick: () => {
                exitMoveMode(); activeShopItem = item;
                closeAllPanels();
                hShow('hud-cancel', true);
                updateUI();
            } });
        });
    }

    // 遠征面板：點遠方村莊時開啟；選隊員的卡片超過一排時自動換行
    function openExpedPanel(clickGx, clickGy, sx, sy) {
        let dist = Math.floor(Math.sqrt(Math.pow(clickGx-centerGrid, 2) + Math.pow(clickGy-centerGrid, 2)));
        let baseTime = dist * 8, baseAcorn = dist * 200, baseGem = Math.floor(dist / 3);
        let selectedTeam = [], available = ownedYokais.filter(y => y.state === 'idle');

        function calcExped() {
            let { tMult, aMult, gMult } = expedMults(selectedTeam); // v1.0.94：改讀 data.js 的 expedBonus 欄位（數值與舊版逐項相同）
            return { fTime: Math.max(1, Math.floor(baseTime * tMult)), fAcorn: Math.floor(baseAcorn * aMult), fGem: Math.floor(baseGem * gMult) };
        }

        function renderExped(c) {
            let W = selfRef.scale.width, headH = 48, card = 64, cgap = 10, pad = 14;
            let dw = Math.min(520, Math.floor(W * 0.94));
            let perRow = Math.max(1, Math.floor((dw - 6 - pad * 2 + cgap) / (card + cgap)));
            let nRows = Math.ceil(available.length / perRow);
            let cardsH = available.length ? nRows * card + (nRows - 1) * cgap : 28;
            let statsH = 76, subH = 24;
            let dh = 3 + headH + 10 + statsH + 6 + subH + 8 + cardsH + 14 + 42 + 12 + 3;
            c.panelW = dw; c.panelH = dh;
            let f = panelFrame(c, dw, dh, t('expedTitle'), { head: UI.verm, headH: headH, onClose: () => closeAllPanels() });
            let fin = calcExped();
            let y = f.bodyTop + 10;
            pText(c, 0, y + statsH / 2, t('expedStats', dist, fin.fTime, fin.fAcorn, fin.fGem), { fontSize: '16px', fill: '#fff', align: 'center', lineSpacing: 6 }).setOrigin(0.5);
            y += statsH + 6;
            pText(c, 0, y + subH / 2, `${t('expedPick')}  ${selectedTeam.length}/3`, { fontSize: '15px', fill: UI.goldTxt, align: 'center', wordWrap: { width: dw - 20 } }).setOrigin(0.5);
            y += subH + 8;
            if (available.length === 0) {
                pText(c, 0, y + 14, t('expedNone'), { fontSize: '16px', fill: '#ff7675', align: 'center', wordWrap: { width: dw - 20 } }).setOrigin(0.5);
            } else {
                available.forEach((yk, idx) => {
                    let col = idx % perRow, row = Math.floor(idx / perRow);
                    let inRow = Math.min(perRow, available.length - row * perRow);
                    let cx = (col - (inRow - 1) / 2) * (card + cgap), cy = y + card / 2 + row * (card + cgap);
                    let sel = selectedTeam.some(s => s.id === yk.id);
                    let rect = pRect(c, cx, cy, card, card, sel ? UI.green : UI.navyLt).setStrokeStyle(sel ? 4 : 2, sel ? 0x55efc4 : rarityColor(yk.rarity));
                    let icon = yokaiIconImage(selfRef, cx, cy, yk, 48);
                    if (icon) pAdd(c, icon); else pText(c, cx, cy, yk.emoji, { fontSize: '32px' }).setOrigin(0.5);
                    rect.setInteractive({ useHandCursor: true });
                    rect.on('pointerdown', () => {
                        uiClickGuard = performance.now() + 250;
                        let fIdx = selectedTeam.findIndex(s => s.id === yk.id);
                        if (fIdx > -1) selectedTeam.splice(fIdx, 1);
                        else if (selectedTeam.length < 3) selectedTeam.push(yk);
                        c.needsRender = true;
                    });
                });
            }
            let by = f.bodyBottom - 12 - 21, bw = Math.min(170, (dw - 40) / 2);
            pBtn(c, -bw / 2 - 8, by, bw, 42, t('expedGo'), { fill: UI.green, onClick: () => {
                let finalData = calcExped();
                selectedTeam.forEach(y => { y.state = 'expedition'; });
                activeExpedition = { gx: clickGx, gy: clickGy, sx: sx, sy: sy, dist: dist, timeTotal: finalData.fTime, timeLeft: finalData.fTime, endTime: Date.now() + finalData.fTime * 1000, rewardAcorn: finalData.fAcorn, rewardGem: finalData.fGem, state: 'exploring', team: selectedTeam.map(y=>y.id), marker: selfRef.add.text(sx, sy-40, '🎒', {fontSize:'24px'}).setOrigin(0.5).setDepth(1600) };
                selfRef.tweens.add({ targets: activeExpedition.marker, y: sy-50, yoyo: true, repeat: -1, duration: 600 });
                hShow('hbtn-exped', true); showFloatingText(selfRef.scale.width/2, selfRef.scale.height/2, t('expedStart'), '#a29bfe', '24px', true);
                closeAllPanels(); updateUI();
            } });
            pBtn(c, bw / 2 + 8, by, bw, 42, t('expedCancel'), { fill: UI.vermDk, onClick: () => closeAllPanels() });
        }
        expedPanel = mountPanel(newPanel(), renderExped);
    }

    function setTimeBtn(cls) { let tb = hEl('hbtn-time'); if (tb) tb.className = 'hbtn rbtn noimg ' + cls; }
    function syncRealTime() {
        if (!btnTimeToggle) return;
        let isNightTime = false;
        let overlayAlpha = 0;
        if (timeMode === 'auto') {
            const now = new Date(); const hour = now.getHours(); const min = now.getMinutes().toString().padStart(2, '0');
            setTimeIcon(false); hText('hud-time', `🕐 ${hour}:${min}`);
            hText('hbtn-time', t('timeAuto')); setTimeBtn('hbtn-gray');
            if (hour >= 18 || hour < 6) { overlayAlpha = 0.7; isNightTime = true; }
            else if (hour === 17 || hour === 6) { overlayAlpha = 0.3; isNightTime = true; }
        } else if (timeMode === 'day') {
            setTimeIcon(true); hText('hud-time', '☀️ --:--');
            hText('hbtn-time', t('timeDay')); setTimeBtn('hbtn-orange');
        } else if (timeMode === 'night') {
            setTimeIcon(true); hText('hud-time', '🌙 --:--');
            hText('hbtn-time', t('timeNight')); setTimeBtn('hbtn-night');
            overlayAlpha = 0.7; isNightTime = true;
        }
        nightOverlay.fillAlpha = overlayAlpha;
        // Sync body + html + canvas background so everything outside canvas matches
        let bgColor = isNightTime
            ? (overlayAlpha >= 0.7 ? '#081f27' : '#0e3643')
            : '#1c687c';
        document.body.style.backgroundColor = bgColor;
        document.documentElement.style.backgroundColor = bgColor;
        let canvasEl = document.querySelector('canvas');
        if (canvasEl) canvasEl.style.backgroundColor = bgColor;
        decors.forEach(d => { if(d.light) d.light.setVisible(isNightTime); });
        decors.forEach(d => { if(d.isWall && d.level === 3 && d.light) d.light.setVisible(isNightTime); });

        if (userSettings.music && soundDay && soundNight) {
            if (isNightTime) {
                selfRef.tweens.add({ targets: soundDay, volume: 0, duration: 2000 });
                selfRef.tweens.add({ targets: soundNight, volume: 0.4, duration: 2000 });
            } else {
                selfRef.tweens.add({ targets: soundDay, volume: 0.4, duration: 2000 });
                selfRef.tweens.add({ targets: soundNight, volume: 0, duration: 2000 });
            }
        }
    }
    this.time.addEvent({ delay: 1000, loop: true, callback: syncRealTime });
    syncRealTime();

    function saveGameData(silent) {
        if (!isGameLoaded) return false;
        if (silent && saveHold > 0) { saveDirty = true; return true; } // holdOp 內：不寫中間存檔，結束時統一存一次
        if (!silent) hShow('hud-save', true);
        let saveData;
        try { saveData = {
            tutorialStep: tutorialStep, lastSaveTime: (maxSeenTime = Math.max(maxSeenTime, Date.now())), maxSeenTime: maxSeenTime,
            score: score, premiumCoin: premiumCoin, playerLevel: playerLevel, playerExp: playerExp, questStats: questStats, currentQuest: currentQuest, ownedYokais: ownedYokais, unlockedIslands: unlockedIslands, mapSeed: mapSeed, terrainVersion: 3, landBought: landBought, terrainOverrides: terrainOverrides, layoutVer: layoutVer,
            lastLoginDate, loginStreak, lastFreeDrawDate, gachaPity, adState, quests, snackStock,
            dex: dexToSave(yokaiDatabase), // 以陣列保存（索引＝資料庫順序，長度隨資料庫成長），另記 id 與已知最愛 fk；舊存檔（無 id/fk）讀入時依索引對應
            unlockedTiles: (() => { let coords = []; for (let y = 0; y < gridSize; y++) for (let x = 0; x < gridSize; x++) if (mapData[y][x].unlocked) coords.push([x, y]); return coords; })(),
            pools: pools.map(p => ({ x: p.gridX, y: p.gridY, lvl: p.level, state: p.state, timeLeft: p.timeLeft, total: p.totalBuildTime, occ: p.occupants, res: p.reserved, nextLevel: p.nextLevel, max: p.maxOccupants, crowded: p.crowded ? 1 : undefined })),
            decors: decors.map(d => ({ id: d.itemId, x: d.gx, y: d.gy, lvl: d.level, isWall: d.isWall, crowded: d.crowded ? 1 : undefined })),
            activeExpedition: activeExpedition ? { gx: activeExpedition.gx, gy: activeExpedition.gy, sx: activeExpedition.sx, sy: activeExpedition.sy, dist: activeExpedition.dist, timeTotal: activeExpedition.timeTotal, timeLeft: activeExpedition.timeLeft, expedEndTime: activeExpedition.endTime, rewardAcorn: activeExpedition.rewardAcorn, rewardGem: activeExpedition.rewardGem, state: activeExpedition.state, team: activeExpedition.team } : null
        }; localStorage.setItem(SAVE_KEY, JSON.stringify(saveData)); }
        catch (e) { console.error('存檔失敗', e); if (!silent) hShow('hud-save', false); return false; }
        if (!silent) selfRef.time.delayedCall(1000, () => hShow('hud-save', false));
        return true;
    }
    this.time.addEvent({ delay: 5000, loop: true, callback: () => saveGameData() });
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveGameData(true); });
    window.addEventListener('pagehide', () => saveGameData(true));


    // 任務文字用 key 存（desc 只留給舊存檔）；顯示時才翻譯，切語言即時生效
    function questDesc(q) { return q.key ? t(q.key, q.target) : (q.desc || ''); }
    function generateQuest() {
        const tutorialQuests = [
            { type: 'build', target: 1, key: 'qTut0', reward: 50, premium: 0 },
            { type: 'decor', target: 1, key: 'qTut1', reward: 50, premium: 0 },
            { type: 'serve', target: 1, key: 'qTut2', reward: 100, premium: 2 },
            { type: 'build', target: 2, key: 'qTut3', reward: 150, premium: 3 },
            { type: 'expand', target: 1, key: 'qTut4', reward: 200, premium: 5 }
        ];

        if (tutorialStep < tutorialQuests.length) {
            currentQuest = tutorialQuests[tutorialStep];
        } else {
            let types = ['serve', 'build', 'expand']; let type = Phaser.Utils.Array.GetRandom(types);
            let target, key, reward, premium;
            if (type === 'serve') { target = 5+playerLevel*2; questStats.yokaiServed = 0; key = 'qServe'; reward = 100*playerLevel; premium = 0; } 
            else if (type === 'build') { target = questStats.buildCount+1; key = 'qBuild'; reward = 200*playerLevel; premium = 2; } 
            else { target = questStats.expandCount+3; key = 'qExpand'; reward = 500*playerLevel; premium = 5; }
            currentQuest = { type, target, key, reward, premium }; 
        }
        updateUI();
    }

    selfRef.addExp = function(amount) {
        playerExp += amount; let req = getExpRequired(playerLevel);
        if (playerExp >= req) {
            playerExp -= req; playerLevel++;
            selfRef.cameras.main.flash(300, 85, 239, 196, 0.3);
            showFloatingText(selfRef.scale.width/2, selfRef.scale.height/2, t('toastLvUp', playerLevel), '#55efc4', '32px', true);
            // Check if any island unlocks at this level
            islandDatabase.forEach(island => {
                if (island.id !== 0 && !unlockedIslands.includes(island.id) && playerLevel >= island.requiredLevel) {
                    unlockedIslands.push(island.id);
                    let icx = centerGrid + island.cx;
                    let icy = centerGrid + island.cy;
                    for (let dy = -2; dy <= 2; dy++) {
                        for (let dx = -2; dx <= 2; dx++) {
                            let tx = icx + dx, ty = icy + dy;
                            if (tx >= 0 && tx < gridSize && ty >= 0 && ty < gridSize && mapData[ty][tx].status !== -7) {
                                mapData[ty][tx].unlocked = true; const uncR = uncoverTile(tx, ty); invalidateRoutes(); tileViewDirty = true; if (terrainSeamless) { invalidateTerrainAt(tx, ty, uncR); invalidateRiverNear(tx, ty); }
                            }
                        }
                    }
                    updateAdjacency();
                    let islandName = island.name[currentLang] || island.name.en;
                    selfRef.time.delayedCall(800, () => {
                        showFloatingText(selfRef.scale.width/2, selfRef.scale.height/2 - 70, t('toastIsland', islandName), '#74b9ff', '28px', true);
                        selfRef.cameras.main.flash(500, 116, 185, 255, 0.4);
                    });
                }
            });
        }
        updateUI();
    };

    function updateUI() {
        if (!currentQuest) return;
        // --- HTML HUD updates (fixed overlay, immune to camera zoom) ---
        hText('v-score', score.toLocaleString());
        hText('v-gems',  premiumCoin);
        let expReq = getExpRequired(playerLevel);
        hText('hud-lvl-txt', `${t('lvl')} ${playerLevel}`);
        hText('hud-exp-txt', `${t('expLabel')} ${playerExp} / ${expReq}`);
        let expFill = hEl('hud-exp-fill'); if (expFill) expFill.style.width = Math.min(100, Math.max(0, playerExp / expReq * 100)) + '%';
        let questTxt = currentQuest.type === 'serve'  ? `📜 ${t('questLabel')} (${questStats.yokaiServed}/${currentQuest.target})` :
                       currentQuest.type === 'build'  ? `📜 ${t('questLabel')} (${questStats.buildCount}/${currentQuest.target})` :
                       currentQuest.type === 'expand' && currentQuest.key === 'qExpand' ? `📜 ${t('qExpand')} (${questStats.expandCount}/${currentQuest.target})` :
                                                         `📜 ${questDesc(currentQuest)}`;
        hText('hud-quest', questTxt);
        questSigCheck();
        refreshBuildBtn(); // 建造 / 拆除 / 放置中的顏色、圖示、文字
    }

    selfRef.checkQuests = function() {
        if (!currentQuest) return;
        let done = false;
        if (currentQuest.type==='serve' && questStats.yokaiServed >= currentQuest.target) done=true;
        if (currentQuest.type==='build' && questStats.buildCount >= currentQuest.target) done=true;
        if (currentQuest.type==='expand' && questStats.expandCount >= currentQuest.target) done=true;
        if (currentQuest.type==='decor' && questStats.decorCount >= currentQuest.target) done=true; 

        if (done) { 
            score += currentQuest.reward; premiumCoin += currentQuest.premium; 
            selfRef.addExp(currentQuest.reward); 
            showFloatingText(selfRef.scale.width/2, 100, t('toastQuestDone', currentQuest.reward), '#ff9ff3', '24px', true);
            if (tutorialStep < 5) tutorialStep++; 
            selfRef.time.delayedCall(1000, generateQuest); 
        } else { updateUI(); }
    };

    selfRef.cameras.main.setZoom(1.5);

    cursor = this.add.graphics().lineStyle(2, 0xffeaa7, 0.8).setDepth(1600).setVisible(false);
    cursor.beginPath(); cursor.moveTo(0, 0); cursor.lineTo(halfWidth, 16); cursor.lineTo(0, 32); cursor.lineTo(-halfWidth, 16); cursor.closePath(); cursor.strokePath();

    let pinchStartDist = -1; let initialZoom = 1; let pointerDownPos = { x: 0, y: 0 }; let lastDragGrid = { x: -1, y: -1 };
    let lastPanX = -1, lastPanY = -1; // manual prev-position tracking (p.prevPosition unreliable on mobile)

    function attemptPlaceItem(p) {
        // No pixel-space guards needed — UI is now in the HTML overlay which intercepts its own clicks

        let tapIsoX = (p.worldX - offsetX) / halfWidth; let tapIsoY = (p.worldY - offsetY) / halfHeight;
        let clickGx = Math.floor((tapIsoY + tapIsoX) / 2); let clickGy = Math.floor((tapIsoY - tapIsoX) / 2);
        if (clickGx < 0 || clickGx >= gridSize || clickGy < 0 || clickGy >= gridSize) return;
        if (lastDragGrid.x === clickGx && lastDragGrid.y === clickGy) return; 

        let tile = mapData[clickGy][clickGx];
        if (!tile.unlocked || tile.status !== 0) return; 
        if (pools.some(pool => pool.gridX === clickGx && pool.gridY === clickGy) || decors.some(d => d.gx === clickGx && d.gy === clickGy)) return; 
        if (!placementValid(clickGx, clickGy, 'decor', null, activeShopItem)) return; // v1.0.68：大型裝飾（torii…）不可放在任何溫泉的保留區(3x3)內；小型裝飾可

        let canAfford = false;
        if (activeShopItem.currency === 'FREE') canAfford = true;
        else if (activeShopItem.currency === 'ACORN' && score >= activeShopItem.price) { score -= activeShopItem.price; canAfford = true; }
        else if (activeShopItem.currency === 'GEM' && premiumCoin >= activeShopItem.price) { premiumCoin -= activeShopItem.price; canAfford = true; }

        let sx = offsetX + (clickGx - clickGy) * halfWidth, sy = offsetY + (clickGx + clickGy) * halfHeight;

        if (canAfford) {
            lastDragGrid = { x: clickGx, y: clickGy }; updateUI();
            let renderY = sy - 15; 
            if(activeShopItem.id === 'path') {
                let pathG = createDecorObj(selfRef, 'path', activeShopItem.emoji, sx, sy, clickGx, clickGy, 1);
                decors.push({ itemId: activeShopItem.id, graphics: pathG, light: null, gx: clickGx, gy: clickGy, isWall: false, level: 1 });
            } else {
                let obj = createDecorObj(selfRef, activeShopItem.id, activeShopItem.emoji, sx, sy, clickGx, clickGy, 1);
                let light = null;
                if (activeShopItem.isLight) {
                    light = selfRef.add.graphics().setDepth(clickGx+clickGy - 0.1).setVisible(nightOverlay.fillAlpha > 0);
                    light.fillStyle(activeShopItem.lightColor, 0.4); light.fillCircle(sx, sy+16, 40);
                }
                decors.push({ itemId: activeShopItem.id, graphics: obj, light: light, gx: clickGx, gy: clickGy, isWall: activeShopItem.isWall, level: 1 });
            }
            questStats.decorCount++; invalidateRoutes();
            selfRef.checkQuests(); questBumpT('decor', 1);
        } else { activeShopItem = null; hShow('hud-cancel', false); refreshBuildBtn(); showFloatingText(p.worldX, p.worldY, t('toastNoFunds'), '#ff7675'); }
    }


    // ===== v1.0.66：保留佔地虛線外框 + 搬移模式 =====
    let held = null;                         // 搬移中「拿起」的物件：{ kind:'pool'|'decor', obj, ox, oy（原位）, cx, cy（目前顯示格）, valid }
    let hoverTile = { x: -1, y: -1 };
    let poolPlacingTouch = false;
    function setPoolPlacing(v, touch) {
        v = !!v;
        if (v === poolPlacing) return;
        poolPlacing = v; reserveKey = '';
        if (v) poolPlacingTouch = !!touch;
        else { if (poolPlacingTouch) { hoverTile = { x: -1, y: -1 }; if (cursor) cursor.setVisible(false); } poolPlacingTouch = false; if (!activeShopItem) hShow('hud-cancel', false); }
    }
    const worldPresses = new Set(); // 被世界接受的按壓（pointer id）；被面板/guard 擋下的不在其中（v1.0.92：宣告提前到 cancelPlacementAll 之前，避免 TDZ）
    // Esc / 右鍵：取消放置中的商品 / 新溫泉；搬移拿起中 = ✕
    function cancelPlacementAll() {
        let did = false;
        if (activeShopItem) { activeShopItem = null; did = true; }
        if (poolPlacing) { setPoolPlacing(false); did = true; }
        if (isMoveMode && held) { cancelHeld(); did = true; }
        if (did) { worldPresses.clear(); hShow('hud-cancel', false); updateUI(); } // v1.0.92：進行中的按壓作廢 → 之後的 pointerup 不再當世界點擊（否則「按住→Esc→放開」又進預覽 / 點到既有物件）；重複呼叫無副作用
        return did;
    }
    selfRef.cancelPlacementAll = cancelPlacementAll; // v1.0.86：HTML 彈窗（召喚/登入獎勵/離線收益）開啟時取消放置預覽
    const htmlModalOpen = () => ['gacha-modal', 'login-modal', 'offline-modal'].some(id => { let e = document.getElementById(id); return !!e && e.style.display !== 'none' && e.style.display !== ''; });
    let reserveKey = '', cancelShown = false;
    const reserveGfx = selfRef.add.graphics().setDepth(1590); // 全部外框共用一個 Graphics；只在狀態改變時重畫
    function tileCorners(gx, gy, k) { // 該格菱形四角（略為內縮 k），頂點在 sy、中心在 sy+16
        let sx = offsetX + (gx - gy) * halfWidth, sy = offsetY + (gx + gy) * halfHeight + 16, hw = halfWidth * k, hh = 16 * k;
        return [[sx, sy - hh], [sx + hw, sy], [sx, sy + hh], [sx - hw, sy]];
    }
    function strokeDashedTile(gx, gy, color, alpha, width) {
        let c = tileCorners(gx, gy, 0.92);
        reserveGfx.lineStyle(width, color, alpha);
        reserveGfx.beginPath();
        for (let i = 0; i < 4; i++) {
            let a = c[i], b = c[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
            for (let d = 0; d < L; d += 11) { let e = Math.min(L, d + 6); reserveGfx.moveTo(a[0] + ux * d, a[1] + uy * d); reserveGfx.lineTo(a[0] + ux * e, a[1] + uy * e); }
        }
        reserveGfx.strokePath();
    }
    function fillTile(gx, gy, color, alpha) {
        let c = tileCorners(gx, gy, 0.92);
        reserveGfx.fillStyle(color, alpha); reserveGfx.beginPath(); reserveGfx.moveTo(c[0][0], c[0][1]);
        for (let i = 1; i < 4; i++) reserveGfx.lineTo(c[i][0], c[i][1]);
        reserveGfx.closePath(); reserveGfx.fillPath();
    }
    // v1.0.69：覆蓋格（池圖會蓋到的上下左右 4 格）用比斜角環格更明顯的填色
    const COVER_FILL = 0.2, RING_FILL = 0.05;
    function fillPoolArea(cx, cy, color, k) { poolReservedFootprint(cx, cy).forEach(q => { let m = Math.abs(q.x - cx) + Math.abs(q.y - cy); if (m) fillTile(q.x, q.y, color, (m === 1 ? COVER_FILL : RING_FILL) * k); }); }
    function strokeFootprint(fp, color, alpha, soft) {
        fp.forEach(q => { if (soft) strokeDashedTile(q.x, q.y, color, alpha * 0.35, 4); strokeDashedTile(q.x, q.y, color, alpha, 1.5); });
    }
    // 目前要顯示的「候選位置」外框（拿著的物件 / 正在放置的商品 / 建造模式游標下的空格 = 新溫泉）
    function reserveCandidate() {
        if (held) return { fp: held.kind === 'pool' ? poolReservedFootprint(held.cx, held.cy) : [{ x: held.cx, y: held.cy }], valid: held.valid, center: held.kind === 'pool' ? { x: held.cx, y: held.cy } : null };
        let h = hoverTile;
        if (h.x < 0 || h.y < 0 || h.x >= gridSize || h.y >= gridSize) return null;
        if (activeShopItem) return { fp: [{ x: h.x, y: h.y }], valid: placementValid(h.x, h.y, 'decor', null, activeShopItem) };
        if (isBuildMode && !isMoveMode && poolPlacing) return newPoolCandidateAt(h);
        return null;
    }
    // 建造模式游標下「可新建溫泉的空格」→ 候選；否則 null（O(pools+decors)，每幀可呼叫）
    function newPoolCandidateAt(h) {
        if (h.x < 0 || h.y < 0 || h.x >= gridSize || h.y >= gridSize) return null;
        let tl = mapData[h.y][h.x];
        if (!tl.unlocked || tl.status !== 0 || pools.some(q => q.gridX === h.x && q.gridY === h.y) || decors.some(d => d.gx === h.x && d.gy === h.y)) return null;
        return { fp: poolReservedFootprint(h.x, h.y), valid: poolSpaceOk(h.x, h.y, 1, null), center: { x: h.x, y: h.y } };
    }
    // 每幀呼叫（update）：只有模式/游標格/拿起的位置/池與裝飾數量或位置改變時才重畫
    selfRef.refreshReserveGfx = function() {
        let inMap = hoverTile.x >= 0 && hoverTile.y >= 0 && hoverTile.x < gridSize && hoverTile.y < gridSize;
        let active = isGameLoaded && tutorialStep >= 5;
        if (poolPlacing && (!active || held || activeShopItem || !isBuildMode || isMoveMode || anyPanelOpen() || htmlModalOpen())) setPoolPlacing(false); // 任何其他狀態/面板開啟 → 取消放置新溫泉
        let wantCancel = !!(activeShopItem || poolPlacing); if (wantCancel !== cancelShown) { cancelShown = wantCancel; hShow('hud-cancel', wantCancel); }
        let buildHover = active && poolPlacing && !held && !activeShopItem && isBuildMode && !isMoveMode && inMap && !!newPoolCandidateAt(hoverTile); // 建造模式游標在可新建溫泉的空格
        let show = active && (!!held || !!activeShopItem || buildHover); // 搬移已拿起 / 放置商品 / 建造游標在空格；其餘（含拆除、搬移未拿起）不顯示
        let curShow = show && (buildHover || (inMap && (!!held || !!activeShopItem)));
        if (cursor) { if (curShow) { cursor.setPosition(offsetX + (hoverTile.x - hoverTile.y) * halfWidth, offsetY + (hoverTile.x + hoverTile.y) * halfHeight - 16); if (!cursor.visible) cursor.setVisible(true); } else if (cursor.visible) cursor.setVisible(false); }
        let key = 'off';
        if (show) {
            let hsh = pools.length * 7 + decors.length;
            for (let i = 0; i < pools.length; i++) hsh = (hsh * 31 + pools[i].gridX * 1009 + pools[i].gridY) | 0;
            for (let i = 0; i < decors.length; i++) hsh = (hsh * 31 + decors[i].gx * 1013 + decors[i].gy) | 0;
            key = [isMoveMode ? 1 : 0, isBuildMode ? 1 : 0, buildHover ? 1 : 0, activeShopItem ? activeShopItem.id : '', hoverTile.x, hoverTile.y, held ? held.cx + ',' + held.cy + ',' + held.kind : '', hsh].join('|');
        }
        if (key === reserveKey) return;
        reserveKey = key; reserveGfx.clear();
        if (!show) return;
        // v1.0.68：每座溫泉畫完整 3x3 保留區（格子去重）；違規（過擠）的溫泉/大型裝飾用柔和紅色
        let seen = new Set(), live = pools.filter(p => !(held && held.obj === p));
        live.forEach(p => {
            let bad = spacingConflict(p.gridX, p.gridY, p, pools.filter(q => !(held && held.obj === q)), decors);
            poolReservedFootprint(p.gridX, p.gridY).forEach(q => {
                let k = q.y * gridSize + q.x + (bad ? 0.5 : 0);
                if (seen.has(k)) return; seen.add(k);
                strokeFootprint([q], bad ? 0xff8f8f : 0xfff1d0, bad ? 0.5 : 0.35, true);
            });
            fillPoolArea(p.gridX, p.gridY, bad ? 0xff8f8f : 0xfff1d0, 1);
            let e = poolEntryTile(p, { pools: live, decors: decors }); // 入口格：小一圈的實心標記
            if (e) { let c = tileCorners(e.x, e.y, 0.45); reserveGfx.lineStyle(1.5, 0x55efc4, 0.8); reserveGfx.beginPath(); reserveGfx.moveTo(c[0][0], c[0][1]); for (let i = 1; i < 4; i++) reserveGfx.lineTo(c[i][0], c[i][1]); reserveGfx.closePath(); reserveGfx.strokePath(); }
        });
        decors.forEach(d => { if (!(held && held.obj === d) && (decorInRing(d, live) || decorOnCover(d, live))) strokeFootprint([{ x: d.gx, y: d.gy }], 0xff8f8f, 0.6, true); });
        let cand = reserveCandidate();
        if (cand) { if (cand.center) fillPoolArea(cand.center.x, cand.center.y, cand.valid ? 0x55efc4 : 0xff6b6b, 1); strokeFootprint(cand.fp, cand.valid ? 0x55efc4 : 0xff6b6b, 0.85, true); }
    };

    function shiftObj(o, dx, dy, dd) {
        if (!o || !o.scene) return;
        o.setPosition(o.x + dx, o.y + dy);
        if (dd && o.depth < 900) o.setDepth(o.depth + dd);
    }
    function relocatePool(pool, fx, fy, tx, ty) {
        let nsx = offsetX + (tx - ty) * halfWidth, nsy = offsetY + (tx + ty) * halfHeight;
        let dx = nsx - pool.screenX, dy = nsy - pool.screenY, dd = (tx + ty) - (fx + fy);
        [pool.barBg, pool.barFill, pool.lvlText, pool.emitter].forEach(o => shiftObj(o, dx, dy, dd));
        if (pool.readyIcon && pool.readyIcon.scene) { // 飄動 tween 的端點是絕對座標 → 重建
            selfRef.tweens.killTweensOf(pool.readyIcon);
            pool.readyIcon.setPosition(nsx, nsy - 30);
            selfRef.tweens.add({ targets: pool.readyIcon, y: nsy - 45, yoyo: true, repeat: -1, duration: 500, ease: 'Sine.easeInOut' });
        }
        (pool.bathObjs || []).slice().forEach(b => b.shift(dx, dy, dd)); // 泡湯中的客人跟著池平移
        pool.screenX = nsx; pool.screenY = nsy; pool.depthLevel = tx + ty;
        pool.graphics.setDepth(tx + ty + 0.1);
        drawPool(pool.graphics, nsx, nsy, pool.level, pool.state); // 貼圖/工地圖重新定位（也處理無貼圖的退路繪製）
    }
    function relocateDecor(d, fx, fy, tx, ty) {
        let dx = (tx - ty - (fx - fy)) * halfWidth, dy = (tx + ty - (fx + fy)) * halfHeight, dd = (tx + ty) - (fx + fy);
        shiftObj(d.graphics, dx, dy, dd); shiftObj(d.light, dx, dy, dd);
    }
    function heldTargets() {
        if (!held) return [];
        if (held.kind === 'pool') { let g = held.obj.graphics; return [g.pxImg, g.siteImg]; }
        return [held.obj.graphics];
    }
    function applyHeldTint() {
        let col = held.valid ? 0xa6ffb8 : 0xff7b7b;
        heldTargets().forEach(o => { if (!o || !o.scene) return; if (o.setTint) o.setTint(col); else if (o.setAlpha) o.setAlpha(held.valid ? 0.85 : 0.5); });
    }
    function clearHeldTint() {
        heldTargets().forEach(o => { if (!o || !o.scene) return; if (o.clearTint) o.clearTint(); else if (o.setAlpha) o.setAlpha(1); });
    }
    function setHeldTile(gx, gy) {
        if (!held || gx < 0 || gy < 0 || gx >= gridSize || gy >= gridSize || (gx === held.cx && gy === held.cy)) return;
        if (held.kind === 'pool') relocatePool(held.obj, held.cx, held.cy, gx, gy); else relocateDecor(held.obj, held.cx, held.cy, gx, gy);
        held.cx = gx; held.cy = gy;
        held.valid = placementValid(gx, gy, held.kind, held.obj);
        applyHeldTint();
    }
    function setHeldFromPointer(p) {
        let isoX = (p.worldX - offsetX) / halfWidth, isoY = (p.worldY - offsetY) / halfHeight;
        setHeldTile(Math.floor((isoY + isoX) / 2), Math.floor((isoY - isoX) / 2));
    }
    function pickHeld(kind, obj, gx, gy) {
        if (kind === 'pool') stopConstructionFx(obj); // 工人動畫的座標是絕對值：拿起時先收掉，放下後在新位置重建
        held = { kind, obj, ox: gx, oy: gy, cx: gx, cy: gy, valid: true };
        if (kind === 'pool') obj.moving = true; // v1.0.70：預覽期間延後泡湯結束的離場
        applyHeldTint(); hShow('hud-move', true);
    }
    // 結束拿起狀態（不改邏輯座標）。顯示位置必須在呼叫前已放到最終位置。
    function releaseHeld() {
        let h = held; if (!h) return;
        clearHeldTint(); held = null; hShow('hud-move', false);
        if (h.kind === 'pool') h.obj.moving = false;
        if (h.kind === 'pool' && pools.indexOf(h.obj) >= 0) { stopConstructionFx(h.obj); if (h.obj.state === 'building') startConstructionFx(h.obj); }
    }
    function cancelHeld() {
        if (!held) return;
        if (pools.indexOf(held.obj) >= 0 || decors.indexOf(held.obj) >= 0) {
            if (held.kind === 'pool') relocatePool(held.obj, held.cx, held.cy, held.ox, held.oy); else relocateDecor(held.obj, held.cx, held.cy, held.ox, held.oy);
        }
        releaseHeld();
    }
    function commitHeld() {
        if (!held || !isGameLoaded) return;
        let h = held, o = h.obj;
        if ((h.kind === 'pool' ? pools.indexOf(o) : decors.indexOf(o)) < 0) { releaseHeld(); return; } // 拿起期間被拆掉了
        if (!placementValid(h.cx, h.cy, h.kind, o)) { h.valid = false; applyHeldTint(); showFloatingText(selfRef.scale.width / 2, 120, t('toastNoSpace'), '#ff7675', '20px', true); return; }
        if (h.cx !== h.ox || h.cy !== h.oy) {
            let oldOStatus = mapData[h.oy][h.ox].status, oldCStatus = mapData[h.cy][h.cx].status;
            let ok = false, wasCrowded = !!o.crowded;
            try {
                o.crowded = false; // 玩家手動搬到合法位置 → 解除「過擠」標記
                if (h.kind === 'pool') {
                    let st = oldOStatus; // 舊格 → 0（可走）；新格 → 原本的狀態（等級）
                    mapData[h.oy][h.ox].status = 0; mapData[h.cy][h.cx].status = st;
                    o.gridX = h.cx; o.gridY = h.cy;
                } else { o.gx = h.cx; o.gy = h.cy; }
                tileViewDirty = true; invalidateRoutes(); // 清出生失敗快取 + 行走中的客人（含目標是此池的）重新檢查/重找路
                ok = saveGameData() !== false;
            } catch (e) { console.error('搬移存檔失敗', e); ok = false; }
            if (!ok) { // 存檔失敗 → 還原邏輯座標與兩格狀態；預覽（視覺）維持在拿起狀態供重試
                mapData[h.oy][h.ox].status = oldOStatus; mapData[h.cy][h.cx].status = oldCStatus; o.crowded = wasCrowded;
                if (h.kind === 'pool') { o.gridX = h.ox; o.gridY = h.oy; } else { o.gx = h.ox; o.gy = h.oy; }
                tileViewDirty = true; invalidateRoutes();
                let msg = { en: 'Save failed — move not applied, try again', ja: '保存に失敗：移動は適用されていません', ko: '저장 실패 — 이동이 적용되지 않았습니다', es: 'Error al guardar: movimiento no aplicado' }[currentLang] || (/zh.*(CN|Hans)|^cn$/i.test(currentLang) ? '保存失败：移动未生效，请重试' : '存檔失敗：搬移未生效，請重試');
                showFloatingText(selfRef.scale.width / 2, 120, msg, '#ff7675', '20px', true);
                return;
            }
        }
        releaseHeld();
    }
    function enterMoveMode() { isMoveMode = true; activeShopItem = null; hShow('hud-cancel', false); }
    function exitMoveMode() { if (held) cancelHeld(); isMoveMode = false; }
    function handleMovePick(gx, gy, pool) {
        if (held) return;
        let target = pool || pools.find(q => q.gridX === gx && q.gridY === gy);
        if (target) { pickHeld('pool', target, target.gridX, target.gridY); return; }
        let d = decors.find(q => q.gx === gx && q.gy === gy);
        if (d) pickHeld('decor', d, d.gx, d.gy);
    }
    // 拿起期間物件被拆除（排隊中的拆除完成）→ 靜靜放開
    selfRef.checkHeldAlive = function() {
        if (held && (held.kind === 'pool' ? pools.indexOf(held.obj) : decors.indexOf(held.obj)) < 0) { if (held.kind === 'pool') held.obj.moving = false; held = null; hShow('hud-move', false); }
    };
    function hoverFrom(p) {
        let isoX = (p.worldX - offsetX) / halfWidth, isoY = (p.worldY - offsetY) / halfHeight;
        let gx = Math.floor((isoY + isoX) / 2), gy = Math.floor((isoY - isoX) / 2);
        return (gx >= 0 && gx < gridSize && gy >= 0 && gy < gridSize) ? { x: gx, y: gy } : { x: -1, y: -1 };
    }

    let doudouSwallowT = -1; // v1.0.89：被兜兜吃掉的那次按壓（pointer.downTime）
    this.input.on('pointerdown', (p) => {
        if(!isGameLoaded) return;
        worldPresses.delete(p.id);
        if (doudouSwallowT === p.downTime) return; // v1.0.89：這次點擊已被兜兜吃掉（冒泡泡）：不觸發建造/放置/購地/拆除
        if (p.rightButtonDown && p.rightButtonDown()) { if (!anyPanelOpen()) cancelPlacementAll(); return; } // v1.0.86：右鍵 = 取消放置（不觸發建造/升級/買地）
        if (panelPointers.has(p.id) && panelPointers.get(p.id) === p.downTime) return; // 從面板按鈕開始的手勢
        panelPointers.delete(p.id);
        if (anyPanelOpen()) { panelPointers.set(p.id, p.downTime); return; } // 從面板（暗幕）開始的手勢
        if (performance.now() < uiClickGuard) return; // 剛按過面板按鈕：這次點擊不算世界點擊
        worldPresses.add(p.id);
        pointerDownPos.x = p.x; pointerDownPos.y = p.y; lastDragGrid = { x: -1, y: -1 };
        lastPanX = p.x; lastPanY = p.y; // seed pan tracker
        hoverTile = hoverFrom(p);
        if (activeShopItem && !anyPanelOpen()) attemptPlaceItem(p);
        else if (isMoveMode && held && !anyPanelOpen()) setHeldFromPointer(p); // 點一下 = 把拿著的物件放到那格
    });

    this.input.on('pointermove', function (p) {
        if(!isGameLoaded) return;
        let isoX = (p.worldX - offsetX) / halfWidth, isoY = (p.worldY - offsetY) / halfHeight;
        let gx = Math.floor((isoY + isoX) / 2), gy = Math.floor((isoY - isoX) / 2);
        hoverTile = (gx >= 0 && gx < gridSize && gy >= 0 && gy < gridSize) ? { x: gx, y: gy } : { x: -1, y: -1 };
        // cursor 的顯示/位置由 refreshReserveGfx 每幀依狀態決定

        if (panelPointers.has(p.id)) { if (p.isDown) { lastPanX = -1; lastPanY = -1; return; } panelPointers.delete(p.id); } // 面板手勢：不拖曳地圖
        if (p.isDown && !worldPresses.has(p.id)) { lastPanX = -1; lastPanY = -1; return; } // 被擋下的按壓：不作用於地圖
        if (selfRef.input.pointer1.isDown && selfRef.input.pointer2.isDown && worldPresses.has(selfRef.input.pointer1.id) && worldPresses.has(selfRef.input.pointer2.id) && !panelPointers.has(selfRef.input.pointer1.id) && !panelPointers.has(selfRef.input.pointer2.id)) {
            let dist = Phaser.Math.Distance.Between(selfRef.input.pointer1.x, selfRef.input.pointer1.y, selfRef.input.pointer2.x, selfRef.input.pointer2.y);
            if (pinchStartDist === -1) { pinchStartDist = dist; initialZoom = selfRef.cameras.main.zoom; } 
            else { let scale = dist / pinchStartDist; selfRef.cameras.main.setZoom(Phaser.Math.Clamp(initialZoom * scale, 0.5, 3.0)); }
        } else if (p.isDown) {
            if (anyPanelOpen()) { lastPanX = p.x; lastPanY = p.y; }  // 面板開著時不拖曳地圖
            else if (activeShopItem) { attemptPlaceItem(p); }
            else if (isMoveMode && held) { setHeldFromPointer(p); } // 拿著東西時拖曳 = 移動物件（不拖地圖）
            else {
                pinchStartDist = -1;
                if (lastPanX !== -1) {
                    let dx = p.x - lastPanX, dy = p.y - lastPanY;
                    selfRef.cameras.main.scrollX -= dx / selfRef.cameras.main.zoom;
                    selfRef.cameras.main.scrollY -= dy / selfRef.cameras.main.zoom;
                }
                lastPanX = p.x; lastPanY = p.y;
            }
        } else { pinchStartDist = -1; lastPanX = -1; lastPanY = -1; }
    });

    const isTouchPtr = (p) => !!p && (p.wasTouch === true || p.pointerType === 'touch');
    const clearHover = () => { hoverTile = { x: -1, y: -1 }; if (cursor) cursor.setVisible(false); };
    if (selfRef.game.canvas) selfRef.game.canvas.addEventListener('contextmenu', ev => ev.preventDefault());
    document.addEventListener('keydown', ev => {
        if (ev.key !== 'Escape' || !isGameLoaded || ev.defaultPrevented) return;
        let a = document.activeElement; if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
        if (anyPanelOpen()) return; // 面板開著：Esc 不搶
        cancelPlacementAll();
    });
    this.input.on('pointerupoutside', (p) => { worldPresses.delete(p.id); if (isTouchPtr(p)) clearHover(); });
    this.input.on('gameout', () => { worldPresses.clear(); pinchStartDist = -1; lastPanX = -1; lastPanY = -1; clearHover(); });
    this.input.on('pointercancel', (p) => { if (isTouchPtr(p)) clearHover(); });

    this.input.on('wheel', (pointer, gameObjects, deltaX, deltaY, deltaZ) => {
        if(!isGameLoaded) return;
        let cam = selfRef.cameras.main;
        let newZoom = Phaser.Math.Clamp(cam.zoom - (deltaY * 0.001), 0.5, 3.0);
        cam.setZoom(newZoom);
    });

    this.input.on('pointerup', function (p) {
        if (isTouchPtr(p) && !poolPlacing) clearHover(); // 觸控放開後不殘留游標/候選框（held 的候選框靠 held，不受影響）
        if(!isGameLoaded) return;
        pinchStartDist = -1; lastDragGrid = { x: -1, y: -1 }; lastPanX = -1; lastPanY = -1;
        let accepted = worldPresses.delete(p.id);
        if (panelPointers.delete(p.id)) return; // 面板手勢結束：不算世界點擊
        if (!accepted) return; // 被擋下的按壓：放開不算世界點擊
        if (performance.now() < uiClickGuard) return;
        // Scale drag-rejection threshold with zoom: at zoom=3 a 5-world-pixel tremor = 15 screen px → wrongly rejected.
        // Use world-space distance so tolerance stays ~12 world pixels regardless of zoom level.
        let zoom = selfRef.cameras.main.zoom;
        let dragThresh = 12 * zoom;
        if (activeShopItem || Math.abs(p.x - p.downX) > dragThresh || Math.abs(p.y - p.downY) > dragThresh) return;
        if (anyPanelOpen()) return; 
        // No pixel-space guards — UI is HTML overlay, canvas receives only game-area clicks
        let tapIsoX = (p.worldX - offsetX) / halfWidth; let tapIsoY = (p.worldY - offsetY) / halfHeight;
        let clickGx = Math.floor((tapIsoY + tapIsoX) / 2); let clickGy = Math.floor((tapIsoY - tapIsoX) / 2);

        let exactPool = null, exactOrd = -1;
        for (let pool of pools) {
            let hit, img = pool.graphics && pool.graphics.pxImg;
            if (img && img.visible) { // 像素圖池：用縮放後、錨在磚底角的菱形範圍判定
                let s = img.scaleX / ART_S, cy = img.y - halfHeight * s;
                hit = Math.abs(p.worldX - img.x) / (halfWidth * s) + Math.abs(p.worldY - cy) / (halfHeight * s) <= 1;
                let key = img.texture && img.texture.key;
                if (key && key !== '__MISSING' && selfRef.textures.exists(key)) { // 像素精準：轉成貼圖本地座標檢查 alpha
                    let lx = Math.floor((p.worldX - img.x) / img.scaleX + img.displayOriginX);
                    let ly = Math.floor((p.worldY - img.y) / img.scaleY + img.displayOriginY);
                    if (lx >= 0 && ly >= 0 && lx < img.width && ly < img.height) {
                        let a = selfRef.textures.getPixelAlpha(lx, ly, key);
                        hit = a !== null && a > 0;
                    } else hit = false;
                }
            } else {
                let hitY = pool.state === 'ready' ? pool.screenY - 15 : pool.screenY + 16;
                hit = Phaser.Math.Distance.Between(p.worldX, p.worldY, pool.screenX, hitY) < 35;
            }
            if (hit) {
                let g = pool.graphics, vis = (g.pxImg && g.pxImg.visible) ? g.pxImg : g; // 實際畫出的物件
                let ord = selfRef.children.getIndex(vis);
                if (!exactPool || g.depth > exactPool.graphics.depth || (g.depth === exactPool.graphics.depth && ord >= exactOrd)) { exactPool = pool; exactOrd = ord; } // 重疊時取繪製順序在上的（同深度比顯示清單順序）
            }
        }
        if (exactPool) { clickGx = exactPool.gridX; clickGy = exactPool.gridY; }
        if (!isMoveMode) { let ch = coinHit(p.worldX, p.worldY, 16); if (ch) { clickGx = ch[0]; clickGy = ch[1]; exactPool = null; } } // v1.0.85：點到搬離格上的 💰 = 買「它的格」（不是底下已解鎖的格）

        let inMapTap = clickGx >= 0 && clickGx < gridSize && clickGy >= 0 && clickGy < gridSize;
        // v1.0.86：教學後建造模式 — 第一下點可建空格只進入預覽（不扣錢），再點才建；點別處 = 取消預覽並照原行為處理
        if (inMapTap && isBuildMode && !isMoveMode && tutorialStep >= 5 && !exactPool && newPoolCandidateAt({ x: clickGx, y: clickGy })) {
            if (!poolPlacing) {
                setPoolPlacing(true, isTouchPtr(p)); hoverTile = { x: clickGx, y: clickGy };
                showFloatingText(p.worldX, p.worldY, t('toastTapAgain'), '#ffeaa7');
                return;
            }
            hoverTile = { x: clickGx, y: clickGy };
        } else if (poolPlacing) setPoolPlacing(false);
        if (!inMapTap) return;
        if (isMoveMode) { handleMovePick(clickGx, clickGy, exactPool); return; } // v1.0.66：搬移模式只拿起物件，不觸發建造/升級/拆除/擴地
        let tile = mapData[clickGy][clickGx]; let sx = offsetX + (clickGx - clickGy) * halfWidth, sy = offsetY + (clickGx + clickGy) * halfHeight;

        if (tile.status === -7 || tile.status === -8) { showFloatingText(p.worldX, p.worldY, t('toastSea'), '#74b9ff'); return; }
        if (tile.status === -6) { showFloatingText(p.worldX, p.worldY, t('toastCliff'), '#b2bec3'); return; }

        if (tile.status === -5) {
            if (activeExpedition && activeExpedition.state !== 'done') { showFloatingText(p.worldX, p.worldY, t('toastExpedBusy'), '#ff7675'); return; }
            openExpedPanel(clickGx, clickGy, sx, sy);
            return;
        }

        if (!tile.unlocked) {
            if (tile.isAdj) {
                let cost = getTileExpandCost(landBought);
                if (score >= cost) {
                    score -= cost; tile.unlocked = true; const uncR = uncoverTile(clickGx, clickGy); invalidateRoutes(); tileViewDirty = true; if (terrainSeamless) { invalidateTerrainAt(clickGx, clickGy, uncR); invalidateRiverNear(clickGx, clickGy); } questStats.expandCount++; landBought++; clearSpawnFailCache(); updateAdjacency(); 
                    selfRef.cameras.main.flash(200, 255, 255, 255, 0.2); 
                    showFloatingText(p.worldX, p.worldY, t('toastLandOk'), '#55efc4'); selfRef.addExp(50); selfRef.checkQuests();
                } else { showFloatingText(p.worldX, p.worldY, t('toastLandCost', cost), '#ff7675'); }
            } else { showFloatingText(p.worldX, p.worldY, t('toastNeedAdj'), '#b2bec3'); }
            return; 
        }

        let status = tile.status;
        let targetPool = exactPool; 
        if (!targetPool) { let pIndex = pools.findIndex(pool => pool.gridX === clickGx && pool.gridY === clickGy); targetPool = pIndex > -1 ? pools[pIndex] : null; }

        if (isBuildMode) {
            let dIndex = decors.findIndex(d => d.gx === clickGx && d.gy === clickGy);
            if (dIndex > -1) {
                let d = decors[dIndex];
                if (d.isWall) {
                    if (d.level === 1 && score >= 100) { score -= 100; d.level = 2; d.graphics = setWallLevel(d.graphics, 2); showFloatingText(p.worldX, p.worldY, t('toastFenceUp'), '#f1c40f'); } 
                    else if (d.level === 2 && premiumCoin >= 5) { premiumCoin -= 5; d.level = 3; d.graphics = setWallLevel(d.graphics, 3); showFloatingText(p.worldX, p.worldY, t('toastWallUp'), '#81ecec'); d.light = selfRef.add.graphics().setDepth(clickGx+clickGy - 0.1).setVisible(nightOverlay.fillAlpha > 0); d.light.fillStyle(0xbdc3c7, 0.3); d.light.fillCircle(sx, sy+16, 30); } 
                    else if (d.level === 1) { showFloatingText(p.worldX, p.worldY, t('toastNeedAcorn', 100), '#ff7675'); } 
                    else if (d.level === 2) { showFloatingText(p.worldX, p.worldY, t('toastNeedGem', 5), '#ff7675'); }
                    updateUI();
                }
                return; 
            }
        }

        if (status === -1 || status === -2 || status === -3 || status === -4) return;

        if (isBuildMode) {
            if (targetPool && targetPool.state === 'waiting_upgrade') {
                if (targetPool.occupants === 0 && targetPool.reserved === 0) { startUpgrade(targetPool, targetPool.nextLevel); }
                else { showFloatingText(p.worldX, p.worldY, t('toastQueued'), '#f1c40f'); }
                return;
            }
            if (targetPool && targetPool.state === 'waiting_demolish') { showFloatingText(p.worldX, p.worldY, t('toastQueued'), '#f1c40f'); return; }
            if (targetPool && targetPool.state === 'ready') {
                targetPool.state = 'active'; 
                if(targetPool.readyIcon) { 
                    selfRef.tweens.killTweensOf(targetPool.readyIcon); 
                    targetPool.readyIcon.destroy(); 
                    targetPool.readyIcon = null; 
                }
                drawPool(targetPool.graphics, sx, sy, targetPool.level, 'active'); targetPool.lvlText.setText(t('poolLv', targetPool.level)).setVisible(true); 
                if (userSettings.vfx) {
                    if (!targetPool.emitter) { targetPool.emitter = selfRef.add.particles(sx, sy+14, 'steamTexture', { speed:{min:5,max:20}, angle:{min:250,max:290}, scale:{start:0.5,end:1.5}, alpha:{start:0.6,end:0}, lifespan:2500, frequency:400, blendMode:'ADD' }).setDepth(targetPool.depthLevel+0.05); } else { targetPool.emitter.start(); targetPool.emitter.visible = true; }
                }
                let expGain = targetPool.level * 50; selfRef.addExp(expGain); questStats.buildCount++; selfRef.checkQuests(); questBumpT('build', 1);
                showFloatingText(p.worldX, p.worldY, t('toastActivated', expGain), '#55efc4'); return; 
            }
            if (targetPool && targetPool.state === 'building') {
                openSpeedPanel(targetPool); // v1.0.71：改成加速面板（花靈石立即完成 / 看廣告縮短 30 分鐘）；花費公式不變
                return; 
            }
            let nextLevel = status + 1; 
            if (nextLevel > 10) return;
            let requiredLv = unlockLevels[nextLevel];
            if (playerLevel < requiredLv) { showFloatingText(p.worldX, p.worldY, t('toastNeedLv', requiredLv), '#ff7675'); return; }
            // v1.0.65：佔地檢查（新建看 1 級佔地、升級看下一級佔地）；放不下就拒絕：不扣款、不改狀態
            if (!poolSpaceOk(clickGx, clickGy, nextLevel, status === 0 ? null : targetPool)) { showFloatingText(p.worldX, p.worldY, t('toastNoSpace'), '#ff7675'); return; }

            let cost = getCost(nextLevel);
            if (score >= cost) {
                score -= cost; updateUI(); 
                if(status === 0) {
                    tile.status = nextLevel; tileViewDirty = true;
                    let buildDuration = getBuildTime(nextLevel); let endTime = Date.now() + (buildDuration*1000);
                    let poolGraphics = selfRef.add.graphics().setDepth(clickGx+clickGy+0.1); drawPool(poolGraphics, sx, sy, 1, 'building');
                    let pBar = selfRef.add.rectangle(sx, sy+35, 40, 6, 0x000000, 0.45).setDepth(1000);
                    let pFill = selfRef.add.rectangle(sx-20, sy+35, 0, 6, 0x55efc4).setOrigin(0, 0.5).setDepth(1001);
                    let lvlTxt = selfRef.add.text(sx, sy + LVL_LABEL_Y, t('poolLv', 1), LVL_LABEL_STYLE).setOrigin(0.5).setDepth(clickGx+clickGy + LVL_LABEL_DEPTH).setVisible(false);
                    pools.push({ gridX: clickGx, gridY: clickGy, screenX: sx, screenY: sy, depthLevel: clickGx+clickGy, occupants: 0, reserved: 0, maxOccupants: getCapacity(1), level: 1, state: 'building', buildEndTime: endTime, totalBuildTime: buildDuration, graphics: poolGraphics, barBg: pBar, barFill: pFill, lvlText: lvlTxt });
                    startConstructionFx(pools[pools.length - 1]); invalidateRoutes(); setPoolPlacing(false);
                    showFloatingText(p.worldX, p.worldY, t('toastBuilding'), '#f39c12');
                } else {
                    if (targetPool.occupants > 0 || targetPool.reserved > 0) { targetPool.state = 'waiting_upgrade'; targetPool.nextLevel = nextLevel; showFloatingText(p.worldX, p.worldY, t('toastUpgradeQueued'), '#f1c40f');
                    } else { startUpgrade(targetPool, nextLevel); }
                }
            } else { showFloatingText(p.worldX, p.worldY, t('toastNeedAcorn', cost), '#ff7675'); }
        } else {
            if (targetPool) {
                if (targetPool.state === 'waiting_upgrade' || targetPool.state === 'waiting_demolish') { showFloatingText(p.worldX, p.worldY, t('toastQueued'), '#f1c40f'); return; }
                if (targetPool.occupants > 0 || targetPool.reserved > 0) { targetPool.state = 'waiting_demolish'; showFloatingText(p.worldX, p.worldY, t('toastDemolishQueued'), '#e74c3c');
                } else { executeDemolish(targetPool); }
            } else {
                let dIndex = decors.findIndex(d => d.gx === clickGx && d.gy === clickGy);
                if (dIndex > -1) {
                    let d = decors[dIndex]; d.graphics.destroy(); if(d.light) d.light.destroy();
                    decors.splice(dIndex, 1); invalidateRoutes(); showFloatingText(p.worldX, p.worldY, t('toastDemolished'), '#b2bec3');
                }
            }
        }
    });

    // v1.0.69：池/工地圖 = 沉入地面的新圖（無側面），頂面菱形中心 = 格中心 (sx, sy+16)，以該點為錨縮放到 POOL_VIS_TILES 格寬；
    // 圖下另有柔和接地陰影（poolShadow，深度略低於池圖，隨池一起移動/銷毀）。
    function placePoolShadow(graphics, sx, sy, on) {
        if (!on || !selfRef.textures.exists('poolShadow')) { if (graphics.shadowImg) graphics.shadowImg.setVisible(false); return; }
        if (!graphics.shadowImg) graphics.shadowImg = selfRef.add.image(sx, sy + 16, 'poolShadow');
        graphics.shadowImg.setPosition(sx, sy + 16).setScale(POOL_VIS_TILES * 64 * 1.12 / 256).setAlpha(0.28).setDepth(graphics.depth - 0.04).setVisible(true);
    }
    function drawPool(graphics, sx, sy, level, state) {
        graphics.clear();
        let pxKey = poolArtKey(selfRef, level), siteKey = siteArtKey(selfRef);
        let usePx = !!pxKey;
        if (graphics.pxImg) graphics.pxImg.setVisible(false);
        if (graphics.siteImg) graphics.siteImg.setVisible(false);
        placePoolShadow(graphics, sx, sy, false);
        if ((state === 'building' || state === 'ready') && siteKey) {
            if (!graphics.siteImg) graphics.siteImg = selfRef.add.image(sx, sy + 16, siteKey).setDepth(graphics.depth);
            let site = graphics.siteImg;
            site.setTexture(siteKey).setOrigin(0.5, PX_CORNER_Y[siteKey] / site.height).setScale(poolArtScale(siteKey)).setPosition(sx, sy + 16).setDepth(graphics.depth).setVisible(true);
            placePoolShadow(graphics, sx, sy, true);
            return;
        }
        if (usePx && state !== 'building' && state !== 'ready') {
            if (!graphics.pxImg) graphics.pxImg = selfRef.add.image(sx, sy + 16, pxKey).setDepth(graphics.depth);
            // 換貼圖時一併重設 origin 與縮放：origin 在頂面菱形左右頂點列，縮放後仍錨在同一點
            graphics.pxImg.setTexture(pxKey).setOrigin(0.5, PX_CORNER_Y[pxKey] / graphics.pxImg.height).setScale(poolArtScale(pxKey)).setPosition(sx, sy + 16).setDepth(graphics.depth).setVisible(true);
            placePoolShadow(graphics, sx, sy, true);
            return;
        }
        if (state === 'building' || state === 'ready') {
            graphics.fillStyle(0xd35400, 1); graphics.fillRect(sx-15, sy+1, 30, 30); graphics.lineStyle(2, 0xe67e22, 1); graphics.strokeRect(sx-15, sy+1, 30, 30); return;
        }
        let c = poolColors[level] || poolColors[1]; let v = 1 + (level * 0.05); 
        graphics.fillStyle(0x7f8c8d, 1); graphics.beginPath(); graphics.moveTo(sx, sy+16); graphics.lineTo(sx+halfWidth*v, sy+32); graphics.lineTo(sx, sy+48); graphics.lineTo(sx-halfWidth*v, sy+32); graphics.closePath(); graphics.fillPath();
        graphics.fillStyle(0x34495e, 1); graphics.beginPath(); graphics.moveTo(sx-halfWidth*v, sy+32); graphics.lineTo(sx, sy+48); graphics.lineTo(sx, sy+56); graphics.lineTo(sx-halfWidth*v, sy+40); graphics.closePath(); graphics.fillPath();
        graphics.fillStyle(0x2c3e50, 1); graphics.beginPath(); graphics.moveTo(sx, sy+48); graphics.lineTo(sx+halfWidth*v, sy+32); graphics.lineTo(sx+halfWidth*v, sy+40); graphics.lineTo(sx, sy+56); graphics.closePath(); graphics.fillPath();
        sy += 12; 
        graphics.fillStyle(c.w, 0.9); graphics.beginPath(); graphics.moveTo(sx, sy); graphics.lineTo(sx+halfWidth*v*0.8, sy+16); graphics.lineTo(sx, sy+32); graphics.lineTo(sx-halfWidth*v*0.8, sy+16); graphics.closePath(); graphics.fillPath();
    }

    function startUpgrade(targetPool, nextLevel) {
        let buildDuration = getBuildTime(nextLevel); let endTime = Date.now() + (buildDuration*1000);
        targetPool.level = nextLevel; targetPool.state = 'building'; targetPool.buildEndTime = endTime; targetPool.totalBuildTime = buildDuration; targetPool.maxOccupants = getCapacity(nextLevel);
        if(targetPool.emitter) targetPool.emitter.stop(); if(targetPool.lvlText) targetPool.lvlText.setVisible(false);
        drawPool(targetPool.graphics, targetPool.screenX, targetPool.screenY, nextLevel, 'building'); startConstructionFx(targetPool);
        targetPool.barBg.setVisible(true); targetPool.barFill.setVisible(true);
        mapData[targetPool.gridY][targetPool.gridX].status = nextLevel; tileViewDirty = true; invalidateRoutes();
        showFloatingText(targetPool.screenX, targetPool.screenY - 40, t('toastBuildStart'), '#f39c12');
    }

    function executeDemolish(targetPool) {
        let refund = Math.floor(getCost(targetPool.level) * 0.4); score += refund; updateUI();
        stopConstructionFx(targetPool);
        if(targetPool.graphics.pxImg) targetPool.graphics.pxImg.destroy(); if(targetPool.graphics.siteImg) targetPool.graphics.siteImg.destroy(); if(targetPool.graphics.shadowImg) targetPool.graphics.shadowImg.destroy(); targetPool.graphics.destroy(); targetPool.barBg.destroy(); targetPool.barFill.destroy(); 
        if(targetPool.emitter) targetPool.emitter.destroy(); 
        if(targetPool.readyIcon) {
            selfRef.tweens.killTweensOf(targetPool.readyIcon); 
            targetPool.readyIcon.destroy();
            targetPool.readyIcon = null;
        }
        if(targetPool.lvlText) targetPool.lvlText.destroy();
        mapData[targetPool.gridY][targetPool.gridX].status = 0; tileViewDirty = true; let pIndex = pools.indexOf(targetPool); if(pIndex > -1) pools.splice(pIndex, 1); invalidateRoutes();
        showFloatingText(targetPool.screenX, targetPool.screenY - 40, t('toastRefund', refund), '#fbc531');
    }

    let initialNpcs = [ { e: '👮', t: 'patrol' }, { e: '🧹', t: 'sweep' }, { e: '🧹', t: 'sweep' }, { e: '👧', t: 'doudou' } ];
    // 冪等（create() 重跑）：先清掉舊 NPC 的 tween / sway / 監聽 / 物件，再清空 townNpcs（保持同一陣列參照）。不碰 doudouBubble（後面才宣告的 let，避免 TDZ）；townNpcs 為空時安全。
    townNpcs.forEach(n => {
        // Phaser 3.60 場景關閉時已銷毀 tween（parent=null），對其 stop()/remove() 會拋錯：不碰 n.tw / n.sway，只 killTweensOf（sway 作用於 n.obj，一併涵蓋），單一 NPC 失敗不中斷其他
        try { if (n.obj) { selfRef.tweens.killTweensOf(n.obj); if (n.obj.off) n.obj.off('pointerdown'); if (n.obj.destroy) n.obj.destroy(); } } catch (e) { console.warn('NPC cleanup failed', e); }
        n.tw = null; n.sway = null;
    });
    townNpcs.length = 0;
    initialNpcs.forEach((n, idx) => {
        let gx = centerGrid + idx, gy = centerGrid - 1; // 出生格不保證可走：autoEnter / invalidateRoutes 的 settleNpcs 會把站在不可走格的 NPC 挪到最近空地（兜兜也走這套）
        let sx = offsetX + (gx - gy) * halfWidth, sy = offsetY + (gx + gy) * halfHeight;
        // 有貼圖：腳踩在磚中心 (sx, sy+16)，origin (0.5,1)；沒有就退回 emoji
        let npcKey = 'px_npc_' + n.t, hasImg = hasPx(selfRef, npcKey);
        let footY = hasImg ? 16 : -20;
        let obj = hasImg
            ? selfRef.add.image(sx, sy + footY, npcKey).setOrigin(0.5, 1).setScale(ART_S).setDepth(gx+gy+0.1)
            : selfRef.add.text(sx, sy + footY, n.e, { fontSize: '24px' }).setOrigin(0.5).setDepth(gx+gy+0.1);
        let npc = { obj: obj, gx: gx, gy: gy, fromGx: gx, fromGy: gy, tw: null, type: n.t, footY: footY, sway: null, idleKey: null, walkKey: null };
        if (n.t === 'doudou') {
            if (hasImg) { npc.idleKey = npcKey; if (hasPx(selfRef, npcKey + '_walk')) npc.walkKey = npcKey + '_walk'; { const hx = Math.round(obj.width * 10 / 44), hy = Math.round(obj.height * 22 / 80), hw = Math.round(obj.width * 24 / 44), hh = Math.round(obj.height * 58 / 80); if (obj.input && obj.input.hitArea && obj.input.hitArea.setTo) { obj.input.hitArea.setTo(hx, hy, hw, hh); obj.input.enabled = true; } else obj.setInteractive(new Phaser.Geom.Rectangle(hx, hy, hw, hh), Phaser.Geom.Rectangle.Contains); } } // v1.0.91：身體範圍小矩形，依貼圖實際尺寸按比例算（x10/44, y22/80, w24/44, h58/80；52x96 時 = 12,26,28,70；本地未縮放座標，與 ART_S 無關）；冪等：物件已有 input（Phaser 3.60 對已有 input 的物件再呼叫 setInteractive 會沿用既有 input 並重新啟用，hitArea 不一定更新）時直接 hitArea.setTo 寫入新尺寸並 enabled=true，否則才首次 setInteractive，重跑後 hit area 必為新尺寸
            else obj.setInteractive();
            obj.off('pointerdown'); obj.on('pointerdown', (p) => doudouTap(p, npc)); // 冪等：不重複綁
        }
        townNpcs.push(npc);
    });

    // DOUDOU_START
    // v1.0.89：兜兜（小孩村民 NPC）。點她冒對話泡泡；建造/放置/搬移/面板/教學期不吃點擊（以建造為優先）。
    let doudouNextT = 0, doudouBubble = null;
    // v1.0.92（Roy 規則，修訂）：建造模式下「點擊所在格是會進預覽 / 建造的空地」→ 兜兜不吞（不冒泡泡、不推進冷卻），讓地圖照常進預覽 / 建造；
    //   點到兜兜但那格不是可建空地（道路 / 建築 / 池 / 未解鎖 / 裝飾…）→ 照舊冒泡泡並吞掉點擊（不觸發升級等）；拆除模式（isBuildMode=false）照舊吞（避免誤拆）。
    //   「可建空地」= 地圖點擊進預覽用的同一個函式 newPoolCandidateAt（pointerup 與 hover 都用它），不另寫判斷；格座標用與 pointerup 相同的等角換算（hoverFrom）。
    //   doudouSwallowT 只在真的吞的那次按壓寫入（綁 downTime）；不吞時 doudouNextT 不動。
    function doudouClickable() { return isGameLoaded && tutorialStep >= 5 && !activeShopItem && !poolPlacing && !isMoveMode && !anyPanelOpen(); }
    // 回傳 false = 不處理（讓地圖照常處理）；'cd' = 冷卻中（吞掉點擊但不冒泡）；'say' = 冒泡泡並吞掉點擊。buildable = 這次點擊所在格是否為可建空地（只在建造模式有意義）
    function doudouDecide(now, buildable) {
        if (!doudouClickable()) return false;
        if (isBuildMode && buildable) return false;
        if (now < doudouNextT) return 'cd';
        doudouNextT = now + 1500; return 'say';
    }
    function doudouPickLine(lang, rnd) {
        let arr = (DOUDOU_LINES[lang] && DOUDOU_LINES[lang].length) ? DOUDOU_LINES[lang] : DOUDOU_LINES.en;
        return arr[Math.min(arr.length - 1, Math.floor(rnd * arr.length))];
    }
    function doudouTap(p, npc) {
        let buildable = false; if (isBuildMode) { const h = hoverFrom(p); buildable = h.x >= 0 && !!newPoolCandidateAt(h); }
        let r = doudouDecide(performance.now(), buildable);
        if (!r) return;
        doudouSwallowT = p.downTime;
        if (r === 'say') doudouSay(npc);
    }
    function doudouHeadY(n) { return n.obj.y - n.obj.displayHeight * n.obj.originY - 6; }
    function doudouSay(n) {
        if (doudouBubble) { if (doudouBubble.tw) doudouBubble.tw.remove(); doudouBubble.destroy(); doudouBubble = null; }
        let txt = selfRef.add.text(0, 0, doudouPickLine(currentLang, Math.random()), { fontFamily: UI_FONT, fontSize: '14px', color: '#5a3a1e', align: 'center', wordWrap: { width: 150 } }).setOrigin(0.5);
        let w = txt.width + 20, h = txt.height + 14, g = selfRef.add.graphics();
        g.fillStyle(0xffffff, 0.96).lineStyle(2, 0xe8c9a0, 1).fillRoundedRect(-w / 2, -h - 7, w, h, 10).strokeRoundedRect(-w / 2, -h - 7, w, h, 10);
        g.fillTriangle(-6, -7, 6, -7, 0, 0);
        txt.setY(-h / 2 - 7);
        let c = selfRef.add.container(n.obj.x, doudouHeadY(n), [g, txt]).setDepth(2400);
        c.setScale(Math.min(1.5, Math.max(1, 1 / selfRef.cameras.main.zoom)));
        c.life = 0; doudouBubble = c;
        c.tw = selfRef.tweens.add({ targets: c, life: 1, duration: 2500, ease: 'Linear',
            onUpdate: () => { c.setPosition(n.obj.x, doudouHeadY(n)); c.setAlpha(c.life < 0.8 ? 1 : (1 - c.life) / 0.2); },
            onComplete: () => { c.tw = null; if (doudouBubble === c) doudouBubble = null; c.destroy(); } });
    }
    // 停著時偶爾「抱兔子輕晃」：角度 -4° ↔ +4° yoyo 共 3 段，結束回 0°（有限 tween，不 repeat:-1）
    function doudouSway(n) {
        if (n.sway || n.tw || !n.obj.visible) return;
        n.obj.setAngle(-4);
        n.sway = selfRef.tweens.add({ targets: n.obj, angle: 4, duration: 230, yoyo: true, repeat: 1, ease: 'Sine.easeInOut',
            onComplete: () => { n.sway = null; n.obj.setAngle(0); } });
    }
    // DOUDOU_END

    // v1.0.69：村民 NPC（townNpcs：燈籠巡邏 'patrol'、掃地 'sweep'）也走同一份避障：guestBlockSet（池格 + 覆蓋格(入口格除外) + 非路裝飾 + 池圖 keepOut）。
    // 每 3 秒只往「可走且 status 0」的正交相鄰格走一步（兩端皆可走的直線不會進入池圖菱形）；深度隨腳點連續更新。
    // 建池/搬池/升級/拆除/整理 後（invalidateRoutes → settleNpcs），站在不可走格（或正走向/走離不可走格）的 NPC 淡出並挪到最近的空地。
    // NPCSTEP_START
    function npcTileOk(x, y, walls) { return tileWalkable(x, y, walls) && mapData[y][x].status === 0; }
    // 從 (gx,gy) 依 moves 順序挑第一個可走的正交相鄰格（兩端皆可走、直線也不進池圖），沒有 → null
    function npcPickStep(gx, gy, walls, moves) {
        for (let m of moves) {
            let nx = gx + m.x, ny = gy + m.y;
            if (!npcTileOk(nx, ny, walls)) continue;
            let A = tileToScreen({ x: gx, y: gy }), B = tileToScreen({ x: nx, y: ny });
            if (!segmentWalkable(A.x, A.y, B.x, B.y, walls, null)) continue;
            return { x: nx, y: ny };
        }
        return null;
    }
    // 離 (gx,gy) 最近的可站格（環由近到遠，同環依曼哈頓距離、y、x；最遠 8 環），沒有 → null
    function npcFindSpot(gx, gy, walls) {
        for (let r = 0; r <= 8; r++) {
            let cells = [];
            for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && npcTileOk(gx + dx, gy + dy, walls)) cells.push({ x: gx + dx, y: gy + dy, m: Math.abs(dx) + Math.abs(dy) });
            cells.sort((a, b) => (a.m - b.m) || (a.y - b.y) || (a.x - b.x));
            if (cells.length) return cells[0];
        }
        return null;
    }
    // NPCSTEP_END
    function npcDepth(n) { return Math.max(0, (n.obj.y - n.footY - offsetY) / halfHeight) + WALK_DEPTH_OFF; }
    function settleNpcs() {
        if (!townNpcs.length) return;
        let walls = guestBlockSet();
        townNpcs.forEach(n => {
            let curOk = npcTileOk(n.gx, n.gy, walls), fromOk = !n.tw || npcTileOk(n.fromGx, n.fromGy, walls);
            if (curOk && fromOk) return;
            if (n.tw) { n.tw.stop(); n.tw = null; }
            if (n.sway) { n.sway.stop(); n.sway = null; n.obj.setAngle(0); }
            if (n.idleKey) n.obj.setTexture(n.idleKey);
            let best = npcFindSpot(n.gx, n.gy, walls);
            if (!best) { n.obj.setVisible(false); return; } // 找不到空地：先隱藏（之後有空地時下一次 settle 會再找）
            n.gx = best.x; n.gy = best.y; n.fromGx = best.x; n.fromGy = best.y;
            let sx = offsetX + (best.x - best.y) * halfWidth, sy = offsetY + (best.x + best.y) * halfHeight;
            n.obj.setPosition(sx, sy + n.footY).setDepth(npcDepth(n)).setVisible(true).setAlpha(0);
            selfRef.tweens.add({ targets: n.obj, alpha: 1, duration: 450 });
        });
    }
    this.time.addEvent({ delay: 3000, loop: true, callback: () => {
        if(!isGameLoaded) return;
        let walls = guestBlockSet();
        townNpcs.forEach(n => {
            if (n.tw || n.sway || !n.obj.visible) return;
            if (Math.random() < 0.5) { if (n.type === 'doudou' && Math.random() < 0.45) doudouSway(n); return; } // v1.0.72：村民每次只有一半機率動，減少畫面「不停移動」；兜兜停著時約 22% 機率抱兔子輕晃
            let moves = [ {x:0,y:-1}, {x:0,y:1}, {x:-1,y:0}, {x:1,y:0} ];
            Phaser.Utils.Array.Shuffle(moves);
            let st = npcPickStep(n.gx, n.gy, walls, moves);
            if (st) {
                let nx = st.x, ny = st.y;
                n.fromGx = n.gx; n.fromGy = n.gy; n.gx = nx; n.gy = ny;
                let nsx = offsetX + (nx - ny) * halfWidth; let nsy = offsetY + (nx + ny) * halfHeight;
                n.tw = selfRef.tweens.add({ targets: n.obj, x: nsx, y: nsy + n.footY, duration: 1000, onUpdate: (tw) => { n.obj.setDepth(npcDepth(n)); if (n.walkKey) { let k = (((tw.progress * 4) | 0) & 1) ? n.idleKey : n.walkKey; if (n.obj.texture.key !== k) n.obj.setTexture(k); } }, onComplete: () => { n.tw = null; n.fromGx = n.gx; n.fromGy = n.gy; n.obj.setDepth(npcDepth(n)); if (n.idleKey) n.obj.setTexture(n.idleKey); } });
                if (userSettings.vfx && Math.random() < 0.3) { showFloatingText(nsx, nsy-40, n.type==='sweep'?'✨':(n.type==='doudou'?'🎀':'👀'), '#fff', '14px', false); }
            }
        });
    }});

    spawnTimerEvent = this.time.addEvent({ delay: 1500, callback: () => {
        if(!isGameLoaded) return;
        if (!yokaiDatabase.length) return; // v1.0.94 r2：資料庫為空 → 沒有客人可生（委託端也不會抽依賴客人的類型）
        let nowT = Date.now();
        // v1.0.72：只挑「active（升級/拆除排隊中不算）、未滿（occupants+reserved < max）」的池；不限制在途人數，避免長步行路線讓空位閒置、線上收入下降。
        // 走動妖怪減少改靠泡湯拉長（同池客人吞吐降為 10/22）與村民 50% 移動機率。
        let availablePools = pools.filter(p => p.state === 'active' && (p.occupants + p.reserved) < p.maxOccupants && !(p.spawnFailUntil && nowT < p.spawnFailUntil));
        if (availablePools.length === 0) return; 
        let targetPool = Phaser.Utils.Array.GetRandom(availablePools);
        // Start from a walkable tile on the same island as the pool (findPath can't cross ocean)
        let startTile = getIslandStart(targetPool); // reverse BFS, verified walkable; null if enclosed (cached 10s)
        if (!startTile) return;
        let pathIn = startTile.path, spawnEpoch = routeEpoch;
        
        // v1.0.94：點心台備貨 = 某妖怪的最愛 → 該妖怪權重 2（機率最多為原本的 2 倍）；沒備貨＝原本的均勻隨機
        let dbEntry = pickWeighted(yokaiDatabase, guestWeights(yokaiDatabase, snackStockToday()), Math.random());
        if (!dbEntry) return;
        if (!dbEntry.unlocked) {
            dbEntry.unlocked = true;
            let unlockUI = selfRef.add.text(0, 0, t('msgUnlock') + dbEntry.emoji, { fontFamily: UI_FONT, fontStyle: 'bold', fontSize: '24px', fill: '#f6c453', stroke: '#1a0f08', strokeThickness: 4, backgroundColor: 'rgba(21,26,51,0.9)', padding: 10, align: 'center', wordWrap: { width: Math.floor(selfRef.scale.width * 0.9) } }).setOrigin(0.5).setDepth(2000);
            placeFixed(unlockUI, selfRef.scale.width / 2, 100);
            selfRef.tweens.add({ targets: unlockUI, y: unlockUI.y - 50 / selfRef.cameras.main.zoom, alpha: 0, duration: 3000, delay: 1000, onComplete: () => unlockUI.destroy() });
        }

        targetPool.reserved++; 
        let startSx = offsetX + (startTile.x - startTile.y) * halfWidth; let startSy = offsetY + (startTile.x + startTile.y) * halfHeight;
        let apr = valleyApproach(startTile, guestBlockSet()), aprX = apr ? apr.x : 0, aprY = apr ? apr.y : 0, aprLen = apr ? apr.len : 0; // v1.0.79：從山谷道走進來（apr 是共用物件 → 先取值）
        
        let yokaiTex = texOr(selfRef, 'px_' + dbEntry.key, dbEntry.key);
        let yokai = selfRef.add.sprite(apr ? aprX : startSx, apr ? aprY : startSy + GUEST_FOOT_Y, yokaiTex).setOrigin(0.5, 1).setDepth(startTile.x+startTile.y+WALK_DEPTH_OFF); 
        if (yokaiTex !== dbEntry.key) yokai.setScale(ART_S); else yokai.setScale(1); // px 貼圖為 2x；程序貼圖維持 scale 1

        const yokaiAlpha = dbEntry.id === 3 ? 0.7 : 1;
        if (dbEntry.id === 3) yokai.setAlpha(0.7);
        if (apr) yokai.setAlpha(0);
        if (yokaiTex !== dbEntry.key) makeYokaiRig(selfRef, yokai, dbEntry.id, yokaiTex); // 有部件美術的妖怪（目前只有 id 0）走骨架動畫；其餘 null

        const onArrive = function() {
                targetPool.reserved--; targetPool.occupants++;
                const soakMs = SOAK_MS_BASE + Math.floor((Math.random() * 2 - 1) * SOAK_MS_JITTER); // 17000–23000ms
                
                let affectionBubble = null;
                // v1.0.61：機率減半（0.20→0.10）；教學第 3 步（serve）若場上沒有可見的請求泡泡就必出一個
                let reqChance = 0.10 * GUEST_YIELD_MULT; // v1.0.72：客人變少 2.2 倍 → 泡泡機率同比提高（每分鐘泡泡數與舊版相近）
                if (tutorialStep === 2 && !liveBubbles.some(b => b.active && b.visible)) reqChance = 1.0;
                if(Math.random() < reqChance) { 
                    // v1.0.94：4 種點心；40% 直接是這隻妖怪的最愛，其餘隨機（所以有時也會剛好撞到最愛）。點對 ❤️+2、否則 ❤️+1
                    let fav = yokaiFavorite(dbEntry), snackIdx = pickBubbleSnack(dbEntry, Math.random(), Math.random());
                    // v1.0.61：無白底，改柔和深色陰影 + 輕微上下晃；點擊範圍用明確放大的 hit Rectangle（44x44）
                    affectionBubble = selfRef.add.text(targetPool.screenX, targetPool.screenY - 50, SNACKS[snackIdx].emoji, {fontSize:'24px', padding:{x:5,y:5}}).setOrigin(0.5).setDepth(2000);
                    affectionBubble.setShadow(0, 2, 'rgba(0,0,0,0.55)', 4, false, true);
                    affectionBubble.setInteractive(new Phaser.Geom.Rectangle(affectionBubble.width / 2 - 22, affectionBubble.height / 2 - 22, 44, 44), Phaser.Geom.Rectangle.Contains);
                    { let bub = affectionBubble, bobTw = selfRef.tweens.add({ targets: bub, y: bub.y - 3, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
                      bub.once('destroy', () => { if (bobTw) bobTw.remove(); }); }
                    liveBubbles = liveBubbles.filter(b => b.active); liveBubbles.push(affectionBubble);
                    let bubbleUsed = false; // 冪等：同一個泡泡只算一次（連點 / 同幀重複事件）
                    affectionBubble.on('pointerdown', () => {
                        if (bubbleUsed) return; bubbleUsed = true;
                        holdOp(() => { // 一次操作 = 同一個時間戳 + 只存一次：同步、好感、最愛、入隊、委託計數全部做完才存
                        questsSync();
                        affectionBubble.setVisible(false);
                        let sr = snackReward(dbEntry, snackIdx), hit = sr.hit;
                        dbEntry.affection += sr.affection; score += 50; updateUI(); 
                        showFloatingText(targetPool.screenX, targetPool.screenY - 60, hit ? '❤️❤️' : '❤️', '#ff7675'); 
                        if (hit) {
                            questBumpT('snack', 1);
                            if (!dbEntry.favKnown) { dbEntry.favKnown = true; showFloatingText(selfRef.scale.width / 2, 120, t('toastFavFound', dbEntry.name[currentLang], SNACKS[fav].emoji + SNACKS[fav].name[currentLang]), '#ff9fb2', '20px', true); }
                            else showFloatingText(targetPool.screenX, targetPool.screenY - 80, t('toastSnackHit'), '#ff9fb2', '16px');
                        }
                        
                        if (dbEntry.affection >= 3 && !ownedYokais.find(y => y.id === dbEntry.id)) {
                            ownedYokais.push({ ...dbEntry, level: 1, state: 'idle' });
                            selfRef.cameras.main.flash(300, 255, 255, 100, 0.4);
                            showFloatingText(selfRef.scale.width/2, 150, `🎉 ${dbEntry.name[currentLang]}！`, '#f1c40f', '28px', true);
                        }
                        saveGameData(true); // 好感、最愛、委託計數、入隊都更新完才存「一次」（holdOp 結束時寫入）
                        });
                        selfRef.time.delayedCall(50, () => { if(affectionBubble) { affectionBubble.destroy(); affectionBubble = null; } });
                    });
                    selfRef.time.delayedCall(Math.min(8000, soakMs - 3000), () => { if(affectionBubble && affectionBubble.active) { affectionBubble.destroy(); affectionBubble = null; } });
                }

                // v1.0.60：泡湯享受姿態（取代縮放）：沉入水面的 _bath 精靈 + 水線 + 漣漪 + 慢速上下晃/左右搖
                // v1.0.69：泡湯者完全在池圖「水面菱形」內：水面中心 = 池格中心 (screenX, screenY+16)，菱形寬 artW = POOL_VIS_TILES 格、半高 artW/4；
                // 身寬縮到池圖寬的 BATH_W_FRAC(0.47)；多隻依 BATH_SLOTS 在菱形內錯開；底部略低於水線並用 setCrop 裁掉水線以下，再由 bathWater 水線橢圓蓋住切口；
                // 深度只比自己池圖(+0.1)高一點(+0.15)，所以更靠前的鄰池/客人一定蓋得住它。
                let artW = POOL_VIS_TILES * 64, artHalfW = artW / 2, artHalfH = artW / 4;
                let slots = targetPool.bathSlots = targetPool.bathSlots || [], slotIdx = 0;
                while (slotIdx < BATH_SLOTS.length && slots[slotIdx]) slotIdx++;
                let slot = BATH_SLOTS[slotIdx] || [(Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5];
                if (slotIdx < BATH_SLOTS.length) slots[slotIdx] = true;
                let bx = targetPool.screenX + slot[0] * artHalfW + (Math.random() - 0.5) * 3, waterY = targetPool.screenY + 16 + slot[1] * artHalfH + (Math.random() - 0.5) * 2;
                let bathKey = 'px_' + dbEntry.key + '_bath', hasBath = hasPx(selfRef, bathKey);
                let bd = targetPool.depthLevel + 0.15;
                let bW = BATH_W_FRAC * artW, visFrac = hasBath ? 0.94 : 0.6, bsc;
                if (hasBath) { yokai.setTexture(bathKey); }
                let fw = yokai.frame.width, fh = yokai.frame.height;
                bsc = Math.max(0.15, Math.min(bW / fw, 0.75 * artW / (fh * visFrac)));
                yokai.setScale(bsc); yokai.setCrop(0, 0, fw, Math.floor(fh * visFrac));
                let baseY = waterY + 2 + fh * (1 - visFrac) * bsc;
                yokai.setDepth(bd).setAngle(0);
                let waterImg = selfRef.add.image(bx, waterY + 1, 'bathWater').setScale(bW * 1.12 / 60, 1).setDepth(bd + 0.01).setAlpha(0.9);
                let ringK = bW / 50;
                let ringImg = selfRef.add.image(bx, waterY + 1, 'bathRing').setScale(ringK).setDepth(bd - 0.02).setAlpha(0).setVisible(!!userSettings.vfx);
                let ph = Math.random(), bathTw = [];
                let cleanBath = () => {
                    bathTw.forEach(tw => { if (tw) tw.remove(); }); bathTw = [];
                    waterImg.destroy(); ringImg.destroy();
                    if (targetPool.bathObjs) { let bi = targetPool.bathObjs.indexOf(bathObj); if (bi >= 0) targetPool.bathObjs.splice(bi, 1); }
                    if (slotIdx < BATH_SLOTS.length && targetPool.bathSlots) targetPool.bathSlots[slotIdx] = false;
                    if (yokai.active) { yokai.setAngle(0).setCrop(); yokai.setTexture(yokaiTex).setScale(yokaiTex !== dbEntry.key ? ART_S : 1); }
                    targetPool.bathers = Math.max(0, (targetPool.bathers || 0) - 1);
                };
                targetPool.bathers = (targetPool.bathers || 0) + 1;
                let bathing = false, slideTw = null;
                const startBobbing = () => {
                    bathing = true;
                    bathTw.push(selfRef.tweens.add({ targets: yokai, y: baseY - 1.5, duration: 1250, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: ph * 1250 }));
                    yokai.setAngle(-2 + ph * 4);
                    bathTw.push(selfRef.tweens.add({ targets: yokai, angle: ph < 0.5 ? 2 : -2, duration: 1800 + ph * 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
                    ringImg.setScale(ringK * 0.7);
                    if (userSettings.vfx) bathTw.push(selfRef.tweens.add({ targets: ringImg, scaleX: ringK * 1.15, scaleY: ringK * 1.15, alpha: { from: 0.55, to: 0 }, duration: 2200, repeat: -1, delay: ph * 1500, ease: 'Sine.easeOut' }));
                };
                // v1.0.66：溫泉池被搬移 → 泡湯中的客人連同水面/漣漪一起平移到新位置（重建晃動 tween，因為 tween 端點是絕對座標）
                const bathObj = { shift: (dx, dy, dd) => {
                    if (!yokai.active || !waterImg.active) return;
                    bathTw.forEach(tw => { if (tw) tw.remove(); }); bathTw = [];
                    if (slideTw) { slideTw.stop(); slideTw = null; }
                    selfRef.tweens.killTweensOf(ringImg);
                    bx += dx; waterY += dy; baseY += dy;
                    yokai.setPosition(bx, baseY).setDepth(yokai.depth + dd); waterImg.setPosition(bx, waterY + 1).setDepth(waterImg.depth + dd); ringImg.setPosition(bx, waterY + 1).setDepth(ringImg.depth + dd);
                    startBobbing();
                } };
                (targetPool.bathObjs = targetPool.bathObjs || []).push(bathObj);
                slideTw = selfRef.tweens.add({
                    targets: yokai, x: bx, y: baseY, duration: 500, ease: 'Sine.easeOut',
                    onComplete: () => {
                        slideTw = null;
                        if (!yokai.active || !waterImg.active || bathing) return;
                        startBobbing();
                    }
                });
                selfRef.tweens.add({
                    targets: waterImg, alpha: 0.9, duration: soakMs, // 計時用：泡湯 17–23 秒後離場
                    onComplete: function onBathEnd() {
                        // v1.0.70：池正被拿起預覽時，泡湯者跟著預覽位置走——離場延後到放下/取消（座標回到正式格）後再做，絕不從預覽位置直接補間回舊入口
                        if (targetPool.moving && pools.indexOf(targetPool) >= 0) { selfRef.tweens.add({ targets: waterImg, alpha: 0.9, duration: 250, onComplete: onBathEnd }); return; }
                        const waterX = waterImg.x, waterCY = waterImg.y - 1; // 水面中心（cleanBath 會銷毀 waterImg；yokai.y 含身體偏移，不拿來判斷）
                        cleanBath();
                        if (affectionBubble && affectionBubble.active) { affectionBubble.destroy(); affectionBubble = null; }
                        targetPool.occupants--; 
                        if (targetPool.state === 'waiting_upgrade' && targetPool.occupants === 0 && targetPool.reserved === 0) { startUpgrade(targetPool, targetPool.nextLevel); }
                        else if (targetPool.state === 'waiting_demolish' && targetPool.occupants === 0 && targetPool.reserved === 0) { executeDemolish(targetPool); }
                        
                        let envBonus = 0; let searchRadius = 2; 
                        decors.forEach(d => {
                            let dist = Math.max(Math.abs(d.gx - targetPool.gridX), Math.abs(d.gy - targetPool.gridY));
                            if (dist <= searchRadius) {
                                let itemDef = itemDatabase.find(i => i.id === d.itemId);
                                if (itemDef) { if (itemDef.type === 'ART') envBonus += 0.05; else if (itemDef.type === 'SPECIAL') envBonus += 0.15; }
                            }
                        });
                        
                        envBonus = Math.min(envBonus, 0.50);
                        // SSR trait bonus: owned SSR yokai passively boost pool yield
                        let ssrBonus = springBonusTotal(ownedYokais); // v1.0.94：改讀 data.js 的 springBonus 欄位（0.15/0.20/0.25，上限 0.60，與舊版相同）
                        let totalBonus = Math.min(envBonus + ssrBonus, 0.90);
                        let baseYield = getYield(targetPool.level); let finalYield = Math.floor(baseYield * (1 + totalBonus) * GUEST_YIELD_MULT); // v1.0.72：× 2.2 補償泡湯變長；popup / score / exp 都用這個入帳值

                        score += finalYield; selfRef.addExp(Math.floor(finalYield * 0.1));

                        let popupText = '+' + finalYield; let popupColor = '#ffeaa7'; let popupSize = '18px';
                        if (totalBonus > 0) { popupText += ` (+${Math.floor(totalBonus * 100)}%)`; popupColor = ssrBonus > 0 ? '#f1c40f' : '#55efc4'; popupSize = '20px'; }
                        
                        showFloatingText(targetPool.screenX, targetPool.screenY - 40, popupText, popupColor, popupSize);

                        questStats.yokaiServed++; selfRef.checkQuests(); holdOp(() => { questBumpT('serve', 1); questBumpT('acorn', finalYield); }); 
                        // v1.0.66：離場沿避障路線走回出口（池格為允許起點），路線被擋/無路就原地淡出，絕不穿越溫泉池
                        const fadeAway = (up) => {
            if (!yokai.active) return;
            // v1.0.79：正常離場（up）→ 沿山谷道走回 valley.out 再淡出（直線同進場；走不通就原地淡出）
            let outA = up ? valleyApproach(startTile, guestBlockSet()) : null;
            if (outA) {
                const ox = outA.x, oy = outA.y, len = Math.hypot(ox - yokai.x, oy - yokai.y);
                yokai.setFlipX(ox < yokai.x);
                selfRef.tweens.add({ targets: yokai, x: ox, y: oy, duration: Math.max(200, len / (35.78 / 0.35) * 1000), ease: 'Linear',
                    onUpdate: () => { yokai.setDepth(Math.max(0, (yokai.y - GUEST_FOOT_Y - offsetY) / halfHeight) + WALK_DEPTH_OFF); },
                    onComplete: () => yokai.destroy() });
                selfRef.tweens.add({ targets: yokai, alpha: 0, duration: Math.max(150, len / (35.78 / 0.35) * 500), delay: Math.max(50, len / (35.78 / 0.35) * 500) });
                return;
            }
            selfRef.tweens.add({ targets: yokai, y: yokai.y - (up ? 30 : 0), alpha: 0, duration: up ? 900 : 500, onComplete: () => yokai.destroy() });
        };
                        // v1.0.69：先從水中滑到入口格（深度隨腳點連續變化），再由入口格沿避障路線走回出口；沒有進出格 → 原地淡出
                        try {
                            let acc = poolAccessTile(targetPool);
                            if (!acc || !yokai.active) { fadeAway(false); return; }
                            // v1.0.70：滑出的起點必須在本池正式格的水面菱形內，否則（預覽殘留等）原地淡出，不補間穿越其他池
                            if (!inPoolDiamond(waterX, waterCY, targetPool.gridX, targetPool.gridY, offsetX, offsetY, halfWidth, halfHeight)) { fadeAway(false); return; }
                            let A = tileToScreen(acc);
                            selfRef.tweens.add({ targets: yokai, x: A.x, y: A.y, duration: 380, ease: 'Sine.easeInOut',
                                onUpdate: () => yokai.setDepth(Math.max(0, (yokai.y - GUEST_FOOT_Y - offsetY) / halfHeight) + WALK_DEPTH_OFF),
                                onComplete: () => {
                                    if (!yokai.active) return;
                                    try { repathGuest(yokai, { x: yokai.x, y: yokai.y }, () => fadeAway(true), { pool: targetPool, exit: { x: startTile.x, y: startTile.y }, onFail: () => fadeAway(false) }); }
                                    catch (e) { fadeAway(false); }
                                } });
                        } catch (e) { fadeAway(false); }
                    }
                });
        };
        // v1.0.65：行走中路被新建物堵死且無路可繞 → 釋放預約、淡出離場（不穿越）；並補做排隊中的升級/拆除
        const onWalkFail = function() {
            targetPool.reserved = Math.max(0, targetPool.reserved - 1);
            if (yokai.active) selfRef.tweens.add({ targets: yokai, alpha: 0, duration: 400, onComplete: () => yokai.destroy() });
            if (targetPool.occupants === 0 && targetPool.reserved === 0) {
                if (targetPool.state === 'waiting_upgrade') startUpgrade(targetPool, targetPool.nextLevel);
                else if (targetPool.state === 'waiting_demolish') executeDemolish(targetPool);
            }
        };
        // v1.0.64：自然行走（對角 + 拉直 + Catmull-Rom + 等速）；任何失敗退回舊的逐格 tween 行為
        // v1.0.79：先從山谷道（valley.out）直線走到起點格（淡入），到了才開始避障路線；期間若建物變動（routeEpoch）→ 到站時重算路線 / 起點格被佔就放棄（釋放預約並淡出）。
        const beginWalk = function() {
        if (!yokai.active) return;
        if (spawnEpoch !== routeEpoch) {
            let walls0 = guestBlockSet(), acc0 = poolAccessTile(targetPool), p0 = tileWalkable(startTile.x, startTile.y, walls0) && acc0 ? findGuestPath(startTile.x, startTile.y, acc0.x, acc0.y, walls0) : null;
            if (!p0) { onWalkFail(); return; }
            pathIn = p0;
        }
        let walked = false;
        try {
            let walls = guestBlockSet();
            let route = buildGuestRoute(pathIn, walls);
            if (route) { startGuestWalk(yokai, route, onArrive, { pool: targetPool, onFail: onWalkFail }); walked = true; }
        } catch (e) { walked = false; if (yokai.active) { let p0 = pathIn[0]; yokai.setPosition(offsetX + (p0.x - p0.y) * halfWidth, offsetY + (p0.x + p0.y) * halfHeight + GUEST_FOOT_Y); } }
        if (!walked) {
            // v1.0.69：逐格退路也要避障——每一步先確認下一格仍可走（池/覆蓋格/裝飾可能剛蓋好），不行就從目前位置重新找路；步間深度隨腳點連續更新
            let step = (i) => {
                if (!yokai.active) return;
                if (i >= pathIn.length) { onArrive(); return; }
                let walls = guestBlockSet(), nx = pathIn[i].x, ny = pathIn[i].y;
                if (!tileWalkable(nx, ny, walls) || (i > 1 && !segmentWalkable(yokai.x, yokai.y, tileToScreen(pathIn[i]).x, tileToScreen(pathIn[i]).y, walls, null))) {
                    repathGuest(yokai, { x: yokai.x, y: yokai.y }, onArrive, { pool: targetPool, onFail: onWalkFail });
                    return;
                }
                let T = tileToScreen(pathIn[i]);
                selfRef.tweens.add({ targets: yokai, x: T.x, y: T.y, duration: 350, ease: 'Linear',
                    onUpdate: () => yokai.setDepth(Math.max(0, (yokai.y - GUEST_FOOT_Y - offsetY) / halfHeight) + WALK_DEPTH_OFF),
                    onComplete: () => step(i + 1) });
            };
            step(1);
        }
        };
        if (apr) {
            const A0 = { x: aprX, y: aprY }, B0 = { x: startSx, y: startSy + GUEST_FOOT_Y }, SPD = 35.78 / 0.35; // px/秒（同行走標稱速度）
            selfRef.tweens.add({ targets: yokai, x: B0.x, y: B0.y, alpha: yokaiAlpha, duration: Math.max(200, aprLen / SPD * 1000), ease: 'Linear',
                onStart: () => { yokai.setFlipX(B0.x < A0.x); },
                onUpdate: () => yokai.setDepth(Math.max(0, (yokai.y - GUEST_FOOT_Y - offsetY) / halfHeight) + WALK_DEPTH_OFF),
                onComplete: () => { if (yokai.active) { yokai.setPosition(B0.x, B0.y).setAlpha(yokaiAlpha); beginWalk(); } } });
        } else beginWalk();
    }, loop: true });

    // 泡湯氛圍：蒸氣團 / ♨♥♪ 飄字 / 嘆息泡泡（物件池重用，數量有上限）
    for (let i = 0; i < 16; i++) bathWisps.push(this.add.image(0, 0, 'bathWisp').setVisible(false).setActive(false));
    for (let i = 0; i < 6; i++) bathTexts.push(this.add.text(0, 0, '', { fontFamily: UI_FONT, fontSize: '16px', fontStyle: 'bold', fill: '#fff', stroke: '#6b3a2a', strokeThickness: 3, padding: { x: 4, y: 2 } }).setShadow(0, 2, 'rgba(0,0,0,0.4)', 3, false, true).setOrigin(0.5).setVisible(false).setActive(false));
    this.time.addEvent({ delay: 650, loop: true, callback: () => {
        if (!isGameLoaded) return;
        if (!userSettings.vfx) return; // v1.0.61：特效關閉時不產生泡湯蒸氣/飄字
        for (let i = 0; i < pools.length; i++) {
            let pl = pools[i]; if (!pl.bathers) continue;
            if (Math.random() < 0.7) {
                let w = bathWisps.find(o => !o.active);
                if (w) {
                    w.setActive(true).setVisible(true).setPosition(pl.screenX + (Math.random() - 0.5) * 36, pl.screenY + 14).setScale(0.5 + Math.random() * 0.4).setAlpha(0.7).setDepth(pl.depthLevel + 0.4);
                    this.tweens.add({ targets: w, y: w.y - 38 - Math.random() * 18, x: w.x + (Math.random() - 0.5) * 20, scale: w.scale * 1.7, alpha: 0, duration: 2200 + Math.random() * 800, ease: 'Sine.easeOut', onComplete: () => w.setActive(false).setVisible(false) });
                }
            }
            let r = Math.random(), tx = r < 0.08 ? ['♨', '♥', '「～♪」'][(Math.random() * 3) | 0] : r < 0.11 ? t(Math.random() < 0.5 ? 'bathSigh1' : 'bathSigh2') : null;
            if (tx) {
                let o = bathTexts.find(q => !q.active);
                if (o) {
                    let sigh = r >= 0.08;
                    o.setText(tx).setBackgroundColor('').setColor(tx === '♥' ? '#ff8fb0' : (sigh ? '#fff6e0' : '#ffffff')).setStroke(sigh ? '#4a2a18' : '#6b3a2a', 3).setShadow(0, 2, 'rgba(0,0,0,0.4)', 3, false, true);
                    o.setActive(true).setVisible(true).setAlpha(1).setPosition(pl.screenX + (Math.random() - 0.5) * 24, pl.screenY - 28).setDepth(2000);
                    this.tweens.add({ targets: o, y: o.y - 34, alpha: 0, duration: 1800, delay: 300, ease: 'Sine.easeOut', onComplete: () => o.setActive(false).setVisible(false) });
                }
            }
        }
    }});

    // These Phaser buttons are kept invisible — their handlers are called via window.GameAPI
    let btnShopUI = this.add.text(-9999, -9999, t('btnShop'), { fontSize:'18px' }).setInteractive().setDepth(1000).setScrollFactor(0).setVisible(false);
    btnShopUI.on('pointerdown', () => { if(isGameLoaded) openShop(); });

    let btnRosterUI = this.add.text(-9999, -9999, '🎒', { fontSize:'18px' }).setInteractive().setDepth(1000).setScrollFactor(0).setVisible(false);
    btnRosterUI.on('pointerdown', () => { if(isGameLoaded) openRoster(); });

    let btnFriend = this.add.text(-9999, -9999, '🤝', { fontSize:'18px' }).setInteractive().setDepth(1000).setScrollFactor(0).setVisible(false);
    let friendCooldown = 0;
    btnFriend.on('pointerdown', () => {
        if(!isGameLoaded) return;
        if(friendCooldown<=0) {
            let assistExp = Math.max(1, playerLevel + Math.floor(Math.random()*3) - 1) * 30;
            selfRef.addExp(assistExp); selfRef.cameras.main.fadeOut(200,0,0,0);
            selfRef.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
                showFloatingText(selfRef.scale.width/2, selfRef.scale.height/2, `🤝\n+${assistExp} EXP`, '#55efc4', '24px', true); selfRef.cameras.main.fadeIn(300,0,0,0);
            });
            friendCooldown = 45; btnFriend.setText(t('secShort', friendCooldown));
        }
    });
    this.time.addEvent({ delay: 1000, loop: true, callback: () => { if(friendCooldown>0){ friendCooldown--; if(friendCooldown<=0) btnFriend.setText('🤝'); else btnFriend.setText(t('secShort', friendCooldown)); } }});

    // ── 離線收益 ───────────────────────────────────────────────────
    // 估算公式（elapsedSec 已限制在 8 小時內）：
    //   v1.0.72：一位客人佔用池子約 22 秒（泡湯平均 20s + 走路約 2s；舊版 8+2=10s）
    //   每池客人/秒 = maxOccupants / 22；全島客人出生上限 = 1 / 1.5s（spawn tick）
    //   客人/秒 = min(Σ池子客人/秒, 1/1.5)；收益/客 = getYield(level) × (1 + 環境加成 + SSR 加成) × GUEST_YIELD_MULT(2.2)
    //   注意：吞吐下降後（客人/秒 為舊版 10/22），SPAWN_CAP 較少觸頂——池數約 3.3 倍才會碰到上限（舊版約 1.5 倍），
    //   上限作用變成只在超大島才生效；並且因為每客收益 ×2.2，觸頂時的收益上限等同比例放大（每客 ×2.2、客數 ×10/22）。
    //   離線收益 = 線上估算 × 50% × elapsedSec（沿用線上的加成上限：環境 50%、SSR 60%、合計 90%）
    function calcOfflineEarnings(elapsedSec) {
        const CYCLE_SEC = SOAK_MS_BASE / 1000 + WALK_SEC_EST, SPAWN_CAP = 1 / 1.5, OFFLINE_RATE = 0.5;
        let active = pools.filter(p => p.state === 'active');
        if (active.length === 0) return 0;
        let ssrBonus = springBonusTotal(ownedYokais);
        let rawRate = 0, guestRate = 0;
        active.forEach(p => {
            let envBonus = 0;
            decors.forEach(d => {
                if (Math.max(Math.abs(d.gx - p.gridX), Math.abs(d.gy - p.gridY)) <= 2) {
                    let def = itemDatabase.find(i => i.id === d.itemId);
                    if (def) { if (def.type === 'ART') envBonus += 0.05; else if (def.type === 'SPECIAL') envBonus += 0.15; }
                }
            });
            let bonus = Math.min(Math.min(envBonus, 0.50) + ssrBonus, 0.90);
            let g = p.maxOccupants / CYCLE_SEC;
            guestRate += g; rawRate += g * Math.floor(getYield(p.level) * (1 + bonus) * GUEST_YIELD_MULT);
        });
        let scale = Math.min(1, SPAWN_CAP / guestRate); // 出生速率上限
        return Math.floor(rawRate * scale * OFFLINE_RATE * elapsedSec);
    }
    function prepareOffline() {
        let sec = offlineElapsedSec; offlineElapsedSec = 0;
        if (!(sec >= 60)) return; // 小於 60 秒或時鐘倒退
        let earned = calcOfflineEarnings(sec);
        if (earned <= 0) return;
        score += earned; updateUI();
        pendingOffline = { sec, earned };
    }
    let offlineReadyAt = 0;
    function isOtherModalOpen() {
        let vis = id => { let e = document.getElementById(id); return e && e.style.display !== 'none'; };
        return vis('login-modal') || vis('gacha-modal') || anyPanelOpen();
    }
    function tryShowOffline() {
        if (pendingOffline && performance.now() >= offlineReadyAt && !isOtherModalOpen()) showPendingOffline();
    }
    // HUD 在歡迎回來 / 登入彈窗開啟或排隊中時不可操作
    function hudBlocked() {
        let vis = id => { let e = document.getElementById(id); return e && e.style.display !== 'none'; };
        return !!pendingOffline || vis('offline-modal') || vis('login-modal');
    }
    function showPendingOffline() {
        if (!pendingOffline) return;
        if (isOtherModalOpen()) return; // 排隊，等其他視窗關閉
        let { sec, earned } = pendingOffline; pendingOffline = null;
        curOffline = { earned: earned, doubled: false }; refreshOfflineAd();
        let set = (id, v) => { let el = document.getElementById(id); if (el) el.textContent = v; };
        set('offline-modal-title', t('offlineTitle')); set('offline-away-lbl', t('offlineAway')); set('offline-earned-lbl', t('offlineEarned')); set('offline-ok-btn', t('offlineOk'));
        set('offline-away', t('durHM', Math.floor(sec / 3600), Math.floor((sec % 3600) / 60)));
        set('offline-earned', earned);
        if (selfRef.cancelPlacementAll) selfRef.cancelPlacementAll();
        document.getElementById('offline-modal').style.display = 'flex';
    }

    // ── 每日登入系統 ───────────────────────────────────────────────
    function checkDailyLogin() {
        let today = new Date().toDateString();
        if (lastLoginDate === today) return false; // 今天已登入
        let yesterday = new Date(Date.now() - 86400000).toDateString();
        loginStreak = (lastLoginDate === yesterday) ? loginStreak + 1 : 1;
        lastLoginDate = today;
        selfRef.time.delayedCall(800, () => showLoginPanel());
        return true;
    }

    function showLoginPanel() {
        let el = document.getElementById('login-modal');
        if (!el) return;
        let day = ((loginStreak - 1) % 7); // 0-based index into loginRewardTable
        let reward = loginRewardTable[day];
        // 建立7天格
        let grid = document.getElementById('login-day-grid');
        grid.innerHTML = '';
        for (let i = 0; i < 7; i++) {
            let r = loginRewardTable[i];
            let box = document.createElement('div');
            let isCurrent = i === day;
            let isPast = i < day;
            box.className = 'login-day-box' + (isCurrent ? ' today' : '') + (isPast ? ' claimed' : '');
            box.innerHTML = `<div class="login-day-num">${t('loginDay', i+1)}</div><div class="login-day-icon">${r.icon}</div><div class="login-day-lbl">${r.label[currentLang] || r.label['en']}</div>`;
            grid.appendChild(box);
        }
        document.getElementById('login-streak-num').textContent = loginStreak;
        document.getElementById('login-today-reward').textContent = reward.label[currentLang] || reward.label['en'];
        document.getElementById('login-claim-btn').textContent = t('loginClaim');
        document.getElementById('login-modal-title').textContent = t('loginTitle');
        hText('login-streak-lbl', t('loginStreak')); hText('login-days-lbl', t('loginDays')); hText('login-today-lbl', t('loginToday'));
        if (selfRef.cancelPlacementAll) selfRef.cancelPlacementAll();
        el.style.display = 'flex';
    }

    // ── 召喚(抽卡)系統 ─────────────────────────────────────────────
    function doGachaDraw(results) {
        // unlocked already set on DB objects during draw loop; sync dex display
        updateUI();
        // 顯示結果卡片
        let area = document.getElementById('gacha-result-area');
        area.innerHTML = '';
        results.forEach((yokai, idx) => {
            let card = document.createElement('div');
            let rarityClass = yokai.rarity.toLowerCase();
            card.className = `gacha-card ${rarityClass}`;
            card.style.animationDelay = `${idx * 0.1}s`;
            let isNew = (results.filter(r => r.id === yokai.id).indexOf(yokai) === 0 && !yokai._wasUnlocked);
            card.innerHTML = `<img src="img/sprites/${yokai.key}_card.webp?v=1.0.72" class="card-img" alt="" onerror="this.outerHTML='<div class=&quot;card-emoji&quot;>${yokai.emoji}</div>'"><div class="card-name">${yokai.name[currentLang]||yokai.name.en}</div><div class="card-rarity ${rarityClass}">${yokai.rarity} ${'★'.repeat(yokai.rarity==='SSR'?3:yokai.rarity==='SR'?2:1)}</div>${isNew?`<div class="card-new">${t('gachaNew')}</div>`:''}${yokai._refund?`<div class="card-new">+${yokai._refund}💎</div>`:''}`;
            area.appendChild(card);
        });
        // 更新保底計數
        document.getElementById('gacha-pity-num').textContent = gachaPity;
        // 有SSR就閃光
        if (results.some(y => y.rarity === 'SSR')) {
            selfRef.cameras.main.flash(600, 255, 220, 50, 0.6);
            showFloatingText(selfRef.scale.width/2, selfRef.scale.height/3, t('toastSsr'), '#f1c40f', '32px', true);
        }
    }

    // --- [HTML UI 橋接 — 讓固定 HTML 按鈕呼叫 Phaser 內部函式] ---
    window.hudRelabel = () => { if (isGameLoaded) { updateHTMLLang(); updateUI(); } }; // 圖示載入失敗時重套標籤
    // 私有：實際抽卡（不扣靈石）。廣告免費抽只能由 watchAd 確認看完並記次後呼叫，不對外公開
    function gachaRun(count) {
            // v1.0.94 r1：SSR/SR/R 任一稀有度沒有可召喚妖怪（或資料庫為空）→ 不抽、回傳 false（呼叫端已先檢查，資源/免費次數/保底都不動）
            if (!gachaReady()) { if (selfRef) showFloatingText(selfRef.scale.width/2, 80, t('gachaUnavailable'), '#ff7675', '18px', true); return false; }
            let results = [];
            for (let i = 0; i < count; i++) {
                gachaPity++;
                let rarity;
                if (gachaPity >= 10) { rarity = 'SSR'; gachaPity = 0; }
                else { let roll = Math.random() * 100; rarity = roll < 3 ? 'SSR' : roll < 23 ? 'SR' : 'R'; if (rarity === 'SSR') gachaPity = 0; }
                let pool = getGachaPool(rarity); // v1.0.94：資料驅動（rarity＋gacha:false 排除＋gachaPool 覆寫）；gachaReady 已保證非空
                let targetId = pool[Math.floor(Math.random() * pool.length)];
                let yokai = yokaiById(targetId);
                let wasUnlocked = yokai.unlocked;
                yokai.unlocked = true;
                if (!yokai.affection || yokai.affection < 3) yokai.affection = 3; // dex shows lore at 3
                let refund = 0;
                if (!ownedYokais.find(y => y.id === yokai.id)) {
                    ownedYokais.push({ ...yokai, level: 1, state: 'idle' });
                } else {
                    refund = yokai.rarity === 'SSR' ? 15 : yokai.rarity === 'SR' ? 5 : 2; // duplicate → gem refund
                    premiumCoin += refund;
                }
                results.push({ ...yokai, _wasUnlocked: wasUnlocked, _refund: refund }); // shallow copy avoids mutating DB ref
            }
            updateUI(); questBumpT('gacha', count);
            doGachaDraw(results);
            return true;
    }
    window.GameAPI = {
        toggleBuild:  () => uiMode.emit('pointerdown'),
        toggleMenu: () => { let d = hEl('hmenu-drawer'); setMenuOpen(!!d && d.style.display === 'none'); },
        openSettings: () => btnSettings.emit('pointerdown'),
        openDex:      () => btnDex.emit('pointerdown'),
        openShop:     () => btnShopUI.emit('pointerdown'),
        openRoster:   () => btnRosterUI.emit('pointerdown'),
        openFriend:   () => btnFriend.emit('pointerdown'),
        openQuests:   () => { if (isGameLoaded && tutorialStep >= 5) openQuestPanel(); },
        openSnack:    () => { if (isGameLoaded && tutorialStep >= 5) openSnackPanel(); },
        toggleTime:   () => btnTimeToggle.emit('pointerdown'),
        topup:        () => { if (!DEBUG_MODE || !isGameLoaded) return; premiumCoin += 50; updateUI(); showFloatingText(selfRef.scale.width/2, 80, '+50 💎', '#81ecec', '18px', true); },
        cancelBuild:  () => { if (!isGameLoaded) return; activeShopItem = null; setPoolPlacing(false); hShow('hud-cancel', false); updateUI(); },
        openExped:    () => doExpedAction(),
        toggleMove:   () => { if (!isGameLoaded || tutorialStep < 5) return; if (isMoveMode) exitMoveMode(); else enterMoveMode(); updateUI(); },
        moveConfirm:  () => commitHeld(),
        moveCancel:   (leave) => { if (!isGameLoaded) return; if (leave === true) exitMoveMode(); else if (held) cancelHeld(); },

        // 每日登入
        claimLogin: () => {
            if (!isGameLoaded) return;
            let day = ((loginStreak - 1) % 7);
            let reward = loginRewardTable[day];
            score += reward.acorn; premiumCoin += reward.gem; updateUI();
            if (reward.acorn > 0) showFloatingText(selfRef.scale.width/2, selfRef.scale.height/2, `+${reward.acorn} 🌰`, '#fbc531', '24px', true);
            if (reward.gem > 0)   showFloatingText(selfRef.scale.width/2, selfRef.scale.height/2-40, `+${reward.gem} 💎`, '#81ecec', '24px', true);
            document.getElementById('login-modal').style.display = 'none';
            showPendingOffline();
        },
        closeOffline: () => { document.getElementById('offline-modal').style.display = 'none'; curOffline = null; },
        // 離線收益 ×2：看完廣告再給一份同額收益；每次彈窗只能用一次
        offlineDouble: () => {
            if (!isGameLoaded || !curOffline || curOffline.doubled) return;
            let cur = curOffline;
            watchAd('offline2x', () => {
                if (cur.doubled) return false;
                cur.doubled = true; score += cur.earned; updateUI();
                showFloatingText(selfRef.scale.width / 2, selfRef.scale.height / 2, `+${cur.earned} 🌰`, '#fbc531', '24px', true);
                return true;
            }).then(() => refreshOfflineAd());
        },

        // 召喚面板
        openGacha: () => {
            if (!isGameLoaded) return;
            let today = new Date().toDateString();
            let freeAvail = lastFreeDrawDate !== today;
            let btn = document.getElementById('gacha-btn-free');
            if (btn) { btn.disabled = !freeAvail; btn.textContent = freeAvail ? t('gachaFree') : `✅ ${t('loginDone')}`; }
            refreshGachaAd();
            document.getElementById('gacha-pity-num').textContent = gachaPity;
            document.getElementById('gacha-result-area').innerHTML = '';
            document.getElementById('gacha-modal-title').textContent = t('gachaTitle');
            document.getElementById('gacha-rates-text').textContent = t('gachaRates');
            document.getElementById('gacha-btn-single').textContent = t('gachaSingle');
            document.getElementById('gacha-btn-ten').textContent = t('gachaTen');
            document.getElementById('gacha-btn-close').textContent = t('gachaClose');
            document.getElementById('gacha-pity-label').textContent = t('gachaPityLabel');
            if (selfRef.cancelPlacementAll) selfRef.cancelPlacementAll();
            document.getElementById('gacha-modal').style.display = 'flex';
        },
        closeGacha: () => { document.getElementById('gacha-modal').style.display = 'none'; },

        // 抽卡邏輯
        // 看廣告免費單抽（每天 1 次）：看完才抽，抽卡規則（保底、重複退還）與一般相同，只是不扣靈石
        gachaAd: () => {
            if (!isGameLoaded) return;
            if (!gachaReady()) { adToast(t('gachaUnavailable')); return; } // 看廣告「之前」就攔下，不白看
            watchAd('freedraw', () => {
                if (hudBlocked()) return false;
                questsSync(); // 抽卡「之前」先完成換日同步；抽卡結果、保底、委託計數、廣告額度由 watchAd 的交易一次存檔
                return gachaRun(1) === true;
            }).then(() => refreshGachaAd());
        },
        gachaDraw: (count, isFree = false) => {
            if (!isGameLoaded) return;
            if (!gachaReady()) { showFloatingText(selfRef.scale.width/2, 80, t('gachaUnavailable'), '#ff7675', '18px', true); return; } // 不扣靈石、不動免費次數與保底
            holdOp(() => { // 換日同步 → 扣款/免費次數 → 抽卡 → 委託計數，全部做完只存一次
            questsSync();
            let today = new Date(nowMs()).toDateString();
            if (isFree) {
                if (lastFreeDrawDate === today) { showFloatingText(selfRef.scale.width/2, 80, t('loginDone'), '#ff7675', '18px', true); return; }
                lastFreeDrawDate = today;
                let btn = document.getElementById('gacha-btn-free');
                if (btn) { btn.disabled = true; btn.textContent = `✅ ${t('loginDone')}`; }
            } else {
                let cost = count === 10 ? 90 : 10;
                if (premiumCoin < cost) { showFloatingText(selfRef.scale.width/2, 80, t('gachaNoGems'), '#ff7675', '18px', true); return; }
                premiumCoin -= cost; updateUI();
            }
            gachaRun(count); // 上面已先驗 gachaReady，這裡必定成功
            saveGameData(true);
            });
        },
    };
    ['openSettings','openDex','openShop','openRoster','openFriend','openQuests','openSnack','toggleTime','toggleBuild','cancelBuild','openExped','openGacha','gachaDraw','topup'].forEach(k => {
        let f = window.GameAPI[k];
        window.GameAPI[k] = (...a) => { if (hudBlocked()) return; return f(...a); };
    });

    // --- [視窗縮放自動重新定位 UI] ---
    function repositionUI(W, H) {
        // 海面與夜色遮罩固定在世界座標中央（不隨視窗移動），避免鏡頭平移到邊緣時露出底色
    }
    repositionUI(this.scale.width, this.scale.height);
    this.scale.on('resize', (gameSize) => {
        repositionUI(gameSize.width, gameSize.height);
    });
}

// ---- 連續地面圖層：分塊 Blitter 快取 ----
const _tDl = new Array(40);
// 分塊歸屬：雙格 (x,y) 屬於格 (max(x,0), max(y,0)) 所在分塊；河流 Rope 片段/岸石依其點所在格歸屬（riverChunkKey）
// 深度層（同深度時顯示清單插入順序決定誰在上，跨分塊邊界會因建塊順序不同而不同 → 每層明確分開）：
//   地面（雙格）-5 + 分塊偏移/2 | 岩石 + 水池 -4.99 + 分塊偏移/2（永遠在所有地面之上）| 霧 -4 以外： Rope 河帶 -4.975 + 分塊偏移 | 岸石 -4.96 + 依實際螢幕 y 的偏移（< 0.009）| 物件：山 x+y、瀑布前景河帶/泡沫/瀑布 x+y-1+0.02（D_FALL，只高於來源山 x+y-1、低於 x+y-1+0.05 以上的建築/裝飾/水池/妖怪）
// 分塊偏移 = (cx+cy)*1e-4 + cx*1e-7（< 0.011）：相鄰分塊的圖層重疊時固定由「較靠近螢幕下方」的分塊在上，與建塊順序無關（地面/岩石圖集邊緣刻意重疊，同層也要確定性）
// v1.0.75：起始區（9x9）內部的地面再畫一份到 D_START_GROUND：高於「大山 / 崖壁」（最大 S0-2.5），低於起始區所有物件（>= S0-0.95）→ 5 倍大的山底鋪到起始區時也不會蓋住草地。
// v1.0.79：覆蓋範圍 = inStartOverlay（起始區 + 1 圈可買地 + 山谷道）；覆蓋層下的霧（-4）看不到 → 覆蓋層內未解鎖格的霧另畫一份在覆蓋層上（ofg）。
const D_START_GROUND = 2 * centerGrid - 2 * START_HALF - 2.3; // v1.0.79：覆蓋層也涵蓋 1 圈可買地（最小 x+y = S0-2）→ 下調到 S0-2.3：仍高於山脊 / 瀑布最大深度 S0-2.5，低於圈上物件（>= S0-1.95）
const D_GROUND = -5, D_ROCK = -4.99, D_ROPE = -4.975, D_STONE = -4.96, D_FALL = -1 + 0.02;
// v1.0.81 岸（河身像嵌進地裡）：兩條畫在水面下的 riv_strip 帶（深色頂點色）—— 外圈柔和陰影（草 / 岩被水氣壓暗）+ 內圈濕土暗邊（水邊變暗 → 水面像下陷）；半寬 = RIV_HQ*w*wm + wa（格）。
const RIV_BANKS = [{ wm: 1.0, wa: 0.85, am: 0.30, bin: 0.9, tint: 0x18221a }, { wm: 1.0, wa: 0.30, am: 0.85, bin: 0.72, tint: 0x4a3a28 }]; // 每層左右各一條側帶（見 makeRopePiece band）
const FRONT_CLIFF_PTS = Math.round(6 / RIV_DS); // 出水段離瀑布 6 格內的點：深度不低於崖壁精靈
const D_LANE = D_ROPE + 0.0125; // v1.0.76 河面白浪 / 岸邊泡沫帶：高於所有分塊的河帶（D_ROPE + 分塊偏移 < +0.011），低於岸石（>= D_STONE）→ 跨分塊邊界不會被鄰塊的河帶蓋掉
function chunkOrder(cx, cy) { return (cx + cy) * 1e-4 + cx * 1e-7; }
function chunkDepth(base, cx, cy) { return base + chunkOrder(cx, cy); }
function stoneDepth(Y) { return D_STONE + 0.009 * Math.min(1, Math.max(0, Y / (offsetY + (2 * gridSize + 2) * halfHeight))); } // 岸石：依實際螢幕 y（站底），跨分塊也正確
function cliffPlacement(x, y) { // 瀑布格 (x,y) 的崖壁精靈：{ ne, fx, fy, depth }（update() 與出水 / 上游河道共用同一算法）
    let sx = offsetX + (x - y) * halfWidth, sy = offsetY + (x + y) * halfHeight, ne = y > 0 && mapData[y - 1][x].status === -2;
    let fx = sx + (ne ? 1 : -1) * FALL_FOOT * halfWidth, fy = sy + halfHeight - FALL_FOOT * halfHeight;
    return { ne, fx, fy, depth: bigSpriteDepth(x + y - BIG_DEPTH_BACK + WF_FRONT_LIFT, fx, fy, WF_EXT.l, WF_EXT.up, WF_EXT.dn) };
}
function buildTerrainChunk(cx, cy) { // 例外安全：已建立的顯示物件先登記到 made，任何一步失敗都全數銷毀後再丟出
    let made = [];
    try { return buildTerrainChunkInner(cx, cy, made); } catch (e) { for (let i = made.length - 1; i >= 0; i--) { try { made[i].destroy(); } catch (e2) { /* ignore */ } } throw e; }
}
// v1.0.82：起始區覆蓋層（D_START_GROUND）的邊界是雙格地面的鋸齒線（穿過最外圈格心）；崖壁潭 / 河被它「尺規般一刀切」。保護土地不能畫水 → 在邊界上、瀑布附近畫一條程序化的土 / 石岸緣（不加新圖），
// 讓這條界線像潭的天然岸。邊緣 = 覆蓋層外圈格（鄰格不在覆蓋層、非海）且 RIM_FALL_R 格內有瀑布；每格沿邊畫一段（微波浪、土帶 + 亮緣 + 幾顆石頭），格座標 → 螢幕同精靈 / 山的格心換算。
const RIM_FALL_R = 6, RIM_NB = [[0, -1, 1, 0], [-1, 0, 0, 1], [1, 0, 0, -1], [0, 1, -1, 0]]; // [鄰格 dx, dy, 沿邊方向 tx, ty]
let _rimEdges = null;
function startRimEdges() {
    if (_rimEdges && _rimEdges.seed === mapSeed) return _rimEdges; const out = [], G = gridSize, R = START_HALF + 3;
    for (let y = centerGrid - R; y <= centerGrid + R; y++) for (let x = centerGrid - R; x <= centerGrid + R; x++) {
        if (!inStartOverlay(x, y)) continue; let near = false;
        for (let dy = -RIM_FALL_R; dy <= RIM_FALL_R && !near; dy++) for (let dx = -RIM_FALL_R; dx <= RIM_FALL_R; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < G && ny < G && mapData[ny][nx].status === -4) { near = true; break; } }
        if (!near) continue;
        for (let e = 0; e < 4; e++) { const nx = x + RIM_NB[e][0], ny = y + RIM_NB[e][1]; if (inStartOverlay(nx, ny)) continue; const st = mapData[ny][nx].status; if (st === -7 || st === -8) continue; out.push([x, y, e]); }
    }
    out.seed = mapSeed; return (_rimEdges = out);
}
function drawStartRim(cx, cy, made) {
    const E = startRimEdges(), x0 = cx * TCHUNK, y0 = cy * TCHUNK, x1 = x0 + TCHUNK, y1 = y0 + TCHUNK; let g = null;
    for (let i = 0; i < E.length; i++) {
        const x = E[i][0], y = E[i][1], e = E[i][2]; if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
        if (!g) { g = selfRef.add.graphics().setDepth(D_START_GROUND + 0.0075); made.push(g); }
        const nb = RIM_NB[e], nxv = nb[0], nyv = nb[1], tx = nb[2], ty = nb[3], N = 5, hs = terrainSN + 1701 + e * 7;
        const P = (t, o) => { const gx = x + tx * t + nxv * o, gy = y + ty * t + nyv * o; return [offsetX + (gx - gy) * halfWidth, offsetY + (gx + gy) * halfHeight + halfHeight]; };
        // 一串互相重疊的半透明土丘（不是一條直帶）：位置沿邊 + 垂直邊的起伏用雜訊；外側壓在潭 / 河的水邊上，內側以苔綠過渡到草地；石頭大小不一、成簇。
        const B = 9;
        for (let k = 0; k < B; k++) {
            const t = -0.55 + 1.1 * (k + 0.5) / B + (hash2(x, y, hs + 40 + k) - 0.5) * 0.08, a = vnoise((x + tx * t) * 1.3, (y + ty * t) * 1.3, hs), o = 0.02 + 0.2 * a + (hash2(x, y, hs + 50 + k) - 0.5) * 0.08, p = P(t, o);
            const rx = 10 + 8 * hash2(x, y, hs + 60 + k), ry = 4.5 + 3.5 * hash2(x, y, hs + 70 + k);
            g.fillStyle(0x3f3322, 0.22); g.fillEllipse(p[0], p[1] + 1.5, rx * 1.35, ry * 1.5);   // 外暈（融進水 / 山）
            g.fillStyle(0x5a4a31, 0.5); g.fillEllipse(p[0], p[1], rx * 1.1, ry * 1.1);           // 土
            g.fillStyle(0x7a6944, 0.45); g.fillEllipse(p[0] - 1, p[1] - 1.5, rx * 0.7, ry * 0.6); // 亮土
            const q = P(t + (hash2(x, y, hs + 80 + k) - 0.5) * 0.2, o - 0.18 - 0.1 * hash2(x, y, hs + 90 + k)); // 內側苔 / 草過渡
            g.fillStyle(0x6c8a3c, 0.4); g.fillEllipse(q[0], q[1], rx * 0.9, ry * 0.8);
        }
        const nst = hash2(x, y, hs + 100) < 0.5 ? 1 : 2; // 每格 1~2 簇石頭
        for (let c = 0; c < nst; c++) {
            const tc = -0.4 + 0.8 * hash2(x, y, hs + 110 + c), oc = 0.03 + 0.12 * hash2(x, y, hs + 120 + c), m = 1 + Math.floor(hash2(x, y, hs + 130 + c) * 3);
            for (let k = 0; k < m; k++) {
                const p = P(tc + (hash2(x, y, hs + 140 + c * 4 + k) - 0.5) * 0.22, oc + (hash2(x, y, hs + 150 + c * 4 + k) - 0.5) * 0.1), r = 2.2 + 4.6 * hash2(x, y, hs + 160 + c * 4 + k) * hash2(x, y, hs + 160 + c * 4 + k) + (k === 0 ? 1.2 : 0);
                g.fillStyle(0x2a241a, 0.4); g.fillEllipse(p[0] + 1, p[1] + 2, r * 2.4, r * 1.2);
                g.fillStyle(hash2(x, y, hs + 170 + c * 4 + k) < 0.5 ? 0x8a8478 : 0x6a655a, 0.95); g.fillEllipse(p[0], p[1], r * 2.1, r * 1.15);
                g.fillStyle(0xb7b1a4, 0.5); g.fillEllipse(p[0] - r * 0.3, p[1] - r * 0.25, r * 1.0, r * 0.45);
                if (hash2(x, y, hs + 180 + c * 4 + k) < 0.4) { g.fillStyle(0x6c8a3c, 0.6); g.fillEllipse(p[0] + r * 0.3, p[1] - r * 0.3, r * 0.9, r * 0.4); } // 苔
            }
        }
    }
}
function buildTerrainChunkInner(cx, cy, made) {
    let bl = null, ct = null, rbl = null, rct = null, fg = null, ofg = null, sbl = null, sct = null; // 沒有任何 bob（純深海）的分塊不配置 Blitter
    let glint = []; // 海面反光候選格（建塊時算好，免得每次平移重掃）
    let x0 = cx * TCHUNK, y0 = cy * TCHUNK, x1 = Math.min(gridSize, x0 + TCHUNK), y1 = Math.min(gridSize, y0 + TCHUNK);
    // 圖集為 2x 解析度；Phaser 的 Blitter 渲染器忽略自身縮放，故把 Blitter 放進縮放後的 Container（WebGL 以 parentMatrix 套用）；bob 座標需乘 ART_RES
    // 注意：Canvas 渲染器不支援 Bob 色調（setTint 僅 WebGL 有效）；Canvas 下改走逐格路徑，不會到這裡
    const put = (f, wx, wy, tint) => { // 地面層：縮放後幀左上角落在世界 (wx, wy)
        if (!bl) { bl = selfRef.add.blitter(0, 0, 'px_terrain'); ct = selfRef.add.container(0, 0, [bl]).setScale(ART_S).setDepth(D_GROUND + chunkOrder(cx, cy) * 0.5); made.push(ct); }
        let bob = bl.create(wx * ART_RES, wy * ART_RES, f);
        if (tint >= 0 && isTintedFrame(f) && bob.setTint) bob.setTint(tint);
    };
    const putStart = (f, wx, wy, tint) => { // 起始區覆蓋層（見 D_START_GROUND）
        if (!sbl) { sbl = selfRef.add.blitter(0, 0, 'px_terrain'); sct = selfRef.add.container(0, 0, [sbl]).setScale(ART_S).setDepth(D_START_GROUND + chunkOrder(cx, cy) * 0.5); made.push(sct); }
        let bob = sbl.create(wx * ART_RES, wy * ART_RES, f);
        if (tint >= 0 && isTintedFrame(f) && bob.setTint) bob.setTint(tint);
    };
    const putRock = (f, wx, wy, tint) => { // 岩石層（獨立深度）
        if (!rbl) { rbl = selfRef.add.blitter(0, 0, 'px_terrain'); rct = selfRef.add.container(0, 0, [rbl]).setScale(ART_S).setDepth(D_ROCK + chunkOrder(cx, cy) * 0.5); made.push(rct); }
        let bob = rbl.create(wx * ART_RES, wy * ART_RES, f);
        if (tint >= 0 && isTintedFrame(f) && bob.setTint) bob.setTint(tint);
    };
    if (!riverNet) buildRiverNet();
    let rb = riverNet.byChunk.get(cy * 1000 + cx), decals = []; // 岸石：[螢幕 y 排序鍵, 幀, wx, wy]
    // 1) 雙格地面層（淺海/沙/草）：每格 = 最高的整幀層 + 更高層的局部幀
    for (let y = (cy === 0 ? -1 : y0); y < y1; y++) {
        for (let x = (cx === 0 ? -1 : x0); x < x1; x++) {
            let n = dualDrawList(x, y, _tDl); if (!n) continue;
            let wx = offsetX + (x - y) * halfWidth - 32, wy = offsetY + (x + y) * halfHeight + 16, tint = -1;
            let ovl = inStartOverlay(x, y) && inStartOverlay(x + 1, y) && inStartOverlay(x + 1, y + 1) && inStartOverlay(x, y + 1); // v1.0.92：與 dualDrawList 讀的 4 角 (x,y)(x+1,y)(x+1,y+1)(x,y+1) 一致（舊版查 x-1/y-1，覆蓋層偏一格）
            for (let i = 0; i < n; i++) {
                if (tint < 0 && isTintedFrame(_tDl[i])) tint = grassTint(x + 0.5, y + 0.5); // 草層取格中心色調
                put(_tDl[i], wx, wy, tint);
                if (ovl) putStart(_tDl[i], wx, wy, tint); // 雙格 (x,y) 讀的 4 角格 (x..x+1, y..y+1) 全在地面覆蓋層內（起始區 + 1 圈 + 山谷道）
            }
        }
    }
    // 2) 逐格：霧、海面反光候選、岩石（底/邊緣）、水池（瀑布泡沫改為物件層，見 update()）
    for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
            let st0 = mapData[y][x].status;
            let sx = offsetX + (x - y) * halfWidth, sy = offsetY + (x + y) * halfHeight;
            if (!mapData[y][x].unlocked && st0 !== -7 && st0 !== -8 && st0 !== -5) { // 霧：左上角與地面幀一致（sx-32, sy），對齊格子菱形；舊的逐格霧精靈以中心為原點，位置不同
                if (!fg) { fg = selfRef.add.blitter(0, 0, 'fog').setDepth(-4); made.push(fg); }
                fg.create(sx - 32, sy);
                if (inStartOverlay(x, y)) { // v1.0.79：覆蓋層（D_START_GROUND）會蓋住 -4 的霧 → 這一圈 / 山谷道上未解鎖的格，霧再畫一份在覆蓋層上
                    if (!ofg) { ofg = selfRef.add.blitter(0, 0, 'fog').setDepth(D_START_GROUND + 0.01 + chunkOrder(cx, cy) * 0.5); made.push(ofg); }
                    ofg.create(sx - 32, sy);
                }
            }
            if ((st0 === -7 || st0 === -8) && hash2(x, y, terrainSN + 1001) < 0.02) glint.push(x, y);
            let n = rockDrawList(x, y, _tDl), tint = -1;
            for (let i = 0; i < n; i++) { if (tint < 0) tint = grassTint(x, y); putRock(_tDl[i], sx - 32, sy, tint); }
            if (riverNet.pools.has(y * gridSize + x)) putRock(F_POOL, sx - 32, sy, -1);
        }
    }
    drawStartRim(cx, cy, made); // v1.0.82：起始區邊界的土 / 石岸緣（潭 / 河被覆蓋層切齊處）
    // 3) 河流：每個分塊每條鏈片段一條 Rope；岸石；瀑布前景河帶（物件深度 x+y+0.01，瀑布格未解鎖則同山精靈灰色調）
    let ropes = [], sc = null, lanes = [], masks = [];
    if (rb) {
        for (let i = 0; i < rb.pieces.length; i++) { // v1.0.81：先畫岸（陰影 / 濕土）再畫水面 → 水面像嵌進地裡；岸由 masks 在保護土地 / 建築側淡出
            let pcs = rb.pieces[i], dW = chunkDepth(D_ROPE, cx, cy);
            for (let bq = 0; bq < RIV_BANKS.length; bq++) for (let bs = -1; bs <= 1; bs += 2) { let B = RIV_BANKS[bq], rb2 = makeRopePiece(pcs[0], pcs[1], pcs[2], dW - 0.0003 * (RIV_BANKS.length - bq), B.tint, masks, B.wm, B.wa, B.am, bs, B.bin); ropes.push(rb2); made.push(rb2); }
            let r = makeRopePiece(pcs[0], pcs[1], pcs[2], dW); ropes.push(r); made.push(r);
        }
        for (let i = 0; i < rb.pieces.length; i++) { let l0 = lanes.length; makeRiverLanes(rb.pieces[i][0], rb.pieces[i][1], rb.pieces[i][2], lanes); for (let q = l0; q < lanes.length; q++) { ropes.push(lanes[q].rope); made.push(lanes[q].rope); } } // v1.0.76 白浪 / 泡沫帶
        for (let i = 0; i < rb.fronts.length; i++) { // Rope 沒有 setTint：以頂點色表示未解鎖灰色調（與山精靈相同）
            // v1.0.76：出水段抬高到「沿途會遮住它的 5x 山精靈」之上：深度 = 沿途最大 x+y + FRONT_OCC_K*2-BIG_DEPTH_BACK 的上界（山精靈深度 x+y-BIG_DEPTH_BACK，遮擋山最多在 x+y+2K）；
            // 包圍盒碰到起始區 → 夾到起始區地面覆蓋層之下。被保護土地 / 建築由 masks 淡出（見 makeRopeMask）。
            let f = rb.fronts[i], pc = f[2], tintF = mapData[f[1]][f[0]].unlocked ? undefined : 0x8c8c8c;
            // v1.0.81：不再整段抬到最前面的山之上；依 frontSlices 逐片取「該片自己的 x+y」深度（近的山蓋河、遠的山在河下）。離瀑布 6 格內仍夾到崖壁精靈之上（出水段必須蓋住崖壁 / 潭）。
            let pr = Object.assign({}, pc, { w: pc.wr }), cd = cliffPlacement(f[0], f[1]).depth + 0.001, sl = frontSlices(pc); // pc 依離瀑布端由近到遠排列 → 索引小 = 近瀑布
            for (let si = 0; si < sl.length; si++) {
                let i0 = sl[si][0], i1 = sl[si][1], bx0 = 1e18, bx1 = -1e18, by0 = 1e18, by1 = -1e18;
                for (let q = i0; q <= i1; q++) {
                    let X = offsetX + (pc.x[q] - pc.y[q]) * halfWidth, Y = offsetY + halfHeight + (pc.x[q] + pc.y[q]) * halfHeight, hh = RIV_HQ * pc.wr[q] * 1.6 + 1;
                    bx0 = Math.min(bx0, X - hh * halfWidth * 2); bx1 = Math.max(bx1, X + hh * halfWidth * 2); by0 = Math.min(by0, Y - hh * halfHeight * 2); by1 = Math.max(by1, Y + hh * halfHeight * 2);
                }
                let dep = sl[si][4] ? sl[si][5] + 1 - BIG_DEPTH_BACK : sl[si][3] + 2 * FRONT_OCC_K - BIG_DEPTH_BACK + 0.5; // 被遮段：貼地（比段內最小 x+y 近 > 1 的山都蓋它）；自由段：抬到最前
                if (i0 < FRONT_CLIFF_PTS) dep = Math.max(dep, cd);
                let fd = bboxDepth(dep, { x0: bx0, x1: bx1, y0: by0, y1: by1 });
                for (let bq = 0; bq < RIV_BANKS.length; bq++) for (let bs = -1; bs <= 1; bs += 2) { let B = RIV_BANKS[bq], rb2 = makeRopePiece(pr, i0, i1, fd - 0.0003 * (RIV_BANKS.length - bq), B.tint, masks, B.wm, B.wa, B.am, bs, B.bin); ropes.push(rb2); made.push(rb2); }
                let r = makeRopePiece(pr, i0, i1, fd, tintF, masks);
                ropes.push(r); made.push(r);
                let l0 = lanes.length; makeRiverLanes(pr, i0, i1, lanes, fd + 0.0002, tintF, masks); for (let q = l0; q < lanes.length; q++) { ropes.push(lanes[q].rope); made.push(lanes[q].rope); }
            }
        }
        for (let i = 0; i < rb.decals.length; i++) {
            let d = rb.decals[i], X = offsetX + (d[0] - d[1]) * halfWidth, Y = offsetY + halfHeight + (d[0] + d[1]) * halfHeight;
            decals.push([Y, 'stn' + d[2], Math.round(X * ART_RES) / ART_RES - 16 / ART_RES, Math.round(Y * ART_RES) / ART_RES - 26 / ART_RES]); // 站底中心 (16,26) 落在水邊
        }
    }
    if (decals.length) {
        sc = []; // 岸石：每顆一個 image，深度依實際螢幕 y（stoneDepth），跨分塊邊界也由下方者在上
        for (let i = 0; i < decals.length; i++) { let im = selfRef.add.image(decals[i][2], decals[i][3], 'px_terrain', decals[i][1]).setOrigin(0, 0).setScale(ART_S).setDepth(stoneDepth(decals[i][0])); sc.push(im); made.push(im); }
    }
    if (masks.length) { let occ = buildOccSet(); for (let i = 0; i < masks.length; i++) applyRopeMask(masks[i], occ); }
    const cd = buildCliffDecor(cx, cy, made); // v1.0.88：崖腳碎岩 + 灌木（登記在 made）
    return { bl: ct, rl: rct, sl: sct, fg, ofg, glint, ropes, lanes, sc, masks, objs: made, vis: false, cd }; // bl / rl 欄位存放包住 Blitter 的 Container
}
// 讓包含 (x,y) 及其 8 鄰格的地面分塊失效，下一幀重建（雙格 (x-1..x, y-1..y) 的擁有者分塊必在其中；河流網絡只在載入/覆寫時重算）
// v1.0.84：分塊擁有的「全部」顯示物件都登記在 ch.objs（= made：含 ofg 覆蓋層霧、起始區岸緣 Graphics 等），銷毀 / 顯隱一律走 objs，避免漏掉物件而在場上層層疊加（黑色鋸齒地塊）。
// Phaser 的 destroy 對已銷毀物件是無害的空操作（scene 已為 null）；Container 銷毀會連同子 Blitter 一起銷毀。
function destroyChunk(ch) {
    const o = ch.objs; if (!o) return; ch.objs = null;
    for (let i = 0; i < o.length; i++) { try { o[i].destroy(); } catch (e) { /* ignore */ } }
}
function setChunkVisible(ch, v) {
    ch.vis = v; const o = ch.objs; if (!o) return;
    for (let i = 0; i < o.length; i++) o[i].setVisible(v);
}
// 河流拓撲失效：只要「河（-3/-4）、山（-2）、海（-7/-8）」任一格的狀態可能改變（含載入覆寫、重新生成、fixOrphanWaterfalls 改格），就必須呼叫本函式：
// 河網（riverNet）與所有分塊的 Rope/岸石/水池/地面快取一起失效（鏈跨分塊，只清局部會讓其他分塊留下舊幾何）。
// invalidateTerrainAt 只用於霧/解鎖/圖樣外觀的局部更新（不得改變上述三類格的狀態）。
function invalidateRiverTopology() {
    for (let ch of terrainChunks.values()) destroyChunk(ch);
    terrainChunks.clear(); terrainVisible.length = 0;
    _cdCache.clear(); riverNet = null; _prevRiverNet = null; // 河流網絡髒標記：下次建分塊時惰性重建（全部分塊已銷毀 → 舊河網比對作廢）
    terrainViewKey = ''; terrainSelKey = ''; tileViewDirty = true; terrainEpoch++;
}
function invalidateAllTerrain() { invalidateRiverTopology(); }
// v1.0.76：解鎖格 (x,y) 會改變「受保護土地」→ 附近大河要重算。只有 RIV_PROT_RANGE 格內有河才動作：河網作廢（下次建塊惰性重建）。
// v1.0.78：保護只改變「附近」的河帶平移 / 上限，但上限會沿鏈往上游傳（單調約束）→ 凡有任何點落在範圍內的鏈，其所有分塊（河帶片段 / 出水段）都要丟掉重建；其餘分塊的 Rope 幾何不變。
function invalidateRiverNear(x, y) {
    if (!riverNet) return;
    const R = RIV_PROT_RANGE; let near = false;
    for (let yy = Math.max(0, y - R); yy <= Math.min(gridSize - 1, y + R) && !near; yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(gridSize - 1, x + R); xx++) { let st = mapData[yy][xx].status; if (st === -3 || st === -4) { near = true; break; } }
    if (!near) return;
    const hit = new Set(), keys = new Set();
    for (let c = 0; c < riverNet.chains.length; c++) {
        let rp = riverNet.chains[c];
        for (let i = 0; i < rp.x.length; i += 6) if (Math.abs(rp.x[i] - x) <= R && Math.abs(rp.y[i] - y) <= R) { hit.add(rp); break; }
    }
    { // v1.0.92：連通閉包——寬度 / 上限經共用節點（穿過節點 / 匯流端）傳到範圍外的鏈 → 與 hit 鏈共用節點的鏈（遞移）也要重建；必須在 riverNet = null 之前算完
        const byNode = new Map();
        for (const rp of riverNet.chains) if (rp.nk) for (const k of rp.nk) { let l = byNode.get(k); if (!l) byNode.set(k, l = []); l.push(rp); }
        const q = Array.from(hit);
        for (let qi = 0; qi < q.length; qi++) { const rp = q[qi]; if (!rp.nk) continue; for (const k of rp.nk) { const l = byNode.get(k); if (l) for (const o of l) if (!hit.has(o)) { hit.add(o); q.push(o); } } }
    }
    for (const [key, b] of riverNet.byChunk) {
        let m = false;
        for (let i = 0; i < b.pieces.length && !m; i++) if (hit.has(b.pieces[i][0])) m = true;
        for (let i = 0; i < b.fronts.length && !m; i++) if (hit.has(b.fronts[i][2].rp)) m = true;
        if (m) keys.add(key);
    }
    if (!_prevRiverNet) _prevRiverNet = riverNet; // v1.0.92（28）：只暫存「第一次」清掉的舊河網（同幀多次呼叫仍以最早的為準）；比對在下一次 buildRiverNet 做，這裡不重建
    riverNet = null;
    for (let cy = Math.max(0, ((y - R - 2) / TCHUNK) | 0); cy <= Math.min(((gridSize - 1) / TCHUNK) | 0, ((y + R + 2) / TCHUNK) | 0); cy++) for (let cx = Math.max(0, ((x - R - 2) / TCHUNK) | 0); cx <= Math.min(((gridSize - 1) / TCHUNK) | 0, ((x + R + 2) / TCHUNK) | 0); cx++) keys.add(cy * 1000 + cx);
    for (const key of keys) {
        let ch = terrainChunks.get(key);
        if (ch) { destroyChunk(ch); terrainChunks.delete(key); let vi = terrainVisible.indexOf(ch); if (vi >= 0) terrainVisible.splice(vi, 1); }
    }
    terrainViewKey = ''; terrainSelKey = ''; tileViewDirty = true; terrainEpoch++;
}
// v1.0.92：崖腳裝飾的失效改用「擁有分塊」（cliffDecorCands 的 keys，_cdCache）而不是 ch.cd（上次有畫東西）——被濾光（cd === false）的分塊在買地 / 山精靈被拔後也可能出現裝飾。
// uncRect = uncoverTile 的回傳（被拔精靈外框聯集；null = 沒拔）。只是銷毀分塊（惰性重建），重複呼叫結果相同。
function invalidateTerrainAt(x, y, uncRect) {
    if (typeof _cdCache !== 'undefined' && _cdCache.size) { // v1.0.88：崖腳裝飾依「腳點周圍 3x3 無解鎖格 + 附近 💰」過濾 → 買地格 ±3 格內有裝飾的分塊也重建；買下瀑布格 → 該瀑布裝飾所有擁有分塊重建（色調）
        const own = new Set(), ks = new Set(); for (const e of _cdCache.values()) for (const k of e.keys) own.add(k);
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { let nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue; const k = ((ny / TCHUNK) | 0) * 1000 + ((nx / TCHUNK) | 0); if (own.has(k)) ks.add(k); }
        if (mapData[y] && mapData[y][x] && mapData[y][x].status === -4) for (const k of cliffDecorOwners(x, y)) ks.add(k);
        if (uncRect) for (const e of _cdCache.values()) for (const o of e.items) { const rx = o.X - offsetX, ry = o.Y - offsetY; if (rx >= uncRect[0] - o.hw && rx <= uncRect[1] + o.hw && ry >= uncRect[2] && ry <= uncRect[3] + 2 * o.hh) ks.add(o.key); } // 被拔精靈外框內的候選 → 擁有分塊（原本被山體濾光的裝飾可能新出現）
        for (const k of ks) { let ch = terrainChunks.get(k); if (ch) { destroyChunk(ch); terrainChunks.delete(k); let vi = terrainVisible.indexOf(ch); if (vi >= 0) terrainVisible.splice(vi, 1); } }
    }
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            let nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
            let key = ((ny / TCHUNK) | 0) * 1000 + ((nx / TCHUNK) | 0), ch = terrainChunks.get(key);
            if (ch) { destroyChunk(ch); terrainChunks.delete(key); let vi = terrainVisible.indexOf(ch); if (vi >= 0) terrainVisible.splice(vi, 1); }
        }
    }
    terrainViewKey = ''; terrainSelKey = ''; tileViewDirty = true; terrainEpoch++;
}
function updateTerrainChunks(minGx, maxGx, minGy, maxGy, vX, vY, vW, vH) {
    // 以分塊 4 個角格投影出的螢幕外框（外加 32px 邊距）與鏡頭可視範圍求交，只選真正可見的分塊
    let c0x = (minGx / TCHUNK) | 0, c1x = (maxGx / TCHUNK) | 0, c0y = (minGy / TCHUNK) | 0, c1y = (maxGy / TCHUNK) | 0;
    let sel = [], M = 32;
    if (!riverNet) buildRiverNet(); // v1.0.77：河帶外框（bb）要先有河網
    const rbm = riverNet.byChunk, selSet = new Set();
    for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
            let x0 = cx * TCHUNK, y0 = cy * TCHUNK, x1 = Math.min(gridSize, x0 + TCHUNK) - 1, y1 = Math.min(gridSize, y0 + TCHUNK) - 1;
            let bx0 = offsetX + (x0 - y1) * halfWidth - halfWidth - M, bx1 = offsetX + (x1 - y0) * halfWidth + halfWidth + M;
            let by0 = offsetY + (x0 + y0) * halfHeight - M, by1 = offsetY + (x1 + y1) * halfHeight + halfHeight * 2 + M;
            let rb = rbm.get(cy * 1000 + cx);
            if (rb) { bx0 = Math.min(bx0, rb.bb.x0 - M); bx1 = Math.max(bx1, rb.bb.x1 + M); by0 = Math.min(by0, rb.bb.y0 - M); by1 = Math.max(by1, rb.bb.y1 + M); }
            if (bx1 < vX || bx0 > vX + vW || by1 < vY || by0 > vY + vH) continue;
            sel.push(cy * 1000 + cx); selSet.add(cy * 1000 + cx);
        }
    }
    // 河帶自己的分塊（中心線在視野外、但 5x 河帶伸進視野）：掃描範圍（minGx..）之外的分塊也要選
    for (let [k, rb] of rbm) {
        if (selSet.has(k) || rb.bb.x1 + M < vX || rb.bb.x0 - M > vX + vW || rb.bb.y1 + M < vY || rb.bb.y0 - M > vY + vH) continue;
        sel.push(k);
    }
    let selKey = sel.join(',');
    if (selKey !== terrainSelKey) {
        terrainSelKey = selKey; glintDirty = true;
        terrainVisible.forEach(ch => setChunkVisible(ch, false));
        terrainVisible.length = 0;
        for (let i = 0; i < sel.length; i++) {
            let k = sel[i], ch = terrainChunks.get(k);
            if (!ch) ch = buildTerrainChunk((k % 1000), (k / 1000) | 0); // bl 可為 null（空分塊也快取，免得重複掃描）
            else terrainChunks.delete(k);
            terrainChunks.set(k, ch); // 重新插入 → Map 順序即 LRU
            setChunkVisible(ch, true);
            terrainVisible.push(ch);
        }
        // 螢幕外快取的預算與可見分塊分開計算：只回收不可見者，最舊的先走
        let offscreen = terrainChunks.size - terrainVisible.length;
        if (offscreen > TCHUNK_MAX) {
            for (let [k, ch] of terrainChunks) {
                if (offscreen <= TCHUNK_MAX) break;
                if (ch.vis) continue;
                destroyChunk(ch);
                terrainChunks.delete(k); offscreen--;
            }
        }
    }
    // 海面反光：只在可見分塊集合改變時，從各分塊快取的候選格均勻抽樣
    if (!glintDirty) return;
    glintDirty = false;
    glintList.length = 0;
    if (glintPool.length > 0) {
        let total = 0;
        for (let i = 0; i < terrainVisible.length; i++) total += terrainVisible[i].glint.length / 2;
        let stride = Math.max(1, Math.ceil(total / glintPool.length)), idx = 0;
        for (let i = 0; i < terrainVisible.length && glintList.length < glintPool.length; i++) {
            let cand = terrainVisible[i].glint;
            for (let j = 0; j < cand.length && glintList.length < glintPool.length; j += 2, idx++) {
                if (idx % stride) continue;
                let x = cand[j], y = cand[j + 1], g = glintPool[glintList.length];
                g.setPosition(offsetX + (x - y) * halfWidth + (hash2(x, y, terrainSN + 1002) - 0.5) * 24, offsetY + (x + y) * halfHeight + 16 + (hash2(x, y, terrainSN + 1003) - 0.5) * 8).setVisible(true);
                glintList.push({ img: g, phase: hash2(x, y, terrainSN + 1004) * 6.2832 });
            }
        }
        for (let i = glintList.length; i < glintPool.length; i++) glintPool[i].setVisible(false);
    }
}
// v1.0.76：河面動態每幀更新：只改 uv 的 u（可見分塊的白浪 / 泡沫帶、瀑布上游河道）與池化水霧精靈的位置 / 透明度 / 縮放。無配置、無新幾何。
const sprayPool = [], activeSpray = [];
const SPRAY_DEFS = [[-62, -30, 1.5, 0.55, 0], [64, -26, 1.5, 0.5, 0.35], [0, -16, 1.9, 0.6, 0.6], [4, 30, 1.7, 0.42, 0.15]]; // 相對潭中心（世界像素）：dx, dy, 縮放, 最大 alpha, 週期相位
// v1.0.92：河寬縮小（v1.0.79 ×2/3、v1.0.80 ×1/3）後水霧沒跟著縮；潭沒縮，所以不乘 2/9。SPRAY_DEFS 維持「原常數」不動，使用時只乘一次 SPRAY_SCALE（縮放與 dx / dy 位移同乘，位置跟著縮；alpha / 相位不變）。
const SPRAY_SCALE = 0.6;
function sprayPose(sd) { return [sd[0] * SPRAY_SCALE, sd[1] * SPRAY_SCALE, sd[2] * SPRAY_SCALE]; } // [dx, dy, 縮放]（相對潭中心，世界像素）
function animateRiverLanes(time) {
    let t = time * 0.001; refreshMasks(time, false);
    for (let c = 0; c < terrainVisible.length; c++) { let ls = terrainVisible[c].lanes; if (ls) for (let i = 0; i < ls.length; i++) setStripU(ls[i], t); }
    for (let i = 0; i < activeUps.length; i++) { let e = activeUps[i]; setStripU(e.l1, t); if (e.l2) setStripU(e.l2, t); }
    for (let i = 0; i < activeSpray.length; i++) {
        let im = activeSpray[i], p = (t / 2.6 + im._ph) % 1, a = Math.sin(p * Math.PI);
        im.setPosition(im._bx, im._by - 34 * p).setAlpha(im._am * a).setScale(im._sc * (0.75 + 0.6 * p));
    }
}
// 河流水流條紋：少量池化小圖沿河帶中心線往下游（瀑布→海）滑動；只改精靈位置（每幀 O(可見條紋)），不重建任何幾何/分塊。Canvas 也可用（只是 alpha 圖片）
const flowPool = [];
function updateRiverFlow(time) {
    if (terrainSeamless) animateRiverLanes(time);
    if (!riverNet || !terrainSeamless || !selfRef.textures.exists('flow_streak')) { for (let i = 0; i < flowPool.length; i++) flowPool[i].setVisible(false); return; }
    if (riverNet.flow === undefined) { // 惰性：每條「方向確定」的鏈（含瀑布端或入海端）每 1.5 格一條
        let list = [];
        for (let c = 0; c < riverNet.chains.length; c++) {
            let rp = riverNet.chains[c]; if (rp.closed) continue;
            let dir = (rp.k0 === 'fall' || rp.k1 === 'sea') ? 1 : (rp.k1 === 'fall' || rp.k0 === 'sea') ? -1 : 0; if (!dir) continue;
            for (let k = 0, n = Math.floor(rp.L / 1.5); k < n; k++) list.push({ rp, dir, off: (k + hash2(k, rp.id, terrainSN + 1200) * 0.8) * 1.5, lat: (hash2(k, rp.id, terrainSN + 1201) * 2 - 1) * 0.85 });
            for (let k = 0, n = Math.floor(rp.L / 1.5); k < n; k++) list.push({ rp, dir, off: (k + 0.5 + hash2(k, rp.id, terrainSN + 1202) * 0.4) * 1.5, lat: (hash2(k, rp.id, terrainSN + 1203) * 2 - 1) * 0.85 });
        }
        riverNet.flow = list;
    }
    let crest = selfRef.textures.exists('px_riv_crest'), list = riverNet.flow, wv = selfRef.cameras.main.worldView, used = 0, tt = time * 0.001 * (_flowSpeed), cap = selfRef.sys.game.renderer.type === Phaser.CANVAS ? 40 : 130;
    for (let i = 0; i < list.length && used < cap; i++) {
        let f = list[i], rp = f.rp, L = rp.L, s = (f.off + tt) % L; if (f.dir < 0) s = L - s;
        let fi = s / RIV_DS, j = Math.min(rp.x.length - 2, Math.max(0, Math.floor(fi))), t = fi - j;
        let a = rp.a[j] + (rp.a[j + 1] - rp.a[j]) * t; if (a < 0.5) continue;
        let gx = rp.x[j] + (rp.x[j + 1] - rp.x[j]) * t, gy = rp.y[j] + (rp.y[j + 1] - rp.y[j]) * t;
        { let wj = rp.w[j] + (rp.w[j + 1] - rp.w[j]) * t, o = f.lat * RIV_HQ * RIV_QW * wj * RIV_VIS; gx += rp.nx[j] * o; gy += rp.ny[j] * o; } // 沿法線橫向分佈於整條河帶
        let X = offsetX + (gx - gy) * halfWidth, Y = offsetY + halfHeight + (gx + gy) * halfHeight;
        if (X < wv.x - 20 || X > wv.right + 20 || Y < wv.y - 20 || Y > wv.bottom + 20) continue;
        let dx = (rp.x[j + 1] - rp.x[j]) - (rp.y[j + 1] - rp.y[j]), dy = ((rp.x[j + 1] - rp.x[j]) + (rp.y[j + 1] - rp.y[j])) * 0.5; // 螢幕方向（等角）
        let ang = Math.atan2(dy * f.dir, dx * f.dir), im = flowPool[used];
        if (!im) { im = selfRef.add.image(0, 0, crest ? 'px_riv_crest' : 'flow_streak').setDepth(D_STONE + 0.001); flowPool.push(im); }
        let ph = Math.sin(((s % 1.5) / 1.5) * Math.PI), gg = rp.g[j] + (rp.g[j + 1] - rp.g[j]) * t; // 每條在自己的一小段路程內淡入淡出
        if (crest) im.setPosition(X, Y).setRotation(ang).setScale((0.8 + 0.16 * gg) * 0.5 * (0.8 + 0.4 * ph)).setAlpha(Math.min(1, (0.4 + 0.7 * ph) * (0.45 + 0.55 * sm01(1, 2.5, gg)))).setVisible(true); // 浪脊：大河才明顯，隨寬度放大
        else im.setPosition(X, Y).setRotation(ang).setScale(1.2 + 0.4 * ph, 1).setAlpha(0.15 + 0.6 * ph).setVisible(true);
        used++;
    }
    for (let i = used; i < flowPool.length; i++) flowPool[i].setVisible(false);
    for (let i = 0; i < activeSprings.length; i++) activeSprings[i].setAlpha(0.8 + 0.2 * Math.sin(time * 0.006 + i)); // 瀑布底部水霧/泡沫微閃
}
const _flowSpeed = 1.5; // 格/秒（v1.0.76：大河湍急，0.6 → 1.5）
function updateWaterGlints(time) {
    for (let i = 0; i < glintList.length; i++) glintList[i].img.setAlpha(0.25 + 0.75 * Math.max(0, Math.sin(time * 0.002 + glintList[i].phase)));
}

// ---- 池化精靈：先以螢幕外框剔除，再取池；池不夠時按需擴充（有上限） ----
const CULL_M = 64;
const POOL_CAP = { mt: 6000, cascade: 600, tile: 8000, fog: 8000, sign: 1000, village: 200, spray: 64 };
const _vq = { x: NaN, y: NaN, w: -1, h: -1, e: -1 };
// 格子投影外框（sx-hw..sx+hw, sy-up..sy+32）是否與視野矩形 vr{x,y,w,h} 相交
function tileInView(vr, sx, sy, up, hw) {
    return !(sx + hw < vr.x || sx - hw > vr.x + vr.w || sy + 32 < vr.y || sy - up > vr.y + vr.h);
}
// 精靈外框（以底部錨點 (px,py) 為基準：左右各 hw、上 up、下 dn）是否與視野矩形 vr 相交（大山 / 崖壁專用）
function spriteInView(vr, px, py, hw, up, dn) {
    return !(px + hw < vr.x || px - hw > vr.x + vr.w || py + dn < vr.y || py - up > vr.y + vr.h);
}
// 從池取一個精靈（取出後由呼叫端 push 到 active）；池空時以 factory 擴充，active+池總數達 cap 才放棄
function takePooled(pool, active, factory, cap) {
    if (pool.length === 0) {
        if (active.length >= cap) return null;
        let n = Math.min(256, cap - active.length);
        for (let i = 0; i < n; i++) pool.push(factory());
    }
    return pool.pop();
}

function update(time) {
    if (!isGameLoaded) return; 
    layoutPanels(); // 面板/固定 UI 跟著鏡頭 zoom 與視窗大小調整

    updateYokaiRigs(time);
    let now = Date.now();
    if (selfRef.checkHeldAlive) { selfRef.checkHeldAlive(); selfRef.refreshReserveGfx(); }
    for (let i = 0; i < pools.length; i++) {
        let p = pools[i];
        if (p.state === 'building') {
            let timeLeft = (p.buildEndTime - now) / 1000;
            if (timeLeft <= 0) {
                stopConstructionFx(p); p.state = 'ready'; p.timeLeft = 0; p.barBg.setVisible(false); p.barFill.setVisible(false);
                if(!p.readyIcon || !p.readyIcon.active) {
                    p.readyIcon = selfRef.add.text(p.screenX, p.screenY - 30, '❗', { fontSize: '28px' }).setOrigin(0.5).setDepth(1001);
                    selfRef.tweens.add({ targets: p.readyIcon, y: p.screenY - 45, yoyo: true, repeat: -1, duration: 500, ease: 'Sine.easeInOut' });
                }
            } else { p.timeLeft = timeLeft; p.barFill.width = 40 * (1 - (timeLeft / p.totalBuildTime)); }
        }
    }
    
    // 時鐘回撥時不推進高水位，遠征也不會提早完成
    let clockOk = now >= maxSeenTime;
    if (clockOk) maxSeenTime = now;
    if (activeExpedition && activeExpedition.state === 'exploring') {
        activeExpedition.timeLeft = Math.max(0, (activeExpedition.endTime - Math.max(now, maxSeenTime)) / 1000);
        if (activeExpedition.timeLeft <= 0 && clockOk) {
            activeExpedition.state = 'done'; activeExpedition.marker.setText('🎁'); 
            hText('hbtn-exped', t('expedClaim'));
        } else { hText('hbtn-exped', `🎒 ${t('secShort', Math.max(1, Math.ceil(activeExpedition.timeLeft)))}`); }
    }

    let cam = selfRef.cameras.main;
    // Phaser 以鏡頭中心縮放：可視左上角 = scroll + (寬 - 寬/zoom)/2（cam.worldView 要到 preRender 才更新，故自行計算）
    // preRender 會把 scroll 夾在 bounds 內，這裡用同一公式，才與實際畫面一致
    let vW = cam.width / cam.zoom; let vH = cam.height / cam.zoom;
    let scX = cam.scrollX, scY = cam.scrollY;
    if (cam.useBounds && cam._bounds) {
        let b = cam._bounds, bx = b.x + (vW - cam.width) / 2, by = b.y + (vH - cam.height) / 2;
        scX = Math.min(Math.max(scX, bx), Math.max(bx, bx + b.width - vW));
        scY = Math.min(Math.max(scY, by), Math.max(by, by + b.height - vH));
    }
    let vX = scX + (cam.width - vW) / 2; let vY = scY + (cam.height - vH) / 2;

    // 視野以 32px 為單位量化；靜止或小幅移動時整段略過。所有剔除另加 64px 邊距，量化誤差不會露出空白
    let qx = Math.floor(vX / 32), qy = Math.floor(vY / 32), qw = Math.round(vW), qh = Math.round(vH);
    let viewChanged = qx !== _vq.x || qy !== _vq.y || qw !== _vq.w || qh !== _vq.h || terrainEpoch !== _vq.e;
    if (viewChanged) { _vq.x = qx; _vq.y = qy; _vq.w = qw; _vq.h = qh; _vq.e = terrainEpoch; }
    if (!viewChanged) {
        if (terrainSeamless) { updateWaterGlints(time); if (!tileViewDirty) updateRiverFlow(time); }
        if (!tileViewDirty) return;
    }

    let cX = vX - CULL_M, cY = vY - CULL_M, cW = vW + CULL_M * 2, cH = vH + CULL_M * 2;
    function screenToGrid(x, y) {
        let isoX = (x - offsetX) / halfWidth; let isoY = (y - offsetY) / halfHeight;
        return { gx: Math.floor((isoY + isoX) / 2), gy: Math.floor((isoY - isoX) / 2) };
    }
    let tl = screenToGrid(cX, cY); let tr = screenToGrid(cX + cW, cY);
    let bl = screenToGrid(cX, cY + cH); let br = screenToGrid(cX + cW, cY + cH);

    let minGx = Math.max(0, Math.min(tl.gx, tr.gx, bl.gx, br.gx) - 2);
    let maxGx = Math.min(gridSize - 1, Math.max(tl.gx, tr.gx, bl.gx, br.gx) + 2);
    let minGy = Math.max(0, Math.min(tl.gy, tr.gy, bl.gy, br.gy) - 2);
    let maxGy = Math.min(gridSize - 1, Math.max(tl.gy, tr.gy, bl.gy, br.gy) + 2);

    if (terrainSeamless) { if (viewChanged) updateTerrainChunks(minGx, maxGx, minGy, maxGy, cX, cY, cW, cH); updateWaterGlints(time); updateRiverFlow(time); }

    // 其餘池化精靈（山/瀑布/霧/告示/村）只在視野量化格、地形或解鎖狀態改變時重建
    tileViewDirty = false;
    while(activeTiles.length > 0) { let t = activeTiles.pop(); t.setVisible(false); tilePool.push(t); }
    while(activeMt.length > 0) { let m = activeMt.pop(); m.setVisible(false); mtPool.push(m); }
    while(activeCascades.length > 0) { let c = activeCascades.pop(); c.setVisible(false); cascadePool.push(c); }
    while(activeSpray.length > 0) { let im = activeSpray.pop(); im.setVisible(false); sprayPool.push(im); }
    while(activeUps.length > 0) { let e = activeUps.pop(); setUpShown(e, 0, false); }
    while(activeSprings.length > 0) { let c = activeSprings.pop(); c.setVisible(false); springPool.push(c); }
    while(activeFogs.length > 0) { let f = activeFogs.pop(); f.setVisible(false); fogPool.push(f); }
    while(activeSigns.length > 0) { let s = activeSigns.pop(); s.setVisible(false); signPool.push(s); }
    while(activeVillages.length > 0) { let v = activeVillages.pop(); v.setVisible(false); villagePool.push(v); }

    let vr = { x: cX, y: cY, w: cW, h: cH };
    let mk = {
        mt: () => selfRef.add.image(0, 0, 'px_mt_r1').setScale(ART_S * MT_BIG, ART_S * MT_VS * MT_BIG).setVisible(false),
        cascade: () => selfRef.add.image(0, 0, 'px_wf_cliff').setScale(ART_S * WF_BIG).setVisible(false).setOrigin(0.5, WF_CLIFF_OY),
        spray: () => selfRef.add.image(0, 0, 'px_riv_spray').setVisible(false),
        spring: () => selfRef.add.image(0, 0, 'px_terrain', F_SPRING).setScale(ART_S).setVisible(false).setOrigin(0, 0),
        tile: () => selfRef.add.sprite(0, 0, texOr(selfRef, 'px_tile_grass1', 'grass1')).setScale(hasPx(selfRef, 'px_tile_grass1') ? ART_S : 1).setVisible(false).setOrigin(0.5, 0),
        fog: () => selfRef.add.sprite(0, 0, 'fog').setVisible(false).setOrigin(0.5, 0.5),
        sign: () => selfRef.add.text(0, 0, '💰', { fontSize: '16px' }).setVisible(false).setOrigin(0.5),
        village: () => selfRef.add.text(0, 0, '🏯', { fontSize: '32px' }).setVisible(false).setOrigin(0.5),
    };

    if (terrainSeamless) {
        // v1.0.75：山 / 崖壁放大 5 倍（高約 540px）：山底在視野下緣外、山身仍在視野內 → 往螢幕下方多掃 MT_SCAN_FWD 格；山底在視野上緣外但山腳往下伸 → 上方多掃 MT_SCAN_BACK 格
        let mtMaxGx = Math.min(gridSize - 1, maxGx + MT_SCAN_FWD), mtMaxGy = Math.min(gridSize - 1, maxGy + MT_SCAN_FWD);
        let mtMinGx = Math.max(0, minGx - MT_SCAN_BACK), mtMinGy = Math.max(0, minGy - MT_SCAN_BACK);
        for (let y = mtMinGy; y <= mtMaxGy; y++) {
            for (let x = mtMinGx; x <= mtMaxGx; x++) {
                let st = mapData[y][x].status;
                if (st === -2) {
                    let v = mtVar[y * gridSize + x];
                    if (v < 0) continue;
                    let sx = offsetX + (x - y) * halfWidth, sy = offsetY + (x + y) * halfHeight;
                    let mpx = sx + mountainJitterX(x, y), mpy = sy + 16 + mountainJitterY(x, y);
                    if (!spriteInView(vr, mpx, mpy, MT_EXT.l, MT_EXT.up, MT_EXT.dn)) continue;
                    let m = takePooled(mtPool, activeMt, mk.mt, POOL_CAP.mt); if (!m) continue;
                    activeMt.push(m);
                    if (mapData[y][x].unlocked) m.clearTint(); else m.setTint(0x8c8c8c);
                    m.setTexture('px_' + MT_KEYS[v]).setOrigin(MT_ANCHOR[v][0] / m.width, MT_ANCHOR[v][1] / m.height)
                     .setCrop().setPosition(mpx, mpy).setScale(ART_S * MT_BIG, ART_S * MT_VS * MT_BIG).setDepth(bigSpriteDepth(x + y - BIG_DEPTH_BACK, mpx, mpy, MT_EXT.l, MT_EXT.up, MT_EXT.dn)).setVisible(true); // setCrop()：清掉池中精靈曾當瀑布崖壁時的裁切
                } else if (st === -4 && !(valley && valley.hide.size && valley.hide.has(y * gridSize + x))) { // v1.0.79：valley.hide = 崖壁會蓋住谷道而不畫的瀑布（極少數地圖）
                    let ne = y > 0 && mapData[y - 1][x].status === -2, nw = x > 0 && mapData[y][x - 1].status === -2;
                    let sx = offsetX + (x - y) * halfWidth, sy = offsetY + (x + y) * halfHeight, fx = sx + (ne ? 1 : -1) * FALL_FOOT * halfWidth, fy = sy + halfHeight - FALL_FOOT * halfHeight;
                    if ((ne || nw) && spriteInView(vr, fx, fy, WF_EXT.l, WF_EXT.up, WF_EXT.dn)) { // v1.0.75：崖壁放大 5 倍（約 800x540）：以實際精靈外框剔除
                        let c = takePooled(cascadePool, activeCascades, mk.cascade, POOL_CAP.cascade); if (!c) continue;
                        activeCascades.push(c);
                        // v1.0.60：整片瀑布崖壁精靈（wf_cliff：森林山體 + 垂直岩壁 + 瀑布 + 潭）取代舊的小瀑布/裁切山壁/泡沫。
                        // 潭中心錨在落水點（河軸線上、距格中心 FALL_FOOT 格），緊接河頭；來源山格的山精靈已在 assignMountainSprites 移除，兩側空山格補山。
                        // 深度 x+y+D_FALL：高於來源/兩側山精靈（x+y-1），低於同對角線上的建築/妖怪。
                        // v1.0.75 深度：x+y-BIG_DEPTH_BACK+WF_FRONT_LIFT —— 高於同側（同對角線與前後 3 條對角線內）的大山精靈（否則側鄰山 x+y 會蓋住崖壁/瀑布面），仍低於起始區地面覆蓋層與所有起始區物件、💰。
                        c.setTexture(wfCliffKey(x, y)).setOrigin(0.5, WF_CLIFF_OY).setFlipX(!ne).setPosition(fx, fy).setScale(ART_S * WF_BIG).setDepth(bigSpriteDepth(x + y - BIG_DEPTH_BACK + WF_FRONT_LIFT, fx, fy, WF_EXT.l, WF_EXT.up, WF_EXT.dn)).setVisible(true);
                        if (mapData[y][x].unlocked) c.clearTint(); else c.setTint(0x8c8c8c);
                        // v1.0.76：瀑布上游河道（水口 → 往山裡）+ 潭邊水霧（4 團，池化、無分配）
                        { let tintUp = mapData[y][x].unlocked ? undefined : 0x8c8c8c, e = getFallUpstream(y * gridSize + x, fx, fy, ne, tintUp), ud = bboxDepth(c.depth, e.bb);
                          setUpShown(e, ud, true); activeUps.push(e);
                          if (hasPx(selfRef, 'px_riv_spray')) for (let q = 0; q < SPRAY_DEFS.length; q++) {
                              let sd = SPRAY_DEFS[q], im = takePooled(sprayPool, activeSpray, mk.spray, POOL_CAP.spray); if (!im) break;
                              const sp = sprayPose(sd); im._bx = fx + sp[0]; im._by = fy + sp[1]; im._sc = sp[2]; im._am = sd[3]; im._ph = (sd[4] + hash2(x, y, q + 77)) % 1;
                              im.setDepth(ud + 0.003).setVisible(true); if (tintUp !== undefined) im.setTint(tintUp); else im.clearTint(); activeSpray.push(im);
                          } }
                    }
                }
            }
        }
    }

    if (terrainSeamless) refreshMasks(time, true); // v1.0.76：剛啟用的上游河道 / 出水段馬上套用遮罩
    for (let y = minGy; y <= maxGy; y++) {
        for (let x = minGx; x <= maxGx; x++) {
            let tile = mapData[y][x];
            if(!tile) continue;
            // Far ocean tiles are covered by the background rect — skip to save pool sprites
            if (tile.status === -7) continue;
            let sx = offsetX + (x - y) * halfWidth; let sy = offsetY + (x + y) * halfHeight;
            if (!tileInView(vr, sx, sy, tile.status === -2 ? 100 * MT_BIG : 40, tile.status === -2 ? 32 * MT_BIG : 32)) continue; // 先剔除再取池，視野外的格子不佔精靈

            if(!terrainSeamless && tile.status !== -5) { // 村莊格在深海上：逐格路徑不畫草地（村莊標記於下方另畫）
                let spr = takePooled(tilePool, activeTiles, mk.tile, POOL_CAP.tile);
                if (spr) {
                    spr.setPosition(sx, sy).setDepth(x+y).setVisible(true);
                    activeTiles.push(spr);

                    if (tile.status === -8) { spr.setTexture(texOr(selfRef,'px_tile_shallow','shallow')).setOrigin(0.5, 0); } // 淺海
                    else if (tile.status === -6) spr.setTexture(texOr(selfRef,'px_tile_sand','sand')).setOrigin(0.5, 0);   // 沙灘
                    else if (tile.status === -2) {
                        if (hasPx(selfRef, 'px_tile_mountain')) spr.setTexture('px_tile_mountain').setOrigin(0.5, PX_CORNER_Y.px_tile_mountain / 93).setPosition(sx, sy + 16);
                        else spr.setTexture('mountain').setOrigin(0.5, 0.9);
                    }
                    else if (tile.status === -3) spr.setTexture(texOr(selfRef,'px_tile_river','river')).setOrigin(0.5, 0);
                    else if (tile.status === -4) spr.setTexture(texOr(selfRef,'px_tile_waterfall','waterfall')).setOrigin(0.5, 0);
                    else spr.setTexture((x+y)%2===0 ? texOr(selfRef,'px_tile_grass1','grass1') : texOr(selfRef,'px_tile_grass2','grass2')).setOrigin(0.5, 0);
                    spr.setScale(spr.texture.key.indexOf('px_') === 0 ? ART_S : 1); // 只有 px 貼圖是 2x；程序貼圖維持原尺寸
                    if (tile.status === -2 && spr.texture.key === 'px_tile_mountain') spr.setScale(ART_S * MT_BIG).setDepth(bigSpriteDepth(x + y - BIG_DEPTH_BACK, sx, sy + 16, MT_EXT.l, MT_EXT.up, MT_EXT.dn)); // v1.0.75：退路山也放大 5 倍（底部錨點不動）並壓到背景
                }
            }

            // No fog or expand signs on ocean border tiles
            if (tile.status === -8) continue;

            // Village tiles are always visible (no fog) so players can see expedition targets
            if (tile.status === -5) {
                let v = takePooled(villagePool, activeVillages, mk.village, POOL_CAP.village);
                if (v) { v.setPosition(sx, sy-20).setDepth(x+y+0.9).setVisible(true); activeVillages.push(v); }
                continue;
            }

            if (!tile.unlocked) {
                let fog = terrainSeamless ? null : takePooled(fogPool, activeFogs, mk.fog, POOL_CAP.fog);
                if (fog) { fog.setPosition(sx, sy + halfHeight).setDepth(x+y+0.5).setVisible(true); activeFogs.push(fog); }
                if (tile.isAdj) {
                    let cn = coinOf(x, y); // v1.0.85：標記避開山 / 崖壁身上（見 coinOcc）；藏起來的格仍可點買
                    let sign = cn.hide ? null : takePooled(signPool, activeSigns, mk.sign, POOL_CAP.sign);
                    if (sign) { sign._ck = cn.rel ? y * gridSize + x : -1; sign.setPosition(offsetX + cn.X, offsetY + cn.Y).setDepth(D_SIGN_BASE + (x+y)*0.0001) /* v1.0.76：固定高深度帶，永遠在所有山/崖壁之上、HUD(2000)之下 */.setVisible(true); activeSigns.push(sign); }
                }
            }
        }
    }
}
