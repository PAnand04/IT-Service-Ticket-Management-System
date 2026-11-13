import { useMemo, useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import { Kpi, Empty, Pill, PriorityPill } from '../ui';
import { axis, noGrid, centerText, pointer } from '../Charts';
import {
  C,
  CAPACITY,
  CATEGORIES,
  PRIORITIES,
  PRIORITY_META,
  SLA_HOURS,
  STATUS_META,
  ACTIVE_STATUSES,
  DONE_STATUSES,
  DAY,
  dayKey,
  lastNDays,
  countByDay,
  hoursBetween,
  formatHours,
  timeAgo,
} from '../theme';

const RANGES = [
  { key: '7', label: '7 days' },
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' },
  { key: 'all', label: 'All time' },
];

export default function PerformancePage({ tickets, onOpen }) {
  const [range, setRange] = useState('30');

  const done = useMemo(
    () => tickets.filter((t) => t.resolved_at && DONE_STATUSES.includes(t.status)),
    [tickets]
  );

  // Performance is about when you resolved a ticket, not when it was raised.
  const inRange = useMemo(() => {
    if (range === 'all') return done;
    const from = dayKey(Date.now()) - (Number(range) - 1) * DAY;
    return done.filter((t) => new Date(t.resolved_at).getTime() >= from);
  }, [done, range]);

  const hours = (t) => hoursBetween(t.created_at, t.resolved_at);
  const onTime = (t) => hours(t) <= SLA_HOURS[t.priority];
  const avg = inRange.length ? inRange.reduce((s, t) => s + hours(t), 0) / inRange.length : null;
  const sla = inRange.length ? (inRange.filter(onTime).length / inRange.length) * 100 : null;
  const activeNow = tickets.filter((t) => ACTIVE_STATUSES.includes(t.status)).length;
  const confirmed = inRange.filter((t) => t.status === 'CLOSED').length;

  /* resolved per day (or per week for long ranges) */
  const trend = useMemo(() => {
    const first = done.length ? Math.min(...done.map((t) => new Date(t.resolved_at).getTime())) : Date.now();
    const span = range === 'all' ? Math.max(7, Math.round((Date.now() - first) / DAY) + 1) : Number(range);
    const days = lastNDays(Math.min(span, 365));
    const step = days.length > 45 ? 7 : 1;
    const perDay = countByDay(inRange, 'resolved_at', days);
    const values = [];
    const labels = [];
    for (let i = 0; i < days.length; i += step) {
      values.push(perDay.slice(i, i + step).reduce((a, b) => a + b, 0));
      labels.push(new Date(days[i]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }));
    }
    return { values, labels, step };
  }, [inRange, done, range]);

  const byPriority = PRIORITIES.map((p) => inRange.filter((t) => t.priority === p).length);
  const byCategory = CATEGORIES.map((name) => {
    const list = inRange.filter((t) => t.category === name);
    return { name, n: list.length, avg: list.length ? list.reduce((s, t) => s + hours(t), 0) / list.length : null };
  }).filter((r) => r.n > 0);

  const recent = [...inRange].sort((a, b) => new Date(b.resolved_at) - new Date(a.resolved_at)).slice(0, 8);

  return (
    <>
      <div className="report-bar">
        <div className="segmented" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button key={r.key} type="button" className={range === r.key ? 'on' : ''} onClick={() => setRange(r.key)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <section className="kpi-row">
        <Kpi label="Tickets resolved" value={inRange.length} hint={`${confirmed} confirmed by employees`} color={C.jade} />
        <Kpi label="Avg. resolution" value={formatHours(avg)} hint="Raised to resolved" color={C.amber} />
        <Kpi label="SLA compliance" value={sla == null ? '—' : `${Math.round(sla)}%`} hint="Resolved within target time" color={C.violet} />
        <Kpi label="Active now" value={`${activeNow} / ${CAPACITY}`} hint="Your current workload" color={C.teal} />
      </section>

      {inRange.length === 0 ? (
        <section className="panel">
          <Empty title="No resolved tickets in this period" text="Resolve a ticket from your queue, or choose a longer period." />
        </section>
      ) : (
        <div className="chart-grid">
          <div className="span-8">
            <section className="panel chart-card">
              <header className="panel-head">
                <div>
                  <h2>Tickets resolved</h2>
                  <p>{trend.step === 7 ? 'Grouped by week' : 'Grouped by day'}</p>
                </div>
              </header>
              <div className="chart-box">
                <Bar
                  data={{
                    labels: trend.labels,
                    datasets: [{ label: 'Resolved', data: trend.values, backgroundColor: C.teal, borderRadius: 6, borderSkipped: false, maxBarThickness: 34 }],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: { x: { ...noGrid, ticks: { maxTicksLimit: 8, padding: 8 } }, y: { ...axis, beginAtZero: true } },
                    plugins: { legend: { display: false } },
                  }}
                />
              </div>
            </section>
          </div>

          <div className="span-4">
            <section className="panel chart-card">
              <header className="panel-head">
                <div>
                  <h2>What you handle</h2>
                  <p>Resolved tickets by priority</p>
                </div>
              </header>
              <div className="donut-wrap">
                <div className="donut-box">
                  <Doughnut
                    plugins={[centerText]}
                    data={{
                      labels: PRIORITIES.map((p) => PRIORITY_META[p].label),
                      datasets: [{ data: byPriority, backgroundColor: PRIORITIES.map((p) => PRIORITY_META[p].color), borderColor: '#fff', borderWidth: 3, hoverOffset: 8 }],
                    }}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      cutout: '72%',
                      plugins: { legend: { display: false }, centerText: { value: inRange.length, label: 'resolved' } },
                    }}
                  />
                </div>
                <ul className="legend-list">
                  {PRIORITIES.map((p, i) => (
                    <li key={p}>
                      <button type="button" tabIndex={-1} style={{ cursor: 'default' }}>
                        <i style={{ background: PRIORITY_META[p].color }} />
                        <span>{PRIORITY_META[p].label}</span>
                        <b>{byPriority[i]}</b>
                        <em>{Math.round((byPriority[i] / inRange.length) * 100)}%</em>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>

          <div className="span-5">
            <section className="panel chart-card">
              <header className="panel-head">
                <div>
                  <h2>Time by category</h2>
                  <p>Average hours from raised to resolved</p>
                </div>
              </header>
              <div className="chart-box">
                <Bar
                  data={{
                    labels: byCategory.map((r) => r.name),
                    datasets: [{ label: 'Avg. hours', data: byCategory.map((r) => Number(r.avg.toFixed(2))), backgroundColor: C.amber, borderRadius: 8, borderSkipped: false, maxBarThickness: 34 }],
                  }}
                  options={{
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    onHover: pointer,
                    scales: { x: { ...axis, beginAtZero: true, ticks: { padding: 8, callback: (v) => `${v}h` } }, y: noGrid },
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        callbacks: {
                          label: (ctx) => ` ${formatHours(ctx.parsed.x)} on average (${byCategory[ctx.dataIndex].n} ticket${byCategory[ctx.dataIndex].n === 1 ? '' : 's'})`,
                        },
                      },
                    },
                  }}
                />
              </div>
            </section>
          </div>

          <div className="span-7">
            <section className="panel">
              <header className="panel-head">
                <div>
                  <h2>Recent resolutions</h2>
                  <p>Your last {recent.length} resolved tickets</p>
                </div>
              </header>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Priority</th>
                      <th className="num">Time taken</th>
                      <th>SLA</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((t) => (
                      <tr key={t.ticket_id}>
                        <td>
                          <button type="button" className="row-title" onClick={() => onOpen(t)}>{t.title}</button>
                          <small className="table-sub">#{t.ticket_id}, {timeAgo(t.resolved_at)}</small>
                        </td>
                        <td><PriorityPill priority={t.priority} /></td>
                        <td className="num">{formatHours(hours(t))}</td>
                        <td><Pill color={onTime(t) ? C.jade : C.coral}>{onTime(t) ? 'Met' : 'Missed'}</Pill></td>
                        <td><Pill color={STATUS_META[t.status].color}>{STATUS_META[t.status].label}</Pill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  );
}
