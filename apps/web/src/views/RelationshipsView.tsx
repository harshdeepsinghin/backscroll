import { useState } from "react";
import { useStore } from "../store.tsx";
import { Bars, DivergingBars, LineChart, SplitBar } from "../components/charts.tsx";
import { Card, Drawer, Empty, PageHead, Stat } from "../components/ui.tsx";
import { date, fmt, minutes, monthYear, pct, ratio } from "../format.ts";
import { t } from "../i18n.ts";
import type { ThreadStats } from "@backscroll/engine";

export function RelationshipsView() {
  const { snapshot, settings } = useStore();
  const [thread, setThread] = useState<ThreadStats | null>(null);
  if (!snapshot) return null;
  const { analysis } = snapshot;
  const lang = settings.lang;
  const graph = analysis.graph;
  const messages = analysis.messages;
  const initiation = messages.initiationShare;

  return (
    <>
      <PageHead eyebrow="Patterns" title={t(lang, "relationships.title")} aside={t(lang, "relationships.lede")} />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat label="Followers" value={fmt(graph.followers)} note={`${fmt(graph.mutuals)} mutual`} />
        </Card>
        <Card>
          <Stat label="Following" value={fmt(graph.following)} note={`${fmt(graph.notFollowingBackCount)} do not follow back`} />
        </Card>
        <Card>
          <Stat label="Conversations" value={fmt(messages.threadCount)} note={`${fmt(messages.groupCount)} groups · ${fmt(messages.messageCount)} messages`} />
        </Card>
        <Card>
          <Stat
            label="Median reply"
            value={minutes(messages.medianReplyMinutes)}
            note={`${pct(messages.doubleTextRate)} of your messages follow your own`}
          />
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title={t(lang, "relationships.graph")} hint="follows with a recorded date">
          {graph.followTimeline.length === 0 ? (
            <Empty>Meta did not record dates for your follows in this export.</Empty>
          ) : (
            <LineChart
              values={graph.followTimeline.map((f) => f.follows)}
              labels={graph.followTimeline.map((f) => f.month)}
              height={150}
              color="teal"
            />
          )}
          <dl className="kv" style={{ marginTop: 14 }}>
            <dt>Fans (follow you, you don't)</dt>
            <dd>{fmt(graph.fansCount)}</dd>
            <dt>Followed, never interacted</dt>
            <dd>{fmt(graph.followedNeverInteracted.length)}</dd>
            <dt>Interacted, not followed</dt>
            <dd>{fmt(graph.interactedNotFollowed.length)}</dd>
            <dt>Blocked</dt>
            <dd>{fmt(graph.blocked)}</dd>
            <dt>Close friends</dt>
            <dd>{fmt(graph.closeFriends)}</dd>
          </dl>
          {graph.mutualNames.length > 0 ? (
            <div style={{ marginTop: 12 }}>
              <div className="stat__label" style={{ marginBottom: 6 }}>
                Mutual follows
              </div>
              <div className="chip-row">
                {graph.mutualNames.slice(0, 8).map((name) => (
                  <span className="chip" key={name}>
                    {name}
                  </span>
                ))}
                {graph.mutualNames.length > 8 ? (
                  <span className="chip">+{graph.mutualNames.length - 8}</span>
                ) : null}
              </div>
            </div>
          ) : null}
        </Card>

        <div className="stack">
          <Card title={t(lang, "relationships.initiation")} hint="first message after 6 hours">
            {initiation === null ? (
              <Empty>Not enough conversation starts to estimate this.</Empty>
            ) : (
              <>
                <SplitBar
                  parts={[
                    { label: "You started", value: initiation * messages.initiations, color: "var(--accent)" },
                    { label: "They started", value: (1 - initiation) * messages.initiations, color: "var(--accent)" },
                  ]}
                />
                <div className="card__note">
                  {fmt(messages.initiations)} conversation starts. The threshold is a convention; change it in Settings.
                </div>
              </>
            )}
          </Card>

          <Card title={t(lang, "relationships.reply")} hint="time to answer a switch">
            {messages.medianReplyMinutes === null ? (
              <Empty>No reply pairs recorded.</Empty>
            ) : (
              <>
                <Stat label="Median reply time" value={minutes(messages.medianReplyMinutes)} />
                <div style={{ marginTop: 12 }}>
                  <Bars rows={messages.replyBuckets.map((b) => ({ label: b.label, value: b.count }))} color="gold" />
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      <Card title="Conversation balance" hint="sent / received" className="" >
        <DivergingBars
          rows={messages.topThreads.slice(0, 8).map((thread) => ({
            label: thread.title,
            left: thread.sent,
            right: thread.received,
          }))}
        />
        <div className="card__note">
          Each row is one conversation. Length is message count on each side; the centre label names the person or group.
        </div>
      </Card>

      <Card title={t(lang, "relationships.threads")} hint="click a row for the timeline">
        {messages.topThreads.length === 0 ? (
          <Empty>No direct messages in this export.</Empty>
        ) : (
          <div className="table__wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Conversation</th>
                  <th className="num">Messages</th>
                  <th className="num">Sent</th>
                  <th className="num">Received</th>
                  <th className="num">Your share</th>
                  <th className="num">Median reply</th>
                  <th>First</th>
                  <th>Last</th>
                </tr>
              </thead>
              <tbody>
                {messages.topThreads.map((row) => (
                  <tr key={row.thread_id} className="is-clickable" onClick={() => setThread(row)}>
                    <td>
                      {row.title} {row.is_group ? <span className="badge badge--muted">group</span> : null}
                    </td>
                    <td className="num">{fmt(row.messages)}</td>
                    <td className="num">{fmt(row.sent)}</td>
                    <td className="num">{fmt(row.received)}</td>
                    <td className="num">{pct(row.balance)}</td>
                    <td className="num">{minutes(row.medianReplyMinutes)}</td>
                    <td className="nowrap">{monthYear(row.first)}</td>
                    <td className="nowrap">{monthYear(row.last)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Your words with them" hint="distinctive terms vs your other threads">
          {messages.topThreads.filter((t2) => t2.distinctive.length > 0).slice(0, 3).length === 0 ? (
            <Empty>Not enough text to compare vocabulary between threads.</Empty>
          ) : (
            <div className="stack">
              {messages.topThreads
                .filter((t2) => t2.distinctive.length > 0)
                .slice(0, 3)
                .map((row) => (
                  <div key={row.thread_id}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <strong style={{ fontSize: 13 }}>{row.title}</strong>
                      <span className="faint mono">{fmt(row.messages)} messages</span>
                    </div>
                    <div className="chip-row">
                      {row.distinctive.slice(0, 8).map((term) => (
                        <span className="chip" key={term.term} title={`${term.countA} here · ${term.countB} elsewhere`}>
                          {term.term}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              <div className="card__note">
                Weighted log-odds with an informative prior: terms that are unusually common in one conversation compared
                with your other conversations.
              </div>
            </div>
          )}
        </Card>

        <Card title="Content you send each other" hint="shares and reels">
          {messages.shares.topCounterparts.length === 0 ? (
            <Empty>No shared posts or reels recorded.</Empty>
          ) : (
            <table className="table table--tight">
              <thead>
                <tr>
                  <th>With</th>
                  <th className="num">Sent</th>
                  <th className="num">Received</th>
                </tr>
              </thead>
              <tbody>
                {messages.shares.topCounterparts.map((row) => (
                  <tr key={row.title}>
                    <td>{row.title}</td>
                    <td className="num">{fmt(row.sent)}</td>
                    <td className="num">{fmt(row.received)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="card__note">
            {fmt(messages.shares.sent)} shares sent · {fmt(messages.shares.received)} received.
          </div>
        </Card>
      </div>

      <Card title="Style by person" hint="how you write to each person vs your baseline">
        {messages.styleByThread.length === 0 ? (
          <Empty>No text messages from you.</Empty>
        ) : (
          <div className="table__wrap">
            <table className="table table--tight">
              <thead>
                <tr>
                  <th>Conversation</th>
                  <th className="num">Your messages</th>
                  <th className="num">Avg characters</th>
                  <th className="num">vs baseline</th>
                  <th className="num">Questions</th>
                  <th className="num">Emoji / msg</th>
                </tr>
              </thead>
              <tbody>
                {messages.styleByThread.map((row) => (
                  <tr key={row.title}>
                    <td>{row.title}</td>
                    <td className="num">{fmt(row.messages)}</td>
                    <td className="num">{fmt(row.averageChars)}</td>
                    <td className="num">{row.relativeLength === null ? "—" : `${ratio(row.relativeLength)}×`}</td>
                    <td className="num">{pct(row.questionRate)}</td>
                    <td className="num">{ratio(row.emojiPerMessage)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="callout" style={{ marginTop: 14 }}>
          These are measurements of your messages, not verdicts about the relationships. BackScroll deliberately has no
          "ghosting", "toxic" or "fake friend" language.
        </div>
      </Card>

      {thread ? <ThreadDrawer thread={thread} onClose={() => setThread(null)} /> : null}
    </>
  );
}

function ThreadDrawer({ thread, onClose }: { thread: ThreadStats; onClose: () => void }) {
  return (
    <Drawer title={thread.title} onClose={onClose}>
      <div className="row" style={{ marginBottom: 14 }}>
        {thread.is_group ? <span className="badge badge--muted">group</span> : <span className="badge">1:1</span>}
        <span className="muted">{fmt(thread.messages)} messages</span>
        <span className="muted">·</span>
        <span className="muted">
          {date(thread.first)} → {date(thread.last)}
        </span>
      </div>

      <LineChart values={thread.monthly.map((m) => m.sent + m.received)} labels={thread.monthly.map((m) => m.month)} height={150} />

      <div className="grid grid--3" style={{ margin: "18px 0" }}>
        <Stat label="Sent" value={fmt(thread.sent)} />
        <Stat label="Received" value={fmt(thread.received)} />
        <Stat label="Your share" value={pct(thread.balance)} />
      </div>

      <dl className="kv">
        <dt>Active days</dt>
        <dd>{fmt(thread.activeDays)}</dd>
        <dt>Conversation starts</dt>
        <dd>{fmt(thread.initiations)}</dd>
        <dt>Median reply</dt>
        <dd>{minutes(thread.medianReplyMinutes)}</dd>
        <dt>Consecutive messages from you</dt>
        <dd>{fmt(thread.doubleTexts)}</dd>
        <dt>Shares sent / received</dt>
        <dd>
          {fmt(thread.sharesSent)} / {fmt(thread.sharesReceived)}
        </dd>
      </dl>

      {thread.distinctive.length > 0 ? (
        <>
          <h3>Distinctive words</h3>
          <div className="chip-row">
            {thread.distinctive.map((term) => (
              <span className="chip" key={term.term}>
                {term.term} <span className="faint">{term.countA}</span>
              </span>
            ))}
          </div>
        </>
      ) : null}
    </Drawer>
  );
}
