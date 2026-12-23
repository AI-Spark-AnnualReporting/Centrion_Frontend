// Uploading a document on the board Preview page rewrites the whole section.
// When a person changed that section, the page must ask before it uploads,
// or their work is lost without a warning (F31).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { BoardSectionFeeder } from '@/types/board';

const uploadSources = vi.fn();
let feeder: BoardSectionFeeder = {};

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  const section = () => ({
    section_code: 'BR10', title: 'Risk Management', display_order: 1, included: true,
    resolution: 'required', status: 'produced', provenance: 'updated', confirmed: true,
    content_type: 'narrative', content: 'Our risks.', feeder,
  });
  return {
    ...actual,
    boardReports: {
      ...actual.boardReports,
      getReport: () => Promise.resolve({ period: 'FY-2025', status: 'draft', locked: false }),
      getSections: () => Promise.resolve({ sections: [section()] }),
      getOutline: () => Promise.resolve({ sections: [{ section_code: 'BR10', source_document: 'risk' }] }),
      uploadSources: (...args: unknown[]) => uploadSources(...args),
    },
  };
});
vi.mock('@/pages/annual-report/useBoardCover', () => ({
  useBoardCover: () => ({ companyName: 'Acme', templateKey: null, brand: null, openPicker: vi.fn(), picker: null }),
}));
vi.mock('@/hooks/use-pipeline-poll', () => ({
  usePipelinePoll: () => ({ state: { phase: 'idle', run: null } }),
}));

const { default: BoardPreviewPage } = await import('@/pages/annual-report/BoardPreviewPage');
const { ApproveConfirmDialog } = await import('@/components/quarterly/ApproveConfirmDialog');

async function chooseFile() {
  render(
    <MemoryRouter initialEntries={['/board-report/r1/preview']}>
      <Routes>
        <Route path="/board-report/:reportId/preview" element={<BoardPreviewPage />} />
      </Routes>
    </MemoryRouter>,
  );
  const input = await screen.findByLabelText(/Upload a document & rewrite this section/);
  fireEvent.change(input, { target: { files: [new File(['x'], 'risk-2025.pdf')] } });
}

describe('Board preview: upload over a changed section', () => {
  beforeEach(() => {
    uploadSources.mockReset().mockResolvedValue({ run_id: 'run1', poll_url: '/run1' });
  });

  it('uploads straight away when nobody changed the section', async () => {
    feeder = {};
    await chooseFile();
    await waitFor(() => expect(uploadSources).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  for (const flag of ['edited', 'refined'] as const) {
    it(`asks first when the section was ${flag}`, async () => {
      feeder = { [flag]: true };
      await chooseFile();
      expect(screen.getByRole('dialog', { name: 'Replace your changes?' })).toHaveTextContent('risk-2025.pdf');
      expect(uploadSources).not.toHaveBeenCalled();
    });
  }

  it('uploads nothing after "Keep my text"', async () => {
    feeder = { edited: true };
    await chooseFile();
    fireEvent.click(screen.getByRole('button', { name: 'Keep my text' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(uploadSources).not.toHaveBeenCalled();
  });

  it('uploads once after "Upload & rewrite"', async () => {
    feeder = { edited: true };
    await chooseFile();
    fireEvent.click(screen.getByRole('button', { name: 'Upload & rewrite' }));
    await waitFor(() => expect(uploadSources).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Shared confirm dialog', () => {
  it('shows its own text instead of the approval text when given one', () => {
    render(<ApproveConfirmDialog description="This rewrites the sections." onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('This rewrites the sections.')).toBeInTheDocument();
    expect(screen.queryByText(/By approving/)).not.toBeInTheDocument();
  });

  it('keeps the approval text by default', () => {
    render(<ApproveConfirmDialog onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/By approving/)).toBeInTheDocument();
  });
});
