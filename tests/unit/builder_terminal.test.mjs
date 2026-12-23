// The terminal a Builder shows for a scenario that runs something: which
// scenarios get one, what the prompt types, and how a message prints line by
// line. Every pack in src/data/builders is checked too, so a new scenario
// always types a command the pack holds.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import {
  commandLines, commandOf, cronLines, fillLine, programOf, requestLines, runLines, runsInTerminal, sentences, shellLines, transcript,
} from '../../src/lib/builder_terminal.mjs';

const DIR = 'src/data/builders';
const PACKS = await Promise.all(readdirSync(DIR).filter((f) => f.endsWith('.mjs')).sort().map(async (f) => (await import(`../../${DIR}/${f}`)).PACK));

// A scenario of our own: two parts, one link, and whatever the test adds.
const scen = (extra = {}, start = {}) => ({
  verb: '', output: '',
  parts: [{ id: 'a', kind: 'Pod', name: 'client', yaml: 'x: 1', ...start }, { id: 'b', kind: 'Service', name: 'web', yaml: 'y: 2' }],
  links: [{ id: 'l', from: 'a', to: 'b', rules: [], ok: 'ok' }],
  route: ['l'],
  ...extra,
});

test('a scenario that runs something plays in a terminal, and a diagram does not', () => {
  assert.equal(runsInTerminal(scen()), false);
  assert.equal(runsInTerminal(scen({ output: 'Response' })), false);
  assert.equal(runsInTerminal(scen({ output: 'Review Result', verb: 'Submit Review' })), false);
  assert.equal(runsInTerminal(scen({ verb: 'Run Script' })), true);
  assert.equal(runsInTerminal(scen({}, { kind: 'Terminal' })), true);
  for (const output of ['Terminal', 'kubectl Output', 'CI Log', 'Pod Logs', 'Workflow Run', 'backup.log', 'argocd app get']) {
    assert.equal(runsInTerminal(scen({ verb: 'Apply', output })), true, output);
  }
});

test('the Bash pack runs in a terminal, and a pack that names its own command types it', () => {
  const pack = (key) => PACKS.find((p) => p.key === key);
  assert.ok(pack('bash').scenarios.every((s) => runsInTerminal(s)));
  for (const s of PACKS.flatMap((p) => p.scenarios).filter((x) => x.command !== undefined)) assert.equal(commandOf(s).own, true, s.key);
});

test('shell lines: $ marks the commands, a backslash carries a command on', () => {
  const part = { kind: 'Terminal', yaml: '# note\n$ curl -fsSLO {{src}} \\\n    --retry 2\nsome output\n$ ls' };
  assert.deepEqual(shellLines(part), [
    { text: 'curl -fsSLO {{src}} \\', cont: false }, { text: '--retry 2', cont: true }, { text: 'ls', cont: false },
  ]);
});

test('shell lines without $: every line that reads as a command, and a blank only in a Terminal', () => {
  assert.deepEqual(shellLines({ kind: 'Laptop', yaml: '# laptop\nip link set eth0 up\n\n./run.sh\n{{ignore}}' }), [
    { text: 'ip link set eth0 up', cont: false }, { text: './run.sh', cont: false },
  ]);
  assert.deepEqual(shellLines({ kind: 'Terminal', yaml: '# Who else sets it?\n{{search}}' }), [{ text: '{{search}}', cont: false }]);
  // A backslash on the last line has nothing to carry on to.
  assert.deepEqual(shellLines({ kind: 'Laptop', yaml: 'echo hi \\' }), [{ text: 'echo hi \\', cont: false }]);
});

test('a crontab line runs its command field, and a CI step its run: line', () => {
  assert.deepEqual(cronLines({ yaml: '# min hour\n0 2 * * * /opt/backup.sh {{redir}}\n\n5 4 * * *' }), [{ text: '/opt/backup.sh {{redir}}', cont: false }]);
  assert.deepEqual(runLines({ yaml: 'steps:\n  - run: ./check.sh {{chain}} ./deploy.sh\n  - run: >\n      long\n  - run: |' }), [{ text: './check.sh {{chain}} ./deploy.sh', cont: false }]);
});

test('a client part on the route sends its request line, and a YAML key is not a command', () => {
  assert.deepEqual(requestLines({ kind: 'Pod', yaml: '# A pod calls the app.\ncurl http://{{host}}:{{port}}/' }), [{ text: 'curl http://{{host}}:{{port}}/', cont: false }]);
  assert.deepEqual(requestLines({ kind: 'Pod', yaml: 'apiVersion: v1\nkind: Pod\n  - name: web' }), []);
  assert.deepEqual(requestLines({ kind: 'Service', yaml: 'curl http://web/' }), []);
  const s = scen({}, { kind: 'Pod', yaml: 'curl http://{{host}}/' });
  assert.deepEqual(commandOf(s), { part: 'a', lines: [{ text: 'curl http://{{host}}/', cont: false }] });
});

test('the command comes from the route start, then a script, then the verb, then the result', () => {
  assert.deepEqual(commandOf(scen({}, { lang: 'Shell', yaml: 'dig shop.example.com A' })), { part: 'a', lines: [{ text: 'dig shop.example.com A', cont: false }] });
  assert.deepEqual(commandOf(scen({}, { lang: 'crontab', yaml: '30 2 * * * /opt/import.sh' })).lines, [{ text: '/opt/import.sh', cont: false }]);
  assert.deepEqual(commandOf(scen({}, { yaml: 'steps:\n  - run: make' })).lines, [{ text: 'make', cont: false }]);
  // The scenario's own language counts when the part names none.
  assert.equal(commandOf(scen({ lang: 'Shell' }, { yaml: 'ping -c 1 10.0.0.1' })).part, 'a');
  const script = (name) => scen({}, { kind: 'Script', name }).parts;
  assert.equal(commandOf(scen({ parts: script('backup.sh') })).lines[0].text, './backup.sh');
  assert.equal(commandOf(scen({ parts: script('report.py') })).lines[0].text, 'python3 report.py');
  assert.equal(commandOf(scen({ verb: 'Run git commit' })).lines[0].text, 'git commit');
  assert.equal(commandOf(scen({ verb: 'Run app.py' })).lines[0].text, 'python3 app.py');
  assert.equal(commandOf(scen({ verb: 'Run main.rb now' })).lines[0].text, 'main.rb now');
  assert.equal(commandOf(scen({ output: 'argocd app get' })).lines[0].text, 'argocd app get');
  // A one-word verb, a story verb and an output name are not commands: there is no command at all, never a # comment.
  for (const extra of [{ verb: 'Run curl' }, { verb: 'Run the Night' }, { verb: 'Push Commit', output: 'kubectl Output' }]) {
    assert.deepEqual(commandOf(scen(extra)), { part: null, lines: [] });
  }
  assert.deepEqual(commandOf(scen({ verb: undefined, route: [] })).lines, []);
});

test('the command is found wherever the route meets the part that runs it, not only at its start', () => {
  const s = scen({
    parts: [
      { id: 'img', kind: 'Image', name: 'web', yaml: 'image: web' },
      { id: 'verify', kind: 'Verify Step', name: 'cosign verify', lang: 'GitHub Actions', yaml: '- run: cosign verify {{ref}}' },
    ],
    links: [{ id: 'l', from: 'img', to: 'verify', rules: [], ok: 'ok' }],
  });
  assert.deepEqual(commandOf(s), { part: 'verify', lines: [{ text: 'cosign verify {{ref}}', cont: false }] });
  // A route that names a link the scenario lacks is walked as far as it goes.
  assert.deepEqual(commandOf({ ...s, route: ['gone', 'l'] }).part, 'verify');
});

test('a pack\'s own command comes first, as given, a line or a list of lines', () => {
  assert.deepEqual(commandOf(scen({ command: 'kubectl apply -f deployment.yaml' })), { part: null, lines: [{ text: 'kubectl apply -f deployment.yaml', cont: false }], own: true });
  assert.deepEqual(commandLines(['helm upgrade web ./web \\', '  -n shop', '', 'helm history web']), [
    { text: 'helm upgrade web ./web \\', cont: false }, { text: '-n shop', cont: true }, { text: 'helm history web', cont: false },
  ]);
  assert.deepEqual(commandLines('a\n\nb'), [{ text: 'a', cont: false }, { text: 'b', cont: false }]);
  assert.deepEqual(commandLines(undefined), []);
  // A line written with its prompt loses it, so the terminal never shows $ $.
  assert.deepEqual(commandLines(['$ kubectl get pods', '  $ helm list']), [{ text: 'kubectl get pods', cont: false }, { text: 'helm list', cont: false }]);
});

test('the terminal names the program a command runs', () => {
  const L = (...texts) => texts.map((text) => ({ text, cont: false }));
  assert.equal(programOf(L('sudo systemctl restart shop')), 'systemctl');
  assert.equal(programOf(L('export TF_VAR_x=1', 'terraform plan')), 'terraform');
  assert.equal(programOf(L('cd ../pr-52', 'git log')), 'git');
  assert.equal(programOf(L('KUBECONFIG=a kubectl get pods')), 'kubectl');
  assert.equal(programOf(L('/opt/backup.sh >> /var/log/x')), 'backup.sh');
  assert.equal(programOf(L('for i in 1 2; do')), 'bash');
  assert.equal(programOf(L('{{cmd}} secrets.yaml', 'git add .')), 'git');
  assert.equal(programOf([{ text: 'curl a \\', cont: false }, { text: 'helm b', cont: true }]), 'curl');
  assert.equal(programOf(L('{{search}}')), null);
  assert.equal(programOf([]), null);
});

test('a run prints the tool\'s lines first, then the explanation as # comments', () => {
  const s = { success: 'It works. All three pods answer.', stdout: ['HTTP/1.1 200 OK', 'hello'] };
  const states = {
    a: { state: 'ok', why: 'fine' },
    b: { state: 'bad', why: 'The port is wrong.', err: 'curl: (7) Failed to connect to web port 81' },
    c: { state: 'bad', why: 'No pod matches.', err: ['line one', 'line two'] },
    d: { state: 'unset', why: 'x' },
  };
  assert.deepEqual(transcript(s, states, { done: true }, ['a'], true), [
    { type: 'out', text: 'HTTP/1.1 200 OK' }, { type: 'out', text: 'hello' }, { type: 'note', text: '# It works.' }, { type: 'note', text: '# All three pods answer.' },
  ]);
  assert.deepEqual(transcript(s, states, { done: false, stoppedAt: 'b' }, ['a', 'b'], false), [
    { type: 'err', text: 'curl: (7) Failed to connect to web port 81' }, { type: 'note', text: '# The port is wrong.' },
  ]);
  // A part or a value missing prints nothing: the page never runs such a send.
  assert.deepEqual(transcript(s, states, { done: false, stoppedAt: 'd' }, ['d'], false), []);
  // The route got through, but a line off the route is broken: its error prints.
  assert.deepEqual(transcript(s, states, { done: true }, ['a', 'c', 'gone'], false), [
    { type: 'err', text: 'line one' }, { type: 'err', text: 'line two' }, { type: 'note', text: '# No pod matches.' },
  ]);
  // Two red lines: only the one where the trace stops prints its error, never every red line on the board.
  const stopped = transcript(s, states, { done: false, stoppedAt: 'b' }, ['a', 'b', 'c'], false);
  assert.deepEqual(stopped.filter((l) => l.type === 'err').map((l) => l.text), ['curl: (7) Failed to connect to web port 81']);
  assert.ok(!stopped.some((l) => /No pod matches|line one/.test(l.text)));
  // The route got through and two lines off it are broken: the first one prints, alone.
  const offRoute = transcript(s, states, { done: true }, ['a', 'b', 'c'], false);
  assert.deepEqual(offRoute.map((l) => l.type), ['err', 'note']);
  assert.deepEqual(transcript(s, { a: { state: 'ok' } }, { done: true }, ['a'], false), []);
  // With no stdout and no err, only the explanation prints.
  assert.deepEqual(transcript({ success: 'Done.' }, { a: { state: 'bad', why: 'Wrong.' } }, { done: false, stoppedAt: 'a' }, ['a'], false), [{ type: 'note', text: '# Wrong.' }]);
  // Output keeps its blank lines: the gap between HTTP headers and the body is part of what curl prints.
  assert.deepEqual(transcript({ success: 'Done.', stdout: ['HTTP/1.1 200 OK', '', 'body'] }, {}, { done: true }, [], true).map((l) => l.text), ['HTTP/1.1 200 OK', '', 'body', '# Done.']);
});

test('a command line fills in with picked values, given values, and blanks', () => {
  const part = { id: 'term', given: { tool: 'sha256sum' } };
  assert.deepEqual(fillLine('{{tool}} {{file}} -q', part, { 'term.file': 'tool.tar.gz' }), [
    { type: 'value', text: 'sha256sum' }, { type: 'text', text: ' ' }, { type: 'value', text: 'tool.tar.gz' }, { type: 'text', text: ' -q' },
  ]);
  assert.deepEqual(fillLine('x {{y}}', part, {}), [{ type: 'text', text: 'x ' }, { type: 'blank', text: '___' }]);
  assert.deepEqual(fillLine('{{y}}', null, {}), [{ type: 'blank', text: '___' }]);
  // A pack's own command names a blank by its part: {{part.field}}.
  const parts = [{ id: 'svc', given: { port: '80' } }, { id: 'pod' }];
  assert.deepEqual(fillLine('curl {{pod.host}}:{{svc.port}} {{nope.x}}', null, { 'pod.host': 'web' }, parts).map((p) => p.text), ['curl ', 'web', ':', '80', ' ', '___']);
});

// A lowercase word after a period, as in a domain name or a tool's output, does not start a sentence.
test('a message splits into sentences that join back into it', () => {
  const text = 'Plan: 1 to add, 0 to change. The plan shows # local_file.motd will be created. status: NOERROR. shop.example.com. 3600 IN A';
  assert.deepEqual(sentences(text), ['Plan: 1 to add, 0 to change.', 'The plan shows # local_file.motd will be created. status: NOERROR. shop.example.com.', '3600 IN A']);
  assert.equal(sentences(text).join(' '), text);
  assert.deepEqual(sentences(''), []);
  assert.deepEqual(sentences(undefined), []);
});

for (const pack of PACKS) {
  for (const scenario of pack.scenarios) {
    test(`${pack.key}/${scenario.key}: the prompt types only what the pack holds, and never a # comment`, () => {
      const { part, lines, own } = commandOf(scenario);
      for (const line of lines) assert.doesNotMatch(line.text, /^#/, line.text);
      // A pack's own command is the author's word for it; its blanks name real fields.
      if (own) {
        for (const line of lines) for (const m of line.text.matchAll(/\{\{([\w.]+)\}\}/g)) {
          const [id, field] = m[1].split('.');
          assert.ok(scenario.parts.some((p) => p.id === id && p.yaml.includes(`{{${field}}}`)), `${m[0]} names no blank of the pack`);
        }
        return;
      }
      const owner = part && scenario.parts.find((p) => p.id === part);
      const words = [scenario.verb || 'Send Request', scenario.output, ...scenario.parts.map((p) => `${p.name} ${p.yaml}`)].join('\n');
      for (const line of lines) {
        // Every blank in a line belongs to the part it came from.
        for (const m of line.text.matchAll(/\{\{(\w+)\}\}/g)) assert.ok(owner && owner.yaml.includes(m[0]), `${m[0]} in ${line.text}`);
        const bare = line.text.replace(/^(\.\/|python3 )/, '');
        assert.ok(words.includes(bare), `${line.text} is not in the pack`);
      }
    });
  }
}

test('a scenario that names its own command types exactly that, with no prompt of its own and no doubled $', () => {
  for (const pack of PACKS) for (const s of pack.scenarios) {
    if (s.command === undefined) continue;
    const { own, lines } = commandOf(s);
    assert.equal(own, true, `${pack.key}/${s.key}`);
    for (const l of lines) assert.doesNotMatch(l.text, /^\$ /, `${pack.key}/${s.key}: ${l.text}`);
  }
  // A shell card that mixes $ lines with their output still yields only the commands, when the pack names no command.
  const card = { id: 'k', kind: 'Terminal', name: 'kubectl', lang: 'Shell', yaml: '$ kubectl get pods -l app=web\nNAME   READY\nweb-1  1/1\n$ kubectl {{look}}' };
  const s = { parts: [card, { id: 'p', kind: 'Pod', name: 'web', yaml: 'x: 1' }], links: [{ id: 'l', from: 'k', to: 'p', rules: [] }], route: ['l'] };
  assert.deepEqual(commandOf(s).lines.map((l) => l.text), ['kubectl get pods -l app=web', 'kubectl {{look}}']);
  assert.deepEqual(commandOf({ ...s, command: 'kubectl describe pod web' }).lines.map((l) => l.text), ['kubectl describe pod web']);
});
