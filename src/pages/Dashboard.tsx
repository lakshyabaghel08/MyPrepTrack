import { useEffect, useMemo, useState } from 'react';
import { daysUntilExam, examDatesFor } from '../config/exams';
import { fmtDuration, greetingFor, todayKey } from '../lib/date';
import { lectureProgress } from '../lib/lectures';
import { loadMppscSyllabus, mppscSummaryStats, type MppscSyllabusModel } from '../mppsc/mppscSyllabus';
import { bucketiseQuestionRevisions } from '../mppsc/revision';
import { fmtPct } from '../mppsc/util';
import { usePractice } from '../store/practiceStore';
import { dashboardStats, forestLevelForMinutes, paperStats, taskTrend } from '../store/selectors';
import { useStore } from '../store/store';
import { ColumnsChart, HBars, LineChart, Sparkline } from '../ui/charts';
import { Bar, Card, CardHead } from '../ui/components';
import { Icon } from '../ui/icons';
import { navigate } from '../ui/router';

export function Dashboard() {
  const { db, toggleTask } = useStore();
  const { questionIndex, attempts, mistakes, revisions, tests, mppscSyllabusProgress } = usePractice();
  const [mppscModel, setMppscModel] = useState<MppscSyllabusModel | null>(null);

  useEffect(() => {
    void loadMppscSyllabus().then(setMppscModel).catch(() => {});
  }, []);

  const stats = useMemo(() => dashboardStats(db), [db]);
  const papers = useMemo(() => paperStats(db), [db]);
  const trend = useMemo(() => taskTrend(db, 14), [db]);
  const forestLevel = forestLevelForMinutes(stats.todayMinutes);
  const today = todayKey();
  const track = db.settings.examTrack;
  const showUpsc = track === 'upsc' || track === 'combined';
  const showMppsc = track === 'mppsc' || track === 'combined';

  const dates = examDatesFor(db.settings.targetExamYear);
  const prelimsLeft = dates ? daysUntilExam(dates.prelims, today) : null;
  const mainsLeft = dates ? daysUntilExam(dates.mainsCommencement, today) : null;
  const targetPct = Math.min(100, Math.round((stats.todayMinutes / Math.max(1, db.settings.dailyTargetMinutes)) * 100));

  const todaysTasks = useMemo(
    () =>
      db.tasks
        .filter((t) => t.status !== 'completed' && (t.deadline === today || t.deadline < today))
        .sort((a, b) => a.deadline.localeCompare(b.deadline))
        .slice(0, 6),
    [db.tasks, today],
  );

  const mppscSyl = useMemo(
    () => (mppscModel ? mppscSummaryStats(mppscModel, mppscSyllabusProgress) : { total: 0, done: 0, pct: 0 }),
    [mppscModel, mppscSyllabusProgress],
  );
  const revBuckets = useMemo(() => bucketiseQuestionRevisions(revisions, today), [revisions, today]);
  const dueQRev = revBuckets.overdue.length + revBuckets.dueToday.length;
  const openMistakes = useMemo(() => mistakes.filter((m) => m.status === 'open' && questionIndex.has(m.question_id)).length, [mistakes, questionIndex]);
  const uniqueAttempted = useMemo(() => new Set(attempts.map((a) => a.question_id)).size, [attempts]);
  const bankPct = questionIndex.size ? Math.min(100, Math.round((uniqueAttempted / questionIndex.size) * 100)) : 0;
  const firstScored = useMemo(() => attempts.filter((a) => a.is_first_attempt && (a.outcome === 'correct' || a.outcome === 'incorrect')), [attempts]);
  const firstAcc = firstScored.length ? firstScored.filter((a) => a.outcome === 'correct').length / firstScored.length : NaN;
  const unfinishedTest = useMemo(() => tests.find((t) => t.status === 'in_progress' || t.status === 'paused'), [tests]);

  const activeLec = db.lectures.find((l) => l.status === 'in_progress') ?? db.lectures[0] ?? null;
  const activeLecProg = activeLec ? lectureProgress(activeLec) : null;

  return (
    <div className="dashboard-page">
      <div className="page-head dashboard-head">
        <div>
          <h1>{greetingFor()}</h1>
          <div className="sub">
            {track === 'combined'
              ? 'Unified UPSC CSE & MPPSC study desk'
              : track === 'mppsc'
                ? 'MPPSC Prelims & Mains study desk'
                : `UPSC CSE ${db.settings.targetExamYear} · ${db.settings.optional} Optional`}
          </div>
        </div>
        {showUpsc && dates && (
          <div className="exam-countdown-strip">
            <button className="exam-pill" onClick={() => navigate('/calendar')} title={`Prelims: ${dates.prelims}`}>
              <span className="exam-pill-label">Prelims {db.settings.targetExamYear}</span>
              <b className="mono">{prelimsLeft}d</b>
            </button>
            <button className="exam-pill" onClick={() => navigate('/calendar')} title={`Mains: ${dates.mainsCommencement}`}>
              <span className="exam-pill-label">Mains</span>
              <b className="mono">{mainsLeft}d</b>
            </button>
          </div>
        )}
      </div>

      {/* Asymmetric Command Cockpit */}
      <div className="dashboard-primary-grid">
        <Card className="today-study-card dash-cockpit">
          <div className="row" style={{ width: '100%', justifyContent: 'space-between' }}>
            <span className="dash-cockpit-kicker">Today&apos;s Focus</span>
            <div className="row" style={{ gap: 6 }}>
              <span className="chip accent mono">{targetPct}%</span>
              <span className="chip">{forestLevel.name}</span>
            </div>
          </div>

          <div className="dash-cockpit-hero">
            <div>
              <div className="today-study-value mono">{fmtDuration(stats.todayMinutes)}</div>
              <div className="tiny muted">of {fmtDuration(db.settings.dailyTargetMinutes)} daily goal</div>
            </div>
            <div className="dash-cockpit-spark" title="7-day study trend">
              <Sparkline points={stats.days7.map((d) => d.minutes)} color="var(--accent)" height={44} />
            </div>
          </div>

          <Bar value={targetPct} />

          {/* 7-day consistency strip */}
          <div className="dash-week-dots" aria-label="Last 7 days study activity">
            {stats.days7.map((d) => (
              <div
                key={d.day}
                className={`dash-day-dot ${d.minutes > 0 ? 'active' : ''} ${d.day === today ? 'today' : ''}`}
                title={`${d.day}: ${fmtDuration(d.minutes)}`}
              >
                <span className="dot" />
                <span className="lbl">{d.day.slice(8)}</span>
              </div>
            ))}
          </div>

          <div className="today-study-meta">
            <span>
              <small>Streak</small>
              <b>{stats.streak}d</b>
            </span>
            <span>
              <small>Living trees</small>
              <b>{db.forest.livingTrees}</b>
            </span>
            <span>
              <small>Tasks done</small>
              <b>
                {stats.tasks.done}/{stats.tasks.today}
              </b>
            </span>
          </div>

          <div className="row wrap" style={{ gap: 8, marginTop: 'auto', width: '100%' }}>
            <button className="btn primary" onClick={() => navigate('/timer')}>
              <Icon name="timer" size={15} /> Start Focus
            </button>
            {unfinishedTest && (
              <button className="btn warn" onClick={() => navigate(`/runner/${encodeURIComponent(unfinishedTest.id)}`)}>
                <Icon name="play" size={13} /> Resume Test
              </button>
            )}
            <button className="btn ghost" onClick={() => navigate('/forest')}>
              <Icon name="forest" size={15} /> Canopy
            </button>
          </div>
        </Card>

        <Card className="todays-plan-card card-pad">
          <CardHead
            title="Today's Priority Plan"
            hint={`${todaysTasks.length} pending`}
            right={
              <button className="btn xs ghost" onClick={() => navigate('/tasks')}>
                Open planner →
              </button>
            }
          />
          <div className="dashboard-list">
            {todaysTasks.length === 0 ? (
              <div className="empty" style={{ padding: 32 }}>
                <div className="small">All caught up for today.</div>
                <button className="btn sm" onClick={() => navigate('/tasks')}>
                  <Icon name="plus" size={14} /> Add task
                </button>
              </div>
            ) : (
              todaysTasks.map((t) => {
                const overdue = t.deadline < today;
                const badgeText = overdue ? 'Overdue' : t.priority === 'critical' ? 'Critical' : t.priority === 'high' ? 'High' : t.startTime || 'Today';
                const badgeTone = overdue || t.priority === 'critical' ? 'bad' : t.priority === 'high' ? 'warn' : '';
                return (
                  <button key={t.id} className="dashboard-task-row" onClick={() => toggleTask(t.id, t.status !== 'completed')}>
                    <span className={`priority-dot ${overdue ? 'overdue' : t.priority}`} aria-hidden="true" />
                    <span>
                      <b>{t.name}</b>
                      <small>{t.subjectMapping || 'Study'}</small>
                    </span>
                    <span className={`chip ${badgeTone}`}>{badgeText}</span>
                  </button>
                );
              })
            )}
          </div>
        </Card>
      </div>

      {/* Standing & Track Cards */}
      <div className={`dashboard-support-grid ${showMppsc && showUpsc ? '' : 'single'}`}>
        {showMppsc && (
          <Card className="card-pad dash-track-card">
            <CardHead
              title="MPPSC Practice &amp; Syllabus"
              hint="PYQ bank coverage &amp; revision"
              right={
                <button className="btn xs primary" onClick={() => navigate('/smart')}>
                  <Icon name="smart" size={13} /> Smart Practice
                </button>
              }
            />
            <div className="dash-kpi-grid cols-3">
              <div className="dash-kpi">
                <span className="dash-kpi-label">Bank Covered</span>
                <b className="dash-kpi-val mono">
                  {uniqueAttempted}
                  <small>/{questionIndex.size}</small>
                </b>
                <Bar value={bankPct} />
              </div>
              <div className="dash-kpi">
                <span className="dash-kpi-label">1st-Attempt Acc</span>
                <b className="dash-kpi-val mono">{fmtPct(firstAcc)}</b>
                <span className="tiny muted">{firstScored.length} scored</span>
              </div>
              <div className="dash-kpi">
                <span className="dash-kpi-label">2026 Syllabus</span>
                <b className="dash-kpi-val mono">{mppscSyl.pct}%</b>
                <Bar value={mppscSyl.pct} tone="ok" />
              </div>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              <button className="btn sm" onClick={() => navigate('/test-centre')}>
                <Icon name="testCentre" size={14} /> PYQ Papers
              </button>
              <button className="btn sm" onClick={() => navigate('/mistakes')}>
                <Icon name="mistakes" size={14} /> Mistakes ({openMistakes})
              </button>
              <button className="btn sm" onClick={() => navigate('/q-revision')}>
                <Icon name="revision" size={14} /> Due Qs ({dueQRev})
              </button>
            </div>
          </Card>
        )}

        {showUpsc && (
          <Card className="card-pad dash-track-card">
            <CardHead
              title={`${db.settings.optional} & UPSC Syllabus`}
              hint={`${stats.syllabus.done}/${stats.syllabus.total} subtopics`}
              right={<span className="chip geo mono">{stats.syllabus.pct}%</span>}
            />
            <div className="dash-kpi-grid cols-2">
              <div className="dash-kpi">
                <span className="dash-kpi-label">Active Lecture Series</span>
                <strong className="dash-kpi-title">{activeLec ? activeLec.subject : 'No series yet'}</strong>
                {activeLecProg ? (
                  <>
                    <span className="tiny muted">
                      {activeLecProg.count}/{activeLecProg.total} lectures ({activeLecProg.pct}%)
                    </span>
                    <Bar value={activeLecProg.pct} tone="geo" />
                  </>
                ) : (
                  <span className="tiny muted">Add in Geo Lectures</span>
                )}
              </div>
              <div className="dash-kpi">
                <span className="dash-kpi-label">R1–R5 Queue</span>
                <b className="dash-kpi-val mono">{stats.revision.dueToday + stats.revision.overdue} due</b>
                <span className="tiny muted">{stats.revision.overdue} overdue</span>
              </div>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              <button className="btn sm geo" onClick={() => navigate('/lectures')}>
                <Icon name="lectures" size={14} /> Geo Lectures
              </button>
              <button className="btn sm" onClick={() => navigate('/syllabus')}>
                <Icon name="syllabus" size={14} /> Syllabus
              </button>
              <button className="btn sm" onClick={() => navigate('/answers')}>
                <Icon name="answers" size={14} /> Answers ({db.answers.length})
              </button>
            </div>
          </Card>
        )}
      </div>

      {/* Charts */}
      <div className="dashboard-section-title">
        <h2>Weekly Momentum</h2>
        <button className="btn xs ghost" onClick={() => navigate('/analytics')}>
          Full analytics →
        </button>
      </div>
      <div className="dashboard-analytics-grid">
        <Card className="study-hours-chart card-pad">
          <CardHead title="7-Day Study Hours" hint={fmtDuration(stats.weekMinutes) + ' this week'} />
          <div style={{ paddingTop: 12 }}>
            <ColumnsChart
              data={stats.days7.map((d) => ({
                label: d.day.slice(5),
                values: [{ name: 'Hours', value: Math.round((d.minutes / 60) * 10) / 10 }],
              }))}
              height={165}
            />
          </div>
        </Card>

        {showUpsc ? (
          <Card className="card-pad">
            <CardHead title="UPSC Paper Progress" hint={`${papers.length} papers tracked`} />
            <div style={{ paddingTop: 12 }}>
              <HBars rows={papers.slice(0, 6).map((p) => ({ label: p.paper.title, pct: p.pct }))} />
            </div>
          </Card>
        ) : (
          <Card className="card-pad">
            <CardHead title="14-Day Task Completion" hint="Created vs completed" />
            <div style={{ paddingTop: 12 }}>
              <LineChart
                series={[
                  { name: 'Created', color: 'var(--accent)', points: trend.map((x) => x.created) },
                  { name: 'Done', color: 'var(--ok)', points: trend.map((x) => x.completed) },
                ]}
                xLabels={trend.map((x) => x.day.slice(5))}
                height={165}
              />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
