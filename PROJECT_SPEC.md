# Mauli – produktová špecifikácia

## Vízia

Mauli je jedna prepojená rodinná aplikácia na správu domácností, financií, spotreby, nehnuteľností, zásob, vozidiel, úloh, dokumentov a rodinného plánovania. Má byť jednoduchá pre bežných členov rodiny, použiteľná na mobile aj počítači, modulárna a lacná na prevádzku.

## Používatelia a rodiny

- Údaje sú oddelené podľa rodinného priestoru.
- Používateľ môže patriť do viacerých rodín, ak ho do každej pozve jej správca; používateľ si vyberá aktívnu rodinu.
- Rodina má členov a nastaviteľné skupiny oprávnení.
- Oprávnenia sú modulové a operatívne: čítanie, vytvorenie, úprava, odstránenie.
- Samostatne sa riadi správa členov a nastavení rodiny.
- Viacerí členovia môžu byť administrátormi.
- Používateľ si môže vytvoriť účet po potvrdení e-mailu a požiadať o domácnosť. Domácnosť vznikne až po schválení systémovým správcom Mauli Matejom Halanom (`matej.halan@gmail.com`); upozornenie o žiadosti je iba v aplikácii.
- Pozvanie iba do aplikácie vytvorí účet/odkaz bez členstva v rodine. Pozvanie do rodiny vytvorí alebo obnoví členstvo iba v zvolenej rodine a priradí jej rolu. Pozvaný nový používateľ si po otvorení bezpečného odkazu nastaví vlastné heslo.

## Moduly

### 1. Domov a navigácia
Hlavné položky: Domov, Mapa, Kalendár, Nákupy, Viac. Domov zobrazuje dnešné úlohy, udalosti, nákupné položky, spotrebu, finančný prehľad podľa oprávnení, ciele sporenia a upozornenia.

### 2. Financie
Spoločné rodinné príjmy a výdavky; žiadne súkromné účty ani súkromné výdavky členov. Výdavky obsahujú sumu, dátum, obchod, kategórie, zapisujúceho člena, poznámku, bloček a prípadne riadkové položky. OCR bločka má rozpoznať obchod, dátum, položky, ceny, zľavy, DPH a sumu; používateľ výsledok potvrdí. Položky jedného bločka môžu mať rôzne kategórie. Príjmy zahŕňajú mzdy, podnikanie, dávky a iné pravidelné/jednorazové príjmy.

Prístup k príjmom a výdavkom je oddelený. Používateľ bez prístupu k príjmom nesmie ich hodnoty odvodiť zo súhrnov, grafov, exportov, vyhľadávania, API ani súborov. Administrátor nemá automatický prístup k príjmom len na základe roly.

Analytika: mesačné/ročné súhrny, kategórie, obchodníci, cash flow, porovnania období, predikcie a upozornenia na odchýlky. Predikcie musia označiť odhady a nedostatok dát. Základná analytika bez platenej AI.

### 3. Sporenie
Rodinné ciele s názvom, obrázkom, cieľovou a aktuálnou sumou, cieľovým dátumom, príspevkami a prispievateľmi. Výpočet potrebnej mesačnej úspory a odhad termínu dosiahnutia.

### 4. Nehnuteľnosti a mapa
Viacero domov, bytov, pozemkov, garáží, terás, záhrad a ďalších priestorov. Nahrávanie plánov PNG/JPG/PDF. Vrstvy pre pozemok, dom, poschodia, podkrovie, pivnicu, garáž a záhradu. Interaktívne body a oblasti s normalizovanými X/Y súradnicami. Mapa pokrýva interiér aj celý pozemok. Väzby na zariadenia, predmety, dokumenty a úlohy.

### 5. Spotreba
Elektromery, vodomery, plynomery a ďalšie merače priradené k nehnuteľnosti alebo priestoru. Odpočty obsahujú hodnotu, dátum, zapisujúceho člena, fotografiu a spôsob zadania. Podporovať manuálne zadávanie a lokálne OCR z fotografie merača. OCR výsledok je iba návrh; používateľ ho skontroluje a potvrdí pred uložením odpočtu. Kontrolovať poklesy a podozrivé hodnoty bez tichého prepisovania histórie. Zobrazovať grafy, porovnania a odhad nákladov podľa časovo platných taríf.

### 6. Sklad
Predmety s názvom, fotografiou, kategóriou, množstvom, nehnuteľnosťou, miestnosťou a presným miestom. Vyhľadávanie typu „kde sú lyžiarske veci?“ s výsledkom umiestnenia a väzbou na mapu.

### 7. Nákupy
Zdieľané nákupné zoznamy, množstvá, kategórie, poznámky, orientačné ceny, označenie kúpených položiek, história a opakované zoznamy. Neskoršie prepojenie s receptami.

### 8. Kalendár a úlohy
Udalosti a úlohy v spoločnom systéme. Opakovanie, zodpovedný člen, termín, priorita, stav, história, upozornenia a prílohy. Väzby na nehnuteľnosti, zariadenia a vozidlá.

### 9. Zariadenia a údržba
Zariadenia domácnosti a technológie s výrobcom, modelom, sériovým číslom, dátumom kúpy, zárukou, manuálom, faktúrou, fotografiami, servisnou históriou, dielmi a ďalším servisom.

### 10. Vozidlá
Profil vozidla: značka, model, EČV, VIN, dátumy, palivo, motorizácia, fotografia a aktuálny stav kilometrov. História tachometra s dátumom a kontrolou nezmyselných poklesov. Tankovania s dátumom, kilometrami, litrami, cenou/liter, celkovou cenou, palivom a čerpacou stanicou. Výpočet spotreby podľa plných/čiastočných tankovaní s korektným vysvetlením obmedzení.

Servisná história: olej, filtre, brzdy, kvapaliny, rozvody, prevodovka, pneumatiky, batéria, klimatizácia a opravy. Záznam obsahuje dátum, km, práce, cenu, servis, diely, faktúru a ďalší termín/km interval.

Evidencia STK/EK a ich platnosti, PZP/havarijného poistenia, poistných dokumentov a slovenskej diaľničnej známky. Upozornenia pred skončením platnosti. Dokumenty vozidla vrátane protokolov, zmlúv, faktúr a dokladov.

Nákladová analytika: palivo, servis, opravy, poistky, známky, pneumatiky, náklady/rok a cena/km. Prepojenie s rodinnými financiami cez jeden spoločný finančný záznam, aby sa náklad nikdy nezapočítal dvakrát. Vozidlo zobrazuje najbližšie servisy a končiace platnosti.

### 11. Záhrada
Rastliny, stromy, výsadba, poloha na mape, zalievanie, hnojenie, rez, postreky, úroda, fotky a sezónne úlohy.

### 12. Recepty a jedlá
Rodinné recepty s fotografiami, surovinami, množstvami, postupom, časom a poznámkami. Týždenný jedálniček a tvorba nákupného zoznamu.

### 13. Dokumenty
Rodinné dokumenty, zmluvy, faktúry, manuály, záruky, nehnuteľnosti a vozidlá. Kategorizácia, vyhľadávanie, väzby na záznamy a riadenie prístupu.

### 14. Budúci asistent
Prirodzenojazykové otázky nad rodinnými údajmi a odporúčania. Nie je prioritou prvej verzie a musí striktne rešpektovať oprávnenia.

## UX

- Mobile-first, ale plne použiteľné na desktope.
- Jednoduchá navigácia a formuláre.
- Domovský panel prispôsobený oprávneniam.
- Žiadne preplnené obrazovky.
- Konkrétny vizuálny štýl sa schváli pred implementáciou.

## Mimo rozsahu

- Bezpečnostné kamerové systémy, RTSP, ONVIF ani živé kamerové záznamy nie sú súčasťou projektu. Povolené je iba otvorenie kamery telefónu na výslovnú akciu používateľa pri fotografovaní merača pre lokálne OCR.
- Žiadne súkromné osobné účty alebo súkromné výdavky členov.
- Žiadne platené externé AI/OCR API bez výslovného schválenia.

