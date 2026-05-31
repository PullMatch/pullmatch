import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig, DEFAULT_CONFIG } from '../config.ts';

describe('validateConfig', () => {
  it('returns no warnings for a valid config', () => {
    const yaml = `
reviewers:
  count: 3
  exclude:
    - bot
  includeCodeowners: true
  autoAssign: false
  autoAssignCount: 2
  weights:
    codeowners: 0.4
    recency: 0.3
    frequency: 0.3
  loadBalancing: false
  maxOpenReviews: 5
ignore:
  - "*.md"
contextBriefs: true
notifications:
  slack:
    webhookUrl: "https://hooks.slack.com/services/T000/B000/XXXX"
    channel: "#reviews"
`;
    const { config, warnings } = validateConfig(yaml);
    assert.equal(warnings.length, 0);
    assert.equal(config.reviewers.count, 3);
  });

  it('returns no warnings for empty/missing file', () => {
    const { config, warnings } = validateConfig('');
    assert.deepStrictEqual(config, DEFAULT_CONFIG);
    assert.equal(warnings.length, 0);
  });

  it('warns on invalid YAML syntax', () => {
    const { warnings } = validateConfig('key: [unclosed');
    assert.equal(warnings.length, 1);
    assert.ok(warnings[0].includes('Invalid YAML syntax'));
  });

  it('warns on non-object YAML', () => {
    const { warnings } = validateConfig('42');
    assert.equal(warnings.length, 1);
    assert.ok(warnings[0].includes('does not contain a YAML mapping'));
  });

  it('warns on unknown top-level keys', () => {
    const { warnings } = validateConfig('unknownKey: true\nalsoUnknown: 5');
    assert.equal(warnings.length, 2);
    assert.ok(warnings[0].includes('Unknown top-level key `unknownKey`'));
    assert.ok(warnings[1].includes('Unknown top-level key `alsoUnknown`'));
  });

  it('warns on unknown reviewer keys', () => {
    const { warnings } = validateConfig('reviewers:\n  badKey: true');
    assert.ok(warnings.some((w) => w.includes('Unknown key `reviewers.badKey`')));
  });

  it('warns on invalid reviewers.count type', () => {
    const { warnings } = validateConfig('reviewers:\n  count: "five"');
    assert.ok(warnings.some((w) => w.includes('`reviewers.count` should be a positive integer')));
  });

  it('warns on negative reviewers.count', () => {
    const { warnings } = validateConfig('reviewers:\n  count: -1');
    assert.ok(warnings.some((w) => w.includes('must be a positive integer, got `-1`')));
  });

  it('warns on non-integer reviewers.count', () => {
    const { warnings } = validateConfig('reviewers:\n  count: 1.5');
    assert.ok(warnings.some((w) => w.includes('must be a positive integer, got `1.5`')));
  });

  it('warns on invalid boolean fields', () => {
    const { warnings } = validateConfig('reviewers:\n  autoAssign: "yes"');
    assert.ok(warnings.some((w) => w.includes('`reviewers.autoAssign` should be `true` or `false`')));
  });

  it('warns on non-array ignore', () => {
    const { warnings } = validateConfig('ignore: "*.md"');
    assert.ok(warnings.some((w) => w.includes('`ignore` should be a list')));
  });

  it('warns on invalid contextBriefs type', () => {
    const { warnings } = validateConfig('contextBriefs: "yes"');
    assert.ok(warnings.some((w) => w.includes('`contextBriefs` should be `true` or `false`')));
  });

  it('warns on unknown weight keys', () => {
    const { warnings } = validateConfig('reviewers:\n  weights:\n    codeowners: 0.4\n    badWeight: 0.3\n    recency: 0.3\n    frequency: 0.3');
    assert.ok(warnings.some((w) => w.includes('Unknown key `reviewers.weights.badWeight`')));
  });

  it('warns on out-of-range weight values', () => {
    const { warnings } = validateConfig('reviewers:\n  weights:\n    codeowners: -0.1\n    recency: 1.5\n    frequency: 0.3');
    assert.ok(warnings.some((w) => w.includes('`reviewers.weights.codeowners` must be between 0 and 1')));
    assert.ok(warnings.some((w) => w.includes('`reviewers.weights.recency` must be between 0 and 1')));
  });

  it('warns when weights do not sum to 1.0', () => {
    const { warnings } = validateConfig('reviewers:\n  weights:\n    codeowners: 0.5\n    recency: 0.5\n    frequency: 0.5');
    assert.ok(warnings.some((w) => w.includes('weights sum to') && w.includes('instead of `1.0`')));
  });

  it('no weight sum warning when weights sum to 1.0', () => {
    const { warnings } = validateConfig('reviewers:\n  weights:\n    codeowners: 0.4\n    recency: 0.3\n    frequency: 0.3');
    assert.ok(!warnings.some((w) => w.includes('weights sum to')));
  });

  it('warns on invalid Slack webhook URL', () => {
    const yaml = `
notifications:
  slack:
    webhookUrl: "https://example.com/webhook"
`;
    const { warnings } = validateConfig(yaml);
    assert.ok(warnings.some((w) => w.includes('does not look like a valid Slack webhook URL')));
  });

  it('warns on missing Slack webhookUrl', () => {
    const yaml = `
notifications:
  slack:
    channel: "#reviews"
`;
    const { warnings } = validateConfig(yaml);
    assert.ok(warnings.some((w) => w.includes('`notifications.slack.webhookUrl` is required')));
  });

  it('warns on unknown notification keys', () => {
    const { warnings } = validateConfig('notifications:\n  email: true');
    assert.ok(warnings.some((w) => w.includes('Unknown key `notifications.email`')));
  });

  it('warns on unknown slack keys', () => {
    const yaml = `
notifications:
  slack:
    webhookUrl: "https://hooks.slack.com/services/T/B/X"
    unknownField: true
`;
    const { warnings } = validateConfig(yaml);
    assert.ok(warnings.some((w) => w.includes('Unknown key `notifications.slack.unknownField`')));
  });

  it('still returns valid config alongside warnings', () => {
    const yaml = `
reviewers:
  count: 5
  badKey: true
unknownTop: value
`;
    const { config, warnings } = validateConfig(yaml);
    assert.equal(config.reviewers.count, 5);
    assert.ok(warnings.length >= 2);
  });

  it('warns on non-object reviewers value', () => {
    const { warnings } = validateConfig('reviewers: "bad"');
    assert.ok(warnings.some((w) => w.includes('`reviewers` should be an object')));
  });

  it('warns on non-object notifications value', () => {
    const { warnings } = validateConfig('notifications: "bad"');
    assert.ok(warnings.some((w) => w.includes('`notifications` should be an object')));
  });

  it('warns on invalid maxOpenReviews', () => {
    const { warnings } = validateConfig('reviewers:\n  maxOpenReviews: "bad"');
    assert.ok(warnings.some((w) => w.includes('`reviewers.maxOpenReviews` should be a positive integer')));
  });

  it('warns on invalid autoAssignCount', () => {
    const { warnings } = validateConfig('reviewers:\n  autoAssignCount: 0');
    assert.ok(warnings.some((w) => w.includes('`reviewers.autoAssignCount` must be a positive integer')));
  });
});
