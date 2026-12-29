// A "Share with Internal Members" thread in Centriyon's Hub: it opens as its own
// company whichever client Spark has open, and External stays available.
// Plan: .claude/plans/spark-validator-in-centriyon.md

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

let mockAuth: Record<string, unknown> = {};
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mockAuth }));

const { default: CommunicationHubPage } = await import("@/pages/CommunicationHubPage");
const { SharedPageButton } = await import("@/components/communications/SharedPageButton");
const { threadPath } = await import("@/components/communications/helpers");
const { communications, sarValidator } = await import("@/lib/api");
const { setActingCompany, clearActingCompany } = await import("@/lib/acting-company");

const SPARK = { user_id: "usr_s", full_name: "Spark", email: "s@x.test", role: "spark_internal" };
const PM = { ...SPARK, user_id: "usr_p", role: "project_manager" };
const OPEN_CLIENT = { id: "cmp_open", name: "Almarai" };

const NORMAL = {
  thread_id: "t-normal", company_id: "cmp_open", company_name: null, link_path: null,
  report: null, subject: "Weekly catch-up", is_private: false, removed_at: null,
  owner: { user_id: "usr_s", full_name: "Spark", is_you: true }, assignment: null, has_review: false,
  updated_at: "2026-12-28T09:00:00Z", last_message: null, internal_count: 1, unread_count: 0,
};
const SHARED = {
  ...NORMAL, thread_id: "t-shared", company_id: "cmp_other", company_name: "Najd Foods", cycle_name: "Test v1",
  link_path: "/pm/cycles/c1/kickoff", subject: "Kickoff Questionnaire", is_private: true,
};

let calls: { url: string; method: string; company: string | null }[] = [];

function answer(url: string): unknown {
  if (url.includes("/shared-pages/")) {
    const items = [
      { topic: "Audience", question: "Who reads it?", options: [{ text: "Investors", picked: true }, { text: "Staff", picked: false }], answer: "Our partners" },
      { topic: null, question: "Why now?", options: [], answer: null },
    ];
    return { title: "Brief", language: "english", sections: [{ title: null, tag: null, text: null, items }] };
  }
  if (url.includes("/messages")) {
    return {
      thread: { ...SHARED, members: [], can_add_members: true, can_review: false, created_at: SHARED.updated_at },
      messages: [], message: { id: "m1" },
    };
  }
  if (url.includes("/members")) return { members: [] };
  if (url.includes("/history/")) return { sends: [], drafts: [], stats: {} };
  if (url.includes("/validation-jobs")) return { jobs: [], job_id: "j1" };
  if (url.includes("/communications/threads")) return { threads: [SHARED, NORMAL] };
  return {};
}

beforeEach(() => {
  calls = [];
  mockAuth = { user: SPARK, actingCompany: OPEN_CLIENT };
  setActingCompany(OPEN_CLIENT);
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method ?? "GET", company: new Headers(init?.headers).get("X-Company-Id") });
    return new Response(JSON.stringify(answer(url)), { status: 200, headers: { "content-type": "application/json" } });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearActingCompany();
});

const renderHub = (path = "/comms") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/comms" element={<CommunicationHubPage />} />
        <Route path="/communications/threads/:threadId" element={<CommunicationHubPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe("a shared page's row in the Hub", () => {
  it("says PAGE and names its company; a normal row does neither", async () => {
    renderHub();
    await screen.findByText("Kickoff Questionnaire");
    expect(screen.getAllByText("PAGE")).toHaveLength(1);
    expect(screen.getAllByText("PDF")).toHaveLength(1);
    expect(screen.getByText(/^Najd Foods · Test v1 · Owner: Spark \(you\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/Test v1/)).toHaveLength(1);
  });

  it("keeps External and Publish on both rows", async () => {
    renderHub();
    await screen.findByText("Kickoff Questionnaire");
    expect(screen.getAllByRole("button", { name: /^External/ })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /^Publish/ })).toHaveLength(2);
  });

  it("opens as its own company, with another client open", async () => {
    renderHub();
    await screen.findByText("Kickoff Questionnaire");
    fireEvent.click(screen.getAllByRole("button", { name: /^Internal/ })[0]);
    expect(await screen.findByText("Najd Foods · Test v1 · Private thread")).toBeInTheDocument();

    const threadCalls = calls.filter((c) => c.url.includes("/threads/t-shared/"));
    expect(threadCalls.length).toBeGreaterThanOrEqual(2); // messages + read
    expect(threadCalls.map((c) => c.company)).toEqual(threadCalls.map(() => "cmp_other"));
    // The people to add are the ones Spark may share with, of that company.
    await waitFor(() => expect(calls.some((c) => c.url.includes("for_share=true") && c.company === "cmp_other")).toBe(true));
  });
});

describe("the Hub for Spark with no client open", () => {
  beforeEach(() => {
    mockAuth = { user: SPARK, actingCompany: null };
    clearActingCompany();
  });

  it("lists only shared pages, without the company-only tools", async () => {
    renderHub();
    expect(await screen.findByText("Kickoff Questionnaire")).toBeInTheDocument();
    expect(screen.queryByText("Weekly catch-up")).not.toBeInTheDocument();
    expect(screen.queryByText("New conversation")).not.toBeInTheDocument();
    expect(screen.queryByText("History")).not.toBeInTheDocument();
    // Drafts and history are one company's: asking without one is an error.
    expect(calls.every((c) => c.url.includes("/communications/threads"))).toBe(true);
  });

  it("opens a thread as its own company", async () => {
    renderHub(threadPath(SHARED));
    expect(await screen.findByText("Najd Foods · Test v1 · Private thread")).toBeInTheDocument();
    const threadCalls = calls.filter((c) => c.url.includes("/threads/t-shared/"));
    expect(threadCalls.every((c) => c.company === "cmp_other")).toBe(true);
  });
});

describe("thread calls", () => {
  it.each([
    ["reply", () => communications.sendMessage("t1", { message: "x", mentioned_user_ids: [] }, "cmp_other")],
    ["attach", () => communications.uploadAttachment("t1", new File(["x"], "a.pdf"), "cmp_other")],
    ["add people", () => communications.addThreadMembers("t1", ["u1"], "cmp_other")],
    ["remove a person", () => communications.removeThreadMember("t1", "u1", "cmp_other")],
    ["send externally", () => communications.sendExternal("t1", { subject: "s", recipients: [] }, "cmp_other")],
  ])("%s goes to the thread's own company", async (_name, call) => {
    await call();
    expect(calls[0].company).toBe("cmp_other");
  });

  it("uses the open client when a thread names none", async () => {
    await communications.getThread("t1");
    expect(calls[0].company).toBe("cmp_open");
  });
});

describe("a thread's address", () => {
  it("names the company for a shared page only", () => {
    expect(threadPath(SHARED)).toBe("/communications/threads/t-shared?company=cmp_other");
    expect(threadPath(NORMAL)).toBe("/communications/threads/t-normal");
  });

  it("opens a linked thread as the company in the address", async () => {
    renderHub(threadPath(SHARED));
    await screen.findByText("Najd Foods · Test v1 · Private thread");
    const threadCalls = calls.filter((c) => c.url.includes("/threads/t-shared/"));
    expect(threadCalls.every((c) => c.company === "cmp_other")).toBe(true);
  });
});

describe("viewing a shared page", () => {
  const button = () =>
    render(
      <SharedPageButton
        threadId="t-shared" title="Brief" companyId="cmp_other" companyName="Najd Foods"
        commenting={{ messages: [] }}
      />,
    );
  const view = async () => {
    fireEvent.click(screen.getByText("View Brief"));
    return screen.findByRole("dialog", { name: "Brief" });
  };

  it("shows it in a window, read only, as the thread's own company", async () => {
    button();
    const dialog = within(await view());
    expect(await dialog.findByText("Who reads it?")).toBeInTheDocument();
    // Every option shows, and only the picked one is marked.
    expect(within(dialog.getByText("Investors")).getByLabelText("Picked")).toBeInTheDocument();
    expect(within(dialog.getByText("Staff")).queryByLabelText("Picked")).not.toBeInTheDocument();
    expect(dialog.getByText("Our partners")).toBeInTheDocument();
    expect(dialog.getByText("No answer yet")).toBeInTheDocument();
    expect(dialog.queryByRole("textbox")).not.toBeInTheDocument();
    expect(calls).toEqual([expect.objectContaining({ method: "GET", company: "cmp_other" })]);
    expect(calls[0].url).toContain("/shared-pages/t-shared");
  });

  it("closes on Escape without closing the thread under it", async () => {
    const threadKeys = vi.fn();
    window.addEventListener("keydown", threadKeys);
    button();
    await view();
    fireEvent.keyDown(document.body, { key: "Escape" });
    window.removeEventListener("keydown", threadKeys);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(threadKeys).not.toHaveBeenCalled();
  });

  it("offers no way to the real page, for Spark or a company user", async () => {
    for (const user of [SPARK, PM]) {
      mockAuth = { user, actingCompany: null };
      const { unmount } = button();
      await view();
      expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["View Brief", "Close"]);
      unmount();
    }
  });
});

describe("commenting on one question", () => {
  const QUESTION = { id: "g1", text: "Who reads it?" };
  const COMMENT = {
    id: "m9", kind: "user", body: "Add lenders", mentioned_user_ids: [], mentions: [], question: QUESTION,
    sender: { user_id: "usr_a", full_name: "Abir", role: "spark_internal", is_you: false },
    created_at: "2026-12-28T09:00:00Z",
  };
  const PAGE = {
    title: "Kickoff", language: "english",
    sections: [{ title: null, tag: null, text: null, items: [
      { id: "g1", topic: null, question: "Who reads it?", options: [], answer: "Investors" },
      { id: "g2", topic: null, question: "Why now?", options: [], answer: null },
      { id: null, topic: null, question: "No comments here", options: [], answer: null },
    ] }],
  };
  const SECTIONS_PAGE = {
    title: "Report", language: "english",
    sections: [
      { id: "section:ceo", title: "CEO's Review", tag: null, text: "Hello", items: [] },
      { id: "section:brief", title: null, tag: null, text: "Grow", items: [] },
      { id: null, title: "Old section", tag: null, text: "No code", items: [] },
    ],
  };
  let page: unknown = PAGE;
  let removedAt: string | null = null;
  let refuse = false;
  let sent: unknown[] = [];

  beforeEach(() => {
    page = PAGE;
    removedAt = null;
    refuse = false;
    sent = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      let body = answer(url);
      let status = 200;
      if (url.includes("/shared-pages/")) body = page;
      if (url.includes("/messages") && init?.method === "POST") {
        const posted = JSON.parse(String(init.body));
        sent.push(posted);
        body = { message: { ...COMMENT, id: "m10", body: posted.message, question: posted.question } };
        if (refuse) [status, body] = [403, { detail: "You were removed from this conversation" }];
      } else if (url.includes("/messages")) {
        const thread = { ...SHARED, members: [], can_add_members: false, removed_at: removedAt };
        body = { thread, messages: [COMMENT] };
      }
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }));
  });

  const openPage = async () => {
    renderHub(threadPath(SHARED));
    fireEvent.click(await screen.findByText("View Kickoff Questionnaire"));
    const dialog = within(await screen.findByRole("dialog", { name: "Kickoff Questionnaire" }));
    await dialog.findByText("Why now?");
    return dialog;
  };
  const write = async (text: string) => {
    const dialog = await openPage();
    fireEvent.click(dialog.getAllByRole("button", { name: "Add comment" })[1]);
    const box = dialog.getByRole("textbox", { name: "Comment on: Why now?" });
    fireEvent.change(box, { target: { value: text } });
    return { dialog, box };
  };

  it("shows a comment under its question, and names the question in the thread", async () => {
    const dialog = await openPage();
    const [first, second] = dialog.getAllByRole("listitem");
    expect(within(first).getByText("Add lenders")).toBeInTheDocument();
    expect(within(second).queryByText("Add lenders")).not.toBeInTheDocument();
    expect(screen.getByText(/On question:/)).toHaveTextContent("On question: Who reads it?");
    // Only the questions that carry an id can be commented on.
    expect(dialog.getAllByRole("button", { name: "Add comment" })).toHaveLength(2);
  });

  it("sends the comment with its question and shows it at once", async () => {
    const { dialog } = await write("  Because of the IPO ");
    fireEvent.click(dialog.getByRole("button", { name: "Comment" }));
    await waitFor(() => expect(dialog.queryByRole("textbox")).not.toBeInTheDocument());
    expect(dialog.getByText("Because of the IPO")).toBeInTheDocument();
    expect(sent).toEqual([
      { message: "Because of the IPO", mentioned_user_ids: [], question: { id: "g2", text: "Why now?" } },
    ]);
  });

  it("comments on a section, and names it in the thread", async () => {
    page = SECTIONS_PAGE;
    renderHub(threadPath(SHARED));
    fireEvent.click(await screen.findByText("View Kickoff Questionnaire"));
    const dialog = within(await screen.findByRole("dialog", { name: "Kickoff Questionnaire" }));
    await dialog.findByText("CEO's Review");
    // The section without an id has no button.
    const buttons = dialog.getAllByRole("button", { name: "Add comment" });
    expect(buttons).toHaveLength(2);

    fireEvent.click(buttons[0]);
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Shorter" } });
    fireEvent.click(dialog.getByRole("button", { name: "Comment" }));
    await waitFor(() => expect(dialog.queryByRole("textbox")).not.toBeInTheDocument());
    expect(dialog.getByText("Shorter")).toBeInTheDocument();
    expect(sent).toEqual([
      { message: "Shorter", mentioned_user_ids: [], question: { id: "section:ceo", text: "CEO's Review" } },
    ]);
    expect(screen.getByText(/^On:/)).toHaveTextContent("On: CEO's Review");

    // The brief has no heading, so it goes by the page's name.
    fireEvent.click(dialog.getAllByRole("button", { name: "Add comment" })[1]);
    expect(dialog.getByRole("textbox", { name: "Comment on: Kickoff Questionnaire" })).toBeInTheDocument();
  });

  it("keeps the text when saving fails, or on Escape", async () => {
    refuse = true;
    const { dialog, box } = await write("Keep me");
    fireEvent.click(dialog.getByRole("button", { name: "Comment" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("You were removed");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box).toHaveValue("Keep me");
  });

  it("keeps View in the bottom bar, beside Send externally", async () => {
    renderHub(threadPath(SHARED));
    const view = await screen.findByRole("button", { name: "View Kickoff Questionnaire" });
    expect(screen.getByTestId("thread-scroll")).not.toContainElement(view);
    expect(view.nextElementSibling).toHaveTextContent("Send externally");
  });

  it("lets a removed person read comments but not add one", async () => {
    removedAt = "2026-12-28T10:00:00Z";
    const dialog = await openPage();
    expect(dialog.getByText("Add lenders")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Add comment" })).not.toBeInTheDocument();
  });
});

describe("Annual Report Validator calls", () => {
  it.each([
    ["start", () => sarValidator.start(new FormData())],
    ["poll", () => sarValidator.poll("j1")],
    ["list", () => sarValidator.list()],
    ["retry", () => sarValidator.retry("j1")],
  ])("%s names no client, even with one open", async (_name, call) => {
    await call();
    expect(calls[0].company).toBeNull();
  });
});
