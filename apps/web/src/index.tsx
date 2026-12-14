import '@ex-operato/design-kit/styles.css';
import './styles.css';
import Train from './pages/Train';
import Login from './pages/Login';
import {render} from 'solid-js/web';
import History from './pages/History';
import Settings from './pages/Settings';
import Calibrate from './pages/Calibrate';
import {Layout} from './components/Layout';
import {watchWeapons} from './lib/weapons';
import {startRealtime} from './lib/realtime';
import AuthCallback from './pages/AuthCallback';
import {Navigate, Route, Router} from '@solidjs/router';

startRealtime();
watchWeapons();

render(
  () => (
    <Router>
      <Route path="/login" component={Login} />
      <Route path="/auth/callback" component={AuthCallback} />
      <Route path="/" component={Layout}>
        <Route path="/" component={Train} />
        <Route path="/calibrate/:id?" component={Calibrate} />
        <Route path="/history" component={History} />
        <Route path="/settings" component={Settings} />
        <Route path="*" component={() => <Navigate href="/" />} />
      </Route>
    </Router>
  ),
  document.getElementById('root')!,
);
