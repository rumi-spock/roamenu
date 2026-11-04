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
      eyebrow: 'Legal', title: 'Privacy Policy', updated: 'Last updated: 4 November 2026',
      intro: 'This Privacy Policy explains how Roamenu collects, uses, and protects information when you use our menu-scanning service.',
      sections: [
        { heading: 'Information we receive', body: 'When you create an account, we may process your name, email address, authentication provider identifier, food preferences, and saved menu information. When you contact us, we receive the name, email address, and message you submit.' },
        { heading: 'Menu images and AI scanning', body: 'Menu images are sent securely to our AI scanning provider to identify menu text, ingredients, allergens, prices, and translations. Images and scan results are not used for advertising. You should avoid uploading information unrelated to a menu.' },
        { heading: 'How we use information', body: 'We use information to provide menu scanning and translation, save your preferences and scans, respond to support requests, maintain security, prevent abuse, and improve reliability. We do not sell personal information.' },
        { heading: 'Storage and retention', body: 'Account information and saved preferences are retained while needed to provide your account. Saved scans and shared menu information are retained only as needed to provide those features. You may request correction or deletion where applicable.' },
        { heading: 'Your choices', body: 'You can review or update food preferences in the app, delete your account from Account settings, and contact us with privacy questions or requests. Sign-in providers may also offer controls over the information they share with Roamenu.' },
      ],
    },
    terms: {
      eyebrow: 'Legal', title: 'Terms and Conditions', updated: 'Last updated: 4 November 2026',
      intro: 'These Terms and Conditions govern your use of Roamenu. By using the service, you agree to these terms.',
      sections: [
        { heading: 'Using Roamenu', body: 'You may use Roamenu to scan, translate, and understand menus and to save food preferences or menu results. Provide accurate information, keep your account and shared links private, and do not use the service for unlawful, abusive, or misleading activity.' },
        { heading: 'Menu information and accuracy', body: 'AI scanning, translations, ingredient descriptions, allergen information, and prices are provided for convenience and may be incomplete or incorrect. Always review the original menu and confirm ingredients and allergens with restaurant staff before ordering. Roamenu does not replace professional medical or dietary advice.' },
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
