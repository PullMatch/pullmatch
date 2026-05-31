export type FeedbackType = 'helpful' | 'not_helpful';

export interface FeedbackEntry {
  repo: string;
  prNumber: number;
  type: FeedbackType;
  timestamp: string;
}

export interface FeedbackStats {
  total_reactions: number;
  helpful: number;
  not_helpful: number;
  helpful_percentage: number;
}

export class FeedbackCollector {
  private entries: FeedbackEntry[] = [];
  private readonly maxEntries: number;

  constructor(maxEntries = 1000) {
    this.maxEntries = maxEntries;
  }

  record(repo: string, prNumber: number, type: FeedbackType): void {
    this.entries.push({
      repo,
      prNumber,
      type,
      timestamp: new Date().toISOString(),
    });

    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(this.entries.length - this.maxEntries);
    }
  }

  getStats(): FeedbackStats {
    const total = this.entries.length;
    const helpful = this.entries.filter((e) => e.type === 'helpful').length;
    const notHelpful = total - helpful;

    return {
      total_reactions: total,
      helpful,
      not_helpful: notHelpful,
      helpful_percentage: total > 0 ? Math.round((helpful / total) * 100) : 0,
    };
  }

  getRecent(limit = 20): FeedbackEntry[] {
    return [...this.entries].reverse().slice(0, limit);
  }
}
