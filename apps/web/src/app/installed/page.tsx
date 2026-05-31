import type { Metadata } from "next";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Installed",
  description:
    "PullMatch is installed. Follow the next steps to trigger reviewer suggestions on your pull requests.",
  alternates: {
    canonical: "/installed",
  },
};

export default function InstalledPage() {
  return (
    <main className={styles.container}>
      <section className={styles.hero}>
        <p className={styles.badge}>Installation Complete</p>
        <h1>PullMatch is connected to your GitHub account</h1>
        <p className={styles.heroSub}>
          You are ready to get reviewer recommendations automatically on pull
          requests.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Next steps</h2>
        <ol className={styles.steps}>
          <li className={styles.step}>
            <h3>1. Open a pull request</h3>
            <p>
              Push your branch and open a PR in a repository where PullMatch is
              installed.
            </p>
          </li>
          <li className={styles.step}>
            <h3>2. Wait for the PullMatch comment</h3>
            <p>
              PullMatch analyzes the changed files and posts ranked reviewer
              suggestions directly on the PR.
            </p>
          </li>
          <li className={styles.step}>
            <h3>3. Optional: add <code>.pullmatch.yml</code></h3>
            <p>
              Add a config file if you want Slack notifications or custom team
              mappings.
            </p>
          </li>
        </ol>
      </section>

      <section className={styles.ctaBanner}>
        <h2>Need the setup guide?</h2>
        <p>
          Review the docs for configuration examples and troubleshooting.
        </p>
        <div className={styles.actions}>
          <a href="/docs/getting-started" className={styles.ctaPrimary}>
            Read Getting Started
          </a>
          <a href="/" className={styles.ctaSecondary}>
            Back to homepage
          </a>
        </div>
      </section>
    </main>
  );
}
