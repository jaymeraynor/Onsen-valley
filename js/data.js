// ==========================================
// 【資料庫與數值公式】
// ==========================================

const availableLangs = ['zh', 'zh-CN', 'ja', 'ko', 'en', 'es'];

// v1.0.89：兜兜（村民 NPC，小孩）點擊對話泡泡台詞；語言鍵與 i18n 一致，缺語言退 en
const DOUDOU_LINES = {
    'zh':    ['兔兔也想泡溫泉～', '今天客人好多！', '角角不是用來撞人的喔！', '泡完湯要喝牛奶🍼', '蝴蝶夾是媽媽送的～', '噓…狐狸大人在睡覺', '我會乖乖幫忙喔！', '兔兔說今天天氣真好～'],
    'zh-CN': ['兔兔也想泡温泉～', '今天客人好多！', '角角不是用来撞人的哦！', '泡完汤要喝牛奶🍼', '蝴蝶夹是妈妈送的～', '嘘…狐狸大人在睡觉', '我会乖乖帮忙哦！', '兔兔说今天天气真好～'],
    'ja':    ['うさぎも温泉に入りたいって～', '今日はお客さんがいっぱい！', 'つのはぶつかるためじゃないよ！', 'お風呂のあとは牛乳🍼', 'このちょうちょのピンはママから～', 'しーっ…キツネさま、ねてるの', 'ちゃんとお手伝いするね！', 'うさぎが「いい天気だね」だって～'],
    'ko':    ['토끼도 온천하고 싶대요~', '오늘 손님이 많네요!', '뿔은 들이받으라고 있는 게 아니에요!', '목욕 후엔 우유🍼', '나비 머리핀은 엄마가 줬어요~', '쉿… 여우님이 주무세요', '얌전히 도울게요!', '토끼가 오늘 날씨 좋대요~'],
    'en':    ['Bunny wants a hot spring too~', 'So many guests today!', 'Horns are not for bumping!', 'Milk after the bath 🍼', 'Mama gave me this butterfly clip~', 'Shh... Lord Fox is sleeping', "I'll help out, promise!", 'Bunny says it is a lovely day~'],
    'es':    ['¡Conejito quiere bañarse también~', '¡Hoy hay muchos clientes!', '¡Los cuernos no son para chocar!', 'Después del baño, ¡leche🍼', '¡Mamá me dio este broche~', 'Shh… el señor zorro duerme', '¡Voy a ayudar, lo prometo!', 'Conejito dice que hace buen día~']
};

const i18n = {
    'zh':    { btnMenu:'選單', guideBuild1:'點這裡蓋第一座溫泉', guideActivate:'點溫泉讓它開始營業', guideBuildBtn:'點【建造/升級】按鈕', guideShop:'點【商店】買石板路', guideBuilding:'溫泉蓋好中，等它完成', guideServePool:'等妖怪來泡！出現點心泡泡就點它', guidePlacePath:'點這裡放石板路', bathSigh1:'ふぅ～', bathSigh2:'好舒服～', guideServe:'等妖怪來泡！點頭上的點心泡泡', guideBuild2:'再蓋一座溫泉', guideExpand:'點這裡解鎖新領地', poolLv:'Lv.{0}', secShort:'{0}秒', durHM:'{0}小時{1}分', acorns:'橡子',    gems:'靈石',   lvl:'老闆Lv',  modeBuild:'🔨 建造/升級', btnMove:'搬移', modeDemolish:'🧨 拆除',     btnLang:'🌐 繁中',    btnDex:'📖 圖鑑', btnShop:'🛒 商店', btnRoster:'🎒 隊伍', btnFriend:'🤝 好友', btnSettings:'⚙️ 設定', btnCancel:'✕ 取消', btnExpand:'📜 購新地', btnGacha:'✨ 召喚', shopTitle:'精品商店', buy:'購買', msgUnlock:'✨ 解鎖！', timeAuto:'🕐 同步', timeDay:'☀️ 白天', timeNight:'🌙 夜晚',
               offlineTitle:'♨️ 歡迎回來！', offlineAway:'離開時間', offlineEarned:'離線收益', offlineOk:'👌 收下', loginTitle:'📅 每日登入獎勵', loginClaim:'🎁 領取！', loginDone:'✅ 已領取', loginStreak:'連續登入', loginDays:'天', gachaTitle:'✨ 妖怪召喚', gachaPityLabel:'保底', gachaFree:'🎁 每日免費', gachaSingle:'單抽 (10💎)', gachaTen:'十連抽 (90💎)', gachaRates:'SSR 3% ｜ SR 20% ｜ R 77% ｜ 每10抽必出SSR', gachaNew:'✨ 新！', gachaClose:'✕ 關閉', gachaNoGems:'靈石不足！',
               loadStatus:'載入中...', loadInit:'初始化中...', loadMap:'讀取地圖...', loadGen:'生成島嶼...', loadWorld:'建立世界...', loadYokai:'妖怪就位中...', loadHeat:'溫泉加熱中...', loadWelcome:'歡迎來到湯之谷！', loadEnter:'【 點擊進入溫泉 】', questLabel:'任務', btnExped:'🎒 探索',
               expedClaim:'🎁 領獎！', saving:'💾 儲存中...', expLabel:'經驗', loginToday:'今日獎勵', loginDay:'第{0}天', free:'免費', setLang:'🌐 語言', setMusic:'🎵 音樂', setSfx:'🔊 音效', setVfx:'✨ 特效', setVfxHint:'* 關閉特效可提升效能。', optOn:'開', optOff:'關',
               rosterEmpty:'尚無夥伴。', expedTitle:'🏯 遠方村莊', expedStats:'距離: {0} km\n預計時間: {1} 秒\n預計掉落: {2}🌰 / {3}💎', expedPick:'👇 選擇出戰隊員 👇', expedNone:'無待命中的夥伴', expedGo:'[ 派遣出發 ]', expedCancel:'[ 放棄 ]', expedStart:'探索隊出發！',
               toastQuestDone:'🌟 任務完成！+{0}🌰', toastLvUp:'🎉 升級 Lv{0}', toastIsland:'🏝️ {0} 解鎖！', toastNoFunds:'資金不足', toastSea:'🌊 茫茫大海...', toastCliff:'這是萬丈懸崖！', toastTapAgain:'再點一次確認建造', toastNoSpace:'空間不足，旁邊有建築', toastSpacingFixed:'已自動整理溫泉位置', toastTerrainV3:'🏔️ 山谷重新整理了！溫泉與裝飾都保留，多出的土地已退還 {0}🌰，可重新擴地', toastExpedBusy:'已有隊伍在外！', toastLandOk:'解鎖領地！', toastLandCost:'擴張需 {0} 🌰',
               toastNeedAdj:'需與領地相鄰', toastFenceUp:'升級圍欄', toastWallUp:'升級城牆', toastNeedAcorn:'需 {0} 🌰', toastNeedGem:'需 {0} 💎', toastQueued:'工程排程中', toastUpgradeQueued:'⏳ 預約升級', toastDemolishQueued:'⏳ 預約拆除', toastActivated:'✨ 啟用！(+{0}EXP)',
               toastSpeedUp:'⏩ 加速 (-{0}💎)', toastNeedLv:'需老闆Lv.{0}解鎖!', toastBuilding:'施工🚧', toastBuildStart:'施工開始🚧', toastRefund:'💥 退款 (+{0})', toastDemolished:'💥 拆除', toastSsr:'✨ S級！', wxSnowFirst:'❄️ 湯之谷的初雪...', wxSakuraFirst:'🌸 櫻花季開始了...',
               wxSnow:'❄️ 寒流來襲，下雪了...', wxSakura:'🌸 微風徐徐，櫻花飛舞...', wxClear:'☀️ 天氣放晴了', qTut0:'點擊空地，蓋第一座溫泉', qTut1:'點【🛒商店】，買石板路鋪設', qTut2:'等妖怪來泡！點頭頂的點心泡泡', qTut3:'存錢再蓋一座溫泉 (2座)', qTut4:'點迷霧旁的【💰】解鎖領地', qServe:'接待 {0} 位妖怪', qBuild:'啟用新溫泉',
               qExpand:'購新地' },
    'zh-CN': { btnMenu:'菜单', guideBuild1:'点这里建第一座温泉', guideActivate:'点温泉让它开始营业', guideBuildBtn:'点【建造/升级】按钮', guideShop:'点【商店】买石板路', guideBuilding:'温泉建造中，等它完成', guideServePool:'等妖怪来泡！出现点心泡泡就点它', guidePlacePath:'点这里放石板路', bathSigh1:'ふぅ～', bathSigh2:'好舒服～', guideServe:'等妖怪来泡！点头上的点心泡泡', guideBuild2:'再建一座温泉', guideExpand:'点这里解锁新领地', poolLv:'Lv.{0}', secShort:'{0}秒', durHM:'{0}小时{1}分', acorns:'橡子',    gems:'灵石',   lvl:'老板Lv',  modeBuild:'🔨 建造/升级', btnMove:'搬移', modeDemolish:'🧨 拆除',     btnLang:'🌐 简中',    btnDex:'📖 图鉴', btnShop:'🛒 商店', btnRoster:'🎒 队伍', btnFriend:'🤝 好友', btnSettings:'⚙️ 设置', btnCancel:'✕ 取消', btnExpand:'📜 购新地', btnGacha:'✨ 召唤', shopTitle:'精品商店', buy:'购买', msgUnlock:'✨ 解锁！', timeAuto:'🕐 同步', timeDay:'☀️ 白天', timeNight:'🌙 夜晚',
               offlineTitle:'♨️ 欢迎回来！', offlineAway:'离开时间', offlineEarned:'离线收益', offlineOk:'👌 收下', loginTitle:'📅 每日登入奖励', loginClaim:'🎁 领取！', loginDone:'✅ 已领取', loginStreak:'连续登录', loginDays:'天', gachaTitle:'✨ 妖怪召唤', gachaPityLabel:'保底', gachaFree:'🎁 每日免费', gachaSingle:'单抽 (10💎)', gachaTen:'十连抽 (90💎)', gachaRates:'SSR 3% ｜ SR 20% ｜ R 77% ｜ 每10抽必出SSR', gachaNew:'✨ 新！', gachaClose:'✕ 关闭', gachaNoGems:'灵石不足！',
               loadStatus:'加载中...', loadInit:'初始化中...', loadMap:'读取地图...', loadGen:'生成岛屿...', loadWorld:'创建世界...', loadYokai:'妖怪就位中...', loadHeat:'温泉加热中...', loadWelcome:'欢迎来到汤之谷！', loadEnter:'【 点击进入温泉 】', questLabel:'任务', btnExped:'🎒 探索',
               expedClaim:'🎁 领奖！', saving:'💾 保存中...', expLabel:'经验', loginToday:'今日奖励', loginDay:'第{0}天', free:'免费', setLang:'🌐 语言', setMusic:'🎵 音乐', setSfx:'🔊 音效', setVfx:'✨ 特效', setVfxHint:'* 关闭特效可提升性能。', optOn:'开', optOff:'关',
               rosterEmpty:'尚无伙伴。', expedTitle:'🏯 远方村庄', expedStats:'距离: {0} km\n预计时间: {1} 秒\n预计掉落: {2}🌰 / {3}💎', expedPick:'👇 选择出战队员 👇', expedNone:'无待命的伙伴', expedGo:'[ 派遣出发 ]', expedCancel:'[ 放弃 ]', expedStart:'探索队出发！',
               toastQuestDone:'🌟 任务完成！+{0}🌰', toastLvUp:'🎉 升级 Lv{0}', toastIsland:'🏝️ {0} 解锁！', toastNoFunds:'资金不足', toastSea:'🌊 茫茫大海...', toastCliff:'这是万丈悬崖！', toastTapAgain:'再点一次确认建造', toastNoSpace:'空间不足，旁边有建筑', toastSpacingFixed:'已自动整理温泉位置', toastTerrainV3:'🏔️ 山谷重新整理了！温泉与装饰都保留，多出的土地已退还 {0}🌰，可重新扩地', toastExpedBusy:'已有队伍在外！', toastLandOk:'解锁领地！', toastLandCost:'扩张需 {0} 🌰',
               toastNeedAdj:'需与领地相邻', toastFenceUp:'升级围栏', toastWallUp:'升级城墙', toastNeedAcorn:'需 {0} 🌰', toastNeedGem:'需 {0} 💎', toastQueued:'工程排程中', toastUpgradeQueued:'⏳ 预约升级', toastDemolishQueued:'⏳ 预约拆除', toastActivated:'✨ 启用！(+{0}EXP)',
               toastSpeedUp:'⏩ 加速 (-{0}💎)', toastNeedLv:'需老板Lv.{0}解锁!', toastBuilding:'施工🚧', toastBuildStart:'施工开始🚧', toastRefund:'💥 退款 (+{0})', toastDemolished:'💥 拆除', toastSsr:'✨ S级！', wxSnowFirst:'❄️ 汤之谷的初雪...', wxSakuraFirst:'🌸 樱花季开始了...',
               wxSnow:'❄️ 寒流来袭，下雪了...', wxSakura:'🌸 微风徐徐，樱花飞舞...', wxClear:'☀️ 天气放晴了', qTut0:'点击空地，建造第一座温泉', qTut1:'点【🛒商店】，买石板路铺设', qTut2:'等妖怪来泡！点头顶的点心泡泡', qTut3:'攒钱再建一座温泉 (2座)', qTut4:'点迷雾旁的【💰】解锁领地', qServe:'接待 {0} 位妖怪', qBuild:'启用新温泉',
               qExpand:'购新地' },
    'ja':    { btnMenu:'メニュー', guideBuild1:'ここをタップして最初の温泉を建てよう', guideActivate:'温泉をタップして営業開始', guideBuildBtn:'【建設/強化】ボタンをタップ', guideShop:'【店】で石畳を買おう', guideBuilding:'温泉を建設中…完成を待とう', guideServePool:'妖怪を待とう！おやつの吹き出しが出たらタップ', guidePlacePath:'ここに石畳を置こう', bathSigh1:'ふぅ～', bathSigh2:'いい湯だ～', guideServe:'妖怪を待とう！頭上のおやつの吹き出しをタップ', guideBuild2:'もう一つ温泉を建てよう', guideExpand:'ここをタップして領地を解放', poolLv:'Lv.{0}', secShort:'{0}秒', durHM:'{0}時間{1}分', acorns:'どんぐり', gems:'霊石',   lvl:'ボスLv',  modeBuild:'🔨 建設/強化', btnMove:'移動', modeDemolish:'🧨 撤去',     btnLang:'🌐 日本語',  btnDex:'📖 図鑑', btnShop:'🛒 店',   btnRoster:'🎒 隊列', btnFriend:'🤝 友達', btnSettings:'⚙️ 設定', btnCancel:'✕ 取消', btnExpand:'📜 拡張',  btnGacha:'✨ 召喚', shopTitle:'ブティック', buy:'購入', msgUnlock:'✨ 解放！', timeAuto:'🕐 自動', timeDay:'☀️ 昼', timeNight:'🌙 夜',
               offlineTitle:'♨️ おかえりなさい！', offlineAway:'不在時間', offlineEarned:'オフライン収益', offlineOk:'👌 受け取る', loginTitle:'📅 デイリーログイン', loginClaim:'🎁 受け取る', loginDone:'✅ 受取済み', loginStreak:'連続ログイン', loginDays:'日', gachaTitle:'✨ 妖怪召喚', gachaPityLabel:'天井', gachaFree:'🎁 デイリー無料', gachaSingle:'単発 (10💎)', gachaTen:'10連 (90💎)', gachaRates:'SSR 3% ｜ SR 20% ｜ R 77% ｜ 10連でSSR確定', gachaNew:'✨ 新！', gachaClose:'✕ 閉じる', gachaNoGems:'霊石不足！',
               loadStatus:'読み込み中...', loadInit:'初期化中...', loadMap:'マップ読み込み中...', loadGen:'島を生成中...', loadWorld:'世界を構築中...', loadYokai:'妖怪たちが集合中...', loadHeat:'温泉を温め中...', loadWelcome:'湯の谷へようこそ！', loadEnter:'【 タップして温泉へ 】', questLabel:'クエスト',
               btnExped:'🎒 探検', expedClaim:'🎁 受取！', saving:'💾 保存中...', expLabel:'経験値', loginToday:'本日の報酬', loginDay:'{0}日目', free:'無料', setLang:'🌐 言語', setMusic:'🎵 音楽', setSfx:'🔊 効果音', setVfx:'✨ エフェクト', setVfxHint:'* エフェクトを切ると動作が軽くなります。',
               optOn:'オン', optOff:'オフ', rosterEmpty:'まだ仲間がいません。', expedTitle:'🏯 遠くの村', expedStats:'距離: {0} km\n予想時間: {1} 秒\n予想報酬: {2}🌰 / {3}💎', expedPick:'👇 出撃メンバーを選択 👇', expedNone:'待機中の仲間がいません', expedGo:'[ 出発 ]', expedCancel:'[ やめる ]',
               expedStart:'探検隊、出発！', toastQuestDone:'🌟 クエスト完了！+{0}🌰', toastLvUp:'🎉 レベルアップ Lv{0}', toastIsland:'🏝️ {0} 解放！', toastNoFunds:'資金不足', toastSea:'🌊 見渡す限りの海...', toastCliff:'ここは断崖絶壁だ！', toastTapAgain:'もう一度タップで建設', toastNoSpace:'スペースが足りません。隣に建物があります', toastSpacingFixed:'温泉の配置を自動で整理しました', toastTerrainV3:'🏔️ 谷を作り直しました！温泉と装飾はそのまま、余った領地は {0}🌰 で返金したよ', toastExpedBusy:'別の隊がすでに出発中！', toastLandOk:'領地を解放！',
               toastLandCost:'拡張に {0} 🌰 必要', toastNeedAdj:'領地に隣接が必要', toastFenceUp:'柵を強化', toastWallUp:'城壁に強化', toastNeedAcorn:'{0} 🌰 必要', toastNeedGem:'{0} 💎 必要', toastQueued:'工事待機中', toastUpgradeQueued:'⏳ 強化を予約', toastDemolishQueued:'⏳ 撤去を予約',
               toastActivated:'✨ 開業！(+{0}EXP)', toastSpeedUp:'⏩ 加速 (-{0}💎)', toastNeedLv:'ボスLv.{0}で解放!', toastBuilding:'工事中🚧', toastBuildStart:'工事開始🚧', toastRefund:'💥 返金 (+{0})', toastDemolished:'💥 撤去', toastSsr:'✨ S級！',
               wxSnowFirst:'❄️ 湯の谷に初雪が...', wxSakuraFirst:'🌸 桜の季節が始まった...', wxSnow:'❄️ 寒波が到来、雪が降り出した...', wxSakura:'🌸 そよ風に桜が舞う...', wxClear:'☀️ 空が晴れた', qTut0:'空き地をタップして最初の温泉を建てよう', qTut1:'【🛒店】で石畳の道を買って敷こう', qTut2:'妖怪が来るのを待とう！頭上のおやつの吹き出しをタップ',
               qTut3:'貯めてもう一つ温泉を建てよう (2か所)', qTut4:'霧のそばの【💰】をタップして領地を解放', qServe:'妖怪を {0} 体もてなす', qBuild:'新しい温泉を開業', qExpand:'土地を購入' },
    'ko':    { btnMenu:'메뉴', guideBuild1:'여기를 눌러 첫 온천을 지어요', guideActivate:'온천을 눌러 영업 시작', guideBuildBtn:'[건설/강화] 버튼을 누르세요', guideShop:'[상점]에서 돌길을 사요', guideBuilding:'온천을 짓는 중이에요, 기다려요', guideServePool:'요괴를 기다려요! 간식 말풍선이 뜨면 누르세요', guidePlacePath:'여기에 돌길을 놓아요', bathSigh1:'후우~', bathSigh2:'좋다~', guideServe:'요괴를 기다려요! 머리 위 간식 말풍선을 누르세요', guideBuild2:'온천을 하나 더 지어요', guideExpand:'여기를 눌러 영지 해제', poolLv:'Lv.{0}', secShort:'{0}초', durHM:'{0}시간 {1}분', acorns:'도토리',  gems:'영석',   lvl:'보스 Lv', modeBuild:'🔨 건설/강화', btnMove:'이동', modeDemolish:'🧨 철거',     btnLang:'🌐 한국어',  btnDex:'📖 도감', btnShop:'🛒 상점', btnRoster:'🎒 로스터', btnFriend:'🤝 친구', btnSettings:'⚙️ 설정', btnCancel:'✕ 취소', btnExpand:'📜 영지구매', btnGacha:'✨ 소환', shopTitle:'부티크', buy:'구매', msgUnlock:'✨ 해제!', timeAuto:'🕐 자동', timeDay:'☀️ 낮', timeNight:'🌙 밤',
               offlineTitle:'♨️ 어서 오세요!', offlineAway:'자리 비운 시간', offlineEarned:'오프라인 수익', offlineOk:'👌 받기', loginTitle:'📅 매일 로그인 보상', loginClaim:'🎁 받기！', loginDone:'✅ 수령 완료', loginStreak:'연속 로그인', loginDays:'일', gachaTitle:'✨ 요괴 소환', gachaPityLabel:'천장', gachaFree:'🎁 매일 무료', gachaSingle:'단뽑 (10💎)', gachaTen:'10연뽑 (90💎)', gachaRates:'SSR 3% ｜ SR 20% ｜ R 77% ｜ 10연 SSR 확정', gachaNew:'✨ 신규！', gachaClose:'✕ 닫기', gachaNoGems:'영석 부족！',
               loadStatus:'불러오는 중...', loadInit:'초기화 중...', loadMap:'지도 불러오는 중...', loadGen:'섬 생성 중...', loadWorld:'세계 만드는 중...', loadYokai:'요괴 배치 중...', loadHeat:'온천 데우는 중...', loadWelcome:'온천 계곡에 오신 것을 환영합니다!', loadEnter:'【 눌러서 온천으로 입장 】',
               questLabel:'퀘스트', btnExped:'🎒 탐험', expedClaim:'🎁 보상 받기!', saving:'💾 저장 중...', expLabel:'경험치', loginToday:'오늘의 보상', loginDay:'{0}일차', free:'무료', setLang:'🌐 언어', setMusic:'🎵 음악', setSfx:'🔊 효과음', setVfx:'✨ 이펙트',
               setVfxHint:'* 이펙트를 끄면 성능이 향상됩니다.', optOn:'켜짐', optOff:'꺼짐', rosterEmpty:'아직 동료가 없습니다.', expedTitle:'🏯 먼 마을', expedStats:'거리: {0} km\n예상 시간: {1}초\n예상 보상: {2}🌰 / {3}💎', expedPick:'👇 출전 멤버 선택 👇', expedNone:'대기 중인 동료가 없습니다',
               expedGo:'[ 출발 ]', expedCancel:'[ 취소 ]', expedStart:'탐험대 출발!', toastQuestDone:'🌟 퀘스트 완료! +{0}🌰', toastLvUp:'🎉 레벨 업 Lv{0}', toastIsland:'🏝️ {0} 해제!', toastNoFunds:'자금 부족', toastSea:'🌊 끝없는 바다...', toastCliff:'여기는 깎아지른 절벽이다!', toastTapAgain:'한 번 더 누르면 건설', toastNoSpace:'공간이 부족합니다. 옆에 건물이 있어요', toastSpacingFixed:'온천 위치를 자동으로 정리했어요', toastTerrainV3:'🏔️ 계곡을 새로 정리했어요! 온천과 장식은 그대로, 줄어든 영지는 {0}🌰 으로 환불했어요',
               toastExpedBusy:'이미 탐험대가 나가 있습니다!', toastLandOk:'영지 해제!', toastLandCost:'확장에 {0} 🌰 필요', toastNeedAdj:'영지와 인접해야 합니다', toastFenceUp:'울타리 강화', toastWallUp:'성벽 강화', toastNeedAcorn:'{0} 🌰 필요', toastNeedGem:'{0} 💎 필요',
               toastQueued:'공사 대기 중', toastUpgradeQueued:'⏳ 강화 예약', toastDemolishQueued:'⏳ 철거 예약', toastActivated:'✨ 가동! (+{0}EXP)', toastSpeedUp:'⏩ 가속 (-{0}💎)', toastNeedLv:'보스 Lv.{0} 필요!', toastBuilding:'공사 중🚧', toastBuildStart:'공사 시작🚧',
               toastRefund:'💥 환불 (+{0})', toastDemolished:'💥 철거', toastSsr:'✨ S급!', wxSnowFirst:'❄️ 온천 계곡의 첫눈...', wxSakuraFirst:'🌸 벚꽃 시즌이 시작되었다...', wxSnow:'❄️ 한파가 몰려와 눈이 내린다...', wxSakura:'🌸 산들바람에 벚꽃이 흩날린다...', wxClear:'☀️ 날씨가 맑게 갰다',
               qTut0:'빈 땅을 눌러 첫 온천을 지으세요', qTut1:'【🛒상점】에서 돌길을 사서 깔아 보세요', qTut2:'요괴를 기다리세요! 머리 위 간식 말풍선을 누르세요', qTut3:'돈을 모아 온천을 하나 더 지으세요 (2곳)', qTut4:'안개 옆 【💰】를 눌러 영지를 해제하세요', qServe:'요괴 {0}마리 접대', qBuild:'새 온천 가동', qExpand:'영지 구매' },
    'en':    { btnMenu:'Menu', guideBuild1:'Tap here to build your first hot spring', guideActivate:'Tap the spring to open it', guideBuildBtn:'Tap the [Build/Up] button', guideShop:'Open [Shop] to buy a stone path', guideBuilding:'Your spring is being built — wait for it', guideServePool:'Wait for a yokai! Tap the snack bubble when it appears', guidePlacePath:'Place the stone path here', bathSigh1:'Fuuu~', bathSigh2:'So relaxing~', guideServe:'Wait for a yokai! Tap the snack bubble above its head', guideBuild2:'Build another hot spring', guideExpand:'Tap here to unlock new land', poolLv:'Lv.{0}', secShort:'{0}s', durHM:'{0}h {1}m', acorns:'Acorns',  gems:'Gems',   lvl:'Boss Lv', modeBuild:'🔨 Build/Up',  btnMove:'Move', modeDemolish:'🧨 Demolish', btnLang:'🌐 English', btnDex:'📖 Dex',   btnShop:'🛒 Shop', btnRoster:'🎒 Roster', btnFriend:'🤝 Friend', btnSettings:'⚙️ Settings', btnCancel:'✕ Cancel', btnExpand:'📜 Expand', btnGacha:'✨ Summon', shopTitle:'Boutique', buy:'Buy', msgUnlock:'✨ Unlocked!', timeAuto:'🕐 Auto', timeDay:'☀️ Day', timeNight:'🌙 Night',
               offlineTitle:'♨️ Welcome back!', offlineAway:'Time away', offlineEarned:'Offline earnings', offlineOk:'👌 Collect', loginTitle:'📅 Daily Login Bonus', loginClaim:'🎁 Claim!', loginDone:'✅ Claimed', loginStreak:'Login Streak', loginDays:'days', gachaTitle:'✨ Yokai Summon', gachaPityLabel:'Pity', gachaFree:'🎁 Daily Free', gachaSingle:'Single (10💎)', gachaTen:'10-Pull (90💎)', gachaRates:'SSR 3% ｜ SR 20% ｜ R 77% ｜ SSR guaranteed every 10', gachaNew:'✨ New!', gachaClose:'✕ Close', gachaNoGems:'Not enough Gems!',
               loadStatus:'Loading...', loadInit:'Initializing...', loadMap:'Reading map...', loadGen:'Generating islands...', loadWorld:'Building the world...', loadYokai:'Yokai are getting ready...', loadHeat:'Heating the springs...',
               loadWelcome:'Welcome to Onsen Valley!', loadEnter:'[ Tap to enter the onsen ]', questLabel:'Quest', btnExped:'🎒 Explore', expedClaim:'🎁 Claim!', saving:'💾 Saving...', expLabel:'EXP', loginToday:'Today\'s reward', loginDay:'Day {0}',
               free:'FREE', setLang:'🌐 Language', setMusic:'🎵 Music', setSfx:'🔊 SFX', setVfx:'✨ VFX', setVfxHint:'* Disable VFX for better performance.', optOn:'ON', optOff:'OFF', rosterEmpty:'Empty Roster.', expedTitle:'🏯 Distant Village',
               expedStats:'Distance: {0} km\nEst. time: {1} s\nEst. loot: {2}🌰 / {3}💎', expedPick:'👇 Choose your team 👇', expedNone:'No idle companions', expedGo:'[ Dispatch ]', expedCancel:'[ Cancel ]', expedStart:'Expedition departs!',
               toastQuestDone:'🌟 Quest complete! +{0}🌰', toastLvUp:'🎉 Level Up! Lv{0}', toastIsland:'🏝️ {0} unlocked!', toastNoFunds:'Not enough funds', toastSea:'🌊 Endless sea...', toastCliff:'It\'s a sheer cliff!', toastTapAgain:'Tap again to build', toastNoSpace:'Not enough space — something is next to it', toastSpacingFixed:'Hot springs were rearranged automatically', toastTerrainV3:'🏔️ The valley was reshaped! Your springs and decor are kept; land that no longer fits was refunded as {0}🌰',
               toastExpedBusy:'A team is already out!', toastLandOk:'Land unlocked!', toastLandCost:'Expansion costs {0} 🌰', toastNeedAdj:'Must border your land', toastFenceUp:'Fence upgraded', toastWallUp:'Upgraded to wall',
               toastNeedAcorn:'Need {0} 🌰', toastNeedGem:'Need {0} 💎', toastQueued:'Work queued', toastUpgradeQueued:'⏳ Upgrade queued', toastDemolishQueued:'⏳ Demolish queued', toastActivated:'✨ Activated! (+{0} EXP)',
               toastSpeedUp:'⏩ Speed up (-{0}💎)', toastNeedLv:'Requires Boss Lv.{0}!', toastBuilding:'Building🚧', toastBuildStart:'Construction started🚧', toastRefund:'💥 Refund (+{0})', toastDemolished:'💥 Demolished', toastSsr:'✨ S-Rank!',
               wxSnowFirst:'❄️ First snow in Onsen Valley...', wxSakuraFirst:'🌸 Cherry blossom season begins...', wxSnow:'❄️ A cold snap hits, it\'s snowing...', wxSakura:'🌸 A soft breeze scatters petals...', wxClear:'☀️ The sky clears up',
               qTut0:'Tap empty land to build your first onsen', qTut1:'Open [🛒 Shop] and lay a stone path', qTut2:'Wait for yokai to soak! Tap the snack bubble above them', qTut3:'Save up and build another onsen (2 total)',
               qTut4:'Tap the [💰] by the fog to unlock land', qServe:'Serve {0} yokai', qBuild:'Open a new onsen', qExpand:'Buy new land' },
    'es':    { btnMenu:'Menú', guideBuild1:'Toca aquí para construir tu primer onsen', guideActivate:'Toca el onsen para abrirlo', guideBuildBtn:'Toca el botón [Construir]', guideShop:'Abre [Tienda] y compra un camino', guideBuilding:'Tu onsen se está construyendo', guideServePool:'¡Espera a un yokai! Toca la burbuja de bocadillo cuando aparezca', guidePlacePath:'Coloca el camino aquí', bathSigh1:'Ahh~', bathSigh2:'Qué relajante~', guideServe:'¡Espera a un yokai! Toca la burbuja de bocadillo sobre su cabeza', guideBuild2:'Construye otro onsen', guideExpand:'Toca aquí para desbloquear terreno', poolLv:'Niv.{0}', secShort:'{0}s', durHM:'{0} h {1} min', acorns:'Bellotas',gems:'Gemas',  lvl:'Nivel',   modeBuild:'🔨 Construir',  btnMove:'Mover', modeDemolish:'🧨 Demoler',  btnLang:'🌐 Español', btnDex:'📖 Códice',btnShop:'🛒 Tienda',btnRoster:'🎒 Equipo',btnFriend:'🤝 Amigo', btnSettings:'⚙️ Ajustes', btnCancel:'✕ Cancelar', btnExpand:'📜 Expandir', btnGacha:'✨ Invocar', shopTitle:'Boutique', buy:'Comprar', msgUnlock:'✨ ¡Desbloqueado!', timeAuto:'🕐 Auto', timeDay:'☀️ Día', timeNight:'🌙 Noche',
               offlineTitle:'♨️ ¡Bienvenido de nuevo!', offlineAway:'Tiempo fuera', offlineEarned:'Ganancias sin conexión', offlineOk:'👌 Recoger', loginTitle:'📅 Bono de Inicio Diario', loginClaim:'🎁 Reclamar', loginDone:'✅ Reclamado', loginStreak:'Racha de Inicio', loginDays:'días', gachaTitle:'✨ Invocar Yokai', gachaPityLabel:'Piedad', gachaFree:'🎁 Gratis Diario', gachaSingle:'Individual (10💎)', gachaTen:'10 Tiros (90💎)', gachaRates:'SSR 3% ｜ SR 20% ｜ R 77% ｜ SSR garantizado cada 10', gachaNew:'✨ ¡Nuevo!', gachaClose:'✕ Cerrar', gachaNoGems:'¡Gemas insuficientes!',
               loadStatus:'Cargando...', loadInit:'Iniciando...', loadMap:'Leyendo el mapa...', loadGen:'Generando islas...', loadWorld:'Creando el mundo...', loadYokai:'Los yokai se preparan...', loadHeat:'Calentando las aguas...',
               loadWelcome:'¡Bienvenido al Valle Onsen!', loadEnter:'[ Toca para entrar al onsen ]', questLabel:'Misión', btnExped:'🎒 Explorar', expedClaim:'🎁 ¡Reclamar!', saving:'💾 Guardando...', expLabel:'EXP', loginToday:'Recompensa de hoy',
               loginDay:'Día {0}', free:'GRATIS', setLang:'🌐 Idioma', setMusic:'🎵 Música', setSfx:'🔊 Efectos', setVfx:'✨ Visuales', setVfxHint:'* Desactiva los efectos para mejorar el rendimiento.', optOn:'SÍ', optOff:'NO',
               rosterEmpty:'Equipo vacío.', expedTitle:'🏯 Aldea lejana', expedStats:'Distancia: {0} km\nTiempo est.: {1} s\nBotín est.: {2}🌰 / {3}💎', expedPick:'👇 Elige a tu equipo 👇', expedNone:'No hay compañeros disponibles',
               expedGo:'[ Enviar ]', expedCancel:'[ Cancelar ]', expedStart:'¡La expedición parte!', toastQuestDone:'🌟 ¡Misión cumplida! +{0}🌰', toastLvUp:'🎉 ¡Subes a Nv{0}!', toastIsland:'🏝️ ¡{0} desbloqueada!',
               toastNoFunds:'Fondos insuficientes', toastSea:'🌊 Mar infinito...', toastCliff:'¡Es un acantilado!', toastTapAgain:'Toca otra vez para construir', toastNoSpace:'Espacio insuficiente: hay algo al lado', toastSpacingFixed:'Termas reorganizadas automáticamente', toastTerrainV3:'🏔️ ¡El valle fue remodelado! Conservas tus termas y decoración; el terreno que ya no encaja se reembolsó como {0}🌰', toastExpedBusy:'¡Ya hay un equipo fuera!', toastLandOk:'¡Terreno desbloqueado!', toastLandCost:'Expandir cuesta {0} 🌰',
               toastNeedAdj:'Debe colindar con tu terreno', toastFenceUp:'Valla mejorada', toastWallUp:'Mejorada a muralla', toastNeedAcorn:'Necesitas {0} 🌰', toastNeedGem:'Necesitas {0} 💎', toastQueued:'Obra en cola',
               toastUpgradeQueued:'⏳ Mejora programada', toastDemolishQueued:'⏳ Demolición programada', toastActivated:'✨ ¡Activado! (+{0} EXP)', toastSpeedUp:'⏩ Acelerar (-{0}💎)', toastNeedLv:'¡Requiere Nivel {0}!', toastBuilding:'Construyendo🚧',
               toastBuildStart:'Obra iniciada🚧', toastRefund:'💥 Reembolso (+{0})', toastDemolished:'💥 Demolido', toastSsr:'✨ ¡Rango S!', wxSnowFirst:'❄️ Primera nevada en el Valle Onsen...', wxSakuraFirst:'🌸 Comienza la temporada de sakura...',
               wxSnow:'❄️ Llega el frío, está nevando...', wxSakura:'🌸 Una brisa suave esparce pétalos...', wxClear:'☀️ El cielo se despeja', qTut0:'Toca un terreno vacío para construir tu primer onsen',
               qTut1:'Abre [🛒 Tienda] y coloca un camino de piedra', qTut2:'¡Espera a los yokai! Toca la burbuja de bocadillo sobre ellos', qTut3:'Ahorra y construye otro onsen (2 en total)', qTut4:'Toca el [💰] junto a la niebla para desbloquear terreno',
               qServe:'Atiende a {0} yokai', qBuild:'Abre un nuevo onsen', qExpand:'Compra terreno nuevo' }
};

// v1.0.71 獎勵廣告 / 商店禮包 / 本機數據（新字串：繁中 + 英文；其他語言自動退回英文）
Object.assign(i18n.zh, {
    adOffline:'📺 看廣告 ×2（今日剩 {0} 次）', adOfflineUsed:'✅ 已領取雙倍', adUsedUp:'📺 今日次數已用完',
    adHintClock:'偵測到裝置時間異常（時間被往回調），暫時無法觀看廣告，請校正時間。', adHintPlacement:'這個項目今日的次數已用完，台北時間 00:00 重置。', adHintTotal:'今日廣告總次數已達 {0} 次上限，台北時間 00:00 重置。',
    adFailed:'廣告沒看完，沒有獲得獎勵', adBusy:'請稍候再試',
    adSpeedTitle:'⏩ 加速施工', adSpeedLeft:'剩餘時間：{0}', adSpeedGem:'💎 花 {0}💎 立即完成', adSpeedAd:'📺 看廣告縮短 30 分鐘（剩 {0} 次）', adSpeedDone:'⏩ 縮短 30 分鐘！', adSpeedGone:'施工已完成，沒有扣次數', adSpeedNoGem:'靈石不足！', adSpeedClose:'關閉',
    adGacha:'📺 看廣告免費單抽（剩 {0} 次）',
    adShopRow:'📺 看廣告得 5💎', adShopLeft:'今日剩 {0} 次', adShopWatch:'觀看', adShopDone:'+5 💎',
    shopTabDecor:'🏮 裝飾', shopTabGem:'💎 靈石・禮包',
    iapSoon:'即將推出', iapGemPack:'靈石包', iapGemPackD:'一次補充大量靈石', iapStarter:'新手禮包', iapStarterD:'靈石＋稀有妖怪＋專屬裝飾（限購一次）', iapMonth:'月卡', iapMonthD:'連續 30 天每日領靈石・離線上限提升', iapNoAds:'去除廣告', iapNoAdsD:'獎勵直接領取，不必看廣告',
    statsRow:'📊 本機數據', statsView:'查看', statsTitle:'📊 本機數據', statsNote:'* 僅存在這台裝置，不會上傳。保留最近約 30 天。', statsBack:'返回', statsEmpty:'目前還沒有紀錄。',
    statsLine:'{0}　開啟 {1} 次｜廣告 {2} 次', statsTotal:'近 30 天合計：開啟 {0} 次｜廣告 {1} 次',
    plOffline2x:'離線×2', plSpeedup:'加速', plFreedraw:'免費抽', plShopgem:'商店'
});
Object.assign(i18n.en, {
    adOffline:'📺 Watch ad ×2 ({0} left today)', adOfflineUsed:'✅ Doubled', adUsedUp:'📺 No ads left today',
    adHintClock:'Device clock looks wrong (set back); ads are unavailable. Please fix your time.', adHintPlacement:'No more of this ad today. Resets at 00:00 Taipei time.', adHintTotal:'Daily ad limit ({0}) reached. Resets at 00:00 Taipei time.',
    adFailed:'Ad not finished — no reward', adBusy:'Please wait',
    adSpeedTitle:'⏩ Speed up', adSpeedLeft:'Time left: {0}', adSpeedGem:'💎 Finish now ({0}💎)', adSpeedAd:'📺 Watch ad: -30 min ({0} left)', adSpeedDone:'⏩ -30 minutes!', adSpeedGone:'Already finished — not counted', adSpeedNoGem:'Not enough Gems!', adSpeedClose:'Close',
    adGacha:'📺 Free single pull by ad ({0} left)',
    adShopRow:'📺 Watch ad for 5💎', adShopLeft:'{0} left today', adShopWatch:'Watch', adShopDone:'+5 💎',
    shopTabDecor:'🏮 Decor', shopTabGem:'💎 Gems & Packs',
    iapSoon:'Coming soon', iapGemPack:'Gem Packs', iapGemPackD:'Top up Gems', iapStarter:'Starter Pack', iapStarterD:'Gems + rare yokai + decor (one-time)', iapMonth:'Monthly Pass', iapMonthD:'Daily Gems for 30 days, higher offline cap', iapNoAds:'Remove Ads', iapNoAdsD:'Get rewards instantly, no ads',
    statsRow:'📊 Local stats', statsView:'View', statsTitle:'📊 Local stats', statsNote:'* Stored on this device only. Never uploaded. Last ~30 days.', statsBack:'Back', statsEmpty:'No records yet.',
    statsLine:'{0}  opens {1} | ads {2}', statsTotal:'Last 30 days: opens {0} | ads {1}',
    plOffline2x:'Offline×2', plSpeedup:'Speed-up', plFreedraw:'Free pull', plShopgem:'Shop'
});

const yokaiDatabase = [
    { id: 0, key: 'yk_0', emoji: '🦊', rarity: 'SSR', favorite: 0, springBonus: 0.15, expedBonus: { a: 0, g: 0.15, t: 0 }, 
      colors: { body: 0xffa502, blush: 0xff4757 }, 
      name: { zh: '九尾狐', 'zh-CN': '九尾狐', ja: '九尾の狐', ko: '구미호', en: 'Kitsune', es: 'Kitsune' }, affection: 0, unlocked: false, 
      trait: { zh: '尋寶 (靈石+15%)', 'zh-CN': '寻宝 (灵石+15%)', ja: '宝探し (霊石+15%)', ko: '보물찾기 (영석+15%)', en: 'Radar (Gem +15%)', es: 'Radar (Gemas +15%)' }, 
      lore: { zh: '曾是一位神靈的使者。', 'zh-CN': '曾是一位神灵的使者。', ja: 'かつて神の使いだった。', ko: '과거 신의 사자였다.', en: 'A divine messenger.', es: 'Un mensajero divino.' } },
      
    { id: 1, key: 'yk_1', emoji: '🐸', rarity: 'R', favorite: 2, expedBonus: { a: 0, g: 0, t: 0.2 }, 
      colors: { body: 0x2ed573, blush: 0x1e90ff }, 
      name: { zh: '溫泉蛙', 'zh-CN': '温泉蛙', ja: '温泉カエル', ko: '온천 개구리', en: 'Frog', es: 'Rana' }, affection: 0, unlocked: false, 
      trait: { zh: '帶路 (時間-20%)', 'zh-CN': '带路 (时间-20%)', ja: '道案内 (時間-20%)', ko: '길잡이 (시간-20%)', en: 'Pathfinder (Time -20%)', es: 'Guía (Tiempo -20%)' }, 
      lore: { zh: '歌聲能維持水溫。', 'zh-CN': '歌声能维持水温。', ja: '歌声で湯温を保つ。', ko: '노래로 수온을 유지한다.', en: 'Song maintains heat.', es: 'Su canto calienta el agua.' } },
      
    { id: 2, key: 'yk_2', emoji: '🐼', rarity: 'SR', favorite: 3, expedBonus: { a: 0.3, g: 0, t: 0 }, 
      colors: { body: 0xf1f2f6, blush: 0x2f3542 }, 
      name: { zh: '竹熊貓', 'zh-CN': '竹熊猫', ja: 'パンダ', ko: '대나무 판다', en: 'Panda', es: 'Panda' }, affection: 0, unlocked: false, 
      trait: { zh: '滿載 (橡子+30%)', 'zh-CN': '满载 (橡子+30%)', ja: '大盛り (どんぐり+30%)', ko: '가득 (도토리+30%)', en: 'Hoarder (Acorn +30%)', es: 'Acaparador (Bellota +30%)' }, 
      lore: { zh: '為了讓毛皮蓬鬆而來。', 'zh-CN': '为了让毛皮蓬松而来。', ja: '毛並みをフワフワにするため。', ko: '털을 푹신하게 하려고 온다.', en: 'Bathes for fluffy fur.', es: 'Se baña para esponjar su pelaje.' } },
      
    { id: 3, key: 'yk_3', emoji: '👻', rarity: 'R', favorite: 1, expedBonus: { a: 0.1, g: 0, t: 0.1 },
      colors: { body: 0xdfe6e9, blush: 0xa4b0be },
      name: { zh: '小幽靈', 'zh-CN': '小幽灵', ja: '子幽霊', ko: '꼬마 유령', en: 'Ghost', es: 'Fantasmita' }, affection: 0, unlocked: false,
      trait: { zh: '飄浮 (橡子+10%, 時間-10%)', 'zh-CN': '飘浮 (橡子+10%, 时间-10%)', ja: '浮遊 (どんぐり+10%, 時間-10%)', ko: '부유 (도토리+10%, 시간-10%)', en: 'Float (Acorn+10%, Time-10%)', es: 'Flotar (Bellota+10%, Tiempo-10%)' },
      lore: { zh: '常常飄過溫泉池底。', 'zh-CN': '常常飘过温泉池底。', ja: 'よく温泉の底を漂っている。', ko: '온천 바닥을 자주 떠다닌다.', en: 'Floats through floors.', es: 'Flota por el fondo de la piscina.' } },

    // ── 召喚限定妖怪（S級池）────────────────────────────────────────
    { id: 4, key: 'yk_4', emoji: '🌸', rarity: 'SSR', favorite: 0, springBonus: 0.2, expedBonus: { a: 0.2, g: 0.1, t: 0 },
      colors: { body: 0xff7eb3, blush: 0xfd79a8 },
      name: { zh: '櫻花精', 'zh-CN': '樱花精', ja: '桜精', ko: '벚꽃 정령', en: 'Sakura Spirit', es: 'Espíritu Sakura' }, affection: 0, unlocked: false,
      trait: { zh: '花語 (橡子+20%, 靈石+10%)', 'zh-CN': '花语 (橡子+20%, 灵石+10%)', ja: '花言葉 (どんぐり+20%, 霊石+10%)', ko: '꽃말 (도토리+20%, 영석+10%)', en: 'Bloom (Acorn+20%, Gem+10%)', es: 'Flor (Bellota+20%, Gema+10%)' },
      lore: { zh: '每逢春日，以花瓣雨治癒疲憊旅人。', 'zh-CN': '每逢春日，以花瓣雨治愈疲惫旅人。', ja: '春になると花びらの雨で旅人を癒す。', ko: '봄마다 꽃잎 비로 지친 나그네를 치유한다.', en: 'Each spring, heals travelers with a rain of petals.', es: 'Cada primavera sana viajeros con lluvia de pétalos.' } },

    { id: 5, key: 'yk_5', emoji: '🐢', rarity: 'SR', favorite: 2, expedBonus: { a: 0.15, g: 0, t: 0.15 },
      colors: { body: 0x00b894, blush: 0x55efc4 },
      name: { zh: '玄武龜', 'zh-CN': '玄武龟', ja: '玄武の亀', ko: '현무 거북', en: 'Genbu Turtle', es: 'Tortuga Genbu' }, affection: 0, unlocked: false,
      trait: { zh: '長壽 (橡子+15%, 時間-15%)', 'zh-CN': '长寿 (橡子+15%, 时间-15%)', ja: '長寿 (どんぐり+15%, 時間-15%)', ko: '장수 (도토리+15%, 시간-15%)', en: 'Longevity (Acorn+15%, Time-15%)', es: 'Longevidad (Bellota+15%, Tiempo-15%)' },
      lore: { zh: '守護溫泉谷千年，步伐緩慢卻充滿智慧。', 'zh-CN': '守护温泉谷千年，步伐缓慢却充满智慧。', ja: '温泉谷を千年守ってきた、歩みは遅いが知恵に満ちている。', ko: '온천 계곡을 천 년간 지켜온 느리지만 지혜로운 존재.', en: 'Guarded Onsen Valley for a millennium — slow but wise.', es: 'Guardó el Valle Onsen por milenios, lento pero sabio.' } },

    { id: 6, key: 'yk_6', emoji: '🦁', rarity: 'SSR', favorite: 1, springBonus: 0.25, expedBonus: { a: 0.25, g: 0.15, t: 0 },
      colors: { body: 0xfdcb6e, blush: 0xe17055 },
      name: { zh: '雷獅', 'zh-CN': '雷狮', ja: '雷獅', ko: '뇌사자', en: 'Thunder Lion', es: 'León del Trueno' }, affection: 0, unlocked: false,
      trait: { zh: '閃電 (橡子+25%, 靈石+15%)', 'zh-CN': '闪电 (橡子+25%, 灵石+15%)', ja: '稲妻 (どんぐり+25%, 霊石+15%)', ko: '번개 (도토리+25%, 영석+15%)', en: 'Lightning (Acorn+25%, Gem+15%)', es: 'Rayo (Bellota+25%, Gema+15%)' },
      lore: { zh: '雨夜現身，為溫泉帶來天然電熱能量。', 'zh-CN': '雨夜现身，为温泉带来天然电热能量。', ja: '雨夜に現れ温泉に天然の電気エネルギーをもたらす。', ko: '비 오는 밤 온천에 천연 전기 에너지를 가져온다.', en: 'Appears on rainy nights bringing electric energy to the springs.', es: 'Aparece en noches lluviosas trayendo energía eléctrica.' } },

    { id: 7, key: 'yk_7', emoji: '🐰', rarity: 'SR', favorite: 3, expedBonus: { a: 0, g: 0.2, t: 0 },
      colors: { body: 0xa29bfe, blush: 0x6c5ce7 },
      name: { zh: '月兔', 'zh-CN': '月兔', ja: '月の兎', ko: '달 토끼', en: 'Moon Rabbit', es: 'Conejo Lunar' }, affection: 0, unlocked: false,
      trait: { zh: '夜舞 (靈石+20%)', 'zh-CN': '夜舞 (灵石+20%)', ja: '夜舞 (霊石+20%)', ko: '밤춤 (영석+20%)', en: 'Night Dance (Gem+20%)', es: 'Danza Nocturna (Gema+20%)' },
      lore: { zh: '月圓之夜在水面起舞，令旅人忘憂。', 'zh-CN': '月圆之夜在水面起舞，令旅人忘忧。', ja: '満月の夜に水面で踊り旅人の悩みを忘れさせる。', ko: '보름달 밤 수면 위에서 춤추며 나그네의 걱정을 녹인다.', en: 'Dances on water under the full moon, washing away worries.', es: 'Baila sobre el agua en luna llena, disipando penas.' } },

    { id: 8, key: 'yk_8', emoji: '🍄', rarity: 'R', favorite: 2, expedBonus: { a: 0.1, g: 0, t: 0 },
      colors: { body: 0xe17055, blush: 0xfab1a0 },
      name: { zh: '蘑菇精', 'zh-CN': '蘑菇精', ja: 'キノコ精', ko: '버섯 정령', en: 'Mushroom Sprite', es: 'Duende Seta' }, affection: 0, unlocked: false,
      trait: { zh: '孢子 (橡子+10%)', 'zh-CN': '孢子 (橡子+10%)', ja: '胞子 (どんぐり+10%)', ko: '포자 (도토리+10%)', en: 'Spore (Acorn+10%)', es: 'Espora (Bellota+10%)' },
      lore: { zh: '喜歡在溫泉邊撒播快樂孢子，讓人心情大好。', 'zh-CN': '喜欢在温泉边撒播快乐孢子。', ja: '温泉そばに喜びの胞子を撒く。', ko: '온천 옆에 행복 포자를 뿌린다.', en: 'Scatters happy spores near the springs.', es: 'Dispersa esporas felices cerca de las aguas.' } },

    { id: 9, key: 'yk_9', emoji: '🌊', rarity: 'R', favorite: 1, expedBonus: { a: 0, g: 0, t: 0.15 },
      colors: { body: 0x74b9ff, blush: 0x0984e3 },
      name: { zh: '海龍童子', 'zh-CN': '海龙童子', ja: '海龍の子', ko: '바다 용 동자', en: 'Sea Dragon Child', es: 'Niño Dragón Mar' }, affection: 0, unlocked: false,
      trait: { zh: '水流 (時間-15%)', 'zh-CN': '水流 (时间-15%)', ja: '水流 (時間-15%)', ko: '수류 (시간-15%)', en: 'Tide (Time-15%)', es: 'Marea (Tiempo-15%)' },
      lore: { zh: '從海底慕名而來，只為泡一泡傳說中的溫泉。', 'zh-CN': '从海底慕名而来，只为泡传说中的温泉。', ja: '伝説の温泉に入るため海底からやってきた。', ko: '전설의 온천을 즐기러 해저에서 올라왔다.', en: 'Climbed from the deep sea just to soak in the legendary springs.', es: 'Salió del fondo del mar solo para disfrutar de los manantiales legendarios.' } }
];

// ── 召喚池配置 ─────────────────────────────────────────────────────
const gachaPool = {
    SSR: [0, 4, 6],   // 九尾狐・櫻花精・雷獅
    SR:  [2, 5, 7],   // 竹熊貓・玄武龜・月兔
    R:   [1, 3, 8, 9] // 溫泉蛙・小幽靈・蘑菇精・海龍童子
};

// ── 每日登入獎勵表（7天一循環）─────────────────────────────────────
const loginRewardTable = [
    { acorn: 100, gem: 0,  icon: '🌰', label: { zh:'100🌰', 'zh-CN':'100🌰', ja:'100🌰', ko:'100🌰', en:'100🌰', es:'100🌰' } },
    { acorn:   0, gem: 5,  icon: '💎', label: { zh:'5💎',   'zh-CN':'5💎',   ja:'5💎',   ko:'5💎',   en:'5💎',   es:'5💎'   } },
    { acorn: 200, gem: 0,  icon: '🌰', label: { zh:'200🌰', 'zh-CN':'200🌰', ja:'200🌰', ko:'200🌰', en:'200🌰', es:'200🌰' } },
    { acorn:   0, gem: 10, icon: '💎', label: { zh:'10💎',  'zh-CN':'10💎',  ja:'10💎',  ko:'10💎',  en:'10💎',  es:'10💎'  } },
    { acorn: 300, gem: 0,  icon: '🌰', label: { zh:'300🌰', 'zh-CN':'300🌰', ja:'300🌰', ko:'300🌰', en:'300🌰', es:'300🌰' } },
    { acorn:   0, gem: 15, icon: '💎', label: { zh:'15💎',  'zh-CN':'15💎',  ja:'15💎',  ko:'15💎',  en:'15💎',  es:'15💎'  } },
    { acorn: 500, gem: 30, icon: '🎁', label: { zh:'500🌰+30💎', 'zh-CN':'500🌰+30💎', ja:'500🌰+30💎', ko:'500🌰+30💎', en:'500🌰+30💎', es:'500🌰+30💎' } },
];

// ── v1.0.94 妖怪資料輔助（純函式，測試會以標記擷取這一段）────────────────────────────
// YOKAI_HELPERS_START
// 點心：索引即 favorite 欄位值。要加新點心只需在這裡加一項（favorite 以 % SNACKS.length 折回）
const SNACKS = [
    { emoji: '🍡', name: { zh: '糰子', 'zh-CN': '团子', ja: 'だんご', ko: '경단', en: 'Dango', es: 'Dango' } },
    { emoji: '🍼', name: { zh: '牛奶', 'zh-CN': '牛奶', ja: '牛乳', ko: '우유', en: 'Milk', es: 'Leche' } },
    { emoji: '🍵', name: { zh: '抹茶', 'zh-CN': '抹茶', ja: '抹茶', ko: '말차', en: 'Matcha', es: 'Matcha' } },
    { emoji: '🍙', name: { zh: '飯糰', 'zh-CN': '饭团', ja: 'おにぎり', ko: '주먹밥', en: 'Rice Ball', es: 'Onigiri' } }
];
// 最愛點心索引：data.js 的 favorite 欄位優先；沒有（或超出範圍）就以 id 決定性推出（不寫進存檔）
function yokaiFavorite(y) {
    if (!y) return 0;
    if (Number.isInteger(y.favorite) && y.favorite >= 0 && y.favorite < SNACKS.length) return y.favorite;
    let id = Number.isInteger(y.id) ? Math.abs(y.id) : 0;
    return ((id * 7 + 3) >>> 0) % SNACKS.length;
}
function yokaiById(id) { for (let i = 0; i < yokaiDatabase.length; i++) if (yokaiDatabase[i].id === id) return yokaiDatabase[i]; return null; }
// 溫泉 SSR 加成（橡子比例）：讀 data.js 的 springBonus 欄位；owned 是 ownedYokais 陣列（只取 id，數值一律查資料庫，舊存檔副本沒有欄位也沒關係）。上限 0.60（同舊版）
function springBonusTotal(owned) {
    let sum = 0;
    (owned || []).forEach(o => { let y = yokaiById(o && o.id); if (y && typeof y.springBonus === 'number' && y.springBonus > 0) sum += y.springBonus; });
    return Math.min(sum, 0.60);
}
// 遠征加成：讀 expedBonus { a: 橡子+, g: 靈石+, t: 時間- }；回傳乘數（與舊版逐項相加同值）
function expedMults(team) {
    let tMult = 1.0, aMult = 1.0, gMult = 1.0;
    (team || []).forEach(o => {
        let y = yokaiById(o && o.id), b = y && y.expedBonus; if (!b) return;
        if (b.a) aMult += b.a; if (b.g) gMult += b.g; if (b.t) tMult -= b.t;
    });
    return { tMult: tMult, aMult: aMult, gMult: gMult };
}
// 來訪權重：備貨點心 = 該妖怪最愛 → 權重 2，其他 1（機率最多為原本的 2 倍，且永遠 < 2 倍）。stock 不是有效點心索引 → 全部 1
function guestWeights(list, stock) {
    let ok = Number.isInteger(stock) && stock >= 0 && stock < SNACKS.length;
    return list.map(y => (ok && yokaiFavorite(y) === stock) ? 2 : 1);
}
// 依權重抽一隻（rnd 為 0..1 的亂數）
function pickWeighted(list, weights, rnd) {
    let tot = 0; weights.forEach(w => { tot += w; });
    let r = rnd * tot;
    for (let i = 0; i < list.length; i++) { r -= weights[i]; if (r < 0) return list[i]; }
    return list[list.length - 1];
}
// 召喚池（資料驅動，v1.0.94 r1）：可召喚 = 資料庫內 gacha !== false 的妖怪。
// 池 = ① gachaPool[rarity] 明確覆寫清單（只保留資料庫真有、且可召喚的 id；順序照清單，目前 10 隻的池與機率和 v1.0.93 完全相同）
//      ＋ ② 沒被任何覆寫清單列到的可召喚妖怪，依其 rarity 補進對應池（資料庫順序）→ 新增妖怪不必改清單就能抽到。
// 該稀有度沒有可召喚妖怪 → 回傳 []（不退回其他稀有度，否則保底會失效；由 gachaReady 在抽卡前攔下）
const GACHA_RARITIES = ['SSR', 'SR', 'R'];
function getGachaPool(rarity) {
    let cfg = (typeof gachaPool !== 'undefined' && gachaPool) ? gachaPool : {}, ok = {};
    yokaiDatabase.forEach(y => { if (y && y.gacha !== false && Number.isInteger(y.id)) ok[y.id] = y; });
    let listed = {}; Object.keys(cfg).forEach(r => { (Array.isArray(cfg[r]) ? cfg[r] : []).forEach(id => { listed[id] = true; }); });
    let p = [], seen = {};
    (Array.isArray(cfg[rarity]) ? cfg[rarity] : []).forEach(id => { if (ok[id] && !seen[id]) { seen[id] = true; p.push(id); } });
    yokaiDatabase.forEach(y => { if (y && ok[y.id] && !listed[y.id] && y.rarity === rarity && !seen[y.id]) { seen[y.id] = true; p.push(y.id); } });
    return p;
}
// 抽卡前檢查：三種稀有度（SSR/SR/R）都至少有一隻可召喚，保底與機率才成立；否則不准抽（呼叫端不扣資源、不動免費次數與保底）
function gachaReady() { return GACHA_RARITIES.every(r => getGachaPool(r).length > 0); }
// 點心泡泡：rnd1 < 0.4 → 直接是這隻妖怪的最愛；否則 rnd2 隨機挑一種（所以仍可能撞到最愛）
function pickBubbleSnack(y, rnd1, rnd2) { return rnd1 < 0.4 ? yokaiFavorite(y) : Math.min(SNACKS.length - 1, Math.floor(rnd2 * SNACKS.length)); }
// 點心結算：點對最愛 ❤️+2，否則 ❤️+1
function snackReward(y, snackIdx) { let hit = snackIdx === yokaiFavorite(y); return { hit: hit, affection: hit ? 2 : 1 }; }
// 讀取存檔的圖鑑陣列：每筆可帶 id（v1.0.94 起）；沒有 id 的舊存檔依陣列索引對應（索引＝舊版 id）。
// 存檔比資料庫長/短、缺項、格式壞掉都不會丟例外；沒有紀錄的妖怪保持預設（未解鎖、好感 0、最愛未知）。fk＝已知最愛
function applyDexSave(db, dex) {
    let byId = {};
    (Array.isArray(dex) ? dex : []).forEach((e, i) => { if (e && typeof e === 'object') byId[Number.isInteger(e.id) ? e.id : i] = e; });
    db.forEach(y => { let e = byId[y.id]; if (e) { y.unlocked = !!e.unlocked; y.affection = (typeof e.affection === 'number' && isFinite(e.affection)) ? e.affection : 0; y.favKnown = !!e.fk; } });
}
// 存檔用圖鑑陣列（索引＝資料庫順序，長度隨資料庫成長；100 隻也一樣）
function dexToSave(db) { return db.map(y => ({ id: y.id, unlocked: y.unlocked, affection: y.affection, fk: y.favKnown ? 1 : undefined })); }
// YOKAI_HELPERS_END

const itemDatabase = [
    { id: 'fence', emoji: '🪵', type: 'BASIC', price: 0, currency: 'FREE', isLight: false, isWall: true, 
      name: {zh:'木籬笆(可升級)', 'zh-CN':'木篱笆(可升级)', ja:'木の柵(強化可)', ko:'나무 울타리(강화가능)', en:'Fence', es:'Valla'} },
    { id: 'path', emoji: '🪨', type: 'ART', price: 10, currency: 'ACORN', isLight: false, isWall: false, 
      name: {zh:'立體石板路', 'zh-CN':'立体石板路', ja:'石畳の道', ko:'돌길', en:'Stone Path', es:'Camino de Piedra'} },
    { id: 'lantern', emoji: '🏮', type: 'ART', price: 150, currency: 'ACORN', isLight: true, lightColor: 0xf1c40f, isWall: false, 
      name: {zh:'暖光石燈籠', 'zh-CN':'暖光石灯笼', ja:'石灯籠', ko:'돌조명', en:'Lantern', es:'Linterna'} },
    { id: 'torii', emoji: '⛩️', type: 'SPECIAL', price: 30, currency: 'GEM', isLight: true, lightColor: 0xff7675, isWall: false, 
      name: {zh:'發光鳥居', 'zh-CN':'发光鸟居', ja:'光る鳥居', ko:'빛나는 토리이', en:'Torii', es:'Torii'} }
];

const poolColors = [ null, { w: 0x74b9ff, l: 0x0984e3, r: 0x0652dd }, { w: 0xfd79a8, l: 0xe84393, r: 0xb71540 }, { w: 0xffeaa7, l: 0xf39c12, r: 0xd35400 }, { w: 0x55efc4, l: 0x00b894, r: 0x00846a }, { w: 0xa29bfe, l: 0x6c5ce7, r: 0x4834d4 }, { w: 0xff7675, l: 0xd63031, r: 0xb33939 } ];
const unlockLevels = [0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55];

const islandDatabase = [
    { id: 0, cx: 0, cy: 0, radius: 200, requiredLevel: 0,
      name: { zh: '湯之谷', 'zh-CN': '汤之谷', ja: '湯の谷', ko: '온천 계곡', en: 'Onsen Valley', es: 'Valle Onsen' } },
    { id: 1, cx: 300, cy: -120, radius: 60, requiredLevel: 5,
      name: { zh: '霧島', 'zh-CN': '雾岛', ja: '霧島', ko: '안개 섬', en: 'Mist Isle', es: 'Isla Niebla' } },
    { id: 2, cx: -270, cy: 200, radius: 50, requiredLevel: 12,
      name: { zh: '竹林島', 'zh-CN': '竹林岛', ja: '竹林島', ko: '대나무 섬', en: 'Bamboo Isle', es: 'Isla Bambú' } },
    { id: 3, cx: 280, cy: 270, radius: 70, requiredLevel: 25,
      name: { zh: '火山島', 'zh-CN': '火山岛', ja: '火山島', ko: '화산 섬', en: 'Volcano Isle', es: 'Isla Volcán' } },
    { id: 4, cx: -280, cy: -260, radius: 45, requiredLevel: 40,
      name: { zh: '極光島', 'zh-CN': '极光岛', ja: 'オーロラ島', ko: '오로라 섬', en: 'Aurora Isle', es: 'Isla Aurora' } }
];

function getExpRequired(lvl) { return Math.floor(100 * Math.pow(1.5, lvl - 1)); }
function getCost(level) { return Math.floor(50 * Math.pow(1.8, level - 1)); }
function getYield(level) { return Math.floor(15 * Math.pow(1.5, level - 1)); }
// v1.0.73：起始區縮成 9x9 後玩家會買很多格 → 便宜起步、緩慢成長、封頂。count = 目前地圖上「買來的」土地格數（landBought）。
// 100 + 20n + 0.5n²（取整到 10）：第 1 格 100、第 10 格 350、第 20 格 700、第 40 格 1700，n >= 53 封頂 2500。
function getTileExpandCost(count) { return Math.min(2500, Math.round((100 + 20 * count + 0.5 * count * count) / 10) * 10); }
// v1.0.73 之前的舊價格曲線（第 n 次購買，n 從 0 起）：遷移退款專用。
function getTileExpandCost_legacy(n) { return Math.floor(500 + 400 * n); }
function getCapacity(level) { return Math.floor(1 + level / 3); } 

function findPath(startX, startY, endX, endY, map, size, decors) {
    let maxSearch = 4000; 
    let openList = [{x: startX, y: startY, g: 0, h: 0, f: 0, parent: null}], closedList = [], closedSet = new Set();
    while(openList.length > 0 && closedList.length < maxSearch) {
        openList.sort((a, b) => a.f - b.f); let current = openList.shift(); closedList.push(current); closedSet.add(current.y * size + current.x);
        if (current.x === endX && current.y === endY) {
            let path = []; let curr = current;
            while(curr != null) { path.push({x: curr.x, y: curr.y}); curr = curr.parent; }
            return path.reverse();
        }
        let neighbors = [ {x: current.x, y: current.y - 1}, {x: current.x, y: current.y + 1}, {x: current.x - 1, y: current.y}, {x: current.x + 1, y: current.y} ];
        for (let i=0; i<neighbors.length; i++) {
            let nx = neighbors[i].x, ny = neighbors[i].y;
            if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
            let tile = map[ny][nx];
            if (!tile.unlocked) continue; 
            if (tile.status !== 0 && !(nx === endX && ny === endY) && tile.status !== -1) continue; 
            // v1.0.65：牆、燈籠、鳥居等非「路」裝飾都擋路（4 向移動不會斜穿角落）
            let hasWall = decors.some(d => d.gx === nx && d.gy === ny && d.itemId !== 'path');
            if (hasWall && !(nx === endX && ny === endY)) continue;
            if (closedSet.has(ny * size + nx)) continue;
            let g = current.g + 1; let h = Math.abs(nx - endX) + Math.abs(ny - endY); let f = g + h;
            let existing = openList.find(n => n.x === nx && n.y === ny);
            if (existing) { if (g < existing.g) { existing.g = g; existing.f = f; existing.parent = current; } } else { openList.push({x: nx, y: ny, g: g, h: h, f: f, parent: current}); }
        }
    }
    return []; 
}

// ── v1.0.94 r1 新增字串（六語）：共用廣告畫面、廣告失敗/額度提示、召喚不可用、換委託取消 ──
Object.assign(i18n.zh, {
    adTestTag:'測試廣告', adTestSub:'這是模擬廣告，沒有任何真實內容', adTestHint:'倒數結束後自動發放獎勵', adTestClose:'✕ 關閉',
    gachaUnavailable:'目前召喚暫時無法使用', qbRerollStale:'委託已變動（可能跨日了），沒有換委託，也沒扣次數'
});
Object.assign(i18n['zh-CN'], {
    adTestTag:'测试广告', adTestSub:'这是模拟广告，没有任何真实内容', adTestHint:'倒计时结束后自动发放奖励', adTestClose:'✕ 关闭',
    adUsedUp:'📺 今日次数已用完', adHintClock:'检测到设备时间异常（时间被往回调），暂时无法观看广告，请校正时间。', adHintPlacement:'这个项目今日的次数已用完，台北时间 00:00 重置。', adHintTotal:'今日广告总次数已达 {0} 次上限，台北时间 00:00 重置。',
    adFailed:'广告没看完，没有获得奖励',
    gachaUnavailable:'目前召唤暂时无法使用', qbRerollStale:'委托已变动（可能跨日了），没有换委托，也没扣次数'
});
Object.assign(i18n.ja, {
    adTestTag:'テスト広告', adTestSub:'これは模擬広告です。実際の内容はありません', adTestHint:'カウントダウン終了後に報酬が自動で付与されます', adTestClose:'✕ 閉じる',
    adUsedUp:'📺 本日の回数は終了しました', adHintClock:'端末の時刻が不正です（戻されています）。広告を見られません。時刻を直してください。', adHintPlacement:'この項目は本日の回数が終了しました。台北時間 0:00 にリセットされます。', adHintTotal:'本日の広告は上限（{0}回）に達しました。台北時間 0:00 にリセットされます。',
    adFailed:'広告を最後まで見なかったため、報酬はありません',
    gachaUnavailable:'現在、召喚は利用できません', qbRerollStale:'依頼が変わったため（日付をまたいだ可能性）、入れ替えず回数も消費していません'
});
Object.assign(i18n.ko, {
    adTestTag:'테스트 광고', adTestSub:'모의 광고이며 실제 내용은 없습니다', adTestHint:'카운트다운이 끝나면 보상이 자동 지급됩니다', adTestClose:'✕ 닫기',
    adUsedUp:'📺 오늘 횟수를 모두 사용했어요', adHintClock:'기기 시간이 이상합니다(과거로 변경됨). 광고를 볼 수 없어요. 시간을 바로잡아 주세요.', adHintPlacement:'이 항목은 오늘 횟수를 모두 사용했어요. 대만 시간 00:00에 초기화됩니다.', adHintTotal:'오늘 광고 한도({0}회)에 도달했어요. 대만 시간 00:00에 초기화됩니다.',
    adFailed:'광고를 끝까지 보지 않아 보상이 없습니다',
    gachaUnavailable:'지금은 소환을 사용할 수 없어요', qbRerollStale:'의뢰가 바뀌어(날짜가 넘어갔을 수 있어요) 교체하지 않았고 횟수도 차감하지 않았어요'
});
Object.assign(i18n.en, {
    adTestTag:'Test Ad', adTestSub:'This is a simulated ad with no real content', adTestHint:'The reward is granted automatically when the countdown ends', adTestClose:'✕ Close',
    gachaUnavailable:'Summoning is unavailable right now', qbRerollStale:'The quest changed (maybe a new day), so nothing was swapped and no ad use was spent'
});
Object.assign(i18n.es, {
    adTestTag:'Anuncio de prueba', adTestSub:'Es un anuncio simulado, sin contenido real', adTestHint:'La recompensa se entrega al terminar la cuenta atrás', adTestClose:'✕ Cerrar',
    adUsedUp:'📺 Sin anuncios por hoy', adHintClock:'El reloj del dispositivo parece incorrecto (atrasado); no hay anuncios. Corrige la hora.', adHintPlacement:'No quedan más anuncios de esto hoy. Se reinicia a las 00:00 (hora de Taipéi).', adHintTotal:'Límite diario de anuncios ({0}) alcanzado. Se reinicia a las 00:00 (hora de Taipéi).',
    adFailed:'Anuncio sin terminar: sin recompensa',
    gachaUnavailable:'La invocación no está disponible ahora', qbRerollStale:'El encargo cambió (quizá un nuevo día): no se cambió nada ni se gastó el uso del anuncio'
});
