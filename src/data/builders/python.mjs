// The six Python Builder stages tell one story about one small disk-check tool
// in the folder ~/tools, easy to hard. You call a function and use what it
// returns, split the functions into a module, read an inventory and write the
// alerts, fail loudly so a CI job notices, add a package from PyPI with uv, and
// test the command-line tool so the test fails on a real bug. Each stage starts
// from what the one before built: report.py is one card that grows, and
// disk.py, hosts.json and the terminal keep their places on the board.
//
// A part's config marks each value the player fills in as {{name}}; `options`
// lists the choices, and `given` values arrive finished. Each connection's
// rules are tested in order, and `why` says what Python does when a rule fails.
// A stage's `command` is what you type to prove it, and `stdout` is what those
// commands print in a terminal when the stage is right. A rule's `err` is what
// the same commands print for that mistake when every other value is right.
// Where a run prints a long report (pytest's failure report, uv's build log,
// two chained tracebacks), `err` keeps its last lines, and `err` drops blank
// lines, which the terminal leaves out anyway.
//
// Every `stdout` and `err` line in OUT comes from one run of CPython 3.15.3
// (the official python:3.15-slim image) in a terminal, in /home/sam/tools,
// with uv 0.14.0, pytest 9.2.0 and PyYAML 6.0.5 from PyPI. Timings are from
// that run. Every combination of options in every stage was rerun, and each
// message checked against what Python printed for it.

const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

// One place for every part on the shared board: the terminal, the CI job and
// the monitoring agent sit outside the folder, in column 1.
const AT = {
  term: { x: 1, y: 1, outside: true },
  ci: { x: 1, y: 2, outside: true },
  agent: { x: 1, y: 3, outside: true },
  proj: { x: 2, y: 1 },
  test: { x: 3, y: 1 },
  buggy: { x: 4, y: 1 },
  report: { x: 2, y: 2 },
  disk: { x: 3, y: 2 },
  pct: { x: 4, y: 2 },
  full: { x: 5, y: 2 },
  yinv: { x: 2, y: 3 },
  bug: { x: 3, y: 3 },
  writer: { x: 4, y: 3 },
  out: { x: 5, y: 3 },
  inv: { x: 2, y: 4 },
  scratch: { x: 3, y: 4 },
};
const ZONE = 'Folder ~/tools';
const TERM = { kind: 'Terminal', name: 'your laptop', lang: 'Shell', ...AT.term, fixed: true };
const REPORT = { kind: 'Script', name: 'report.py', icon: 'file', lang: 'Python', ...AT.report };
const DISK = { id: 'disk', kind: 'Module', name: 'disk.py', icon: 'package', lang: 'Python', ...AT.disk };
const HOSTS_JSON = { id: 'inv', kind: 'File', name: 'hosts.json', lang: 'JSON', ...AT.inv, fixed: true };

// The functions built in the first stage, as later stages see them.
const DISK_FUNCTIONS = `def pct_used(used_gb, total_gb):
    return round(used_gb / total_gb * 100)


def is_full(pct, limit=80):
    return pct >= limit`;

const GUARD = 'if __name__ == "__main__":';
const LIMIT_OK = 'int(host.get("limit", 80))';
const JOIN = '"\\n".join(alerts) + "\\n"';
const CATCH = 'except (OSError, json.JSONDecodeError) as err:';
const ARGV_FLAG = '[str(hosts), "--limit", "95"]';
const ARGV_DEFAULT = '[str(hosts)]';
const ARGV_NO_PATH = '["--limit", "95"]';

// The type Python names on the left of a failed comparison in is_full: a
// pct_used that prints instead of returning hands is_full None.
const leftType = (get) => (get('pct.body').startsWith('print') ? 'NoneType' : 'int');
const LIMIT_TYPE = { 80: 'int', '"80"': 'str', 0.8: 'float' };
// Stage 1: whether the call to pct_used gets as far as running its body.
const callRuns = (get) => ['500, 420', 'total_gb=500, used_gb=420'].includes(get('report.args'));
const once = (get) => (callRuns(get) ? '' : 'Once the call works, ');

// What the stages' commands print, captured from the lab run. Each key names a
// stage and the mistake; *_ok is the stage's stdout.
// OUT BEGIN
const OUT = {
  s1_ok: [
    'ALERT /var is 84% full',
  ],
  s1_syntax: [
    '  File "/home/sam/tools/report.py", line 4',
    '    pct = pct_used(total_gb=500, 420)',
    '                                    ^',
    'SyntaxError: positional argument follows keyword argument',
  ],
  s1_keyword: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 4, in <module>',
    '    pct = pct_used(used=420, total=500)',
    'TypeError: pct_used() got an unexpected keyword argument \'used\'',
  ],
  s1_positional: [
    'ALERT /var is 119% full',
  ],
  s1_print: [
    '84',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 5, in <module>',
    '    if is_full(pct):',
    '       ~~~~~~~^^^^^',
    '  File "/home/sam/tools/disk.py", line 6, in is_full',
    '    return pct >= limit',
    '           ^^^^^^^^^^^^',
    'TypeError: \'>=\' not supported between instances of \'NoneType\' and \'int\'',
  ],
  s1_strlimit: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 5, in <module>',
    '    if is_full(pct):',
    '       ~~~~~~~^^^^^',
    '  File "/home/sam/tools/disk.py", line 6, in is_full',
    '    return pct >= limit',
    '           ^^^^^^^^^^^^',
    'TypeError: \'>=\' not supported between instances of \'int\' and \'str\'',
  ],
  s2_ok: [
    'self-check: 25',
    '{"mount": "/var", "pct": 84}',
  ],
  s2_bare_main: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/disk.py", line 9, in <module>',
    '    if __main__:',
    '       ^^^^^^^^',
    'NameError: name \'__main__\' is not defined. Did you mean: \'__name__\'?',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 3, in <module>',
    '    from disk import is_full, pct_used',
    '  File "/home/sam/tools/disk.py", line 9, in <module>',
    '    if __main__:',
    '       ^^^^^^^^',
    'NameError: name \'__main__\' is not defined. Did you mean: \'__name__\'?',
  ],
  s2_guard_disk: [
    'self-check: 25',
    '{"mount": "/var", "pct": 84}',
  ],
  s2_guard_str: [
    'self-check: 25',
    'self-check: 25',
    '{"mount": "/var", "pct": 84}',
  ],
  s2_shadow: [
    'self-check: 25',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 1, in <module>',
    '    import json',
    '  File "/home/sam/tools/json.py", line 6, in <module>',
    '    print(json.dumps({"mount": "/", "pct": 30}))',
    '          ^^^^^^^^^^',
    'AttributeError: module \'json\' has no attribute \'dumps\' (consider renaming \'/home/sam/tools/json.py\' since it has the same name as the standard library module named \'json\' and prevents importing that standard library module)',
  ],
  s2_import_disk: [
    'self-check: 25',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 5, in <module>',
    '    pct = pct_used(total_gb=500, used_gb=420)',
    '          ^^^^^^^^',
    'NameError: name \'pct_used\' is not defined',
  ],
  s2_import_one: [
    'self-check: 25',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 6, in <module>',
    '    if is_full(pct):',
    '       ^^^^^^^',
    'NameError: name \'is_full\' is not defined',
  ],
  s2_import_py: [
    'self-check: 25',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 3, in <module>',
    '    import disk.py',
    'ModuleNotFoundError: No module named \'disk.py\'; \'disk\' is not a package',
  ],
  s3_ok: [
    'db-1 /var 90%',
  ],
  s3_loads: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 13, in <module>',
    '    for host in load("hosts.json"):',
    '                ~~~~^^^^^^^^^^^^^^',
    '  File "/home/sam/tools/report.py", line 9, in load',
    '    return json.loads(f)',
    '           ~~~~~~~~~~^^^',
    '  File "/usr/local/lib/python3.15/json/__init__.py", line 363, in loads',
    '    raise TypeError(f\'the JSON object must be str, bytes or bytearray, \'',
    '                    f\'not {s.__class__.__name__}\')',
    'TypeError: the JSON object must be str, bytes or bytearray, not TextIOWrapper',
    'web-9 /data 97%',
  ],
  s3_key_name: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 15, in <module>',
    '    for d in host[disks]:',
    '                  ^^^^^',
    'NameError: name \'disks\' is not defined',
    'web-9 /data 97%',
  ],
  s3_key_disk: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 15, in <module>',
    '    for d in host["disk"]:',
    '             ~~~~^^^^^^^^',
    'KeyError: \'disk\'',
    'web-9 /data 97%',
  ],
  s3_limit_raw: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 17, in <module>',
    '    if is_full(pct, limit=limit):',
    '       ~~~~~~~^^^^^^^^^^^^^^^^^^',
    '  File "/home/sam/tools/disk.py", line 6, in is_full',
    '    return pct >= limit',
    '           ^^^^^^^^^^^^',
    'TypeError: \'>=\' not supported between instances of \'int\' and \'str\'',
    'web-9 /data 97%',
  ],
  s3_limit_get: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 17, in <module>',
    '    if is_full(pct, limit=limit):',
    '       ~~~~~~~^^^^^^^^^^^^^^^^^^',
    '  File "/home/sam/tools/disk.py", line 6, in is_full',
    '    return pct >= limit',
    '           ^^^^^^^^^^^^',
    'TypeError: \'>=\' not supported between instances of \'int\' and \'str\'',
    'web-9 /data 97%',
  ],
  s3_limit_int: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 14, in <module>',
    '    limit = int(host["limit"])',
    '                ~~~~^^^^^^^^^',
    'KeyError: \'limit\'',
    'web-9 /data 97%',
  ],
  s3_limit_none: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 14, in <module>',
    '    limit = int(host.get("limit"))',
    'TypeError: int() argument must be a string, a bytes-like object or a real number, not \'NoneType\'',
    'web-9 /data 97%',
  ],
  s3_append: [
    'web-9 /data 97%',
    'db-1 /var 90%',
  ],
  s3_read: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 20, in <module>',
    '    save(alerts, "alerts.txt")',
    '    ~~~~^^^^^^^^^^^^^^^^^^^^^^',
    '  File "/home/sam/tools/save.py", line 3, in save',
    '    out.write("\\n".join(alerts) + "\\n")',
    '    ~~~~~~~~~^^^^^^^^^^^^^^^^^^^^^^^^^^',
    'io.UnsupportedOperation: not writable',
    'web-9 /data 97%',
  ],
  s3_exclusive: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 20, in <module>',
    '    save(alerts, "alerts.txt")',
    '    ~~~~^^^^^^^^^^^^^^^^^^^^^^',
    '  File "/home/sam/tools/save.py", line 2, in save',
    '    with open(path, "x") as out:',
    '         ~~~~^^^^^^^^^^^',
    'FileExistsError: [Errno 17] File exists: \'alerts.txt\'',
    'web-9 /data 97%',
  ],
  s3_list: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 20, in <module>',
    '    save(alerts, "alerts.txt")',
    '    ~~~~^^^^^^^^^^^^^^^^^^^^^^',
    '  File "/home/sam/tools/save.py", line 3, in save',
    '    out.write(alerts)',
    '    ~~~~~~~~~^^^^^^^^',
    'TypeError: write() argument must be str, not list',
  ],
  s3_str: [
    '[\'db-1 /var 90%\']',
  ],
  s4_ok: [
    'report: cannot read hosts.json: Illegal trailing comma before end of array: line 4 column 49 (char 101)',
    '1',
    'report: cannot read missing.json: [Errno 2] No such file or directory: \'missing.json\'',
    '1',
  ],
  s4_argv0: [
    'report: cannot read report.py: Expecting value: line 1 column 1 (char 0)',
    '1',
    'report: cannot read report.py: Expecting value: line 1 column 1 (char 0)',
    '1',
  ],
  s4_catch_fnf: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 23, in <module>',
    '    sys.exit(main(sys.argv[1]))',
    '             ~~~~^^^^^^^^^^^^^',
    '  File "/home/sam/tools/report.py", line 12, in main',
    '    hosts = load(path)',
    '  File "/home/sam/tools/report.py", line 7, in load',
    '    return json.load(f)',
    '           ~~~~~~~~~^^^',
    '  File "/usr/local/lib/python3.15/json/__init__.py", line 306, in load',
    '    return loads(fp.read(),',
    '        cls=cls, object_hook=object_hook,',
    '        parse_float=parse_float, parse_int=parse_int,',
    '        parse_constant=parse_constant, object_pairs_hook=object_pairs_hook,',
    '        array_hook=array_hook, **kw)',
    '  File "/usr/local/lib/python3.15/json/__init__.py", line 371, in loads',
    '    return _default_decoder.decode(s)',
    '           ~~~~~~~~~~~~~~~~~~~~~~~^^^',
    '  File "/usr/local/lib/python3.15/json/decoder.py", line 358, in decode',
    '    obj, end = self.raw_decode(s, idx=_w(s, 0).end())',
    '               ~~~~~~~~~~~~~~~^^^^^^^^^^^^^^^^^^^^^^^',
    '  File "/usr/local/lib/python3.15/json/decoder.py", line 374, in raw_decode',
    '    obj, end = self.scan_once(s, idx)',
    '               ~~~~~~~~~~~~~~^^^^^^^^',
    'json.decoder.JSONDecodeError: Illegal trailing comma before end of array: line 4 column 49 (char 101)',
    '1',
    'report: cannot read missing.json: [Errno 2] No such file or directory: \'missing.json\'',
    '1',
  ],
  s4_catch_json: [
    'report: cannot read hosts.json: Illegal trailing comma before end of array: line 4 column 49 (char 101)',
    '1',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 23, in <module>',
    '    sys.exit(main(sys.argv[1]))',
    '             ~~~~^^^^^^^^^^^^^',
    '  File "/home/sam/tools/report.py", line 12, in main',
    '    hosts = load(path)',
    '  File "/home/sam/tools/report.py", line 6, in load',
    '    with open(path) as f:',
    '         ~~~~^^^^^^',
    'FileNotFoundError: [Errno 2] No such file or directory: \'missing.json\'',
    '1',
  ],
  s4_bare: [
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 12, in main',
    '    hosts = load(path)',
    '  File "/home/sam/tools/report.py", line 6, in load',
    '    with open(path) as f:',
    '         ~~~~^^^^^^',
    'FileNotFoundError: [Errno 2] No such file or directory: \'missing.json\'',
    'During handling of the above exception, another exception occurred:',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 23, in <module>',
    '    sys.exit(main(sys.argv[1]))',
    '             ~~~~^^^^^^^^^^^^^',
    '  File "/home/sam/tools/report.py", line 14, in main',
    '    print(f"report: cannot read {path}: {err}",',
    '                                         ^^^',
    'NameError: name \'err\' is not defined',
    '1',
  ],
  s4_return_none: [
    'report: cannot read hosts.json: Illegal trailing comma before end of array: line 4 column 49 (char 101)',
    '0',
    'report: cannot read missing.json: [Errno 2] No such file or directory: \'missing.json\'',
    '0',
  ],
  s4_return_0: [
    'report: cannot read hosts.json: Illegal trailing comma before end of array: line 4 column 49 (char 101)',
    '0',
    'report: cannot read missing.json: [Errno 2] No such file or directory: \'missing.json\'',
    '0',
  ],
  s4_pass: [
    'report: cannot read hosts.json: Illegal trailing comma before end of array: line 4 column 49 (char 101)',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 23, in <module>',
    '    sys.exit(main(sys.argv[1]))',
    '             ~~~~^^^^^^^^^^^^^',
    '  File "/home/sam/tools/report.py", line 18, in main',
    '    print(json.dumps({"hosts": len(hosts)}))',
    '                                   ^^^^^',
    'UnboundLocalError: cannot access local variable \'hosts\' where it is not associated with a value',
    '1',
    'report: cannot read missing.json: [Errno 2] No such file or directory: \'missing.json\'',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 23, in <module>',
    '    sys.exit(main(sys.argv[1]))',
    '             ~~~~^^^^^^^^^^^^^',
    '  File "/home/sam/tools/report.py", line 18, in main',
    '    print(json.dumps({"hosts": len(hosts)}))',
    '                                   ^^^^^',
    'UnboundLocalError: cannot access local variable \'hosts\' where it is not associated with a value',
    '1',
  ],
  s4_stdout: [
    '1',
    '1',
  ],
  s5_ok: [
    'Using CPython 3.15.3 interpreter at: /usr/local/bin/python3',
    'Creating virtual environment at: .venv',
    'Resolved 2 packages in 281ms',
    'Prepared 1 package in 821ms',
    'Installed 1 package in 1ms',
    ' + pyyaml==6.0.5',
    'db-1 /var 90%',
  ],
  s5_dep_yaml: [
    'Using CPython 3.15.3 interpreter at: /usr/local/bin/python3',
    'Creating virtual environment at: .venv',
    'error: No solution found when resolving dependencies',
    '  cause: Because there are no versions of yaml and your project depends on',
    '         yaml>=6.0, we can conclude that your project\'s requirements are',
    '         unsatisfiable.',
    'error: No solution found when resolving dependencies',
    '  cause: Because there are no versions of yaml and your project depends on',
    '         yaml>=6.0, we can conclude that your project\'s requirements are',
    '         unsatisfiable.',
  ],
  s5_dep_old: [
    '         AttributeError: \'build_ext\' object has no attribute \'cython_sources\'',
    'hint: `pyyaml` (v5.4.1) was included because `diskreport` (v0.1.0) depends on `pyyaml`',
    'hint: Build failures usually indicate a problem with the package or the build environment',
  ],
  s5_python3: [
    'Using CPython 3.15.3 interpreter at: /usr/local/bin/python3',
    'Creating virtual environment at: .venv',
    'Resolved 2 packages in 1ms',
    'Installed 1 package in 1ms',
    ' + pyyaml==6.0.5',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 3, in <module>',
    '    import yaml',
    'ModuleNotFoundError: No module named \'yaml\'',
  ],
  s5_load: [
    'Using CPython 3.15.3 interpreter at: /usr/local/bin/python3',
    'Creating virtual environment at: .venv',
    'Resolved 2 packages in 1ms',
    'Installed 1 package in 1ms',
    ' + pyyaml==6.0.5',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 20, in <module>',
    '    sys.exit(main(sys.argv[1]))',
    '             ~~~~^^^^^^^^^^^^^',
    '  File "/home/sam/tools/report.py", line 10, in main',
    '    hosts = yaml.load(f)',
    'TypeError: load() missing 1 required positional argument: \'Loader\'',
  ],
  s5_path: [
    'Using CPython 3.15.3 interpreter at: /usr/local/bin/python3',
    'Creating virtual environment at: .venv',
    'Resolved 2 packages in 1ms',
    'Installed 1 package in 2ms',
    ' + pyyaml==6.0.5',
    'Traceback (most recent call last):',
    '  File "/home/sam/tools/report.py", line 20, in <module>',
    '    sys.exit(main(sys.argv[1]))',
    '             ~~~~^^^^^^^^^^^^^',
    '  File "/home/sam/tools/report.py", line 12, in main',
    '    for d in host["disks"]:',
    '             ~~~~^^^^^^^^^',
    'TypeError: string indices must be integers, not \'str\'',
  ],
  s6_ok: [
    'Installed 5 packages in 6ms',
    '============================= test session starts ==============================',
    'platform linux -- Python 3.15.3, pytest-9.2.0, pluggy-1.7.0',
    'rootdir: /home/sam/tools',
    'configfile: pyproject.toml',
    'collected 1 item',
    '',
    'test_report.py .                                                         [100%]',
    '',
    '============================== 1 passed in 0.04s ===============================',
  ],
  s6_type_quoted: [
    '=========================== short test summary info ============================',
    'FAILED test_report.py::test_limit_flag - TypeError: \'int\' is not callable',
    '============================== 1 failed in 0.08s ===============================',
  ],
  s6_no_path: [
    '----------------------------- Captured stderr call -----------------------------',
    'usage: diskreport [-h] [--limit LIMIT] path',
    'diskreport: error: the following arguments are required: path',
    '=========================== short test summary info ============================',
    'FAILED test_report.py::test_limit_flag - SystemExit: 2',
    '============================== 1 failed in 0.09s ===============================',
  ],
  s6_type_str: [
    '=========================== short test summary info ============================',
    'FAILED test_report.py::test_limit_flag - TypeError: \'>=\' not supported between instances of \'int\' and \'str\'',
    '============================== 1 failed in 0.05s ===============================',
  ],
  s6_want_2: [
    '=========================== short test summary info ============================',
    'FAILED test_report.py::test_limit_flag - AssertionError: assert 0 == 2',
    '============================== 1 failed in 0.05s ===============================',
  ],
  s6_default_0: [
    '=========================== short test summary info ============================',
    'FAILED test_report.py::test_limit_flag - AssertionError: assert 2 == 0',
    '============================== 1 failed in 0.06s ===============================',
  ],
};
// OUT END

export const SCENARIOS = [
  {
    key: 'function',
    title: 'Call a Function and Use What It Returns',
    goal: 'python3 report.py prints an alert when /var is 80 percent full or more.',
    story: 'You are building a small tool that warns when a disk fills up. A function names what it needs in its parameters, and the caller fills them with arguments, by position or by name. The caller gets back only what the function returns; what the function prints goes to the screen and nowhere else. A parameter with a default value can be left out of the call.',
    facts: ['/var holds 420 GB of a 500 GB disk, so it is 84 percent full.',
      'pct_used works out a whole percentage, such as 84 for 84 percent.',
      'The team alerts when a disk is 80 percent full or more. report.py leaves limit out of the call, so is_full uses its default.',
      'A function that ends without a return statement gives back None, the value Python uses for nothing.',
      'Python compiles the whole file before it runs any line, so a syntax error anywhere stops all of it.'],
    success: 'pct_used returns 84, and is_full compares it with its default limit, 80.',
    learn: [{ label: 'Python', href: '/docs/python/' }],
    verb: 'Run Script',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      { id: 'report', ...REPORT, fixed: true,
        yaml: 'from disk import is_full, pct_used\n\n# /var holds 420 GB of a 500 GB disk.\npct = pct_used({{args}})\nif is_full(pct):\n    print(f"ALERT /var is {pct}% full")',
        options: { args: ['500, 420', 'used=420, total=500', 'total_gb=500, 420', 'total_gb=500, used_gb=420'] } },
      { id: 'pct', kind: 'Function', name: 'pct_used', icon: 'file', lang: 'Python', ...AT.pct,
        yaml: '# In disk.py\ndef pct_used(used_gb, total_gb):\n    {{body}}',
        options: { body: ['return round(used_gb / total_gb * 100)', 'print(round(used_gb / total_gb * 100))'] } },
      { id: 'full', kind: 'Function', name: 'is_full', icon: 'file', lang: 'Python', ...AT.full,
        yaml: '# In disk.py\ndef is_full(pct, limit={{limit}}):\n    return pct >= limit',
        options: { limit: ['80', '"80"', '0.8'] } },
    ],
    links: [
      { id: 'l_args', from: 'report', to: 'pct', label: 'arguments',
        ok: 'The caller names both arguments, so used_gb gets 420 and total_gb gets 500, in whatever order you write them.',
        rules: [
          { uses: ['report.args'], test: not('report.args', 'total_gb=500, 420'),
            why: 'A positional argument after a keyword argument is a syntax error. Python refuses the whole file, so not one line runs. Once you name an argument, name every argument after it too.',
            err: OUT.s1_syntax },
          { uses: ['report.args'], test: not('report.args', 'used=420, total=500'),
            why: 'pct_used has no parameter named used, so Python stops with a TypeError before the function runs. A keyword argument must use the parameter\'s exact name: used_gb and total_gb.',
            err: OUT.s1_keyword },
          { uses: ['report.args'], test: not('report.args', '500, 420'),
            why: 'Positional arguments fill the parameters in order, so used_gb gets 500 and total_gb gets 420. pct_used works out 119 percent instead of 84. Name the arguments, and their order stops mattering.',
            err: OUT.s1_positional },
        ] },
      { id: 'l_ret', from: 'pct', to: 'full', label: 'return value',
        ok: 'pct_used returns the percentage, and report.py hands that number to is_full.',
        rules: [
          { uses: ['pct.body', 'report.args', 'full.limit'], test: (get) => get('pct.body').startsWith('return'),
            why: (get) => `${once(get)}pct_used prints the percentage but returns nothing, so the caller gets None and stores it in pct. is_full then compares None with the limit, and Python stops: '>=' not supported between instances of 'NoneType' and '${LIMIT_TYPE[get('full.limit')] ?? 'int'}'. Return the value the caller needs.`,
            err: OUT.s1_print },
        ] },
      { id: 'l_limit', from: 'report', to: 'full', label: 'default limit',
        ok: 'report.py leaves limit out, so is_full uses its default, 80, and compares two numbers.',
        rules: [
          { uses: ['full.limit', 'pct.body', 'report.args'], test: not('full.limit', '"80"'),
            why: (get) => `${once(get) ? `${once(get)}the` : 'The'} default "80" is a string, and Python does not compare a number with a string: '>=' not supported between instances of '${leftType(get)}' and 'str'. Write the number 80, without quotes.`,
            err: OUT.s1_strlimit },
          { uses: ['full.limit'], test: not('full.limit', '0.8'),
            why: 'The limit must be in the same unit as pct, a whole percentage. 84 >= 0.8 is true, so the alert prints, but 1 >= 0.8 is true as well: with 0.8, a disk only 1 percent full raises an alert. Use 80.' },
        ] },
    ],
    route: ['l_args', 'l_ret', 'l_limit'],
    solution: { 'report.args': 'total_gb=500, used_gb=420', 'pct.body': 'return round(used_gb / total_gb * 100)', 'full.limit': '80' },
    command: 'python3 report.py',
    stdout: OUT.s1_ok,
  },
  {
    key: 'modules',
    title: 'Split the Tool Into a Module',
    goal: 'report.py imports the functions from disk.py and prints only one JSON line.',
    story: 'The functions now live in disk.py, a module: a Python file that other files import. An import runs every top-level line of the module once, so code meant only for a direct run must sit behind a guard, an if that checks how the file was started. Python finds a module by its name, and a file in your folder with the same name as a standard library module, the modules that ship with Python, usually wins.',
    facts: ['When Python runs a file directly, it sets __name__ in that file to "__main__". When another file imports it, __name__ is the module name, here "disk".',
      'python3 disk.py must print the self-check. Importing disk must not.',
      'import disk makes only the name disk available in report.py. from disk import a, b makes the names a and b available.',
      'When you run python3 report.py, Python searches report.py\'s folder before the standard library. The exceptions are modules built into Python, such as sys, and modules it loads at startup, such as os.',
      'The monitoring agent parses every line report.py prints as JSON, a text format for data.'],
    success: 'report.py prints one JSON line, and python3 disk.py still prints its self-check.',
    learn: [{ label: 'Python', href: '/docs/python/' }],
    verb: 'Run Script',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      { id: 'term', ...TERM,
        yaml: '# In ~/tools. What each command must print:\n$ python3 disk.py\nself-check: 25\n$ python3 report.py\n{"mount": "/var", "pct": 84}', options: {} },
      { id: 'report', ...REPORT, fixed: true,
        yaml: 'import json\n\n{{imp}}\n\npct = pct_used(total_gb=500, used_gb=420)\nif is_full(pct):\n    print(json.dumps({"mount": "/var", "pct": pct}))',
        options: { imp: ['from disk import is_full, pct_used', 'import disk', 'from disk import pct_used', 'import disk.py'] } },
      { ...DISK,
        yaml: `${DISK_FUNCTIONS}\n\n\n{{guard}}\n    print("self-check:", pct_used(1, 4))`,
        options: { guard: [GUARD, 'if __name__ == "disk":', 'if "__main__":', 'if __main__:'] } },
      { id: 'scratch', kind: 'File', name: 'scratch file', lang: 'Python', ...AT.scratch,
        yaml: '# You saved this in ~/tools while you tried\n# out json.dumps. You named it:\n#   {{fname}}\nimport json\n\nprint(json.dumps({"mount": "/", "pct": 30}))',
        options: { fname: ['json.py', 'json_scratch.py'] } },
      { id: 'agent', kind: 'Monitoring Agent', name: 'agent', icon: 'chart', lang: 'Description', ...AT.agent, fixed: true,
        yaml: '# Runs python3 report.py every minute and\n# parses each line it prints as JSON.\n# A line that is not JSON is an error.', options: {} },
    ],
    links: [
      { id: 'l_self', from: 'term', to: 'disk', label: 'python3 disk.py',
        ok: 'Run directly, disk.py is the main module: __name__ is "__main__", and the self-check runs.',
        rules: [
          { uses: ['disk.guard'], test: not('disk.guard', 'if __main__:'),
            why: '__main__ is not a variable, so Python stops with a NameError, and its hint names the variable you meant. The variable is __name__, and you compare it with the string "__main__".',
            err: OUT.s2_bare_main },
          { uses: ['disk.guard'], test: not('disk.guard', 'if __name__ == "disk":'),
            why: 'Run directly, disk.py gets the name "__main__", not "disk", so the test is false and python3 disk.py prints nothing. When report.py imports disk, the test is true, so the self-check runs there instead, on every import. If the output still shows self-check: 25, report.py printed it. The guard has it backwards.',
            err: OUT.s2_guard_disk },
        ] },
      { id: 'l_import', from: 'report', to: 'disk', label: 'imports', needs: ['scratch'],
        ok: 'import json finds the standard library module, and from disk import is_full, pct_used runs disk.py once and makes both names available in report.py.',
        rules: [
          // In the order Python runs them: import json on line 1, then the
          // top level of disk.py, then the names report.py asked for.
          { uses: ['scratch.fname'], test: is('scratch.fname', 'json_scratch.py'),
            why: 'import json finds your json.py first, because Python searches the script\'s folder before the standard library. That file imports itself, not the standard library, and has no dumps, so report.py fails on its first line with an AttributeError, and Python suggests renaming json.py. Never name a file after a module you import.',
            err: OUT.s2_shadow },
          { uses: ['disk.guard'], test: not('disk.guard', 'if __main__:'),
            why: 'The import runs every top-level line of disk.py, the guard included, so the import itself fails with the same NameError. report.py stops at its import line.' },
          { uses: ['report.imp'], test: not('report.imp', 'import disk'),
            why: 'import disk makes only the name disk available, so the functions are disk.pct_used and disk.is_full, and pct_used alone is not defined. To call them by their short names, list them in from disk import.',
            err: OUT.s2_import_disk },
          { uses: ['report.imp'], test: not('report.imp', 'from disk import pct_used'),
            why: 'from disk import makes available only the names you list, and the list leaves out is_full, so Python stops with a NameError when it reaches is_full.',
            err: OUT.s2_import_one },
          { uses: ['report.imp'], test: not('report.imp', 'import disk.py'),
            why: 'An import names the module, not the file: Python reads the dot as a module py inside a package disk, and disk is a plain module. Write the name without .py.',
            err: OUT.s2_import_py },
        ] },
      { id: 'l_out', from: 'report', to: 'agent', label: 'stdout',
        ok: 'report.py prints one line, json.dumps writes it as JSON, and the agent parses it.',
        rules: [
          { uses: ['disk.guard'], test: not('disk.guard', 'if "__main__":'),
            why: 'if "__main__": tests a string that is not empty, which is always true. The self-check runs on every import too, so report.py\'s output includes self-check: 25, a line the agent cannot parse as JSON.',
            err: OUT.s2_guard_str },
          { uses: ['disk.guard'], test: not('disk.guard', 'if __name__ == "disk":'),
            why: 'When report.py imports disk, __name__ in disk.py is "disk", so the self-check runs on every import, and report.py\'s output includes self-check: 25, a line the agent cannot parse as JSON. This guard has it backwards.' },
        ] },
    ],
    route: ['l_self', 'l_import', 'l_out'],
    solution: { 'report.imp': 'from disk import is_full, pct_used', 'disk.guard': GUARD, 'scratch.fname': 'json_scratch.py' },
    command: 'python3 disk.py\npython3 report.py',
    stdout: OUT.s2_ok,
  },
  {
    key: 'data',
    title: 'Read the Inventory and Write the Alerts',
    goal: 'report.py reads every host from hosts.json and writes this run\'s alerts to alerts.txt.',
    story: 'The tool now checks every host in an inventory. JSON in Python becomes plain dicts (key and value pairs) and lists, so a missing key or a value of the wrong type fails only when the code reaches it. The paging job, which pages the person on call, reads alerts.txt, so the file must hold exactly this run\'s alerts. A with block closes the file when the block ends, even when something inside it fails.',
    facts: ['json.load reads from an open file. json.loads reads from a string.',
      'A host\'s limit is optional; a host without one uses 80. The limit comes from a web form, which stores it as text.',
      'd["key"] raises KeyError when the key is missing. d.get("key", default) returns the default instead, and d.get("key") returns None.',
      'alerts.txt exists from the last run. Each run must replace it with this run\'s alerts, one per line.',
      'open(path, mode) takes a mode: "r" reads, "w" writes, "a" appends and "x" creates a new file. "w" empties the file the moment it opens it.',
      'open() opens a file in text mode unless the mode holds a b, for bytes. A text file takes one string per write.'],
    success: 'web-1 is at 84 percent, under its own limit of 85. db-1 is at 90 percent, over the default 80, so alerts.txt holds one line.',
    learn: [{ label: 'Python', href: '/docs/python/' }],
    verb: 'Run Script',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      { ...HOSTS_JSON,
        yaml: '[\n  {"host": "web-1", "limit": "85",\n   "disks": [{"mount": "/var",\n              "used_gb": 420, "total_gb": 500}]},\n  {"host": "db-1",\n   "disks": [{"mount": "/var",\n              "used_gb": 450, "total_gb": 500}]}\n]', options: {} },
      { id: 'report', ...REPORT,
        yaml: `import json

from disk import is_full, pct_used
from save import save


def load(path):
    with open(path) as f:
        return json.{{loadfn}}(f)


alerts = []
for host in load("hosts.json"):
    limit = {{limit}}
    for d in host[{{key}}]:
        pct = pct_used(d["used_gb"], d["total_gb"])
        if is_full(pct, limit=limit):
            alerts.append(
                f"{host['host']} {d['mount']} {pct}%")
save(alerts, "alerts.txt")`,
        options: { loadfn: ['load', 'loads'], limit: ['host["limit"]', 'int(host["limit"])', 'host.get("limit", 80)', 'int(host.get("limit"))', LIMIT_OK],
          key: ['"disks"', '"disk"', 'disks'] } },
      { ...DISK, fixed: true, yaml: `# The module from the last stage.\n${DISK_FUNCTIONS}`, options: {} },
      { id: 'writer', kind: 'Function', name: 'save', icon: 'file', lang: 'Python', ...AT.writer,
        yaml: '# In save.py\ndef save(alerts, path):\n    with open(path, {{mode}}) as out:\n        out.write({{text}})',
        options: { mode: ['"w"', '"a"', '"r"', '"x"'], text: ['alerts', 'str(alerts)', JOIN] } },
      { id: 'out', kind: 'File', name: 'alerts.txt', lang: 'Text', ...AT.out, fixed: true,
        yaml: '# The paging job pages for every line here.\n# Last run left this line; this run must\n# replace it:\nweb-9 /data 97%', options: {} },
    ],
    links: [
      { id: 'l_read', from: 'report', to: 'inv', label: 'json.load',
        ok: 'json.load turns the open file into a list of dicts, and every host has a disks list.',
        rules: [
          { uses: ['report.loadfn'], test: is('report.loadfn', 'load'),
            why: 'json.loads parses a string, and f is an open file, so Python stops with a TypeError that names the file object, TextIOWrapper. The s in loads stands for string.',
            err: OUT.s3_loads },
          { uses: ['report.key'], test: not('report.key', 'disks'),
            why: 'Without quotes, disks is a variable name, and no variable has it, so Python stops with a NameError. The key is the string "disks".',
            err: OUT.s3_key_name },
          { uses: ['report.key'], test: not('report.key', '"disk"'),
            why: 'The key in hosts.json is disks, and a dict key must match exactly, so Python stops with a KeyError that names the key it could not find.',
            err: OUT.s3_key_disk },
        ] },
      { id: 'l_limit', from: 'report', to: 'disk', label: 'limit=',
        ok: 'web-1 gets its limit as the number 85, and db-1, which sets none, gets 80.',
        rules: [
          { uses: ['report.limit'], test: not('report.limit', 'host["limit"]'),
            why: 'web-1\'s limit is the string "85", so is_full compares 84 >= "85", and Python does not compare a number with a string. Convert it with int(), and give hosts without a limit a default.',
            err: OUT.s3_limit_raw },
          { uses: ['report.limit'], test: not('report.limit', 'host.get("limit", 80)'),
            why: '.get gives db-1 the default 80, but web-1\'s limit is the string "85", so is_full compares 84 >= "85", and Python does not compare a number with a string. Wrap the value in int().',
            err: OUT.s3_limit_get },
          { uses: ['report.limit'], test: not('report.limit', 'int(host["limit"])'),
            why: 'This handles web-1, but db-1 has no limit key, so Python stops with a KeyError. Square brackets demand the key; .get returns a default when it is missing.',
            err: OUT.s3_limit_int },
          { uses: ['report.limit'], test: not('report.limit', 'int(host.get("limit"))'),
            why: 'This handles web-1, but db-1 has no limit, and .get with no default returns None. int(None) fails with a TypeError. Give .get the default 80.',
            err: OUT.s3_limit_none },
        ] },
      { id: 'l_write', from: 'writer', to: 'out', label: 'writes',
        ok: 'Mode "w" empties alerts.txt and writes this run\'s alerts, one per line. The with block closes the file when it ends.',
        rules: [
          { uses: ['writer.mode', 'writer.text'], test: not('writer.mode', '"a"'),
            why: (get) => `Mode "a" appends and keeps every old line, so last run's web-9 /data 97% stays in alerts.txt${get('writer.text') === 'alerts' ? '. Once the write works, each run adds its alerts below the old ones' : ', and each run adds its alerts below the old ones'}. The paging job pages again for alerts that are long gone.`,
            err: OUT.s3_append },
          { uses: ['writer.mode'], test: not('writer.mode', '"r"'),
            why: 'Mode "r" opens the file for reading only, so no write can succeed. alerts.txt keeps last run\'s line, and the paging job pages for it again.',
            err: OUT.s3_read },
          { uses: ['writer.mode'], test: not('writer.mode', '"x"'),
            why: 'Mode "x" creates a new file and refuses one that exists, and alerts.txt is there from the last run, so Python stops with FileExistsError. alerts.txt keeps last run\'s line, and the paging job pages for it again.',
            err: OUT.s3_exclusive },
          { uses: ['writer.text', 'writer.mode'], test: not('writer.text', 'alerts'),
            why: (get) => `A text file takes one string per write, and alerts is a list, so Python stops with a TypeError.${get('writer.mode') === '"w"' ? ' open with "w" has already emptied alerts.txt, so the paging job now finds no alerts at all.' : ''} Join the list into lines first.`,
            err: OUT.s3_list },
          { uses: ['writer.text'], test: not('writer.text', 'str(alerts)'),
            why: 'str() of a list gives its Python form, so the file holds [\'db-1 /var 90%\'] on one line, brackets and quotes included, and no newline at the end. The paging job gets a line that is not an alert.',
            err: OUT.s3_str },
        ] },
    ],
    route: ['l_read', 'l_limit', 'l_write'],
    solution: { 'report.loadfn': 'load', 'report.limit': LIMIT_OK, 'report.key': '"disks"', 'writer.mode': '"w"', 'writer.text': JOIN },
    command: 'python3 report.py\ncat alerts.txt',
    stdout: OUT.s3_ok,
  },
  {
    key: 'errors',
    title: 'Fail Loudly So CI Notices',
    goal: 'When hosts.json is broken or missing, the CI job fails with one clear line, and a bug in the code still shows its traceback.',
    story: 'A CI (continuous integration) job runs your checks on every change, and nobody reads its screen while it runs. It decides pass or fail from the exit code alone, the number a program hands back when it ends, so a script that prints an error and exits 0 reports success. Catch only the exceptions, the errors Python raises, that you expect from bad input, report them on stderr, and exit with a code other than 0. Let everything else raise, so a bug shows its traceback: the list of lines Python was running when it failed.',
    facts: ['sys.argv is the command line as a list: sys.argv[0] is the script, report.py, and the arguments follow.',
      'hosts.json has a stray comma after the last host. A missing file must be reported the same way.',
      'json.JSONDecodeError is raised for text that is not valid JSON. FileNotFoundError and PermissionError are kinds of OSError.',
      'sys.exit(main(...)) ends the program with main\'s return value as the exit code. None counts as 0, and 0 means success. echo $? prints the last command\'s exit code.',
      'Every program has two output streams: stdout for its results and stderr for its errors. The job log shows stderr. The step sends stdout into report.json, which the next step parses as JSON.',
      'The job runs Python 3.15. On an uncaught exception, Python prints the traceback and exits with code 1.'],
    success: 'Both runs exit with code 1 and print one line each on stderr: the stray comma, with its line and column, and the missing file. A bug in the code would still show its full traceback.',
    learn: [{ label: 'Python', href: '/docs/python/' }, { label: 'Pipelines', href: '/docs/pipelines/' }],
    verb: 'Run CI Job',
    output: 'Job Log',
    zone: ZONE,
    parts: [
      { id: 'ci', kind: 'Pipeline', name: 'disk-report job', lang: 'GitHub Actions', ...AT.ci, fixed: true,
        yaml: '# A step of the nightly job, in a checkout of\n# the same files. It fails when its command\n# exits with any code but 0.\n- name: Disk report\n  run: python3 report.py hosts.json > report.json', options: {} },
      { id: 'main', as: 'report', ...REPORT,
        yaml: `import json
import sys


def load(path):
    with open(path) as f:
        return json.load(f)


def main(path):
    try:
        hosts = load(path)
    {{catch}}
        print(f"report: cannot read {path}: {err}",
              file={{stream}})
        {{after}}
    # The disk checks from before, cut short.
    print(json.dumps({"hosts": len(hosts)}))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[{{argi}}]))`,
        options: { catch: [CATCH, 'except FileNotFoundError as err:', 'except json.JSONDecodeError as err:', 'except Exception as err:', 'except:'],
          stream: ['sys.stderr', 'sys.stdout'], after: ['return 1', 'return', 'return 0', 'pass'], argi: ['0', '1'] } },
      { ...HOSTS_JSON,
        yaml: '[\n  {"host": "web-1",\n   "disks": [{"mount": "/var",\n              "used_gb": 420, "total_gb": 500}]},\n]', options: {} },
      { id: 'bug', kind: 'Commit', name: 'last week', icon: 'file', lang: 'Description', ...AT.bug, fixed: true,
        yaml: '# Last week a commit put a typo in load():\n#     return json.lod(f)\n# The job must show a bug like that as a\n# traceback that points at the line, not\n# as "cannot read hosts.json".', options: {} },
    ],
    links: [
      { id: 'l_args', from: 'ci', to: 'main', label: 'argv',
        ok: 'sys.argv[1] is hosts.json, the first argument after the script name.',
        rules: [
          { uses: ['main.argi'], test: is('main.argi', '1'),
            why: 'sys.argv[0] is the script\'s own name, report.py, so main parses report.py as JSON instead of the file you named, in both runs. The first argument after the script is sys.argv[1].',
            err: OUT.s4_argv0 },
        ] },
      { id: 'l_read', from: 'main', to: 'inv', label: 'load',
        ok: 'The handler catches the two failures bad input causes: OSError for a file that cannot be opened, and JSONDecodeError for text that is not JSON.',
        rules: [
          { uses: ['main.catch'], test: not('main.catch', 'except FileNotFoundError as err:'),
            why: 'The handler catches only a missing file. hosts.json exists but is not valid JSON, so the JSONDecodeError goes uncaught, and the log shows a full traceback, not your one line.',
            err: OUT.s4_catch_fnf },
          { uses: ['main.catch'], test: not('main.catch', 'except json.JSONDecodeError as err:'),
            why: 'This catches the stray comma, but a missing file raises FileNotFoundError, which the handler lets through: the second run shows a full traceback, not your one line.',
            err: OUT.s4_catch_json },
          { uses: ['main.catch'], test: not('main.catch', 'except:'),
            why: 'A bare except: gives the exception no name, so the handler\'s own {err} fails with a NameError while Python handles the first error. The log shows two tracebacks for each run and not your line.',
            err: OUT.s4_bare },
        ] },
      { id: 'l_exit', from: 'main', to: 'ci', label: 'exit code',
        ok: 'main returns 1, sys.exit hands it to the shell, and the step fails with your one line in the log.',
        rules: [
          { uses: ['main.after'], test: not('main.after', 'return'),
            why: 'A bare return gives back None, and sys.exit(None) exits with code 0, which means success. The step goes green, and the report never ran.',
            err: OUT.s4_return_none },
          { uses: ['main.after'], test: not('main.after', 'return 0'),
            why: 'Exit code 0 means success. The step goes green, and the report never ran.',
            err: OUT.s4_return_0 },
          { uses: ['main.after'], test: not('main.after', 'pass'),
            why: 'pass lets main carry on past the handler, and hosts was never set, so Python stops with UnboundLocalError. The step fails, but on a second error that buries the first.',
            err: OUT.s4_pass },
          { uses: ['main.stream'], test: is('main.stream', 'sys.stderr'),
            why: 'The message goes to stdout, and the step sends stdout into report.json. The log shows only the exit codes and no reason, and report.json now holds a line that is not JSON. Errors belong on stderr.',
            err: OUT.s4_stdout },
        ] },
      { id: 'l_bug', from: 'bug', to: 'main', label: 'must not be hidden', kind: 'deny',
        ok: 'A typo such as json.lod raises AttributeError, which is neither OSError nor JSONDecodeError. It escapes the handler, the log shows its traceback, and Python exits with code 1.',
        rules: [
          { uses: ['main.catch'], test: (get) => !['except Exception as err:', 'except:'].includes(get('main.catch')),
            why: (get) => (get('main.catch') === 'except:'
              ? 'A bare except: catches every exception there is: the typo, Ctrl-C (KeyboardInterrupt) and sys.exit() (SystemExit) as well. Linters such as ruff flag it as E722. Catch only the failures you expect and know how to report.'
              : 'except Exception catches the AttributeError from the typo too. The job would print report: cannot read hosts.json: module \'json\' has no attribute \'lod\', which blames a file that is fine, and the traceback that points at the bad line is gone.') },
        ] },
    ],
    route: ['l_args', 'l_read', 'l_exit'],
    solution: { 'main.catch': CATCH, 'main.stream': 'sys.stderr', 'main.after': 'return 1', 'main.argi': '1' },
    command: 'python3 report.py hosts.json > report.json\necho $?\npython3 report.py missing.json > report.json\necho $?',
    stdout: OUT.s4_ok,
  },
  {
    key: 'package',
    title: 'Add a Package to the Project Environment',
    goal: 'uv installs PyYAML into the project, and report.py reads hosts.yaml with it.',
    story: 'The inventory is now YAML, so report.py needs PyYAML, a package from PyPI, the public index of Python packages, outside the standard library. A virtual environment is a folder, here .venv, with its own Python and its own packages, so one project\'s packages never clash with another\'s. uv manages it: pyproject.toml lists the project\'s dependencies, uv sync installs them into .venv and records the exact versions in uv.lock, and uv run runs a command with that environment.',
    facts: ['The YAML library\'s project name on PyPI is PyYAML, and you import it as yaml. Its current release is 6.0.5.',
      'A wheel is a package built in advance, which installs without compiling anything. PyYAML 6.0.5 has wheels for Python 3.15. The last 5.x release, 5.4.1, from 2021, has none, so uv must build it from its source code.',
      'uv sync does not activate .venv, so your shell does not use it. The python3 your shell finds on PATH, the list of folders it searches for commands, is the system Python, which has only the standard library.',
      'uv run runs a command, or a .py file, with the Python in .venv.',
      'yaml.safe_load parses YAML from an open file or from a string of YAML text, and builds only plain dicts, lists, strings and numbers.'],
    success: 'uv sync installs PyYAML 6.0.5 into .venv, and uv run runs report.py with it: db-1 is 90 percent full.',
    learn: [{ label: 'Python', href: '/docs/python/' }, { label: 'YAML', href: '/docs/yaml/' }],
    verb: 'Run Commands',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      { id: 'term', ...TERM, yaml: '# In ~/tools.\n$ uv sync\n$ {{run}}',
        options: { run: ['uv run report.py hosts.yaml', 'python3 report.py hosts.yaml'] } },
      { id: 'proj', kind: 'Project File', name: 'pyproject.toml', icon: 'package', lang: 'TOML', ...AT.proj,
        yaml: '[project]\nname = "diskreport"\nversion = "0.1.0"\nrequires-python = ">=3.15"\ndependencies = ["{{dep}}"]',
        options: { dep: ['pyyaml>=6.0.5', 'yaml>=6.0', 'pyyaml<6'] } },
      { id: 'report', ...REPORT, fixed: true,
        yaml: `import sys

import yaml

from disk import is_full, pct_used


def main(path):
    with open(path) as f:
        hosts = {{loader}}
    for host in hosts:
        for d in host["disks"]:
            pct = pct_used(d["used_gb"], d["total_gb"])
            if is_full(pct):
                print(f"{host['host']} {d['mount']} {pct}%")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))`,
        options: { loader: ['yaml.safe_load(f)', 'yaml.load(f)', 'yaml.safe_load(path)'] } },
      { id: 'yinv', kind: 'File', name: 'hosts.yaml', lang: 'YAML', ...AT.yinv, fixed: true,
        yaml: '- host: web-1\n  disks:\n    - {mount: /var, used_gb: 300, total_gb: 500}\n- host: db-1\n  disks:\n    - {mount: /var, used_gb: 450, total_gb: 500}', options: {} },
    ],
    links: [
      { id: 'l_sync', from: 'term', to: 'proj', label: 'uv sync',
        ok: 'uv resolves PyYAML 6.0.5, records the exact version in uv.lock, and installs its wheel into .venv.',
        rules: [
          { uses: ['proj.dep', 'term.run'], test: not('proj.dep', 'yaml>=6.0'),
            why: (get) => `PyPI holds no release under the name yaml, so uv finds no version to install and stops. You import yaml, but the project that provides it is named PyYAML.${get('term.run').startsWith('uv run')
              ? ' uv run tries the same resolution and stops the same way.' : ' python3 report.py then fails as well: the system Python has no yaml.'}`,
            err: OUT.s5_dep_yaml },
          { uses: ['proj.dep'], test: not('proj.dep', 'pyyaml<6'),
            why: 'uv picks PyYAML 5.4.1, the newest release under 6. It has no wheel for Python 3.15, so uv builds it from source, and that old source fails with today\'s build tools: \'build_ext\' object has no attribute \'cython_sources\'. An upper bound on an old major version ages badly; depend on a current release.',
            err: OUT.s5_dep_old },
        ] },
      { id: 'l_run', from: 'term', to: 'report', label: 'runs report.py', needs: ['proj'],
        ok: 'uv run runs report.py with the Python in .venv, where uv sync installed PyYAML.',
        rules: [
          { uses: ['term.run'], test: is('term.run', 'uv run report.py hosts.yaml'),
            why: 'The system python3 has no PyYAML, so import yaml fails with ModuleNotFoundError. The package lives in .venv, and only its Python can import it. uv run runs report.py with it.',
            err: OUT.s5_python3 },
        ] },
      { id: 'l_load', from: 'report', to: 'yinv', label: 'yaml.safe_load',
        ok: 'yaml.safe_load turns the open file into a list of dicts, the same shape hosts.json had.',
        rules: [
          { uses: ['report.loader'], test: not('report.loader', 'yaml.load(f)'),
            why: 'Since PyYAML 6.0, yaml.load makes you choose a loader, so the call fails with a TypeError that asks for Loader. Do not silence it with Loader=yaml.Loader: that loader builds any Python object a file names, so a crafted file can run code. yaml.safe_load builds only plain data.',
            err: OUT.s5_load },
          { uses: ['report.loader'], test: not('report.loader', 'yaml.safe_load(path)'),
            why: 'safe_load treats a string as YAML text, so it parses the path itself and returns it as a string. The loop then walks the path\'s characters, and host["disks"] fails: string indices must be integers. Pass the open file f.',
            err: OUT.s5_path },
        ] },
    ],
    route: ['l_sync', 'l_run', 'l_load'],
    solution: { 'term.run': 'uv run report.py hosts.yaml', 'proj.dep': 'pyyaml>=6.0.5', 'report.loader': 'yaml.safe_load(f)' },
    command: 'uv sync\n{{term.run}}',
    stdout: OUT.s5_ok,
  },
  {
    key: 'cli_test',
    title: 'Ship a Command-Line Tool With a Test That Bites',
    goal: 'uv run pytest passes on your code and would fail on the buggy change on the board.',
    story: 'report.py becomes a command-line tool. argparse, from the standard library, turns the command line into arguments for main: a positional argument such as path, and an option such as --limit. pytest is a test runner: it runs every function named test_ in files named test_*.py, and it fails a test when an assert in it is false. A test is worth something only if it fails when the code is wrong.',
    facts: ['pyproject.toml now lists pytest in the dev dependency group, the packages you need only while you work on the code. uv run installs it into .venv before it runs pytest.',
      'argparse hands every command-line value to type as text. type must be a function, such as int, that converts it.',
      'main(argv) parses the list you pass it, the words that would follow the program name on the command line.',
      'main returns 2 when any disk is at or over the limit and 0 when none is. In the test, db-1 /var is 90 percent full.',
      'tmp_path is an empty folder pytest makes for each test, so the test writes its own hosts.yaml.',
      'A teammate proposes the buggy change on the board. Your test must fail on it.'],
    success: 'The test runs main with --limit 95 and gets 0. The buggy change ignores the flag, so it would fail this test with assert 2 == 0.',
    learn: [{ label: 'Python', href: '/docs/python/' }, { label: 'Testing', href: '/docs/testing/' }],
    verb: 'Run pytest',
    output: 'pytest Output',
    zone: ZONE,
    parts: [
      { id: 'term', ...TERM, yaml: '# In ~/tools.\n$ uv run pytest', options: {} },
      { id: 'proj', kind: 'Project File', name: 'pyproject.toml', icon: 'package', lang: 'TOML', ...AT.proj, fixed: true,
        yaml: '[project]\nname = "diskreport"\nversion = "0.1.0"\nrequires-python = ">=3.15"\ndependencies = ["pyyaml>=6.0.5"]\n\n[dependency-groups]\ndev = ["pytest>=9.2"]', options: {} },
      { id: 'test', kind: 'Test', name: 'test_report.py', icon: 'shield', lang: 'Python', ...AT.test,
        yaml: `from report import main


def test_limit_flag(tmp_path):
    hosts = tmp_path / "hosts.yaml"
    hosts.write_text(
        "- host: db-1\\n"
        "  disks:\\n"
        "    - {mount: /var, used_gb: 450,"
        " total_gb: 500}\\n"
    )
    assert main({{argv}}) == {{want}}`,
        options: { argv: [ARGV_DEFAULT, ARGV_FLAG, ARGV_NO_PATH], want: ['0', '2'] } },
      { id: 'cli', as: 'report', ...REPORT, fixed: true,
        yaml: `import argparse
import sys

import yaml

from disk import is_full, pct_used


def main(argv=None):
    p = argparse.ArgumentParser(prog="diskreport")
    p.add_argument("path")
    p.add_argument("--limit", type={{type}}, default=80)
    args = p.parse_args(argv)
    with open(args.path) as f:
        hosts = yaml.safe_load(f)
    for host in hosts:
        for d in host["disks"]:
            pct = pct_used(d["used_gb"], d["total_gb"])
            if is_full(pct, limit=args.limit):
                return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())`,
        options: { type: ['int', 'str', '"int"'] } },
      { ...DISK, fixed: true, yaml: `# The module you built.\n${DISK_FUNCTIONS}`, options: {} },
      { id: 'buggy', kind: 'Buggy Change', name: 'proposed change', icon: 'file', lang: 'Python', ...AT.buggy, fixed: true,
        yaml: '# The teammate\'s change to main drops\n# limit=args.limit, so every run uses 80:\nfor host in hosts:\n    for d in host["disks"]:\n        pct = pct_used(d["used_gb"], d["total_gb"])\n        if is_full(pct):\n            return 2\nreturn 0', options: {} },
    ],
    links: [
      { id: 'l_pytest', from: 'term', to: 'test', label: 'runs pytest', needs: ['proj'], rules: [],
        ok: 'uv run installs pytest from the dev group into .venv, and pytest collects test_report.py.' },
      { id: 'l_call', from: 'test', to: 'cli', label: 'main(argv)',
        ok: 'The test calls main with a list of strings, as the shell would pass them, and main parses the YAML file it names.',
        rules: [
          // In the order main runs: add_argument checks type, then parse_args
          // checks the arguments.
          { uses: ['cli.type'], test: not('cli.type', '"int"'),
            why: 'main fails before it reads argv. type must be a function, and "int" in quotes is only a string, so add_argument raises TypeError: \'int\' is not callable (ValueError with the same words in Python 3.13 and earlier).',
            err: OUT.s6_type_quoted },
          { uses: ['test.argv'], test: not('test.argv', ARGV_NO_PATH),
            why: 'argparse needs the positional path and finds none. It prints diskreport: error: the following arguments are required: path and raises SystemExit: 2, so pytest fails the test with SystemExit: 2.',
            err: OUT.s6_no_path },
        ] },
      { id: 'l_limit', from: 'cli', to: 'disk', label: 'limit=',
        ok: 'type=int turns the text 95 into the number 95 before is_full compares it.',
        rules: [
          { uses: ['cli.type', 'test.argv'], test: not('cli.type', 'str'),
            why: (get) => (get('test.argv') === ARGV_DEFAULT
              ? 'str keeps a --limit value as text, such as "95", and is_full would then compare a number with a string and raise TypeError. This test passes no --limit, so main keeps the default 80, a number, and the test does not show the bug. Use int.'
              : 'When you pass --limit 95, str keeps it as the text "95", and is_full compares a number with a string: TypeError: \'>=\' not supported between instances of \'int\' and \'str\'. Use int.'),
            err: OUT.s6_type_str },
          { uses: ['cli.type'], test: not('cli.type', '"int"'),
            why: 'type must be a function, and "int" in quotes is only a string. argparse refuses it when the argument is added: TypeError: \'int\' is not callable (ValueError with the same words in Python 3.13 and earlier).' },
        ] },
      { id: 'l_assert', from: 'cli', to: 'test', label: 'return code',
        ok: 'With --limit 95, db-1 at 90 percent is under the limit, main returns 0, and the assertion holds.',
        rules: [
          { uses: ['test.argv'], test: not('test.argv', ARGV_NO_PATH),
            why: 'main never returns a code: argparse stops it first with SystemExit: 2, so the assertion never runs.' },
          { uses: ['test.argv', 'test.want'], test: (get) => !(get('test.argv') === ARGV_FLAG && get('test.want') === '2'),
            why: 'With --limit 95, db-1 at 90 percent is under the limit, so main returns 0, and pytest reports assert 0 == 2. The test expects the wrong result.',
            err: OUT.s6_want_2 },
          { uses: ['test.argv', 'test.want'], test: (get) => !(get('test.argv') === ARGV_DEFAULT && get('test.want') === '0'),
            why: 'With no --limit, main uses the default 80. db-1 at 90 percent is over it, so main returns 2, and pytest reports assert 2 == 0.',
            err: OUT.s6_default_0 },
        ] },
      { id: 'l_deny', from: 'buggy', to: 'test', label: 'must fail', kind: 'deny',
        ok: 'The buggy change always uses 80, so it cannot return the 0 this test expects, and the test fails on it.',
        rules: [
          { uses: ['test.argv', 'test.want'], test: (get) => get('test.argv') === ARGV_NO_PATH || get('test.want') !== '2',
            why: (get) => (get('test.argv') === ARGV_FLAG
              ? 'This test expects 2, and 2 is what the buggy change returns: it ignores --limit and uses 80. The test would pass on the bug.'
              : 'The test never passes --limit, so it never exercises the flag. The buggy change returns 2 as well, so the test would pass on the bug. A test that passes on the bug proves nothing about it.') },
        ] },
    ],
    route: ['l_pytest', 'l_call', 'l_limit', 'l_assert'],
    solution: { 'test.argv': ARGV_FLAG, 'test.want': '0', 'cli.type': 'int' },
    command: 'uv run pytest',
    stdout: OUT.s6_ok,
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'python',
  order: 15,
  title: 'Python Builder',
  // The six stages build one tool: each keeps what the last one built.
  grows: true,
  blurb: 'Build one small Python tool: functions, a module, files, exit codes, a package from PyPI and a test.',
  topics: ['python'],
  scenarios: SCENARIOS,
};
