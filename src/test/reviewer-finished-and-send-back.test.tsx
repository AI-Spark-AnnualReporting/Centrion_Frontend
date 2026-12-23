// The reviewer page: what it says when nobody can comment, and "Send back".
//   - a finished review says so; "You were removed" is only for removed people;
//   - Send back asks first, and Cancel sends nothing.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const reviewView = vi.fn();
const sendBackReview = vi.fn();

vi.mock("@/lib/api", () => {
  // Every other call stays pending: this test is only about the review itself.
  const pending = new Proxy({}, { get: () => () => new Promise(() => {}) });
  return {
    communications: new Proxy(
      {},
      {
        get: (_target, name) => {
          if (name === "reviewView") return reviewView;
          if (name === "sendBackReview") return sendBackReview;
          return () => new Promise(() => {});
        },
      },
    ),
    earnings: pending,
    quarterly: pending,
    board: pending,
    ApiError: class ApiError extends Error {},
  };
});
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { company_id: "cmp_1" } }) }));

const { ReviewerView } = await import("@/components/communications/ReviewerView");

function review(changes: Record<string, unknown> = {}, status = "in_review") {
  return {
    report: { id: "rpt_1", title: "Q3 report", report_type: "earnings", status },
    owner: { user_id: "usr_owner", full_name: "Sara Nasser" },
    assignment: { user_id: "usr_me", full_name: "Me", is_you: true },
    can_act: true,
    can_approve: true,
    can_comment: true,
    removed_at: null,
    sections: [],
    comments: [],
    ...changes,
  };
}

const open = () => render(<ReviewerView threadId="th_1" onClose={vi.fn()} />);

describe("ReviewerView", () => {
  beforeEach(() => {
    reviewView.mockReset();
    sendBackReview.mockReset();
    sendBackReview.mockResolvedValue({ status_label: "Changes requested" });
  });

  it("says the review is finished, not that you were removed", async () => {
    reviewView.mockResolvedValue(review({ can_act: false }, "approved"));
    open();
    expect(await screen.findByText(/This review is finished/)).toBeInTheDocument();
    expect(screen.queryByText(/You were removed/)).not.toBeInTheDocument();
  });

  it("still tells a removed person they were removed", async () => {
    reviewView.mockResolvedValue(review({ can_act: false, can_comment: false, removed_at: "2026-12-01T10:00:00Z" }));
    open();
    expect(await screen.findByText(/You were removed from this conversation/)).toBeInTheDocument();
  });

  it("asks before sending back, and Cancel sends nothing", async () => {
    reviewView.mockResolvedValue(review());
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Send back to Sara Nasser" }));
    expect(screen.getByText("Send this report back?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(sendBackReview).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Send back to Sara Nasser" }));
    fireEvent.click(screen.getByRole("button", { name: "Send back" }));
    await waitFor(() => expect(sendBackReview).toHaveBeenCalledWith("th_1", ""));
  });
});
