import { describe, expect, it, vi } from "vitest";
import { signupWithEmail } from "@/lib/auth/actions";

const { signUp } = vi.hoisted(() => ({ signUp: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signUp } }),
}));

async function failedSignup(code: string, status: number, name = "AuthApiError") {
  const form = new FormData();
  form.set("email", "test@example.invalid");
  form.set("password", "Example123!");
  form.set("confirmPassword", "Example123!");
  signUp.mockResolvedValueOnce({ data: null, error: { code, status, name, message: "Private provider details" } });
  const { error } = await signupWithEmail(null, form);
  expect(error).not.toContain("Private provider details");
  return error;
}

describe("Signup feedback", () => {
  it("only logs approved error codes and status in development", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      vi.stubEnv("NODE_ENV", "development");
      await failedSignup("user_already_exists", 422);
      await failedSignup("private@example.invalid", 400);
      vi.stubEnv("NODE_ENV", "production");
      await failedSignup("user_already_exists", 422);
      expect(warn.mock.calls).toEqual([
        ["[signup] rejected code=user_already_exists status=422"],
        ["[signup] rejected code=unknown status=400"],
      ]);
    } finally {
      warn.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it.each([
    ["weak_password", 422, "stronger password"],
    ["email_address_invalid", 400, "valid email domain"],
    ["email_address_not_authorized", 400, "cannot send"],
    ["signup_disabled", 403, "disabled"],
    ["over_email_send_rate_limit", 429, "wait a few minutes"],
    ["request_timeout", 504, "connection"],
    ["unexpected_failure", 500, "temporarily unavailable"],
  ] as const)("explains %s safely", async (code, status, hint) => {
    expect(await failedSignup(code, status)).toContain(hint);
  });

  it("identifies network failures without a provider code", async () => {
    expect(await failedSignup("", 0, "AuthRetryableFetchError")).toContain("connection");
  });

  it("does not disclose whether an account exists", async () => {
    const generic = await failedSignup("validation_failed", 400);
    expect(await failedSignup("user_already_exists", 422)).toBe(generic);
    expect(await failedSignup("email_exists", 400)).toBe(generic);
  });
});
