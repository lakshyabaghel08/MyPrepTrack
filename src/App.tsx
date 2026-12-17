import { Analytics } from './pages/Analytics';
import { AnswerWriting } from './pages/AnswerWriting';
import { AuthPage } from './pages/Auth';
import { CalendarPage } from './pages/Calendar';
import { CurrentAffairs } from './pages/CurrentAffairs';
import { Dashboard } from './pages/Dashboard';
import { Forest } from './pages/Forest';
import { Lectures } from './pages/Lectures';
import { MistakeBook } from './pages/MistakeBook';
import { MppscSyllabus } from './pages/MppscSyllabus';
import { QuestionBank } from './pages/QuestionBank';
import { QuestionRevision } from './pages/QuestionRevision';
import { Revision } from './pages/Revision';
import { Settings } from './pages/Settings';
import { SmartPractice } from './pages/SmartPractice';
import { StudyHours } from './pages/StudyHours';
import { Syllabus } from './pages/Syllabus';
import { Tasks } from './pages/Tasks';
import { TestCentre } from './pages/TestCentre';
import { TestReport } from './pages/TestReport';
import { TestRunner } from './pages/TestRunner';
import { Tests } from './pages/Tests';
import { Timer } from './pages/Timer';
import { TopicPractice } from './pages/TopicPractice';
import { PracticeProvider } from './store/practiceStore';
import { StoreProvider, useStore } from './store/store';
import { AppShell } from './ui/AppShell';
import { FocusTimerProvider } from './ui/focusTimer';
import { useRoute } from './ui/router';
import { ToastProvider } from './ui/toast';

function Router() {
  const [route] = useRoute();
  const { authState } = useStore();

  if (authState === 'loading') {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <img
            className="brand-mark"
            src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
            alt=""
            style={{ width: 44, height: 44, margin: '0 auto 10px' }}
          />
          <div className="muted small">Loading PrePTracK…</div>
        </div>
      </div>
    );
  }

  if (authState === 'gate') return <AuthPage />;

  const page = (() => {
    switch (route) {
      case '/dashboard': return <Dashboard />;
      case '/timer': return <Timer />;
      case '/forest': return <Forest />;
      case '/tasks': return <Tasks />;
      case '/calendar': return <CalendarPage />;
      case '/syllabus': return <Syllabus />;
      case '/revision': return <Revision />;
      case '/lectures': return <Lectures />;
      case '/tests': return <Tests />;
      case '/answers': return <AnswerWriting />;
      case '/current-affairs': return <CurrentAffairs />;
      case '/hours': return <StudyHours />;
      case '/analytics': return <Analytics />;
      case '/test-centre': return <TestCentre />;
      case '/topic':
      case '/custom': return <TopicPractice />;
      case '/smart': return <SmartPractice />;
      case '/runner': return <TestRunner />;
      case '/report': return <TestReport />;
      case '/mistakes': return <MistakeBook />;
      case '/q-revision': return <QuestionRevision />;
      case '/mppsc-syllabus': return <MppscSyllabus />;
      case '/bank': return <QuestionBank />;
      case '/settings': return <Settings />;
      default: return <Dashboard />;
    }
  })();

  return <AppShell>{page}</AppShell>;
}

export default function App() {
  return (
    <StoreProvider>
      <ToastProvider>
        <PracticeProvider>
          <FocusTimerProvider>
            <Router />
          </FocusTimerProvider>
        </PracticeProvider>
      </ToastProvider>
    </StoreProvider>
  );
}
