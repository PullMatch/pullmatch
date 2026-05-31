import { parse as parseYaml } from 'yaml';
import { minimatch } from 'minimatch';

const GITHUB_API = 'https://api.github.com';

export interface ReviewerWeights {
  codeowners: number;
  recency: number;
  frequency: number;
}

export interface ReviewerConfig {
  count: number;
  exclude: string[];
  includeCodeowners: boolean;
  autoAssign: boolean;
  autoAssignCount: number;
  weights: ReviewerWeights;
  loadBalancing: boolean;
  maxOpenReviews: number;
}

export interface SlackConfig {
  webhookUrl: string;
  channel?: string;
}

export interface NotificationsConfig {
  slack?: SlackConfig;
}

export interface RepoConfig {
  reviewers: ReviewerConfig;
  ignore: string[];
  contextBriefs: boolean;
  notifications: NotificationsConfig;
}

export const DEFAULT_CONFIG: RepoConfig = {
  reviewers: {
    count: 3,
    exclude: [],
    includeCodeowners: true,
    autoAssign: false,
    autoAssignCount: 2,
    weights: {
      codeowners: 0.4,
      recency: 0.3,
      frequency: 0.3,
    },
    loadBalancing: false,
    maxOpenReviews: 5,
  },
  ignore: [],
  contextBriefs: true,
  notifications: {},
};

/**
 * Parse a raw YAML string into a validated RepoConfig, falling back to defaults
 * for any missing or invalid fields.
 */
export function parseRepoConfig(raw: string): RepoConfig {
  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (err) {
    console.warn('[config] Failed to parse .pullmatch.yml YAML:', err instanceof Error ? err.message : String(err));
    return { ...DEFAULT_CONFIG };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ...DEFAULT_CONFIG };
  }

  const doc = parsed as Record<string, unknown>;
  const rev = doc.reviewers as Record<string, unknown> | undefined;

  const reviewers: ReviewerConfig = {
    count: validPositiveInt(rev?.count, DEFAULT_CONFIG.reviewers.count),
    exclude: validStringArray(rev?.exclude, DEFAULT_CONFIG.reviewers.exclude),
    includeCodeowners: validBool(rev?.includeCodeowners, DEFAULT_CONFIG.reviewers.includeCodeowners),
    autoAssign: validBool(rev?.autoAssign, DEFAULT_CONFIG.reviewers.autoAssign),
    autoAssignCount: validPositiveInt(rev?.autoAssignCount, DEFAULT_CONFIG.reviewers.autoAssignCount),
    weights: validWeights(rev?.weights as Record<string, unknown> | undefined),
    loadBalancing: validBool(rev?.loadBalancing, DEFAULT_CONFIG.reviewers.loadBalancing),
    maxOpenReviews: validPositiveInt(rev?.maxOpenReviews, DEFAULT_CONFIG.reviewers.maxOpenReviews),
  };

  const ignore = validStringArray(doc.ignore, DEFAULT_CONFIG.ignore);
  const contextBriefs = validBool(doc.contextBriefs, DEFAULT_CONFIG.contextBriefs);
  const notifications = validNotifications(doc.notifications as Record<string, unknown> | undefined);

  return { reviewers, ignore, contextBriefs, notifications };
}

/**
 * Load .pullmatch.yml from a repo via the GitHub Contents API.
 * Returns default config if the file doesn't exist or can't be parsed.
 */
export async function loadRepoConfig(
  owner: string,
  repo: string,
  token?: string,
): Promise<RepoConfig> {
  const result = await loadRepoConfigWithValidation(owner, repo, token);
  return result.config;
}

/**
 * Load .pullmatch.yml and validate it, returning both the config and any warnings.
 */
export async function loadRepoConfigWithValidation(
  owner: string,
  repo: string,
  token?: string,
): Promise<ConfigValidationResult> {
  const url = `${GITHUB_API}/repos/${owner}/${repo}/contents/.pullmatch.yml`;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3.raw',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const res = await fetch(url, { headers });
    if (!res.ok) {
      if (res.status === 404) {
        console.debug('[config] No .pullmatch.yml found — using defaults');
      } else {
        console.warn(`[config] GitHub API error ${res.status} loading .pullmatch.yml`);
      }
      return { config: { ...DEFAULT_CONFIG }, warnings: [] };
    }
    const raw = await res.text();
    return validateConfig(raw);
  } catch (err) {
    console.warn('[config] Failed to load .pullmatch.yml:', err instanceof Error ? err.message : String(err));
    return { config: { ...DEFAULT_CONFIG }, warnings: [] };
  }
}

/**
 * Filter a list of filenames by the ignore patterns from config.
 * Returns only the files that do NOT match any ignore pattern.
 */
export function filterIgnoredFiles(files: string[], ignorePatterns: string[]): string[] {
  if (ignorePatterns.length === 0) return files;
  return files.filter((f) => !ignorePatterns.some((pattern) => minimatch(f, pattern)));
}

// --- Config validation ---

export interface ConfigValidationResult {
  config: RepoConfig;
  warnings: string[];
}

const KNOWN_TOP_LEVEL_KEYS = new Set(['reviewers', 'ignore', 'contextBriefs', 'notifications']);
const KNOWN_REVIEWER_KEYS = new Set([
  'count', 'exclude', 'includeCodeowners', 'autoAssign', 'autoAssignCount',
  'weights', 'loadBalancing', 'maxOpenReviews',
]);
const KNOWN_WEIGHT_KEYS = new Set(['codeowners', 'recency', 'frequency']);
const KNOWN_NOTIFICATION_KEYS = new Set(['slack']);
const KNOWN_SLACK_KEYS = new Set(['webhookUrl', 'channel']);

const SLACK_WEBHOOK_PATTERN = /^https:\/\/hooks\.slack\.com\/services\//;

/**
 * Validate a raw YAML string and return the parsed config alongside any warnings.
 * Warnings describe issues that users should fix in their .pullmatch.yml.
 */
export function validateConfig(raw: string): ConfigValidationResult {
  const warnings: string[] = [];

  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (err) {
    return {
      config: { ...DEFAULT_CONFIG },
      warnings: [`Invalid YAML syntax: ${err instanceof Error ? err.message : String(err)}. Using default config.`],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    if (raw.trim().length > 0) {
      warnings.push('Config file does not contain a YAML mapping. Expected an object with keys like `reviewers`, `ignore`, etc.');
    }
    return { config: { ...DEFAULT_CONFIG }, warnings };
  }

  const doc = parsed as Record<string, unknown>;

  // Check unknown top-level keys
  for (const key of Object.keys(doc)) {
    if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
      warnings.push(`Unknown top-level key \`${key}\`. Valid keys: ${Array.from(KNOWN_TOP_LEVEL_KEYS).join(', ')}.`);
    }
  }

  const rev = doc.reviewers as Record<string, unknown> | undefined;

  // Validate reviewers section
  if (rev !== undefined) {
    if (typeof rev !== 'object' || rev === null || Array.isArray(rev)) {
      warnings.push('`reviewers` should be an object. Using default reviewer settings.');
    } else {
      for (const key of Object.keys(rev)) {
        if (!KNOWN_REVIEWER_KEYS.has(key)) {
          warnings.push(`Unknown key \`reviewers.${key}\`. Valid keys: ${Array.from(KNOWN_REVIEWER_KEYS).join(', ')}.`);
        }
      }
      validateReviewerFields(rev, warnings);
    }
  }

  // Validate ignore
  if (doc.ignore !== undefined && !Array.isArray(doc.ignore)) {
    warnings.push('`ignore` should be a list of glob patterns (e.g., `["*.md", "docs/**"]`).');
  }

  // Validate contextBriefs
  if (doc.contextBriefs !== undefined && typeof doc.contextBriefs !== 'boolean') {
    warnings.push('`contextBriefs` should be `true` or `false`.');
  }

  // Validate notifications
  if (doc.notifications !== undefined) {
    validateNotificationsFields(doc.notifications, warnings);
  }

  // Parse the config using existing logic (which applies defaults for invalid values)
  const config = parseRepoConfig(raw);
  return { config, warnings };
}

function validateReviewerFields(rev: Record<string, unknown>, warnings: string[]): void {
  if (rev.count !== undefined) {
    if (typeof rev.count !== 'number') {
      warnings.push('`reviewers.count` should be a positive integer (e.g., `3`).');
    } else if (!Number.isInteger(rev.count) || rev.count <= 0) {
      warnings.push(`\`reviewers.count\` must be a positive integer, got \`${rev.count}\`. Using default (${DEFAULT_CONFIG.reviewers.count}).`);
    }
  }

  if (rev.exclude !== undefined && !Array.isArray(rev.exclude)) {
    warnings.push('`reviewers.exclude` should be a list of GitHub usernames.');
  }

  for (const boolField of ['includeCodeowners', 'autoAssign', 'loadBalancing'] as const) {
    if (rev[boolField] !== undefined && typeof rev[boolField] !== 'boolean') {
      warnings.push(`\`reviewers.${boolField}\` should be \`true\` or \`false\`.`);
    }
  }

  if (rev.autoAssignCount !== undefined) {
    if (typeof rev.autoAssignCount !== 'number') {
      warnings.push('`reviewers.autoAssignCount` should be a positive integer.');
    } else if (!Number.isInteger(rev.autoAssignCount) || rev.autoAssignCount <= 0) {
      warnings.push(`\`reviewers.autoAssignCount\` must be a positive integer, got \`${rev.autoAssignCount}\`.`);
    }
  }

  if (rev.maxOpenReviews !== undefined) {
    if (typeof rev.maxOpenReviews !== 'number') {
      warnings.push('`reviewers.maxOpenReviews` should be a positive integer.');
    } else if (!Number.isInteger(rev.maxOpenReviews) || rev.maxOpenReviews <= 0) {
      warnings.push(`\`reviewers.maxOpenReviews\` must be a positive integer, got \`${rev.maxOpenReviews}\`.`);
    }
  }

  if (rev.weights !== undefined) {
    if (typeof rev.weights !== 'object' || rev.weights === null || Array.isArray(rev.weights)) {
      warnings.push('`reviewers.weights` should be an object with `codeowners`, `recency`, and `frequency` keys.');
    } else {
      const w = rev.weights as Record<string, unknown>;
      for (const key of Object.keys(w)) {
        if (!KNOWN_WEIGHT_KEYS.has(key)) {
          warnings.push(`Unknown key \`reviewers.weights.${key}\`. Valid keys: codeowners, recency, frequency.`);
        }
      }
      for (const wKey of ['codeowners', 'recency', 'frequency'] as const) {
        if (w[wKey] !== undefined) {
          if (typeof w[wKey] !== 'number') {
            warnings.push(`\`reviewers.weights.${wKey}\` should be a number between 0 and 1.`);
          } else if ((w[wKey] as number) < 0 || (w[wKey] as number) > 1) {
            warnings.push(`\`reviewers.weights.${wKey}\` must be between 0 and 1, got \`${w[wKey]}\`.`);
          }
        }
      }
      // Check if weights sum to ~1.0
      const codeowners = typeof w.codeowners === 'number' ? w.codeowners : DEFAULT_CONFIG.reviewers.weights.codeowners;
      const recency = typeof w.recency === 'number' ? w.recency : DEFAULT_CONFIG.reviewers.weights.recency;
      const frequency = typeof w.frequency === 'number' ? w.frequency : DEFAULT_CONFIG.reviewers.weights.frequency;
      const sum = codeowners + recency + frequency;
      if (Math.abs(sum - 1.0) > 0.01) {
        warnings.push(`Reviewer weights sum to \`${sum.toFixed(2)}\` instead of \`1.0\`. This may produce unexpected scoring.`);
      }
    }
  }
}

function validateNotificationsFields(val: unknown, warnings: string[]): void {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) {
    warnings.push('`notifications` should be an object.');
    return;
  }

  const notif = val as Record<string, unknown>;
  for (const key of Object.keys(notif)) {
    if (!KNOWN_NOTIFICATION_KEYS.has(key)) {
      warnings.push(`Unknown key \`notifications.${key}\`. Valid keys: slack.`);
    }
  }

  if (notif.slack !== undefined) {
    if (typeof notif.slack !== 'object' || notif.slack === null || Array.isArray(notif.slack)) {
      warnings.push('`notifications.slack` should be an object with `webhookUrl` and optional `channel`.');
      return;
    }

    const slack = notif.slack as Record<string, unknown>;
    for (const key of Object.keys(slack)) {
      if (!KNOWN_SLACK_KEYS.has(key)) {
        warnings.push(`Unknown key \`notifications.slack.${key}\`. Valid keys: webhookUrl, channel.`);
      }
    }

    if (slack.webhookUrl === undefined) {
      warnings.push('`notifications.slack.webhookUrl` is required when Slack notifications are configured.');
    } else if (typeof slack.webhookUrl !== 'string') {
      warnings.push('`notifications.slack.webhookUrl` should be a string.');
    } else if (!SLACK_WEBHOOK_PATTERN.test(slack.webhookUrl)) {
      warnings.push('`notifications.slack.webhookUrl` does not look like a valid Slack webhook URL. Expected format: `https://hooks.slack.com/services/...`.');
    }

    if (slack.channel !== undefined && typeof slack.channel !== 'string') {
      warnings.push('`notifications.slack.channel` should be a string (e.g., `"#code-reviews"`).');
    }
  }
}

// --- Validation helpers ---

function validPositiveInt(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isInteger(val) && val > 0) return val;
  return fallback;
}

function validStringArray(val: unknown, fallback: string[]): string[] {
  if (!Array.isArray(val)) return fallback;
  return val.filter((v) => typeof v === 'string');
}

function validBool(val: unknown, fallback: boolean): boolean {
  if (typeof val === 'boolean') return val;
  return fallback;
}

function validWeights(val: Record<string, unknown> | undefined): ReviewerWeights {
  const defaults = DEFAULT_CONFIG.reviewers.weights;
  if (!val || typeof val !== 'object') return { ...defaults };

  return {
    codeowners: validWeight(val.codeowners, defaults.codeowners),
    recency: validWeight(val.recency, defaults.recency),
    frequency: validWeight(val.frequency, defaults.frequency),
  };
}

function validWeight(val: unknown, fallback: number): number {
  if (typeof val === 'number' && val >= 0 && val <= 1) return val;
  return fallback;
}

function validNotifications(val: Record<string, unknown> | undefined): NotificationsConfig {
  if (!val || typeof val !== 'object') {
    return {};
  }

  const slackRaw = val.slack as Record<string, unknown> | undefined;
  if (!slackRaw || typeof slackRaw !== 'object') {
    return {};
  }

  const webhookUrl = validNonEmptyString(slackRaw.webhookUrl);
  if (!webhookUrl) {
    return {};
  }

  const channel = validNonEmptyString(slackRaw.channel);
  return {
    slack: channel ? { webhookUrl, channel } : { webhookUrl },
  };
}

function validNonEmptyString(val: unknown): string | undefined {
  if (typeof val !== 'string') {
    return undefined;
  }
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
