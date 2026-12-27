import test, { after } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawnSync } from 'child_process';

import { assistantContext, PLATFORM, COMMANDS, AGENTS, SKILLS, AI_COMMANDS, PROMPTS } from '../src/index';

// Compiled, these tests run from dist/tests, so the package root is one folder further up.
const PKG = fs.existsSync(path.join(__dirname, '..', 'package.json')) ? path.join(__dirname, '..') : path.join(__dirname, '..', '..');
const read = (f: string) => fs.readFileSync(path.join(PKG, f), 'utf8');
const pkg = JSON.parse(read('package.json'));
const manifest = pkg.workspacePlugin;
const FUN = read('scripts/functions/fun-suitecrm.sh');
const SITE = read('scripts/suitecrm-site.php');
const INSTALL = read('scripts/suitecrm-install.php');
const FUNCTIONS = path.join(PKG, 'scripts/functions/fun-suitecrm.sh');
const made: string[] = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

/** A function of the builder's functions file, as written. */
const fn = (name: string) => FUN.slice(FUN.indexOf(`function ${name}()`), FUN.indexOf('\n}\n', FUN.indexOf(`function ${name}()`)) + 2);
/** A function of the site script, as written. */
const php = (name: string) => {
  const start = SITE.indexOf(`function ${name}(`);
  assert.ok(start > 0, `the site script has ${name}()`);
  return SITE.slice(start, SITE.indexOf('\n}\n', start) + 2);
};
/** A folder of its own for a test, removed after. */
const folder = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'suitecrm-')); made.push(d); return d; };
/** Run bash with the builder's functions sourced. */
const bash = (script: string, cwd: string, env: NodeJS.ProcessEnv = {}) => {
  const r = spawnSync('bash', ['-c', `source "${FUNCTIONS}"\n${script}`], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
};

test('the manifest names the platform, and every file it names ships', () => {
  assert.strictEqual(manifest.name, PLATFORM);
  const named = [...manifest.commands.files, ...manifest.scripts.functions, ...manifest.scripts.args, ...manifest.scripts.machine,
    ...manifest.ai.agents, ...manifest.ai.skills, ...manifest.ai.commands, ...manifest.ai.prompts, ...manifest.features, manifest.settingsTemplate, manifest.labels];
  for (const f of named) assert.ok(fs.existsSync(path.join(PKG, f)), `${f} is in the package`);
  for (const f of named) assert.ok(pkg.files.includes(f.split('/')[0]), `${f} is published with the package`);
  assert.deepStrictEqual(manifest.commands.files.map((f: string) => path.basename(f)), COMMANDS);
  assert.deepStrictEqual(manifest.ai.agents.map((f: string) => path.basename(f, '.md')), AGENTS);
  assert.deepStrictEqual(manifest.ai.skills.map((f: string) => path.basename(f)), SKILLS);
  assert.deepStrictEqual(manifest.ai.commands.map((f: string) => path.basename(f, '.md')), AI_COMMANDS);
  assert.deepStrictEqual(manifest.ai.prompts.map((f: string) => path.basename(f, '.md')), PROMPTS);
  assert.deepStrictEqual(manifest.commands.types, ['sites'], 'the commands go to sites folders only');
  assert.deepStrictEqual(manifest.typeActions, { suitecrm: ['sites', 'code'] }, 'the SUITECRM menu on the rows of sites and code folders');
  assert.deepStrictEqual(manifest.scripts.machine.map((f: string) => path.basename(f)), ['suitecrm-site.php', 'suitecrm-install.php', 'site.feature']);
  assert.deepStrictEqual(manifest.features, ['features/suitecrm.feature', 'features/suitecrm-runtimes.feature']);
  assert.strictEqual(manifest.featuresSite, 'cmd-suitecrm-project.sh ci-suitecrm --install --add-users --sample-content --runtime docker', 'CI builds a site on Docker Compose for the features');
  assert.deepStrictEqual(pkg.dependencies, { '@webship.co/workspace-tracker': '^1.0.3' });
  assert.strictEqual(pkg.license, 'ISC');
  assert.ok(manifest.summary.length <= 160, 'the Settings row shows at most 160 characters');
});

test('every command finds the workspace by itself, names its folder, and sources its args from where the installer puts them', () => {
  for (const f of manifest.commands.files) {
    const src = read(f);
    assert.match(src, /^#!\/usr\/bin\/env bash/, `${f} is a bash script`);
    assert.match(src, /WORKSPACE_SCRIPTS="\$\{WORKSPACE_SCRIPTS:-\$\(cd "\$\(dirname "\$\{BASH_SOURCE\[0\]\}"\)\/\.\.\/core\/scripts" && pwd\)\}"/, `${f} locates the tooling from its own path`);
    assert.match(src, /workspace\.__WORKSPACE__\.settings\.yml/, `${f} loads the settings of the folder it is installed into`);
    assert.match(src, /source \$\{WORKSPACE_SCRIPTS\}\/plugins\/suitecrm\/args\/arg-[a-z-]+\.sh \|\| exit 1 ;/, `${f} reads its arguments from the plugin's args`);
    const last = src.trim().split('\n').pop() as string;
    assert.match(FUN, new RegExp(`^function ${last.replace(/ ;$/, '')}\\(\\)`, 'm'), `${f} ends by calling a function the plugin defines`);
  }
  assert.match(read('commands/cmd-suitecrm-project.sh'), /^# workspace-name: SuiteCRM \(CRM\)$/m, 'the builder carries the name the Build list shows');
  assert.doesNotMatch(read('commands/cmd-tools-suitecrm-cli.sh'), /^# workspace-name:/m, 'a tool is not a builder');
  assert.doesNotMatch(read('scripts/args/arg-suitecrm-cli.sh'), /--work|--input/, 'the tracker works through the REST API, not through the tool');
});

test('every shell script parses', () => {
  for (const f of [...manifest.commands.files, ...manifest.scripts.functions, ...manifest.scripts.args]) {
    const r = spawnSync('bash', ['-n', path.join(PKG, f)], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, `${f}: ${r.stderr}`);
  }
});

const PHP = spawnSync('php', ['--version'], { encoding: 'utf8' }).status === 0;

test('the PHP scripts parse', { skip: PHP ? false : 'no php on this machine (the workspace runs PHP in containers only); the CI runner has one' }, () => {
  for (const f of ['scripts/suitecrm-site.php', 'scripts/suitecrm-install.php']) {
    const r = spawnSync('php', ['-l', path.join(PKG, f)], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  }
});

test('the release is pinned: its archive checked against the pinned sha256 before anything is unpacked, then removed', () => {
  assert.match(FUN, /^readonly SUITECRM_RELEASE='8\.10\.2';$/m);
  assert.match(FUN, /^readonly SUITECRM_SHA256='ac4693d10ea2d6cd20b3256098781d134599d88878fb24e8dc127038d624f5a8';$/m);
  assert.match(FUN, /^readonly SUITECRM_COMMIT='6c7ce002a8f9b594eb80021d273af0aee72af54a';$/m, 'the tag commit the release was made from');
  assert.match(FUN, /^readonly SUITECRM_ARCHIVE_URL="https:\/\/github\.com\/salesagility\/SuiteCRM-Core\/releases\/download\/v\$\{SUITECRM_RELEASE\}\/SuiteCRM-\$\{SUITECRM_RELEASE\}\.zip";$/m);
  const fetch = fn('suitecrm_fetch');
  assert.match(fetch, /--retry 4 --retry-delay 5 --retry-all-errors/, 'curl tries again itself');
  assert.doesNotMatch(fetch, /\bsleep\b/, 'no sleep loop');
  assert.match(fetch, /--speed-limit 1000 --speed-time 60/, 'a stalled download is given up and tried again');
  assert.ok(fetch.indexOf('sha256sum') > 0 && fetch.indexOf('sha256sum') < fetch.indexOf('zipfile.ZipFile'), 'the checksum before the unpacking');
  assert.match(fetch, /if \[ "\$\(sha256sum "\$\{zip\}" \| cut -d' ' -f1\)" != "\$\{SUITECRM_SHA256\}" \] ; then\n\s+rm -f "\$\{zip\}" ;/, 'another archive is removed, nothing unpacked');
  assert.match(fetch, /if not rel or '\.\.' in rel\.split\('\/'\) or rel\.startswith\('\/'\):/, 'no path of the archive leaves the folder');
  for (const kept of ['.env.local', 'public/legacy/config.php', 'public/legacy/config_override.php', 'public/legacy/upload/', 'public/legacy/custom/', 'public/legacy/Api/V8/OAuth2/private.key', 'public/legacy/Api/V8/OAuth2/public.key']) {
    assert.ok(fetch.includes(`'${kept}'`), `an upgrade keeps ${kept}`);
  }
  assert.match(fetch, /\n  rm -f "\$\{zip\}" ;\n\}/, 'the archive is removed once unpacked');
  const build = fn('suitecrm_build');
  assert.ok(build.indexOf('suitecrm_fetch') < build.indexOf('suitecrm_install'), 'fetched and checked before it is installed');
  assert.ok(build.indexOf('This plugin builds SuiteCRM ${SUITECRM_RELEASE}, the release it pins') < build.indexOf('drop_database'), 'another release is refused before anything is changed');
});

test('a changed archive is refused, and nothing is unpacked', () => {
  const dir = folder();
  const fake = path.join(dir, 'curl');
  fs.writeFileSync(fake, '#!/bin/sh\nwhile [ "$1" != "-o" ] ; do shift ; done ; echo "not the release" > "$2"\n', { mode: 0o755 });
  const r = bash('suitecrm_fetch "$PWD" ; echo "fetch: $?"', dir, { PATH: `${dir}:${process.env.PATH}` });
  assert.match(r.out, /is not the one this plugin pins/);
  assert.match(r.out, /^fetch: 1$/m);
  assert.ok(!fs.existsSync(path.join(dir, 'suitecrm')), 'nothing unpacked');
  assert.ok(!fs.existsSync(path.join(dir, 'SuiteCRM-8.10.2.zip')), 'the archive removed');
});

test('SuiteCRM\'s own install command: its answers in a 0600 file removed after, the password never on a command line', () => {
  const dir = folder();
  fs.mkdirSync(path.join(dir, 'suitecrm', 'public', 'legacy'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'workspace-suitecrm'));
  const script = [
    'account_name=webmaster ; account_pass="The.Secret-9"',
    // SuiteCRM's install command in the web container, as it answers: the command kept, the answers file read as it is.
    `suitecrm_exec() { printf '%s\\n' "$1" >> asked.txt ; f="\${1##* }" ; cp "\${f#/var/www/html/}" answers-seen.json ; stat -c %a "\${f#/var/www/html/}" >> modes.txt ; echo "  'installer_locked' => true," > suitecrm/public/legacy/config.php ; echo 'SuiteCRM is installed' ; }`,
    'suitecrm_install https://crm.ddev.site/ ; echo "install: $?"',
  ].join('\n');
  const r = bash(script, dir);
  assert.match(r.out, /^install: 0$/m);
  assert.doesNotMatch(r.out, /The\.Secret-9/, 'the password is never printed');
  const asked = fs.readFileSync(path.join(dir, 'asked.txt'), 'utf8').trim().split('\n');
  assert.deepStrictEqual(asked, ['php /var/www/html/workspace-suitecrm/suitecrm-install.php /var/www/html/suitecrm /var/www/html/workspace-suitecrm/answers.json'], 'one command, no password on it');
  assert.deepStrictEqual(fs.readFileSync(path.join(dir, 'modes.txt'), 'utf8').trim(), '600', 'only its owner reads the answers');
  assert.ok(!fs.existsSync(path.join(dir, 'workspace-suitecrm', 'answers.json')), 'the answers are removed once the command ran');
  const answers = JSON.parse(fs.readFileSync(path.join(dir, 'answers-seen.json'), 'utf8'));
  assert.deepStrictEqual([answers.site_username, answers.site_password, answers.site_host, answers.db_host, answers.demoData], ['webmaster', 'The.Secret-9', 'https://crm.ddev.site', 'db', 'no']);
  // A command that does not complete: the answers go all the same, and its last lines are shown.
  fs.rmSync(path.join(dir, 'suitecrm', 'public', 'legacy', 'config.php'));
  const stop = bash([
    'account_name=webmaster ; account_pass=x',
    `suitecrm_exec() { echo 'Error: no database' ; return 1 ; }`,
    'suitecrm_install https://crm.ddev.site ; echo "install: $?"',
  ].join('\n'), dir);
  assert.match(stop.out, /SuiteCRM's installer did not complete/);
  assert.match(stop.out, /Error: no database/);
  assert.match(stop.out, /^install: 1$/m);
  assert.ok(!fs.existsSync(path.join(dir, 'workspace-suitecrm', 'answers.json')));
});

test('the install script: SuiteCRM\'s own console application, its install command with options built in memory, non-interactive', () => {
  assert.match(INSTALL, /^if \(PHP_SAPI !== 'cli'\) \{ exit\(1\); \}$/m);
  assert.match(INSTALL, /^use App\\Kernel;$/m, 'SuiteCRM\'s own kernel');
  assert.match(INSTALL, /\$application = new Application\(\$kernel\);/, 'and its console application, as bin/console');
  assert.match(INSTALL, /\$options = \['command' => 'suitecrm:app:install'\];/, 'its install command');
  assert.match(INSTALL, /\$answers = json_decode\(\(string\) @file_get_contents\(\$file\), true\);/, 'the answers come from the file');
  assert.match(INSTALL, /\$input->setInteractive\(false\);/, 'no question asked');
  assert.match(INSTALL, /unset\(\$answers\);/, 'the answers leave memory once the options are built');
  assert.doesNotMatch(INSTALL, /getopt\(/, 'nothing comes from the command line but the folder and the file');
});

test('a production PHP setting: errors logged, never printed into a page or an API answer, where each runtime reads it', () => {
  const dir = folder();
  const r = bash('suitecrm_write_php_ini "$PWD" ddev && suitecrm_write_php_ini "$PWD" docker && echo done', dir);
  assert.match(r.out, /^done$/m);
  for (const f of ['.ddev/php/suitecrm.ini', '.webship/php/suitecrm.ini']) {
    const ini = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.match(ini, /^display_errors = Off$/m, f);
    assert.match(ini, /^display_startup_errors = Off$/m, f);
    assert.match(ini, /^log_errors = On$/m, f);
    assert.match(ini, /^error_reporting = E_ALL & ~E_DEPRECATED & ~E_STRICT$/m, f);
  }
});

test('the OAuth2 keys of the API: made per site in the web container, only for their owner', () => {
  const keys = fn('suitecrm_oauth_keys');
  assert.match(keys, /umask 077 && openssl genrsa -out private\.key 2048/);
  assert.match(keys, /openssl rsa -in private\.key -pubout -out public\.key/);
  assert.match(keys, /chmod 600 private\.key public\.key/);
  assert.match(keys, /\[ -f "\$\{SUITECRM_CODE\}\/public\/legacy\/Api\/V8\/OAuth2\/private\.key" \] && return 0 ;/, 'once: new keys would end the tokens');
  const build = fn('suitecrm_build');
  assert.ok(build.indexOf('suitecrm_oauth_keys') > build.indexOf('suitecrm_install "${base_url}"'), 'after the install');
});

test('the build refuses what it cannot do, and the runtimes it is not proven on, before anything is changed', () => {
  assert.match(read('scripts/args/arg-suitecrm.sh'), /choices=\['ddev', 'docker', 'podman', 'kubernetes'\]/);
  const build = fn('suitecrm_build');
  const removed = build.indexOf('drop_database');
  assert.match(build, /case "\$\{runtime\}" in\n\s+ddev\|docker\|podman\|kubernetes\) ;;/);
  for (const what of ['case "${runtime}" in', 'declare -f rt_claim', 'suitecrm_free_memory', '--add-users needs --install', '--sample-content needs --add-users']) {
    assert.ok(build.indexOf(what) > 0 && build.indexOf(what) < removed, `${what}: before anything is removed`);
  }
  assert.match(FUN, /^readonly SUITECRM_MEMORY_MB=768;$/m);
  assert.match(FUN, /^readonly SUITECRM_PHP='8\.3';$/m);
  assert.match(FUN, /^readonly SUITECRM_DATABASE='mariadb:11\.4';$/m);
  assert.match(build, /ddev config --project-type=php --docroot=\$\{SUITECRM_CODE\}\/public --php-version=\$\{SUITECRM_PHP\} --webserver-type=apache-fpm/, 'SuiteCRM\'s public\/ is the document root');
  assert.ok(build.indexOf('base_url="$(suitecrm_url)"') > build.indexOf('suitecrm_write_config'), 'the address is read once the runtime has given the project its port');
  assert.match(fn('suitecrm_write_config'), /\( cd "\$\{project_path\}" && rt_claim suitecrm \) \|\| return 1 ;/, 'elsewhere the plugin claims the project');
});

test('the functions carry the names the core\'s tools look for, and the default accounts, security groups and roles', () => {
  for (const name of ['set_suitecrm_users', 'add_suitecrm_users', 'cancel_suitecrm_users', 'testing_configure_suitecrm', 'suitecrm_build', 'suitecrm_cli_tool', 'suitecrm_connect', 'suitecrm_disconnect', 'suitecrm_upgrade']) {
    assert.match(FUN, new RegExp(`^function ${name}\\(\\) \\{`, 'm'), `${name} is defined`);
  }
  assert.match(FUN, /users=\(owner developer sales viewer\);/);
  assert.match(fn('suitecrm_site'), /suitecrm_exec "php \/var\/www\/html\/\$\{SUITECRM_FILES\}\/suitecrm-site\.php \$1 \/var\/www\/html\/\$\{SUITECRM_CODE\}"/, 'the site script in the web container, on SuiteCRM\'s code');
  assert.doesNotMatch(FUN, /ddev stop -y/, 'ddev stop takes no -y');
  const r = bash('set_suitecrm_users ; suitecrm_json_accounts', folder());
  const accounts = JSON.parse(r.out.trim().split('\n').pop() as string);
  assert.deepStrictEqual(accounts.groups, ['Support', 'Sales']);
  assert.deepStrictEqual(Object.keys(accounts.roles), ['Case agent', 'Case viewer']);
  assert.deepStrictEqual(['view', 'list', 'edit', 'delete'].map((a) => accounts.roles['Case agent'].Cases[a]), ['group', 'group', 'group', 'none'], 'a case agent works its group\'s cases');
  assert.strictEqual(accounts.roles['Case viewer'].Cases.edit, 'none', 'a case viewer changes no case');
  assert.deepStrictEqual(accounts.users.map((a: any) => [a.userName, a.type, a.first, a.last, a.groups.join('+'), a.roles.join('+')]), [
    ['owner', 'admin', 'Owner', 'Test', 'Support+Sales', ''], ['developer', 'regular', 'Developer', 'Test', 'Support', 'Case agent'],
    ['sales', 'regular', 'Sales', 'Test', 'Sales', 'Case agent'], ['viewer', 'regular', 'Viewer', 'Test', 'Support', 'Case viewer']]);
  const sample = JSON.parse(bash('suitecrm_json_sample', folder()).out.trim());
  assert.strictEqual(sample.cases.length, 5);
  assert.deepStrictEqual(sample.accounts, [{ name: 'Webship Customer', groups: ['Support', 'Sales'] }]);
  assert.deepStrictEqual([...new Set(sample.cases.map((c: any) => c.groups[0]))], ['Support', 'Sales'], 'each case in one group only');
});

test('--connect: SuiteCRM makes the person\'s OAuth2 client; its id and secret into the 0600 settings, never printed, the file removed', () => {
  const dir = folder();
  fs.mkdirSync(path.join(dir, 'workspace-suitecrm'));
  const settings = path.join(dir, 'plugin.suitecrm.settings.yml');
  fs.writeFileSync(settings, read('config/plugin.suitecrm.settings.yml'));
  const script = (answer: string) => [
    `WORKSPACE_CONFIG="${dir}" ; doc_name=dev ; PROJECT_NAME=crm`,
    'suitecrm_url() { echo https://crm.ddev.site ; }',
    `suitecrm_site() { input="$(cat)" ; echo "$input" > "${dir}/api-input.json" ; echo '{"clientId":"CLIENT123","clientSecret":"SECRET456"}' > workspace-suitecrm/connect.json ; echo '${answer}' ; }`,
    'suitecrm_connect developer ; echo "connect: $?"',
  ].join('\n');
  const refused = bash(script('Error: no user developer'), dir);
  assert.match(refused.out, /^connect: 1$/m);
  assert.match(refused.out, /SuiteCRM does not know developer as an active user: nothing was changed/);
  assert.match(fs.readFileSync(settings, 'utf8'), /^client_secret: CHANGE_ME$/m, 'a refused person changes nothing');
  assert.ok(!fs.existsSync(path.join(dir, 'workspace-suitecrm', 'connect.json')), 'the client file is removed');
  const ok = bash(script('{"ok":true,"client":"Webship Workspace dashboard: developer"}'), dir);
  assert.match(ok.out, /^connect: 0$/m);
  assert.doesNotMatch(ok.out, /CLIENT123|SECRET456/, 'the id and the secret are never printed');
  assert.match(ok.out, /it acts with developer's full rights/);
  assert.match(ok.out, /--disconnect developer deletes the client/);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'api-input.json'), 'utf8')), { person: 'developer', file: '/var/www/html/workspace-suitecrm/connect.json' });
  assert.ok(!fs.existsSync(path.join(dir, 'workspace-suitecrm', 'connect.json')), 'the client file is removed once read');
  const text = fs.readFileSync(settings, 'utf8');
  assert.match(text, /^site: "dev\/crm"$/m);
  assert.match(text, /^url: https:\/\/crm\.ddev\.site$/m);
  assert.match(text, /^username: "developer"$/m);
  assert.match(text, /^client_id: "CLIENT123"$/m);
  assert.match(text, /^client_secret: "SECRET456"$/m);
  assert.match(text, /^default_scope: "Webship Customer"$/m, 'an account is the default scope');
  assert.strictEqual(fs.statSync(settings).mode & 0o777, 0o600);

  // --disconnect: the client deleted on the site, and its id and secret out of the settings that pointed at it.
  const gone = bash([
    `WORKSPACE_CONFIG="${dir}" ; doc_name=dev ; PROJECT_NAME=crm`,
    `suitecrm_site() { cat > "${dir}/remove-input.json" ; echo '{"ok":true,"removed":1,"person":"developer"}' ; }`,
    'suitecrm_disconnect developer ; echo "disconnect: $?"',
  ].join('\n'), dir);
  assert.match(gone.out, /^disconnect: 0$/m);
  assert.match(gone.out, /is deleted, with its tokens/);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'remove-input.json'), 'utf8')), { person: 'developer' });
  const after = fs.readFileSync(settings, 'utf8');
  assert.match(after, /^client_id: CHANGE_ME$/m);
  assert.match(after, /^client_secret: CHANGE_ME$/m);
  assert.strictEqual(fs.statSync(settings).mode & 0o777, 0o600);
  assert.match(read('scripts/args/arg-suitecrm-cli.sh'), /'--disconnect'/);
});

test('the site script: SuiteCRM\'s own legacy application, its input on stdin, the client\'s secret to a 0600 file and only its hash kept', () => {
  assert.match(SITE, /^if \(PHP_SAPI !== 'cli'\) \{ exit\(1\); \}$/m);
  assert.match(SITE, /^\$raw = stream_get_contents\(STDIN\);$/m, 'what it reads comes on its input');
  assert.match(SITE, /require_once 'include\/entryPoint\.php';/, 'SuiteCRM\'s own legacy application');
  assert.match(SITE, /\$current_user->getSystemUser\(\);/);
  for (const verb of ['accounts', 'cancel', 'sample', 'counts', 'list', 'tidy', 'api-client', 'api-client-remove']) assert.match(SITE, new RegExp(`'${verb}' => '`), `the site script answers ${verb}`);
  assert.match(php('accounts'), /!User::checkPassword\(\$a\['password'\]/, 'a password is set only when it differs');
  assert.match(php('accounts'), /\$_POST\['ut'\] = 'off';/, 'as the user form does, so no wizard stands before the first page');
  assert.match(php('api_client'), /\$client->allowed_grant_type = 'client_credentials';/, 'client credentials');
  assert.match(php('api_client'), /\$client->assigned_user_id = \$person->id;/, 'assigned to the person: a token acts as the person');
  assert.match(php('api_client'), /\$client->secret = hash\('sha256', \$secret\);/, 'SuiteCRM keeps only the secret\'s hash');
  assert.match(php('api_client'), /chmod\(\$file, 0600\);/, 'its id and secret only for their owner');
  assert.match(php('api_client'), /foreach \(clients_of\(\$person->user_name, \$prefix\) as \$old\) \{ remove_client\(\$old\); \}/, 'one client per person');
  assert.doesNotMatch(php('api_client'), /out\([^)]*secret/i, 'and never printed');
  assert.match(php('remove_client'), /DELETE FROM oauth2tokens WHERE client = /, 'a client goes with its tokens');
  assert.match(php('tidy'), /WHERE name LIKE '" \. q\(SITE_TEST_PREFIX\) \. "%'/, 'only the cases of a test run');
  assert.match(php('tidy'), /DELETE FROM aop_case_updates WHERE case_id = /, 'with their updates, for good');
  assert.match(php('tidy'), / WHERE \(a\.case_id IS NULL OR a\.case_id = ''\) AND u\.user_name IN \(\$users\)"\);/, 'and only the default users\' updates whose case is empty (SuiteCRM unlinks them)');
  assert.match(php('tidy'), /say\('Removed ' \. count\(\$orphans\) \. ' update\(s\)/, 'saying how many');
  assert.match(SITE, /^const DEFAULT_USERS = array\('owner', 'developer', 'sales', 'viewer'\);$/m);
  // The default users' saved Cases list filter: only that entry of their stored global preferences, written back as it
  // was read. SuiteCRM's setPreference() for another user saves only what the session holds and would wipe the rest.
  assert.match(php('tidy'), /unset\(\$ui\['cases-listview-current-filters'\]\);/, 'the saved Cases list filter goes');
  assert.match(php('tidy'), /UPDATE user_preferences SET contents = .* WHERE id = /, 'written back to the stored row');
  assert.match(php('tidy'), /say\("Reset the saved Cases list filter of \$reset default user\(s\)\."\);/, 'saying how many');
  assert.doesNotMatch(SITE, /->setPreference\(|->savePreferencesToDB\(/, 'never SuiteCRM\'s setPreference() for another user');
  assert.match(php('global_preferences_of'), /category = 'global' AND deleted = 0/);
  assert.match(php('counts'), /'saved_list_filters' => count\(filtered_default_users\(\)\)/, 'counted, for CI\'s check');
  // A copy of the rows first, 0600, in the project's .webship-suitecrm/ (the last tidy's only), and the rows back from
  // it when an edit fails; the names of the users' preferences for CI to compare around a tidy (the 46 keys stay).
  const t = php('tidy');
  assert.ok(t.indexOf('preferences-before-tidy.json') > 0 && t.indexOf('preferences-before-tidy.json') < t.indexOf('UPDATE user_preferences SET contents = " . $db->quoted(base64_encode'), 'the copy before the edit');
  assert.match(t, /\$old = umask\(077\);/);
  assert.match(t, /chmod\(\$file, 0600\);/);
  assert.match(t, /\$dir = dirname\(\$GLOBALS\['root'\]\) \. '\/\.webship-suitecrm';/, 'in the project, beside the code');
  assert.match(t, /if \(!\$ok\) \{\n\s+foreach \(\$copy as \$id => \$contents\)/, 'restored from the copy when an edit fails');
  assert.match(SITE, /'preference-keys' => 'preference_keys'/, 'the names of the preferences, read only, for CI');
  assert.match(php('sample'), /is there\./, 'once');
});

test('the assistant is told how to build, test and connect a site, and what the tracker can and cannot read', () => {
  const told = assistantContext();
  for (const c of COMMANDS) assert.ok(told.includes(c), `the assistant is told about ${c}`);
  for (const a of AGENTS) assert.ok(told.includes(a), `the assistant is told about ${a}`);
  assert.match(told, /768 MB of free memory/);
  assert.match(told, /--connect <user name>/);
  assert.match(told, /--disconnect <user name>/);
  assert.match(told, /acting with the person's full rights/);
  assert.match(told, /REST API \(V8\)/);
  assert.match(told, /The API gives no case updates and no security groups/);
  assert.match(told, /may still post an update/);
});

test('the docs say container-based, name only what ships, say how the tracker signs in, and carry no personal value', () => {
  const docs = ['README.md', ...manifest.ai.agents, 'scripts/functions/fun-suitecrm.sh', 'config/plugin.suitecrm.settings.yml'];
  for (const f of docs) {
    const src = read(f);
    assert.doesNotMatch(src, /DDEV-only/i, `${f}: the workspace is container-based, DDEV by default`);
    assert.doesNotMatch(src, /\/home\/(?!YOUR_USER)[a-z]/, `${f} carries no personal path`);
    const mails = src.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[a-z]{2,}/g) || [];
    for (const m of mails) assert.match(m, /@example\.(com|org)$/, `${f}: ${m} is not an example address`);
  }
  const readme = read('README.md');
  for (const c of COMMANDS) assert.ok(readme.includes(c), `the README lists ${c}`);
  const keys = [...read('config/plugin.suitecrm.settings.yml').matchAll(/^([a-z_]+):/gm)].map((m) => m[1]);
  assert.ok(keys.length >= 15);
  for (const k of keys) assert.ok(readme.includes(`\`${k}\``), `the README describes the setting ${k}`);
  const flat = readme.replace(/\s+/g, ' ');
  assert.match(flat, /acts with that person's full rights/, 'the client acts with the person\'s full rights');
  assert.match(flat, /deleting the client is how to cut the access/i, 'and revoking it cuts the access');
  assert.match(flat, /outside the workspace/, 'a site outside the workspace');
  assert.match(flat, /8\.10\.2/);
  assert.match(flat, /ac4693d10ea2/);
  assert.match(flat, /6c7ce002a8f9/);
  assert.match(flat, /AGPL-3\.0/, 'SuiteCRM\'s licence, and that no code of it is carried');
  assert.match(flat, /refuses a password typed on an input that is not a terminal/, 'why the installer is fed from a file');
  assert.match(flat, /display_errors/, 'the production PHP setting');
  assert.match(flat, /cannot read security groups/, 'what the API cannot read');
  assert.match(flat, /update_text/, 'how an update is written');
  assert.match(flat, /LOGIN_THROTTLING_MAX_ATTEMPTS/, 'the login throttle');
  assert.match(flat, /not for sharing/, 'a backup holds the keys');
  assert.match(flat, /may still post an update/, 'the read-only role posts');
});

test('--tidy refuses a site this workspace did not build, an address outside it above all, before it touches anything', () => {
  const dir = folder();
  fs.mkdirSync(path.join(dir, 'dev', 'plain'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'dev', 'crm', '.ddev'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'dev', 'crm', '.ddev', 'config.suitecrm.yaml'), 'web_environment: []\n');
  const run = (name: string) => bash([
    `WORKSPACE_ROOT="${dir}" ; doc_name=dev ; PROJECT_NAME='${name}' ; TIDY=yes`,
    'trim_project_name() { : ; }',
    `suitecrm_site() { echo touched > "${dir}/touched" ; }`,
    `suitecrm_enter_project() { echo entered > "${dir}/entered" ; return 1 ; }`,
    '( suitecrm_cli_tool ) ; echo "tidy: $?"',
  ].join('\n'), dir);
  for (const name of ['https://crm.example.com', 'plain', '../crm', 'nothing-here']) {
    const r = run(name);
    assert.match(r.out, /--tidy works only on a SuiteCRM site this workspace built/, name);
    assert.match(r.out, /Nothing was removed\./, name);
    assert.match(r.out, /^tidy: 1$/m, name);
    assert.ok(!fs.existsSync(path.join(dir, 'touched')) && !fs.existsSync(path.join(dir, 'entered')), `${name}: nothing touched`);
  }
  const ok = run('crm');
  assert.doesNotMatch(ok.out, /--tidy works only/, 'a site of this workspace goes on');
  assert.ok(fs.existsSync(path.join(dir, 'entered')), 'to the site');
});

test('a backup leaves the OAuth2 keys of the site\'s API out (webship/workspace#1041): the two paths, inside the project', () => {
  const out = bash('suitecrm_backup_excludes', folder());
  assert.strictEqual(out.status, 0);
  assert.deepStrictEqual(out.out.trim().split('\n'), ['suitecrm/public/legacy/Api/V8/OAuth2/private.key', 'suitecrm/public/legacy/Api/V8/OAuth2/public.key']);
  for (const p of out.out.trim().split('\n')) assert.ok(!p.startsWith('/') && !p.split('/').includes('..'), p);
});
