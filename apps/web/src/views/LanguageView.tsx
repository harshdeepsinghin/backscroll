import { useStore } from "../store.tsx";
import { Bars, LineChart } from "../components/charts.tsx";
import { Card, Empty, PageHead, Stat } from "../components/ui.tsx";
import { fmt, pct, ratio } from "../format.ts";
import { t } from "../i18n.ts";

const LANG_NAMES: Record<string, string> = {
  en: "English",
  "hi-Latn": "Hinglish (Latin script)",
  "ta-Latn": "Tanglish (Latin script)",
  hi: "Hindi (Devanagari)",
  ta: "Tamil",
  bn: "Bengali",
  ar: "Arabic",
  zh: "Chinese",
  und: "Undetermined",
  mixed: "Mixed script",
};

export function LanguageView() {
  const { snapshot, settings } = useStore();
  if (!snapshot) return null;
  const { analysis } = snapshot;
  const lang = settings.lang;
  const messages = analysis.messages;
  const language = analysis.language;

  const nonLatin = language.monthlyNonLatinShare.filter((m) => m.messages > 0);

  return (
    <>
      <PageHead eyebrow="Patterns" title={t(lang, "language.title")} aside={t(lang, "language.lede")} />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat
            label="Languages detected"
            value={fmt(language.messages.length)}
            note={language.messages[0] ? `${LANG_NAMES[language.messages[0].lang] ?? language.messages[0].lang} leads` : "—"}
          />
        </Card>
        <Card>
          <Stat
            label="Non-Latin messages"
            value={pct(nonLatin.reduce((n, m) => n + (m.share ?? 0) * m.messages, 0) / Math.max(1, nonLatin.reduce((n, m) => n + m.messages, 0)))}
            note="Devanagari, Tamil, Arabic and other scripts"
          />
        </Card>
        <Card>
          <Stat label="Avg message length" value={fmt(messages.style.averageChars)} note={`${ratio(messages.style.averageWords)} words on average`} />
        </Card>
        <Card>
          <Stat label="Questions" value={pct(messages.style.questionRate)} note="of the messages you sent" />
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title="Language mix" hint="messages with text">
          {language.messages.length === 0 ? (
            <Empty>No text messages in this export.</Empty>
          ) : (
            <Bars
              rows={language.messages.slice(0, 10).map((row) => ({
                label: LANG_NAMES[row.lang] ?? row.lang,
                value: row.count,
              }))}
            />
          )}
          <div className="card__note">
            Language is guessed from script and a small code-mixing lexicon. It is a heuristic, not a classifier, and it is
            deliberately generous about Hinglish and Tanglish.
          </div>
        </Card>

        <Card title="Script mix" hint="character-level">
          {language.scripts.length === 0 ? (
            <Empty>No text.</Empty>
          ) : (
            <Bars
              rows={language.scripts.map((row) => ({
                label: row.script.charAt(0).toUpperCase() + row.script.slice(1),
                value: row.count,
              }))}
              color="teal"
            />
          )}
          <div className="card__note">
            Meta double-encodes non-ASCII text. Every string is repaired before it reaches this chart, so Hindi and Tamil
            are counted as themselves rather than as mojibake.
          </div>
        </Card>
      </div>

      <Card title="Non-Latin share over time" hint="monthly messages" className="" >
        {nonLatin.length === 0 ? (
          <Empty>No dated text messages.</Empty>
        ) : (
          <LineChart
            values={nonLatin.map((m) => (m.share ?? 0) * 100)}
            labels={nonLatin.map((m) => m.month)}
            height={160}
            format={(v) => `${Math.round(v)}%`}
          />
        )}
      </Card>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Voice by year" hint="your sent messages only">
          {messages.styleByYear.length === 0 ? (
            <Empty>No text messages from you.</Empty>
          ) : (
            <div className="table__wrap">
              <table className="table table--tight">
                <thead>
                  <tr>
                    <th>Year</th>
                    <th className="num">Messages</th>
                    <th className="num">Avg chars</th>
                    <th className="num">Questions</th>
                    <th className="num">Emoji / msg</th>
                    <th className="num">Caps</th>
                  </tr>
                </thead>
                <tbody>
                  {messages.styleByYear.map((row) => (
                    <tr key={row.year}>
                      <td>{row.year}</td>
                      <td className="num">{fmt(row.messages)}</td>
                      <td className="num">{fmt(row.averageChars)}</td>
                      <td className="num">{pct(row.questionRate)}</td>
                      <td className="num">{ratio(row.emojiPerMessage)}</td>
                      <td className="num">{pct(row.capsRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="card__note">
            Style vectors are descriptive. A change in average length is not evidence of a change in how you feel.
          </div>
        </Card>

        <Card title="Captions" hint="what you posted">
          {analysis.creation.captionLanguage.length === 0 ? (
            <Empty>No captions in this export.</Empty>
          ) : (
            <>
              <Bars
                rows={analysis.creation.captionLanguage.map((row) => ({
                  label: LANG_NAMES[row.lang] ?? row.lang,
                  value: row.count,
                }))}
                color="gold"
              />
              <div className="card__note">
                {fmt(analysis.creation.averageCaptionChars)} characters on average · {pct(analysis.creation.hashtagRate)} of
                posts use a hashtag.
              </div>
            </>
          )}
        </Card>
      </div>

      <div className="callout" style={{ marginTop: 18 }}>
        Language detection runs locally on short, code-mixed text. Treat the split as a useful approximation, not a
        linguistic fact. The counts, not the labels, are what matter.
      </div>
    </>
  );
}
