import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UnreadPagesNote } from './UnreadPagesNote';

describe('UnreadPagesNote', () => {
  it('renders nothing when nothing was recorded', () => {
    const { container } = render(<UnreadPagesNote pages={null} />);
    expect(container).toBeEmptyDOMElement();
    const empty = render(<UnreadPagesNote pages={[]} />);
    expect(empty.container).toBeEmptyDOMElement();
    const missing = render(<UnreadPagesNote />);
    expect(missing.container).toBeEmptyDOMElement();
  });

  it('names the pages', () => {
    render(<UnreadPagesNote pages={[4, 9]} />);
    expect(screen.getByRole('alert').textContent).toContain('Pages 4, 9 could not be read');
  });

  it('uses the singular for one page', () => {
    render(<UnreadPagesNote pages={[2]} />);
    expect(screen.getByRole('alert').textContent).toContain('Page 2 could not be read');
  });

  it('shortens a long list', () => {
    render(<UnreadPagesNote pages={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} />);
    expect(screen.getByRole('alert').textContent).toContain('1, 2, 3, 4, 5, 6, 7, 8 and 2 more');
  });
});
