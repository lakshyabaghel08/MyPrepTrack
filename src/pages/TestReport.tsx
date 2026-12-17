import { useEffect, useMemo, useState } from 'react';
import { UPSC_DEFAULT_SCORING } from '../mppsc/constants';
import { displayVariant } from '../mppsc/schema';
import { loadPracticeTest } from '../mppsc/tests';
import { fmtDurationSec, fmtMarks, fmtPct, isDevanagari } from '../mppsc/util';
import { usePractice } from '../store/practiceStore';
import { useStore } from '../store/store';
import type { BankQuestion, PracticeTest } from '../types';
import { Card, CardHead } from '../ui/components';
import { navigate, useRoute } from '../ui/router';
import { useToast } from '../ui/toast';

export function TestReport() {
  const [, , parsed] = useRoute();
  const testId = parsed.param || '';
  const { db } = useStore();
  const { getQuestionsByIds, questionIndex, activeBankExam, startPracticeTest, addManualRevision } = usePractice();
  const { push } = useToast();

  const [test, setTest] = useState<PracticeTest | null>(null);
  const [questions, setQuestions] = useState<Map<string, BankQuestion>>(new Map());
  const [filter, setFilter] = useState<'all' | 'incorrect' | 'unanswered' | 'flagged' | 'correct'>('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const t = await loadPracticeTest(testId);
      if (!t || cancelled) return;
      const qMap = await getQuestionsByIds(t.question_ids);
      if (!cancelled) {
        setTest(t);
        setQuestions(qMap);
      }
    })();
    return () => { cancelled = true; };
  }, [testId, getQuestionsByIds]);

  const result = test?.result;

  const filteredRows = useMemo(() => {
    if (!result) return [];
    return result.per_question.filter((r) => {
      if (filter === 'incorrect') return r.outcome === 'incorrect';
      if (filter === 'unanswered') return r.outcome === 'unanswered';
      if (filter === 'flagged') return r.flagged;
      if (filter === 'correct') return r.outcome === 'correct';
      return true;
    });
  }, [result, filter]);

  if (!test || !result) {
    return (
      <Card className="card-pad">
        <div className="empty">
          <div className="title">Report not found or test not submitted</div>
          <button className="btn primary" onClick={() => navigate('/test-centre')}>Back to Test Centre</button>
        </div>
      </Card>
    );
  }

  const retrySubset = async (ids: string[], label: string) => {
    if (!ids.length) { push('No questions in that subset.', 'info'); return; }
    const metas = ids.map((id) => questionIndex.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    const scoringDefaults = activeBankExam === 'upsc' ? UPSC_DEFAULT_SCORING : db.settings.practice.defaultScoring;
    const t = await startPracticeTest({
      kind: 'mistake_retry',
      label,
      questionIds: ids,
      questionMetas: metas,
      config: {
        feedbackMode: 'learning',
        usePaperRules: false,
        scoring: { source: 'custom', ...scoringDefaults },
      },
    });
    navigate(`/runner/${encodeURIComponent(t.id)}`);
  };

  const wrongIds = result.per_question.filter((r) => r.outcome === 'incorrect').map((r) => r.question_id);
  const flaggedIds = result.per_question.filter((r) => r.flagged).map((r) => r.question_id);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{test.label} — Report</h1>
          <div className="sub">{result.rules_description || 'Test scorecard and question-by-question explanations'}</div>
        </div>
        <div className="page-actions">
          {wrongIds.length > 0 && (
            <button className="btn bad" onClick={() => void retrySubset(wrongIds, `Retry incorrect: ${test.label}`)}>
              Retry {wrongIds.length} Incorrect
            </button>
          )}
          {flaggedIds.length > 0 && (
            <button className="btn warn" onClick={() => void retrySubset(flaggedIds, `Review flagged: ${test.label}`)}>
              Retry {flaggedIds.length} Flagged
            </button>
          )}
          <button className="btn" onClick={() => navigate('/test-centre')}>Test Centre</button>
        </div>
      </div>

      <div className="grid cols-4" style={{ marginBottom: 14 }}>
        <Card className="stat-card">
          <div className="stat-value" style={{ color: 'var(--accent)' }}>{fmtMarks(result.score)} / {fmtMarks(result.max_marks)}</div>
          <div className="stat-label">Score</div>
          <div className="stat-extra">Negative: {fmtMarks(result.negative_marks_applied)}</div>
        </Card>
        <Card className="stat-card">
          <div className="stat-value" style={{ color: 'var(--ok)' }}>{fmtPct(result.accuracy)}</div>
          <div className="stat-label">Accuracy</div>
          <div className="stat-extra">{result.counts.correct} correct · {result.counts.incorrect} wrong</div>
        </Card>
        <Card className="stat-card">
          <div className="stat-value">{result.counts.attempted}/{result.counts.total}</div>
          <div className="stat-label">Attempted</div>
          <div className="stat-extra">{result.counts.unanswered} skipped · {result.counts.flagged} flagged</div>
        </Card>
        <Card className="stat-card">
          <div className="stat-value">{fmtDurationSec(test.elapsed_seconds)}</div>
          <div className="stat-label">Time Spent</div>
          <div className="stat-extra">{result.counts.lowConfidenceCorrect} low-conf correct</div>
        </Card>
      </div>

      <div className="grid cols-2" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Topic Breakdown" />
          <div className="card-pad" style={{ paddingTop: 6 }}>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Subject / Topic</th><th className="num">Correct</th><th className="num">Wrong</th><th className="num">Acc</th></tr></thead>
                <tbody>
                  {result.per_topic.slice(0, 12).map((t, i) => (
                    <tr key={i}>
                      <td><b>{t.subject}</b>{t.topic ? ` · ${t.topic}` : ''}</td>
                      <td className="num" style={{ color: 'var(--ok)' }}>{t.correct}</td>
                      <td className="num" style={{ color: 'var(--bad)' }}>{t.incorrect}</td>
                      <td className="num">{fmtPct(t.accuracy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>

        <Card>
          <CardHead title="Confidence vs Outcome" />
          <div className="card-pad" style={{ paddingTop: 6 }}>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Confidence</th><th className="num">Correct</th><th className="num">Incorrect</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {(['confident', 'unsure', 'guessed', 'none'] as const).map((lvl) => {
                    const row = result.confidence_matrix[lvl];
                    if (!row || row.total === 0) return null;
                    return (
                      <tr key={lvl}>
                        <td style={{ fontWeight: 650, textTransform: 'capitalize' }}>{lvl === 'none' ? 'Unmarked' : lvl}</td>
                        <td className="num" style={{ color: 'var(--ok)' }}>{row.correct}</td>
                        <td className="num" style={{ color: 'var(--bad)' }}>{row.incorrect}</td>
                        <td className="num">{row.total}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <CardHead
          title="Question-by-Question Review"
          hint={`${filteredRows.length} shown`}
          right={
            <div className="seg">
              {(['all', 'incorrect', 'unanswered', 'flagged', 'correct'] as const).map((f) => (
                <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
                  {f[0].toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
          }
        />
        <div className="card-pad" style={{ paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filteredRows.map((row, idx) => {
            const q = questions.get(row.question_id);
            const { variant } = q ? displayVariant(q, test.language) : { variant: null };
            const stemHindi = variant ? isDevanagari(variant.question_text) : false;
            return (
              <div key={row.question_id} className="review-item">
                <div className="row wrap" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <span className={`chip ${row.outcome === 'correct' ? 'ok' : row.outcome === 'incorrect' ? 'bad' : 'warn'}`}>
                      {row.outcome.toUpperCase()} ({fmtMarks(row.marks)})
                    </span>
                    <span className="chip">#{row.question_number ?? idx + 1}</span>
                    {row.subject && <span className="chip">{row.subject}</span>}
                    {row.topic && <span className="chip">{row.topic}</span>}
                    {row.disputed && <span className="chip warn">Disputed</span>}
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="tiny muted mono">{fmtDurationSec((row.time_spent_ms || 0) / 1000)}</span>
                    <button
                      className="btn xs"
                      onClick={() => {
                        void addManualRevision(row.question_id).then(() => push('Added to Question Revision queue', 'ok'));
                      }}
                    >
                      ↻ Add to revision
                    </button>
                  </div>
                </div>
                {variant && (
                  <div className={`small ${stemHindi ? 'deva' : ''}`} lang={stemHindi ? 'hi' : 'en'} style={{ fontWeight: 600, marginBottom: 8 }}>
                    {variant.question_text}
                  </div>
                )}
                <div className="tiny soft" style={{ marginBottom: 6 }}>
                  Your answer: <b>{row.selected.length ? row.selected.join(', ') : 'Unanswered'}</b> · Key ({row.answer_basis || 'supplied'}):{' '}
                  <b style={{ color: 'var(--ok)' }}>{row.answer?.join(', ') || 'None'}</b>
                  {row.verified_answer && row.supplied_answer && row.verified_answer.join(',') !== row.supplied_answer.join(',') && (
                    <span> · Supplied key: {row.supplied_answer.join(', ')}</span>
                  )}
                </div>
                {q?.explanation?.correct_reasoning && (
                  <div className="solution-box">
                    <p className="small soft">{q.explanation.correct_reasoning}</p>
                    {q.explanation.option_explanations?.length > 0 && (
                      <ul className="tiny soft" style={{ paddingLeft: 18, marginTop: 6 }}>
                        {q.explanation.option_explanations.map((oe, i) => (
                          <li key={i}>
                            <b>{oe.key}:</b> {oe.reason || oe.text}
                          </li>
                        ))}
                      </ul>
                    )}
                    {q.explanation.revision_takeaways?.length > 0 && (
                      <div className="tiny muted" style={{ marginTop: 6 }}>
                        <b>Takeaways:</b> {q.explanation.revision_takeaways.join(' · ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}
