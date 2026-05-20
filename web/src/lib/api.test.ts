import { describe, it, expect, vi, beforeEach } from "vitest";
import { createApiClient } from "./api.js";

function mockFetch(body: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status < 400,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
}

describe("createApiClient", () => {
  let getToken: () => string | null;

  beforeEach(() => {
    getToken = vi.fn<[], string | null>().mockReturnValue("tok123");
  });

  it("sends Authorization header with token", async () => {
    const fetch = mockFetch({ accessToken: "new", refreshToken: "rt", user: { id: "1", email: "a@b.com", name: "A", role: "LAWYER", organizationId: "o1" } });
    const api = createApiClient({ baseUrl: "http://api", getToken, fetch });
    await api.getEntries({ from: new Date("2026-01-01"), to: new Date("2026-01-31") });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/entries?from="),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer tok123" }) })
    );
  });

  it("getEntries fetches /entries with query params", async () => {
    const entries = [{ id: "e1", matterId: "m1" }];
    const fetch = mockFetch(entries);
    const api = createApiClient({ baseUrl: "http://api", getToken, fetch });
    const result = await api.getEntries({ from: new Date("2026-01-01"), to: new Date("2026-01-31") });
    expect(result).toEqual(entries);
  });

  it("updateEntry sends PUT /entries/:id", async () => {
    const updated = { id: "e1", description: "Audiência" };
    const fetch = mockFetch(updated);
    const api = createApiClient({ baseUrl: "http://api", getToken, fetch });
    await api.updateEntry("e1", { description: "Audiência" });
    expect(fetch).toHaveBeenCalledWith(
      "http://api/entries/e1",
      expect.objectContaining({ method: "PUT" })
    );
  });

  it("createSubmission sends POST /submissions", async () => {
    const sub = { id: "s1", status: "PENDING" };
    const fetch = mockFetch(sub, 201);
    const api = createApiClient({ baseUrl: "http://api", getToken, fetch });
    const result = await api.createSubmission({ entryIds: ["e1"], periodStart: "2026-01-01", periodEnd: "2026-01-31" });
    expect(result).toEqual(sub);
    expect(fetch).toHaveBeenCalledWith(
      "http://api/submissions",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("throws ApiError on non-2xx response", async () => {
    const fetch = mockFetch({ error: "Not found" }, 404);
    const api = createApiClient({ baseUrl: "http://api", getToken, fetch });
    await expect(api.getEntries({ from: new Date("2026-01-01"), to: new Date("2026-01-31") })).rejects.toThrow("404");
  });
});
