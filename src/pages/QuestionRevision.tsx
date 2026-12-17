import { useMemo, useState } from 'react';
import { addDays, relDay, todayKey } from '../lib/date';
import { REVISION_SESSION_CAP, UPSC_DEFAULT_SCORING } from '../mppsc/constants';
import { bucketiseQuestionRevisions } from '../mppsc/revision';
import { usePractice } from '../store/practiceStore';
import { useStore } from '../store/store';
import { Card, CardHead, Empty } from '../ui/components';
import { navigate } from '../ui/router';
import { useToast } from '../ui/toast';

export function QuestionRevision() {
  const { db } = useStore();
  const {
    revisions,
    questionIndex,
    activeBankExam,
    startPracticeTest,
    markQuestionRevised,
    rescheduleRevision,
    removeRevision,
  } = usePractice();
  const { push } = useToast();
  const [tab, setTab] = useState<'due' | 'upcoming' | 'all'>('due');

  const valid = useMemo(() => revisions.filter((r) => questionIndex.has(r.question_id)), [revisions, questionIndex]);
  const buckets = useMemo(() => bucketiseQuestionRevisions(valid), [valid]);
  const dueQueue = useMemo(() => [...buckets.overdue, ...buckets.dueToday], [buckets]);

  const startSitting = async () => {
    const ids = dueQueue.slice(0, REVISION_SESSION_CAP).map((r) => r.question_id);
    if (!ids.length) return;
    const metas = ids.map((id) => questionIndex.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    const scoringDefaults = activeBankExam === 'upsc' ? UPSC_DEFAULT_SCORING : db.settings.practice.defaultScoring;
    const test = await startPracticeTest({
      kind: 'revision',
      label: `Adaptive Revision Sitting (${ids.length} Qs)`,
      questionIds: ids,
      questionMetas: metas,
      config: { feedbackMode: 'learning', usePaperRules: false, scoring: { source: 'custom', ...scoringDefaults } },
    });
    navigate(`/runner/${encodeURIComponent(test.id)}`);
  };

  const rows = tab === 'due' ? dueQueue : tab === 'upcoming' ? buckets.upcoming : valid;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Question Adaptive Revision ({activeBankExam.toUpperCase()})</h1>
          <div className="sub">6-level SM-2 queue (1d → 3d → 7d → 14d → 30d → 60d) driven by accuracy, confidence & speed</div>
        </div>
        <div className="page-actions">
          <div className="seg">
            <button className={tab === 'due' ? 'active' : ''} onClick={() => setTab('due')}>Due ({dueQueue.length})</button>
            <button className={tab === 'upcoming' ? 'active' : ''} onClick={() => setTab('upcoming')}>Upcoming ({buckets.upcoming.length})</button>
            <button className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>All ({valid.length})</button>
          </div>
          <button className="btn primary" disabled={!dueQueue.length} onClick={() => void startSitting()}>
            ↻ Start Due Sitting ({Math.min(REVISION_SESSION_CAP, dueQueue.length)} Qs)
          </button>
        </div>
      </div>

      <div className="grid cols-4" style={{ marginBottom: 14 }}>
        <Card className="stat-card"><div className="stat-value" style={{ color: 'var(--bad)' }}>{buckets.overdue.length}</div><div className="stat-label">Overdue</div></Card>
        <Card className="stat-card"><div className="stat-value" style={{ color: 'var(--warn)' }}>{buckets.dueToday.length}</div><div className="stat-label">Due Today</div></Card>
        <Card className="stat-card"><div className="stat-value" style={{ color: 'var(--ok)' }}>{valid.filter((r) => r.state === 'mastered').length}</div><div className="stat-label">Mastered (L4–6)</div></Card>
        <Card className="stat-card"><div className="stat-value">{valid.length}</div><div className="stat-label">Total Tracked</div></Card>
      </div>

      <Card>
        <CardHead title="Question Revision Queue" hint={`Showing ${Math.min(60, rows.length)} of ${rows.length}`} />
        <div className="card-pad" style={{ paddingTop: 10 }}>
          {rows.length === 0 ? (
            <Empty icon="↻" title="No questions in this view" hint="Attempt questions in tests or add them from a report." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {rows.slice(0, 60).map((r) => {
                const meta = questionIndex.get(r.question_id);
                return (
                  <div key={r.question_id} className="task-item">
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="small" style={{ fontWeight: 650 }}>{meta?.stemPreview || r.question_id}</div>
                      <div className="tiny muted" style={{ marginTop: 3 }}>{r.reason}</div>
                      <div className="t-meta">
                        <span className="chip accent">Level {r.level}/6 ({r.state})</span>
                        <span className={`chip ${r.next_due < todayKey() ? 'bad' : 'geo'}`}>{relDay(r.next_due)}</span>
                        {r.subject && <span className="chip">{r.subject}</span>}
                        {r.topic && <span className="chip">{r.topic}</span>}
                      </div>
                    </div>
                    <div className="row wrap" style={{ gap: 6, flexShrink: 0 }}>
                      <button className="btn xs ok" onClick={() => void markQuestionRevised(r.question_id, 'correct').then(() => push('Marked recalled', 'ok'))}>
                        Knew it
                      </button>
                      <button className="btn xs warn" onClick={() => void markQuestionRevised(r.question_id, 'incorrect').then(() => push('Reset to Level 1', 'info'))}>
                        Still unclear
                      </button>
                      <button className="btn xs" onClick={() => void rescheduleRevision(r.question_id, addDays(todayKey(), 3), 'snoozed +3d')}>
                        +3d
                      </button>
                      <button className="btn xs ghost" onClick={() => void removeRevision(r.question_id)}>✕</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </>
  );
}
