# Polar Aurora

Puhelinsovellus (iPhone + Android), joka arvioi ruoan kalorit kuvasta ja vertaa niitä Polar Vantage M3:n mittaamaan kulutukseen. Ehdotukset ruokailun ajoituksesta ja sisällöstä huomioivat treenin, aktiivisuuden ja unen, ja ne näkyvät kellossa puhelimen ilmoituksina.

- Suunnitelma: `docs/superpowers/specs/2026-12-15-kalorisovellus-design.md`
- Toteutussuunnitelma: `docs/superpowers/plans/2026-12-15-kalorisovellus-plan.md`

## Miten data kulkee

```
Vantage M3 ──► Polar Flow ──► Apple Health / Health Connect ──► Polar Aurora
                                                         ruokakuva ──► Worker ──► Claude
Polar Aurora ──► ilmoitus puhelimeen ──► näkyy kellossa
```

Polar ei salli tiedon kirjoittamista kelloon, joten kaikki laskenta tapahtuu puhelimessa.

## Käyttöönotto

1. **Polar Flow:** Asetukset › Yleisasetukset › Kumppanit › Apple Health (iPhone) tai Health Connect (Android). Laitteet › Älykkäät ilmoitukset päälle, jotta ehdotukset näkyvät kellossa.
2. **Kuva-analyysin palvelin** (`worker/`, Cloudflare Workers):
   ```bash
   cd worker && npm install
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler secret put APP_TOKEN      # keksi pitkä satunnainen merkkijono
   npx wrangler deploy
   ```
3. **Sovellus:** kopioi `.env.example` → `.env` ja täytä Workerin osoite ja sama `APP_TOKEN`.
4. **Käännös** (Expo Go ei riitä, koska terveystiedot vaativat natiivimoduulit):
   ```bash
   npm install
   npx eas-cli@latest build --profile development --platform android   # tai ios
   npx expo start --dev-client
   ```
   iPhonelle asennus vaatii Apple Developer -tilin.

## Kehitys

```bash
npm test             # sovelluksen yksikkötestit
npm run typecheck
npx expo lint
cd worker && npm test
```

## Tunnetut rajoitukset

- Kulutus on "tähän mennessä" -lukema; päivän tavoite on ennuste (mitattu + loppupäivän lepokulutus).
- Taustapäivitys: käyttöjärjestelmä päättää ajoituksen (vähintään 15 min, iOS:llä usein harvemmin). iPhone ei anna lukea terveystietoja lukittuna.
- Nightly Recharge ei kulje terveystietojen kautta; se tulee vaiheessa 2 Polar AccessLinkin kautta.

## Verkkosovellus (iPhone ilman App Storea)

Sama sovellus toimii verkkosovelluksena, jonka voi lisätä iPhonen Koti-valikkoon.
Polar-data tulee Polar AccessLink -rajapinnasta ja ilmoitukset Web Pushina (iOS 16.4+).
Worker palvelee sekä sovelluksen että rajapinnan samasta osoitteesta.

Käyttöönotto (kerran):

```sh
npm install
npx expo export --platform web          # -> dist/
cd worker
npm install
npx wrangler kv namespace create STORE  # liitä id wrangler.toml:iin
node scripts/vapid.mjs                  # tulostaa avainparin
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler deploy
```

Polarin asiakas rekisteröidään osoitteessa admin.polaraccesslink.com, paluuosoite
`<worker-url>/polar/callback`; salaisuudet `POLAR_CLIENT_ID` ja `POLAR_CLIENT_SECRET`.
