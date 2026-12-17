import { useMemo, useState } from 'react';
import { itemTitle, syllabus } from '../data/syllabus';
import { addDays, relDay, todayKey } from '../lib/date';
import { confidenceSplit, revisionQueue } from '../store/selectors';
import { useStore } from '../store/store';
import type { ItemProgress } from '../types';
import { Donut } from '../ui/charts';
import { Card, CardHead, Empty, RChip } from '../ui/components';
import { ReviseModal } from './Syllabus';

export function Revision() {
  const { db } = useStore();
  const [tab, setTab] = useState<'queue' | 'log' | 'method'>('queue');
  const [revItem, setRevItem] = useState<{ id: string; type: string; title: string } | null>(null);
  const q = useMemo(() => revisionQueue(db), [db]);
  const conf = useMemo(() => confidenceSplit(db), [db]);

  const titleFor = (p: ItemProgress) => {
    if (syllabus.subtopicById.has(p.itemId)) return { title: syllabus.subtopicById.get(p.itemId)!.title, type: 'subtopic', path: pathLabel(p.itemId, 'subtopic') };
    if (syllabus.topicById.has(p.itemId)) return { title: syllabus.topicById.get(p.itemId)!.title, type: 'topic', path: pathLabel(p.itemId, 'topic') };
    if (syllabus.chapterById.has(p.itemId)) return { title: syllabus.chapterById.get(p.itemId)!.title, type: 'chapter', path: pathLabel(p.itemId, 'chapter') };
    return { title: itemTitle(p.itemId, 'subtopic'), type: 'subtopic', path: '' };
  };

  const logs = useMemo(() => [...db.revisionLogs].sort((a, b) => b.revisedAt.localeCompare(a.revisedAt)).slice(0, 60), [db.revisionLogs]);
  const today = todayKey();
  const completedToday = db.revisionLogs.filter((l) => todayKey(new Date(l.revisedAt)) === today).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>UPSC Revision R1–R5</h1>
          <div className="sub">Syllabus spaced repetition: R1 3d → R2 7d → R3 21d → R4/R5 45d · scaled by confidence</div>
        </div>
        <div className="seg">
          <button className={tab === 'queue' ? 'active' : ''} onClick={() => setTab('queue')}>Queue</button>
          <button className={tab === 'log' ? 'active' : ''} onClick={() => setTab('log')}>Log</button>
          <button className={tab === 'method' ? 'active' : ''} onClick={() => setTab('method')}>Method</button>
        </div>
      </div>

      <div className="grid cols-4" style={{ marginBottom: 14 }}>
        <Card className="stat-card"><div className="stat-value" style={{ color: 'var(--bad)' }}>{q.overdue.length}</div><div className="stat-label">Overdue</div></Card>
        <Card className="stat-card"><div className="stat-value" style={{ color: 'var(--warn)' }}>{q.dueToday.length}</div><div className="stat-label">Due today</div></Card>
        <Card className="stat-card"><div className="stat-value" style={{ color: 'var(--ok)' }}>{q.upcoming.length}</div><div className="stat-label">Upcoming</div></Card>
        <Card className="stat-card"><div className="stat-value">{completedToday}</div><div className="stat-label">Revised today</div></Card>
      </div>

      {tab === 'queue' && (
        <div className="grid" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <QueueList title="⏰ Overdue" items={q.overdue} onRevise={setRevItem} titleFor={titleFor} emptyText="Nothing overdue." />
            <QueueList title="◉ Due today" items={q.dueToday} onRevise={setRevItem} titleFor={titleFor} emptyText="Nothing due today." />
            <QueueList
              title="→ Upcoming (14 days)"
              items={q.upcoming.filter((p) => p.nextRevisionAt && todayKey(new Date(p.nextRevisionAt)) <= addDays(today, 14))}
              onRevise={setRevItem}
              titleFor={titleFor}
              emptyText="Queue clear beyond today."
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Card>
              <CardHead title="Confidence split" hint="items in cycle" />
              <div className="card-pad" style={{ paddingTop: 16 }}>
                {conf.low + conf.medium + conf.high === 0 ? (
                  <Empty icon="◐" title="No revisions yet" hint="Log R1 from UPSC Syllabus" />
                ) : (
                  <Donut
                    segments={[
                      { label: 'High (×1.5)', value: conf.high, color: 'var(--ok)' },
                      { label: 'Medium (×1)', value: conf.medium, color: 'var(--warn)' },
                      { label: 'Low (×0.5)', value: conf.low, color: 'var(--bad)' },
                    ]}
                    centerLabel={`${conf.high + conf.medium + conf.low}`}
                    centerSub="items"
                  />
                )}
              </div>
            </Card>
            <Card>
              <CardHead title="Never revised" hint="completed units outside cycle" />
              <div className="card-pad" style={{ paddingTop: 10 }}>
                <p className="small soft">Completed units awaiting R1: <b style={{ color: 'var(--text)' }}>{q.notStarted}</b></p>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === 'log' && (
        <Card>
          <CardHead title="Revision log" hint={`last ${logs.length}`} />
          <div className="card-pad" style={{ paddingTop: 6 }}>
            {logs.length === 0 ? (
              <Empty icon="↻" title="No revisions logged yet" />
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Item</th><th>R</th><th>Confidence</th><th>When</th></tr></thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id}>
                        <td style={{ fontWeight: 600 }}>{itemTitle(l.itemId, l.itemType)}</td>
                        <td><RChip count={l.revisionNumber} /></td>
                        <td><span className={`conf-dot c${l.confidence}`} /> {['', 'Low', 'Medium', 'High'][l.confidence]}</td>
                        <td className="num muted small">{new Date(l.revisedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === 'method' && (
        <Card className="card-pad">
          <h2 style={{ marginBottom: 8 }}>The R1–R5 Spaced Repetition Schedule</h2>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Pass</th><th>Base gap</th><th>Low</th><th>Medium</th><th>High</th></tr></thead>
              <tbody>
                <tr><td><RChip count={1} /></td><td>3d</td><td>1d</td><td>3d</td><td>4d</td></tr>
                <tr><td><RChip count={2} /></td><td>7d</td><td>3d</td><td>7d</td><td>10d</td></tr>
                <tr><td><RChip count={3} /></td><td>21d</td><td>10d</td><td>21d</td><td>31d</td></tr>
                <tr><td><RChip count={4} /></td><td>45d</td><td>22d</td><td>45d</td><td>67d</td></tr>
                <tr><td><RChip count={5} /></td><td>45d</td><td colSpan={3} className="muted">Mastered maintenance</td></tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {revItem && <ReviseModal item={revItem} onClose={() => setRevItem(null)} />}
    </>
  );
}

export function pathLabel(itemId: string, type: 'subtopic' | 'topic' | 'chapter'): string {
  const path = syllabus.pathOf(itemId, type);
  return [path.paper?.title, path.subject?.title, path.chapter?.title, path.topic?.title].filter(Boolean).join(' › ');
}

function QueueList({
  title,
  items,
  onRevise,
  titleFor,
  emptyText,
}: {
  title: string;
  items: ItemProgress[];
  emptyText: string;
  onRevise: (i: { id: string; type: string; title: string }) => void;
  titleFor: (p: ItemProgress) => { title: string; type: string; path: string };
}) {
  return (
    <Card>
      <div className="card-head"><h3>{title}</h3><span className="hint">{items.length}</span></div>
      <div className="card-pad" style={{ paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 7 }}>
        {items.length === 0 && <p className="small muted">{emptyText}</p>}
        {items.slice(0, 40).map((p) => {
          const t = titleFor(p);
          return (
            <div key={p.itemId} className="row" style={{ gap: 10 }}>
              <RChip count={p.revisionCount} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="small" style={{ fontWeight: 650, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</div>
                <div className="tiny muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.path}</div>
              </div>
              <span className={`chip ${p.nextRevisionAt && todayKey(new Date(p.nextRevisionAt)) < todayKey() ? 'bad' : 'geo'}`}>
                {p.nextRevisionAt ? relDay(todayKey(new Date(p.nextRevisionAt))) : '—'}
              </span>
              <button className="btn sm geo" onClick={() => onRevise({ id: p.itemId, type: t.type, title: t.title })}>Revise</button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
