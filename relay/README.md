# The server for notes from outside

A phone that is not at home cannot reach the mirror. So it leaves its note on a small server on the internet, encrypted, and the mirror fetches it there. The mirror opens the connection itself, so you change nothing in the router at home.

This is a server of your own, or one of somebody you trust. There is none that everybody shares. If somebody has given you an address already, you need nothing from this page: enter it at the mirror under **System > Notes from outside**.

## The easy way

### What you need

- **A small server on the internet** with Ubuntu 22.04 or newer, or Debian 12 or newer. The smallest one that a provider rents out is enough: 1 GB of memory and 10 GB of disk. It has a public address of its own.
- **A name for it**, for example `notes.example.org`. If you have a domain, make an entry of the type **A** for the name `notes` there, with the address of your server as its value. If your server has an IPv6 address too, you can add an entry of the type **AAAA** with that one. Otherwise there must be no AAAA entry for this name. If you have no domain yet, many providers of servers sell them too.
- **The ports 80 and 443 open.** Many providers have a firewall on their website, beside the server. Let TCP on these two ports in.

### Set it up

Log in to your server. On Windows, macOS and Linux this works in the program *Terminal*, with the address that your provider shows you:

```bash
ssh root@203.0.113.5
```

Then paste this line there, with your own name at the end. The card under **System > Notes from outside** has it ready with your name in it.

```bash
curl -fsSL https://raw.githubusercontent.com/fubl84/Mirrorial/main/relay/setup.sh | sudo bash -s -- notes.example.org
```

It looks at the server first. When something does not fit, it says what is wrong and what you can do, and changes nothing. After that it takes a few minutes. If the server says that it does not know `sudo`, leave that word out. If it does not know `curl`, run `apt-get update && apt-get install -y curl` first.

On Debian 12 it stops once and shows you some lines, because this system has no fitting package of Docker. Copy these lines into the same window and then run the command again.

At the end it shows the address for your mirror:

```text
https://notes.example.org/#772f1039a43b6e172c6dfb18f87154f1
```

Paste all of it at the mirror under **System > Notes from outside**. The part behind the `#` is the word of your server. Whoever has it can use your server for a mirror too, so keep it to yourself. The phones do not need it, because they get a code from the mirror.

### Afterwards

Log in to the server again for these commands.

| Command | What it does |
|---|---|
| `sudo mirrorial-notes address` | Shows the address for the mirror again |
| `sudo mirrorial-notes status` | Looks whether everything works |
| `sudo mirrorial-notes update` | Brings the newest version now |
| `sudo mirrorial-notes new-word` | Makes a new word, for example when somebody has seen the address. Every mirror then needs the new address. The phones stay |
| `sudo mirrorial-notes remove` | Takes all of it away again, after asking. Docker stays |

**Updates of this program come by themselves**, once a week in the night to Sunday. Each one is signed by the project, and the server checks that before it unpacks anything. It never takes an older version. If a new one does not work on your server, the one of before comes back, also after a power failure in the middle. If there was no good answer from GitHub for two weeks, `sudo mirrorial-notes status` says so. To switch this off: `sudo systemctl disable --now mirrorial-notes.timer`.

**The rest of the server is yours to look after.** Ubuntu usually installs its security updates by itself. On Debian this switches it on: `sudo apt-get install unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades`. Restart the server now and then, for example once a month. Everything comes back by itself.

**Removing.** Switch off **System > Notes from outside** at the mirror first. Then the server deletes everything about it at once, and the mirror can say that this was done. After that run `sudo mirrorial-notes remove`.

**Moving to another server.** There is nothing to copy. Let the name point at the new server, run the command of the setup there, and enter the address that it shows at the mirror. The new server has another word, and the phones stay. Then run `sudo mirrorial-notes remove` on the old one. With another name every phone has to be added again, because its page comes from the server.

### When the certificate does not come

The server gets a certificate for https by itself. The setup waits three minutes for it. If it is not there then, nearly always the name leads somewhere else, or a firewall keeps the ports 80 and 443 closed. The server goes on trying. One name gets only a few certificates in a week. So when you have set up and removed it several times, leave it as it is and wait, and do not start over again. When you have changed something, wait some minutes and run `sudo mirrorial-notes status`.

### If the server does other things already

The setup never stops or changes a program that is not its own. If a Traefik runs there in Docker, the notes go through it, and Traefik stays as it is. If another program has the ports 80 and 443, for example nginx, or if it is not clear how your Traefik is set up, the setup stops. Then you can do it [by hand](#by-hand).

## What you should know about it

**The words are encrypted.** The phone encrypts a note, and only the mirror can open it. The server deletes a note as soon as the mirror has it, or when its time is over. It sees when somebody writes, from which phone (as a random number) and until when the note stands. It also sees the internet addresses of the mirror and the phones. They are only in its memory and are written down nowhere.

**Whoever controls the server can still read along**, if they want to. The page on which you write comes from this server. Somebody who changes that page can read what is typed on it. That is why the server should be yours or belong to somebody you trust. Never send passwords this way.

You can find out whether a server gives out the page of this project. Run this on another computer with Node.js 24 or newer, in the folder of Mirrorial and in the same version as the server:

```bash
(cd backend && npm ci)
(cd remote_ui && npm ci && npm run build:phone)
cd relay && node compare.js https://notes.example.org
```

It finds a page that was changed for everybody. It does not find one that only some visitors get.

**It comes without any guarantee**, like all of Mirrorial. See the [licence](../LICENSE).

## By hand

This is for somebody who runs a server already and knows its web server. There are two parts under one name:

- **The page** on which a phone writes. These are only files, in `dist/`. Your web server gives them out.
- **The relay**, a small program for Node.js 24 or newer. It needs no packages, keeps everything in one SQLite file, and answers only at `/1/`.

The relay must not be able to change the page. In both examples the files belong to somebody else, and the relay may only read them.

### 1. Get it

This fetches the newest version with the finished page, and checks its signature. It has to say `Signature Verified Successfully`.

```bash
curl -fLO https://github.com/fubl84/Mirrorial/releases/latest/download/mirrorial-relay.tar.gz
curl -fLO https://github.com/fubl84/Mirrorial/releases/latest/download/mirrorial-relay.tar.gz.sig
printf -- '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA0DCKDxpp06IB+RsesgM+53668/iBxltkQyZz1X+hows=\n-----END PUBLIC KEY-----\n' > mirrorial.pem
(echo mirrorial-relay-v1; cat mirrorial-relay.tar.gz) > signed
openssl pkeyutl -verify -pubin -inkey mirrorial.pem -rawin -in signed -sigfile mirrorial-relay.tar.gz.sig &&
tar -xzf mirrorial-relay.tar.gz
```

The folder `mirrorial-relay` has everything. To build it yourself, take the folder `relay/` of the project after `npm run build:phone` in `remote_ui/`.

### 2a. With Traefik and containers

`server/compose.yml` starts two containers: the relay, and a small nginx for the page. Neither has a port on the server. Traefik reaches them over a Docker network that has the name `web` here. Change it if yours is called otherwise.

```bash
cd mirrorial-relay/server
printf 'MIRRORIAL_RELAY_WORD=%s\n' "$(openssl rand -hex 16)" > .env
printf 'MIRRORIAL_RELAY_GATE=%s\n' "$(openssl rand -hex 16)" >> .env
printf 'MIRRORIAL_RELAY_PROXIES=%s\n' "$(docker network inspect web --format '{{(index .IPAM.Config 0).Subnet}}')" >> .env
chmod 600 .env
docker compose up -d
```

Then write three things into `server/traefik/notes.yml`: your name, the name of your `certResolver`, and the value of `MIRRORIAL_RELAY_GATE` from `.env`. Copy the file into the folder that the file provider of Traefik watches. Traefik takes it up without a new start.

- Traefik 3.2 or newer is needed, because older ones cannot leave the access log out for one name. The example was tried with 3.8.
- `MIRRORIAL_RELAY_GATE` keeps the other containers of this network out. Traefik adds it to every question, and the relay answers 404 to a question without it. If it stands in `.env` and not in `notes.yml`, no mirror gets through, and the card at the mirror says that the server does not answer.
- Whoever can read the API of your Traefik sees the gate there, so do not leave it open to other containers (`--api.insecure`).
- `MIRRORIAL_RELAY_PROXIES` says whose `X-Forwarded-For` counts. Traefik replaces what a visitor writes there.
- A mirror waits up to 290 seconds for an answer. Traefik lets that pass with its usual settings. If you have set `respondingTimeouts.writeTimeout` or a `forwardingTimeouts.responseHeaderTimeout` yourself, they have to be longer than five minutes. When something on the line cuts earlier, the mirror notices it and asks more often.
- If Traefik does not see the address of a visitor itself, all visitors share one limit. This is so when Docker passes the connections on through its own proxy, for example with IPv6 on a network without it. The logs of Traefik for another name show it.

### 2b. With systemd and nginx or Caddy

`server/mirrorial-relay.service` runs the relay without a container, as a user that exists only while it runs. The steps are at the top of the file. The folder `relay` in them is `mirrorial-relay` here. It listens on `127.0.0.1:8321`.

`server/nginx.conf` is an example for nginx. With Caddy it is this. Caddy writes no access log unless you tell it to, and it replaces `X-Forwarded-For` by itself:

```caddyfile
notes.example.org {
	header {
		Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
		Referrer-Policy no-referrer
		X-Content-Type-Options nosniff
		Strict-Transport-Security max-age=31536000
	}
	handle /1/* {
		reverse_proxy 127.0.0.1:8321
	}
	handle {
		root * /opt/mirrorial-relay/dist
		encode gzip
		file_server
	}
}
```

### 3. Try it

```bash
curl -i https://notes.example.org/                                                              # 200, and the headers of the example
curl -d '{}' -H 'Content-Type: application/json' https://notes.example.org/1/hello              # {"question":"..."}
curl -d '{}' -H 'Content-Type: application/json' https://notes.example.org/1/phones             # {"error":"refused"}
```

The address for the mirror is `https://notes.example.org/#` with the value of `MIRRORIAL_RELAY_WORD` behind it.

### 4. Update it

Get the new version as in step 1 and put its folder in the place of the old one. Keep your `.env`. Then start the relay again, with `docker compose up -d --force-recreate` or `systemctl restart mirrorial-relay`. The page and the relay have to be of the same version. No backup is needed: when the file of the relay is lost, the mirror brings its list of phones again, and only notes that were waiting are gone.

### Settings

| Variable | Meaning | Default |
|---|---|---|
| `MIRRORIAL_RELAY_WORD` | What a mirror has to know, at least 16 letters, digits, `-` or `_`. Without it the relay does not start | none |
| `MIRRORIAL_RELAY_GATE` | What the proxy adds to every question in the header `X-Mirrorial-Gate`, at least 16 letters. With it nobody is heard who goes around the proxy | none |
| `MIRRORIAL_RELAY_FILE` | The database | `relay.sqlite` in the current folder |
| `MIRRORIAL_RELAY_PORT` | Its port | `8321` |
| `MIRRORIAL_RELAY_HOST` | The address on which it listens. Only a container needs another one | `127.0.0.1` |
| `MIRRORIAL_RELAY_PROXIES` | Addresses and networks whose `X-Forwarded-For` counts, with commas between them | `127.0.0.1, ::1` |

## Limits

They stand at the top of `server.js`:

- 300 questions in a minute from one visitor. A mirror that is logged in does not count as a visitor and has 120 of its own.
- 20 letters in an hour from one phone, and 60 for one mirror.
- 20 waiting notes for one mirror. A phone that asks to be let in counts as one of them.
- 10 phones and at most 400 receipts for one mirror, and 200 mirrors.
- 4 KB for a note, and 130 MB for the whole database.

With a Docker older than version 27, as in Debian 13, all visitors who come over IPv6 share the limit of one visitor.

The mirror has its own limits and does not rely on these. Whatever is unknown or wrong gets the same answer, so nobody can find out which mirrors there are.

When notes from outside are switched off at a mirror, or it takes another server, everything about it is deleted here at once, also waiting notes. A mirror that has not come for 90 days is deleted too.

The relay writes only that it has started, and errors without any content.

## Tests

```bash
npm test
```

This needs Node.js 24 or newer, and `npm ci` in `backend/` and `remote_ui/` before, because the tests let a real mirror and the code of the phone page talk over a real relay. The tests of `setup.sh` are in `scripts/test/relaySetup.test.js`. How a release with a new archive is made stands at the top of `scripts/release/build_relay.sh` and `scripts/release/github.sh`.
