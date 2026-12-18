import '@ex-operato/design-kit/styles.css';
import './styles.css';
import Train from './pages/Train';
import Login from './pages/Login';
import {client} from './lib/client';
import History from './pages/History';
import Settings from './pages/Settings';
import Register from './pages/Register';
import {SIGNUP_DISABLED} from './config';
import Calibrate from './pages/Calibrate';
import {Layout} from './components/Layout';
import {StrictMode, useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import ResetPassword from './pages/ResetPassword';
import ForgotPassword from './pages/ForgotPassword';
import {interceptLinks} from '@ex-operato/design-kit';
import {Redirect, Route, Switch, useLocation} from 'wouter';

function Links() {
  const [, navigate] = useLocation();
  useEffect(() => interceptLinks(navigate), [navigate]);
  return null;
}

const LoginRedirect = () => <Redirect to="/login" replace />;

client.start();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Links />
    <Switch>
      <Route path="/login" component={Login} />
      <Route path="/register" component={SIGNUP_DISABLED ? LoginRedirect : Register} />
      <Route path="/forgot-password" component={ForgotPassword} />
      <Route path="/reset-password" component={ResetPassword} />
      <Route>
        <Layout>
          <Switch>
            <Route path="/" component={Train} />
            <Route path="/calibrate/:id?" component={Calibrate} />
            <Route path="/history" component={History} />
            <Route path="/settings" component={Settings} />
            <Route>
              <Redirect to="/" />
            </Route>
          </Switch>
        </Layout>
      </Route>
    </Switch>
  </StrictMode>,
);
