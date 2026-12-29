// What people read when they lose, or never had, access to a thread or its page.
// Plan: AIAnnualReporting-Frontend/.claude/plans/thread-access-messages.md

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { user_id: "usr_s", role: "spark_internal", full_name: "Spark" } }),
}));

const { ApiError, communications, sharedPages } = await import("@/lib/api");
const { ThreadViewModal } = await import("@/components/communications/ThreadViewModal");

const refusal = (status: number) => new ApiError(status, "", { detail: "Not found" }, "/x");
const MEMBER = { id: "u2", user_id: "usr_p", full_name: "QA PM", role: "project_manager", is_you: false, is_creator: false };
// The last other person can't be removed, so there are two besides Spark.
const ME = { ...MEMBER, id: "u1", user_id: "usr_s", full_name: "Spark", is_you: true, is_creator: true };
const OTHER = { ...MEMBER, id: "u3", user_id: "usr_q", full_name: "QA PM Two" };
const detail = (linkPath: string | null) => ({
  thread: {
    thread_id: "t1", company_id: "c1", company_name: "Acme", cycle_name: null, link_path: linkPath,
    report: null, has_validation: false, subject: "Batch 1", owner: null, assignment: null,
    has_review: false, can_review: false, is_private: true, members: [ME, MEMBER, OTHER], can_add_members: true,
    removed_at: null, created_at: "2026-12-28T09:00:00Z", updated_at: "2026-12-28T09:00:00Z",
  },
  messages: [],
});

const onClose = vi.fn();
const openThread = () =>
  render(<MemoryRouter><ThreadViewModal threadId="t1" companyId="c1" onClose={onClose} /></MemoryRouter>);
const threadIs = (linkPath: string | null) =>
  vi.spyOn(communications, "getThread").mockResolvedValue(detail(linkPath) as never);

beforeEach(() => {
  onClose.mockReset();
  vi.spyOn(communications, "markThreadRead").mockResolvedValue({} as never);
  vi.spyOn(communications, "members").mockResolvedValue({ members: [] } as never);
  vi.spyOn(communications, "shareMembers").mockResolvedValue({ members: [] } as never);
});
afterEach(() => vi.restoreAllMocks());

describe("opening a thread you are not in", () => {
  it.each([403, 404])("says so and stays open until closed (%s)", async (status) => {
    vi.spyOn(communications, "getThread").mockRejectedValue(refusal(status));
    openThread();
    expect(await screen.findByText(/You don't have access to this conversation/)).toBeInTheDocument();
    expect(screen.queryByText("Shared and assigned for review")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("still asks to try again when loading simply failed", async () => {
    vi.spyOn(communications, "getThread").mockRejectedValue(refusal(500));
    openThread();
    expect(await screen.findByText(/Could not load this conversation/)).toBeInTheDocument();
  });
});

describe("the remove warning", () => {
  const warn = async () => {
    openThread();
    fireEvent.click(await screen.findByRole("button", { name: "Remove QA PM" }));
    return screen.getByText(/older messages/).textContent;
  };

  it("says what a removed person keeps and loses", async () => {
    threadIs("/pm/cycles/c1/kickoff");
    expect(await warn()).toBe(
      "QA PM can still read the older messages, but won't get new ones and can't reply or view the page.",
    );
  });

  it("does not mention a page in a thread without one", async () => {
    threadIs(null);
    expect(await warn()).toBe("QA PM can still read the older messages, but won't get new ones and can't reply.");
  });
});

describe("View after being removed", () => {
  const view = async (status: number) => {
    threadIs("/pm/cycles/c1/kickoff");
    vi.spyOn(sharedPages, "get").mockRejectedValue(refusal(status));
    openThread();
    fireEvent.click(await screen.findByRole("button", { name: "View Batch 1" }));
  };

  it.each([403, 404])("says access is gone, with nothing to try again (%s)", async (status) => {
    await view(status);
    expect(await screen.findByText("You no longer have access to this page.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("offers Try again when the page simply failed to load", async () => {
    await view(503);
    expect(await screen.findByText("This page couldn't be opened.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument());
  });
});
