#!/usr/bin/env bash

# workspace-name: SuiteCRM (CRM)

# Installed by the SuiteCRM plugin (plugins.sh --install suitecrm); __WORKSPACE__ is the workspace it was installed into.
#
# Build a SuiteCRM site in containers on the Workspace's php stack (Apache, PHP and MariaDB), from SuiteCRM's release
# archive at the release this plugin pins (its sha256 checked): on DDEV at https://<name>.ddev.site. With --install
# SuiteCRM's own install command runs, the workspace account the CRM's administrator, and the OAuth2 keys of its API are
# made; with --add-users the security groups, the roles and the default users; with --sample-content their cases.

# Bootstrap.
# Find the workspace tooling from this script, so a fresh clone needs no setup.
WORKSPACE_SCRIPTS="${WORKSPACE_SCRIPTS:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../core/scripts" && pwd)}";
source ${WORKSPACE_SCRIPTS}/bootstrap.sh || exit 1 ;

# Load workspace settings.
eval $(parse_yaml ${WORKSPACE_CONFIG}/workspace.__WORKSPACE__.settings.yml);

# Distribution.
distribution_name="suitecrm";
distribution_title="SuiteCRM";

ARGPARSE_DESCRIPTION="Build a ${distribution_title} site in __WORKSPACE__"
# The args file comes with the plugin: core/scripts/plugins/suitecrm/ is where plugins.sh --install puts it.
source ${WORKSPACE_SCRIPTS}/plugins/suitecrm/args/arg-suitecrm.sh || exit 1 ;

shift $#;

suitecrm_build ;
