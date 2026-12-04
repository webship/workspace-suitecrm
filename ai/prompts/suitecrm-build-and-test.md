Build a SuiteCRM site (the open-source CRM) with its security groups, roles, default users and sample cases in a sites folder and prove it with its first webship-js feature.

The text between the triple quotes is plain: it can be given to another AI command-line assistant as it is.

```
claude --permission-mode bypassPermissions """
Build the SuiteCRM site named <name> with its default users and the sample cases in this sites folder and test it with webship-js
# ~/workspace/<dev|test|sandboxes|demos> · https://<name>.ddev.site · container-based (DDEV by default)
# the builder deletes a project of the same name first: stop if <name> is a site somebody still needs
# check free -m and df -h / first (the builder fetches SuiteCRM's release archive and asks for 768 MB of free memory), build one site at a time
# nothing on the host: no tool of the site outside the containers; no hosted service, no account anywhere
# a feature to write or a run to read: the book Automated Functional Testing Recipes first (its README.md, then the matching chapter), from .claude/automated-functional-testing-recipes/ in the project, ~/.claude/automated-functional-testing-recipes/ or https://github.com/webship/webship-js-ai-agent/tree/2.0.x/automated-functional-testing-recipes
# a pull request of this work: its Checkpoints list last; "Reviewed by a human" and "Code review by maintainers" are never ticked by an agent

1. bash cmd-suitecrm-project.sh <name> --install --add-users --sample-content
   (SuiteCRM 8.10.2 from its release archive, checked against its pinned sha256, installed by SuiteCRM's own install command on the php stack and the project's own MariaDB, the workspace account the CRM's administrator, the OAuth2 keys of its API, the security groups, roles and default users, the sample cases)
2. bash cmd-tools-suitecrm-cli.sh <name>
   tell me what the site is, its release, its address, its counts and the cases it lists
3. bash cmd-tools-testing.sh <name>
   webship-js, the step pack, the users registry, the managing user's OAuth2 client and tests/features/site.feature
4. bash cmd-tools-testing.sh <name> --dry-run --path tests/features/site.feature
5. bash cmd-tools-testing.sh <name> --run --path tests/features/site.feature

If a command fails, show the line that failed and stop. Do not retry with other flags.
When the feature is green: the address, the release, how many scenarios and steps passed.
Then ask me whether to keep the site or remove it with: bash cmd-tools-remove.sh <name>
"""
```
