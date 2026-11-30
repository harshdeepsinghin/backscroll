import { useStore } from "../store.tsx";
import { Bars, LineChart } from "../components/charts.tsx";
import { Card, Empty, PageHead, Stat } from "../components/ui.tsx";
import { fmt, pct, ratio } from "../format.ts";
import { t } from "../i18n.ts";

export function AdsView() {
  const { snapshot, settings } = useStore();
  if (!snapshot) return null;
  const { analysis } = snapshot;
  const lang = settings.lang;
  const ads = analysis.ads;

  return (
    <>
      <PageHead eyebrow="The algorithm" title={t(lang, "ads.title")} aside={t(lang, "ads.lede")} />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat label="Ads recorded" value={fmt(ads.adsViewed)} note={`${fmt(ads.adsClicked)} clicked`} />
        </Card>
        <Card>
          <Stat label="Advertisers" value={fmt(ads.advertisers)} note="unique advertisers in the ad log" />
        </Card>
        <Card>
          <Stat label="Holding your contact" value={fmt(ads.withContact.length)} note="matched through a custom audience" />
        </Card>
        <Card>
          <Stat label="Off-Meta senders" value={fmt(ads.offMeta.length)} note={`${fmt(ads.offMetaTotal)} reported events`} />
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title="Ad load" hint="ads as a share of recorded feed events">
          {ads.monthly.length === 0 ? (
            <Empty>No dated ad events.</Empty>
          ) : (
            <LineChart
              values={ads.monthly.map((m) => (m.adShare ?? 0) * 100)}
              labels={ads.monthly.map((m) => m.month)}
              height={150}
              format={(v) => `${Math.round(v)}%`}
            />
          )}
          <div className="card__note">
            Ads versus organic feed events per month. The ad log is incomplete, so this is a floor for the paid share.
          </div>
        </Card>

        <Card title="Most frequent advertisers" hint="views + clicks">
          {ads.topAdvertisers.length === 0 ? (
            <Empty>No advertiser names in the ad log.</Empty>
          ) : (
            <Bars
              rows={ads.topAdvertisers.slice(0, 12).map((row) => ({ label: row.name, value: row.views + row.clicks }))}
              color="gold"
            />
          )}
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title="Advertisers that already had a way to reach you" hint="custom audiences">
          {ads.withContact.length === 0 ? (
            <Empty>No custom-audience matches in this export.</Empty>
          ) : (
            <>
              <p className="muted" style={{ fontSize: 12.5 }}>
                These companies told Meta they hold an identifier that matches you — usually a hashed email or phone
                number. The export does not say which identifier matched.
              </p>
              <ul className="list-reset" style={{ columns: 2, columnGap: 18, fontSize: 12.5 }}>
                {ads.withContact.slice(0, 30).map((name) => (
                  <li key={name} style={{ marginBottom: 4 }}>
                    {name}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <Card title="Apps and websites that reported your activity" hint="off-Meta">
          {ads.offMeta.length === 0 ? (
            <Empty>No off-Meta senders in this export.</Empty>
          ) : (
            <div className="table__wrap">
              <table className="table table--tight">
                <thead>
                  <tr>
                    <th>Company or app</th>
                    <th className="num">Events</th>
                  </tr>
                </thead>
                <tbody>
                  {ads.offMeta.slice(0, 16).map((row) => (
                    <tr key={row.name}>
                      <td>{row.name}</td>
                      <td className="num">{fmt(row.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card title="Ad volume" hint="recorded ads per active day">
        <div className="grid grid--3">
          <Stat label="Per active day" value={ratio(ads.adsPerActiveDay)} />
          <Stat label="Clicked" value={pct(ads.adsClicked / Math.max(1, ads.adsViewed + ads.adsClicked))} note="of recorded ads" />
          <Stat label="Advertisers per 100 ads" value={ratio((ads.advertisers / Math.max(1, ads.adsViewed + ads.adsClicked)) * 100)} />
        </div>
        <div className="callout" style={{ marginTop: 14 }}>
          Meta's ad log is a retention window, not a ledger. Use these numbers to compare advertisers and months with each
          other, not as an absolute count of what you saw.
        </div>
      </Card>
    </>
  );
}
