# Mauli – roadmap a stav projektu

## Stav

- [x] Názov projektu: Mauli
- [x] Preferovaný hosting: GitHub Pages
- [x] Preferovaná databáza a backend služby: Supabase
- [x] Frontend: React + TypeScript
- [x] PWA ako cieľ
- [x] Rozsah modulov a rodinný koncept načrtnutý
- [x] Bezpečnostné kamery/RTSP/ONVIF sú mimo rozsahu
- [x] Kamera telefónu schválená výhradne na fotografiu merača pre lokálne OCR s potvrdením používateľa
- [x] Technická architektúra schválená
- [x] ER model a RLS návrh nasadené
- [x] GitHub repozitár a GitHub Pages nasadenie vytvorené
- [x] Supabase projekt vytvorený a základná schéma nasadená
- [x] Základ aplikácie implementovaný
- [x] Súkromný Storage bucket pre pôdorysy a fotografie meračov

## Stav funkcií

- [x] Registrácia účtu, pozvania iba do aplikácie, nastavenie hesla z pozvánky a žiadosti o domácnosť s potvrdením systémovým správcom
- [x] Členstvo vo viacerých rodinách a výber aktívnej rodiny
- [x] Zdieľané rodinné udalosti a nákupný zoznam
- [x] Merače vody, plynu a elektriny; odpočty, tarify a grafy
- [x] Odfotenie merača z mobilu a lokálne OCR s potvrdením odpočtu
- [x] Opakované denné a týždenné úlohy s oddelenými výskytmi
- [x] Nahratie pôdorysov 1. NP a 2. NP do súkromného Storage a interaktívne body
- [x] Pozývanie ďalších členov a nastavenie oprávnení z používateľského rozhrania
- [x] Rodinná nástenka s členmi a skupinami adresátov, súkromnými miniatúrami a výberom odpočítavania na dashboarde
- [ ] Financie, sporenie, sklad, zariadenia, vozidlá, záhrada, recepty a dokumenty
- [ ] Bezpečnostné a mobilné testy s vytvorenými účtami a reálnymi fotografiami meračov

## Etapy

### 0. Príprava a návrh
- Skontrolovať projektové dokumenty.
- Potvrdiť architektúru.
- Navrhnúť ER diagram.
- Navrhnúť RLS a Storage policies.
- Odhadnúť limity a náklady.
- Schválené sú hranice OCR, opakovaných úloh, taríf a uchovania fotografie.
- Konkrétny lokálny databázový návrh je pripravený; pred spustením treba jeho kontrolu a samostatné schválenie nasadenia.

### 1. Projektový základ
- React + TypeScript + Vite.
- GitHub repo.
- GitHub Pages build/deploy.
- základné UI a routing.
- PWA základ.
- lint, typecheck a test setup.

### 2. Identita a rodiny
- Supabase Auth.
- profily.
- rodiny a členovia.
- pozvánky.
- skupiny oprávnení.
- RLS a bezpečnostné testy.

### 3. Dizajn a dashboard
- schválený dizajnový systém.
- navigácia.
- dashboard s rešpektovaním oprávnení.

### 4. Spotreba
- voda, plyn a elektrina: merače, jednotky a odpočty.
- manuálne zadanie, história, kontrola poklesov/výmeny merača, grafy a náklady podľa histórie taríf.
- fotografia cez telefón a lokálne OCR; návrh musí používateľ potvrdiť.
- test výkonu a kvality OCR na reálnych fotografiách pred širším použitím.

### 5. Financie
- výdavky a položky.
- príjmy s oddelenými oprávneniami.
- kategórie.
- prílohy/bločky.
- analytika a bezpečnostné testy.

### 6. Sporenie
- ciele a príspevky.
- výpočty a prehľady.

### 7. Nákupy
- zoznamy a položky.
- synchronizácia podľa potreby.

### 8. Kalendár a úlohy
- udalosti.
- jednorazové a opakované úlohy, najmä každodenné a týždenné.
- samostatné výskyty, dokončenie a história; zmeny šablóny nesmú prepísať históriu.
- priradenie členov.
- upozornenia.

### 9. Nehnuteľnosti a mapa
- nehnuteľnosti, priestory, pôdorysy.
- vrstvy a interaktívne súradnice.
- dostupné vstupy: `podorys_Halan_1.png` (1. NP) a `podorys_Halan_2.png` (2. NP), zatiaľ iba v lokálnom priečinku projektu.

### 10. Sklad
- predmety a umiestnenia.
- vyhľadávanie a väzby na mapu.

### 11. Zariadenia
- evidencia.
- servisná história.
- úlohy a dokumenty.

### 12. Vozidlá
- profily.
- kilometre.
- tankovanie a spotreba.
- servisy.
- STK/EK.
- poistenie a diaľničné známky.
- dokumenty a náklady.
- integrácia financií bez duplicít.

### 13. Záhrada
- rastliny, činnosti a sezónne úlohy.

### 14. Recepty a jedlá
- recepty.
- plánovanie.
- nákupné zoznamy.

### 15. Dokumenty
- úložisko a väzby.
- bezpečné prístupy.

### 16. Stabilizácia
- bezpečnostný audit.
- testovanie.
- výkon.
- zálohy a obnova.
- finálne nasadenie.

## Pravidlo postupu

Každá etapa sa rozdelí na malé úlohy. Codex pred každou úlohou predloží plán a čaká na výslovné schválenie. Po dokončení aktualizuje tento súbor až po schválení používateľom.



