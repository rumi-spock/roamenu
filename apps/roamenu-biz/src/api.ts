import type {
  AccountAccess,
  AccountUsage,
  EntryTranslation,
  MenuDraft,
  MenuScanLanguage,
  MenuTranslationStatus,
  Restaurant,
  RestaurantMenu,
  StoredTranslation,
  SubscriptionPlanId,
  TranslationSyncResult,
  UserProfile,
} from '@roamenu/contracts';
import { File as ExpoFile } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';

// The only code in Roamenu Biz that calls the API (docs/api.md). Every call returns either its data or a
// failure with the server's error `code`, which text.ts turns into a message.

export const networkErrorCode = 'network_error';

export type ApiFailure = {
  ok: false;
  code: string;
  status: number;
  limit?: number;
  needed?: number;
  remaining?: number;
  /** email_not_verified: whether the server just emailed a confirmation link. */
  emailSent?: boolean;
};
export type ApiResult<T> = ({ ok: true } & T) | ApiFailure;

export type RestaurantDetails = {
  restaurant: Restaurant;
  menus: RestaurantMenu[];
  access: AccountAccess;
  usage: AccountUsage;
};
export type ScanOutcome = {
  menu: RestaurantMenu;
  draft: MenuDraft;
  draftVersion: number;
  uploadId: string;
  pagesLeft: number;
  addedItems: number;
  usage: AccountUsage;
};
/** `failedPages`: PDF pages that couldn't be read, numbered from 1. */
export type PdfScanOutcome = ScanOutcome & { failedPages: number[] };
export type PdfImportOutcome = {
  menus: RestaurantMenu[];
  addedItems: number;
  failedPages: number[];
  usage: AccountUsage;
};
export type SignIn = { token: string; profile: UserProfile | null };

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  const body = await response.text();
  if (!body.trim()) return null;
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function failureFrom(status: number, data: Record<string, unknown> | null): ApiFailure {
  const number = (key: string) => (typeof data?.[key] === 'number' ? (data[key] as number) : undefined);
  // A gateway timeout from the hosting platform has no JSON body; it means the same as the server's own.
  const code = typeof data?.code === 'string' ? data.code : status === 504 ? 'scan_timed_out' : 'server_error';
  return {
    ok: false,
    code,
    status,
    limit: number('limit'),
    needed: number('needed'),
    remaining: number('remaining'),
    emailSent: data?.emailSent === true,
  };
}

export class BizApi {
  private readonly baseUrl: string;
  private token: string | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.trim().replace(/\/+$/, '');
  }

  setAuthToken(token: string | null): void {
    this.token = token;
  }

  private headers(json: boolean): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-Client': 'mobile',
      ...(json ? { 'Content-Type': 'application/json' } : {}),
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
    };
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: this.headers(body !== undefined),
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const data = await readJson(response);
      if (!response.ok || !data) return failureFrom(response.status, data);
      return { ok: true, ...(data as T) };
    } catch {
      return { ok: false, code: networkErrorCode, status: 0 };
    }
  }

  private async signIn(path: string, body: Record<string, unknown>): Promise<ApiResult<SignIn>> {
    const result = await this.request<{ token?: string; accessToken?: string; profile?: UserProfile | null }>(
      'POST',
      path,
      body,
    );
    if (!result.ok) return result;
    const token = result.token ?? result.accessToken;
    return token
      ? { ok: true, token, profile: result.profile ?? null }
      : { ok: false, code: 'server_error', status: 200 };
  }

  passwordLogin(email: string, password: string) {
    return this.signIn('/api/mobile-auth/password/login', { email, password });
  }

  passwordRegister(email: string, password: string, displayName: string) {
    return this.signIn('/api/mobile-auth/password/register', { email, password, displayName });
  }

  /** Asks for a password reset email. The answer is the same whether or not the email has an account. */
  requestPasswordReset(email: string, language: string) {
    return this.request<object>('POST', '/api/mobile-auth/password/reset-request', { email, language });
  }

  /** `nonce` is the raw value; Apple must have been given its SHA-256. */
  appleLogin(identityToken: string, nonce: string, displayName?: string) {
    return this.signIn('/api/mobile-auth/apple', { identityToken, nonce, ...(displayName ? { displayName } : {}) });
  }

  mockLogin(displayName: string) {
    return this.signIn('/api/mobile-auth/mock', { displayName });
  }

  getProfile() {
    return this.request<{ profile: UserProfile | null }>('GET', '/api/profile');
  }

  deleteAccount() {
    return this.request<{ success: true }>('DELETE', '/api/profile');
  }

  /** After a purchase or restore: the server reads the subscription from the store. */
  refreshSubscription() {
    return this.request<{ access: AccountAccess; usage: AccountUsage }>('POST', '/api/account/subscription/refresh');
  }

  /** Development only: a month of a plan without a store (null ends it). The server refuses it in production. */
  mockSubscription(plan: SubscriptionPlanId | null) {
    return this.request<{ access: AccountAccess; usage: AccountUsage }>('POST', '/api/account/subscription/mock', {
      plan,
    });
  }

  listRestaurants() {
    return this.request<{ restaurants: Restaurant[]; access: AccountAccess; emailVerified: boolean }>(
      'GET',
      '/api/restaurants',
    );
  }

  /**
   * Password accounts must confirm their email first: the server then answers email_not_verified and
   * emails a link in `interfaceLanguage`.
   */
  createRestaurant(input: {
    name: string;
    sourceLanguage: MenuScanLanguage;
    currency: string | null;
    interfaceLanguage: string;
  }) {
    return this.request<{ restaurant: Restaurant; access: AccountAccess }>('POST', '/api/restaurants', input);
  }

  /** Emails a new confirmation link; `verified` when there is nothing to confirm. */
  sendEmailVerification(language: string) {
    return this.request<{ verified: boolean; sent?: boolean }>('POST', '/api/account/email-verification', {
      language,
    });
  }

  getRestaurant(id: string) {
    return this.request<RestaurantDetails>('GET', `/api/restaurants/${id}`);
  }

  updateRestaurant(id: string, changes: Partial<Pick<Restaurant, 'name' | 'currency' | 'guestLanguages'>>) {
    return this.request<{ restaurant: Restaurant }>('PATCH', `/api/restaurants/${id}`, changes);
  }

  deleteRestaurant(id: string) {
    return this.request<{ success: true }>('DELETE', `/api/restaurants/${id}`);
  }

  createMenu(restaurantId: string, name: string) {
    return this.request<{ menu: RestaurantMenu }>('POST', `/api/restaurants/${restaurantId}/menus`, { name });
  }

  reorderMenus(restaurantId: string, menuIds: string[]) {
    return this.request<{ menus: RestaurantMenu[] }>('PUT', `/api/restaurants/${restaurantId}/menus`, { menuIds });
  }

  renameMenu(restaurantId: string, menuId: string, name: string) {
    return this.request<{ menu: RestaurantMenu }>('PATCH', `/api/restaurants/${restaurantId}/menus/${menuId}`, {
      name,
    });
  }

  deleteMenu(restaurantId: string, menuId: string) {
    return this.request<{ success: true }>('DELETE', `/api/restaurants/${restaurantId}/menus/${menuId}`);
  }

  /** `draftVersion` goes back with the next save (saveDraft). */
  getDraft(restaurantId: string, menuId: string) {
    return this.request<{ menu: RestaurantMenu; draft: MenuDraft; draftVersion: number }>(
      'GET',
      `/api/restaurants/${restaurantId}/menus/${menuId}/draft`,
    );
  }

  /** Refused with draft_changed when the draft changed since `baseVersion` (another device saved). */
  saveDraft(restaurantId: string, menuId: string, draft: MenuDraft, baseVersion: number) {
    return this.request<{ menu: RestaurantMenu; draft: MenuDraft; draftVersion: number }>(
      'PUT',
      `/api/restaurants/${restaurantId}/menus/${menuId}/draft`,
      { ...draft, baseVersion },
    );
  }

  getTranslations(restaurantId: string, menuId: string) {
    return this.request<MenuTranslationStatus>('GET', `/api/restaurants/${restaurantId}/menus/${menuId}/translations`);
  }

  saveTranslation(
    restaurantId: string,
    menuId: string,
    entryId: string,
    language: string,
    translation: EntryTranslation,
  ) {
    return this.request<{ translation: StoredTranslation }>(
      'PUT',
      `/api/restaurants/${restaurantId}/menus/${menuId}/translations/${encodeURIComponent(entryId)}/${language}`,
      translation,
    );
  }

  resetTranslation(restaurantId: string, menuId: string, entryId: string, language: string) {
    return this.request<{ success: true }>(
      'DELETE',
      `/api/restaurants/${restaurantId}/menus/${menuId}/translations/${encodeURIComponent(entryId)}/${language}`,
    );
  }

  syncTranslations(restaurantId: string, menuId: string) {
    return this.request<TranslationSyncResult>('POST', `/api/restaurants/${restaurantId}/menus/${menuId}/sync`);
  }

  publishMenu(restaurantId: string, menuId: string) {
    return this.request<{ menu: RestaurantMenu; publishedAt: string }>(
      'POST',
      `/api/restaurants/${restaurantId}/menus/${menuId}/publish`,
    );
  }

  /** One page. Without `uploadId` it starts a new upload; `mode` says whether that replaces the menu or adds to it. */
  async scanPage(
    restaurantId: string,
    menuId: string,
    imageUri: string,
    options: { uploadId: string | null; mode: 'replace' | 'append' },
  ): Promise<ApiResult<ScanOutcome>> {
    const fields: Record<string, string> = { mode: options.mode };
    if (options.uploadId) fields.uploadId = options.uploadId;
    return this.upload<ScanOutcome>(`/api/restaurants/${restaurantId}/menus/${menuId}/scan`, imageUri, fields);
  }

  /** Scans a whole PDF (up to 10 pages) into one menu: one upload. */
  async scanPdf(
    restaurantId: string,
    menuId: string,
    pdfUri: string,
    mode: 'replace' | 'append',
  ): Promise<ApiResult<PdfScanOutcome>> {
    return this.upload<PdfScanOutcome>(`/api/restaurants/${restaurantId}/menus/${menuId}/scan`, pdfUri, { mode });
  }

  /** Makes new menus from a PDF, one per menu it holds (food, drinks…): one upload. */
  async importPdf(restaurantId: string, pdfUri: string, name: string): Promise<ApiResult<PdfImportOutcome>> {
    return this.upload<PdfImportOutcome>(`/api/restaurants/${restaurantId}/import`, pdfUri, { name });
  }

  /** Multipart upload of one file as `menu`, plus text fields. */
  private async upload<T>(path: string, fileUri: string, fields: Record<string, string>): Promise<ApiResult<T>> {
    try {
      const form = new FormData();
      form.append('menu', new ExpoFile(fileUri));
      for (const [key, value] of Object.entries(fields)) form.append(key, value);
      const response = await expoFetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: this.headers(false),
        body: form,
      });
      const data = (await readJson(response as unknown as Response)) as Record<string, unknown> | null;
      if (!response.ok || !data) return failureFrom(response.status, data);
      return { ok: true, ...(data as T) };
    } catch {
      return { ok: false, code: networkErrorCode, status: 0 };
    }
  }
}
