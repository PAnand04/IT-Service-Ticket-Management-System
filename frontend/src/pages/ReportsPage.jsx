import { useMemo, useState } from 'react';
import { Line, Bar } from 'react-chartjs-2';
import Icon from '../Icons';
import { Kpi, Empty, Avatar } from '../ui';
import { axis, noGrid, legendBottom } from '../Charts';
import {
  C,
  CATEGORIES,
  PRIORITIES,
  PRIORITY_META,
  STATUS_META,
  SLA_HOURS,
  ACTIVE_STATUSES,
  DONE_STATUSES,
  DAY,
  dayKey,
  hoursBetween,
  formatHours,
  toDateInput,
  downloadCSV,
} from '../theme';

const PRESETS = [
  { key: '7', label: '7 days' },
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' },
  { key: 'all', label: 'All time' },
  { key: 'custom', label: 'Custom' },
];

const pct = (n) => (n == null ? '—' : `${Math.round(n)}%`);

export default function ReportsPage({ tickets, technicians }) {
  const [preset, setPreset] = useState('30');
  const [from, setFrom] = useState(toDateInput(new Date(Date.now() - 29 * DAY)));
  const [to, setTo] = useState(toDateInput(new Date()));

  // [startMs, endMs] bounds, null = unbounded
  const [fromMs, toMs] = useMemo(() => {
    if (preset === 'all') return [null, null];
    if (preset === 'custom') {
      return [
        from ? new Date(`${from}T00:00:00`).getTime() : null,
        to ? new Date(`${to}T23:59:59.999`).getTime() : null,
      ];
    }
    return [dayKey(Date.now()) - (Number(preset) - 1) * DAY, null];
  }, [preset, from, to]);

  const rows = useMemo(
    () =>
      tickets.filter((t) => {
        const c = new Date(t.created_at).getTime();
        return (fromMs == null || c >= fromMs) && (toMs == null || c <= toMs);
      }),
    [tickets, fromMs, toMs]
  );

  const hours = (t) => hoursBetween(t.created_at, t.resolved_at);
  const withinSla = (t) => hours(t) <= SLA_HOURS[t.priority];
  const isDone = (t) => t.resolved_at && DONE_STATUSES.includes(t.status);
  const stats = (list) => {
    const done = list.filter(isDone);
    return {
      raised: list.length,
      resolved: done.length,
      avg: done.length ? done.reduce((s, t) => s + hours(t), 0) / done.length : null,
      sla: done.length ? (done.filter(withinSla).length / done.length) * 100 : null,
    };
  };

  const overall = stats(rows);
  const stillOpen = rows.filter((t) => ACTIVE_STATUSES.includes(t.status)).length;
  const rate = rows.length ? (overall.resolved / rows.length) * 100 : null;

  /* trend: daily buckets, weekly when the range is long */
  const trend = useMemo(() => {
    if (!rows.length) return null;
    const start = fromMs != null ? dayKey(fromMs) : dayKey(Math.min(...rows.map((t) => new Date(t.created_at).getTime())));
    const end = toMs != null ? dayKey(toMs) : dayKey(Date.now());
    const span = Math.round((end - start) / DAY) + 1;
    const step = span > 45 ? 7 : 1;
    const starts = [];
    for (let s = start; s <= end; s += step * DAY) starts.push(s);
    const index = (ms) => Math.floor(Math.round((dayKey(ms) - start) / DAY) / step);
    const created = starts.map(() => 0);
    const resolved = starts.map(() => 0);
    rows.forEach((t) => {
      const i = index(new Date(t.created_at).getTime());
      if (created[i] !== undefined) created[i] += 1;
    });
    rows.filter(isDone).forEach((t) => {
      const i = index(new Date(t.resolved_at).getTime());
      if (resolved[i] !== undefined) resolved[i] += 1;
    });
    return {
      step,
      labels: starts.map((s) =>
        new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
      ),
      created,
      resolved,
    };
  }, [rows, fromMs, toMs]);

  /* SLA by priority */
  const slaByPriority = PRIORITIES.map((p) => {
    const done = rows.filter((t) => t.priority === p && isDone(t));
    return {
      p,
      done: done.length,
      ok: done.filter(withinSla).length,
      pct: done.length ? (done.filter(withinSla).length / done.length) * 100 : null,
    };
  });

  const categoryRows = CATEGORIES.map((name) => ({
    name,
    ...stats(rows.filter((t) => t.category === name)),
  })).filter((r) => r.raised > 0);

  const techRows = technicians
    .map((tech) => ({
      tech,
      ...stats(rows.filter((t) => Number(t.assigned_to) === Number(tech.user_id))),
    }))
    .sort((a, b) => b.resolved - a.resolved || a.tech.full_name.localeCompare(b.tech.full_name));

  /* exports */
  const rangeLabel = preset === 'custom' ? `${from}_to_${to}` : preset === 'all' ? 'all-time' : `last-${preset}-days`;

  const exportTickets = () =>
    downloadCSV(`tickets_${rangeLabel}.csv`, [
      ['ID', 'Title', 'Category', 'Priority', 'Status', 'Raised by', 'Assigned to', 'Created', 'Resolved', 'Hours to resolve', 'Within SLA'],
      ...rows.map((t) => [
        t.ticket_id,
        t.title,
        t.category,
        PRIORITY_META[t.priority]?.label,
        STATUS_META[t.status]?.label,
        t.creator_name || '',
        t.technician_name || 'Unassigned',
        new Date(t.created_at).toLocaleString(),
        t.resolved_at ? new Date(t.resolved_at).toLocaleString() : '',
        isDone(t) ? hours(t).toFixed(2) : '',
        isDone(t) ? (withinSla(t) ? 'Yes' : 'No') : '',
      ]),
    ]);

  const exportTechnicians = () =>
    downloadCSV(`technician-performance_${rangeLabel}.csv`, [
      ['Technician', 'Assigned', 'Resolved', 'Avg hours to resolve', 'SLA compliance %', 'Active now'],
      ...techRows.map((r) => [
        r.tech.full_name,
        r.raised,
        r.resolved,
        r.avg == null ? '' : r.avg.toFixed(2),
        r.sla == null ? '' : Math.round(r.sla),
        r.tech.active_tickets,
      ]),
    ]);

  return (
    <>
      <div className="report-bar">
        <div className="segmented" role="group" aria-label="Report period">
          {PRESETS.map((p) => (
            <button key={p.key} type="button" className={preset === p.key ? 'on' : ''} onClick={() => setPreset(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <div className="date-range">
            <input type="date" aria-label="From date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            <span>to</span>
            <input type="date" aria-label="To date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </div>
        )}
        <div className="head-actions">
          <button type="button" className="ghost-button" disabled={!rows.length} onClick={exportTickets}>
            <Icon name="download" size={16} /> Tickets CSV
          </button>
          <button type="button" className="ghost-button" disabled={!technicians.length} onClick={exportTechnicians}>
            <Icon name="download" size={16} /> Technicians CSV
          </button>
        </div>
      </div>

      <section className="kpi-row">
        <Kpi label="Tickets raised" value={rows.length} hint="Created in this period" color={C.teal} />
        <Kpi label="Resolution rate" value={pct(rate)} hint={`${overall.resolved} of ${rows.length} resolved or closed`} color={C.jade} />
        <Kpi label="Avg. resolution" value={formatHours(overall.avg)} hint="Created to resolved" color={C.amber} />
        <Kpi label="SLA compliance" value={pct(overall.sla)} hint="Resolved within target time" color={C.violet} />
        <Kpi label="Still open" value={stillOpen} hint="Unresolved from this period" color={C.coral} />
      </section>

      {rows.length === 0 ? (
        <section className="panel">
          <Empty title="No tickets in this period" text="Choose a longer range to see results." />
        </section>
      ) : (
        <div className="chart-grid">
          <div className="span-8">
            <section className="panel chart-card">
              <header className="panel-head">
                <div>
                  <h2>Created vs resolved</h2>
                  <p>{trend.step === 7 ? 'Grouped by week' : 'Grouped by day'}</p>
                </div>
              </header>
              <div className="chart-box">
                <Line
                  data={{
                    labels: trend.labels,
                    datasets: [
                      {
                        label: 'Created',
                        data: trend.created,
                        borderColor: C.teal,
                        backgroundColor: 'rgba(14,124,134,0.14)',
                        fill: true,
                        tension: 0.35,
                        borderWidth: 2.5,
                        pointRadius: 0,
                        pointHoverRadius: 6,
                      },
                      {
                        label: 'Resolved',
                        data: trend.resolved,
                        borderColor: C.amber,
                        backgroundColor: C.amber,
                        tension: 0.35,
                        borderWidth: 2.5,
                        pointRadius: 0,
                        pointHoverRadius: 6,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    scales: {
                      x: { ...noGrid, ticks: { maxTicksLimit: 8, padding: 8 } },
                      y: { ...axis, beginAtZero: true },
                    },
                    plugins: { legend: { ...legendBottom, position: 'top', align: 'end' } },
                  }}
                />
              </div>
            </section>
          </div>

          <div className="span-4">
            <section className="panel chart-card">
              <header className="panel-head">
                <div>
                  <h2>SLA by priority</h2>
                  <p>Resolved within target: {PRIORITIES.map((p) => `${PRIORITY_META[p].label} ${SLA_HOURS[p]}h`).join(', ')}</p>
                </div>
              </header>
              <div className="chart-box">
                <Bar
                  data={{
                    labels: slaByPriority.map((r) => PRIORITY_META[r.p].label),
                    datasets: [
                      {
                        label: 'Within SLA',
                        data: slaByPriority.map((r) => (r.pct == null ? null : Math.round(r.pct))),
                        backgroundColor: slaByPriority.map((r) => PRIORITY_META[r.p].color),
                        borderRadius: 8,
                        borderSkipped: false,
                        maxBarThickness: 44,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                      x: noGrid,
                      y: { ...axis, min: 0, max: 100, ticks: { padding: 8, callback: (v) => `${v}%` } },
                    },
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        callbacks: {
                          label: (ctx) => {
                            const r = slaByPriority[ctx.dataIndex];
                            return ` ${ctx.parsed.y}% (${r.ok} of ${r.done} resolved on time)`;
                          },
                        },
                      },
                    },
                  }}
                />
              </div>
            </section>
          </div>

          <div className="span-5">
            <section className="panel">
              <header className="panel-head">
                <div>
                  <h2>Category performance</h2>
                  <p>Where work comes from and how fast it closes</p>
                </div>
              </header>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th className="num">Raised</th>
                      <th className="num">Resolved</th>
                      <th className="num">Avg. time</th>
                      <th className="num">SLA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categoryRows.map((r) => (
                      <tr key={r.name}>
                        <td><strong>{r.name}</strong></td>
                        <td className="num">{r.raised}</td>
                        <td className="num">{r.resolved}</td>
                        <td className="num">{formatHours(r.avg)}</td>
                        <td className="num">{pct(r.sla)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <div className="span-7">
            <section className="panel">
              <header className="panel-head">
                <div>
                  <h2>Technician performance</h2>
                  <p>Tickets assigned in this period</p>
                </div>
              </header>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Technician</th>
                      <th className="num">Assigned</th>
                      <th className="num">Resolved</th>
                      <th className="num">Avg. time</th>
                      <th className="num">SLA</th>
                      <th className="num">Active now</th>
                    </tr>
                  </thead>
                  <tbody>
                    {techRows.map((r) => (
                      <tr key={r.tech.user_id}>
                        <td>
                          <div className="person compact">
                            <Avatar name={r.tech.full_name} size={28} />
                            <strong>{r.tech.full_name}</strong>
                          </div>
                        </td>
                        <td className="num">{r.raised}</td>
                        <td className="num">{r.resolved}</td>
                        <td className="num">{formatHours(r.avg)}</td>
                        <td className="num">{pct(r.sla)}</td>
                        <td className="num">{Number(r.tech.active_tickets || 0)}</td>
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
