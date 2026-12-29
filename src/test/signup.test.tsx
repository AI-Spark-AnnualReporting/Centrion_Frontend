import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SignupPage } from "@/components/auth/AuthPages";
import { ApiError } from "@/lib/api";

const register = vi.fn();
const extract = vi.fn();

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  register: (body: unknown) => register(body),
  extractProfileAtSignup: (...args: unknown[]) => extract(...args),
}));

function CodeScreen() {
  const state = useLocation().state as { email?: string; notice?: string };
  return <p>code screen {state.email} {state.notice}</p>;
}

/** Fill in both steps and press the last button. */
function signUp() {
  const { container } = render(
    <MemoryRouter initialEntries={["/register"]}>
      <Routes>
        <Route path="/register" element={<SignupPage />} />
        <Route path="/verify-email" element={<CodeScreen />} />
      </Routes>
    </MemoryRouter>,
  );
  const values = ["Sara Ali", "sara@abc.com", "s3cret-pass", "s3cret-pass"];
  container.querySelectorAll("input").forEach((input, index) => {
    fireEvent.change(input, { target: { value: values[index] } });
  });
  fireEvent.click(container.querySelector("button.btn-auth")!);
  fireEvent.change(screen.getByPlaceholderText("e.g. Al-Noor Capital"), { target: { value: "ABC Co" } });
  fireEvent.keyDown(screen.getByPlaceholderText("e.g. Al-Noor Capital"), { key: "Enter" });
}

const failure = (status: number, detail: unknown) => new ApiError(status, "", { detail }, "/register");

describe("public signup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    register.mockResolvedValue({ company_id: "cmp_1", email_sent: true, email_message: "ok" });
    extract.mockResolvedValue(undefined);
  });

  it("sends the company and the user in one request, then reads the profile", async () => {
    signUp();
    await screen.findByText(/code screen sara@abc.com/);
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith({
      email: "sara@abc.com", password: "s3cret-pass", full_name: "Sara Ali",
      company: { name: "ABC Co", jurisdiction: "KSA" },
    });
    expect(extract).toHaveBeenCalledWith("cmp_1", null, "");
  });

  it("says so when the email is already registered, and stays on the page", async () => {
    register.mockRejectedValue(failure(409, "Email already registered"));
    signUp();
    await screen.findByText("This email is already registered. Please sign in.");
    expect(screen.queryByText(/code screen/)).toBeNull();
    expect(extract).not.toHaveBeenCalled();
  });

  it("goes to the code screen when a code was sent moments ago", async () => {
    register.mockRejectedValue(failure(429, { message: "wait 30s", retry_after_seconds: 30 }));
    signUp();
    await screen.findByText(/code screen sara@abc.com wait 30s/);
  });

  it("still finishes when reading the profile fails", async () => {
    extract.mockRejectedValue(new Error("no"));
    signUp();
    await waitFor(() => expect(screen.getByText(/code screen/)).toBeTruthy());
  });
});
