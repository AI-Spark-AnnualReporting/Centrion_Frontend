// An open thread shows new messages by itself, and opens at the newest one.
// Plan: AIAnnualReporting-Frontend/.claude/plans/live-thread-updates.md

import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { user_id: "usr_me", role: "project_manager", full_name: "Me" } }),
}));

const { communications } = await import("@/lib/api");
const { ThreadViewModal } = await import("@/components/communications/ThreadViewModal");
const { mergeMessages } = await import("@/components/communications/helpers");

const TEN_SECONDS = 10_000;

const message = (id: string, body: string, minute: number, mine = false) => ({
  id, body, kind: "user", mentioned_user_ids: [], mentions: [], question: null, attachment: null,
  sender: { user_id: mine ? "usr_me" : "usr_s", full_name: mine ? "Me" : "Spark", role: "spark_internal", is_you: mine },
  created_at: `2026-12-28T09:0${minute}:00Z`,
});
const FIRST = message("m1", "First message", 1);
const SECOND = message("m2", "Please check page 3", 2);

const detail = (messages: unknown[], removedAt: string | null = null) => ({
  thread: {
    thread_id: "t1", company_id: "c1", company_name: "Acme", link_path: "/pm/cycles/c1/kickoff",
    report: null, has_validation: false, subject: "Batch 1", owner: null, assignment: null,
    has_review: false, can_review: false, is_private: true, members: [], can_add_members: false,
    removed_at: removedAt, created_at: FIRST.created_at, updated_at: FIRST.created_at,
  },
  messages,
});

let getThread: ReturnType<typeof vi.spyOn>;
let markRead: ReturnType<typeof vi.spyOn>;
let hidden = false;

/** Let `ms` pass, with the requests it starts. */
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

const answerWith = (value: unknown) => getThread.mockResolvedValue(value as never);

const openThread = async () => {
  const view = render(
    <MemoryRouter><ThreadViewModal threadId="t1" companyId="c1" onClose={() => {}} /></MemoryRouter>,
  );
  await pass(0);
  expect(screen.getByText("First message")).toBeInTheDocument();
  return view;
};

const setHidden = (value: boolean) => act(async () => {
  hidden = value;
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
});

beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  getThread = vi.spyOn(communications, "getThread");
  markRead = vi.spyOn(communications, "markThreadRead").mockResolvedValue({} as never);
  vi.spyOn(communications, "members").mockResolvedValue({ members: [] } as never);
  answerWith(detail([FIRST]));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("mergeMessages", () => {
  it("adds new messages in time order, without doubles", () => {
    const third = message("m3", "Third", 3);
    expect(mergeMessages([FIRST, third], [FIRST, SECOND, third]).map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
  });

  it("keeps a message an older answer does not have yet", () => {
    expect(mergeMessages([FIRST, SECOND], [FIRST]).map((m) => m.id)).toEqual(["m1", "m2"]);
  });

  it("returns the same list when nothing is new", () => {
    const shown = [FIRST];
    expect(mergeMessages(shown, [{ ...FIRST }])).toBe(shown);
  });
});

describe("an open thread", () => {
  it("shows a new message by itself, keeps typed text, and marks it read", async () => {
    await openThread();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Half a reply" } });
    expect(markRead).toHaveBeenCalledTimes(1);

    answerWith(detail([FIRST, SECOND]));
    await pass(TEN_SECONDS);

    expect(screen.getByText("Please check page 3")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Half a reply");
    expect(markRead).toHaveBeenCalledTimes(2);

    await pass(TEN_SECONDS);
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  it("changes nothing when a check fails, and tries again", async () => {
    await openThread();
    getThread.mockRejectedValueOnce(new Error("offline"));
    await pass(TEN_SECONDS);
    expect(screen.getByText("First message")).toBeInTheDocument();

    answerWith(detail([FIRST, SECOND]));
    await pass(TEN_SECONDS);
    expect(screen.getByText("Please check page 3")).toBeInTheDocument();
  });

  it("does not check while the tab is hidden, and checks at once on return", async () => {
    await openThread();
    await setHidden(true);
    await pass(TEN_SECONDS * 3);
    expect(getThread).toHaveBeenCalledTimes(1);

    answerWith(detail([FIRST, SECOND]));
    await setHidden(false);
    expect(screen.getByText("Please check page 3")).toBeInTheDocument();
  });

  it("waits for a slow check before starting another", async () => {
    await openThread();
    getThread.mockReturnValue(new Promise(() => {}) as never);
    await pass(TEN_SECONDS * 4);
    expect(getThread).toHaveBeenCalledTimes(2);
  });

  it("stops checking once closed", async () => {
    const { unmount } = await openThread();
    unmount();
    await pass(TEN_SECONDS * 3);
    expect(getThread).toHaveBeenCalledTimes(1);
  });

  it("becomes read-only when the person is removed", async () => {
    await openThread();
    answerWith(detail([FIRST], "2026-12-28T10:00:00Z"));
    await pass(TEN_SECONDS);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("shows a sent message once, even when a check brings it first", async () => {
    await openThread();
    const mine = message("m5", "My reply", 5, true);
    let finishSending = (_: unknown) => {};
    vi.spyOn(communications, "sendMessage").mockReturnValue(new Promise((done) => { finishSending = done; }) as never);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "My reply" } });
    fireEvent.click(screen.getByRole("button", { name: /Send$/ }));

    answerWith(detail([FIRST, mine]));
    await pass(TEN_SECONDS);
    await act(async () => { finishSending({ message: mine }); });

    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.getAllByText("My reply")).toHaveLength(1);
  });
});

describe("where the thread is scrolled", () => {
  beforeEach(() => {
    // Taller once the second message is on screen, as in a browser.
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
      () => (screen.queryByText("Please check page 3") ? 1200 : 1000),
    );
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => 400);
  });

  const receive = async () => {
    answerWith(detail([FIRST, SECOND]));
    await pass(TEN_SECONDS);
  };

  it("opens at the newest message and stays there", async () => {
    await openThread();
    const box = screen.getByTestId("thread-scroll");
    expect(box.scrollTop).toBe(1000);
    box.scrollTop = 600; // where a browser stops: 1000 - 400

    await receive();
    expect(box.scrollTop).toBe(1200);
    expect(screen.queryByRole("button", { name: "New messages" })).not.toBeInTheDocument();
  });

  it("leaves someone reading older messages, and offers the new ones", async () => {
    await openThread();
    const box = screen.getByTestId("thread-scroll");
    box.scrollTop = 100;

    await receive();
    expect(box.scrollTop).toBe(100);
    fireEvent.click(screen.getByRole("button", { name: "New messages" }));
    expect(box.scrollTop).toBe(1200);
    expect(screen.queryByRole("button", { name: "New messages" })).not.toBeInTheDocument();
  });

  it("stays put, without the button, when the new line is the person's own", async () => {
    await openThread();
    const box = screen.getByTestId("thread-scroll");
    box.scrollTop = 0; // where people are added and removed
    answerWith(detail([FIRST, { ...SECOND, sender: { ...SECOND.sender, is_you: true } }]));
    await pass(TEN_SECONDS);
    expect(screen.getByText("Please check page 3")).toBeInTheDocument();
    expect(box.scrollTop).toBe(0);
    expect(screen.queryByRole("button", { name: "New messages" })).not.toBeInTheDocument();
  });
});
