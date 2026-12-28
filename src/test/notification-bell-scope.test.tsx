// The bell polls the Communication Hub every 45s from the app shell, so it
// runs on every authenticated page. Threads live inside a company, so for a
// user who has none that poll is a 400 on a loop, forever, on a screen that has nothing to do with
// communications.
//
// A regression here is silent — the page still works, it just quietly hammers
// a failing endpoint — so the guard is pinned rather than left to review.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const listThreads = vi.fn();
const listNotifications = vi.fn();
const listSystemNotifications = vi.fn();
const listIndexFailures = vi.fn();
const markNotificationRead = vi.fn();
const markThreadRead = vi.fn();
const navigate = vi.fn();
const auth: { user: Record<string, unknown> | null; actingCompany: unknown } = {
  user: null,
  actingCompany: null,
};

vi.mock("@/lib/api", () => ({
  communications: { listThreads: () => listThreads(), markThreadRead: (...args: unknown[]) => markThreadRead(...args) },
  // The bell reads three more feeds beyond Communication Hub threads: the
  // shared `notifications` table (system/department-suggestion rows), the
  // SAR backend's readiness feed, and board-report index failures. All are
  // mocked so the company guard below is measured on its own.
  notifications: { list: () => listSystemNotifications(), markRead: (id: string) => markNotificationRead(id) },
  sarNotifications: { list: () => listNotifications(), markRead: vi.fn() },
  agentRuns: { getByPollUrl: vi.fn() },
  earnings: { reindexEarningsReport: vi.fn() },
  quarterlyReports: { reindexReport: vi.fn() },
  boardReports: { listIndexFailures: () => listIndexFailures(), retryIndex: vi.fn() },
  ApiError: class extends Error {},
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));

const { NotificationBell } = await import("@/components/layout/NotificationBell");

const SHARED = {
  thread_id: "t1", company_id: "cmp_9", company_name: "Najd Foods", link_path: "/pm/cycles/c1/kickoff",
  report: null, subject: "Kickoff Questionnaire", updated_at: "2026-12-28T09:37:45Z", unread_count: 1,
  last_message: { sender_full_name: "spark", is_you: false, preview: "Please check" },
};
const PRIVATE_CHAT = { ...SHARED, thread_id: "t2", link_path: null, subject: "Weekly catch-up" };
const SHARE_ROW = {
  id: "n1", title: "spark shared Kickoff Questionnaire with you", message: "Please check", is_read: false,
  created_at: SHARED.updated_at, action_url: "/communications/threads/t1?company=cmp_9",
};

const ADDED_ROW = {
  ...SHARE_ROW, id: "n3", title: "spark added you to Kickoff Questionnaire",
  message: "You can now read the whole conversation.",
  related_type: "comm_thread_added", related_id: "t1",
};

describe("notification bell scoping", () => {
  beforeEach(() => {
    markThreadRead.mockReset().mockResolvedValue({});
    markNotificationRead.mockReset().mockResolvedValue({});
    navigate.mockReset();
    listThreads.mockReset().mockResolvedValue({ threads: [] });
    listNotifications.mockReset().mockResolvedValue({ notifications: [] });
    listSystemNotifications.mockReset().mockResolvedValue({ notifications: [] });
    listIndexFailures.mockReset().mockResolvedValue({ failures: [] });
    auth.actingCompany = null;
  });

  it("does not poll, or render, for a user with no company", async () => {
    auth.user = { user_id: "u_owner", role: "spark_admin", company_id: null };
    const { container } = render(<NotificationBell />);
    await waitFor(() => expect(listThreads).not.toHaveBeenCalled());
    // None of the four feeds — all are company-scoped in effect, and polling
    // any of them for a user with no company is the same wasted loop.
    expect(listNotifications).not.toHaveBeenCalled();
    expect(listSystemNotifications).not.toHaveBeenCalled();
    expect(listIndexFailures).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it("shows Spark the pages shared with them before a company is chosen", async () => {
    auth.user = { user_id: "u_spark", role: "spark_internal", company_id: null };
    listThreads.mockResolvedValue({ threads: [SHARED, PRIVATE_CHAT] });
    render(<NotificationBell />);
    await waitFor(() => expect(listThreads).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(await screen.findByText("Kickoff Questionnaire"));

    // Read and opened as the thread's own company: none is open here.
    expect(markThreadRead).toHaveBeenCalledWith("t1", "cmp_9");
    expect(navigate).toHaveBeenCalledWith("/communications/threads/t1?company=cmp_9");
    expect(screen.queryByText("Weekly catch-up")).not.toBeInTheDocument();
    // These feeds need a company. The person's own notifications don't.
    expect(listNotifications).not.toHaveBeenCalled();
    expect(listIndexFailures).not.toHaveBeenCalled();
  });

  it("shows one share once, not as a thread and a notification", async () => {
    auth.user = { user_id: "u_spark", role: "spark_internal", company_id: "cmp_1" };
    auth.actingCompany = { id: "cmp_1", name: "Acme" };
    listThreads.mockResolvedValue({ threads: [SHARED] });
    listSystemNotifications.mockResolvedValue({
      notifications: [SHARE_ROW, { ...SHARE_ROW, id: "n2", title: "Departments ready", action_url: "/departments" }],
    });
    render(<NotificationBell />);
    await waitFor(() => expect(listThreads).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("Kickoff Questionnaire")).toBeInTheDocument();
    expect(screen.getByText("Departments ready")).toBeInTheDocument();
    expect(screen.queryByText(SHARE_ROW.title)).not.toBeInTheDocument();
  });

  describe.each([
    ["with a company open", "cmp_1", { id: "cmp_1", name: "Acme" }],
    ["with no company open", null, null],
  ])("Spark added to a thread, %s", (_name, companyId, actingCompany) => {
    beforeEach(() => {
      auth.user = { user_id: "u_spark", role: "spark_internal", company_id: companyId };
      auth.actingCompany = actingCompany;
      listSystemNotifications.mockResolvedValue({ notifications: [ADDED_ROW] });
    });

    it("says so once, in place of the thread's new messages", async () => {
      listThreads.mockResolvedValue({ threads: [SHARED] });
      render(<NotificationBell />);
      fireEvent.click(screen.getByRole("button"));

      expect(await screen.findByText(ADDED_ROW.title)).toBeInTheDocument();
      expect(screen.queryByText("Kickoff Questionnaire")).not.toBeInTheDocument();
    });

    it("says so when the thread has nothing new, and opens it", async () => {
      listThreads.mockResolvedValue({ threads: [{ ...SHARED, unread_count: 0 }] });
      render(<NotificationBell />);
      fireEvent.click(screen.getByRole("button"));
      fireEvent.click(await screen.findByText(ADDED_ROW.title));

      expect(navigate).toHaveBeenCalledWith("/communications/threads/t1?company=cmp_9");
      expect(markNotificationRead).toHaveBeenCalledWith("n3");
      expect(markThreadRead).toHaveBeenCalledWith("t1", "cmp_9");
    });

    it("goes back to the thread's new messages once it is read", async () => {
      listThreads.mockResolvedValue({ threads: [SHARED] });
      listSystemNotifications.mockResolvedValue({ notifications: [{ ...ADDED_ROW, is_read: true }] });
      render(<NotificationBell />);
      fireEvent.click(screen.getByRole("button"));

      expect(await screen.findByText("Kickoff Questionnaire")).toBeInTheDocument();
      expect(screen.queryByText(ADDED_ROW.title)).not.toBeInTheDocument();
    });
  });

  it("names the cycle of a shared page", async () => {
    auth.user = { user_id: "u_spark", role: "spark_internal", company_id: null };
    listThreads.mockResolvedValue({ threads: [{ ...SHARED, cycle_name: "Test v1" }] });
    render(<NotificationBell />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("Kickoff Questionnaire · Test v1")).toBeInTheDocument();
  });

  it("still polls and renders for a normal company user", async () => {
    auth.user = { user_id: "u_admin", role: "admin", company_id: "cmp_1" };
    render(<NotificationBell />);
    await waitFor(() => expect(listThreads).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button")).toBeTruthy();
  });
});
