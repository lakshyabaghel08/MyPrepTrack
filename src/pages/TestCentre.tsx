import { useMemo, useState } from 'react';
import { resolveMppscMarkingScheme, describeScheme } from '../mppsc/marking';
import { buildAttemptSummary } from '../mppsc/select';
import { usePractice } from '../store/practiceStore';
import { useStore } from '../store/store';
import type { BankPaper } from '../types';
import { Card, CardHead, Empty, Field, Modal } from '../ui/components';
import { navigate } from '../ui/router';
import { useToast } from '../ui/toast';

export function TestCentre() {
  const { db } = useStore();
  const { ready, papers, questionIndex, tests, attempts, activeBankExam, setActiveBankExam, startPracticeTest, abandonTest } = usePractice();
  const { push } = useToast();
  const [yearFilter, setYearFilter] = useState('all');
  const [onlyUnfinished, setOnlyUnfinished] = useState(false);
  const [customPaper, setCustomPaper] = useState<BankPaper | null>(null);
  const [feedbackMode, setFeedbackMode] = useState<'exam' | 'learning'>(db.settings.practice.feedbackMode);
  const [duration, setDuration] = useState('120');
  const [randomizeOptions, setRandomizeOptions] = useState(false);

  const attemptSummary = useMemo(() => buildAttemptSummary(attempts), [attempts]);
  const unfinished = useMemo(() => tests.filter((t) => t.status === 'in_progress' || t.status === 'paused'), [tests]);
  const submitted = useMemo(() => tests.filter((t) => t.status === 'submitted').slice(0, 12), [tests]);

  const paperRows = useMemo(() => {
    const list = Array.from(papers.values()).filter((p) => !p.is_demonstration);
    return list
      .filter((p) => (yearFilter === 'all' ? true : String(p.year ?? '') === yearFilter))
      .map((p) => {
        const qIds = (p.question_order || []).filter((id) => questionIndex.has(id));
        const attempted = qIds.filter((id) => attemptSummary.get(id)?.attempts).length;
        const pct = qIds.length ? Math.round((attempted / qIds.length) * 100) : 0;
        return { paper: p, qIds, attempted, pct };
      })
      .filter((r) => (!onlyUnfinished ? true : r.attempted < r.qIds.length))
      .sort((a, b) => (b.paper.year ?? 0) - (a.paper.year ?? 0) || a.paper.paper_id.localeCompare(b.paper.paper_id));
  }, [papers, questionIndex, attemptSummary, yearFilter, onlyUnfinished]);

  const years = useMemo(
    () => Array.from(new Set(Array.from(papers.values()).map((p) => p.year).filter(Boolean))).sort((a, b) => Number(b) - Number(a)),
    [papers],
  );

  const launchAuthentic = async (p: BankPaper, qIds: string[]) => {
    if (!qIds.length) { push('No questions available in this paper.', 'bad'); return; }
    const metas = qIds.map((id) => questionIndex.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    const test = await startPracticeTest({
      kind: 'pyq_full',
      label: `${p.paper_name || p.paper_id}${p.year ? ` (${p.year})` : ''}`,
      paper: p,
      questionIds: qIds,
      questionMetas: metas,
      orderSource: 'authentic_paper',
      config: { feedbackMode: 'exam', randomizeOptions: false },
    });
    navigate(`/runner/${encodeURIComponent(test.id)}`);
  };

  const launchCustomPaper = async () => {
    if (!customPaper) return;
    const qIds = (customPaper.question_order || []).filter((id) => questionIndex.has(id));
    const metas = qIds.map((id) => questionIndex.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    const test = await startPracticeTest({
      kind: 'pyq_full',
      label: `${customPaper.paper_name || customPaper.paper_id} (Custom)`,
      paper: customPaper,
      questionIds: qIds,
      questionMetas: metas,
      orderSource: 'authentic_paper',
      config: {
        feedbackMode,
        durationMinutes: duration ? Number(duration) : null,
        randomizeOptions,
      },
    });
    setCustomPaper(null);
    navigate(`/runner/${encodeURIComponent(test.id)}`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>PYQ Test Centre ({activeBankExam.toUpperCase()})</h1>
          <div className="sub">
            {papers.size} papers · {questionIndex.size} questions · Separate {activeBankExam.toUpperCase()} question bank
          </div>
        </div>
        <div className="page-actions">
          <div className="seg">
            <button className={activeBankExam === 'mppsc' ? 'active' : ''} onClick={() => setActiveBankExam('mppsc')}>MPPSC Bank</button>
            <button className={activeBankExam === 'upsc' ? 'active' : ''} onClick={() => setActiveBankExam('upsc')}>UPSC Bank</button>
          </div>
          <button className="btn" onClick={() => navigate('/topic')}>🎯 Topic Builder</button>
          <button className="btn primary" onClick={() => navigate('/smart')}>✦ Smart Practice</button>
        </div>
      </div>

      {unfinished.length > 0 && (
        <Card className="card-pad" style={{ marginBottom: 14, borderColor: 'var(--warn)', background: 'var(--warn-soft)' }}>
          <div className="row wrap" style={{ justifyContent: 'space-between' }}>
            <div>
              <b>Unfinished Test Sessions ({unfinished.length})</b>
              <div className="tiny soft">{unfinished[0].label} · {Object.keys(unfinished[0].responses || {}).length}/{unfinished[0].question_ids.length} answered</div>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn sm primary" onClick={() => navigate(`/runner/${encodeURIComponent(unfinished[0].id)}`)}>▶ Resume latest</button>
              <button className="btn sm bad" onClick={() => void abandonTest(unfinished[0])}>Discard</button>
            </div>
          </div>
        </Card>
      )}

      <div className="filters">
        <select className="input input-sm" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
          <option value="all">All years</option>
          {years.map((y) => <option key={String(y)} value={String(y)}>{String(y)}</option>)}
        </select>
        <label className="checkbox-row">
          <input type="checkbox" checked={onlyUnfinished} onChange={(e) => setOnlyUnfinished(e.target.checked)} />
          Hide 100% covered papers
        </label>
      </div>

      {!ready ? (
        <Card className="card-pad"><div className="small muted">Loading question bank…</div></Card>
      ) : paperRows.length === 0 ? (
        <Card>
          <Empty
            icon="📝"
            title={`No ${activeBankExam.toUpperCase()} papers loaded yet`}
            hint={activeBankExam === 'upsc' ? 'Import a UPSC PYQ JSON bank in Question Bank Manager, or log UPSC mocks in Mock Test Log.' : 'Import a question bank in Question Bank Manager.'}
            action={<button className="btn primary" onClick={() => navigate('/bank')}>Open Question Bank</button>}
          />
        </Card>
      ) : (
        <Card style={{ marginBottom: 16 }}>
          <CardHead title="Available Question Papers" hint={`${paperRows.length} papers`} />
          <div className="card-pad" style={{ paddingTop: 6 }}>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr><th>Paper</th><th className="num">Year</th><th className="num">Questions</th><th className="num">Coverage</th><th>Rules</th><th></th></tr>
                </thead>
                <tbody>
                  {paperRows.map(({ paper, qIds, attempted, pct }) => {
                    const scheme = resolveMppscMarkingScheme(paper);
                    const ruleText = scheme
                      ? `+${scheme.marks_per_correct} / −${scheme.negative_marks_per_incorrect}`
                      : paper.scoring?.rules_known
                        ? `+${paper.scoring.marks_per_correct} / −${paper.scoring.negative_marks_per_incorrect || 0}`
                        : 'Configure';
                    return (
                      <tr key={paper.paper_id}>
                        <td>
                          <div style={{ fontWeight: 650 }}>{paper.paper_name || paper.paper_id}</div>
                          <div className="tiny muted">{paper.exam || activeBankExam.toUpperCase()}</div>
                        </td>
                        <td className="num">{paper.year ?? '—'}</td>
                        <td className="num">{qIds.length}</td>
                        <td className="num">
                          <span>{attempted}/{qIds.length} ({pct}%)</span>
                          <div className="bar thin" style={{ width: 70, marginTop: 3 }}><div style={{ width: `${pct}%` }} /></div>
                        </td>
                        <td><span className="chip" title={describeScheme(scheme) || ''}>{ruleText}</span></td>
                        <td>
                          <div className="actions">
                            <button className="btn xs primary" onClick={() => void launchAuthentic(paper, qIds)}>Start Exam</button>
                            <button
                              className="btn xs"
                              onClick={() => {
                                setCustomPaper(paper);
                                setDuration(String(paper.duration_minutes ?? 120));
                              }}
                            >
                              Custom
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}

      {submitted.length > 0 && (
        <Card>
          <CardHead title="Recent Submitted Tests" hint={`last ${submitted.length}`} />
          <div className="card-pad" style={{ paddingTop: 6 }}>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Test</th><th>Kind</th><th className="num">Score</th><th className="num">Accuracy</th><th>Submitted</th><th></th></tr></thead>
                <tbody>
                  {submitted.map((t) => (
                    <tr key={t.id}>
                      <td style={{ fontWeight: 600 }}>{t.label}</td>
                      <td><span className="chip">{t.kind}</span></td>
                      <td className="num" style={{ fontWeight: 800 }}>
                        {t.result ? `${t.result.score}/${t.result.max_marks}` : '—'}
                      </td>
                      <td className="num">{t.result?.accuracy != null ? `${Math.round(t.result.accuracy * 100)}%` : '—'}</td>
                      <td className="num muted tiny">{t.submitted_at ? new Date(t.submitted_at).toLocaleDateString('en-IN') : '—'}</td>
                      <td>
                        <div className="actions">
                          <button className="btn xs" onClick={() => navigate(`/report/${encodeURIComponent(t.id)}`)}>View Report</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(customPaper)}
        onClose={() => setCustomPaper(null)}
        title={`Configure: ${customPaper?.paper_name || customPaper?.paper_id || ''}`}
        footer={
          <>
            <button className="btn ghost" onClick={() => setCustomPaper(null)}>Cancel</button>
            <button className="btn primary" onClick={() => void launchCustomPaper()}>Start Test</button>
          </>
        }
      >
        <div className="form-grid">
          <Field label="Mode">
            <select className="input" value={feedbackMode} onChange={(e) => setFeedbackMode(e.target.value as 'exam' | 'learning')}>
              <option value="exam">Exam simulation (reveal on submit)</option>
              <option value="learning">Learning mode (reveal immediately)</option>
            </select>
          </Field>
          <Field label="Time limit (minutes, blank = untimed)">
            <input type="number" className="input" value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
        </div>
        <label className="checkbox-row">
          <input type="checkbox" checked={randomizeOptions} onChange={(e) => setRandomizeOptions(e.target.checked)} />
          Shuffle options (matching questions stay fixed)
        </label>
      </Modal>
    </>
  );
}
