#!/usr/bin/env bash

argparse "$@" <<ARGEOF || exit 1
parser.add_argument('PROJECT_NAME',
                    help='The name of the project: its folder, its project in containers and its host name.')
parser.add_argument('--runtime',
                    dest='RUNTIME',
                    default="_none_",
                    choices=['ddev', 'docker', 'podman', 'kubernetes'],
                    help='The container runtime to build on: ddev (the default), docker (Docker Compose), podman or kubernetes. SuiteCRM is not proven on Lando or Docksal yet.')
parser.add_argument('-i', '--install',
                    action='store_true',
                    default=False,
                    help='Install SuiteCRM with its own installer (its install command, the answers from a file only you can read, removed after) and the OAuth2 keys of its API, the workspace account the CRM\'s administrator. Without it the site is left at SuiteCRM\'s own web installer.')
parser.add_argument('-a', '--add-users',
                    action='store_true',
                    default=False,
                    help='With --install, add the security groups Support and Sales, the roles Case agent and Case viewer, and the default users the test scenarios log in as: owner (administrator), developer (Support), sales (Sales) and viewer (reads Support\'s cases).')
parser.add_argument('-s', '--sample-content',
                    action='store_true',
                    default=False,
                    help='With --install and --add-users, add the sample cases the step pack and the tracker are tested on: an account and cases in both security groups, with an assignee, updates and SuiteCRM\'s statuses.')
parser.add_argument('-v', '--release',
                    dest='SUITECRM_VERSION',
                    default="",
                    help='The release of SuiteCRM: only 8.10.2, the release this plugin pins (its archive\'s sha256 checked), is built. Example: --release 8.10.2')
parser.add_argument('-l', '--launch',
                    action='store_true',
                    default=False,
                    help='Open the site in a browser when it is ready.')
ARGEOF
