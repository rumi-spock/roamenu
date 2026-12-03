# Bugs to fix

Open problems found while using the app, with how to reproduce them. Add new ones at the end of "Open"; move fixed ones to "Fixed" with the commit.

The test menus mentioned below are made-up menus created for the promo videos, kept in `~/Desktop/Promo Videos/menus/`. To reproduce in the iOS simulator: `xcrun simctl addmedia booted <menu.jpg>`, then in the app choose the language under Account and use "Choose from library". Scans go through the local website, which alternates Gemini and OpenAI when both keys are set, so note which provider answered if you can (website log).

## Open

### 1. Spanish scan gives the wrong ingredients for 蒼蠅頭 (fly heads)

- **Found:** 2026-12-03, making the promo video "Lost in translation" week 1. The Spanish video was skipped because of this.
- **Steps:**
  1. Set the app language to Español.
  2. Scan `taiwan-rechao.jpg` (Taiwanese stir-fry menu, 巷口熱炒).
  3. Look at 蒼蠅頭.
- **Expected:** stir-fried minced pork with garlic chives (韭菜花), fermented **black** beans (豆豉, "soja negra fermentada") and chili.
- **Actual:** both Spanish scans got the beans wrong:
  - "Carne de cerdo picada salteada con **judías verdes fermentadas y judías chinas**."
  - "Carne de cerdo salteada con cebollino chino y **judías verdes fermentadas**."
  - The title also says "Cabeza de mosca (carne picada con judías verdes y brotes de soja)".
- **English is correct** for the same menu: "Stir-fried minced pork with fermented black beans, garlic chives, and chili peppers".
- **Notes:** it looks like 豆豉 is mistranslated when the target language is Spanish. Check whether it's one provider, and whether the prompt needs a rule to describe ingredients accurately in the target language.

### 2. Chinese yuan prices are shown 100 times too small (¥68 → ¥0.68)

- **Found:** 2026-12-03, in English and Spanish, on every Chinese (¥) test menu.
- **Steps:** scan any of `sichuan-xiaochu.jpg`, `jiangnan-chun.jpg`, `jinli-chuancai.jpg`, `shancheng-weidao.jpg`, `xiangli-renjia.jpg`, `minjiang-lou.jpg` in any language.
- **Expected:** ¥68, ¥42, ¥388 as printed.
- **Actual:** ¥0.68, ¥0.42, ¥3.88.
- **Likely cause:** the price rule in `apps/website/src/services/menu-scanner.ts` gives "¥1,200 must be 1200" as the zero-decimal example (meant for JPY). On a Chinese menu the model returns whole yuan in `priceMinor` but sets `currency: "CNY"`, which has 2 decimals, so `formatMenuPrice` (`packages/contracts/src/menu.ts`) divides by 100. Fix the prompt (say which currency the ¥ example is, and that CNY needs fen), or check `priceMinor` against `currency` on the server.

### 3. ¥ on a Chinese menu is read as Japanese yen (JP¥38)

- **Found:** 2026-12-03, Spanish scan of `sichuan-xiaochu.jpg`.
- **Steps:** set the app to Español and scan `sichuan-xiaochu.jpg` (simplified Chinese, prices like ¥38).
- **Expected:** CNY (shown as ¥38).
- **Actual:** "JP¥38", "JP¥32": the currency came back as JPY. The Japanese menu `yamabuki-shokudo.jpg` correctly shows ¥950.
- **Notes:** ¥ alone is ambiguous; the menu's language (Chinese) should decide between CNY and JPY. Related to bug 2.

### 4. Pronunciation guides for Chinese dishes are often wrong, mostly in Spanish

- **Found:** 2026-12-03.
- **Examples (Spanish):**
  - 红烧狮子头 → "jongsao **shitsutou**" (hóng shāo shī zi tóu)
  - 夫妻肺片 → "fu **chuai** fei pian" (fū qī fèi piàn)
  - 童子鸡 → "tong-**tszi-chin**" (tóng zǐ jī)
  - 佛跳墙 → "fo **tiaoh** qiang"
- **Example (English):** 夫妻肺片 → "foo-**chway**-fay-pyen" ("qi" sounds like "chee").
- **Steps:** scan `jiangnan-chun.jpg`, `jinli-chuancai.jpg`, `xiangli-renjia.jpg`, `minjiang-lou.jpg` with the app in Español, and `jinli-chuancai.jpg` in English.
- **Notes:** the prompt asks for a respelling "the way that reader would say them". For Chinese, starting from pinyin and then respelling may give steadier results.

### 5. Prices with a bare "$" show as "70.00" with no currency

- **Found:** 2026-12-03, `taiwan-rechao.jpg` ($150 → "150.00"), `tainan-xiaochi.jpg` ($70 → "70.00"), `jinji-bakery.jpg` ($12 → "12.00").
- **Notes:** this follows the current rule that a bare "$" is ambiguous, so the currency is null. Showing ".00" on a Taiwanese or Hong Kong menu still looks odd. Consider showing the number as printed (no decimals added) when the currency is unknown and the printed price had none.

### 6. Oyakodon described as sweet and sour in Spanish

- **Found:** 2026-12-03, Spanish scan of `yamabuki-shokudo.jpg`.
- **Actual:** "…cocinados en un caldo **agridulce**" (sweet and sour broth).
- **Expected:** a sweet and savoury soy and dashi broth ("caldo dulce de soja y dashi"). English says "a sweet broth", which is fine.
- **Notes:** minor; the video was still made.

## Fixed

None yet.
