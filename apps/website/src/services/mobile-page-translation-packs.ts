// Text packs that older Roamenu app builds download for some languages.
// Builds from Phase 4 onwards ship complete translations and only apply keys they know,
// so these packs matter for existing test builds only and can be removed once they are retired.

export type MobilePageTranslationKey =
  | "menuKicker"
  | "menuTitle"
  | "menuLead"
  | "menuDescription"
  | "scanMenu"
  | "scanMenuHint"
  | "howItWorks"
  | "howItWorksHint"
  | "howItWorksCapture"
  | "howItWorksCaptureHint"
  | "howItWorksUnderstand"
  | "howItWorksUnderstandHint"
  | "howItWorksChoose"
  | "howItWorksChooseHint"
  | "accountSettings"
  | "accountLabel"
  | "close"
  | "foodPreferences"
  | "foodPreferencesHint"
  | "languageLabel"
  | "saveChanges"
  | "logout"
  | "deleteAccount"
  | "beforeScan"
  | "preferencesHint"
  | "saveNextTime"
  | "copyMenuLink"
  | "shareOnWhatsApp"
  | "showMenuQr"
  | "sharedMenuAllergens"
  | "sharedMenuSayIt"
  | "analysingMenu"
  | "analysingMenuHint"
  | "authSubtitle"
  | "continueWithGoogle"
  | "continueWithApple"
  | "localAuth";

export type MobilePageTranslationPack = {
  version: string;
  language: string;
  translations: Partial<Record<MobilePageTranslationKey, string>>;
};

const englishTranslations: Record<MobilePageTranslationKey, string> = {
  menuKicker: "INTELLIGENT MENU SCAN",
  menuTitle: "Choose with confidence",
  menuLead: "Go beyond translation.",
  menuDescription: "Understand each dish, its ingredients, and whether it suits your preferences.",
  scanMenu: "Scan a Menu",
  scanMenuHint: "Take a photo or choose one from your library",
  howItWorks: "From menu photo to confident choice",
  howItWorksHint: "See how Roamenu turns a menu into clear, personalised choices.",
  howItWorksCapture: "Capture the menu",
  howItWorksCaptureHint: "Take a clear photo of the dishes.",
  howItWorksUnderstand: "Understand each dish",
  howItWorksUnderstandHint: "See translations, ingredients, and useful details.",
  howItWorksChoose: "Choose what suits you",
  howItWorksChooseHint: "Spot dishes that may not suit your preferences.",
  accountSettings: "Account settings",
  accountLabel: "ACCOUNT",
  close: "Close",
  foodPreferences: "Food preferences",
  foodPreferencesHint: "Used to make menu scans more useful for you.",
  languageLabel: "Language",
  saveChanges: "Save changes",
  logout: "Log out",
  deleteAccount: "Delete account",
  beforeScan: "Before we scan",
  preferencesHint: "Add any foods or ingredients you avoid, separated by commas. We use them to highlight menu items that may not suit you.",
  saveNextTime: "Save for next time",
  copyMenuLink: "Copy menu link",
  shareOnWhatsApp: "Share on WhatsApp",
  showMenuQr: "Show menu QR code",
  sharedMenuAllergens: "May contain:",
  sharedMenuSayIt: "Say it:",
  analysingMenu: "Analysing your menu",
  analysingMenuHint: "Scanning and checking the menu...",
  authSubtitle: "Sign in to scan menus with AI and save your food preferences.",
  continueWithGoogle: "Continue with Google",
  continueWithApple: "Continue with Apple",
  localAuth: "Continue as local user",
};

const translatedOverrides: Record<string, Partial<Record<MobilePageTranslationKey, string>>> = {
  es: {
    menuKicker: "ESCANEO INTELIGENTE DEL MENÚ",
    menuTitle: "Elige con confianza",
    menuLead: "Más que una traducción.",
    menuDescription: "Comprende cada plato, sus ingredientes y si se adapta a tus preferencias.",
    scanMenu: "Escanear menú",
    scanMenuHint: "Toma una foto o elige una de tu biblioteca",
    howItWorks: "De la foto del menú a una elección segura",
    howItWorksHint: "Descubre cómo Roamenu convierte un menú en opciones claras y personalizadas.",
    howItWorksChooseHint: "Detecta platos que quizá no se adapten a tus preferencias.",
    accountSettings: "Configuración de la cuenta",
    accountLabel: "CUENTA",
    foodPreferences: "Preferencias de comida",
    foodPreferencesHint: "Se utilizan para que los escaneos de menús te resulten más útiles.",
    languageLabel: "Idioma",
    sharedMenuAllergens: "Puede contener:",
    sharedMenuSayIt: "Cómo decirlo:",
    continueWithGoogle: "Continuar con Google",
    continueWithApple: "Continuar con Apple",
  },
  pt: {
    menuKicker: "DIGITALIZAÇÃO INTELIGENTE DO MENU",
    menuTitle: "Escolha com confiança",
    menuLead: "Muito além da tradução.",
    menuDescription: "Compreenda cada prato, os seus ingredientes e se é adequado às suas preferências.",
    scanMenu: "Digitalizar menu",
    scanMenuHint: "Tire uma foto ou escolha uma da sua biblioteca",
    howItWorks: "Da foto do menu a uma escolha segura",
    howItWorksHint: "Veja como o Roamenu transforma um menu em escolhas claras e personalizadas.",
    howItWorksChooseHint: "Identifique pratos que podem não se adequar às suas preferências.",
    accountSettings: "Definições da conta",
    accountLabel: "CONTA",
    foodPreferences: "Preferências alimentares",
    foodPreferencesHint: "São utilizadas para tornar os scans de menus mais úteis para si.",
    languageLabel: "Idioma",
    sharedMenuAllergens: "Pode conter:",
    sharedMenuSayIt: "Como dizer:",
    continueWithGoogle: "Continuar com o Google",
    continueWithApple: "Continuar com a Apple",
  },
  nl: {
    menuKicker: "INTELLIGENTE MENUSCAN",
    menuTitle: "Kies met vertrouwen",
    menuLead: "Meer dan vertalen.",
    menuDescription: "Begrijp elk gerecht, de ingrediënten en of het bij je voorkeuren past.",
    scanMenu: "Menu scannen",
    scanMenuHint: "Maak een foto of kies er een uit je bibliotheek",
    howItWorks: "Van menufoto naar een zekere keuze",
    howItWorksHint: "Ontdek hoe Roamenu een menu omzet in duidelijke, persoonlijke keuzes.",
    howItWorksChooseHint: "Spot gerechten die misschien niet bij je voorkeuren passen.",
    accountSettings: "Accountinstellingen",
    foodPreferences: "Voedselvoorkeuren",
    foodPreferencesHint: "Deze worden gebruikt om menuscans nuttiger voor je te maken.",
    languageLabel: "Taal",
    sharedMenuAllergens: "Kan bevatten:",
    sharedMenuSayIt: "Zo zeg je het:",
    continueWithGoogle: "Doorgaan met Google",
    continueWithApple: "Doorgaan met Apple",
  },
  "zh-CN": {
    menuKicker: "智能菜单扫描",
    menuTitle: "放心选择",
    menuLead: "不止是翻译。",
    menuDescription: "了解每道菜、配料以及是否符合你的偏好。",
    scanMenu: "扫描菜单",
    scanMenuHint: "拍照或从图库中选择",
    howItWorks: "从菜单照片到放心选择",
    howItWorksHint: "看看 Roamenu 如何将菜单变成清晰、适合你的选择。",
    howItWorksCapture: "拍摄菜单",
    howItWorksCaptureHint: "清晰拍下菜品菜单。",
    howItWorksUnderstand: "了解每道菜",
    howItWorksUnderstandHint: "查看翻译、配料和实用信息。",
    howItWorksChoose: "选择适合你的菜品",
    howItWorksChooseHint: "发现可能不符合你偏好的菜品。",
    accountSettings: "账户设置",
    accountLabel: "账户",
    close: "关闭",
    foodPreferences: "饮食偏好",
    foodPreferencesHint: "用于让菜单扫描更适合你的需求。",
    languageLabel: "语言",
    saveChanges: "保存更改",
    logout: "退出登录",
    deleteAccount: "删除账户",
    beforeScan: "扫描前",
    preferencesHint: "告诉我们你的饮食偏好或可能不适合你的配料，以便突出合适的菜品。",
    saveNextTime: "下次使用时保存",
    copyMenuLink: "复制菜单链接",
    shareOnWhatsApp: "分享到 WhatsApp",
    showMenuQr: "显示菜单二维码",
    sharedMenuAllergens: "可能含有：",
    sharedMenuSayIt: "读法：",
    analysingMenu: "正在分析菜单",
    analysingMenuHint: "正在翻译菜品、检查配料并整理结果。",
    continueWithGoogle: "继续使用 Google",
    continueWithApple: "继续使用 Apple",
  },
  ja: {
    menuKicker: "インテリジェントメニュースキャン",
    menuTitle: "自信を持って選ぶ",
    menuLead: "翻訳の先へ。",
    menuDescription: "料理や食材を理解し、自分の好みに合うか確認できます。",
    scanMenu: "メニューをスキャン",
    scanMenuHint: "翻訳して、理解して、選ぶ",
    howItWorks: "メニュー写真から、納得の選択へ",
    howItWorksHint: "Roamenu がメニューをわかりやすく、あなたに合う選択肢に変える様子をご覧ください。",
    howItWorksCapture: "メニューを撮影",
    howItWorksCaptureHint: "料理がはっきり見える写真を撮ります。",
    howItWorksUnderstand: "料理を理解",
    howItWorksUnderstandHint: "翻訳、食材、役立つ詳細を確認できます。",
    howItWorksChoose: "自分に合う料理を選ぶ",
    howItWorksChooseHint: "好みに合わない可能性のある料理を見つけます。",
    accountSettings: "アカウント設定",
    accountLabel: "アカウント",
    close: "閉じる",
    foodPreferences: "食の好み",
    foodPreferencesHint: "メニュースキャンをより便利にするために使用します。",
    languageLabel: "言語",
    saveChanges: "変更を保存",
    logout: "ログアウト",
    deleteAccount: "アカウントを削除",
    beforeScan: "スキャンする前に",
    preferencesHint: "好みや合わない可能性のある食材を入力すると、合う料理を目立たせます。",
    saveNextTime: "次回のために保存",
    copyMenuLink: "メニューリンクをコピー",
    shareOnWhatsApp: "WhatsAppで共有",
    showMenuQr: "QRを表示",
    sharedMenuAllergens: "含まれる可能性：",
    sharedMenuSayIt: "読み方：",
    analysingMenu: "メニューを分析中",
    analysingMenuHint: "料理を翻訳し、食材を確認して結果を整理しています。",
    authSubtitle: "AIでメニューをスキャンし、食の好みを保存するにはログインしてください。",
    continueWithGoogle: "Googleで続行",
    continueWithApple: "Appleで続行",
    localAuth: "ローカルユーザーとして続行",
  },
  ko: {
    menuKicker: "지능형 메뉴 스캔",
    menuTitle: "안심하고 선택하세요",
    menuLead: "번역을 넘어.",
    menuDescription: "각 요리와 재료를 이해하고, 나의 선호에 맞는지 확인하세요.",
    scanMenu: "메뉴 스캔",
    scanMenuHint: "번역하고, 이해하고, 선택하세요",
    howItWorks: "메뉴 사진에서 자신 있는 선택까지",
    howItWorksHint: "Roamenu가 메뉴를 명확하고 나에게 맞는 선택으로 바꾸는 방법을 확인하세요.",
    howItWorksCapture: "메뉴 촬영하기",
    howItWorksCaptureHint: "요리가 잘 보이도록 선명하게 촬영하세요.",
    howItWorksUnderstand: "요리 이해하기",
    howItWorksUnderstandHint: "번역, 재료와 유용한 정보를 확인하세요.",
    howItWorksChoose: "나에게 맞는 요리 선택하기",
    howItWorksChooseHint: "내 선호에 맞지 않을 수 있는 요리를 확인하세요.",
    accountSettings: "계정 설정",
    foodPreferencesHint: "메뉴 스캔을 더 유용하게 만드는 데 사용됩니다.",
    saveChanges: "변경 사항 저장",
    preferencesHint: "선호 음식이나 나에게 맞지 않을 수 있는 재료를 알려주시면 관련 요리를 표시합니다.",
    saveNextTime: "다음에도 저장",
    copyMenuLink: "메뉴 링크 복사",
    shareOnWhatsApp: "WhatsApp으로 공유",
    showMenuQr: "QR 표시",
    sharedMenuAllergens: "포함될 수 있음:",
    sharedMenuSayIt: "발음:",
    analysingMenuHint: "요리를 번역하고 재료를 확인한 뒤 결과를 정리하는 중입니다.",
    authSubtitle: "AI로 메뉴를 스캔하고 음식 선호를 저장하려면 로그인하세요.",
    continueWithGoogle: "Google로 계속하기",
    continueWithApple: "Apple로 계속하기",
    localAuth: "로컬 사용자로 계속하기",
  },
};

const version = "2026-11-30.1";

export function getMobilePageTranslationPack(language: string): MobilePageTranslationPack | null {
  if (language === "en") return { version, language, translations: englishTranslations };
  const overrides = translatedOverrides[language];
  return overrides ? { version, language, translations: { ...englishTranslations, ...overrides } } : null;
}
