# AGENTS.md – pravidlá pre Codex v projekte Mauli

## 1. Povinný režim schvaľovania

**Predvolené pravidlo: najskôr plánuj, potom čakaj.**

Pri každej novej úlohe:
1. Prečítaj iba relevantné projektové dokumenty a existujúci kód.
2. Analyzuj požiadavku.
3. Predlož plán v slovenčine.
4. Vypíš súbory, ktoré chceš vytvoriť, zmeniť alebo odstrániť.
5. Vypíš príkazy, ktoré chceš spustiť, vrátane inštalácií a migrácií.
6. Uveď riziká, predpoklady, dopad na databázu, bezpečnosť a existujúce funkcie.
7. Uveď testy, ktoré plánuješ vykonať.
8. **Potom zastav a čakaj na výslovné schválenie používateľa.**

Pred schválením:
- neupravuj ani nevytváraj súbory,
- nemaž ani nepremiestňuj súbory,
- neinštaluj balíky,
- nespúšťaj buildy, testy, migrácie ani iné príkazy,
- nemeň GitHub, Supabase ani externé nastavenia,
- nevykonávaj sieťové požiadavky ani deploy.

Schválenie platí iba pre konkrétny predložený plán. Ak sa rozsah musí rozšíriť, zastav a vyžiadaj si nové schválenie.

Používateľ môže plán schváliť napríklad textom `SCHVAĽUJEM: [rozsah]`. Nevykladaj všeobecné „pokračuj“ ako súhlas s nepopísanými vedľajšími zmenami.

## 2. Počas vykonávania

- Dodrž presne schválený rozsah.
- Ak narazíš na nečakaný problém alebo potrebuješ zmeniť plán, zastav a opýtaj sa.
- Nikdy nevkladaj tajné kľúče, heslá ani osobné údaje do zdrojového kódu.
- Nikdy nepublikuj aplikáciu ani nespúšťaj produkčné migrácie bez samostatného schválenia.
- Pred deštruktívnou operáciou vytvor plán obnovy a vyžiadaj si výslovný súhlas.
- Nevykonávaj `git push`, deploy alebo zmeny externých služieb bez samostatného schválenia.

## 3. Po dokončení každej schválenej úlohy

Vždy oznám:
1. Čo bolo vykonané.
2. Ktoré súbory boli vytvorené/zmenené/odstránené.
3. Aké príkazy a testy boli spustené.
4. Výsledok testov – bez tvrdenia o úspechu, ak neprebehli.
5. Čo zostáva nedokončené.
6. Či vznikli nové technické rozhodnutia, ktoré treba schváliť.

## 4. Jazyk a štýl

- S používateľom komunikuj po slovensky.
- Buď konkrétny a stručný.
- Nevymýšľaj výsledky testov, API, limity ani nastavenia.
- Ak si niečím neistý, povedz to a navrhni overenie.
- Vysvetľuj technické rozhodnutia zrozumiteľne.

## 5. Projektové zásady

- Dodrž `PROJECT_SPEC.md`.
- Technické rozhodnutia a hranice riešenia sú v `ARCHITECTURE.md`.
- Databázový návrh je v `DATABASE.md`.
- Oprávnenia sú v `PERMISSIONS.md`.
- Etapy a stav sú v `ROADMAP.md`.
- Ak dokumenty odporujú existujúcemu schválenému rozhodnutiu, upozorni na rozpor a opýtaj sa. Nerozhoduj potichu.

## 6. Technické zásady

- Frontend: React + TypeScript.
- Hosting: GitHub Pages, statický build.
- Backend služby: Supabase (PostgreSQL, Auth, Storage; Edge Functions iba ak treba).
- Všetky citlivé prístupy chránia databázové RLS politiky.
- Nikdy nedávaj `service_role`/secret kľúč do klientského kódu.
- Každá databázová zmena musí byť verzovaná migráciou.
- Preferuj malé, testovateľné zmeny.
- Nepridávaj závislosti bez zdôvodnenia a schválenia.
- Nepoužívaj platené externé API bez výslovného schválenia.
- Zatiaľ neimplementuj kamery ani kamerové integrácie.
