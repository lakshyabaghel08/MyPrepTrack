import { useCallback, useEffect, useRef, useState } from 'react';
import { fmtClock } from '../lib/date';
import { availableLanguages, displayVariant, isBilingual } from '../mppsc/schema';
import { evaluateResponse } from '../mppsc/scoring';
import { loadPracticeTest, optionOrderFor, testProgress } from '../mppsc/tests';
import { isDevanagari } from '../mppsc/util';
import { usePractice } from '../store/practiceStore';
import type { BankQuestion, PracticeConfidence, PracticeTest, QuestionResponse } from '../types';
import { Card, Modal } from '../ui/components';
import { navigate, useRoute } from '../ui/router';
import { useToast } from '../ui/toast';

export function TestRunner() {
  const [, , parsed] = useRoute();
  const testId = parsed.param || '';
  const { getQuestionsByIds, persistTest, finishPracticeTest } = usePractice();
  const { push } = useToast();

  const [test, setTest] = useState<PracticeTest | null>(null);
  const [questions, setQuestions] = useState<Map<string, BankQuestion>>(new Map());
  const [paletteFilter, setPaletteFilter] = useState<'all' | 'unanswered' | 'flagged' | 'answered'>('all');
  const [focusMode, setFocusMode] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  const qEnteredAt = useRef<number>(Date.now());
  const testRef = useRef<PracticeTest | null>(null);
  testRef.current = test;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const t = await loadPracticeTest(testId);
      if (!t || cancelled) {
        setLoading(false);
        return;
      }
      if (t.status === 'submitted') {
        navigate(`/report/${encodeURIComponent(t.id)}`);
        return;
      }
      // Reconcile wall-clock gap if resumed
      if (t.timer.running && t.timer.last_tick_at) {
        const gap = Math.max(0, Math.floor((Date.now() - new Date(t.timer.last_tick_at).getTime()) / 1000));
        t.elapsed_seconds = (t.elapsed_seconds || 0) + gap;
        if (t.timer.remaining_seconds !== null) {
          t.timer.remaining_seconds = Math.max(0, t.timer.remaining_seconds - gap);
        }
      }
      if (t.config.show_timer) {
        t.timer.running = true;
        t.timer.last_tick_at = new Date().toISOString();
        if (!t.started_at) t.started_at = new Date().toISOString();
      }
      const qMap = await getQuestionsByIds(t.question_ids);
      if (cancelled) return;
      await persistTest(t);
      setTest(t);
      setQuestions(qMap);
      qEnteredAt.current = Date.now();
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [testId, getQuestionsByIds, persistTest]);

  const handleSubmit = useCallback(
    async (auto = false) => {
      const cur = testRef.current;
      if (!cur || submitting) return;
      setSubmitting(true);
      try {
        const currentQId = cur.question_ids[cur.current_index];
        if (currentQId) {
          const spent = Date.now() - qEnteredAt.current;
          const prev = cur.responses[currentQId] || { selected: [], flagged: false, confidence: null, time_spent_ms: 0, revealed: false, answered_at: null, visits: 0 };
          cur.responses[currentQId] = { ...prev, time_spent_ms: (prev.time_spent_ms || 0) + Math.max(0, spent) };
        }
        await finishPracticeTest(cur, auto);
        push(auto ? 'Time up — test auto-submitted' : 'Test submitted!', 'ok');
        navigate(`/report/${encodeURIComponent(cur.id)}`);
      } catch (err) {
        push(err instanceof Error ? err.message : 'Submit failed', 'bad');
        setSubmitting(false);
      }
    },
    [finishPracticeTest, push, submitting],
  );

  // Timer tick
  useEffect(() => {
    if (!test || !test.timer.running) return;
    const iv = window.setInterval(() => {
      setTest((prev) => {
        if (!prev || !prev.timer.running) return prev;
        const next: PracticeTest = {
          ...prev,
          elapsed_seconds: (prev.elapsed_seconds || 0) + 1,
          timer: {
            ...prev.timer,
            remaining_seconds: prev.timer.remaining_seconds !== null ? Math.max(0, prev.timer.remaining_seconds - 1) : null,
            last_tick_at: new Date().toISOString(),
          },
        };
        if (next.timer.remaining_seconds === 0 && next.config.auto_submit_on_expiry) {
          next.timer.running = false;
          void handleSubmit(true);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(iv);
  }, [test?.timer.running, handleSubmit]);

  const mutateResponse = useCallback(
    (questionId: string, patch: Partial<QuestionResponse>) => {
      setTest((prev) => {
        if (!prev) return prev;
        const current = prev.responses[questionId] || {
          selected: [],
          flagged: false,
          confidence: null,
          time_spent_ms: 0,
          revealed: false,
          answered_at: null,
          visits: 0,
        };
        const nextResp: QuestionResponse = {
          ...current,
          ...patch,
          answered_at: patch.selected ? new Date().toISOString() : current.answered_at,
        };
        const nextTest: PracticeTest = {
          ...prev,
          responses: { ...prev.responses, [questionId]: nextResp },
        };
        void persistTest(nextTest);
        return nextTest;
      });
    },
    [persistTest],
  );

  const goTo = useCallback(
    (nextIndex: number) => {
      setTest((prev) => {
        if (!prev) return prev;
        const clamped = Math.max(0, Math.min(prev.question_ids.length - 1, nextIndex));
        const oldId = prev.question_ids[prev.current_index];
        const spent = Date.now() - qEnteredAt.current;
        qEnteredAt.current = Date.now();
        const responses = { ...prev.responses };
        if (oldId && spent > 0) {
          const oldR = responses[oldId] || { selected: [], flagged: false, confidence: null, time_spent_ms: 0, revealed: false, answered_at: null, visits: 0 };
          responses[oldId] = { ...oldR, time_spent_ms: (oldR.time_spent_ms || 0) + spent };
        }
        const nextTest: PracticeTest = { ...prev, current_index: clamped, responses };
        void persistTest(nextTest);
        return nextTest;
      });
    },
    [persistTest],
  );

  const currentQId = test?.question_ids[test.current_index] || '';
  const currentQuestion = questions.get(currentQId);
  const currentResponse = (test?.responses[currentQId] || {
    selected: [],
    flagged: false,
    confidence: null,
    time_spent_ms: 0,
    revealed: false,
    answered_at: null,
    visits: 0,
  }) as QuestionResponse;

  // Keyboard shortcuts (matching MyMPPSC: 1-9 options, ArrowLeft/P prev, ArrowRight/N next, F flag, U clear, C confidence, D focus, [/] jump)
  useEffect(() => {
    if (!test) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const q = questions.get(currentQId);
      if (/^[1-9]$/.test(e.key) && q) {
        const order = optionOrderFor(test, q);
        const optKey = order[Number(e.key) - 1];
        if (optKey) {
          e.preventDefault();
          const cur = currentResponse.selected || [];
          const isM = q.question_type === 'multiple_correct';
          const nextSel = isM ? (cur.includes(optKey) ? cur.filter((k) => k !== optKey) : [...cur, optKey]) : [optKey];
          mutateResponse(currentQId, {
            selected: nextSel,
            revealed: test.config.feedback_mode === 'learning' ? true : currentResponse.revealed,
          });
        }
        return;
      }
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'n') {
        e.preventDefault();
        goTo(test.current_index + 1);
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        goTo(test.current_index - 1);
      } else if (e.key === '0' || e.code === 'Numpad0') {
        if (test.config.feedback_mode === 'learning') {
          e.preventDefault();
          mutateResponse(currentQId, { revealed: true });
        }
      } else if (e.key.toLowerCase() === 'x') {
        e.preventDefault();
        const curExcl = currentResponse.exclude_from_revision ?? Boolean(q?.revision_excluded);
        mutateResponse(currentQId, { exclude_from_revision: !curExcl });
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        mutateResponse(currentQId, { flagged: !currentResponse.flagged });
      } else if (e.key.toLowerCase() === 'u') {
        e.preventDefault();
        mutateResponse(currentQId, { selected: [], revealed: false });
      } else if (e.key.toLowerCase() === 'c' && test.config.confidence !== 'off' && q) {
        const isWrongRevealed =
          test.config.feedback_mode === 'learning' &&
          currentResponse.revealed &&
          evaluateResponse(q, currentResponse, test.config.answer_policy).outcome === 'incorrect';
        if (isWrongRevealed) return;
        e.preventDefault();
        const order: Array<PracticeConfidence | null> = ['confident', 'unsure', 'guessed', null];
        const nextConf = order[(order.indexOf(currentResponse.confidence ?? null) + 1) % order.length];
        mutateResponse(currentQId, { confidence: nextConf });
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setFocusMode((v) => !v);
      } else if (e.key === ']') {
        e.preventDefault();
        const idx = test.question_ids.findIndex((id, i) => i > test.current_index && !(test.responses[id]?.selected?.length));
        if (idx !== -1) goTo(idx);
      } else if (e.key === '[') {
        e.preventDefault();
        const idx = test.question_ids.findIndex((id, i) => i > test.current_index && test.responses[id]?.flagged);
        if (idx !== -1) goTo(idx);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [test, questions, currentQId, currentResponse.flagged, currentResponse.selected, currentResponse.revealed, currentResponse.confidence, currentResponse.exclude_from_revision, goTo, mutateResponse]);

  if (loading) return <Card className="card-pad"><div className="small muted">Preparing test runner…</div></Card>;
  if (!test || !currentQuestion) {
    return (
      <Card className="card-pad">
        <div className="empty">
          <div className="title">Test session not found</div>
          <button className="btn primary" onClick={() => navigate('/test-centre')}>Back to Test Centre</button>
        </div>
      </Card>
    );
  }

  const prog = testProgress(test);
  const { lang, variant } = displayVariant(currentQuestion, test.language);
  const optOrder = optionOrderFor(test, currentQuestion);
  const optsMap = new Map((variant?.options || []).map((o) => [o.key, o]));
  const orderedOptions = optOrder.map((k) => optsMap.get(k)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const isMulti = currentQuestion.question_type === 'multiple_correct';
  const showSolution = test.config.feedback_mode === 'learning' && currentResponse.revealed;
  const evalRes = showSolution ? evaluateResponse(currentQuestion, currentResponse, test.config.answer_policy) : null;
  const isHindi = lang === 'hi' || isDevanagari(variant?.question_text || '');

  const selectOption = (key: string) => {
    const cur = currentResponse.selected || [];
    const nextSel = isMulti ? (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]) : [key];
    mutateResponse(currentQId, {
      selected: nextSel,
      revealed: test.config.feedback_mode === 'learning' ? true : currentResponse.revealed,
    });
  };

  const togglePause = () => {
    const next: PracticeTest = {
      ...test,
      status: test.timer.running ? 'paused' : 'in_progress',
      timer: { ...test.timer, running: !test.timer.running, last_tick_at: new Date().toISOString() },
    };
    setTest(next);
    void persistTest(next);
  };

  const paletteIds = test.question_ids.filter((id) => {
    const r = test.responses[id];
    if (paletteFilter === 'unanswered') return !r?.selected?.length;
    if (paletteFilter === 'answered') return Boolean(r?.selected?.length);
    if (paletteFilter === 'flagged') return Boolean(r?.flagged);
    return true;
  });

  return (
    <div className={focusMode ? 'runner-focus-shell' : ''}>
      <div className="runner-bar card card-pad" style={{ marginBottom: 14 }}>
        <div className="row wrap" style={{ justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 700 }}>{test.label}</div>
            <div className="tiny muted">
              Question {test.current_index + 1} of {test.question_ids.length} · {prog.answered} answered · {prog.flagged} flagged
            </div>
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            {test.config.show_timer && (
              <span className={`chip mono ${test.timer.remaining_seconds !== null && test.timer.remaining_seconds < 300 ? 'bad' : 'accent'}`}>
                ⏱ {test.timer.remaining_seconds !== null ? fmtClock(test.timer.remaining_seconds) : fmtClock(test.elapsed_seconds)}
              </span>
            )}
            {test.config.allow_pause && test.config.show_timer && (
              <button className="btn xs" onClick={togglePause}>{test.timer.running ? 'Pause' : 'Resume'}</button>
            )}
            {isBilingual(currentQuestion) && (
              <div className="seg">
                {availableLanguages(currentQuestion).map((l) => (
                  <button
                    key={l}
                    className={test.language === l ? 'active' : ''}
                    onClick={() => {
                      const next = { ...test, language: l };
                      setTest(next);
                      void persistTest(next);
                    }}
                  >
                    {l === 'en' ? 'EN' : 'हिन्दी'}
                  </button>
                ))}
              </div>
            )}
            <button className="btn xs" onClick={() => setFocusMode((v) => !v)} title="Shortcut: D">
              {focusMode ? 'Exit Zen View' : 'Zen View (D)'}
            </button>
            <button className="btn xs" onClick={() => window.print()}>Print</button>
            <button className="btn sm primary" onClick={() => setSubmitOpen(true)}>Submit Test</button>
          </div>
        </div>
      </div>

      <div className="runner-layout">
        <Card className="card-pad runner-question-card">
          <div className="row wrap" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="row wrap" style={{ gap: 6 }}>
              <span className="chip accent">Q{currentQuestion.question_number ?? test.current_index + 1}</span>
              {currentQuestion.classification.subject && <span className="chip">{currentQuestion.classification.subject}</span>}
              {currentQuestion.classification.topic && <span className="chip">{currentQuestion.classification.topic}</span>}
              {currentQuestion.year && <span className="chip">{currentQuestion.year}</span>}
              {currentQuestion.is_demonstration && <span className="chip warn">Demo</span>}
            </div>
            <div className="row wrap" style={{ gap: 6 }}>
              <button
                className={`btn xs ${(currentResponse.exclude_from_revision ?? Boolean(currentQuestion.revision_excluded)) ? 'bad' : ''}`}
                onClick={() => {
                  const curExcl = currentResponse.exclude_from_revision ?? Boolean(currentQuestion.revision_excluded);
                  mutateResponse(currentQId, { exclude_from_revision: !curExcl });
                }}
                title="Exclude from Revision, Mistake Book & Smart Practice (Shortcut: X)"
              >
                {(currentResponse.exclude_from_revision ?? Boolean(currentQuestion.revision_excluded)) ? '⊘ Skipped Rev (X)' : 'Skip Rev (X)'}
              </button>
              <button
                className={`btn xs ${currentResponse.flagged ? 'warn' : ''}`}
                onClick={() => mutateResponse(currentQId, { flagged: !currentResponse.flagged })}
                title="Shortcut: F"
              >
                {currentResponse.flagged ? '⚑ Flagged' : '⚐ Flag (F)'}
              </button>
              <button className="btn xs ghost" onClick={() => mutateResponse(currentQId, { selected: [], revealed: false })} title="Shortcut: U">
                Clear (U)
              </button>
            </div>
          </div>

          <div className={`question-stem ${isHindi ? 'deva' : ''}`} lang={isHindi ? 'hi' : 'en'}>
            {variant?.question_text}
          </div>

          <div className="question-options" style={{ marginTop: 16 }}>
            {orderedOptions.map((opt) => {
              const selected = currentResponse.selected.includes(opt.key);
              const isCorrect = evalRes?.answer?.includes(opt.key);
              let cls = 'option-btn';
              if (selected) cls += ' selected';
              if (showSolution && isCorrect) cls += ' correct';
              else if (showSolution && selected && !isCorrect) cls += ' wrong';
              const optHindi = isDevanagari(opt.text);
              return (
                <button key={opt.key} className={cls} onClick={() => selectOption(opt.key)}>
                  <span className="option-key">{opt.key}</span>
                  <span className={`option-text ${optHindi ? 'deva' : ''}`} lang={optHindi ? 'hi' : 'en'}>
                    {opt.text}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="row wrap" style={{ justifyContent: 'space-between', marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            {showSolution && evalRes?.outcome === 'incorrect' ? (
              <span className="tiny muted">Incorrect answers automatically reset to Level 1 revision</span>
            ) : (
              <div className="row wrap" style={{ gap: 6 }}>
                <span className="tiny muted">Confidence:</span>
                {(['confident', 'unsure', 'guessed'] as PracticeConfidence[]).map((c) => (
                  <button
                    key={c}
                    className={`chip click ${currentResponse.confidence === c ? 'accent' : ''}`}
                    onClick={() => mutateResponse(currentQId, { confidence: currentResponse.confidence === c ? null : c })}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
            <div className="row" style={{ gap: 8 }}>
              <button className="btn sm" disabled={test.current_index === 0} onClick={() => goTo(test.current_index - 1)}>
                ← Prev
              </button>
              {test.config.feedback_mode === 'learning' && !currentResponse.revealed && (
                <button className="btn sm geo" onClick={() => mutateResponse(currentQId, { revealed: true })} title="Shortcut: 0 / Numpad 0">
                  Check Answer (0)
                </button>
              )}
              <button className="btn sm primary" disabled={test.current_index >= test.question_ids.length - 1} onClick={() => goTo(test.current_index + 1)}>
                Next →
              </button>
            </div>
          </div>

          {showSolution && evalRes && (
            <div className="solution-box" style={{ marginTop: 16 }}>
              <div className="row wrap" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b>
                  {evalRes.outcome === 'correct' ? '✓ Correct' : evalRes.outcome === 'incorrect' ? '✕ Incorrect' : 'Answer Key'}:{' '}
                  {evalRes.answer?.join(', ') || 'Unavailable'}
                </b>
                {evalRes.note && <span className="tiny muted">{evalRes.note}</span>}
              </div>
              {currentQuestion.explanation?.correct_reasoning && (
                <p className="small soft" style={{ marginBottom: 8 }}>{currentQuestion.explanation.correct_reasoning}</p>
              )}
              {currentQuestion.explanation?.revision_takeaways?.length ? (
                <div className="tiny muted">Takeaways: {currentQuestion.explanation.revision_takeaways.join(' · ')}</div>
              ) : null}
            </div>
          )}
        </Card>

        {!focusMode && (
          <Card className="card-pad runner-palette">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <b>Question Palette</b>
              <span className="tiny muted">{prog.answered}/{prog.total}</span>
            </div>
            <div className="seg" style={{ marginBottom: 10, width: '100%' }}>
              {(['all', 'unanswered', 'flagged', 'answered'] as const).map((f) => (
                <button key={f} style={{ flex: 1, padding: '4px 6px', fontSize: 11.5 }} className={paletteFilter === f ? 'active' : ''} onClick={() => setPaletteFilter(f)}>
                  {f[0].toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            <div className="palette-grid">
              {paletteIds.map((id) => {
                const idx = test.question_ids.indexOf(id);
                const r = test.responses[id];
                const isCur = idx === test.current_index;
                const answered = Boolean(r?.selected?.length);
                const flagged = Boolean(r?.flagged);
                return (
                  <button
                    key={id}
                    className={`pal-btn ${isCur ? 'current' : ''} ${answered ? 'answered' : ''} ${flagged ? 'flagged' : ''}`}
                    onClick={() => goTo(idx)}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </Card>
        )}
      </div>

      <Modal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        title="Submit this test?"
        footer={
          <>
            <button className="btn ghost" onClick={() => setSubmitOpen(false)}>Keep reviewing</button>
            <button className="btn primary" disabled={submitting} onClick={() => void handleSubmit(false)}>
              {submitting ? 'Scoring…' : 'Confirm Submit'}
            </button>
          </>
        }
      >
        <p className="small soft">
          You have answered <b>{prog.answered}</b> of <b>{prog.total}</b> questions ({prog.unanswered} unanswered, {prog.flagged} flagged).
        </p>
        {test.config.scoring.rulesSourceNote && <p className="tiny muted">{test.config.scoring.rulesSourceNote}</p>}
      </Modal>
    </div>
  );
}
