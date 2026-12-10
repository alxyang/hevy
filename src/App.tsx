import { ClimbScreen } from './components/ClimbScreen';
import { HistoryScreen } from './components/HistoryScreen';
import { ActivePill, AlarmOverlay, NoticeBanner, RestBar, TabBar } from './components/Overlays';
import { RoutinesScreen } from './components/RoutinesScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { dismissRinging, ringStore, useEngine } from './lib/engine';
import { useRoute, useWakeLock } from './lib/hooks';
import { useApp, useStore } from './lib/store';

export function App() {
  useEngine();
  const route = useRoute();
  const active = useApp((s) => s.active);
  const keepAwake = useApp((s) => s.settings.keepAwake);
  const notice = useApp((s) => s.notice);
  const ringing = useStore(ringStore, (m) => m);
  // Hold the screen on through each rest and the "Rest's up" screen; let it lock while you climb.
  useWakeLock(keepAwake && (active?.timer != null || ringing !== null));

  let screen;
  switch (route.tab) {
    case 'routines':
      screen = <RoutinesScreen id={route.id} />;
      break;
    case 'history':
      screen = <HistoryScreen id={route.id} />;
      break;
    case 'settings':
      screen = <SettingsScreen />;
      break;
    default:
      screen = <ClimbScreen />;
  }

  const showRestBar = active?.timer != null;
  return (
    <div className={`app ${showRestBar ? 'with-rest-bar' : ''}`}>
      <main>
        {notice && <NoticeBanner text={notice} />}
        {screen}
      </main>
      <div className="bottom">
        {active && showRestBar && <RestBar session={active} />}
        {active && !showRestBar && route.tab !== 'climb' && <ActivePill session={active} />}
        <TabBar current={route.tab} live={active !== null} />
      </div>
      {ringing && <AlarmOverlay message={ringing} onDismiss={dismissRinging} />}
    </div>
  );
}
