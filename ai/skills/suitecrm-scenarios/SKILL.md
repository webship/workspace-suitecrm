---
name: suitecrm-scenarios
description: Write webship-js scenarios for a SuiteCRM site (the open-source CRM) of the Webship Workspace from phrases that exist — the SuiteCRM step pack's steps by area (logging in and out and a refused login, test content, a new case, one case with its updates, status and assignee, the case list and its search, and what a user outside a security group or role may not see or do), the sample cases they read, and the traps found on real sites. Use when writing or fixing a SuiteCRM scenario.
---

# suitecrm-scenarios

Scenarios for a site built with the SuiteCRM plugin (`bash cmd-suitecrm-project.sh <site> --install --add-users
--sample-content`) in a container-based workspace (DDEV by default), tested with webship-js and
`@webship-js/suitecrm-steps` once `bash cmd-tools-testing.sh <site>` set the project up. Every phrase below exists in
the pack or in webship-js; a scenario names no platform.

## Accounts

- `Given I am a logged in user with the "developer" user`: `owner` (an administrator, both security groups), `developer`
  (a case agent of Support), `sales` (a case agent of Sales only), `viewer` (reads Support's cases, changes none, may
  still post an update). `Given I am not logged in` is a visitor.
- The site logs in with the user name (`developer`), and its session names the user's full name ("Developer Test").
- The accounts, security groups and roles are made by the build (`cmd-tools-suitecrm-cli.sh <site> --add-users`); a
  suite never creates or removes one, and never writes a password: it logs in by the handle.

## Phrases by area

| Area | Steps |
| --- | --- |
| Session | `I am a logged in user with the "developer" user`, `I log in with the "developer" user`, `I log in as "…" with the password "…"`, `the login should be refused with "Login credentials incorrect, please try again."`, `I am not logged in`, `I log out`, `I should be logged in as "Developer Test"` (or the handle), `I should not be logged in` |
| Test content | `there is a case "Webship test …"` (for the suite's account, nobody assigned; it goes after the scenario), `there is no case "Webship test …"` |
| New case | `I create a case "Webship test …"` (`with the description "…"`; it goes after the scenario) |
| One case | `I open the case "…"`, `I post the update "…" on the case`, `I set the status of the case to "Pending Input"` (New, Assigned, Pending Input, Closed, Rejected, Duplicate), `I assign the case to "Owner Test"` (or `"nobody"`), `the status of the case should be "…"`, `the case should be assigned to "…"` (`should not be assigned`), `the case should show the update "…" by "…"` |
| Lists | `I open the case list`, `I search the cases for "…"` (the start of a subject), `the case list should show "…"` (`should not show`), `the case list should be empty` |
| May not | `I should be refused the case "…"`, `I should not be able to change the case` |

## The sample content

`--sample-content` adds the account Webship Customer (in both security groups) and, in Support: "The login page does
not keep the user name" (Assigned to the developer, with the developer's update "Reproduced on the test site." and the
owner's internal update "The session cookie is set too late."), "Exported reports have no date" (New, nobody assigned),
"Attachments larger than 2 MB fail" (Closed), "The upload error page has no way back" (Pending Input, the owner's); in
Sales "The release checklist of the site" (Assigned to the sales user). A suite reads them and never changes them.

## Traps found on real sites

- A new record takes the security groups of its maker, its assignee and its account (SuiteCRM's inheritance). The
  account Webship Customer is in both groups, so a test case is seen by both: a scenario about a group reads the
  sample cases, each in one group only.
- The list's Filter remembers its last search; its Clear resets the form a moment later, so the search step types
  over the Subject box instead, and waits for the list's own request with the words.
- SuiteCRM keeps a login refused after 5 failed logins of a user name from one address in 30 minutes
  (LOGIN_THROTTLING_* in its .env): keep failed logins in a suite to the one scenario that needs them.
- A case of a security group the user is not in shows "You are not authorized to view this page."; the refusal step
  lets through exactly the lines the site logs for that case's address, and the scenario keeps the fail mode.
- The read-only role may still post an update on a case.
- Playwright's Chromium logs an unload notice of the legacy YUI bundle on pages while signed in, an error of the
  Angular bundle on logging out, and sometimes a resize error on a route change (webship-js#700): the pack allows
  exactly those lines, counted in its report, and nothing else.

## Whole features

`examples/` holds three features that pass on a site built with `--install --add-users --sample-content`: the session
(`session.feature`), a case worked by a user (`case.feature`) and what each user may see and do (`permissions.feature`).

## The book

For any automated functional testing in this work (a Gherkin feature, a step definition, choosing a
step, a test run and its failures), read the book *Automated Functional Testing Recipes* first.

- **Where.** Use the first that exists: `.claude/automated-functional-testing-recipes/` in the project,
  `~/.claude/automated-functional-testing-recipes/` (installed by webship/webship-js-ai-agent,
  webship/webship-js-skills or webship/ai-agents), or
  https://github.com/webship/webship-js-ai-agent/tree/2.0.x/automated-functional-testing-recipes
- **How.** Its `README.md` first, then the chapter that matches the task (one file per chapter,
  named by its subject), not the single complete file.
- **Which wins.** The installed webship-js package and the step pack are the source of truth for
  step phrasing. When they differ from the book, follow them and say so.
- **For a site.** Start with `ch10-authentication-authorization.md` (logins, refusals and what each role may do),
  `ch07-waiting-dynamic-content.md` (waiting on the app's own signals) and `ch26-testing-cms-applications.md`
  (content made and removed, roles, a workflow across roles).
