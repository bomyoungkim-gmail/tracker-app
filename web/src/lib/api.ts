export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(`${status}: ${message}`);
    this.name = "ApiError";
  }
}

export interface ApiEntry {
  id: string;
  userId: string;
  matterId: string | null;
  primaryProcess: string;
  startedAt: string;
  endedAt: string;
  billableSeconds: number;
  isBillable: boolean;
  description: string | null;
  status: "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";
  submissionId: string | null;
}

export interface ApiSubmission {
  id: string;
  userId: string;
  organizationId: string;
  periodStart: string;
  periodEnd: string;
  totalSeconds: number;
  billableSeconds: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPORTED";
  submittedAt: string;
  reviewedAt: string | null;
  reviewerComment: string | null;
  exportedAt: string | null;
}

export interface ApiExportEntry {
  id: string;
  startedAt: string;
  endedAt: string;
  billableSeconds: number;
  isBillable: boolean;
  description: string | null;
  matter: { name: string; client: { name: string } } | null;
}

export interface ApiExportResponse {
  submission: ApiSubmission;
  entries: ApiExportEntry[];
}

export interface ApiClient {
  id: string;
  name: string;
  organizationId: string;
}

export interface ApiMatter {
  id: string;
  clientId: string;
  name: string;
  active: boolean;
}

export interface ApiUser {
  id: string;
  email: string;
  name: string;
  role: "LAWYER" | "MANAGER" | "FIRM_ADMIN";
  organizationId: string;
}

export interface ApiOrgSettings {
  idleThresholdSeconds: number;
  idleThresholdMin: number;
  requireInputInActiveWindow: boolean;
  inputDensityEnabled: boolean;
  inputDensityMinEventsPerMin: number;
  lawyersCanCreateMatters: boolean;
}

export interface ApiMatterSummary {
  matterId: string;
  matterName: string;
  clientName: string;
  totalSeconds: number;
  billableSeconds: number;
  lawyers: { userId: string; name: string; seconds: number }[];
}

export interface ApiTeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  pendingCount: number;
  pendingSeconds: number;
  approvedSecondsThisWeek: number;
  lastSubmittedAt: string | null;
}

export interface ApiTeamUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface ApiTeam {
  id: string;
  name: string;
  organizationId: string;
  managerId: string;
  manager: ApiTeamUser;
  members: { user: ApiTeamUser; joinedAt: string }[];
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: ApiUser;
}

interface ApiClientDeps {
  baseUrl: string;
  getToken: () => string | null;
  fetch: typeof globalThis.fetch;
  getRefreshToken?: () => string | null;
  onTokenRefreshed?: (res: AuthResponse) => void;
}

async function doRequest<T>(
  url: string,
  opts: RequestInit,
  token: string | null,
  fetchFn: typeof globalThis.fetch
): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(opts.headers as Record<string, string> ?? {}),
  };
  return fetchFn(url, { ...opts, headers });
}

async function request<T>(
  url: string,
  opts: RequestInit,
  deps: ApiClientDeps
): Promise<T> {
  let res = await doRequest<T>(url, opts, deps.getToken(), deps.fetch);

  if (res.status === 401 && deps.getRefreshToken && deps.onTokenRefreshed) {
    const refreshToken = deps.getRefreshToken();
    if (refreshToken) {
      try {
        const refreshRes = await deps.fetch(`${deps.baseUrl}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (refreshRes.ok) {
          const tokens = (await refreshRes.json()) as AuthResponse;
          deps.onTokenRefreshed(tokens);
          res = await doRequest<T>(url, opts, tokens.accessToken, deps.fetch);
        }
      } catch {
        // refresh failed — fall through to throw 401
      }
    }
  }

  if (!res.ok) throw new ApiError(res.status, await res.text().catch(() => ""));
  return res.json() as Promise<T>;
}

export function createApiClient(deps: ApiClientDeps) {
  const { baseUrl } = deps;
  const get = <T>(path: string) => request<T>(`${baseUrl}${path}`, { method: "GET" }, deps);
  const post = <T>(path: string, body: unknown) =>
    request<T>(`${baseUrl}${path}`, { method: "POST", body: JSON.stringify(body) }, deps);
  const put = <T>(path: string, body: unknown) =>
    request<T>(`${baseUrl}${path}`, { method: "PUT", body: JSON.stringify(body) }, deps);
  const del = <T>(path: string) => request<T>(`${baseUrl}${path}`, { method: "DELETE" }, deps);

  return {
    // Auth
    login: (email: string, password: string) =>
      post<AuthResponse>("/auth/login", { email, password }),
    refresh: (refreshToken: string) =>
      post<AuthResponse>("/auth/refresh", { refreshToken }),

    // Clients & Matters
    getClients: () => get<ApiClient[]>("/clients"),
    getMatters: (clientId: string) => get<ApiMatter[]>(`/clients/${clientId}/matters`),

    // Entries
    getEntries: ({ from, to }: { from: Date; to: Date }) =>
      get<ApiEntry[]>(`/entries?from=${from.toISOString()}&to=${to.toISOString()}`),
    getUncategorizedEntries: () => get<ApiEntry[]>("/entries/uncategorized"),
    updateEntry: (id: string, data: Partial<Pick<ApiEntry, "matterId" | "description" | "isBillable">>) =>
      put<ApiEntry>(`/entries/${id}`, data),
    bulkSetBillable: (date: string, isBillable: boolean) =>
      request<{ updated: number }>(`${baseUrl}/entries/bulk-billable`, { method: "PATCH", body: JSON.stringify({ date, isBillable }) }, deps),
    mergeEntries: (entryIds: string[]) =>
      post<ApiEntry>("/entries/merge", { entryIds }),
    splitEntry: (id: string, splitAtSeconds: number) =>
      post<[ApiEntry, ApiEntry]>(`/entries/${id}/split`, { splitAtSeconds }),

    // Submissions
    createSubmission: (data: { entryIds: string[]; periodStart: string; periodEnd: string }) =>
      post<ApiSubmission>("/submissions", data),
    getSubmissions: () => get<ApiSubmission[]>("/submissions"),
    deleteSubmission: (id: string) => del<void>(`/submissions/${id}`),

    // Org
    getActivityPolicy: () => get<{ idleThresholdSeconds: number; requireInputInActiveWindow: boolean; inputDensityEnabled: boolean }>("/org/activity-policy"),

    // Teams settings (firm_admin / manager)
    getTeams: () => get<ApiTeam[]>("/settings/teams"),
    createTeam: (name: string) => post<ApiTeam>("/settings/teams", { name }),
    getTeamUsers: () => get<ApiTeamUser[]>("/settings/teams/users"),
    addTeamMember: (teamId: string, userId: string) => post<void>(`/settings/teams/${teamId}/members`, { userId }),
    removeTeamMember: (teamId: string, userId: string) => del<void>(`/settings/teams/${teamId}/members/${userId}`),

    // Manager
    getTeamSubmissions: () => get<ApiSubmission[]>("/manager/team/submissions"),
    getTeamApprovedSubmissions: (userId: string) => get<ApiSubmission[]>(`/manager/team/submissions/${userId}`),
    getTeam: () => get<ApiTeamMember[]>("/manager/team"),
    getTeamMemberEntries: (userId: string, from: Date, to: Date) =>
      get<ApiEntry[]>(`/manager/team/${userId}/entries?from=${from.toISOString()}&to=${to.toISOString()}`),
    getTeamMemberFlags: (userId: string, from: Date, to: Date) =>
      get<{ id: string; startedAt: string; inconsistencyFlags: string[] }[]>(
        `/manager/team/${userId}/flags?from=${from.toISOString()}&to=${to.toISOString()}`
      ),
    approveSubmission: (id: string) => post<ApiSubmission>(`/manager/submissions/${id}/approve`, {}),
    batchApproveSubmissions: (submissionIds: string[]) =>
      post<ApiSubmission[]>("/manager/submissions/batch-approve", { submissionIds }),
    rejectSubmission: (id: string, comment: string) => post<ApiSubmission>(`/manager/submissions/${id}/reject`, { comment }),
    exportSubmission: (id: string) => post<ApiExportResponse>(`/manager/submissions/${id}/export`, {}),
    getTeamMatters: (from: Date, to: Date) =>
      get<ApiMatterSummary[]>(`/manager/matters?from=${from.toISOString()}&to=${to.toISOString()}`),

    // Org settings (FIRM_ADMIN)
    getOrgSettings: () => get<ApiOrgSettings>("/org/settings"),
    updateOrgSettings: (data: Partial<ApiOrgSettings>) => put<ApiOrgSettings>("/org/settings", data),

    // Account / LGPD
    exportMyData: () => get<unknown>("/account/data-export"),
    deleteMyData: () => del<{ deleted: boolean; note: string }>("/account/data"),

    // CSV export (returns raw Response — handled separately)
    getSubmissionCsvUrl: (id: string) => `${baseUrl}/submissions/${id}/export/csv`,
  };
}

export type TrackerApi = ReturnType<typeof createApiClient>;
