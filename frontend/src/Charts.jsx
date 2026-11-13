import { useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  BarController,
  LineElement,
  LineController,
  PointElement,
  ArcElement,
  DoughnutController,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js';
import { Chart, Doughnut, Line, Bar } from 'react-chartjs-2';
import {
  C,
  CAPACITY,
  CATEGORIES,
  DAY,
  STATUSES,
  STATUS_META,
  PRIORITIES,
  PRIORITY_META,
  ACTIVE_STATUSES,
  DONE_STATUSES,
  lastNDays,
  countByDay,
  hoursBetween,
  formatHours,
} from './theme';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  BarController,
  LineElement,
  LineController,
  PointElement,
  ArcElement,
  DoughnutController,
  Filler,
  Tooltip,
  Legend
);

/* ---------- global chart look ---------- */
ChartJS.defaults.font.family = "'DM Sans', system-ui, sans-serif";
ChartJS.defaults.font.size = 12;
ChartJS.defaults.color = C.muted;
Object.assign(ChartJS.defaults.plugins.tooltip, {
  backgroundColor: C.ink,
  titleColor: '#fff',
  bodyColor: '#D7E4E8',
  padding: 12,
  cornerRadius: 10,
  boxPadding: 5,
  usePointStyle: true,
  titleFont: { weight: '600', size: 13 },
});

export const axis = {
  grid: { color: '#E6EEF0', drawTicks: false },
  border: { display: false },
  ticks: { padding: 8, precision: 0 },
};
export const noGrid = { ...axis, grid: { display: false } };
export const legendBottom = {
  position: 'bottom',
  labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 16 },
};
export const pointer = (event, elements) => {
  if (event?.native?.target) {
    event.native.target.style.cursor = elements.length ? 'pointer' : 'default';
  }
};

/* ---------- small inline plugins ---------- */

// Writes a number + label in the middle of the doughnut.
export const centerText = {
  id: 'centerText',
  afterDraw(chart) {
    const opts = chart.options.plugins.centerText;
    if (!opts) return;
    const { ctx, chartArea } = chart;
    const x = (chartArea.left + chartArea.right) / 2;
    const y = (chartArea.top + chartArea.bottom) / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.ink;
    ctx.font = "700 30px 'Sora', sans-serif";
    ctx.fillText(String(opts.value), x, y - 8);
    ctx.fillStyle = C.muted;
    ctx.font = "500 12px 'DM Sans', sans-serif";
    ctx.fillText(opts.label, x, y + 18);
    ctx.restore();
  },
};

// Draws the dashed "capacity" line on the workload chart.
const capacityLine = {
  id: 'capacityLine',
  afterDatasetsDraw(chart) {
    const { ctx, chartArea, scales } = chart;
    if (!scales.x) return;
    const px = scales.x.getPixelForValue(CAPACITY);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = C.coral;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, chartArea.top);
    ctx.lineTo(px, chartArea.bottom);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.coral;
    ctx.font = "600 11px 'DM Sans', sans-serif";
    ctx.textAlign = 'right';
    ctx.fillText(`Capacity (${CAPACITY})`, px - 6, chartArea.top + 11);
    ctx.restore();
  },
};

/* ---------- reusable pieces ---------- */

export function Sparkline({ data, color }) {
  const w = 96;
  const h = 34;
  const max = Math.max(...data, 1);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - 4 - (v / max) * (h - 10)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill={color} opacity="0.13" />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function ChartCard({ title, subtitle, actions, empty, children }) {
  return (
    <section className="panel chart-card">
      <header className="panel-head">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        {actions}
      </header>
      {empty ? (
        <div className="empty-state compact">
          <strong>Nothing to chart yet</strong>
          <span>This view fills in as tickets are created.</span>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/* ---------- main component ---------- */

export default function DashboardCharts({ tickets, technicians, isAdmin, onDrill, lead }) {
  const [range, setRange] = useState(14);
  const [hoverStatus, setHoverStatus] = useState(null);
  const hasData = tickets.length > 0;

  /* 1. volume trend */
  const trend = useMemo(() => {
    const days = lastNDays(range);
    return {
      labels: days.map((d) =>
        new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
      ),
      created: countByDay(tickets, 'created_at', days),
      resolved: countByDay(
        tickets.filter((t) => DONE_STATUSES.includes(t.status)),
        'resolved_at',
        days
      ),
    };
  }, [tickets, range]);
  const sum = (list) => list.reduce((a, b) => a + b, 0);

  /* 2. status split */
  const statusCounts = STATUSES.map((s) => tickets.filter((t) => t.status === s).length);

  /* 3. priority x status */
  const priorityData = PRIORITIES.map((p) =>
    STATUSES.map((s) => tickets.filter((t) => t.priority === p && t.status === s).length)
  );

  /* 4. technician workload */
  const workload = (technicians || []).map((tech) => {
    const mine = tickets.filter((t) => Number(t.assigned_to) === Number(tech.user_id));
    return {
      name: tech.full_name,
      queued: mine.filter((t) => ['OPEN', 'ASSIGNED'].includes(t.status)).length,
      progress: mine.filter((t) => t.status === 'IN_PROGRESS').length,
    };
  });

  /* 5. category volume + resolution speed */
  const categories = CATEGORIES.map((name) => {
    const list = tickets.filter((t) => t.category === name);
    const done = list.filter((t) => t.resolved_at && DONE_STATUSES.includes(t.status));
    return {
      name,
      total: list.length,
      avg: done.length
        ? done.reduce((s, t) => s + hoursBetween(t.created_at, t.resolved_at), 0) / done.length
        : null,
    };
  });

  /* 6. backlog age */
  const active = tickets.filter((t) => ACTIVE_STATUSES.includes(t.status));
  const ageDays = (t) => (Date.now() - new Date(t.created_at).getTime()) / DAY;
  const buckets = [
    { label: 'Under 1 day', color: C.jade, n: active.filter((t) => ageDays(t) < 1).length },
    { label: '1 to 3 days', color: C.yellow, n: active.filter((t) => ageDays(t) >= 1 && ageDays(t) < 3).length },
    { label: '3 to 7 days', color: C.amber, n: active.filter((t) => ageDays(t) >= 3 && ageDays(t) < 7).length },
    { label: 'Over 7 days', color: C.coral, n: active.filter((t) => ageDays(t) >= 7).length },
  ];
  const stale = buckets[2].n + buckets[3].n;

  /* ---------- cards ---------- */
  const cards = {
    trend: (
      <ChartCard
        title="Ticket volume"
        subtitle={`${sum(trend.created)} created and ${sum(trend.resolved)} resolved in the last ${range} days`}
        empty={!hasData}
        actions={
          <div className="segmented" role="group" aria-label="Date range">
            {[7, 14, 30].map((n) => (
              <button
                key={n}
                type="button"
                className={range === n ? 'on' : ''}
                onClick={() => setRange(n)}
              >
                {n}D
              </button>
            ))}
          </div>
        }
      >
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
                  tension: 0.38,
                  borderWidth: 2.5,
                  pointRadius: 0,
                  pointHoverRadius: 6,
                  pointHoverBackgroundColor: '#fff',
                  pointHoverBorderWidth: 2.5,
                },
                {
                  label: 'Resolved',
                  data: trend.resolved,
                  borderColor: C.amber,
                  backgroundColor: C.amber,
                  tension: 0.38,
                  borderWidth: 2.5,
                  pointRadius: 0,
                  pointHoverRadius: 6,
                  pointHoverBackgroundColor: '#fff',
                  pointHoverBorderWidth: 2.5,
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
      </ChartCard>
    ),

    status: (
      <ChartCard
        title="Where tickets stand"
        subtitle="Select a status to open those tickets"
        empty={!hasData}
      >
        <div className="donut-wrap">
          <div className="donut-box">
            <Doughnut
              plugins={[centerText]}
              data={{
                labels: STATUSES.map((s) => STATUS_META[s].label),
                datasets: [
                  {
                    data: statusCounts,
                    backgroundColor: STATUSES.map((s) => STATUS_META[s].color),
                    borderColor: '#fff',
                    borderWidth: 3,
                    hoverOffset: 8,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                cutout: '72%',
                onClick: (_, els) => els.length && onDrill({ status: STATUSES[els[0].index] }),
                onHover: (e, els) => {
                  pointer(e, els);
                  setHoverStatus(els.length ? els[0].index : null);
                },
                plugins: {
                  legend: { display: false },
                  centerText: {
                    value: hoverStatus != null ? statusCounts[hoverStatus] : tickets.length,
                    label: hoverStatus != null ? STATUS_META[STATUSES[hoverStatus]].label : 'tickets',
                  },
                },
              }}
            />
          </div>
          <ul className="legend-list">
            {STATUSES.map((s, i) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => onDrill({ status: s })}
                  onMouseEnter={() => setHoverStatus(i)}
                  onMouseLeave={() => setHoverStatus(null)}
                >
                  <i style={{ background: STATUS_META[s].color }} />
                  <span>{STATUS_META[s].label}</span>
                  <b>{statusCounts[i]}</b>
                  <em>{tickets.length ? Math.round((statusCounts[i] / tickets.length) * 100) : 0}%</em>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </ChartCard>
    ),

    priority: (
      <ChartCard
        title="Priority and progress"
        subtitle="How each urgency level is moving. Select a segment to filter."
        empty={!hasData}
      >
        <div className="chart-box">
          <Bar
            data={{
              labels: PRIORITIES.map((p) => PRIORITY_META[p].label),
              datasets: STATUSES.map((s, si) => ({
                label: STATUS_META[s].label,
                data: priorityData.map((row) => row[si]),
                backgroundColor: STATUS_META[s].color,
                borderRadius: 5,
                borderSkipped: false,
                maxBarThickness: 44,
              })),
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              onHover: pointer,
              onClick: (_, els) => {
                if (!els.length) return;
                onDrill({
                  priority: PRIORITIES[els[0].index],
                  status: STATUSES[els[0].datasetIndex],
                });
              },
              scales: {
                x: { ...noGrid, stacked: true },
                y: { ...axis, stacked: true, beginAtZero: true },
              },
              plugins: { legend: legendBottom },
            }}
          />
        </div>
      </ChartCard>
    ),

    workload: (
      <ChartCard
        title="Technician workload"
        subtitle="Active tickets against the capacity limit. Select a bar to see that person's tickets."
        empty={workload.length === 0}
      >
        <div className="chart-box">
          <Bar
            plugins={[capacityLine]}
            data={{
              labels: workload.map((w) => w.name),
              datasets: [
                {
                  label: 'Queued',
                  data: workload.map((w) => w.queued),
                  backgroundColor: C.violet,
                  borderRadius: 6,
                  borderSkipped: false,
                  maxBarThickness: 30,
                },
                {
                  label: 'In progress',
                  data: workload.map((w) => w.progress),
                  backgroundColor: C.cyan,
                  borderRadius: 6,
                  borderSkipped: false,
                  maxBarThickness: 30,
                },
              ],
            }}
            options={{
              indexAxis: 'y',
              responsive: true,
              maintainAspectRatio: false,
              onHover: pointer,
              onClick: (_, els) => els.length && onDrill({ search: workload[els[0].index].name }),
              scales: {
                x: { ...axis, stacked: true, beginAtZero: true, suggestedMax: CAPACITY + 1 },
                y: { ...noGrid, stacked: true },
              },
              plugins: { legend: legendBottom },
            }}
          />
        </div>
      </ChartCard>
    ),

    category: (
      <ChartCard
        title="Categories and speed"
        subtitle="Volume (bars) against average hours to resolve (line)"
        empty={!hasData}
      >
        <div className="chart-box">
          <Chart
            type="bar"
            data={{
              labels: categories.map((c) => c.name),
              datasets: [
                {
                  type: 'bar',
                  label: 'Tickets',
                  data: categories.map((c) => c.total),
                  backgroundColor: C.teal,
                  borderRadius: 8,
                  borderSkipped: false,
                  maxBarThickness: 38,
                  yAxisID: 'y',
                  order: 2,
                },
                {
                  type: 'line',
                  label: 'Avg. time to resolve',
                  data: categories.map((c) => (c.avg == null ? null : Number(c.avg.toFixed(2)))),
                  borderColor: C.amber,
                  backgroundColor: '#fff',
                  pointBorderColor: C.amber,
                  pointBorderWidth: 2.5,
                  pointRadius: 5,
                  pointHoverRadius: 8,
                  borderWidth: 2.5,
                  tension: 0.3,
                  spanGaps: true,
                  yAxisID: 'y1',
                  order: 1,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              interaction: { mode: 'index', intersect: false },
              onHover: pointer,
              onClick: (_, els) => {
                const hit = els.find((e) => e.datasetIndex === 0) || els[0];
                if (hit) onDrill({ category: CATEGORIES[hit.index] });
              },
              scales: {
                x: noGrid,
                y: { ...axis, beginAtZero: true },
                y1: {
                  ...axis,
                  position: 'right',
                  beginAtZero: true,
                  grid: { display: false },
                  ticks: { padding: 8, callback: (v) => `${v}h` },
                },
              },
              plugins: {
                legend: legendBottom,
                tooltip: {
                  callbacks: {
                    label: (ctx) =>
                      ctx.dataset.type === 'line'
                        ? ` ${ctx.dataset.label}: ${formatHours(ctx.parsed.y)}`
                        : ` ${ctx.dataset.label}: ${ctx.parsed.y}`,
                  },
                },
              },
            }}
          />
        </div>
      </ChartCard>
    ),

    aging: (
      <ChartCard
        title="Backlog age"
        subtitle={
          stale
            ? `${stale} unresolved ticket${stale === 1 ? '' : 's'} older than 3 days`
            : 'No unresolved ticket is older than 3 days'
        }
        empty={!hasData}
      >
        <div className="chart-box">
          <Bar
            data={{
              labels: buckets.map((b) => b.label),
              datasets: [
                {
                  label: 'Unresolved tickets',
                  data: buckets.map((b) => b.n),
                  backgroundColor: buckets.map((b) => b.color),
                  borderRadius: 8,
                  borderSkipped: false,
                  maxBarThickness: 54,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              onHover: pointer,
              onClick: (_, els) => els.length && onDrill({ status: 'PENDING' }),
              scales: { x: noGrid, y: { ...axis, beginAtZero: true } },
              plugins: { legend: { display: false } },
            }}
          />
        </div>
      </ChartCard>
    ),
  };

  const layout = isAdmin
    ? [['trend', 8], ['status', 4], ['priority', 6], ['workload', 6], ['category', 6], ['aging', 6]]
    : lead
      ? [['trend', 7], ['status', 4], ['priority', 4], ['category', 4]]
      : [['trend', 8], ['status', 4], ['priority', 4], ['category', 4], ['aging', 4]];

  return (
    <div className="chart-grid">
      {lead && <div className="span-5">{lead}</div>}
      {layout.map(([key, span]) => (
        <div key={key} className={`span-${span}`}>
          {cards[key]}
        </div>
      ))}
    </div>
  );
}
