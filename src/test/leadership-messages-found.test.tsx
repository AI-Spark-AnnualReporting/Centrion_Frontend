import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LeadershipMessagesFound } from '@/components/reports/AnnualReportExtraction';
import type { LeadershipMessages } from '@/types/company';

// The "Leadership messages read from this report" block on the Contents popup. It only
// says whether each message was found; the text stays out of the panel.

const MESSAGES: LeadershipMessages = {
  extracted_at: '2026-12-16T10:00:00Z',
  items: [
    { role: 'chairman', section_code: 'chairman_statement', title: "Chairman's Statement",
      found: true, word_count: 820, pages: [25, 28], reason: null },
    { role: 'ceo', section_code: 'ceo_review', title: 'CEO Statement',
      found: false, word_count: 0, pages: [], reason: 'not_on_pages' },
    { role: 'about', section_code: 'about_company', title: null,
      found: false, word_count: 0, pages: [], reason: 'not_in_outline' },
    { role: 'leader', section_code: 'cfo_s_review', title: "CFO's Review",
      found: true, word_count: 610, pages: [23, 25], reason: null },
  ],
};

describe('LeadershipMessagesFound', () => {
  it("shows each message under the report's own title with Found or Not found", () => {
    render(<LeadershipMessagesFound messages={MESSAGES} />);
    expect(screen.getByText("Chairman's Statement")).toBeInTheDocument();
    expect(screen.getByText('CEO Statement')).toBeInTheDocument();
    expect(screen.getAllByText('Found')).toHaveLength(2);
    expect(screen.getAllByText('Not found')).toHaveLength(2);
  });

  it("lists another leader's message under its own title", () => {
    render(<LeadershipMessagesFound messages={MESSAGES} />);
    expect(screen.getByText("CFO's Review")).toBeInTheDocument();
  });

  it('names a message the report has no section for', () => {
    render(<LeadershipMessagesFound messages={MESSAGES} />);
    expect(screen.getByText('About the company')).toBeInTheDocument();
  });
});
