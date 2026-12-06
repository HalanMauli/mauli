# Mauli – technická architektúra a aktuálny základ

## Cieľová platforma

- React + TypeScript + Vite.
- Statický frontend publikovaný cez GitHub Pages.
- Supabase: PostgreSQL, Auth, Storage.
- Supabase Edge Functions iba pri potrebe dôveryhodnej serverovej logiky.
- Registrácia prebieha cez Supabase Auth s potvrdením e-mailu; vytvorenie novej rodiny čaká na schválenie systémovým správcom cez zabezpečené databázové RPC.
- Jeden účet môže mať viac rodinných členstiev; klient si zvolí aktívnu rodinu, no všetky dáta naďalej chránia RLS a oprávnenia konkrétnej rodiny.
- Pozvánky sa po kliknutí vždy vracajú na `https://halanmauli.github.io/mauli/`; pozvánka pre nový účet otvorí formulár na nastavenie hesla.
- PWA pre inštaláciu a základné mobilné používanie.
- Grafy spotreby sú vykreslené priamo v SVG bez ďalšej grafovej knižnice.
- Tesseract.js vykonáva OCR fotografie v prehliadači; jazykový model sa stiahne z CDN pri prvom použití. Rozpoznaná hodnota zostáva návrhom až do potvrdenia používateľom.
- Kamera telefónu sa otvára iba na používateľovu akciu na odfotenie merača. Bezpečnostné kamery ani živý prenos sa neimplementujú.

## Zásady

1. GitHub Pages neposkytuje serverový runtime. Frontend musí byť staticky zostaviteľný.
2. Vite konfigurácia musí správne nastaviť `base` pre GitHub Pages projektový podadresár.
3. Supabase URL a publishable/anon kľúč môžu byť v klientovi; ochrana dát sa nesmie opierať o skrytie UI.
4. `service_role`/secret kľúče nikdy nesmú byť v klientovi ani repozitári.
5. Všetky zmeny databázy sa vykonávajú verzovanými SQL migráciami.
6. RLS sa navrhuje a testuje od prvej databázovej etapy.
7. Každý modul používa spoločný model rodiny, členstva, oprávnení, súborov a auditných údajov.
8. Nedávať do prvej verzie zbytočne veľa závislostí.
9. Žiadne platené API bez predchádzajúceho schválenia.

## Navrhovaná štruktúra kódu

```text
src/
  app/                 # router, providers, app shell
  components/          # zdieľané UI komponenty
  features/
    dashboard/
    family/
    finance/
    savings/
    properties/
    consumption/
    inventory/
    shopping/
    calendar/
    tasks/
    equipment/
    vehicles/
    garden/
    recipes/
    documents/
  lib/
    supabase/
    permissions/
    validation/
    utils/
  styles/
  types/
supabase/
  migrations/
  seed/
public/
docs/
```

Štruktúru považovať za návrh; pred vytvorením projektu ju Codex prediskutuje a schváli s používateľom.

## Dôležité aplikačné vrstvy

- UI: zobrazenie a interakcie.
- Feature/domain: pravidlá konkrétnych modulov.
- Data access: typované volania Supabase.
- Authorization: kontrola oprávnení v UI pre UX a RLS v databáze pre bezpečnosť.
- Shared services: súbory, audit, notifikácie a väzby medzi modulmi.

Klientské kontroly oprávnení slúžia len na používateľské rozhranie. Nie sú bezpečnostnou hranicou.

## Synchronizácia a offline režim

PWA neznamená automaticky plnohodnotný offline režim. Prvá verzia má prioritne spoľahlivo fungovať online. Offline zápis a konfliktné synchronizovanie sa majú navrhnúť ako samostatná neskoršia etapa, nie sľúbiť bez implementácie.

## Súbory

Supabase Storage buckets musia mať politiky podľa rodiny a oprávnení. Citlivé dokumenty a bločky nesmú byť verejné. Preferovať súkromné buckety a krátkodobé podpísané URL podľa potreby.

## Nasadenie

- GitHub Actions môže zostavovať a publikovať statický frontend na GitHub Pages.
- Pred nasadením musí prebehnúť build a testy.
- Produkčné nasadenie a databázové migrácie vyžadujú samostatné schválenie.
- Doménové tajomstvá ukladať do GitHub Secrets iba ak sú skutočne potrebné; klientské verejné konfigurácie nie sú tajomstvá.

## Otvorené technické rozhodnutia

Pred implementáciou potvrdiť:
- presný spôsob routovania a base path pre GitHub Pages,
- Supabase Auth flow a povolené redirect URL,
- či sa použije Supabase Realtime a v ktorých moduloch,
- limity a formáty Storage,
- stratégiu zálohovania a obnovy,
- presnosť OCR na reálnych fotografiách meračov,
- spôsob mobilného fotografovania merača cez HTTPS/LAN a kompatibilitu prehliadačov,
- či sú potrebné Edge Functions,
- testovaciu stratégiu RLS.

