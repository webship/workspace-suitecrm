#!/usr/bin/env bash

argparse "$@" <<ARGEOF || exit 1
parser.add_argument('PROJECT_NAME',
                    help='The name of the SuiteCRM project in this folder.')
parser.add_argument('-a', '--add-users',
                    action='store_true',
                    default=False,
                    help='Make the security groups, the roles and the default users (owner, developer, sales, viewer), or give them back their names, passwords, groups and roles.')
parser.add_argument('-c', '--cancel-users',
                    action='store_true',
                    default=False,
                    help='Keep the default users from logging in (inactive): their work stays.')
parser.add_argument('-s', '--sample-content',
                    action='store_true',
                    default=False,
                    help='Add the sample cases the step pack and the tracker are tested on; a case of the same subject already there is left alone.')
parser.add_argument('-t', '--tidy',
                    action='store_true',
                    default=False,
                    help='Remove for good what a test run that was stopped half way left: its cases, named "Webship test …", with their updates, and the updates of the default users whose case is empty (SuiteCRM keeps a deleted case\'s updates, unlinked), and the default users\' saved Cases list filter reset. Only on a site this workspace built.')
parser.add_argument('-u', '--upgrade',
                    action='store_true',
                    default=False,
                    help='Bring the site to the release this plugin pins: SuiteCRM\'s release archive unpacked again (the site\'s own files stay), then its own cache clearing.')
parser.add_argument('--connect',
                    dest='CONNECT',
                    default="_none_",
                    help='Point the dashboard\'s SuiteCRM at this site for this person (a user name): SuiteCRM makes the person\'s OAuth2 client (client credentials, the person\'s full rights), whose id and secret go into core/config/plugin.suitecrm.settings.yml (never shown).')
parser.add_argument('--disconnect',
                    dest='DISCONNECT',
                    default="_none_",
                    help='Cut the dashboard\'s access for this person (a user name): its OAuth2 client deleted on the site, with its tokens, and taken out of the settings.')
ARGEOF
