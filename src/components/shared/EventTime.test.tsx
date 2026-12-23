import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventTime } from './EventTime';

const NOW = new Date('2026-12-23T12:00:00Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('EventTime', () => {
  it('keeps counting while the page is open', () => {
    render(<EventTime value="2026-12-23T11:58:00Z" />);
    expect(screen.getByText('2 minutes ago')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText('3 minutes ago')).toBeInTheDocument();
  });

  it('gives the exact time and zone on hover', () => {
    render(<EventTime value="2026-12-23T11:58:00Z" />);
    expect(screen.getByText('2 minutes ago').title).toMatch(/^\d{1,2} Dec 2026, \d{2}:\d{2} \(GMT.*\)$/);
  });

  it('reads well inside a sentence', () => {
    const { container } = render(<p>Sent <EventTime value="2026-12-20T11:58:00Z" inSentence /></p>);
    expect(container).toHaveTextContent('Sent on 20 Dec 2026');
  });

  it('shows a dash when there is no time', () => {
    render(<EventTime value={null} />);
    expect(screen.getByText('—')).not.toHaveAttribute('title');
  });
});
