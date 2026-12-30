import React, { useMemo, useState } from 'react';
import { IDB_STORES } from '../mppsc/constants';
import { idbGet, idbGetAll } from '../mppsc/idb';
import { analyseBankText, executeBankImport, exportBankJson, type BankAnalysis } from '../mppsc/importer';
import { displayVariant } from '../mppsc/schema';
import { usePractice } from '../store/practiceStore';
import { downloadJsonFile } from '../store/db';
import type { BankQuestion, PracticeExamId } from '../types';
import { Card, CardHead, Empty, Field, Modal } from '../ui/components';
import { useRoute } from '../ui/router';
import { useToast } from '../ui/toast';

export function QuestionBank() {
  const [, , parsed] = useRoute();
  const { questionIndex, papers, activeBankExam, setActiveBankExam, reloadFromIdb, getQuestionsByIds, updateQuestionRecord, deleteQuestionRecord } = usePractice();
  const { push } = useToast();

  const [tab, setTab] = useState<'import' | 'browse' | 'integrity' | 'duplicates'>(
    parsed.param === 'browse' ? 'browse' : 'import',
  );
  const [targetExam, setTargetExam] = useState<PracticeExamId>(activeBankExam);
  const [analysis, setAnalysis] = useState<BankAnalysis | null>(null);
  const [conflictPolicy, setConflictPolicy] = useState<'skip' | 'update' | 'keep_both'>('skip');
  const [search, setSearch] = useState(parsed.subParam || '');
  const [editingQ, setEditingQ] = useState<BankQuestion | null>(null);
  const [editSubj, setEditSubj] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editVerified, setEditVerified] = useState('');

  const metas = useMemo(() => Array.from(questionIndex.values()), [questionIndex]);
  const browseRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (q ? metas.filter((m) => `${m.id} ${m.subject} ${m.topic || ''} ${m.stemPreview}`.toLowerCase().includes(q)) : metas).slice(0, 80);
  }, [metas, search]);

  const integrityRows = useMemo(() => metas.filter((m) => m.needsAttention || !m.hasExplanation), [metas]);

  const exactDuplicates = useMemo(() => {
    const byFp = new Map<string, string[]>();
    for (const m of metas) {
      const list = byFp.get(m.fingerprint) || [];
      list.push(m.id);
      byFp.set(m.fingerprint, list);
    }
    return Array.from(byFp.entries()).filter(([, ids]) => ids.length > 1);
  }, [metas]);

  const onFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await analyseBankText(text, { filename: file.name, examTrack: targetExam });
    setAnalysis(res);
  };

  const runImport = async () => {
    if (!analysis) return;
    try {
      const rec = await executeBankImport(analysis, { conflictPolicy });
      await reloadFromIdb();
      setActiveBankExam(targetExam);
      push(`Imported +${rec.counts.questionsAdded} added, ${rec.counts.questionsUpdated} updated into ${targetExam.toUpperCase()} bank`, 'ok');
      setAnalysis(null);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Import failed', 'bad');
    }
  };

  const openEditor = async (id: string) => {
    const q = await idbGet<BankQuestion>(IDB_STORES.QUESTIONS, id);
    if (!q) return;
    setEditingQ(q);
    setEditSubj(q.classification.subject || '');
    setEditTopic(q.classification.topic || '');
    setEditVerified(q.verified?.answer?.join(',') || '');
  };

  const saveEdit = async () => {
    if (!editingQ) return;
    const updated: BankQuestion = {
      ...editingQ,
      classification: {
        ...editingQ.classification,
        subject: editSubj.trim() || null,
        topic: editTopic.trim() || null,
        isUnclassified: !editSubj.trim() && !editTopic.trim(),
        userEditedAt: new Date().toISOString(),
      },
      verified: editVerified.trim()
        ? {
            answer: editVerified.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
            status: 'verified',
            verified_by: 'user',
            verified_at: new Date().toISOString(),
            source: 'user_correction',
          }
        : editingQ.verified,
    };
    await updateQuestionRecord(updated);
    push('Question updated', 'ok');
    setEditingQ(null);
  };

  const exportAll = async () => {
    const data = await exportBankJson(activeBankExam);
    downloadJsonFile(data, `preptrack-${activeBankExam}-bank.json`);
    push(`Exported ${activeBankExam.toUpperCase()} bank`, 'ok');
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Question Bank Manager ({activeBankExam.toUpperCase()})</h1>
          <div className="sub">{metas.length} questions across {papers.size} papers · Separate MPPSC & UPSC banks</div>
        </div>
        <div className="page-actions">
          <div className="seg">
            <button className={activeBankExam === 'mppsc' ? 'active' : ''} onClick={() => setActiveBankExam('mppsc')}>MPPSC</button>
            <button className={activeBankExam === 'upsc' ? 'active' : ''} onClick={() => setActiveBankExam('upsc')}>UPSC</button>
          </div>
          <button className="btn" onClick={() => void exportAll()}>⤓ Export Bank JSON</button>
        </div>
      </div>

      <div className="seg" style={{ marginBottom: 14 }}>
        <button className={tab === 'import' ? 'active' : ''} onClick={() => setTab('import')}>Import Bank</button>
        <button className={tab === 'browse' ? 'active' : ''} onClick={() => setTab('browse')}>Browse & Edit ({metas.length})</button>
        <button className={tab === 'integrity' ? 'active' : ''} onClick={() => setTab('integrity')}>Integrity ({integrityRows.length})</button>
        <button className={tab === 'duplicates' ? 'active' : ''} onClick={() => setTab('duplicates')}>Duplicates ({exactDuplicates.length})</button>
      </div>

      {tab === 'import' && (
        <Card className="card-pad">
          <CardHead title="Two-Phase Question Bank Import" hint="Validates schema, duplicates, and paper order before writing" />
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="form-grid">
              <Field label="Target Exam Bank">
                <select className="input" value={targetExam} onChange={(e) => setTargetExam(e.target.value as PracticeExamId)}>
                  <option value="mppsc">MPPSC Bank</option>
                  <option value="upsc">UPSC Bank</option>
                </select>
              </Field>
              <Field label="Conflict Policy">
                <select className="input" value={conflictPolicy} onChange={(e) => setConflictPolicy(e.target.value as typeof conflictPolicy)}>
                  <option value="skip">Keep existing (skip identical)</option>
                  <option value="update">Update changed fields (preserve user edits)</option>
                  <option value="keep_both">Keep both</option>
                </select>
              </Field>
            </div>
            <Field label="Select schema-1.0.0 JSON bank file">
              <input type="file" accept=".json,application/json" onChange={(e) => void onFilePick(e)} />
            </Field>
            <div className="row wrap" style={{ gap: 8 }}>
              <button
                className="btn sm"
                onClick={async () => {
                  const res = await fetch('./data/demo/demo-bank.json');
                  const text = await res.text();
                  setAnalysis(await analyseBankText(text, { filename: 'demo-bank.json', examTrack: targetExam }));
                }}
              >
                Analyse Demo Bank
              </button>
              <button
                className="btn sm"
                onClick={async () => {
                  const res = await fetch('./data/pyq/model-questions.json');
                  const text = await res.text();
                  setAnalysis(await analyseBankText(text, { filename: 'model-questions.json', examTrack: targetExam }));
                }}
              >
                Analyse 29 Model Questions
              </button>
            </div>
            {analysis && (
              <div className="card card-pad" style={{ background: 'var(--surface-2)' }}>
                {analysis.stage !== 'ready' ? (
                  <div className="small" style={{ color: 'var(--bad)' }}>{analysis.fatalMessage}</div>
                ) : (
                  <>
                    <div className="small">
                      <b>Ready to import into {targetExam.toUpperCase()}:</b> {analysis.report?.questions.length} questions,{' '}
                      {analysis.report?.papers.length} papers ({analysis.comparison?.newQuestions} new, {analysis.comparison?.alreadyPresent} existing).
                    </div>
                    <button className="btn primary" style={{ marginTop: 10 }} onClick={() => void runImport()}>
                      Confirm & Import
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === 'browse' && (
        <Card className="card-pad">
          <div className="filters">
            <input className="input input-sm" style={{ width: 280 }} placeholder="Search by id, subject, topic, or stem…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {browseRows.length === 0 ? (
            <Empty icon="🗄" title="No questions match" />
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>ID / Stem</th><th>Subject</th><th>Topic</th><th className="num">Year</th><th></th></tr></thead>
                <tbody>
                  {browseRows.map((m) => (
                    <tr key={m.id}>
                      <td style={{ maxWidth: 380 }}>
                        <div className="small" style={{ fontWeight: 600 }}>{m.stemPreview}</div>
                        <div className="tiny muted mono">
                          {m.id}
                          {m.revision_excluded && <span className="chip warn" style={{ marginLeft: 6 }}>Revision skipped</span>}
                        </div>
                      </td>
                      <td><span className="chip">{m.subject}</span></td>
                      <td className="small soft">{m.topic || '—'}</td>
                      <td className="num">{m.year ?? '—'}</td>
                      <td>
                        <div className="actions">
                          {m.revision_excluded && (
                            <button
                              className="btn xs ok"
                              onClick={async () => {
                                const map = await getQuestionsByIds([m.id]);
                                const q = map.get(m.id);
                                if (!q) return;
                                await updateQuestionRecord({ ...q, revision_excluded: false, updated_at: new Date().toISOString() });
                                push('Question restored to revision & Smart Practice', 'ok');
                              }}
                            >
                              Restore
                            </button>
                          )}
                          <button className="btn xs" onClick={() => void openEditor(m.id)}>Edit</button>
                          <button className="btn xs bad" onClick={() => void deleteQuestionRecord(m.id).then(() => push('Deleted'))}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'integrity' && (
        <Card className="card-pad">
          <CardHead title="Answer Key & Explanation Integrity" hint={`${integrityRows.length} items`} />
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {integrityRows.slice(0, 60).map((m) => (
              <div key={m.id} className="task-item">
                <div className="grow">
                  <div className="small" style={{ fontWeight: 600 }}>{m.stemPreview}</div>
                  <div className="t-meta">
                    {!m.hasSuppliedAnswer && !m.hasVerifiedAnswer && <span className="chip bad">Missing key</span>}
                    {m.disputed && <span className="chip warn">Disputed key</span>}
                    {!m.hasExplanation && <span className="chip">No explanation</span>}
                  </div>
                </div>
                <button className="btn xs" onClick={() => void openEditor(m.id)}>Fix / Verify</button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'duplicates' && (
        <Card className="card-pad">
          <CardHead title="Exact Content Duplicates" hint={`${exactDuplicates.length} groups`} />
          {exactDuplicates.length === 0 ? (
            <Empty icon="✓" title="No exact duplicates detected" />
          ) : (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {exactDuplicates.map(([fp, ids]) => (
                <div key={fp} className="task-item">
                  <div className="grow">
                    <div className="small" style={{ fontWeight: 600 }}>{ids.join(' · ')}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {editingQ && (
        <Modal
          open
          onClose={() => setEditingQ(null)}
          title={`Edit Question ${editingQ.id}`}
          wide
          footer={
            <>
              <button className="btn ghost" onClick={() => setEditingQ(null)}>Cancel</button>
              <button className="btn primary" onClick={() => void saveEdit()}>Save changes</button>
            </>
          }
        >
          <p className="small soft">{displayVariant(editingQ, 'en').variant?.question_text}</p>
          <div className="form-grid">
            <Field label="Subject"><input className="input" value={editSubj} onChange={(e) => setEditSubj(e.target.value)} /></Field>
            <Field label="Topic"><input className="input" value={editTopic} onChange={(e) => setEditTopic(e.target.value)} /></Field>
            <Field label="Verified Answer Override (e.g. A or A,C)" className="full">
              <input className="input" value={editVerified} onChange={(e) => setEditVerified(e.target.value)} placeholder="Leave blank to keep supplied key" />
            </Field>
          </div>
        </Modal>
      )}
    </>
  );
}

export { idbGetAll };
