// Upload a contents page — whether or not the automatic read found one.
//
// What must hold:
//   - Nothing found: the upload box is open in the Contents popup straight away.
//   - Found: one "Upload a different contents page" button; the box it opens says
//     the upload replaces the current one, and Cancel closes it without sending.
//   - Never while the run is still reading (its result would land on the upload).
//   - The file rules match the server: one PDF, or 1-5 PNG/JPG/WebP, 10 MB each.
//     A bad set is refused on screen, before any request.
//   - A good read reloads the page's data and says so; a refused one shows the
//     server's words.
//   - Spark is asked inline before a second paid read (replacing a found contents
//     page is one); everyone else is not.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { AnnualReportExtraction as Extraction, LiveStep } from '@/types/company';

const h = vi.hoisted(() => ({
  upload: vi.fn(),
  user: { role: 'admin', company_id: 'co-1' } as { role: string; company_id: string },
}));

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));

vi.mock('@/lib/api', () => ({
  companies: { uploadContentsPage: (...args: unknown[]) => h.upload(...args) },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
}));

import DocumentExtractionChips from '@/components/reports/DocumentExtractionChips';
import { ContentsPage } from '@/components/reports/AnnualReportExtraction';
import { contentsFilesProblem } from '@/components/reports/contentsUploadRules';
import { ApiError } from '@/lib/api';

/** An ApiError carrying the server's message (the mock reads it from argument 2). */
function apiError(status: number, message: string): Error {
  return Object.assign(new ApiError(status, '', null, ''), { message });
}

function outlineStep(state: LiveStep['state']): LiveStep {
  return {
    key: 'outline', label: 'Contents page (previous outline)', state,
    reason: null, message: state === 'failed' ? 'We could not find a contents page in the first 25 pages.' : null,
    value: state === 'done' ? '8 sections' : null,
  };
}

function data(state: LiveStep['state'], found: boolean): Extraction {
  return {
    status: { report_extraction_status: 'done', onboarding_progress: null },
    company: {
      profile: {}, tone: null, tone_dimensions: {}, tone_exemplars: [], themes: [],
      highlights: [], outline: [], departments: null,
    },
    sections: [],
    reports: [{
      document: { id: 'doc-1', filename: 'Armah_Ar.pdf', file_size_bytes: 1, created_at: null, report_id: 'rep-1' },
      period: 'FY-2025',
      contents_page: { found, source: found ? 'vision' : 'none', page_count: 69 },
      chunks: null,
      financials: null,
    }],
    errors: [],
    // A live run is what keeps a 'running' step running (a stalled one is shown as ended).
    live: { running: state === 'running', run: null, steps: [outlineStep(state)] },
  } as unknown as Extraction;
}

function openContents(extraction: Extraction, onContentsUploaded = vi.fn()) {
  render(
    <DocumentExtractionChips
      data={extraction}
      documentId="doc-1"
      filename="Armah_Ar.pdf"
      categoryKeys={['contents']}
      onContentsUploaded={onContentsUploaded}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Contents/ }));
  return onContentsUploaded;
}

const png = (name = 'toc.png', size = 1000) => new File([new Uint8Array(size)], name, { type: 'image/png' });
const pdf = (name = 'toc.pdf') => new File([new Uint8Array(1000)], name, { type: 'application/pdf' });

function pick(files: File[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files } });
}

beforeEach(() => {
  h.upload.mockReset().mockResolvedValue({ contents_page: { found: true }, company_wide: true });
  h.user = { role: 'admin', company_id: 'co-1' };
});

describe('file rules (same as the server)', () => {
  it('takes one PDF, or 1-5 images', () => {
    expect(contentsFilesProblem([pdf()])).toBeNull();
    expect(contentsFilesProblem([png(), png('b.jpg')])).toBeNull();
    expect(contentsFilesProblem(['1', '2', '3', '4', '5'].map((n) => png(`${n}.webp`)))).toBeNull();
  });

  it('refuses anything else, in plain words', () => {
    expect(contentsFilesProblem([])).toMatch(/Choose a PDF/);
    expect(contentsFilesProblem([new File(['x'], 'toc.txt')])).toMatch(/PDF, PNG or JPG/);
    expect(contentsFilesProblem([pdf(), png()])).toMatch(/not both/);
    expect(contentsFilesProblem(['1', '2', '3', '4', '5', '6'].map((n) => png(`${n}.png`)))).toMatch(/at most 5/);
    expect(contentsFilesProblem([pdf(), png()])).toMatch(/up to 5 images/);
    expect(contentsFilesProblem([png('big.png', 11 * 1024 * 1024)])).toMatch(/big\.png is over 10 MB/);
  });
});

describe('Contents popup', () => {
  it('offers the upload when nothing was read', () => {
    openContents(data('failed', false));
    expect(screen.getByText('Upload your contents page')).toBeInTheDocument();
  });

  it('says page numbers are not needed and Arabic is fine', () => {
    openContents(data('failed', false));
    expect(screen.getByText(/Page numbers aren.t needed/)).toBeInTheDocument();
    expect(screen.getByText(/in English or\s+Arabic/)).toBeInTheDocument();
  });

  it('offers to replace a contents page that was found, behind one button', () => {
    openContents(data('done', true));
    expect(screen.queryByText('Upload your contents page')).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Upload a different contents page' }));
    expect(screen.getByText(/This replaces the contents page shown below/)).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).not.toBeNull();
  });

  it('replaces it, closes the box and says so', async () => {
    const reload = openContents(data('done', true));
    fireEvent.click(screen.getByRole('button', { name: 'Upload a different contents page' }));
    pick([png('new-toc.png')]);
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Contents page updated.')).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Upload a different contents page' })).toBeInTheDocument();
  });

  it('a first upload that works also closes the box and offers a different one', async () => {
    const reload = openContents(data('failed', false));
    pick([png()]);
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Contents page updated.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload a different contents page' })).toBeInTheDocument();
  });

  it('Cancel closes the replace box without sending anything', () => {
    openContents(data('done', true));
    fireEvent.click(screen.getByRole('button', { name: 'Upload a different contents page' }));
    pick([png()]);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(h.upload).not.toHaveBeenCalled();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('has no Cancel when nothing was found (the box is the only way forward)', () => {
    openContents(data('failed', false));
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('is not offered while the run is still reading', () => {
    openContents(data('running', false));
    expect(screen.getByText('Working on it…')).toBeInTheDocument();
    expect(screen.queryByText('Upload your contents page')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upload a different contents page' })).toBeNull();
  });

  it('is offered on a skipped contents step too', () => {
    openContents(data('skipped', false));
    expect(screen.getByText('Upload your contents page')).toBeInTheDocument();
  });

  it('never shows the box without a report to file it under', () => {
    const extraction = data('failed', false);
    (extraction.reports[0].document as { report_id: string | null }).report_id = null;
    openContents(extraction);
    expect(screen.queryByText('Upload your contents page')).toBeNull();
  });

  it('reads the picked screenshots and reloads the page', async () => {
    const reload = openContents(data('failed', false));
    pick([png('toc-1.png'), png('toc-2.png')]);
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    const [companyId, reportId, files] = h.upload.mock.calls[0];
    expect([companyId, reportId]).toEqual(['co-1', 'rep-1']);
    expect((files as File[]).map((f) => f.name)).toEqual(['toc-1.png', 'toc-2.png']);
  });

  it('refuses a bad set on screen without sending it', () => {
    openContents(data('failed', false));
    pick([pdf(), png()]);
    expect(screen.getByRole('alert')).toHaveTextContent(/not both/);
    expect(screen.getByRole('button', { name: 'Read contents page' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("shows the server's words when the file isn't a contents page", async () => {
    h.upload.mockRejectedValue(apiError(422, "This doesn't look like a contents page."));
    const reload = openContents(data('failed', false));
    pick([png()]);
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("This doesn't look like a contents page.");
    expect(reload).not.toHaveBeenCalled();
  });

  it('lets a file be removed before reading', () => {
    openContents(data('failed', false));
    pick([png('wrong.png'), png('right.png')]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove wrong.png' }));
    expect(screen.queryByText('wrong.png')).toBeNull();
    expect(screen.getByText('right.png')).toBeInTheDocument();
  });
});

describe('Spark: a second paid read asks first', () => {
  async function failOnce() {
    h.upload.mockRejectedValueOnce(apiError(422, 'Not a contents page.'));
    openContents(data('failed', false));
    pick([png()]);
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));
    await screen.findByText('Not a contents page.');
  }

  it('asks Spark inline, and Cancel sends nothing', async () => {
    h.user = { role: 'spark_internal', company_id: 'co-1' };
    await failOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));

    expect(screen.getByText(/charged every time/)).toBeInTheDocument();
    expect(h.upload).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(h.upload).toHaveBeenCalledTimes(1);
  });

  it('reads again once Spark agrees', async () => {
    h.user = { role: 'spark_internal', company_id: 'co-1' };
    await failOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Read again' }));
    await waitFor(() => expect(h.upload).toHaveBeenCalledTimes(2));
  });

  it('asks Spark before the first read when it would replace a found contents page', () => {
    h.user = { role: 'spark_internal', company_id: 'co-1' };
    openContents(data('done', true));
    fireEvent.click(screen.getByRole('button', { name: 'Upload a different contents page' }));
    pick([png()]);
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));
    expect(screen.getByText(/charged every time/)).toBeInTheDocument();
    expect(h.upload).not.toHaveBeenCalled();
  });

  it('never asks anyone else', async () => {
    await failOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Read contents page' }));
    expect(screen.queryByText(/charged every time/)).toBeNull();
    await waitFor(() => expect(h.upload).toHaveBeenCalledTimes(2));
  });
});

describe('where the contents page was read from, in plain words', () => {
  it.each([
    ['vision', "the report's contents page"],
    ['bookmarks', "the PDF's bookmarks"],
    ['user_upload', 'your upload'],
    ['docx_contents', "the Word file's contents page"],
    ['docx_headings', "the Word file's headings"],
    ['docx_ai', 'the Word file (read by AI)'],
  ] as const)('%s', (source, words) => {
    render(<ContentsPage detail={{ found: true, source, page_count: 10, entries: [] }} />);
    expect(screen.getByText(words)).toBeInTheDocument();
  });

  it('shows Arabic lines as printed, right-to-left aware', () => {
    render(
      <ContentsPage
        detail={{
          found: true,
          source: 'docx_contents',
          entries: [{ title: 'Governance', title_ar: 'الحوكمة', title_verbatim: 'الحوكمة', level: 1 }],
        }}
      />,
    );
    const line = screen.getByText('الحوكمة');
    expect(line.closest('[dir="auto"]')).not.toBeNull();
  });
});
