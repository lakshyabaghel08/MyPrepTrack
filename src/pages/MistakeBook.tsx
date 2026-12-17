import { useMemo, useState } from 'react';
import { MISTAKE_TYPES, UPSC_DEFAULT_SCORING } from '../mppsc/constants';
import { displayVariant } from '../mppsc/schema';
import { usePractice } from '../store/practiceStore';
import { useStore } from '../store/store';
import type { BankQuestion, PracticeMistake } from '../types';
import { Card, CardHead, Empty, Modal } from '../ui/components';
import { navigate } from '../ui/router';
import { useToast } from '../ui/toast';

export function MistakeBook() {
  const { db } = useStore();
  const {
    mistakes,
    questionIndex,
    activeBankExam,
    getQuestionsByIds,
    startPracticeTest,
    resolveMistake,
    reopenMistake,
    removeMistake,
  } = usePractice();
  const { push } = useToast();

  const [status, setStatus] = useState<'open' | 'resolved' | 'all'>('open');
  const [type, setType] = useState('all');
  const [subject, setSubject] = useState('all');
  const [inspecting, setInspecting] = useState<{ mistake: PracticeMistake; question: BankQuestion | null } | null>(null);

  const validMistakes = useMemo(() => mistakes.filter((m) => questionIndex.has(m.question_id)), [mistakes, questionIndex]);
  const subjects = useMemo(
    () => Array.from(new Set(validMistakes.map((m) => m.subject || 'Unclassified'))).sort(),
    [validMistakes],
  );

  const filtered = useMemo(
    () =>
      validMistakes
        .filter((m) => (status === 'all' ? true : m.status === status))
        .filter((m) => (type === 'all' ? true : type === 'repeated' ? m.occurrences >= 2 : m.type === type))
        .filter((m) => (subject === 'all' ? true : (m.subject || 'Unclassified') === subject)),
    [validMistakes, status, type, subject],
  );

  const retryIds = async (ids: string[], label: string) => {
    const uniq = Array.from(new Set(ids));
    if (!uniq.length) return;
    const metas = uniq.map((id) => questionIndex.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    const scoringDefaults = activeBankExam === 'upsc' ? UPSC_DEFAULT_SCORING : db.settings.practice.defaultScoring;
    const test = await startPracticeTest({
      kind: 'mistake_retry',
      label,
      questionIds: uniq,
      questionMetas: metas,
      config: { feedbackMode: 'learning', usePaperRules: false, scoring: { source: 'custom', ...scoringDefaults } },
    });
    navigate(`/runner/${encodeURIComponent(test.id)}`);
  };

  const inspect = async (m: PracticeMistake) => {
    const map = await getQuestionsByIds([m.question_id]);
    setInspecting({ mistake: m, question: map.get(m.question_id) || null });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mistake Book ({activeBankExam.toUpperCase()})</h1>
          <div className="sub">
            {validMistakes.filter((m) => m.status === 'open').length} open · {validMistakes.filter((m) => m.status === 'open' && m.occurrences >= 2).length} repeated
          </div>
        </div>
        <button
          className="btn primary"
          disabled={!filtered.length}
          onClick={() => void retryIds(filtered.map((m) => m.question_id), `Mistake Retry (${filtered.length} Qs)`)}
        >
          ↺ Retry Filtered ({new Set(filtered.map((m) => m.question_id)).size} Qs)
        </button>
      </div>

      <div className="filters">
        <div className="seg">
          {(['open', 'resolved', 'all'] as const).map((s) => (
            <button key={s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        <select className="input input-sm" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">All mistake types</option>
          {Object.entries(MISTAKE_TYPES).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select className="input input-sm" value={subject} onChange={(e) => setSubject(e.target.value)}>
          <option value="all">All subjects</option>
          {subjects.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      <Card>
        <CardHead title="Collected Mistakes" hint={`${filtered.length} entries`} />
        <div className="card-pad" style={{ paddingTop: 10 }}>
          {filtered.length === 0 ? (
            <Empty icon="⚑" title="No mistakes in this view" hint="Submitted tests automatically log incorrect, skipped, flagged, and low-confidence items here." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filtered.slice(0, 80).map((m) => {
                const meta = questionIndex.get(m.question_id);
                return (
                  <div key={m.key} className="task-item">
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="small" style={{ fontWeight: 650 }}>{meta?.stemPreview || m.question_id}</div>
                      <div className="t-meta">
                        <span className={`chip ${m.type === 'incorrect' ? 'bad' : m.type === 'flagged' ? 'warn' : 'info'}`}>
                          {MISTAKE_TYPES[m.type] || m.type}
                        </span>
                        {m.occurrences >= 2 && <span className="chip bad">Repeated ×{m.occurrences}</span>}
                        {m.subject && <span className="chip">{m.subject}</span>}
                        {m.topic && <span className="chip">{m.topic}</span>}
                      </div>
                    </div>
                    <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                      <button className="btn xs" onClick={() => void inspect(m)}>Review</button>
                      <button className="btn xs primary" onClick={() => void retryIds([m.question_id], 'Single Mistake Retry')}>Retry</button>
                      {m.status === 'open' ? (
                        <button className="btn xs ok" onClick={() => void resolveMistake(m.key).then(() => push('Resolved', 'ok'))}>Resolve</button>
                      ) : (
                        <button className="btn xs" onClick={() => void reopenMistake(m.key)}>Reopen</button>
                      )}
                      <button className="btn xs ghost" onClick={() => void removeMistake(m.key)}>✕</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      {inspecting && (
        <Modal
          open
          onClose={() => setInspecting(null)}
          title="Mistake Review"
          wide
          footer={<button className="btn primary" onClick={() => setInspecting(null)}>Close</button>}
        >
          {inspecting.question ? (
            <>
              <div className="small" style={{ fontWeight: 650 }}>
                {displayVariant(inspecting.question, 'en').variant?.question_text}
              </div>
              <div className="solution-box">
                <div><b>Answer:</b> {inspecting.question.verified?.answer?.join(', ') || inspecting.question.supplied.answer?.join(', ') || 'Missing'}</div>
                {inspecting.question.explanation?.correct_reasoning && (
                  <p className="small soft" style={{ marginTop: 6 }}>{inspecting.question.explanation.correct_reasoning}</p>
                )}
              </div>
            </>
          ) : (
            <p className="small muted">Question details unavailable.</p>
          )}
        </Modal>
      )}
    </>
  );
}
