import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const card = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius',
  backgroundColor: 'color.background.neutral.subtle',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
});

function Sources({ ids = [], sources }) {
  // One link per distinct source label: "Comment by Priya (3)" instead of three identical links.
  const byLabel = new Map();
  for (const s of ids.map((id) => sources[id]).filter(Boolean)) {
    const prev = byLabel.get(s.label);
    byLabel.set(s.label, prev ? { ...prev, n: prev.n + 1 } : { ...s, n: 1 });
  }
  const found = [...byLabel.values()].map((s) => ({ ...s, label: s.n > 1 ? `${s.label} (${s.n})` : s.label }));
  if (!found.length) return null;
  return (
    <Inline space="space.100" shouldWrap>
      {found.map((s, i) => (
        <Link key={i} href={s.url} openNewTab>
          {s.label.length > 40 ? `${s.label.slice(0, 40)}…` : s.label}
        </Link>
      ))}
    </Inline>
  );
}

function Section({ title, items, render }) {
  return (
    <Stack space="space.075">
      <Heading size="xsmall">{title}</Heading>
      {items?.length ? items.map(render) : <Text color="color.text.subtlest">None found</Text>}
    </Stack>
  );
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function ago(iso) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

const TRIGGER_LABEL = { assigned: 'prepared on reassignment', manual: 'generated on request', rovo: 'generated via Rovo' };

function App() {
  const [rec, setRec] = useState();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState();

  useEffect(() => {
    invoke('getBrief')
      .then(setRec)
      .catch((e) => setErr(String(e.message || e)))
      .finally(() => setLoading(false));
  }, []);

  const regenerate = async () => {
    setBusy(true);
    setErr(undefined);
    try {
      setRec(await invoke('regenerate'));
    } catch (e) {
      setErr(String(e.message || e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner label="Loading brief" />;

  const action = (
    <Button appearance={rec ? 'subtle' : 'primary'} onClick={regenerate} isDisabled={busy}>
      {busy ? 'Reading the history…' : rec ? 'Refresh' : 'Catch me up'}
    </Button>
  );

  if (!rec) {
    return (
      <Stack space="space.150">
        <Text>No brief yet. Handoff prepares one automatically when this issue is reassigned, or you can build one now.</Text>
        {err && <SectionMessage appearance="error"><Text>{err}</Text></SectionMessage>}
        <Box>{action}</Box>
      </Stack>
    );
  }

  const b = rec.brief;
  const s = rec.stats;
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance={rec.mode === 'ai' ? 'new' : 'default'}>{rec.mode === 'ai' ? 'AI brief' : 'Basic brief'}</Lozenge>
          <Text size="small" color="color.text.subtle">
            For {rec.newOwner} · {TRIGGER_LABEL[rec.trigger] || ''} {ago(rec.generatedAt)}
          </Text>
        </Inline>
        {action}
      </Inline>

      {err && <SectionMessage appearance="error"><Text>{err}</Text></SectionMessage>}

      <Box xcss={card}>
        <Stack space="space.100">
          <Text weight="bold">{b.tldr}</Text>
          <Text>{b.currentState}</Text>
        </Stack>
      </Box>

      <Section
        title="Decisions made"
        items={b.decisions}
        render={(d, i) => (
          <Stack key={i} space="space.050">
            <Text>✓ {d.text}</Text>
            <Sources ids={d.sources} sources={rec.sources} />
          </Stack>
        )}
      />
      <Section
        title="Open questions"
        items={b.openQuestions}
        render={(q, i) => (
          <Stack key={i} space="space.050">
            <Text>? {q.text}</Text>
            <Sources ids={q.sources} sources={rec.sources} />
          </Stack>
        )}
      />
      <Section
        title="Who to ask"
        items={b.whoToAsk}
        render={(p, i) => (
          <Stack key={i} space="space.050">
            <Text>
              <Strong>{p.name}</Strong> · {p.why}
            </Text>
            <Sources ids={p.sources} sources={rec.sources} />
          </Stack>
        )}
      />
      <Section title="Suggested next steps" items={b.nextSteps} render={(n, i) => <Text key={i}>→ {n}</Text>} />

      <Text size="small" color="color.text.subtlest">
        Read {plural(s.comments, 'comment')}, {plural(s.changes, 'status/owner change')}, {plural(s.links, 'linked issue')} and{' '}
        {plural(s.pages, 'Confluence page')}.
        {rec.mode === 'basic' ? ' AI was unavailable, so this brief uses keyword rules.' : ''}
      </Text>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
