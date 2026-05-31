import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FeedbackCollector } from '../feedback.ts';

describe('FeedbackCollector', () => {
  it('records feedback and returns stats', () => {
    const collector = new FeedbackCollector();

    collector.record('acme/repo', 1, 'helpful');
    collector.record('acme/repo', 2, 'helpful');
    collector.record('acme/repo', 3, 'not_helpful');

    const stats = collector.getStats();
    assert.equal(stats.total_reactions, 3);
    assert.equal(stats.helpful, 2);
    assert.equal(stats.not_helpful, 1);
    assert.equal(stats.helpful_percentage, 67);
  });

  it('returns zero stats when empty', () => {
    const collector = new FeedbackCollector();
    const stats = collector.getStats();

    assert.equal(stats.total_reactions, 0);
    assert.equal(stats.helpful, 0);
    assert.equal(stats.not_helpful, 0);
    assert.equal(stats.helpful_percentage, 0);
  });

  it('respects maxEntries limit', () => {
    const collector = new FeedbackCollector(3);

    collector.record('acme/repo', 1, 'helpful');
    collector.record('acme/repo', 2, 'helpful');
    collector.record('acme/repo', 3, 'not_helpful');
    collector.record('acme/repo', 4, 'not_helpful');

    const stats = collector.getStats();
    assert.equal(stats.total_reactions, 3);
    // First entry (helpful) was evicted
    assert.equal(stats.helpful, 1);
    assert.equal(stats.not_helpful, 2);
  });

  it('getRecent returns entries in reverse order', () => {
    const collector = new FeedbackCollector();

    collector.record('acme/repo', 1, 'helpful');
    collector.record('acme/repo', 2, 'not_helpful');

    const recent = collector.getRecent();
    assert.equal(recent.length, 2);
    assert.equal(recent[0].prNumber, 2);
    assert.equal(recent[1].prNumber, 1);
  });

  it('getRecent respects limit parameter', () => {
    const collector = new FeedbackCollector();

    collector.record('acme/repo', 1, 'helpful');
    collector.record('acme/repo', 2, 'helpful');
    collector.record('acme/repo', 3, 'helpful');

    const recent = collector.getRecent(2);
    assert.equal(recent.length, 2);
    assert.equal(recent[0].prNumber, 3);
  });
});
