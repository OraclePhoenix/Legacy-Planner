import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Button, Modal } from './ui.jsx';
import { t } from '../words.jsx';

const FeedbackContext = createContext(null);

// notify(text) shows a short message; notify(text, 'error') a problem.
// confirm({ text, action }) asks first and resolves to true or false.
export function FeedbackProvider({ children }) {
  const [notice, setNotice] = useState(null);
  const [question, setQuestion] = useState(null);

  const notify = useCallback((text, kind = 'info') => setNotice({ text, kind }), []);
  const confirm = useCallback((ask) => new Promise((resolve) => { setQuestion({ ...ask, resolve }); }), []);
  const answer = (yes) => { question.resolve(yes); setQuestion(null); };

  useEffect(() => {
    if (!notice || notice.kind === 'error') return undefined;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <FeedbackContext.Provider value={{ notify, confirm }}>
      {children}
      <div className="notices" aria-live="polite">
        {notice && (
          <div className={`notice notice-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : undefined}>
            <span>{notice.text}</span>
            <Button look="plain" onClick={() => setNotice(null)}>{t('common.close')}</Button>
          </div>
        )}
      </div>
      <Modal open={Boolean(question)} title={question?.text} onClose={() => answer(false)}>
        <div className="actions">
          <Button onClick={() => answer(false)}>{t('common.cancel')}</Button>
          <Button look={question?.safe ? 'primary' : 'danger'} onClick={() => answer(true)}>{question?.action}</Button>
        </div>
      </Modal>
    </FeedbackContext.Provider>
  );
}

export const useFeedback = () => useContext(FeedbackContext);

// Runs one request at a time, shows its result, and reports problems the same way everywhere.
export function useAction() {
  const { notify } = useFeedback();
  const [busy, setBusy] = useState(false);
  const run = async (fn, done) => {
    setBusy(true);
    try {
      const result = await fn();
      if (done) notify(typeof done === 'function' ? done(result) : done);
      return true;
    } catch (err) {
      notify(err.message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return [run, busy];
}
