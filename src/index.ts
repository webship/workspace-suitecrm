/**
 * SuiteCRM for Webship Workspace: a platform plugin and a provider of the tracker family.
 *
 * What the package carries is placed by the installer from the manifest: the builder and the tool in the sites
 * folders, their functions and argparse under core/scripts/plugins/suitecrm/ (with the PHP scripts the builder runs in
 * the web container: SuiteCRM's own installer fed from a file, and the site script with SuiteCRM's own application; and
 * the first feature of a site), and its AI items (ai/ in this package) in the folder of their kind.
 *
 * What register() adds: the cases of a SuiteCRM site as work items (@webship.co/workspace-tracker), through SuiteCRM's
 * own REST API (V8) with an OAuth2 client (client credentials) that acts as a person: the SUITECRM menu on the project
 * rows, the open cases of an account, one case, analyze, do the work with the workspace's AI CLI on a branch, and, with
 * writes on, an update, a status, an assignee and a new case, each a person's click after a preview. And what the
 * assistant is told.
 *
 * Everything the dashboard is asked for goes through `api`; this package requires nothing from the dashboard's own
 * files, so it can be installed from npm and removed without a trace.
 */

import type { PluginApi } from '@webship.co/workspace-plugin-api';
import { registerTracker } from '@webship.co/workspace-tracker';

import { suitecrmTracker } from './lib/tracker';

export { suitecrmTracker };

/** The plugin's name: a site is a php project in containers that the plugin claims, and the core's tools call its functions under it. */
export const PLATFORM = 'suitecrm';

/** The commands the installer places in every sites folder. */
export const COMMANDS = ['cmd-suitecrm-project.sh', 'cmd-tools-suitecrm-cli.sh'];

/** The agents the installer places in the AI Agents folder. */
export const AGENTS = ['suitecrm-site-builder', 'suitecrm-tester', 'suitecrm-case-worker'];

/** The skill the installer places in the AI Skills folder (a folder each, with its SKILL.md). */
export const SKILLS = ['suitecrm-scenarios'];

/** The slash command the installer places in the AI Commands folder. */
export const AI_COMMANDS = ['suitecrm-test'];

/** The prompts the installer places in the AI Prompts folder: each a whole launch command for a new session. */
export const PROMPTS = ['suitecrm-build-and-test', 'suitecrm-case-to-branch'];

/** What the assistant is told about SuiteCRM sites in this workspace (the cases are told by the tracker). */
export function assistantContext(): string {
  return [
    'SuiteCRM (a plugin, @webship.co/workspace-suitecrm), the open-source CRM: a site is built with',
    '`bash cmd-suitecrm-project.sh <name> --install --add-users --sample-content` from a sites folder (dev, test, sandboxes, demos):',
    'SuiteCRM 8.10.2, the release the plugin pins (its release archive from github.com/salesagility/SuiteCRM-Core, checked against its sha256 before it is unpacked), on the Workspace\'s php stack (Apache, PHP 8.3, MariaDB 11.4), its public/ the document root,',
    'on DDEV at https://<name>.ddev.site, or with `--runtime docker`, `podman` or `kubernetes` at the address the runtime gives it.',
    'It is installed with SuiteCRM\'s own install command, run with its answers from a file only the owner reads, removed after (no password on a command line), with a production PHP setting (errors logged, never printed). The builder asks for 768 MB of free memory before it starts.',
    '`--install` makes the workspace account the CRM\'s administrator and the OAuth2 keys of its API; without it the site is left at SuiteCRM\'s own web installer.',
    '`--add-users` adds the security groups Support and Sales, the roles Case agent and Case viewer, and the default users, logging in with their user names: owner (administrator, both groups), developer (a case agent of Support), sales (a case agent of Sales only) and viewer (reads Support\'s cases, changes none, may still post an update on them);',
    '`--sample-content` adds an account (Webship Customer) and cases in both groups, with an assignee, updates and SuiteCRM\'s statuses (New, Assigned, Pending Input, Closed).',
    '`bash cmd-tools-suitecrm-cli.sh <name>` says what the site is, its counts and its cases;',
    '`--sample-content` adds the sample cases later, `--tidy` removes for good the cases a stopped test run left ("Webship test …"), `--add-users` gives the default users back their values and `--cancel-users` keeps them from logging in, `--upgrade` brings the site to the pinned release,',
    '`--connect <user name>` points the dashboard\'s SuiteCRM at the site for that person: SuiteCRM makes the person\'s OAuth2 client (client credentials, acting with the person\'s full rights), its id and secret in the plugin\'s settings, never shown; `--disconnect <user name>` deletes it.',
    'The dashboard\'s SuiteCRM tracker works through SuiteCRM\'s REST API (V8); a site outside the workspace works too, with its address and a client the person made there. Its scope is an account; the person\'s security groups still decide what it sees. The API gives no case updates and no security groups: a case\'s thread is read on the site. A comment is an update on the case, by the person.',
    'A user sees the cases of the security groups it is in; SuiteCRM answers a case of another group with "You are not authorized to view this page.".',
    '`bash cmd-tools-testing.sh <name>` sets up webship-js with the SuiteCRM step pack; `--run` runs the suite.',
    `For SuiteCRM sites hand over to the agent \`${AGENTS[0]}\`, for testing one to \`${AGENTS[1]}\`, for working a case to \`${AGENTS[2]}\`.`,
    `The plugin also places the skill ${SKILLS.map((a) => `\`${a}\``).join(', ')} (the step pack's phrases, by area) in ai-skills/,`,
    `the command ${AI_COMMANDS.map((a) => `\`/${a} <site>\``).join(', ')} in ai-commands/ and the prompts ${PROMPTS.map((a) => `\`${a}\``).join(' and ')} in ai-prompts/.`,
    'Never run SuiteCRM\'s tools on the host for a project; removing the project removes its database and its files too.',
  ].join(' ');
}

export function register(api: PluginApi): void {
  registerTracker(api, suitecrmTracker(api));
  if (typeof api.addAssistantContext === 'function') api.addAssistantContext(assistantContext);
}
