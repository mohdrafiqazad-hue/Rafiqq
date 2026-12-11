import { describe, it, expect } from 'vitest';
import { nextEmptyDate } from './BulkEntry.jsx';

describe('bulk: agli khaali date', () => {
  it('bhari hui dates chhod kar', () => {
    const filled = new Set(['2026-11-02', '2026-11-03', '2026-11-05']);
    expect(nextEmptyDate(filled, '2026-11-01')).toBe('2026-11-04');
    expect(nextEmptyDate(filled, '2026-11-04')).toBe('2026-11-06');
    expect(nextEmptyDate(new Set(), '2026-11-30')).toBe('2026-12-01');
  });
});
