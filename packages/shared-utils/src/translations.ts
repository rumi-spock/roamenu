import { appLanguages } from '@roamenu/contracts';

export const supportedLanguages = appLanguages;
export type SharedLanguage = (typeof supportedLanguages)[number];
export type TranslationSource = 'embedded' | 'download';
export type SharedLanguageOption = {
  code: SharedLanguage;
  label: string;
  flag: string;
  translationSource: TranslationSource;
};
export type SharedTranslations = Record<
  'language' | 'chooseLanguage' | 'signIn' | 'signOut' | 'save' | 'cancel' | 'loading',
  string
>;

export const languageOptions: SharedLanguageOption[] = [
  { code: 'en', label: 'English', flag: '🇬🇧', translationSource: 'embedded' },
  { code: 'es', label: 'Español', flag: '🇪🇸', translationSource: 'embedded' },
  { code: 'pt', label: 'Português', flag: '🇵🇹', translationSource: 'embedded' },
  { code: 'nl', label: 'Nederlands', flag: '🇳🇱', translationSource: 'embedded' },
  { code: 'uk', label: 'Українська', flag: '🇺🇦', translationSource: 'embedded' },
  { code: 'ro', label: 'Română', flag: '🇷🇴', translationSource: 'embedded' },
  { code: 'lt', label: 'Lietuvių', flag: '🇱🇹', translationSource: 'embedded' },
  { code: 'sv', label: 'Svenska', flag: '🇸🇪', translationSource: 'embedded' },
  { code: 'fi', label: 'Suomi', flag: '🇫🇮', translationSource: 'embedded' },
  { code: 'nb', label: 'Norsk', flag: '🇳🇴', translationSource: 'embedded' },
  { code: 'da', label: 'Dansk', flag: '🇩🇰', translationSource: 'embedded' },
  { code: 'tr', label: 'Türkçe', flag: '🇹🇷', translationSource: 'embedded' },
  { code: 'sk', label: 'Slovenčina', flag: '🇸🇰', translationSource: 'embedded' },
  { code: 'hu', label: 'Magyar', flag: '🇭🇺', translationSource: 'embedded' },
  { code: 'de', label: 'Deutsch', flag: '🇩🇪', translationSource: 'embedded' },
  { code: 'fr', label: 'Français', flag: '🇫🇷', translationSource: 'embedded' },
  { code: 'it', label: 'Italiano', flag: '🇮🇹', translationSource: 'embedded' },
  { code: 'pl', label: 'Polski', flag: '🇵🇱', translationSource: 'embedded' },
  { code: 'ru', label: 'Русский', flag: '🇷🇺', translationSource: 'embedded' },
  { code: 'cs', label: 'Čeština', flag: '🇨🇿', translationSource: 'embedded' },
  { code: 'el', label: 'Ελληνικά', flag: '🇬🇷', translationSource: 'embedded' },
  { code: 'bg', label: 'Български', flag: '🇧🇬', translationSource: 'embedded' },
  { code: 'hr', label: 'Hrvatski', flag: '🇭🇷', translationSource: 'embedded' },
  { code: 'sr', label: 'Srpski', flag: '🇷🇸', translationSource: 'embedded' },
  { code: 'sl', label: 'Slovenščina', flag: '🇸🇮', translationSource: 'embedded' },
  { code: 'lv', label: 'Latviešu', flag: '🇱🇻', translationSource: 'embedded' },
  { code: 'et', label: 'Eesti', flag: '🇪🇪', translationSource: 'embedded' },
  // The Catalan flag's emoji code; phones don't draw it, so the apps draw the senyera themselves.
  { code: 'ca', label: 'Català', flag: '🏴󠁥󠁳󠁣󠁴󠁿', translationSource: 'embedded' },
  { code: 'ar', label: 'العربية', flag: '🇸🇦', translationSource: 'embedded' },
  { code: 'zh-CN', label: '简体中文', flag: '🇨🇳', translationSource: 'download' },
  { code: 'ja', label: '日本語', flag: '🇯🇵', translationSource: 'download' },
  { code: 'ko', label: '한국어', flag: '🇰🇷', translationSource: 'download' },
];

const translations: Record<SharedLanguage, SharedTranslations> = {
  en: {
    language: 'Language',
    chooseLanguage: 'Choose language',
    signIn: 'Sign in',
    signOut: 'Sign out',
    save: 'Save',
    cancel: 'Cancel',
    loading: 'Loading',
  },
  es: {
    language: 'Idioma',
    chooseLanguage: 'Elegir idioma',
    signIn: 'Iniciar sesión',
    signOut: 'Cerrar sesión',
    save: 'Guardar',
    cancel: 'Cancelar',
    loading: 'Cargando',
  },
  pt: {
    language: 'Idioma',
    chooseLanguage: 'Escolher idioma',
    signIn: 'Iniciar sessão',
    signOut: 'Terminar sessão',
    save: 'Guardar',
    cancel: 'Cancelar',
    loading: 'A carregar',
  },
  nl: {
    language: 'Taal',
    chooseLanguage: 'Taal kiezen',
    signIn: 'Inloggen',
    signOut: 'Uitloggen',
    save: 'Opslaan',
    cancel: 'Annuleren',
    loading: 'Laden',
  },
  uk: {
    language: 'Мова',
    chooseLanguage: 'Вибрати мову',
    signIn: 'Увійти',
    signOut: 'Вийти',
    save: 'Зберегти',
    cancel: 'Скасувати',
    loading: 'Завантаження',
  },
  ro: {
    language: 'Limbă',
    chooseLanguage: 'Alege limba',
    signIn: 'Autentificare',
    signOut: 'Deconectare',
    save: 'Salvează',
    cancel: 'Anulează',
    loading: 'Se încarcă',
  },
  lt: {
    language: 'Kalba',
    chooseLanguage: 'Pasirinkite kalbą',
    signIn: 'Prisijungti',
    signOut: 'Atsijungti',
    save: 'Išsaugoti',
    cancel: 'Atšaukti',
    loading: 'Kraunama',
  },
  sv: {
    language: 'Språk',
    chooseLanguage: 'Välj språk',
    signIn: 'Logga in',
    signOut: 'Logga ut',
    save: 'Spara',
    cancel: 'Avbryt',
    loading: 'Laddar',
  },
  fi: {
    language: 'Kieli',
    chooseLanguage: 'Valitse kieli',
    signIn: 'Kirjaudu sisään',
    signOut: 'Kirjaudu ulos',
    save: 'Tallenna',
    cancel: 'Peruuta',
    loading: 'Ladataan',
  },
  nb: {
    language: 'Språk',
    chooseLanguage: 'Velg språk',
    signIn: 'Logg inn',
    signOut: 'Logg ut',
    save: 'Lagre',
    cancel: 'Avbryt',
    loading: 'Laster inn',
  },
  da: {
    language: 'Sprog',
    chooseLanguage: 'Vælg sprog',
    signIn: 'Log ind',
    signOut: 'Log ud',
    save: 'Gem',
    cancel: 'Annuller',
    loading: 'Indlæser',
  },
  tr: {
    language: 'Dil',
    chooseLanguage: 'Dil seçin',
    signIn: 'Giriş yap',
    signOut: 'Çıkış yap',
    save: 'Kaydet',
    cancel: 'İptal',
    loading: 'Yükleniyor',
  },
  sk: {
    language: 'Jazyk',
    chooseLanguage: 'Vyberte jazyk',
    signIn: 'Prihlásiť sa',
    signOut: 'Odhlásiť sa',
    save: 'Uložiť',
    cancel: 'Zrušiť',
    loading: 'Načítava sa',
  },
  hu: {
    language: 'Nyelv',
    chooseLanguage: 'Nyelv kiválasztása',
    signIn: 'Bejelentkezés',
    signOut: 'Kijelentkezés',
    save: 'Mentés',
    cancel: 'Mégse',
    loading: 'Betöltés',
  },
  de: {
    language: 'Sprache',
    chooseLanguage: 'Sprache wählen',
    signIn: 'Anmelden',
    signOut: 'Abmelden',
    save: 'Speichern',
    cancel: 'Abbrechen',
    loading: 'Wird geladen',
  },
  fr: {
    language: 'Langue',
    chooseLanguage: 'Choisir la langue',
    signIn: 'Se connecter',
    signOut: 'Se déconnecter',
    save: 'Enregistrer',
    cancel: 'Annuler',
    loading: 'Chargement',
  },
  it: {
    language: 'Lingua',
    chooseLanguage: 'Scegli la lingua',
    signIn: 'Accedi',
    signOut: 'Esci',
    save: 'Salva',
    cancel: 'Annulla',
    loading: 'Caricamento',
  },
  pl: {
    language: 'Język',
    chooseLanguage: 'Wybierz język',
    signIn: 'Zaloguj się',
    signOut: 'Wyloguj się',
    save: 'Zapisz',
    cancel: 'Anuluj',
    loading: 'Ładowanie',
  },
  ru: {
    language: 'Язык',
    chooseLanguage: 'Выберите язык',
    signIn: 'Войти',
    signOut: 'Выйти',
    save: 'Сохранить',
    cancel: 'Отмена',
    loading: 'Загрузка',
  },
  cs: {
    language: 'Jazyk',
    chooseLanguage: 'Vyberte jazyk',
    signIn: 'Přihlásit se',
    signOut: 'Odhlásit se',
    save: 'Uložit',
    cancel: 'Zrušit',
    loading: 'Načítání',
  },
  el: {
    language: 'Γλώσσα',
    chooseLanguage: 'Επιλογή γλώσσας',
    signIn: 'Σύνδεση',
    signOut: 'Αποσύνδεση',
    save: 'Αποθήκευση',
    cancel: 'Ακύρωση',
    loading: 'Φόρτωση',
  },
  bg: {
    language: 'Език',
    chooseLanguage: 'Изберете език',
    signIn: 'Вход',
    signOut: 'Изход',
    save: 'Запазване',
    cancel: 'Отказ',
    loading: 'Зареждане',
  },
  hr: {
    language: 'Jezik',
    chooseLanguage: 'Odaberite jezik',
    signIn: 'Prijava',
    signOut: 'Odjava',
    save: 'Spremi',
    cancel: 'Odustani',
    loading: 'Učitavanje',
  },
  sr: {
    language: 'Jezik',
    chooseLanguage: 'Izaberite jezik',
    signIn: 'Prijava',
    signOut: 'Odjava',
    save: 'Sačuvaj',
    cancel: 'Otkaži',
    loading: 'Učitavanje',
  },
  sl: {
    language: 'Jezik',
    chooseLanguage: 'Izberite jezik',
    signIn: 'Prijava',
    signOut: 'Odjava',
    save: 'Shrani',
    cancel: 'Prekliči',
    loading: 'Nalaganje',
  },
  lv: {
    language: 'Valoda',
    chooseLanguage: 'Izvēlieties valodu',
    signIn: 'Pieteikties',
    signOut: 'Izrakstīties',
    save: 'Saglabāt',
    cancel: 'Atcelt',
    loading: 'Ielādē',
  },
  et: {
    language: 'Keel',
    chooseLanguage: 'Vali keel',
    signIn: 'Logi sisse',
    signOut: 'Logi välja',
    save: 'Salvesta',
    cancel: 'Tühista',
    loading: 'Laadimine',
  },
  ca: {
    language: 'Idioma',
    chooseLanguage: 'Tria l’idioma',
    signIn: 'Inicia la sessió',
    signOut: 'Tanca la sessió',
    save: 'Desa',
    cancel: 'Cancel·la',
    loading: 'S’està carregant',
  },
  ar: {
    language: 'اللغة',
    chooseLanguage: 'اختر اللغة',
    signIn: 'تسجيل الدخول',
    signOut: 'تسجيل الخروج',
    save: 'حفظ',
    cancel: 'إلغاء',
    loading: 'جارٍ التحميل',
  },
  'zh-CN': {
    language: '语言',
    chooseLanguage: '选择语言',
    signIn: '登录',
    signOut: '退出登录',
    save: '保存',
    cancel: '取消',
    loading: '正在加载',
  },
  ja: {
    language: '言語',
    chooseLanguage: '言語を選択',
    signIn: 'ログイン',
    signOut: 'ログアウト',
    save: '保存',
    cancel: 'キャンセル',
    loading: '読み込み中',
  },
  ko: {
    language: '언어',
    chooseLanguage: '언어 선택',
    signIn: '로그인',
    signOut: '로그아웃',
    save: '저장',
    cancel: '취소',
    loading: '로드 중',
  },
};

export function getSharedTranslations(language: string | null | undefined): SharedTranslations {
  return translations[supportedLanguages.includes(language as SharedLanguage) ? (language as SharedLanguage) : 'en'];
}

/**
 * The closest app language for a locale such as `pt_BR`, `zh-Hant-TW` or `sr-Latn-RS`, or null.
 * Used for the phone's language in the app and for Accept-Language on the website.
 */
export function matchLanguage(locale: string | null | undefined): SharedLanguage | null {
  const normalised = (locale ?? '').trim().replace(/_/g, '-').toLowerCase();
  if (!normalised) return null;
  const exact = supportedLanguages.find((code) => code.toLowerCase() === normalised);
  if (exact) return exact;
  const baseLanguage = normalised.split('-')[0];
  if (baseLanguage === 'zh') return 'zh-CN';
  if (baseLanguage === 'no' || baseLanguage === 'nn') return 'nb';
  return supportedLanguages.find((code) => code.toLowerCase() === baseLanguage) ?? null;
}
