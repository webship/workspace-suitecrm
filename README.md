# @webship.co/workspace-suitecrm

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship.co/workspace-suitecrm) · [GitHub](https://github.com/webship/workspace-suitecrm) · [Issues](https://github.com/webship/workspace-suitecrm/issues) · [Releases](https://github.com/webship/workspace-suitecrm/releases) · [Docs](https://webship.co/docs/webship-workspace/1.0.x/plugins/suitecrm) · [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x)
<!-- links:end -->

SuiteCRM, the open-source CRM, for the [Webship Workspace](https://github.com/webship/workspace), a container-based
workspace (DDEV by default). The plugin brings:

- **a builder**, `cmd-suitecrm-project.sh`: a real SuiteCRM site, 8.10.2 from its release archive checked against the
  sha256 the plugin pins, installed with SuiteCRM's own install command, on the Workspace's php stack (Apache, PHP 8.3)
  and the project's own MariaDB, with the workspace account as the CRM's administrator, two security groups, two
  roles, the default users and sample cases;
- **a tool**, `cmd-tools-suitecrm-cli.sh`: what a site is, its counts and its cases, the default users, the sample
  cases, a clean-up after a stopped test run, the pinned release again, and the dashboard's connection (and its end);
- **the step pack** [`@webship-js/suitecrm-steps`](https://github.com/webship/suitecrm-steps) wired into the
  workspace's testing setup, with a first feature for a site;
- **the cases as work items** of the tracker family
  ([`@webship.co/workspace-tracker`](https://github.com/webship/workspace-tracker)), through SuiteCRM's own REST API
  (V8) with an OAuth2 client of a person: the SUITECRM menu on a project row lists them, reads one, analyzes it, and
  lets the workspace's AI CLI work it on a branch, with a person in charge;
- **AI items** in their folders: three agents, a skill, a command and two prompts.

SuiteCRM's free core only: the plugin uses no extension, paid or free.

## Install

From the workspace's root, the same four steps as Settings → Plugins:

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-suitecrm
bash core/scripts/plugins.sh --activate suitecrm --with-needs
bash core/scripts/plugins.sh --install suitecrm --with-needs
bash core/scripts/plugins.sh --configure suitecrm
```

Or the same steps with the core's command line, from the workspace: `webship-workspace plugin require suitecrm --with-needs`, then `plugin activate`, `plugin install` (and `plugin configure`) with the same name.

## What it needs

- A sites folder: one of the `dev`, `test`, `sandboxes` or `demos` plugins. The commands are placed there.
- The AI folders `ai-agents`, `ai-skills`, `ai-commands` and `ai-prompts`, where its AI items land.
- A container runtime: DDEV (the default), Docker Compose, Podman or Kubernetes (`--runtime`). Lando and Docksal are
  not proven for it yet: asked for one, the builder says so and changes nothing.
- A download of SuiteCRM's release archive from github.com with each build (about 122 MB, about 470 MB unpacked; the
  archive is removed once unpacked), and memory: the builder asks for 768 MB free before it starts (`free -m`).

## Build a site

```bash
cd ~/workspace/dev                             # or test, sandboxes, demos
bash cmd-suitecrm-project.sh crm --install --add-users --sample-content
```

- **The code.** SuiteCRM's release archive, `SuiteCRM-8.10.2.zip` from github.com/salesagility/SuiteCRM-Core, is the
  built release: `vendor/`, the built front end and the legacy core are in it, so there is no Composer or npm step and
  no image of our own. The builder downloads it with retries (a download that stalls is given up and tried again) and
  checks it against the sha256 the plugin pins (`ac4693d10ea2d6cd20b3256098781d134599d88878fb24e8dc127038d624f5a8`)
  before anything is unpacked; another archive is removed, and another release is refused. The release was made from
  the tag commit `6c7ce002a8f9b594eb80021d273af0aee72af54a` (`6c7ce002a8f9`).
- **The project.** On DDEV it is a php project (Apache and PHP 8.3) on the project's own MariaDB 11.4, with SuiteCRM in
  `suitecrm/` and its `public/` the document root (the legacy core in `public/legacy/`), at `https://crm.ddev.site`.
- **PHP in production.** The project gets SuiteCRM's production setting, `.ddev/php/suitecrm.ini` on DDEV and
  `.webship/php/suitecrm.ini` on another runtime: `display_errors = Off`, `display_startup_errors = Off`,
  `log_errors = On`, `error_reporting = E_ALL & ~E_DEPRECATED & ~E_STRICT`. Errors go to the log, never into a page or an
  API answer (without it, PHP's deprecation notices land in the REST API's JSON).
- **`--install`** runs SuiteCRM's own install command (`bin/console suitecrm:app:install`) in the web container, the
  workspace account its administrator. That command refuses a password typed on an input that is not a terminal, and
  would otherwise take it on its command line; so the plugin's `suitecrm-install.php` boots SuiteCRM's own console
  application, as `bin/console` does, and runs that same command, non-interactive, with its options built in memory
  from a file only you can read, removed once the command has run. Then the OAuth2 keys of the site's API are made
  (below).
- **Without `--install`** the site is left at SuiteCRM's own web installer, for a person to fill in.
- **`--add-users`** makes the security groups, the roles and the default users (below), and **`--sample-content`** the
  sample cases.

A project of the same name is deleted first, with its database and its files. The site's own values are in
`workspace-suitecrm/env` of the project, and SuiteCRM keeps its configuration in `suitecrm/public/legacy/config.php`
and `suitecrm/.env.local`; none of them is ever printed.

`ddev config`, `ddev start` and `ddev restart` run one at a time on the machine: the builder and its tool hold the
lock the dashboard and the core's ddev wrapper hold (`.ddev-router.lock` in the workspace folder; `WORKSPACE_DDEV_LOCK`
names another file), so two builds never recreate DDEV's router at once. The builder waits for the site by asking it
again, not by sleeping. Two optional keys in `core/config/plugin.suitecrm.settings.yml` set how long: `wait` (the
seconds it waits for the site to answer, 300 by default) and `lock_wait` (the seconds it waits for the lock, 1800).

The security groups, roles, users and cases are made by the plugin's site script (`workspace-suitecrm/suitecrm-site.php`),
which boots SuiteCRM's own legacy application in the web container and uses its beans, its ACL roles and its security
groups: the passwords come on the script's input, never on a command line. It sets a password only when it differs.

**Proof that no password reaches a process's arguments.** While the install command ran on the plugin's test site, a
watch read the command line of every process of the machine (`/proc/*/cmdline`) every half second: 15 readings over the
install, none holding the password, and SuiteCRM's logs did not hold it either.

### The OAuth2 keys, and backups

SuiteCRM's REST API signs its tokens with an RSA key pair in `suitecrm/public/legacy/Api/V8/OAuth2/` (`private.key`,
`public.key`). SuiteCRM's installer makes none, so the builder makes them per site in the web container, once, readable
by their owner (the web user) only (0600). They are never committed: the plugin carries no key, and an upgrade keeps the
site's own.

The row's Backup archives the project folder, owner-only. With Webship Workspace 1.0.69 or newer it leaves the two keys
out (`suitecrm_backup_excludes`, the core's hook for paths a backup leaves out,
[webship/workspace#1041](https://github.com/webship/workspace/issues/1041)), and a Restore of such a backup says the keys
are not in it: make new ones as below. An older core archives the keys too. Either way the archive holds SuiteCRM's
configuration, with the database password and its OAuth2 encryption key: **a backup of a SuiteCRM site is not for
sharing.** To give a site new keys (after a Restore, or after a backup was handed on), make them again in its web
container, from the project's folder:

```bash
ddev exec 'cd suitecrm/public/legacy/Api/V8/OAuth2 && umask 077 && openssl genrsa -out private.key 2048 && openssl rsa -in private.key -pubout -out public.key && chmod 600 private.key public.key'
```

The tokens given before stop working, and the clients get new ones by themselves.

### On Docker Compose, Podman and Kubernetes

```bash
bash cmd-suitecrm-project.sh crm --install --add-users --sample-content --runtime docker   # or podman, kubernetes
```

The builder works through the Workspace's runtime layer there, and the site is the same: SuiteCRM 8.10.2 on the php
stack (Apache and PHP 8.3) and the project's own MariaDB 11.4, the same production PHP setting, users and cases, at the
address the runtime gives it (`http://127.0.0.1:<port>`, or the node's address and a NodePort on Kubernetes). The
stack's Mailpit catches its mail.

### The default accounts

| Account (its user name) | Name | Role | Security groups |
| --- | --- | --- | --- |
| `owner` | Owner Test | administrator | Support and Sales |
| `developer` | Developer Test | Case agent | Support |
| `sales` | Sales Test | Case agent | Sales |
| `viewer` | Viewer Test | Case viewer | Support |

Each logs in with its user name and the password of the workspace's other default lists.

- **Case agent** reads, lists and edits its group's cases, and reads its group's accounts.
- **Case viewer** reads its group's cases and changes none: no Edit. SuiteCRM still lets it post an update on a case:
  a user who reads a case may still post an update on it.
- A new record takes the security groups of its maker, its assignee and its account (SuiteCRM's inheritance, on as
  shipped).

**Failed logins.** SuiteCRM refuses a login after 5 failed logins of a user name from one address in 30 minutes, as
shipped (`LOGIN_THROTTLING_MAX_ATTEMPTS`, `LOGIN_THROTTLING_IP_LOGIN_MAX_ATTEMPTS`, `LOGIN_THROTTLING_INTERVAL` in
`suitecrm/.env`). It keeps the count in its `cache.rate_limiter` pool, in memory and in files, so the count outlives a
restart of the project and ends when the 30 minutes pass. The plugin leaves it as shipped: the step pack's suite has one
failed login, so more than 5 runs of it in 30 minutes against one site trip it.

### The sample content

The account Webship Customer (in both security groups), and five cases:

- in Support:
  - "The login page does not keep the user name": Assigned to the developer, with the developer's update and the
    owner's internal update;
  - "Exported reports have no date": New, nobody assigned;
  - "Attachments larger than 2 MB fail": Closed, the developer's, with an update;
  - "The upload error page has no way back": Pending Input, the owner's;
- in Sales: "The release checklist of the site", Assigned to the sales user.

## The tool

```bash
bash cmd-tools-suitecrm-cli.sh crm                          # what the site is: release, address, counts, cases
bash cmd-tools-suitecrm-cli.sh crm --add-users              # the groups, roles and default users back to their values
bash cmd-tools-suitecrm-cli.sh crm --cancel-users           # keep them from logging in (inactive)
bash cmd-tools-suitecrm-cli.sh crm --sample-content         # the sample cases, when they are not there
bash cmd-tools-suitecrm-cli.sh crm --tidy                   # remove what a stopped test run left
bash cmd-tools-suitecrm-cli.sh crm --upgrade                # the pinned release again, SuiteCRM's cache cleared after
bash cmd-tools-suitecrm-cli.sh crm --connect developer      # the dashboard works this site's cases for developer
bash cmd-tools-suitecrm-cli.sh crm --disconnect developer   # and no longer: the client deleted
```

`--tidy` removes for good the cases named "Webship test …", with their updates, and the updates the default users
wrote whose case is empty: SuiteCRM keeps the updates of a case deleted through the API, unlinked, and a suite deletes
its cases that way after each scenario. It also resets the default users' saved Cases list filter: SuiteCRM keeps a
list's last filter for the user on the site, and a search left there shows the next person a filtered list. Of the
users' preferences, the tidy touches only the saved Cases list filter: every other preference stays. Before it changes
one, it keeps a copy of the stored rows in the project's `.webship-suitecrm/preferences-before-tidy.json` (only you can
read it; the last tidy's only), and puts them back from it if a change fails. It says how many of each it removed or reset,
never touches anyone else's update or preferences, and works only on a site this workspace built: asked for another
one, or an address, it refuses and removes nothing.

## The cases as work items

The tracker works through **SuiteCRM's own REST API (V8)**, part of its free core, with an **OAuth2 client (client
credentials)** assigned to a person. The client's secret gets a token at `/legacy/Api/access_token`; the token is kept
in memory for its lifetime. Each request goes through curl, with its headers and its body in files only you can read,
removed after: the secret and the token are never on a command line.

**The client acts with that person's full rights.** A token of a client-credentials client acts as the user the client
is assigned to: SuiteCRM's roles and security groups decide what it sees and may change, and its writes show the person
as their author. **Deleting the client is how to cut the access**: `--disconnect <user name>` deletes it on the site,
with the tokens it was given, and takes its id and secret out of the settings. Writes stay off by default
(`allow_writes: false`), as in the tracker base.

**Connecting to a site this workspace built.** `bash cmd-tools-suitecrm-cli.sh <site> --connect <user name>` has
SuiteCRM make the person's client: one client per person (a new `--connect` deletes the one before, with its tokens),
SuiteCRM keeping only the hash of its secret. The site (`<folder>/<project>`), its address, the person, and the client's
id and secret go into the plugin's settings, which only you can read; the id and the secret are never printed.

**A site outside the workspace.** The REST API works on any SuiteCRM 8 site, so the provider may connect to one outside
the workspace: only with its explicit address in `url` (and `site` left empty), and a client the person makes there
themselves (Admin, OAuth2 Clients and Tokens, a client credentials client assigned to the person), whose id and secret
the person writes into `client_id` and `client_secret`, and its user name into `username`. The plugin makes no client on
a site it did not build.

**What SuiteCRM's API cannot read.** Two things were checked on a real 8.10.2 site, and the tracker is built around them:

- **It cannot read security groups.** The SecurityGroups module answers "[Not Allowed] The API user does not have
  access to this module." to every user, an administrator too, and a case's security groups cannot be read through its
  relationships either. So a scope is an **account**, not a group: the open cases of Webship Customer, say. The account
  is a filter only: the person's own rights in SuiteCRM still decide which of its cases they see.
- **It cannot read a case's updates.** The API serves only the modules of a user's module list
  (`Api/V8/Helper/ModuleAccessChecker.php`), and the case updates module (AOP_Case_Updates) is not one, so the same
  "Not Allowed" answers for everyone; the case's own threaded field comes back empty. The tracker shows a case's
  description, status, assignee and account, and says "read the case's thread on the site" with the case's link.
- **It shows a user who is no administrator their own user only.** The Users module lists nobody else to such a person,
  so "assigned to someone" and an assignee by name are found among the assignees of the account's cases, which carry
  both the name and the id; a case's author the person cannot look up counts as a member (a user of the CRM made it).
- **Writing an update works**: through the case's own `update_text` field, as SuiteCRM's case form posts one. The update
  shows the person as its author (not internal, so a contact of the case may read it on the portal).

Once connected, the project rows of sites and code folders carry the **SUITECRM** menu once they have an account to work
against (`default_scope` as the account's name, `Webship Customer`, or one remembered from the list):

- **The list**: the open cases of the account (state Open), mine (assigned to the person), assigned to someone, and a
  search (in the subject, or a number). A case's state is its status (New and Assigned are open, Pending Input is work
  going on, Closed, Rejected and Duplicate are done).
- **One case** (`#12` or `12`: a number the whole site shares): its description, its author with their standing, its
  status, assignee and account, and the link to its updates on the site.
- **Analyze**: the AI CLI reads it and proposes a plan, with reading tools only.
- **Do the work**: the AI CLI works it on a new branch of the project (or a worktree), made from the default branch of
  the project's remote, in a screen session you watch. The case is saved as data, never as instructions.
- **Result**: the branch, its commits and the notes, the reviewer role, and the comment to post.
- With writes on (`allow_writes: true`), each your click after a preview:
  - a comment, which is an **update** on the case;
  - a status (New, Assigned, Pending Input, Closed, Rejected, Duplicate), with its state;
  - an assignee (`me`, the person, or a user, by user name or full name);
  - a new case for the account.

**Who is inside.** An administrator of the site is an owner, another user a member, and a case without a user of the
CRM behind it (made by a contact through the portal or an email) is outside. Such a case is analyze only unless you
confirm it by its author's name (`outsider_items: refuse` refuses it).

**Credentials.** Before anything is posted, the text is checked for credentials: the ones the tracker family knows, and
the client's secret.

SuiteCRM opens no pull request: push the branch and open its pull request from the project's forge menu (GITHUB,
GITLAB) when its remote is on a forge.

### Settings

`core/config/plugin.suitecrm.settings.yml` (Settings → Plugins → SuiteCRM):

| Key | What it is |
| --- | --- |
| `site` | The site of this workspace, as `<folder>/<project>` (`dev/crm`), when it is one; empty for a site outside the workspace |
| `url` | The site's address, for its REST API and the links to its cases, without a trailing slash |
| `username` | The person the client acts for (a user name of the site): "me" and "mine" in the tracker |
| `client_id` | The OAuth2 client's id. Never printed |
| `client_secret` | The OAuth2 client's secret: it gets the client its tokens; SuiteCRM keeps only its hash. Never printed |
| `allow_writes` | Updates, statuses, assignees and new cases to SuiteCRM, as the person; `false` by default |
| `max_agents` | Author sessions at once |
| `default_scope` | The account a workspace project works against when it remembers none: its name, `Webship Customer` |
| `scopes` | The accounts (their names) the list may be switched to; empty is any account the person may see |
| `work_in` | `branch` (a new branch in the project) or `worktree` (outside the workspace folders) |
| `sandbox` | `required` (the AI CLI's sandbox, and no session without it) or `off` (a person's choice) |
| `network_domains` | The domains the sandbox allows (the project's package registries) |
| `allow_web` | Web fetch and web search in the author session |
| `comments_from` | Kept for the tracker family: SuiteCRM's API gives no case updates, so a saved case has none |
| `outsider_items` | A case from outside: `analyze` (work it only after a confirmation by name) or `refuse` |

## Testing a site

```bash
bash cmd-tools-testing.sh crm                       # webship-js, the step pack, the users registry, a first feature
bash cmd-tools-testing.sh crm --run
```

The testing setup adds the following to the project:
- `@webship-js/suitecrm-steps`, with its step definitions in `cucumber.js`;
- the managing user (`owner`), which makes and removes the test content through the site's REST API, with its own
  OAuth2 client (the setup makes it; its id and secret in `.suitecrm-manager-client.json`, which only you can read and
  git ignores);
- the account of the steps (`Webship Customer`);
- the users registry: `owner`, `developer`, `sales` and `viewer`, each logging in with its user name;
- `tests/features/site.feature`.

The suite leaves the site as it found it. The pack's README names the browser console lines it allows on SuiteCRM's
pages, and why.

## AI items

| Kind | Item | What it is for |
| --- | --- | --- |
| Agent | `suitecrm-site-builder` | Build, look after and remove SuiteCRM sites |
| Agent | `suitecrm-tester` | Test a site with the step pack: look at the screens first, write scenarios, run, read |
| Agent | `suitecrm-case-worker` | Work a case on a branch, the writes left to a person |
| Skill | `suitecrm-scenarios` | The pack's phrases by area, the traps found on real sites, whole features |
| Command | `/suitecrm-test <site>` | Set the testing stack up, run the suite, report |
| Prompt | `suitecrm-build-and-test` | Build a site and prove it with its first feature |
| Prompt | `suitecrm-case-to-branch` | Work a case on a branch |

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## Users and roles

The accounts the plugin makes on a site, the ones a scenario signs in as, each with a real role of SuiteCRM (the build makes them with its own tools).

| User | Role in SuiteCRM | What they can do |
| --- | --- | --- |
| `owner` | Admin user | Everything |
| `developer` | Regular user, custom role Case agent (Security Group Support) | Works Support cases |
| `sales` | Regular user, custom role Case agent (Security Group Sales) | Works Sales records |
| `viewer` | Regular user, custom read-only role | Reads cases |

Roles as SuiteCRM documents them: https://docs.suitecrm.com/admin/administration-panel/users/

## License

ISC (see `LICENSE`). SuiteCRM itself is AGPL-3.0: the plugin fetches SuiteCRM's own release and carries none of its
code.

## Languages

The strings this plugin draws are in `i18n/en.json`, written from the sources by the core's extractor, and translated in `i18n/ar.json`, which the manifest's `translations` ships. On a dashboard drawn in Arabic the plugin's menus, pages and settings labels are in Arabic; an older dashboard shows the English text.

After changing a text a person reads, run `WORKSPACE_APP=<core>/core/workspace-app npm run i18n` and add its translation to each catalog: `npm test` fails on a string that is not in the catalogs.

The words for its items can be the owner's: `labels` (`item`, `items`) in its settings, each one string or one per language (`item: { en: request, ar: … }`); empty keeps the provider's words.
