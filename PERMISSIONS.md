# Mauli – oprávnenia a bezpečnostný model

## Základné pravidlo

Rodina je hranica izolácie dát. Používateľ smie pristupovať iba k rodinám, ktorých je členom, a iba k modulom a operáciám, ktoré mu boli povolené.

## Model

- Rodina má členov.
- Člen môže mať jednu alebo viac vlastných skupín oprávnení.
- Skupiny sú definované v rámci rodiny.
- Každá skupina má pravidlá podľa modulu a operácie.
- Podporovať viac administrátorov.
- Administrátorstvo členstva a nastavení je samostatné oprávnenie, nie automatický prístup ku všetkým dátam.

## Operácie

Pre každý modul definovať:
- `read`
- `create`
- `update`
- `delete`

Prípadné špecifické akcie (napr. export, správa členov, správa skupín) definovať samostatne a zdokumentovať.

## Moduly

Príklady kľúčov modulov:
- `dashboard`
- `finance_expenses`
- `finance_income`
- `savings`
- `properties`
- `consumption`
- `inventory`
- `shopping`
- `calendar`
- `tasks`
- `equipment`
- `vehicles`
- `garden`
- `recipes`
- `documents`
- `family_settings`
- `family_members`
- `permission_groups`

## Kritické oddelenie príjmov a výdavkov

Príjmy a výdavky sú samostatné bezpečnostné domény.

Používateľ bez `finance_income.read` nesmie získať:
- jednotlivé príjmy,
- súčty príjmov,
- zostatok alebo cash-flow odvodený z príjmov,
- grafy a porovnania, z ktorých sa dajú príjmy odvodiť,
- exporty,
- vyhľadávacie výsledky,
- súbory alebo bločky, ktoré by odhalili chránené údaje.

Prístup k príjmom nesmie vyplývať automaticky z administrátorskej roly.

## Vynucovanie

- UI môže skryť neprístupné funkcie, ale to je iba UX.
- PostgreSQL RLS je autoritatívna bezpečnostná hranica.
- Storage policies musia kontrolovať rovnaké rodinné a modulové oprávnenia.
- Edge Functions, ak budú použité, musia kontrolovať používateľa a oprávnenia; nesmú bez kontroly používať service role.
- Nepovoliť klientovi obísť pravidlá cez priame API volania.

## Nástenka a odpočítavanie

- Čítanie a zobrazovanie nástenky vyžaduje `dashboard.read`; záznamy sa zobrazujú všetkým členom s týmto oprávnením. Zoznam adresátov je označenie určenia odkazu, nie samostatná hranica prístupu.
- Adresátov možno vybrať jednotlivo alebo podľa skupiny/roly; skupina v formulári rozbalí svojich aktuálnych aktívnych členov na konkrétne ID členov. Skupina tak sama osebe nemení viditeľnosť odkazu.
- Pridanie odkazu vyžaduje `dashboard.create`, úprava textu a miniatúry `dashboard.update`, odstránenie odkazu `dashboard.delete`.
- Súkromné miniatúry kontrolujú rovnaké rodinné oprávnenie aj v Storage. Nahratie a vymazanie miniatúry povoľuje `dashboard.update` (pri vymazaní odkazu aj `dashboard.delete`); verejné URL sa nevytvárajú.
- Výber udalostí na dashboarde je osobný pre prihláseného člena. Vyžaduje `dashboard.update` a `calendar.read`; RLS nedovolí čítať ani meniť výber iného používateľa.
- Mená aktívnych členov pre adresátov a autora poskytuje `get_board_family_members(uuid)` po kontrole `dashboard.read`; RPC vracia iba ID člena a zobrazované meno.

## Testovacie scenáre

1. Člen rodiny A sa pokúsi načítať záznam rodiny B.
2. Člen bez prístupu k príjmom skúsi priamy SELECT na tabuľku príjmov.
3. Člen bez prístupu k príjmom skúsi získať súčty alebo pohľady.
4. Člen bez prístupu skúsi stiahnuť prílohu príjmu/bločka.
5. Administrátor bez `finance_income.read` skúsi čítať príjmy.
6. Člen s read-only oprávnením skúsi INSERT, UPDATE a DELETE.
7. Používateľ, ktorý bol odobratý z rodiny, skúsi použiť starú reláciu.
8. Používateľ zmení `family_id` alebo ID záznamu v klientskom API.
9. Člen bez správy členstva skúsi pozvať alebo odstrániť člena.
10. Overiť, že grafy, dashboard a exporty neodhaľujú zakázané údaje.

## Povinné rozhodnutie pred implementáciou

Codex musí predložiť konkrétny RLS model vrátane pomocných SQL funkcií, ochrany pred rekurziou a testov. Neimplementovať bezpečnostný model iba na základe UI kontrol.

