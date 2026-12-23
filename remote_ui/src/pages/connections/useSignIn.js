import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../app/api.js';
import { problemOf } from '../../app/problem.js';
import { useLanguage, useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';

const LOOK_AGAIN = 1000;

// The sign-in at Google: a window that Google sends back to the mirror, and the mirror tells this page how it ended.
//   onDone  something can be different now
// -> { isBusy, problem, signIn }
export const useSignIn = (onDone) => {
  const { connections: { google: t } } = useTexts();
  const language = useLanguage();
  const [state, setState] = useState({ isBusy: false, problem: '' });
  const popup = useRef(null);

  const end = useCallback((problem = '') => {
    popup.current = null;
    setState({ isBusy: false, problem });
    if (problem) announce(problem);
    onDone();
  }, [onDone]);

  const { isBusy } = state;
  useEffect(() => {
    if (!isBusy) return undefined;
    const hear = ({ origin, data }) => {
      if (origin !== window.location.origin || data?.type !== 'mirrorial-google-auth') return;
      end(data.success ? '' : t.problems[data.payload?.code] ?? t.problems.failed_at_google);
      if (data.success) announce(t.isConnected);
    };
    // Somebody has closed the window, or the browser has cut it off from this page. What came of it the mirror knows.
    const timer = setInterval(() => { if (popup.current?.closed) end(); }, LOOK_AGAIN);
    window.addEventListener('message', hear);
    return () => {
      clearInterval(timer);
      window.removeEventListener('message', hear);
    };
  }, [isBusy, end, t]);

  const signIn = async () => {
    // At once: a browser stops a window that comes later than the press.
    const opened = window.open('about:blank', 'mirrorial-google-auth', 'popup=yes,width=540,height=720');
    if (!opened) {
      setState({ isBusy: false, problem: t.problems.blocked });
      announce(t.problems.blocked);
      return;
    }
    popup.current = opened;
    setState({ isBusy: true, problem: '' });
    try {
      const { startPath } = await api.post('/auth/google/init', { language });
      opened.location.href = new URL(startPath, window.location.href).href;
    } catch (error) {
      opened.close();
      end(problemOf(error));
    }
  };
  return { ...state, signIn };
};
