# Kalorisovellus Polar Vantage M3:n tueksi – suunnitelma

_Päivitetty 15.12.2026_

## Tarkoitus

Valtteri haluaa puhelinsovelluksen, joka tukee **urheilusuoritusta ja palautumista**: ruoka kirjataan ottamalla kuva, tekoäly arvioi kalorit ja makroravinteet, ja sovellus vertaa syötyä Polar Vantage M3:n mittaamaan kulutukseen. Sovellus ehdottaa, milloin ja mitä kannattaa syödä päivän treenin, aktiivisuuden ja yön unen (pituus, syvyys, laatu) perusteella.

## Tavoitteet

- Ruoan kirjaus kuvalla: arvio kaloreista, proteiinista, hiilihydraateista ja rasvasta. Arviota voi korjata ennen tallennusta.
- Päivän energiatase: syöty vs. Polarin kokonaiskulutus (aktiivinen + lepokulutus).
- Unen huomioiminen: unen pituus, syvän ja REM-unen osuus ja myöhemmin Nightly Recharge.
- Ajoitetut ehdotukset: treenin jälkeinen palautumisateria, välipala ennen treeniä, tasainen energia huonon yön jälkeen.
- Ehdotukset näkyvät kellossa puhelimen ilmoituksina.
- Toimii sekä iPhonella että Androidilla.

## Ei tavoitteena (ainakaan nyt)

- Sovellus kellon sisällä tai tiedon kirjoittaminen kelloon / Polar Flow'hun. **Polar ei salli tätä** (ks. rajoitteet).
- Laihdutusvalmennus tai lääketieteellinen ravitsemusneuvonta.
- Usean käyttäjän palvelu tai kauppajulkaisu ensimmäisessä versiossa.

## Epäonnistuminen, vaikka toimisi teknisesti

- Kirjaaminen on niin hidasta, että se jää tekemättä (tavoite: kuva → tallennettu alle 15 s).
- Kalorit näytetään tarkkoina lukuina, vaikka kuva-arvio on aina likimääräinen. Näytetään arvio ja sen epävarmuus.
- Ehdotukset ovat geneerisiä eivätkä reagoi treeniin tai uneen.

## Rajoitteet (tarkistettu 15.12.2026)

- Vantage M3 ei aja kolmansien osapuolten sovelluksia, eikä Polarilla ole rajapintaa tiedon kirjoittamiseen kelloon tai Flow'hun.
- **Polar Flow → Apple Health / Health Connect** synkronoi: unen vaiheet, aktiivisen ja kokonaiskulutuksen, askeleet, treenit, painon. Yksisuuntainen.
- **Polar AccessLink API v3** (OAuth2, vaatii palvelimen, webhookit): lisäksi Nightly Recharge (ANS- ja Sleep Charge), Cardio Load, SleepWise, jatkuva syke. Vain luku, 90 päivän historia rekisteröityessä.
- Kello näyttää puhelimen ilmoitukset → ehdotukset ranteeseen.
- Tekoälyn API-avainta ei voi laittaa sovellukseen, joten kuva-analyysi kulkee pienen oman palvelimen kautta.
- iPhonelle asentaminen vaatii Apple Developer -tilin (99 $/v) pysyvää asennusta varten; ilmainen tili riittää 7 päivän testiasennuksiin Macin kautta.

## Lähestymistavat

1. **Terveystietojen kautta (valittu ensimmäiseksi vaiheeksi).** Sovellus lukee Polarin tiedot puhelimen Apple Healthista / Health Connectista. Ei Polar-kirjautumista eikä palvelinta Polar-datalle. Puuttuu Nightly Recharge.
2. **Polar AccessLink suoraan.** Rikkain data (Nightly Recharge, Cardio Load), mutta vaatii palvelimen, OAuth-kirjautumisen ja webhookit. Lisätään vaiheessa 2.
3. **Pelkkä manuaalinen kirjaus ilman Polar-dataa.** Hylätty: ei vastaa tavoitetta.

Valinta: aloitetaan 1:llä (nopein toimivaksi), lisätään 2 myöhemmin Nightly Rechargea varten.

## Tekniset valinnat (Clauden päätökset)

- **Sovellus:** React Native + Expo (TypeScript). Yksi koodi iPhonelle ja Androidille; EAS-pilvikäännös toimii ilman Macia.
- **Terveystiedot:** `@kingstinct/react-native-healthkit` (iOS) ja `react-native-health-connect` (Android) yhteisen rajapinnan takana.
- **Ruokakuvan analyysi:** Claude-malli (kuvantunnistus) pienen palvelimen kautta (esim. Cloudflare Worker), joka palauttaa ruoka-aineet, annoskoot, kalorit ja makrot sekä varmuusasteen.
- **Tallennus:** puhelimen paikallinen tietokanta (SQLite). Ei pilvitiliä ensimmäisessä versiossa.
- **Ehdotukset:** sääntöpohjainen moottori urheiluravitsemuksen perussäännöillä (esim. proteiini 1,6–2,2 g/kg/vrk, palautumisateria 30–60 min treenin jälkeen, hiilihydraatit treenikuorman mukaan), säädetään unen perusteella. Tekoälyteksti voi myöhemmin muotoilla perustelut.
- **Ilmoitukset:** paikalliset ilmoitukset, jotka kello näyttää.

## Näkymät (ensimmäinen versio)

```
[ Tänään ]
 Syöty 1 850 / Kulutus 2 900 kcal   (Polar)
 Proteiini 95 / 150 g   Hiilarit 210 / 380 g
 Uni: 6 h 40 min, syvä 1 h 05 min  → "Kevyt palautuspäivä"
 Seuraava: välipala ~15:30 ennen klo 17 treeniä
 [ 📷 Kuvaa ruoka ]
```

- Kuvaus → arvio → korjaus → tallennus
- Päivän historia
- Asetukset: paino, tavoitelaji, treeniajat

## Jätetään toteuttajalle

- Tarkka kansiorakenne, tietokantaskeema, UI-tyyli.
- Kehotteen muotoilu kuva-analyysille.
- Ehdotussääntöjen tarkat kynnysarvot (dokumentoidaan koodiin).

## Avoimet kysymykset Valtterille

- Missä koodi säilytetään (esim. uusi yksityinen GitHub-repo)?
- Onko käytössä Mac ja/tai Apple Developer -tili iPhone-testausta varten?
