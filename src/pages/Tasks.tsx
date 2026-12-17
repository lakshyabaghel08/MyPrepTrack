import { useMemo, useRef, useState } from 'react';
import { syllabus } from '../data/syllabus';
import { addDays, dateFromKey, fmtTime, formatDateLong, todayKey } from '../lib/date';
import { parseQuickTasks } from '../lib/tasks';
import { useStore } from '../store/store';
import type { Priority, Task } from '../types';
import { Card, Confirm, Empty, Field, Modal } from '../ui/components';
import { useToast } from '../ui/toast';

const SUBJECT_MAPPINGS = ['Prelims GS1', 'CSAT', 'GS-I', 'GS-II', 'GS-III', 'GS-IV', 'Essay', 'Optional', 'MPPSC Prelims', 'MPPSC Mains', 'Current Affairs'];
const PRIORITY_CHIPS: { value: Priority; label: string }[] = [
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'normal', label: 'Normal' },
  { value: 'low', label: 'Low' },
];

export function Tasks() {
  const { db, addTask, addTasks, updateTask, toggleTask, deleteTask } = useStore();
  const { push } = useToast();
  const [date, setDate] = useState(todayKey());
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [quick, setQuick] = useState('');
  const quickAddLock = useRef(false);

  const dayTasks = useMemo(() => db.tasks.filter((t) => t.deadline === date), [db.tasks, date]);
  const scheduled = dayTasks.filter((t) => t.startTime && t.status !== 'completed').sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));
  const anytime = dayTasks.filter((t) => !t.startTime && t.status !== 'completed');
  const done = dayTasks.filter((t) => t.status === 'completed');
  const overdueElsewhere = db.tasks.filter((t) => t.status !== 'completed' && t.deadline < date);

  const weekStrip = useMemo(() => {
    const start = addDays(date, -((dateFromKey(date).getDay() + 7 - 1) % 7));
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [date]);

  const addQuick = () => {
    if (quickAddLock.current) return;
    const names = parseQuickTasks(quick);
    if (!names.length) return;
    quickAddLock.current = true;
    addTasks(names.map((name) => ({ name, deadline: date, subjectMapping: guessMapping(name) })));
    setQuick('');
    push(`${names.length} task${names.length === 1 ? '' : 's'} added`, 'ok');
    window.setTimeout(() => { quickAddLock.current = false; }, 0);
  };

  const toggleDone = (t: Task) => {
    toggleTask(t.id, t.status !== 'completed');
    if (t.status !== 'completed') push('Task completed', 'ok');
  };

  const progressPct = dayTasks.length ? Math.round((done.length / dayTasks.length) * 100) : 0;

  return (
    <>
      <div className="page-head planner-head">
        <div>
          <h1>Daily Planner</h1>
          <div className="sub">{formatDateLong(date)} · {dayTasks.length} tasks · {done.length} done · {progressPct}%</div>
        </div>
        <div className="page-actions">
          <button className="btn" onClick={() => setDate(addDays(date, -1))}>‹</button>
          <input type="date" className="input input-sm" value={date} onChange={(e) => setDate(e.target.value || todayKey())} />
          <button className="btn" onClick={() => setDate(addDays(date, 1))}>›</button>
          <button className="btn" onClick={() => setDate(todayKey())}>Today</button>
          <button className="btn primary" onClick={() => setShowAdd(true)}>+ New task</button>
        </div>
      </div>

      <div className="planner-week-strip">
        {weekStrip.map((d) => {
          const count = db.tasks.filter((t) => t.deadline === d && t.status !== 'completed').length;
          const isSel = d === date;
          const isToday = d === todayKey();
          const dw = dateFromKey(d).toLocaleDateString('en-IN', { weekday: 'short' });
          return (
            <button key={d} onClick={() => setDate(d)} className={`planner-day ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''}`}>
              <div className="tiny" style={{ fontWeight: 700, color: isSel ? 'var(--accent)' : 'var(--text-faint)' }}>{dw}</div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{dateFromKey(d).getDate()}</div>
              <div className="tiny muted">{count ? `${count} due` : '—'}</div>
            </button>
          );
        })}
      </div>

      <div className="grid planner-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Card>
            <div className="card-head"><h3>☰ My Tasks</h3><span className="hint">{anytime.length} pending</span></div>
            <div className="card-pad" style={{ paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {anytime.length === 0 && <Empty icon="✓" title="No pending tasks" hint="Add one on the right or pick a template" />}
              {anytime.map((t) => <TaskRow key={t.id} t={t} onToggle={() => toggleDone(t)} onEdit={() => setEditing(t)} onDelete={() => setDeleting(t)} />)}
            </div>
          </Card>

          {overdueElsewhere.length > 0 && (
            <Card className="card-pad" style={{ borderColor: 'var(--bad)', background: 'var(--bad-soft)' }}>
              <div className="row wrap">
                <b style={{ color: 'var(--bad)' }}>⏰ {overdueElsewhere.length} overdue task{overdueElsewhere.length > 1 ? 's' : ''}</b>
                <span className="small soft grow">Carry them forward to today.</span>
                <button className="btn sm" onClick={() => {
                  overdueElsewhere.forEach((t) => updateTask(t.id, { deadline: date }));
                  push('Overdue tasks moved to today', 'ok');
                }}>Reschedule all</button>
              </div>
            </Card>
          )}

          {scheduled.length > 0 && (
            <Card>
              <div className="card-head"><h3>◷ Time blocks</h3><span className="hint">{scheduled.length} scheduled</span></div>
              <div className="card-pad" style={{ paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {scheduled.map((t) => <TaskRow key={t.id} t={t} onToggle={() => toggleDone(t)} onEdit={() => setEditing(t)} onDelete={() => setDeleting(t)} showTime />)}
              </div>
            </Card>
          )}

          {done.length > 0 && (
            <Card>
              <div className="card-head"><h3>✓ Completed</h3><span className="hint">{done.length} done</span></div>
              <div className="card-pad" style={{ paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {done.map((t) => <TaskRow key={t.id} t={t} onToggle={() => toggleDone(t)} onEdit={() => setEditing(t)} onDelete={() => setDeleting(t)} />)}
              </div>
            </Card>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Card className="card-pad planner-quick-add">
            <div className="quick-add-heading">
              <div><b>Quick Add</b><span>One task per line</span></div>
              <span className="kbd">Ctrl ↵</span>
            </div>
            <div className="quick-add-input">
              <textarea
                className="input"
                rows={3}
                placeholder={`Add tasks for ${formatDateLong(date)}…`}
                value={quick}
                onChange={(e) => setQuick(e.target.value)}
                onKeyDown={(e) => {
                  const submitShortcut = e.key === 'Enter' && (e.ctrlKey || e.metaKey || (!e.shiftKey && !quick.includes('\n')));
                  if (submitShortcut) { e.preventDefault(); addQuick(); }
                }}
              />
              <button className="btn primary" onClick={addQuick}>Add</button>
            </div>
            <div className="row wrap" style={{ marginTop: 10, gap: 6 }}>
              <span className="tiny muted">Templates:</span>
              {['📰 Newspaper + notes (60m)', '✍️ 2 answers (45m)', '↻ Revision hour (60m)', '📝 MPPSC PYQ drill (45m)', '🗺 Map practice (20m)'].map((tpl) => (
                <button key={tpl} className="chip click" onClick={() => addTask({ name: tpl.replace(/^[^ ]+ /, ''), deadline: date, subjectMapping: guessMapping(tpl), estimateMin: Number(tpl.match(/\((\d+)m\)/)?.[1] ?? 0) || null })}>{tpl}</button>
              ))}
            </div>
          </Card>

          <Card>
            <div className="card-head"><h3>◎ Day summary</h3></div>
            <div className="card-pad" style={{ paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div className="row small" style={{ justifyContent: 'space-between' }}><span className="soft">Planned minutes</span><b className="mono">{dayTasks.reduce((a, t) => a + (t.estimateMin ?? 0), 0)}</b></div>
              <div className="row small" style={{ justifyContent: 'space-between' }}><span className="soft">Scheduled blocks</span><b className="mono">{scheduled.length}</b></div>
              <div className="row small" style={{ justifyContent: 'space-between' }}><span className="soft">Completion</span><b className="mono">{progressPct}%</b></div>
              <div className="bar ok"><div style={{ width: `${progressPct}%` }} /></div>
            </div>
          </Card>
        </div>
      </div>

      <TaskForm open={showAdd} onClose={() => setShowAdd(false)} defaultDeadline={date} />
      {editing && <TaskForm open editing={editing} onClose={() => setEditing(null)} defaultDeadline={editing.deadline} />}
      <Confirm open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && deleteTask(deleting.id)} title="Delete task?" body={`"${deleting?.name}" will be removed permanently.`} />
    </>
  );
}

function TaskRow({ t, onToggle, onEdit, onDelete, showTime }: { t: Task; onToggle: () => void; onEdit: () => void; onDelete: () => void; showTime?: boolean }) {
  const done = t.status === 'completed';
  const prioChip = t.priority === 'critical' ? <span className="chip bad">critical</span> : t.priority === 'high' ? <span className="chip warn">high</span> : null;
  return (
    <div className={`task-item ${done ? 'done' : ''}`}>
      <button className="tick" onClick={onToggle} title={done ? 'Mark pending' : 'Mark done'}>✓</button>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 8 }}>
          {showTime && t.startTime && <span className="tiny mono" style={{ color: 'var(--accent)', fontWeight: 700, flexShrink: 0 }}>{fmtTime(t.startTime)}{t.endTime ? `–${fmtTime(t.endTime)}` : ''}</span>}
          <span className="t-name">{t.name}</span>
        </div>
        <div className="t-meta">
          {t.subjectMapping && <span className="chip accent">{t.subjectMapping}</span>}
          {t.studyStage !== 'R0' && <span className="chip geo">{t.studyStage}</span>}
          {t.estimateMin ? <span className="chip">{t.estimateMin}m</span> : null}
          {prioChip}
        </div>
      </div>
      <div className="t-actions">
        <button className="icon-btn" style={{ width: 28, height: 28, fontSize: 13 }} title="Edit" onClick={onEdit}>✎</button>
        <button className="icon-btn" style={{ width: 28, height: 28, fontSize: 13 }} title="Delete" onClick={onDelete}>🗑</button>
      </div>
    </div>
  );
}

function guessMapping(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('mppsc')) return 'MPPSC Prelims';
  if (n.includes('newspaper') || n.includes('current')) return 'Current Affairs';
  if (n.includes('csat') || n.includes('aptitude')) return 'CSAT';
  if (n.includes('answer') || n.includes('essay') || n.includes('mains')) return 'GS-I';
  if (n.includes('map') || n.includes('geo')) return 'Optional';
  return 'Prelims GS1';
}

export function TaskForm({ open, onClose, editing, defaultDeadline }: { open: boolean; onClose: () => void; editing?: Task | null; defaultDeadline: string }) {
  const { addTask, updateTask } = useStore();
  const { push } = useToast();
  const [name, setName] = useState(editing?.name ?? '');
  const [subjectMapping, setSubjectMapping] = useState(editing?.subjectMapping ?? 'Prelims GS1');
  const [deadline, setDeadline] = useState(editing?.deadline ?? defaultDeadline);
  const [startTime, setStartTime] = useState(editing?.startTime ?? '');
  const [endTime, setEndTime] = useState(editing?.endTime ?? '');
  const [estimate, setEstimate] = useState(editing?.estimateMin ? String(editing.estimateMin) : '');
  const [priority, setPriority] = useState<Priority>(editing?.priority ?? 'normal');
  const [stage, setStage] = useState(editing?.studyStage ?? 'R0');
  const [source, setSource] = useState(editing?.source ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [isEvent, setIsEvent] = useState(editing?.isEvent ?? false);
  const [topicQuery, setTopicQuery] = useState('');
  const [linkedTopicId, setLinkedTopicId] = useState(editing?.linkedTopicId ?? null);

  const topicMatches = useMemo(() => {
    const q = topicQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return syllabus.topics.filter((t) => t.title.toLowerCase().includes(q)).slice(0, 6);
  }, [topicQuery]);

  const submit = () => {
    if (!name.trim()) { push('Task name is required', 'bad'); return; }
    const payload = {
      name: name.trim(), subjectMapping, deadline, startTime: startTime || null, endTime: endTime || null,
      estimateMin: estimate ? Number(estimate) : null, priority, studyStage: stage as Task['studyStage'],
      source: source || null, notes, isEvent, linkedTopicId, linkedSubtopicId: null,
    };
    if (editing) { updateTask(editing.id, payload); push('Task updated', 'ok'); }
    else { addTask(payload); push('Task added', 'ok'); }
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit task' : 'New task'} wide footer={
      <>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={submit}>{editing ? 'Save changes' : 'Add task'}</button>
      </>
    }>
      <Field label="What needs to be done?"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      <div className="form-grid">
        <Field label="Subject mapping">
          <select className="input" value={subjectMapping} onChange={(e) => setSubjectMapping(e.target.value)}>
            {SUBJECT_MAPPINGS.map((m) => <option key={m}>{m}</option>)}
          </select>
        </Field>
        <Field label="Study stage">
          <select className="input" value={stage} onChange={(e) => setStage(e.target.value as Task['studyStage'])}>
            {['R0', 'R1', 'R2', 'R3', 'R4', 'R5'].map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
        <Field label="Deadline"><input type="date" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
        <Field label="Priority">
          <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            {PRIORITY_CHIPS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </Field>
        <Field label="Start time"><input type="time" className="input" value={startTime} onChange={(e) => setStartTime(e.target.value)} /></Field>
        <Field label="End time"><input type="time" className="input" value={endTime} onChange={(e) => setEndTime(e.target.value)} /></Field>
        <Field label="Estimate (min)"><input type="number" min={0} step={5} className="input" value={estimate} onChange={(e) => setEstimate(e.target.value)} /></Field>
        <Field label="Source"><input className="input" value={source} onChange={(e) => setSource(e.target.value)} /></Field>
      </div>
      <Field label="Link to UPSC syllabus topic (optional)">
        <input className="input" value={topicQuery} onChange={(e) => setTopicQuery(e.target.value)} placeholder="Search topics…" />
      </Field>
      {topicMatches.length > 0 && (
        <div className="row wrap" style={{ gap: 6 }}>
          {topicMatches.map((t) => (
            <button key={t.id} className={`chip click ${linkedTopicId === t.id ? 'geo' : ''}`} onClick={() => { setLinkedTopicId(t.id); setTopicQuery(t.title); }}>
              {t.title}
            </button>
          ))}
        </div>
      )}
      <label className="checkbox-row"><input type="checkbox" checked={isEvent} onChange={(e) => setIsEvent(e.target.checked)} /> Calendar event</label>
      <Field label="Notes"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </Modal>
  );
}
