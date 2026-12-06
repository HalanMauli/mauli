# Mauli – koncepčný databázový návrh

Tento dokument je širší doménový plán Mauli. Základný ER model, tabuľky a RLS sú nasadené v Supabase cez migráciu `202612050001_household_core`. Súkromný bucket `family-private` s limitom 20 MB a povolenými typmi obrázkov a PDF bol nastavený migráciou `202612060001_private_storage_bucket`. Aktuálna aplikácia používa databázu pre rodinné udalosti, nákupy, merače, odpočty, tarify, pôdorysy, body v pláne a opakované úlohy. Financie, sporenie a ostatné doménové moduly zostávajú na ďalšie etapy.

## Základ identity a rodiny

- `profiles`: profil používateľa naviazaný na Supabase Auth.
- `families`: rodinný priestor.
- `family_members`: väzba používateľ–rodina, stav pozvánky/členstva.
- `permission_groups`: vlastné skupiny oprávnení v rámci rodiny.
- `permission_group_rules`: oprávnenia skupiny podľa modulu a operácie.
- `member_permission_groups`: priradenie skupín členom.
- `family_invitations`: pozvánky s bezpečným tokenovým flow.
- `audit_log`: dôležité zmeny, bez zbytočného ukladania citlivých hodnôt.

### Registrácia, schvaľovanie a viac rodín

- `private.mauli_system_admins` obsahuje jediný systémový účet schvaľovateľa; nasadená migrácia ho naviaže na potvrdený účet `matej.halan@gmail.com`. Táto rola nie je nastaviteľná cez používateľské metadáta ani rozhranie.
- `family_creation_requests` uchováva žiadosti. Používateľ vidí vlastné žiadosti; systémový správca vidí čakajúce žiadosti cez kontrolované RPC. Schválenie vytvorí rodinu, aktívne členstvo a oprávnenia vlastníka v jednej transakcii. Zamietnutie rodinu nevytvorí.
- `request_my_family_creation`, `approve_family_creation_request` a `reject_family_creation_request` kontrolujú potvrdený e-mail alebo systémové oprávnenie na serveri. Pôvodný `create_my_first_family` je po migrácii odobratý klientskym rolám, aby sa schvaľovanie nedalo obísť.
- `get_my_families` vracia iba rodiny, v ktorých má prihlásený používateľ aktívne členstvo. Výber aktuálnej rodiny sa pamätá lokálne v prehliadači; databázové členstvo a oprávnenia zostávajú viazané na každú rodinu samostatne.
- Pozvanie iba do aplikácie cez Edge Function `manage-family` vytvorí alebo obnoví prístup k účtu bez zápisu do `family_members`. Pozvanie do rodiny vytvára členstvo iba v zvolenej rodine. Existujúce členstvo v inej rodine sa nemení.
- Systémový inbox žiadostí je iba v aplikácii a viditeľný iba schvaľovateľovi; žiadosti neposielajú e-mailové notifikácie.
- Migrácia: `supabase/migrations/20261206171240_self_registration_family_approval.sql`.

## Rodinná nástenka a dashboard

- `family_board_posts` ukladá textové odkazy, autora, čas vytvorenia/úpravy a voliteľný odkaz na súkromnú miniatúru.
- `family_board_recipients` umožňuje priradiť jednému odkazu viac aktívnych členov. Adresáti vyjadrujú, komu je odkaz určený; všetci členovia s `dashboard.read` ho môžu vidieť.
- `member_dashboard_events` uchováva výber nadchádzajúcich udalostí osobitne pre každého používateľa. Väzba na udalosť zabezpečuje odstránenie výberu spolu s udalosťou.
- Miniatúry majú v `stored_files` účel `family_board_thumbnail`, modul `dashboard`, JPEG MIME typ a limit 400 kB. Objekt je v súkromnom buckete `family-private` na ceste `<family-uuid>/dashboard/<random-uuid>.jpg` a zobrazuje sa cez časovo obmedzenú podpísanú URL.
- Migrácia: `supabase/migrations/20261206161952_family_board_and_dashboard_events.sql`.
- Zobrazované mená aktívnych členov vracia RPC `get_board_family_members(uuid)`; migruje sa v `supabase/migrations/20261206162249_board_member_names_rpc.sql`.
- Ak profilové meno chýba, RPC použije zobrazené meno z účtu alebo časť prihlasovacieho mena pred `@`, bez vrátenia celej e-mailovej adresy. Pravidlo je vo verzii `20261206162944_board_member_display_fallback.sql`.
- Stĺpcové granty príspevkov a pravidlá úpravy adresátov spevňuje `supabase/migrations/20261206162455_harden_family_board_permissions.sql`.
- RPC `get_board_family_groups(uuid)` vracia len skupiny a aktívnych členov danej rodiny, aby nástenka vedela označiť adresátov po skupinách; migrácia je `supabase/migrations/20261206163420_board_recipient_groups.sql`.

## Spoločné tabuľky

- `properties`: nehnuteľnosti/domácnosti.
- `property_areas`: miestnosti, poschodia, zóny a priestory.
- `property_plans`: pôdorysy a mapové podklady.
- `stored_files`: metadáta súborov v súkromnom Supabase Storage.
- `tasks`: spoločné úlohy a opakovanie.
- `calendar_events`: udalosti.
- `categories`: rodinné kategórie alebo kategórie podľa modulu.

### Pôdorysy a mapa

- `property_plans` odkazuje na neverejný súbor v `stored_files`, nehnuteľnosť, poschodie/vrstvu a verziu plánu.
- `property_areas` modeluje poschodia, miestnosti a zóny. Každý plán musí patriť rovnakej rodine a nehnuteľnosti ako priestory, ktoré zobrazuje.
- Klikateľné body sa ukladajú samostatne ako `property_plan_markers` s normalizovanými súradnicami X/Y v rozsahu 0–1 a väzbou na priestor; ďalšie väzby na merače alebo zariadenia musia byť typovo bezpečné.
- Podklady, ktoré používateľ našiel v projekte: `podorys_Halan_1.png` (1. NP) a `podorys_Halan_2.png` (2. NP). Zatiaľ sa nenahrávajú do Supabase Storage ani nezverejňujú.

## Financie

- `finance_expenses`: hlavička výdavku.
- `finance_expense_items`: položky bločka/výdavku.
- `finance_income`: príjmy.
- `finance_categories`: kategórie a podkategórie.
- `finance_records_links`: väzby finančných záznamov na vozidlo, zariadenie alebo inú udalosť, ak je vhodnejšie než priama polymorfná väzba.

Pravidlo: príjmy a výdavky musia mať oddelené čítacie aj zapisovacie oprávnenia a oddelené RLS. Agregácie nesmú prezradiť príjmy používateľovi bez oprávnenia.

## Sporenie

- `savings_goals`
- `savings_contributions`

## Spotreba

- `meters`
- `meter_readings`
- `utility_tariffs` alebo ekvivalentná história taríf

- `meters` musí rozlišovať elektrinu, plyn, vodu a prípadne ďalšie typy, explicitnú jednotku (napr. kWh alebo m³), nehnuteľnosť/priestor, identifikáciu merača a stav jeho používania.
- `meter_readings` uchováva `numeric` hodnotu, čas odpočtu, zapisujúceho člena, spôsob zadania (`manual`/potvrdené `ocr`) a voliteľný súkromný súbor fotografie. OCR nesmie vytvoriť platný odpočet bez potvrdenia používateľom.
- `utility_tariffs` má časovo platné sadzby a menu; výpočty nákladov a grafy sa odvodzujú z odpočtov a sadzby platnej v danom období.
- Odpočty musia zachovať históriu; neopravovať staré hodnoty bez auditovateľnej zmeny. Výmena alebo pretočenie merača sa musí zaznamenať, nie interpretovať ako bežný pokles.

## Opakované úlohy

- `task_templates` obsahuje definíciu opakovanej úlohy, rodinu, názov, periodicitu, interval, počiatočný/koncový dátum, prípadný miestny čas a zodpovedného člena.
- `task_occurrences` obsahuje jednotlivé plánované výskyty, stav a dokončenie; unikátnosť podľa šablóny a plánovaného dátumu/času bráni duplicitnému generovaniu.
- Kalendár zobrazuje jednorazové úlohy, výskyty opakovaných úloh a samostatné `calendar_events`.
- Pred migráciou treba rozhodnúť, ako sa zmeny šablóny prejavia na už vytvorených výskytoch, ako sa rieši časové pásmo a ako ďaleko dopredu sa výskyty generujú.

## Sklad

- `inventory_items`
- `inventory_locations` alebo väzba na `property_areas`
- podľa potreby `inventory_item_photos`

## Nákupy

- `shopping_lists`
- `shopping_list_items`

Prvý online rez aplikácie používa jeden zoznam na rodinu; migrácia v `supabase/migrations/202612050001_household_core.sql` definuje vlastníctvo položiek a RLS. Migrácia zostáva lokálnym návrhom a pred aplikovaním vyžaduje samostatnú kontrolu/test v neprodukčnom projekte.
- voliteľne história zmien/označenia položiek

## Zariadenia

- `equipment`
- `equipment_services`
- väzby na dokumenty, úlohy a nehnuteľnosti

## Vozidlá

- `vehicles`
- `vehicle_odometer_readings`
- `vehicle_refuels`
- `vehicle_service_records`
- `vehicle_inspections` (STK/EK)
- `vehicle_insurances`
- `vehicle_vignettes`
- väzby na `stored_files`, `tasks` a finančné záznamy

Tankovanie alebo servis má vytvoriť alebo prepojiť jeden finančný výdavok. Nesmie vzniknúť duplicitné započítanie.

## Záhrada

- `garden_plants`
- `garden_activities`
- väzby na nehnuteľnosť, mapu a úlohy

## Recepty

- `recipes`
- `recipe_ingredients`
- `meal_plans`
- väzby na nákupné zoznamy

## Dokumenty

Dokumenty budú mať metadáta v `stored_files` a väzby na príslušné doménové záznamy. Návrh väzieb musí byť typovo bezpečný a nesmie vytvoriť nekontrolovaný prístup k súborom.

## Povinné databázové zásady

- Každý rodinný záznam musí byť bezpečne viazaný na `family_id`, priamo alebo cez kontrolovanú nadradenú entitu.
- Používať FK, unikátne obmedzenia, CHECK constraints a indexy podľa potreby.
- Dátumy ukladať konzistentne; rozlišovať dátum udalosti a čas vytvorenia záznamu.
- Peniaze ukladať ako presný numeric/decimal typ, nie floating point.
- Jednotky a meny ukladať explicitne, kde je to potrebné.
- Historické hodnoty a servisné záznamy nemažte bez premysleného pravidla; preferovať auditovateľné opravy.
- Migrácie musia byť verzované a opakovateľne nasaditeľné.
- Každá tabuľka a Storage bucket musí mať zdokumentovanú RLS/policy stratégiu.
- Otestovať pokusy o prístup medzi rodinami a pokusy o čítanie príjmov bez oprávnenia.

## Dôležité otvorené otázky pre ER návrh

1. Či budú všetky moduly používať spoločné `properties` a či má mať každá domácnosť samostatné prístupové pravidlá.
2. Ako presne modelovať opakované úlohy a výskyty úloh.
3. Ako modelovať kategórie pre viacero modulov bez príliš všeobecnej tabuľky.
4. Ako vytvoriť bezpečné typované väzby dokumentov na rôzne entity.
5. Ako zabrániť duplicitným finančným záznamom pri tankovaní a servise.
6. Ako navrhnúť RLS bez nebezpečných rekurzívnych policy závislostí.


