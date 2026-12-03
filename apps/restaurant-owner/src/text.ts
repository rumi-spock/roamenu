import type { PasswordFormProblem } from '@roamenu/shared-utils/auth-form';
import type { ApiFailure } from './api';

// Roamenu Biz interface text. English only for now: everything is here, ready to translate before launch
// (docs/restaurants.md). Placeholders such as {date} are filled in by format().

export const text = {
  appName: 'Roamenu Biz',
  tagline: 'Your menu, in every guest’s language.',
  setupMissing: 'Set EXPO_PUBLIC_API_URL in apps/restaurant-owner/.env.local to the website’s address, then restart.',
  loading: 'Loading…',
  retry: 'Try again',
  back: 'Back',
  save: 'Save',
  saving: 'Saving…',
  cancel: 'Cancel',
  delete: 'Delete',
  done: 'Done',
  add: 'Add',
  rename: 'Rename',

  signIn: 'Sign in',
  register: 'Create account',
  email: 'Email',
  password: 'Password',
  confirmPassword: 'Repeat password',
  displayName: 'Your name',
  switchToRegister: 'New here? Create an account',
  switchToSignIn: 'Have an account? Sign in',
  mockSignIn: 'Sign in as a test user (development only)',
  emailRequired: 'Enter your email address.',
  passwordTooShort: 'Use a password of at least 12 characters.',
  nameLength: 'Enter a name of 2 to 80 characters.',
  passwordsMismatch: 'The passwords don’t match.',

  createRestaurantTitle: 'Add your restaurant',
  restaurantName: 'Restaurant name',
  menuLanguage: 'Language of your menu',
  menuLanguageHint: 'Everything is translated from this language, so it can’t be changed later.',
  searchLanguages: 'Search languages',
  currency: 'Currency (optional, such as EUR)',
  createRestaurant: 'Create restaurant',
  trialNote: 'Your free one-month trial starts now. No payment details needed.',

  menus: 'Menus',
  addMenu: 'Add a menu',
  menuNamePlaceholder: 'Lunch, Dinner, Drinks…',
  noMenus: 'No menus yet. Add one, then scan your printed menu or type it in.',
  guestLanguages: 'Guest languages',
  guestLanguagesSummary: '{count} languages besides {source}',
  qrCode: 'QR code for your tables',
  account: 'Account',
  planTrial: 'Free trial until {date}',
  planActive: 'Subscribed until {date}',
  planGrace: 'Your subscription has ended. Guests can still see your menus until {date}. Renew to make changes.',
  planOffline: 'Your subscription has ended and your menus are offline. Renew to bring them back.',
  usage:
    '{uploadsUsed} of {uploadsLimit} uploads · {editsUsed} of {editsLimit} edits · {languageChangesUsed} of {languageChangesLimit} language changes used · resets {date}',
  deleteRestaurant: 'Delete restaurant',
  deleteRestaurantConfirm:
    'This deletes {name} with its menus and translations, and takes its guest page offline. It can’t be undone. A store subscription continues until you cancel it in your phone’s settings.',

  scan: 'Scan menu',
  takePhoto: 'Take a photo',
  chooseFromLibrary: 'Choose from library',
  replaceOrAddTitle: 'This menu already has dishes',
  replaceOrAddMessage: 'Replace them with the scan, or add the scanned dishes to them? Either way uses one upload.',
  replace: 'Replace',
  addToMenu: 'Add to menu',
  scanning: 'Reading your menu… this can take a minute.',
  anotherPageTitle: 'Add another page?',
  anotherPageMessage: 'Added {count} dishes. Pages you add now are part of the same upload ({pages} more allowed).',
  addPage: 'Add a page',
  emptyMenu: 'No dishes yet. Scan your menu, or add dishes by hand.',
  addDish: 'Add dish',
  addHeading: 'Add heading',
  headingName: 'Heading, such as Starters',
  withoutHeading: 'Without heading',
  deleteHeadingConfirm: 'Delete the heading “{name}”? Its dishes stay on the menu.',
  renameMenu: 'Rename menu',
  deleteMenu: 'Delete menu',
  deleteMenuConfirm: 'Delete {name} and its translations?',
  menuOptions: 'Menu options',

  translationsTitle: 'Translations',
  toTranslate: '{count} translations to make or update.',
  editsNeeded: 'Uses {count} of your edits.',
  allTranslated: 'All translations are up to date.',
  needsReview: '{count} of your own translations need a look: the dish changed since you wrote them.',
  sync: 'Sync translations',
  syncing: 'Translating… this can take a minute or two.',
  syncDone: 'Translations are up to date.',
  syncUsedUpload: 'This change was bigger than your edits left, so it used one upload.',
  syncPartial: 'Some languages failed: {languages}. Sync again to retry; it uses no edits.',
  publish: 'Publish',
  publishing: 'Publishing…',
  publishMissingTitle: 'Some translations are missing or out of date',
  publishMissingMessage: 'Guests see those dishes as written until you sync.',
  syncAndPublish: 'Sync, then publish',
  publishAnyway: 'Publish anyway',
  published: 'Published. Guests see this menu now.',

  dish: 'Dish',
  name: 'Name',
  number: 'Number (optional)',
  price: 'Price',
  priceInvalid: 'Enter a price such as 12.50.',
  description: 'Description',
  contains: 'Contains',
  setMenu: 'Set menu: one price for several courses',
  heading: 'Heading',
  moveUp: 'Move up',
  moveDown: 'Move down',
  deleteDish: 'Delete dish',
  nameRequired: 'Enter a name.',
  saveDishFirst: 'Save the dish, then sync, to see its translations.',
  notTranslated: 'Not translated yet',
  stateOutdated: 'Out of date: Sync updates it',
  stateNeedsReview: 'Your translation, written before the dish changed',
  stateOwner: 'Your translation',
  editTranslation: 'Edit translation',
  pronunciation: 'Pronunciation (optional)',
  keepTranslation: 'Keep as it is',
  useAiTranslation: 'Use AI translation',

  languagesHint: 'Guests can choose these besides {source}. Your plan allows {limit}.',
  languagesChosen: '{count} of {limit} chosen',

  qrCaption: 'Scan for the menu in your language',
  qrHint: 'Print this for your tables. The code never changes, even when you edit or rename your menus.',
  shareLink: 'Share link',
  printQr: 'Print or save as PDF',
  openGuestPage: 'Open guest page',

  subscription: 'Subscription',
  planNames: 'Plans',
  plan_languages_10: '10 guest languages',
  plan_languages_20: '20 guest languages',
  plan_languages_all: 'All 31 guest languages',
  planIncludes: 'Each month: 1 menu upload, 10 edits, 2 language changes.',
  perMonth: '{price} a month',
  currentPlan: 'Your plan',
  choosePlan: 'Choose',
  restorePurchases: 'Restore purchases',
  manageSubscription: 'Change or cancel in the store',
  storeUnavailable: 'Subscriptions aren’t available in this build yet.',
  noPlansForSale: 'No plans are on sale right now. Try again later.',
  purchaseDone: 'Thank you! Your plan is active.',
  purchaseFailed: 'The purchase didn’t go through: {reason}',
  autoRenewNote:
    'Subscriptions renew every month until you cancel them in your App Store or Google Play settings, at least 24 hours before the month ends. Payment is taken by the store.',
  terms: 'Terms',
  privacy: 'Privacy',
  mockPlans: 'Test subscriptions (development only)',
  endMockPlan: 'End test subscription',
  planOfflineDeletion: 'Your menus will be deleted on {date} unless you renew.',
  languagesOverPlan:
    'Your plan allows {limit} languages, so guests see only the first {limit} below. Untick the ones you don’t need to choose which stay.',
  languageChangesLeft:
    '{used} of {limit} language changes used this month. Adding a language counts as one; removing is free.',
  deleteAccountWithRestaurant:
    'Your restaurant {name}, its menus and translations are deleted first, and its guest page goes offline. A store subscription continues until you cancel it in the store.',
  deleteRestaurantAndAccount: 'Delete restaurant and account',
  signedInAs: 'Signed in as {name}',
  signOut: 'Sign out',
  deleteAccount: 'Delete account',
  deleteAccountConfirm: 'Delete your Roamenu account? This can’t be undone.',
} as const;

export type TextKey = keyof typeof text;

export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

export function formProblemMessage(problem: PasswordFormProblem): string {
  return text[problem];
}

const errorMessages: Record<string, string> = {
  network_error: 'Can’t reach Roamenu. Check your connection and try again.',
  authentication_required: 'Please sign in again.',
  invalid_credentials: 'The email address or password is incorrect.',
  account_exists: 'An account already exists for this email address. Try signing in.',
  invalid_email: 'Enter a valid email address.',
  invalid_password: 'Use a password of at least 12 characters.',
  invalid_display_name: 'Enter a name of 2 to 80 characters.',
  rate_limited: 'Too many attempts. Try again later.',
  subscription_required: 'Your trial or subscription has ended. Renew to make changes.',
  restaurant_limit_reached: 'Each subscription covers one restaurant.',
  menu_limit_reached: 'A restaurant can have up to 20 menus.',
  language_limit_reached: 'Your plan allows {limit} guest languages.',
  invalid_restaurant: 'Check the details and try again.',
  invalid_menu: 'Some details are missing: every dish and heading needs a name.',
  scan_allowance_used: 'No menu uploads left this month.',
  edit_allowance_used: 'This change needs {needed} edits and {remaining} are left this month, with no uploads left.',
  upload_expired: 'That scan has ended. Start a new one.',
  translation_failed: 'Translation failed. Please try again.',
  invalid_image: 'Use a JPEG or PNG photo.',
  image_too_large: 'The photo is too large.',
  menu_too_large: 'This page has too many dishes to read at once. Photograph half of it at a time.',
  scan_timed_out: 'Reading this page took too long. Photograph half of it at a time.',
  scan_failed: 'Couldn’t read this page. Try a sharper photo.',
  scanning_disabled: 'Scanning is unavailable right now. Try again later.',
  service_unavailable: 'This is unavailable right now. Try again later.',
  owns_restaurants: 'Delete your restaurant first, then your account.',
  language_change_limit_reached:
    'You’ve used this month’s {limit} language changes. Removing a language is still possible.',
  not_found: 'Not found. It may have been deleted.',
};

/** The message for a failed request; numbers such as `limit` are filled in. */
export function errorMessage(failure: Pick<ApiFailure, 'code' | 'limit' | 'needed' | 'remaining'>): string {
  const template = errorMessages[failure.code] ?? 'Something went wrong. Please try again.';
  return format(template, {
    limit: failure.limit ?? '',
    needed: failure.needed ?? '',
    remaining: failure.remaining ?? '',
  });
}

export function formatDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}
