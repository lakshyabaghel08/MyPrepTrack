import { useMemo, useState } from 'react';
import { buildBankAnalytics } from '../mppsc/analytics';
import { fmtDurationSec, fmtPct } from '../mppsc/util';
import { usePractice } from '../store/practiceStore';
import { lectureSummary, paperStats } from '../store/selectors';
import { useStore } from '../store/store';
import { HBars, LineChart } from '../ui/charts';
import { Card, CardHead, Empty, Seg } from '../ui/components';

export function Analytics() {
  const { db } = useStore();
  const { questionIndex, attempts, revisions, mistakes, papers, activeBankExam, setActiveBankExam } = usePractice();
  const [tab, setTab] = useState<'practice' | 'bank' | 'upsc'>('practice');

  const metas = useMemo(() => Array.from(questionIndex.values()), [questionIndex]);
  const bankA = useMemo(
    () => buildBankAnalytics({ metas, attempts, revisionRecords: revisions, mistakes, papers }),
    [metas, attempts, revisions, mistakes, papers],
  );
  const upscPapers = useMemo(() => paperStats(db), [db]);
  const lecSum = useMemo(() => lectureSummary(db), [db]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Preparation Analytics</h1>
          <div className="sub">Strict separation of unique coverage vs repeat attempts & first-attempt vs all-attempt accuracy</div>
        </div>
        <div className="page-actions">
          <div className="seg">
            <button className={activeBankExam === 'mppsc' ? 'active' : ''} onClick={() => setActiveBankExam('mppsc')}>MPPSC</button>
            <button className={activeBankExam === 'upsc' ? 'active' : ''} onClick={() => setActiveBankExam('upsc')}>UPSC</button>
          </div>
          <Seg
            options={[
              { value: 'practice', label: 'Performance' },
              { value: 'bank', label: 'Bank Matrix' },
              { value: 'upsc', label: 'UPSC Prep' },
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>
      </div>

      {tab === 'practice' && (
        <>
          <div className="grid cols-4" style={{ marginBottom: 14 }}>
            <Card className="stat-card">
              <div className="stat-value">{bankA.counts.attemptedUnique}/{bankA.counts.availableQuestions}</div>
              <div className="stat-label">Unique Covered</div>
              <div className="stat-extra">{fmtPct(bankA.counts.coverage)} of bank · {bankA.counts.totalAttempts} total attempts</div>
            </Card>
            <Card className="stat-card">
              <div className="stat-value" style={{ color: 'var(--ok)' }}>{fmtPct(bankA.accuracy.firstAttempt)}</div>
              <div className="stat-label">1st-Attempt Accuracy</div>
              <div className="stat-extra">All attempts: {fmtPct(bankA.accuracy.all)}</div>
            </Card>
            <Card className="stat-card">
              <div className="stat-value">{bankA.time.avgSec !== null ? fmtDurationSec(bankA.time.avgSec) : '—'}</div>
              <div className="stat-label">Avg Time / Question</div>
              <div className="stat-extra">Median: {bankA.time.medianSec !== null ? fmtDurationSec(bankA.time.medianSec) : '—'}</div>
            </Card>
            <Card className="stat-card">
              <div className="stat-value" style={{ color: 'var(--bad)' }}>{bankA.openMistakesCount}</div>
              <div className="stat-label">Open Mistakes</div>
              <div className="stat-extra">{bankA.dueRevisionsCount} due revisions</div>
            </Card>
          </div>

          <div className="grid cols-2">
            <Card>
              <CardHead title="Subject Performance" hint="First-attempt & overall accuracy" />
              <div className="card-pad" style={{ paddingTop: 6 }}>
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>Subject</th><th className="num">Covered</th><th className="num">1st Acc</th><th className="num">All Acc</th><th>Verdict</th></tr></thead>
                    <tbody>
                      {bankA.bySubject.map((s) => (
                        <tr key={s.key}>
                          <td style={{ fontWeight: 600 }}>{s.subject}</td>
                          <td className="num">{s.attemptedUnique}/{s.available}</td>
                          <td className="num">{fmtPct(s.firstAttemptAccuracy)}</td>
                          <td className="num">{fmtPct(s.accuracy)}</td>
                          <td><span className={`chip ${s.verdict === 'strong' ? 'ok' : s.verdict === 'weak' ? 'bad' : ''}`}>{s.verdict}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>

            <Card>
              <CardHead title="Weakest & Priority Topics" hint="Minimum 5 scored attempts" />
              <div className="card-pad" style={{ paddingTop: 10 }}>
                {bankA.weakTopics.length === 0 ? (
                  <Empty icon="✦" title="No confirmed weak topics yet" hint="Complete more drills to gather >= 5 scored attempts per topic." />
                ) : (
                  <HBars
                    tone="var(--bad)"
                    rows={bankA.weakTopics.slice(0, 10).map((t) => ({
                      label: `${t.subject}: ${t.topic}`,
                      pct: Math.round((t.accuracy || 0) * 100),
                      hint: `${t.scored} Qs`,
                    }))}
                  />
                )}
              </div>
            </Card>
          </div>
        </>
      )}

      {tab === 'bank' && (
        <Card>
          <CardHead title="Question Bank Distribution (Subject × Year)" hint={`${metas.length} total questions`} />
          <div className="card-pad" style={{ paddingTop: 8 }}>
            {metas.length === 0 ? (
              <Empty icon="🗄" title="No questions in this bank" />
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th className="num">Total</th>
                      {bankA.years.map((y) => <th key={y} className="num">{y}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {bankA.matrix.map((row) => (
                      <tr key={row.subject}>
                        <td style={{ fontWeight: 600 }}>{row.subject}</td>
                        <td className="num" style={{ fontWeight: 700 }}>{row.total}</td>
                        {bankA.years.map((y) => (
                          <td key={y} className="num muted">{row.byYear[y] || '·'}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      )}

      {tab === 'upsc' && (
        <div className="grid cols-2">
          <Card className="card-pad">
            <CardHead title="UPSC Paper Completion" />
            <div style={{ paddingTop: 12 }}>
              <HBars rows={upscPapers.map((p) => ({ label: p.paper.title, pct: p.pct, hint: `${p.completed}/${p.total}` }))} />
            </div>
          </Card>
          <Card className="card-pad">
            <CardHead title="Geography Optional & Answer Writing" />
            <div style={{ paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><span>Lecture series progress</span><b>{lecSum.completed}/{lecSum.total} ({lecSum.pct}%)</b></div>
              <div className="row" style={{ justifyContent: 'space-between' }}><span>Answers logged</span><b>{db.answers.length}</b></div>
              <div className="row" style={{ justifyContent: 'space-between' }}><span>Current affairs captured</span><b>{db.currentAffairs.length}</b></div>
              {db.prelimsTests.length >= 2 && (
                <LineChart
                  yMax={100}
                  suffix="%"
                  series={[{ name: 'Prelims %', color: 'var(--accent)', points: db.prelimsTests.map((t) => (t.maxScore ? Math.round((t.score / t.maxScore) * 100) : 0)) }]}
                  height={140}
                />
              )}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
