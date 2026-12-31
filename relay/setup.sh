#!/bin/bash

# Sets up a server of your own for the "notes from outside" of a Mirrorial mirror, and looks after it. README.md beside this file says
# what you need.
#
#   curl -fsSL https://raw.githubusercontent.com/fubl84/Mirrorial/main/relay/setup.sh | sudo bash -s -- notes.example.org
#
# Afterwards this file is there as the command `mirrorial-notes`: address, update, status, new-word, remove.
#
# How it works. Everything lies in /opt/mirrorial-notes-server:
#
#   versions/<version>-<letters>/relay      what was in the archive of the project
#   versions/<version>-<letters>/settings   the name, the word, and exactly which images run with it
#   now                                     leads to the version that runs. It changes only when a new one has answered well
#   data/, certificates/                    what the relay and Caddy keep. The only folders that they can write into
#   changing                                is there while a new version is tried, and names it. When the server starts and it is still
#                                           there, mirrorial-notes-recover.service goes back
#   failed, checked, images                 the version that did not work here, when an update was last looked for, and what was fetched
#
# The archive is signed. It is checked before it is unpacked, and then the setup.sh inside it does the rest (`take-over`). So a later
# version can bring steps that this one does not know. The words behind `take-over` have to stay as they are.
#
# Only for tests, and never on a real server: MIRRORIAL_NOTES_TEST=yes, together with
#   MIRRORIAL_NOTES_TEST_ARCHIVE       an archive on this computer, with its .sig beside it
#   MIRRORIAL_NOTES_TEST_KEY           another public key
#   MIRRORIAL_NOTES_TEST_CERTIFICATES  a line for the Caddyfile, for example `local_certs`

set -euo pipefail

PLACE=/opt/mirrorial-notes-server
COMMAND=/usr/local/bin/mirrorial-notes
UNITS=/etc/systemd/system
LOCK=/run/mirrorial-notes.lock
PROJECT=mirrorial-notes-server
RELEASE=https://github.com/fubl84/Mirrorial/releases/latest/download/mirrorial-relay.tar.gz
README=https://github.com/fubl84/Mirrorial/blob/main/relay/README.md
# The keys of the project, the same as in backend/src/updates/trust.js.
KEYS=(MCowBQYDK2VwAyEA0DCKDxpp06IB+RsesgM+53668/iBxltkQyZz1X+hows=)
PURPOSE='mirrorial-relay-v1' # stands in front of what is signed, so that a signature for something else is no good here
NODE=node:24-alpine
CADDY=caddy:2
RELAY_USER=8321
WEB_USER=8322
PATIENCE=60              # seconds until a version has to answer
FIRST_CERTIFICATE=180    # and until a new certificate has to be there

UNCHANGED="Nothing was changed."
UNDO=:   # what has to be done when it ends before its time
WORK=    # a folder for this run

say() { echo "$*"; }
stop() {
  echo >&2
  echo "STOP: $*" >&2
  if [[ $UNCHANGED ]]; then echo "$UNCHANGED" >&2; fi
  exit 1
}
at_the_end() {
  local code=$?
  trap - EXIT
  set +e
  $UNDO
  if [[ $WORK ]]; then rm -rf "$WORK"; fi
  exit "$code"
}

# ---------------------------------------------------------------- Looking at the server

is_test() { [[ ${MIRRORIAL_NOTES_TEST:-} == yes ]]; }

need_root() { [[ $(id -u) == 0 ]] || stop "This needs the rights of the administrator. Write \"sudo\" in front of the command."; }

# -> NAME
read_name() {
  NAME=${1,,}
  NAME=${NAME#https://}
  NAME=${NAME%/}
  local part='[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?'
  [[ ${#NAME} -ge 4 && ${#NAME} -le 253 && $NAME =~ ^($part\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])$ ]] ||
    stop "\"${1:0:100}\" is not a name for a server. It looks like notes.example.org, with letters from a to z, digits, dots and hyphens. A name with other letters has a form that begins with xn--, and your provider shows it to you."
  case $NAME in
    *.local | *.lan | *.home | *.internal | *.localhost | *.test | *.invalid | *.home.arpa | *.fritz.box)
      stop "$NAME is a name that only your own network knows. Phones outside cannot find it, and nobody gives out a certificate for it. You need a name of your own on the internet." ;;
  esac
}

look_at_system() {
  local id='' version='' like='' need=1500 free memory
  case $(uname -m) in
    x86_64 | aarch64 | arm64) ;;
    *) stop "This server has a processor of the kind $(uname -m). x86-64 or arm64 is needed." ;;
  esac
  if [[ -r /etc/os-release ]]; then
    # shellcheck source=/dev/null
    IFS='|' read -r id version like < <(. /etc/os-release && echo "${ID:-}|${VERSION_ID:-}|${ID_LIKE:-}")
  fi
  SYSTEM=$id
  IS_KNOWN=
  case $id in
    ubuntu) if [[ $(printf '22.04\n%s\n' "$version" | sort -V | head -n 1) == 22.04 ]]; then IS_KNOWN=yes; fi ;;
    debian) if [[ ${version%%.*} =~ ^[0-9]+$ && ${version%%.*} -ge 12 ]]; then IS_KNOWN=yes; fi ;;
  esac
  if [[ ! $IS_KNOWN ]]; then
    if ! docker compose version > /dev/null 2>&1; then
      stop "This server runs ${id:-an unknown system} ${version}${like:+ (like $like)}. The setup knows Ubuntu 22.04 and newer, and Debian 12 and newer. On others it goes on when Docker with \"docker compose\" is there already. How to install that: https://docs.docker.com/engine/install/"
    fi
    say "Note: this setup was not tried on $id $version. Docker is there, so it goes on."
  fi
  if has_docker; then need=700; fi
  free=$(df -Pm /opt /var/lib | awk 'NR > 1 { print $4 }' | sort -n | head -n 1)
  [[ $free -ge $need ]] || stop "Only $free MB are free on the disk of this server, and $need MB are needed."
  memory=$(awk '/^MemTotal:/ { print int($2 / 1024) }' /proc/meminfo)
  [[ $memory -ge 400 ]] || stop "This server has $memory MB of memory, and at least 512 MB are needed."
  memory=$(awk '/^(MemAvailable|SwapFree):/ { sum += $2 } END { print int(sum / 1024) }' /proc/meminfo)
  [[ $memory -ge 200 ]] || stop "Only $memory MB of memory are free on this server, and 200 MB are needed. Something else takes the rest."
  for each in openssl curl tar awk flock ss getent; do
    command -v "$each" > /dev/null || stop "The program \"$each\" is missing. On Debian and Ubuntu this brings all that is needed: apt-get install openssl curl tar iproute2 ca-certificates"
  done
  [[ $(openssl pkeyutl -help 2>&1) == *-rawin* ]] || stop "OpenSSL is too old on this server, so the signature of the program cannot be checked. Version 3 is needed."
}

is_private() { [[ $1 =~ ^(10|127|0)\.|^172\.(1[6-9]|2[0-9]|3[01])\.|^192\.168\.|^169\.254\.|^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\. ]]; }

# Whether the name leads to this server. A server often does not know its own public address, because the provider translates it. Then
# this can only say so.
look_at_name() {
  local own4 own6 found4 found6 each is_sure=
  own4=$(ip -4 -o addr show scope global 2> /dev/null | awk '{ sub(/\/.*/, "", $4); print $4 }')
  own6=$(ip -6 -o addr show scope global 2> /dev/null | awk '{ sub(/\/.*/, "", $4); if ($4 ~ /^[23]/) print $4 }')
  for each in $own4; do if ! is_private "$each"; then is_sure=yes; PUBLIC=${PUBLIC:-$each}; fi; done
  found4=$(getent ahostsv4 "$NAME" | awk '{ print $1 }' | sort -u || true)
  # `getent hosts` and not `ahostsv6`: the second does not tell of an IPv6 address when this server has none itself. Just that is the mistake.
  found6=$(getent hosts "$NAME" | awk '$1 ~ /:/ && $1 !~ /^::ffff:/ { print $1 }' | sort -u || true)

  if [[ ! $found4$found6 ]]; then
    stop "The name $NAME does not lead anywhere yet. Go to the place where you have your domain and make an entry of the type A for it, with the address ${PUBLIC:-of this server} as its value. It can take an hour until everybody knows it. Then run this command again."
  fi
  if [[ $found4$found6 =~ ^(127\.|::1$) ]]; then
    say "Note: this server has $NAME in its own list (/etc/hosts), so it cannot be checked from here whether the name leads to it."
    return 0
  fi
  if [[ ${SKIP_NAME_CHECK:-} ]]; then return 0; fi
  for each in $found6; do
    grep -qxF -- "$each" <<< "$own6" || stop "The name $NAME has an entry of the type AAAA with the address $each, and that is not this server. Many phones take this entry first and would never get here, and the certificate would not come either. Go to the place where you have your domain and delete the AAAA entry${own6:+, or change it to $(head -n 1 <<< "$own6")}. Then run this command again."
  done
  if [[ ! $is_sure ]]; then
    say "Note: this server does not know its public address, because it is behind a router or the network of the provider translates it. Look yourself whether $NAME leads to it: $(tr '\n' ' ' <<< "$found4")"
    return 0
  fi
  for each in $found4; do
    grep -qxF -- "$each" <<< "$own4" || stop "The name $NAME leads to $each, and this server is $PUBLIC. Go to the place where you have your domain and change the entry of the type A to $PUBLIC. If there is a switch for a proxy or for \"protection\" beside it, turn it off. It can take an hour until everybody knows it. Then run this command again.
If you are sure that $each comes out at this server, add --skip-name-check at the end of the command."
  done
  [[ $found4 ]] || say "Note: $NAME has no entry of the type A. Phones and mirrors without IPv6 cannot reach it."
}

has_docker() { command -v docker > /dev/null; }

look_at_docker() {
  has_docker || return 0
  if [[ $(readlink -f "$(command -v docker)") == *snap* ]]; then stop "Docker is here as a snap package. That one cannot read the folder $PLACE. Remove it, if you do not need it (snap remove docker), and run this command again."; fi
  if [[ $(docker --version 2> /dev/null) =~ [Pp]odman ]]; then stop "The command docker belongs to Podman here, and this setup needs Docker itself. $README says how to do it by hand."; fi
  docker version --format '{{.Server.Version}}' > /dev/null 2>&1 || stop "Docker is installed and does not answer. Try: sudo systemctl start docker"
}

# Who has a port. -> one line: "free", "ours", "container <id> <name>" or "program <name>"
who_has() {
  local id name project program
  if has_docker; then
    while read -r id name project; do
      if [[ $project == "$PROJECT" ]]; then echo ours; else echo "container $id $name"; fi
      return 0
    done < <(docker ps --filter "publish=$1/tcp" --format '{{.ID}} {{.Names}} {{.Label "com.docker.compose.project"}}')
  fi
  if [[ $(ss -ltnH "sport = :$1") ]]; then
    program=$(ss -ltnpH "sport = :$1" | sed -n 's/.*users:(("\([^"]*\)".*/\1/p' | head -n 1)
    echo "program ${program:-unknown}"
  else echo free; fi
}

is_traefik() { [[ $(docker inspect "$1" --format '{{.Config.Image}} {{.Path}} {{json .Args}}') =~ [Tt]raefik ]]; }

# The settings of a Traefik in one form, `entrypoints.web.address=:80`, from its file, its command line or its environment. Traefik takes
# the first of them that is there. The names that somebody has given keep their capital letters, except in the environment. -> nothing when it is a form that this does not read
settings_of_traefik() {
  local file args found=
  args=$(docker inspect "$1" --format '{{range .Args}}{{println .}}{{end}}' | sed -n 's/^--*//p')
  file=$(sed -n 's/^configfile=//Ip' <<< "$args" | head -n 1)
  for file in ${file:+"$file"} /etc/traefik/traefik.yml /etc/traefik/traefik.yaml /etc/traefik/traefik.toml; do
    if docker cp -L "$1:$file" - > "$WORK/traefik.tar" 2> /dev/null; then found=$file; break; fi
  done
  case $found in
    *.yml | *.yaml)
      tar -xOf "$WORK/traefik.tar" | awk '
        /^[ \t]*(#|$)/ { next }
        { sub(/[ \t]+#.*$/, ""); match($0, /^ */); deep = RLENGTH; line = substr($0, deep + 1) }
        line !~ /^["\047]?[A-Za-z0-9_.-]+["\047]?:/ { next }
        {
          key = line; sub(/:.*/, "", key); value = line; sub(/^[^:]*:[ \t]*/, "", value); gsub(/["\047\r]/, "", key); gsub(/["\047\r]/, "", value)
          while (count && depth[count] >= deep) count--
          depth[++count] = deep; name[count] = key
          path = name[1]; for (i = 2; i <= count; i++) path = path "." name[i]
          print path "=" value
        }' ;;
    '')
      if [[ $args ]]; then sed '/=/!s/$/=true/' <<< "$args"
      else docker inspect "$1" --format '{{range .Config.Env}}{{println .}}{{end}}' | sed -nE 's/^TRAEFIK_([^=]*)=/\L\1=/p' | sed -E ':a; s/^([^=]*)_/\1./; ta'; fi ;;
  esac
}

by_hand() { stop "$1 This setup does not guess here, and it does not touch what runs already. How to do it by hand: $README#by-hand"; }

# $1  the container. -> NOTES_TRAEFIK_*, VISIT_AT
look_at_traefik() {
  local id=$1 version says port80 port443 networks wanted count each
  version=$(docker exec "$id" traefik version 2> /dev/null | awk '/^ *Version:/ { print $2 }' || true)
  [[ $version && $(printf '3.2\n%s\n' "$version" | sort -V | head -n 1) == 3.2 ]] || by_hand "A Traefik of the version ${version:-unknown} has the ports 80 and 443. 3.2 or newer is needed, because older ones cannot leave the visitors of one name out of their log."
  says=$(settings_of_traefik "$id")
  grep -qiE '^providers\.docker[.=]' <<< "$says" || by_hand "The Traefik on this server does not take its sites from Docker, or its settings are in a form that this setup does not read."
  if grep -qiE '^providers\.docker\.constraints=.' <<< "$says"; then by_hand "The Traefik on this server takes only certain containers (providers.docker.constraints)."; fi

  port80=$(docker inspect "$id" --format '{{range $port, $to := .NetworkSettings.Ports}}{{range $to}}{{if eq .HostPort "80"}}{{println $port}}{{end}}{{end}}{{end}}' | sed -n 's,/tcp,,p' | sort -u)
  port443=$(docker inspect "$id" --format '{{range $port, $to := .NetworkSettings.Ports}}{{range $to}}{{if eq .HostPort "443"}}{{println $port}}{{end}}{{end}}{{end}}' | sed -n 's,/tcp,,p' | sort -u)
  entrypoint_at() { sed -nE "s/^entrypoints\.([^.=]+)\.address=[^:]*:$1(\/tcp)?\$/\1/Ip" <<< "$says" | sort -u; }
  NOTES_TRAEFIK_HTTP=$(entrypoint_at "$port80")
  NOTES_TRAEFIK_HTTPS=$(entrypoint_at "$port443")
  [[ $NOTES_TRAEFIK_HTTP =~ ^[A-Za-z0-9_-]+$ && $NOTES_TRAEFIK_HTTPS =~ ^[A-Za-z0-9_-]+$ ]] || by_hand "It is not clear which entry points of the Traefik on this server have the ports 80 and 443."

  # With more than one the other sites on this server show which one is good.
  NOTES_TRAEFIK_RESOLVER=$(sed -nE 's/^certificatesresolvers\.([^.=]+)[.=].*/\1/Ip' <<< "$says" | sort -u)
  if [[ $NOTES_TRAEFIK_RESOLVER == *$'\n'* ]]; then
    NOTES_TRAEFIK_RESOLVER=$(docker ps -q | xargs -r docker inspect --format '{{range $name, $value := .Config.Labels}}{{println $name $value}}{{end}}' | sed -nE 's/^traefik\.http\.routers\.[^.]+\.tls\.certresolver //Ip' | sort -u)
  fi
  [[ $NOTES_TRAEFIK_RESOLVER =~ ^[A-Za-z0-9_-]+$ ]] || by_hand "It is not clear from where the Traefik on this server gets its certificates (certificatesResolvers)."

  networks=$(docker inspect "$id" --format '{{range $name, $value := .NetworkSettings.Networks}}{{println $name}}{{end}}' | sed '/^$/d')
  wanted=$(sed -n 's/^providers\.docker\.network=//Ip' <<< "$says" | head -n 1)
  if [[ $wanted ]] && grep -qxF -- "$wanted" <<< "$networks"; then networks=$wanted; fi
  count=$(grep -c . <<< "$networks" || true)
  [[ $count == 1 && $networks != bridge && $networks != host ]] || by_hand "It is not clear over which Docker network the Traefik on this server reaches its sites. It is in: $(xargs <<< "$networks")."
  NOTES_TRAEFIK_NETWORK=$networks
  NOTES_TRAEFIK_SUBNETS=$(docker network inspect "$networks" --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}' | xargs)
  VISIT_AT=$(docker inspect "$id" --format '{{range $port, $to := .NetworkSettings.Ports}}{{range $to}}{{if eq .HostPort "443"}}{{println .HostIp}}{{end}}{{end}}{{end}}' | grep -E '^[0-9.]+$' | head -n 1 || true)
  if [[ ! $VISIT_AT || $VISIT_AT == 0.0.0.0 ]]; then VISIT_AT=127.0.0.1; fi

  each=$(docker ps --format '{{.Names}} {{.Label "com.docker.compose.project"}} {{.Labels}}' | grep -F "Host(\`$NAME\`)" | awk -v ours="$PROJECT" '$2 != ours { print $1; exit }' || true)
  [[ ! $each ]] || stop "The name $NAME belongs to the container $each on this server already. Take another name."
}

# -> NOTES_WAY, caddy or traefik. `$1` is the way of before, if there is one
look_at_ports() {
  local on80 on443
  on80=$(who_has 80)
  on443=$(who_has 443)
  if [[ $on80 =~ ^(free|ours)$ && $on443 =~ ^(free|ours)$ ]]; then
    # Its Traefik is away for the moment. Whoever took the ports now would keep it from coming back.
    [[ ${1:-} != traefik ]] || stop "The notes go through the Traefik on this server, and it does not run now. Start it first. If you do not want it any more: sudo mirrorial-notes remove, and then set up again."
    NOTES_WAY=caddy
    VISIT_AT=127.0.0.1
    return 0
  fi
  case $on443 in
    container*)
      local id
      read -r _ id _ <<< "$on443"
      if [[ $on80 == "$on443" ]] && is_traefik "$id"; then
        NOTES_WAY=traefik
        look_at_traefik "$id"
        return 0
      fi ;;
  esac
  local taken=()
  if [[ ! $on80 =~ ^(free|ours)$ ]]; then taken+=("80 by the $(sed -E 's/^container [^ ]+/container/' <<< "$on80")"); fi
  if [[ ! $on443 =~ ^(free|ours)$ ]]; then taken+=("443 by the $(sed -E 's/^container [^ ]+/container/' <<< "$on443")"); fi
  local list=${taken[0]}
  if [[ ${#taken[@]} == 2 ]]; then list="$list, and ${taken[1]}"; fi
  by_hand "Something on this server uses the ports that are needed: port $list. If you do not need it any more, remove it and run this command again."
}

look_at_place() {
  [[ ! -e $PLACE || -e $PLACE/versions || -e $PLACE/certificates ]] || stop "There is a folder $PLACE already, and it is not from this setup."
  [[ ! -e $COMMAND && ! -L $COMMAND ]] || [[ $(readlink "$COMMAND") == "$PLACE/"* ]] || stop "There is a command $COMMAND already, and it is not from this setup."
}

# ---------------------------------------------------------------- Docker

lines_for_docker() {
  cat << LINES

These are the lines from https://docs.docker.com/engine/install/$SYSTEM/ :

sudo apt update
sudo apt install ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/$SYSTEM/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/$SYSTEM
Suites: \$(. /etc/os-release && echo "\$VERSION_CODENAME")
Components: stable
Architectures: \$(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt update
sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
LINES
}

# The version that apt would install, or nothing.
offered() { LC_ALL=C apt-cache policy "$1" 2> /dev/null | sed -n 's/^ *Candidate: *\([0-9].*\)$/\1/p'; }

apt() { # never takes a package away, and restarts no other service
  DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1 apt-get -y -q --no-remove -o DPkg::Lock::Timeout=300 "$@" >> "$WORK/apt.log" 2>&1
}

install_docker() {
  local packages=() each compose='' lines tries
  if docker compose version > /dev/null 2>&1; then return 0; fi
  [[ $IS_KNOWN ]] || stop "\"docker compose\" is missing. How to install it: https://docs.docker.com/engine/install/"
  say "Looking for the packages of Docker ..."
  for tries in 1 2 3 4 5 6; do # a new server is often busy with its own updates for the first minutes
    if apt -o APT::Update::Error-Mode=any update; then break; fi
    # A foreign source of packages that is broken is no reason to stop here.
    [[ $tries != 6 || $(offered docker.io) ]] || { tail -n 5 "$WORK/apt.log" >&2; stop "The list of packages could not be fetched. The lines above say why."; }
    sleep 10
  done
  if ! has_docker; then
    packages+=(docker.io apparmor)
    if [[ $(offered docker-cli) ]]; then packages+=(docker-cli); fi # Debian 13 has the command itself in a package of its own
  fi
  for each in docker-compose-plugin docker-compose-v2 docker-compose; do # the last one is version 1 on older systems, which is no good here
    if [[ ! $compose && $(offered "$each") =~ ^([0-9]+:)?([2-9]|[1-9][0-9])\. ]]; then compose=$each; fi
  done
  if [[ ! $compose ]]; then
    lines=$(lines_for_docker)
    if ! command -v sudo > /dev/null; then lines=${lines//sudo /}; fi
    stop "The packages of ${SYSTEM^} have no \"docker compose\" that fits. Docker has packages of its own that do. Copy these lines into this window, all of them, and then run the command of before again.
$lines
"
  fi
  packages+=("$compose")
  say "Docker is missing. It keeps programs apart from the rest of the server, and is installed now"
  say "from the packages of ${SYSTEM^}: ${packages[*]}. That takes a minute or two."
  UNCHANGED="Docker may be half installed. Nothing else was changed."
  apt install --no-install-recommends "${packages[@]}" || { tail -n 15 "$WORK/apt.log" >&2; stop "Docker could not be installed. The lines above say why."; }
  UNCHANGED="Docker is installed now. Nothing else was changed."
  if command -v systemctl > /dev/null; then systemctl enable --now docker > /dev/null 2>&1 || true; fi
  for tries in 1 2 3 4 5 6 7 8 9 10; do
    if docker version > /dev/null 2>&1 && docker compose version > /dev/null 2>&1; then say "OK: Docker is installed."; return 0; fi
    sleep 2
  done
  stop "Docker is installed and does not start. Restart the server (sudo reboot) and run this command again."
}

# ---------------------------------------------------------------- The archive of the project

# $1  the archive, with its signature beside it
is_signed() {
  local key
  { printf '%s\n' "$PURPOSE"; cat "$1"; } > "$WORK/signed"
  for key in "${TRUSTED[@]}"; do
    printf -- '-----BEGIN PUBLIC KEY-----\n%s\n-----END PUBLIC KEY-----\n' "$key" > "$WORK/key.pem"
    if openssl pkeyutl -verify -pubin -inkey "$WORK/key.pem" -rawin -in "$WORK/signed" -sigfile "$1.sig" > /dev/null 2>&1; then return 0; fi
  done
  return 1
}

get() { curl --fail --silent --show-error --location --proto '=https' --retry 3 --connect-timeout 20 --max-time 600 --max-filesize 52428800 --output "$2" "$1"; }

# Fetches the newest version, checks it and unpacks it. -> NEW, its folder
fetch_version() {
  local archive=$WORK/mirrorial-relay.tar.gz version before
  TRUSTED=("${KEYS[@]}")
  if is_test && [[ ${MIRRORIAL_NOTES_TEST_KEY:-} ]]; then TRUSTED=("$MIRRORIAL_NOTES_TEST_KEY"); fi
  if is_test && [[ ${MIRRORIAL_NOTES_TEST_ARCHIVE:-} ]]; then
    say "TEST: the program comes from $MIRRORIAL_NOTES_TEST_ARCHIVE"
    cp "$MIRRORIAL_NOTES_TEST_ARCHIVE" "$archive"
    cp "$MIRRORIAL_NOTES_TEST_ARCHIVE.sig" "$archive.sig"
  else
    say "Fetching the newest version from GitHub ..."
    get "$RELEASE" "$archive" && get "$RELEASE.sig" "$archive.sig" || stop "The program could not be fetched from $RELEASE. The line above says why. Try it again in some minutes."
  fi
  is_signed "$archive" || stop "The signature of the program is wrong. It was not unpacked. When a new version is just coming out this can happen for some minutes, so try it again later. If it stays so, please report it: https://github.com/fubl84/Mirrorial/issues"
  version=$(tar -xzOf "$archive" mirrorial-relay/version)
  [[ $version =~ ^[0-9]{1,4}(\.[0-9]{1,4}){2}$ ]] || stop "The program does not say which version it is."
  before=$(version_of now)
  if [[ $before && $(printf '%s\n%s\n' "$version" "$before" | sort -V | tail -n 1) != "$version" ]]; then
    stop "Version $before runs here, and only the older $version is offered. An older one is never installed."
  fi
  install -d -m 755 "$PLACE" "$PLACE/versions"
  NEW=$(mktemp -d "$PLACE/versions/$version-XXXXXX")
  UNDO=drop_new
  chmod 755 "$NEW"
  mkdir "$NEW/relay"
  tar -xzf "$archive" -C "$NEW/relay" --strip-components=1 --no-same-owner --no-same-permissions || stop "The program could not be unpacked."
  chmod -R u=rwX,go=rX "$NEW/relay"
  sha256sum < "$archive" | cut -d ' ' -f 1 > "$NEW/archive"
  say "OK: version $version, signed by the project."
}

drop_new() { # that was only unpacked
  rm -rf "$NEW"
  rmdir "$PLACE/versions" "$PLACE" 2> /dev/null
}

version_of() { cat "$PLACE/$1/relay/version" 2> /dev/null || true; } # $1  `now`, or versions/<one>

# ---------------------------------------------------------------- Starting a version

# $1  the folder of the version, then what docker compose shall do
compose() {
  local folder=$1
  shift
  local way
  way=$(value_of "$folder" NOTES_WAY)
  docker compose --project-name "$PROJECT" --env-file "$folder/settings" --file "$folder/relay/own/compose.yml" --file "$folder/relay/own/compose.$way.yml" "$@"
}

value_of() { sed -n "s/^$2=//p" "$1/settings" 2> /dev/null || true; }
now() { readlink -e "$PLACE/now" 2> /dev/null || true; }

# The image under this name today, by its content. So the version that runs keeps its images, whatever the name leads to later.
image_of() {
  docker pull --quiet "$1" > /dev/null 2> "$WORK/pull" || docker image inspect "$1" > /dev/null 2>&1 || { cat "$WORK/pull" >&2; return 1; }
  docker image inspect "$1" --format '{{index .RepoDigests 0}}'
}

ask() {
  local options=(--silent --show-error --max-time 10 --noproxy '*' --resolve "$NAME:443:$VISIT_AT" --resolve "$NAME:80:$VISIT_AT")
  if [[ $(value_of "$1" NOTES_CERTIFICATES) ]]; then options+=(--insecure); fi # only in a test
  shift
  curl "${options[@]}" "$@" 2>&1
}

# Looks at version $1 as a visitor does. It goes straight to this server, so an entry for the name that is new does not matter, and
# the certificate has to be right all the same. -> WRONG, empty when all is well, IS_CERTIFICATE when that is what is missing, and IS_BUSY
# when the relay is there and has too many visitors. This one may count as the same visitor as the others.
visit() {
  local answer code=0
  WRONG=
  IS_CERTIFICATE=
  IS_BUSY=
  answer=$(ask "$1" --output "$WORK/page" --write-out '%{http_code}' "https://$NAME/") || code=$?
  case $code in
    0) ;;
    35 | 51 | 60) IS_CERTIFICATE=yes; WRONG="There is no certificate for $NAME yet."; return 1 ;;
    *) WRONG="The page does not answer: ${answer:0:300}"; return 1 ;;
  esac
  [[ $answer == 200 ]] && cmp -s "$WORK/page" "$1/relay/dist/index.html" || { WRONG="Under https://$NAME/ there is something else than the page for the phones (answer $answer)."; return 1; }
  answer=$(ask "$1" --data '{}' --header 'Content-Type: application/json' "https://$NAME/1/hello") || true
  if [[ $answer == *'"too_many"'* ]]; then IS_BUSY=yes; WRONG="Very many visitors are asking at the moment. Look again in some minutes."; return 1; fi
  [[ $answer == *'"question"'* ]] || { WRONG="The relay does not answer.${answer:+ It says: ${answer:0:300}}"; return 1; }
  answer=$(ask "$1" --data '{}' --header 'Content-Type: application/json' "https://$NAME/1/phones") || true
  if [[ $answer == *'"too_many"'* ]]; then IS_BUSY=yes; WRONG="Very many visitors are asking at the moment. Look again in some minutes."; return 1; fi
  [[ $answer == *'"refused"'* ]] || { WRONG="The relay does not turn a stranger away: ${answer:0:300}"; return 1; }
  answer=$(ask "$1" --output /dev/null --write-out '%{redirect_url}' "http://$NAME/") || true
  [[ $answer == "https://$NAME"[:/]* ]] || { WRONG="http://$NAME/ does not lead to https."; return 1; }
}

# $1 the version, $2 how many seconds the certificate may take
wait_until_good() {
  local start=$SECONDS since=$SECONDS
  until visit "$1"; do
    if [[ $IS_CERTIFICATE ]]; then
      since=$SECONDS
      if ((SECONDS - start >= $2)); then return 1; fi
    elif ((SECONDS - since >= PATIENCE)); then
      [[ $IS_BUSY ]] # the relay answers, and that is what counts here
      return
    fi
    sleep 2
  done
}

why_no_certificate() {
  local said=
  if [[ $NOTES_WAY == caddy ]]; then said=$(compose "$1" logs --no-log-prefix mirrorial-notes-web 2> /dev/null | grep -o '"detail":"[^"]*"' | tail -n 1 | cut -d '"' -f 4 || true); fi
  cat << WHY

There is no certificate for $NAME yet. It comes by itself as soon as the server can be reached from
the internet. The reason is nearly always one of the first two:

1. The name leads somewhere else. Look at the entries of the types A and AAAA at the place where you
   have your domain. They have to be the addresses of this server.
2. A firewall is in the way. Many providers have one of their own on their website, beside the server.
   It has to let the ports 80 and 443 (TCP) in. With a server at home your router has to pass both on.
3. There were too many already. One name gets only a few certificates in a week, so when you have set up
   and removed this several times, leave it as it is now and wait. The certificate then comes by itself.
WHY
  if [[ $said ]]; then printf '\nThe office for the certificates says: %s\n' "$said"; fi
  if [[ $NOTES_WAY == traefik ]]; then printf '\nThe certificate comes from the Traefik on this server. Its log says more.\n'; fi
}

# ---------------------------------------------------------------- What the setup.sh of the new version does

# Whether Docker can pass IPv6 on with the address of the visitor. Older ones need an address range that somebody has to choose. And with it
# Docker makes a router of the server. One whose kernel learns its own way out from the network would then forget it.
can_ipv6() {
  local out
  [[ $(docker version --format '{{.Server.Version}}' | cut -d . -f 1) -ge 27 ]] || return 1
  out=$(ip -6 route show default 2> /dev/null | sed -n 's/.* dev \([^ ]*\).*/\1/p' | head -n 1)
  [[ $out && $(cat "/proc/sys/net/ipv6/conf/$out/accept_ra") != 1 ]]
}

write_settings() {
  local node caddy ipv6=false word gate old=$1
  say "Fetching Node.js and Caddy, the two programs that run it ..."
  node=$(image_of "$NODE") && caddy=$(image_of "$CADDY") || stop "The images $NODE and $CADDY could not be fetched from Docker Hub. The line above says why. Try it again later."
  word=$(value_of "$old" NOTES_WORD)
  gate=$(value_of "$old" NOTES_GATE)
  if [[ $old ]]; then ipv6=$(value_of "$old" NOTES_IPV6); elif can_ipv6; then ipv6=true; fi
  (
    umask 077
    {
      echo "# Made by mirrorial-notes. NOTES_WORD is a secret."
      echo "NOTES_NAME=$NAME"
      echo "NOTES_WAY=$NOTES_WAY"
      echo "NOTES_HOME=$PLACE"
      echo "NOTES_WORD=${word:-$(openssl rand -hex 16)}"
      echo "NOTES_GATE=${gate:-$(openssl rand -hex 16)}"
      echo "NOTES_NODE_IMAGE=$node"
      echo "NOTES_CADDY_IMAGE=$caddy"
      echo "NOTES_IPV6=$ipv6"
      if [[ $NOTES_WAY == traefik ]]; then
        echo "NOTES_TRAEFIK_NETWORK=$NOTES_TRAEFIK_NETWORK"
        echo "NOTES_TRAEFIK_SUBNETS=$NOTES_TRAEFIK_SUBNETS"
        echo "NOTES_TRAEFIK_HTTP=$NOTES_TRAEFIK_HTTP"
        echo "NOTES_TRAEFIK_HTTPS=$NOTES_TRAEFIK_HTTPS"
        echo "NOTES_TRAEFIK_RESOLVER=$NOTES_TRAEFIK_RESOLVER"
      fi
      if is_test && [[ ${MIRRORIAL_NOTES_TEST_CERTIFICATES:-} ]]; then echo "NOTES_CERTIFICATES=$MIRRORIAL_NOTES_TEST_CERTIFICATES"; fi
    } > "$NEW/settings"
  )
}

# Archive and settings of a version. Two with the same are the same.
sum_of() { cat "$1/archive" "$1/settings" 2> /dev/null | sha256sum | cut -d ' ' -f 1; }

start() { compose "$1" up --detach --remove-orphans --quiet-pull > "$WORK/up" 2>&1; }

# To the version of before, with the data of before. The file `changing` stays until that one answers, so whoever comes next tries again.
go_back() {
  UNDO=:
  say "${1:-The new version does not work here.} Going back to $(cat "$OLD/relay/version") ..."
  sum_of "$NEW" > "$PLACE/failed"
  compose "$NEW" stop > /dev/null 2>&1 || true
  if [[ -d $NEW/data-before ]]; then
    rm -rf "$PLACE/data"
    mv "$NEW/data-before" "$PLACE/data"
  fi
  start "$OLD" || cat "$WORK/up" >&2
  NAME=$(value_of "$OLD" NOTES_NAME)
  if wait_until_good "$OLD" "$PATIENCE"; then 
    say "OK: the version of before runs again."
    rm -rf "$NEW" "$PLACE/changing"
  else say "PROBLEM: the version of before does not answer either. $WRONG"; fi
  forget_images
}

# The server went off in the middle of an update. Docker then starts what it had last, and that may be a version that does not work.
finish_cut_off_update() {
  local name=${NAME:-}
  [[ -e $PLACE/changing ]] || return 0
  NEW=$(cat "$PLACE/changing")
  OLD=$(now)
  if [[ $NEW == "$PLACE"/versions/* && -d $NEW && $OLD && $NEW != "$OLD" ]]; then
    look_at_ports "$(value_of "$OLD" NOTES_WAY)"
    go_back "The last update was cut off."
    rm -f "$PLACE/failed" # it was not the fault of the version
  else rm -rf "$PLACE/changing" ${OLD:+"$OLD/data-before"}; fi
  NAME=$name
}
take_new_away() { # when there was none before
  UNDO=:
  compose "$NEW" down > /dev/null 2>&1 || true
  rm -rf "$PLACE"/{versions,data,images,checked}
  # There are only a few certificates in a week for one name, so the next try takes this one.
  if [[ ! -d $PLACE/certificates/caddy/certificates ]]; then rm -rf "$PLACE"; fi
}

forget_old_ones() {
  local each
  for each in "$PLACE"/versions/*; do if [[ $each != "$(now)" ]]; then rm -rf "$each"; fi; done
  forget_images
}

# Takes away the images that an update has brought and nothing here needs any more. The newest ones stay, for the next try.
forget_images() {
  local each keep
  keep=$(
    value_of "$(now)" NOTES_NODE_IMAGE
    value_of "$(now)" NOTES_CADDY_IMAGE
    docker image inspect "$NODE" "$CADDY" --format '{{index .RepoDigests 0}}' 2> /dev/null
  ) || true
  touch "$PLACE/images"
  while read -r each; do
    if ! grep -qxF -- "$each" <<< "$keep"; then docker image rm "$each" > /dev/null 2>&1 || true; fi
  done < "$PLACE/images"
  sort -u <<< "$keep" > "$PLACE/images"
}

install_command() {
  local is_first='' is_recover_new=''
  ln -sfn "$PLACE/now/relay/setup.sh" "$COMMAND"
  chmod 755 "$PLACE/now/relay/setup.sh"
  if ! command -v systemctl > /dev/null; then say "Note: there is no systemd on this server, so updates do not come by themselves."; return 0; fi
  [[ -e $UNITS/mirrorial-notes.timer ]] || is_first=yes
  [[ -e $UNITS/mirrorial-notes-recover.service ]] || is_recover_new=yes
  install -m 644 "$PLACE/now/relay/own/mirrorial-notes.service" "$PLACE/now/relay/own/mirrorial-notes.timer" "$PLACE/now/relay/own/mirrorial-notes-recover.service" "$UNITS/"
  systemctl daemon-reload
  if [[ $is_recover_new ]]; then systemctl enable --quiet mirrorial-notes-recover.service; fi
  if [[ $is_first ]]; then systemctl enable --quiet --now mirrorial-notes.timer; fi # who has switched it off later wants it so
}

# $1  the folder of the new version   $2  setup, update or timer   $3  the name
take_over() {
  local kind=$2 was_good='' seconds=$PATIENCE
  NEW=$1
  UNDO=drop_new
  [[ $NEW == "$PLACE"/versions/* && -d $NEW/relay ]] || stop "This is no version of the program."
  read_name "$3"
  OLD=$(now)
  if [[ $OLD ]]; then UNCHANGED="What ran before runs on."; else UNCHANGED="The server for the notes was not set up."; fi
  look_at_ports "$(value_of "$OLD" NOTES_WAY)"
  if [[ $OLD && $kind != setup && $(value_of "$OLD" NOTES_WAY) != "$NOTES_WAY" ]]; then stop "Something else has the ports 80 and 443 since the setup. Run the command of the setup again."; fi
  write_settings "$OLD"

  if [[ $kind == timer && $(find "$PLACE/failed" -mtime -28 2> /dev/null) && $(sum_of "$NEW") == "$(cat "$PLACE/failed" 2> /dev/null)" ]]; then say "This version did not work here before. Waiting for the next one."; return 0; fi
  if [[ $OLD && $(sum_of "$NEW") == "$(sum_of "$OLD")" ]]; then
    rm -rf "$NEW"
    UNDO=:
    NEW=$OLD
    say "Version $(version_of now) is the newest, and it is here already."
    start "$NEW" || { cat "$WORK/up" >&2; stop "It could not be started. The lines above say why."; }
    wait_until_good "$NEW" "$PATIENCE" || true
    forget_old_ones # of an update that was cut off by a power failure
  else
    install -d -m 700 -o $RELAY_USER -g $RELAY_USER "$PLACE/data"
    install -d -m 700 -o $WEB_USER -g $WEB_USER "$PLACE/certificates"
    UNCHANGED=
    { value_of "$NEW" NOTES_NODE_IMAGE; value_of "$NEW" NOTES_CADDY_IMAGE; } >> "$PLACE/images"
    if [[ $OLD ]]; then
      NAME=$(value_of "$OLD" NOTES_NAME)
      if visit "$OLD" || [[ $IS_BUSY ]]; then was_good=yes; fi
      read_name "$3"
      if [[ $(version_of now) == "$(cat "$NEW/relay/version")" ]]; then say "Starting version $(version_of now) anew ..."
      else say "Changing from version $(version_of now) to $(cat "$NEW/relay/version") ..."; fi
      echo "$NEW" > "$PLACE/changing"
      UNDO=go_back
      # The relay stands still for a moment, so that the copy is whole.
      compose "$OLD" pause relay > /dev/null 2>&1 || true
      cp -a "$PLACE/data" "$NEW/data-copy"
      mv "$NEW/data-copy" "$NEW/data-before"
      compose "$OLD" unpause relay > /dev/null 2>&1 || true
      sync # otherwise a power failure can leave these files behind empty
      [[ $NAME == "$(value_of "$OLD" NOTES_NAME)" ]] || seconds=$FIRST_CERTIFICATE
    else
      say "Starting it, and waiting for the certificate. That takes up to three minutes ..."
      UNDO=take_new_away
      seconds=$FIRST_CERTIFICATE
    fi
    start "$NEW" || { cat "$WORK/up" >&2; stop "It could not be started. The lines above say why."; }
    if ! wait_until_good "$NEW" "$seconds"; then
      # Without a certificate nothing is broken here, it is only not there yet. But who had one keeps what worked.
      if [[ $was_good || ! $IS_CERTIFICATE ]]; then
        if [[ $IS_CERTIFICATE ]]; then why_no_certificate "$NEW"
        elif [[ $WRONG == *relay* ]]; then compose "$NEW" logs --tail 10 relay >&2
        else compose "$NEW" logs --tail 5 mirrorial-notes-web >&2; fi
        stop "$WRONG"
      fi
    fi
    ln -sfn "$NEW" "$PLACE/now.new"
    mv -T "$PLACE/now.new" "$PLACE/now"
    sync
    UNDO=:
    rm -rf "$NEW/data-before" "$PLACE/failed" "$PLACE/changing"
    forget_old_ones
  fi
  touch "$PLACE/checked"
  install_command

  if [[ $WRONG ]]; then
    if [[ $IS_CERTIFICATE ]]; then
      why_no_certificate "$NEW"
      printf '\nThe rest is ready, and it goes on trying. When you have changed something, wait some minutes and look with\n\n  sudo mirrorial-notes status\n\nAs soon as it works, this shows the address for your mirror:\n\n  sudo mirrorial-notes address\n\n'
      exit 1
    fi
    [[ $IS_BUSY ]] || { say "PROBLEM: $WRONG"; exit 1; }
    say "OK: the page is there, and the relay answers. $WRONG"
  else say "OK: the page is there, the relay answers, and strangers are turned away."; fi
  if [[ $kind == setup ]]; then
    show_address
    say ""
    say "Updates come by themselves once a week. \"sudo mirrorial-notes\" shows what else you can do."
  else say "Version $(version_of now) runs."; fi
}

# ---------------------------------------------------------------- The commands

setup() {
  local name=${1:-}
  shift
  for each in "$@"; do
    [[ $each == --skip-name-check ]] || stop "\"$each\" is not known here."
    SKIP_NAME_CHECK=yes
  done
  read_name "$name"
  need_root
  say "Looking at this server ..."
  look_at_place
  look_at_system
  look_at_name
  look_at_docker
  look_at_ports "$(value_of "$(now)" NOTES_WAY)"
  say "OK: this server fits."
  if [[ $NOTES_WAY == traefik ]]; then say "OK: there is a Traefik already. The notes go through it, and it stays as it is."; fi
  install_docker
  finish_cut_off_update
  fetch_version
  hand_over setup "$NAME"
}

hand_over() { # to the setup.sh of the version that was just unpacked
  rm -rf "$WORK"
  exec bash "$NEW/relay/setup.sh" take-over "$NEW" "$@"
}

need_setup() {
  need_root
  [[ -f $PLACE/now/settings || ! -e $PLACE/versions ]] || stop "The setup was cut off here before it was ready. Run the command of the setup again. After that everything else works too."
  [[ -f $PLACE/now/settings ]] || stop "The server for the notes is not set up here yet. How to do that: $README"
  NAME=$(value_of "$PLACE/now" NOTES_NAME)
}

update() {
  local kind=update free
  if [[ ${1:-} == --by-timer ]]; then kind=timer; fi
  need_setup
  look_at_docker
  free=$(df -Pm "$PLACE" /var/lib | awk 'NR > 1 { print $4 }' | sort -n | head -n 1)
  [[ $free -ge 500 ]] || stop "Only $free MB are free on the disk of this server, and an update needs 500 MB."
  finish_cut_off_update
  fetch_version
  touch "$PLACE/checked"
  hand_over "$kind" "$NAME"
}

show_address() {
  cat << ADDRESS

The address for your mirror:

  https://$NAME/#$(value_of "$PLACE/now" NOTES_WORD)

Open the settings page of your mirror, go to System > Notes from outside, and paste the whole line there.
Everybody with this address can use your server for a mirror, so show it to nobody else. The phones do not
need it, they get a code from the mirror. "sudo mirrorial-notes address" shows it again.
ADDRESS
}

recover() { # mirrorial-notes-recover.service calls this when the server starts
  need_setup
  look_at_docker
  finish_cut_off_update
  [[ ! -e $PLACE/changing ]]
}

status() {
  local folder end
  need_setup
  look_at_docker
  folder=$(now)
  look_at_ports "$(value_of "$folder" NOTES_WAY)"
  say "Name:         $NAME"
  say "Version:      $(version_of now)"
  if visit "$folder"; then say "Works:        yes. The page is there, the relay answers, and strangers are turned away"
  elif [[ $IS_BUSY ]]; then say "Works:        yes, but not for everybody. $WRONG"
  else say "Works:        NO. $WRONG"; fi
  end=$(openssl s_client -connect "$VISIT_AT:443" -servername "$NAME" < /dev/null 2> /dev/null | openssl x509 -noout -enddate 2> /dev/null | cut -d = -f 2 || true)
  if [[ $end && ! $IS_CERTIFICATE ]]; then say "Certificate:  good until $end. It is renewed by itself"; else say "Certificate:  none yet"; fi
  if systemctl is-active --quiet mirrorial-notes.timer 2> /dev/null; then 
    say "Updates:      by themselves, once a week"
    if [[ ! $(find "$PLACE/checked" -mtime -15 2> /dev/null) ]]; then say "              PROBLEM: there was no good answer for two weeks. This says why: sudo mirrorial-notes update"; fi
  else say "Updates:      only with \"sudo mirrorial-notes update\""; fi
  if [[ -f $PLACE/failed ]]; then say "              The last one did not work here, so the version of before runs on"; fi
  if [[ $IS_CERTIFICATE ]]; then why_no_certificate "$folder"
  elif [[ $WRONG && ! $IS_BUSY ]]; then printf '\nThis starts it again: sudo mirrorial-notes update\n'; fi
  [[ ! $WRONG || $IS_BUSY ]]
}

new_word() {
  local folder word line
  need_setup
  look_at_docker
  folder=$(now)
  UNCHANGED=
  word=$(openssl rand -hex 16)
  # Not with sed: everybody on this server can read what a program was started with.
  (umask 077; while IFS= read -r line; do if [[ $line == NOTES_WORD=* ]]; then line=NOTES_WORD=$word; fi; printf '%s\n' "$line"; done < "$folder/settings" > "$folder/settings.new")
  mv "$folder/settings.new" "$folder/settings"
  start "$folder" || { cat "$WORK/up" >&2; stop "The relay could not be started again. The lines above say why."; }
  say "There is a new word. A mirror with the old one gets no notes any more until you give it this address."
  say "The phones stay."
  show_address
}

remove() {
  local answer=
  need_setup
  look_at_docker
  if [[ ${1:-} != --yes ]]; then
    say "This removes the server for the notes of $NAME: its two containers, its certificate, its weekly update"
    say "and all in $PLACE. Notes that no mirror has fetched yet are lost."
    say "Docker and everything else on this server stay."
    printf 'Write "remove" to do it: '
    { read -r answer < /dev/tty; } 2> /dev/null || stop "Nobody can answer here. Add --yes if you are sure."
    [[ $answer == remove ]] || stop "It stays."
  fi
  UNCHANGED=
  compose "$(now)" down --remove-orphans > "$WORK/up" 2>&1 || { cat "$WORK/up" >&2; stop "The containers could not be removed. The lines above say why."; }
  if command -v systemctl > /dev/null; then systemctl disable --quiet --now mirrorial-notes.timer mirrorial-notes-recover.service 2> /dev/null || true; fi
  rm -f "$UNITS/mirrorial-notes.service" "$UNITS/mirrorial-notes.timer" "$UNITS/mirrorial-notes-recover.service" "$COMMAND"
  if command -v systemctl > /dev/null; then systemctl daemon-reload; fi
  rm -rf "$PLACE" "$LOCK"
  say "Removed. At the mirror, switch off System > Notes from outside. If nothing else on this server uses Docker,"
  say "\"docker image prune --all\" frees the space of the images."
}

help() {
  cat << HELP
Your own server for the "notes from outside" of a Mirrorial mirror.

  mirrorial-notes address     shows the address for the mirror again
  mirrorial-notes status      looks whether everything works
  mirrorial-notes update      brings the newest version now. It comes by itself once a week too
  mirrorial-notes new-word    makes a new word, for example when the address got to somebody else
  mirrorial-notes remove      takes all of it away again

To set it up, give the name of the server: setup.sh notes.example.org
More: $README
HELP
}

main() {
  local what=${1:-help}
  unset "${!NOTES_@}" # docker compose would take these from outside before the ones in the settings
  trap at_the_end EXIT
  umask 022
  WORK=$(mktemp -d)
  case $what in
    help | -h | --help) help; return 0 ;;
    take-over) shift; take_over "$@"; return ;; # the one who hands over has the lock
  esac
  if [[ $(id -u) == 0 ]]; then
    exec 9> "$LOCK"
    flock --nonblock 9 || stop "mirrorial-notes runs already, perhaps its weekly update. Try again in some minutes."
  fi
  case $what in
    address) need_setup; show_address ;;
    status) status ;;
    update) shift; update "$@" ;;
    new-word) new_word ;;
    recover) recover ;;
    remove) shift; remove "$@" ;;
    *) setup "$@" ;;
  esac
}

# In brackets and on the last line: a download that was cut off does nothing at all.
{ main "$@"; exit; }
