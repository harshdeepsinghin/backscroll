import { useState } from "react";
import { useStore } from "../store.tsx";
import { clusterTexts, createHashEmbedder, labelClusters, type Cluster } from "@backscroll/semantic";
import { labelCreators, nameClusters, previewPayload } from "@backscroll/ai";
import { Bars, LineChart, StackedArea } from "../components/charts.tsx";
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

      {interests.links.monthlyCategories.length > 0 && interests.links.categories.length > 0 ? (
        <Card title="Link categories over time" hint="monthly opens" className="" >
          <StackedArea
            labels={interests.links.monthlyCategories.map((row) => row.month)}
            series={interests.links.categories.slice(0, 4).map((category) => ({
              label: category.category,
              values: interests.links.monthlyCategories.map((row) => row.counts[category.category] ?? 0),
            }))}
            height={220}
          />
          <div className="card__note">
            The top four categories by total link opens. A colour does not mean a judgement; it is the same category in
            every month.
          </div>
        </Card>
      ) : null}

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

      <CreatorTopics />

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
  const { snapshot, aiReady, settings, getProvider } = useStore();
  const [clusters, setClusters] = useState<Cluster[] | null>(null);
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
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
            Group your searches by meaning rather than exact words. This runs entirely in the browser using a
            deterministic hashing embedder, so it works offline and needs no download. With fewer than eight searches it
            falls back to creators and domains.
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
            Keywords are c-TF-IDF terms from the cluster itself, so the label is always traceable to real text. Click a
            name to rename it; the name stays in this tab. A multilingual transformer embedder is available in the SDK but
            is not downloaded by default.
          </div>
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn btn--sm" onClick={() => void run()} disabled={busy}>
              Re-cluster
            </button>
            {aiReady && settings.ai.consent ? (
              <button
                className="btn btn--sm"
                disabled={aiBusy}
                onClick={() => {
                  setAiBusy(true);
                  setAiError(null);
                  void nameClusters(
                    getProvider(),
                    topics.map((topic) => ({
                      id: topic.clusterId,
                      keywords: topic.keywords,
                      members: topic.members.slice(0, 8),
                    })),
                  )
                    .then((named) => {
                      setOverrides((previous) => {
                        const next = { ...previous };
                        for (const item of named) next[item.id] = item.label;
                        return next;
                      });
                    })
                    .catch((cause: unknown) => setAiError(cause instanceof Error ? cause.message : String(cause)))
                    .finally(() => setAiBusy(false));
                }}
              >
                {aiBusy ? "Naming…" : "Name with AI"}
              </button>
            ) : (
              <span className="muted" style={{ fontSize: 11, alignSelf: "center" }}>
                Connect a model in Settings to name clusters automatically.
              </span>
            )}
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
          {aiReady && settings.ai.consent ? (
            <details style={{ marginTop: 8 }}>
              <summary className="muted" style={{ fontSize: 11, cursor: "pointer" }}>
                What will be sent to name these
              </summary>
              <pre className="sql">
                {previewPayload(
                  topics.map((topic) => ({
                    keywords: topic.keywords,
                    members: topic.members.slice(0, 8),
                  })),
                )}
              </pre>
            </details>
          ) : null}
          {aiError ? <div className="callout" style={{ marginTop: 8 }}>{aiError}</div> : null}
        </>
      )}
    </Card>
  );
}

function semanticTexts(snapshot: NonNullable<ReturnType<typeof useStore>["snapshot"]>): string[] {
  // Cluster the questions you asked, not a mixture of handles, domains and words:
  // mixing those types makes every cluster a bag of unrelated things.
  const queries = snapshot.analysis.interests.searches.top.slice(0, 90).map((row) => row.query);
  if (queries.length >= 8) return queries;
  const texts = new Set<string>(queries);
  for (const creator of snapshot.analysis.attention.creators.slice(0, 30)) texts.add(creator.name.replace(/[._]/g, " "));
  for (const domain of snapshot.analysis.interests.links.topDomains.slice(0, 20)) {
    const label = domain.domain.replace(/^www\./, "").split(".").slice(0, -1).join(" ");
    if (label.length >= 3) texts.add(label);
  }
  return [...texts];
}


const CREATOR_LABELS_KEY = "backscroll.creatorLabels.v1";

function CreatorTopics() {
  const { snapshot, settings, aiReady, getProvider } = useStore();
  const storageKey = `${CREATOR_LABELS_KEY}.${snapshot?.analysis.meta.import_id ?? "none"}`;
  const [labels, setLabels] = useState<Array<{ name: string; topic: string; confidence?: number }>>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as Array<{ name: string; topic: string; confidence?: number }>) : [];
    } catch {
      return [];
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!snapshot) return null;

  const creators = snapshot.analysis.attention.creators.slice(0, 30).map((creator) => ({
    name: creator.name,
    signals: creator.counts as Record<string, number>,
  }));

  const byTopic = new Map<string, number>();
  for (const label of labels) {
    if (label.topic.toLowerCase() === "unknown") continue;
    byTopic.set(label.topic, (byTopic.get(label.topic) ?? 0) + 1);
  }
  const topicRows = [...byTopic.entries()]
    .map(([topic, count]) => ({ label: topic, value: count }))
    .sort((a, b) => b.value - a.value);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await labelCreators(getProvider(), creators);
      setLabels(result);
      try {
        localStorage.setItem(storageKey, JSON.stringify(result));
      } catch {
        // ignore storage
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Creator topics" hint="handles only · no posts or captions" className="">
      {labels.length === 0 ? (
        <>
          <p className="muted" style={{ fontSize: 12.5 }}>
            Instagram records the account you engaged with, never the post. A model can infer broad topics from the
            handles themselves — a useful bridge between “who” and “what”, without fetching anything. Ambiguous handles
            come back as Unknown.
          </p>
          {aiReady && settings.ai.consent ? (
            <button className="btn btn--primary" onClick={() => void run()} disabled={busy}>
              {busy ? "Labelling…" : `Label my top ${creators.length} creators`}
            </button>
          ) : (
            <p className="muted" style={{ fontSize: 12 }}>
              Connect a model in Settings to use this. Without one, creator topics stay Unknown.
            </p>
          )}
          {aiReady && settings.ai.consent ? (
            <details style={{ marginTop: 8 }}>
              <summary className="muted" style={{ fontSize: 11, cursor: "pointer" }}>
                What will be sent
              </summary>
              <pre className="sql">{previewPayload(creators)}</pre>
            </details>
          ) : null}
        </>
      ) : (
        <>
          <div className="grid grid--2">
            <Bars rows={topicRows.slice(0, 10)} color="teal" />
            <div className="table__wrap">
              <table className="table table--tight">
                <thead>
                  <tr>
                    <th>Creator</th>
                    <th>Topic</th>
                  </tr>
                </thead>
                <tbody>
                  {labels.slice(0, 14).map((label) => (
                    <tr key={label.name}>
                      <td>{label.name}</td>
                      <td className="muted">
                        {label.topic}
                        {label.confidence !== undefined ? (
                          <span className="faint"> · {Math.round(label.confidence * 100)}%</span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn btn--sm" onClick={() => void run()} disabled={busy}>
              {busy ? "Labelling…" : "Re-label"}
            </button>
            <button
              className="btn btn--sm btn--ghost"
              onClick={() => {
                setLabels([]);
                localStorage.removeItem(storageKey);
              }}
            >
              Clear labels
            </button>
            <span className="muted" style={{ fontSize: 11, alignSelf: "center" }}>
              Inferred from handles, not from post content. Treat as a hypothesis.
            </span>
          </div>
        </>
      )}
      {error ? <div className="callout" style={{ marginTop: 8 }}>{error}</div> : null}
    </Card>
  );
}
