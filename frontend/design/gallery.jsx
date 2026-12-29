// Every theme value and component on one page, drawn by the app's own code.
// `npm run dev`, then http://localhost:3000/gallery.html. Not part of either app.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import theme from './theme.json';
import { FeedbackProvider, useFeedback } from '../src/components/feedback.jsx';
import {
  Alert, AreaField, Button, Card, CheckField, FormSheet, PageHead, PasswordField, Progress, Row, Rows, SelectField, Status, SwitchField, TextField,
} from '../src/components/ui.jsx';
import { useForm } from '../src/hooks.js';
import '../src/styles.css';

const swatch = { width: 88, height: 44, borderRadius: 'var(--radius-control)', border: '1px solid var(--line)', flex: 'none' };
const real = (group) => Object.entries(theme[group]).filter(([k]) => !k.startsWith('$'));

function Components() {
  const { notify, confirm } = useFeedback();
  const [sheet, setSheet] = useState(false);
  const [, bind] = useForm({ text: 'Blue folder', long: 'Study, second drawer.', pick: 'b', tick: true, on: true, secret: '' });
  return (
    <>
      <Card title="Buttons">
        <div className="actions">
          <Button look="primary">primary</Button><Button>quiet</Button><Button look="danger">danger</Button><Button look="plain">plain</Button><Button look="primary" disabled>disabled</Button>
        </div>
      </Card>
      <Card title="Fields">
        <TextField label="TextField" hint="With a hint" {...bind('text')} />
        <PasswordField fresh {...bind('secret')} />
        <SelectField label="SelectField" options={[{ value: 'a', label: 'First' }, { value: 'b', label: 'Second' }]} {...bind('pick')} />
        <AreaField label="AreaField" rows={3} {...bind('long')} />
        <CheckField label="CheckField" detail="With a detail" {...bind('tick')} />
        <SwitchField label="SwitchField" {...bind('on')} />
      </Card>
      <Card title="Rows, status and progress" aside={<span className="muted">aside</span>}>
        <Rows>
          <Row title="Row" detail="detail" note="note" after={<Status value="sent" words="send.status" />} />
          <Row title="Row that opens" detail="onOpen" onOpen={() => {}} after={<Status value="scheduled" words="send.status" />} />
          <Row title="Row that is done" done after={<Status value="failed" words="send.status" />} />
        </Rows>
        <Progress label="Progress" value={4} total={9} />
      </Card>
      <Card title="Messages to the reader">
        <Alert kind="info">info</Alert><Alert kind="warning">warning</Alert><Alert>error</Alert>
        <div className="actions">
          <Button onClick={() => notify('Saved.')}>notify</Button>
          <Button onClick={() => notify('That did not work.', 'error')}>notify error</Button>
          <Button onClick={() => confirm({ text: 'Delete this?', action: 'Delete' })}>confirm</Button>
          <Button onClick={() => setSheet(true)}>FormSheet</Button>
        </div>
      </Card>
      <FormSheet open={sheet} title="FormSheet" onClose={() => setSheet(false)} submit={async () => setSheet(false)} onDelete={() => setSheet(false)}>
        <TextField label="TextField" {...bind('text')} />
      </FormSheet>
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <FeedbackProvider>
    <main style={{ padding: 'var(--space-5)' }}>
      <PageHead title="Design gallery" intro="Drawn by the app's own code from theme.json. Switch your device between light and dark to see both." />
      <Card title="Color">
        <Rows>
          {real('color').map(([name, c]) => <Row key={name} title={name} detail={c.use} before={<span style={{ ...swatch, background: `var(--${name})` }} />} after={<code>{c.light} / {c.dark}</code>} />)}
        </Rows>
      </Card>
      <Card title="Text">
        {real('text').map(([name, s]) => <p key={name} style={{ fontSize: `var(--text-${name})` }}>{name} <span className="hint">{s.value}, {s.use}</span></p>)}
      </Card>
      <Components />
    </main>
  </FeedbackProvider>,
);
