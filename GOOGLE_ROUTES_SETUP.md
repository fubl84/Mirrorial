# Google Routes Setup

Mirrorial can use Google Routes for:

- traffic-aware car ETAs
- real public transport routes
- optionally the routes by bike and on foot, if you switch on *Also use it for cycling and walking*

## What you need to enable

For Mirrorial's current backend integration, you only need:

- a Google Cloud project
- billing enabled on that project
- the `Routes API` enabled
- one API key for server-side use

You do not need these for the current Mirrorial Google Routes feature:

- `Directions API (Legacy)`
- `Distance Matrix API (Legacy)`
- `Maps JavaScript API`
- `Maps SDK for Android`
- `Maps SDK for iOS`
- `Geocoding API`

Mirrorial currently calls the Routes API directly from the backend. It does not use the legacy Directions API, client-side Maps SDKs, or the Geocoding API for Google-backed routing.

## Step 1: Create or choose a Google Cloud project

1. Open the Google Cloud Console.
2. Create a new project or select an existing one.
3. Make sure billing is attached to that project.

Official setup reference:

- [Set up the Routes API](https://developers.google.com/maps/documentation/routes/get-api-key)

## Step 2: Enable the Routes API

Inside the selected project:

1. Open `APIs & Services`.
2. Click `Enable APIs and Services`.
3. Search for `Routes API`.
4. Enable `Routes API`.

That is the only Google Maps Platform API required for Mirrorial's current Google routing feature.

## Step 3: Create an API key

1. Open `APIs & Services` -> `Credentials`.
2. Click `Create Credentials`.
3. Choose `API key`.
4. Copy the created key.

## Step 4: Restrict the API key

This key is used server-side by the Mirrorial backend, so treat it as a backend secret.

Recommended restrictions:

1. Open the new API key in the Google Cloud Console.
2. Under `API restrictions`, choose `Restrict key`.
3. Select only:
   - `Routes API`

For `Application restrictions`:

- If your Mirrorial backend runs from a stable public server IP, use `IP addresses` and restrict it there.
- If your installation is local, self-hosted, or the outbound IP changes, IP restriction may not be practical. In that case, keep the key server-side only, never expose it in browser code, and still restrict it to `Routes API` only.

Official key security guidance:

- [Google Maps Platform security guidance](https://developers.google.com/maps/api-security-best-practices)

## Step 5: Add the key to Mirrorial

1. Open **Connections > Google Routes** on the settings page.
2. Enter the key. The mirror stores it at once and never shows it again. You can only replace or remove it.
3. Switch on *Use it*.
4. Leave *Also use it for cycling and walking* off if you have a key for OpenRouteService. Google then only answers for car, bus and train.
5. Press *Save*.

*Check the routes again after* says how old an answer may get. The page works out from it how many questions the routes on the mirror ask in a month and what they cost.

## Step 6: Check it

Press *Test now* under **Connections > Google Routes**. The page says that it works, or in plain words what is wrong.

## Troubleshooting

### Routes by bus and train have no time

Only Google Routes knows them. Check that *Use it* is on, that a key is stored and that you have saved.

### Requests fail after enabling the key

Most common causes:

- billing is not enabled
- the `Routes API` is not enabled
- the API key is restricted to the wrong API
- the API key has an IP restriction that does not match your backend's outgoing IP

### Do I need Geocoding API too?

Not for the current Mirrorial Google Routes integration.

Mirrorial can send address strings directly to Google Routes for route calculation.

## Notes

- In a month Google answers 5,000 questions about routes by car for free, and 10,000 about all others. After that 1,000 more cost 10 and 5 dollars (as of December 2026). Check the current prices before you switch it on.
- For Mirrorial, prefer a dedicated backend-only key for Google Routes rather than reusing a browser-side or unrelated Maps key.

Official product references:

- [Routes API overview](https://developers.google.com/maps/documentation/routes)
- [Set up the Routes API](https://developers.google.com/maps/documentation/routes/get-api-key)
- [Transit routes](https://developers.google.com/maps/documentation/routes/transit-route)
