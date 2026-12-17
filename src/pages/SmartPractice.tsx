import { useMemo, useState } from 'react';
import { UPSC_DEFAULT_SCORING } from '../mppsc/constants';
import { buildAttemptSummary, SMART_BUCKETS, smartPracticePlan } from '../mppsc/select';
import { usePractice } from '../store/practiceStore';
import { useStore } from '../store/store';
import { Card, CardHead, Field } from '../ui/components';
import { navigate } from '../ui/router';
import { useToast } from '../ui/toast';

export function SmartPractice() {
  const { db } = useStore();
  const { questionIndex, attempts, revisions, activeBankExam, startPracticeTest } = usePractice();
  const { push } = useToast();
  const [count, setCount] = useState(20);
  const [feedbackMode, setFeedbackMode] = useState<'exam' | 'learning'>(db.settings.practice.feedbackMode);
  const [respectCooldown, setRespectCooldown] = useState(true);

  const attemptSummary = useMemo(() => buildAttemptSummary(attempts), [attempts]);
  const metas = useMemo(() => Array.from(questionIndex.values()), [questionIndex]);

  const plan = useMemo(
    () =>
      smartPracticePlan({
        metas,
        attemptSummary,
        revisionRecords: revisions,
        count,
        respectCooldown,
        repeatPolicy: db.settings.practice.repeatPolicy,
      }),
    [metas, attemptSummary, revisions, count, respectCooldown, db.settings.practice.repeatPolicy],
  );

  const launch = async () => {
    if (!plan.selected.length) {
      push('No questions available for Smart Practice.', 'bad');
      return;
    }
    const scoringDefaults = activeBankExam === 'upsc' ? UPSC_DEFAULT_SCORING : db.settings.practice.defaultScoring;
    const test = await startPracticeTest({
      kind: 'smart',
      label: `Smart Practice (${plan.selected.length} Qs)`,
      questionIds: plan.selected.map((m) => m.id),
      questionMetas: plan.selected,
      selectionNotes: plan.notes,
      orderSource: 'smart_plan',
      config: {
        feedbackMode,
        durationMinutes: Math.max(10, Math.round(plan.selected.length * 1.2)),
        usePaperRules: false,
        scoring: {
          source: 'custom',
          marksPerCorrect: scoringDefaults.marksPerCorrect,
          negativeMarksPerIncorrect: scoringDefaults.negativeMarksPerIncorrect,
          negativeMarkingEnabled: scoringDefaults.negativeMarkingEnabled,
          marksForUnanswered: scoringDefaults.marksForUnanswered,
        },
      },
    });
    navigate(`/runner/${encodeURIComponent(test.id)}`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Smart Practice ({activeBankExam.toUpperCase()})</h1>
          <div className="sub">Deterministic 6-bucket weighted mix tailored to your due revisions, mistakes, and unseen coverage</div>
        </div>
        <button className="btn primary" onClick={() => void launch()} disabled={!plan.selected.length}>
          ✦ Start Smart Session ({plan.selected.length} Qs)
        </button>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1fr' }}>
        <Card>
          <CardHead title="6-Bucket Assembly Plan" hint={`${plan.selected.length} questions queued`} />
          <div className="card-pad" style={{ paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {plan.allocations.map((a) => {
              const b = SMART_BUCKETS.find((x) => x.id === a.id)!;
              const share = plan.selected.length ? Math.round((a.picked / plan.selected.length) * 100) : 0;
              return (
                <div key={a.id}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                    <span className="small" style={{ fontWeight: 700 }}>{a.label} ({Math.round(b.weight * 100)}% target)</span>
                    <span className="tiny mono muted">{a.picked} picked · {a.available} available</span>
                  </div>
                  <div className="bar thin"><div style={{ width: `${share}%`, background: 'var(--accent-strong)' }} /></div>
                  <div className="tiny muted" style={{ marginTop: 3 }}>{a.why}</div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="card-pad">
          <h3 style={{ marginBottom: 12 }}>Session Options</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Field label="Session size">
              <div className="seg">
                {[10, 20, 30, 50].map((n) => (
                  <button key={n} className={count === n ? 'active' : ''} onClick={() => setCount(n)}>{n} Qs</button>
                ))}
              </div>
            </Field>
            <Field label="Feedback mode">
              <select className="input" value={feedbackMode} onChange={(e) => setFeedbackMode(e.target.value as 'exam' | 'learning')}>
                <option value="exam">Exam simulation (reveal on submit)</option>
                <option value="learning">Learning mode (reveal immediately)</option>
              </select>
            </Field>
            <label className="checkbox-row">
              <input type="checkbox" checked={respectCooldown} onChange={(e) => setRespectCooldown(e.target.checked)} />
              Respect {db.settings.practice.repeatPolicy.cooldownDays}-day cooldown on recently attempted questions
            </label>
          </div>
        </Card>
      </div>
    </>
  );
}
