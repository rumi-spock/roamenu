# Promo videos

Short videos for Instagram, TikTok, YouTube Shorts and similar, one a day. This file is the list to work from: pick the next idea here, and update it after every video.

## Rules

- **Two versions of every video: English and Spanish.** The Spanish one uses screens captured with the app set to Español (Spanish interface and Spanish dish translations), not the English screens with translated captions.
- **Check every scan before using it.** If the app gets a dish wrong in one language (wrong ingredients, wrong meaning), skip that language's video and add the problem to [bugs.md](bugs.md) with steps to reproduce. Hide the price corner of zoomed dish cards while the price bugs in bugs.md are open.
- **A new menu for every video.** Never reuse a menu listed under "Menus already used". Menu photos come from:
  - photos the owner took or supplies (ask first);
  - the internet, only when the licence allows reuse in adverts (for example Wikimedia Commons public domain or CC BY, with the credit noted below), never a restaurant's own photos or review-site pictures;
  - menus we create: a made-up restaurant with a made-up name, printed or rendered to look like a real photographed menu. Never copy a real restaurant's name, logo or menu.
- **Save finished videos in `~/Desktop/Promo Videos`**, named `DayN-en.mp4` and `DayN-es.mp4` (continue from the last day in "Videos made"). Weekly series go in their own subfolder, named `WeekNN-<dish>-en.mp4` (see "Lost in translation"). Keep each video's menu image in `~/Desktop/Promo Videos/menus`.
- **Portrait 1080×1920, 30 fps, no audio** (the owner adds music). Keep text out of the top ~250 px and bottom ~350 px, where the platforms put their own buttons.
- **Claims must be true.** The app isn't in the stores yet, so no store badges or "Download now". Say "100+ languages read" and "30+ languages" rather than exact counts. Leave out QR codes that point to a local or development address.
- **Look:** the app's colours (teal `#007C83` / `#004F54`, gold `#F2B84B`, cream `#FFF4D6`), Georgia for headlines with one gold italic word, Avenir Next for subtitles, screens in a phone frame.
- Capture screens from the development app in the iOS simulator with mock sign-in ("Continue as local user"), and set the status bar to 9:41 with a full battery.
- When a video is done: add it to "Videos made", add its menu to "Menus already used", and mark its idea as done.

## Videos made

| Date | Video | Idea | Menu | Files (in `~/Desktop/Promo Videos`) |
|---|---|---|---|---|
| 2026-12-03 | App tour (32 s): "Can't read the menu?" → snap, translation, allergens, on-image view, dish photos, point and order, "100+ in, 30+ out", end card | General tour | Ma Poule | `roamenu-promo-en.mp4`, `roamenu-promo-es.mp4` |
| 2026-12-03 | Day 1, guess the dish (19.5 s): "Would you order this?" + 3-2-1 on 번데기 → "Silkworm pupae." → 산낙지 → "Live octopus. Really." → translations on the menu → end card | #1 | Dalbit Pocha | `Day1-en.mp4`, `Day1-es.mp4` |
| 2026-12-03 | Day 2, allergic to shellfish? (20 s): Αστακομακαρονάδα circled → set Shellfish once → snap → flagged dishes turn red → "That's lobster." + "Always double-check with the staff" → "Eat safe, anywhere." | #5 | Ta Tria Kymata | `Day2-en.mp4`, `Day2-es.mp4` |

## Lost in translation (weekly series)

One dish per video, posted weekly. Template (17 s): the menu with the dish circled, "Translate it word for word…" → a plain "word-for-word translation" card with the literal meaning, "Would you order that?" → "What it really is." with the real description and the app's dish card → "Translation gives you words. / Roamenu gives you the dish." → end card. Don't name or show Google Translate or any other app: say "word-for-word translation". Files are in `~/Desktop/Promo Videos/Lost in translation`.

| Week | Dish | Place | Word for word (EN / ES) | Menu | English | Spanish |
|---|---|---|---|---|---|---|
| 1 | 蒼蠅頭 | Taiwan | Fly heads / Cabezas de mosca | 巷口熱炒 | `Week01-fly-heads-en.mp4` | Skipped: [bug 1](bugs.md) |
| 2 | 棺材板 | Tainan, Taiwan | Coffin board / Tabla de ataúd | 府城小吃部 | `Week02-coffin-board-en.mp4` | `Week02-coffin-board-es.mp4` |
| 3 | 蚂蚁上树 | Sichuan, China | Ants climbing a tree / Hormigas trepando a un árbol | 蜀香小厨 | `Week03-ants-climbing-a-tree-en.mp4` | `…-es.mp4` |
| 4 | 红烧狮子头 | Shanghai, China | Red-braised lion's head / Cabeza de león estofada | 江南春小馆 | `Week04-lions-head-en.mp4` | `…-es.mp4` |
| 5 | 夫妻肺片 | Chengdu, China | Husband and wife lung slices / Rodajas de pulmón de marido y mujer | 锦里川菜馆 | `Week05-husband-and-wife-lung-slices-en.mp4` | `…-es.mp4` |
| 6 | 口水鸡 | Chongqing, China | Saliva chicken / Pollo de saliva | 山城味道 | `Week06-saliva-chicken-en.mp4` | `…-es.mp4` |
| 7 | 童子鸡 | Hunan, China | Virgin boy chicken / Pollo niño virgen | 湘里人家 | `Week07-virgin-boy-chicken-en.mp4` | `…-es.mp4` |
| 8 | 佛跳墙 | Fuzhou, China | Buddha jumps over the wall / Buda salta el muro | 闽江楼 | `Week08-buddha-jumps-over-the-wall-en.mp4` | `…-es.mp4` |
| 9 | 老婆餅 | Hong Kong | Wife cake / Pastel de esposa | 金記餅家 | `Week09-wife-cake-en.mp4` | `…-es.mp4` |
| 10 | İmam bayıldı | Turkey | The imam fainted / El imam se desmayó | Yasemin Lokantası | `Week10-the-imam-fainted-en.mp4` | `…-es.mp4` |
| 11 | Strozzapreti | Italy | Priest stranglers / Estranguladores de curas | Trattoria Da Nella | `Week11-priest-stranglers-en.mp4` | `…-es.mp4` |
| 12 | Pets de nonne | France | Nun's farts / Pedos de monja | Café Les Tilleuls | `Week12-nuns-farts-en.mp4` | `…-es.mp4` |
| 13 | 親子丼 | Japan | Parent and child bowl / Cuenco de padre e hijo | やまぶき食堂 | `Week13-parent-and-child-bowl-en.mp4` | `…-es.mp4` |

More dishes for later weeks: *kadınbudu köfte* ("lady's thigh meatballs", Turkey), *saltimbocca* ("jumps in the mouth", Italy), *菠蘿包* ("pineapple bun" with no pineapple, Hong Kong), *毛血旺* (Chongqing). Spanish-language dishes (*duelos y quebrantos*, *ropa vieja*) don't work for this series: their Spanish version has nothing to translate.

## Menus already used

| Menu | Language | Source |
|---|---|---|
| "Menu d'aujourd'hui", Restaurant Ma Poule (set menu: escargot flan, asparagus charlotte, pork fillet, Date chicken, dessert, madeleine) | Japanese and French | `apps/roamenu/assets/menu-before.jpeg` |
| 달빛포차 (Dalbit Pocha), made-up Korean bar: 번데기, 산낙지, 닭발, 순대볶음, 골뱅이무침, 해물파전, 계란말이, 홍어삼합, drinks | Korean | Created; `menus/korean-pocha.jpg` |
| Ταβέρνα Τα Τρία Κύματα, made-up Greek taverna: taramosalata, tzatziki, saganaki, grilled octopus, kakavia, shrimp saganaki, lobster pasta, moussaka, souvlaki, gemista | Greek | Created; `menus/greek-taverna.jpg` |
| 巷口熱炒, made-up Taiwanese stir-fry: 蒼蠅頭, 三杯雞, 鹽酥蝦, 炒米粉, 炒空心菜, 菜脯蛋, 麻油腰花, 滷肉飯 | Chinese (traditional) | Created; `menus/taiwan-rechao.jpg` |
| 府城小吃部, made-up Tainan snack bar: 棺材板, 擔仔麵, 蝦捲, 碗粿, 虱目魚粥, 肉圓, 鹹粥 | Chinese (traditional) | Created; `menus/tainan-xiaochi.jpg` |
| 蜀香小厨, made-up Sichuan kitchen: 麻婆豆腐, 蚂蚁上树, 回锅肉, 鱼香茄子, 宫保鸡丁, 担担面, 酸辣汤 | Chinese (simplified) | Created; `menus/sichuan-xiaochu.jpg` |
| 江南春小馆, made-up Shanghai restaurant: 红烧狮子头, 糖醋小排, 清炒虾仁, 小笼包, 葱油拌面, 生煎包 | Chinese (simplified) | Created; `menus/jiangnan-chun.jpg` |
| 锦里川菜馆, made-up Chengdu restaurant: 夫妻肺片, 蒜泥白肉, 水煮鱼, 辣子鸡, 钟水饺 | Chinese (simplified) | Created; `menus/jinli-chuancai.jpg` |
| 山城味道, made-up Chongqing restaurant: 口水鸡, 重庆小面, 干煸四季豆, 水煮牛肉, 酸菜鱼, 红糖糍粑 | Chinese (simplified) | Created; `menus/shancheng-weidao.jpg` |
| 湘里人家, made-up Hunan restaurant: 童子鸡, 剁椒鱼头, 农家小炒肉, 手撕包菜, 腊味合蒸, 擂辣椒皮蛋 | Chinese (simplified) | Created; `menus/xiangli-renjia.jpg` |
| 闽江楼, made-up Fuzhou restaurant: 佛跳墙, 荔枝肉, 海蛎煎, 鱼丸汤, 姜母鸭, 沙茶面 | Chinese (simplified) | Created; `menus/minjiang-lou.jpg` |
| 金記餅家, made-up Hong Kong bakery: 老婆餅, 蛋撻, 叉燒酥, 椰撻, 雞仔餅, 光酥餅 | Chinese (traditional) | Created; `menus/jinji-bakery.jpg` |
| Yasemin Lokantası, made-up Turkish canteen: mercimek çorbası, imam bayıldı, karnıyarık, Adana kebap, lahmacun, sütlaç | Turkish | Created; `menus/yasemin-lokantasi.jpg` |
| Trattoria Da Nella, made-up Italian trattoria: bruschetta, strozzapreti al ragù, tagliatelle ai funghi, pollo alla cacciatora, tiramisù | Italian | Created; `menus/trattoria-nella.jpg` |
| Café Les Tilleuls, made-up French café: croque-monsieur, soupe à l'oignon, quiche lorraine, pets de nonne, crème brûlée, tarte Tatin | French | Created; `menus/cafe-des-tilleuls.jpg` |
| やまぶき食堂, made-up Japanese canteen: 親子丼, カツ丼, 天丼, 牛丼, 冷やっこ, 味噌汁 | Japanese | Created; `menus/yamabuki-shokudo.jpg` |

## Ideas

Each is 10–20 seconds and shows one feature. Grouped into series so daily posts feel like a show.

| # | Series | Idea | Hook / what it shows | Menu needed | Status |
|---|---|---|---|---|---|
| 1 | Can you read this? | Guess the dish | Close-up of one foreign menu line: "What would you order? 3… 2… 1…", then the Roamenu result | Any foreign-language menu | Done: Day 1 |
| 2 | Can you read this? | Scripts nobody can read | "This is Georgian. Roamenu reads it." Thai, Greek, Georgian, Korean, one per video | Menu in a non-Latin script | To do |
| 3 | Can you read this? | No pictures on the menu | "No photos. No English. No problem." Ends on the dish-photos button | Text-only menu | To do |
| 4 | Can you read this? | Handwritten chalkboard | Street-food board or daily specials: "Even this." | Handwritten board | To do |
| 5 | Eat safe | "I'm allergic to shellfish" | Set the preference, scan, the dish lights up red: "That 'fish soup' had prawns." | Seafood menu | Done: Day 2 |
| 6 | Eat safe | Vegetarian abroad | "Is there meat in it? The menu won't tell you. Roamenu will." | Menu with hidden meat (stocks, lardons) | To do |
| 7 | Eat safe | No pork, no alcohol | Halal travellers: "Matches: Pork / Alcohol" on wine sauces and pork you wouldn't spot | Menu with wine sauces and pork | To do |
| 8 | Say it like a local | Pronunciation challenge | "Try ordering this out loud", then the speaker button says it properly. Needs a recording with sound | Menu with hard-to-say dishes | To do |
| 9 | Say it like a local | Point. Order. Done. | POV: the waiter doesn't speak English. Show the picks in the original script | Any | To do |
| 10 | Features in 10 seconds | See it on the menu | Translations appearing over the photo, filmed slowly | Any single page | To do |
| 11 | Features in 10 seconds | Long menus | Add page 2 and 3, they merge into one: "Eight-page menu? Fine." | Multi-page menu | To do |
| 12 | Features in 10 seconds | Share with the table | One person scans, sends the link, everyone opens it: "Group dinners, sorted." | Any | To do |
| 13 | Features in 10 seconds | 30+ languages | Same result flipped through English, Español, Deutsch, 日本語… in quick cuts | Any | To do |
| 14 | Stories | What I almost ordered | The dish you assumed, then what it really is | Menu with a surprising dish | To do |
| 15 | Stories | Before and after a trip | "Last trip: pointing at random things. This trip: Roamenu." | Any | To do |
| 16 | Stories | City of the week | Tokyo, Lisbon, Istanbul: one menu from that city each week | One per city | To do |
| 17 | Lost in translation | Word for word vs the real dish | One strangely named dish per week: literal translation, then what it really is | One menu per dish | Done: weeks 1–13 (see above) |
