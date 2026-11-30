import { useState } from "react";
import { useStore } from "../store.tsx";
import { clusterTexts, createHashEmbedder, labelClusters, type Cluster } from "@backscroll/semantic";
import { Bars, LineChart } from "../components/charts.tsx";
import { Card, Empty, PageHead, Stat } from "../components/ui.tsx";
import { date, fmt, pct, ratio } from "../format.ts";
import { t } from "../i18n.ts";

export function InterestsView() {
  const { snapshot, settings } = useStore();
  if (!snapshot) return null;
  const { analysis } = snapshot;
  const lang = settings.lang;
  const interests = analysis.interests;

  return (
    <>
      <PageHead eyebrow="Patterns" title={t(lang, "interests.title")} aside={t(lang, "interests.lede")} />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat label="Searches" value={fmt(interests.searches.total)} note={`${fmt(interests.searches.distinct)} distinct queries`} />
        </Card>
        <Card>
          <Stat label="Questions asked" value={pct(interests.searches.questionRate)} note="searches phrased as a question" />
        </Card>
        <Card>
          <Stat label="Link opens" value={fmt(interests.links.total)} note={`${fmt(interests.links.distinctDomains)} domains`} />
        </Card>
        <Card>
          <Stat
            label="Top category"
            value={interests.links.categories[0]?.category ?? "—"}
            note={`${pct(interests.links.categories[0]?.share ?? null)} of link opens`}
          />
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title={t(lang, "interests.searches")} hint="what you asked for">
          {interests.searches.top.length === 0 ? (
            <Empty>No search history in this export.</Empty>
          ) : (
            <div className="table__wrap">
              <table className="table table--tight">
                <thead>
                  <tr>
                    <th>Query</th>
                    <th className="num">Times</th>
                    <th>Last used</th>
                  </tr>
                </thead>
                <tbody>
                  {interests.searches.top.slice(0, 16).map((row) => (
                    <tr key={row.query}>
                      <td>{row.query}</td>
                      <td className="num">{fmt(row.count)}</td>
                      <td className="nowrap">{date(row.last)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="stack">
          <Card title="Search vocabulary" hint="recurring terms">
            {interests.searches.topTerms.length === 0 ? (
              <Empty>Nothing to tokenise.</Empty>
            ) : (
              <div className="chip-row">
                {interests.searches.topTerms.slice(0, 24).map((term) => (
                  <span className="chip" key={term.term}>
                    {term.term} <span className="faint">{term.count}</span>
                  </span>
                ))}
              </div>
            )}
          </Card>
          <Card title="Search volume" hint="monthly">
            <LineChart
              values={interests.searches.monthly.map((m) => m.count)}
              labels={interests.searches.monthly.map((m) => m.month)}
              height={130}
            />
          </Card>
        </div>
      </div>

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title={t(lang, "interests.links")} hint="local taxonomy, no fetching">
          <Bars rows={interests.links.categories.slice(0, 10).map((c) => ({ label: c.category, value: c.count }))} color="teal" />
          <div className="card__note">
            Categories come from a bundled domain list. A domain is never fetched, and the page you opened is never read.
          </div>
        </Card>

        <Card title="Most-opened domains" hint="from in-app browser history">
          {interests.links.topDomains.length === 0 ? (
            <Empty>No link history in this export.</Empty>
          ) : (
            <div className="table__wrap">
              <table className="table table--tight">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Category</th>
                    <th className="num">Opens</th>
                  </tr>
                </thead>
                <tbody>
                  {interests.links.topDomains.slice(0, 12).map((row) => (
                    <tr key={row.domain}>
                      <td>{row.domain}</td>
                      <td className="muted">{row.category}</td>
                      <td className="num">{fmt(row.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card title={t(lang, "interests.ladder")} hint="search → watch → like → save → comment → react">
        {interests.creatorLadder.length === 0 ? (
          <Empty>No creator-level signals.</Empty>
        ) : (
          <div className="table__wrap">
            <table className="table table--tight">
              <thead>
                <tr>
                  <th>Creator</th>
                  <th className="num">Searched</th>
                  <th className="num">Viewed</th>
                  <th className="num">Watched</th>
                  <th className="num">Liked</th>
                  <th className="num">Saved</th>
                  <th className="num">Commented</th>
                  <th className="num">Reacted</th>
                </tr>
              </thead>
              <tbody>
                {interests.creatorLadder.map((row) => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td className="num">{fmt(row.search)}</td>
                    <td className="num">{fmt(row.view)}</td>
                    <td className="num">{fmt(row.watch)}</td>
                    <td className="num">{fmt(row.like)}</td>
                    <td className="num">{fmt(row.save)}</td>
                    <td className="num">{fmt(row.comment)}</td>
                    <td className="num">{fmt(row.story)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="card__note">
          The ladder shows how far an account travels from a passive signal (view) to a deliberate one (save, comment). It
          is a count of records, not a measure of interest.
        </div>
      </Card>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Your own words" hint="captions, comments and notes">
          {interests.ownText.tokens.length === 0 ? (
            <Empty>No text you wrote is in this export.</Empty>
          ) : (
            <>
              <div className="chip-row">
                {interests.ownText.tokens.slice(0, 24).map((term) => (
                  <span className="chip" key={term.term}>
                    {term.term} <span className="faint">{term.count}</span>
                  </span>
                ))}
              </div>
              <div className="card__note">{fmt(interests.ownText.items)} pieces of text analysed.</div>
            </>
          )}
        </Card>

        <Card title="Inferred topic signals" hint="traceable, not model output">
          <Bars
            rows={interests.inferredTopics.slice(0, 10).map((topic) => ({
              label: topic.topic,
              value: topic.count,
            }))}
            color="gold"
          />
          <div className="card__note">
            These are counts of terms and categories, not embeddings. Semantic clustering can be enabled on top, but the
            default stays inspectable.
          </div>
        </Card>
      </div>

      <SemanticTopics />

      <div className="callout" style={{ marginTop: 18 }}>
        Search and link history are limited to Meta's retention window. Their absence from the early years of your export
        is a gap in the data, not evidence that you were not curious.
      </div>
      <div className="footer-note">
        <span>Links categorised locally</span>
        <span>{ratio(interests.links.total / Math.max(1, interests.links.distinctDomains))} opens per domain on average</span>
      </div>
    </>
  );
}


function SemanticTopics() {
  const { snapshot } = useStore();
  const [clusters, setClusters] = useState<Cluster[] | null>(null);
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;

  const topics = clusters ? labelClusters(clusters, overrides) : [];

  const run = async () => {
    setBusy(true);
    const texts = semanticTexts(snapshot);
    const result = await clusterTexts(texts, createHashEmbedder(), { minK: 2, maxK: 6 });
    setClusters(result.clusters);
    setBusy(false);
  };

  return (
    <Card
      title="Semantic topics"
      hint="local clustering · no model download"
      className=""
    >
      {clusters === null ? (
        <>
          <p className="muted" style={{ fontSize: 12.5 }}>
            Group your searches, creators and domains by meaning rather than by exact words. This runs entirely in the
            browser using a deterministic hashing embedder, so it works offline and needs no download.
          </p>
          <button className="btn btn--primary" onClick={() => void run()} disabled={busy}>
            {busy ? "Clustering…" : "Cluster these signals"}
          </button>
        </>
      ) : (
        <>
          <div className="grid grid--2">
            {topics.map((topic) => (
              <div key={topic.clusterId} style={{ borderTop: "1px solid var(--rule)", paddingTop: 12 }}>
                <input
                  className="field"
                  style={{ border: 0, background: "transparent", padding: 0, fontFamily: "var(--display)", fontSize: 17 }}
                  value={overrides[topic.clusterId] ?? topic.label}
                  onChange={(event) => setOverrides({ ...overrides, [topic.clusterId]: event.target.value })}
                  aria-label={`Name for topic ${topic.clusterId + 1}`}
                />
                <div className="faint mono" style={{ fontSize: 10, marginBottom: 6 }}>
                  {topic.size} members · coherence {topic.coherence.toFixed(2)}
                </div>
                <div className="chip-row">
                  {topic.members.slice(0, 8).map((member) => (
                    <span className="chip" key={member}>
                      {member.length > 32 ? `${member.slice(0, 31)}…` : member}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="card__note">
            Keywords are c-TF-IDF terms from the cluster itself, so the label is always traceable to real text. Rename a
            cluster and the name stays in this tab. A multilingual transformer embedder is available in the SDK but is not
            downloaded by default.
          </div>
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn btn--sm" onClick={() => void run()} disabled={busy}>
              Re-cluster
            </button>
            <button
              className="btn btn--sm btn--ghost"
              onClick={() => {
                setClusters(null);
                setOverrides({});
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}
    </Card>
  );
}

function semanticTexts(snapshot: NonNullable<ReturnType<typeof useStore>["snapshot"]>): string[] {
  const texts = new Set<string>();
  for (const row of snapshot.analysis.interests.searches.top.slice(0, 80)) texts.add(row.query);
  for (const creator of snapshot.analysis.attention.creators.slice(0, 40)) texts.add(creator.name.replace(/[._]/g, " "));
  for (const domain of snapshot.analysis.interests.links.topDomains.slice(0, 30)) {
    const label = domain.domain.replace(/^www\./, "").split(".").slice(0, -1).join(" ");
    if (label.length >= 3) texts.add(label);
  }
  for (const term of snapshot.analysis.creation.topCaptionTerms.slice(0, 20)) texts.add(term.term);
  return [...texts];
}
