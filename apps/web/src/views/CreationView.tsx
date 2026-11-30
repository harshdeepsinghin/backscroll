import { useStore } from "../store.tsx";
import { Bars, StackedBarChart } from "../components/charts.tsx";
import { Card, Empty, PageHead, Stat } from "../components/ui.tsx";
import { fmt, pct, ratio, weekdayName } from "../format.ts";
import { t } from "../i18n.ts";

export function CreationView() {
  const { snapshot, settings } = useStore();
  if (!snapshot) return null;
  const { analysis } = snapshot;
  const lang = settings.lang;
  const creation = analysis.creation;

  const weekdays = creation.postingWeekdays.map((count, index) => ({ label: weekdayName(index), value: count }));
  const mismatch = creation.consumptionVsCreation.filter((c) => c.consumed > 0 || c.created > 0);

  return (
    <>
      <PageHead eyebrow="Patterns" title={t(lang, "creation.title")} aside={t(lang, "creation.lede")} />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat label="Posts" value={fmt(creation.posts)} note={`${pct(creation.hashtagRate)} use a hashtag`} />
        </Card>
        <Card>
          <Stat label="Stories" value={fmt(creation.stories)} note="still present in the export" />
        </Card>
        <Card>
          <Stat label="Archived" value={fmt(creation.archived)} note={`${fmt(creation.deleted)} recently deleted`} />
        </Card>
        <Card>
          <Stat label="Avg caption" value={fmt(creation.averageCaptionChars)} note={`${ratio(creation.averageCaptionWords)} words`} />
        </Card>
      </div>

      <Card title="Posting cadence" hint="posts and stories per month" className="" >
        {creation.monthly.length === 0 ? (
          <Empty>No dated posts.</Empty>
        ) : (
          <StackedBarChart
            labels={creation.monthly.map((m) => m.month)}
            series={[
              { label: "Posts", values: creation.monthly.map((m) => m.posts) },
              { label: "Stories", values: creation.monthly.map((m) => m.stories) },
            ]}
            height={180}
          />
        )}
      </Card>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Caption vocabulary" hint="your own words">
          {creation.topCaptionTerms.length === 0 ? (
            <Empty>No captions.</Empty>
          ) : (
            <div className="chip-row">
              {creation.topCaptionTerms.slice(0, 24).map((term) => (
                <span className="chip" key={term.term}>
                  {term.term} <span className="faint">{term.count}</span>
                </span>
              ))}
            </div>
          )}
        </Card>

        <Card title="Hashtags" hint="most used">
          {creation.topHashtags.length === 0 ? (
            <Empty>No hashtags in captions.</Empty>
          ) : (
            <div className="chip-row">
              {creation.topHashtags.map((tag) => (
                <span className="chip chip--accent" key={tag.tag}>
                  #{tag.tag} <span className="faint">{tag.count}</span>
                </span>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Consumption vs creation" hint="link categories vs caption topics">
          {mismatch.length === 0 ? (
            <Empty>Not enough link or caption data to compare.</Empty>
          ) : (
            <div className="table__wrap">
              <table className="table table--tight">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="num">Links opened</th>
                    <th className="num">Posts mentioning</th>
                  </tr>
                </thead>
                <tbody>
                  {mismatch.map((row) => (
                    <tr key={row.category}>
                      <td>{row.category}</td>
                      <td className="num">{fmt(row.consumed)}</td>
                      <td className="num">{fmt(row.created)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="card__note">
            "Posts mentioning" counts captions containing category keywords. It is conservative: a caption can be about food
            without saying "food".
          </div>
        </Card>

        <Card title="Posting by weekday" hint="posts and stories">
          <Bars rows={weekdays} color="gold" />
          <div className="card__note">
            {fmt(creation.profilePhotos)} profile photos and {fmt(creation.notes)} notes were also recorded.
          </div>
        </Card>
      </div>

      <div className="callout" style={{ marginTop: 18 }}>
        Archived and deleted posts are counted separately because they are a different decision from never posting. This
        page describes what you made public, not what you chose to keep private.
      </div>
    </>
  );
}
