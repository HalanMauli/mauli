# Mauli – RLS a Storage politika (konkrétny návrh)

Zodpovedá návrhovej migrácii `supabase/migrations/202612050001_household_core.sql`. Tento SQL návrh nebol aplikovaný. PostgreSQL RLS je bezpečnostná hranica; UI kontroly ju nenahrádzajú.

## Pravidlá

- RLS je zapnuté na každej tabuľke migrácie. Politiky sú samostatné podľa operácie a používajú `TO authenticated`.
- `private.is_active_family_member(family_id)` a `private.has_family_permission(family_id,module,operation)` berú používateľa iba z `auth.uid()`. Sú `SECURITY DEFINER`, majú prázdny `search_path`, plne kvalifikované tabuľky a EXECUTE pre `authenticated`; klient nemá priamy prístup do `private` tabuliek (žiadne také práva sa neudeľujú).
- Skupiny sú aditívne. Bootstrap `create_my_first_family(name)` používa identitu relácie a vytvára Owner skupinu s explicitnými právami. Priame zmeny členstiev a pravidiel skupín klientom nie sú povolené; invite/admin RPC ešte treba navrhnúť.
- Granty sú odobraté len tabuľkám tejto migrácie, nie plošne z celej schémy `public`. Zápisové granty sú po stĺpcoch; klient nemôže meniť `family_id`, autora, čas vytvorenia ani primárne ID. `meter_readings` majú len SELECT/INSERT.

## Matica tabuliek

| Tabuľky | Modul | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|---|
| `profiles` | vlastný profil | vlastné `user_id` | vlastné `user_id` | iba `display_name` vlastného profilu | nie |
| `families` | rodinný kontext | každý aktívny člen | iba bootstrap RPC | nie | nie |
| `family_members` | `family_members` | permission read | iba bootstrap RPC | nie | nie |
| `permission_groups`, `permission_group_rules`, `member_permission_groups` | `permission_groups` | permission read | iba bootstrap RPC | nie | nie |
| `properties`, `property_areas`, `property_plans`, `property_plan_markers` | `properties` | read | create | update na povolených stĺpcoch | delete podľa práva |
| `stored_files` | podľa `module_key` | read | create | nie | zatiaľ zakázané; čaká sa na bezpečné cleanup RPC |
| `meters`, `utility_tariffs` | `consumption` | read | create | update na povolených stĺpcoch | delete podľa práva |
| `meter_readings` | `consumption` | read | create; zapisovateľ musí byť `auth.uid()` | nie | nie |
| `task_templates`, `task_occurrences` | `tasks` | read | create | šablóny podľa práva; iba nedokončené výskyty | len nedokončené výskyty |
| `calendar_events` | `calendar` | read | create; autor musí byť `auth.uid()` | update na povolených stĺpcoch | delete podľa práva |
| `shopping_lists`, `shopping_list_items` | `shopping` | read | create; autor musí byť `auth.uid()` | názov zoznamu alebo položky podľa práva | delete podľa práva |

Všetky rodinné tabuľky vyžadujú príslušné modulové právo a zložené FK chránia väzby medzi rodinami a zabezpečujú, že priestory, merače a body pôdorysu patria správnej nehnuteľnosti. Completed occurrence sa po dokončení stáva cez klienta nemenným; vložiť možno len pending occurrence a pri dokončení musí `completed_by = auth.uid()`.

## Storage

Migrácia predpokladá súkromný bucket `family-private`; jeho vytvorenie ani nastavenie limitov nerobí. Pred použitím treba bucket nakonfigurovať ako private s limitom 20 MiB a MIME pravidlami z migrácie. Cesta je `<family-uuid>/<properties|consumption>/<náhodné-id>` bez pôvodného názvu súboru.

Politika čítania aj vloženia v `storage.objects` kontroluje bucket, štruktúru cesty, UUID rodiny, modulové oprávnenie a operáciu. Neexistuje politika UPDATE/prepisu. Mazanie Storage objektov a kompenzačný cleanup metadát sa v tomto reze ešte nerieši; treba doplniť bezpečný RPC tok pred produkčným uploadom. OCR beží lokálne v prehliadači; fotografia sa odošle až po potvrdení odpočtu.

## Pred nasadením

1. Skontrolovať migráciu voči konkrétnej Supabase verzii/Postgresu a už existujúcim schémam/politikám.
2. V samostatnom testovacom projekte nakonfigurovať Storage bucket.
3. Doplniť bezpečné pozvánky, správu oprávnení, audit a mazanie súborov.
4. Doplniť validáciu, že jednotka odpočtu zodpovedá meraču a fotografia má účel `meter_photo` v module `consumption`.
5. Navrhnúť prevenciu prekrytia taríf a transakčné generovanie/úpravy budúcich výskytov úloh.
6. Pripraviť automatizované pozitívne aj negatívne RLS/Storage testy v neprodukčnom projekte pred akýmkoľvek použitím reálnych dát.

SQL sa zatiaľ nespúšťal a automatizované testy sa nespúšťali.



