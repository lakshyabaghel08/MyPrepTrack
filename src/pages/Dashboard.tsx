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
import { ColumnsChart, HBars, LineChart } from '../ui/charts';
import { Bar, Card, CardHead } from '../ui/components';
import { Icon } from '../ui/icons';
import { navigate } from '../ui/router';

export function Dashboard() {
  const { db, toggleTask } = useStore();
  const { questionIndex, attempts, mistakes, revisions, tests, mppscSyllabusProgress } = usePractice();
  const [timelineOpen, setTimelineOpen] = useState(false);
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
  const firstScored = useMemo(() => attempts.filter((a) => a.is_first_attempt && (a.outcome === 'correct' || a.outcome === 'incorrect')), [attempts]);
  const firstAcc = firstScored.length ? firstScored.filter((a) => a.outcome === 'correct').length / firstScored.length : NaN;
  const unfinishedTest = useMemo(() => tests.find((t) => t.status === 'in_progress' || t.status === 'paused'), [tests]);

  const activeLec = db.lectures.find((l) => l.status === 'in_progress') ?? db.lectures[0] ?? null;
  const activeLecProg = activeLec ? lectureProgress(activeLec) : null;

  return (
    <>
      <div className="page-head dashboard-head">
        <div>
          <span className="eyebrow">Study Command Centre</span>
          <h1>{greetingFor()}</h1>
          <div className="sub">
            {track === 'combined'
              ? 'Unified UPSC CSE & MPPSC workspace'
              : track === 'mppsc'
                ? 'MPPSC Prelims & Mains workspace'
                : `UPSC CSE ${db.settings.targetExamYear} · ${db.settings.optional} Optional`}
          </div>
        </div>
        {showUpsc && dates && (
          <div className={`exam-timeline ${timelineOpen ? 'open' : ''}`}>
            <button className="exam-timeline-toggle" onClick={() => setTimelineOpen((v) => !v)}>
              <Icon name="chevronRight" size={14} className="caret" />
              <span>
                UPSC Prelims {db.settings.targetExamYear}: <b>{prelimsLeft}d</b>
              </span>
            </button>
            <div className="exam-timeline-list">
              <div className="row" style={{ justifyContent: 'space-between' }}><span>Prelims ({dates.prelims})</span><b>{prelimsLeft} days</b></div>
              <div className="row" style={{ justifyContent: 'space-between' }}><span>Mains ({dates.mainsCommencement})</span><b>{mainsLeft} days</b></div>
            </div>
          </div>
        )}
      </div>

      {/* Primary Today Row */}
      <div className="dashboard-primary-grid">
        <Card className="today-study-card">
          <span className="eyebrow">Today's Focus &amp; Forest</span>
          <div className="today-study-value mono">{fmtDuration(stats.todayMinutes)}</div>
          <div className="tiny muted">
            Target: {fmtDuration(db.settings.dailyTargetMinutes)} · {forestLevel.name}
          </div>
          <Bar value={Math.min(100, (stats.todayMinutes / db.settings.dailyTargetMinutes) * 100)} tone="ok" />
          <div className="today-study-meta">
            <span><small>Streak</small><b>{stats.streak}d</b></span>
            <span><small>Living trees</small><b>{db.forest.livingTrees}</b></span>
            <span><small>Tasks done</small><b>{stats.tasks.done}/{stats.tasks.today}</b></span>
          </div>
          <div className="row wrap" style={{ gap: 8, marginTop: 'auto' }}>
            <button className="btn primary" onClick={() => navigate('/timer')}>
              <Icon name="timer" size={15} /> Start Focus
            </button>
            <button className="btn" onClick={() => navigate('/forest')}>
              <Icon name="forest" size={15} /> Forest
            </button>
          </div>
        </Card>

        <Card className="todays-plan-card card-pad">
          <CardHead
            title="Today's Plan"
            hint={`${todaysTasks.length} pending`}
            right={<button className="btn xs ghost" onClick={() => navigate('/tasks')}>Open planner</button>}
          />
          <div className="dashboard-list">
            {todaysTasks.length === 0 ? (
              <div className="empty" style={{ padding: 24 }}>
                <div className="small">No pending tasks for today.</div>
                <button className="btn sm" onClick={() => navigate('/tasks')}>
                  <Icon name="plus" size={14} /> Plan today
                </button>
              </div>
            ) : (
              todaysTasks.map((t) => (
                <button key={t.id} className="dashboard-task-row" onClick={() => toggleTask(t.id, t.status !== 'completed')}>
                  <span className={`priority-dot ${t.deadline < today ? 'overdue' : t.priority}`} />
                  <span>
                    <b>{t.name}</b>
                    <small>{t.subjectMapping || 'Study'}</small>
                  </span>
                  <em>{t.deadline < today ? 'Overdue' : t.startTime || 'Today'}</em>
                </button>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Standing & Quick Actions */}
      <div className="dashboard-support-grid">
        {showMppsc && (
          <Card className="card-pad">
            <CardHead
              title="MPPSC PYQ &amp; Syllabus"
              hint="Bank coverage & revision"
              right={
                <button className="btn xs primary" onClick={() => navigate('/smart')}>
                  <Icon name="smart" size={13} /> Smart Practice
                </button>
              }
            />
            <div className="grid cols-3" style={{ gap: 10, marginBottom: 14 }}>
              <div className="subject-box"><div className="tiny muted">Bank Covered</div><b className="mono">{uniqueAttempted}/{questionIndex.size}</b></div>
              <div className="subject-box"><div className="tiny muted">1st-Attempt Acc</div><b className="mono">{fmtPct(firstAcc)}</b></div>
              <div className="subject-box"><div className="tiny muted">2026 Syllabus</div><b className="mono">{mppscSyl.pct}%</b></div>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              {unfinishedTest && (
                <button className="btn sm warn" onClick={() => navigate(`/runner/${encodeURIComponent(unfinishedTest.id)}`)}>
                  <Icon name="play" size={12} /> Resume: {unfinishedTest.label}
                </button>
              )}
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
          <Card className="geo-priority-card card-pad">
            <div className="geo-card-heading">
              <div>
                <span className="eyebrow">UPSC CSE Track</span>
                <h2>{db.settings.optional} &amp; Syllabus</h2>
              </div>
              <div className="geo-overall">
                <b className="mono">{stats.syllabus.pct}%</b>
                <span>{stats.syllabus.done}/{stats.syllabus.total} subtopics</span>
              </div>
            </div>
            <div className="geo-card-content">
              <div>
                <span className="tiny muted">Active Lecture Series</span>
                <strong>{activeLec ? activeLec.subject : 'No series yet'}</strong>
                <p>{activeLecProg ? `${activeLecProg.count}/${activeLecProg.total} lectures (${activeLecProg.pct}%)` : 'Add in Geo Lectures'}</p>
              </div>
              <div>
                <span className="tiny muted">R1–R5 Queue</span>
                <strong>{stats.revision.dueToday + stats.revision.overdue} due</strong>
                <p>{stats.revision.overdue} overdue</p>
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

        <Card className="quick-actions-card card-pad">
          <CardHead title="Quick Launch" />
          <div className="quick-action-grid">
            <button onClick={() => navigate('/timer')}><Icon name="timer" size={18} />Focus</button>
            <button onClick={() => navigate('/topic')}><Icon name="topic" size={18} />Topic Drill</button>
            <button onClick={() => navigate('/current-affairs')}><Icon name="affairs" size={18} />Current Affairs</button>
            <button onClick={() => navigate('/analytics')}><Icon name="analytics" size={18} />Analytics</button>
          </div>
        </Card>
      </div>

      {/* Charts */}
      <div className="dashboard-section-title">
        <div>
          <span className="eyebrow">Insights</span>
          <h2>Weekly Momentum</h2>
        </div>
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
              height={155}
            />
          </div>
        </Card>

        {showUpsc ? (
          <Card className="card-pad">
            <CardHead title="UPSC Paper Progress" />
            <div style={{ paddingTop: 12 }}>
              <HBars rows={papers.slice(0, 6).map((p) => ({ label: p.paper.title, pct: p.pct }))} />
            </div>
          </Card>
        ) : (
          <Card className="card-pad">
            <CardHead title="14-Day Task Completion" />
            <div style={{ paddingTop: 12 }}>
              <LineChart
                series={[
                  { name: 'Created', color: 'var(--accent)', points: trend.map((x) => x.created) },
                  { name: 'Done', color: 'var(--ok)', points: trend.map((x) => x.completed) },
                ]}
                xLabels={trend.map((x) => x.day.slice(5))}
                height={155}
              />
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
