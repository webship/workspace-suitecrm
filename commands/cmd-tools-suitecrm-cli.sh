#!/usr/bin/env bash

# Installed by the SuiteCRM plugin (plugins.sh --install suitecrm); __WORKSPACE__ is the workspace it was installed into.
#
# A SuiteCRM site of this folder: what it is, its counts and its cases; --add-users and --cancel-users the default
# users; --sample-content the sample cases; --tidy what a stopped test run left; --upgrade the pinned release;
# --connect the dashboard's SuiteCRM to this site (an OAuth2 client for a person of it), --disconnect deletes it.

# Bootstrap.
# Find the workspace tooling from this script, so a fresh clone needs no setup.
WORKSPACE_SCRIPTS="${WORKSPACE_SCRIPTS:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../core/scripts" && pwd)}";
source ${WORKSPACE_SCRIPTS}/bootstrap.sh || exit 1 ;

# Load workspace settings.
eval $(parse_yaml ${WORKSPACE_CONFIG}/workspace.__WORKSPACE__.settings.yml);

ARGPARSE_DESCRIPTION="A SuiteCRM site of __WORKSPACE__: what it is, its users, its sample cases"
# The args file comes with the plugin: core/scripts/plugins/suitecrm/ is where plugins.sh --install puts it.
source ${WORKSPACE_SCRIPTS}/plugins/suitecrm/args/arg-suitecrm-cli.sh || exit 1 ;

shift $#;

suitecrm_cli_tool ;
