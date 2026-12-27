#!/usr/bin/env bash

# SuiteCRM for the Webship Workspace: build a site of SuiteCRM 8 (the open-source CRM) on the Workspace's php stack from
# SuiteCRM's release archive at the release this plugin pins, install it with SuiteCRM's own installer, make its
# security groups, roles, default users and sample cases, and wire its step pack into the testing setup.
#
# Placed by `plugins.sh --install suitecrm` in core/scripts/plugins/suitecrm/functions/, where bootstrap sources it after
# the core's own functions. Everything runs in containers, never on the host:
#   - DDEV (the default): a php project (Apache, PHP 8.3, MariaDB 11.4) with SuiteCRM in suitecrm/ and its public/ the
#     document root, at https://<name>.ddev.site; DDEV's mail catcher takes the site's mail.
#   - Docker Compose, Podman and Kubernetes (--runtime docker|podman|kubernetes), through the core's runtime layer: the
#     same php stack, at the address the runtime gives it; the stack's Mailpit takes the site's mail.
# Lando and Docksal are not proven yet: asked for one, the builder says so and changes nothing.
# SuiteCRM's code comes from its release archive on github.com/salesagility/SuiteCRM-Core (SuiteCRM-<release>.zip, the
# built release: vendor/, the built front end and the legacy core in it, so there is no Composer or npm step), checked
# against the sha256 this plugin pins before anything is unpacked. The release was made from the tag commit this plugin
# names. The archive is removed once unpacked.
# SuiteCRM's install command (bin/console suitecrm:app:install) asks for a value it is not given, and refuses a
# password typed on an input that is not a terminal; so the plugin's suitecrm-install.php boots SuiteCRM's own console
# application, as its bin/console does, and runs that command with its options built in memory from a file only its
# owner can read, removed once the command has run: no password goes into a process's arguments.
# The project gets a production PHP setting (.ddev/php/suitecrm.ini, or .webship/php/suitecrm.ini elsewhere): errors
# logged, never printed into a page or an API answer, as SuiteCRM expects.
# The site's OAuth2 keys for its REST API (V8) are made per site in the web container, readable by their owner only,
# and never put in a backup of the code.
# The site's security groups, roles, users and sample cases go through SuiteCRM's own legacy application in the web
# container (suitecrm-site.php): what it reads (users, passwords) comes on its input, never on a command line.
#
# The dashboard's tracker works the cases of a SuiteCRM site through SuiteCRM's own REST API (V8, part of its free
# core), with an OAuth2 client (client credentials) assigned to a person: --connect makes one for a person of a site
# this workspace built, and its id and secret go into the plugin's settings, which only you can read; --disconnect
# deletes it.
#
# The container tool has no project type for SuiteCRM, so a site of this plugin is recognised by a file on DDEV
# (.ddev/config.suitecrm.yaml, written by the builder), and by the plugin's claim elsewhere.
# Four names are the ones the core's tools look for:
#   set_suitecrm_users          the default accounts                     (cmd-tools-add-users.sh <project> suitecrm)
#   add_suitecrm_users          make them, with their groups and roles   (the same tool, and --add-users of the builder)
#   cancel_suitecrm_users       keep them from logging in                (cmd-tools-cancel-users.sh <project> suitecrm)
#   testing_configure_suitecrm  the step pack in the testing stack       (cmd-tools-testing.sh <project>)

# The step pack a site is tested with, and the release line it is required at.
readonly SUITECRM_STEPS_PACKAGE='@webship-js/suitecrm-steps';
readonly SUITECRM_STEPS_VERSION='^2.0.0';

# The release this plugin pins: its archive, the archive's sha256, and the tag commit the release was made from.
readonly SUITECRM_RELEASE='8.10.2';
readonly SUITECRM_SHA256='ac4693d10ea2d6cd20b3256098781d134599d88878fb24e8dc127038d624f5a8';
readonly SUITECRM_COMMIT='6c7ce002a8f9b594eb80021d273af0aee72af54a';
readonly SUITECRM_ARCHIVE_URL="https://github.com/salesagility/SuiteCRM-Core/releases/download/v${SUITECRM_RELEASE}/SuiteCRM-${SUITECRM_RELEASE}.zip";

# The folder of a site with the plugin's scripts and the site's own values, and the folder of SuiteCRM (its public/
# the document root).
readonly SUITECRM_FILES='workspace-suitecrm';
readonly SUITECRM_CODE='suitecrm';

# The security group the default accounts work in, the one kept to the owner and the sales user, and the account the
# sample cases are for.
readonly SUITECRM_GROUP='Support';
readonly SUITECRM_PRIVATE_GROUP='Sales';
readonly SUITECRM_ACCOUNT='Webship Customer';

# The free memory a build asks for, in MB: Apache and PHP, beside MariaDB.
readonly SUITECRM_MEMORY_MB=768;

# The project's PHP and database: SuiteCRM 8.10 asks for PHP 8.1 or later and MySQL or MariaDB.
readonly SUITECRM_PHP='8.3';
readonly SUITECRM_DATABASE='mariadb:11.4';

# The default accounts, the ones a scenario logs in as: SuiteCRM's users, by their user name. The owner is an
# administrator (both security groups); the developer is a case agent of Support; sales is a case agent of Sales only;
# the viewer reads Support's cases without changing them (and may still post an update). Accounts are configuration,
# made once on the site; a test suite never creates or deletes one. The workspace account, SuiteCRM's administrator made
# with --install, is not in this list.
function set_suitecrm_users() {
  users=(owner developer sales viewer);
  local user ;
  for user in "${users[@]}" ; do
    printf -v "user_${user}_name" '%s' "${user}" ;
    printf -v "user_${user}_mail" '%s' "${user}@example.com" ;
    printf -v "user_${user}_password" '%s' 'dD.123123ddd' ;
    printf -v "user_${user}_fullname" '%s' "${user^} Test" ;
    printf -v "user_${user}_role" '%s' "${user}" ;
  done
}

# The runtime of the project in this folder, or of a new build (--runtime, else the workspace's setting, else DDEV).
function suitecrm_runtime() {
  if declare -f runtime_of > /dev/null ; then runtime_of "$@" ; else echo 'ddev' ; fi
}

# The address of the site in this folder (or of a new build named PROJECT_NAME, on DDEV); on another runtime the one
# the runtime gives it.
function suitecrm_url() {
  if [ "$(suitecrm_runtime)" != 'ddev' ] && declare -f rt_url > /dev/null ; then rt_url ; return ; fi
  echo "https://${1:-${PROJECT_NAME}}.ddev.site" ;
}

# Is this folder a SuiteCRM site of this plugin? On DDEV the builder leaves .ddev/config.suitecrm.yaml in it; on another
# runtime the project carries the plugin's claim.
function suitecrm_is_project() {
  local project_path="$1" ;
  [ -f "${project_path}/.ddev/config.suitecrm.yaml" ] && return 0 ;
  if declare -f rt_is_platform > /dev/null ; then rt_is_platform "${project_path}" suitecrm ; return $? ; fi
  return 1 ;
}

# The paths a backup of a SuiteCRM site leaves out (webship/workspace#1041, Webship Workspace 1.0.69 or newer): the RSA
# key pair its REST API (V8) signs its tokens with, made per site. The core asks this of the projects
# suitecrm_is_project claims, relative to the project's folder, and a Restore names them: make new ones then (README).
# An older core never asks, and its backups hold the keys as before.
function suitecrm_backup_excludes() {
  printf '%s\n' "${SUITECRM_CODE}/public/legacy/Api/V8/OAuth2/private.key" "${SUITECRM_CODE}/public/legacy/Api/V8/OAuth2/public.key" ;
}

# Go to the project a tool was asked about, or say why not.
function suitecrm_enter_project() {
  local project_path="${WORKSPACE_ROOT}/${doc_name}/${PROJECT_NAME}";
  if [ ! -d "${project_path}" ] ; then
    echo "No project ${PROJECT_NAME} in ${WORKSPACE_ROOT}/${doc_name}." ;
    return 1 ;
  fi
  if ! suitecrm_is_project "${project_path}" ; then
    echo "${doc_name}/${PROJECT_NAME} is not a SuiteCRM site of this plugin." ;
    return 1 ;
  fi
  suitecrm_refresh_files "${project_path}" || return 1 ;
  cd "${project_path}" || return 1 ;
}

# The site's copies of the plugin's scripts, brought up to the installed plugin's, so a plugin updated with --install
# reaches the sites built before it.
function suitecrm_refresh_files() {
  local project_path="$1" from="${WORKSPACE_SCRIPTS}/plugins/suitecrm" f ;
  [ -d "${project_path}/${SUITECRM_FILES}" ] || return 0 ;
  for f in suitecrm-site.php suitecrm-install.php ; do
    if [ -f "${from}/${f}" ] && ! cmp -s "${from}/${f}" "${project_path}/${SUITECRM_FILES}/${f}" ; then
      cp "${from}/${f}" "${project_path}/${SUITECRM_FILES}/${f}" || return 1 ;
    fi
  done
}

# The free memory of this machine, in MB (what the kernel says is available).
function suitecrm_free_memory() {
  awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo 2>/dev/null ;
}

# SuiteCRM's release archive (curl itself tries again when a download fails or stalls), checked against the sha256
# this plugin pins before anything is unpacked, then unpacked into the project's suitecrm/ (a site's own files stay,
# for --upgrade: its configuration, its .env.local, its uploads, its custom code and its OAuth2 keys). The archive is
# removed once unpacked.
function suitecrm_fetch() {
  local project_path="$1" zip="$1/SuiteCRM-${SUITECRM_RELEASE}.zip" ;
  echo "Fetching SuiteCRM ${SUITECRM_RELEASE} (its release archive, checked against sha256 ${SUITECRM_SHA256:0:12}…)." ;
  if ! curl -sfL --connect-timeout 30 --speed-limit 1000 --speed-time 60 --retry 4 --retry-delay 5 --retry-all-errors \
    -o "${zip}" "${SUITECRM_ARCHIVE_URL}" < /dev/null ; then
    rm -f "${zip}" ;
    echo "SuiteCRM's release archive could not be fetched from ${SUITECRM_ARCHIVE_URL}." ;
    return 1 ;
  fi
  if [ "$(sha256sum "${zip}" | cut -d' ' -f1)" != "${SUITECRM_SHA256}" ] ; then
    rm -f "${zip}" ;
    echo "SuiteCRM's release archive is not the one this plugin pins (sha256 ${SUITECRM_SHA256}): nothing was unpacked." ;
    return 1 ;
  fi
  python3 - "${zip}" "${project_path}/${SUITECRM_CODE}" <<'PYEOF' || { rm -f "${zip}" ; echo "SuiteCRM's release archive could not be unpacked." ; return 1 ; }
import os, sys, zipfile
archive, target = sys.argv[1:3]
keep = ('.env.local', 'public/legacy/config.php', 'public/legacy/config_override.php', 'public/legacy/upload/',
        'public/legacy/custom/', 'public/legacy/Api/V8/OAuth2/private.key', 'public/legacy/Api/V8/OAuth2/public.key')
os.makedirs(target, exist_ok=True)
with zipfile.ZipFile(archive) as z:
    for info in z.infolist():
        rel = info.filename
        if not rel or '..' in rel.split('/') or rel.startswith('/'):
            continue
        path = os.path.join(target, rel)
        if rel.startswith(keep) and os.path.exists(path):
            continue
        if info.is_dir():
            os.makedirs(path, exist_ok=True)
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with z.open(info) as src, open(path, 'wb') as dst:
            dst.write(src.read())
        mode = (info.external_attr >> 16) & 0o777
        if mode:
            os.chmod(path, mode)
PYEOF
  rm -f "${zip}" ;
}

# The production PHP setting of the project: errors logged, never printed into a page or an API answer. DDEV reads
# .ddev/php/; another runtime's web container reads .webship/php/.
function suitecrm_write_php_ini() {
  local project_path="$1" runtime="${2:-ddev}" dir ;
  dir="${project_path}/.ddev/php" ;
  [ "${runtime}" != 'ddev' ] && dir="${project_path}/.webship/php" ;
  mkdir -p "${dir}" || return 1 ;
  cat > "${dir}/suitecrm.ini" <<'INIEOF'
; SuiteCRM in production, as it expects: errors logged, never printed into a page or an API answer. Written by the
; SuiteCRM builder of the Webship Workspace.
display_errors = Off
display_startup_errors = Off
log_errors = On
error_reporting = E_ALL & ~E_DEPRECATED & ~E_STRICT
INIEOF
}

# Write the project's files: the plugin's scripts, the production PHP setting and, on DDEV, the claim
# (.ddev/config.suitecrm.yaml); on another runtime the plugin's claim.
function suitecrm_write_config() {
  local project_path="$1" runtime="${2:-ddev}" ;
  local from="${WORKSPACE_SCRIPTS}/plugins/suitecrm" f ;
  for f in suitecrm-site.php suitecrm-install.php ; do
    if [ ! -f "${from}/${f}" ] ; then
      echo "${f} is not in ${from}: install the plugin (plugins.sh --install suitecrm)." ;
      return 1 ;
    fi
  done
  mkdir -p "${project_path}/${SUITECRM_FILES}" || return 1 ;
  cp "${from}/suitecrm-site.php" "${from}/suitecrm-install.php" "${project_path}/${SUITECRM_FILES}/" || return 1 ;
  suitecrm_write_php_ini "${project_path}" "${runtime}" || return 1 ;
  if [ "${runtime}" != 'ddev' ] ; then
    ( cd "${project_path}" && rt_claim suitecrm ) || return 1 ;
    return 0 ;
  fi
  cat > "${project_path}/.ddev/config.suitecrm.yaml" <<YAMLEOF
# SuiteCRM in this project: its release ${SUITECRM_RELEASE} in ../${SUITECRM_CODE} (its public/ the document root), the
# site's own values in ../${SUITECRM_FILES}/env. Written by the SuiteCRM builder of the workspace; build again rather
# than editing.
web_environment:
  - SUITECRM_RELEASE=${SUITECRM_RELEASE}
YAMLEOF
}

# The site's own values (workspace-suitecrm/env, which only you can read): its release and its address.
function suitecrm_write_env() {
  local project_path="$1" base_url="$2" ;
  ( umask 077 && cat > "${project_path}/${SUITECRM_FILES}/env" <<ENVEOF
# The values of this SuiteCRM site, made by the SuiteCRM builder of the workspace; never printed.
SUITECRM_RELEASE=${SUITECRM_RELEASE}
SUITECRM_URL=${base_url}
ENVEOF
  ) ;
}

# Run a command line in the web container, in SuiteCRM's folder; what is piped in reaches it.
function suitecrm_exec() {
  ddev exec "cd /var/www/html/${SUITECRM_CODE} && ${1}" ;
}

# The answer of SuiteCRM's front page, asked in the web container under the site's own host name and scheme, as the
# router would send it: 200 once the site is up.
function suitecrm_probe() {
  local url host scheme ;
  url="$(suitecrm_url)" ;
  scheme="${url%%://*}" ;
  host="$(echo "${url}" | sed -e 's|^[a-z]*://||' -e 's|[:/].*$||')" ;
  ddev exec "curl -s -o /dev/null -m 20 -H 'Host: ${host}' -H 'X-Forwarded-Proto: ${scheme}' -w '%{http_code}' http://127.0.0.1/" < /dev/null 2>/dev/null | tr -d '\r' | tail -1 ;
}

# Wait until the site answers, in the project's folder: curl asks the front page again (under the site's own host name
# and scheme) every three seconds until it answers, for up to plugin_suitecrm_wait seconds
# (core/config/plugin.suitecrm.settings.yml, 300 by default).
function suitecrm_wait() {
  local limit="${plugin_suitecrm_wait:-300}" url host scheme code="" ;
  [[ "${limit}" =~ ^[1-9][0-9]*$ ]] || limit=300 ;
  url="$(suitecrm_url)" ;
  scheme="${url%%://*}" ;
  host="$(echo "${url}" | sed -e 's|^[a-z]*://||' -e 's|[:/].*$||')" ;
  ddev exec "curl -fsS -o /dev/null --retry ${limit} --retry-delay 3 --retry-all-errors --retry-max-time ${limit} -m 20 -H 'Host: ${host}' -H 'X-Forwarded-Proto: ${scheme}' http://127.0.0.1/" < /dev/null > /dev/null 2>&1 && return 0 ;
  code="$(suitecrm_probe)" ;
  echo "SuiteCRM did not answer within ${limit} s (its front page: ${code:-none}); the end of the web server's log:" ;
  ddev logs --tail 40 < /dev/null 2>/dev/null ;
  return 1 ;
}

# Run a verb of suitecrm-site.php with SuiteCRM's own application in the web container. A payload (users, passwords)
# travels on the input, never on a command line.
function suitecrm_site() {
  suitecrm_exec "php /var/www/html/${SUITECRM_FILES}/suitecrm-site.php $1 /var/www/html/${SUITECRM_CODE}" ;
}

# The release the site runs, as SuiteCRM's own VERSION file says it.
function suitecrm_version() {
  local dir="${WORKSPACE_ROOT}/${doc_name}/${PROJECT_NAME}/${SUITECRM_CODE}" ;
  head -n 1 "${dir}/VERSION" 2>/dev/null || sed -n "s/^[[:space:]]*'suitecrm_version'[[:space:]]*=>[[:space:]]*'\([^']*\)'.*/\1/p" "${dir}/public/legacy/suitecrm_version.php" 2>/dev/null | head -n 1 ;
}

# Is SuiteCRM installed in this project?
function suitecrm_installed() {
  grep -q "'installer_locked' => true" "${SUITECRM_CODE}/public/legacy/config.php" 2>/dev/null ;
}

# SuiteCRM's own installer, in the web container: its install command, run by the plugin's suitecrm-install.php with
# the answers read from a file only its owner can read (the database's and the administrator's passwords are in it);
# the file is removed once the command has run. The workspace account becomes SuiteCRM's administrator.
function suitecrm_install() {
  local base_url="$1" answers="${SUITECRM_FILES}/answers.json" status ;
  ( umask 077 && SUITECRM_ADMIN_NAME="${account_name}" SUITECRM_ADMIN_PASSWORD="${account_pass}" python3 - "${base_url%/}" > "${answers}" <<'PYEOF'
import json, os, sys
print(json.dumps({"db_username": "db", "db_password": "db", "db_host": "db", "db_port": "3306", "db_name": "db",
  "site_username": os.environ["SUITECRM_ADMIN_NAME"], "site_password": os.environ["SUITECRM_ADMIN_PASSWORD"],
  "site_host": sys.argv[1], "demoData": "no", "sys_check_option": "true"}))
PYEOF
  ) || { rm -f "${answers}" ; echo "The installer's answers could not be written." ; return 1 ; } ;
  suitecrm_exec "php /var/www/html/${SUITECRM_FILES}/suitecrm-install.php /var/www/html/${SUITECRM_CODE} /var/www/html/${answers}" < /dev/null > "${SUITECRM_FILES}/install.log" 2>&1 ;
  status=$? ;
  rm -f "${answers}" ;
  if [ "${status}" != 0 ] || ! suitecrm_installed ; then
    echo "SuiteCRM's installer did not complete; the end of what it said:" ;
    tail -n 12 "${SUITECRM_FILES}/install.log" ;
    return 1 ;
  fi
}

# The site's OAuth2 keys for its REST API (V8), made in the web container once: an RSA key pair, readable by their
# owner (the web user) only.
function suitecrm_oauth_keys() {
  local dir="/var/www/html/${SUITECRM_CODE}/public/legacy/Api/V8/OAuth2" ;
  [ -f "${SUITECRM_CODE}/public/legacy/Api/V8/OAuth2/private.key" ] && return 0 ;
  ddev exec "cd ${dir} && umask 077 && openssl genrsa -out private.key 2048 2>/dev/null && openssl rsa -in private.key -pubout -out public.key 2>/dev/null && chmod 600 private.key public.key" < /dev/null > /dev/null 2>&1 \
    || { echo "The OAuth2 keys of the site's API could not be made." ; return 1 ; } ;
}

# The roles, as the accounts verb takes them: a case agent works its security group's cases (view, list, edit); a case
# viewer reads them without changing them. Both read their group's accounts.
function suitecrm_json_roles() {
  cat <<'JSONEOF'
{"Case agent": {"Cases": {"access": "enabled", "view": "group", "list": "group", "edit": "group", "delete": "none", "import": "none", "export": "none", "massupdate": "none"},
                "Accounts": {"access": "enabled", "view": "group", "list": "group", "edit": "none", "delete": "none", "import": "none", "export": "none", "massupdate": "none"}},
 "Case viewer": {"Cases": {"access": "enabled", "view": "group", "list": "group", "edit": "none", "delete": "none", "import": "none", "export": "none", "massupdate": "none"},
                 "Accounts": {"access": "enabled", "view": "group", "list": "group", "edit": "none", "delete": "none", "import": "none", "export": "none", "massupdate": "none"}}}
JSONEOF
}

# The security groups, the roles and the default accounts (set_suitecrm_users) as the JSON of the accounts verb: rows
# travel in SUITECRM_ROWS.
function suitecrm_json_accounts() {
  local user user_name user_mail user_password user_fullname user_role rows="" ;
  for user in "${users[@]}" ; do
    user_name="user_${user}_name"; user_mail="user_${user}_mail"; user_password="user_${user}_password"; user_fullname="user_${user}_fullname"; user_role="user_${user}_role";
    rows="${rows}${!user_name}"$'\x1f'"${!user_mail}"$'\x1f'"${!user_password}"$'\x1f'"${!user_fullname}"$'\x1f'"${!user_role}"$'\x1e' ;
  done
  SUITECRM_ROWS="${rows}" SUITECRM_ROLES="$(suitecrm_json_roles)" python3 - "${SUITECRM_GROUP}" "${SUITECRM_PRIVATE_GROUP}" <<'PYEOF'
import json, os, sys
support, private = sys.argv[1:3]
groups = {"owner": [support, private], "developer": [support], "sales": [private], "viewer": [support]}
roles = {"owner": [], "developer": ["Case agent"], "sales": ["Case agent"], "viewer": ["Case viewer"]}
users = []
for line in os.environ["SUITECRM_ROWS"].split("\x1e"):
    if line:
        name, email, password, fullname, role = line.split("\x1f")
        first, _, last = fullname.partition(" ")
        users.append({"userName": name, "email": email, "password": password, "first": first, "last": last or "Test",
                      "type": "admin" if role == "owner" else "regular", "groups": groups.get(role, [support]), "roles": roles.get(role, ["Case viewer"])})
print(json.dumps({"groups": [support, private], "roles": json.loads(os.environ["SUITECRM_ROLES"]), "users": users}))
PYEOF
}

# The sample cases: an account (in both security groups), cases in each group with an assignee, updates (one of them
# internal) and SuiteCRM's statuses (Assigned, New, Closed, Pending Input).
function suitecrm_json_sample() {
  python3 - "${SUITECRM_GROUP}" "${SUITECRM_PRIVATE_GROUP}" "${SUITECRM_ACCOUNT}" <<'PYEOF'
import json, sys
support, private, acc = sys.argv[1:4]
cases = [
    {"name": "The login page does not keep the user name", "description": "After a wrong password the form is empty again.",
     "account": acc, "groups": [support], "assignee": "developer", "status": "Open_Assigned",
     "updates": [{"by": "developer", "text": "Reproduced on the test site."}, {"by": "owner", "text": "The session cookie is set too late.", "internal": True}]},
    {"name": "Exported reports have no date", "description": "The CSV export has no date column.", "account": acc, "groups": [support]},
    {"name": "Attachments larger than 2 MB fail", "description": "A 3 MB file gives an error page.", "account": acc, "groups": [support],
     "assignee": "developer", "status": "Closed_Closed", "updates": [{"by": "developer", "text": "Fixed in the upload settings."}]},
    {"name": "The upload error page has no way back", "description": "The error page has no link back to the form.", "account": acc,
     "groups": [support], "assignee": "owner", "status": "Open_Pending Input"},
    {"name": "The release checklist of the site", "description": "The checklist for the next release.", "account": acc,
     "groups": [private], "assignee": "sales", "status": "Open_Assigned"},
]
print(json.dumps({"accounts": [{"name": acc, "groups": [support, private]}], "cases": cases}))
PYEOF
}

# Build a SuiteCRM site from nothing: the project and SuiteCRM's release; with --install SuiteCRM's own installer, the
# workspace account its administrator, and the site's OAuth2 keys; with --add-users the security groups, the roles and
# the default users; with --sample-content their cases. Without --install the site is left at SuiteCRM's own web
# installer, for a person.
function suitecrm_build() {
  trim_project_name ;
  local release="${SUITECRM_VERSION:-${site_suitecrm_release:-${SUITECRM_RELEASE}}}" ;
  local project_path="${WORKSPACE_ROOT}/${doc_name}/${PROJECT_NAME}" ;
  local runtime ; runtime="$(cd "${WORKSPACE_ROOT}/${doc_name}" && suitecrm_runtime)" ;

  case "${runtime}" in
    ddev|docker|podman|kubernetes) ;;
    *) echo "SuiteCRM builds on DDEV, Docker Compose, Podman and Kubernetes for now (--runtime ddev, docker, podman or kubernetes), not on ${runtime}: that runtime is not proven for it yet. Nothing was changed." ; exit 1 ;;
  esac
  if [ "${runtime}" != 'ddev' ] && ! declare -f rt_claim > /dev/null ; then
    echo "--runtime ${runtime} needs a Webship Workspace whose runtimes know a platform's projects (rt_claim): update the workspace, or build on DDEV. Nothing was changed." ;
    exit 1 ;
  fi
  if [ "${release}" != "${SUITECRM_RELEASE}" ] ; then
    echo "This plugin builds SuiteCRM ${SUITECRM_RELEASE}, the release it pins (its archive's sha256 ${SUITECRM_SHA256:0:12}…), not ${release}. Nothing was changed." ;
    exit 1 ;
  fi
  if [ "${ADD_USERS}" == 'yes' ] && [ "${INSTALL}" != 'yes' ] ; then
    echo "--add-users needs --install: the default accounts go into the site --install sets up." ;
    exit 1 ;
  fi
  if [ "${SAMPLE_CONTENT}" == 'yes' ] && [ "${ADD_USERS}" != 'yes' ] ; then
    echo "--sample-content needs --add-users: the sample cases are worked by the default users." ;
    exit 1 ;
  fi
  if [ ${#PROJECT_NAME} -gt 40 ] || ! [[ "${PROJECT_NAME}" =~ ^[a-z0-9][a-z0-9-]*$ ]] ; then
    echo "The project name ${PROJECT_NAME} must be small letters, digits and dashes (its address and its containers take it). Nothing was changed." ;
    exit 1 ;
  fi
  local free ; free="$(suitecrm_free_memory)" ;
  if [ -n "${free}" ] && [ "${free}" -lt "${SUITECRM_MEMORY_MB}" ] ; then
    echo "SuiteCRM needs about ${SUITECRM_MEMORY_MB} MB of free memory (Apache and PHP, and MariaDB); this machine has ${free} MB available now. Stop a site you do not need, then build again. Nothing was changed." ;
    exit 1 ;
  fi

  cd ${WORKSPACE_ROOT}/${doc_name} || exit 1 ;

  # A project of the same name goes first, with its containers and its volumes (SuiteCRM's database).
  suitecrm_ddev_locked drop_database ;
  rm -rf "${PROJECT_NAME:?}" ;
  mkdir -p "${PROJECT_NAME}" ;
  cd "${project_path}" || exit 1 ;

  suitecrm_fetch "${project_path}" || exit 1 ;
  if [ "${runtime}" = 'ddev' ] ; then
    suitecrm_ddev_locked ddev config --project-type=php --docroot=${SUITECRM_CODE}/public --php-version=${SUITECRM_PHP} --webserver-type=apache-fpm \
      --project-name=${PROJECT_NAME} --database=${SUITECRM_DATABASE} --nodejs-version=$(ddev_nodejs_version) < /dev/null || exit 1 ;
  else
    # The runtime's own project: Docker Compose, Podman or Kubernetes, through the runtime layer: its php stack.
    suitecrm_ddev_locked ddev config --project-type=php --docroot=${SUITECRM_CODE}/public --php-version=${SUITECRM_PHP} --project-name=${PROJECT_NAME} \
      --database=${SUITECRM_DATABASE} --auto < /dev/null || exit 1 ;
  fi
  suitecrm_write_config "${project_path}" "${runtime}" || exit 1 ;
  local base_url ; base_url="$(suitecrm_url)" ;
  suitecrm_write_env "${project_path}" "${base_url}" || exit 1 ;

  echo "Starting the project: PHP ${SUITECRM_PHP} and $(echo "${SUITECRM_DATABASE}" | sed 's/^mariadb:/MariaDB /')." ;
  suitecrm_ddev_locked ddev_up start -y < /dev/null || exit 1 ;
  suitecrm_wait || exit 1 ;

  if [ "${INSTALL}" == 'yes' ] ; then
    echo "Installing SuiteCRM with its own installer: the workspace account (${account_name}) as its administrator." ;
    suitecrm_install "${base_url}" || exit 1 ;
    suitecrm_oauth_keys || exit 1 ;
    suitecrm_wait || exit 1 ;
    if [ "${ADD_USERS}" == 'yes' ] ; then
      set_suitecrm_users ;
      add_suitecrm_users || exit 1 ;
      cd "${project_path}" || exit 1 ;
      if [ "${SAMPLE_CONTENT}" == 'yes' ] ; then
        echo "Adding the sample content: an account and cases in ${SUITECRM_GROUP} and ${SUITECRM_PRIVATE_GROUP}, with an assignee, updates and statuses." ;
        suitecrm_json_sample | suitecrm_site sample || exit 1 ;
      fi
      users=() ;
    fi
    echo "${doc_name} ${PROJECT_NAME} has been installed: SuiteCRM $(suitecrm_version) (its release archive, sha256 ${SUITECRM_SHA256:0:12}…).";
    echo "The site: ${base_url}" ;
    echo "The workspace account logs in as ${account_name}, the CRM's administrator." ;
  else
    echo "${doc_name} ${PROJECT_NAME} is ready at ${base_url%/}: SuiteCRM's own web installer, for a person to fill in." ;
    echo "Build it again with --install (and --add-users) for the workspace account as its administrator and the default accounts.";
  fi

  if [ "${LAUNCH}" == 'yes' ] ; then
    ddev launch ;
  fi

  cd ${WORKSPACE_ROOT}/${doc_name};
}

# Make the default accounts, or give them back their names, passwords, security groups and roles. The list is loaded by
# the caller (set_suitecrm_users): the core's add_users, the builder, the tool.
function add_suitecrm_users() {
  suitecrm_enter_project || return 1 ;
  local user user_name user_mail user_password user_role ;
  for user in "${users[@]}" ; do
    user_name="user_${user}_name"; user_mail="user_${user}_mail"; user_password="user_${user}_password"; user_role="user_${user}_role";
    echo " ---------------------------------------------------------------- ";
    echo "      User name: ${!user_name}";
    echo "      User mail: ${!user_mail}";
    echo "  User password: the default accounts' one, set in set_suitecrm_users (scripts/functions/fun-suitecrm.sh)";
    echo "      User role: ${!user_role}";
    echo " ================================================================= ";
  done
  suitecrm_json_accounts | suitecrm_site accounts > /dev/null ;
  local status=$? ;
  cd ${WORKSPACE_ROOT}/${doc_name};
  return ${status} ;
}

# Keep the default accounts from logging in (their work stays): users made inactive; never the workspace account.
function cancel_suitecrm_users() {
  suitecrm_enter_project || return 1 ;
  local user user_name names=() ;
  for user in "${users[@]}" ; do
    user_name="user_${user}_name";
    echo " ---------------------------------------------------------------- ";
    echo "      User name: ${!user_name}";
    echo " ================================================================= ";
    names+=("${!user_name}") ;
  done
  python3 -c 'import json, sys; print(json.dumps({"users": sys.argv[1:]}))' "${names[@]}" | suitecrm_site cancel ;
  local status=$? ;
  cd ${WORKSPACE_ROOT}/${doc_name};
  return ${status} ;
}

# Point the dashboard's SuiteCRM (core/config/plugin.suitecrm.settings.yml) at this site, as a person of it: SuiteCRM
# makes the person's OAuth2 client (client credentials, assigned to the person, so it acts with the person's full
# rights), whose id and secret go into the settings file with the site and its address; the file only you can read,
# the secret never on a screen, in a log or on a command line. The account Webship Customer becomes the default scope
# when none was set (a filter only: the person's security groups decide what the client sees). A new --connect makes a new client: the one before stops working.
function suitecrm_connect() {
  local person="$1" settings="${WORKSPACE_CONFIG}/plugin.suitecrm.settings.yml" keyfile="${SUITECRM_FILES}/connect.json" ;
  if ! [[ "${person}" =~ ^[A-Za-z0-9._@-]+$ ]] ; then echo "--connect takes the user name of a person of the site." ; return 1 ; fi
  if [ ! -f "${settings}" ] ; then echo "No ${settings}: install the plugin first (plugins.sh --install suitecrm)." ; return 1 ; fi
  rm -f "${keyfile}" ;
  if ! python3 -c 'import json, sys; print(json.dumps({"person": sys.argv[1], "file": sys.argv[2]}))' "${person}" "/var/www/html/${keyfile}" \
      | suitecrm_site api-client 2>/dev/null | tr -d '\r' | grep -q '^{"ok":true' ; then
    rm -f "${keyfile}" ;
    echo "SuiteCRM does not know ${person} as an active user: nothing was changed." ;
    return 1 ;
  fi
  python3 - "${settings}" "${keyfile}" "${doc_name}/${PROJECT_NAME}" "$(suitecrm_url)" "${person}" "${SUITECRM_ACCOUNT}" <<'PYEOF' || { rm -f "${keyfile}" ; return 1 ; }
import json, os, re, sys
path, keyfile, site, url, person, scope = sys.argv[1:7]
keys = json.load(open(keyfile))
text = open(path).read()
def put(text, key, value):
    line = '%s: %s' % (key, value)
    if re.search(r'^%s:.*$' % key, text, re.M):
        return re.sub(r'^%s:.*$' % key, lambda m: line, text, count=1, flags=re.M)
    return text.rstrip('\n') + '\n' + line + '\n'
quote = lambda s: '"%s"' % s.replace('\\', '\\\\').replace('"', '\\"')
text = put(text, 'site', quote(site))
text = put(text, 'url', url)
text = put(text, 'username', quote(person))
text = put(text, 'client_id', quote(keys['clientId']))
text = put(text, 'client_secret', quote(keys['clientSecret']))
if not re.search(r'^default_scope:[ \t]*[^ \t\n"]', text, re.M) and not re.search(r'^default_scope:[ \t]*"[^"]', text, re.M):
    text = put(text, 'default_scope', quote(scope))
fd = os.open(path + '.new', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, 'w') as f:
    f.write(text)
os.replace(path + '.new', path)
PYEOF
  rm -f "${keyfile}" ;
  echo "The dashboard works the cases of ${doc_name}/${PROJECT_NAME} as ${person} now, through SuiteCRM's OAuth2 client for ${person} (it acts with ${person}'s full rights): its id and secret are in ${settings} (not shown here), and the account ${SUITECRM_ACCOUNT} is the default scope. --disconnect ${person} deletes the client." ;
}

# Cut the dashboard's access: the person's OAuth2 client deleted on the site, with the tokens it was given; and, when
# the settings point at that client, its id and secret taken out of them.
function suitecrm_disconnect() {
  local person="$1" settings="${WORKSPACE_CONFIG}/plugin.suitecrm.settings.yml" answer ;
  if ! [[ "${person}" =~ ^[A-Za-z0-9._@-]+$ ]] ; then echo "--disconnect takes the user name of a person of the site." ; return 1 ; fi
  answer="$(python3 -c 'import json, sys; print(json.dumps({"person": sys.argv[1]}))' "${person}" | suitecrm_site api-client-remove 2>/dev/null | tr -d '\r' | grep '^{' | tail -1)" ;
  if ! echo "${answer}" | grep -q '"ok":true' ; then echo "SuiteCRM did not delete the client of ${person}." ; return 1 ; fi
  if [ -f "${settings}" ] ; then
    python3 - "${settings}" "${person}" "${doc_name}/${PROJECT_NAME}" <<'PYEOF'
import os, re, sys
path, person, site = sys.argv[1:4]
text = open(path).read()
if re.search(r'^username:\s*"?%s"?\s*$' % re.escape(person), text, re.M) and re.search(r'^site:\s*"?%s"?\s*$' % re.escape(site), text, re.M):
    text = re.sub(r'^client_id:.*$', 'client_id: CHANGE_ME', text, flags=re.M)
    text = re.sub(r'^client_secret:.*$', 'client_secret: CHANGE_ME', text, flags=re.M)
    fd = os.open(path + '.new', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        f.write(text)
    os.replace(path + '.new', path)
    print('  the settings no longer hold its id and secret')
PYEOF
  fi
  echo "The OAuth2 client of ${person} on ${doc_name}/${PROJECT_NAME} is deleted, with its tokens: the dashboard can no longer act for ${person} there. $(echo "${answer}" | sed -n 's/.*"removed":\([0-9]*\).*/(\1 client deleted)/p')" ;
}

# Bring the site to the release this plugin pins: SuiteCRM's release archive unpacked again (the site's own files
# stay), then SuiteCRM's own Symfony cache clearing and its legacy repair (rebuild).
function suitecrm_upgrade() {
  local project_path="${WORKSPACE_ROOT}/${doc_name}/${PROJECT_NAME}" ;
  echo "Bringing SuiteCRM to ${SUITECRM_RELEASE} (its release archive, sha256 ${SUITECRM_SHA256:0:12}…)." ;
  suitecrm_fetch "${project_path}" || return 1 ;
  suitecrm_exec "php bin/console cache:clear" < /dev/null 2>&1 | tr -d '\r' | tail -n 1 ;
  suitecrm_wait > /dev/null && echo "SuiteCRM $(suitecrm_version) answers again." ;
}

# What cmd-tools-suitecrm-cli.sh does: the first of --add-users, --cancel-users, --sample-content, --tidy, --connect,
# --disconnect, --upgrade that was asked for; with none of them, what the site is, its counts and its cases.
function suitecrm_cli_tool() {
  trim_project_name ;
  # --tidy removes for good: only on a SuiteCRM site this workspace built, never at an address outside it.
  if [ "${TIDY}" == 'yes' ] && { [[ "${PROJECT_NAME}" == *://* ]] || [[ "${PROJECT_NAME}" == */* ]] || ! suitecrm_is_project "${WORKSPACE_ROOT}/${doc_name}/${PROJECT_NAME}" ; } ; then
    echo "--tidy works only on a SuiteCRM site this workspace built (a project of ${doc_name} this plugin made), never on a site outside it: ${PROJECT_NAME} is not one. Nothing was removed." ;
    exit 1 ;
  fi
  suitecrm_enter_project || exit 1 ;

  [ "$(suitecrm_probe)" = '200' ] || suitecrm_ddev_locked ddev start -y < /dev/null > /dev/null || exit 1 ;
  suitecrm_wait > /dev/null || { echo "SuiteCRM of ${PROJECT_NAME} does not answer; start it again (ddev restart in ${doc_name}/${PROJECT_NAME})." ; exit 1 ; } ;

  set_suitecrm_users ;
  if [ "${ADD_USERS}" == 'yes' ] ; then
    add_suitecrm_users ;
  elif [ "${CANCEL_USERS}" == 'yes' ] ; then
    cancel_suitecrm_users ;
  elif [ "${SAMPLE_CONTENT}" == 'yes' ] ; then
    suitecrm_json_sample | suitecrm_site sample ;
  elif [ "${TIDY}" == 'yes' ] ; then
    # What a test run that was stopped half way left: its cases ("Webship test …"), with their updates.
    echo '{}' | suitecrm_site tidy ;
  elif [ "${CONNECT}" != '_none_' ] ; then
    suitecrm_connect "${CONNECT}" ;
  elif [ "${DISCONNECT}" != '_none_' ] ; then
    suitecrm_disconnect "${DISCONNECT}" ;
  elif [ "${UPGRADE}" == 'yes' ] ; then
    suitecrm_upgrade ;
  else
    echo "${doc_name}/${PROJECT_NAME}: SuiteCRM $(suitecrm_version)" ;
    echo "  the site:  $(suitecrm_url)" ;
    echo "  its counts: $(echo '{}' | suitecrm_site counts 2>/dev/null | tr -d '\r' | tail -n 1)" ;
    echo "" ;
    echo '{}' | suitecrm_site list ;
  fi
  cd ${WORKSPACE_ROOT}/${doc_name};
}

# The step pack in the testing stack of a SuiteCRM site. The core's testing_configure calls this in the project folder
# once webship-js is scaffolded and before the dependencies are installed; for a project that is not one of this
# plugin's it changes nothing.
#
# It adds the pack to package.json, lists its step definitions in cucumber.js after webship-js's own, gives cucumber.js
# the tags that keep the pack's assertions that must fail out of a normal run, the user that prepares and removes test
# content (manager: the owner) with the file of its own OAuth2 client (made here, only its owner can read it, kept out
# of git), the account a case is made for, and the users registry of the default accounts (a handle a scenario reads,
# mapped to an account; never the workspace account), and writes a first feature when the project has none of its own.
# Every part is skipped when it is already there, so a second run adds what the first missed and never resets a suite.
function testing_configure_suitecrm() {
  local project_path="$1";
  suitecrm_is_project "${project_path}" || return 0 ;
  if [ ! -f "${project_path}/cucumber.js" ] || [ ! -f "${project_path}/package.json" ] ; then
    echo "  SuiteCRM: cucumber.js is not here yet — run the testing setup again once webship-js is scaffolded." ;
    return 1 ;
  fi

  echo "Adding the SuiteCRM step pack (${SUITECRM_STEPS_PACKAGE} ${SUITECRM_STEPS_VERSION}).";
  set_suitecrm_users ;
  # SuiteCRM logs in with the user name.
  local registry="" user user_name user_password user_fullname ;
  for user in "${users[@]}" ; do
    user_name="user_${user}_name"; user_password="user_${user}_password"; user_fullname="user_${user}_fullname";
    registry="${registry}${user}|${!user_name}|${!user_password}|${!user_fullname}"$'\n' ;
  done

  local address ;
  address="$(cd "${project_path}" && suitecrm_url "$(sed -n 's/^name:[[:space:]]*"\{0,1\}\([A-Za-z0-9._-]*\)"\{0,1\}[[:space:]]*$/\1/p' .ddev/config.yaml 2>/dev/null | head -n 1)")" ;

  python3 - "${project_path}" "${SUITECRM_STEPS_PACKAGE}" "${SUITECRM_STEPS_VERSION}" 'SUITECRM' "${registry}" "${address}" "${SUITECRM_ACCOUNT}" <<'PYEOF' || return 1
import json, re, sys

project, pack, version, prefix, registry, address, account = sys.argv[1:8]

# package.json: the pack as a dev dependency, at the release line this plugin was proven on.
pkg_file = project + '/package.json'
pkg = json.load(open(pkg_file))
if pack not in pkg.get('dependencies', {}) and pack not in pkg.get('devDependencies', {}):
    pkg.setdefault('devDependencies', {})[pack] = version
    open(pkg_file, 'w').write(json.dumps(pkg, indent=4) + '\n')
    print('  package.json: %s %s' % (pack, version))

cucumber_file = project + '/cucumber.js'
src = open(cucumber_file).read()
before = src

if ('node_modules/%s/' % pack) not in src:
    line = "'node_modules/%s/tests/step-definitions/**/*.js'," % pack
    core = re.search(r"^([ \t]*)'node_modules/webship-js/tests/step-definitions/[^']*',.*$", src, re.M)
    opening = re.search(r"^([ \t]*)require:[ \t]*\[[ \t]*$", src, re.M)
    if core:
        src = src[:core.end()] + '\n' + core.group(1) + line + src[core.end():]
    elif opening:
        src = src[:opening.end()] + '\n' + opening.group(1) + '  ' + line + src[opening.end():]
    else:
        sys.exit("  cucumber.js has no require list this can add to. Add this line to it:\n    " + line)
    print('  cucumber.js: the step definitions of %s' % pack)

if not re.search(r"^[ \t]*tags:", src, re.M):
    default = re.search(r"^([ \t]*)default:[ \t]*\{[ \t]*$", src, re.M)
    if default:
        pad = default.group(1) + '  '
        block = [
            pad + "// The pack's assertions that must fail are no part of a normal run.",
            pad + "tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',",
        ]
        src = src[:default.end()] + '\n' + '\n'.join(block) + src[default.end():]
        print('  cucumber.js: the tags that keep the assertions that must fail out of a normal run')

world = re.search(r"^([ \t]*)worldParameters:[ \t]*\{[ \t]*$", src, re.M)
if not world:
    sys.exit("  cucumber.js has no worldParameters block to add the users registry to.")
pad = world.group(1) + '  '
additions = []
if not re.search(r"^[ \t]*manager:", src, re.M):
    additions += [
        pad + "// The user that prepares and removes test content through the site's REST API: the owner, who administers",
        pad + "// the CRM, with its own OAuth2 client (its id and secret in a file only its owner reads, kept out of git).",
        pad + "manager: process.env.MANAGER || 'owner',",
        pad + "managerClient: process.env.SUITECRM_MANAGER_CLIENT || '.suitecrm-manager-client.json',",
    ]
if not re.search(r"^[ \t]*account:", src, re.M):
    additions += [
        pad + "// The account a case is made for (SuiteCRM asks every case for one).",
        pad + "account: process.env.ACCOUNT || '%s'," % account,
    ]
if not re.search(r"^[ \t]*users:[ \t]*\{", src, re.M):
    rows = [r.split('|') for r in registry.splitlines() if r.strip()]
    additions += [
        pad + "// The users registry: a handle a scenario reads, mapped to an account of the site (the default accounts:",
        pad + "// cmd-tools-suitecrm-cli.sh --add-users). Override one with %s_<HANDLE>_USER and %s_<HANDLE>_PASSWORD." % (prefix, prefix),
        pad + "users: {",
    ]
    for handle, login, password, display in rows:
        env = '%s_%s' % (prefix, handle.upper())
        additions.append(pad + "  %s: { username: process.env.%s_USER || '%s', password: process.env.%s_PASSWORD || '%s', name: '%s' }," % (handle, env, login, env, password, display))
    additions.append(pad + "},")
    print('  cucumber.js: the users registry (%s)' % ', '.join(r[0] for r in rows))
if additions:
    src = src[:world.end()] + '\n' + '\n'.join(additions) + src[world.end():]
    print('  cucumber.js: the managing user, its API client and the account of the steps')

# The address the suite opens when LAUNCH_URL is not set: the placeholder of the scaffold becomes the site's.
placeholder = "process.env.LAUNCH_URL || 'http://localhost:8080'"
if placeholder in src:
    src = src.replace(placeholder, "process.env.LAUNCH_URL || '%s'" % address)
    print('  cucumber.js: the address of the site (%s)' % address)

if src != before:
    open(cucumber_file, 'w').write(src)

# The managing user's client file stays out of git.
gi = project + '/.gitignore'
lines = open(gi).read().splitlines() if __import__('os').path.exists(gi) else []
if '.suitecrm-manager-client.json' not in lines:
    open(gi, 'a').write(('\n' if lines and lines[-1] else '') + '.suitecrm-manager-client.json\n')
    print('  .gitignore: .suitecrm-manager-client.json')
PYEOF

  # A first feature, when the project has none for the site yet.
  local feature="${WORKSPACE_SCRIPTS}/plugins/suitecrm/site.feature" ;
  if [ -f "${feature}" ] && [ ! -f "${project_path}/tests/features/site.feature" ] ; then
    mkdir -p "${project_path}/tests/features" && cp "${feature}" "${project_path}/tests/features/site.feature" \
      && echo "  tests/features/site.feature: a first feature for the cases of the CRM" ;
  fi

  # The scenarios log in as the default accounts and read the sample cases, and the managing user needs its client:
  # make sure the site has them, once it answers again (installing the testing stack may restart the project).
  if ! ( cd "${project_path}" && suitecrm_wait > /dev/null 2>&1 ) ; then
    echo "  SuiteCRM does not answer: is the site running (ddev start in ${project_path})? The default accounts, the sample content and the managing user's client were not checked." ;
  elif ! ( cd "${project_path}" && add_suitecrm_users > /dev/null 2>&1 ) ; then
    echo "  The default accounts could not be written (bash cmd-tools-suitecrm-cli.sh <site> --add-users says why)." ;
  elif ! ( cd "${project_path}" && suitecrm_json_sample | suitecrm_site sample > /dev/null 2>&1 ) ; then
    echo "  The sample content could not be written (bash cmd-tools-suitecrm-cli.sh <site> --sample-content says why)." ;
  elif [ ! -f "${project_path}/.suitecrm-manager-client.json" ] && ! ( cd "${project_path}" \
      && python3 -c 'import json; print(json.dumps({"person": "owner", "purpose": "tests", "file": "/var/www/html/.suitecrm-manager-client.json"}))' \
      | suitecrm_site api-client 2>/dev/null | tr -d '\r' | grep -q '^{"ok":true' ) ; then
    echo "  The managing user's API client could not be made." ;
  else
    echo "  the default accounts, the sample content and the managing user's API client are on the site (${users[*]})" ;
  fi
}

# One ddev config, start, restart or delete at a time on this machine: each one can recreate DDEV's shared router,
# and two at once can leave it removed, taking every *.ddev.site address down. The lock is the one the dashboard and
# the core's ddev wrapper hold (WORKSPACE_DDEV_LOCK names another file); a caller that holds it already says so with
# DDEV_ROUTER_LOCK_HELD, and then it is not taken again. The wait for it is plugin_suitecrm_lock_wait seconds
# (core/config/plugin.suitecrm.settings.yml, 1800 by default). With no flock on the machine the command runs as before.
function suitecrm_ddev_locked() {
  local lock="${WORKSPACE_DDEV_LOCK:-${WORKSPACE_ROOT}/.ddev-router.lock}" wait="${plugin_suitecrm_lock_wait:-1800}" fd rc ;
  [[ "${wait}" =~ ^[0-9]+$ ]] || wait=1800 ;
  if [ -n "${DDEV_ROUTER_LOCK_HELD:-}" ] || ! command -v flock > /dev/null 2>&1 || ! { exec {fd}>> "${lock}" ; } 2> /dev/null ; then
    "$@" ;
    return $? ;
  fi
  if ! flock -x -n "${fd}" ; then
    echo "Waiting for another ddev config or start on this machine to finish (${lock})." ;
    if ! flock -x -w "${wait}" "${fd}" ; then
      exec {fd}>&- ;
      echo "The ddev lock ${lock} was not free after ${wait} s." ;
      return 1 ;
    fi
  fi
  ( exec {fd}>&- ; export DDEV_ROUTER_LOCK_HELD=1 ; "$@" ) ;
  rc=$? ;
  exec {fd}>&- ;
  return ${rc} ;
}
