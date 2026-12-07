#!/usr/bin/env bash
# Sets up the analytics stack's own corner of the box, or brings it back in line: the `analytics`
# user, its sudo drop-in, its forced-command CI key, the /opt/analytics layout and clone, the
# root-owned deploy wrapper, and the Hetzner Volume. Run from a workstation checkout of this
# repo, never on the box:
#
#   ./kangentic/deploy/install-box.sh
#
# Idempotent: every step looks before it changes anything and says what it found, so a re-run on
# a box that is already right changes nothing. It also converts a box where the stack ran under
# the relay's `deploy` user (the layout Kangentic/relay's infra/hetzner/provision.sh used to
# install): ownership moves to `analytics`, and the analytics CI key comes off `deploy`.
#
# The box itself is the relay's: Kangentic/relay's provision.sh creates the server, Docker, the
# docker-*.scope MemorySwapMax=0 drop-in and the admin login. This script assumes all of that,
# and that the admin login has passwordless sudo. It never formats a disk, never starts or stops
# a container (the first deploy starts the stack), and never touches /opt/relay or the relay's
# own key lines.
#
# Inputs, each an environment variable with a default:
#   ANALYTICS_SSH_TARGET      ssh destination of the box's admin login             (relay-prod)
#   ANALYTICS_CI_PUBKEY_FILE  public half of the analytics CI deploy key
#                             (./.secrets-local/analytics/analytics-ci-deploy.pub)
#   ANALYTICS_VOLUME_NAME     the Hetzner Volume for Postgres and the backups      (analytics-data)
#   ANALYTICS_MOUNT           where it mounts                                      (/mnt/analytics)
#   ANALYTICS_REPO_URL        what /opt/analytics/src clones
#                             (https://github.com/Kangentic/analytics.git)
#   ANALYTICS_HCLOUD_SERVER   the box's Hetzner server, to attach the volume to    (relay-ashburn-us-east)
#   RELAY_DEPLOY_USER         the relay's user, whose authorized_keys loses the analytics key (deploy)
#
# Requires ssh, and the hcloud CLI (authenticated, in the relay's Hetzner project) only when the
# volume is not mounted yet.
set -euo pipefail

: "${ANALYTICS_SSH_TARGET:=relay-prod}"
: "${ANALYTICS_CI_PUBKEY_FILE:=./.secrets-local/analytics/analytics-ci-deploy.pub}"
: "${ANALYTICS_VOLUME_NAME:=analytics-data}"
: "${ANALYTICS_MOUNT:=/mnt/analytics}"
: "${ANALYTICS_REPO_URL:=https://github.com/Kangentic/analytics.git}"
: "${ANALYTICS_HCLOUD_SERVER:=relay-ashburn-us-east}"
: "${RELAY_DEPLOY_USER:=deploy}"

# Fixed, not inputs: the systemd units (User=analytics), the wrapper (/opt/analytics/...) and the
# deploy workflow's DEPLOY_SSH_USER all name these.
analytics_user=analytics
analytics_root=/opt/analytics
wrapper_path="$analytics_root/bin/ci-deploy-wrapper.sh"

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
stack_dir="$(cd "$script_dir/.." && pwd)"
wrapper_source="$script_dir/ci-deploy-wrapper.sh"

step() {
  printf '\n== %s\n' "$*"
}

fail() {
  printf 'install-box: %s\n' "$*" >&2
  exit 1
}

# Runs one of the box_* functions below as root on the box, with the given arguments. The
# function's own source travels over stdin (declare -f), so the code that runs there is the code
# bash -n and shellcheck read here. Each argument is quoted with printf %q, so it reaches the
# remote bash as exactly one word.
on_box() {
  local function_name="$1" quoted_arguments="" argument
  shift
  for argument in "$@"; do
    quoted_arguments+=" $(printf '%q' "$argument")"
  done
  {
    declare -f "$function_name"
    printf 'set -euo pipefail\ncd /\n%s "$@"\n' "$function_name"
  } | ssh "$ANALYTICS_SSH_TARGET" "sudo bash -s --$quoted_arguments"
}

# 1. A system account with a home (ssh needs one for the key) and a real shell (sshd runs the
# forced command through it), in the docker group because deploy.sh and the jobs drive compose.
box_ensure_user() {
  local user="$1" home shell
  if id -u "$user" >/dev/null 2>&1; then
    echo "user $user exists (uid $(id -u "$user"))"
  else
    useradd --system --user-group --create-home --home-dir "/home/$user" --shell /bin/bash "$user"
    echo "created user $user (uid $(id -u "$user"))"
  fi
  home="$(getent passwd "$user" | cut -d: -f6)"
  if [ ! -d "$home" ]; then
    install -d -m 0750 -o "$user" -g "$user" "$home"
    echo "created $home"
  fi
  shell="$(getent passwd "$user" | cut -d: -f7)"
  if [ "$shell" != /bin/bash ]; then
    usermod --shell /bin/bash "$user"
    echo "shell of $user was $shell, now /bin/bash"
  fi
  case " $(id -nG "$user") " in
    *" docker "*)
      echo "$user is in the docker group"
      ;;
    *)
      usermod -aG docker "$user"
      echo "added $user to the docker group"
      ;;
  esac
}

# 2. The sudo drop-in: exactly the command lines deploy.sh runs with sudo, resolved to full paths
# and the user's numeric ids on the box, one install line per unit file under systemd/. Checked
# with visudo before it goes in, and checked again in place, since a sudoers file that does not
# parse breaks sudo for the admin login too.
box_write_sudoers() {
  local user="$1" analytics_root="$2" mount_point="$3"
  shift 3
  local PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
  local install_binary mount_binary systemctl_binary user_id group_id unit timer index last_index
  local target="/etc/sudoers.d/$user" draft binary_name
  for binary_name in install mount systemctl visudo; do
    if ! command -v "$binary_name" >/dev/null; then
      echo "$binary_name is not on the box" >&2
      return 1
    fi
  done
  install_binary="$(command -v install)"
  mount_binary="$(command -v mount)"
  systemctl_binary="$(command -v systemctl)"
  user_id="$(id -u "$user")"
  group_id="$(id -g "$user")"
  local allowed=(
    "$mount_binary $mount_point"
    "$install_binary -d -m 0700 $mount_point/postgres"
    "$install_binary -d -m 0750 -o $user_id -g $group_id $mount_point/backups"
  )
  local timers=()
  for unit in "$@"; do
    allowed+=("$install_binary -m 0644 $analytics_root/src/kangentic/systemd/$unit /etc/systemd/system/$unit")
    case "$unit" in
      *.timer) timers+=("$unit") ;;
    esac
  done
  allowed+=("$systemctl_binary daemon-reload")
  for timer in "${timers[@]}"; do
    allowed+=("$systemctl_binary enable --now --quiet $timer")
  done

  draft="$(mktemp)"
  {
    echo "# Written by kangentic/deploy/install-box.sh (Kangentic/analytics); re-run it rather than"
    echo "# editing this file. Exactly the command lines kangentic/deploy/deploy.sh runs with sudo."
    echo "# The $user user is also in the docker group, which is root-equivalent (a container can"
    echo "# bind-mount the host), so this list keeps deploy.sh honest rather than fencing it."
    echo "Cmnd_Alias ANALYTICS_DEPLOY = \\"
    last_index=$((${#allowed[@]} - 1))
    for index in "${!allowed[@]}"; do
      if [ "$index" -lt "$last_index" ]; then
        echo "    ${allowed[$index]}, \\"
      else
        echo "    ${allowed[$index]}"
      fi
    done
    echo "$user ALL=(root) NOPASSWD: ANALYTICS_DEPLOY"
  } > "$draft"
  if ! visudo -cf "$draft" >/dev/null; then
    rm -f "$draft"
    echo "the drafted sudoers file does not parse; $target left as it was" >&2
    return 1
  fi
  if [ -f "$target" ] && cmp -s "$draft" "$target"; then
    rm -f "$draft"
    echo "$target unchanged"
  else
    install -m 0440 -o root -g root "$draft" "$target"
    rm -f "$draft"
    if ! visudo -c >/dev/null; then
      rm -f "$target"
      echo "sudo's configuration did not parse with $target in place; removed it" >&2
      return 1
    fi
    echo "installed $target"
  fi
  printf '%s may run as root, without a password:\n' "$user"
  printf '  %s\n' "${allowed[@]}"
}

# 3. /opt/analytics and everything under it, except bin/, belong to the analytics user. The modes
# are the ones the stack has always had; files keep theirs.
box_own_analytics_root() {
  local user="$1" root="$2" changed
  install -d -m 0750 -o "$user" -g "$user" "$root"
  install -d -m 0700 -o "$user" -g "$user" "$root/secrets"
  install -d -m 0755 -o "$user" -g "$user" "$root/state"
  install -d -m 0755 -o root -g root "$root/bin"
  changed="$(find "$root" -mindepth 1 -path "$root/bin" -prune -o \( ! -user "$user" -o ! -group "$user" \) -print | wc -l)"
  find "$root" -mindepth 1 -path "$root/bin" -prune -o \( ! -user "$user" -o ! -group "$user" \) -exec chown -h "$user:$user" {} +
  echo "$root: 0750, secrets/ 0700, state/ 0755, bin/ root 0755; $changed entries moved to $user"
}

# 5. The clone the wrapper deploys from. Every git command runs as the analytics user, who owns
# the clone after step 3, so git needs no safe.directory exception.
box_point_clone() {
  local user="$1" clone="$2" repo_url="$3" current_url
  if [ ! -d "$clone/.git" ]; then
    rm -rf "$clone"
    sudo -H -u "$user" git clone --quiet "$repo_url" "$clone"
    echo "cloned $repo_url into $clone"
  fi
  current_url="$(sudo -H -u "$user" git -C "$clone" remote get-url origin 2>/dev/null || true)"
  if [ "$current_url" = "$repo_url" ]; then
    echo "origin is $repo_url"
  elif [ -z "$current_url" ]; then
    sudo -H -u "$user" git -C "$clone" remote add origin "$repo_url"
    echo "origin added: $repo_url"
  else
    sudo -H -u "$user" git -C "$clone" remote set-url origin "$repo_url"
    echo "origin was $current_url, now $repo_url"
  fi
  sudo -H -u "$user" git -C "$clone" fetch --quiet origin main
  echo "origin's main is at $(sudo -H -u "$user" git -C "$clone" rev-parse --short FETCH_HEAD)"
  echo "checkout left at $(sudo -H -u "$user" git -C "$clone" log -1 --format='%h %s'); the next deploy moves it"
}

# 6. The fstab line (nofail: a volume missing at boot never holds up the boot the relay comes up
# on) and the mount.
box_mount_volume() {
  local device="$1" mount_point="$2"
  install -d -m 0755 "$mount_point"
  if grep -qE "^[^#[:space:]]+[[:space:]]+${mount_point}[[:space:]]" /etc/fstab; then
    echo "/etc/fstab already mounts $mount_point"
  else
    printf '%s %s ext4 discard,nofail,defaults 0 0\n' "$device" "$mount_point" >> /etc/fstab
    echo "added to /etc/fstab: $device $mount_point"
  fi
  if mountpoint -q "$mount_point"; then
    echo "$mount_point is mounted"
  else
    mount "$mount_point"
    echo "mounted $mount_point"
  fi
}

# 7. The backups directory and the dumps in it. postgres/ and the volume's root belong to the
# database container's own user and are never touched.
box_own_backups() {
  local user="$1" mount_point="$2" changed
  if ! mountpoint -q "$mount_point"; then
    echo "$mount_point is not mounted; skipping (the first deploy creates backups/ once it is)"
    return 0
  fi
  install -d -m 0750 -o "$user" -g "$user" "$mount_point/backups"
  changed="$(find "$mount_point/backups" \( ! -user "$user" -o ! -group "$user" \) -print | wc -l)"
  find "$mount_point/backups" \( ! -user "$user" -o ! -group "$user" \) -exec chown -h "$user:$user" {} +
  echo "$mount_point/backups: 0750, $changed entries moved to $user"
}

# 8. The analytics user's only key: the CI key, forced to the wrapper.
box_write_authorized_keys() {
  local user="$1" public_key="$2" wrapper="$3" home keys line draft
  home="$(getent passwd "$user" | cut -d: -f6)"
  keys="$home/.ssh/authorized_keys"
  line="command=\"$wrapper\",no-port-forwarding,no-agent-forwarding,no-pty $public_key"
  install -d -m 0700 -o "$user" -g "$user" "$home/.ssh"
  if [ -f "$keys" ] && [ "$(cat "$keys")" = "$line" ] && [ "$(stat -c '%a %U %G' "$keys")" = "600 $user $user" ]; then
    echo "$keys holds exactly the forced-command line"
  else
    draft="$(mktemp)"
    printf '%s\n' "$line" > "$draft"
    install -m 0600 -o "$user" -g "$user" "$draft" "$keys"
    rm -f "$draft"
    echo "wrote $keys: one line, forced to $wrapper"
  fi
}

# 9. The relay's deploy user no longer carries the analytics CI key, so the relay repository's
# old analytics workflow cannot deploy any more. Every other line (the admin's own key, the
# relay's CI key) stays exactly as it was.
box_remove_relay_key_line() {
  local deploy_user="$1" wrapper="$2" home keys draft
  home="$(getent passwd "$deploy_user" | cut -d: -f6 || true)"
  keys="$home/.ssh/authorized_keys"
  if [ -z "$home" ] || [ ! -f "$keys" ]; then
    echo "no authorized_keys for $deploy_user; nothing to remove"
    return 0
  fi
  if ! grep -qF "$wrapper" "$keys"; then
    echo "$keys has no line for $wrapper"
    return 0
  fi
  draft="$(mktemp "$keys.XXXXXX")"
  grep -vF "$wrapper" "$keys" > "$draft" || true
  if ! grep -q '[^[:space:]]' "$draft"; then
    rm -f "$draft"
    echo "refusing: without the analytics line $keys would be empty, locking $deploy_user out" >&2
    return 1
  fi
  chown --reference="$keys" "$draft"
  chmod --reference="$keys" "$draft"
  grep -F "$wrapper" "$keys" | sed "s|^|removed from $keys: |"
  mv "$draft" "$keys"
}

attach_volume() {
  local attached_to server_id device
  if ! command -v hcloud >/dev/null 2>&1; then
    fail "$ANALYTICS_MOUNT is not mounted, and attaching $ANALYTICS_VOLUME_NAME needs the hcloud CLI"
  fi
  if ! hcloud volume describe "$ANALYTICS_VOLUME_NAME" >/dev/null 2>&1; then
    echo "no volume $ANALYTICS_VOLUME_NAME: analytics has no data disk yet (kangentic/README.md, \"First stand-up\", step 2). A deploy refuses to start until one is mounted."
    return 0
  fi
  # A volume's server carries only its ID (its name prints empty), so compare IDs.
  attached_to="$(hcloud volume describe "$ANALYTICS_VOLUME_NAME" -o format='{{if .Server}}{{.Server.ID}}{{end}}')"
  server_id="$(hcloud server describe "$ANALYTICS_HCLOUD_SERVER" -o format='{{.ID}}')"
  if [ -z "$attached_to" ]; then
    hcloud volume attach --server "$ANALYTICS_HCLOUD_SERVER" "$ANALYTICS_VOLUME_NAME"
    echo "attached $ANALYTICS_VOLUME_NAME to $ANALYTICS_HCLOUD_SERVER"
  elif [ "$attached_to" != "$server_id" ]; then
    echo "volume $ANALYTICS_VOLUME_NAME is attached to server $attached_to, not $ANALYTICS_HCLOUD_SERVER ($server_id); leaving it" >&2
    return 0
  else
    echo "$ANALYTICS_VOLUME_NAME is attached to $ANALYTICS_HCLOUD_SERVER"
  fi
  device="$(hcloud volume describe "$ANALYTICS_VOLUME_NAME" -o format='{{.LinuxDevice}}')"
  on_box box_mount_volume "$device" "$ANALYTICS_MOUNT"
}

main() {
  local public_key key_pattern unit_path unit_names=() local_sum remote_sum

  # Checked here, before the box is touched.
  [ -f "$wrapper_source" ] || fail "missing $wrapper_source"
  [ -f "$ANALYTICS_CI_PUBKEY_FILE" ] || fail "missing $ANALYTICS_CI_PUBKEY_FILE, the public half of the analytics CI key (kangentic/README.md, \"First stand-up\")"
  public_key="$(tr -d '\r' < "$ANALYTICS_CI_PUBKEY_FILE")"
  key_pattern='^(ssh-|ecdsa-|sk-)[A-Za-z0-9@.-]+ [A-Za-z0-9+/]+=*( [^"]*)?$'
  if [[ "$public_key" == *$'\n'* ]] || ! [[ "$public_key" =~ $key_pattern ]]; then
    fail "$ANALYTICS_CI_PUBKEY_FILE must hold exactly one OpenSSH public key line"
  fi
  for unit_path in "$stack_dir"/systemd/*.service "$stack_dir"/systemd/*.timer; do
    [ -f "$unit_path" ] || fail "no unit files under $stack_dir/systemd"
    unit_names+=("$(basename "$unit_path")")
  done
  # Step 5 fetches main after step 3 has already taken /opt/analytics from deploy, so a missing
  # main would stop the run half way: the old deploy path cut off, the new one not ready.
  git ls-remote --exit-code --heads "$ANALYTICS_REPO_URL" main >/dev/null \
    || fail "$ANALYTICS_REPO_URL has no main branch yet; push it first (the wrapper deploys only from origin's main)"
  ssh "$ANALYTICS_SSH_TARGET" "sudo -n true" || fail "$ANALYTICS_SSH_TARGET must be reachable over ssh, with passwordless sudo"

  step "1/9 the $analytics_user user"
  on_box box_ensure_user "$analytics_user"

  step "2/9 /etc/sudoers.d/$analytics_user"
  on_box box_write_sudoers "$analytics_user" "$analytics_root" "$ANALYTICS_MOUNT" "${unit_names[@]}"

  step "3/9 $analytics_root owned by $analytics_user (bin/ stays root's)"
  on_box box_own_analytics_root "$analytics_user" "$analytics_root"

  step "4/9 the deploy wrapper at $wrapper_path (root, 0755, from this checkout)"
  local_sum="$(tr -d '\r' < "$wrapper_source" | sha256sum | cut -c1-64)"
  remote_sum="$(ssh "$ANALYTICS_SSH_TARGET" "sudo sha256sum $wrapper_path 2>/dev/null || true" | cut -c1-64)"
  if [ "$local_sum" = "$remote_sum" ]; then
    echo "$wrapper_path matches this checkout"
  else
    # Carriage returns stripped: a Windows checkout's CRLF would turn the shebang into
    # /bin/sh\r and fail every deploy. Written through cat to a sibling file and moved into place,
    # because `install /dev/stdin` fails under sudo over ssh ("No such file or directory").
    tr -d '\r' < "$wrapper_source" | ssh "$ANALYTICS_SSH_TARGET" \
      "sudo sh -c 'cat > $wrapper_path.new && chown root:root $wrapper_path.new && chmod 0755 $wrapper_path.new && mv $wrapper_path.new $wrapper_path'"
    echo "installed $wrapper_path (sha256 $local_sum)"
  fi

  step "5/9 the clone at $analytics_root/src"
  on_box box_point_clone "$analytics_user" "$analytics_root/src" "$ANALYTICS_REPO_URL"

  step "6/9 the volume $ANALYTICS_VOLUME_NAME at $ANALYTICS_MOUNT (attached and mounted, never formatted)"
  if ssh "$ANALYTICS_SSH_TARGET" "mountpoint -q $(printf '%q' "$ANALYTICS_MOUNT")"; then
    echo "$ANALYTICS_MOUNT is mounted"
  else
    attach_volume
  fi

  step "7/9 $ANALYTICS_MOUNT/backups owned by $analytics_user"
  on_box box_own_backups "$analytics_user" "$ANALYTICS_MOUNT"

  step "8/9 the CI key in /home/$analytics_user/.ssh/authorized_keys"
  on_box box_write_authorized_keys "$analytics_user" "$public_key" "$wrapper_path"

  step "9/9 the analytics CI key off the $RELAY_DEPLOY_USER user"
  on_box box_remove_relay_key_line "$RELAY_DEPLOY_USER" "$wrapper_path"

  cat <<EOF

Done. Next (kangentic/README.md, "First stand-up"):
  - GitHub, Kangentic/analytics, environment \`analytics\`: DEPLOY_SSH_USER=$analytics_user.
  - Deploy now: run kangentic-deploy.yml, or push a kangentic-vX.Y.Z tag. Until a deploy from this
    repo installs its timers, any timer a relay-era deploy installed still runs as
    $RELAY_DEPLOY_USER, which can no longer read $analytics_root, so a backup due before then fails.
EOF
}

# Sourced (by a test that runs the box_* functions in a container), it only defines them.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  main "$@"
fi
