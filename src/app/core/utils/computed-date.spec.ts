import { describeComputedDate } from './computed-date';

describe('describeComputedDate', () => {
  const now = new Date('2026-12-23T12:00:00Z');

  it('is current within six months', () => {
    expect(describeComputedDate('2026-07-01T12:00:00Z', now)?.stale).toBeFalse();
  });

  it('is stale after six months', () => {
    expect(describeComputedDate('2026-06-01T12:00:00Z', now)?.stale).toBeTrue();
  });

  it('says nothing without a readable date', () => {
    expect(describeComputedDate(undefined, now)).toBeNull();
    expect(describeComputedDate('x', now)).toBeNull();
  });
});
