# The relay for notes from outside

A phone that is not at home cannot reach the mirror. So it leaves its note here, closed, and the mirror fetches it. The mirror opens the connection itself, and nothing in the router at home has to be opened.

You need this folder only if you want to run a server of your own. Otherwise somebody gives you an address, and you enter it at the mirror under **System > Notes from outside**.

## What it is

Two things under one name, for example `notes.example.org`:

- **The page** on which a phone writes. These are only files, in `dist/`. Your web server gives them out.
- **The relay**, a small program for Node.js 24 or newer. It has no packages, keeps everything in one SQLite file, and answers only at `/1/`.

The relay must not be able to change the page. Whoever can change the page can read what is written on it. In both examples below the files belong to somebody else, and the relay may only read them.

## What it sees

The relay sees when somebody writes, from which phone (as a random number) and until when the note stands. It does not see the words, the names or who lives there. A note is encrypted on the phone and opened on the mirror. It is deleted here as soon as the mirror has it, or when its time is over.

Whoever runs the server could still put another page there. Such a page could read what is written on it. So send no passwords, and use the server of somebody you trust.

## Set it up

You need a server with a name of its own for the relay, https, and one of the two ways below.

### 1. Build the page

On any computer with Node.js 20 or newer, in the folder of Mirrorial:

```bash
(cd backend && npm ci)
(cd remote_ui && npm ci && npm run build:phone)
```

The files are in `relay/dist/` now. Copy the folder `relay/` to the server.

### 2a. With Traefik and containers

`server/compose.yml` starts two containers: the relay, and a small nginx for the page. Neither has a port on the server. Traefik reaches them over a Docker network that has the name `web` here. Change it if yours is called otherwise.

```bash
cd relay/server
printf 'MIRRORIAL_RELAY_WORD=%s\n' "$(openssl rand -hex 16)" > .env
printf 'MIRRORIAL_RELAY_PROXIES=%s\n' "$(docker network inspect web --format '{{(index .IPAM.Config 0).Subnet}}')" >> .env
chmod 600 .env
docker compose up -d
```

Then write your name into `server/traefik/notes.yml`, and the name of your `certResolver`. Copy the file into the folder that the file provider of Traefik watches. Traefik takes it up without a new start.

- Traefik 3.2 or newer is needed, because older ones cannot leave the access log out for one name. The example was tried with 3.8.
- A mirror waits up to 290 seconds for an answer. Traefik lets that pass with its usual settings. If you have set `respondingTimeouts.writeTimeout` or a `forwardingTimeouts.responseHeaderTimeout` yourself, they have to be longer than five minutes. When something on the line cuts earlier, the mirror notices it and asks more often.
- `MIRRORIAL_RELAY_PROXIES` says whose `X-Forwarded-For` counts. Traefik replaces what a visitor writes there. Everybody in this Docker network is believed, so let only containers into it that you trust.
- If Traefik does not see the address of a visitor itself, all visitors share one limit. This is so when Docker passes the connections on through its own proxy, for example with IPv6 on a network without it. The logs of Traefik for another name show it.

### 2b. With systemd and nginx or Caddy

`server/mirrorial-relay.service` runs the relay without a container, as a user that exists only while it runs. The steps are at the top of the file. It listens on `127.0.0.1:8321`.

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

### 4. Enter it at the mirror

Under **System > Notes from outside**, with the word of the relay behind a `#`:

```text
https://notes.example.org/#the-word-from-the-env-file
```

Only mirrors need the word. Without it nobody can use your server for a mirror of their own. The phones get what they need with the code.

## Settings

| Variable | Meaning | Default |
|---|---|---|
| `MIRRORIAL_RELAY_WORD` | What a mirror has to know, at least 16 letters, digits, `-` or `_`. Without it the relay does not start | none |
| `MIRRORIAL_RELAY_FILE` | The database | `relay.sqlite` in the current folder |
| `MIRRORIAL_RELAY_PORT` | Its port | `8321` |
| `MIRRORIAL_RELAY_HOST` | The address on which it listens. Only a container needs another one | `127.0.0.1` |
| `MIRRORIAL_RELAY_PROXIES` | Addresses and networks whose `X-Forwarded-For` counts, with commas between them | `127.0.0.1, ::1` |

With a new word every mirror has to be given the new address. Its phones stay.

## Limits

They stand at the top of `server.js`: 300 questions in a minute from one visitor, 20 letters in an hour from one phone and 60 for one mirror, 20 waiting notes, 10 phones for one mirror and 200 mirrors. A note has at most 4 KB. The mirror has its own limits and does not rely on these. Whatever is unknown or wrong gets the same answer, so nobody can find out which mirrors there are.

## Look after it

- **Update.** Build the page again, copy the folder over the old one, and start the relay again (`docker compose up -d --force-recreate`, or `systemctl restart mirrorial-relay`). Take the page and the relay from the same version as the mirror.
- **Backup.** None is needed. When the file is lost, the mirror brings its list of phones again. Only notes that were waiting are gone.
- **Forgotten mirrors.** One that has not come for 90 days is deleted.
- **Logs.** The relay writes only that it has started, and errors without any content. It writes down no address of a visitor.

## Tests

```bash
npm test
```

This needs `npm ci` in `backend/` and `remote_ui/` before, because the tests let a real mirror and the code of the phone page talk over a real relay.
