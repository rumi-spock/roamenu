export type LegalDocument = 'privacy' | 'terms';

type LegalSection = { heading: string; body: string };
export type LegalContent = {
  eyebrow: string;
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
};

const content: Record<string, { privacy: LegalContent; terms: LegalContent }> = {
  en: {
    privacy: {
      eyebrow: 'Legal', title: 'Privacy Policy', updated: 'Last updated: 4 December 2026',
      intro: 'This Privacy Policy explains how Roamenu collects, uses, and protects information when you use our menu-scanning service, the Roamenu Biz app for restaurants, and restaurant menu pages on our website.',
      sections: [
        { heading: 'Information we receive', body: 'When you create an account, we process your name, email address, the identifier from your sign-in provider (Google or Apple) or a securely hashed password, and the food preferences you save. When you share a menu, we receive the menu text you choose to share. When you contact us, we receive the name, email address, and message you submit.' },
        { heading: 'Menu images and AI scanning', body: 'When you scan a menu, the image is sent securely to our AI scanning provider to identify menu text, ingredients, allergens, prices, and translations. Roamenu does not store menu images or scan results on its servers; they are kept on your device. Images and scan results are not used for advertising. You should avoid photographing information unrelated to a menu.' },
        { heading: 'Roamenu Biz for restaurants', body: 'When a restaurant uses Roamenu Biz, we store the restaurant\'s name, its menus (dishes, descriptions, prices, allergen information and headings), their translations, and which account owns it. Menu photos are sent to our AI provider to read the menu and are not stored. Menu text is sent to our AI provider to translate it. Published menus are public: anyone with the restaurant\'s link or QR code can read them, and search engines may list them. We also record how many menu uploads, edits and language changes the account has used each month, and the subscription\'s plan and dates, which the App Store or Google Play reports through RevenueCat. We do not receive payment card details.' },
        { heading: 'Restaurant menu pages and cookies', body: 'Guests reading a restaurant\'s menu on our website don\'t need an account. If a guest picks a language, we store a cookie (roamenu_menu_language) for one year so the menu opens in that language next time. It is used for nothing else, and we set no advertising or tracking cookies.' },
        { heading: 'Service providers', body: 'We use these providers to run Roamenu: Google (Gemini API) and, when enabled, OpenAI to read and translate menu images; Vercel to host our website and servers; Aiven to host our database; Resend to send account emails, such as password reset links; Google and Apple for sign-in; and, for Roamenu Biz subscriptions, Apple (App Store), Google (Google Play) and RevenueCat, which handles subscription purchases. They process information on our behalf only to provide their services.' },
        { heading: 'How we use information', body: 'We use information to provide menu scanning and translation, save your preferences, create the share links you request, publish and translate restaurant menus, manage Roamenu Biz trials and subscriptions, respond to support requests, maintain security, prevent abuse, and improve reliability. We do not sell personal information.' },
        { heading: 'How long we keep information', body: 'Account details and food preferences are kept until you delete your account. Shared menus are deleted 7 days after you create the link, and anyone with the link can view the menu until then. Scanned menus and images stay on your device until you remove them or delete the app. A restaurant\'s data is kept until its owner deletes the restaurant, or until 60 days after its trial or subscription ends: its menu page goes offline after 30 days and everything is deleted after 60. To prevent abuse, we keep usage counters for about 24 hours; they contain only a one-way hash of your account or network identifier and the times of your requests.' },
        { heading: 'Deleting your account', body: 'You can delete your account in the app under Account. This permanently removes your profile, food preferences, email sign-in details, and any share links you created, and signs you out on every device. The usage counters described above are kept until they expire, so that deleting and recreating an account cannot be used to reset the daily scan limit. If you own a restaurant in Roamenu Biz, it is deleted first, with its menus, translations and menu page. Deleting a restaurant or an account does not cancel an App Store or Google Play subscription; cancel it in your store settings. We keep a one-way hash of your account identifier so that a new account cannot start a second free trial.' },
        { heading: 'Your choices', body: 'You can review or update food preferences in the app, delete your account at any time, and contact us with privacy questions or requests. Sign-in providers may also offer controls over the information they share with Roamenu.' },
      ],
    },
    terms: {
      eyebrow: 'Legal', title: 'Terms and Conditions', updated: 'Last updated: 3 December 2026',
      intro: 'These Terms and Conditions govern your use of Roamenu. By using the service, you agree to these terms.',
      sections: [
        { heading: 'Using Roamenu', body: 'You may use Roamenu to scan, translate, and understand menus and to save food preferences or menu results. Provide accurate information, keep your account and shared links private, and do not use the service for unlawful, abusive, or misleading activity.' },
        { heading: 'Menu information and accuracy', body: 'AI scanning, translations, ingredient descriptions, allergen information, and prices are provided for convenience and may be incomplete or incorrect. Always review the original menu and confirm ingredients and allergens with restaurant staff before ordering. Roamenu does not replace professional medical or dietary advice.' },
        { heading: 'Roamenu Biz for restaurants', body: 'Roamenu Biz lets restaurants publish their menus in other languages. You are responsible for your menu: its dishes, prices, descriptions and allergen information, and for checking translations before you publish. AI readings and translations may be wrong, so review them; allergen information shown to guests must be confirmed by your staff. Published menus are public. Do not publish anything unlawful, misleading or that you have no right to use; we may remove such content. Each subscription covers one restaurant.' },
        { heading: 'Roamenu Biz subscriptions', body: 'New accounts get one free one-month trial, once per account. After that, Roamenu Biz is a monthly subscription bought through the App Store or Google Play, which take payment and handle renewal, refunds and cancellation under their own terms. Subscriptions renew automatically each month until you cancel them in your store settings at least 24 hours before the month ends. Each plan includes the number of guest languages, menu uploads, edits and language changes shown in the app; unused allowances do not carry over. If a trial or subscription ends, your menu pages stay online for 30 days without changes, then go offline, and the restaurant is deleted 60 days after the end.' },
        { heading: 'Your content', body: 'You retain responsibility for menu images, preferences, and other content you submit. You grant Roamenu permission to process that content as needed to operate, secure, and improve the service.' },
        { heading: 'Availability and changes', body: 'We work to keep Roamenu available and reliable, but access may occasionally be interrupted. We may update the service or these terms when necessary and will publish the current version on this page.' },
        { heading: 'Contact', body: 'Questions about these terms or the service can be sent through the Roamenu support channel.' },
      ],
    },
  },
};

const titleTranslations: Record<string, { eyebrow: string; privacy: string; terms: string }> = {
  es: { eyebrow: 'Información legal', privacy: 'Política de privacidad', terms: 'Términos y condiciones' },
  pt: { eyebrow: 'Informação legal', privacy: 'Política de privacidade', terms: 'Termos e condições' },
  nl: { eyebrow: 'Juridische informatie', privacy: 'Privacybeleid', terms: 'Algemene voorwaarden' },
  uk: { eyebrow: 'Юридична інформація', privacy: 'Політика конфіденційності', terms: 'Умови використання' },
  ro: { eyebrow: 'Informații juridice', privacy: 'Politica de confidențialitate', terms: 'Termeni și condiții' },
  lt: { eyebrow: 'Teisinė informacija', privacy: 'Privatumo politika', terms: 'Naudojimo sąlygos' },
  sv: { eyebrow: 'Juridisk information', privacy: 'Integritetspolicy', terms: 'Villkor' },
  fi: { eyebrow: 'Oikeudelliset tiedot', privacy: 'Tietosuojakäytäntö', terms: 'Käyttöehdot' },
  nb: { eyebrow: 'Juridisk informasjon', privacy: 'Personvernerklæring', terms: 'Vilkår' },
  da: { eyebrow: 'Juridiske oplysninger', privacy: 'Privatlivspolitik', terms: 'Vilkår og betingelser' },
  tr: { eyebrow: "Yasal bilgiler", privacy: "Gizlilik Politikası", terms: "Şartlar ve Koşullar" },
  sk: { eyebrow: "Právne informácie", privacy: "Zásady ochrany súkromia", terms: "Obchodné podmienky" },
  hu: { eyebrow: "Jogi információk", privacy: "Adatvédelmi irányelvek", terms: "Általános szerződési feltételek" },
  de: { eyebrow: "Rechtliche Informationen", privacy: "Datenschutzerklärung", terms: "Nutzungsbedingungen" },
  fr: { eyebrow: "Informations légales", privacy: "Politique de confidentialité", terms: "Conditions générales" },
  it: { eyebrow: "Note legali", privacy: "Informativa sulla privacy", terms: "Termini e condizioni" },
  pl: { eyebrow: "Informacje prawne", privacy: "Polityka prywatności", terms: "Regulamin" },
  ru: { eyebrow: "Правовая информация", privacy: "Политика конфиденциальности", terms: "Условия использования" },
  cs: { eyebrow: "Právní informace", privacy: "Zásady ochrany osobních údajů", terms: "Obchodní podmínky" },
  el: { eyebrow: "Νομικές πληροφορίες", privacy: "Πολιτική απορρήτου", terms: "Όροι και προϋποθέσεις" },
  bg: { eyebrow: "Правна информация", privacy: "Политика за поверителност", terms: "Общи условия" },
  hr: { eyebrow: "Pravne informacije", privacy: "Pravila privatnosti", terms: "Uvjeti korištenja" },
  sr: { eyebrow: "Pravne informacije", privacy: "Politika privatnosti", terms: "Uslovi korišćenja" },
  sl: { eyebrow: "Pravne informacije", privacy: "Pravilnik o zasebnosti", terms: "Pogoji uporabe" },
  lv: { eyebrow: "Juridiskā informācija", privacy: "Privātuma politika", terms: "Lietošanas noteikumi" },
  et: { eyebrow: "Õigusteave", privacy: "Privaatsuspoliitika", terms: "Kasutustingimused" },
  ca: { eyebrow: "Informació legal", privacy: "Política de privadesa", terms: "Termes i condicions" },
  ar: { eyebrow: "معلومات قانونية", privacy: "سياسة الخصوصية", terms: "الشروط والأحكام" },
  'zh-CN': { eyebrow: '法律信息', privacy: '隐私政策', terms: '条款和条件' },
  ja: { eyebrow: '法的情報', privacy: 'プライバシーポリシー', terms: '利用規約' },
  ko: { eyebrow: '법률 정보', privacy: '개인정보 처리방침', terms: '이용약관' },
};

export function getLegalContent(language: string, document: LegalDocument): LegalContent {
  const base = content.en[document];
  const translated = titleTranslations[language];
  if (!translated) return base;
  return { ...base, eyebrow: translated.eyebrow, title: document === 'privacy' ? translated.privacy : translated.terms };
}
