# Mauli – štartovací balík

Tento priečinok obsahuje aplikáciu Mauli a jej projektovú dokumentáciu. Aplikácia sa publikuje na GitHub Pages a používa Supabase na súkromné rodinné údaje. Hlavné nasadené časti a zostávajúce etapy sú opísané v `ROADMAP.md`.

## Aktuálna prevádzka

- Verejná stránka: `https://halanmauli.github.io/mauli/`.
- Ukážka bez účtu: pridaj `?demo=1` za adresu stránky. Ukážkové zmeny sa ukladajú iba do prehliadača.
- Súkromný režim vyžaduje používateľa vytvoreného v Supabase Authentication a členstvo v rodinnom priestore.
- Pôdorysy zvoľ cez aplikáciu po prihlásení; ukladajú sa do súkromného Storage bucketu, nikdy do verejného repozitára.
- Pri lokálnom vývoji použi Node.js 22.12 alebo novší, `npm ci` a `npm run dev`.

Zvyšok tohto súboru je pôvodný štartovací návod a môže obsahovať kroky, ktoré už boli dokončené. Aktuálny stav sleduj v `ROADMAP.md`.

## 1. Čo si pripraviť

Účty:
1. GitHub: https://github.com/
2. Supabase: https://supabase.com/
3. ChatGPT/Codex: https://chatgpt.com/codex

Programy vo Windows 11:
1. Git: https://git-scm.com/downloads
2. Node.js – aktuálna LTS verzia: https://nodejs.org/
3. VS Code (voliteľné, odporúčané): https://code.visualstudio.com/
4. Codex aplikácia alebo Codex v ChatGPT podľa dostupnosti účtu.

Po inštalácii otvor PowerShell a over:
```powershell
git --version
node --version
npm --version
```
Ak príkazy nefungujú, reštartuj terminál alebo počítač a skontroluj inštaláciu.

## 2. Založenie GitHub repozitára

1. Prihlás sa na GitHub.
2. Vytvor nový repozitár s názvom `mauli`.
3. Odporúčanie: nastav ho ako **Private** počas vývoja.
4. Pri vytváraní nezaškrtávaj automatické README, .gitignore ani licenciu – dokumenty z tohto balíka už obsahujú vlastný README.
5. Stiahni ZIP tohto balíka a rozbaľ ho do priečinka, napríklad `C:\Projects\Mauli`.
6. Skopíruj obsah priečinka `Mauli_Starter_Pack` do koreňa `C:\Projects\Mauli`.

Potom otvor PowerShell v priečinku projektu a spusti:
```powershell
git init
git add .
git commit -m "Add Mauli project documentation"
git branch -M main
git remote add origin https://github.com/TVOJ-UCET/mauli.git
git push -u origin main
```
Nahraď `TVOJ-UCET` svojím GitHub používateľským menom. GitHub môže pri prvom push vyžiadať prihlásenie v prehliadači.

Ak už repozitár vytvorený je, nepoužívaj `git init` ani `git remote add` opakovane. Najskôr skontroluj existujúci stav.

## 3. Založenie Supabase projektu

1. Prihlás sa do Supabase.
2. Vytvor nový projekt s názvom `mauli`.
3. Zvoľ región v EÚ, ak je dostupný a vhodný.
4. Nastav silné unikátne databázové heslo a ulož ho do správcu hesiel.
5. Počkaj na vytvorenie projektu.

**Zatiaľ nevytváraj tabuľky ručne a nekopíruj žiadne tajné kľúče do chatu.**
Codex najskôr navrhne migrácie a bezpečnostné pravidlá. Neskôr mu poskytneš iba tie konfiguračné údaje, ktoré bude potrebovať, bezpečným spôsobom.

Verejný Supabase URL a publishable/anon kľúč sa môžu používať vo webovej aplikácii, ale iba spolu so správne nastavenými RLS pravidlami. `service_role`/secret kľúč nikdy nesmie byť vo frontende, v Git repozitári ani v správach.

## 4. Príprava Codexu

1. Otvor Codex.
2. Pri výbere projektu otvor lokálny priečinok `C:\Projects\Mauli`.
3. Skontroluj, že Codex vidí súbory `.md` vrátane `AGENTS.md`.
4. Na začiatku mu nedávaj povolenie na automatické vykonávanie všetkých príkazov alebo neobmedzené zmeny.
5. Použi konzervatívne nastavenie schvaľovania: pýtanie sa pred vykonaním príkazov a pred prístupom mimo projektu, ak to aplikácia ponúka.

Názvy nastavení sa môžu líšiť podľa verzie Codexu. Textové pravidlá v `AGENTS.md` sú pracovné pravidlá, nie náhrada technických bezpečnostných nastavení.

## 5. Prvá správa pre Codex

Skopíruj mu toto:

> Pracujeme na projekte Mauli. Najskôr si prečítaj `AGENTS.md`, `PROJECT_SPEC.md`, `ARCHITECTURE.md`, `DATABASE.md`, `PERMISSIONS.md` a `ROADMAP.md`.
>
> Zatiaľ nič nevytváraj, neupravuj, neinštaluj, nespúšťaj a nevykonávaj žiadne príkazy. Nevykonávaj ani zmeny v GitHube alebo Supabase.
>
> Najprv mi stručne zhrň, ako rozumieš projektu. Potom skontroluj, či dokumentácia neobsahuje rozpory alebo technické riziká. Navrhni prvý konkrétny krok, vypíš presne ktoré súbory a nastavenia by sa menili, aké príkazy by si spustil, aké oprávnenia potrebuješ a aké môžu byť následky.
>
> Potom čakaj na moje výslovné schválenie. Bez môjho schválenia nič nevykonávaj.

## 6. Ako schvaľovať každú úlohu

Používaj jednoduché pravidlo:
- `SCHVAĽUJEM: ...` – povoľuje iba presne opísaný rozsah.
- `NESCHVAĽUJEM` – nič nevykonávať.
- `UPRAV PLÁN` – upraviť návrh, stále nič nevykonávať.

Schválenie jednej úlohy neznamená schválenie ďalších úloh. Ak Codex počas práce zistí, že potrebuje rozšíriť rozsah, musí zastaviť a požiadať o nové schválenie.

## 7. Odporúčaný pracovný cyklus

1. Codex predloží plán.
2. Ty plán skopíruješ sem do ChatGPT.
3. Spolu ho skontrolujeme.
4. Ak je v poriadku, pošleš Codexu presné schválenie.
5. Codex vykoná iba schválený rozsah.
6. Codex predloží zoznam zmien a výsledky testov.
7. Výsledok skontrolujeme pred ďalšou úlohou.

## 8. Dôležité

- Zatiaľ nezapínaj verejnú registráciu rodín.
- Zatiaľ nevkladaj reálne rodinné údaje.
- Zatiaľ nenahrávaj súkromné dokumenty.
- Zatiaľ nezverejňuj aplikáciu.
- Najprv musia byť navrhnuté a otestované rodinné hranice a RLS.
- GitHub Pages je statický hosting; databáza, autentifikácia a súbory budú v Supabase.
- GitHub Pages deployment môže vyžadovať správne nastavenie Vite `base` path.
- Doménové tajomstvá a heslá sa nikdy neukladajú do Git repozitára.

