import { useEffect, useMemo, useState } from 'react';
import { SUBJECT_ORDER, UPSC_DEFAULT_SCORING } from '../mppsc/constants';
import { arrangeForPaper, buildAttemptSummary, filterMetas, selectQuestions } from '../mppsc/select';
import { usePractice } from '../store/practiceStore';
import { useStore } from '../store/store';
import { Card, CardHead, Field } from '../ui/components';
import { navigate, useRoute } from '../ui/router';
import { useToast } from '../ui/toast';

export function TopicPractice() {
  const [, , parsed] = useRoute();
  const { db } = useStore();
  const { questionIndex, attempts, activeBankExam, startPracticeTest } = usePractice();
  const { push } = useToast();

  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [attemptState, setAttemptState] = useState('any');
  const [year, setYear] = useState('all');
  const [qType, setQType] = useState('all');
  const [search, setSearch] = useState('');
  const [count, setCount] = useState<number>(20);
  const [strategy, setStrategy] = useState<'random' | 'least-attempted' | 'weakest-first'>('random');
  const [shuffleOrder, setShuffleOrder] = useState(true);
  const [feedbackMode, setFeedbackMode] = useState<'exam' | 'learning'>(db.settings.practice.feedbackMode);
  const [timed, setTimed] = useState(true);
  const [onlyWithExp, setOnlyWithExp] = useState(false);

  // Handle deep-link `/topic/<subject>||<topic>`
  useEffect(() => {
    if (!parsed.param) return;
    const [s, t] = parsed.param.split('||');
    if (s) setSelectedSubjects([s]);
    if (s && t) setSelectedTopics([`${s}||${t}`]);
  }, [parsed.param]);

  const attemptSummary = useMemo(() => buildAttemptSummary(attempts), [attempts]);
  const allMetas = useMemo(() => Array.from(questionIndex.values()), [questionIndex]);

  const subjectsTree = useMemo(() => {
    const map = new Map<string, { total: number; topics: Map<string, number> }>();
    for (const m of allMetas) {
      const s = m.subject || 'Unclassified';
      if (!map.has(s)) map.set(s, { total: 0, topics: new Map() });
      const entry = map.get(s)!;
      entry.total += 1;
      const t = m.topic || 'General';
      entry.topics.set(t, (entry.topics.get(t) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => {
      const ia = SUBJECT_ORDER.indexOf(a[0]);
      const ib = SUBJECT_ORDER.indexOf(b[0]);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return b[1].total - a[1].total;
    });
  }, [allMetas]);

  const years = useMemo(
    () => Array.from(new Set(allMetas.map((m) => m.year).filter(Boolean))).sort((a, b) => Number(b) - Number(a)),
    [allMetas],
  );

  const matching = useMemo(
    () =>
      filterMetas(
        allMetas,
        {
          subjects: selectedSubjects,
          topics: selectedTopics,
          attemptState,
          year,
          questionType: qType,
          search,
          excludeDemonstration: true,
          onlyWithExplanation: onlyWithExp,
        },
        attemptSummary,
      ),
    [allMetas, selectedSubjects, selectedTopics, attemptState, year, qType, search, onlyWithExp, attemptSummary],
  );

  const toggleSubject = (s: string) =>
    setSelectedSubjects((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  const toggleTopic = (k: string) =>
    setSelectedTopics((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));

  const launch = async () => {
    if (!matching.length) {
      push('No questions match your current filters.', 'bad');
      return;
    }
    const targetCount = count === 0 ? matching.length : Math.min(count, matching.length);
    const { selected, notes } = selectQuestions(matching, {
      count: targetCount,
      strategy,
      attemptSummary,
      repeatPolicy: db.settings.practice.repeatPolicy,
    });
    const ordered = shuffleOrder ? selected : arrangeForPaper(selected);
    const scoringDefaults = activeBankExam === 'upsc' ? UPSC_DEFAULT_SCORING : db.settings.practice.defaultScoring;
    const label = selectedSubjects.length === 1
      ? `${selectedSubjects[0]} Practice`
      : selectedSubjects.length > 1
        ? `${selectedSubjects.length} Subjects Practice`
        : 'Custom Practice';
    const test = await startPracticeTest({
      kind: selectedSubjects.length || selectedTopics.length ? 'topic' : 'custom',
      label,
      questionIds: ordered.map((m) => m.id),
      questionMetas: ordered,
      selectionNotes: notes,
      orderSource: shuffleOrder ? strategy : 'paper_order',
      config: {
        feedbackMode,
        durationMinutes: timed ? Math.max(10, Math.round(ordered.length * 1.2)) : null,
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
          <h1>Topic & Custom Practice ({activeBankExam.toUpperCase()})</h1>
          <div className="sub">{matching.length} matching questions out of {allMetas.length} available</div>
        </div>
        <div className="page-actions">
          {(selectedSubjects.length > 0 || selectedTopics.length > 0 || search) && (
            <button className="btn ghost" onClick={() => { setSelectedSubjects([]); setSelectedTopics([]); setSearch(''); }}>Clear filters</button>
          )}
          <button className="btn primary" onClick={() => void launch()} disabled={!matching.length}>
            Start Drill ({count === 0 ? matching.length : Math.min(count, matching.length)} Qs)
          </button>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.25fr 1fr' }}>
        <Card>
          <CardHead title="Subjects & Topics" hint="Pick any combination" />
          <div className="card-pad" style={{ paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 540, overflowY: 'auto' }}>
            {subjectsTree.map(([subj, info]) => {
              const checked = selectedSubjects.includes(subj);
              return (
                <div key={subj} className="subject-box">
                  <label className="checkbox-row" style={{ fontWeight: 700, color: 'var(--text)' }}>
                    <input type="checkbox" checked={checked} onChange={() => toggleSubject(subj)} />
                    <span className="grow">{subj}</span>
                    <span className="chip">{info.total}</span>
                  </label>
                  <div className="row wrap" style={{ gap: 6, marginTop: 6, paddingLeft: 24 }}>
                    {Array.from(info.topics.entries())
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 12)
                      .map(([top, cnt]) => {
                        const key = `${subj}||${top}`;
                        const active = selectedTopics.includes(key);
                        return (
                          <button
                            key={key}
                            className={`chip click ${active ? 'accent' : ''}`}
                            onClick={() => toggleTopic(key)}
                          >
                            {top} ({cnt})
                          </button>
                        );
                      })}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Card className="card-pad">
            <h3 style={{ marginBottom: 12 }}>Drill Configuration</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label="Question count">
                <div className="seg">
                  {[10, 20, 40, 0].map((n) => (
                    <button key={n} className={count === n ? 'active' : ''} onClick={() => setCount(n)}>
                      {n === 0 ? `All (${matching.length})` : `${n} Qs`}
                    </button>
                  ))}
                </div>
              </Field>
              <div className="form-grid">
                <Field label="Mode">
                  <select className="input" value={feedbackMode} onChange={(e) => setFeedbackMode(e.target.value as 'exam' | 'learning')}>
                    <option value="exam">Exam (reveal on submit)</option>
                    <option value="learning">Learning (instant answer)</option>
                  </select>
                </Field>
                <Field label="Selection strategy">
                  <select className="input" value={strategy} onChange={(e) => setStrategy(e.target.value as typeof strategy)}>
                    <option value="random">Balanced (unseen first)</option>
                    <option value="least-attempted">Least attempted</option>
                    <option value="weakest-first">Weakest first</option>
                  </select>
                </Field>
                <Field label="Attempt state">
                  <select className="input" value={attemptState} onChange={(e) => setAttemptState(e.target.value)}>
                    <option value="any">Any question</option>
                    <option value="unseen">Never attempted</option>
                    <option value="incorrect">Answered wrong before</option>
                    <option value="skipped">Skipped before</option>
                    <option value="flagged">Flagged before</option>
                  </select>
                </Field>
                <Field label="Year">
                  <select className="input" value={year} onChange={(e) => setYear(e.target.value)}>
                    <option value="all">All years</option>
                    {years.map((y) => <option key={String(y)} value={String(y)}>{String(y)}</option>)}
                  </select>
                </Field>
                <Field label="Question type">
                  <select className="input" value={qType} onChange={(e) => setQType(e.target.value)}>
                    <option value="all">All types</option>
                    <option value="single_correct">Single correct</option>
                    <option value="statement_based">Statement based</option>
                    <option value="matching">Matching</option>
                    <option value="assertion_reason">Assertion–reason</option>
                    <option value="multiple_correct">Multiple correct</option>
                  </select>
                </Field>
                <Field label="Search stems / topics">
                  <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Keyword…" />
                </Field>
              </div>
              <label className="checkbox-row">
                <input type="checkbox" checked={shuffleOrder} onChange={(e) => setShuffleOrder(e.target.checked)} />
                Shuffle question order (off = sort by year/paper)
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} />
                Timed session (1.2 min/question)
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={onlyWithExp} onChange={(e) => setOnlyWithExp(e.target.checked)} />
                Only questions with explanations
              </label>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
